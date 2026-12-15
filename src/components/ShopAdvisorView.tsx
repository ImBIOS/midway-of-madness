import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Coins,
  Dices,
  Flame,
  Pin,
  Plus,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import type { HeroEntry, MidwayDataset, RunContext, ShopItemEntry } from '../types/midway';
import {
  evaluateShopSituation,
  type ShopActionVerdict,
  type ShopSituationInput,
} from '../engine/shopAdvisor';

interface Props {
  dataset: MidwayDataset;
  ctx: RunContext;
  activeHero: HeroEntry;
  trackedTargets: string[];
  onToggleTarget: (itemId: string) => void;
  onUpdateContext: (patch: Partial<RunContext>) => void;
}

const VERDICT_STYLE: Record<ShopActionVerdict, { bg: string; label: string }> = {
  BUY_NOW: { bg: 'border-[#2dd4bf]/45 bg-[#2dd4bf]/12 text-[#5eead4]', label: 'BUY NOW' },
  CRAFT: { bg: 'border-[#2dd4bf]/55 bg-[#2dd4bf]/18 text-[#99f6e4]', label: 'CRAFT NOW' },
  PIN: { bg: 'border-[#e2b154]/50 bg-[#e2b154]/14 text-[#f5ce7a]', label: 'PIN IT' },
  DANGER_TRAP: { bg: 'border-[#f43f5e]/55 bg-[#f43f5e]/15 text-[#fda4af]', label: 'SKIP TRAP' },
  REROLL: { bg: 'border-[#f59e0b]/45 bg-[#f59e0b]/12 text-[#fcd34d]', label: 'REROLL' },
  HOLD_GOLD: { bg: 'border-white/15 bg-white/5 text-[#d6cde0]', label: 'HOLD GOLD' },
  SKIP: { bg: 'border-white/10 bg-white/[0.03] text-[#a69bb0]', label: 'SKIP' },
};

