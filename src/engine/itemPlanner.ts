import { itemEvidence } from './inventoryRanks';
import type { HeroEntry, MidwayDataset, RunContext, ShopItemEntry } from '../types/midway';
import type { ShopSessionState } from '../App';
import type { FinishedRun } from './runHistory';
import { buildCost, type BuildCost } from './buildCost';
import { buildHistory } from './buildHistory';
import { getLifePrice, shouldPrioritizeLife } from './shopAdvisor';

export interface PlannerInput {
  data: MidwayDataset;
  hero: HeroEntry;
  ctx: RunContext;
  shop: ShopSessionState;
  targets: string[];
  runs: FinishedRun[];
  incomePct: number;
  reserveLife?: boolean;
  fill?: boolean;
}

interface Purchase extends BuildCost {
  item: ShopItemEntry;
  source: 'limited' | 'discount' | 'offered' | 'conditional' | 'recipe';
}

function orders(items: ShopItemEntry[]): ShopItemEntry[][] {
  if (!items.length) return [[]];
  return items.flatMap(item => orders(items.filter(i => i !== item)).map(rest => [item, ...rest]));
}

export function planBuild({ data, hero, ctx, shop, targets, runs, incomePct, reserveLife, fill = true }: PlannerInput) {
  const lifePrice = getLifePrice(data.shopConfig, ctx.difficulty);
  const reserve = (reserveLife ?? shouldPrioritizeLife(ctx, lifePrice)) ? lifePrice : 0;
  const rounds = data.rounds.filter(r => r.round >= ctx.round);
  const history = buildHistory(runs, ctx, data.meta.patchLabel, data.items);
  const pool = new Set([...hero.itemPool, ...hero.antiquePool]);
  const owned = shop.ownedComponents;
  const items = data.items.filter(i => pool.has(i.id) && !i.eventOnly && i.cost > 0);
  const candidates = items.filter(i => !owned.includes(i.id));
  const held=owned.slice();
  const outstanding=targets.filter(id=>{
    const index=held.indexOf(id);
    if(index<0) return true;
    held.splice(index,1);
    return false;
  });
  const tracked=[...new Set(outstanding)].flatMap(id=>data.items.filter(i=>i.id===id && i.cost>0));
  const offers = shop.offeredSlots.filter(Boolean).slice(0, data.shopConfig.maxRegularItems);
  const share = Number.isFinite(incomePct) ? Math.min(100, Math.max(0, incomePct)) : 0;
  const cache = new Map<string, BuildCost>();
  function quote(item: ShopItemEntry, parts: string[]): BuildCost {
    const key = JSON.stringify([item.id, parts]);
    if (!cache.has(key)) cache.set(key, buildCost(data, item, parts));
    return cache.get(key)!;
  }
  function offer(item: ShopItemEntry, round: MidwayDataset['rounds'][number]): Purchase | null {
    if (!round.hasShopkeeper) return null;
    const now = round.round === ctx.round;
    const limited = now && shop.ltoType === 'item' && shop.ltoItemId === item.id;
    const listed = now && offers.includes(item.id);
    const regular = (listed || (pool.has(item.id) && !item.eventOnly)) && (!now || !offers.length || listed) &&
      item.cost >= round.shopMinItemCost && item.cost <= round.shopMaxItemCost;
    if (!regular && !limited) return null;
    const discount = listed && shop.discountedId === item.id;
    const price = discount ? Math.round(item.cost * (1 - data.shopConfig.priceDiscountPct / 100)) : item.cost;
    const special = shop.ltoCost > 0 ? shop.ltoCost : Math.round(item.cost * (1 - data.shopConfig.limitedTimeDiscountPct / 100));
    const useLimited = limited && (!regular || special <= price || !listed);
    return {
      item, route: 'buy', cost: useLimited ? special : price, used: [], missing: [item.id],
      fees: 0, inferred: false, requiresScroll: false,
      source: useLimited ? 'limited' : discount ? 'discount' : listed ? 'offered' : 'conditional',
    };
  }
  function purchase(item: ShopItemEntry, parts: string[], round: MidwayDataset['rounds'][number]): Purchase | null {
    const direct = offer(item, round);
    const recipe = quote(item, parts);
    // A known shop can't supply unobserved parts. Future recipe routes are conditional.
    if (recipe.route !== 'craft' || !round.hasShopkeeper || item.cost > round.shopMaxItemCost ||
        item.cost < round.shopMinItemCost || (direct && direct.cost <= recipe.cost) ||
        (round.round === ctx.round && offers.length && (recipe.missing.length || recipe.requiresScroll))) return direct;
    return { ...recipe, item, source: 'recipe' };
  }
  const price = (item: ShopItemEntry) => {
    const current = rounds[0] && offer(item, rounds[0]);
    return Math.min(quote(item, owned).cost, current?.cost ?? Infinity);
  };
  const canBuyNow = (item: ShopItemEntry) => {
    const step = rounds[0] && purchase(item, owned, rounds[0]);
    return !!step && step.source !== 'conditional' && (step.source !== 'recipe' ||
      (!step.requiresScroll && !step.missing.length)) && step.cost + reserve <= ctx.gold;
  };
  const evidence = itemEvidence(data, hero);
  // Keep confirmed purchases in the active four-goal window even for six-slot builds.
  if (tracked.length>4) tracked.sort((a,b)=>Number(canBuyNow(b))-Number(canBuyNow(a)) ||
    Number(pool.has(b.id))-Number(pool.has(a.id)) ||
    (evidence.get(a.id)?.rank ?? Infinity)-(evidence.get(b.id)?.rank ?? Infinity));
  const extras = candidates.filter(i => !targets.includes(i.id) && i.id !== 'item_aghanims_shard');
  const signal = (item: ShopItemEntry) => {
    const row = history.get(item.id);
    const relevant = (id: string) => extras.some(i => i.id === id && i.isAntique === item.isAntique);
    return row ? row.beats.filter(relevant).length - row.losesTo.filter(relevant).length : 0;
  };
  function select(personal: boolean) {
    const goals = tracked.slice(0, 4);
    if (!fill) return goals;
    const sorted = extras.slice().sort((a, b) => (personal ? signal(b) - signal(a) : 0) ||
      (personal ? Number(canBuyNow(b)) - Number(canBuyNow(a)) : 0) ||
      (personal ? (evidence.get(a.id)?.rank ?? Infinity) - (evidence.get(b.id)?.rank ?? Infinity) : 0) ||
      price(a) - price(b) || a.id.localeCompare(b.id));
    const antique = sorted.find(i => i.isAntique);
    if (antique && !goals.some(i => i.isAntique) && goals.length < 4) goals.push(antique);
    return goals.concat(sorted.filter(i => !i.isAntique).slice(0, 4 - goals.length));
  }

  function simulate(order: ShopItemEntry[], strict = false, component?: Purchase) {
    const parts = owned.slice();
    const pending = order.slice();
    let gold = ctx.gold;
    let spent = 0;
    let timing = 0;
    const ledger = rounds.map(round => {
      const opening = gold;
      const purchases: Purchase[] = [];
      if (round.hasShopkeeper) {
        if (component && round.round === ctx.round) {
          purchases.push(component);
          parts.push(component.item.id);
          gold -= component.cost;
          spent += component.cost;
        }
        for (const item of pending.slice()) {
          const step = purchase(item, parts, round);
          if (!step || step.cost + reserve > gold) {
            if (strict) break;
            continue;
          }
          purchases.push(step);
          gold -= step.cost;
          spent += step.cost;
          timing += round.round;
          for (const id of step.used) parts.splice(parts.indexOf(id), 1);
          pending.splice(pending.indexOf(item), 1);
        }
      }
      const closing = gold;
      const income = round === rounds.at(-1) ? 0 : Math.floor(round.perPlayerGoldPool * share / 100);
      gold += income;
      return { round, opening, purchases, closing, income };
    });
    const completed = order.length - pending.length;
    const trackedDone = order.filter(i => targets.includes(i.id) && !pending.includes(i)).length;
    const observed = order.filter(i => !pending.includes(i)).map(i => evidence.get(i.id)?.interval.low ?? 0);
    const support = observed.reduce((total, value) => total + value, 0);
    return { ledger, spent, completed, trackedDone, support, timing, gold, pending, order, component };
  }

  const goals = select(true);
  // Compare holding out for the next goal with taking other affordable items.
  // A known part may be worth buying early, but only credit it if the ledger
  // consumes it and beats the route without an advance purchase.
  function scenarios(selection: ShopItemEntry[]) {
    const parts = data.items.flatMap(item => {
      if (!rounds[0] || selection.includes(item) ||
          !(offers.includes(item.id) || (shop.ltoType === 'item' && shop.ltoItemId === item.id))) return [];
      const step = offer(item, rounds[0]);
      if (!step || step.cost + reserve > ctx.gold) return [];
      return selection.some(goal => quote(goal, [...owned, item.id]).cost < quote(goal, owned).cost) ? [step] : [];
    });
    return orders(selection).flatMap(order => [undefined, ...parts].flatMap(part =>
      [simulate(order, false, part), simulate(order, true, part)]));
  }
  const plans = scenarios(goals);
  const compare = (a: ReturnType<typeof simulate>, b: ReturnType<typeof simulate>) =>
    b.trackedDone - a.trackedDone || b.completed - a.completed || b.support - a.support || a.timing - b.timing || a.spent - b.spent;
  const best = plans.sort(compare)[0];
  const buyNow = !best.ledger[0]?.purchases.length
    ? plans.find(plan => plan.ledger[0]?.purchases.some(p => ['limited', 'offered', 'discount'].includes(p.source)))
    : undefined;
  const budget = select(false);
  const different = budget.some(i => !goals.includes(i));
  // Keep tracked goals intact when comparing an alternate suggestion.
  const replace = !different && goals.slice().reverse().find(i => !targets.includes(i.id));
  const swap = replace && extras.filter(i => !goals.includes(i) && i.isAntique === replace.isAntique)
    .sort((a, b) => price(a) - price(b))[0];
  if (swap) budget[budget.indexOf(replace)] = swap;
  const alternative = different || swap ? scenarios(budget).sort(compare)[0] :
    simulate(goals.slice().sort((a, b) => price(b) - price(a)), true);
  // Find the minimum whole-percent collection rate sustaining this exact ledger.
  function sustainable(percent: number) {
    let balance = ctx.gold;
    for (const row of best.ledger) {
      balance -= row.opening - row.closing;
      if (row.purchases.length && balance < reserve) return false;
      balance += Math.floor(row.round.perPlayerGoldPool * percent / 100);
    }
    return true;
  }
  let low = 0, high = 100;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (sustainable(middle)) high = middle;
    else low = middle + 1;
  }
  const baseline = plans.find(p => !p.component)!;
  const details = goals.map(item => ({
    item, estimate: quote(item, owned), current: rounds[0] ? purchase(item, owned, rounds[0]) : null,
    publicRecord: evidence.get(item.id), availableNow: canBuyNow(item), signal: signal(item), record: history.get(item.id),
  }));
  return { best, buyNow, baseline, alternative, different, swap, minimumShare: low, details, items, reserve, lifePrice, tested: plans.length,
    overflow: tracked.slice(4), history };
}
