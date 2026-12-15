import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Coins,
  Dices,
  Flame,
  HelpCircle,
  Pin,
  Plus,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import type { HeroEntry, MidwayDataset, RunContext, ShopItemEntry } from '../types/midway';
import type { ShopSessionState } from '../App';
import { evaluateShopSituation, type ShopActionVerdict } from '../engine/shopAdvisor';
import { NumericInput } from './NumericInput';

interface Props {
  dataset: MidwayDataset;
  ctx: RunContext;
  activeHero: HeroEntry;
  trackedTargets: string[];
  shopState: ShopSessionState;
  onToggleTarget: (itemId: string) => void;
  onRestoreDefaultTargets: () => void;
  onUpdateShopState: (
    patch: Partial<ShopSessionState> | ((prev: ShopSessionState) => ShopSessionState)
  ) => void;
  onResetShopState: () => void;
  onUpdateContext: (patch: Partial<RunContext> | ((prev: RunContext) => RunContext)) => void;
  onOpenGuide: () => void;
  onBackToPlayGuide: () => void;
}

const VERDICT_STYLE: Record<ShopActionVerdict, { bg: string; label: string }> = {
  BUY_NOW: { bg: 'border-[#2dd4bf]/45 bg-[#2dd4bf]/12 text-[#5eead4]', label: 'BUY NOW' },
  CRAFT: { bg: 'border-[#2dd4bf]/55 bg-[#2dd4bf]/18 text-[#99f6e4]', label: 'CRAFT NOW' },
  PIN: { bg: 'border-[#e2b154]/50 bg-[#e2b154]/14 text-[#f5ce7a]', label: 'PIN IT' },
  DANGER_TRAP: { bg: 'border-[#f43f5e]/55 bg-[#f43f5e]/15 text-[#fda4af]', label: 'SKIP TRAP' },
  REROLL: { bg: 'border-[#f59e0b]/45 bg-[#f59e0b]/12 text-[#fcd34d]', label: 'REROLL' },
  HOLD_GOLD: { bg: 'border-white/15 bg-white/5 text-[#d6cde0]', label: 'HOLD GOLD' },
  SKIP: { bg: 'border-white/15 bg-white/[0.04] text-[#b3a8bf]', label: 'SKIP' },
};

