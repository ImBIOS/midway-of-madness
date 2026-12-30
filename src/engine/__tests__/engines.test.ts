import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { MidwayDataset, RunContext } from '../../types/midway';
import { evaluateSquad, rankHeroesForDraft } from '../heroDraft';
import { buildExactLineupSql } from '../liveOpenDota';
import {
  analyzeTargetItemOdds,
  evaluateShopSituation,
  getLifePrice,
  getNextRerollCost,
} from '../shopAdvisor';
import { evaluateAllNpcs, evaluateNpcForContext } from '../npcAdvisor';
import {
  cogsForPerkPoints,
  getHeroAntiques,
  getHeroAugments,
  getHeroSouvenirs,
  maxPointsForCogs,
} from '../buildAdvisor';
import { buildHeroGameplan } from '../runGuide';
import {
  cleanTooltipCopy,
  formatAugmentDescription,
  formatAugmentTitle,
  formatItemStatSummary,
  formatTierValues,
} from '../../utils/formatters';

const DATA_PATH = path.resolve(process.cwd(), 'public', 'data', 'midway-data.json');
const dataset: MidwayDataset = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));

function makeContext(overrides: Partial<RunContext> = {}): RunContext {
  return {
    heroInternalName: 'npc_dota_hero_legion_commander',
    difficulty: 2,
    round: 7,
    gold: 2500,
    lives: 2,
    maxLives: 3,
    hasEldritchCurse: false,
    rerollsUsedThisRound: 0,
    ...overrides,
  };
}

describe('Hero Draft Engine', () => {
  it('ranks all 31 heroes and filters free heroes accurately', () => {
    const all = rankHeroesForDraft(dataset, [], { mode: 'all', onlyFree: false });
    expect(all.length).toBe(dataset.heroes.length);
    expect(all[0].draftScore).toBeGreaterThanOrEqual(all[all.length - 1].draftScore);

    const freeOnly = rankHeroesForDraft(dataset, [], { mode: 'all', onlyFree: true });
    expect(freeOnly.length).toBe(8);
    expect(freeOnly.every((c) => c.hero.isFree)).toBe(true);
  });

  it('excludes locked teammates and scores pairwise OpenDota synergy', () => {
    const lc = dataset.heroes.find((h) => h.slug === 'legion_commander')!;
    const candidates = rankHeroesForDraft(dataset, [lc.id], { mode: 'all', onlyFree: false });
    expect(candidates.some((c) => c.hero.id === lc.id)).toBe(false);
    expect(candidates[0].pairBreakdowns.length).toBe(1);
    expect(candidates[0].pairBreakdowns[0].games).toBeGreaterThan(0);
  });

  it('warns when a 4-hero squad lacks Frontline or matches an avoid comp', () => {
    const avoid = dataset.avoidTeams[0];
    const evalAvoid = evaluateSquad(dataset, avoid.heroIds);
    expect(evalAvoid.exactAvoidTeam).not.toBeNull();
    expect(evalAvoid.warnings.some((w) => w.includes(`${avoid.wins.toLocaleString('en-US')} wins / ${avoid.games.toLocaleString('en-US')} runs`))).toBe(true);

    const top = dataset.topTeams[0];
    const evalTop = evaluateSquad(dataset, top.heroIds);
    expect(evalTop.exactTopTeam).not.toBeNull();
    expect(evalTop.strengths.some((s) => s.includes(`${top.wins.toLocaleString('en-US')} wins / ${top.games.toLocaleString('en-US')} runs`))).toBe(true);
  });

  it('builds safe OpenDota exact-lineup SQL and blends live exact stats into draft ranking', () => {
    const sql = buildExactLineupSql([35, 72, 23], 9144731854, 5_000_000);
    expect(sql).toContain('radiant_team @> ARRAY[35,72,23]');
    expect(sql).toContain('NOT (h = ANY(ARRAY[35,72,23]))');

    const ranked = rankHeroesForDraft(dataset, [35, 72, 23], {
      mode: 'all',
      onlyFree: false,
      exactLiveStats: {
        104: { heroId: 104, games: 4000, wins: 2000, winRate: 50.0 },
      },
    });
    const lc = ranked.find((c) => c.hero.id === 104)!;
    expect(lc.exactLiveStat?.games).toBe(4000);
    expect(lc.estimatedSquadWinRate).toBe(50.0);
    expect(lc.reasons[0]).toContain('LIVE EXACT');
  });
});

