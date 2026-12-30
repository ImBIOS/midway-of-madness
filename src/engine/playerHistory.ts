const OPENDOTA_API = 'https://api.opendota.com/api';
const STEAM64_BASE = 76561197960265728n;
const MAX_ACCOUNT_ID = 4_294_967_295n;

export type PersonalWeightMode = 'balanced' | 'comfort' | 'meta';

export interface PlayerHeroStat {
  heroId: number;
  allGames: number;
  allWins: number;
  allWinRate: number;
  midwayGames: number;
  midwayWins: number;
  midwayWinRate: number | null;
  lastPlayed: number;
}

export interface PlayerProfileHistory {
  accountId: number;
  personaName: string;
  avatarUrl: string | null;
  syncedAt: number;
  totalRecordedGames: number;
  midwayModeGames: number;
  playedPoolHeroCount: number;
  isPrivateOrEmpty: boolean;
  byHeroId: Record<number, PlayerHeroStat>;
}

export interface OpenDotaPlayerSearchResult {
  accountId: number;
  personaName: string;
  avatarUrl: string | null;
  lastMatchTime: string | null;
}

export type ParsedAccountInput =
  | { kind: 'empty' }
  | { kind: 'accountId'; accountId: number }
  | { kind: 'search'; query: string };

const ALLOWED_AVATAR_HOSTS = new Set([
  'avatars.steamstatic.com',
  'cdn.cloudflare.steamstatic.com',
  'avatars.akamai.steamstatic.com',
]);

function sanitizeAvatarUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return null;
    if (!ALLOWED_AVATAR_HOSTS.has(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function convertSteamIdToAccountId(raw: string | number | undefined | null): number | null {
  if (raw === undefined || raw === null) return null;
  const text = String(raw).trim();
  if (!text) return null;

  // SteamID3: [U:1:101091359]
  const steam3Match = text.match(/^\[U:1:(\d{1,10})\]$/i);
  if (steam3Match) {
    const val = BigInt(steam3Match[1]);
    if (val >= 1n && val <= MAX_ACCOUNT_ID) return Number(val);
    return null;
  }

  // SteamID2: STEAM_0:1:50545679
  const steam2Match = text.match(/^STEAM_[01]:([01]):(\d{1,10})$/i);
  if (steam2Match) {
    const y = BigInt(steam2Match[1]);
    const z = BigInt(steam2Match[2]);
    const val = z * 2n + y;
    if (val >= 1n && val <= MAX_ACCOUNT_ID) return Number(val);
    return null;
  }

  // Pure numeric (allowing spaces, commas, or hyphens used when copying Friend IDs)
  if (!/^[\d\s,-]+$/.test(text)) return null;
  const digits = text.replace(/[\s,-]/g, '');
  if (!digits || digits.length > 20) return null;

  try {
    const num = BigInt(digits);
    if (num > STEAM64_BASE) {
      const converted = num - STEAM64_BASE;
      if (converted >= 1n && converted <= MAX_ACCOUNT_ID) {
        return Number(converted);
      }
      return null;
    }
    if (num >= 1n && num <= MAX_ACCOUNT_ID) {
      return Number(num);
    }
    return null;
  } catch {
    return null;
  }
}

export function parseDotaAccountInput(rawInput: string): ParsedAccountInput {
  const trimmed = rawInput.trim();
  if (!trimmed) return { kind: 'empty' };

  // OpenDota / Dotabuff / Stratz player links
  const playerUrlMatch = trimmed.match(/\/players\/(\d{4,17})(?:[/?#]|$)/i);
  if (playerUrlMatch) {
    const id = convertSteamIdToAccountId(playerUrlMatch[1]);
    if (id !== null) return { kind: 'accountId', accountId: id };
  }

  // Steam community profile link with Steam64 ID
  const steamProfileMatch = trimmed.match(/steamcommunity\.com\/profiles\/(\d{17})(?:[/?#]|$)/i);
  if (steamProfileMatch) {
    const id = convertSteamIdToAccountId(steamProfileMatch[1]);
    if (id !== null) return { kind: 'accountId', accountId: id };
  }

  // Direct Friend ID, Steam64 ID, SteamID2, or SteamID3
  const directId = convertSteamIdToAccountId(trimmed);
  if (directId !== null) {
    return { kind: 'accountId', accountId: directId };
  }

  return { kind: 'search', query: trimmed };
}

interface RawOpenDotaSearchRow {
  account_id?: number;
  personaname?: string;
  avatarfull?: string;
  last_match_time?: string | null;
}

interface RawOpenDotaPlayerResponse {
  profile?: {
    account_id?: number;
    personaname?: string;
    avatarfull?: string;
  } | null;
}

interface RawOpenDotaHeroRow {
  hero_id?: number | string;
  games?: number;
  win?: number;
  last_played?: number;
}

export async function searchOpenDotaPlayers(
  query: string,
  signal?: AbortSignal
): Promise<OpenDotaPlayerSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const url = `${OPENDOTA_API}/search?q=${encodeURIComponent(trimmed)}`;
  const res = await fetch(url, { signal });
  if (res.status === 429) {
    throw new Error('OpenDota rate limit reached (HTTP 429). Wait 15 seconds and retry.');
  }
  if (!res.ok) {
    throw new Error(`OpenDota player search failed (HTTP ${res.status})`);
  }

  const rows = (await res.json()) as unknown;
  if (!Array.isArray(rows)) return [];

  return (rows as RawOpenDotaSearchRow[])
    .filter((r) => typeof r?.account_id === 'number' && Number.isFinite(r.account_id) && r.account_id > 0)
    .map((r) => ({
      accountId: Math.round(r.account_id!),
      personaName: typeof r.personaname === 'string' && r.personaname.trim() ? r.personaname.trim() : `Player #${r.account_id}`,
      avatarUrl: sanitizeAvatarUrl(r.avatarfull),
      lastMatchTime: typeof r.last_match_time === 'string' ? r.last_match_time : null,
    }))
    .sort((a, b) => {
      if (a.lastMatchTime && !b.lastMatchTime) return -1;
      if (!a.lastMatchTime && b.lastMatchTime) return 1;
      if (a.lastMatchTime && b.lastMatchTime) {
        return b.lastMatchTime.localeCompare(a.lastMatchTime);
      }
      return 0;
    })
    .slice(0, 8);
}

export async function fetchOpenDotaPlayerProfile(
  accountId: number,
  validHeroIds?: Set<number>,
  signal?: AbortSignal
): Promise<PlayerProfileHistory> {
  if (!Number.isInteger(accountId) || accountId <= 0) {
    throw new Error('Invalid Dota 2 Friend ID.');
  }

  const [profileRes, allHeroesRes, midwayHeroesRes] = await Promise.all([
    fetch(`${OPENDOTA_API}/players/${accountId}`, { signal }),
    fetch(`${OPENDOTA_API}/players/${accountId}/heroes`, { signal }),
    fetch(`${OPENDOTA_API}/players/${accountId}/heroes?game_mode=19`, { signal }),
  ]);

  if (profileRes.status === 429 || allHeroesRes.status === 429 || midwayHeroesRes.status === 429) {
    throw new Error('OpenDota rate limit reached (HTTP 429). Wait 15 seconds and try again.');
  }
  if (!profileRes.ok) {
    throw new Error(`OpenDota player lookup failed (HTTP ${profileRes.status}).`);
  }
  if (!allHeroesRes.ok) {
    throw new Error(`OpenDota hero history lookup failed (HTTP ${allHeroesRes.status}).`);
  }

  if (!midwayHeroesRes.ok) {
    throw new Error(`OpenDota event history lookup failed (HTTP ${midwayHeroesRes.status}). Try syncing again.`);
  }

  const profileJson = (await profileRes.json()) as RawOpenDotaPlayerResponse;
  const allHeroesJson = (await allHeroesRes.json()) as unknown;
  const midwayHeroesJson = (await midwayHeroesRes.json()) as unknown;
  if (!Array.isArray(allHeroesJson) || !Array.isArray(midwayHeroesJson)) {
    throw new Error('OpenDota returned incomplete hero history. Try syncing again.');
  }
  const allRows = allHeroesJson as RawOpenDotaHeroRow[];
  const midwayRows = midwayHeroesJson as RawOpenDotaHeroRow[];

  const midwayById = new Map<number, { games: number; wins: number; lastPlayed: number }>();
  let midwayModeGames = 0;
  for (const row of midwayRows) {
    const heroId = Number(row.hero_id);
    const games = Math.max(0, Math.round(Number(row.games) || 0));
    const wins = Math.max(0, Math.min(games, Math.round(Number(row.win) || 0)));
    const lastPlayed = Math.max(0, Math.round(Number(row.last_played) || 0));
    if (!Number.isInteger(heroId) || heroId <= 0 || games <= 0) continue;
    midwayById.set(heroId, { games, wins, lastPlayed });
    if (!validHeroIds || validHeroIds.has(heroId)) {
      midwayModeGames += games;
    }
  }

  const byHeroId: Record<number, PlayerHeroStat> = {};
  let totalRecordedGames = 0;

  for (const row of allRows) {
    const heroId = Number(row.hero_id);
    const allGames = Math.max(0, Math.round(Number(row.games) || 0));
    const allWins = Math.max(0, Math.min(allGames, Math.round(Number(row.win) || 0)));
    const lastPlayed = Math.max(0, Math.round(Number(row.last_played) || 0));
    if (!Number.isInteger(heroId) || heroId <= 0) continue;
    totalRecordedGames += allGames;

    if (validHeroIds && !validHeroIds.has(heroId)) continue;
    const midway = midwayById.get(heroId);
    const midwayGames = midway?.games ?? 0;
    const midwayWins = midway?.wins ?? 0;
    if (allGames <= 0 && midwayGames <= 0) continue;

    byHeroId[heroId] = {
      heroId,
      allGames,
      allWins,
      allWinRate: allGames > 0 ? Number(((allWins / allGames) * 100).toFixed(1)) : 0,
      midwayGames,
      midwayWins,
      midwayWinRate: midwayGames > 0 ? Number(((midwayWins / midwayGames) * 100).toFixed(1)) : null,
      lastPlayed: Math.max(lastPlayed, midway?.lastPlayed ?? 0),
    };
  }

  // Catch any hero present in midwayRows but missing/0 in allRows
  for (const [heroId, midway] of midwayById.entries()) {
    if (validHeroIds && !validHeroIds.has(heroId)) continue;
    if (!byHeroId[heroId] && midway.games > 0) {
      byHeroId[heroId] = {
        heroId,
        allGames: midway.games,
        allWins: midway.wins,
        allWinRate: Number(((midway.wins / midway.games) * 100).toFixed(1)),
        midwayGames: midway.games,
        midwayWins: midway.wins,
        midwayWinRate: Number(((midway.wins / midway.games) * 100).toFixed(1)),
        lastPlayed: midway.lastPlayed,
      };
    }
  }

  const personaName =
    typeof profileJson?.profile?.personaname === 'string' && profileJson.profile.personaname.trim()
      ? profileJson.profile.personaname.trim()
      : `Player #${accountId}`;
  const avatarUrl = sanitizeAvatarUrl(profileJson?.profile?.avatarfull);
  const playedPoolHeroCount = Object.keys(byHeroId).length;
  const isPrivateOrEmpty = totalRecordedGames === 0 && midwayModeGames === 0;

  return {
    accountId,
    personaName,
    avatarUrl,
    syncedAt: Date.now(),
    totalRecordedGames,
    midwayModeGames,
    playedPoolHeroCount,
    isPrivateOrEmpty,
    byHeroId,
  };
}

export function parsePersistedPlayerProfile(raw: unknown): PlayerProfileHistory | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const accountId = typeof obj.accountId === 'number' && Number.isInteger(obj.accountId) && obj.accountId > 0
    ? obj.accountId
    : null;
  if (accountId === null) return null;

  const byHeroId: Record<number, PlayerHeroStat> = {};
  if (obj.byHeroId && typeof obj.byHeroId === 'object' && !Array.isArray(obj.byHeroId)) {
    for (const [key, val] of Object.entries(obj.byHeroId as Record<string, unknown>)) {
      const heroId = Number(key);
      if (!Number.isInteger(heroId) || heroId <= 0 || !val || typeof val !== 'object') continue;
      const stat = val as Record<string, unknown>;
      const allGames = typeof stat.allGames === 'number' && Number.isFinite(stat.allGames) ? Math.max(0, Math.round(stat.allGames)) : 0;
      const allWins = typeof stat.allWins === 'number' && Number.isFinite(stat.allWins) ? Math.max(0, Math.min(allGames, Math.round(stat.allWins))) : 0;
      const midwayGames = typeof stat.midwayGames === 'number' && Number.isFinite(stat.midwayGames) ? Math.max(0, Math.round(stat.midwayGames)) : 0;
      const midwayWins = typeof stat.midwayWins === 'number' && Number.isFinite(stat.midwayWins) ? Math.max(0, Math.min(midwayGames, Math.round(stat.midwayWins))) : 0;
      const lastPlayed = typeof stat.lastPlayed === 'number' && Number.isFinite(stat.lastPlayed) ? Math.max(0, Math.round(stat.lastPlayed)) : 0;
      if (allGames <= 0 && midwayGames <= 0) continue;
      byHeroId[heroId] = {
        heroId,
        allGames,
        allWins,
        allWinRate: allGames > 0 ? Number(((allWins / allGames) * 100).toFixed(1)) : 0,
        midwayGames,
        midwayWins,
        midwayWinRate: midwayGames > 0 ? Number(((midwayWins / midwayGames) * 100).toFixed(1)) : null,
        lastPlayed,
      };
    }
  }

  const totalRecordedGames =
    typeof obj.totalRecordedGames === 'number' && Number.isFinite(obj.totalRecordedGames)
      ? Math.max(0, Math.round(obj.totalRecordedGames))
      : Object.values(byHeroId).reduce((sum, s) => sum + s.allGames, 0);
  const midwayModeGames =
    typeof obj.midwayModeGames === 'number' && Number.isFinite(obj.midwayModeGames)
      ? Math.max(0, Math.round(obj.midwayModeGames))
      : Object.values(byHeroId).reduce((sum, s) => sum + s.midwayGames, 0);

  return {
    accountId,
    personaName: typeof obj.personaName === 'string' && obj.personaName.trim() ? obj.personaName.trim() : `Player #${accountId}`,
    avatarUrl: sanitizeAvatarUrl(obj.avatarUrl),
    syncedAt: typeof obj.syncedAt === 'number' && Number.isFinite(obj.syncedAt) ? obj.syncedAt : Date.now(),
    totalRecordedGames,
    midwayModeGames,
    playedPoolHeroCount: Object.keys(byHeroId).length,
    isPrivateOrEmpty: totalRecordedGames === 0 && midwayModeGames === 0,
    byHeroId,
  };
}
