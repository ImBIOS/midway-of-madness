import { useMemo, useState } from 'react';
import type { HeroEntry, MidwayDataset } from '../types/midway';
import { buildTable, minimums, sizes, winningBuilds, type BuildSort } from '../engine/winningBuilds';
import { rate, type Cohort } from '../engine/inventoryRanks';
import { formatInterval } from '../engine/draftStats';
import { getItemDisplayName } from '../engine/itemRecipes';
import { ItemRecipeTree } from './ItemRecipeTree';

interface Props {
  dataset: MidwayDataset;
  hero: HeroEntry;
  cohort: Cohort;
  track: (ids:string[])=>void;
  targets: string[];
  owned: string[];
}

export function WinningBuilds({dataset,hero,cohort,track,targets,owned}:Props) {
  const [min,setMin]=useState(2);
  const [sort,setSort]=useState<BuildSort>('confidence');
  const [size,setSize]=useState(6);
  const sample=dataset.inventories?.heroes[hero.internalName];
  const table=useMemo(()=>buildTable(sample,cohort),[sample,cohort]);
  const groups=useMemo(()=>winningBuilds(table,sort,min),[table,sort,min]);
  const selected=groups.findIndex((group,i)=>sizes[i]<=size && group.length);
  const items=new Map(dataset.items.map(i=>[i.id,i]));
  const control='max-w-full rounded-lg border border-white/15 bg-[#17121d] px-2 py-1.5 text-xs text-white';
  if(!sample) return null;
  return <section aria-label="Winning builds" className="carnival-panel mb-4 rounded-2xl p-4 text-xs leading-relaxed text-[#cdc5d5]">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-base font-bold text-[#ffe29a]">{hero.name} · Winning builds</h2>
      <div className="flex flex-wrap gap-2">
        <select className={control} aria-label="Build size" value={size} onChange={e=>setSize(+e.target.value)}>
          {sizes.map(s=><option key={s} value={s}>{s===6?'Full inventory':s+'-item core'}</option>)}
        </select>
        <select className={control} aria-label="Build order" value={sort} onChange={e=>setSort(e.target.value as BuildSort)}>
          <option value="confidence">95% lower bound</option><option value="wins">Win rate</option><option value="popular">Most wins</option>
        </select>
        <select className={control} aria-label="Minimum build games" value={min} onChange={e=>setMin(+e.target.value)}>
          {minimums.map(n=><option key={n} value={n}>{n}+ games</option>)}
        </select>
      </div>
    </div>
    <p>{cohort==='all'?'All runs':cohort==='longRuns'?'35+ minutes':'Rank tier 70+'} · {table.wins} wins in {table.games} fully mapped six-slot inventories. Change match group above.</p>
    {selected<0 ? <p>No winning combinations meet this minimum. Try fewer games or another group.</p> :
      <>{sizes[selected]!==size && <p className="text-[#ffe29a]">No qualifying {size}-item combinations. Showing {sizes[selected]}-item cores.</p>}
      <div className="my-2 grid gap-2 md:grid-cols-3">
        {groups[selected].map((row,index)=>{
          const pending=owned.slice();
          const tracked=targets.slice().sort().join('|')===row.ids.join('|');
          const renderItem=(id:string,i:number,slot:boolean)=>{
            const item=items.get(id);
            if(!item) return null;
            const held=slot ? pending.indexOf(id) : -1;
            if(held>=0)pending.splice(held,1);
            return <details key={i} className="min-w-0 rounded-lg bg-white/5 p-1 open:col-span-3">
              <summary className="cursor-pointer text-center text-[11px] text-white">
                {item.imgUrl && <img className="mx-auto rounded" src={item.imgUrl} loading="lazy" alt="" width="46" height="34"/>}
                {held>=0?'✓ ':''}{getItemDisplayName(item)}
              </summary><ItemRecipeTree dataset={dataset} item={item} compact/>
            </details>;
          };
          return <article key={row.ids.join('|')} className="min-w-0 rounded-xl border border-white/10 bg-black/20 p-3">
            <div className="flex justify-between font-bold"><span>#{index+1} · {row.wins}/{row.games} wins</span><span className="text-[#5eead4]">{rate(row)}</span></div>
            <p>{formatInterval(row.wins,row.games)}</p>
            <div className="my-2 grid grid-cols-3 gap-1">{row.ids.map((id,i)=>renderItem(id,i,true))}</div>
            <button className="rounded-lg bg-[#5eead4]/10 px-2 py-1 font-bold text-[#5eead4]" onClick={()=>track(row.ids)}>{tracked?'✓ Tracked · Open shop':'Track this build'}</button>
            {!!row.flex.length && <div className="mt-2"><strong>Flex options · with this core</strong>
              {row.flex.map((f,i)=><div key={i} className="mt-1 flex flex-wrap items-center justify-between gap-1">
                {renderItem(f.ids[0],i,false)}<span>{f.wins}/{f.games} wins · {rate(f)}</span>
                <button className="text-[#5eead4]" onClick={()=>track([...row.ids,...f.ids].sort())}>Track with core</button>
              </div>)}</div>}
          </article>;
        })}
      </div></>}
    <p>Final slots, in no particular order. Ties may extend beyond the three shown. Small samples are uncertain. Tracking replaces this hero’s targets. The shop plans four missing goals at a time. Select an item for its recipe.</p>
  </section>;
}
