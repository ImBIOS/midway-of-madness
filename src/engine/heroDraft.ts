import type { DatasetMeta, HeroEntry, MidwayDataset, RoleTag, TeamComp } from '../types/midway';
import type { ExactTeammateStat } from './liveOpenDota';
import type {
  PersonalWeightMode,
  PlayerHeroStat,
  PlayerProfileHistory,
} from './playerHistory';

export type ComfortTier = 'Expert' | 'Comfort' | 'Familiar' | 'New' | null;

export interface PairBreakdown {
  teammateId: number;
  teammateName: string;
  games: number;
  wins: number;
  winRate: number;
  synergyLift: number;
}

/** `calculated`: formula over recorded results. `judgment`: hand-set size or curated input. */
export type ScoreBasis = 'calculated' | 'judgment';

export interface ScoreFactor {
  label: string;
  value: number;
  basis: ScoreBasis;
  detail: string;
}

export interface DraftCandidate {
  hero: HeroEntry;
  draftScore: number;
  baseScore: number;
  personalBonus: number;
  personalStat: PlayerHeroStat | null;
  isFavorite: boolean;
  comfortTier: ComfortTier;
  estimatedSquadWinRate: number;
  avgSynergyLift: number;
  roleBonus: number;
  filledMissingRoles: RoleTag[];
  pairBreakdowns: PairBreakdown[];
  exactLiveStat: ExactTeammateStat | null;
  matchingTopTeams: TeamComp[];
  matchingAvoidTeams: TeamComp[];
  /** Every term of draftScore. The values add up to it exactly. */
  scoreFactors: ScoreFactor[];
  reasons: string[];
}

export interface SquadEvaluation {
  heroes: HeroEntry[];
  avgHeroWinRate: number;
  avgHighRankWinRate: number;
  avgSynergyLift: number;
  coveredRoles: RoleTag[];
  missingRoles: RoleTag[];
  exactTopTeam: TeamComp | null;
  exactAvoidTeam: TeamComp | null;
  warnings: string[];
  strengths: string[];
}

const CORE_ROLES: RoleTag[] = ['Frontline', 'Boss DPS', 'Wave Clear', 'Support'];

export function signed(value: number, digits = 2): string {
  const rounded = Number(value.toFixed(digits)) || 0;
  return `${rounded >= 0 ? '+' : ''}${rounded.toFixed(digits)}`;
}

export function formatRecord(wins: number, games: number): string {
  return `${wins.toLocaleString('en-US')} wins / ${games.toLocaleString('en-US')} runs`;
}

/** Actual span of the matches in the snapshot, not the date the snapshot was built. */
export function formatSamplePeriod(meta: Pick<DatasetMeta, 'dataRangeStart' | 'dataRangeEnd'>): string {
  const day = (sec: number) =>
    new Date(sec * 1000).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  const start = day(meta.dataRangeStart);
  const end = day(meta.dataRangeEnd);
  return start === end ? `${end} UTC` : `${start} to ${end} UTC`;
}

function describePersonalFactor(
  stat: PlayerHeroStat | null,
  isFavorite: boolean,
  weightMode: PersonalWeightMode
): Pick<ScoreFactor, 'basis' | 'detail'> {
  const scale = weightMode === 'comfort' ? ' Comfort First multiplies it by 1.8.' : '';
  if (stat && (stat.allGames > 0 || stat.midwayGames > 0)) {
    return {
      basis: 'calculated',
      detail:
        'From your recorded games and win rate on this hero. Win rates from few games are pulled toward average.' +
        (isFavorite ? ' Includes a set +2.0 for your star.' : '') +
        scale,
    };
  }
  return {
    basis: 'judgment',
    detail:
      (isFavorite
        ? 'You starred this hero, so we add a set bonus. No recorded games back it.'
        : 'OpenDota has no games for you on this hero. We assume a hero that is new to you is harder to win with.') +
      scale,
  };
}

