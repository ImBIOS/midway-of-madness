import { expect, it } from 'vitest';
import { buildTable,winningBuilds } from '../winningBuilds';
import type { InventorySample } from '../inventoryRanks';
const sample = {bags:{
  'a|a|b|c|d|e':[3,2,1,1,0,0],
  'a|b|c|d|e|f':[2,1,1,0,2,1],
  'a|b|c|d|e|g':[1,1,0,0,0,0],
  'a|b|c|d|e|h':[1,0,0,0,0,0],
}} as unknown as InventorySample;
it('counts a core once even when two slots are identical and includes losses',()=>{
  const all=buildTable(sample,'all');
  expect(all.table.get('a|b|c|d|e')).toMatchObject({games:7,wins:4});
  expect(all.table.get('a|a|b')).toMatchObject({games:3,wins:2});
  const [full,five]=winningBuilds(all,'popular',2);
  expect(full).toHaveLength(2);
  expect(five[0].flex.map(f=>[f.ids[0],f.games])).toEqual([['a',3],['f',2]]);
  expect(winningBuilds(all,'wins',1)[0][0].games).toBe(1);
  expect(winningBuilds(all,'confidence',5)[0]).toEqual([]);
  expect(winningBuilds(all,'confidence',5)[1][0].wins).toBe(4);
});
it('filters both wins and losses before ranking',()=>{
  expect(buildTable(sample,'longRuns')).toMatchObject({games:2,wins:1});
  expect(buildTable(sample,'highRank')).toMatchObject({games:2,wins:1});
  expect(buildTable(undefined,'all').games).toBe(0);
});
