import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Coins,
  Compass,
  Flame,
  Hammer,
  Layers,
  Loader2,
  ScanSearch,
  Sparkles,
  Store,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type { HeroEntry, MidwayDataset, RunContext } from '../types/midway';
import type { OcrScanResult } from '../engine/ocrMatcher';
import { NpcDecision, ScanAdvice } from './GuideEvidence';
import { getItemDisplayName } from '../engine/itemRecipes';
import { ItemRecipeTree } from './ItemRecipeTree';
import { buildHeroGameplan, type StepPriority } from '../engine/runGuide';

interface Props {
  dataset: MidwayDataset;
  ctx: RunContext;
  activeHero: HeroEntry;
  shopState?: Parameters<typeof buildHeroGameplan>[3];
  isDesktop: boolean;
  ocrResult: OcrScanResult | null;
  ocrScanning: boolean;
  ocrStatus: string;
  onScanScreen: () => void;
  onScanImageFile: (file: File) => void;
  onClearOcr: () => void;
  onOpenHudMode: () => void;
  onUpdateContext: (patch: Partial<RunContext> | ((prev: RunContext) => RunContext)) => void;
  onTrackAndOpenShop: (itemId: string) => void;
  onOpenShopCalc: () => void;
  onOpenNpcs: () => void;
  onOpenCodex: (subtab?: 'items' | 'souvenirs' | 'augments' | 'perks') => void;
}

const PRIORITY_BADGE: Record<StepPriority, { cls: string; label: string }> = {
  DO_NOW: { cls: 'border-[#f43f5e]/55 bg-[#f43f5e]/18 text-[#fda4af]', label: 'DO NOW' },
  BUY: { cls: 'border-[#2dd4bf]/50 bg-[#2dd4bf]/15 text-[#7cf3e2]', label: 'BUY' },
  SAVE: { cls: 'border-[#e2b154]/50 bg-[#e2b154]/15 text-[#ffe29a]', label: 'SAVE' },
  AVOID: { cls: 'border-[#f59e0b]/50 bg-[#f59e0b]/15 text-[#fde68a]', label: 'AVOID' },
};

const PHASE_BADGE: Record<'Early' | 'Mid' | 'Late', string> = {
  Early: 'border-[#2dd4bf]/45 bg-[#2dd4bf]/12 text-[#7cf3e2]',
  Mid: 'border-[#e2b154]/45 bg-[#e2b154]/12 text-[#ffe29a]',
  Late: 'border-[#c084fc]/45 bg-[#c084fc]/12 text-[#e9d5ff]',
};

