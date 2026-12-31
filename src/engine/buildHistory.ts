import type { RunContext, ShopItemEntry } from '../types/midway';
import { formatInterval, winInterval } from './draftStats';
import { getItemDisplayName } from './itemRecipes';
import { sameRun, type FinishedRun } from './runHistory';

interface RecordCounts {
  games: number;
  wins: number;
  cleared: number;
}

interface HistoryRow extends RecordCounts {
  beats: string[];
  losesTo: string[];
  evidence: string[];
}

const actions = new Map([
  ['save', 'Save gold'], ['life', 'Buy a life'], ['roll', 'Reroll'],
  ['pin', 'Pin an offer'], ['buy', 'Buy equipment'],
]);

function count(row: RecordCounts, run: FinishedRun, round: number) {
  row.games++;
  if (run.won) row.wins++;
  if (run.won || run.lastRound > round) row.cleared++;
}

export function buildHistory(runs: FinishedRun[], ctx: RunContext, patch: string, items: ShopItemEntry[]) {
  const history = new Map<string, HistoryRow>();
  const names = new Map(items.map(item => [item.id, getItemDisplayName(item)]));
  const labels = new Map([...names, ...actions, ['skip', 'Skip'] as const]);
  const pairs = new Map<string, Map<string, RecordCounts>>();
  const seenRuns = new Set<string>();

  for (const run of runs) {
    if (!sameRun(run, ctx, patch)) continue;
    const key = JSON.stringify([run.started, run.ended]);
    if (seenRuns.has(key)) continue;
    seenRuns.add(key);
    const counted = new Set<string>();
    const compared = new Set<string>();
    for (const { category, context, chosen, alternatives } of run.decisions) {
      if (context.round !== ctx.round || context.lives !== ctx.lives ||
          context.heroInternalName !== ctx.heroInternalName || context.difficulty !== ctx.difficulty) continue;
      if (category !== 'Item purchase' && category !== 'Antique' && category !== 'Shop action') continue;
      const valid = (id: string) => names.has(id) || id === 'skip' || (category === 'Shop action' && actions.has(id));
      const id = chosen.id;
      if (!valid(id)) continue;
      if (!counted.has(id)) {
        const row = history.get(id) ?? { games: 0, wins: 0, cleared: 0, beats: [], losesTo: [], evidence: [] };
        count(row, run, ctx.round);
        history.set(id, row);
        counted.add(id);
      }
      for (const other of alternatives) {
        if (other.id === id || !valid(other.id)) continue;
        // The first decision between these two options owns this run's outcome.
        const pairKey = JSON.stringify([id, other.id].sort());
        if (compared.has(pairKey)) continue;
        compared.add(pairKey);
        const pair = pairs.get(pairKey) ?? new Map<string, RecordCounts>();
        const sample = pair.get(id) ?? { games: 0, wins: 0, cleared: 0 };
        count(sample, run, ctx.round);
        pair.set(id, sample);
        pairs.set(pairKey, pair);
      }
    }
  }

  for (const pair of pairs.values()) {
    if (pair.size !== 2) continue;
    const rows = [...pair].map(([id, { wins, games }]) => ({
      id, interval: winInterval(wins, games)!,
      summary: `${labels.get(id)} ${wins}/${games} wins (${formatInterval(wins, games)})`,
    })).sort((a, b) => b.interval.low - a.interval.low);
    const [first, second] = rows;
    const winner = history.get(first.id)!;
    const loser = history.get(second.id)!;
    const separated = first.interval.low > second.interval.high;
    const evidence = `${first.summary} vs ${second.summary}${separated ? '' : ' · No clear favorite'}`;
    winner.evidence.push(evidence);
    loser.evidence.push(evidence);
    if (separated) {
      winner.beats.push(second.id);
      loser.losesTo.push(first.id);
    }
  }
  return history;
}
