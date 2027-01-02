import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { inventoryRanks } from '../inventoryRanks';
import type { MidwayDataset } from '../../types/midway';

const data: MidwayDataset = JSON.parse(readFileSync('public/data/midway-data.json','utf8'));
const hero = data.heroes[0];
const [one, many] = data.items;
const counts = (wins: number, games: number) => ({ wins, games, durationSec: games * 1800,
  highRank:{wins:0,games:0}, longRuns:{wins,games} });
const sample = { ...counts(81,101), pairs: {}, items: { [one.id]: counts(1,1), [many.id]: counts(80,100) } };
data.inventories = { generatedAt:'2027-01-01', matches:101, heroes:{[hero.internalName]:sample},
  sample:{valveCommitSha:'abc', firstStart:1,lastStart:10,occupiedSlots:101,unmappedSlots:0} };

it('ranks 80/100 above a lone win and never invents unobserved results', () => {
  expect(inventoryRanks(data,hero).map(r=>r.item.id)).toEqual([many.id,one.id]);
  expect(inventoryRanks(data,hero,'highRank')).toEqual([]);
  expect(inventoryRanks(data,data.heroes[1])).toEqual([]);
});

it('counts each player once per hero and preserves outcome bounds in the published sample', () => {
  const snapshot: NonNullable<MidwayDataset['inventories']> = JSON.parse(readFileSync('public/data/inventories.json','utf8'));
  const samples = Object.values(snapshot.heroes);
  expect(samples.reduce((n,s)=>n+s.games,0)).toBe(snapshot.matches*4);
  for (const h of samples) for (const row of Object.values(h.items)) {
    expect(row.wins).toBeLessThanOrEqual(h.wins);
    expect(row.games-row.wins).toBeLessThanOrEqual(h.games-h.wins);
  }
});