export function RunGuideView({
  dataset,
  ctx,
  activeHero,
  shopState,
  isDesktop,
  ocrResult,
  ocrScanning,
  ocrStatus,
  onScanScreen,
  onScanImageFile,
  onClearOcr,
  onOpenHudMode,
  onUpdateContext,
  onTrackAndOpenShop,
  onOpenShopCalc,
  onOpenNpcs,
  onOpenCodex,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pickedNpcId, setPickedNpcId] = useState<string | null>(null);
  const plan = useMemo(() => buildHeroGameplan(dataset, ctx, activeHero, shopState), [dataset, ctx, activeHero, shopState]);

  const stepRound = (delta: number) => {
    setPickedNpcId(null);
    onUpdateContext((prev) => ({
      ...prev,
      round: Math.min(14, Math.max(0, prev.round + delta)),
      rerollsUsedThisRound: 0,
    }));
  };

  const antiquePriceGap = (plan.backupAntique?.item.cost ?? 0) - (plan.primaryAntique?.item.cost ?? 0);
  const allActiveNpcs = useMemo(
    () => [
      ...plan.activeNpcs.take,
      ...plan.activeNpcs.takeGold,
      ...plan.activeNpcs.situational,
      ...plan.activeNpcs.skip,
    ],
    [plan.activeNpcs]
  );

  const selectedNpc = useMemo(
    () => allActiveNpcs.find((n) => n.npc.id === pickedNpcId) ?? allActiveNpcs[0] ?? null,
    [allActiveNpcs, pickedNpcId]
  );

  return (
    <div className="space-y-5">
      <section className="carnival-panel-gold rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src={activeHero.portraitUrl}
              alt={activeHero.name}
              className="h-14 w-24 shrink-0 rounded-xl object-cover ring-2 ring-[#e2b154]/55"
            />
            <div>
              <p className="font-mono-num text-[11px] uppercase tracking-[0.2em] text-[#e2b154]">
                {plan.actTitle} · Round {ctx.round} of 14
              </p>
              <h2 className="mt-0.5 text-xl font-bold text-[#fff6e5] sm:text-2xl">
                {activeHero.name} — {plan.roundName}
              </h2>
              <p className="mt-0.5 text-xs text-[#b3a8bf]">
                Tap <strong>Next Round</strong> after each room. No setup required.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={ctx.round <= 0}
              onClick={() => stepRound(-1)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-[#e6dff0] transition hover:bg-white/10 disabled:opacity-35"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={ctx.round >= 14}
              onClick={() => stepRound(1)}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#e2b154] px-4 py-2 text-sm font-bold text-[#120d17] transition hover:bg-[#efc36b] disabled:opacity-35"
            >
              <span>{ctx.round >= 14 ? 'Final Boss' : `Next Round (R${ctx.round + 1})`}</span>
              {ctx.round < 14 && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#2dd4bf]/30 bg-[#0f1a1d]/90 px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs text-[#d6cde0]">
            <ScanSearch className="h-4 w-4 shrink-0 text-[#2dd4bf]" />
            <span>
              <strong>Instant Shop / NPC Reader:</strong>{' '}
              {isDesktop
                ? 'Press Alt+F9 anywhere in Dota 2 or click Scan for advice.'
                : 'Paste any Dota 2 screenshot (Ctrl+V) or upload one for instant local advice.'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={ocrScanning}
              onClick={isDesktop ? onScanScreen : () => fileInputRef.current?.click()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#2dd4bf] px-3 py-1.5 text-xs font-bold text-[#0c1415] transition hover:bg-[#5eead4] disabled:opacity-60"
            >
              {ocrScanning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : isDesktop ? (
                <Camera className="h-3.5 w-3.5" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>{ocrScanning ? ocrStatus || 'Reading...' : isDesktop ? 'Scan Screen (Alt+F9)' : 'Scan Screenshot'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenHudMode}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#e6dff0] hover:bg-white/10"
            >
              <Layers className="h-3.5 w-3.5 text-[#2dd4bf]" />
              <span>Compact HUD</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              aria-label="Upload Dota 2 screenshot for OCR scan"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onScanImageFile(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {ocrResult && (
          <div className="mt-3 rounded-xl border border-[#2dd4bf]/55 bg-[#102024] p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 text-sm font-bold text-[#7cf3e2]">
                {ocrResult.matchedNpc?.npc.imgUrl ? (
                  <img
                    src={ocrResult.matchedNpc.npc.imgUrl}
                    alt={ocrResult.matchedNpc.npc.name}
                    className="h-8 w-11 shrink-0 rounded object-cover ring-1 ring-[#2dd4bf]/50"
                  />
                ) : (
                  <ScanSearch className="h-4 w-4 shrink-0 text-[#2dd4bf]" />
                )}
                <span>{ocrResult.headline}</span>
              </div>
              <button
                type="button"
                aria-label="Dismiss scan result"
                onClick={onClearOcr}
                className="rounded p-1 text-[#b3a8bf] hover:bg-white/10 hover:text-[#fff6e5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ScanAdvice dataset={dataset} scan={ocrResult} />
          </div>
        )}
      </section>

      <section className="grid gap-5 lg:grid-cols-12">
        <div className="carnival-panel rounded-2xl p-4 sm:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#fff6e5]">
              <Flame className="h-5 w-5 text-[#e2b154]" />
              1. Our plan for round {ctx.round}
            </h3>
            <button
              type="button"
              onClick={onOpenShopCalc}
              className="text-xs font-medium text-[#e2b154] hover:underline"
            >
              Open Shop Odds Calc →
            </button>
          </div>

          <ol className="mt-3 space-y-2.5">
            {plan.stepsNow.map((step, idx) => {
              const badge = PRIORITY_BADGE[step.priority];
              return (
                <li
                  key={step.id}
                  className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#120e18]/90 p-3.5"
                >
                  {step.imgUrl ? (
                    <img
                      src={step.imgUrl}
                      alt=""
                      className="h-9 w-12 shrink-0 rounded-lg object-cover ring-1 ring-[#e2b154]/45"
                    />
                  ) : (
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 font-mono-num text-xs font-bold text-[#fff6e5]">
                      {idx + 1}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-bold tracking-wider ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      <h4 className="text-sm font-bold text-[#fff6e5]">{step.title}</h4>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#cfc6da]">{step.detail}</p>
                    {step.item && (
                      <div className="mt-2"><ItemRecipeTree dataset={dataset} item={step.item} compact /></div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="carnival-panel rounded-2xl p-4 sm:p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#fff6e5]">
              <Store className="h-4 w-4 text-[#2dd4bf]" />
              2. Who&apos;s the Event NPC?
            </h3>
            <button
              type="button"
              onClick={onOpenNpcs}
              className="text-xs font-medium text-[#b3a8bf] hover:text-[#fff6e5]"
            >
              All 16 NPCs →
            </button>
          </div>
          <p className="mt-1 text-xs text-[#b3a8bf]">
            Choose an NPC to see the offer and why we favor it.
          </p>

          {allActiveNpcs.length === 0 ? (
            <div className="mt-3 rounded-xl border border-white/10 bg-[#120e18] p-4 text-xs text-[#b3a8bf]">
              No Event NPCs spawn on Round {ctx.round}. Focus on shopping and clearing the room!
            </div>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {allActiveNpcs.map((e) => {
                  const active = selectedNpc?.npc.id === e.npc.id;
                  const cls =
                    e.verdict === 'TAKE'
                      ? active
                        ? 'border-[#2dd4bf] bg-[#2dd4bf]/25 text-[#fff6e5]'
                        : 'border-[#2dd4bf]/35 bg-[#2dd4bf]/10 text-[#7cf3e2] hover:bg-[#2dd4bf]/20'
                      : e.verdict === 'SKIP'
                        ? active
                          ? 'border-[#f43f5e] bg-[#f43f5e]/25 text-[#fff6e5]'
                          : 'border-[#f43f5e]/35 bg-[#f43f5e]/10 text-[#fda4af] hover:bg-[#f43f5e]/20'
                        : active
                          ? 'border-[#e2b154] bg-[#e2b154]/25 text-[#fff6e5]'
                          : 'border-[#e2b154]/35 bg-[#e2b154]/10 text-[#ffe29a] hover:bg-[#e2b154]/20';
                  return (
                    <button
                      key={e.npc.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPickedNpcId(e.npc.id)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-semibold transition ${cls}`}
                    >
                      {e.npc.imgUrl ? (
                        <img
                          src={e.npc.imgUrl}
                          alt=""
                          className="h-5 w-7 shrink-0 rounded object-cover ring-1 ring-white/20"
                        />
                      ) : e.verdict === 'TAKE' ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : e.verdict === 'SKIP' ? (
                        <XCircle className="h-3.5 w-3.5" />
                      ) : (
                        <Coins className="h-3.5 w-3.5" />
                      )}
                      <span>{e.npc.name}</span>
                    </button>
                  );
                })}
              </div>

              {selectedNpc && (
                <div
                  className={`mt-3 flex items-start gap-3 rounded-xl border p-3.5 ${
                    selectedNpc.verdict === 'SKIP'
                      ? 'border-[#f43f5e]/50 bg-[#f43f5e]/12'
                      : selectedNpc.verdict === 'TAKE'
                        ? 'border-[#2dd4bf]/50 bg-[#2dd4bf]/12'
                        : 'border-[#e2b154]/50 bg-[#e2b154]/12'
                  }`}
                >
                  {selectedNpc.npc.imgUrl && (
                    <img
                      src={selectedNpc.npc.imgUrl}
                      alt={selectedNpc.npc.name}
                      className="h-11 w-[60px] shrink-0 rounded-lg object-cover ring-1 ring-white/25"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-mono-num text-[11px] font-bold uppercase tracking-wider opacity-85">
                      {selectedNpc.npc.name} · {selectedNpc.verdict.replace('_', ' ')}
                    </div>
                    <NpcDecision dataset={dataset} entry={selectedNpc} />
                    {selectedNpc.offers.filter((offer) => offer.id !== selectedNpc.recommendedOfferId).map((offer) => (
                      <div key={offer.id} className="mt-2 border-t border-white/10 pt-2 text-xs leading-relaxed">
                        <strong className="text-[#fff6e5]">{offer.label}</strong>
                        {offer.description && <p className="text-[#cfc6da]">{offer.description}</p>}
                        <p className="text-[#e2b154]">Our assessment · {offer.evNote}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-12">
        <div className="carnival-panel rounded-2xl p-4 sm:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#e2b154]">
              <Hammer className="h-4 w-4" />
              3. Suggested Antique
            </h3>
            <button
              type="button"
              onClick={() => onOpenCodex('items')}
              className="text-xs font-medium text-[#b3a8bf] hover:text-[#fff6e5]"
            >
              All {activeHero.antiquePool.length} Antiques →
            </button>
          </div>

          {plan.primaryAntique && (
            <div className="mt-3 rounded-xl border border-[#e2b154]/35 bg-[#120e18] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  {plan.primaryAntique.item.imgUrl && (
                    <img
                      src={plan.primaryAntique.item.imgUrl}
                      alt={plan.primaryAntique.item.name}
                      className="h-11 w-[60px] shrink-0 rounded-lg object-cover ring-2 ring-[#e2b154]/55"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-lg font-bold text-[#fff6e5]">{plan.primaryAntique.item.name}</h4>
                      <span className="rounded bg-[#e2b154]/20 px-2 py-0.5 font-mono-num text-xs font-semibold text-[#e2b154]">
                        {plan.primaryAntique.item.cost.toLocaleString()}g
                      </span>
                      <span className="rounded bg-white/10 px-2 py-0.5 font-mono-num text-[11px] text-[#d6cde0]">
                        Rd {plan.primaryAntique.unlockRound}+
                      </span>
                    </div>
                    {plan.primaryAntique.description && (
                      <p className="mt-1.5 text-xs leading-relaxed text-[#cfc6da]">
                        {plan.primaryAntique.description}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onTrackAndOpenShop(plan.primaryAntique!.item.id)}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-[#e2b154] px-3 py-1.5 text-xs font-bold text-[#120d17] hover:bg-[#efc36b]"
                >
                  <span>Track in Shop</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-[#e6dff0]">
                <strong className="text-[#7cf3e2]">Our pick</strong> · {plan.primaryAntique.why}
              </p>
              <div className="mt-3 border-t border-white/10 pt-2.5">
                <h5 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#e2b154]">
                  Components · Valve recipes
                </h5>
                <ItemRecipeTree dataset={dataset} item={plan.primaryAntique.item} />
              </div>
              {plan.primaryAntique.baitComponent && (
                <div className="mt-3 rounded-xl border border-[#2dd4bf]/35 bg-[#2dd4bf]/[0.08] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#7cf3e2]">
                      {plan.primaryAntique.baitComponent.imgUrl ? (
                        <img
                          src={plan.primaryAntique.baitComponent.imgUrl}
                          alt={plan.primaryAntique.baitComponent.name}
                          className="h-7 w-10 shrink-0 rounded-md object-cover ring-1 ring-[#2dd4bf]/55"
                        />
                      ) : (
                        <Sparkles className="h-4 w-4 shrink-0 text-[#2dd4bf]" />
                      )}
                      <span>
                        Hold {plan.primaryAntique.baitComponent.name} ({plan.primaryAntique.baitComponent.cost}g)
                      </span>
                    </div>
                    <span className="font-mono-num text-xs font-bold text-[#2dd4bf]">
                      {plan.primaryAntique.normalChancePct}% → {plan.primaryAntique.baitChancePct}% estimated
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#d6cde0]">{plan.primaryAntique.oddsNote}</p>
                </div>
              )}
              {plan.backupAntique && (
                <div className="mt-3 space-y-1 rounded-xl border border-white/10 p-3 text-xs leading-relaxed text-[#cfc6da]">
                  <button type="button" className="font-bold text-[#7cf3e2] hover:underline"
                    onClick={() => onTrackAndOpenShop(plan.backupAntique!.item.id)}>
                    Track alternative · {plan.backupAntique.item.name} →
                  </button>
                  <p>
                    {plan.backupAntique.item.cost.toLocaleString()}g · Rd {plan.backupAntique.unlockRound}+ ·{' '}
                    {antiquePriceGap === 0 ? 'Same price as the primary pick' :
                      `${Math.abs(antiquePriceGap).toLocaleString()}g ${antiquePriceGap < 0 ? 'less' : 'more'} than the primary pick`}
                  </p>
                  <p>{plan.backupAntique.description}</p>
                  <p>{plan.backupAntique.why}</p>
                  <ItemRecipeTree dataset={dataset} item={plan.backupAntique.item} compact />
                  {plan.backupAntique.baitComponent && (
                    <details>
                      <summary className="cursor-pointer text-[#7cf3e2]">
                        Hold {plan.backupAntique.baitComponent.name} ({plan.backupAntique.baitComponent.cost}g) · {plan.backupAntique.normalChancePct}% → {plan.backupAntique.baitChancePct}% estimated
                      </summary>
                      {plan.backupAntique.oddsNote}
                    </details>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="carnival-panel rounded-2xl p-4 sm:p-5 lg:col-span-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-[#2dd4bf]">
            <Compass className="h-4 w-4" />
            4. Core item plan
          </h3>
          <div className="mt-3 space-y-2">
            <p className="mb-3 text-xs leading-relaxed text-[#b3a8bf]">
              Our order uses {activeHero.name}&apos;s shop pool, item prices and round caps. OpenDota has no item win rates for this guide.
            </p>
            {plan.nextCoreChoices.length > 0 ? (
              <div className="space-y-2 rounded-xl border border-[#2dd4bf]/30 p-3 text-xs text-[#cfc6da]">
                <strong className="text-[#7cf3e2]">Next purchase · budget comparison</strong>
                <p>We favor the earliest shop, then the lowest price. We exclude held items and use the marked discount for this round only. Each option uses your current gold
                  {plan.lifeReserve > 0 && `, reserving ${plan.lifeReserve}g for a life`}.</p>
                {plan.nextCoreChoices.map(({ item, shopRound, balance, cost, parts }) => (
                  <div key={item.id}>
                  <button type="button" onClick={() => onTrackAndOpenShop(item.id)}
                    className="block w-full border-t border-white/10 pt-2 text-left hover:text-white">
                    <strong>{getItemDisplayName(item)} · {cost.toLocaleString()}g{cost !== item.cost && " discounted"}</strong> → Track
                    <span className="block">Round {shopRound} if offered · {Math.abs(balance).toLocaleString()}g {balance < 0 ? 'short' : 'left'}</span>
                  </button>
                  {parts && <p className="mb-1 text-[#5eead4]">{parts}</p>}
                  <ItemRecipeTree dataset={dataset} item={item} compact />
                  </div>
                ))}
              </div>
            ) : <p className="text-xs text-[#e2b154]">No unowned core items fit the remaining shops.</p>}
            {plan.coreItems.map(({ phase, item, unlockRound, reason }) => (
              <div
                key={item.id}
                className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#120e18] p-3"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {item.imgUrl && (
                    <img
                      src={item.imgUrl}
                      alt=""
                      className="h-8 w-11 shrink-0 rounded-md object-cover ring-1 ring-white/15"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono-num text-[11px] font-semibold ${PHASE_BADGE[phase]}`}
                      >
                        {phase}
                      </span>
                      <span className="truncate text-xs font-bold text-[#f3ece1]">{getItemDisplayName(item)}</span>
                    </div>
                    <div className="mt-0.5 font-mono-num text-[11px] text-[#b3a8bf]">
                      {item.cost.toLocaleString()}g · Rd {unlockRound}+
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onTrackAndOpenShop(item.id)}
                  className="min-h-[32px] shrink-0 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-[#d6cde0] hover:border-[#2dd4bf]/50 hover:text-[#7cf3e2]"
                >
                  Track
                </button>
                <p className="w-full text-xs leading-relaxed text-[#cfc6da]">{reason}</p>
                <div className="w-full min-w-0 border-t border-white/10 pt-2">
                  <ItemRecipeTree dataset={dataset} item={item} compact />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="grid gap-5 lg:grid-cols-2">
        <div className="carnival-panel rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#e2b154]">
              <Sparkles className="h-4 w-4" />
              5. Suggested souvenirs
            </h3>
            <button
              type="button"
              onClick={() => onOpenCodex('souvenirs')}
              className="text-xs font-medium text-[#b3a8bf] hover:text-[#fff6e5]"
            >
              All Souvenirs →
            </button>
          </div>
          <div className="mt-3 space-y-2">
            <p className="mb-3 text-xs leading-relaxed text-[#cfc6da]">
              We favor core souvenirs with more linked augments because they offer more ways to upgrade. Lower cost breaks ties.
            </p>
            {plan.topSouvenirs.map(({ souvenir, summary, linkedCount }) => (
              <div key={souvenir.id} className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#120e18] p-3">
                {souvenir.imgUrl && (
                  <img
                    src={souvenir.imgUrl}
                    alt={souvenir.name}
                    className="h-10 w-10 shrink-0 rounded-lg object-cover ring-1 ring-[#e2b154]/45"
                    loading="lazy"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#f3ece1]">{souvenir.name}</span>
                    <span className="font-mono-num text-[11px] text-[#2dd4bf]">{linkedCount} linked · {souvenir.cost.toLocaleString()}g</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#b3a8bf]">{summary}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="carnival-panel rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#2dd4bf]">
              <Sparkles className="h-4 w-4" />
              6. Suggested ability augments
            </h3>
            <button
              type="button"
              onClick={() => onOpenCodex('augments')}
              className="text-xs font-medium text-[#b3a8bf] hover:text-[#fff6e5]"
            >
              All Augments →
            </button>
          </div>
          <div className="mt-3 space-y-2">
            <p className="mb-3 text-xs leading-relaxed text-[#cfc6da]">
              We prioritize levels, then faster casts and damage. We favor Eldritch options within a group and limit each ability to two picks.
            </p>
            {plan.topAugments.map((aug) => (
              <div key={aug.id} className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#120e18] p-3">
                {aug.imgUrl && (
                  <img
                    src={aug.imgUrl}
                    alt=""
                    className="h-10 w-10 shrink-0 rounded-lg object-cover ring-1 ring-[#2dd4bf]/45"
                    loading="lazy"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#f3ece1]">{aug.title}</span>
                    <span className="rounded bg-[#e2b154]/15 px-2 py-0.5 font-mono-num text-[11px] text-[#e2b154]">
                      {aug.tag}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#b3a8bf]">{aug.detail}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#7cf3e2]">{aug.reason}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
