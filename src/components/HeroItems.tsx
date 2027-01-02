import { useState } from 'react';
import type { HeroEntry, MidwayDataset } from '../types/midway';
import { inventoryRanks, rate, selectCounts, type Cohort } from '../engine/inventoryRanks';
import { formatInterval } from '../engine/draftStats';
import { getItemDisplayName } from '../engine/itemRecipes';
import { ItemRecipeTree } from './ItemRecipeTree';

type Props = {
  dataset: MidwayDataset; hero: HeroEntry; targets: string[]; toggle: (id: string) => void;
};

export function HeroItems({ dataset, hero, targets, toggle }: Props) {
  const [group, setGroup] = useState<Cohort>('all');
  const [sort, setSort] = useState('confidence');
  const [poolOnly, setPoolOnly] = useState(false);
  const [all, setAll] = useState(false);
  const snapshot = dataset.inventories;
  const sample = snapshot?.heroes[hero.internalName];
  const pool = new Set([...hero.antiquePool, ...hero.itemPool]);
  const rows = inventoryRanks(dataset, hero, group).filter(r => !poolOnly || pool.has(r.item.id));
  if (sort === 'wins') rows.sort((a,b) => b.fraction-a.fraction || b.games-a.games);
  if (sort === 'popular') rows.sort((a,b) => b.games-a.games);
  const baseline = sample && selectCounts(sample, group);
  const select = 'max-w-full rounded-lg border border-white/15 bg-[#17121d] px-2 py-1.5 text-xs text-white';
  return <section aria-label="Hero item rankings" className="carnival-panel mb-4 rounded-2xl p-4 text-xs leading-relaxed text-[#cdc5d5]">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-base font-bold text-[#ffe29a]">{hero.name} · Item rankings</h2>
      <div className="flex flex-wrap items-center gap-2">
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
    <div className="my-2 grid gap-2 md:grid-cols-3">
      {rows.slice(0, all ? rows.length : 3).map((row,i) => <article key={row.item.id} className="min-w-0 rounded-xl border border-white/10 bg-black/20 p-2.5">
        <div className="flex items-center gap-2">
          <strong className="text-[#ffe29a]">#{i+1}</strong>
          {row.item.imgUrl && <img src={row.item.imgUrl} loading="lazy" alt="" width="32" height="24" className="rounded" />}
          <strong className="min-w-0 text-sm text-white">{getItemDisplayName(row.item)}</strong>
          <strong className="ml-auto text-base text-[#5eead4]">{rate(row)}</strong>
        </div>
        <div className="mt-1">{row.wins}/{row.games} wins · {formatInterval(row.wins,row.games)}</div>
        <div className="mt-1.5 h-1 overflow-hidden rounded bg-white/10" aria-hidden><div className="h-full bg-[#5eead4]" style={{width: rate(row)}} /></div>
        <div className="mt-2 flex items-start justify-between gap-2">
          <details className="min-w-0"><summary className="cursor-pointer text-[#ffe29a]">{row.item.cost}g · Recipe</summary>
            <ItemRecipeTree dataset={dataset} item={row.item} compact />
          </details>
          {pool.has(row.item.id) && <button className="shrink-0 text-[#5eead4]" aria-pressed={targets.includes(row.item.id)}
            onClick={() => toggle(row.item.id)}>{targets.includes(row.item.id) ? '✓ Tracked' : '+ Track'}</button>}
        </div>
      </article>)}
    </div>
    {rows.length > 3 && <button className="mr-3 font-semibold text-[#5eead4] underline" onClick={()=>setAll(!all)}>{all ? 'Show top 3' : 'See all '+rows.length+' items'}</button>}
    {snapshot && <span>Across {snapshot.matches.toLocaleString()} matches · {snapshot.generatedAt.slice(0,10)} UTC. {sort === 'confidence' && 'The lower bound discounts small samples. '}Longer runs allow expensive items. Final inventory cannot prove a purchase caused a win.</span>}
  </section>;
}
