import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { MidwayDataset } from '../../types/midway';
import { formatSamplePeriod, rankHeroesForDraft } from '../heroDraft';
import type { PlayerProfileHistory } from '../playerHistory';

const dataset: MidwayDataset = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'public', 'data', 'midway-data.json'), 'utf8')
);

const profile: PlayerProfileHistory = {
  accountId: 1,
  personaName: 'Tester',
  avatarUrl: null,
  syncedAt: 0,
  totalRecordedGames: 60,
  midwayModeGames: 8,
  playedPoolHeroCount: 1,
  isPrivateOrEmpty: false,
  byHeroId: {
    104: {
      heroId: 104,
      allGames: 60,
      allWins: 33,
      allWinRate: 55,
      midwayGames: 8,
      midwayWins: 4,
      midwayWinRate: 50,
      lastPlayed: 0,
    },
  },
};

describe('Draft evidence', () => {
  it.each(['all', 'highRank'] as const)('explains the whole score in %s mode', (mode) => {
    const lineups = [[], [104], [35, 72, 23], dataset.topTeams[0].heroIds.slice(0, 3), dataset.avoidTeams[0].heroIds.slice(0, 3)];
    for (const locked of lineups) {
      const ranked = rankHeroesForDraft(dataset, locked, {
        mode,
        onlyFree: false,
        playerProfile: profile,
        exactLiveStats: { 111: { heroId: 111, games: 400, wins: 160, winRate: 40 } },
      });
      for (const c of ranked) {
        const sum = c.scoreFactors.reduce((acc, f) => acc + f.value, 0);
        expect(sum).toBeCloseTo(c.draftScore, 6);
      }
    }
  });

  it('carries the recorded duo wins and games that produced each lift', () => {
    const source = dataset.synergies[0];
    const c = rankHeroesForDraft(dataset, [source.heroA], { mode: 'all', onlyFree: false }).find(
      (x) => x.hero.id === source.heroB
    )!;
    expect(c.pairBreakdowns).toMatchObject([
      { teammateId: source.heroA, wins: source.wins, games: source.games, winRate: source.winRate },
    ]);
  });

  it('labels role, team-list and no-history adjustments as judgment, and recorded history as calculated', () => {
    const team = dataset.topTeams[0].heroIds;
    const fourth = rankHeroesForDraft(dataset, team.slice(0, 3), { mode: 'all', onlyFree: false }).find(
      (c) => c.hero.id === team[3]
    )!;
    expect(fourth.scoreFactors.find((f) => f.label === 'High-win team match')).toMatchObject({
      basis: 'judgment',
      value: 1.5,
    });

    const ranked = rankHeroesForDraft(dataset, [], { mode: 'all', onlyFree: false, playerProfile: profile });
    const experience = (id: number) =>
      ranked.find((c) => c.hero.id === id)!.scoreFactors.find((f) => f.label === 'Your experience');
    expect(experience(104)?.basis).toBe('calculated');
    expect(experience(111)).toMatchObject({ basis: 'judgment', value: -1.8 });
  });

  it('compares live all-ranks results with the all-ranks average in both modes', () => {
    const { overallWinRate } = dataset.meta;
    for (const mode of ['all', 'highRank'] as const) {
      const c = rankHeroesForDraft(dataset, [35, 72, 23], {
        mode,
        onlyFree: false,
        exactLiveStats: { 104: { heroId: 104, games: 4000, wins: 1600, winRate: overallWinRate + 4 } },
      }).find((x) => x.hero.id === 104)!;
      expect(c.scoreFactors.find((f) => f.label === 'Live team results')?.value).toBeCloseTo(2.91, 2);
    }
  });

  it('states the match period in UTC, not the build date', () => {
    const start = Date.UTC(2026, 11, 13, 6) / 1000;
    const end = Date.UTC(2026, 11, 15, 5) / 1000;
    expect(formatSamplePeriod({ dataRangeStart: start, dataRangeEnd: end })).toBe('Dec 13, 2026 to Dec 15, 2026 UTC');
    expect(formatSamplePeriod({ dataRangeStart: end, dataRangeEnd: end + 60 })).toBe('Dec 15, 2026 UTC');
  });
});