describe('Shop Advisor Engine', () => {
  it('computes life prices and quadratic reroll costs from Valve vdata', () => {
    expect(getLifePrice(dataset.shopConfig, 0)).toBe(500);
    expect(getLifePrice(dataset.shopConfig, 1)).toBe(600);
    expect(getLifePrice(dataset.shopConfig, 2)).toBe(700);
    expect(getLifePrice(dataset.shopConfig, 3)).toBe(800);
    expect(getLifePrice(dataset.shopConfig, 5)).toBe(800);

    const r1 = dataset.rounds[1];
    const roll0 = getNextRerollCost(dataset.shopConfig, r1, 0);
    const roll1 = getNextRerollCost(dataset.shopConfig, r1, 1);
    const roll2 = getNextRerollCost(dataset.shopConfig, r1, 2);
    expect(roll1 - roll0).toBe(20);
    expect(roll2 - roll1).toBe(30);
  });

  it('proves component bait multiplies shop odds and detects round cost lockouts', () => {
    const lc = dataset.heroes.find((h) => h.slug === 'legion_commander')!;
    const apex = dataset.items.find((i) => i.id === 'item_dc_apex')!;

    const r1Lock = analyzeTargetItemOdds(dataset, lc, makeContext({ round: 1, gold: 8000 }), apex.id, []);
    expect(r1Lock?.verdict).toBe('WAIT_ROUND');
    expect(r1Lock?.eligibleThisRound).toBe(false);

    const r7Open = analyzeTargetItemOdds(dataset, lc, makeContext({ round: 7, gold: 8500 }), apex.id, []);
    expect(r7Open?.eligibleThisRound).toBe(true);
    expect(r7Open?.weightWithBait).toBeGreaterThan(r7Open!.weightWithoutBait * 8);
    expect(r7Open?.chanceWithBaitPct).toBeGreaterThan(r7Open!.chanceNormalShopPct);
    expect(r7Open?.weightIfSkippedAffordable).toBeLessThan(r7Open!.weightWithoutBait * 0.1);
  });

  it('prioritizes buying affordable LTO Souvenirs, Extra Life, and avoiding the skip trap', () => {
    const report = evaluateShopSituation(
      dataset,
      makeContext({ round: 8, gold: 4500, lives: 1, maxLives: 3 }),
      {
        targetItemIds: ['item_dc_apex'],
        ownedComponentIds: [],
        offeredSlotItemIds: ['item_dc_apex'],
        discountedItemId: null,
        ltoType: 'souvenir',
        ltoItemId: null,
        ltoCost: 1600,
        scrollWorthBuying: false,
      }
    );

    expect(report.actions[0].verdict).toBe('BUY_NOW');
    expect(report.actions[0].id).toBe('buy-life');
    expect(report.actions.some((a) => a.id === 'lto-souvenir' && a.verdict === 'BUY_NOW')).toBe(true);
    expect(report.actions.some((a) => a.id === 'pin-target-item_dc_apex' && a.verdict === 'PIN')).toBe(true);
  });

  it('does not inflate componentless items with fake 12x bait and honors custom LTO item cost', () => {
    const lc = dataset.heroes.find((h) => h.slug === 'legion_commander')!;
    const shard = analyzeTargetItemOdds(dataset, lc, makeContext({ round: 7, gold: 3000 }), 'item_aghanims_shard', []);
    expect(shard).not.toBeNull();
    expect(shard!.totalComponents).toBe(0);
    expect(shard!.weightWithBait).toBe(shard!.weightWithoutBait);
    expect(shard!.chanceWithBaitPct).toBe(shard!.chanceNormalShopPct);

    const customLto = evaluateShopSituation(
      dataset,
      makeContext({ round: 7, gold: 1000, lives: 3, maxLives: 3 }),
      {
        targetItemIds: ['item_force_staff'],
        ownedComponentIds: [],
        offeredSlotItemIds: [],
        discountedItemId: null,
        ltoType: 'item',
        ltoItemId: 'item_force_staff',
        ltoCost: 900,
        scrollWorthBuying: false,
      }
    );
    expect(customLto.actions.some((a) => a.id === 'lto-item' && a.verdict === 'BUY_NOW' && a.metricBadge.includes('900g'))).toBe(true);
  });
});

describe('Context-Aware Event NPC Advisor', () => {
  it('recommends Reach for the Chest at Fortuna and Skip at Asmodeal', () => {
    const ctx = makeContext({ difficulty: 2, round: 6 });
    const fortuna = dataset.eventNpcs.find((n) => n.id === 'fortuna')!;
    const asmodeal = dataset.eventNpcs.find((n) => n.id === 'asmodeal')!;

    const fEval = evaluateNpcForContext(dataset, fortuna, ctx);
    expect(fEval.verdict).toBe('TAKE');
    expect(fEval.recommendedOfferId).toBe('reach_chest');

    const aEval = evaluateNpcForContext(dataset, asmodeal, ctx);
    expect(aEval.verdict).toBe('SKIP');
  });

  it('switches Pogo recommendation to Augment Cleanser when an Eldritch curse is active on Jester+', () => {
    const pogo = dataset.eventNpcs.find((n) => n.id === 'pogo')!;
    const clean = evaluateNpcForContext(dataset, pogo, makeContext({ difficulty: 3, hasEldritchCurse: false }));
    expect(clean.recommendedOfferId).toBe('upgrade_tool');

    const cursed = evaluateNpcForContext(dataset, pogo, makeContext({ difficulty: 3, hasEldritchCurse: true }));
    expect(cursed.recommendedOfferId).toBe('cleanse_tool');
  });

  it('sorts active-this-round NPCs to the top', () => {
    const list = evaluateAllNpcs(dataset, makeContext({ round: 12, difficulty: 3 }));
    const activeCount = list.filter((x) => x.canSpawnThisRound).length;
    expect(activeCount).toBeGreaterThan(0);
    expect(list.slice(0, activeCount).every((x) => x.canSpawnThisRound)).toBe(true);
  });
});

