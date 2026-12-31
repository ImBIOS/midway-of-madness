import { useMemo, useState } from 'react';
import { Search, ShieldAlert, Sparkles } from 'lucide-react';
import type { EventNpcEntry, HeroEntry, MidwayDataset, RunContext } from '../types/midway';
import {
  evaluateAllNpcs,
  type NpcOverallVerdict,
  type OfferRating,
} from '../engine/npcAdvisor';
import { ItemSummary } from './ItemRecipeTree';

interface Props {
  dataset: MidwayDataset;
  ctx: RunContext;
  activeHero: HeroEntry;
}

const VERDICT_BADGE: Record<NpcOverallVerdict, { cls: string; label: string }> = {
  TAKE: { cls: 'border-[#2dd4bf]/50 bg-[#2dd4bf]/15 text-[#5eead4]', label: 'TAKE OFFER' },
  TAKE_GOLD: { cls: 'border-[#e2b154]/50 bg-[#e2b154]/15 text-[#f5ce7a]', label: 'TAKE GOLD' },
  SITUATIONAL: { cls: 'border-[#f59e0b]/50 bg-[#f59e0b]/15 text-[#fcd34d]', label: 'SITUATIONAL' },
  SKIP: { cls: 'border-[#f43f5e]/50 bg-[#f43f5e]/15 text-[#fda4af]', label: 'SKIP' },
};

const OFFER_BADGE: Record<OfferRating, string> = {
  BEST: 'border-[#2dd4bf]/50 bg-[#2dd4bf]/15 text-[#5eead4]',
  GOOD: 'border-[#e2b154]/40 bg-[#e2b154]/10 text-[#f5ce7a]',
  SITUATIONAL: 'border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#fcd34d]',
  AVOID: 'border-[#f43f5e]/35 bg-[#f43f5e]/10 text-[#fda4af]',
};

function spawnLabel(npc: EventNpcEntry): string {
  switch (npc.spawnType) {
    case 'vip_objective':
    case 'scheduled_group':
      return `Model estimate: ~${Math.round(npc.spawnChancePct)}% per run`;
    case 'boss_reward':
      return 'Fixed reward visit';
    case 'secret':
      return 'Secret encounter';
    case 'scheduled_guaranteed':
      return `Listed chance: ${npc.spawnChancePct}%`;
  }
}

