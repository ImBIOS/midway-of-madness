import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Crown,
  Database,
  Loader2,
  Plus,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { HeroEntry, HeroTier, MidwayDataset } from '../types/midway';
import { evaluateSquad, rankHeroesForDraft } from '../engine/heroDraft';
import { fetchLiveExactLineupStats, type LiveLineupQueryResult } from '../engine/liveOpenDota';

interface Props {
  dataset: MidwayDataset;
  activeHero: HeroEntry;
  onSelectActiveHero: (internalName: string) => void;
  onLockAndOpenShop: (internalName: string) => void;
}

const TIER_COLORS: Record<HeroTier, string> = {
  S: 'border-[#e2b154]/70 bg-[#e2b154]/20 text-[#ffe29a]',
  A: 'border-[#2dd4bf]/60 bg-[#2dd4bf]/15 text-[#7cf3e2]',
  B: 'border-[#60a5fa]/45 bg-[#60a5fa]/12 text-[#bfdbfe]',
  C: 'border-[#f59e0b]/45 bg-[#f59e0b]/12 text-[#fde68a]',
  D: 'border-[#f43f5e]/50 bg-[#f43f5e]/15 text-[#fda4af]',
};

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m ${s.toString().padStart(2, '0')}s`;
}

export function HeroDraftView({ dataset, activeHero, onSelectActiveHero, onLockAndOpenShop }: Props) {
  const [teammateIds, setTeammateIds] = useState<number[]>([]);
  const [mode, setMode] = useState<'all' | 'highRank'>('all');
  const [onlyFree, setOnlyFree] = useState(false);
  const [teammateSearch, setTeammateSearch] = useState('');
  const [tableSearch, setTableSearch] = useState('');
  const [liveResult, setLiveResult] = useState<LiveLineupQueryResult | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const heroById = useMemo(() => new Map(dataset.heroes.map((h) => [h.id, h])), [dataset.heroes]);

  const sortedHeroesAlpha = useMemo(
    () => [...dataset.heroes].sort((a, b) => a.name.localeCompare(b.name)),
    [dataset.heroes]
  );

  const filteredTeammateChoices = useMemo(() => {
    const q = teammateSearch.trim().toLowerCase();
    if (!q) return sortedHeroesAlpha;
    return sortedHeroesAlpha.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.roles.some((r) => r.toLowerCase().includes(q))
    );
  }, [sortedHeroesAlpha, teammateSearch]);

  const teammateKey = [...teammateIds].sort((a, b) => a - b).join(',');
  const activeLiveStats =
    liveResult && [...liveResult.teammateIds].sort((a, b) => a - b).join(',') === teammateKey
      ? liveResult.statsByHeroId
      : undefined;

  useEffect(() => {
    setLiveError(null);
  }, [teammateKey]);

  const squadEval = useMemo(() => evaluateSquad(dataset, teammateIds), [dataset, teammateIds]);

  const allRanked = useMemo(
    () =>
      rankHeroesForDraft(dataset, teammateIds, {
        mode,
        onlyFree,
        exactLiveStats: activeLiveStats,
      }),
    [dataset, teammateIds, mode, onlyFree, activeLiveStats]
  );

  const topThree = useMemo(() => allRanked.slice(0, 3), [allRanked]);

  const tableRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return allRanked;
    return allRanked.filter(
      (c) =>
        c.hero.name.toLowerCase().includes(q) ||
        c.hero.roles.some((r) => r.toLowerCase().includes(q)) ||
        c.hero.tier.toLowerCase() === q
    );
  }, [allRanked, tableSearch]);

  const toggleTeammate = (id: number) => {
    setTeammateIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  async function runLiveOpenDotaLookup() {
    if (teammateIds.length === 0) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLiveLoading(true);
    setLiveError(null);
    try {
      const res = await fetchLiveExactLineupStats(dataset, teammateIds, controller.signal);
      setLiveResult(res);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setLiveError(err instanceof Error ? err.message : 'OpenDota query failed');
    } finally {
      setLiveLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-num text-xs uppercase tracking-[0.2em] text-[#e2b154]">
            {dataset.meta.totalRuns.toLocaleString()} OpenDota Public Runs · All 465 Hero Duos · Updated Daily
          </p>
          <h2 className="mt-1 text-2xl font-bold text-[#f3ece1] sm:text-3xl">
            Hero Picker &amp; Team Synergy Recommendations
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#a69bb0]">
            Click the 1 to 3 heroes your teammates picked. Midway Oracle instantly scores every remaining hero using
            daily OpenDota pairwise synergy lift, role coverage, and optional live exact-lineup queries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-white/15 bg-[#15101c] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode('all')}
              className={`rounded-md px-3 py-1 font-medium transition ${
                mode === 'all' ? 'bg-[#e2b154]/25 text-[#fff6e5]' : 'text-[#a69bb0] hover:text-[#f3ece1]'
              }`}
            >
              All Runs ({dataset.meta.overallWinRate}%)
            </button>
            <button
              type="button"
              onClick={() => setMode('highRank')}
              className={`rounded-md px-3 py-1 font-medium transition ${
                mode === 'highRank' ? 'bg-[#2dd4bf]/20 text-[#99f6e4]' : 'text-[#a69bb0] hover:text-[#f3ece1]'
              }`}
            >
              Divine+ ({dataset.meta.highRankWinRate}%)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setOnlyFree((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              onlyFree
                ? 'border-[#2dd4bf] bg-[#2dd4bf]/15 text-[#99f6e4]'
                : 'border-white/15 bg-[#15101c] text-[#a69bb0] hover:text-[#f3ece1]'
            }`}
          >
            Free Heroes Only (8)
          </button>
        </div>
      </div>

      <div className="carnival-panel-gold rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-[#f3ece1]">
              <Users className="h-4 w-4 text-[#e2b154]" />
              Step 1: What Did Your Teammates Pick? ({teammateIds.length}/3 Teammates)
            </h3>
            <p className="mt-0.5 text-xs text-[#a69bb0]">
              Click up to 3 teammates below. Leave empty to see overall strongest solo picks.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {teammateIds.length > 0 && (
              <button
                type="button"
                disabled={liveLoading}
                onClick={runLiveOpenDotaLookup}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2dd4bf]/50 bg-[#2dd4bf]/15 px-3 py-1.5 text-xs font-semibold text-[#99f6e4] transition hover:bg-[#2dd4bf]/25 disabled:opacity-60"
              >
                {liveLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radio className="h-3.5 w-3.5" />}
                <span>
                  {liveLoading
                    ? 'Querying OpenDota...'
                    : activeLiveStats
                      ? 'Refresh Live Exact WR'
                      : 'Query Exact Team WR Live (OpenDota)'}
                </span>
              </button>
            )}
            {teammateIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setTeammateIds([]);
                  setLiveResult(null);
                  setLiveError(null);
                }}
                className="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs text-[#a69bb0] hover:text-[#f3ece1]"
              >
                Clear teammates
              </button>
            )}
          </div>
        </div>

        <div className="mt-3 grid gap-2.5 sm:grid-cols-4">
          {[0, 1, 2].map((slotIdx) => {
            const hero = squadEval.heroes[slotIdx];
            if (!hero) {
              return (
                <div
                  key={slotIdx}
                  className="flex h-14 items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#100c16] text-xs text-[#7a6f85]"
                >
                  Teammate {slotIdx + 1} · Click below
                </div>
              );
            }
            return (
              <div
                key={hero.id}
                className="flex items-center gap-2 rounded-xl border border-[#e2b154]/45 bg-[#181222] p-2"
              >
                <img src={hero.portraitUrl} alt={hero.name} className="h-9 w-14 rounded-lg object-cover" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-[#f3ece1]">{hero.name}</div>
                  <div className="font-mono-num text-[10px] text-[#2dd4bf]">
                    {hero.winRate.toFixed(1)}% · {hero.tier}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Remove teammate ${hero.name}`}
                  onClick={() => toggleTeammate(hero.id)}
                  className="rounded p-1 text-[#a69bb0] hover:bg-white/10 hover:text-[#f3ece1]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}

          <div className="flex h-14 items-center justify-center gap-2 rounded-xl border border-[#2dd4bf]/45 bg-[#2dd4bf]/[0.08] px-3 text-xs font-semibold text-[#99f6e4]">
            <Sparkles className="h-4 w-4 text-[#2dd4bf]" />
            <span>
              Your Pick: {topThree[0] ? topThree[0].hero.name : 'Select below'}
            </span>
          </div>
        </div>

        <div className="mt-3 rounded-xl border border-white/10 bg-[#100c15] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#a69bb0]" />
              <input
                type="text"
                value={teammateSearch}
                onChange={(e) => setTeammateSearch(e.target.value)}
                placeholder="Quick-filter teammates by name or role (e.g. Sniper, Tank, Support)..."
                className="w-full rounded-lg border border-white/10 bg-[#17121f] py-1.5 pl-8 pr-3 text-xs text-[#f3ece1] placeholder-[#7a6f85] focus:border-[#e2b154]/60 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['Frontline', 'Boss DPS', 'Wave Clear', 'Support'] as const).map((role) => {
                const covered = squadEval.coveredRoles.includes(role);
                return (
                  <span
                    key={role}
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                      covered
                        ? 'border-[#2dd4bf]/40 bg-[#2dd4bf]/10 text-[#5eead4]'
                        : 'border-[#f43f5e]/30 bg-[#f43f5e]/10 text-[#fda4af]'
                    }`}
                  >
                    {covered ? '✓' : 'Need'} {role}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {filteredTeammateChoices.map((h) => {
              const picked = teammateIds.includes(h.id);
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => toggleTeammate(h.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition ${
                    picked
                      ? 'border-[#e2b154] bg-[#e2b154]/20 text-[#fff6e5] font-semibold'
                      : 'border-white/10 bg-white/[0.03] text-[#c7bdd0] hover:border-[#e2b154]/40 hover:text-[#f3ece1]'
                  }`}
                >
                  <img src={h.portraitUrl} alt="" className="h-4 w-7 rounded-sm object-cover" loading="lazy" />
                  <span>{h.name}</span>
                  {picked && <X className="h-3 w-3 text-[#e2b154]" />}
                </button>
              );
            })}
          </div>
        </div>

        {liveError && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-3 py-2 text-xs text-[#fde68a]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{liveError}</span>
          </div>
        )}

        {activeLiveStats && liveResult && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2dd4bf]/40 bg-[#2dd4bf]/10 px-3 py-2 text-xs text-[#99f6e4]">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 shrink-0 text-[#2dd4bf]" />
              <span>
                Live OpenDota exact-lineup query returned{' '}
                <strong>{Object.keys(activeLiveStats).length} candidate heroes</strong> across{' '}
                <strong>{liveResult.totalMatchedRuns.toLocaleString()} exact matches</strong> with your selected
                teammates.
              </span>
            </div>
            <span className="font-mono-num text-[10px] text-[#5eead4]">LIVE OPENDOTA SQL</span>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-lg font-bold text-[#fff6e5]">
            <Crown className="h-5 w-5 text-[#e2b154]" />
            Step 2: Top 3 Recommended Heroes For You
            {teammateIds.length > 0 && (
              <span className="font-sans text-xs font-normal text-[#a69bb0]">
                (paired with {squadEval.heroes.map((h) => h.name).join(' + ')})
              </span>
            )}
          </h3>
          <span className="font-mono-num text-[11px] text-[#a69bb0]">
            {activeLiveStats ? 'Ranked by Live Exact OpenDota WR + Duo Synergy + Roles' : 'Ranked by OpenDota Strength + 465-Duo Synergy + Roles'}
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {topThree.map((c, idx) => (
            <article
              key={c.hero.id}
              className={`flex flex-col justify-between rounded-2xl p-4 ${
                idx === 0 ? 'carnival-panel-gold ring-1 ring-[#e2b154]/45' : 'carnival-panel'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="relative">
                      <img
                        src={c.hero.portraitUrl}
                        alt={c.hero.name}
                        className="h-11 w-20 rounded-lg object-cover ring-1 ring-[#e2b154]/40"
                      />
                      <span className="absolute -left-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#e2b154] font-mono-num text-[11px] font-bold text-[#120d17]">
                        #{idx + 1}
                      </span>
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-base font-bold text-[#f3ece1]">{c.hero.name}</h4>
                        <span
                          className={`rounded border px-1.5 py-0.2 font-mono-num text-[10px] font-bold ${TIER_COLORS[c.hero.tier]}`}
                        >
                          {c.hero.tier}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#a69bb0]">
                        {c.hero.roles.join(' · ')} · {c.hero.isFree ? 'Free' : `${c.hero.unlockCostCogs} Cogs`}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 font-mono-num text-xs">
                  <div className="rounded-lg bg-[#110d17] p-2">
                    <div className="text-[10px] text-[#a69bb0]">
                      {c.exactLiveStat ? 'LIVE EXACT WR' : teammateIds.length > 0 ? 'Est. Team WR' : 'Hero Win Rate'}
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-[#2dd4bf]">
                      {c.estimatedSquadWinRate.toFixed(1)}%
                      {c.exactLiveStat && (
                        <span className="ml-1 text-[10px] font-normal text-[#a69bb0]">
                          ({c.exactLiveStat.games.toLocaleString()})
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#110d17] p-2">
                    <div className="text-[10px] text-[#a69bb0]">
                      {teammateIds.length > 0 ? 'Avg Synergy Lift' : 'Divine+ WR'}
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-[#e2b154]">
                      {teammateIds.length > 0 ? (
                        <span className={c.avgSynergyLift >= 0 ? 'text-[#2dd4bf]' : 'text-[#fda4af]'}>
                          {c.avgSynergyLift >= 0 ? '+' : ''}
                          {c.avgSynergyLift.toFixed(2)}%
                        </span>
                      ) : (
                        `${c.hero.highRankWinRate.toFixed(1)}%`
                      )}
                    </div>
                  </div>
                </div>

                {c.pairBreakdowns.length > 0 && (
                  <div className="mt-2.5 space-y-1">
                    {c.pairBreakdowns.map((p) => (
                      <div
                        key={p.teammateId}
                        className="flex items-center justify-between rounded-md bg-white/[0.03] px-2 py-1 font-mono-num text-[11px]"
                      >
                        <span className="text-[#c7bdd0]">w/ {p.teammateName}</span>
                        <span>
                          <strong className="text-[#f3ece1]">{p.winRate.toFixed(1)}%</strong>{' '}
                          <span className={p.synergyLift >= 0 ? 'text-[#2dd4bf]' : 'text-[#fda4af]'}>
                            ({p.synergyLift >= 0 ? '+' : ''}
                            {p.synergyLift.toFixed(1)}%)
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <ul className="mt-2.5 space-y-1 text-[11px] text-[#bdb2c8]">
                  {c.reasons.slice(0, 3).map((r) => (
                    <li key={r} className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-[#2dd4bf]" />
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => onLockAndOpenShop(c.hero.internalName)}
                className={`mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                  idx === 0
                    ? 'bg-[#e2b154] text-[#120d17] hover:bg-[#efc36b]'
                    : 'border border-[#e2b154]/45 bg-[#e2b154]/12 text-[#f5ce7a] hover:bg-[#e2b154]/22'
                }`}
              >
                <span>Pick {c.hero.name} &amp; Open Shop Advisor</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </article>
          ))}
        </div>
      </div>

      <div className="carnival-panel rounded-2xl p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-bold text-[#f3ece1]">
            <Sparkles className="h-4 w-4 text-[#2dd4bf]" />
            All {tableRows.length} Candidate Heroes Ranked
          </h3>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#a69bb0]" />
            <input
              type="text"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder="Filter hero, role, tier..."
              className="w-56 rounded-lg border border-white/15 bg-[#0e0b13] py-1 pl-8 pr-3 text-xs text-[#f3ece1] placeholder-[#7a6f85] focus:border-[#e2b154]/60 focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 font-mono-num text-[10px] uppercase tracking-wider text-[#a69bb0]">
                <th className="py-2 pr-3">Hero</th>
                <th className="px-2 py-2">Tier</th>
                <th className="px-2 py-2 text-right">Strength</th>
                <th className="px-2 py-2 text-right">
                  {activeLiveStats ? 'Live Exact WR' : 'All WR'}
                </th>
                <th className="px-2 py-2 text-right">Divine+ WR</th>
                <th className="px-2 py-2 text-right">Pick %</th>
                <th className="px-2 py-2 text-right">
                  {teammateIds.length > 0 ? 'Synergy Lift' : 'Unlock'}
                </th>
                <th className="px-2 py-2">Why Pick</th>
                <th className="py-2 pl-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {tableRows.map((c) => {
                const isActive = c.hero.internalName === activeHero.internalName;
                return (
                  <tr
                    key={c.hero.id}
                    className={`transition hover:bg-white/[0.03] ${isActive ? 'bg-[#e2b154]/[0.06]' : ''}`}
                  >
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={c.hero.portraitUrl}
                          alt={c.hero.name}
                          className="h-7 w-12 rounded object-cover ring-1 ring-white/15"
                          loading="lazy"
                        />
                        <div>
                          <div className="font-semibold text-[#f3ece1]">{c.hero.name}</div>
                          <div className="text-[10px] text-[#a69bb0]">{c.hero.roles.join(' · ')}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-2.5">
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 font-mono-num text-[11px] font-bold ${TIER_COLORS[c.hero.tier]}`}
                      >
                        {c.hero.tier}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono-num font-semibold">
                      <span className={c.hero.strengthDelta >= 0 ? 'text-[#2dd4bf]' : 'text-[#fda4af]'}>
                        {c.hero.strengthDelta >= 0 ? '+' : ''}
                        {c.hero.strengthDelta.toFixed(1)}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono-num text-[#f3ece1]">
                      {c.exactLiveStat ? (
                        <span className="font-bold text-[#2dd4bf]">
                          {c.exactLiveStat.winRate.toFixed(1)}%{' '}
                          <span className="text-[10px] font-normal text-[#a69bb0]">
                            ({c.exactLiveStat.games})
                          </span>
                        </span>
                      ) : (
                        `${c.hero.winRate.toFixed(1)}%`
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono-num text-[#5eead4]">
                      {c.hero.highRankWinRate.toFixed(1)}%
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono-num text-[#a69bb0]">
                      {c.hero.pickRate.toFixed(1)}%
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono-num">
                      {teammateIds.length > 0 ? (
                        <span className={c.avgSynergyLift >= 0 ? 'text-[#2dd4bf]' : 'text-[#fda4af]'}>
                          {c.avgSynergyLift >= 0 ? '+' : ''}
                          {c.avgSynergyLift.toFixed(2)}%
                        </span>
                      ) : c.hero.isFree ? (
                        <span className="text-[#5eead4]">Free</span>
                      ) : (
                        <span className="text-[#e2b154]">{c.hero.unlockCostCogs} Cogs</span>
                      )}
                    </td>
                    <td className="max-w-[260px] px-2 py-2.5 text-[11px] text-[#bdb2c8]">
                      {c.reasons.slice(0, 2).join(' · ')}
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleTeammate(c.hero.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#2dd4bf]/35 bg-[#2dd4bf]/10 px-2 py-1 text-[11px] font-medium text-[#5eead4] hover:bg-[#2dd4bf]/20"
                        >
                          <Plus className="h-3 w-3" /> Ally
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectActiveHero(c.hero.internalName)}
                          className="rounded-md border border-[#e2b154]/35 bg-[#e2b154]/10 px-2 py-1 text-[11px] font-medium text-[#f5ce7a] hover:bg-[#e2b154]/20"
                        >
                          {isActive ? 'Active' : 'Use'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="carnival-panel rounded-2xl p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-[#5eead4]">
            <Crown className="h-4 w-4 text-[#e2b154]" />
            Top Proven 4-Hero Teams (OpenDota Live)
          </h3>
          <p className="mt-0.5 text-[11px] text-[#a69bb0]">
            Click any squad to load its first 3 heroes as your teammates and see the 4th pick breakdown.
          </p>
          <div className="mt-3 space-y-2">
            {dataset.topTeams.slice(0, 8).map((team, idx) => (
              <div
                key={team.heroIds.join('-')}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#120e18] p-2.5"
              >
                <div className="flex items-center gap-1.5">
                  <span className="w-5 font-mono-num text-[11px] text-[#a69bb0]">#{idx + 1}</span>
                  {team.heroIds.map((hid) => {
                    const h = heroById.get(hid);
                    if (!h) return null;
                    return (
                      <button
                        key={hid}
                        type="button"
                        onClick={() => setTeammateIds(team.heroIds.slice(0, 3))}
                        title={`Load first 3 teammates from this ${team.winRate.toFixed(1)}% WR squad`}
                        className="group relative"
                      >
                        <img
                          src={h.portraitUrl}
                          alt={h.name}
                          className="h-7 w-12 rounded object-cover ring-1 ring-white/15 group-hover:ring-[#e2b154]"
                          loading="lazy"
                        />
                      </button>
                    );
                  })}
                </div>
                <div className="text-right font-mono-num text-xs">
                  <div className="font-bold text-[#2dd4bf]">{team.winRate.toFixed(1)}% WR</div>
                  <div className="text-[10px] text-[#a69bb0]">
                    {team.games.toLocaleString()} runs · {formatDuration(team.avgWinDurationSec)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="carnival-panel rounded-2xl p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-base font-bold text-[#fda4af]">
            <ShieldCheck className="h-4 w-4 text-[#f43f5e]" />
            Lowest Winrate 4-Hero Teams To Avoid
          </h3>
          <div className="mt-3 space-y-2">
            {dataset.avoidTeams.slice(0, 8).map((team) => (
              <div
                key={team.heroIds.join('-')}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#f43f5e]/20 bg-[#150d15] p-2.5"
              >
                <div className="flex items-center gap-1.5">
                  {team.heroIds.map((hid) => {
                    const h = heroById.get(hid);
                    if (!h) return null;
                    return (
                      <img
                        key={hid}
                        src={h.portraitUrl}
                        alt={h.name}
                        title={h.name}
                        className="h-7 w-12 rounded object-cover ring-1 ring-[#f43f5e]/30"
                        loading="lazy"
                      />
                    );
                  })}
                </div>
                <div className="text-right font-mono-num text-xs">
                  <div className="font-bold text-[#fda4af]">{team.winRate.toFixed(1)}% WR</div>
                  <div className="text-[10px] text-[#a69bb0]">{team.games.toLocaleString()} runs</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
