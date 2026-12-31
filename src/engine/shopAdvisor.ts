import type {
  DifficultyLevel,
  HeroEntry,
  MidwayDataset,
  RoundConfig,
  RunContext,
  ShopConfig,
  ShopItemEntry,
} from '../types/midway';
import { getItemDisplayName } from './itemRecipes';

export type ShopActionVerdict = 'BUY_NOW' | 'PIN' | 'DANGER_TRAP' | 'REROLL' | 'HOLD_GOLD' | 'CRAFT' | 'SKIP';

export type EvidenceBasis = 'config' | 'input' | 'calculated' | 'estimate';

export interface EvidenceLine {
  basis: EvidenceBasis;
  text: string;
}

export interface RecipeProgress {
  components: ShopItemEntry[];
  missing: ShopItemEntry[];
  ownedCount: number;
  missingGold: number;
  recipeCost: number;
  recipeCostInferred: boolean;
}

export interface ShopRecommendation {
  id: string;
  priority: number;
  verdict: ShopActionVerdict;
  title: string;
  detail: string;
  metricBadge: string;
  tradeoff?: string;
  evidence: EvidenceLine[];
  judgment: string;
  items: ShopItemEntry[];
}

export interface TargetItemOdds {
  item: ShopItemEntry;
  inHeroPool: boolean;
  eligibleThisRound: boolean;
  earliestRound: number;
  isAffordable: boolean;
  requiresShopRecipe: boolean;
  hasOwnedComponent: boolean;
  ownedComponentCount: number;
  totalComponents: number;
  weightWithoutBait: number;
  weightWithBait: number;
  weightOnReroll: number;
  weightIfSkippedAffordable: number;
  chanceNormalShopPct: number;
  chanceWithBaitPct: number;
  chanceOnRerollWithBaitPct: number;
  chanceOnRerollPct: number | null;
  bestBaitComponent: ShopItemEntry | null;
  recipeOptions: RecipeProgress[];
  closestRecipe: RecipeProgress | null;
  nextComponents: ShopItemEntry[];
  baitMultiplier: number;
  evidence: EvidenceLine[];
  verdict: 'BUY_BAIT' | 'ROLL_READY' | 'WAIT_ROUND' | 'WRONG_HERO' | 'CRAFT_NOW' | 'WAIT_RECIPE';
  advice: string;
}

export interface ShopSituationInput {
  targetItemIds: string[];
  ownedComponentIds: string[];
  offeredSlotItemIds: string[];
  discountedItemId: string | null;
  ltoType: 'none' | 'souvenir' | 'shard' | 'upgrader' | 'cleanser' | 'item';
  ltoItemId: string | null;
  ltoCost: number;
  scrollWorthBuying: boolean;
}

export interface ShopSituationReport {
  roundConfig: RoundConfig;
  nextRerollCost: number;
  lifePrice: number;
  affixOdds: {
    legendaryPct: number;
    rarePct: number;
    uncommonPct: number;
    commonPct: number;
  };
  ltoSlotProbabilities: {
    itemPct: number;
    shardPct: number;
    souvenirPct: number;
    upgraderPct: number;
    cleanserPct: number;
  };
  actions: ShopRecommendation[];
  targetOdds: TargetItemOdds[];
  heroLtoUpgrades: Array<{ baseItem: ShopItemEntry; upgradedItem: ShopItemEntry }>;
}

export function getRoundConfig(dataset: MidwayDataset, round: number): RoundConfig {
  const clamped = Math.max(0, Math.min(round, dataset.rounds.length - 1));
  return dataset.rounds[clamped] ?? dataset.rounds[1];
}

export function getNextRerollCost(
  shopConfig: ShopConfig,
  roundConfig: RoundConfig,
  rerollsUsedThisRound: number
): number {
  const n = Math.max(0, rerollsUsedThisRound);
  return roundConfig.rerollBaseCost + n * shopConfig.rerollEscalatingCost + n * n * shopConfig.rerollQuadraticCost;
}

export function getLifePrice(shopConfig: ShopConfig, difficulty: DifficultyLevel): number {
  return Math.min(
    shopConfig.lifeMaxPrice,
    shopConfig.lifeBasePrice + difficulty * shopConfig.lifePriceIncreasePerAscension
  );
}

export function shouldPrioritizeLife(ctx: RunContext, lifePrice: number): boolean {
  return ctx.lives < ctx.maxLives &&
    (ctx.lives <= 1 || (ctx.gold >= lifePrice && (ctx.round >= 8 || ctx.difficulty >= 2)));
}

export function getAffixOdds(shopConfig: ShopConfig, round: number) {
  const legendary = Math.min(
    0.25,
    shopConfig.baseLegendaryAffixChance + Math.max(0, round - 1) * shopConfig.escalatingLegendaryAffixChance
  );
  const rare = shopConfig.rareAffixChance;
  const uncommon = shopConfig.uncommonAffixChance;
  const common = Math.max(0, 1 - legendary - rare - uncommon);
  return {
    legendaryPct: Number((legendary * 100).toFixed(2)),
    rarePct: Number((rare * 100).toFixed(1)),
    uncommonPct: Number((uncommon * 100).toFixed(1)),
    commonPct: Number((common * 100).toFixed(1)),
  };
}

export function getEarliestShopRound(dataset: MidwayDataset, cost: number): number {
  for (const r of dataset.rounds) {
    if (r.round === 0) continue;
    if (r.hasShopkeeper && cost <= r.shopMaxItemCost && cost >= r.shopMinItemCost) {
      return r.round;
    }
  }
  return 7;
}

export function getBaitMultiplier(item: ShopItemEntry, cfg: ShopConfig): number {
  return item.isAntique
    ? 1 + (cfg.upgradeWeightMultiplier - 1) * cfg.antiqueUpgradeEffectiveness
    : cfg.upgradeWeightMultiplier;
}

export function getRecipeComponentIds(item: ShopItemEntry): string[][] {
  const lists = item.recipes.length > 0 ? item.recipes.map((r) => r.components) : [item.components];
  return lists.filter((l) => l.length > 0);
}

export function hasAnyComponent(item: ShopItemEntry, owned: Set<string>): boolean {
  return getRecipeComponentIds(item).some((ids) => ids.some((id) => owned.has(id)));
}

