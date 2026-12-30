import fs from 'node:fs';
import path from 'node:path';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ItemRecipeTree } from '../../components/ItemRecipeTree';
import { ShopAdvisorView } from '../../components/ShopAdvisorView';
import type { MidwayDataset, RunContext, ShopItemEntry } from '../../types/midway';
import { analyzeTargetItemOdds, evaluateShopSituation, type ShopSituationInput } from '../shopAdvisor';

const real: MidwayDataset = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'public', 'data', 'midway-data.json'), 'utf8')
);

function makeItem(id: string, cost: number, extra: Partial<ShopItemEntry> = {}): ShopItemEntry {
  return {
    id,
    name: id,
    description: '',
    cost,
    imgUrl: null,
    isAntique: false,
    excludeInCraftables: false,
    recipes: [],
    components: [],
    buildsInto: [],
    eligibleHeroes: [],
    values: {},
    isLimitedTimePool: false,
    ...extra,
  };
}

const items = [
  makeItem('orb', 500),
  makeItem('blade', 700),
  makeItem('staff', 900),
  makeItem('filler', 1000),
  makeItem('pair', 1500, { components: ['orb', 'orb'] }),
  makeItem('either', 2000, {
    components: ['orb', 'blade'],
    recipes: [
      { recipeId: 'r', recipeCost: 800, components: ['orb', 'blade'] },
      { recipeId: 'r', recipeCost: 600, components: ['orb', 'staff'] },
    ],
  }),
];
const hero = { ...real.heroes[0], itemPool: ['pair', 'either', 'filler'], antiquePool: [], limitedTimeUpgrades: {} };
const dataset: MidwayDataset = { ...real, items, heroes: [hero] };

const ctx = (patch: Partial<RunContext> = {}): RunContext => ({
  heroInternalName: hero.internalName,
  difficulty: 0,
  round: 7,
  gold: 5000,
  lives: 3,
  maxLives: 3,
  hasEldritchCurse: false,
  rerollsUsedThisRound: 0,
  ...patch,
});
const shop = (patch: Partial<ShopSituationInput> = {}): ShopSituationInput => ({
  targetItemIds: [],
  ownedComponentIds: [],
  offeredSlotItemIds: [],
  discountedItemId: null,
  ltoType: 'none',
  ltoItemId: null,
  ltoCost: 0,
  scrollWorthBuying: false,
  ...patch,
});
const analyze = (id: string, owned: string[]) => analyzeTargetItemOdds(dataset, hero, ctx(), id, owned)!;
const evaluate = (c: Partial<RunContext>, s: Partial<ShopSituationInput>) =>
  evaluateShopSituation(dataset, ctx(c), shop(s));
const actionIds = (c: Partial<RunContext>, s: Partial<ShopSituationInput>) => evaluate(c, s).actions.map((a) => a.id);

describe('shop recipe progress', () => {
  it('needs two copies when a recipe repeats a part', () => {
    const one = analyze('pair', ['orb']);
    expect(one.verdict).not.toBe('CRAFT_NOW');
    expect([one.ownedComponentCount, one.totalComponents]).toEqual([1, 2]);
    expect(one.nextComponents.map((c) => c.id)).toEqual(['orb']);
    expect(analyze('pair', ['orb', 'orb']).verdict).toBe('CRAFT_NOW');
  });

  it('accepts an alternative recipe and names its own recipe cost', () => {
    const alt = analyze('either', ['orb', 'staff']);
    expect(alt.verdict).toBe('CRAFT_NOW');
    expect(alt.advice).toContain('600g');
    expect(alt.nextComponents).toEqual([]);
  });

  it('applies the held-part weight for a part used only by an alternative recipe', () => {
    const staff = analyze('either', ['staff']);
    expect(staff.hasOwnedComponent).toBe(true);
    // Holding the staff commits to the second recipe, so the blade no longer helps.
    expect(staff.nextComponents.map((c) => c.id)).toEqual(['orb']);
  });

  it('recommends parts of every recipe until one is started', () => {
    expect(actionIds({}, { targetItemIds: ['either'], offeredSlotItemIds: ['staff'] })).toContain('buy-comp-staff');
    expect(
      actionIds({}, { targetItemIds: ['either'], ownedComponentIds: ['blade'], offeredSlotItemIds: ['staff'] })
    ).not.toContain('buy-comp-staff');
  });
});