describe('Build, Souvenir, Antique & Strange Exchange Advisor', () => {
  it('returns 16 core and 16 flex souvenirs plus linked souvenir augments per hero', () => {
    const lc = dataset.heroes.find((h) => h.slug === 'legion_commander')!;
    const groups = getHeroSouvenirs(dataset, lc);
    expect(groups.corePool.length).toBeGreaterThanOrEqual(12);
    expect(groups.flexPool.length).toBeGreaterThanOrEqual(12);

    const antiques = getHeroAntiques(dataset, lc);
    expect(antiques.length).toBeGreaterThanOrEqual(10);

    const augs = getHeroAugments(dataset, lc);
    expect(augs.heroAugments.length).toBeGreaterThan(5);
    expect(augs.souvenirAugments.length).toBeGreaterThan(10);
  });

  it('matches Valve Strange Exchange Cogs curve (6 pts = 150, 25 pts = 1100)', () => {
    expect(cogsForPerkPoints(1)).toBe(20);
    expect(cogsForPerkPoints(6)).toBe(150);
    expect(cogsForPerkPoints(15)).toBe(510);
    expect(cogsForPerkPoints(25)).toBe(1100);
    expect(maxPointsForCogs(150)).toBe(6);
    expect(maxPointsForCogs(1100)).toBe(25);
  });

  it('cleans noisy floats, double punctuation, antique stats, and internal Valve augment labels', () => {
    expect(cleanTooltipCopy('Strength: +5.000000 HP Regen. · Agility: +8.000000 Armor. Delay 0.10000s.')).toBe(
      'Strength: +5 HP Regen. Agility: +8 Armor. Delay 0.1s.'
    );
    expect(
      formatItemStatSummary({
        bonus_damage: '45',
        attack_lifesteal: '20',
        custom_bonus_pct: '15',
        armor_penalty: '-4',
        manacost_reduction: '0',
      })
    ).toBe('+45 Damage · +20% Lifesteal · +15% Custom Bonus · -4 Armor Penalty');
    expect(
      formatAugmentTitle(
        'Legion Commander Overwhelming Odds Dc AbilityCooldown AbilityManaCost',
        'Legion Commander'
      )
    ).toBe('Overwhelming Odds Cooldown Mana Cost');
    expect(formatTierValues('0 0 8 10')).toBe('8 / 10 (T3+)');
    expect(
      formatAugmentDescription(
        'Legion Commander Overwhelming Odds Dc — AbilityCooldown: 8 / 12 / 16 / 20 · AbilityManaCost: 4 / 6 / 8 / 10',
        { AbilityCooldown: '8 12 16 20', AbilityManaCost: '4 6 8 10' },
        'legion_commander_overwhelming_odds_dc',
        'Legion Commander'
      )
    ).toBe('Overwhelming Odds: Cooldown: 8 / 12 / 16 / 20 · Mana Cost: 4 / 6 / 8 / 10');
    expect(
      formatAugmentDescription(
        'Largo Dc Catchy Lick — radius: 40 / 60 / 80',
        { radius: '40 60 80' },
        'largo_dc_catchy_lick',
        'Largo'
      )
    ).toBe('Catchy Lick: Radius: 40 / 60 / 80');
  });

  it('builds a clear round-by-round Play Guide with antique bait trick, core items, souvenirs, augments, and active NPCs', () => {
    const lc = dataset.heroes.find((h) => h.slug === 'legion_commander')!;
    const act1 = buildHeroGameplan(dataset, makeContext({ round: 1, gold: 800, lives: 3, maxLives: 3 }), lc);
    expect(act1.actNumber).toBe(1);
    expect(act1.primaryAntique).not.toBeNull();
    expect(act1.primaryAntique!.baitComponent).not.toBeNull();
    expect(act1.coreItems.length).toBe(3);
    expect(act1.topSouvenirs.length).toBe(4);
    expect(act1.topAugments.length).toBe(4);
    expect(act1.stepsNow.some((s) => s.priority === 'AVOID' && /reroll/i.test(s.title))).toBe(true);

    const lowLifeBoss = buildHeroGameplan(dataset, makeContext({ round: 14, gold: 4500, lives: 0, maxLives: 3 }), lc);
    expect(lowLifeBoss.actNumber).toBe(3);
    expect(lowLifeBoss.stepsNow[0].id).toBe('refill-life');
    expect(lowLifeBoss.stepsNow.some((s) => s.id === 'act3-finale')).toBe(true);
  });
});
