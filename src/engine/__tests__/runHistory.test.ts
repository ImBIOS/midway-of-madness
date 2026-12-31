import { describe, expect, it } from 'vitest';
import { personalSignal, compareChoices, finishRun, logDecision, readJournal, type ActiveRun, type Decision } from '../runHistory';

const context = { heroInternalName: 'axe', difficulty: 2 as const, round: 3, lives: 2, maxLives: 3, gold: 900, hasEldritchCurse: false, rerollsUsedThisRound: 0 };
const a = { id: 'life', name: 'Life' };
const b = { id: 'roll', name: 'Reroll' };
const decision: Decision = { context, at: 1, category: 'shop', chosen: a, alternatives: [b], inventory: [], offers: [] };
const run: ActiveRun = { hero: 'axe', difficulty: 2, patch: 'p', started: 1, decisions: [] };
const active = logDecision(run, decision, 'p');
const finished = finishRun({ active, finished: [] }, false, 4, 5).finished[0];

describe('Local run evidence', () => {
  it('compares completed runs once per actual choice set and separates progress from wins', () => {
    const sample = [finished, { ...finished, won: true, decisions: [{ ...decision, chosen: b, alternatives: [a] }, decision] },
      { ...finished, decisions: [{ ...decision, alternatives: [] }] }, { ...finished, patch: 'old' },
      { ...finished, hero: 'marci' }, { ...finished, difficulty: 3 },
      ...[{ round: 2 }, { lives: 1 }].map(change => ({ ...finished, decisions: [{ ...decision, context: { ...context, ...change } }] }))];
    expect(compareChoices(sample, context, 'p', 'shop', [a,b])).toEqual([
      { ...a, games: 1, wins: 0, cleared: 1 }, { ...b, games: 1, wins: 1, cleared: 1 },
    ]);
    expect(compareChoices(sample, context, 'p', 'npc', [a,b])[0].games).toBe(0);
  });
  it('keeps unfinished runs separate and rejects mixed contexts', () => {
    expect(readJournal(JSON.stringify({ active, finished: [] }))).toEqual({ active, finished: [] });
    expect(() => logDecision(active, decision, 'new')).toThrow();
    expect(() => logDecision(active, { ...decision, alternatives: [a] }, 'p')).toThrow();
    expect(() => finishRun({ active, finished: [] }, true, 2, 3)).toThrow();
    expect(() => readJournal('{"active":null,"finished":[{}]}')).toThrow();
    expect(readJournal(null).finished).toHaveLength(0);
  });
});

it('withholds a favorite until comparable outcomes separate', () => {
  const row = { ...a, wins: 1, games: 1, cleared: 1 };
  expect(personalSignal([row, { ...row, ...b, games: 0, wins: 0 }])).toContain('Insufficient');
  expect(personalSignal([row, { ...row, ...b, wins: 0 }])).toContain('No clear');
  expect(personalSignal([{ ...row, games: 100, wins: 80 }, { ...row, ...b, games: 100, wins: 20 }])).toContain('Life has the strongest');
});
