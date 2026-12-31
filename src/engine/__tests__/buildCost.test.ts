import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MidwayDataset, ShopItemEntry } from '../../types/midway';
import { buildCost } from '../buildCost';

const data: MidwayDataset = JSON.parse(readFileSync('public/data/midway-data.json', 'utf8'));
const item = (id: string, cost: number, components: string[] = []): ShopItemEntry => ({
  ...data.items[0], id, name: id, cost, components, recipes: [], recipeDisabled: false, excludeInCraftables: false,
});
const recipe = (recipeCost: number, ...components: string[]) => ({ recipeId: 'scroll', recipeCost, components });
const gem = item('gem', 100);
const pair = item('pair', 230, ['gem', 'gem']);
const target = item('target', 500);
const dataset = (...items: ShopItemEntry[]) => ({ ...data, items: [gem, pair, ...items] });

describe('buildCost', () => {
  it('adds nested fees and consumes each copy once without changing inventory', () => {
    const owned = ['gem', 'gem', 'unrelated'];
    const upgrade = { ...pair, excludeInCraftables: true };
    const result = buildCost(dataset(upgrade), { ...target, recipes: [recipe(20, 'pair', 'gem')] }, owned);
    expect(result).toEqual({
      route: 'craft', cost: 150, fees: 50, inferred: true, requiresScroll: true,
      used: ['gem', 'gem'], missing: ['gem'],
    });
    expect(owned).toEqual(['gem', 'gem', 'unrelated']);
  });

  it('reserves the gem for the sibling with the larger saving', () => {
    const cheap = { ...item('cheap', 20), recipes: [recipe(0, 'gem')] };
    const expensive = { ...item('expensive', 150), recipes: [recipe(5, 'gem')] };
    const result = buildCost(dataset(cheap, expensive), {
      ...target, recipes: [recipe(40, 'gem'), recipe(0, 'cheap', 'expensive')],
    }, ['gem']);
    expect(result).toMatchObject({ cost: 25, fees: 5, used: ['gem'], missing: ['cheap'] });
  });

  it('uses a finished item directly and preserves surplus copies', () => {
    expect(buildCost(dataset(), pair, ['pair', 'pair', 'gem'])).toEqual({
      route: 'owned', cost: 0, fees: 0, used: ['pair'], missing: [], inferred: false, requiresScroll: false,
    });
  });

  it('breaks list price ties in favor of crafting only with held parts', () => {
    expect(buildCost(dataset(), pair, []).route).toBe('buy');
    expect(buildCost(dataset(), { ...target, recipes: [recipe(500, 'gem')] }, ['gem']))
      .toMatchObject({ route: 'craft', cost: 500, used: ['gem'] });
  });

  it.each([
    { ...target, recipeDisabled: true, components: ['gem'] },
    { ...target, recipes: [recipe(0, 'unknown', 'gem')] },
    { ...target, recipes: [recipe(0, 'target', 'gem')] },
    { ...target, recipes: [recipe(501, 'gem')] },
  ])('falls back to list price for invalid or expensive recipes %#', (entry) => {
    expect(buildCost(dataset(), entry, ['gem'])).toEqual({
      route: 'buy', cost: 500, fees: 0, used: [], missing: ['target'], inferred: false, requiresScroll: false,
    });
  });
});
