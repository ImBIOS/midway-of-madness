import { winInterval } from './draftStats';
import type { RunContext } from '../types/midway';

export interface Choice {
  id: string;
  name: string;
}

export interface Decision {
  at: number;
  context: RunContext;
  category: string;
  chosen: Choice;
  alternatives: Choice[];
  inventory: string[];
  offers: string[];
  shopKey?: string;
}

export interface ActiveRun {
  hero: string;
  difficulty: number;
  patch: string;
  started: number;
  decisions: Decision[];
}

export interface FinishedRun extends ActiveRun {
  won: boolean;
  lastRound: number;
  ended: number;
}

export interface Journal {
  active: ActiveRun | null;
  finished: FinishedRun[];
}

export const journalKey = 'midway-local-decisions-v1';
export const emptyJournal: Journal = { active: null, finished: [] };

function strings(values: unknown) {
  return Array.isArray(values) && values.every(v => typeof v === 'string');
}

function choice(c: Choice) {
  return c && typeof c.name === 'string' && typeof c.id === 'string';
}

function validRun(run: ActiveRun) {
  return run && typeof run.hero === 'string' && typeof run.patch === 'string' &&
    Number.isInteger(run.difficulty) && Number.isFinite(run.started) &&
    Array.isArray(run.decisions) && run.decisions.every((d: Decision) =>
      d && Number.isFinite(d.at) && typeof d.category === 'string' && choice(d.chosen) &&
      Array.isArray(d.alternatives) && d.alternatives.every(choice) &&
      (d.shopKey === undefined || typeof d.shopKey === 'string') && strings(d.inventory) && strings(d.offers) && d.context?.heroInternalName === run.hero &&
      d.context.difficulty === run.difficulty &&
      [d.context.round, d.context.lives, d.context.gold, d.context.maxLives, d.context.rerollsUsedThisRound].every(Number.isFinite));
}

export function readJournal(raw: string | null): Journal {
  if (raw === null) return emptyJournal;
  const value = JSON.parse(raw);
  if ((value.active !== null && !validRun(value.active)) || !Array.isArray(value.finished) ||
      !value.finished.every((r: FinishedRun) => validRun(r) && typeof r.won === 'boolean' &&
        Number.isFinite(r.ended) && Number.isInteger(r.lastRound))) {
    throw new Error('Invalid run history');
  }
  return value;
}

export function sameRun(run: ActiveRun, context: RunContext, patch: string) {
  return run.hero === context.heroInternalName && run.difficulty === context.difficulty && run.patch === patch;
}

export function logDecision(run: ActiveRun, decision: Decision, patch: string): ActiveRun {
  if (!sameRun(run, decision.context, patch)) throw new Error('The hero, difficulty or patch changed.');
  if (decision.context.round < (run.decisions.at(-1)?.context.round ?? 0)) throw new Error('Round moved backwards. Finish the previous run first.');
  const ids = [decision.chosen, ...decision.alternatives].map(c => c.id);
  if (new Set(ids).size !== ids.length) throw new Error('Choose distinct alternatives.');
  return { ...run, decisions: [...run.decisions, decision] };
}

export function finishRun(journal: Journal, won: boolean, lastRound: number, ended: number): Journal {
  const run = journal.active;
  if (!run?.decisions.length || lastRound < run.decisions.at(-1)!.context.round) {
    throw new Error('Record a choice and check the ending round.');
  }
  return { active: null, finished: [{ ...run, won, lastRound, ended }, ...journal.finished].slice(0, 200) };
}

// Use the first comparable decision per run so repeated rerolls cannot inflate the sample.
export function compareChoices(runs: FinishedRun[], context: RunContext, patch: string, category: string, choices: Choice[], shopKey?: string) {
  const rows = choices.map(c => ({ ...c, games: 0, wins: 0, cleared: 0 }));
  if (choices.length < 2) return rows;
  for (const run of runs) {
    if (!sameRun(run, context, patch)) continue;
    const decision = run.decisions.find(d => {
      if (shopKey !== undefined && d.shopKey !== shopKey) return false;
      if (d.category !== category || d.context.round !== context.round || d.context.lives !== context.lives) return false;
      const available = new Set([d.chosen, ...d.alternatives].map(c => c.id));
      return choices.some(c => c.id === d.chosen.id) && choices.every(c => available.has(c.id));
    });
    const row = rows.find(c => c.id === decision?.chosen.id);
    if (!row) continue;
    row.games++;
    if (run.won) row.wins++;
    if (run.won || run.lastRound > context.round) row.cleared++;
  }
  return rows;
}

export function personalSignal(rows: ReturnType<typeof compareChoices>) {
  if (rows.length < 2 || rows.some(r => !r.games)) return 'Insufficient data. Each choice needs completed runs.';
  const ranked = rows.map(row => ({ row, interval: winInterval(row.wins, row.games)! }))
    .sort((a, b) => b.interval.low - a.interval.low);
  const [first, ...rest] = ranked;
  if (rest.some(other => other.interval.high >= first.interval.low)) {
    return 'No clear favorite. The leading win interval overlaps another option.';
  }
  return first.row.name + ' has the strongest record here. Its lower 95% bound exceeds every other upper bound.';
}