export function getRecipeProgress(
  item: ShopItemEntry,
  itemById: Map<string, ShopItemEntry>,
  ownedComponentIds: string[]
): RecipeProgress[] {
  return getRecipeComponentIds(item).map((ids, index) => {
    const available = [...ownedComponentIds];
    const components: ShopItemEntry[] = [];
    const missing: ShopItemEntry[] = [];
    for (const id of ids) {
      const part = itemById.get(id);
      if (!part) continue;
      components.push(part);
      const at = available.indexOf(id);
      if (at >= 0) available.splice(at, 1);
      else missing.push(part);
    }
    const partsGold = components.reduce((sum, c) => sum + c.cost, 0);
    const listed = item.recipes[index]?.recipeCost;
    return {
      components,
      missing,
      ownedCount: components.length - missing.length,
      missingGold: missing.reduce((sum, c) => sum + c.cost, 0),
      recipeCost: listed ?? Math.max(0, item.cost - partsGold),
      recipeCostInferred: listed === undefined,
    };
  });
}

export function computeSingleItemWeight(
  item: ShopItemEntry,
  cfg: ShopConfig,
  opts: { gold: number; hasBait: boolean; isReroll: boolean; skippedAffordable: boolean }
): number {
  let w = item.isAntique ? cfg.antiqueWeightMultiplier : 1.0;

  if (opts.hasBait) {
    w *= getBaitMultiplier(item, cfg);
  }

  if (item.cost > opts.gold) {
    w *= opts.isReroll ? cfg.notAffordableRerollWeightMultiplier : cfg.notAffordableWeightMultiplier;
  }

  if (opts.skippedAffordable) {
    w *= cfg.skippedAffordableWeightMultiplier;
  }

  return w;
}

/**
 * The arithmetic is complete, but Valve's draw code is not in the dataset, so the model is an assumption.
 */
export function shopHitChancePct(targetWeight: number, otherWeights: number[], slots: number): number {
  if (targetWeight <= 0) return 0;
  const counts = new Map<number, number>();
  for (const w of otherWeights) counts.set(w, (counts.get(w) ?? 0) + 1);

  const missChance = (totalWeight: number, slotsLeft: number): number => {
    if (slotsLeft === 0) return 1;
    let miss = 0;
    for (const [weight, count] of counts) {
      if (count === 0) continue;
      counts.set(weight, count - 1);
      miss += ((count * weight) / totalWeight) * missChance(totalWeight - weight, slotsLeft - 1);
      counts.set(weight, count);
    }
    return miss;
  };
  const totalWeight = otherWeights.reduce((sum, w) => sum + w, targetWeight);
  return Number(((1 - missChance(totalWeight, slots)) * 100).toFixed(1));
}

function formatWeight(weight: number): string {
  return String(Number(weight.toPrecision(3)));
}

function describeRecipeCost(recipe: RecipeProgress): string {
  if (recipe.recipeCost === 0) return 'No separate recipe cost is listed.';
  return `The recipe cost is ${recipe.recipeCost.toLocaleString()}g (${
    recipe.recipeCostInferred ? 'inferred as item price minus part prices' : 'listed in the Valve item file'
  }). The dataset does not say whether crafting charges it.`;
}

