import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MidwayDataset, RunContext } from '../../types/midway';
import { evaluateShopSituation, type ShopSituationInput } from '../shopAdvisor';

const data: MidwayDataset = JSON.parse(readFileSync('public/data/midway-data.json', 'utf8'));
const hero = { ...data.heroes[0], itemPool: ['target', 'other'], antiquePool: [], limitedTimeUpgrades: {} };
const item = (id: string, cost: number, components: string[] = []) => ({
  ...data.items[0], id, name: id, cost, components, recipes: [], isAntique: false, excludeInCraftables: false,
});
const dataset = {
  ...data, heroes: [hero], shopConfig: { ...data.shopConfig, maxRegularItems: 1 },
  items: [item('target', 2000, ['part', 'part']), item('part', 500), item('other', 1000)],
};

function shop(gold: number, input: Partial<ShopSituationInput> = {}, context: Partial<RunContext> = {}) {
  return evaluateShopSituation(dataset, {
    heroInternalName: hero.internalName, round: 7, lives: 3, maxLives: 3, difficulty: 0,
    gold, rerollsUsedThisRound: 0, hasEldritchCurse: false, ...context,
  }, {
    targetItemIds: ['target'], ownedComponentIds: [], offeredSlotItemIds: [], discountedItemId: null,
    ltoType: 'none', ltoCost: 0, ltoItemId: null, scrollWorthBuying: false, ...input,
  });
}

describe('shop alternatives', () => {
  it('uses current inventory for a roll and charges the actual part price in the alternative', () => {
    const report = shop(2525, { discountedItemId: 'part' });
    const odds = report.targetOdds[0];
    expect(odds.chanceOnRerollPct).toBe(50);
    expect(odds.evidence.some(e => e.text.includes('250g above its price'))).toBe(true);
    expect(shop(2000).targetOdds[0].evidence.some(e => e.text.includes('break-even'))).toBe(false);
    // Full price leaves 1900g after the roll. Target weight 12 × 0.2 against 1.
    expect(odds.chanceOnRerollWithBaitPct).toBe(70.6);
    // Discount leaves exactly 2000g. Target weight 12 against 1.
    const part = report.actions.find((a) => a.id === 'buy-comp-part')!;
    expect(part.tradeoff).toContain('Spend 400g, 2125g left');
    expect(part.evidence.some((e) => e.text.includes('92.3%'))).toBe(true);
    expect(shop(124).targetOdds[0].chanceOnRerollPct).toBeNull();
  });

  it('pins below the discount threshold and compares a purchase with a life at the threshold', () => {
    const input = { discountedItemId: 'target' };
    expect(shop(1599, input).actions.find((a) => a.verdict === 'PIN')?.tradeoff).toContain('Save 1g');
    const { actions } = shop(1600, input, { lives: 1 });
    expect(actions[0].id).toBe('buy-life');
    expect(actions[0].tradeoff).toContain('500g short');
    expect(actions.find((a) => a.id === 'buy-target-target')?.tradeoff).toContain('500g short');
  });

  it('reserves life and target costs on late rolls and avoids rolling for a visible target', () => {
    const late = { round: 12, lives: 1 };
    const rolls = (gold: number, offeredSlotItemIds: string[] = []) =>
      shop(gold, { offeredSlotItemIds }, late).actions.some((a) => a.verdict === 'REROLL');
    expect(rolls(2699)).toBe(false);
    expect(rolls(2700)).toBe(true);
    expect(rolls(2700, ['target'])).toBe(false);
    expect(shop(2699, {}, late).actions.find((a) => a.id === 'hold-reroll')?.detail).toContain('Save 1g');
  });
});
