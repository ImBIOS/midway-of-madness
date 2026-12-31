import { comparePicks, formatInterval, rateGap } from '../engine/draftStats';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Crown,
  Database,
  Loader2,
  Plus,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { isTauriDesktop } from '../bridge/desktopBridge';
import { heroPath } from './GuideLinks';
import type { DatasetMeta, HeroEntry, HeroTier, MidwayDataset } from '../types/midway';
import {
  evaluateSquad,
  formatRecord,
  formatSamplePeriod,
  isHeroInComfortPool,
  rankHeroesForDraft,
  signed,
  type ComfortTier,
  type DraftCandidate,
} from '../engine/heroDraft';
import { fetchLiveExactLineupStats, type LiveLineupQueryResult } from '../engine/liveOpenDota';
import {
  fetchOpenDotaPlayerProfile,
  parseDotaAccountInput,
  searchOpenDotaPlayers,
  type OpenDotaPlayerSearchResult,
  type PersonalWeightMode,
  type PlayerProfileHistory,
} from '../engine/playerHistory';

interface Props {
  dataset: MidwayDataset;
  activeHero: HeroEntry;
  teammateIds: number[];
  mode: 'all' | 'highRank';
  onlyFree: boolean;
  liveResult: LiveLineupQueryResult | null;
  playerProfile: PlayerProfileHistory | null;
  favoriteHeroIds: number[];
  personalWeight: PersonalWeightMode;
  onlyComfort: boolean;
  detectedGsiAccountId: number | null;
  onChangeTeammates: (next: number[] | ((prev: number[]) => number[])) => void;
  onChangeMode: (next: 'all' | 'highRank') => void;
  onChangeOnlyFree: (next: boolean) => void;
  onChangePlayerProfile: (next: PlayerProfileHistory | null) => void;
  onToggleFavoriteHero: (heroId: number) => void;
  onClearFavorites: () => void;
  onChangePersonalWeight: (next: PersonalWeightMode) => void;
  onChangeOnlyComfort: (next: boolean) => void;
  onChangeLiveResult: (next: LiveLineupQueryResult | null) => void;
  onLockAndStartGuide: (internalName: string) => void;
}

const TIER_COLORS: Record<HeroTier, string> = {
  S: 'border-[#e2b154]/70 bg-[#e2b154]/20 text-[#ffe29a]',
  A: 'border-[#2dd4bf]/60 bg-[#2dd4bf]/15 text-[#7cf3e2]',
  B: 'border-[#60a5fa]/45 bg-[#60a5fa]/12 text-[#bfdbfe]',
  C: 'border-[#f59e0b]/45 bg-[#f59e0b]/12 text-[#fde68a]',
  D: 'border-[#f43f5e]/50 bg-[#f43f5e]/15 text-[#fda4af]',
};

