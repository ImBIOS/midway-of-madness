import type { HeroEntry, MidwayDataset, RoleTag, TeamComp } from '../types/midway';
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
  winRate: number;
  synergyLift: number;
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

      const exactLiveStat = options.exactLiveStats?.[hero.id] ?? null;
      const baselineWr = options.mode === 'highRank' ? dataset.meta.highRankWinRate : dataset.meta.overallWinRate;
      const teamWrSum = lockedHeroes.reduce(
        (sum, mate) => sum + (options.mode === 'highRank' ? mate.highRankWinRate : mate.winRate),
        options.mode === 'highRank' ? hero.highRankWinRate : hero.winRate
      );
      const meanHeroWr = teamWrSum / (lockedHeroes.length + 1);
      const estimatedRaw = meanHeroWr + (lockedHeroes.length > 0 ? avgSynergyLift : 0);
      const estimatedSquadWinRate = exactLiveStat
        ? exactLiveStat.winRate
        : Number(Math.max(5, Math.min(95, estimatedRaw)).toFixed(1));

      let liveAdjustment = 0;
      if (exactLiveStat) {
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

      const draftScore = Number(
        (
          (exactLiveStat ? baseScore * 0.45 + liveAdjustment : baseScore) +
          avgSynergyLift * 1.15 +
          roleBonus +
          compBonus +
          compPenalty +
          personalBonus
        ).toFixed(2)
      );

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
          `LIVE EXACT: ${exactLiveStat.winRate.toFixed(1)}% WR with this exact team (${exactLiveStat.games.toLocaleString()} OpenDota runs)`
        );
      }
      if (options.mode === 'highRank') {
        reasons.push(`${hero.highRankWinRate.toFixed(1)}% Divine+ WR across ${hero.highRankGames.toLocaleString()} runs`);
      } else {
        const sign = hero.strengthDelta >= 0 ? '+' : '';
        reasons.push(`${sign}${hero.strengthDelta.toFixed(1)} adjusted strength (${hero.winRate.toFixed(1)}% WR)`);
      }
      if (pairBreakdowns.length > 0) {
        const bestPair = [...pairBreakdowns].sort((a, b) => b.synergyLift - a.synergyLift)[0];
        const sign = bestPair.synergyLift >= 0 ? '+' : '';
        reasons.push(`${sign}${bestPair.synergyLift.toFixed(1)}% synergy lift with ${bestPair.teammateName} (${bestPair.winRate.toFixed(1)}% duo WR)`);
      }
      if (filledMissingRoles.length > 0) {
        reasons.push(`Fills missing ${filledMissingRoles.join(' & ')}`);
      }
      if (matchingTopTeams.length > 0) {
        reasons.push(`Part of top ${matchingTopTeams[0].winRate.toFixed(1)}% WR 4-stack`);
      } else if (matchingAvoidTeams.length > 0) {
        reasons.push(`Warning: matches low-WR ${matchingAvoidTeams[0].winRate.toFixed(1)}% avoid comp`);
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
    strengths.push(`Proven meta 4-stack: ${exactTopTeam.winRate.toFixed(1)}% WR over ${exactTopTeam.games.toLocaleString()} runs.`);
  }
  if (exactAvoidTeam) {
    warnings.push(`Historically weak 4-stack: ${exactAvoidTeam.winRate.toFixed(1)}% WR over ${exactAvoidTeam.games.toLocaleString()} runs.`);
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
    strengths.push(`Strong OpenDota duo synergy (+${avgSynergyLift.toFixed(1)}% average lift).`);
  }
  if (heroes.some((h) => h.tier === 'S' || h.tier === 'A')) {
    const anchors = heroes.filter((h) => h.tier === 'S' || h.tier === 'A').map((h) => h.name);
    strengths.push(`Meta anchor picks: ${anchors.join(', ')}.`);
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
