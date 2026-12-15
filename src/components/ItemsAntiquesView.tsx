import { useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2, Hammer, Plus, Search, Sparkles } from 'lucide-react';
import type { HeroEntry, MidwayDataset, ShopItemEntry } from '../types/midway';
import { getHeroAntiques } from '../engine/buildAdvisor';
import { cleanTooltipCopy, formatItemStatSummary } from '../utils/formatters';

interface Props {
  dataset: MidwayDataset;
  activeHero: HeroEntry;
  trackedTargets: string[];
  onTrackAndOpenShop: (itemId: string) => void;
}

export function ItemsAntiquesView({ dataset, activeHero, trackedTargets, onTrackAndOpenShop }: Props) {
  const [scope, setScope] = useState<'hero' | 'all_antiques'>('hero');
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

  const q = search.trim().toLowerCase();

  const filteredHeroAntiques = useMemo(
    () =>
      heroAntiques.filter(
        (a) => !q || a.item.name.toLowerCase().includes(q) || a.item.description.toLowerCase().includes(q)
      ),
    [heroAntiques, q]
  );

  const filteredHeroItems = useMemo(
    () => heroItems.filter((i) => !q || i.name.toLowerCase().includes(q)),
    [heroItems, q]
  );

  const allAntiques = useMemo(
    () =>
      dataset.items
        .filter((i) => i.isAntique)
        .filter((i) => !q || i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q))
        .sort((a, b) => b.eligibleHeroes.length - a.eligibleHeroes.length || a.cost - b.cost),
    [dataset.items, q]
  );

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
            {heroItems.length} core shop items). Click <strong>Track in Shop</strong> to calculate live bait odds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-white/15 bg-[#15101c] p-0.5 text-xs">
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
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#b3a8bf]" />
            <input
              type="text"
              aria-label="Search antiques, items, or recipes"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search items or recipes..."
              className="min-h-[38px] w-52 rounded-lg border border-white/15 bg-[#15101c] py-1.5 pl-8 pr-3 text-xs text-[#f3ece1] placeholder-[#9f93ab]"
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
                <div className="grid gap-4 md:grid-cols-2">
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
                                    Shop Recipe Req (8x boost when parts owned)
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
                          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] uppercase tracking-wider text-[#b3a8bf]">
                            <span className="flex items-center gap-1">
                              <Hammer className="h-3 w-3 text-[#e2b154]" /> Recipe Components
                            </span>
                            {plan.cheapestBait && (
                              <span className="font-mono-num text-[#2dd4bf]">
                                Best Bait: {plan.cheapestBait.name} ({plan.cheapestBait.cost}g)
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {plan.components.map((c, idx) => (
                              <span
                                key={`${c.id}-${idx}`}
                                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-[#f3ece1]"
                              >
                                {c.imgUrl && <img src={c.imgUrl} alt="" className="h-3.5 w-5 rounded-sm object-cover" />}
                                <span>{c.name}</span>
                                <span className="font-mono-num text-[11px] text-[#b3a8bf]">{c.cost}g</span>
                              </span>
                            ))}
                            {plan.recipeCost > 0 && (
                              <span className="rounded-md border border-[#e2b154]/30 bg-[#e2b154]/10 px-2 py-1 font-mono-num text-[11px] text-[#e2b154]">
                                + Recipe ({plan.recipeCost}g)
                              </span>
                            )}
                          </div>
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
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredHeroItems.map((it) => (
                    <div
                      key={it.id}
                      className="carnival-panel flex items-center justify-between gap-2 rounded-xl p-3"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {it.imgUrl && (
                          <img src={it.imgUrl} alt="" className="h-8 w-11 shrink-0 rounded object-cover ring-1 ring-white/15" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-[#f3ece1]">{it.name}</div>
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
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      ) : allAntiques.length === 0 ? (
        <div className="carnival-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5 text-sm text-[#b3a8bf]">
          <span>No Antiques match &quot;{search}&quot;.</span>
          <button
            type="button"
            onClick={() => setSearch('')}
            className="min-h-[36px] rounded-lg border border-[#e2b154]/50 bg-[#e2b154]/15 px-3.5 py-1.5 text-xs font-semibold text-[#fff6e5]"
          >
            Clear search
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {allAntiques.map((item) => {
            const heroCanBuild = activeHero.antiquePool.includes(item.id);
            return (
              <article
                key={item.id}
                className={`rounded-2xl p-4 ${heroCanBuild ? 'carnival-panel-gold' : 'carnival-panel opacity-85'}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {item.imgUrl && (
                      <img
                        src={item.imgUrl}
                        alt={item.name}
                        className="h-10 w-14 shrink-0 rounded-lg object-cover ring-1 ring-[#e2b154]/45"
                        loading="lazy"
                      />
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-base font-bold text-[#f3ece1]">{item.name}</h4>
                      <span className="font-mono-num text-xs text-[#e2b154]">{item.cost.toLocaleString()}g</span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num text-[11px] text-[#b3a8bf]">
                        {item.eligibleHeroes.length}/31 heroes
                      </span>
                    </div>
                  </div>
                  {heroCanBuild ? (
                    <span className="rounded-md bg-[#2dd4bf]/15 px-2 py-0.5 font-mono-num text-[11px] font-semibold text-[#5eead4]">
                      Eligible on {activeHero.name}
                    </span>
                  ) : (
                    <span className="rounded-md bg-[#f43f5e]/10 px-2 py-0.5 font-mono-num text-[11px] text-[#fda4af]">
                      Not on {activeHero.name}
                    </span>
                  )}
                </div>
                {(() => {
                  const desc = cleanTooltipCopy(item.description) || formatItemStatSummary(item.values);
                  return desc ? <p className="mt-2 text-xs leading-relaxed text-[#cfc6da]">{desc}</p> : null;
                })()}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