const COMFORT_STYLES: Record<Exclude<ComfortTier, null>, string> = {
  Expert: 'border-[#e2b154]/50 bg-[#e2b154]/15 text-[#ffe29a]',
  Comfort: 'border-[#2dd4bf]/45 bg-[#2dd4bf]/14 text-[#7cf3e2]',
  Familiar: 'border-[#60a5fa]/40 bg-[#60a5fa]/12 text-[#bfdbfe]',
  New: 'border-[#f59e0b]/40 bg-[#f59e0b]/12 text-[#fde68a]',
};

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}m ${s.toString().padStart(2, '0')}s`;
}

function formatLastMatch(iso: string | null): string {
  if (!iso) return 'Unknown activity';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Recent';
  return `Active ${dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

function formatComfortLabel(c: DraftCandidate): string {
  if (c.personalStat && c.personalStat.midwayGames > 0) {
    return `${c.comfortTier} · ${c.personalStat.midwayGames} Midway (${c.personalStat.midwayWinRate?.toFixed(0)}%) · ${c.personalStat.allGames}g`;
  }
  if (c.personalStat && c.personalStat.allGames > 0) {
    return `${c.comfortTier} · ${c.personalStat.allGames}g · ${c.personalStat.allWinRate.toFixed(0)}% WR`;
  }
  if (c.isFavorite) {
    return '★ Comfort Hero';
  }
  return 'New to you · 0 games';
}

interface EvidenceRow {
  label: string;
  winRate: number;
  wins: number;
  games: number;
  note?: string;
}

function buildEvidenceRows(c: DraftCandidate, mode: 'all' | 'highRank', teammateCount: number): EvidenceRow[] {
  const allRanks: EvidenceRow = {
    label: `${c.hero.name}, all ranks`,
    winRate: c.hero.winRate,
    wins: c.hero.wins,
    games: c.hero.games,
  };
  const divine: EvidenceRow = {
    label: `${c.hero.name}, Divine+`,
    winRate: c.hero.highRankWinRate,
    wins: c.hero.highRankWins,
    games: c.hero.highRankGames,
  };
  const rows = mode === 'highRank' ? [divine, allRanks] : [allRanks, divine];

  if (c.exactLiveStat) {
    rows.push({
      label: teammateCount === 3 ? 'This full team, live, all ranks' : 'Teams with these heroes, live, all ranks',
      winRate: c.exactLiveStat.winRate,
      wins: c.exactLiveStat.wins,
      games: c.exactLiveStat.games,
    });
  }
  for (const p of c.pairBreakdowns) {
    rows.push({
      label: `Duo with ${p.teammateName}, all ranks`,
      winRate: p.winRate,
      wins: p.wins,
      games: p.games,
      note: `${signed(p.synergyLift, 1)} pts lift (calculated)`,
    });
  }
  for (const [team, kind] of [
    [c.matchingTopTeams[0], 'high-win'],
    [c.matchingAvoidTeams[0], 'low-win'],
  ] as const) {
    if (!team) continue;
    rows.push({
      label: teammateCount === 3 ? `This full team, all ranks` : `A listed ${kind} team with these heroes, all ranks`,
      winRate: team.winRate,
      wins: team.wins,
      games: team.games,
    });
  }
  return rows;
}

function buildPersonalRows(c: DraftCandidate): EvidenceRow[] {
  const stat = c.personalStat;
  if (!stat) return [];
  const rows: EvidenceRow[] = [];
  if (stat.midwayGames > 0) {
    rows.push({
      label: 'You, Midway',
      winRate: stat.midwayWinRate ?? (stat.midwayWins / stat.midwayGames) * 100,
      wins: stat.midwayWins,
      games: stat.midwayGames,
    });
  }
  if (stat.allGames > 0) {
    rows.push({ label: 'You, Dota 2 games', winRate: stat.allWinRate, wins: stat.allWins, games: stat.allGames });
  }
  return rows;
}

function CandidateEvidence({
  candidate: c,
  meta,
  mode,
  teammateCount,
  liveQueriedAt,
  profileSyncedAt,
  personalScored,
}: {
  candidate: DraftCandidate;
  meta: DatasetMeta;
  mode: 'all' | 'highRank';
  teammateCount: number;
  liveQueriedAt: string | null;
  profileSyncedAt: number | null;
  personalScored: boolean;
}) {
  const personalRows = buildPersonalRows(c);
  const rows = [...buildEvidenceRows(c, mode, teammateCount), ...personalRows];
  return (
    <>
      <section aria-label={`Recorded results for ${c.hero.name}`} className="mt-3">
        <h5 className="text-[11px] font-semibold text-[#99f6e4]">Measured results</h5>
        <dl className="mt-1 divide-y divide-white/[0.06] text-[11px]">
          {rows.map((row) => (
            <div key={row.label} className="flex items-start justify-between gap-3 py-1.5">
              <dt className="min-w-0 text-[#d6cde0]">
                {row.label}
                {row.note && <span className="block text-[#b3a8bf]">{row.note}</span>}
              </dt>
              <dd className="shrink-0 text-right font-mono-num">
                <strong className="text-[#f3ece1]">{row.games ? `${row.winRate.toFixed(1)}%` : '—'}</strong>
                <span className="block text-[#b3a8bf]">
                  {formatInterval(row.wins, row.games)}<br />
                  {row.wins.toLocaleString('en-US')} / {row.games.toLocaleString('en-US')} won
                </span>
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-1 text-[11px] leading-relaxed text-[#b3a8bf]">
          Source: OpenDota public matches, {formatSamplePeriod(meta)}.
          {c.exactLiveStat && liveQueriedAt
            ? ` Live results queried on ${new Date(liveQueriedAt).toLocaleString()}.`
            : ''}
          {personalRows.length > 0 && profileSyncedAt
            ? ` Your rows: OpenDota profile history, synced ${new Date(profileSyncedAt).toLocaleDateString()}${personalScored ? '' : ', not used in this score'}.`
            : ''}
        </p>
      </section>

      <section aria-label={`Score factors for ${c.hero.name}`} className="mt-3 border-t border-white/10 pt-2.5">
        <h5 className="text-[11px] font-semibold text-[#ffe29a]">Why this score</h5>
        <ul className="mt-1 space-y-1.5 text-[11px]">
          {c.scoreFactors.map((f) => (
            <li key={f.label}>
              <div className="flex items-start justify-between gap-3">
                <span className="text-[#d6cde0]">
                  {f.label}{' '}
                  <span className={f.basis === 'judgment' ? 'text-[#fde68a]' : 'text-[#7cf3e2]'}>
                    ({f.basis === 'judgment' ? 'our judgment' : 'calculated'})
                  </span>
                </span>
                <strong className="shrink-0 font-mono-num text-[#f3ece1]">{signed(f.value)}</strong>
              </div>
              {f.basis === 'judgment' && <p className="mt-0.5 leading-relaxed text-[#b3a8bf]">{f.detail}</p>}
            </li>
          ))}
        </ul>
        <details className="mt-1.5 text-[11px] text-[#b3a8bf]">
          <summary className="cursor-pointer py-1 text-[#d6cde0] hover:text-[#fff6e5]">How it is calculated</summary>
          <ul className="mt-1 space-y-1 leading-relaxed">
            {c.scoreFactors
              .filter((f) => f.basis === 'calculated')
              .map((f) => (
                <li key={f.label}>
                  <strong className="text-[#d6cde0]">{f.label}:</strong> {f.detail}
                </li>
              ))}
            <li>We chose the weights. The score ranks heroes and does not predict your win rate.</li>
          </ul>
        </details>
      </section>
    </>
  );
}

export function HeroDraftView({
  dataset,
  activeHero,
  teammateIds,
  mode,
  onlyFree,
  liveResult,
  playerProfile,
  favoriteHeroIds,
  personalWeight,
  onlyComfort,
  detectedGsiAccountId,
  onChangeTeammates,
  onChangeMode,
  onChangeOnlyFree,
  onChangePlayerProfile,
  onToggleFavoriteHero,
  onClearFavorites,
  onChangePersonalWeight,
  onChangeOnlyComfort,
  onChangeLiveResult,
  onLockAndStartGuide,
}: Props) {
  const [teammateSearch, setTeammateSearch] = useState('');
  const [tableSearch, setTableSearch] = useState('');
  const [pickerExpanded, setPickerExpanded] = useState(false);
  const [showAllHeroes, setShowAllHeroes] = useState(false);
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  const [profileInput, setProfileInput] = useState(
    playerProfile ? String(playerProfile.accountId) : ''
  );
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<OpenDotaPlayerSearchResult[]>([]);
  const [comfortPickerOpen, setComfortPickerOpen] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const profileAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      profileAbortRef.current?.abort();
    };
  }, []);

  const heroById = useMemo(() => new Map(dataset.heroes.map((h) => [h.id, h])), [dataset.heroes]);
  const validHeroIds = useMemo(() => new Set(dataset.heroes.map((h) => h.id)), [dataset.heroes]);
  const favoriteSet = useMemo(() => new Set(favoriteHeroIds), [favoriteHeroIds]);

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

  const hasUsableProfile = Boolean(playerProfile && !playerProfile.isPrivateOrEmpty);
  const hasPersonalizationData = hasUsableProfile || favoriteHeroIds.length > 0;
  const personalizationActive = hasPersonalizationData && personalWeight !== 'meta';

  const comfortPoolCount = useMemo(() => {
    if (!hasPersonalizationData) return 0;
    return dataset.heroes.filter((h) =>
      isHeroInComfortPool(playerProfile?.byHeroId[h.id] ?? null, favoriteSet.has(h.id))
    ).length;
  }, [dataset.heroes, hasPersonalizationData, playerProfile, favoriteSet]);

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
        playerProfile,
        favoriteHeroIds,
        personalWeight,
        onlyComfort,
      }),
    [
      dataset,
      teammateIds,
      mode,
      onlyFree,
      activeLiveStats,
      playerProfile,
      favoriteHeroIds,
      personalWeight,
      onlyComfort,
    ]
  );

  const freePick = allRanked.find(p => p.hero.isFree);
  const unlockPick = allRanked.find(p => !p.hero.isFree);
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

  const squadFull = teammateIds.length >= 3;

  const toggleTeammate = (id: number) => {
    onChangeTeammates((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });
  };

  async function syncByAccountId(accountId: number) {
    profileAbortRef.current?.abort();
    const controller = new AbortController();
    profileAbortRef.current = controller;
    setProfileLoading(true);
    setProfileError(null);
    setSearchResults([]);
    try {
      const profile = await fetchOpenDotaPlayerProfile(accountId, validHeroIds, controller.signal);
      onChangePlayerProfile(profile);
      setProfileInput(String(profile.accountId));
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setProfileError(err instanceof Error ? err.message : 'Could not sync OpenDota profile');
    } finally {
      setProfileLoading(false);
    }
  }

  async function handleProfileSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseDotaAccountInput(profileInput);
    if (parsed.kind === 'empty') {
      setProfileError('Enter a Dota 2 Friend ID, OpenDota/Dotabuff link, or Steam name.');
      return;
    }

    if (parsed.kind === 'accountId') {
      await syncByAccountId(parsed.accountId);
      return;
    }

    profileAbortRef.current?.abort();
    const controller = new AbortController();
    profileAbortRef.current = controller;
    setProfileLoading(true);
    setProfileError(null);
    setSearchResults([]);
    try {
      const matches = await searchOpenDotaPlayers(parsed.query, controller.signal);
      if (matches.length === 0) {
        setProfileError(
          `No public OpenDota player found for "${parsed.query}". Try your numeric Dota 2 Friend ID or click ★ Pick My Heroes.`
        );
      } else if (matches.length === 1) {
        await syncByAccountId(matches[0].accountId);
      } else {
        setSearchResults(matches);
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setProfileError(err instanceof Error ? err.message : 'OpenDota search failed');
    } finally {
      setProfileLoading(false);
    }
  }

  async function runLiveOpenDotaLookup() {
    if (teammateIds.length === 0) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLiveLoading(true);
    setLiveError(null);
    try {
      const res = await fetchLiveExactLineupStats(dataset, teammateIds, controller.signal);
      onChangeLiveResult(res);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setLiveError(err instanceof Error ? err.message : 'OpenDota query failed');
    } finally {
      setLiveLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono-num text-xs uppercase tracking-[0.2em] text-[#e2b154]">
            <span className="live-only">Step 1 of 2 · </span>{dataset.meta.totalRuns.toLocaleString('en-US')} recorded runs
          </p>
          <h2 className="mt-1 text-2xl font-bold text-[#f3ece1] sm:text-3xl">
            Pick Your Best Hero
          </h2>
          <p className="live-only mt-1 max-w-xl text-sm text-[#b3a8bf]">
            Pick teammates or sync your Dota 2 history. Choose <strong>Play as</strong> for a round-by-round guide.
          </p>
          {!isTauriDesktop() && (
            <a href="./heroes/" className="mt-1 inline-block py-1 text-sm font-semibold text-[#ffe29a] underline underline-offset-4">
              Compare all {dataset.heroes.length} hero builds and win rates
            </a>
          )}
          <p className="mt-1 max-w-xl text-xs text-[#b3a8bf]">
            OpenDota public matches, {formatSamplePeriod(dataset.meta)}. Divine+ means the match’s average rank is
            Divine or higher ({dataset.meta.highRankRuns.toLocaleString('en-US')} runs).
          </p>
        </div>

        <div className="live-only flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="inline-flex rounded-lg border border-white/15 bg-[#15101c] p-0.5 text-xs">
            <button
              type="button"
              aria-pressed={mode === 'all'}
              onClick={() => onChangeMode('all')}
              className={`min-h-[34px] rounded-md px-3 py-1 font-medium transition ${
                mode === 'all' ? 'bg-[#e2b154]/25 text-[#fff6e5]' : 'text-[#b3a8bf] hover:text-[#f3ece1]'
              }`}
            >
              All Runs ({dataset.meta.overallWinRate}%)
            </button>
            <button
              type="button"
              aria-pressed={mode === 'highRank'}
              onClick={() => onChangeMode('highRank')}
              className={`min-h-[34px] rounded-md px-3 py-1 font-medium transition ${
                mode === 'highRank' ? 'bg-[#2dd4bf]/20 text-[#99f6e4]' : 'text-[#b3a8bf] hover:text-[#f3ece1]'
              }`}
            >
              Divine+ ({dataset.meta.highRankWinRate}%)
            </button>
          </div>

          <button
            type="button"
            aria-pressed={onlyFree}
            onClick={() => onChangeOnlyFree(!onlyFree)}
            className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              onlyFree
                ? 'border-[#2dd4bf] bg-[#2dd4bf]/15 text-[#99f6e4]'
                : 'border-white/15 bg-[#15101c] text-[#b3a8bf] hover:text-[#f3ece1]'
            }`}
          >
            Free Heroes Only ({dataset.heroes.filter((h) => h.isFree).length})
          </button>
        </div>
      </div>

      {/* Personal Hero History Panel */}
      <section
        aria-label="Personal hero history"
        className="live-only carnival-panel rounded-2xl border-[#2dd4bf]/25 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          {playerProfile ? (
            <div className="flex min-w-0 items-center gap-3">
              {playerProfile.avatarUrl ? (
                <img
                  src={playerProfile.avatarUrl}
                  alt={playerProfile.personaName}
                  className="h-10 w-10 shrink-0 rounded-xl object-cover ring-1 ring-[#2dd4bf]/50"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#2dd4bf]/40 bg-[#2dd4bf]/15 text-[#7cf3e2]">
                  <UserCheck className="h-5 w-5" />
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="truncate text-sm font-bold text-[#fff6e5]">
                    {playerProfile.personaName}
                  </h3>
                  <span className="rounded-md border border-[#2dd4bf]/35 bg-[#2dd4bf]/12 px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#7cf3e2]">
                    #{playerProfile.accountId}
                  </span>
                  {!playerProfile.isPrivateOrEmpty && (
                    <span className="font-mono-num text-[11px] text-[#b3a8bf]">
                      {playerProfile.playedPoolHeroCount}/{dataset.heroes.length} Midway heroes played
                      {playerProfile.midwayModeGames > 0
                        ? ` · ${playerProfile.midwayModeGames} Midway runs`
                        : ` · ${playerProfile.totalRecordedGames.toLocaleString()} Dota games`}
                    </span>
                  )}
                </div>
                {playerProfile.isPrivateOrEmpty ? (
                  <p className="mt-0.5 text-xs text-[#fde68a]">
                    0 public matches on OpenDota. Enable &quot;Expose Public Match Data&quot; in Dota 2 Settings →
                    Social, or click ★ Pick My Heroes.
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs text-[#b3a8bf]">
                    {personalWeight === 'meta'
                      ? 'Meta Only is on, so your history does not change the scores.'
                      : 'Your games and win rate on each hero change its score.'}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#2dd4bf]/35 bg-[#2dd4bf]/12 text-[#2dd4bf]">
                <UserCheck className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#f3ece1]">
                  Personalize For Your Hero Pool{' '}
                  <span className="font-normal text-[#b3a8bf]">(Optional)</span>
                </h3>
                <p className="mt-0.5 text-xs text-[#b3a8bf]">
                  Sync your Dota 2 history so we recommend heroes you actually play — or click ★ to star your comfort
                  picks.
                </p>
              </div>
            </div>
          )}

          {playerProfile ? (
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex rounded-lg border border-white/15 bg-[#120d17] p-0.5 text-[11px]"
                role="group"
                aria-label="Personalization weight"
              >
                {(
                  [
                    { key: 'balanced', label: 'Balanced' },
                    { key: 'comfort', label: 'Comfort First' },
                    { key: 'meta', label: 'Meta Only' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={personalWeight === opt.key}
                    onClick={() => onChangePersonalWeight(opt.key)}
                    className={`min-h-[32px] rounded-md px-2.5 py-1 font-semibold transition ${
                      personalWeight === opt.key
                        ? opt.key === 'comfort'
                          ? 'bg-[#2dd4bf]/25 text-[#99f6e4]'
                          : opt.key === 'balanced'
                            ? 'bg-[#e2b154]/25 text-[#fff6e5]'
                            : 'bg-white/15 text-[#f3ece1]'
                        : 'text-[#b3a8bf] hover:text-[#f3ece1]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {hasPersonalizationData && comfortPoolCount > 0 && (
                <button
                  type="button"
                  aria-pressed={onlyComfort}
                  title="Show only heroes with 5+ Dota games, any Midway run, or ★ starred"
                  onClick={() => onChangeOnlyComfort(!onlyComfort)}
                  className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    onlyComfort
                      ? 'border-[#e2b154] bg-[#e2b154]/20 text-[#ffe29a]'
                      : 'border-white/15 bg-white/[0.03] text-[#d6cde0] hover:border-[#e2b154]/45'
                  }`}
                >
                  My Heroes Only ({comfortPoolCount})
                </button>
              )}

              <button
                type="button"
                aria-expanded={comfortPickerOpen}
                onClick={() => setComfortPickerOpen((v) => !v)}
                className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  comfortPickerOpen || favoriteHeroIds.length > 0
                    ? 'border-[#e2b154]/50 bg-[#e2b154]/12 text-[#ffe29a]'
                    : 'border-white/15 bg-white/[0.03] text-[#d6cde0] hover:border-[#e2b154]/45'
                }`}
              >
                <Star className={`h-3.5 w-3.5 ${favoriteHeroIds.length > 0 ? 'fill-[#e2b154] text-[#e2b154]' : ''}`} />
                <span>Comfort{favoriteHeroIds.length > 0 ? ` (${favoriteHeroIds.length})` : ''}</span>
              </button>

              <button
                type="button"
                disabled={profileLoading}
                onClick={() => void syncByAccountId(playerProfile.accountId)}
                aria-label="Refresh player hero history from OpenDota"
                title="Refresh hero history"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-[#d6cde0] hover:border-[#2dd4bf]/50 hover:text-[#7cf3e2] disabled:opacity-50"
              >
                {profileLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangePlayerProfile(null);
                  setProfileInput('');
                  setProfileError(null);
                  setSearchResults([]);
                }}
                aria-label="Disconnect player profile"
                title="Disconnect profile"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-[#b3a8bf] hover:border-[#f43f5e]/50 hover:text-[#fda4af]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <form onSubmit={handleProfileSubmit} className="flex flex-1 flex-wrap items-center justify-end gap-2">
              <div className="relative min-w-[200px] flex-1 sm:max-w-[240px]">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#b3a8bf]" />
                <input
                  type="text"
                  aria-label="Dota 2 Friend ID, OpenDota URL, or Steam name"
                  value={profileInput}
                  onChange={(e) => {
                    setProfileInput(e.target.value);
                    if (profileError) setProfileError(null);
                  }}
                  placeholder="Friend ID, OpenDota link, or Steam name..."
                  className="min-h-[36px] w-full rounded-lg border border-white/15 bg-[#120d17] py-1.5 pl-8 pr-3 text-xs text-[#f3ece1] placeholder-[#9f93ab]"
                />
              </div>
              <button
                type="submit"
                disabled={profileLoading}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#2dd4bf]/55 bg-[#2dd4bf]/18 px-3 py-1.5 text-xs font-semibold text-[#99f6e4] transition hover:bg-[#2dd4bf]/28 disabled:opacity-60"
              >
                {profileLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <UserCheck className="h-3.5 w-3.5" />
                )}
                <span>{profileLoading ? 'Syncing...' : 'Sync History'}</span>
              </button>
              {detectedGsiAccountId && (
                <button
                  type="button"
                  disabled={profileLoading}
                  onClick={() => void syncByAccountId(detectedGsiAccountId)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#e2b154]/50 bg-[#e2b154]/15 px-3 py-1.5 text-xs font-semibold text-[#ffe29a] hover:bg-[#e2b154]/25"
                >
                  <Radio className="h-3.5 w-3.5" />
                  <span>Use Dota 2 #{detectedGsiAccountId}</span>
                </button>
              )}
              <button
                type="button"
                aria-expanded={comfortPickerOpen}
                onClick={() => setComfortPickerOpen((v) => !v)}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  comfortPickerOpen || favoriteHeroIds.length > 0
                    ? 'border-[#e2b154]/55 bg-[#e2b154]/15 text-[#ffe29a]'
                    : 'border-white/15 bg-white/[0.04] text-[#d6cde0] hover:border-[#e2b154]/45'
                }`}
              >
                <Star className={`h-3.5 w-3.5 ${favoriteHeroIds.length > 0 ? 'fill-[#e2b154] text-[#e2b154]' : ''}`} />
                <span>
                  {favoriteHeroIds.length > 0 ? `My Comfort (${favoriteHeroIds.length})` : 'Pick My Heroes'}
                </span>
              </button>
            </form>
          )}
        </div>

        {/* Manual-only weight & filter strip when user starred heroes without syncing OpenDota */}
        {!playerProfile && favoriteHeroIds.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs">
            <span className="text-[#cfc6da]">
              <strong className="text-[#ffe29a]">★ {favoriteHeroIds.length} comfort hero{favoriteHeroIds.length === 1 ? '' : 'es'}</strong>{' '}
              active in recommendations.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-white/15 bg-[#120d17] p-0.5 text-[11px]">
                {(
                  [
                    { key: 'balanced', label: 'Balanced' },
                    { key: 'comfort', label: 'Comfort First' },
                    { key: 'meta', label: 'Meta Only' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={personalWeight === opt.key}
                    onClick={() => onChangePersonalWeight(opt.key)}
                    className={`min-h-[30px] rounded-md px-2 py-0.5 font-semibold transition ${
                      personalWeight === opt.key
                        ? 'bg-[#e2b154]/25 text-[#fff6e5]'
                        : 'text-[#b3a8bf] hover:text-[#f3ece1]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-pressed={onlyComfort}
                onClick={() => onChangeOnlyComfort(!onlyComfort)}
                className={`min-h-[30px] rounded-lg border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                  onlyComfort
                    ? 'border-[#e2b154] bg-[#e2b154]/20 text-[#ffe29a]'
                    : 'border-white/15 bg-white/[0.03] text-[#d6cde0]'
                }`}
              >
                Starred Only ({favoriteHeroIds.length})
              </button>
            </div>
          </div>
        )}

        {profileError && (
          <div
            role="alert"
            className="mt-3 flex items-center gap-2 rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-3 py-2 text-xs text-[#fde68a]"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{profileError}</span>
          </div>
        )}

        {searchResults.length > 0 && (
          <div className="mt-3 rounded-xl border border-[#2dd4bf]/30 bg-[#100c15] p-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-[#99f6e4]">
                Select your Dota 2 account ({searchResults.length} matches)
              </span>
              <button
                type="button"
                onClick={() => setSearchResults([])}
                className="text-[11px] text-[#b3a8bf] hover:text-[#f3ece1]"
              >
                Dismiss
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {searchResults.map((acc) => (
                <button
                  key={acc.accountId}
                  type="button"
                  onClick={() => void syncByAccountId(acc.accountId)}
                  className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#171221] p-2 text-left transition hover:border-[#2dd4bf]/60 hover:bg-[#1e172b]"
                >
                  {acc.avatarUrl ? (
                    <img
                      src={acc.avatarUrl}
                      alt={acc.personaName}
                      className="h-9 w-9 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/10 text-xs font-bold text-[#d6cde0]">
                      {acc.personaName.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-[#fff6e5]">{acc.personaName}</div>
                    <div className="truncate font-mono-num text-[11px] text-[#b3a8bf]">
                      #{acc.accountId} · {formatLastMatch(acc.lastMatchTime)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {comfortPickerOpen && (
          <div className="mt-3 rounded-xl border border-[#e2b154]/30 bg-[#100c15] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#ffe29a]">
                Click heroes you already know well (★ Comfort Pool)
              </span>
              <div className="flex items-center gap-2">
                {favoriteHeroIds.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearFavorites}
                    className="rounded-md border border-white/15 px-2 py-0.5 text-[11px] text-[#b3a8bf] hover:text-[#fda4af]"
                  >
                    Clear stars
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setComfortPickerOpen(false)}
                  className="rounded-md border border-white/15 px-2 py-0.5 text-[11px] text-[#d6cde0] hover:text-[#fff6e5]"
                >
                  Done
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {sortedHeroesAlpha.map((h) => {
                const starred = favoriteSet.has(h.id);
                const stat = playerProfile?.byHeroId[h.id];
                return (
                  <button
                    key={h.id}
                    type="button"
                    aria-pressed={starred}
                    onClick={() => onToggleFavoriteHero(h.id)}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition ${
                      starred
                        ? 'border-[#e2b154] bg-[#e2b154]/20 font-semibold text-[#fff6e5]'
                        : 'border-white/10 bg-white/[0.03] text-[#d6cde0] hover:border-[#e2b154]/45'
                    }`}
                  >
                    <img src={h.portraitUrl} alt="" className="h-4 w-7 rounded-sm object-cover" />
                    <span>{h.name}</span>
                    {stat && stat.allGames > 0 && (
                      <span className="font-mono-num text-[10px] text-[#7cf3e2]">{stat.allGames}g</span>
                    )}
                    <Star
                      className={`h-3 w-3 ${
                        starred ? 'fill-[#e2b154] text-[#e2b154]' : 'text-[#8c819a]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <div className="live-only carnival-panel-gold rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-[#f3ece1]">
              <Users className="h-4 w-4 text-[#e2b154]" />
              Step 1: What Did Your Teammates Pick? ({teammateIds.length}/3 Teammates)
            </h3>
            <p className="mt-0.5 text-xs text-[#b3a8bf]">
              {squadFull
                ? '3/3 teammates locked. Remove one above to swap a teammate.'
                : 'Select up to 3 teammates below, or leave empty to rank heroes on their own.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {teammateIds.length > 0 && (
              <button
                type="button"
                disabled={liveLoading}
                onClick={runLiveOpenDotaLookup}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#2dd4bf]/50 bg-[#2dd4bf]/15 px-3 py-1.5 text-xs font-semibold text-[#99f6e4] transition hover:bg-[#2dd4bf]/25 disabled:opacity-60"
              >
                {liveLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radio className="h-3.5 w-3.5" />}
                <span>
                  {liveLoading
                    ? 'Querying OpenDota...'
                    : activeLiveStats
                      ? 'Refresh Live Team Win Rates'
                      : 'Get Live Team Win Rates (OpenDota)'}
                </span>
              </button>
            )}
            {teammateIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onChangeTeammates([]);
                  onChangeLiveResult(null);
                  setLiveError(null);
                  setPickerExpanded(true);
                }}
                className="min-h-[36px] rounded-lg border border-white/15 px-3 py-1.5 text-xs text-[#b3a8bf] hover:text-[#f3ece1]"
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
                <button
                  key={slotIdx}
                  type="button"
                  onClick={() => setPickerExpanded(true)}
                  className="flex h-14 items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#100c16] text-xs text-[#9f93ab] transition hover:border-[#e2b154]/50 hover:text-[#ffe29a]"
                >
                  + Teammate {slotIdx + 1}
                </button>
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
                  <div className="font-mono-num text-[11px] text-[#2dd4bf]">
                    {hero.winRate.toFixed(1)}% all ranks · {hero.tier}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Remove teammate ${hero.name}`}
                  onClick={() => toggleTeammate(hero.id)}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-[#b3a8bf] hover:bg-white/10 hover:text-[#f3ece1]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            );
          })}

          <div className="flex h-14 items-center justify-center gap-2 rounded-xl border border-[#2dd4bf]/45 bg-[#2dd4bf]/[0.08] px-3 text-xs font-semibold text-[#99f6e4]">
            <Sparkles className="h-4 w-4 shrink-0 text-[#2dd4bf]" />
            <span className="truncate">
              Your Pick: {topThree[0] ? topThree[0].hero.name : 'Select below'}
            </span>
          </div>
        </div>

        <div className="mt-3 rounded-xl border border-white/10 bg-[#100c15] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#b3a8bf]" />
              <input
                type="text"
                aria-label="Filter teammates by hero name or role"
                value={teammateSearch}
                onChange={(e) => {
                  setTeammateSearch(e.target.value);
                  if (!pickerExpanded) setPickerExpanded(true);
                }}
                placeholder="Filter teammates by name or role (e.g. Sniper, Support)..."
                className="min-h-[36px] w-full rounded-lg border border-white/15 bg-[#17121f] py-1.5 pl-8 pr-3 text-xs text-[#f3ece1] placeholder-[#9f93ab]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(['Frontline', 'Boss DPS', 'Wave Clear', 'Support'] as const).map((role) => {
                const covered = squadEval.coveredRoles.includes(role);
                return (
                  <span
                    key={role}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                      covered
                        ? 'border-[#2dd4bf]/40 bg-[#2dd4bf]/10 text-[#5eead4]'
                        : 'border-[#f43f5e]/30 bg-[#f43f5e]/10 text-[#fda4af]'
                    }`}
                  >
                    {covered ? '✓' : 'Need'} {role}
                  </span>
                );
              })}

              <button
                type="button"
                aria-expanded={pickerExpanded}
                onClick={() => setPickerExpanded((v) => !v)}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-[#d6cde0] hover:border-[#e2b154]/40"
              >
                <span>{pickerExpanded ? 'Hide grid' : 'Show heroes'}</span>
                {pickerExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {pickerExpanded && (
            <div className="mt-2.5">
              {filteredTeammateChoices.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#17121f] px-3 py-2.5 text-xs text-[#b3a8bf]">
                  <span>No heroes match &quot;{teammateSearch}&quot;.</span>
                  <button
                    type="button"
                    onClick={() => setTeammateSearch('')}
                    className="min-h-[32px] rounded-md border border-[#e2b154]/40 bg-[#e2b154]/10 px-2.5 py-1 text-xs font-medium text-[#f5ce7a]"
                  >
                    Clear search
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {filteredTeammateChoices.map((h) => {
                    const picked = teammateIds.includes(h.id);
                    const disabled = !picked && squadFull;
                    return (
                      <button
                        key={h.id}
                        type="button"
                        aria-pressed={picked}
                        disabled={disabled}
                        title={disabled ? '3/3 teammates selected. Remove a teammate above to swap.' : undefined}
                        onClick={() => toggleTeammate(h.id)}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition ${
                          picked
                            ? 'border-[#e2b154] bg-[#e2b154]/20 font-semibold text-[#fff6e5]'
                            : disabled
                              ? 'cursor-not-allowed border-white/5 bg-white/[0.015] text-[#7c7288] opacity-45'
                              : 'border-white/10 bg-white/[0.03] text-[#d6cde0] hover:border-[#e2b154]/40 hover:text-[#f3ece1]'
                        }`}
                      >
                        <img src={h.portraitUrl} alt="" className="h-4 w-7 rounded-sm object-cover" loading="lazy" />
                        <span>{h.name}</span>
                        {picked && <X className="h-3 w-3 text-[#e2b154]" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {liveError && (
          <div
            role="alert"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#f59e0b]/40 bg-[#f59e0b]/10 px-3 py-2 text-xs text-[#fde68a]"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{liveError}</span>
            </div>
            <button
              type="button"
              onClick={runLiveOpenDotaLookup}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[#fde68a]/40 bg-[#fde68a]/15 px-2.5 py-1 text-xs font-semibold text-[#fff6e5] hover:bg-[#fde68a]/25"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          </div>
        )}

        {activeLiveStats && liveResult && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#2dd4bf]/40 bg-[#2dd4bf]/10 px-3 py-2 text-xs text-[#99f6e4]">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 shrink-0 text-[#2dd4bf]" />
              <span>
                Live OpenDota results for <strong>{Object.keys(activeLiveStats).length} candidate heroes</strong> on
                teams that include your selected teammates. All ranks, so Divine+ does not filter these.
              </span>
            </div>
            <span className="font-mono-num text-[11px] text-[#5eead4]">Queried {new Date(liveResult.queriedAt).toLocaleString()}</span>
          </div>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-lg font-bold text-[#fff6e5]">
            <Crown className="h-5 w-5 text-[#e2b154]" />
            <span><span className="live-only">Step 2: </span>Top 3 Recommended Heroes</span>
            {teammateIds.length > 0 && (
              <span className="font-sans text-xs font-normal text-[#b3a8bf]">
                (paired with {squadEval.heroes.map((h) => h.name).join(' + ')})
              </span>
            )}
          </h3>
          <span className="font-mono-num text-[11px] text-[#b3a8bf]">
            Ranked by {personalizationActive ? 'your history + ' : ''}hero rating
            {teammateIds.length > 0 ? ` + ${activeLiveStats ? 'live team results + ' : ''}duo lift + role judgment` : ''}
          </span>
        </div>

        <p className="mb-3 text-xs text-[#c7bcd2]">
          Draft points rank picks. Observed gaps use percentage points (pp). Wider 95% Wilson confidence
          intervals (CI) mean more sampling uncertainty. Groups can share matches, so small gaps may be noise.
        </p>
        {freePick && unlockPick && (
          <details className="rounded-xl border border-white/10 px-3 py-2 text-xs leading-relaxed text-[#c7bcd2]">
            <summary className="cursor-pointer text-[#ffe29a]">
              Unlock comparison · {unlockPick.hero.name} for {unlockPick.hero.unlockCostCogs} Cogs or {freePick.hero.name} for free
            </summary>
            <p className="mt-2">Highest ranked in each group under your filters. {comparePicks(unlockPick, freePick, mode, dataset.meta)}.</p>
            {[freePick, unlockPick].map(p => {
              const record = freePick.exactLiveStat && unlockPick.exactLiveStat ? p.exactLiveStat! :
                mode === 'highRank' ? { wins: p.hero.highRankWins, games: p.hero.highRankGames } : p.hero;
              return <p key={p.hero.id}>{p.hero.name} · {formatRecord(record.wins, record.games)} · {formatInterval(record.wins, record.games)}</p>;
            })}
            <p>Our advice is to save the Cogs when the intervals overlap unless you prefer the paid hero’s playstyle.</p>
          </details>
        )}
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
                        width="80"
                        height="44"
                        loading="lazy"
                        fetchPriority="low"
                        className="h-11 w-20 rounded-lg object-cover ring-1 ring-[#e2b154]/40"
                      />
                      <span className="absolute -left-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#e2b154] font-mono-num text-[11px] font-bold text-[#120d17]">
                        #{idx + 1}
                      </span>
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-base font-bold text-[#f3ece1]">
                          {isTauriDesktop() ? c.hero.name : (
                            <a href={`./${heroPath(c.hero)}`} className="underline decoration-[#e2b154]/50 underline-offset-4 hover:text-[#ffe29a]">
                              {c.hero.name}
                            </a>
                          )}
                        </h4>
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono-num text-[11px] font-bold ${TIER_COLORS[c.hero.tier]}`}
                        >
                          {c.hero.tier}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#b3a8bf]">
                        {c.hero.roles.join(' · ')} · {c.hero.isFree ? 'Free' : `${c.hero.unlockCostCogs} Cogs`}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-pressed={c.isFavorite}
                    aria-label={c.isFavorite ? `Remove ${c.hero.name} from comfort heroes` : `Star ${c.hero.name} as a comfort hero`}
                    title={c.isFavorite ? 'Remove comfort star' : 'Star as a hero you know well'}
                    onClick={() => onToggleFavoriteHero(c.hero.id)}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition ${
                      c.isFavorite
                        ? 'border-[#e2b154]/60 bg-[#e2b154]/18 text-[#e2b154]'
                        : 'border-white/10 bg-white/[0.03] text-[#8f839e] hover:border-[#e2b154]/45 hover:text-[#ffe29a]'
                    }`}
                  >
                    <Star className={`h-4 w-4 ${c.isFavorite ? 'fill-[#e2b154]' : ''}`} />
                  </button>
                </div>

                {c.comfortTier && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-semibold ${COMFORT_STYLES[c.comfortTier]}`}
                    >
                      <span>{formatComfortLabel(c)}</span>
                      {personalWeight !== 'meta' && c.personalBonus !== 0 && (
                        <span className="opacity-85">
                          ({c.personalBonus > 0 ? '+' : ''}
                          {c.personalBonus.toFixed(1)})
                        </span>
                      )}
                    </span>
                  </div>
                )}

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-[#110d17] p-2">
                    <div className="text-[11px] text-[#b3a8bf]">Draft score</div>
                    <div className="mt-0.5 font-mono-num text-sm font-bold text-[#e2b154]">{signed(c.draftScore)}</div>
                    <div className="text-[11px] text-[#b3a8bf]">Calculated ranking</div>
                  </div>
                  <div className="rounded-lg bg-[#110d17] p-2">
                    <div className="text-[11px] text-[#b3a8bf]">
                      {c.exactLiveStat
                        ? teammateIds.length === 3 ? 'Live team, all ranks' : 'Live group, all ranks'
                        : teammateIds.length > 0
                          ? 'Team win rate estimate'
                          : `Win rate, ${mode === 'highRank' ? 'Divine+' : 'all ranks'}`}
                    </div>
                    <div className="mt-0.5 font-mono-num text-sm font-bold text-[#2dd4bf]">
                      {!c.exactLiveStat && !teammateIds.length && !(mode === 'highRank' ? c.hero.highRankGames : c.hero.games)
                        ? 'No sample'
                        : `${c.estimatedSquadWinRate.toFixed(1)}%`}
                    </div>
                    <div className="text-[11px] text-[#b3a8bf]">
                      {c.exactLiveStat || teammateIds.length === 0
                        ? 'Measured'
                        : 'Calculated: average hero win rate + duo lift'}
                    </div>
                  </div>
                </div>

                {topThree.length > 1 && (
                  <p className="mt-2 text-xs text-[#c7bcd2]">
                    {comparePicks(c, topThree[idx === 0 ? 1 : 0], mode, dataset.meta)}
                  </p>
                )}
                <CandidateEvidence
                  candidate={c}
                  meta={dataset.meta}
                  mode={mode}
                  teammateCount={teammateIds.length}
                  liveQueriedAt={liveResult?.queriedAt ?? null}
                  profileSyncedAt={playerProfile?.syncedAt ?? null}
                  personalScored={personalWeight !== 'meta'}
                />
              </div>

              <button
                type="button"
                onClick={() => onLockAndStartGuide(c.hero.internalName)}
                className={`mt-4 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                  idx === 0
                    ? 'bg-[#e2b154] text-[#120d17] hover:bg-[#efc36b]'
                    : 'border border-[#e2b154]/45 bg-[#e2b154]/12 text-[#f5ce7a] hover:bg-[#e2b154]/22'
                }`}
              >
                <span>Play as {c.hero.name}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </article>
          ))}
        </div>
      </div>

      <div className="flex justify-center">
        <button
          type="button"
          aria-expanded={showAllHeroes}
          onClick={() => setShowAllHeroes((v) => !v)}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-2 text-xs font-semibold text-[#e6dff0] transition hover:border-[#e2b154]/50 hover:bg-white/10"
        >
          <Sparkles className="h-4 w-4 text-[#2dd4bf]" />
          <span>
            {showAllHeroes
              ? 'Hide Full Hero Table & Squad Stats'
              : `Compare All ${allRanked.length} Heroes & Best 4-Hero Teams`}
          </span>
          {showAllHeroes ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {showAllHeroes && (
        <div className="carnival-panel rounded-2xl p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#f3ece1]">
              <Sparkles className="h-4 w-4 text-[#2dd4bf]" />
              {tableRows.length} Candidate Heroes by Draft Score
            </h3>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#b3a8bf]" />
              <input
                type="text"
                aria-label="Filter candidate heroes by name, role, or tier"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Filter hero, role, tier..."
                className="min-h-[36px] w-56 rounded-lg border border-white/15 bg-[#0e0b13] py-1.5 pl-8 pr-3 text-xs text-[#f3ece1] placeholder-[#9f93ab]"
              />
            </div>
          </div>

          {tableRows.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#100c15] p-4 text-xs text-[#b3a8bf]">
              <span>No candidate heroes match &quot;{tableSearch}&quot;.</span>
              <button
                type="button"
                onClick={() => {
                  setTableSearch('');
                  onChangeOnlyFree(false);
                  onChangeOnlyComfort(false);
                }}
                className="min-h-[34px] rounded-lg border border-[#e2b154]/45 bg-[#e2b154]/12 px-3 py-1.5 font-medium text-[#f5ce7a]"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <p className="mb-2 text-[11px] text-[#b3a8bf]">
                Win rates are measured: OpenDota public matches, {formatSamplePeriod(dataset.meta)}. Score, rating and
                duo lift are calculated from them. Role, listed-team and new-hero adjustments are our judgment.
              </p>
              <table className="w-full min-w-[980px] text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 font-mono-num text-[11px] uppercase tracking-wider text-[#b3a8bf]">
                    <th className="py-2 pr-3">Hero</th>
                    <th className="px-2 py-2">Tier</th>
                    {hasPersonalizationData && <th className="px-2 py-2">Your History</th>}
                    <th className="px-2 py-2 text-right">Score</th>
                    <th className="px-2 py-2 text-right">Hero Rating</th>
                    <th className="px-2 py-2 text-right">
                      {activeLiveStats ? 'Live Team WR (or All Ranks)' : 'All Ranks WR'}
                    </th>
                    <th className="px-2 py-2 text-right">Divine+ WR</th>
                    <th className="px-2 py-2 text-right">
                      {teammateIds.length > 0 ? 'Avg Duo Lift' : 'Unlock'}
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
                              <div className="text-[11px] text-[#b3a8bf]">{c.hero.roles.join(' · ')}</div>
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
                        {hasPersonalizationData && (
                          <td className="px-2 py-2.5 font-mono-num">
                            {c.comfortTier ? (
                              <span
                                className={`inline-block rounded border px-1.5 py-0.5 text-[11px] font-semibold ${COMFORT_STYLES[c.comfortTier]}`}
                              >
                                {c.personalStat && c.personalStat.allGames > 0
                                  ? `${c.personalStat.allWins}/${c.personalStat.allGames} won · ${c.personalStat.allWinRate.toFixed(0)}%`
                                  : c.isFavorite
                                    ? '★ Comfort'
                                    : '0g · New'}
                              </span>
                            ) : (
                              <span className="text-[#8c819a]">—</span>
                            )}
                          </td>
                        )}
                        <td className="px-2 py-2.5 text-right font-mono-num font-bold text-[#e2b154]">
                          {signed(c.draftScore)}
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
                              {c.exactLiveStat.winRate.toFixed(1)}%
                            </span>
                          ) : (
                            <span>
                              {c.hero.games ? `${c.hero.winRate.toFixed(1)}%` : '—'}{activeLiveStats ? ' (all ranks)' : ''}
                            </span>
                          )}
                          <span className="block whitespace-nowrap text-[11px] text-[#b3a8bf]">
                            {c.exactLiveStat
                              ? formatRecord(c.exactLiveStat.wins, c.exactLiveStat.games)
                              : formatRecord(c.hero.wins, c.hero.games)}
                            <br />{formatInterval((c.exactLiveStat ?? c.hero).wins, (c.exactLiveStat ?? c.hero).games)}
                          </span>
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono-num text-[#5eead4]">
                          {c.hero.highRankGames ? `${c.hero.highRankWinRate.toFixed(1)}%` : '—'}
                          <span className="block whitespace-nowrap text-[11px] text-[#b3a8bf]">
                            {formatRecord(c.hero.highRankWins, c.hero.highRankGames)}<br />{formatInterval(c.hero.highRankWins, c.hero.highRankGames)}
                          </span>
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono-num">
                          {teammateIds.length > 0 ? (
                            <span className={c.avgSynergyLift >= 0 ? 'text-[#2dd4bf]' : 'text-[#fda4af]'}>
                              {signed(c.avgSynergyLift)} pts
                              {c.pairBreakdowns.map((p) => (
                                <span
                                  key={p.teammateId}
                                  className="block whitespace-nowrap text-[11px] text-[#b3a8bf]"
                                >
                                  {p.teammateName}: {formatRecord(p.wins, p.games)}
                                </span>
                              ))}
                            </span>
                          ) : c.hero.isFree ? (
                            <span className="text-[#5eead4]">Free</span>
                          ) : (
                            <span className="text-[#e2b154]">{c.hero.unlockCostCogs} Cogs</span>
                          )}
                        </td>
                        <td className="max-w-[260px] px-2 py-2.5 text-[11px] text-[#cfc6da]">
                          {c.reasons.slice(0, 2).join(' · ')}
                          <span className="mt-0.5 block font-mono-num text-[#b3a8bf]">
                            {c.scoreFactors
                              .map((f) => `${f.label} ${signed(f.value)}${f.basis === 'judgment' ? ' (judgment)' : ''}`)
                              .join(' · ')}
                          </span>
                        </td>
                        <td className="py-2.5 pl-2 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-pressed={c.isFavorite}
                              aria-label={c.isFavorite ? `Unstar ${c.hero.name}` : `Star ${c.hero.name} as comfort hero`}
                              title={c.isFavorite ? 'Remove comfort star' : 'Star as comfort hero'}
                              onClick={() => onToggleFavoriteHero(c.hero.id)}
                              className={`flex h-8 w-8 items-center justify-center rounded-md border transition ${
                                c.isFavorite
                                  ? 'border-[#e2b154]/60 bg-[#e2b154]/20 text-[#e2b154]'
                                  : 'border-white/10 bg-white/[0.03] text-[#8f839e] hover:border-[#e2b154]/45 hover:text-[#ffe29a]'
                              }`}
                            >
                              <Star className={`h-3.5 w-3.5 ${c.isFavorite ? 'fill-[#e2b154]' : ''}`} />
                            </button>
                            <button
                              type="button"
                              disabled={squadFull}
                              title={squadFull ? '3/3 teammates locked' : `Add ${c.hero.name} as teammate`}
                              onClick={() => toggleTeammate(c.hero.id)}
                              className={`inline-flex min-h-[34px] items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                                squadFull
                                  ? 'cursor-not-allowed border-white/10 bg-white/[0.02] text-[#7c7288] opacity-50'
                                  : 'border-[#2dd4bf]/35 bg-[#2dd4bf]/10 text-[#5eead4] hover:bg-[#2dd4bf]/20'
                              }`}
                            >
                              <Plus className="h-3 w-3" /> Ally
                            </button>
                            <button
                              type="button"
                              onClick={() => onLockAndStartGuide(c.hero.internalName)}
                              className="min-h-[34px] rounded-md border border-[#e2b154]/35 bg-[#e2b154]/10 px-2.5 py-1 text-[11px] font-medium text-[#f5ce7a] hover:bg-[#e2b154]/20"
                            >
                              {isActive ? 'Guide' : 'Pick'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {showAllHeroes && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="carnival-panel rounded-2xl p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#5eead4]">
              <Crown className="h-4 w-4 text-[#e2b154]" />
              Highest Win Rate 4-Hero Teams
            </h3>
            <p className="mt-0.5 text-[11px] text-[#b3a8bf]">
              Measured across all ranks, {formatSamplePeriod(dataset.meta)}. Only teams with 250+ runs are listed. Click any
              squad to load its first 3 heroes as your teammates and see the 4th pick breakdown.
            </p>
            <div className="mt-3 space-y-2">
              {dataset.topTeams.slice(0, 8).map((team, idx) => {
                const alternativeIndex = idx === 0 ? 1 : 0;
                const alternative = dataset.topTeams[alternativeIndex];
                const names = team.heroIds
                  .map((hid) => heroById.get(hid)?.name)
                  .filter(Boolean)
                  .join(', ');
                return (
                  <button
                    key={team.heroIds.join('-')}
                    type="button"
                    onClick={() => onChangeTeammates(team.heroIds.slice(0, 3))}
                    aria-label={`Load first 3 allies from #${idx + 1} squad (${names}, ${team.winRate.toFixed(1)}% win rate)`}
                    className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#120e18] p-2.5 text-left transition hover:border-[#e2b154]/50 hover:bg-[#191322]"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="w-6 font-mono-num text-[11px] text-[#b3a8bf]">#{idx + 1}</span>
                      {team.heroIds.map((hid) => {
                        const h = heroById.get(hid);
                        if (!h) return null;
                        return (
                          <img
                            key={hid}
                            src={h.portraitUrl}
                            alt={h.name}
                            title={h.name}
                            className="h-7 w-12 rounded object-cover ring-1 ring-white/15"
                            loading="lazy"
                          />
                        );
                      })}
                    </div>
                    <div className="text-right font-mono-num text-xs">
                      <div className="font-bold text-[#2dd4bf]">{team.winRate.toFixed(1)}% WR</div>
                      <div className="text-[11px] text-[#b3a8bf]">
                        {formatInterval(team.wins, team.games)} · {rateGap(team.winRate, dataset.meta.overallWinRate)} vs all ranks<br />
                        {alternative && (
                          <span className="block">{rateGap(team.winRate, alternative.winRate)} vs squad #{alternativeIndex + 1}</span>
                        )}
                        {formatRecord(team.wins, team.games)} · {formatDuration(team.avgWinDurationSec)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="carnival-panel rounded-2xl p-4 sm:p-5">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#fda4af]">
              <ShieldCheck className="h-4 w-4 text-[#f43f5e]" />
              Lowest Win Rate 4-Hero Teams
            </h3>
            <p className="mt-0.5 text-[11px] text-[#b3a8bf]">
              Same OpenDota sample and 250-run minimum. A low record does not prove the heroes caused the losses.
            </p>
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
                    <div className="text-[11px] text-[#b3a8bf]">
                      {formatInterval(team.wins, team.games)} · {rateGap(team.winRate, dataset.meta.overallWinRate)} vs all ranks<br />
                      {formatRecord(team.wins, team.games)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
