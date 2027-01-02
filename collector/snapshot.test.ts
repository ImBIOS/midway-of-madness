import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Catalog, Snapshot } from './aggregate';

test('published item counts, cohorts, pairs and purchases fit their denominators', () => {
  const catalog: Catalog = JSON.parse(readFileSync('public/data/midway-data.json','utf8'));
  const raw = readFileSync('public/data/inventories.json','utf8');
  expect(raw).not.toMatch(/"(account_id|personaname|steamid|match_id|player_slot|purchase_log)"\s*:/i);
  const {heroes, matches, sample}: Snapshot = JSON.parse(raw);
  expect(sample.valveCommitSha).toBe(catalog.meta.valveCommitSha);
  expect(matches).toBeGreaterThan(0);
  const ids = new Set(catalog.items.map(i=>i.id));
  const names = new Set(catalog.heroes.map(h=>h.internalName));
  const runs = {games:matches, wins:sample.wins};
  const checks = sample.purchaseChecks ?? 0;
  const logs = sample.purchaseLogs ?? 0;
  expect(logs).toBeLessThanOrEqual(checks);
  expect(checks).toBeLessThanOrEqual(matches * 4);
  const subset = (child: typeof runs, parent: typeof runs, key: string) => {
    if (!child || !parent || !Number.isSafeInteger(child.games) || !Number.isSafeInteger(child.wins) ||
        child.wins < 0 || child.wins > child.games || child.wins > parent.wins ||
        child.games-child.wins > parent.games-parent.wins) throw Error('Impossible inventory counts for '+key);
  };
  let games = 0, wins = 0, items = 0, purchases = 0;
  for (const [name,hero] of Object.entries(heroes)) {
    expect(names.has(name)).toBe(true);
    subset(hero,runs,name);
    games += hero.games;
    wins += hero.wins;
    for (const group of ['highRank','longRuns'] as const) subset(hero[group],hero,name);
    for (const [id,item] of Object.entries(hero.items)) {
      if (!ids.has(id)) throw Error('Unknown item '+id);
      subset(item,hero,id);
      items += item.games;
      for (const group of ['highRank','longRuns'] as const) {
        subset(item[group],hero[group],id);
        subset(item[group],item,id);
      }
    }
    for (const [key,pair] of Object.entries(hero.pairs)) {
      const [a,b] = key.split('|');
      if (!(a < b)) throw Error('Invalid pair '+key);
      subset(pair,hero.items[a],key);
      subset(pair,hero.items[b],key);
    }
    for (const [id,purchase] of Object.entries(hero.purchases ?? {})) {
      if (!ids.has(id) || purchase.firstSeconds < 0 || purchase.firstSeconds > hero.durationSec)
        throw Error('Invalid timed purchase '+id);
      subset(purchase,hero,id);
      purchases += purchase.games;
    }
  }
  expect(games).toBe(matches*4);
  expect(wins).toBe(sample.wins*4);
  expect(items).toBeLessThanOrEqual(sample.occupiedSlots-sample.unmappedSlots);
  expect(purchases).toBeGreaterThanOrEqual(logs);
});

test('each full inventory is mapped, ordered and counted within its cohort',()=>{
  const {heroes}: Snapshot=JSON.parse(readFileSync('public/data/inventories.json','utf8'));
  for(const hero of Object.values(heroes)){
    const totals=[0,0,0,0,0,0];
    for(const [key,bins] of Object.entries(hero.bags??{})){
      const parts=key.split('|');
      if(parts.length!==6 || parts.some(id=>!hero.items[id]) || parts.sort().join('|')!==key ||
        bins.length!==6 || bins.some((v,i)=>!Number.isSafeInteger(v)||v<0||v>bins[i%2]||(i%2===1 && v>bins[i-1])))
        throw Error('Invalid full inventory '+key);
      bins.forEach((v,i)=>totals[i]+=v);
    }
    [hero,hero.longRuns,hero.highRank].forEach((total,i)=>{
      expect(totals[i*2+1]).toBeLessThanOrEqual(total.wins);
      expect(totals[i*2]-totals[i*2+1]).toBeLessThanOrEqual(total.games-total.wins);
    });
  }
});
