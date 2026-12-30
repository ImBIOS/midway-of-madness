import { useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Hammer, Plus, Search, Sparkles } from 'lucide-react';
import type { HeroEntry, MidwayDataset, ShopItemEntry } from '../types/midway';
import { getHeroAntiques } from '../engine/buildAdvisor';
import { getBaitMultiplier } from '../engine/shopAdvisor';
import { getItemDisplayName, itemMatchesSearch } from '../engine/itemRecipes';
import { cleanTooltipCopy, formatItemStatSummary } from '../utils/formatters';
import { ItemRecipeTree } from './ItemRecipeTree';

interface Props {
  dataset: MidwayDataset;
  activeHero: HeroEntry;
  trackedTargets: string[];
  onTrackAndOpenShop: (itemId: string) => void;
}

export function ItemsAntiquesView({ dataset, activeHero, trackedTargets, onTrackAndOpenShop }: Props) {
  const [scope, setScope] = useState<'hero' | 'all_antiques' | 'all_items'>('hero');
  const [search, setSearch] = useState('');

  const itemById = useMemo(() => new Map(dataset.items.map((i) => [i.id, i])), [dataset.items]);
  const heroAntiques = useMemo(() => getHeroAntiques(dataset, activeHero), [dataset, activeHero]);

  const heroItems = useMemo(
    () =>
      activeHero.itemPool
        .map((id) => itemById.get(id))
        .filter((i): i is ShopItemEntry => Boolean(i))
        .sort((a, b) => a.cost - b.cost),
    [activeHero.itemPool, itemById]
  );

  const filteredHeroAntiques = useMemo(
    () => heroAntiques.filter((a) => itemMatchesSearch(dataset, a.item, search)),
    [dataset, heroAntiques, search]
  );

  const filteredHeroItems = useMemo(
    () => heroItems.filter((i) => itemMatchesSearch(dataset, i, search)),
    [dataset, heroItems, search]
  );

  const catalogueItems = useMemo(() => {
    const matches = dataset.items.filter((i) => itemMatchesSearch(dataset, i, search));
    return scope === 'all_antiques'
      ? matches
          .filter((i) => i.isAntique)
          .sort((a, b) => b.eligibleHeroes.length - a.eligibleHeroes.length || a.cost - b.cost)
      : matches.sort((a, b) => a.name.localeCompare(b.name) || a.cost - b.cost);
  }, [dataset, scope, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-num text-xs uppercase tracking-[0.2em] text-[#e2b154]">
            Hero Item &amp; Antique Crafting Pools
          </p>
          <h2 className="mt-1 text-2xl font-bold text-[#f3ece1] sm:text-3xl">
            Antiques &amp; Hero Shop Item Pools
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#b3a8bf]">
            Every hero has a fixed Antique pool ({activeHero.name} can build {heroAntiques.length} Antiques and{' '}
            {heroItems.length} core shop items). Every recipe is shown down to its base items. Click{' '}
            <strong>Track in Shop</strong> to estimate shop odds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-white/15 bg-[#15101c] p-0.5 text-xs">
            <button
              type="button"
              aria-pressed={scope === 'hero'}
              onClick={() => setScope('hero')}
              className={`min-h-[34px] rounded-md px-3 py-1 font-medium transition ${
                scope === 'hero' ? 'bg-[#e2b154]/25 text-[#fff6e5]' : 'text-[#b3a8bf] hover:text-[#f3ece1]'
              }`}
            >
              {activeHero.name}&apos;s Pool ({heroAntiques.length + heroItems.length})
            </button>
            <button
              type="button"
              aria-pressed={scope === 'all_antiques'}
              onClick={() => setScope('all_antiques')}
              className={`min-h-[34px] rounded-md px-3 py-1 font-medium transition ${
                scope === 'all_antiques' ? 'bg-[#2dd4bf]/20 text-[#99f6e4]' : 'text-[#b3a8bf] hover:text-[#f3ece1]'
              }`}
            >
              All Antiques ({dataset.items.filter((i) => i.isAntique).length})
            </button>
            <button
              type="button"
              aria-pressed={scope === 'all_items'}
              onClick={() => setScope('all_items')}
              className={`min-h-[34px] rounded-md px-3 py-1 font-medium transition ${
                scope === 'all_items' ? 'bg-[#2dd4bf]/20 text-[#99f6e4]' : 'text-[#b3a8bf] hover:text-[#f3ece1]'
              }`}
            >
              All Items ({dataset.items.length})
            </button>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#b3a8bf]" />
            <input
              type="text"
              aria-label="Search items or their components"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search items or components..."
              className="min-h-[38px] w-60 max-w-full rounded-lg border border-white/15 bg-[#15101c] py-1.5 pl-8 pr-3 text-xs text-[#f3ece1] placeholder-[#9f93ab]"
            />
          </div>
        </div>
      </div>

      {scope === 'hero' ? (
        filteredHeroAntiques.length === 0 && filteredHeroItems.length === 0 ? (
          <div className="carnival-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5 text-sm text-[#b3a8bf]">
            <span>No Antiques or shop items for {activeHero.name} match &quot;{search}&quot;.</span>
            <button
              type="button"
              onClick={() => setSearch('')}
              className="min-h-[36px] rounded-lg border border-[#e2b154]/50 bg-[#e2b154]/15 px-3.5 py-1.5 text-xs font-semibold text-[#fff6e5]"
            >
              Clear search
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {filteredHeroAntiques.length > 0 && (
              <div className="space-y-3">
                <h3 className="flex items-center gap-2 text-lg font-bold text-[#e2b154]">
                  <Sparkles className="h-5 w-5" />
                  {activeHero.name}&apos;s Craftable Antiques ({filteredHeroAntiques.length})
                </h3>
                <div className="grid items-start gap-4 md:grid-cols-2">
                  {filteredHeroAntiques.map((plan) => {
                    const isTracked = trackedTargets.includes(plan.item.id);
                    return (
                      <article key={plan.item.id} className="carnival-panel rounded-2xl p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            {plan.item.imgUrl && (
                              <img
                                src={plan.item.imgUrl}
                                alt={plan.item.name}
                                className="h-11 w-[60px] shrink-0 rounded-lg object-cover ring-1 ring-[#e2b154]/50"
                                loading="lazy"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h4 className="text-base font-bold text-[#f3ece1]">{plan.item.name}</h4>
                                <span className="rounded bg-[#e2b154]/20 px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#e2b154]">
                                  {plan.item.cost.toLocaleString()}g
                                </span>
                                <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num text-[11px] text-[#d6cde0]">
                                  Unlocks Rd {plan.earliestRound}
                                </span>
                              </div>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                                {plan.requiresShopRecipe ? (
                                  <span className="rounded border border-[#f43f5e]/40 bg-[#f43f5e]/10 px-1.5 py-0.5 font-mono-num text-[#fda4af]">
                                    Shop Recipe Req ({dataset.shopConfig.excludedCraftableRecipeWeightMultiplier}x boost when parts
                                    owned)
                                  </span>
                                ) : (
                                  <span className="rounded border border-[#2dd4bf]/40 bg-[#2dd4bf]/10 px-1.5 py-0.5 font-mono-num text-[#5eead4]">
                                    Auto-Craftable From Inventory
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => onTrackAndOpenShop(plan.item.id)}
                            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                              isTracked
                                ? 'border-[#2dd4bf] bg-[#2dd4bf]/15 text-[#99f6e4]'
                                : 'border-[#e2b154]/40 bg-[#e2b154]/10 text-[#f5ce7a] hover:bg-[#e2b154]/20'
                            }`}
                          >
                            {isTracked ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                            <span>{isTracked ? 'Tracked' : 'Track in Shop'}</span>
                          </button>
                        </div>

                        {(() => {
                          const desc =
                            cleanTooltipCopy(plan.item.description) || formatItemStatSummary(plan.item.values);
                          return desc ? (
                            <p className="mt-2.5 text-xs leading-relaxed text-[#cfc6da]">{desc}</p>
                          ) : null;
                        })()}

                        <div className="mt-3 rounded-xl border border-white/10 bg-[#100c15] p-2.5">
                          <div className="mb-1.5 flex items-center gap-1 text-[11px] uppercase tracking-wider text-[#b3a8bf]">
                            <Hammer className="h-3 w-3 text-[#e2b154]" /> Full Recipe
                          </div>
                          <ItemRecipeTree dataset={dataset} item={plan.item} />
                          {plan.cheapestBait && (
                            <p className="mt-2 border-t border-white/10 pt-2 text-[11px] leading-relaxed text-[#cfc6da]">
                              <strong className="text-[#2dd4bf]">
                                Best bait: {getItemDisplayName(plan.cheapestBait)} (
                                {plan.cheapestBait.cost.toLocaleString()}g).
                              </strong>{' '}
                              Owning a direct component multiplies this Antique&apos;s shop weight{' '}
                              {getBaitMultiplier(plan.item, dataset.shopConfig).toFixed(2)}x.{' '}
                              {plan.components.length > 1
                                ? 'Every direct component gives the same boost, so the cheapest one costs you least.'
                                : 'This is its only direct component.'}{' '}
                              It improves the odds but does not guarantee the offer, which can appear from Round{' '}
                              {plan.earliestRound}.
                            </p>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}

            {filteredHeroItems.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-lg font-bold text-[#2dd4bf]">
                  {activeHero.name}&apos;s Standard Shop Pool ({filteredHeroItems.length})
                </h3>
                <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredHeroItems.map((it) => (
                    <div key={it.id} className="carnival-panel min-w-0 rounded-xl p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          {it.imgUrl && (
                            <img src={it.imgUrl} alt="" className="h-8 w-11 shrink-0 rounded object-cover ring-1 ring-white/15" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#f3ece1]">{getItemDisplayName(it)}</div>
                            <div className="font-mono-num text-[11px] text-[#e2b154]">{it.cost.toLocaleString()}g</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onTrackAndOpenShop(it.id)}
                          className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-[#d6cde0] hover:border-[#2dd4bf]/50 hover:text-[#5eead4]"
                        >
                          <span>Shop</span>
                          <ArrowUpRight className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="mt-2.5 border-t border-white/10 pt-2.5">
                        <ItemRecipeTree dataset={dataset} item={it} compact />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      ) : catalogueItems.length === 0 ? (
        <div className="carnival-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5 text-sm text-[#b3a8bf]">
          <span>No {scope === 'all_antiques' ? 'Antiques' : 'items'} match &quot;{search}&quot;.</span>
          <button
            type="button"
            onClick={() => setSearch('')}
            className="min-h-[36px] rounded-lg border border-[#e2b154]/50 bg-[#e2b154]/15 px-3.5 py-1.5 text-xs font-semibold text-[#fff6e5]"
          >
            Clear search
          </button>
        </div>
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2">
          {catalogueItems.map((item) => {
            const heroCanBuild = item.eligibleHeroes.includes(activeHero.internalName);
            const isTracked = trackedTargets.includes(item.id);
            return (
              <article
                key={item.id}
                className={`rounded-2xl p-4 ${heroCanBuild ? 'carnival-panel-gold' : 'carnival-panel'}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-auto basis-52 items-center gap-3">
                    {item.imgUrl && (
                      <img
                        src={item.imgUrl}
                        alt={item.name}
                        className="h-10 w-14 shrink-0 rounded-lg object-cover ring-1 ring-[#e2b154]/45"
                        loading="lazy"
                      />
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-base font-bold text-[#f3ece1]">{getItemDisplayName(item)}</h4>
                      <span className="font-mono-num text-xs text-[#e2b154]">{item.eventOnly ? 'Event item' : `${item.cost.toLocaleString()}g`}</span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num text-[11px] text-[#b3a8bf]">
                        {item.eligibleHeroes.length > 0
                          ? `${item.eligibleHeroes.length}/${dataset.heroes.length} heroes`
                          : 'No hero shop pool'}
                      </span>
                      {item.isLimitedTimePool && (
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[11px] text-[#d6cde0]">
                          Limited-time offer pool
                        </span>
                      )}
                    </div>
                  </div>
                  {heroCanBuild ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-[#2dd4bf]/15 px-2 py-0.5 font-mono-num text-[11px] font-semibold text-[#5eead4]">
                        Eligible on {activeHero.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => onTrackAndOpenShop(item.id)}
                        className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                          isTracked
                            ? 'border-[#2dd4bf] bg-[#2dd4bf]/15 text-[#99f6e4]'
                            : 'border-[#e2b154]/40 bg-[#e2b154]/10 text-[#f5ce7a] hover:bg-[#e2b154]/20'
                        }`}
                      >
                        {isTracked ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                        <span>{isTracked ? 'Tracked' : 'Track in Shop'}</span>
                      </button>
                    </div>
                  ) : (
                    <span className="rounded-md bg-[#f43f5e]/10 px-2 py-0.5 font-mono-num text-[11px] text-[#fda4af]">
                      Outside {activeHero.name}&apos;s shop pool
                    </span>
                  )}
                </div>
                {(() => {
                  const desc = cleanTooltipCopy(item.description) || formatItemStatSummary(item.values);
                  return desc ? <p className="mt-2 text-xs leading-relaxed text-[#cfc6da]">{desc}</p> : null;
                })()}
                <div className="mt-3 rounded-xl border border-white/10 bg-[#100c15] p-2.5">
                  <ItemRecipeTree dataset={dataset} item={item} />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
