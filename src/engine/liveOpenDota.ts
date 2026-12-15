import type { MidwayDataset } from '../types/midway';

export interface ExactTeammateStat {
  heroId: number;
  games: number;
  wins: number;
  winRate: number;
}

export interface LiveLineupQueryResult {
  teammateIds: number[];
  statsByHeroId: Record<number, ExactTeammateStat>;
  totalMatchedRuns: number;
  queriedAt: string;
}

const OPENDOTA_EXPLORER = 'https://api.opendota.com/api/explorer';

export function buildExactLineupSql(
  teammateIds: number[],
  maxMatchId: number,
  windowSize: number
): string {
  const safeIds = teammateIds.filter((id) => Number.isInteger(id) && id > 0);
  const minMatchId = Math.max(0, maxMatchId - windowSize);
  const arrLiteral = `ARRAY[${safeIds.join(',')}]`;
  const minGames = safeIds.length >= 3 ? 15 : safeIds.length === 2 ? 50 : 100;

  return `
    SELECT h::int AS hero_id,
           count(*)::int AS games,
           sum(CASE WHEN radiant_win THEN 1 ELSE 0 END)::int AS wins
    FROM public_matches, unnest(radiant_team) AS h
    WHERE match_id > ${minMatchId}
      AND game_mode = 19
      AND lobby_type = 12
      AND duration >= 180
      AND array_length(radiant_team, 1) = 4
      AND radiant_team @> ${arrLiteral}
      AND NOT (h = ANY(${arrLiteral}))
    GROUP BY 1
    HAVING count(*) >= ${minGames}
    ORDER BY (sum(CASE WHEN radiant_win THEN 1 ELSE 0 END)::float / count(*)) DESC
  `.trim();
}

export async function fetchLiveExactLineupStats(
  dataset: MidwayDataset,
  teammateIds: number[],
  signal?: AbortSignal
): Promise<LiveLineupQueryResult> {
  const safeIds = teammateIds.filter((id) => Number.isInteger(id) && id > 0).slice(0, 3);
  if (safeIds.length === 0) {
    return {
      teammateIds: [],
      statsByHeroId: {},
      totalMatchedRuns: 0,
      queriedAt: new Date().toISOString(),
    };
  }

  const sql = buildExactLineupSql(
    safeIds,
    dataset.meta.opendotaMaxMatchId,
    dataset.meta.matchWindowSize || 5_000_000
  );
  const url = `${OPENDOTA_EXPLORER}?sql=${encodeURIComponent(sql)}`;
  const res = await fetch(url, { signal });
  if (res.status === 429) {
    throw new Error('OpenDota rate limit reached (HTTP 429). Wait 15 seconds and retry; daily snapshot synergy recommendations remain active.');
  }
  if (!res.ok) {
    throw new Error(`OpenDota Explorer HTTP ${res.status}`);
  }
  const payload = (await res.json()) as {
    err?: string;
    rows?: Array<{ hero_id: number; games: number; wins: number }>;
  };
  if (payload.err) {
    throw new Error(payload.err);
  }

  const validHeroIds = new Set(dataset.heroes.map((h) => h.id));
  const statsByHeroId: Record<number, ExactTeammateStat> = {};
  let totalGamesSum = 0;

  for (const row of payload.rows ?? []) {
    const heroId = Number(row.hero_id);
    const games = Number(row.games);
    const wins = Number(row.wins);
    if (!validHeroIds.has(heroId) || games <= 0) continue;
    statsByHeroId[heroId] = {
      heroId,
      games,
      wins,
      winRate: Number(((wins / games) * 100).toFixed(2)),
    };
    totalGamesSum += games;
  }

  const slotsRemaining = Math.max(1, 4 - safeIds.length);
  return {
    teammateIds: safeIds,
    statsByHeroId,
    totalMatchedRuns: Math.round(totalGamesSum / slotsRemaining),
    queriedAt: new Date().toISOString(),
  };
}