describe('shop odds', () => {
  it('does not promise a regular shop roll in the finale', () => {
    const odds = analyzeTargetItemOdds(dataset, hero, ctx({ round: 14 }), 'pair', [])!;
    expect(odds.chanceWithBaitPct).toBe(0);
    expect(odds.verdict).toBe('WAIT_ROUND');
    expect(odds.advice).toContain('no regular shop');
  });

  it('sums every draw order instead of averaging competitor weights', () => {
    // Weights: target 1, filler 1, and the pair at 12 because an orb is held. Two slots, no repeats.
    // Miss = 12/14 x 1/2 + 1/14 x 12/13, so the chance is 50.5%.
    const twoSlots = { ...dataset, shopConfig: { ...real.shopConfig, maxRegularItems: 2 } };
    const odds = analyzeTargetItemOdds(twoSlots, hero, ctx(), 'filler', ['orb'])!;
    const pool = { ...hero, itemPool: ['filler', 'pair', 'blade'] };
    const mixed = analyzeTargetItemOdds({ ...twoSlots, heroes: [pool] }, pool, ctx(), 'filler', ['orb'])!;
    expect(mixed.chanceNormalShopPct).toBe(50.5);
    // Two competitors at 12: miss = 24/25 x 12/13.
    expect(odds.chanceNormalShopPct).toBe(11.4);
  });

  it('boosts competing upgrades that share the proposed part', () => {
    const oneSlot = { ...dataset, shopConfig: { ...real.shopConfig, maxRegularItems: 1 } };
    const before = analyzeTargetItemOdds(oneSlot, hero, ctx(), 'pair', [])!;
    const after = analyzeTargetItemOdds(oneSlot, hero, ctx(), 'pair', ['orb'])!;
    expect(before.chanceNormalShopPct).toBe(33.3);
    expect(before.chanceWithBaitPct).toBe(48);
    expect(before.chanceWithBaitPct).toBe(after.chanceWithBaitPct);
    expect(before.chanceOnRerollWithBaitPct).toBe(after.chanceOnRerollWithBaitPct);
    expect(before.chanceNormalShopPct).toBe(after.chanceNormalShopPct);
    expect(before.evidence.some((line) => line.text.includes('12 of 25'))).toBe(true);
  });

  it('is certain when the slots cover the whole pool', () => {
    expect(analyze('filler', []).chanceNormalShopPct).toBe(100);
  });
});

