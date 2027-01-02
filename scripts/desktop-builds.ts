// Materialize the public ranking tables for the offline Blood executable.
import { buildTable, minimums, winningBuilds } from '../src/engine/winningBuilds';
import type { Inventories } from '../src/engine/inventoryRanks';
import type { MidwayDataset } from '../src/types/midway';
import { readFileSync, writeFileSync } from 'node:fs';

const [file,inventory,catalog] = process.argv.slice(2);
const read=(path:string)=>JSON.parse(readFileSync(path,'utf8'));
const input:Inventories=read(inventory);
const game:MidwayDataset=read(catalog);
const output=read(file);
const indices=new Map<string,number>(output.items.map((item:{id:string},index:number)=>[item.id,index]));
for (const hero of output.heroes) {
  for(const [index,group] of (['all','longRuns','highRank'] as const).entries()) {
    const stats=buildTable(input.heroes[hero.id],group);
    const sample=hero.samples[index];
    sample.full=stats.games;
    sample.victories=stats.wins;
    sample.builds=[];
    sample.views=[];
    const keys=new Map<string,number>();
    for(const sort of ['confidence','wins','popular'] as const) {
      for(const min of minimums) {
        for(const rows of winningBuilds(stats,sort,min)) {
          sample.views.push(rows.map(({ids,wins,games,flex})=>{
            const row={items:ids.map(id=>indices.get(id)),wins,games,
              flex:flex.map(f=>({item:indices.get(f.ids[0]),wins:f.wins,games:f.games}))};
            const key=JSON.stringify(row);
            if(!keys.has(key)) keys.set(key,sample.builds.push(row)-1);
            return keys.get(key);
          }));
        }
      }
    }
  }
}
// Optional public item artwork. Network failures leave fully usable named slots.
const urls=game.items.map(item=>item.imgUrl);
for (const item of output.items) Object.assign(item,{png:'',bytes:0});
let next=0;
async function artwork(){
  while(next<urls.length){
    const i=next++;
    const url=urls[i];
    if(!url?.startsWith('https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/items/'))continue;
    const path='.build/'+game.items[i].id+'.png';
    try {
      const cache=Bun.file(path);
      if(!await cache.exists()){
        const response=await fetch(url,{signal:AbortSignal.timeout(4000),redirect:'error'});
        if(!response.ok || response.headers.get('content-type')!=='image/png')continue;
        const bytes=await response.arrayBuffer();
        if(bytes.byteLength>100000)continue;
        await Bun.write(path,bytes);
      }
      const bytes=Buffer.from(await cache.arrayBuffer());
      if (bytes.length<24 || bytes.readUInt32BE(0)!==0x89504e47 ||
          bytes.readUInt32BE(16)>512 || bytes.readUInt32BE(20)>512) continue;
      Object.assign(output.items[indices.get(game.items[i].id)!],{png:bytes.toString('base64'),bytes:bytes.length});
    }catch{continue;}
  }
}
if(process.env.MIDWAY_NO_ART!=='1')await Promise.all(Array.from({length:8},artwork));

writeFileSync(file,JSON.stringify(output));
