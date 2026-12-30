import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NpcAdvisorView } from '../../components/NpcAdvisorView';
import type { DifficultyLevel, MidwayDataset, RunContext } from '../../types/midway';
import { evaluateNpcForContext, type EvaluatedNpc, type OfferRating } from '../npcAdvisor';

const dataset: MidwayDataset = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'public', 'data', 'midway-data.json'), 'utf8')
);

const makeCtx = (patch: Partial<RunContext> = {}): RunContext => ({
  heroInternalName: 'npc_dota_hero_legion_commander',
  difficulty: 2,
  round: 7,
  gold: 2500,
  lives: 2,
  maxLives: 3,
  hasEldritchCurse: false,
  rerollsUsedThisRound: 0,
  ...patch,
});
const evaluate = (id: string, patch: Partial<RunContext> = {}) =>
  evaluateNpcForContext(dataset, dataset.eventNpcs.find((n) => n.id === id)!, makeCtx(patch));
const offer = (e: EvaluatedNpc, id: string) => e.offers.find((o) => o.id === id)!;
const allText = (e: EvaluatedNpc) =>
  [e.headline, e.reasoning, ...e.offers.flatMap((o) => [o.description, o.evNote])].join('\n');

const everyResult: EvaluatedNpc[] = dataset.heroes.flatMap((hero) =>
  ([0, 1, 2, 5] as DifficultyLevel[]).flatMap((difficulty) =>
    [1, 4, 7, 12].flatMap((round) =>
      [1, 3].flatMap((lives) =>
        [false, true].flatMap((hasEldritchCurse) =>
          dataset.eventNpcs.map((npc) =>
            evaluateNpcForContext(
              dataset,
              npc,
              makeCtx({ heroInternalName: hero.internalName, difficulty, round, lives, hasEldritchCurse, gold: 350 })
            )
          )
        )
      )
    )
  )
);

describe('Event NPC advice in every context', () => {
  it('never rates an alternative as high as the recommended offer', () => {
    const rank: Record<OfferRating, number> = { BEST: 3, GOOD: 2, SITUATIONAL: 1, AVOID: 0 };
    for (const e of everyResult) {
      const where = `${e.npc.id}: ${e.headline}`;
      if (e.verdict === 'SKIP') {
        expect(e.recommendedOfferId, where).toBe('skip');
        expect(e.offers.some((o) => rank[o.rating] >= rank.GOOD), where).toBe(false);
        continue;
      }
      const pick = offer(e, e.recommendedOfferId);
      expect(pick, where).toBeDefined();
      for (const other of e.offers) {
        if (other !== pick) expect(rank[other.rating], `${where} / ${other.id}`).toBeLessThan(rank[pick.rating]);
      }
    }
  });

  it('gives every offer a complete note and invents no outcome statistics', () => {
    for (const e of everyResult) {
      expect(e.offers.map((o) => o.id)).toEqual(e.npc.offers.map((o) => o.id));
      expect(e.offers.every((o) => o.evNote.length > 0 && !o.evNote.startsWith('No advice'))).toBe(true);
      expect(allText(e)).not.toMatch(/undefined|NaN|win ?rate|\bWR\b|telemetry|replay|community|\bEV\b/i);
      expect(e.headline.length, e.headline).toBeLessThanOrEqual(90);
      expect(e.reasoning.length, e.reasoning).toBeLessThanOrEqual(240);
    }
  });
});