describe('shop action honesty', () => {
  it('gives every action evidence and a stated judgment', () => {
    const lto = ['none', 'souvenir', 'shard', 'upgrader', 'cleanser', 'item'] as const;
    for (const round of [1, 4, 7, 12]) {
      for (const gold of [0, 900, 9000]) {
        for (const ltoType of lto) {
          const { actions } = evaluateShopSituation(
            real,
            ctx({ round, gold, lives: 1, heroInternalName: real.heroes[0].internalName }),
            shop({
              targetItemIds: real.heroes[0].antiquePool.slice(0, 2),
              offeredSlotItemIds: real.heroes[0].antiquePool.slice(0, 4),
              ltoType,
              ltoItemId: 'item_force_staff',
              ltoCost: 1000,
              scrollWorthBuying: true,
            })
          );
          for (const a of actions) {
            expect(a.evidence.length, a.id).toBeGreaterThan(0);
            expect(a.judgment, a.id).not.toBe('');
            expect(`${a.title} ${a.detail} ${a.evidence.map((e) => e.text)}`, a.id).not.toMatch(/undefined|NaN|EV\+/);
            if (a.verdict === 'SKIP') expect(a.title, a.id).not.toMatch(/^Buy/);
          }
          expect(new Set(actions.map((a) => a.id)).size).toBe(actions.length);
        }
      }
    }
  });

  it('returns one action at the discounted price when an item is flagged twice', () => {
    const { actions } = evaluate({}, { targetItemIds: ['pair'], offeredSlotItemIds: ['pair'], discountedItemId: 'pair' });
    const buys = actions.filter((a) => a.id === 'buy-target-pair');
    expect(buys).toHaveLength(1);
    expect(buys[0].title).toContain('1200g');
  });

  it('suggests one reroll only if the target is still affordable after paying', () => {
    const s = { targetItemIds: ['either'], ownedComponentIds: ['orb'] };
    // Round 7 charges 125g for the first reroll and the target costs 2,000g.
    expect(actionIds({ gold: 2125 }, s)).toContain('reroll-single');
    expect(actionIds({ gold: 2124 }, s)).not.toContain('reroll-single');
  });

  it('does not suggest a late reroll without a target to find', () => {
    expect(actionIds({ round: 12 }, { targetItemIds: ['either'] })).toContain('reroll-late');
    expect(actionIds({ round: 12 }, {})).not.toContain('reroll-late');
    expect(actionIds({ round: 12 }, { targetItemIds: ['pair'], ownedComponentIds: ['orb', 'orb'] })).not.toContain(
      'reroll-late'
    );
  });

  it('does not suggest a reroll in a round without a shopkeeper', () => {
    const ids = actionIds({ round: 9 }, { targetItemIds: ['either'], ownedComponentIds: ['orb'] });
    expect(ids).toContain('reroll-no-shop');
    expect(ids).not.toContain('reroll-single');
  });

  it('charges the reroll fee before judging affordability', () => {
    // 2,100g buys the 2,000g target now, but not after the 125g reroll.
    const t = analyzeTargetItemOdds(dataset, hero, ctx({ gold: 2100 }), 'either', ['orb'])!;
    expect(t.isAffordable).toBe(true);
    expect(t.weightOnReroll).toBeCloseTo(12 * 0.2, 5);
  });
});

describe('ShopAdvisorView', () => {
  const lc = real.heroes.find((h) => h.slug === 'legion_commander')!;
  const noop = () => {};
  const render = (patch: Partial<ComponentProps<typeof ShopAdvisorView>>) =>
    renderToStaticMarkup(
      <ShopAdvisorView
        dataset={real}
        ctx={ctx({ heroInternalName: lc.internalName })}
        activeHero={lc}
        trackedTargets={['item_dc_apex']}
        shopState={{
          ownedComponents: [],
          offeredSlots: ['item_dc_apex'],
          discountedId: 'item_dc_apex',
          ltoType: 'item',
          ltoItemId: 'item_force_staff',
          ltoCost: 1760,
          scrollWorthBuying: false,
        }}
        onToggleTarget={noop}
        onRestoreDefaultTargets={noop}
        onUpdateShopState={noop}
        onResetShopState={noop}
        onUpdateContext={noop}
        onOpenGuide={noop}
        onBackToPlayGuide={noop}
        {...patch}
      />
    );
  const count = (html: string, id: string) =>
    html.split(
      renderToStaticMarkup(<ItemRecipeTree dataset={real} item={real.items.find((i) => i.id === id)!} compact />)
    ).length - 1;

  it('shows the full recipe wherever an item appears', () => {
    const html = render({});
    for (const id of [...lc.itemPool, ...lc.antiquePool]) expect(count(html, id), id).toBeGreaterThan(0);
    // Target pool, offered slots, discount selection, action card and odds card.
    expect(count(html, 'item_dc_apex')).toBeGreaterThanOrEqual(5);
    // Limited-time selection and its action card.
    expect(count(html, 'item_force_staff')).toBeGreaterThanOrEqual(2);
    for (const [base, up] of Object.entries(lc.limitedTimeUpgrades)) {
      expect(count(html, base), base).toBeGreaterThan(0);
      expect(count(html, up), up).toBeGreaterThan(0);
    }
  });

  it('nests only span, img and svg content inside buttons', () => {
    for (const [, inner] of render({}).matchAll(/<button[^>]*>(.*?)<\/button>/gs)) {
      expect(inner).not.toMatch(/<(div|p|ul|li|button|select|input)\b/);
    }
  });

  it('labels estimates and judgment and drops the claim of exact odds', () => {
    const html = render({});
    expect(html).toContain('Estimate:');
    expect(html).toContain('Judgment:');
    expect(html).not.toMatch(/exact (roll|shop)/i);
  });
});
