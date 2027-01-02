import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { inventoryRanks } from '../src/engine/inventoryRanks';
import type { MidwayDataset } from '../src/types/midway';

const game: MidwayDataset = JSON.parse(readFileSync('public/data/midway-data.json', 'utf8'));
game.inventories = JSON.parse(readFileSync('public/data/inventories.json', 'utf8'));
const executable = process.argv[2] ?? 'desktop/.build/midway';
let checked = 0;
for (const hero of game.heroes) {
  const rows = inventoryRanks(game,hero);
  const output = execFileSync(executable, ['--rank', hero.internalName], {encoding:'utf8', timeout:10000});
  const lines = output.trimEnd().split(/\r?\n/).slice(2);
  if (lines.length !== rows.length) throw Error(hero.name+' row count mismatch');
  for (const [i,row] of rows.entries()) {
    const [rank,low,record,,id] = lines[i].split('\t');
    const bound = (Math.round(row.interval.low * 1000)/10).toFixed(1)+'%';
    if (Number(rank) !== i+1 || low !== bound || record !== row.wins+'/'+row.games || id !== row.item.id)
      throw Error(hero.name+' ranking mismatch for '+row.item.id+' at '+lines[i]);
    checked++;
  }
}
console.log('Verified',checked,'Blood item rankings across',game.heroes.length,'heroes.');
