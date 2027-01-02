import { WinningBuilds } from './WinningBuilds';
import { useState } from 'react';
import type { HeroEntry, MidwayDataset } from '../types/midway';
import { inventoryRanks, rate, selectCounts, type Cohort } from '../engine/inventoryRanks';
import { formatInterval, winInterval } from '../engine/draftStats';
import { getItemDisplayName } from '../engine/itemRecipes';
import { ItemRecipeTree } from './ItemRecipeTree';

type Props = {
  trackBuild?: (ids:string[])=>void; owned?: string[];
  choose: (id: string) => void;
  hasShop: boolean;
  dataset: MidwayDataset; hero: HeroEntry; targets: string[]; toggle: (id: string) => void;
};

export function HeroItems({ dataset, hero, targets, toggle, choose, hasShop, trackBuild, owned }: Props) {
  const [group, setGroup] = useState<Cohort>('all');
  const [sort, setSort] = useState('confidence');
  const [poolOnly, setPoolOnly] = useState(false);
  const [all, setAll] = useState(false);
  const snapshot = dataset.inventories;
  const sample = snapshot?.heroes[hero.internalName];
  const pool = new Set([...hero.antiquePool, ...hero.itemPool]);
  const rows = inventoryRanks(dataset, hero, group).filter(r => !poolOnly || pool.has(r.item.id));
  const byId = new Map(rows.map(r => [r.item.id,r.item]));
  if (sort === 'wins') rows.sort((a,b) => b.fraction-a.fraction || b.games-a.games);
  if (sort === 'popular') rows.sort((a,b) => b.games-a.games);
  const baseline = sample && selectCounts(sample, group);
  const select = 'max-w-full rounded-lg border border-white/15 bg-[#17121d] px-2 py-1.5 text-xs text-white';
  return <><section aria-label="Hero item rankings" className="carnival-panel mb-4 rounded-2xl p-4 text-xs leading-relaxed text-[#cdc5d5]">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-bold text-[#ffe29a]">{hero.name} · Item rankings</h2>
        {hasShop && <button className="text-[#5eead4] underline" onClick={()=>{
          const card = document.getElementById('shop-decision');
          card?.focus({preventScroll:true});
          card?.scrollIntoView({block:'center'});
        }}>Jump to decision ↓</button>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Rank items for hero" className={select} value={hero.internalName} onChange={e => choose(e.target.value)}>
          {dataset.heroes.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(h =>
            <option key={h.id} value={h.internalName}>{h.name}</option>)}
        </select>
        <select aria-label="Sort items" className={select} value={sort} onChange={e => setSort(e.target.value)}>
          <option value="confidence">95% lower bound</option><option value="wins">Win rate</option><option value="popular">Most held</option>
        </select>
        <select aria-label="Match group" className={select} value={group} onChange={e => setGroup(e.target.value as Cohort)}>
          <option value="all">All runs</option><option value="longRuns">35+ minutes</option><option value="highRank">Rank tier 70+</option>
        </select>
        <label><input type="checkbox" checked={poolOnly} onChange={e=>setPoolOnly(e.target.checked)} /> Hero pool only</label>
      </div>
    </div>
    {baseline && baseline.games > 0 && <p>{baseline.wins}/{baseline.games} hero wins ({rate(baseline)}) · {rows.length} observed items · OpenDota final inventories</p>}
    {!rows.length && <p className="mt-2">No observed items for this selection. No ranking available.</p>}
    <div className="my-2 grid gap-1 md:grid-cols-3 md:gap-2">
      {rows.slice(0, all ? rows.length : 3).map((row,i) => <article key={row.item.id} className="min-w-0 rounded-xl border border-white/10 bg-black/20 px-2.5 py-1 md:py-2.5">
        <div className="flex items-center gap-2">
          <strong className="text-[#ffe29a]">#{i+1}</strong>
          {row.item.imgUrl && <img src={row.item.imgUrl} loading="lazy" alt="" width="32" height="24" className="rounded" />}
          <strong className="min-w-0 text-sm text-white">{getItemDisplayName(row.item)}</strong>
          <strong className="ml-auto text-base text-[#5eead4]">{rate(row)}</strong>
        </div>
        <div className="mt-1">{row.wins}/{row.games} wins · {formatInterval(row.wins,row.games)}</div>
        <div className="mt-1.5 hidden h-1 md:block overflow-hidden rounded bg-white/10" aria-hidden><div className="h-full bg-[#5eead4]" style={{width: rate(row)}} /></div>
        <div className="mt-0.5 md:mt-2 flex items-start justify-between gap-2">
          <details className="min-w-0"><summary className="cursor-pointer text-[#ffe29a]">{row.item.cost}g · Recipe</summary>
            <ItemRecipeTree dataset={dataset} item={row.item} compact />
          </details>
          {pool.has(row.item.id) && <button className="shrink-0 text-[#5eead4]" aria-pressed={targets.includes(row.item.id)}
            onClick={() => toggle(row.item.id)}>{targets.includes(row.item.id) ? '✓ Tracked' : '+ Track'}</button>}
        </div>
      </article>)}
    </div>
    {rows.length > 3 && <button className="mr-3 font-semibold text-[#5eead4] underline" onClick={()=>setAll(!all)}>{all ? 'Show top 3' : 'See all '+rows.length+' items'}</button>}
    {sample && group === 'all' && <details className="my-2">
      <summary className="cursor-pointer text-[#ffe29a]">Compare item pairs</summary>
      <p>Top pairs by lower 95% bound. Both items occupied final slots in the same hero’s inventory.</p>
      {Object.entries(sample.pairs).flatMap(([key, counts]) => {
        const items = key.split('|').map(id => byId.get(id));
        const [left, right] = items;
        const bounds = winInterval(counts.wins, counts.games);
        return left && right && bounds ? [{key,left,right,counts,low:bounds.low}] : [];
      }).sort((a,b) => b.low-a.low || b.counts.games-a.counts.games).slice(0,5).map(({key,left,right,counts}) =>
        <details className="my-1 border-b border-white/10 py-1" key={key}>
          <summary className="cursor-pointer">{getItemDisplayName(left)} + {getItemDisplayName(right)} · {counts.wins}/{counts.games} wins · {rate(counts)} · {formatInterval(counts.wins,counts.games)}</summary>
          <ItemRecipeTree dataset={dataset} item={left} compact />
          <ItemRecipeTree dataset={dataset} item={right} compact />
        </details>)}
    </details>}
    {!!snapshot?.sample.purchaseChecks && <details className="my-2">
      <summary className="cursor-pointer text-[#ffe29a]">Timed purchases · {snapshot.sample.purchaseLogs ?? 0}/{snapshot.sample.purchaseChecks} checked players had mapped logs</summary>
      <p>First recorded purchase per player, across all runs. A purchase log does not list rejected offers.</p>
      {Object.entries(sample?.purchases ?? {}).sort(([,a],[,b])=>b.games-a.games).map(([id,stat])=>{
        const item = dataset.items.find(i=>i.id===id);
        return item && <details key={id}>
          <summary>{getItemDisplayName(item)} · {stat.wins}/{stat.games} wins · mean first purchase {(stat.firstSeconds/stat.games/60).toFixed(1)} min</summary>
          <ItemRecipeTree dataset={dataset} item={item} compact />
        </details>;
      })}
      {!sample?.purchases && <p>No timed records for {hero.name}.</p>}
    </details>}
    {snapshot && <span>Across {snapshot.matches.toLocaleString()} matches · {snapshot.generatedAt.slice(0,10)} UTC. {group !== 'all' && 'Filters apply to this table. The planner uses all runs. '}{sort === 'confidence' && 'The lower bound discounts small samples. '}Longer runs allow expensive items. Final inventory cannot prove a purchase caused a win.</span>}
  </section>
  {trackBuild && <WinningBuilds dataset={dataset} hero={hero} cohort={group} targets={targets} owned={owned ?? []} track={trackBuild}/>}
  </>;
}
