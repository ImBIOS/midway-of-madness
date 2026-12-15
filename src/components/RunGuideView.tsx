import { useMemo } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Coins,
  Compass,
  Flame,
  Hammer,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Store,
  XCircle,
} from 'lucide-react';
import type { HeroEntry, MidwayDataset, RunContext } from '../types/midway';
import { buildHeroGameplan, type StepPriority } from '../engine/runGuide';

interface Props {
  dataset: MidwayDataset;
  ctx: RunContext;
  activeHero: HeroEntry;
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

const ACT_MILESTONES: Array<{ act: 1 | 2 | 3; label: string; rounds: string; jumpRound: number }> = [
  { act: 1, label: 'Act 1: Economy & Bait', rounds: 'R0-R4', jumpRound: 1 },
  { act: 2, label: 'Act 2: Antique Spike', rounds: 'R5-R9', jumpRound: 5 },
  { act: 3, label: 'Act 3: Finale Prep', rounds: 'R10-R14', jumpRound: 10 },
];

export function RunGuideView({
  dataset,
  ctx,
  activeHero,
  onUpdateContext,
  onTrackAndOpenShop,
  onOpenShopCalc,
  onOpenNpcs,
  onOpenCodex,
}: Props) {
  const plan = useMemo(() => buildHeroGameplan(dataset, ctx, activeHero), [dataset, ctx, activeHero]);

  const setRound = (nextRound: number) => {
    const clamped = Math.min(14, Math.max(0, nextRound));
    onUpdateContext((prev) => ({ ...prev, round: clamped, rerollsUsedThisRound: 0 }));
  };

  return (
    <div className="space-y-6">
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
                Step-by-Step Playbook · {plan.actTitle}
              </p>
              <h2 className="mt-0.5 text-xl font-bold text-[#fff6e5] sm:text-2xl">
                {activeHero.name} — Round {ctx.round}: {plan.roundName}
              </h2>
              <p className="mt-0.5 text-xs text-[#b3a8bf]">
                {activeHero.roles.join(' · ')} · Shop Cap {plan.shopCap.toLocaleString()}g · Extra Life{' '}
                {plan.lifePrice}g · Next Reroll {plan.nextRerollCost}g
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={ctx.round <= 0}
              onClick={() => setRound(ctx.round - 1)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-[#e6dff0] transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={ctx.round >= 14}
              onClick={() => setRound(ctx.round + 1)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#e2b154] px-4 py-2 text-xs font-bold text-[#120d17] transition hover:bg-[#efc36b] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span>{ctx.round >= 14 ? 'Final Boss Round' : `Next Round (R${ctx.round + 1})`}</span>
              {ctx.round < 14 && <ArrowRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {ACT_MILESTONES.map((m) => {
            const active = plan.actNumber === m.act;
            return (
              <button
                key={m.act}
                type="button"
                aria-pressed={active}
                onClick={() => setRound(m.jumpRound)}
                className={`flex min-h-[42px] items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                  active
                    ? 'border-[#e2b154]/70 bg-[#e2b154]/18 font-semibold text-[#fff6e5]'
                    : 'border-white/10 bg-[#120e18]/80 text-[#b3a8bf] hover:border-white/25 hover:text-[#f3ece1]'
                }`}
              >
                <span>{m.label}</span>
                <span className="font-mono-num text-[11px] text-[#e2b154]">{m.rounds}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="carnival-panel rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-lg font-bold text-[#fff6e5]">
            <Flame className="h-5 w-5 text-[#e2b154]" />
            1. Do This Right Now (Round {ctx.round})
          </h3>
          <button
            type="button"
            onClick={onOpenShopCalc}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#e2b154]/35 bg-[#e2b154]/10 px-3 py-1 text-xs font-medium text-[#f5ce7a] hover:bg-[#e2b154]/20"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span>Check Exact Shop Roll</span>
          </button>
        </div>
        <p className="mt-1 text-xs text-[#b3a8bf]">
          Follow these steps between waves. Tap <strong>Next Round</strong> above each time you clear a room.
        </p>

        <ol className="mt-4 space-y-2.5">
          {plan.stepsNow.map((step, idx) => {
            const badge = PRIORITY_BADGE[step.priority];
            return (
              <li
                key={step.id}
                className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#120e18]/90 p-3.5"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 font-mono-num text-xs font-bold text-[#fff6e5]">
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-bold tracking-wider ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                    <h4 className="text-sm font-semibold text-[#f3ece1]">{step.title}</h4>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#cfc6da]">{step.detail}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="grid gap-5 lg:grid-cols-12">
        <div className="carnival-panel rounded-2xl p-4 sm:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#e2b154]">
              <Hammer className="h-4 w-4" />
              2. Best Antique to Chase on {activeHero.name}
            </h3>
            <button
              type="button"
              onClick={() => onOpenCodex('items')}
              className="text-xs font-medium text-[#b3a8bf] underline decoration-white/25 hover:text-[#f3ece1]"
            >
              See all {activeHero.antiquePool.length} Antiques
            </button>
          </div>

          {plan.primaryAntique && (
            <div className="mt-3 rounded-xl border border-[#e2b154]/35 bg-[#120e18] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-lg font-bold text-[#fff6e5]">{plan.primaryAntique.item.name}</h4>
                    <span className="rounded bg-[#e2b154]/20 px-2 py-0.5 font-mono-num text-xs font-semibold text-[#e2b154]">
                      {plan.primaryAntique.item.cost.toLocaleString()}g
                    </span>
                    <span className="rounded bg-white/10 px-2 py-0.5 font-mono-num text-[11px] text-[#d6cde0]">
                      Unlocks Round {plan.primaryAntique.unlockRound}
                    </span>
                  </div>
                  {plan.primaryAntique.description && (
                    <p className="mt-2 text-xs leading-relaxed text-[#cfc6da]">
                      {plan.primaryAntique.description}
                    </p>
                  )}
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

              {plan.primaryAntique.baitComponent && (
                <div className="mt-3 rounded-xl border border-[#2dd4bf]/35 bg-[#2dd4bf]/[0.08] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#7cf3e2]">
                      <Sparkles className="h-4 w-4 shrink-0 text-[#2dd4bf]" />
                      <span>
                        Shop Bait Trick: Buy {plan.primaryAntique.baitComponent.name} (
                        {plan.primaryAntique.baitComponent.cost}g) first
                      </span>
                    </div>
                    <span className="font-mono-num text-xs font-bold text-[#2dd4bf]">
                      {plan.primaryAntique.normalChancePct}% → {plan.primaryAntique.baitChancePct}% odds
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#d6cde0]">{plan.primaryAntique.why}</p>
                </div>
              )}

              {plan.backupAntique && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs text-[#b3a8bf]">
                  <span>
                    Backup Antique: <strong className="text-[#f3ece1]">{plan.backupAntique.item.name}</strong> (
                    {plan.backupAntique.item.cost.toLocaleString()}g, Round {plan.backupAntique.unlockRound}+)
                  </span>
                  <button
                    type="button"
                    onClick={() => onTrackAndOpenShop(plan.backupAntique!.item.id)}
                    className="font-medium text-[#e2b154] hover:underline"
                  >
                    Switch target
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="carnival-panel rounded-2xl p-4 sm:p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#2dd4bf]">
              <Compass className="h-4 w-4" />
              3. Core Items to Buy
            </h3>
            <span className="font-mono-num text-[11px] text-[#b3a8bf]">Early → Late</span>
          </div>
          <p className="mt-1 text-xs text-[#b3a8bf]">
            Pick these up as they unlock so you stay ahead of wave scaling.
          </p>

          <div className="mt-3 space-y-2.5">
            {plan.coreItems.map(({ phase, item, unlockRound }) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#120e18] p-3"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {item.imgUrl && (
                    <img
                      src={item.imgUrl}
                      alt=""
                      className="h-9 w-12 shrink-0 rounded-md object-cover ring-1 ring-white/15"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono-num text-[11px] font-semibold ${PHASE_BADGE[phase]}`}
                      >
                        {phase}
                      </span>
                      <span className="truncate text-xs font-bold text-[#f3ece1]">{item.name}</span>
                    </div>
                    <div className="mt-0.5 font-mono-num text-[11px] text-[#b3a8bf]">
                      {item.cost.toLocaleString()}g · Unlocks Rd {unlockRound}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onTrackAndOpenShop(item.id)}
                  className="min-h-[34px] shrink-0 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-[#d6cde0] hover:border-[#2dd4bf]/50 hover:text-[#7cf3e2]"
                >
                  Track
                </button>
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
              4. Best Souvenirs to Draft
            </h3>
            <button
              type="button"
              onClick={() => onOpenCodex('souvenirs')}
              className="text-xs font-medium text-[#b3a8bf] underline decoration-white/25 hover:text-[#f3ece1]"
            >
              All Souvenirs
            </button>
          </div>
          <p className="mt-1 text-xs text-[#b3a8bf]">
            When a Souvenir popup appears, prioritize these Core picks for {activeHero.name}:
          </p>
          <div className="mt-3 space-y-2">
            {plan.topSouvenirs.map(({ souvenir, summary, linkedCount }) => (
              <div key={souvenir.id} className="rounded-xl border border-white/10 bg-[#120e18] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#f3ece1]">{souvenir.name}</span>
                  <span className="font-mono-num text-[11px] text-[#2dd4bf]">
                    {linkedCount} scaling augments
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#b3a8bf]">{summary}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="carnival-panel rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#2dd4bf]">
              <Sparkles className="h-4 w-4" />
              5. Best Ability Augments to Pick
            </h3>
            <button
              type="button"
              onClick={() => onOpenCodex('augments')}
              className="text-xs font-medium text-[#b3a8bf] underline decoration-white/25 hover:text-[#f3ece1]"
            >
              All Augments
            </button>
          </div>
          <p className="mt-1 text-xs text-[#b3a8bf]">
            Prioritize these upgrades when choosing between Augment cards:
          </p>
          <div className="mt-3 space-y-2">
            {plan.topAugments.map((aug) => (
              <div key={aug.id} className="rounded-xl border border-white/10 bg-[#120e18] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#f3ece1]">{aug.title}</span>
                  <span className="rounded bg-[#e2b154]/15 px-2 py-0.5 font-mono-num text-[11px] text-[#e2b154]">
                    {aug.tag}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#b3a8bf]">{aug.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="carnival-panel rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-[#f3ece1]">
              <Store className="h-4 w-4 text-[#e2b154]" />
              6. Event NPC Cheat Sheet for Round {ctx.round}
            </h3>
            <p className="mt-0.5 text-xs text-[#b3a8bf]">
              If an Event NPC appears right after this wave, click the exact option listed below.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNpcs}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#e6dff0] hover:border-[#e2b154]/50"
          >
            <span>Open All 16 NPCs</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {plan.activeNpcs.take.length +
          plan.activeNpcs.takeGold.length +
          plan.activeNpcs.skip.length +
          plan.activeNpcs.situational.length ===
        0 ? (
          <div className="mt-3 rounded-xl border border-white/10 bg-[#120e18] p-3.5 text-xs text-[#b3a8bf]">
            No Funhouse Event NPCs spawn on Round {ctx.round}. Focus on clearing the room and shopping cleanly.
          </div>
        ) : (
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-[#2dd4bf]/30 bg-[#2dd4bf]/[0.06] p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#5eead4]">
                <CheckCircle2 className="h-4 w-4" /> Take Offer ({plan.activeNpcs.take.length})
              </div>
              <ul className="mt-2 space-y-1.5 text-xs text-[#d6cde0]">
                {plan.activeNpcs.take.length === 0 ? (
                  <li className="text-[#9f93ab]">None this round</li>
                ) : (
                  plan.activeNpcs.take.map((e) => {
                    const best = e.offers.find((o) => o.id === e.recommendedOfferId) ?? e.offers[0];
                    return (
                      <li key={e.npc.id}>
                        <strong className="text-[#fff6e5]">{e.npc.name}:</strong> {best?.label ?? e.headline}
                      </li>
                    );
                  })
                )}
              </ul>
            </div>

            <div className="rounded-xl border border-[#e2b154]/30 bg-[#e2b154]/[0.06] p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#f5ce7a]">
                <Coins className="h-4 w-4" /> Take Gold / Situational (
                {plan.activeNpcs.takeGold.length + plan.activeNpcs.situational.length})
              </div>
              <ul className="mt-2 space-y-1.5 text-xs text-[#d6cde0]">
                {plan.activeNpcs.takeGold.length + plan.activeNpcs.situational.length === 0 ? (
                  <li className="text-[#9f93ab]">None this round</li>
                ) : (
                  [...plan.activeNpcs.takeGold, ...plan.activeNpcs.situational].map((e) => {
                    const best = e.offers.find((o) => o.id === e.recommendedOfferId) ?? e.offers[0];
                    return (
                      <li key={e.npc.id}>
                        <strong className="text-[#fff6e5]">{e.npc.name}:</strong> {best?.label ?? e.headline}
                      </li>
                    );
                  })
                )}
              </ul>
            </div>

            <div className="rounded-xl border border-[#f43f5e]/30 bg-[#f43f5e]/[0.06] p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#fda4af]">
                {plan.activeNpcs.skip.length > 0 ? (
                  <XCircle className="h-4 w-4" />
                ) : (
                  <ShieldAlert className="h-4 w-4" />
                )}
                Skip Traps ({plan.activeNpcs.skip.length})
              </div>
              <ul className="mt-2 space-y-1.5 text-xs text-[#d6cde0]">
                {plan.activeNpcs.skip.length === 0 ? (
                  <li className="text-[#9f93ab]">No trap NPCs this round</li>
                ) : (
                  plan.activeNpcs.skip.map((e) => (
                    <li key={e.npc.id}>
                      <strong className="text-[#fff6e5]">{e.npc.name}:</strong> {e.headline}
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