describe('Event NPC offers', () => {
  it('states Fortuna\'s listed amounts and labels the average as an assumption', () => {
    const e = evaluate('fortuna');
    expect(e.recommendedOfferId).toBe('reach_chest');
    expect(e.headline).toContain('100–1,000g');
    expect(e.headline).toContain('300g');
    expect(e.reasoning).toMatch(/^If every amount is equally likely, .*550g\. The real odds are not published/);
  });

  it('takes Fortuna\'s safe gold only when it alone guarantees a last-life refill', () => {
    // An Extra Life costs 700g at Ascension 2.
    const pick = (patch: Partial<RunContext>) => evaluate('fortuna', { lives: 1, ...patch }).recommendedOfferId;
    expect(pick({ gold: 400 })).toBe('safe_gold');
    expect(pick({ gold: 599 })).toBe('safe_gold');
    expect(pick({ gold: 399 })).toBe('reach_chest'); // 300g is not enough
    expect(pick({ gold: 600 })).toBe('reach_chest'); // the lowest chest roll is enough
    expect(pick({ gold: 400, lives: 2 })).toBe('reach_chest');
  });

  it.each([
    [3, 250],
    [7, 500],
    [12, 750],
  ])('shows the VIP gold for the act in round %i', (round, amount) => {
    const e = evaluate('splashy', { round });
    expect(offer(e, 'take_gold').description).toBe(`Receive ${amount} gold.`);
    expect(offer(e, 'take_gold').evNote).toContain(`${amount}g`);
  });

  it('does not put a number on the unlisted Double or Nothing payout', () => {
    const e = evaluate('eggmund', { round: 6 });
    expect(offer(e, 'double_or_nothing').description).not.toMatch(/\d/);
    expect(offer(e, 'take_egg').description).toContain('250-750 gold');
  });

  it('does not promise a rarity for the Rubick trade', () => {
    const trade = offer(evaluate('rubick', { difficulty: 5, round: 1 }), 'offer_aghanim');
    expect(trade.description).toContain('to gain an augment');
    expect(trade.evNote).toContain('rarity not listed');
  });

  it('attaches the real item to offers that involve one', () => {
    const pogo = evaluate('pogo');
    expect(offer(pogo, 'upgrade_tool').items[0]?.name).toBe('Augment Upgrader');
    expect(offer(pogo, 'cleanse_tool').items[0]?.name).toBe('Augment Cleanser');
    expect(offer(pogo, 'random_affix').items).toEqual([]);
    expect(offer(evaluate('rubick', { difficulty: 5, round: 1 }), 'offer_aghanim').items[0]?.name).toBe("Aghanim's Scepter");
  });

  it('explains the trade even when a cached snapshot lacks event items', () => {
    const old = { ...dataset, items: dataset.items.filter((item) => !item.eventOnly) };
    for (const id of ['eggmund', 'asmodeal']) {
      const e = evaluateNpcForContext(old, old.eventNpcs.find((n) => n.id === id)!, makeCtx());
      expect(allText(e)).toContain('not listed');
      expect(allText(e)).not.toMatch(/undefined|NaN/);
    }
  });

  it('shows the game values behind the healing penalty and health cap', () => {
    const egg = offer(evaluate('eggmund'), 'take_egg');
    expect(egg.items[0].name).toBe('Fragile Egg');
    const penalty = egg.items[0].values.heal_suppression_pct;
    expect(egg.evNote).toContain(penalty ? `${penalty}% less healing` : 'amount not listed');
    const cap = offer(evaluate('asmodeal'), 'unwavering_condition');
    const stats = cap.items[0].values;
    expect(cap.evNote).toContain(stats.max_health && stats.magic_resist && stats.status_resist && stats.bonus_all_stats
      ? Number(stats.max_health).toLocaleString('en-US') : 'not listed');
  });

  it('warns that a full Eldritch augment is destroyed when cleansed', () => {
    const e = evaluate('pogo', { hasEldritchCurse: true });
    expect(e.recommendedOfferId).toBe('cleanse_tool');
    expect(e.reasoning).toContain('A full Eldritch augment is destroyed');
  });

  it('keeps items away from Shifty when a boss falls inside the loan', () => {
    expect(evaluate('shifty', { round: 5 }).recommendedOfferId).toBe('fill_slots');
    const nearBoss = evaluate('shifty', { round: 8 });
    expect(nearBoss.verdict).toBe('SKIP');
    expect(nearBoss.headline).toContain('Round 9 boss');
  });

  it('does not recommend an NPC that cannot appear at this difficulty', () => {
    const e = evaluate('eggmund', { difficulty: 0, round: 1 });
    expect(e).toMatchObject({ verdict: 'SKIP', recommendedOfferId: 'skip', canSpawnThisRound: false });
    expect(evaluate('eggmund', { difficulty: 1, round: 1 }).canSpawnThisRound).toBe(true);
  });
});

describe('NpcAdvisorView', () => {
  const render = (patch: Partial<RunContext>) => {
    const ctx = makeCtx(patch);
    const activeHero = dataset.heroes.find((h) => h.internalName === ctx.heroInternalName)!;
    return renderToStaticMarkup(<NpcAdvisorView dataset={dataset} ctx={ctx} activeHero={activeHero} />);
  };

  it('labels modelled spawn chances and leaves listed ones alone', () => {
    const html = render({});
    expect(html).toContain('Model estimate: ~43% per run');
    expect(html).toContain('Model estimate: ~50% per run');
    expect(html).toContain('Listed chance: 100%');
  });

  it('shows the Scepter recipe and no fixed advice that ignores the run', () => {
    const html = render({ round: 1, difficulty: 5 });
    expect(html).toContain('Point Booster');
    expect(html).not.toMatch(/Instant Takes|Skip Traps|community/i);
  });
});
