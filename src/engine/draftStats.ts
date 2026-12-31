import type { DraftCandidate } from './heroDraft';
import type { DatasetMeta } from '../types/midway';

export function winInterval(wins: number, games: number) {
  if (!games) return null;
  const z = 1.959963984540054;
  const p = wins / games;
  const center = wins + z * z / 2;
  const radius = z * Math.sqrt(wins * (1 - p) + z * z / 4);
  const scale = games + z * z;
  return { low: Math.max(0, (center - radius) / scale), high: Math.min(1, (center + radius) / scale) };
}

export function formatInterval(wins: number, games: number): string {
  const bounds = winInterval(wins, games);
  if (!bounds) return 'No sample';
  return `95% CI ${(100 * bounds.low).toFixed(1)}–${(100 * bounds.high).toFixed(1)}%`;
}

export function rateGap(rate: number, baseline: number): string {
  const gap = Number((rate - baseline).toFixed(1));
  return `${gap > 0 ? '+' : ''}${gap.toFixed(1)} pp`;
}

type PickEvidence = Pick<DraftCandidate, 'hero' | 'exactLiveStat'>;

export function comparePicks(
  pick: PickEvidence,
  other: PickEvidence,
  mode: 'all' | 'highRank',
  meta: Pick<DatasetMeta, 'overallWinRate' | 'highRankWinRate'>
): string {
  const live = pick.exactLiveStat?.games && other.exactLiveStat?.games;
  const divine = !live && mode === 'highRank';
  const sample = (c: PickEvidence) => live ? c.exactLiveStat! : divine
    ? { games: c.hero.highRankGames, wins: c.hero.highRankWins }
    : c.hero;
  const a = sample(pick);
  const b = sample(other);
  const label = live ? 'Live groups, all ranks' : divine ? 'Heroes, Divine+' : 'Heroes, all ranks';
  if (!a.games || !b.games) return `${label} · Missing sample for comparison`;
  const baseline = divine ? meta.highRankWinRate : meta.overallWinRate;
  const rate = 100 * a.wins / a.games;
  return `${label} · ${rateGap(rate, baseline)} vs average (${baseline.toFixed(1)}%) · ${rateGap(rate, 100 * b.wins / b.games)} vs ${other.hero.name}`;
}

export function unlockAdvice(free: PickEvidence, paid: PickEvidence, mode: 'all' | 'highRank') {
  const live = free.exactLiveStat && paid.exactLiveStat;
  const interval = (c: PickEvidence) => live
    ? winInterval(c.exactLiveStat!.wins, c.exactLiveStat!.games)
    : mode === 'highRank' ? winInterval(c.hero.highRankWins, c.hero.highRankGames) : winInterval(c.hero.wins, c.hero.games);
  const a = interval(free);
  const b = interval(paid);
  if (!a || !b) return 'Missing sample. Save your Cogs until both heroes have results.';
  if (a.low > b.high) return `Save your Cogs. Free pick ${free.hero.name} has the higher observed win rate and the intervals are separate.`;
  if (b.low > a.high) return `Consider unlocking ${paid.hero.name} if you like the playstyle. Its observed win interval sits above the free pick’s. Your results can differ.`;
  return 'Save your Cogs unless you prefer the paid hero’s playstyle. The win intervals overlap.';
}
