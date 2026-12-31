import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Coins,
  Dices,
  Flame,
  HelpCircle,
  Pin,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import type { HeroEntry, MidwayDataset, RunContext, ShopItemEntry } from '../types/midway';
import type { ShopSessionState } from '../App';
import { getItemDisplayName, itemMatchesSearch } from '../engine/itemRecipes';
import {
  evaluateShopSituation,
  getBaitMultiplier,
  getRecipeComponentIds,
  type EvidenceBasis,
  type EvidenceLine,
  type ShopActionVerdict,
} from '../engine/shopAdvisor';
import { ItemRecipeTree, ItemSummary } from './ItemRecipeTree';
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
  DANGER_TRAP: { bg: 'border-[#f43f5e]/55 bg-[#f43f5e]/15 text-[#fda4af]', label: 'DECIDE NOW' },
  REROLL: { bg: 'border-[#f59e0b]/45 bg-[#f59e0b]/12 text-[#fcd34d]', label: 'REROLL' },
  HOLD_GOLD: { bg: 'border-white/15 bg-white/5 text-[#d6cde0]', label: 'HOLD GOLD' },
  SKIP: { bg: 'border-white/15 bg-white/[0.04] text-[#b3a8bf]', label: 'SKIP' },
};

const BASIS_STYLE: Record<EvidenceBasis, { label: string; color: string }> = {
  config: { label: 'Valve data', color: 'text-[#e2b154]' },
  input: { label: 'Your input', color: 'text-[#d6cde0]' },
  calculated: { label: 'Calculated', color: 'text-[#5eead4]' },
  estimate: { label: 'Estimate', color: 'text-[#fcd34d]' },
};

function EvidenceList({ lines, judgment }: { lines: EvidenceLine[]; judgment?: string }) {
  return (
    <ul className="mt-2 space-y-1 border-t border-white/10 pt-2 text-[11px] leading-snug text-[#b3a8bf]">
      {lines.map((line, idx) => (
        <li key={idx} className="min-w-0 [overflow-wrap:anywhere]">
          <strong className={BASIS_STYLE[line.basis].color}>{BASIS_STYLE[line.basis].label}:</strong> {line.text}
        </li>
      ))}
      {judgment && (
        <li className="min-w-0 [overflow-wrap:anywhere]">
          <strong className="text-[#fda4af]">Judgment:</strong> {judgment}
        </li>
      )}
    </ul>
  );
}

const CHOICE_CLASS = 'min-h-[34px] min-w-0 rounded-lg border px-2.5 py-1.5 text-xs transition';

