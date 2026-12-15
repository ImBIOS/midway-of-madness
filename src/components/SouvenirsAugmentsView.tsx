import { useMemo, useState } from 'react';
import { BookOpen, Coins, ScrollText, Search, ShieldAlert, Sparkles } from 'lucide-react';
import type { HeroEntry, MidwayDataset } from '../types/midway';
import {
  STRANGE_EXCHANGE_ROADMAP,
  cogsForPerkPoints,
  getHeroAugments,
  getHeroSouvenirs,
  maxPointsForCogs,
} from '../engine/buildAdvisor';

interface Props {
  dataset: MidwayDataset;
  activeHero: HeroEntry;
}

export function SouvenirsAugmentsView({ dataset, activeHero }: Props) {
  const [subtab, setSubtab] = useState<'souvenirs' | 'augments' | 'perks' | 'patches'>('souvenirs');
  const [search, setSearch] = useState('');
  const [cogsInput, setCogsInput] = useState(510);

  const augmentById = useMemo(() => new Map(dataset.augments.map((a) => [a.id, a])), [dataset.augments]);
  const souvenirGroups = useMemo(() => getHeroSouvenirs(dataset, activeHero), [dataset, activeHero]);
  const heroAugmentGroups = useMemo(() => getHeroAugments(dataset, activeHero), [dataset, activeHero]);

  const affordablePoints = maxPointsForCogs(cogsInput);
  const nextPointCost = affordablePoints < 80 ? cogsForPerkPoints(affordablePoints + 1) - cogsForPerkPoints(affordablePoints) : 0;

  const q = search.trim().toLowerCase();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-num text-xs uppercase tracking-[0.2em] text-[#e2b154]">
            {dataset.souvenirs.length} Souvenirs · {dataset.augments.length} Augments · Strange Exchange
          </p>
          <h2 className="mt-1 text-2xl font-bold text-[#f3ece1] sm:text-3xl">
            Souvenirs, Augments &amp; Cogs Planner ({activeHero.name})
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap rounded-lg border border-white/15 bg-[#15101c] p-0.5 text-xs">
            {(
              [
                ['souvenirs', `Souvenirs (${souvenirGroups.corePool.length + souvenirGroups.flexPool.length})`],
                ['augments', `Augments (${heroAugmentGroups.heroAugments.length + heroAugmentGroups.souvenirAugments.length})`],
                ['perks', 'Strange Exchange'],
                ['patches', 'Valve Patch Notes'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSubtab(k)}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  subtab === k ? 'bg-[#e2b154]/25 text-[#fff6e5]' : 'text-[#a69bb0] hover:text-[#f3ece1]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {(subtab === 'souvenirs' || subtab === 'augments') && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#a69bb0]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or effect..."
                className="w-52 rounded-lg border border-white/15 bg-[#15101c] py-1 pl-8 pr-3 text-xs text-[#f3ece1] placeholder-[#7a6f85] focus:border-[#e2b154]/60 focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {subtab === 'souvenirs' && (
        <div className="space-y-6">
          {(
            [
              {
                title: `${activeHero.name} Core Souvenir Pool (${souvenirGroups.corePool.length})`,
                subtitle: 'Primary Valve m_Souvenirs pool — prioritize drafting these early so Souvenir Augments scale them all run.',
                list: souvenirGroups.corePool,
                accent: 'text-[#e2b154]',
              },
              {
                title: `${activeHero.name} Flex Souvenir Pool (${souvenirGroups.flexPool.length})`,
                subtitle: 'Secondary Valve m_FlexSouvenirPool available to this hero.',
                list: souvenirGroups.flexPool,
                accent: 'text-[#2dd4bf]',
              },
            ] as const
          ).map((section) => {
            const filtered = section.list.filter(
              (s) => !q || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q)
            );
            return (
              <div key={section.title} className="space-y-3">
                <div>
                  <h3 className={`text-lg font-bold ${section.accent}`}>{section.title}</h3>
                  <p className="text-xs text-[#a69bb0]">{section.subtitle}</p>
                </div>
                <div className="grid gap-3.5 md:grid-cols-2">
                  {filtered.map((s) => {
                    const linkedAugs = s.augmentIds
                      .map((id) => augmentById.get(id))
                      .filter((a): a is NonNullable<typeof a> => Boolean(a));
                    return (
                      <article key={s.id} className="carnival-panel rounded-2xl p-4">
                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-sm font-bold text-[#f3ece1]">{s.name}</h4>
                          <div className="flex items-center gap-1.5 font-mono-num text-[10px]">
                            {s.activatable && (
                              <span className="rounded bg-[#2dd4bf]/15 px-1.5 py-0.5 text-[#5eead4]">ACTIVE</span>
                            )}
                            {s.cost > 0 && (
                              <span className="rounded bg-[#e2b154]/15 px-1.5 py-0.5 text-[#e2b154]">{s.cost}g</span>
                            )}
                          </div>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-[#bdb2c8]">{s.description}</p>
                        {linkedAugs.length > 0 && (
                          <div className="mt-3 space-y-1 border-t border-white/10 pt-2.5">
                            <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#e2b154]">
                              Linked Souvenir Augments ({linkedAugs.length})
                            </div>
                            {linkedAugs.map((aug) => (
                              <div key={aug.id} className="rounded-lg bg-[#100c15] px-2.5 py-1.5 text-[11px]">
                                <span className="font-semibold text-[#f3ece1]">{aug.name}: </span>
                                <span className="text-[#a69bb0]">{aug.description}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {subtab === 'augments' && (
        <div className="space-y-6">
          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-lg font-bold text-[#e2b154]">
              <Sparkles className="h-5 w-5" />
              {activeHero.name} Ability Augments ({heroAugmentGroups.heroAugments.length})
            </h3>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {heroAugmentGroups.heroAugments
                .filter((a) => !q || a.name.toLowerCase().includes(q) || a.description.toLowerCase().includes(q))
                .map((aug) => (
                  <div key={aug.id} className="carnival-panel rounded-xl p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold text-[#f3ece1]">{aug.name}</div>
                      {aug.isEldritchCapable && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-[#f43f5e]/15 px-1.5 py-0.5 font-mono-num text-[9px] text-[#fda4af]">
                          <ShieldAlert className="h-2.5 w-2.5" /> Eldritch
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#bdb2c8]">
                      {aug.description || Object.entries(aug.values).map(([k, v]) => `${k}: ${v}`).join(' · ')}
                    </p>
                  </div>
                ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-lg font-bold text-[#2dd4bf]">
              General &amp; Stat Augments ({heroAugmentGroups.generalAugments.length})
            </h3>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {heroAugmentGroups.generalAugments
                .filter((a) => !q || a.name.toLowerCase().includes(q) || a.description.toLowerCase().includes(q))
                .slice(0, 60)
                .map((aug) => (
                  <div key={aug.id} className="carnival-panel rounded-xl p-3">
                    <div className="text-xs font-semibold text-[#f3ece1]">{aug.name}</div>
                    <p className="mt-1 text-[11px] text-[#a69bb0]">
                      {aug.description || Object.entries(aug.values).map(([k, v]) => `${k}: ${v}`).join(' · ')}
                    </p>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {subtab === 'perks' && (
        <div className="space-y-5">
          <div className="carnival-panel-gold rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-bold text-[#f3ece1]">
                  <Coins className="h-5 w-5 text-[#e2b154]" />
                  Strange Exchange Cogs ROI Calculator
                </h3>
                <p className="mt-1 text-xs text-[#a69bb0]">
                  First point costs 20 Cogs; every next point costs +2 Cogs (cap 80 points). Perks reset for free anytime.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 rounded-xl border border-[#e2b154]/40 bg-[#100c15] px-3 py-2 text-xs">
                  <span className="text-[#a69bb0]">Your Cogs</span>
                  <input
                    type="number"
                    min={0}
                    max={20000}
                    step={50}
                    value={cogsInput}
                    onChange={(e) => setCogsInput(Math.max(0, Number(e.target.value) || 0))}
                    className="w-20 bg-transparent font-mono-num text-sm font-bold text-[#e2b154] focus:outline-none"
                  />
                </label>
                <div className="rounded-xl border border-[#2dd4bf]/40 bg-[#2dd4bf]/10 px-3.5 py-2 text-right font-mono-num">
                  <div className="text-[10px] text-[#5eead4]">Perk Points</div>
                  <div className="text-base font-bold text-[#99f6e4]">{affordablePoints} / 80</div>
                </div>
              </div>
            </div>
            {nextPointCost > 0 && (
              <p className="mt-2 font-mono-num text-[11px] text-[#a69bb0]">
                Spent: {cogsForPerkPoints(affordablePoints).toLocaleString()} Cogs · Next point (#{affordablePoints + 1}) costs{' '}
                <strong className="text-[#e2b154]">{nextPointCost} Cogs</strong>.
              </p>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {STRANGE_EXCHANGE_ROADMAP.map((step) => {
              const reached = affordablePoints >= step.targetPoints;
              return (
                <div
                  key={step.phase}
                  className={`rounded-2xl p-4 ${reached ? 'carnival-panel-gold' : 'carnival-panel'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-[#f3ece1]">{step.phase}</h4>
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono-num text-[10px] font-semibold ${
                        reached ? 'bg-[#2dd4bf]/20 text-[#5eead4]' : 'bg-white/10 text-[#e2b154]'
                      }`}
                    >
                      {step.targetPoints} pts · {step.cumulativeCogs.toLocaleString()} Cogs
                    </span>
                  </div>
                  <ul className="mt-2.5 space-y-1 text-xs text-[#fff6e5]">
                    {step.priorityPerks.map((p) => (
                      <li key={p}>• {p}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs leading-relaxed text-[#a69bb0]">{step.why}</p>
                </div>
              );
            })}
          </div>

          <div className="carnival-panel rounded-2xl p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#f3ece1]">
              <BookOpen className="h-4 w-4 text-[#e2b154]" />
              All Valve Strange Exchange Blessings ({dataset.blessings.length})
            </h3>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {dataset.blessings.map((b) => (
                <div key={b.id} className="rounded-xl border border-white/10 bg-[#110d17] p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#f3ece1]">{b.name}</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num text-[9px] text-[#e2b154]">
                      {b.category}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#a69bb0]">{b.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subtab === 'patches' && (
        <div className="space-y-4">
          {dataset.recentChanges.map((patch) => (
            <div key={patch.dateLabel} className="carnival-panel rounded-2xl p-5">
              <h3 className="flex items-center gap-2 text-lg font-bold text-[#e2b154]">
                <ScrollText className="h-5 w-5" />
                Official Valve Notes — {patch.dateLabel}
              </h3>
              <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#d6cde0]">
                {patch.notes.map((n, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="font-mono-num text-[#e2b154]">•</span>
                    <span>{n}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
