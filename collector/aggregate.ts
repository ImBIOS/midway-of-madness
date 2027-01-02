import type { Match } from './source';

export type Catalog = {
  meta: { valveCommitSha: string };
  heroes: { id: number; internalName: string }[];
  items: { id: string }[];
};

export function indexes(catalog: Catalog, definitions: string) {
  const heroes = new Map(catalog.heroes.map((h) => [h.id, h.internalName]));
  const items = new Map<number, string>();
  const names = new Set(catalog.items.map((i) => i.id));
  for (const [, name, id] of definitions.matchAll(/^\s*"(item_\w+)"\s+"(\d+)"/gm)) {
    if (names.has(name)) items.set(Number(id), name);
  }
  if (items.size !== names.size || new Set(items.values()).size !== names.size)
    throw Error('Incomplete or ambiguous Valve item IDs');
  return { heroes, items, names };
}

type Counts = { games: number; wins: number };
type Stats = Counts & { durationSec: number; highRank: Counts; longRuns: Counts };
type Hero = Stats & { bags?: Record<string, number[]>; purchases?: Record<string, Counts & {firstSeconds:number}>; items: Record<string, Stats>; pairs: Record<string, Counts> };
export type Snapshot = {
  generatedAt: string;
  matches: number;
  heroes: Record<string, Hero>;
  sample: {
    purchaseChecks?: number;
    purchaseLogs?: number;
    source: string;
    valveCommitSha: string;
    throughMatchId: number;
    firstStart: number;
    lastStart: number;
    wins: number;
    unmappedSlots: number;
    occupiedSlots: number;
  };
};

export function empty(sha: string): Snapshot {
  return {
    generatedAt: '',
    matches: 0,
    heroes: {},
    sample: {
      source: 'OpenDota public_matches and matches, mode 19 lobby 12, final slots 0-5',
      valveCommitSha: sha,
      throughMatchId: 0,
      firstStart: 0,
      lastStart: 0,
      wins: 0,
      unmappedSlots: 0,
      occupiedSlots: 0,
    },
  };
}

function counts() {
  return { games: 0, wins: 0 };
}
function stats() {
  return { ...counts(), durationSec: 0, highRank: counts(), longRuns: counts() };
}

export function add(snapshot: Snapshot, match: Match, lookup: ReturnType<typeof indexes>) {
  const players = match.players.map((player) => {
    const name = lookup.heroes.get(player.hero);
    if (!name) throw Error('Unknown hero ' + player.hero);
    const occupied = player.slots.filter(Boolean);
    const mapped = occupied.flatMap((id) => lookup.items.get(id) ?? []);
    return { name, bag:mapped.length === 6 ? mapped.slice().sort().join('|') : null, purchases:player.purchases, items: [...new Set(mapped)].sort(), occupied: occupied.length, mapped: mapped.length };
  });
  function record(c: Counts) {
    c.games++;
    c.wins += Number(match.radiant_win);
  }
  function observe(s: Stats) {
    record(s);
    s.durationSec += match.duration;
    if ((match.avg_rank_tier ?? 0) >= 70) record(s.highRank);
    if (match.duration >= 2100) record(s.longRuns);
  }
  const { sample, heroes } = snapshot;
  snapshot.matches++;
  sample.wins += Number(match.radiant_win);
  sample.firstStart = Math.min(sample.firstStart || match.start_time, match.start_time);
  sample.lastStart = Math.max(sample.lastStart, match.start_time);
  for (const player of players) {
    sample.occupiedSlots += player.occupied;
    sample.unmappedSlots += player.occupied - player.mapped;
    const hero = (heroes[player.name] ??= { ...stats(), items: {}, pairs: {} });
    observe(hero);
    // Slot order is cosmetic. Keep repeats and exclude partial or unmapped inventories.
    if (player.bag) {
      const bins = (hero.bags ??= {})[player.bag] ??= [0,0,0,0,0,0];
      for (const offset of [0, ...(match.duration >= 2100 ? [2] : []), ...((match.avg_rank_tier ?? 0) >= 70 ? [4] : [])]) {
        bins[offset]++;
        bins[offset+1] += Number(match.radiant_win);
      }
    }
    if (player.purchases) {
      sample.purchaseChecks = (sample.purchaseChecks ?? 0) + 1;
      const first = new Map<string, number>();
      for (const {id,time} of player.purchases) {
        if (lookup.names.has(id)) first.set(id, Math.min(time, first.get(id) ?? Infinity));
      }
      if (first.size) sample.purchaseLogs = (sample.purchaseLogs ?? 0) + 1;
      for (const [id,time] of first) {
        const purchases = hero.purchases ??= {};
        const stat = purchases[id] ??= {...counts(), firstSeconds:0};
        record(stat);
        stat.firstSeconds += time;
      }
    }
    for (const [index, item] of player.items.entries()) {
      observe((hero.items[item] ??= stats()));
      for (const other of player.items.slice(index + 1)) {
        record((hero.pairs[item + '|' + other] ??= counts()));
      }
    }
  }
}
