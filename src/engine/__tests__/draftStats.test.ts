import { describe, expect, it } from 'vitest';
import { comparePicks, formatInterval, unlockAdvice } from '../draftStats';
import { rankHeroesForDraft } from '../heroDraft';
import type { MidwayDataset } from '../../types/midway';
import { readFileSync } from 'node:fs';

const data: MidwayDataset = JSON.parse(readFileSync('public/data/midway-data.json', 'utf8'));
const [a, b] = rankHeroesForDraft(data, [], { mode: 'all', onlyFree: false });
const meta = { overallWinRate: 40, highRankWinRate: 35 };

describe('draft observations', () => {
  it('shows Wilson bounds even for a single win or loss', () => {
    expect(formatInterval(0, 0)).toBe('No sample');
    expect(formatInterval(0, 1)).toBe('95% CI 0.0–79.3%');
    expect(formatInterval(1, 1)).toBe('95% CI 20.7–100.0%');
    expect(formatInterval(50, 100)).toBe('95% CI 40.4–59.6%');
  });

  it('compares two live groups against all ranks even in Divine+ mode', () => {
    const pick = { ...a, exactLiveStat: { heroId: a.hero.id, wins: 6, games: 10, winRate: 60 } };
    const other = { ...b, exactLiveStat: { heroId: b.hero.id, wins: 7, games: 10, winRate: 70 } };
    expect(comparePicks(pick, other, 'highRank', meta)).toBe(
      `Live groups, all ranks · +20.0 pp vs average (40.0%) · -10.0 pp vs ${b.hero.name}`
    );
    expect(comparePicks(pick, b, 'highRank', meta)).toBe(comparePicks(a, b, 'highRank', meta));
    expect(comparePicks(pick, b, 'highRank', meta)).toContain('vs average (35.0%)');
  });

  it('keeps a perfect observed record and ignores empty live samples', () => {
    const hero = { ...a.hero, wins: 1, games: 1, winRate: 100 };
    const [pick] = rankHeroesForDraft({ ...data, heroes: [hero] }, [], {
      mode: 'all', onlyFree: false,
      exactLiveStats: { [hero.id]: { heroId: hero.id, wins: 0, games: 0, winRate: 0 } },
    });
    expect(pick.exactLiveStat).toBeNull();
    expect(pick.estimatedSquadWinRate).toBe(100);
  });
});

it('only suggests spending Cogs when the paid pick has the higher separate interval', () => {
  const free = { ...a, hero: { ...a.hero, wins: 80, games: 100 } };
  const paid = { ...b, hero: { ...b.hero, wins: 30, games: 100 } };
  expect(unlockAdvice(free, paid, 'all')).toContain('Free pick');
  expect(unlockAdvice(paid, free, 'all')).toContain('Consider unlocking');
  expect(unlockAdvice(free, free, 'all')).toContain('overlap');
  expect(unlockAdvice({ ...free, hero: { ...free.hero, games: 0, wins: 0 } }, paid, 'all')).toContain('Missing sample');
});
