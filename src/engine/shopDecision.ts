import { itemEvidence, rate } from './inventoryRanks';
import type { PlannerInput, planBuild } from './itemPlanner';
import { buildCost } from './buildCost';
import { getItemDisplayName as name } from './itemRecipes';
import { compareChoices } from './runHistory';
import { winInterval } from './draftStats';
import { computeSingleItemWeight, getNextRerollCost, getRoundConfig, hasAnyComponent, shopHitChancePct } from './shopAdvisor';

export function shopDecision({data, hero, ctx, shop, runs, targets}: Omit<PlannerInput,'incomePct'>, plan: ReturnType<typeof planBuild>) {
  const cfg = data.shopConfig;
  const round = getRoundConfig(data, ctx.round);
  if (!round.hasShopkeeper) return null;
  const wallet = ctx.gold - plan.reserve;
  const roll = getNextRerollCost(cfg, round, ctx.rerollsUsedThisRound);
  const remaining = wallet - roll;
  const owned = new Set(shop.ownedComponents);
  const eligible = (cost: number) => cost >= round.shopMinItemCost && cost <= round.shopMaxItemCost;
  const limited = shop.ltoType === 'item' ? shop.ltoItemId : '';
  const listed = shop.offeredSlots.slice(0, cfg.maxRegularItems);
  const evidence = itemEvidence(data, hero);
  const sample = data.inventories?.heroes[hero.internalName];
  const goals = [...plan.details.map(d => d.item), ...plan.overflow];
  const first = plan.best.ledger[0]?.purchases[0];
  const offers = data.items.filter(i => i.id === limited || (listed.includes(i.id) && eligible(i.cost))).map(item => {
    const regular = listed.includes(item.id) && eligible(item.cost)
      ? Math.round(item.cost * (1 - (item.id === shop.discountedId ? cfg.priceDiscountPct : 0) / 100)) : Infinity;
    const special = limited === item.id ? shop.ltoCost || Math.round(item.cost * (1 - cfg.limitedTimeDiscountPct / 100)) : Infinity;
    const cost = Math.min(regular, special);
    const gains = plan.details.map(({item: goal, estimate}) => ({
      goal, credit: estimate.cost - buildCost(data, goal, [...shop.ownedComponents, item.id]).cost,
    })).sort((a,b) => b.credit - a.credit);
    const gain = gains[0];
    const fit = goals.includes(item) ? 'Build goal' : gain?.credit > 0
      ? name(gain.goal) + ' costs ' + gain.credit + 'g less to finish' : 'No remaining build cost reduction';
    // Report the most frequently observed held pair, selected without looking at wins.
    const pair = [...owned].flatMap(id => {
      const record = sample?.pairs?.[[item.id,id].sort().join('|')];
      return record?.games ? [{ id, ...record }] : [];
    }).sort((a,b) => b.games-a.games || a.id.localeCompare(b.id))[0];
    return { id: item.id, item, name: 'Buy ' + name(item), cost, fit, regular, pair, evidence:evidence.get(item.id),
      net: (gain?.credit ?? 0) - cost };
  });
  offers.sort((a,b) => (a.evidence?.rank ?? Infinity) - (b.evidence?.rank ?? Infinity) || a.cost - b.cost);
  const pool = new Set([...hero.itemPool,...hero.antiquePool]);
  const weights = data.items.filter(i => pool.has(i.id) && eligible(i.cost) && !i.eventOnly).map(item => ({
    item, weight: computeSingleItemWeight(item, cfg, {gold: ctx.gold - roll, isReroll: true,
      hasBait: hasAnyComponent(item, owned), skippedAffordable: offers.some(o => o.id === item.id && o.regular <= ctx.gold)}),
    hit: goals.includes(item) && item.cost <= remaining && !offers.some(o => o.id === item.id),
  }));
  // Until a hit, no target has been removed, so their weights add exactly.
  const hits = weights.filter(w => w.hit);
  const chance = shopHitChancePct(hits.reduce((n,w) => n+w.weight,0),
    weights.filter(w => !w.hit).map(w => w.weight), cfg.maxRegularItems);
  const bestAffordable = offers.find(o => o.evidence && o.cost <= wallet && !owned.has(o.id));
  const benchmark = bestAffordable?.evidence;
  // Hold the benchmark fixed before the draw. Only new, unowned items count.
  const higher = weights.filter(({item}) => benchmark && !owned.has(item.id) &&
    !offers.some(o => o.id === item.id) && item.cost <= remaining &&
    (evidence.get(item.id)?.rank ?? Infinity) < benchmark.rank);
  const higherChance = benchmark ? shopHitChancePct(higher.reduce((sum,w)=>sum+w.weight,0),
    weights.filter(w=>!higher.includes(w)).map(w=>w.weight), cfg.maxRegularItems) : null;
  const save = {id:'save', name:'Save', cost:0};
  const reroll = {id:'roll', name:'Reroll', cost:roll};
  const choices = [save, ...offers.filter(o => o.cost <= wallet), ...(remaining >= 0 ? [reroll] : [])];
  // A discount or a different affordable set changes the decision. Ignore slot order.
  const shopKey = JSON.stringify([roll, offers.map(o=>[o.id,o.cost,o.regular]).sort(),
    choices.map(c=>c.id).sort()]);
  const records = compareChoices(runs, ctx, data.meta.patchLabel, 'Shop action', choices, shopKey);
  const ranked = records.flatMap(row => {
    const bounds = winInterval(row.wins, row.games);
    return bounds ? [{...row, ...bounds}] : [];
  }).sort((a,b) => b.low-a.low);
  const leader = ranked.length === choices.length && ranked.length > 1 &&
    ranked.slice(1).every(r => ranked[0].low > r.high) ? ranked[0] : null;
  // A sequence of purchases in one shop is affordable as a set. Put the strongest
  // observed item first without changing what the ledger can finish.
  const buys = plan.best.ledger[0]?.purchases.filter(p => p.route === 'buy' && p.source !== 'conditional') ?? [];
  const confirmed = offers.filter(o => o.cost <= wallet && buys.some(p=>p.item.id===o.id && p.cost===o.cost));
  const buy = confirmed.find(o=>targets.includes(o.id)) ?? confirmed[0];
  const complete = offers.filter(o => Number.isFinite(o.regular)).length >= cfg.maxRegularItems;
  const lastShop = !data.rounds.some(r => r.hasShopkeeper && r.round > ctx.round);
  const ready = first?.route === 'craft' && !first.requiresScroll && !first.missing.length;
  const rollPreferred = !ready && complete && chance > 0 && (chance > 50 || lastShop);
  const favorite = complete ? choices.find(c => c.id === leader?.id) : undefined;
  const pick = favorite ?? buy ?? (rollPreferred ? reroll : save);
  const reason = favorite ? 'Your matched win record favors this choice.' :
    buy ? buy.fit + '. ' + (buy.evidence
      ? 'Rank #' + buy.evidence.rank + ' for ' + hero.name + ' · ' + buy.evidence.wins + '/' + buy.evidence.games + ' wins (' + rate(buy.evidence) + ') when held at the end.'
      : 'This purchase fits the projected build.') :
    ready ? 'Keep the recipe budget for ' + name(first.item) + '. You already hold its parts.' :
    wallet < 0 ? 'Keep gold for the life reserve.' :
    !complete ? 'Enter the remaining offers before spending gold on a reroll.' :
    rollPreferred ? (lastShop ? 'Last shop with a chance to buy a missing goal.' : 'An affordable new goal is more likely than a miss.') :
    chance === 0 ? 'No new build goal fits the budget after a reroll.' : 'A miss is at least as likely as an affordable new goal.';
  return {pick, reason, choices, records, shopKey, bestAffordable, higherChance, offers, chance, hits, roll, remaining, favorite, complete};
}
