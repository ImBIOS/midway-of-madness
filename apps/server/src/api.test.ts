import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { MidwayDataset } from '../../../src/types/midway';
import { createApi } from './api';

const data: MidwayDataset = JSON.parse(readFileSync('public/data/midway-data.json','utf8'));
data.inventories = JSON.parse(readFileSync('public/data/inventories.json','utf8'));
const api = createApi(()=>data);
const decide = (body:unknown) => api.request('/decision',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});

it('serves only the selected hero and sorts by observed lower confidence bound', async () => {
  const hero = data.heroes.find(h=>data.inventories!.heroes[h.internalName])!;
  const response = await api.request('/heroes/'+hero.slug+'/items');
  const rows = (await response.json()).items;
  expect(rows.length).toBeGreaterThan(0);
  for (const [index,row] of rows.entries()) {
    expect(row.games).toBe(data.inventories!.heroes[hero.internalName].items[row.id].games);
    if (index) expect(row.interval.low).toBeLessThanOrEqual(rows[index-1].interval.low);
  }
  expect((await api.request('/heroes/unknown/items')).status).toBe(404);
  expect((await api.request('/heroes/'+hero.slug+'/items?group=bogus')).status).toBe(400);
});

it('checks shop facts at the API boundary and uses the discounted price',async ()=>{
  const input = {hero:'legion_commander',round:7,gold:3120,targets:['item_bfury'],offers:['item_bfury'],discount:'item_bfury'};
  expect(await (await decide(input)).json()).toMatchObject({action:'item_bfury',price:3120});
  expect((await decide({...input,round:1})).status).toBe(400);
  expect((await decide({...input,discount:'other'})).status).toBe(400);
  expect((await decide({...input,inventory:['bogus']})).status).toBe(400);
  expect((await decide({...input,accountId:'private'})).status).toBe(400);
  expect(await (await decide({hero:input.hero,round:14,gold:0})).json()).toMatchObject({action:'no-shop'});
});

it('serves full inventories and cores under validated filters',async()=>{
  const path='/heroes/windrunner/builds';
  expect((await api.request(path+'?min=0')).status).toBe(400);
  const result=await (await api.request(path+'?min=1&sort=popular')).json();
  expect(result.full.length).toBeLessThanOrEqual(3);
  for(const row of result.full) expect(row.ids).toHaveLength(6);
  for(const row of result.four) expect(row.ids).toHaveLength(4);
});