export function analyzeTargetItemOdds(
  dataset: MidwayDataset,
  hero: HeroEntry,
  ctx: RunContext,
  targetItemId: string,
  ownedComponentIds: string[]
): TargetItemOdds | null {
  const itemById = new Map(dataset.items.map((i) => [i.id, i]));
  const item = itemById.get(targetItemId);
  if (!item) return null;

  const cfg = dataset.shopConfig;
  const roundCfg = getRoundConfig(dataset, ctx.round);
  const poolIds = [...hero.itemPool, ...hero.antiquePool];
  const inHeroPool = poolIds.includes(item.id);
  const earliestRound = getEarliestShopRound(dataset, item.cost);
  const eligibleThisRound = roundCfg.hasShopkeeper && item.cost <= roundCfg.shopMaxItemCost && item.cost >= roundCfg.shopMinItemCost;
  const isAffordable = ctx.gold >= item.cost;

  const ownedSet = new Set(ownedComponentIds);
  const recipeOptions = getRecipeProgress(item, itemById, ownedComponentIds);
  const closestRecipe = recipeOptions.reduce<RecipeProgress | null>(
    (best, r) => (best === null || r.missingGold + r.recipeCost < best.missingGold + best.recipeCost ? r : best),
    null
  );
  const ownedComponentCount = closestRecipe?.ownedCount ?? 0;
  const totalComponents = closestRecipe?.components.length ?? 0;
  const hasOwnedComponent = recipeOptions.some((r) => r.ownedCount > 0);
  const allComponentsOwned = closestRecipe !== null && totalComponents > 0 && closestRecipe.missing.length === 0;
  const baitMultiplier = getBaitMultiplier(item, cfg);
  const requiresShopRecipe = item.excludeInCraftables;

  const eligiblePoolItems = poolIds
    .map((id) => itemById.get(id))
    .filter(
      (i): i is ShopItemEntry =>
        i !== undefined && i.cost <= roundCfg.shopMaxItemCost && i.cost >= roundCfg.shopMinItemCost
    );

  const mostOwned = Math.max(0, ...recipeOptions.map((r) => r.ownedCount));
  const nextComponents = allComponentsOwned
    ? []
    : [
        ...new Map(
          recipeOptions
            .filter((r) => r.ownedCount === mostOwned)
            .flatMap((r) => r.missing)
            .map((c) => [c.id, c])
        ).values(),
      ].sort((a, b) => a.cost - b.cost);
  const bestBaitComponent = nextComponents[0] ?? null;
  const targetPartIds = new Set(getRecipeComponentIds(item).flat());
  const withoutPart = new Set(ownedComponentIds.filter((id) => !targetPartIds.has(id)));
  const withPart = new Set(ownedSet);
  if (!hasOwnedComponent && bestBaitComponent) withPart.add(bestBaitComponent.id);

  const otherWeights = (gold: number, isReroll: boolean, inventory: Set<string>) =>
    eligiblePoolItems
      .filter((it) => it.id !== item.id)
      .map((it) =>
        computeSingleItemWeight(it, cfg, {
          gold,
          hasBait: hasAnyComponent(it, inventory),
          isReroll,
          skippedAffordable: false,
        })
      );
  const otherShopWeights = otherWeights(ctx.gold, false, withoutPart);
  const otherBaitWeights = otherWeights(ctx.gold, false, withPart);
  const otherBaitTotal = otherBaitWeights.reduce((sum, w) => sum + w, 0);
  const otherShopTotal = otherShopWeights.reduce((sum, w) => sum + w, 0);

  const canBait = totalComponents > 0;
  const nextRerollCost = getNextRerollCost(cfg, roundCfg, ctx.rerollsUsedThisRound);
  const goldAfterReroll = ctx.gold - nextRerollCost;
  const afterPartAndRoll = goldAfterReroll - (hasOwnedComponent ? 0 : bestBaitComponent?.cost ?? 0);
  const weightWithoutBait = computeSingleItemWeight(item, cfg, {
    gold: ctx.gold,
    hasBait: false,
    isReroll: false,
    skippedAffordable: false,
  });

  const weightWithBait = computeSingleItemWeight(item, cfg, {
    gold: ctx.gold,
    hasBait: canBait,
    isReroll: false,
    skippedAffordable: false,
  });

  const weightOnReroll = computeSingleItemWeight(item, cfg, {
    gold: goldAfterReroll,
    hasBait: hasOwnedComponent,
    isReroll: true,
    skippedAffordable: false,
  });

  const weightIfSkippedAffordable = computeSingleItemWeight(item, cfg, {
    gold: ctx.gold,
    hasBait: hasOwnedComponent,
    isReroll: false,
    skippedAffordable: true,
  });

  const slots = cfg.maxRegularItems;
  const poolSize = eligiblePoolItems.length;
  const canRoll = inHeroPool && eligibleThisRound;
  const chanceNormalShopPct = canRoll ? shopHitChancePct(weightWithoutBait, otherShopWeights, slots) : 0;
  const chanceWithBaitPct = canRoll ? shopHitChancePct(weightWithBait, otherBaitWeights, slots) : 0;
  const chanceOnRerollPct = canRoll && goldAfterReroll >= 0
    ? shopHitChancePct(weightOnReroll, otherWeights(goldAfterReroll, true, ownedSet), slots)
    : null;
  const chanceOnRerollWithBaitPct = canRoll && afterPartAndRoll >= 0
    ? shopHitChancePct(
        computeSingleItemWeight(item, cfg, {
          gold: afterPartAndRoll, hasBait: canBait, isReroll: true, skippedAffordable: false,
        }),
        otherWeights(afterPartAndRoll, true, withPart),
        slots
      )
    : 0;

  const multText = `${Number(baitMultiplier.toFixed(2))}x`;
  const capText = roundCfg.shopMaxItemCost.toLocaleString();

  let verdict: TargetItemOdds['verdict'];
  let advice: string;

  if (!inHeroPool) {
    verdict = 'WRONG_HERO';
    advice = `${getItemDisplayName(item)} is not in ${hero.name}'s listed shop or antique pool, so do not spend rerolls looking for it.`;
  } else if (allComponentsOwned && !requiresShopRecipe) {
    verdict = 'CRAFT_NOW';
    advice = `You marked all ${totalComponents} parts of one recipe as owned. Combine them into ${getItemDisplayName(item)}. ${describeRecipeCost(closestRecipe)}`;
  } else if (allComponentsOwned) {
    verdict = 'WAIT_RECIPE';
    advice = `You marked every part as owned, but ${getItemDisplayName(item)} is flagged ExcludeInCraftables, so look for its recipe in the shop. The config gives that recipe a ${cfg.excludedCraftableRecipeWeightMultiplier}x weight.`;
  } else if (!roundCfg.hasShopkeeper) {
    verdict = 'WAIT_ROUND';
    advice = `Round ${ctx.round} has no regular shop. ${ctx.round === 14 ? 'Use what you already own for the finale.' : 'Check again when a shop opens.'}`;
  } else if (!eligibleThisRound) {
    verdict = 'WAIT_ROUND';
    advice = `${getItemDisplayName(item)} costs ${item.cost.toLocaleString()}g and the Round ${ctx.round} shop cap is ${capText}g. The first shop round that allows it is Round ${earliestRound}.${
      hasOwnedComponent
        ? ' You already hold a part.'
        : bestBaitComponent
          ? ` Holding ${getItemDisplayName(bestBaitComponent)} (${bestBaitComponent.cost}g) by then would raise its weight.`
          : ''
    }`;
  } else if (!hasOwnedComponent && bestBaitComponent) {
    verdict = 'BUY_BAIT';
    advice = `${ctx.gold < bestBaitComponent.cost ? 'Save for' : 'Look for'} ${getItemDisplayName(bestBaitComponent)} (${bestBaitComponent.cost}g) first. It is the cheapest direct part, and at unchanged gold it changes the estimated chance per shop from ${chanceNormalShopPct}% to ${chanceWithBaitPct}%.`;
  } else if (!isAffordable) {
    verdict = 'ROLL_READY';
    advice = `You are ${(item.cost - ctx.gold).toLocaleString()}g short of the full price. Save first, or pin it if it appears. The config cuts the weight of items you cannot afford.`;
  } else {
    verdict = 'ROLL_READY';
    advice = `You can afford it now. If it appears, buy or pin it. Leaving an affordable item behind cuts its later weight to ${cfg.skippedAffordableWeightMultiplier}x.`;
  }

  const evidence: EvidenceLine[] = [
    {
      basis: 'input',
      text: `${hero.name}, Round ${ctx.round}, ${ctx.gold.toLocaleString()}g, ${canBait ? `${ownedComponentCount}/${totalComponents} parts owned for the ${recipeOptions.length > 1 ? `cheapest to finish of ${recipeOptions.length} recipes` : 'recipe'}` : 'no recipe listed'}.`,
    },
    {
      basis: 'config',
      text: `Price ${item.cost.toLocaleString()}g against a ${capText}g cap. Base weight ${item.isAntique ? `${cfg.antiqueWeightMultiplier} (antique)` : '1'}${canBait ? `, held part ${multText}` : ''}${isAffordable ? '' : `, unaffordable ${cfg.notAffordableWeightMultiplier}x in a new shop or ${cfg.notAffordableRerollWeightMultiplier}x on a reroll`}.`,
    },
  ];
  if (canRoll) {
    evidence.push({
      basis: 'calculated',
      text: `Weight ${formatWeight(weightWithoutBait)} of ${formatWeight(otherShopTotal + weightWithoutBait)} total without a part${canBait ? `, or ${formatWeight(weightWithBait)} of ${formatWeight(otherBaitTotal + weightWithBait)} with ${hasOwnedComponent ? 'your parts' : getItemDisplayName(bestBaitComponent!)}` : ''}. ${poolSize} pool items fit this round's cap.`,
    });
    evidence.push({
      basis: 'estimate',
      text: `${slots}-slot chance ${chanceNormalShopPct}%${canBait ? `, or ${chanceWithBaitPct}% with a part at the same gold` : ''}.`,
    });
    if (chanceOnRerollPct && goldAfterReroll >= item.cost && (verdict === 'BUY_BAIT' || verdict === 'ROLL_READY')) {
      const threshold = Math.ceil(nextRerollCost * 100 / chanceOnRerollPct);
      evidence.push({
        basis: 'estimate',
        text: `One-roll break-even: if only this item matters, finding it must be worth about ${threshold}g above its price to cover the fee (${nextRerollCost}g ÷ ${chanceOnRerollPct}%). Assumes a miss has no value and you give up no useful offer.`,
      });
    }
    if (verdict === 'BUY_BAIT' && bestBaitComponent && afterPartAndRoll >= 0) {
      evidence.push({
        basis: 'estimate',
        text: `If you buy ${getItemDisplayName(bestBaitComponent)} at list price (${bestBaitComponent.cost}g) and reroll (${nextRerollCost}g), the chance is ${chanceOnRerollWithBaitPct}%. You have ${afterPartAndRoll}g left${afterPartAndRoll < item.cost ? `, ${item.cost - afterPartAndRoll}g short of full price` : ''}.`,
      });
    }
  }
  if (!roundCfg.hasShopkeeper) {
    evidence.push({
      basis: 'config',
      text: `Round ${ctx.round} lists no regular shopkeeper, so the regular shop chance is zero.`,
    });
  }

  return {
    item,
    inHeroPool,
    eligibleThisRound,
    earliestRound,
    isAffordable,
    requiresShopRecipe,
    hasOwnedComponent,
    ownedComponentCount,
    totalComponents,
    weightWithoutBait: Number(weightWithoutBait.toFixed(3)),
    weightWithBait: Number(weightWithBait.toFixed(3)),
    weightOnReroll: Number(weightOnReroll.toFixed(3)),
    weightIfSkippedAffordable: Number(weightIfSkippedAffordable.toFixed(4)),
    chanceNormalShopPct,
    chanceWithBaitPct,
    chanceOnRerollWithBaitPct,
    chanceOnRerollPct,
    bestBaitComponent,
    recipeOptions,
    closestRecipe,
    nextComponents,
    baitMultiplier,
    evidence,
    verdict,
    advice,
  };
}