export function ShopAdvisorView({
  dataset,
  ctx,
  activeHero,
  trackedTargets,
  onToggleTarget,
  onUpdateContext,
}: Props) {
  const itemById = useMemo(() => new Map(dataset.items.map((i) => [i.id, i])), [dataset.items]);

  const heroAntiques = useMemo(
    () =>
      activeHero.antiquePool
        .map((id) => itemById.get(id))
        .filter((i): i is ShopItemEntry => Boolean(i))
        .sort((a, b) => a.cost - b.cost),
    [activeHero.antiquePool, itemById]
  );

  const heroCoreItems = useMemo(
    () =>
      activeHero.itemPool
        .map((id) => itemById.get(id))
        .filter((i): i is ShopItemEntry => Boolean(i))
        .sort((a, b) => a.cost - b.cost),
    [activeHero.itemPool, itemById]
  );

  const effectiveTargets = useMemo(() => {
    const valid = trackedTargets.filter(
      (id) => activeHero.antiquePool.includes(id) || activeHero.itemPool.includes(id)
    );
    if (valid.length > 0) return valid;
    const defaults: string[] = [];
    if (heroAntiques[0]) defaults.push(heroAntiques[0].id);
    const firstCraftableCore = heroCoreItems.find((i) => i.components.length > 0) ?? heroCoreItems[0];
    if (firstCraftableCore) defaults.push(firstCraftableCore.id);
    return defaults;
  }, [trackedTargets, activeHero, heroAntiques, heroCoreItems]);

  const [ownedComponents, setOwnedComponents] = useState<string[]>([]);
  const [offeredSlots, setOfferedSlots] = useState<string[]>([]);
  const [discountedId, setDiscountedId] = useState<string | null>(null);
  const [ltoType, setLtoType] = useState<ShopSituationInput['ltoType']>('souvenir');
  const [ltoItemId, setLtoItemId] = useState<string>('item_force_staff');
  const [ltoCost, setLtoCost] = useState<number>(1600);
  const [scrollWorthBuying, setScrollWorthBuying] = useState<boolean>(false);

  const relevantComponents = useMemo(() => {
    const compSet = new Set<string>();
    for (const tId of effectiveTargets) {
      const it = itemById.get(tId);
      if (it) {
        for (const c of it.components) compSet.add(c);
      }
    }
    return [...compSet]
      .map((id) => itemById.get(id))
      .filter((i): i is ShopItemEntry => Boolean(i))
      .sort((a, b) => a.cost - b.cost);
  }, [effectiveTargets, itemById]);

  const report = useMemo(
    () =>
      evaluateShopSituation(dataset, ctx, {
        targetItemIds: effectiveTargets,
        ownedComponentIds: ownedComponents,
        offeredSlotItemIds: offeredSlots,
        discountedItemId: discountedId,
        ltoType,
        ltoItemId: ltoType === 'item' ? ltoItemId : null,
        ltoCost,
        scrollWorthBuying,
      }),
    [dataset, ctx, effectiveTargets, ownedComponents, offeredSlots, discountedId, ltoType, ltoItemId, ltoCost, scrollWorthBuying]
  );

  const toggleOwned = (id: string) =>
    setOwnedComponents((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const toggleOffered = (id: string) =>
    setOfferedSlots((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : [...prev.slice(1), id]
    );

  const ltoPoolItems = useMemo(
    () => dataset.items.filter((i) => i.isLimitedTimePool).sort((a, b) => a.name.localeCompare(b.name)),
    [dataset.items]
  );

  const cfg = dataset.shopConfig;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-num text-xs uppercase tracking-[0.2em] text-[#e2b154]">
            Valve dark_carnival_game_mode.vdata Engine
          </p>
          <h2 className="mt-1 text-2xl font-bold text-[#f3ece1] sm:text-3xl">
            Live Shop Advisor for {activeHero.name}
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#a69bb0]">
            Computes exact roll weights directly from Valve&apos;s shop constants ({cfg.upgradeWeightMultiplier}x upgrade
            bait, {cfg.skippedAffordableWeightMultiplier}x skipped-affordable penalty, Round {ctx.round} cap{' '}
            {report.roundConfig.shopMaxItemCost.toLocaleString()}g).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono-num text-xs">
          <div className="rounded-lg border border-[#e2b154]/30 bg-[#191421] px-3 py-2">
            <span className="text-[#a69bb0]">Next Reroll: </span>
            <strong className="text-[#e2b154]">{report.nextRerollCost}g</strong>
          </div>
          <div className="rounded-lg border border-[#2dd4bf]/30 bg-[#191421] px-3 py-2">
            <span className="text-[#a69bb0]">Legendary Affix: </span>
            <strong className="text-[#2dd4bf]">{report.affixOdds.legendaryPct}%</strong>
          </div>
          <div className="rounded-lg border border-[#f43f5e]/30 bg-[#191421] px-3 py-2">
            <span className="text-[#a69bb0]">Extra Life: </span>
            <strong className="text-[#fda4af]">{report.lifePrice}g</strong>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-5">
          <div className="carnival-panel rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-semibold text-[#f3ece1]">
                <Sparkles className="h-4 w-4 text-[#e2b154]" />
                1. Target Items ({activeHero.name}&apos;s Pool)
              </h3>
              <span className="font-mono-num text-[11px] text-[#a69bb0]">
                {effectiveTargets.length} tracked
              </span>
            </div>
            <p className="mt-1 text-xs text-[#a69bb0]">
              Bait only <strong>one</strong> target at a time for maximum 12x / 9.25x weight concentration.
            </p>

            <div className="mt-3">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#e2b154]">
                Eligible Antiques ({heroAntiques.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {heroAntiques.map((it) => {
                  const active = effectiveTargets.includes(it.id);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => onToggleTarget(it.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition ${
                        active
                          ? 'border-[#e2b154] bg-[#e2b154]/20 text-[#fff6e5]'
                          : 'border-white/10 bg-white/[0.03] text-[#c7bdd0] hover:border-[#e2b154]/40'
                      }`}
                    >
                      {active ? <CheckCircle2 className="h-3 w-3 text-[#e2b154]" /> : <Plus className="h-3 w-3 opacity-60" />}
                      <span>{it.name}</span>
                      <span className="font-mono-num text-[10px] text-[#a69bb0]">{it.cost}g</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#2dd4bf]">
                Standard Hero Shop Pool ({heroCoreItems.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {heroCoreItems.map((it) => {
                  const active = effectiveTargets.includes(it.id);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => onToggleTarget(it.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition ${
                        active
                          ? 'border-[#2dd4bf] bg-[#2dd4bf]/15 text-[#e6fffb]'
                          : 'border-white/10 bg-white/[0.03] text-[#c7bdd0] hover:border-[#2dd4bf]/40'
                      }`}
                    >
                      {it.imgUrl && <img src={it.imgUrl} alt="" className="h-3.5 w-5 rounded-sm object-cover" />}
                      <span>{it.name}</span>
                      <span className="font-mono-num text-[10px] text-[#a69bb0]">{it.cost}g</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="carnival-panel rounded-2xl p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-base font-semibold text-[#f3ece1]">
              <Coins className="h-4 w-4 text-[#2dd4bf]" />
              2. Components You Already Own
            </h3>
            <p className="mt-1 text-xs text-[#a69bb0]">
              Click any component already in your inventory to activate Valve&apos;s live 12x / 9.25x weight simulation.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {relevantComponents.length === 0 ? (
                <span className="text-xs text-[#7a6f85]">Select a craftable item above to see its components.</span>
              ) : (
                relevantComponents.map((comp) => {
                  const owned = ownedComponents.includes(comp.id);
                  return (
                    <button
                      key={comp.id}
                      type="button"
                      onClick={() => toggleOwned(comp.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                        owned
                          ? 'border-[#2dd4bf] bg-[#2dd4bf]/20 text-[#99f6e4]'
                          : 'border-white/10 bg-white/[0.03] text-[#c7bdd0] hover:border-white/25'
                      }`}
                    >
                      {comp.imgUrl && <img src={comp.imgUrl} alt="" className="h-3.5 w-5 rounded-sm object-cover" />}
                      <span>{comp.name}</span>
                      <span className="font-mono-num text-[10px] opacity-75">{comp.cost}g</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="carnival-panel rounded-2xl p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-base font-semibold text-[#f3ece1]">
              <ShoppingBag className="h-4 w-4 text-[#e2b154]" />
              3. What&apos;s Offered In Your Shop Right Now?
            </h3>

            <div className="mt-3 space-y-3">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs text-[#a69bb0]">
                  <span>Limited-Time Offer (-{cfg.limitedTimeDiscountPct}% off, unpinnable)</span>
                  <span className="font-mono-num text-[10px] text-[#e2b154]">
                    Odds: Item {report.ltoSlotProbabilities.itemPct}% · Shard {report.ltoSlotProbabilities.shardPct}% · Souv {report.ltoSlotProbabilities.souvenirPct}%
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['souvenir', 'Souvenir'],
                      ['shard', 'Aghs Shard'],
                      ['upgrader', 'Upgrader'],
                      ['cleanser', 'Cleanser'],
                      ['item', 'Item (-20%)'],
                      ['none', 'Bought / None'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setLtoType(val);
                        if (val === 'shard') setLtoCost(1120);
                        if (val === 'souvenir') setLtoCost(1600);
                        if (val === 'upgrader' || val === 'cleanser') setLtoCost(900);
                      }}
                      className={`rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                        ltoType === val
                          ? 'border-[#e2b154] bg-[#e2b154]/20 text-[#fff6e5]'
                          : 'border-white/10 bg-white/[0.03] text-[#a69bb0] hover:text-[#f3ece1]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {ltoType !== 'none' && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {ltoType === 'item' && (
                      <select
                        value={ltoItemId}
                        onChange={(e) => {
                          setLtoItemId(e.target.value);
                          const found = itemById.get(e.target.value);
                          if (found) setLtoCost(Math.round(found.cost * 0.8));
                        }}
                        className="flex-1 rounded-lg border border-white/15 bg-[#0e0b13] px-2.5 py-1.5 text-xs text-[#f3ece1]"
                      >
                        {ltoPoolItems.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.name} ({Math.round(it.cost * 0.8)}g)
                          </option>
                        ))}
                      </select>
                    )}
                    <label className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0e0b13] px-2.5 py-1 text-xs">
                      <span className="text-[#a69bb0]">LTO Cost</span>
                      <input
                        type="number"
                        value={ltoCost}
                        step={50}
                        onChange={(e) => setLtoCost(Math.max(0, Number(e.target.value) || 0))}
                        className="w-16 bg-transparent font-mono-num text-[#e2b154] focus:outline-none"
                      />
                      <span className="text-[#a69bb0]">g</span>
                    </label>
                  </div>
                )}
              </div>

              <div className="brass-divider" />

              <div>
                <div className="mb-1.5 text-xs text-[#a69bb0]">
                  Flag items currently visible in your regular shop slots (checks Pin &amp; Skip-Trap):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[...effectiveTargets, ...relevantComponents.slice(0, 6).map((c) => c.id)].map((id) => {
                    const it = itemById.get(id);
                    if (!it) return null;
                    const active = offeredSlots.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => toggleOffered(id)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs transition ${
                          active
                            ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-[#fef3c7]'
                            : 'border-white/10 bg-white/[0.03] text-[#a69bb0] hover:text-[#f3ece1]'
                        }`}
                      >
                        <span>{it.name}</span>
                        {active && <X className="h-3 w-3" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="flex items-center gap-2 text-xs text-[#c7bdd0]">
                  <input
                    type="checkbox"
                    checked={scrollWorthBuying}
                    onChange={(e) => setScrollWorthBuying(e.target.checked)}
                    className="rounded border-white/20 bg-[#0e0b13] accent-[#e2b154]"
                  />
                  <span>Good Augment Scroll in shop ({cfg.enchantmentScrollPriceMultiplier}x markup)</span>
                </label>

                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#a69bb0]">Rerolls used:</span>
                  <button
                    type="button"
                    onClick={() => onUpdateContext({ rerollsUsedThisRound: Math.max(0, ctx.rerollsUsedThisRound - 1) })}
                    className="h-6 w-6 rounded bg-white/10 font-mono-num hover:bg-white/20"
                  >
                    -
                  </button>
                  <span className="w-4 text-center font-mono-num font-semibold text-[#e2b154]">
                    {ctx.rerollsUsedThisRound}
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateContext({ rerollsUsedThisRound: ctx.rerollsUsedThisRound + 1 })}
                    className="h-6 w-6 rounded bg-white/10 font-mono-num hover:bg-white/20"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                <label className="flex flex-1 items-center gap-2">
                  <span className="shrink-0 text-[#a69bb0]">-{cfg.priceDiscountPct}% Discounted Slot:</span>
                  <select
                    aria-label="Discounted shop item"
                    value={discountedId ?? ''}
                    onChange={(e) => setDiscountedId(e.target.value || null)}
                    className="flex-1 rounded-lg border border-white/15 bg-[#0e0b13] px-2.5 py-1.5 text-xs text-[#f3ece1]"
                  >
                    <option value="">None selected</option>
                    {[...heroAntiques, ...heroCoreItems, ...relevantComponents].map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} ({Math.round(it.cost * (1 - cfg.priceDiscountPct / 100))}g)
                      </option>
                    ))}
                  </select>
                </label>
                {discountedId && (
                  <button
                    type="button"
                    onClick={() => setDiscountedId(null)}
                    className="rounded-md border border-white/15 px-2 py-1 text-[11px] text-[#a69bb0] hover:text-[#f3ece1]"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-5 lg:col-span-7">
          <div className="carnival-panel-gold rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-lg font-bold text-[#f3ece1]">
                <Flame className="h-5 w-5 text-[#e2b154]" />
                Recommended Shop Actions Right Now
              </h3>
              <span className="font-mono-num text-xs text-[#a69bb0]">
                Round {ctx.round} · {ctx.gold.toLocaleString()}g
              </span>
            </div>

            <div className="mt-4 space-y-2.5">
              {report.actions.map((act) => {
                const st = VERDICT_STYLE[act.verdict];
                return (
                  <div
                    key={act.id}
                    className="rounded-xl border border-white/10 bg-[#120e18]/90 p-3.5 transition hover:border-[#e2b154]/30"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-md border px-2 py-0.5 font-mono-num text-[10px] font-bold tracking-wider ${st.bg}`}
                        >
                          {st.label}
                        </span>
                        <h4 className="text-sm font-semibold text-[#f3ece1]">{act.title}</h4>
                      </div>
                      <span className="font-mono-num text-[11px] text-[#e2b154]">{act.metricBadge}</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#bdb2c8]">{act.detail}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="carnival-panel rounded-2xl p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-base font-semibold text-[#f3ece1]">
              <Dices className="h-4 w-4 text-[#2dd4bf]" />
              Valve Exact Roll-Weight &amp; Component Bait Math
            </h3>
            <p className="mt-1 text-xs text-[#a69bb0]">
              Relative weight across {activeHero.name}&apos;s finished item and antique pool for Round {ctx.round} (max{' '}
              {report.roundConfig.shopMaxItemCost.toLocaleString()}g, {cfg.maxRegularItems} slots sampled without
              replacement).
            </p>

            <div className="mt-4 space-y-3">
              {report.targetOdds.map((t) => (
                <div key={t.item.id} className="rounded-xl border border-white/10 bg-[#110d17] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {t.item.imgUrl && (
                        <img src={t.item.imgUrl} alt="" className="h-6 w-8 rounded object-cover" />
                      )}
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#f3ece1]">{t.item.name}</span>
                          {t.item.isAntique && (
                            <span className="rounded bg-[#e2b154]/20 px-1.5 py-0.5 font-mono-num text-[10px] text-[#e2b154]">
                              ANTIQUE
                            </span>
                          )}
                          {t.requiresShopRecipe && (
                            <span className="rounded bg-[#f43f5e]/20 px-1.5 py-0.5 font-mono-num text-[10px] text-[#fda4af]">
                              SHOP RECIPE REQ
                            </span>
                          )}
                        </div>
                        <div className="font-mono-num text-[11px] text-[#a69bb0]">
                          Cost {t.item.cost.toLocaleString()}g · Unlocks Rd {t.earliestRound} · Components{' '}
                          {t.ownedComponentCount}/{t.totalComponents}
                        </div>
                      </div>
                    </div>

                    <div className="text-right font-mono-num">
                      <div className="text-xs text-[#a69bb0]">3-Slot Hit Chance</div>
                      <div className="flex items-center justify-end gap-1.5 text-sm font-bold">
                        <span className="text-[#a69bb0]">{t.chanceNormalShopPct}%</span>
                        <ArrowRight className="h-3.5 w-3.5 text-[#e2b154]" />
                        <span className="text-[#2dd4bf]">{t.chanceWithBaitPct}%</span>
                        <span className="text-[10px] font-normal text-[#a69bb0]">(bait)</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 font-mono-num text-[11px]">
                    <div className="rounded-lg bg-white/[0.03] p-2">
                      <div className="text-[#a69bb0]">No Bait Weight</div>
                      <div className="mt-0.5 font-semibold text-[#f3ece1]">{t.weightWithoutBait}</div>
                    </div>
                    <div className="rounded-lg bg-[#2dd4bf]/10 p-2">
                      <div className="text-[#5eead4]">
                        {t.totalComponents > 0 ? '1-Comp Bait' : 'No Components'}
                      </div>
                      <div className="mt-0.5 font-semibold text-[#99f6e4]">
                        {t.totalComponents > 0 ? t.weightWithBait : `${t.weightWithoutBait} (no bait)`}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#f43f5e]/10 p-2">
                      <div className="text-[#fda4af]">If Skipped Afford.</div>
                      <div className="mt-0.5 font-semibold text-[#fda4af]">{t.weightIfSkippedAffordable} (-95%)</div>
                    </div>
                  </div>

                  <p className="mt-2.5 text-xs text-[#c7bdd0]">{t.advice}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="carnival-panel rounded-2xl p-4">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[#e2b154]">
                <Pin className="h-4 w-4" />
                {activeHero.name} Hidden LTO Upgrades
              </h4>
              {report.heroLtoUpgrades.length === 0 ? (
                <p className="mt-2 text-xs text-[#a69bb0]">
                  {activeHero.name} uses standard Limited-Time Offer items (no secret vdata item swap).
                </p>
              ) : (
                <ul className="mt-2 space-y-2 text-xs">
                  {report.heroLtoUpgrades.map(({ baseItem, upgradedItem }) => (
                    <li
                      key={baseItem.id}
                      className="flex items-center justify-between rounded-lg border border-[#e2b154]/20 bg-[#120e18] px-2.5 py-2"
                    >
                      <span className="text-[#a69bb0]">{baseItem.name}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-[#e2b154]" />
                      <span className="font-semibold text-[#2dd4bf]">{upgradedItem.name}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-[11px] text-[#a69bb0]">
                Parsed from Valve&apos;s <code className="text-[#e2b154]">m_mapLimitedTimeOfferUpgrades</code>.
              </p>
            </div>

            <div className="carnival-panel rounded-2xl p-4">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[#f43f5e]">
                <AlertTriangle className="h-4 w-4" />
                4 Hard Valve Shop Rules
              </h4>
              <ul className="mt-2 space-y-1.5 text-xs text-[#c7bdd0]">
                <li>
                  • <strong className="text-[#f3ece1]">12x Upgrade Bait:</strong> Own 1 component of ONE target item at
                  a time ({cfg.antiqueUpgradeEffectiveness * 100}% effectiveness on Antiques).
                </li>
                <li>
                  • <strong className="text-[#fda4af]">0.05x Skip-Affordable Trap:</strong> Leaving an affordable item
                  unbought slashes its future weight by 95%.
                </li>
                <li>
                  • <strong className="text-[#e2b154]">0.04x vs 0.20x Unaffordable:</strong> Rerolls show 5x more
                  unaffordable items so you can spot &amp; pin big upgrades.
                </li>
                <li>
                  • <strong className="text-[#2dd4bf]">8x ExcludeInCraftables:</strong> Antiques marked Shop Recipe
                  Required gain 8x recipe weight once you hold all parts.
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
