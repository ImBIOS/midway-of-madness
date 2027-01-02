import type { HeroEntry, MidwayDataset } from '../types/midway';
import { winInterval } from './draftStats';

export type Counts = { games: number; wins: number };
type Observed = Counts & { durationSec: number; highRank: Counts; longRuns: Counts };
export type InventorySample = Observed & { bags?: Record<string, number[]>; purchases?: Record<string, Counts & {firstSeconds:number}>; items: Record<string, Observed>; pairs: Record<string, Counts> };
export type Inventories = {
  generatedAt: string;
  matches: number;
  heroes: Record<string, InventorySample>;
  sample: { purchaseChecks?:number; purchaseLogs?:number; valveCommitSha: string; firstStart: number; lastStart: number; occupiedSlots: number; unmappedSlots: number };
};
export type Cohort = 'all' | 'highRank' | 'longRuns';
export const rate = (c: Counts) => (100 * c.wins / c.games).toFixed(1) + '%';
export const selectCounts = (sample: Observed, group: Cohort) => group === 'all' ? sample : sample[group];

export function inventoryRanks(data: MidwayDataset, hero: HeroEntry, group: Cohort = 'all') {
  const sample = data.inventories?.heroes[hero.internalName];
  if (!sample) return [];
  return data.items.flatMap(item => {
    const record = sample.items[item.id];
    if (!record) return [];
    const counts = selectCounts(record, group);
    if (!counts?.games || counts.wins < 0 || counts.wins > counts.games) return [];
    const { wins, games } = counts;
    const interval = winInterval(wins, games)!;
    return [{ item, wins, games, interval, fraction: wins / games, meanMinutes: record.durationSec / record.games / 60 }];
  }).sort((a,b) => b.interval.low - a.interval.low || b.games - a.games || a.item.id.localeCompare(b.item.id));
}

export function itemEvidence(data: MidwayDataset, hero: HeroEntry) {
  return new Map(inventoryRanks(data, hero).map((r, i) => [r.item.id, { ...r, rank: i+1 }]));
}
