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

import { buildTable, winningBuilds } from '../src/engine/winningBuilds';
const actual = execFileSync(executable,['--builds'],{encoding:'utf8',timeout:30000}).trim().split(/\r?\n/).filter(Boolean).sort();
const expected:string[]=[];
for(const h of game.heroes){
  const stats=buildTable(game.inventories!.heroes[h.internalName],'all');
  const rows=winningBuilds(stats,'confidence',2).find(group=>group.length)??[];
  rows.forEach((row,i)=>expected.push([h.internalName,i+1,row.wins,row.games,...row.ids].join('\t')));
}
if(expected.sort().join('\n')!==actual.join('\n'))throw Error('Desktop and web winning builds differ');
console.log('Verified',expected.length,'default builds and fallback cores.');