function buildPairLookup(dataset: MidwayDataset) {
  const map = new Map<string, { games: number; wins: number; winRate: number; synergyLift: number }>();
  for (const s of dataset.synergies) {
    const k = s.heroA < s.heroB ? `${s.heroA}:${s.heroB}` : `${s.heroB}:${s.heroA}`;
    map.set(k, s);
  }
  return (a: number, b: number) => {
    const k = a < b ? `${a}:${b}` : `${b}:${a}`;
    return map.get(k) ?? null;
  };
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function classifyComfortTier(
  stat: PlayerHeroStat | null,
  isFavorite: boolean,
  hasProfileHistory: boolean
): ComfortTier {
  const allGames = stat?.allGames ?? 0;
  const midwayGames = stat?.midwayGames ?? 0;
  if (allGames >= 25 || midwayGames >= 5) return 'Expert';
  if (isFavorite || allGames >= 10 || midwayGames >= 2) return 'Comfort';
  if (allGames >= 1 || midwayGames >= 1) return 'Familiar';
  if (hasProfileHistory) return 'New';
  return null;
}

function computePersonalBonus(
  stat: PlayerHeroStat | null,
  isFavorite: boolean,
  hasAnyHistory: boolean,
  penalizeUnfamiliar: boolean,
  weightMode: PersonalWeightMode,
  midwayOverallWrPct: number
): number {
  if (weightMode === 'meta') return 0;
  if (!hasAnyHistory && !isFavorite) return 0;

  const scale = weightMode === 'comfort' ? 1.8 : 1.0;
  const allGames = stat?.allGames ?? 0;
  const allWins = stat?.allWins ?? 0;
  const midwayGames = stat?.midwayGames ?? 0;
  const midwayWins = stat?.midwayWins ?? 0;

  let raw = 0;

  if (allGames === 0 && midwayGames === 0) {
    if (isFavorite) {
      raw += 2.8;
    } else if (penalizeUnfamiliar) {
      // Unfamiliar hero penalty when player has substantial recorded Dota 2 history on other heroes
      raw -= 1.8;
    }
  } else {
    // Logarithmic experience mastery curve (Midway runs count 3x toward mode mastery)
    const effectiveGames = allGames + midwayGames * 3;
    raw += Math.min(3.5, Math.log2(1 + effectiveGames) * 0.52);

    // Empirical-Bayes smoothed all-mode win rate lift (prior k=12 at 50%)
    if (allGames > 0) {
      const smoothedAllWr = (allWins + 6) / (allGames + 12);
      raw += clamp((smoothedAllWr - 0.5) * 14, -1.5, 1.8);
    }

    // Empirical-Bayes smoothed Midway of Madness win rate lift (prior k=5 at mode baseline)
    if (midwayGames > 0) {
      const baseline = clamp(midwayOverallWrPct / 100, 0.2, 0.6);
      const smoothedMidwayWr = (midwayWins + baseline * 5) / (midwayGames + 5);
      raw += clamp((smoothedMidwayWr - baseline) * 10, -1.2, 2.0);
    }

    // Manual comfort star still grants a clear boost on top of history
    if (isFavorite) {
      raw += 2.0;
    }
  }

  return Number((raw * scale).toFixed(2));
}

export function isHeroInComfortPool(
  stat: PlayerHeroStat | null,
  isFavorite: boolean
): boolean {
  if (isFavorite) return true;
  if (!stat) return false;
  return stat.allGames >= 5 || stat.midwayGames >= 1;
}

export function rankHeroesForDraft(
  dataset: MidwayDataset,
  lockedHeroIds: number[],
  options: {
    mode: 'all' | 'highRank';
    onlyFree: boolean;
    exactLiveStats?: Record<number, ExactTeammateStat>;
    playerProfile?: PlayerProfileHistory | null;
    favoriteHeroIds?: number[];
    personalWeight?: PersonalWeightMode;
    onlyComfort?: boolean;
  } = { mode: 'all', onlyFree: false }
): DraftCandidate[] {
  const getPair = buildPairLookup(dataset);
  const heroById = new Map(dataset.heroes.map((h) => [h.id, h]));
  const lockedSet = new Set(lockedHeroIds);
  const lockedHeroes = lockedHeroIds.map((id) => heroById.get(id)).filter((h): h is HeroEntry => Boolean(h));

  const coveredRoles = new Set<RoleTag>();
  for (const h of lockedHeroes) {
    for (const r of h.roles) coveredRoles.add(r);
  }
  const missingRoles = CORE_ROLES.filter((r) => !coveredRoles.has(r));

  const favoriteSet = new Set(options.favoriteHeroIds ?? []);
  const profile = options.playerProfile ?? null;
  const hasProfileHistory = Boolean(
    profile && !profile.isPrivateOrEmpty && (profile.totalRecordedGames >= 1 || profile.midwayModeGames >= 1)
  );
  const penalizeUnfamiliar = Boolean(
    profile && !profile.isPrivateOrEmpty && profile.totalRecordedGames >= 10
  );
  const personalWeight: PersonalWeightMode = options.personalWeight ?? 'balanced';

  let candidates = dataset.heroes.filter((h) => !lockedSet.has(h.id) && (!options.onlyFree || h.isFree));

  if (options.onlyComfort && (hasProfileHistory || favoriteSet.size > 0)) {
    const strictComfort = candidates.filter((h) =>
      isHeroInComfortPool(profile?.byHeroId[h.id] ?? null, favoriteSet.has(h.id))
    );
    if (strictComfort.length > 0) {
      candidates = strictComfort;
    } else {
      const anyPlayed = candidates.filter((h) => {
        const s = profile?.byHeroId[h.id];
        return favoriteSet.has(h.id) || Boolean(s && (s.allGames > 0 || s.midwayGames > 0));
      });
      if (anyPlayed.length > 0) candidates = anyPlayed;
    }
  }

  return candidates
    .map((hero) => {
      const baseScore =
        options.mode === 'highRank'
          ? hero.highRankWinRate - dataset.meta.highRankWinRate + hero.strengthDelta * 0.35
          : hero.strengthDelta;

      const pairBreakdowns: PairBreakdown[] = [];
      let liftSum = 0;
      let liftCount = 0;
      for (const mate of lockedHeroes) {
        const p = getPair(hero.id, mate.id);
        if (p) {
          pairBreakdowns.push({
            teammateId: mate.id,
            teammateName: mate.name,
            games: p.games,
            wins: p.wins,
            winRate: p.winRate,
            synergyLift: p.synergyLift,
          });
          liftSum += p.synergyLift;
          liftCount += 1;
        }
      }
      const avgSynergyLift = liftCount > 0 ? Number((liftSum / liftCount).toFixed(2)) : 0;

      const filledMissingRoles = missingRoles.filter((r) => hero.roles.includes(r));
      const roleBonus =
        lockedHeroes.length > 0
          ? Number(
              filledMissingRoles
                .reduce((acc, role) => acc + (role === 'Frontline' || role === 'Boss DPS' ? 1.4 : 0.8), 0)
                .toFixed(2)
            )
          : 0;

      const proposedIds = [...lockedHeroIds, hero.id];
      const matchingTopTeams =
        lockedHeroIds.length > 0
          ? dataset.topTeams.filter((t) => proposedIds.every((id) => t.heroIds.includes(id)))
          : [];
      const matchingAvoidTeams =
        lockedHeroIds.length > 0
          ? dataset.avoidTeams.filter((t) => proposedIds.every((id) => t.heroIds.includes(id)))
          : [];

      const compBonus = matchingTopTeams.length > 0 ? 1.5 : 0;
      const compPenalty = matchingAvoidTeams.length > 0 ? -2.5 : 0;

      const live = options.exactLiveStats?.[hero.id];
      const exactLiveStat = live?.games ? live : null;
      const teamWrSum = lockedHeroes.reduce(
        (sum, mate) => sum + (options.mode === 'highRank' ? mate.highRankWinRate : mate.winRate),
        options.mode === 'highRank' ? hero.highRankWinRate : hero.winRate
      );
      const meanHeroWr = teamWrSum / (lockedHeroes.length + 1);
      const estimatedRaw = meanHeroWr + (lockedHeroes.length > 0 ? avgSynergyLift : 0);
      const estimatedSquadWinRate = exactLiveStat
        ? exactLiveStat.winRate
        : lockedHeroes.length === 0
          ? meanHeroWr
          : Number(Math.max(5, Math.min(95, estimatedRaw)).toFixed(1));

      let liveAdjustment = 0;
      if (exactLiveStat) {
        // The live query has no rank filter, so its baseline is the all-ranks average in both modes.
        const baselineWr = dataset.meta.overallWinRate;
        const shrink = exactLiveStat.games / (exactLiveStat.games + 120);
        liveAdjustment = Number(((exactLiveStat.winRate - baselineWr) * shrink * 0.75).toFixed(2));
      }

      const personalStat = profile?.byHeroId[hero.id] ?? null;
      const isFavorite = favoriteSet.has(hero.id);
      const comfortTier = classifyComfortTier(personalStat, isFavorite, hasProfileHistory);
      const personalBonus = computePersonalBonus(
        personalStat,
        isFavorite,
        hasProfileHistory,
        penalizeUnfamiliar,
        personalWeight,
        dataset.meta.overallWinRate
      );

      const factors: ScoreFactor[] = [
        {
          label: options.mode === 'highRank' ? 'Divine+ hero rating' : 'Hero rating',
          value: exactLiveStat ? baseScore * 0.45 : baseScore,
          basis: 'calculated',
          detail:
            (options.mode === 'highRank'
              ? 'Divine+ win rate minus the Divine+ average, plus 35% of the hero rating.'
              : 'Win rate adjusted for teammates (55%), Divine+ results (30%) and raw win rate (15%), against the average hero.') +
            (exactLiveStat ? ' Counted at 45% because live team results are loaded.' : ''),
        },
        {
          label: 'Live team results',
          value: liveAdjustment,
          basis: 'calculated',
          detail: `Live win rate minus the ${dataset.meta.overallWinRate.toFixed(1)}% all-ranks average, reduced when games are few.`,
        },
        {
          label: 'Duo lift',
          value: avgSynergyLift * 1.15,
          basis: 'calculated',
          detail:
            'Average duo win rate above what the two heroes’ separate win rates predict, times 1.15. All ranks.',
        },
        {
          label: `Adds ${filledMissingRoles.join(' + ')}`,
          value: roleBonus,
          basis: 'judgment',
          detail:
            'Your team lacks this. We value Frontline and Boss DPS at +1.4 each, Wave Clear and Support at +0.8. Role tags are curated.',
        },
        {
          label: 'High-win team match',
          value: compBonus,
          basis: 'judgment',
          detail: 'These heroes appear together in a listed high-win team. The +1.5 is a set bonus.',
        },
        {
          label: 'Low-win team match',
          value: compPenalty,
          basis: 'judgment',
          detail: 'These heroes appear together in a listed low-win team. The -2.5 is a set penalty.',
        },
        {
          label: 'Your experience',
          value: personalBonus,
          ...describePersonalFactor(personalStat, isFavorite, personalWeight),
        },
      ];
      const scoreFactors = factors
        .map((f) => ({ ...f, value: Number(f.value.toFixed(2)) }))
        .filter((f, i) => i === 0 || f.value !== 0);
      const draftScore = Number(scoreFactors.reduce((sum, f) => sum + f.value, 0).toFixed(2));

      const reasons: string[] = [];
      if (personalStat && personalStat.midwayGames > 0) {
        reasons.push(
          `Your Midway history: ${personalStat.midwayGames} run${personalStat.midwayGames === 1 ? '' : 's'} (${personalStat.midwayWinRate?.toFixed(1)}% WR)` +
            (personalStat.allGames > personalStat.midwayGames
              ? ` · ${personalStat.allGames} total Dota games`
              : '')
        );
      } else if (personalStat && personalStat.allGames > 0) {
        reasons.push(
          `Your Dota history: ${personalStat.allGames} game${personalStat.allGames === 1 ? '' : 's'} (${personalStat.allWinRate.toFixed(1)}% WR)`
        );
      } else if (isFavorite) {
        reasons.push('Starred in your comfort hero pool');
      } else if (hasProfileHistory && personalWeight !== 'meta') {
        reasons.push('New to you: 0 recorded games on your OpenDota profile');
      }

      if (exactLiveStat) {
        reasons.push(
          `${lockedHeroes.length === 3 ? 'LIVE EXACT: this full team' : 'LIVE: teams with these heroes'} won ${exactLiveStat.winRate.toFixed(1)}% (${formatRecord(exactLiveStat.wins, exactLiveStat.games)}, all ranks)`
        );
      }
      if (options.mode === 'highRank') {
        reasons.push(
          `${signed(hero.highRankWinRate - dataset.meta.highRankWinRate, 1)} pts vs the Divine+ average win rate`
        );
      } else {
        reasons.push(`${signed(hero.winRate - dataset.meta.overallWinRate, 1)} pts vs the all-ranks average win rate`);
      }
      if (pairBreakdowns.length > 0) {
        const bestPair = [...pairBreakdowns].sort((a, b) => b.synergyLift - a.synergyLift)[0];
        reasons.push(
          `${signed(bestPair.synergyLift, 1)} pts duo lift with ${bestPair.teammateName} (${formatRecord(bestPair.wins, bestPair.games)})`
        );
      }
      if (filledMissingRoles.length > 0) {
        reasons.push(`Our judgment: adds missing ${filledMissingRoles.join(' & ')}`);
      }
      if (matchingTopTeams.length > 0) {
        reasons.push(`In a listed team that won ${matchingTopTeams[0].winRate.toFixed(1)}% (${formatRecord(matchingTopTeams[0].wins, matchingTopTeams[0].games)})`);
      } else if (matchingAvoidTeams.length > 0) {
        reasons.push(`Warning: in a listed team that won only ${matchingAvoidTeams[0].winRate.toFixed(1)}% (${formatRecord(matchingAvoidTeams[0].wins, matchingAvoidTeams[0].games)})`);
      }

      return {
        hero,
        draftScore,
        baseScore: Number(baseScore.toFixed(2)),
        personalBonus,
        personalStat,
        isFavorite,
        comfortTier,
        estimatedSquadWinRate,
        avgSynergyLift,
        roleBonus,
        filledMissingRoles,
        pairBreakdowns,
        exactLiveStat,
        matchingTopTeams,
        matchingAvoidTeams,
        scoreFactors,
        reasons,
      };
    })
    .sort((a, b) => b.draftScore - a.draftScore);
}

export function evaluateSquad(dataset: MidwayDataset, heroIds: number[]): SquadEvaluation {
  const getPair = buildPairLookup(dataset);
  const heroById = new Map(dataset.heroes.map((h) => [h.id, h]));
  const heroes = heroIds.map((id) => heroById.get(id)).filter((h): h is HeroEntry => Boolean(h));

  const avgHeroWinRate =
    heroes.length > 0 ? Number((heroes.reduce((s, h) => s + h.winRate, 0) / heroes.length).toFixed(2)) : 0;
  const avgHighRankWinRate =
    heroes.length > 0 ? Number((heroes.reduce((s, h) => s + h.highRankWinRate, 0) / heroes.length).toFixed(2)) : 0;

  let liftSum = 0;
  let pairCount = 0;
  for (let i = 0; i < heroes.length; i++) {
    for (let j = i + 1; j < heroes.length; j++) {
      const p = getPair(heroes[i].id, heroes[j].id);
      if (p) {
        liftSum += p.synergyLift;
        pairCount++;
      }
    }
  }
  const avgSynergyLift = pairCount > 0 ? Number((liftSum / pairCount).toFixed(2)) : 0;

  const coveredSet = new Set<RoleTag>();
  for (const h of heroes) {
    for (const r of h.roles) coveredSet.add(r);
  }
  const coveredRoles = CORE_ROLES.filter((r) => coveredSet.has(r));
  const missingRoles = CORE_ROLES.filter((r) => !coveredSet.has(r));

  const sortedKey = [...heroIds].sort((a, b) => a - b).join(',');
  const exactTopTeam =
    heroIds.length === 4
      ? dataset.topTeams.find((t) => [...t.heroIds].sort((a, b) => a - b).join(',') === sortedKey) ?? null
      : null;
  const exactAvoidTeam =
    heroIds.length === 4
      ? dataset.avoidTeams.find((t) => [...t.heroIds].sort((a, b) => a - b).join(',') === sortedKey) ?? null
      : null;

  const warnings: string[] = [];
  const strengths: string[] = [];

  if (exactTopTeam) {
    strengths.push(`High-win group in this sample · ${exactTopTeam.winRate.toFixed(1)}% (${formatRecord(exactTopTeam.wins, exactTopTeam.games)}).`);
  }
  if (exactAvoidTeam) {
    warnings.push(`Low-win group in this sample · ${exactAvoidTeam.winRate.toFixed(1)}% (${formatRecord(exactAvoidTeam.wins, exactAvoidTeam.games)}).`);
  }
  if (heroes.length >= 3 && missingRoles.includes('Frontline')) {
    warnings.push('No Frontline tank. Bosses and Eldritch waves will shred ranged carries.');
  }
  if (heroes.length >= 3 && missingRoles.includes('Boss DPS')) {
    warnings.push('Low single-target Boss DPS. Cogliacci and Harlequin Encore will drag out.');
  }
  const meleeCount = heroes.filter((h) => h.attackType === 'Melee').length;
  if (heroes.length === 4 && meleeCount === 0) {
    warnings.push('Zero melee heroes. Nobody benefits from innate melee damage block.');
  }
  if (avgSynergyLift >= 1.5 && heroes.length >= 2) {
    strengths.push(`Duos win ${avgSynergyLift.toFixed(1)} pts more than their separate win rates predict (calculated, all ranks).`);
  }
  if (heroes.some((h) => h.tier === 'S' || h.tier === 'A')) {
    const anchors = heroes.filter((h) => h.tier === 'S' || h.tier === 'A').map((h) => h.name);
    strengths.push(`Highest calculated hero ratings: ${anchors.join(', ')}.`);
  }

  return {
    heroes,
    avgHeroWinRate,
    avgHighRankWinRate,
    avgSynergyLift,
    coveredRoles,
    missingRoles,
    exactTopTeam,
    exactAvoidTeam,
    warnings,
    strengths,
  };
}