export function ShopAdvisorView({
  dataset,
  ctx,
  activeHero,
  trackedTargets,
  shopState,
  onToggleTarget,
  onRestoreDefaultTargets,
  onUpdateShopState,
  onResetShopState,
  onUpdateContext,
  onOpenGuide,
  onBackToPlayGuide,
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

  const relevantComponents = useMemo(() => {
    const compSet = new Set<string>();
    for (const tId of trackedTargets) {
      const it = itemById.get(tId);
      if (it) {
        for (const c of it.components) compSet.add(c);
      }
    }
    return [...compSet]
      .map((id) => itemById.get(id))
      .filter((i): i is ShopItemEntry => Boolean(i))
      .sort((a, b) => a.cost - b.cost);
  }, [trackedTargets, itemById]);

  const { ownedComponents, offeredSlots, discountedId, ltoType, ltoItemId, ltoCost, scrollWorthBuying } = shopState;

  const visibleOfferedIds = useMemo(
    () => [
      ...new Set([
        ...trackedTargets,
        ...relevantComponents.slice(0, 6).map((c) => c.id),
        ...offeredSlots.filter((id) => itemById.has(id)),
      ]),
    ],
    [trackedTargets, relevantComponents, offeredSlots, itemById]
  );

  const visibleDiscountPool = useMemo(() => {
    const seen = new Set<string>();
    const out: ShopItemEntry[] = [];
    for (const it of [...heroAntiques, ...heroCoreItems, ...relevantComponents]) {
      if (!seen.has(it.id)) {
        seen.add(it.id);
        out.push(it);
      }
    }
    return out;
  }, [heroAntiques, heroCoreItems, relevantComponents]);

  const effectiveOfferedSlots = useMemo(
    () => offeredSlots.filter((id) => visibleOfferedIds.includes(id)),
    [offeredSlots, visibleOfferedIds]
  );

  const effectiveDiscountedId = useMemo(
    () => (discountedId && visibleDiscountPool.some((it) => it.id === discountedId) ? discountedId : null),
    [discountedId, visibleDiscountPool]
  );

  const report = useMemo(
    () =>
      evaluateShopSituation(dataset, ctx, {
        targetItemIds: trackedTargets,
        ownedComponentIds: ownedComponents,
        offeredSlotItemIds: effectiveOfferedSlots,
        discountedItemId: effectiveDiscountedId,
        ltoType,
        ltoItemId: ltoType === 'item' ? ltoItemId : null,
        ltoCost,
        scrollWorthBuying,
      }),
    [dataset, ctx, trackedTargets, ownedComponents, effectiveOfferedSlots, effectiveDiscountedId, ltoType, ltoItemId, ltoCost, scrollWorthBuying]
  );

  const toggleOwned = (id: string) =>
    onUpdateShopState((prev) => ({
      ...prev,
      ownedComponents: prev.ownedComponents.includes(id)
        ? prev.ownedComponents.filter((x) => x !== id)
        : [...prev.ownedComponents, id],
    }));

  const toggleOffered = (id: string) => {
    onUpdateShopState((prev) => {
      const pruned = prev.offeredSlots.filter((x) => visibleOfferedIds.includes(x));
      if (pruned.includes(id)) {
        return { ...prev, offeredSlots: pruned.filter((x) => x !== id) };
      }
      if (pruned.length >= 4) return { ...prev, offeredSlots: pruned };
      return { ...prev, offeredSlots: [...pruned, id] };
    });
  };

  const ltoPoolItems = useMemo(
    () => dataset.items.filter((i) => i.isLimitedTimePool).sort((a, b) => a.name.localeCompare(b.name)),
    [dataset.items]
  );

  const cfg = dataset.shopConfig;
  const offeredFull = effectiveOfferedSlots.length >= 4;
  const hasShopInputEdits =
    ownedComponents.length > 0 ||
    effectiveOfferedSlots.length > 0 ||
    effectiveDiscountedId !== null ||
    scrollWorthBuying ||
    ctx.rerollsUsedThisRound > 0 ||
    ltoType !== 'souvenir';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono-num text-xs uppercase tracking-[0.2em] text-[#e2b154]">
              Optional Advanced Shop Simulator
            </p>
            <button
              type="button"
              onClick={onBackToPlayGuide}
              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-[#d6cde0] hover:border-[#e2b154]/50 hover:text-[#fff6e5]"
            >
              <ArrowLeft className="h-3 w-3" />
              <span>Simple Play Guide</span>
            </button>
          </div>
          <h2 className="mt-1 text-2xl font-bold text-[#f3ece1] sm:text-3xl">
            Live Shop Calculator for {activeHero.name}
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#b3a8bf]">
            Want the simple round-by-round plan? Use <strong>Play Guide</strong>. Use this calculator when you want to
            plug in exact shop slots to check bait odds, pins, and rerolls (Round {ctx.round} cap{' '}
            {report.roundConfig.shopMaxItemCost.toLocaleString()}g).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono-num text-xs">
          <div className="telemetry-chip rounded-lg px-3 py-2">
            <span className="text-[#b3a8bf]">Next Reroll </span>
            <strong className="text-[#e2b154]">{report.nextRerollCost}g</strong>
          </div>
          <div className="telemetry-chip rounded-lg px-3 py-2">
            <span className="text-[#b3a8bf]">Legendary Affix </span>
            <strong className="text-[#2dd4bf]">{report.affixOdds.legendaryPct}%</strong>
          </div>
          <div className="telemetry-chip rounded-lg px-3 py-2">
            <span className="text-[#b3a8bf]">Extra Life </span>
            <strong className="text-[#fda4af]">{report.lifePrice}g</strong>
          </div>
          {hasShopInputEdits && (
            <button
              type="button"
              onClick={onResetShopState}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 font-sans text-xs font-medium text-[#e6dff0] transition hover:border-[#e2b154]/50 hover:bg-white/10"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#e2b154]" />
              <span>Reset shop</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="order-2 min-w-0 space-y-5 lg:order-1 lg:col-span-5">
          <div className="carnival-panel rounded-2xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-base font-semibold text-[#f3ece1]">
                <Sparkles className="h-4 w-4 text-[#e2b154]" />
                1. Target Items ({activeHero.name}&apos;s Pool)
              </h3>
              <div className="flex items-center gap-2">
                <span className="font-mono-num text-[11px] text-[#b3a8bf]">
                  {trackedTargets.length} tracked
                </span>
                {trackedTargets.length === 0 && (
                  <button
                    type="button"
                    onClick={onRestoreDefaultTargets}
                    className="rounded-md border border-[#e2b154]/40 bg-[#e2b154]/12 px-2 py-0.5 text-[11px] font-medium text-[#f5ce7a] hover:bg-[#e2b154]/20"
                  >
                    Load defaults
                  </button>
                )}
              </div>
            </div>
            <p className="mt-1 text-xs text-[#b3a8bf]">
              Bait only <strong>one</strong> target at a time for maximum 12x / 9.25x weight concentration.
            </p>

            <div className="mt-3">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#e2b154]">
                Eligible Antiques ({heroAntiques.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {heroAntiques.map((it) => {
                  const active = trackedTargets.includes(it.id);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onToggleTarget(it.id)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                        active
                          ? 'border-[#e2b154] bg-[#e2b154]/20 text-[#fff6e5]'
                          : 'border-white/10 bg-white/[0.03] text-[#d6cde0] hover:border-[#e2b154]/40'
                      }`}
                    >
                      {it.imgUrl ? (
                        <img src={it.imgUrl} alt="" className="h-4 w-6 rounded-sm object-cover" />
                      ) : active ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#e2b154]" />
                      ) : (
                        <Plus className="h-3.5 w-3.5 opacity-70" />
                      )}
                      <span>{it.name}</span>
                      <span className="font-mono-num text-[11px] text-[#b3a8bf]">{it.cost}g</span>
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
                  const active = trackedTargets.includes(it.id);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onToggleTarget(it.id)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                        active
                          ? 'border-[#2dd4bf] bg-[#2dd4bf]/15 text-[#e6fffb]'
                          : 'border-white/10 bg-white/[0.03] text-[#d6cde0] hover:border-[#2dd4bf]/40'
                      }`}
                    >
                      {it.imgUrl && <img src={it.imgUrl} alt="" className="h-3.5 w-5 rounded-sm object-cover" />}
                      <span>{it.name}</span>
                      <span className="font-mono-num text-[11px] text-[#b3a8bf]">{it.cost}g</span>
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
            <p className="mt-1 text-xs text-[#b3a8bf]">
              Click any component already in your inventory to activate live 12x / 9.25x weight simulation.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {relevantComponents.length === 0 ? (
                <span className="text-xs text-[#9f93ab]">Select a craftable target item above to see its components.</span>
              ) : (
                relevantComponents.map((comp) => {
                  const owned = ownedComponents.includes(comp.id);
                  return (
                    <button
                      key={comp.id}
                      type="button"
                      aria-pressed={owned}
                      onClick={() => toggleOwned(comp.id)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                        owned
                          ? 'border-[#2dd4bf] bg-[#2dd4bf]/20 text-[#99f6e4]'
                          : 'border-white/10 bg-white/[0.03] text-[#d6cde0] hover:border-white/25'
                      }`}
                    >
                      {comp.imgUrl && <img src={comp.imgUrl} alt="" className="h-3.5 w-5 rounded-sm object-cover" />}
                      <span>{comp.name}</span>
                      <span className="font-mono-num text-[11px] opacity-85">{comp.cost}g</span>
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
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1 text-xs text-[#b3a8bf]">
                  <span>Limited-Time Offer (-{cfg.limitedTimeDiscountPct}% off, unpinnable)</span>
                  <span className="font-mono-num text-[11px] text-[#e2b154]">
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
                      aria-pressed={ltoType === val}
                      onClick={() => {
                        const patch: Partial<ShopSessionState> = { ltoType: val };
                        if (val === 'shard') patch.ltoCost = 1120;
                        if (val === 'souvenir') patch.ltoCost = 1600;
                        if (val === 'upgrader' || val === 'cleanser') patch.ltoCost = 900;
                        onUpdateShopState(patch);
                      }}
                      className={`min-h-[36px] rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
                        ltoType === val
                          ? 'border-[#e2b154] bg-[#e2b154]/20 text-[#fff6e5]'
                          : 'border-white/10 bg-white/[0.03] text-[#b3a8bf] hover:text-[#f3ece1]'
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
                        aria-label="Limited-time offer item"
                        value={ltoItemId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          const found = itemById.get(nextId);
                          onUpdateShopState({
                            ltoItemId: nextId,
                            ...(found ? { ltoCost: Math.round(found.cost * 0.8) } : {}),
                          });
                        }}
                        className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-white/15 bg-[#0e0b13] px-2.5 py-1.5 text-xs text-[#f3ece1]"
                      >
                        {ltoPoolItems.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.name} ({Math.round(it.cost * 0.8)}g)
                          </option>
                        ))}
                      </select>
                    )}
                    <label className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#0e0b13] px-2.5 py-1 text-xs">
                      <span className="text-[#b3a8bf]">LTO Cost</span>
                      <NumericInput
                        ariaLabel="Limited-time offer gold cost"
                        min={0}
                        max={20000}
                        step={50}
                        value={ltoCost}
                        onChange={(nextCost) => onUpdateShopState({ ltoCost: nextCost })}
                        className="w-16 rounded bg-transparent font-mono-num text-[#e2b154]"
                      />
                      <span className="text-[#b3a8bf]">g</span>
                    </label>
                  </div>
                )}
              </div>

              <div className="brass-divider" />

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-[#b3a8bf]">
                  <span>Flag items visible in regular shop slots ({effectiveOfferedSlots.length}/4):</span>
                  {offeredFull && (
                    <span className="font-mono-num text-[11px] text-[#f59e0b]">4/4 max</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {visibleOfferedIds.map((id) => {
                    const it = itemById.get(id);
                    if (!it) return null;
                    const active = effectiveOfferedSlots.includes(id);
                    const disabled = !active && offeredFull;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={active}
                        disabled={disabled}
                        onClick={() => toggleOffered(id)}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                          active
                            ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-[#fef3c7]'
                            : disabled
                              ? 'cursor-not-allowed border-white/5 bg-white/[0.015] text-[#7c7288] opacity-45'
                              : 'border-white/10 bg-white/[0.03] text-[#b3a8bf] hover:text-[#f3ece1]'
                        }`}
                      >
                        {it.imgUrl && <img src={it.imgUrl} alt="" className="h-4 w-6 rounded-sm object-cover" />}
                        <span>{it.name}</span>
                        {active && <X className="h-3 w-3" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs text-[#d6cde0]">
                  <input
                    type="checkbox"
                    checked={scrollWorthBuying}
                    onChange={(e) => onUpdateShopState({ scrollWorthBuying: e.target.checked })}
                    className="h-4 w-4 rounded border-white/20 bg-[#0e0b13] accent-[#e2b154]"
                  />
                  <span>Good Augment Scroll in shop ({cfg.enchantmentScrollPriceMultiplier}x markup)</span>
                </label>

                <div className="flex items-center gap-2 text-xs">
                  <span className="text-[#b3a8bf]">Rerolls used:</span>
                  <button
                    type="button"
                    aria-label="Decrease rerolls used"
                    onClick={() =>
                      onUpdateContext((prev) => ({
                        ...prev,
                        rerollsUsedThisRound: Math.max(0, prev.rerollsUsedThisRound - 1),
                      }))
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-md bg-white/10 font-mono-num text-sm hover:bg-white/20"
                  >
                    -
                  </button>
                  <span className="w-5 text-center font-mono-num font-semibold text-[#e2b154]">
                    {ctx.rerollsUsedThisRound}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase rerolls used"
                    onClick={() =>
                      onUpdateContext((prev) => ({
                        ...prev,
                        rerollsUsedThisRound: prev.rerollsUsedThisRound + 1,
                      }))
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-md bg-white/10 font-mono-num text-sm hover:bg-white/20"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-1 text-xs sm:flex-row sm:items-center">
                <label className="flex min-w-0 flex-1 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
                  <span className="shrink-0 text-[#b3a8bf]">-{cfg.priceDiscountPct}% Discounted Slot:</span>
                  <select
                    aria-label="Discounted shop item"
                    value={effectiveDiscountedId ?? ''}
                    onChange={(e) => onUpdateShopState({ discountedId: e.target.value || null })}
                    className="min-h-[38px] w-full min-w-0 flex-1 rounded-lg border border-white/15 bg-[#0e0b13] px-2.5 py-1.5 text-xs text-[#f3ece1]"
                  >
                    <option value="">None selected</option>
                    {visibleDiscountPool.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} ({Math.round(it.cost * (1 - cfg.priceDiscountPct / 100))}g)
                      </option>
                    ))}
                  </select>
                </label>
                {effectiveDiscountedId && (
                  <button
                    type="button"
                    onClick={() => onUpdateShopState({ discountedId: null })}
                    className="min-h-[36px] rounded-lg border border-white/15 px-3 py-1 text-xs text-[#b3a8bf] hover:text-[#f3ece1]"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="order-1 min-w-0 space-y-5 lg:order-2 lg:col-span-7">
          <div className="carnival-panel-gold rounded-2xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-lg font-bold text-[#f3ece1]">
                <Flame className="h-5 w-5 text-[#e2b154]" />
                Recommended Shop Actions Right Now
              </h3>
              <span className="font-mono-num text-xs text-[#b3a8bf]">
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
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-bold tracking-wider ${st.bg}`}
                        >
                          {st.label}
                        </span>
                        <h4 className="text-sm font-semibold text-[#f3ece1]">{act.title}</h4>
                      </div>
                      <span className="font-mono-num text-[11px] text-[#e2b154]">{act.metricBadge}</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#cfc6da]">{act.detail}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="carnival-panel rounded-2xl p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-base font-semibold text-[#f3ece1]">
              <Dices className="h-4 w-4 text-[#2dd4bf]" />
              Exact Roll-Weight &amp; Component Bait Math
            </h3>
            <p className="mt-1 text-xs text-[#b3a8bf]">
              Relative weight across {activeHero.name}&apos;s finished item and antique pool for Round {ctx.round} (max{' '}
              {report.roundConfig.shopMaxItemCost.toLocaleString()}g, {cfg.maxRegularItems} slots sampled without
              replacement).
            </p>

            {report.targetOdds.length === 0 ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#110d17] p-4 text-xs text-[#b3a8bf]">
                <span>Select 1 target Antique or core item in Section 1 to simulate exact shop roll odds.</span>
                <button
                  type="button"
                  onClick={onRestoreDefaultTargets}
                  className="min-h-[34px] rounded-lg border border-[#e2b154]/45 bg-[#e2b154]/12 px-3 py-1.5 font-medium text-[#f5ce7a]"
                >
                  Load defaults
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {report.targetOdds.map((t) => (
                  <div key={t.item.id} className="rounded-xl border border-white/10 bg-[#110d17] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        {t.item.imgUrl && (
                          <img
                            src={t.item.imgUrl}
                            alt={t.item.name}
                            className="h-9 w-12 shrink-0 rounded-md object-cover ring-1 ring-[#e2b154]/45"
                          />
                        )}
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[#f3ece1]">{t.item.name}</span>
                            {t.item.isAntique && (
                              <span className="rounded bg-[#e2b154]/20 px-1.5 py-0.5 font-mono-num text-[11px] text-[#e2b154]">
                                ANTIQUE
                              </span>
                            )}
                            {t.requiresShopRecipe && (
                              <span className="rounded bg-[#f43f5e]/20 px-1.5 py-0.5 font-mono-num text-[11px] text-[#fda4af]">
                                SHOP RECIPE REQ
                              </span>
                            )}
                          </div>
                          <div className="font-mono-num text-[11px] text-[#b3a8bf]">
                            Cost {t.item.cost.toLocaleString()}g · Unlocks Rd {t.earliestRound} · Components{' '}
                            {t.ownedComponentCount}/{t.totalComponents}
                          </div>
                        </div>
                      </div>

                      <div className="text-right font-mono-num">
                        <div className="text-xs text-[#b3a8bf]">3-Slot Hit Chance</div>
                        <div className="flex items-center justify-end gap-1.5 text-sm font-bold">
                          <span className="text-[#b3a8bf]">{t.chanceNormalShopPct}%</span>
                          <ArrowRight className="h-3.5 w-3.5 text-[#e2b154]" />
                          <span className="text-[#2dd4bf]">{t.chanceWithBaitPct}%</span>
                          <span className="text-[11px] font-normal text-[#b3a8bf]">(bait)</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 font-mono-num text-[11px]">
                      <div className="rounded-lg bg-white/[0.03] p-2">
                        <div className="text-[#b3a8bf]">No Bait Weight</div>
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

                    <p className="mt-2.5 text-xs text-[#d6cde0]">{t.advice}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="carnival-panel rounded-2xl p-4">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[#e2b154]">
                <Pin className="h-4 w-4" />
                {activeHero.name} Hidden LTO Upgrades
              </h4>
              {report.heroLtoUpgrades.length === 0 ? (
                <p className="mt-2 text-xs text-[#b3a8bf]">
                  {activeHero.name} uses standard Limited-Time Offer items (no hero-specific LTO swap).
                </p>
              ) : (
                <ul className="mt-2 space-y-2 text-xs">
                  {report.heroLtoUpgrades.map(({ baseItem, upgradedItem }) => (
                    <li
                      key={baseItem.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#e2b154]/20 bg-[#120e18] px-2.5 py-2"
                    >
                      <span className="flex min-w-0 items-center gap-1.5 text-[#b3a8bf]">
                        {baseItem.imgUrl && <img src={baseItem.imgUrl} alt="" className="h-4 w-6 shrink-0 rounded-sm object-cover" />}
                        <span className="truncate">{baseItem.name}</span>
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#e2b154]" />
                      <span className="flex min-w-0 items-center gap-1.5 font-semibold text-[#2dd4bf]">
                        {upgradedItem.imgUrl && <img src={upgradedItem.imgUrl} alt="" className="h-4 w-6 shrink-0 rounded-sm object-cover" />}
                        <span className="truncate">{upgradedItem.name}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                onClick={onOpenGuide}
                className="mt-3 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-[#e2b154] hover:border-[#e2b154]/40"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                <span>View exact shop formulas (?)</span>
              </button>
            </div>

            <div className="carnival-panel rounded-2xl p-4">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[#f43f5e]">
                <AlertTriangle className="h-4 w-4" />
                4 Core Shop Rules
              </h4>
              <ul className="mt-2 space-y-1.5 text-xs text-[#d6cde0]">
                <li>
                  • <strong className="text-[#f3ece1]">12x Component Bait:</strong> Own 1 component of ONE target item at
                  a time ({Math.round(cfg.antiqueUpgradeEffectiveness * 100)}% strength on Antiques).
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
                  • <strong className="text-[#2dd4bf]">8x Shop Recipe Boost:</strong> Antiques marked Shop Recipe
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
