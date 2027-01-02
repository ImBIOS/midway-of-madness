import { setTimeout as sleep } from 'node:timers/promises';

export type Row = {
  match_id: number;
  radiant_win: boolean;
  duration: number;
  avg_rank_tier: number | null;
  radiant_team: number[];
  start_time: number;
};
export type Match = Omit<Row, 'radiant_team'> & { players: { hero: number; slots: number[]; purchases?: {id:string; time:number}[] }[] };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function candidate(value: unknown): Row {
  if (!record(value)) throw Error('Invalid match row');
  const { match_id, radiant_win, duration, avg_rank_tier, radiant_team, start_time } = value;
  if (
    !integer(match_id) ||
    typeof radiant_win !== 'boolean' ||
    !integer(duration) ||
    duration < 180 ||
    !(avg_rank_tier === null || integer(avg_rank_tier)) ||
    !integer(start_time) ||
    !Array.isArray(radiant_team) ||
    radiant_team.length !== 4 ||
    new Set(radiant_team).size !== 4 ||
    !radiant_team.every((hero) => integer(hero) && hero > 0)
  )
    throw Error('Invalid match row');
  return { match_id, radiant_win, duration, avg_rank_tier, radiant_team, start_time };
}

export function extract(row: Row, data: unknown): Match | undefined {
  if (
    !record(data) ||
    data.match_id !== row.match_id ||
    data.game_mode !== 19 ||
    data.lobby_type !== 12 ||
    data.radiant_win !== row.radiant_win ||
    data.duration !== row.duration ||
    !Array.isArray(data.players) ||
    data.players.length !== 4
  )
    return;
  const players = [];
  for (const hero of row.radiant_team) {
    const player: unknown = data.players.find(
      (p) => record(p) && p.hero_id === hero && integer(p.player_slot) && p.player_slot < 128,
    );
    if (!record(player)) return;
    const slots = Array.from({ length: 6 }, (_, i) => player['item_' + i]);
    if (!slots.every(integer)) return;
    // Older cached records have no purchases property and were never checked.
    const purchases = Array.isArray(player.purchase_log) ? player.purchase_log.flatMap(event => {
      if (!record(event) || !integer(event.time) || event.time > row.duration ||
          typeof event.key !== 'string' || !/^[a-z0-9_]{1,80}$/.test(event.key)) return [];
      return [{id: event.key.startsWith('item_') ? event.key : 'item_' + event.key, time:event.time}];
    }) : [];
    players.push({ hero, slots, purchases });
  }
  return {
    match_id: row.match_id,
    radiant_win: row.radiant_win,
    duration: row.duration,
    avg_rank_tier: row.avg_rank_tier,
    start_time: row.start_time,
    players,
  };
}

let next = 0;
export async function api(path: string): Promise<unknown> {
  for (let attempt = 0; attempt < 5; attempt++) {
    await sleep(Math.max(0, next - Date.now()));
    next = Date.now() + 1100;
    const res = await fetch('https://api.opendota.com/api/' + path, { signal: AbortSignal.timeout(20000) });
    if (res.headers.get('x-rate-limit-remaining-day') === '0') throw Error('Daily quota exhausted');
    if (res.headers.get('x-rate-limit-remaining-minute') === '0' || res.status === 429) {
      const retry = res.headers.get('retry-after') ?? '';
      const seconds = Number(retry) || (Date.parse(retry) - Date.now()) / 1000;
      next = Date.now() + Math.max(61, seconds || 0) * 1000;
    }
    if (res.ok) return await res.json();
    if (res.status === 404) return null;
    if (res.status !== 429 && res.status < 500) throw Error('OpenDota HTTP ' + res.status);
    next = Math.max(next, Date.now() + 2000 * 2 ** attempt);
  }
  throw Error('OpenDota retry limit reached');
}
