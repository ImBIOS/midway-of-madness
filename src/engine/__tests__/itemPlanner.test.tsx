import { shopDecision } from '../shopDecision';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ItemBuildPlanner } from '../../components/ItemBuildPlanner';
import type { MidwayDataset, ShopItemEntry } from '../../types/midway';
import { planBuild, type PlannerInput } from '../itemPlanner';

const data: MidwayDataset = JSON.parse(readFileSync('public/data/midway-data.json', 'utf8'));
const hero = data.heroes.find(h => h.slug === 'legion_commander')!;
const input: PlannerInput = {
  hero, data, incomePct: 100, targets: ['item_bfury'], runs: [], fill: false,
  ctx: { round: 7, lives: 3, maxLives: 3, gold: 3900, heroInternalName: hero.internalName,
    hasEldritchCurse: false, difficulty: 0, rerollsUsedThisRound: 0 },
  shop: { offeredSlots: [], ownedComponents: [], ltoType: 'none', ltoItemId: '', ltoCost: 0,
    scrollWorthBuying: false, discountedId: null },
};
const sword = 'item_broadsword';
const fury = 'item_bfury';

describe('item build roadmap', () => {
  it('charges duplicate parts only once across competing recipes', () => {
    const shop = { ...input.shop, ownedComponents: [sword, sword] };
    const { best } = planBuild({ ...input, targets: [fury, 'item_harpoon'], shop });
    const steps = best.ledger.flatMap(r => r.purchases);
    expect(steps.flatMap(p => p.used)).toEqual([sword, sword]);
    expect(best.spent).toBe(3900 + 4700 - 2000);
    expect(shop.ownedComponents).toEqual([sword, sword]);
    expect(planBuild({ ...input, shop: { ...shop, ownedComponents: [fury] } }).details).toHaveLength(0);
  });

  it('uses shop caps, never carries an expired deal and credits income after spending', () => {
    const shop = { ...input.shop, offeredSlots: [fury], discountedId: fury };
    const ctx = { ...input.ctx, round: 3, gold: 3120 };
    const { best } = planBuild({ ...input, ctx, shop, incomePct: 50 });
    expect(best.ledger[0]).toMatchObject({ purchases: [], opening: 3120, closing: 3120, income: 750 });
    expect(best.ledger[1]).toMatchObject({ purchases: [], opening: 3870 });
    expect(best.ledger[2].purchases[0]).toMatchObject({ cost: 3900, source: 'conditional' });
    expect(planBuild({ ...input, shop }).best.ledger[0].purchases[0]).toMatchObject({ cost: 3120, source: 'discount' });
    expect(planBuild({ ...input, shop: { ...shop, offeredSlots: ['item_butterfly'] } }).best.ledger[0].purchases).toEqual([]);
  });

  it('calculates the exact constant income threshold for the displayed schedule', () => {
    const ctx = { ...input.ctx, round: 1, gold: 800 };
    const result = planBuild({ ...input, ctx });
    expect(result.minimumShare).toBe(58);
    expect(planBuild({ ...input, ctx, incomePct: 57 }).best.ledger[4].purchases).toHaveLength(0);
    expect(planBuild({ ...input, ctx, incomePct: 58 }).best.ledger[4].purchases).toHaveLength(1);
  });

  it('protects one life and handles a limited offer at the exact affordability boundary', () => {
    const shop = { ...input.shop, ltoType: 'item' as const, ltoItemId: fury, ltoCost: 2100 };
    const ctx = { ...input.ctx, round: 13, lives: 1, gold: 2099 + data.shopConfig.lifeBasePrice };
    expect(planBuild({ ...input, ctx, shop }).best.completed).toBe(0);
    const plan = planBuild({ ...input, ctx: { ...ctx, gold: ctx.gold + 1 }, shop });
    expect(plan.best.ledger[0].purchases[0]).toMatchObject({ cost: 2100, source: 'limited' });
    expect(plan.best.ledger[0].closing).toBe(plan.reserve);
    expect(planBuild({ ...input, ctx: { ...ctx, round: 14 }, shop, reserveLife: false }).best.completed).toBe(0);
  });

  it('takes a discounted part ahead only when it improves the forecast', () => {
    const shop = { ...input.shop, offeredSlots: [sword], discountedId: sword };
    const { best, baseline } = planBuild({ ...input, shop });
    expect(best.component?.cost).toBe(800);
    expect(best.spent).toBe(baseline.spent - 200);
    expect(best.ledger[1].purchases[0].used).toEqual([sword]);
    expect(planBuild({ ...input, shop: { ...shop, discountedId: null } }).best.component).toBeUndefined();
  });

  it('can wait for a tracked goal instead of using its budget on a cheaper suggestion', () => {
    const ctx = { ...input.ctx, round: 12, gold: 3800 };
    const plan = planBuild({ ...input, ctx, fill: true, incomePct: 10 });
    expect(plan.best.ledger[0].purchases).toHaveLength(0);
    expect(plan.best.ledger[1].purchases[0].item.id).toBe(fury);
  });

  it('changes suggestions only with separated paired outcomes and keeps the price comparison', () => {
    const item = (id: string, cost: number): ShopItemEntry => ({
      ...data.items[0], id, name: id, cost, recipes: [], components: [], isAntique: false, eventOnly: false,
    });
    const items = ['a', 'b', 'c', 'd'].map((id,i) => item(id, 1000 + 100 * i));
    const heroPool = { ...hero, itemPool: items.map(i => i.id), antiquePool: [] };
    const setup = { ...input, data: { ...data, items }, hero: heroPool, targets: ['b', 'c'], fill: true };
    // Include a fifth option so the win evidence changes membership.
    items.push(item('e', 2000));
    heroPool.itemPool.push('e');
    const runs = Array.from({ length: 20 }, (_,i) => ({
      hero: hero.internalName, difficulty: 0, patch: data.meta.patchLabel, started: i, ended: i+1,
      won: i % 2 === 0, lastRound: 14, decisions: [{ at: i, context: input.ctx, category: 'Item purchase',
        chosen: items[i % 2 ? 0 : 4], alternatives: [items[i % 2 ? 4 : 0]], inventory: [], offers: [] }],
    }));
    expect(planBuild({ ...setup, runs: runs.slice(0,2) }).different).toBe(false);
    const result = planBuild({ ...setup, runs });
    const repeated = planBuild({ ...setup, runs: [...runs, ...runs, ...runs.map((run,i) => ({
      ...run, patch: 'different patch', started: 100+i,
    }))] });
    expect(repeated.history.get('e')).toMatchObject({ wins: 10, games: 10, beats: ['a'] });
    expect(repeated.history.get('a')).toMatchObject({ wins: 0, games: 10, losesTo: ['e'] });
    expect(result.best.order.map(i => i.id)).toContain('e');
    expect(result.alternative.order.map(i => i.id)).not.toContain('e');
  });

  it('fills from actual affordable offers and keeps tracked goals ahead of suggestions', () => {
    const shop = { ...input.shop, offeredSlots: ['item_overwhelming_blink'] };
    const ctx = { ...input.ctx, gold: 6800 };
    const plan = planBuild({ ...input, ctx, shop, fill: true });
    expect(plan.details[0].item.id).toBe(fury);
    expect(plan.details.some(d => d.item.id === 'item_overwhelming_blink' && d.availableNow)).toBe(true);
    expect(plan.different).toBe(true);
    // Spending the entire wallet now delays two cheaper upgrades.
    expect(plan.best.ledger[0].purchases).toHaveLength(0);
    expect(plan.buyNow?.ledger[0].purchases[0].source).toBe('offered');
    expect(plan.best.timing).toBeLessThan(plan.buyNow!.timing);
    const wealthy = planBuild({ ...input, ctx: { ...ctx, gold: 9000 }, shop, fill: true });
    expect(wealthy.best.ledger[0].purchases[0].source).toBe('offered');
  });

  it('balances every hero and starting round with no imaginary shops or negative wallets', () => {
    for (const active of data.heroes) for (const round of data.rounds) {
      const ctx = { ...input.ctx, heroInternalName: active.internalName, round: round.round };
      const { best } = planBuild({ ...input, hero: active, ctx, fill: true, targets: [], incomePct: 75 });
      let wallet = ctx.gold;
      for (const row of best.ledger) {
        if (wallet !== row.opening || (!row.round.hasShopkeeper && row.purchases.length)) throw Error(active.name);
        wallet -= row.purchases.reduce((total, p) => total + p.cost, 0);
        if (wallet < 0 || row.closing !== wallet) throw Error(active.name);
        wallet += row.income;
      }
      expect(best.gold).toBe(wallet);
    }
  }, 15000);

  it('renders recursive ingredients, the order comparison and uncertainty', () => {
    const html = renderToStaticMarkup(<ItemBuildPlanner {...input} toggle={() => {}} update={() => {}} />);
    for (const line of ['Perseverance', 'Ring of Health', 'Broadsword', 'No matching personal outcomes',
      'Round-by-round forecast', 'Recommended order', 'Try ', 'at least']) expect(html).toContain(line);
    expect(html).not.toMatch(/undefined|NaN/);
  });
});

