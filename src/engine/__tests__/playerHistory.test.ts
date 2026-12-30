import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { MidwayDataset } from '../../types/midway';
import { rankHeroesForDraft } from '../heroDraft';
import { parseValveGsiPayload } from '../gsiParser';
import {
  convertSteamIdToAccountId,
  fetchOpenDotaPlayerProfile,
  parseDotaAccountInput,
  parsePersistedPlayerProfile,
  type PlayerProfileHistory,
} from '../playerHistory';

const DATA_PATH = path.resolve(process.cwd(), 'public', 'data', 'midway-data.json');
const dataset: MidwayDataset = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));

function makeProfile(byHeroId: PlayerProfileHistory['byHeroId'], totalRecordedGames = 500): PlayerProfileHistory {
  const midwayModeGames = Object.values(byHeroId).reduce((sum, s) => sum + s.midwayGames, 0);
  return {
    accountId: 101091359,
    personaName: 'TestPlayer',
    avatarUrl: 'https://avatars.steamstatic.com/test_full.jpg',
    syncedAt: Date.now(),
    totalRecordedGames,
    midwayModeGames,
    playedPoolHeroCount: Object.keys(byHeroId).length,
    isPrivateOrEmpty: totalRecordedGames === 0 && midwayModeGames === 0,
    byHeroId,
  };
}

describe('Player Hero History Parsing & Persistence', () => {
  it('parses Dota 2 Friend IDs, Steam64 IDs, SteamID2/3, profile URLs, and name searches', () => {
    expect(parseDotaAccountInput('')).toEqual({ kind: 'empty' });
    expect(parseDotaAccountInput('101091359')).toEqual({ kind: 'accountId', accountId: 101091359 });
    expect(parseDotaAccountInput('101 091 359')).toEqual({ kind: 'accountId', accountId: 101091359 });
    expect(parseDotaAccountInput('76561198061357087')).toEqual({ kind: 'accountId', accountId: 101091359 });
    expect(parseDotaAccountInput('https://www.opendota.com/players/101091359/heroes')).toEqual({
      kind: 'accountId',
      accountId: 101091359,
    });
    expect(parseDotaAccountInput('https://www.dotabuff.com/players/101091359')).toEqual({
      kind: 'accountId',
      accountId: 101091359,
    });
    expect(parseDotaAccountInput('https://steamcommunity.com/profiles/76561198061357087/')).toEqual({
      kind: 'accountId',
      accountId: 101091359,
    });
    expect(convertSteamIdToAccountId('[U:1:101091359]')).toBe(101091359);
    expect(convertSteamIdToAccountId('STEAM_0:1:50545679')).toBe(101091359);
    expect(parseDotaAccountInput('ImBIOS')).toEqual({ kind: 'search', query: 'ImBIOS' });
  });

  it('does not turn a failed event-history lookup into zero games', async () => {
    const stub = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      String(url).includes('game_mode=19') ? new Response(null, { status: 503 }) : Response.json([])
    );
    try {
      await expect(fetchOpenDotaPlayerProfile(1)).rejects.toThrow(/event history.*503/);
    } finally {
      stub.mockRestore();
    }
  });

  it('extracts Dota 2 accountId from Valve GSI player.steamid payloads', () => {
    const parsed = parseValveGsiPayload(dataset, {
      provider: { appid: 570 },
      player: { steamid: '76561198061357087', name: 'ImBIOS', gold: 1200 },
      hero: { name: 'npc_dota_hero_windrunner' },
    });
    expect(parsed.connected).toBe(true);
    expect(parsed.accountId).toBe(101091359);
    expect(parsed.playerName).toBe('ImBIOS');
  });

  it('validates persisted profiles and drops untrusted avatar origins', () => {
    expect(parsePersistedPlayerProfile(null)).toBeNull();
    expect(parsePersistedPlayerProfile({ accountId: -5 })).toBeNull();

    const sanitized = parsePersistedPlayerProfile({
      accountId: 101091359,
      personaName: 'ImBIOS',
      avatarUrl: 'https://evil.example.com/tracker.png',
      totalRecordedGames: 120,
      byHeroId: {
        21: { heroId: 21, allGames: 40, allWins: 25, midwayGames: 6, midwayWins: 4, lastPlayed: 1700000000 },
      },
    });
    expect(sanitized).not.toBeNull();
    expect(sanitized!.avatarUrl).toBeNull();
    expect(sanitized!.byHeroId[21].allWinRate).toBe(62.5);
    expect(sanitized!.byHeroId[21].midwayWinRate).toBe(66.7);
  });
});

