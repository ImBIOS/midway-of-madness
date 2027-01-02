// Usage: bun scripts/check-ranking-sample.ts TRAIN.json CUMULATIVE.json
// Both snapshots must be nested, from the same sampling run and Valve revision.
import { readFileSync } from 'node:fs';
import { inventoryRanks, type Inventories } from '../src/engine/inventoryRanks';
import type { MidwayDataset } from '../src/types/midway';

const read = (file:string) => JSON.parse(readFileSync(file,'utf8'));
const data: MidwayDataset = read('public/data/midway-data.json');
const train: Inventories = read(process.argv[2]);
const total: Inventories = read(process.argv[3]);
if (train.matches <= 0 || total.matches <= train.matches ||
    train.sample.valveCommitSha !== total.sample.valveCommitSha ||
    train.sample.valveCommitSha !== data.meta.valveCommitSha) throw Error('Expected nested snapshots with matching catalog');
data.inventories = train;
const rows = data.heroes.map(hero => {
  const held = total.heroes[hero.internalName]?.items;
  return inventoryRanks(data,hero).map(row => {
    const all = held?.[row.item.id];
    const wins = all?.wins - row.wins;
    const games = all?.games - row.games;
    if (!all || games < wins || wins < 0 || games > total.matches - train.matches)
      throw Error('Non-cumulative sample for '+hero.name+' / '+row.item.id);
    return {...row, check:{wins,games}};
  });
});
console.log(train.matches,'training matches,',total.matches-train.matches,'held out');
for (const mode of ['Wilson','Win rate','Most held']) {
  let wins = 0, games = 0, missing = 0;
  for (const hero of rows) {
    const sorted = hero.slice();
    if (mode === 'Most held') sorted.sort((a,b)=>b.games-a.games);
    if (mode === 'Win rate') sorted.sort((a,b)=>b.fraction-a.fraction||b.games-a.games);
    for (const {check} of sorted.slice(0,3)) {
      wins += check.wins;
      games += check.games;
      if (!check.games) missing++;
    }
  }
  console.log(mode, wins+'/'+games, games ? (100*wins/games).toFixed(1)+'%' : 'no observations', missing,'unseen again');
}
