import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crown,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { HeroEntry, HeroTier, MidwayDataset } from '../types/midway';
import { evaluateSquad, rankHeroesForDraft } from '../engine/heroDraft';

interface Props {
  dataset: MidwayDataset;
  activeHero: HeroEntry;
  onSelectActiveHero: (internalName: string) => void;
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

export function HeroDraftView({ dataset, activeHero, onSelectActiveHero }: Props) {
  const [squadIds, setSquadIds] = useState<number[]>([activeHero.id]);
  const [mode, setMode] = useState<'all' | 'highRank'>('all');
  const [onlyFree, setOnlyFree] = useState(false);
  const [search, setSearch] = useState('');

  const heroById = useMemo(() => new Map(dataset.heroes.map((h) => [h.id, h])), [dataset.heroes]);

  const squadEval = useMemo(() => evaluateSquad(dataset, squadIds), [dataset, squadIds]);

  const ranked = useMemo(() => {
    const list = rankHeroesForDraft(dataset, squadIds, { mode, onlyFree });
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.hero.name.toLowerCase().includes(q) ||
        c.hero.roles.some((r) => r.toLowerCase().includes(q)) ||
        c.hero.tier.toLowerCase() === q
    );
  }, [dataset, squadIds, mode, onlyFree, search]);

  const toggleSquadHero = (id: number) => {
    setSquadIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-num text-xs uppercase tracking-[0.2em] text-[#e2b154]">
            {dataset.meta.totalRuns.toLocaleString()} OpenDota Public Runs · {dataset.meta.overallWinRate}% Avg Clear
          </p>
          <h2 className="mt-1 text-2xl font-bold text-[#f3ece1] sm:text-3xl">
            Hero Picker &amp; 4-Player Synergy Draft
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#a69bb0]">
            Lock 1 to 3 teammates to rank every remaining hero by teammate-adjusted Strength, live OpenDota pairwise
            synergy lift (all 465 duos), role coverage, and proven 4-hero comps.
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
          <h3 className="flex items-center gap-2 text-base font-bold text-[#f3ece1]">
            <Users className="h-4 w-4 text-[#e2b154]" />
            Your 4-Player Squad ({squadIds.length}/4)
          </h3>
          {squadIds.length > 0 && (
            <button
              type="button"
              onClick={() => setSquadIds([])}
              className="text-xs text-[#a69bb0] hover:text-[#f3ece1]"
            >
              Clear squad
            </button>
          )}
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          {[0, 1, 2, 3].map((slotIdx) => {
            const hero = squadEval.heroes[slotIdx];
            if (!hero) {
              return (
                <div
                  key={slotIdx}
                  className="flex h-16 items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#100c16] text-xs text-[#7a6f85]"
                >
                  Slot {slotIdx + 1} · Pick below
                </div>
              );
            }
            return (
              <div
                key={hero.id}
                className="flex items-center gap-2.5 rounded-xl border border-[#e2b154]/35 bg-[#181222] p-2"
              >
                <img src={hero.portraitUrl} alt={hero.name} className="h-10 w-16 rounded-lg object-cover" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-[#f3ece1]">{hero.name}</div>
                  <div className="font-mono-num text-[10px] text-[#2dd4bf]">
                    {hero.winRate.toFixed(1)}% · {hero.tier}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${hero.name}`}
                  onClick={() => toggleSquadHero(hero.id)}
                  className="rounded p-1 text-[#a69bb0] hover:bg-white/10 hover:text-[#f3ece1]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        {squadEval.heroes.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-3 font-mono-num">
              <span>
                Avg WR: <strong className="text-[#f3ece1]">{squadEval.avgHeroWinRate.toFixed(1)}%</strong>
              </span>
              <span>
                Divine+ WR: <strong className="text-[#2dd4bf]">{squadEval.avgHighRankWinRate.toFixed(1)}%</strong>
              </span>
              {squadEval.heroes.length >= 2 && (
                <span>
                  Duo Synergy Lift:{' '}
                  <strong className={squadEval.avgSynergyLift >= 0 ? 'text-[#2dd4bf]' : 'text-[#fda4af]'}>
                    {squadEval.avgSynergyLift >= 0 ? '+' : ''}
                    {squadEval.avgSynergyLift.toFixed(2)}%
                  </strong>
                </span>
              )}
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
                    {covered ? '✓' : '!'} {role}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {(squadEval.strengths.length > 0 || squadEval.warnings.length > 0) && (
          <div className="mt-3 space-y-1.5 text-xs">
            {squadEval.strengths.map((s) => (
              <div key={s} className="flex items-center gap-1.5 text-[#5eead4]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{s}</span>
              </div>
            ))}
            {squadEval.warnings.map((w) => (
              <div key={w} className="flex items-center gap-1.5 text-[#fda4af]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="carnival-panel rounded-2xl p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-base font-bold text-[#f3ece1]">
            <Sparkles className="h-4 w-4 text-[#2dd4bf]" />
            {squadIds.length > 0 ? 'Best Next Picks For Your Squad' : 'All 31 Heroes Ranked by Live Telemetry'}
          </h3>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#a69bb0]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter hero, role, tier..."
              className="w-56 rounded-lg border border-white/15 bg-[#0e0b13] py-1 pl-8 pr-3 text-xs text-[#f3ece1] placeholder-[#7a6f85] focus:border-[#e2b154]/60 focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 font-mono-num text-[10px] uppercase tracking-wider text-[#a69bb0]">
                <th className="py-2 pr-3">Hero</th>
                <th className="px-2 py-2">Tier</th>
                <th className="px-2 py-2 text-right">Strength</th>
                <th className="px-2 py-2 text-right">All WR</th>
                <th className="px-2 py-2 text-right">Divine+ WR</th>
                <th className="px-2 py-2 text-right">Pick %</th>
                <th className="px-2 py-2 text-right">
                  {squadIds.length > 0 ? 'Synergy Lift' : 'Unlock'}
                </th>
                <th className="px-2 py-2">Why Pick</th>
                <th className="py-2 pl-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {ranked.map((c) => {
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
                          <div className="text-[10px] text-[#a69bb0]">
                            {c.hero.roles.join(' · ')}
                          </div>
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
                      {c.hero.winRate.toFixed(1)}%
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono-num text-[#5eead4]">
                      {c.hero.highRankWinRate.toFixed(1)}%
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono-num text-[#a69bb0]">
                      {c.hero.pickRate.toFixed(1)}%
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono-num">
                      {squadIds.length > 0 ? (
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
                          onClick={() => toggleSquadHero(c.hero.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#2dd4bf]/35 bg-[#2dd4bf]/10 px-2 py-1 text-[11px] font-medium text-[#5eead4] hover:bg-[#2dd4bf]/20"
                        >
                          <Plus className="h-3 w-3" /> Squad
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
                        onClick={() => setSquadIds(team.heroIds)}
                        title={`Load ${h.name} squad`}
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