export function evaluateShopSituation(
  dataset: MidwayDataset,
  ctx: RunContext,
  input: ShopSituationInput
): ShopSituationReport {
  const hero = dataset.heroes.find((h) => h.internalName === ctx.heroInternalName) ?? dataset.heroes[0];
  const itemById = new Map(dataset.items.map((i) => [i.id, i]));
  const cfg = dataset.shopConfig;
  const roundConfig = getRoundConfig(dataset, ctx.round);
  const nextRerollCost = getNextRerollCost(cfg, roundConfig, ctx.rerollsUsedThisRound);
  const lifePrice = getLifePrice(cfg, ctx.difficulty);
  const affixOdds = getAffixOdds(cfg, ctx.round);

  const ltoTotal =
    Object.values(cfg.limitedTimeSlotWeights).reduce((acc, v) => acc + v, 0) || 100;
  const ltoSlotProbabilities = {
    itemPct: Number((((cfg.limitedTimeSlotWeights.Item ?? 63) / ltoTotal) * 100).toFixed(1)),
    shardPct: Number((((cfg.limitedTimeSlotWeights.Shard ?? 15) / ltoTotal) * 100).toFixed(1)),
    souvenirPct: Number((((cfg.limitedTimeSlotWeights.Souvenir ?? 13) / ltoTotal) * 100).toFixed(1)),
    upgraderPct: Number((((cfg.limitedTimeSlotWeights.AugmentUpgrader ?? 5) / ltoTotal) * 100).toFixed(1)),
    cleanserPct: Number((((cfg.limitedTimeSlotWeights.AugmentCleanser ?? 5) / ltoTotal) * 100).toFixed(1)),
  };

  const targetOdds = [...new Set(input.targetItemIds)]
    .map((id) => analyzeTargetItemOdds(dataset, hero, ctx, id, input.ownedComponentIds))
    .filter((o): o is TargetItemOdds => Boolean(o));

  const actions: ShopRecommendation[] = [];
  const goldInput: EvidenceLine = {
    basis: 'input',
    text: `Round ${ctx.round}, ${ctx.gold.toLocaleString()}g available.`,
  };
  const shortBy = (price: number) => `${Math.max(0, price - ctx.gold).toLocaleString()}g short`;

  const reserveLife = shouldPrioritizeLife(ctx, lifePrice);
  const balance = (gold: number) => gold < 0 ? `${-gold}g short` : `${gold}g left`;
  const compareSpend = (cost: number) => {
    const left = ctx.gold - cost;
    const alternative = ctx.lives < ctx.maxLives
      ? `With an extra life (${lifePrice}g), ${balance(left - lifePrice)}.`
      : `With a reroll (${nextRerollCost}g), ${balance(left - nextRerollCost)}.`;
    return `Spend ${cost}g, ${balance(left)}. ${alternative}`;
  };

  if (reserveLife) {
    const left = ctx.gold - lifePrice;
    const target = targetOdds.find((t) => t.inHeroPool && t.verdict !== 'CRAFT_NOW');
    const targetPrice = target && (input.discountedItemId === target.item.id
      ? Math.round(target.item.cost * (1 - cfg.priceDiscountPct / 100))
      : target.item.cost);
    const tradeoff = left < 0 ? `Keep ${ctx.gold}g. Save ${-left}g more for a life.` : `After a life, ${balance(left)}. ` + (target && targetPrice !== undefined
      ? `For ${getItemDisplayName(target.item)} at ${targetPrice}g too, ${balance(left - targetPrice)}.`
      : `For a reroll too, ${balance(left - nextRerollCost)}.`);
    const lifeEvidence: EvidenceLine[] = [
      { basis: 'input', text: `${ctx.lives}/${ctx.maxLives} lives, Round ${ctx.round}, ${ctx.gold.toLocaleString()}g.` },
      {
        basis: 'calculated',
        text: `Life price: min(${cfg.lifeMaxPrice}, ${cfg.lifeBasePrice} + difficulty ${ctx.difficulty} x ${cfg.lifePriceIncreasePerAscension}) = ${lifePrice}g.`,
      },
    ];
    if (ctx.gold >= lifePrice) {
      actions.push({
        id: 'buy-life',
        priority: 100,
        verdict: 'BUY_NOW',
        title: `Buy Extra Life (${lifePrice}g)`,
        detail: 'You are below maximum lives and can afford one.',
        metricBadge: `${lifePrice}g · Cap ${cfg.lifeMaxPrice}g`,
        tradeoff,
        evidence: lifeEvidence,
        judgment:
          'Survival comes before items when you have 1 life or fewer, reach Round 8, or play difficulty 2 or higher. These cutoffs are ours. The dataset has no survival rate for buying a life.',
        items: [],
      });
    } else {
      actions.push({
        id: 'save-life',
        priority: 95,
        verdict: 'HOLD_GOLD',
        title: `Hold ${lifePrice}g for Extra Life`,
        detail: 'Hold rerolls and scrolls until you can buy a life.',
        metricBadge: `Need +${lifePrice - ctx.gold}g`,
        tradeoff,
        evidence: lifeEvidence,
        judgment: 'With 1 life or fewer, we rank a life above shop upgrades. The dataset has no survival rate to test this.',
        items: [],
      });
    }
  }

  const ltoEvidence = (price: number, chancePct: number, label: string): EvidenceLine[] => [
    { basis: 'input', text: `Offer price ${price.toLocaleString()}g, ${ctx.gold.toLocaleString()}g available.` },
    {
      basis: 'calculated',
      text: `${label} is ${chancePct}% of the limited-time slot weights in the Valve config.`,
    },
  ];

  if (input.ltoType === 'souvenir') {
    const canAfford = ctx.gold >= input.ltoCost;
    actions.push({
      id: 'lto-souvenir',
      tradeoff: input.ltoCost > 0 && ctx.gold >= input.ltoCost ? compareSpend(input.ltoCost) : undefined,
      priority: 94,
      verdict: canAfford ? 'BUY_NOW' : 'HOLD_GOLD',
      title: canAfford ? 'Buy the Limited-Time Souvenir' : 'Cannot afford the Limited-Time Souvenir',
      detail: canAfford
        ? 'This offer cannot be pinned, so decide before you leave the shop.'
        : `You are ${shortBy(input.ltoCost)} and this offer cannot be pinned.`,
      metricBadge: `-${cfg.limitedTimeDiscountPct}% · Cannot Pin`,
      evidence: ltoEvidence(input.ltoCost, ltoSlotProbabilities.souvenirPct, 'Souvenir'),
      judgment:
        'We rank souvenirs high because the slot is uncommon and many souvenirs have linked augments. We do not know which souvenir you see, so skip one that does not fit your hero.',
      items: [],
    });
  } else if (input.ltoType === 'shard') {
    const shard = itemById.get('item_aghanims_shard');
    const shardCost = input.ltoCost || Math.round((shard?.cost ?? 1400) * (1 - cfg.limitedTimeDiscountPct / 100));
    const canAfford = ctx.gold >= shardCost;
    actions.push({
      id: 'lto-shard',
      tradeoff: shardCost > 0 && ctx.gold >= shardCost ? compareSpend(shardCost) : undefined,
      priority: 86,
      verdict: canAfford ? 'BUY_NOW' : 'SKIP',
      title: canAfford ? `Buy Discounted Aghanim's Shard (${shardCost}g)` : 'Skip unaffordable LTO Shard',
      detail: canAfford ? 'It can add Shard ability augments to your rolls.' : `You are ${shortBy(shardCost)}.`,
      metricBadge: `${cfg.affixRollWeights.shardScepterAbility}x Affix Weight`,
      evidence: [
        ...ltoEvidence(shardCost, ltoSlotProbabilities.shardPct, 'Shard'),
        {
          basis: 'config',
          text: `Shard and Scepter ability augments have weight ${cfg.affixRollWeights.shardScepterAbility}, against ${cfg.affixRollWeights.ability} for normal abilities.`,
        },
      ],
      judgment: `We favor it for the augment weight. Its value depends on ${hero.name}'s Shard ability, which this rule does not score.`,
      items: shard ? [shard] : [],
    });
  } else if (input.ltoType === 'cleanser') {
    const canAfford = ctx.gold >= input.ltoCost;
    actions.push({
      id: 'lto-cleanser',
      tradeoff: input.ltoCost > 0 && ctx.gold >= input.ltoCost ? compareSpend(input.ltoCost) : undefined,
      priority: ctx.hasEldritchCurse ? 88 : 25,
      verdict: ctx.hasEldritchCurse && canAfford ? 'BUY_NOW' : 'SKIP',
      title: !ctx.hasEldritchCurse
        ? 'Skip Augment Cleanser'
        : canAfford
          ? 'Buy Augment Cleanser for your Eldritch curse'
          : 'Cannot afford the Augment Cleanser',
      detail: !ctx.hasEldritchCurse
        ? 'You have no Eldritch curse flagged.'
        : canAfford
          ? 'It removes the Eldritch penalty and keeps the augment.'
          : `You are ${shortBy(input.ltoCost)}.`,
      metricBadge: ctx.hasEldritchCurse ? 'Curse Active' : 'No Curse Active',
      evidence: [
        { basis: 'input', text: `Eldritch curse flagged: ${ctx.hasEldritchCurse ? 'yes' : 'no'}.` },
        ...ltoEvidence(input.ltoCost, ltoSlotProbabilities.cleanserPct, 'Cleanser'),
      ],
      judgment: ctx.hasEldritchCurse
        ? 'We assume removing the penalty is worth the price. Skip it if your curse is mild.'
        : 'Without a curse to remove, the gold does more on parts or lives.',
      items: [],
    });
  } else if (input.ltoType === 'upgrader') {
    const canAfford = ctx.gold >= input.ltoCost;
    const late = ctx.round >= 8;
    actions.push({
      id: 'lto-upgrader',
      tradeoff: input.ltoCost > 0 && ctx.gold >= input.ltoCost ? compareSpend(input.ltoCost) : undefined,
      priority: late ? 82 : 45,
      verdict: late && canAfford ? 'BUY_NOW' : 'SKIP',
      title: !late
        ? 'Skip early Augment Upgrader'
        : canAfford
          ? 'Buy Augment Upgrader for a core augment'
          : 'Cannot afford the Augment Upgrader',
      detail: late
        ? canAfford
          ? 'Use it on the augment your build depends on most.'
          : `You are ${shortBy(input.ltoCost)}.`
        : 'Spend on parts first.',
      metricBadge: '+1 Augment Rarity',
      evidence: [goldInput, ...ltoEvidence(input.ltoCost, ltoSlotProbabilities.upgraderPct, 'Upgrader')],
      judgment:
        'We use Round 8 as the point where you probably own an augment worth upgrading. We do not read your augments, so check that first.',
      items: [],
    });
  } else if (input.ltoType === 'item' && input.ltoItemId) {
    const ltoItem = itemById.get(input.ltoItemId);
    if (ltoItem) {
      const discountedCost =
        input.ltoCost > 0 ? input.ltoCost : Math.round(ltoItem.cost * (1 - cfg.limitedTimeDiscountPct / 100));
      const upgradesTo = itemById.get(hero.limitedTimeUpgrades[ltoItem.id] ?? '') ?? null;
      const isTarget = input.targetItemIds.includes(ltoItem.id);
      const upgradeIsTarget = upgradesTo !== null && input.targetItemIds.includes(upgradesTo.id);
      const canAfford = ctx.gold >= discountedCost;
      const wanted = isTarget || upgradesTo !== null;
      actions.push({
        id: 'lto-item',
        tradeoff: discountedCost > 0 && ctx.gold >= discountedCost ? compareSpend(discountedCost) : undefined,
        priority: wanted ? 85 : 55,
        verdict: canAfford && wanted ? 'BUY_NOW' : 'SKIP',
        title: upgradesTo
          ? `LTO Special Upgrade: ${getItemDisplayName(ltoItem)} -> ${getItemDisplayName(upgradesTo)}`
          : `LTO ${getItemDisplayName(ltoItem)} (${discountedCost}g)`,
        detail: !wanted
          ? 'It is not one of your targets.'
          : canAfford
            ? 'You can afford it and it cannot be pinned, so decide before you leave the shop.'
            : `You are ${shortBy(discountedCost)} and this offer cannot be pinned.`,
        metricBadge: `${discountedCost}g · Unpinnable`,
        evidence: [
          ...ltoEvidence(discountedCost, ltoSlotProbabilities.itemPct, 'Item'),
          ...(upgradesTo
            ? [
                {
                  basis: 'config' as const,
                  text: `The Valve config maps ${getItemDisplayName(ltoItem)} to ${getItemDisplayName(upgradesTo)} for ${hero.name}. It does not say when the swap appears, so check the item and price in game.`,
                },
              ]
            : []),
          {
            basis: 'input',
            text: isTarget || upgradeIsTarget ? `${getItemDisplayName(isTarget || !upgradesTo ? ltoItem : upgradesTo)} is one of your targets.` : 'Neither the offer nor an upgrade of it is one of your targets.',
          },
        ],
        judgment: isTarget || upgradeIsTarget
          ? 'You picked this item, so we favor taking the discount.'
          : upgradesTo
            ? 'We favor hero-specific upgrades even when you have not targeted them. Skip it if it does not fit your build.'
            : 'A discount alone does not make an item worth buying. Build parts and lives come first.',
        items: upgradesTo ? [ltoItem, upgradesTo] : [ltoItem],
      });
    }
  }

  const targetSet = new Set(input.targetItemIds);
  const discountedByOfferedId = new Map(input.offeredSlotItemIds.map((id) => [id, false]));
  if (input.discountedItemId) discountedByOfferedId.set(input.discountedItemId, true);

  for (const [id, discounted] of discountedByOfferedId) {
    const item = itemById.get(id);
    if (!item) continue;
    const effectiveCost = discounted ? Math.round(item.cost * (1 - cfg.priceDiscountPct / 100)) : item.cost;
    const canAfford = ctx.gold >= effectiveCost;
    const neededFor = targetOdds.filter((t) => t.inHeroPool && t.nextComponents.some((c) => c.id === item.id));
    const priceEvidence: EvidenceLine = {
      basis: discounted ? 'calculated' : 'config',
      text: `${discounted ? `${item.cost.toLocaleString()}g less ${cfg.priceDiscountPct}% = ` : 'Price '}${effectiveCost.toLocaleString()}g. You have ${ctx.gold.toLocaleString()}g${canAfford ? '' : `, ${shortBy(effectiveCost)}`}.`,
    };

    if (targetSet.has(item.id)) {
      if (targetOdds.some((t) => t.item.id === id && t.verdict === 'CRAFT_NOW')) continue;
      const pinEvidence: EvidenceLine[] = [
        priceEvidence,
        {
          basis: 'config',
          text: canAfford
            ? `Skipping an affordable item multiplies its later weight by ${cfg.skippedAffordableWeightMultiplier}.`
            : `A later roll applies ${cfg.alreadySeenNotBoughtWeightMultiplier}x for seen but not bought, and ${cfg.notAffordableWeightMultiplier}x while unaffordable.`,
        },
      ];
      if (canAfford) {
        actions.push({
          id: `buy-target-${item.id}`,
          priority: 92,
          verdict: 'BUY_NOW',
          title: `Buy ${getItemDisplayName(item)} (${effectiveCost}g${discounted ? `, -${cfg.priceDiscountPct}%` : ''})`,
          detail: 'Your target is here and you can afford it. If you want to wait, pin it.',
          metricBadge: `${cfg.skippedAffordableWeightMultiplier}x If Skipped`,
          tradeoff: compareSpend(effectiveCost),
          evidence: pinEvidence,
          judgment: 'You chose this target, so we rank it above saving gold. This does not compare it with other items at the same price.',
          items: [item],
        });
      } else {
        actions.push({
          id: `pin-target-${item.id}`,
          priority: 90,
          verdict: 'PIN',
          title: `Pin ${getItemDisplayName(item)} (${effectiveCost}g, need +${effectiveCost - ctx.gold}g)`,
          detail: 'Pin it to keep this offer while you save.',
          metricBadge: `Save +${effectiveCost - ctx.gold}g`,
          tradeoff: `Pin and keep ${ctx.gold}g. Save ${effectiveCost - ctx.gold}g more.`,
          evidence: pinEvidence,
          judgment: 'You chose this target, so keeping it is better than hoping it rolls again. Unpin it if saving would cost you a needed life.',
          items: [item],
        });
      }
    } else if (neededFor.length > 0) {
      const partEvidence: EvidenceLine[] = [
        priceEvidence,
        ...neededFor.map((t): EvidenceLine => {
          const name = getItemDisplayName(t.item);
          if (!canAfford || !t.eligibleThisRound) {
            return { basis: 'input', text: `${name} needs this part. Pinning alone gives no held-part bonus.` };
          }
          const left = ctx.gold - effectiveCost;
          const after = analyzeTargetItemOdds(dataset, hero, { ...ctx, gold: left }, t.item.id, [...input.ownedComponentIds, item.id])!;
          if (after.verdict === 'CRAFT_NOW' || after.verdict === 'WAIT_RECIPE') {
            return { basis: 'calculated', text: `After buying this part, ${after.advice}` };
          }
          return {
            basis: 'estimate',
            text: `${name} on a reroll now: ${t.chanceOnRerollPct ?? 'unavailable'}${t.chanceOnRerollPct === null ? '' : '%'}. ` +
              (after.chanceOnRerollPct === null
                ? `Buy this part first and the reroll costs ${nextRerollCost - left}g more than you have left.`
                : `Buy this part then reroll for ${nextRerollCost}g: ${after.chanceOnRerollPct}%. To buy the full item too, ${balance(left - nextRerollCost - t.item.cost)}.`),
          };
        }),
      ];
      const targetNames = neededFor.map((t) => getItemDisplayName(t.item)).join(', ');
      actions.push({
        id: `${canAfford ? 'buy' : 'pin'}-comp-${item.id}`,
        priority: canAfford ? 84 : 72,
        verdict: canAfford ? 'BUY_NOW' : 'PIN',
        title: `${canAfford ? 'Buy' : 'Pin'} component ${getItemDisplayName(item)} (${effectiveCost}g)`,
        detail: `Direct part for ${targetNames}.`,
        metricBadge: canAfford ? 'Target Part' : `Need +${effectiveCost - ctx.gold}g`,
        tradeoff: canAfford ? compareSpend(effectiveCost) : `Pin and keep ${ctx.gold}g. Save ${effectiveCost - ctx.gold}g more.`,
        evidence: partEvidence,
        judgment: canAfford
          ? 'A part you need gives stats now and moves the target closer. We do not compare it with every other use of the gold.'
          : 'Pinning keeps a needed part available. Prefer a target item if you can pin only one.',
        items: [item, ...neededFor.map((t) => t.item)],
      });
    } else if (canAfford && item.isAntique && hero.antiquePool.includes(item.id)) {
      actions.push({
        id: `trap-${item.id}`,
        priority: 62,
        verdict: 'DANGER_TRAP',
        title: `Decide now: ${getItemDisplayName(item)} (${effectiveCost}g)`,
        detail: 'Leave it if you do not want it. Pin or buy it if you may want it later.',
        metricBadge: `${cfg.skippedAffordableWeightMultiplier}x If Skipped`,
        evidence: [
          priceEvidence,
          {
            basis: 'config',
            text: `Skipping an affordable item multiplies its later weight by ${cfg.skippedAffordableWeightMultiplier}.`,
          },
        ],
        judgment: 'It is not one of your targets, so skipping is fine. A lower weight also leaves slightly more room for your targets.',
        items: [item],
      });
    }
  }

  if (input.scrollWorthBuying) {
    const late = ctx.round >= 10;
    actions.push({
      id: 'scroll-warn',
      priority: late ? 70 : 40,
      verdict: late ? 'BUY_NOW' : 'SKIP',
      title: late ? 'Buy the Augment Scroll if you can afford it' : 'Hold off on standalone Augment Scrolls',
      detail: late
        ? 'You marked this scroll as good. Check its price, because it is not entered here.'
        : 'Buy it early only if your build depends on that augment.',
      metricBadge: `${cfg.enchantmentScrollPriceMultiplier}x Price`,
      evidence: [
        { basis: 'input', text: `You marked the scroll as good in Round ${ctx.round}. Its price is not entered.` },
        { basis: 'config', text: `Standalone scrolls have a ${cfg.enchantmentScrollPriceMultiplier}x price multiplier.` },
      ],
      judgment: 'We use Round 10 as the point where most core items are done and a costly augment is easier to justify. That cutoff is ours.',
      items: [],
    });
  }

  const huntable = targetOdds.filter((t) =>
    (t.verdict === 'BUY_BAIT' || t.verdict === 'ROLL_READY') &&
    !discountedByOfferedId.has(t.item.id) &&
    !(input.ltoType === 'item' && input.ltoItemId === t.item.id)
  );
  const goldAfterReroll = ctx.gold - nextRerollCost;
  const cheapest = huntable.reduce<TargetItemOdds | undefined>((best, t) => !best || t.item.cost < best.item.cost ? t : best, undefined);
  const affordable = huntable.filter((t) => t.item.cost <= goldAfterReroll - (reserveLife ? lifePrice : 0));
  const readyTarget = affordable.find((t) => t.hasOwnedComponent);
  const rollTradeoff = (t: TargetItemOdds) =>
    `Reroll for ${nextRerollCost}g, ${balance(goldAfterReroll)}. With ${getItemDisplayName(t.item)} (${t.item.cost}g)${reserveLife ? ' and a life' : ''}, ${balance(goldAfterReroll - t.item.cost - (reserveLife ? lifePrice : 0))}.`;
  const allTargetsLocked = targetOdds.length > 0 && targetOdds.every((t) => t.verdict === 'WAIT_ROUND');
  const rerollEvidence: EvidenceLine[] = [
    {
      basis: 'calculated',
      text: `Reroll ${ctx.rerollsUsedThisRound + 1}: ${roundConfig.rerollBaseCost} + ${ctx.rerollsUsedThisRound} x ${cfg.rerollEscalatingCost} + ${ctx.rerollsUsedThisRound}² x ${cfg.rerollQuadraticCost} = ${nextRerollCost}g. ${goldAfterReroll >= 0 ? `Leaves ${goldAfterReroll.toLocaleString()}g.` : `You are ${shortBy(nextRerollCost)}.`}`,
    },
  ];
  const rerollOdds = (targets: TargetItemOdds[]): EvidenceLine[] =>
    targets
      .filter((t) => t.chanceOnRerollPct !== null)
      .map((t) => ({
        basis: 'estimate',
        text: `${getItemDisplayName(t.item)}: ${t.chanceOnRerollPct}% on this reroll with your current inventory.`,
      }));

  if (!roundConfig.hasShopkeeper) {
    actions.push({
      id: 'reroll-no-shop',
      priority: 78,
      verdict: 'HOLD_GOLD',
      title: `No regular shop listed for Round ${ctx.round}`,
      detail: ctx.round === 14 ? 'This is the last round. Use your existing items.' : 'Keep your gold for the next shop unless one is open in your game.',
      metricBadge: 'No Shopkeeper',
      evidence: [{ basis: 'config', text: `The Valve round data lists no shopkeeper for Round ${ctx.round}.` }],
      judgment: 'We trust the round data here. If you can see a shop, trust the game.',
      items: [],
    });
  } else if (allTargetsLocked) {
    const earliest = Math.min(...targetOdds.map((t) => t.earliestRound));
    actions.push({
      id: 'reroll-locked',
      priority: 78,
      verdict: 'HOLD_GOLD',
      title: `Do not reroll. Targets are locked until Round ${earliest}`,
      detail: 'A reroll now cannot offer any of your finished target items.',
      metricBadge: `Cap ${roundConfig.shopMaxItemCost.toLocaleString()}g`,
      evidence: [
        {
          basis: 'config',
          text: `Round ${ctx.round} cap ${roundConfig.shopMaxItemCost.toLocaleString()}g. Target prices: ${targetOdds.map((t) => `${getItemDisplayName(t.item)} ${t.item.cost.toLocaleString()}g`).join(', ')}.`,
        },
        ...rerollEvidence,
      ],
      judgment: 'We value the saved gold above a chance at untracked items.',
      items: targetOdds.map((t) => t.item),
    });
  } else if (ctx.round >= 11 && goldAfterReroll >= 1000 && affordable.length > 0) {
    actions.push({
      id: 'reroll-late',
      priority: 76,
      verdict: 'REROLL',
      title: `Consider a reroll (${nextRerollCost}g)`,
      detail: 'Roll once with your current inventory. Recheck the budget if you buy anything first.',
      tradeoff: rollTradeoff(affordable[0]),
      metricBadge: `Next Roll ${nextRerollCost}g`,
      evidence: [
        ...rerollEvidence,
        {
          basis: 'config',
          text: `Unaffordable items use ${cfg.notAffordableRerollWeightMultiplier}x on a reroll, against ${cfg.notAffordableWeightMultiplier}x in a new shop.`,
        },
        ...rerollOdds(affordable),
      ],
      judgment: 'Few shops remain from Round 11, so spare gold loses value. We require 1,000g after the fee and enough for the target plus any priority life. These are our cutoffs.',
      items: affordable.map((t) => t.item),
    });
  } else if (readyTarget && goldAfterReroll >= 1200 && ctx.rerollsUsedThisRound === 0 && ctx.round >= 6) {
    actions.push({
      id: 'reroll-single',
      tradeoff: rollTradeoff(readyTarget),
      priority: 68,
      verdict: 'REROLL',
      title: `Consider one reroll (${nextRerollCost}g)`,
      detail: `You hold a part for ${getItemDisplayName(readyTarget.item)} and could still buy it after paying. Stop after one.`,
      metricBadge: `Cost ${nextRerollCost}g`,
      evidence: [...rerollEvidence, ...rerollOdds([readyTarget])],
      judgment: 'The first reroll is the cheapest this round. We require Round 6 or later, 1,200g after the fee and enough for the target plus any priority life. These are our cutoffs.',
      items: [readyTarget.item],
    });
  } else {
    actions.push({
      id: 'hold-reroll',
      tradeoff: cheapest && goldAfterReroll >= 0 ? rollTradeoff(cheapest) : `Keep ${ctx.gold}g. Reroll fee saved: ${nextRerollCost}g.`,
      priority: 64,
      verdict: 'HOLD_GOLD',
      title: `Save the reroll (${nextRerollCost}g)`,
      detail:
        !cheapest
          ? 'You have no target that a shop roll can help with now.'
          : affordable.length === 0
            ? `Save ${cheapest.item.cost - goldAfterReroll + (reserveLife ? lifePrice : 0)}g more for a reroll and the cheapest target${reserveLife ? ' plus a life' : ''}.`
            : 'Keep the gold for a later shop. Our early-round rule favors a first roll with a held part.',
      metricBadge: `Roll ${nextRerollCost}g · Cap ${roundConfig.shopMaxItemCost.toLocaleString()}g`,
      evidence: [goldInput, ...rerollEvidence, ...rerollOdds(huntable)],
      judgment: 'Each extra reroll in a round costs more, so we wait for a better chance. This is a spending rule, not a calculated optimum.',
      items: huntable.map((t) => t.item),
    });
  }

  for (const t of targetOdds) {
    if (t.verdict === 'CRAFT_NOW' && t.closestRecipe) {
      actions.push({
        id: `craft-${t.item.id}`,
        priority: 98,
        verdict: 'CRAFT',
        title: `Craft ${getItemDisplayName(t.item)} from inventory`,
        detail: t.advice,
        metricBadge: 'All Parts Owned',
        evidence: [
          { basis: 'input', text: `Marked as owned: ${t.closestRecipe.components.map((c) => getItemDisplayName(c)).join(' + ')}.` },
          { basis: 'config', text: `${getItemDisplayName(t.item)} is not flagged ExcludeInCraftables.` },
        ],
        judgment: 'You chose this target and have its parts, so finishing it comes before new purchases. Keep the parts if you need one for another target.',
        items: [t.item],
      });
    }
  }

  actions.sort((a, b) => b.priority - a.priority);

  const heroLtoUpgrades = Object.entries(hero.limitedTimeUpgrades)
    .map(([baseId, upId]) => {
      const baseItem = itemById.get(baseId);
      const upgradedItem = itemById.get(upId);
      return baseItem && upgradedItem ? { baseItem, upgradedItem } : null;
    })
    .filter((x): x is { baseItem: ShopItemEntry; upgradedItem: ShopItemEntry } => Boolean(x));

  return {
    roundConfig,
    nextRerollCost,
    lifePrice,
    affixOdds,
    ltoSlotProbabilities,
    actions,
    targetOdds,
    heroLtoUpgrades,
  };
}
