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
import { cleanTooltipCopy, formatAugmentDescription, formatAugmentTitle } from '../utils/formatters';
import { NumericInput } from './NumericInput';

type SouvenirSubtab = 'souvenirs' | 'augments' | 'perks' | 'patches';

interface Props {
  dataset: MidwayDataset;
  activeHero: HeroEntry;
  subtab?: SouvenirSubtab;
  onChangeSubtab?: (next: SouvenirSubtab) => void;
}

export function SouvenirsAugmentsView({ dataset, activeHero, subtab: controlledSubtab, onChangeSubtab }: Props) {
  const [internalSubtab, setInternalSubtab] = useState<SouvenirSubtab>('souvenirs');
  const subtab = controlledSubtab ?? internalSubtab;
  const setSubtab = onChangeSubtab ?? setInternalSubtab;
  const [search, setSearch] = useState('');
  const [cogsInput, setCogsInput] = useState(510);

  const augmentById = useMemo(() => new Map(dataset.augments.map((a) => [a.id, a])), [dataset.augments]);
  const souvenirGroups = useMemo(() => getHeroSouvenirs(dataset, activeHero), [dataset, activeHero]);
  const heroAugmentGroups = useMemo(() => getHeroAugments(dataset, activeHero), [dataset, activeHero]);

  const affordablePoints = maxPointsForCogs(cogsInput);
  const nextPointCost = affordablePoints < 80 ? cogsForPerkPoints(affordablePoints + 1) - cogsForPerkPoints(affordablePoints) : 0;

  const q = search.trim().toLowerCase();

  const filteredSouvenirSections = useMemo(
    () =>
      [
        {
          title: `${activeHero.name} Core Souvenir Pool (${souvenirGroups.corePool.length})`,
          subtitle: 'Primary Souvenir pool for this hero. Draft these early so Souvenir Augments scale them all run.',
          list: souvenirGroups.corePool.filter(
            (s) => !q || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q)
          ),
          accent: 'text-[#e2b154]',
        },
        {
          title: `${activeHero.name} Flex Souvenir Pool (${souvenirGroups.flexPool.length})`,
          subtitle: 'Secondary Flex Souvenir pool available to this hero.',
          list: souvenirGroups.flexPool.filter(
            (s) => !q || s.name.toLowerCase().includes(q) || s.description.toLowerCase().includes(q)
          ),
          accent: 'text-[#2dd4bf]',
        },
      ],
    [activeHero.name, souvenirGroups, q]
  );

  const totalMatchingSouvenirs = filteredSouvenirSections.reduce((sum, sec) => sum + sec.list.length, 0);

  const filteredHeroAugments = useMemo(
    () =>
      heroAugmentGroups.heroAugments.filter((a) => {
        if (!q) return true;
        const cleanTitle = formatAugmentTitle(a.name, activeHero.name).toLowerCase();
        const cleanDesc = formatAugmentDescription(a.description, a.values, a.supportAbility, activeHero.name).toLowerCase();
        return cleanTitle.includes(q) || cleanDesc.includes(q) || a.name.toLowerCase().includes(q);
      }),
    [heroAugmentGroups.heroAugments, activeHero.name, q]
  );

  const filteredSouvenirAugments = useMemo(
    () =>
      heroAugmentGroups.souvenirAugments.filter((a) => {
        if (!q) return true;
        const cleanTitle = formatAugmentTitle(a.name).toLowerCase();
        const cleanDesc = formatAugmentDescription(a.description, a.values, a.supportAbility).toLowerCase();
        return cleanTitle.includes(q) || cleanDesc.includes(q);
      }),
    [heroAugmentGroups.souvenirAugments, q]
  );

  const filteredGeneralAugments = useMemo(
    () =>
      heroAugmentGroups.generalAugments
        .filter((a) => {
          if (!q) return true;
          const cleanTitle = formatAugmentTitle(a.name).toLowerCase();
          const cleanDesc = formatAugmentDescription(a.description, a.values, a.supportAbility).toLowerCase();
          return cleanTitle.includes(q) || cleanDesc.includes(q);
        })
        .slice(0, 60),
    [heroAugmentGroups.generalAugments, q]
  );

  const totalAugmentCount =
    heroAugmentGroups.heroAugments.length +
    heroAugmentGroups.souvenirAugments.length +
    Math.min(heroAugmentGroups.generalAugments.length, 60);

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
                ['augments', `Augments (${totalAugmentCount})`],
                ['perks', 'Strange Exchange'],
                ['patches', 'Valve Patch Notes'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                aria-pressed={subtab === k}
                onClick={() => setSubtab(k)}
                className={`min-h-[34px] rounded-md px-3 py-1 font-medium transition ${
                  subtab === k ? 'bg-[#e2b154]/25 text-[#fff6e5]' : 'text-[#b3a8bf] hover:text-[#f3ece1]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {(subtab === 'souvenirs' || subtab === 'augments') && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#b3a8bf]" />
              <input
                type="text"
                aria-label="Search souvenirs or augments"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or effect..."
                className="min-h-[38px] w-52 rounded-lg border border-white/15 bg-[#15101c] py-1.5 pl-8 pr-3 text-xs text-[#f3ece1] placeholder-[#9f93ab]"
              />
            </div>
          )}
        </div>
      </div>

      {subtab === 'souvenirs' && (
        totalMatchingSouvenirs === 0 ? (
          <div className="carnival-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5 text-sm text-[#b3a8bf]">
            <span>No Souvenirs for {activeHero.name} match &quot;{search}&quot;.</span>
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
            {filteredSouvenirSections
              .filter((section) => section.list.length > 0)
              .map((section) => (
                <div key={section.title} className="space-y-3">
                  <div>
                    <h3 className={`text-lg font-bold ${section.accent}`}>{section.title}</h3>
                    <p className="text-xs text-[#b3a8bf]">{section.subtitle}</p>
                  </div>
                  <div className="grid gap-3.5 md:grid-cols-2">
                    {section.list.map((s) => {
                      const linkedAugs = s.augmentIds
                        .map((id) => augmentById.get(id))
                        .filter((a): a is NonNullable<typeof a> => Boolean(a));
                      return (
                        <article key={s.id} className="carnival-panel rounded-2xl p-4">
                          <div className="flex items-start gap-3">
                            {s.imgUrl && (
                              <img
                                src={s.imgUrl}
                                alt={s.name}
                                className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-[#e2b154]/45"
                                loading="lazy"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <h4 className="text-sm font-bold text-[#f3ece1]">{s.name}</h4>
                                <div className="flex items-center gap-1.5 font-mono-num text-[11px]">
                                  {s.activatable && (
                                    <span className="rounded bg-[#2dd4bf]/15 px-1.5 py-0.5 text-[#5eead4]">ACTIVE</span>
                                  )}
                                  {s.cost > 0 && (
                                    <span className="rounded bg-[#e2b154]/15 px-1.5 py-0.5 text-[#e2b154]">{s.cost}g</span>
                                  )}
                                </div>
                              </div>
                              <p className="mt-1.5 text-xs leading-relaxed text-[#cfc6da]">
                                {cleanTooltipCopy(s.description)}
                              </p>
                            </div>
                          </div>
                          {linkedAugs.length > 0 && (
                            <div className="mt-3 space-y-1 border-t border-white/10 pt-2.5">
                              <div className="font-mono-num text-[11px] uppercase tracking-wider text-[#e2b154]">
                                Linked Souvenir Augments ({linkedAugs.length})
                              </div>
                              {linkedAugs.map((aug) => (
                                <div key={aug.id} className="rounded-lg bg-[#100c15] px-2.5 py-1.5 text-[11px]">
                                  <span className="font-semibold text-[#f3ece1]">
                                    {formatAugmentTitle(aug.name)}:{' '}
                                  </span>
                                  <span className="text-[#b3a8bf]">
                                    {formatAugmentDescription(aug.description, aug.values, aug.supportAbility)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </div>
              ))}
          </div>
        )
      )}

      {subtab === 'augments' && (
        filteredHeroAugments.length === 0 &&
        filteredSouvenirAugments.length === 0 &&
        filteredGeneralAugments.length === 0 ? (
          <div className="carnival-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5 text-sm text-[#b3a8bf]">
            <span>No Augments match &quot;{search}&quot;.</span>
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
            {filteredHeroAugments.length > 0 && (
              <div className="space-y-3">
                <h3 className="flex items-center gap-2 text-lg font-bold text-[#e2b154]">
                  <Sparkles className="h-5 w-5" />
                  {activeHero.name} Ability Augments ({filteredHeroAugments.length})
                </h3>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {filteredHeroAugments.map((aug) => (
                    <div key={aug.id} className="carnival-panel flex items-start gap-2.5 rounded-xl p-3.5">
                      {aug.imgUrl && (
                        <img
                          src={aug.imgUrl}
                          alt=""
                          className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-[#e2b154]/45"
                          loading="lazy"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-xs font-bold text-[#f3ece1]">
                            {formatAugmentTitle(aug.name, activeHero.name)}
                          </div>
                          {aug.isEldritchCapable && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[#f43f5e]/15 px-1.5 py-0.5 font-mono-num text-[11px] text-[#fda4af]">
                              <ShieldAlert className="h-3 w-3" /> Eldritch
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-[#cfc6da]">
                          {formatAugmentDescription(aug.description, aug.values, aug.supportAbility, activeHero.name)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {filteredSouvenirAugments.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-lg font-bold text-[#f5ce7a]">
                  {activeHero.name} Souvenir Augments ({filteredSouvenirAugments.length})
                </h3>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {filteredSouvenirAugments.map((aug) => (
                    <div key={aug.id} className="carnival-panel flex items-start gap-2.5 rounded-xl p-3.5">
                      {aug.imgUrl && (
                        <img
                          src={aug.imgUrl}
                          alt=""
                          className="h-9 w-9 shrink-0 rounded-lg object-cover ring-1 ring-[#f5ce7a]/45"
                          loading="lazy"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-xs font-bold text-[#f3ece1]">{formatAugmentTitle(aug.name)}</div>
                          {aug.isEldritchCapable && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[#f43f5e]/15 px-1.5 py-0.5 font-mono-num text-[11px] text-[#fda4af]">
                              <ShieldAlert className="h-3 w-3" /> Eldritch
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-[#cfc6da]">
                          {formatAugmentDescription(aug.description, aug.values, aug.supportAbility)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {filteredGeneralAugments.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-lg font-bold text-[#2dd4bf]">
                  General &amp; Stat Augments ({filteredGeneralAugments.length})
                </h3>
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {filteredGeneralAugments.map((aug) => (
                    <div key={aug.id} className="carnival-panel flex items-start gap-2.5 rounded-xl p-3">
                      {aug.imgUrl && (
                        <img
                          src={aug.imgUrl}
                          alt=""
                          className="h-8 w-10 shrink-0 rounded-md object-cover ring-1 ring-[#2dd4bf]/35"
                          loading="lazy"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[#f3ece1]">{formatAugmentTitle(aug.name)}</div>
                        <p className="mt-1 text-[11px] text-[#b3a8bf]">
                          {formatAugmentDescription(aug.description, aug.values, aug.supportAbility)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )
      )}

      {subtab === 'perks' && (
        <div className="space-y-5">
          <div className="carnival-panel-gold rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-bold text-[#f3ece1]">
                  <Coins className="h-5 w-5 text-[#e2b154]" />
                  Strange Exchange perk budget
                </h3>
                <p className="mt-1 text-xs text-[#b3a8bf]">
                  The first point costs 20 Cogs. Each next point costs 2 more, up to 80 points.
                  The spending order below is our strategy for managing risk and saving gold for upgrades.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <label className="flex min-h-[42px] items-center gap-2 rounded-xl border border-[#e2b154]/40 bg-[#100c15] px-3 py-2 text-xs">
                  <span className="text-[#b3a8bf]">Your Cogs</span>
                  <NumericInput
                    ariaLabel="Your Cogs balance"
                    min={0}
                    max={20000}
                    step={50}
                    value={cogsInput}
                    onChange={setCogsInput}
                    className="w-20 rounded bg-transparent font-mono-num text-sm font-bold text-[#e2b154]"
                  />
                </label>
                <div className="telemetry-chip rounded-xl px-3.5 py-2 text-right font-mono-num">
                  <div className="text-[11px] text-[#5eead4]">Perk Points</div>
                  <div className="text-base font-bold text-[#99f6e4]">{affordablePoints} / 80</div>
                </div>
              </div>
            </div>
            {nextPointCost > 0 && (
              <p className="mt-2 font-mono-num text-[11px] text-[#b3a8bf]">
                Spent: {cogsForPerkPoints(affordablePoints).toLocaleString()} Cogs · Next point (#{affordablePoints + 1}) costs{' '}
                <strong className="text-[#e2b154]">{nextPointCost} Cogs</strong>.
                {' '}You need {Math.max(0, cogsForPerkPoints(affordablePoints + 1) - cogsInput).toLocaleString()} more Cogs after using your balance.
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
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-[#f3ece1]">{step.phase}</h4>
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono-num text-[11px] font-semibold ${
                        reached ? 'bg-[#2dd4bf]/20 text-[#5eead4]' : 'bg-white/10 text-[#e2b154]'
                      }`}
                    >
                      {step.targetPoints} pts · {step.cumulativeCogs.toLocaleString()} Cogs
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#5eead4]">
                    {reached ? 'Within budget' : (step.cumulativeCogs - cogsInput).toLocaleString() + ' more Cogs needed'}
                    {' · '}Suggested priorities
                  </p>
                  <ul className="mt-2.5 space-y-1 text-xs text-[#fff6e5]">
                    {step.priorityPerks.map((p) => (
                      <li key={p}>• {p}</li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs leading-relaxed text-[#b3a8bf]"><strong>Our reasoning</strong> · {step.why}</p>
                </div>
              );
            })}
          </div>

          <div className="carnival-panel rounded-2xl p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#f3ece1]">
              <BookOpen className="h-4 w-4 text-[#e2b154]" />
              All Strange Exchange Blessings ({dataset.blessings.length})
            </h3>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {dataset.blessings.map((b) => (
                <div key={b.id} className="rounded-xl border border-white/10 bg-[#110d17] p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#f3ece1]">{b.name}</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num text-[11px] text-[#e2b154]">
                      {b.category}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#b3a8bf]">{cleanTooltipCopy(b.description)}</p>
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
                Official Valve Notes ({patch.dateLabel})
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