describe('Personalized Hero Draft Recommender', () => {
  it('ranks a comfort Windranger above an unfamiliar 0-game Oracle in balanced and comfort modes, but keeps meta order in meta mode', () => {
    const oracle = dataset.heroes.find((h) => h.slug === 'oracle')!;
    const wr = dataset.heroes.find((h) => h.slug === 'windrunner')!;

    const draft = {
      ...dataset,
      heroes: [
        { ...oracle, strengthDelta: 5 },
        { ...wr, strengthDelta: 3 },
      ],
    };

    const profile = makeProfile({
      [wr.id]: {
        heroId: wr.id,
        allGames: 60,
        allWins: 36,
        allWinRate: 60.0,
        midwayGames: 8,
        midwayWins: 5,
        midwayWinRate: 62.5,
        lastPlayed: 1700000000,
      },
    });

    const balanced = rankHeroesForDraft(draft, [], {
      mode: 'all',
      onlyFree: false,
      playerProfile: profile,
      personalWeight: 'balanced',
    });
    const wrBalIdx = balanced.findIndex((c) => c.hero.id === wr.id);
    const oracleBalIdx = balanced.findIndex((c) => c.hero.id === oracle.id);
    expect(wrBalIdx).toBeLessThan(oracleBalIdx);
    expect(balanced[wrBalIdx].comfortTier).toBe('Expert');
    expect(balanced[wrBalIdx].personalBonus).toBeGreaterThan(3);
    expect(balanced[wrBalIdx].reasons[0]).toContain('Your Midway history: 8 runs');
    expect(balanced[oracleBalIdx].comfortTier).toBe('New');
    expect(balanced[oracleBalIdx].personalBonus).toBeLessThan(0);

    const metaOnly = rankHeroesForDraft(draft, [], {
      mode: 'all',
      onlyFree: false,
      playerProfile: profile,
      personalWeight: 'meta',
    });
    const wrMetaIdx = metaOnly.findIndex((c) => c.hero.id === wr.id);
    const oracleMetaIdx = metaOnly.findIndex((c) => c.hero.id === oracle.id);
    expect(oracleMetaIdx).toBeLessThan(wrMetaIdx);
    expect(metaOnly[wrMetaIdx].personalBonus).toBe(0);
    expect(metaOnly[wrMetaIdx].comfortTier).toBe('Expert');
  });

  it('applies Empirical-Bayes shrinkage so 1 lucky win never beats a proven 50-game hero', () => {
    const wr = dataset.heroes.find((h) => h.slug === 'windrunner')!;
    const timber = dataset.heroes.find((h) => h.slug === 'shredder')!;

    const profile = makeProfile({
      [wr.id]: {
        heroId: wr.id,
        allGames: 1,
        allWins: 1,
        allWinRate: 100,
        midwayGames: 0,
        midwayWins: 0,
        midwayWinRate: null,
        lastPlayed: 1700000000,
      },
      [timber.id]: {
        heroId: timber.id,
        allGames: 50,
        allWins: 29,
        allWinRate: 58,
        midwayGames: 0,
        midwayWins: 0,
        midwayWinRate: null,
        lastPlayed: 1700000000,
      },
    });

    const equalBase = { ...dataset, heroes: [wr, timber].map((hero) => ({ ...hero, strengthDelta: 0 })) };
    const ranked = rankHeroesForDraft(equalBase, [], {
      mode: 'all',
      onlyFree: false,
      playerProfile: profile,
      personalWeight: 'balanced',
    });
    const wrCand = ranked.find((c) => c.hero.id === wr.id)!;
    const timberCand = ranked.find((c) => c.hero.id === timber.id)!;
    expect(timberCand.personalBonus).toBeGreaterThan(wrCand.personalBonus + 2);
    expect(timberCand.draftScore).toBeGreaterThan(wrCand.draftScore);
  });

  it('supports manual comfort stars without OpenDota and filters cleanly with onlyComfort', () => {
    const mirana = dataset.heroes.find((h) => h.slug === 'mirana')!;
    const sniper = dataset.heroes.find((h) => h.slug === 'sniper')!;

    const ranked = rankHeroesForDraft(dataset, [], {
      mode: 'all',
      onlyFree: false,
      favoriteHeroIds: [mirana.id, sniper.id],
      personalWeight: 'comfort',
    });
    const miranaCand = ranked.find((c) => c.hero.id === mirana.id)!;
    const otherCand = ranked.find((c) => c.hero.id !== mirana.id && c.hero.id !== sniper.id)!;
    expect(miranaCand.isFavorite).toBe(true);
    expect(miranaCand.comfortTier).toBe('Comfort');
    expect(miranaCand.personalBonus).toBeGreaterThan(4);
    // Non-starred heroes are not penalized when no OpenDota profile is connected
    expect(otherCand.personalBonus).toBe(0);
    expect(otherCand.comfortTier).toBeNull();

    const comfortOnly = rankHeroesForDraft(dataset, [], {
      mode: 'all',
      onlyFree: false,
      favoriteHeroIds: [mirana.id, sniper.id],
      personalWeight: 'balanced',
      onlyComfort: true,
    });
    expect(comfortOnly.length).toBe(2);
    expect(comfortOnly.map((c) => c.hero.id).sort((a, b) => a - b)).toEqual(
      [mirana.id, sniper.id].sort((a, b) => a - b)
    );
  });
});