describe('single shop decision', () => {
  const offers = [fury, 'item_harpoon', 'item_butterfly'];
  const setup = {...input, shop: {...input.shop, offeredSlots:offers}};
  function decide(params: PlannerInput) {
    return shopDecision(params, planBuild(params));
  }
  it('buys a confirmed goal, respects reserves and never buys unseen inventory', () => {
    expect(decide(setup)?.pick.id).toBe(fury);
    expect(decide({...setup,reserveLife:true})?.pick.id).toBe('save');
    expect(decide(input)?.pick.id).toBe('save');
    expect(decide({...input,ctx:{...input.ctx, round:14}})).toBeNull();
  });
  it('uses post-roll affordability, draws without replacement and avoids discarding partial shops', () => {
    const params = {...input, ctx:{...input.ctx,gold:4500}, hero:{...hero, itemPool:[fury],antiquePool:[]},
      shop:{...input.shop,offeredSlots:['item_butterfly','item_harpoon','item_satanic']}};
    expect(decide(params)).toMatchObject({chance:100,pick:{id:'roll'}});
    expect(decide({...params,ctx:input.ctx})).toMatchObject({chance:0,pick:{id:'save'}});
    expect(decide({...params,shop:input.shop})?.pick.id).toBe('save');
  });
  it('requires all feasible alternatives and separated intervals for an outcome override', () => {
    const {choices,shopKey} = decide(setup)!;
    const runs = choices.flatMap((chosen,i) => Array.from({length:12},(_,j)=>({
      hero: hero.internalName, patch:data.meta.patchLabel, difficulty:0, started:100*i+j,ended:100*i+j+1,
      won:chosen.id==='save', lastRound:14, decisions:[{at:j,shopKey,category:'Shop action',context:input.ctx,
        chosen,alternatives:choices.filter(c=>c.id!==chosen.id),offers,inventory:[]}],
    })));
    expect(decide({...setup,runs:runs.slice(0,12)})?.favorite).toBeUndefined();
    expect(decide({...setup,runs})?.favorite?.id).toBe('save');
    expect(decide({...setup,runs,shop:{...setup.shop,discountedId:fury}})?.favorite).toBeUndefined();
    expect(decide({...setup,runs,shop:{...setup.shop,offeredSlots:[...offers].reverse()}})?.favorite?.id).toBe('save');
    expect(decide({...setup,runs,ctx:{...input.ctx,lives:2}})?.favorite).toBeUndefined();
  });
});