export function NpcAdvisorView({ dataset, ctx, activeHero }: Props) {
  const [filter, setFilter] = useState<'all' | 'active' | NpcOverallVerdict>('all');
  const [search, setSearch] = useState('');

  const evaluated = useMemo(() => evaluateAllNpcs(dataset, ctx), [dataset, ctx]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return evaluated.filter((item) => {
      if (filter === 'active' && !item.canSpawnThisRound) return false;
      if (filter !== 'all' && filter !== 'active' && item.verdict !== filter) return false;
      if (q) {
        const hay = `${item.npc.name} ${item.npc.subtitle} ${item.headline} ${item.offers.map((o) => o.label).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [evaluated, filter, search]);

  const activeNowCount = evaluated.filter((e) => e.canSpawnThisRound).length;
  const vipGold = evaluated[0]?.vipGoldForAct ?? 250;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-num text-xs uppercase tracking-[0.2em] text-[#e2b154]">
            {evaluated.length} Funhouse Event NPCs
          </p>
          <h2 className="mt-1 text-2xl font-bold text-[#f3ece1] sm:text-3xl">
            Event NPC Offer Advisor
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#b3a8bf]">
            Advice for <strong className="text-[#f3ece1]">{activeHero.name}</strong> in Round {ctx.round} with{' '}
            {ctx.lives}/{ctx.maxLives} lives{ctx.hasEldritchCurse ? ' and an Eldritch curse' : ''}. VIP gold this act:{' '}
            <strong className="font-mono-num text-[#e2b154]">{vipGold}g</strong>. Offer values come from the game files.
            Verdicts are strategy judgment, not win-rate data.
          </p>
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#b3a8bf]" />
            <input
              type="text"
              aria-label="Search Event NPCs or offers"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search NPC or offer..."
              className="min-h-[38px] w-full rounded-lg border border-white/15 bg-[#15101c] py-1.5 pl-8 pr-3 text-xs text-[#f3ece1] placeholder-[#9f93ab]"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['all', `All NPCs (${evaluated.length})`],
            ['active', `Can Appear in Round ${ctx.round} (${activeNowCount})`],
            ['TAKE', 'Take Offer'],
            ['TAKE_GOLD', 'Take Gold'],
            ['SITUATIONAL', 'Situational'],
            ['SKIP', 'Skip'],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            aria-pressed={filter === val}
            onClick={() => setFilter(val)}
            className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              filter === val
                ? 'border-[#e2b154] bg-[#e2b154]/20 text-[#fff6e5]'
                : 'border-white/10 bg-[#17121f] text-[#b3a8bf] hover:text-[#f3ece1]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="carnival-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5 text-sm text-[#b3a8bf]">
          <span>No Event NPCs match your current filter or search query.</span>
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setSearch('');
            }}
            className="min-h-[36px] rounded-lg border border-[#e2b154]/50 bg-[#e2b154]/15 px-3.5 py-1.5 text-xs font-semibold text-[#fff6e5]"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map(({ npc, canSpawnThisRound, unlockedAtDifficulty, verdict, headline, reasoning, offers }) => {
            const badge = VERDICT_BADGE[verdict];
            return (
              <article
                key={npc.id}
                className={`rounded-2xl p-4 sm:p-5 transition ${
                  canSpawnThisRound ? 'carnival-panel-gold' : 'carnival-panel opacity-90'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-auto basis-60 items-start gap-3">
                    {npc.imgUrl && (
                      <img
                        src={npc.imgUrl}
                        alt={npc.name}
                        className="h-11 w-[60px] shrink-0 rounded-lg object-cover ring-1 ring-white/20"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-lg font-bold text-[#f3ece1]">{npc.name}</h3>
                        <span className={`rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-bold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        {canSpawnThisRound && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#2dd4bf]/15 px-1.5 py-0.5 font-mono-num text-[11px] text-[#5eead4]">
                            <Sparkles className="h-3 w-3" /> Can appear R{ctx.round}
                          </span>
                        )}
                        {!unlockedAtDifficulty && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-1.5 py-0.5 font-mono-num text-[11px] text-[#b3a8bf]">
                            <ShieldAlert className="h-3 w-3" /> Asc {npc.minAscensionLevel}+
                          </span>
                        )}
                      </div>
                      {npc.subtitle && <p className="mt-0.5 text-xs text-[#b3a8bf]">{npc.subtitle}</p>}
                    </div>
                  </div>

                  <div className="text-left font-mono-num text-[11px] text-[#b3a8bf] sm:text-right">
                    <div>Rounds: {npc.spawnRounds.join(', ')}</div>
                    <div>
                      {spawnLabel(npc)}
                      {npc.returnVisitDelay ? ` · Returns +${npc.returnVisitDelay}R` : ''}
                    </div>
                  </div>
                </div>

                <div className="mt-3 rounded-xl border border-white/10 bg-[#100c15] px-3 py-2.5">
                  <div className="text-xs font-semibold text-[#fff6e5]"><span className="text-[#7cf3e2]">Our judgment · </span>{headline}</div>
                  <p className="mt-1 text-xs leading-relaxed text-[#cfc6da]">{reasoning}</p>
                </div>

                <div className="mt-3 space-y-1.5">
                  {offers.map((offer) => (
                    <div
                      key={offer.id}
                      className="flex flex-col items-stretch gap-2 rounded-lg border border-white/5 bg-white/[0.025] px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono-num text-[11px] font-semibold ${OFFER_BADGE[offer.rating]}`}
                          >
                            {offer.rating}
                          </span>
                          <span className="font-medium text-[#f3ece1]">{offer.label}</span>
                        </div>
                        {offer.description && <p className="mt-1 text-[11px] text-[#b3a8bf]">Listed offer · {offer.description}</p>}
                        {offer.items.map((item) => (
                          <div key={item.id} className="mt-2 border-t border-white/10 pt-2">
                            <ItemSummary dataset={dataset} item={item} />
                          </div>
                        ))}
                      </div>
                      <div className="text-[11px] text-[#e2b154]">
                        Our assessment · {offer.evNote}
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