function ShopItemPicker({ dataset, label, items, selected, onChoose, discount }: {
  dataset: MidwayDataset;
  label: string;
  items: ShopItemEntry[];
  selected: string[];
  onChoose: (item: ShopItemEntry) => void;
  discount?: number;
}) {
  const [query, setQuery] = useState('');
  const menu = useRef<HTMLDetailsElement>(null);
  const matches = items.filter((item) => !selected.includes(item.id) && itemMatchesSearch(dataset, item, query));
  return (
    <details ref={menu} className="w-full min-w-0 rounded-lg border border-white/15 bg-[#100c15] text-xs">
      <summary className="cursor-pointer rounded-lg px-3 py-3 font-semibold text-[#e2b154] hover:bg-white/5">
        {label} · {items.length} options
      </summary>
      <div className="space-y-2 px-2 pb-2">
        <input
          type="search"
          aria-label={`Search ${label.toLowerCase()}`}
          className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#191320] px-2.5 text-[#f3ece1]"
          placeholder="Search by item or component"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="max-h-[55vh] space-y-2 overflow-y-auto overscroll-contain">
          {matches.length === 0 && <p className="p-2 text-[#b3a8bf]">No other items match.</p>}
          {matches.map((it) => (
            <button
              key={it.id}
              type="button"
              aria-label={`${label} · ${getItemDisplayName(it)}`}
              className={`${CHOICE_CLASS} block w-full border-white/10 bg-white/[0.03] text-left text-[#e6dff0] hover:border-[#e2b154]/50`}
              onClick={() => {
                onChoose(it);
                setQuery('');
                if (menu.current) {
                  menu.current.open = false;
                  menu.current.querySelector('summary')?.focus({ preventScroll: true });
                }
              }}
            >
              {discount !== undefined && (
                <span className="mb-1 block font-semibold text-[#7cf3e2]">
                  ${Math.round(it.cost * (1 - discount / 100)).toLocaleString()}g after ${discount}% off
                </span>
              )}
              <ItemSummary dataset={dataset} item={it} />
            </button>
          ))}
        </div>
      </div>
    </details>
  );
}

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

  const maxCopiesPerRecipe = useMemo(() => {
    const copies = new Map<string, number>();
    for (const tId of trackedTargets) {
      const it = itemById.get(tId);
      if (!it) continue;
      for (const ids of getRecipeComponentIds(it)) {
        for (const id of ids) {
          copies.set(id, Math.max(copies.get(id) ?? 0, ids.filter((x) => x === id).length));
        }
      }
    }
    return copies;
  }, [trackedTargets, itemById]);

  const relevantComponents = useMemo(
    () =>
      [...maxCopiesPerRecipe.keys()]
        .map((id) => itemById.get(id))
        .filter((i): i is ShopItemEntry => Boolean(i))
        .sort((a, b) => a.cost - b.cost),
    [maxCopiesPerRecipe, itemById]
  );

  const { ownedComponents, offeredSlots, discountedId, ltoType, ltoItemId, ltoCost, scrollWorthBuying } = shopState;

  const visibleOfferedIds = useMemo(
    () => [
      ...new Set([
        ...trackedTargets,
        ...relevantComponents.map((c) => c.id),
        ...offeredSlots.filter((id) => itemById.has(id)),
      ]),
    ],
    [trackedTargets, relevantComponents, offeredSlots, itemById]
  );

  const visibleDiscountPool = useMemo(() => {
    const seen = new Set<string>();
    const out: ShopItemEntry[] = [];
    for (const it of [...heroAntiques, ...heroCoreItems, ...relevantComponents, ...dataset.items.filter(i => offeredSlots.includes(i.id))]) {
      if (!seen.has(it.id)) {
        seen.add(it.id);
        out.push(it);
      }
    }
    return out;
  }, [heroAntiques, heroCoreItems, relevantComponents, dataset.items, offeredSlots]);

  const effectiveOfferedSlots = useMemo(
    () => offeredSlots.filter((id) => visibleOfferedIds.includes(id)).slice(0, dataset.shopConfig.maxRegularItems),
    [offeredSlots, visibleOfferedIds, dataset.shopConfig.maxRegularItems]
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

  const addOwnedCopyOrClear = (id: string) =>
    onUpdateShopState((prev) => {
      const count = prev.ownedComponents.filter((x) => x === id).length;
      return {
        ...prev,
        ownedComponents:
          count >= (maxCopiesPerRecipe.get(id) ?? 1)
            ? prev.ownedComponents.filter((x) => x !== id)
            : [...prev.ownedComponents, id],
      };
    });

  const toggleOffered = (id: string) => {
    onUpdateShopState((prev) => {
      const pruned = prev.offeredSlots.filter((x) => visibleOfferedIds.includes(x));
      if (pruned.includes(id)) {
        return { ...prev, offeredSlots: pruned.filter((x) => x !== id), discountedId: prev.discountedId === id ? null : prev.discountedId };
      }
      if (pruned.length >= cfg.maxRegularItems) return { ...prev, offeredSlots: pruned };
      return { ...prev, offeredSlots: [...pruned, id] };
    });
  };

  const ltoPoolItems = useMemo(
    () => dataset.items.filter((i) => i.isLimitedTimePool).sort((a, b) => a.name.localeCompare(b.name)),
    [dataset.items]
  );

  const cfg = dataset.shopConfig;
  const ltoPrice = (cost: number) => Math.round(cost * (1 - cfg.limitedTimeDiscountPct / 100));
  const antiqueBait = Number((1 + (cfg.upgradeWeightMultiplier - 1) * cfg.antiqueUpgradeEffectiveness).toFixed(2));
  const skipCutPct = Number(((1 - cfg.skippedAffordableWeightMultiplier) * 100).toFixed(1));
  const ltoItem = ltoType === 'item' ? itemById.get(ltoItemId) : undefined;
  const discountedItem = effectiveDiscountedId ? itemById.get(effectiveDiscountedId) : undefined;
  const offeredFull = effectiveOfferedSlots.length >= cfg.maxRegularItems;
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
            enter your shop slots and check estimated odds, pins, and rerolls (Round {ctx.round} cap{' '}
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
              Holding a direct part multiplies a target&apos;s shop weight by {cfg.upgradeWeightMultiplier}x, or{' '}
              {antiqueBait}x for antiques (Valve config). We suggest building toward <strong>one</strong> target at a
              time, because raising several weights at once splits the chance.
            </p>

            <div className="mt-3 space-y-2">
              <ShopItemPicker
                dataset={dataset}
                label="Add a target"
                items={[...heroAntiques, ...heroCoreItems]}
                selected={trackedTargets}
                onChoose={(it) => onToggleTarget(it.id)}
              />
              {trackedTargets.map((id) => {
                const item = itemById.get(id);
                if (!item) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={`Stop tracking ${getItemDisplayName(item)}`}
                    className={`${CHOICE_CLASS} w-full border-[#e2b154]/40 bg-[#e2b154]/10 text-[#fff6e5] hover:border-[#fda4af]`}
                    onClick={() => onToggleTarget(id)}
                  >
                    <ItemSummary dataset={dataset} item={item}><X className="h-4 w-4" /></ItemSummary>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="carnival-panel rounded-2xl p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-base font-semibold text-[#f3ece1]">
              <Coins className="h-4 w-4 text-[#2dd4bf]" />
              2. Components You Already Own
            </h3>
            <p className="mt-1 text-xs text-[#b3a8bf]">
              Select each direct part in your inventory. If a recipe needs two copies, select it twice. The next click
              clears it. Game sync counts occupied inventory slots.
            </p>
            <div className="mt-3 grid items-start gap-1.5">
              {relevantComponents.length === 0 ? (
                <span className="text-xs text-[#9f93ab]">Select a craftable target item above to see its components.</span>
              ) : (
                relevantComponents.map((comp) => {
                  const needed = maxCopiesPerRecipe.get(comp.id) ?? 1;
                  const ownedCount = Math.min(needed, ownedComponents.filter((id) => id === comp.id).length);
                  const owned = ownedCount > 0;
                  return (
                    <button
                      key={comp.id}
                      type="button"
                      aria-pressed={owned}
                      onClick={() => addOwnedCopyOrClear(comp.id)}
                      className={`${CHOICE_CLASS} ${
                        owned
                          ? 'border-[#2dd4bf] bg-[#2dd4bf]/20 text-[#99f6e4]'
                          : 'border-white/10 bg-white/[0.03] text-[#d6cde0] hover:border-white/25'
                      }`}
                    >
                      <ItemSummary dataset={dataset} item={comp}>
                        {needed > 1 && (
                          <span className="text-[#2dd4bf]">
                            · {ownedCount}/{needed} owned
                          </span>
                        )}
                      </ItemSummary>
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
                    Config weight share: Item {report.ltoSlotProbabilities.itemPct}% · Shard {report.ltoSlotProbabilities.shardPct}% · Souv {report.ltoSlotProbabilities.souvenirPct}%
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['souvenir', 'Souvenir'],
                      ['shard', 'Aghs Shard'],
                      ['upgrader', 'Upgrader'],
                      ['cleanser', 'Cleanser'],
                      ['item', `Item (-${cfg.limitedTimeDiscountPct}%)`],
                      ['none', 'Bought / None'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={ltoType === val}
                      onClick={() => {
                        const patch: Partial<ShopSessionState> = { ltoType: val };
                        if (val === 'shard') patch.ltoCost = ltoPrice(itemById.get('item_aghanims_shard')?.cost ?? 1400);
                        if (val === 'item') {
                          const selected = ltoPoolItems.find((it) => it.id === ltoItemId) ?? ltoPoolItems[0];
                          if (selected) {
                            patch.ltoItemId = selected.id;
                            patch.ltoCost = ltoPrice(selected.cost);
                          }
                        }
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
                      <ShopItemPicker
                        dataset={dataset}
                        label="Limited-time offer item"
                        items={ltoPoolItems}
                        selected={[ltoItemId]}
                        discount={cfg.limitedTimeDiscountPct}
                        onChoose={(item) => onUpdateShopState({ ltoItemId: item.id, ltoCost: ltoPrice(item.cost) })}
                      />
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
                    <span className="text-[11px] text-[#b3a8bf]">Starts at a preset. Enter the price you see.</span>
                    {ltoItem && (
                      <div className="w-full min-w-0 rounded-lg border border-[#e2b154]/30 bg-[#120e18] px-2.5 py-1.5">
                        <ItemSummary dataset={dataset} item={ltoItem} />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="brass-divider" />

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-[#b3a8bf]">
                  <span>Flag items visible in regular shop slots ({effectiveOfferedSlots.length}/{cfg.maxRegularItems}):</span>
                  {offeredFull && (
                    <span className="font-mono-num text-[11px] text-[#f59e0b]">All slots marked</span>
                  )}
                </div>
                <div className="grid items-start gap-1.5">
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
                        className={`${CHOICE_CLASS} ${
                          active
                            ? 'border-[#f59e0b] bg-[#f59e0b]/20 text-[#fef3c7]'
                            : disabled
                              ? 'cursor-not-allowed border-white/5 bg-white/[0.015] text-[#7c7288] opacity-45'
                              : 'border-white/10 bg-white/[0.03] text-[#b3a8bf] hover:text-[#f3ece1]'
                        }`}
                      >
                        <ItemSummary dataset={dataset} item={it}>
                          {active && <X className="h-3 w-3" />}
                        </ItemSummary>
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
                <ShopItemPicker
                  dataset={dataset}
                  label={`Discounted shop item (${cfg.priceDiscountPct}% off)`}
                  items={visibleDiscountPool}
                  selected={effectiveDiscountedId ? [effectiveDiscountedId] : []}
                  discount={cfg.priceDiscountPct}
                  onChoose={(it) => onUpdateShopState({ discountedId: it.id })}
                />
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
              {discountedItem && (
                <div className="min-w-0 rounded-lg border border-white/15 bg-[#120e18] px-2.5 py-1.5">
                  <p className="mb-1 text-xs font-semibold text-[#7cf3e2]">
                    {Math.round(discountedItem.cost * (1 - cfg.priceDiscountPct / 100)).toLocaleString()}g after discount
                  </p>
                  <ItemSummary dataset={dataset} item={discountedItem} />
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="order-1 min-w-0 space-y-5 lg:order-2 lg:col-span-7">
          <details className="carnival-panel-gold rounded-2xl p-4 sm:p-5">
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-lg font-bold text-[#f3ece1]">
                <Flame className="h-5 w-5 text-[#e2b154]" />
                Explore individual offers, life and pin options
              </h3>
              <span className="font-mono-num text-xs text-[#b3a8bf]">
                Round {ctx.round} · {ctx.gold.toLocaleString()}g
              </span>
            </summary>

            <p className="mt-1 text-xs text-[#b3a8bf]">
              Compare one choice at a time. Each starts with your current gold. We rank choices by judgment.
              Prices and weights come from game data. The estimates predict appearances only, not combat value. Valve game data ·{' '}
              <a className="text-[#e2b154] underline" href={`https://github.com/SteamDatabase/GameTracking-Dota2/blob/${dataset.meta.valveCommitSha}/game/dota/pak01_dir/scripts/dark_carnival_game_mode.vdata`}
                target="_blank" rel="noreferrer">{dataset.meta.patchLabel} · {dataset.meta.valveCommitSha.slice(0, 7)}</a>.
            </p>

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
                    {act.tradeoff && (
                      <p className="mt-1.5 text-xs font-medium text-[#f5ce7a]">{act.tradeoff}</p>
                    )}
                    {act.items.length > 0 && (
                      <div className="mt-2 grid items-start gap-1.5">
                        {act.items.map((it) => (
                          <div key={it.id} className="min-w-0 rounded-lg bg-white/[0.03] px-2 py-1.5 text-[#d6cde0]">
                            <ItemSummary dataset={dataset} item={it} />
                          </div>
                        ))}
                      </div>
                    )}
                    <EvidenceList lines={act.evidence} judgment={act.judgment} />
                  </div>
                );
              })}
            </div>
          </details>

          <div className="carnival-panel rounded-2xl p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-base font-semibold text-[#f3ece1]">
              <Dices className="h-4 w-4 text-[#2dd4bf]" />
              Estimated Shop Odds &amp; Held-Part Weight
            </h3>
            <p className="mt-1 text-xs text-[#b3a8bf]">
              Weights use Valve&apos;s config and your inputs. The percentages are our estimate for{' '}
              {cfg.maxRegularItems} regular slots in Round {ctx.round}, up to{' '}
              {report.roundConfig.shopMaxItemCost.toLocaleString()}g. We assume each slot is drawn by weight
              without repeats. We compare the same gold with and without direct parts, including the effect
              on other items that share them. We leave out earlier skips, seen items, the low-cost
              rule, recipe rolls, pins and extra slot perks, so the real chance can differ.
            </p>

            {report.targetOdds.length === 0 ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#110d17] p-4 text-xs text-[#b3a8bf]">
                <span>Select 1 target Antique or core item in Section 1 to estimate its shop odds.</span>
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
                            alt=""
                            className="h-9 w-12 shrink-0 rounded-md object-cover ring-1 ring-[#e2b154]/45"
                          />
                        )}
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[#f3ece1]">{getItemDisplayName(t.item)}</span>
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
                            {t.recipeOptions.length > 1 && ` (cheapest to finish of ${t.recipeOptions.length} recipes)`}
                          </div>
                        </div>
                      </div>

                      <div className="text-right font-mono-num">
                        <div className="text-xs text-[#b3a8bf]">Estimated {cfg.maxRegularItems}-Slot Chance · Same Gold</div>
                        <div className="flex items-center justify-end gap-1.5 text-sm font-bold">
                          <span className="text-[#b3a8bf]">{t.chanceNormalShopPct}%</span>
                          {t.totalComponents > 0 && (
                            <>
                              <ArrowRight className="h-3.5 w-3.5 text-[#e2b154]" />
                              <span className="text-[#2dd4bf]">{t.chanceWithBaitPct}%</span>
                              <span className="text-[11px] font-normal text-[#b3a8bf]">
                                {t.hasOwnedComponent ? '(with your part)' : '(if you hold a part)'}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2 min-w-0">
                      <ItemRecipeTree dataset={dataset} item={t.item} compact />
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2 font-mono-num text-[11px]">
                      <div className="rounded-lg bg-white/[0.03] p-2">
                        <div className="text-[#b3a8bf]">Weight, No Part</div>
                        <div className="mt-0.5 font-semibold text-[#f3ece1]">{t.weightWithoutBait}</div>
                      </div>
                      <div className="rounded-lg bg-[#2dd4bf]/10 p-2">
                        <div className="text-[#5eead4]">
                          {t.totalComponents > 0 ? `Holding a Part (${Number(getBaitMultiplier(t.item, cfg).toFixed(2))}x)` : 'No Components'}
                        </div>
                        <div className="mt-0.5 font-semibold text-[#99f6e4]">
                          {t.totalComponents > 0 ? t.weightWithBait : `${t.weightWithoutBait} (unchanged)`}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#f43f5e]/10 p-2">
                        <div className="text-[#fda4af]">If Skipped While Affordable</div>
                        <div className="mt-0.5 font-semibold text-[#fda4af]">{t.weightIfSkippedAffordable} (-{skipCutPct}% from current)</div>
                      </div>
                    </div>

                    {t.chanceOnRerollPct !== null && (t.verdict === 'BUY_BAIT' || t.verdict === 'ROLL_READY') && (
                      <p className="mt-2.5 text-xs text-[#f5ce7a]">
                        Estimated chance if you reroll now with your inventory: {t.chanceOnRerollPct}%.
                        {' '}Pay {report.nextRerollCost}g, keep {ctx.gold - report.nextRerollCost}g.
                      </p>
                    )}
                    <p className="mt-2.5 text-xs text-[#d6cde0]">{t.advice}</p>
                    <EvidenceList lines={t.evidence} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="carnival-panel rounded-2xl p-4">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[#e2b154]">
                <Pin className="h-4 w-4" />
                {activeHero.name} LTO Upgrades (Valve config)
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
                      className="min-w-0 space-y-1.5 rounded-lg border border-[#e2b154]/20 bg-[#120e18] px-2.5 py-2"
                    >
                      <div className="text-[#b3a8bf]">
                        <ItemSummary dataset={dataset} item={baseItem} />
                      </div>
                      <div className="flex min-w-0 gap-1.5 border-t border-white/10 pt-1.5 text-[#2dd4bf]">
                        <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#e2b154]" />
                        <ItemSummary dataset={dataset} item={upgradedItem} />
                      </div>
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
                <span>View shop formulas (?)</span>
              </button>
            </div>

            <div className="carnival-panel rounded-2xl p-4">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[#f43f5e]">
                <AlertTriangle className="h-4 w-4" />
                4 Shop Weight Rules (Valve config)
              </h4>
              <ul className="mt-2 space-y-1.5 text-xs text-[#d6cde0]">
                <li>
                  • <strong className="text-[#f3ece1]">{cfg.upgradeWeightMultiplier}x held part:</strong> Holding a direct
                  part raises its upgrade&apos;s weight. Antiques get {antiqueBait}x, because the bonus is{' '}
                  {Math.round(cfg.antiqueUpgradeEffectiveness * 100)}% effective on them.
                </li>
                <li>
                  • <strong className="text-[#fda4af]">{cfg.skippedAffordableWeightMultiplier}x skipped:</strong> Leaving
                  an affordable item unbought cuts its later weight by {skipCutPct}%.
                </li>
                <li>
                  • <strong className="text-[#e2b154]">
                    {cfg.notAffordableWeightMultiplier}x or {cfg.notAffordableRerollWeightMultiplier}x unaffordable:
                  </strong>{' '}
                  The first applies in a new shop, the second on a reroll.
                </li>
                <li>
                  • <strong className="text-[#2dd4bf]">{cfg.excludedCraftableRecipeWeightMultiplier}x shop recipe:</strong>{' '}
                  Applies to the recipe of an item marked Shop Recipe Req once you hold all its parts.
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