it('uses observed evidence when two current purchases fit, independent of slot order', () => {
  const a = 'item_butterfly';
  const counts = (wins: number) => ({ wins, games:20, durationSec:48000, highRank:{wins:0,games:0},longRuns:{wins,games:20} });
  const inventories = {generatedAt:'2027-01-01',matches:20,sample:{valveCommitSha:'abc',firstStart:1,lastStart:2,occupiedSlots:100,unmappedSlots:0},
    heroes:{[hero.internalName]:{...counts(18),items:{[a]:counts(18),[fury]:counts(10)},pairs:{}}}};
  const alternative = {...input,data:{...data,inventories},hero:{...hero,itemPool:[fury,a],antiquePool:[]},
    ctx:{...input.ctx,gold:9000},shop:{...input.shop,offeredSlots:[fury,'item_harpoon','item_satanic']}};
  expect(shopDecision(alternative,planBuild(alternative))!.higherChance).toBe(100);
  const low = {...alternative,ctx:input.ctx};
  expect(shopDecision(low,planBuild(low))!.higherChance).toBe(0);
  for (const offeredSlots of [[a,fury],[fury,a]]) {
    const params = {...input, data:{...data,inventories},targets:[fury,a],ctx:{...input.ctx,gold:9000},shop:{...input.shop,offeredSlots}};
    const result = shopDecision(params,planBuild(params))!;
    expect(result.pick.id).toBe(a);
    expect(result.higherChance).toBe(0);
    expect(result.offers[0].evidence?.wins).toBe(18);
    expect(result.favorite).toBeUndefined();
  }
});
