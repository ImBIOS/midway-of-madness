import type {
  DifficultyLevel,
  HeroEntry,
  MidwayDataset,
  RoundConfig,
  RunContext,
  ShopConfig,
  ShopItemEntry,
} from '../types/midway';

export type ShopActionVerdict = 'BUY_NOW' | 'PIN' | 'DANGER_TRAP' | 'REROLL' | 'HOLD_GOLD' | 'CRAFT' | 'SKIP';

export interface ShopRecommendation {
  id: string;
  priority: number;
  verdict: ShopActionVerdict;
  title: string;
  detail: string;
  metricBadge: string;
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
  bestBaitComponent: ShopItemEntry | null;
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

function computeSingleItemWeight(
  item: ShopItemEntry,
  cfg: ShopConfig,
  opts: { gold: number; hasBait: boolean; isReroll: boolean; skippedAffordable: boolean }
): number {
  let w = item.isAntique ? cfg.antiqueWeightMultiplier : 1.0;

  if (opts.hasBait) {
    const effectiveMult = item.isAntique
      ? 1 + (cfg.upgradeWeightMultiplier - 1) * cfg.antiqueUpgradeEffectiveness
      : cfg.upgradeWeightMultiplier;
    w *= effectiveMult;
  }

  if (item.cost > opts.gold) {
    w *= opts.isReroll ? cfg.notAffordableRerollWeightMultiplier : cfg.notAffordableWeightMultiplier;
  }

  if (opts.skippedAffordable) {
    w *= cfg.skippedAffordableWeightMultiplier;
  }

  return w;
}

function multiSlotHitProbability(
  itemWeight: number,
  totalPoolWeight: number,
  poolSize: number,
  slots: number
): number {
  if (itemWeight <= 0 || totalPoolWeight <= 0 || poolSize <= 0) return 0;
  const effectiveSlots = Math.min(slots, poolSize);
  const otherWeight = Math.max(0, totalPoolWeight - itemWeight);
  const otherCount = Math.max(1, poolSize - 1);
  const avgOtherWeight = otherWeight / otherCount;

  let probMissAll = 1;
  for (let s = 0; s < effectiveSlots; s++) {
    const remainingTotal = Math.max(itemWeight, totalPoolWeight - s * avgOtherWeight);
    const pHit = Math.min(1, itemWeight / remainingTotal);
    probMissAll *= 1 - pHit;
  }
  return Number(((1 - probMissAll) * 100).toFixed(1));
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
  const eligibleThisRound = item.cost <= roundCfg.shopMaxItemCost && item.cost >= roundCfg.shopMinItemCost;
  const isAffordable = ctx.gold >= item.cost;

  const ownedSet = new Set(ownedComponentIds);
  const comps = item.components;
  const ownedComponentCount = comps.filter((c) => ownedSet.has(c)).length;
  const hasOwnedComponent = ownedComponentCount > 0;
  const allComponentsOwned = comps.length > 0 && ownedComponentCount === comps.length;
  const requiresShopRecipe = item.excludeInCraftables;

  const eligiblePoolItems = poolIds
    .map((id) => itemById.get(id))
    .filter(
      (i): i is ShopItemEntry =>
        i !== undefined && i.cost <= roundCfg.shopMaxItemCost && i.cost >= roundCfg.shopMinItemCost
    );

  const baselinePoolWeight = eligiblePoolItems.reduce((sum, it) => {
    const itHasBait = it.components.some((c) => ownedSet.has(c));
    return (
      sum +
      computeSingleItemWeight(it, cfg, {
        gold: ctx.gold,
        hasBait: it.id === item.id ? false : itHasBait,
        isReroll: false,
        skippedAffordable: false,
      })
    );
  }, 0);

  const canBait = comps.length > 0;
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
    gold: ctx.gold,
    hasBait: canBait,
    isReroll: true,
    skippedAffordable: false,
  });

  const weightIfSkippedAffordable = computeSingleItemWeight(item, cfg, {
    gold: ctx.gold,
    hasBait: hasOwnedComponent,
    isReroll: false,
    skippedAffordable: true,
  });

  const totalWithBait = Math.max(weightWithBait, baselinePoolWeight - weightWithoutBait + weightWithBait);
  const totalReroll = eligiblePoolItems.reduce((sum, it) => {
    const itHasBait = it.id === item.id ? canBait : it.components.some((c) => ownedSet.has(c));
    return (
      sum +
      computeSingleItemWeight(it, cfg, {
        gold: ctx.gold,
        hasBait: itHasBait,
        isReroll: true,
        skippedAffordable: false,
      })
    );
  }, 0);

  const slots = cfg.maxRegularItems;
  const poolSize = eligiblePoolItems.length;
  const chanceNormalShopPct =
    inHeroPool && eligibleThisRound
      ? multiSlotHitProbability(weightWithoutBait, baselinePoolWeight, poolSize, slots)
      : 0;
  const chanceWithBaitPct =
    inHeroPool && eligibleThisRound
      ? multiSlotHitProbability(weightWithBait, totalWithBait, poolSize, slots)
      : 0;
  const chanceOnRerollWithBaitPct =
    inHeroPool && eligibleThisRound
      ? multiSlotHitProbability(weightOnReroll, totalReroll, poolSize, slots)
      : 0;

  const missingComponents = comps
    .filter((c) => !ownedSet.has(c))
    .map((c) => itemById.get(c))
    .filter((i): i is ShopItemEntry => Boolean(i))
    .sort((a, b) => a.cost - b.cost);
  const bestBaitComponent = missingComponents[0] ?? null;

  let verdict: TargetItemOdds['verdict'] = 'ROLL_READY';
  let advice = '';

  if (!inHeroPool) {
    verdict = 'WRONG_HERO';
    advice = `${item.name} is NOT in ${hero.name}'s Valve shop/antique pool. Never spend rerolls hunting it.`;
  } else if (allComponentsOwned && !requiresShopRecipe) {
    verdict = 'CRAFT_NOW';
    advice = `You already own all ${comps.length} components. Craft ${item.name} directly from inventory right now.`;
  } else if (allComponentsOwned && requiresShopRecipe) {
    verdict = 'WAIT_RECIPE';
    advice = `${item.name} has ExcludeInCraftables=1. Its recipe now gets Valve's ${cfg.excludedCraftableRecipeWeightMultiplier}x completable-recipe weight boost in the shop.`;
  } else if (!eligibleThisRound) {
    verdict = 'WAIT_ROUND';
    advice = `Locked out in Round ${ctx.round} (shop cap is ${roundCfg.shopMaxItemCost.toLocaleString()}g vs ${item.cost.toLocaleString()}g item cost). Unlocks Round ${earliestRound}. Buy ${bestBaitComponent ? `${bestBaitComponent.name} (${bestBaitComponent.cost}g)` : 'one component'} beforehand to bait it.`;
  } else if (!hasOwnedComponent && bestBaitComponent) {
    verdict = 'BUY_BAIT';
    const boost = item.isAntique
      ? `${(1 + (cfg.upgradeWeightMultiplier - 1) * cfg.antiqueUpgradeEffectiveness).toFixed(2)}x`
      : `${cfg.upgradeWeightMultiplier}x`;
    advice = `Buy 1 component first (${bestBaitComponent.name}, ${bestBaitComponent.cost}g) to trigger Valve's ${boost} upgrade weight multiplier (${chanceNormalShopPct}% -> ${chanceWithBaitPct}% per shop). Bait only ONE target at a time.`;
  } else if (!isAffordable) {
    verdict = 'ROLL_READY';
    advice = hasOwnedComponent
      ? `Component bait active, but unaffordable items suffer Valve's ${cfg.notAffordableWeightMultiplier}x normal / ${cfg.notAffordableRerollWeightMultiplier}x reroll penalty. Save to ${item.cost.toLocaleString()}g or pin it when seen.`
      : `Unaffordable items suffer Valve's ${cfg.notAffordableWeightMultiplier}x normal / ${cfg.notAffordableRerollWeightMultiplier}x reroll penalty. Save to ${item.cost.toLocaleString()}g or pin it when seen.`;
  } else {
    verdict = 'ROLL_READY';
    advice = hasOwnedComponent
      ? `Component bait active and affordable (${chanceWithBaitPct}% per 3-slot shop). If it rolls, BUY or PIN immediately; skipping an affordable item triggers Valve's ${cfg.skippedAffordableWeightMultiplier}x (-95%) penalty.`
      : `Eligible and affordable (${chanceNormalShopPct}% per 3-slot shop). If it rolls, BUY or PIN immediately; skipping an affordable item triggers Valve's ${cfg.skippedAffordableWeightMultiplier}x (-95%) penalty.`;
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
    totalComponents: comps.length,
    weightWithoutBait: Number(weightWithoutBait.toFixed(3)),
    weightWithBait: Number(weightWithBait.toFixed(3)),
    weightOnReroll: Number(weightOnReroll.toFixed(3)),
    weightIfSkippedAffordable: Number(weightIfSkippedAffordable.toFixed(4)),
    chanceNormalShopPct,
    chanceWithBaitPct,
    chanceOnRerollWithBaitPct,
    bestBaitComponent,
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

  const targetOdds = input.targetItemIds
    .map((id) => analyzeTargetItemOdds(dataset, hero, ctx, id, input.ownedComponentIds))
    .filter((o): o is TargetItemOdds => Boolean(o));

  const actions: ShopRecommendation[] = [];

  if (ctx.lives < ctx.maxLives) {
    const needUrgentLife = ctx.lives <= 1 || ctx.round >= 8 || ctx.difficulty >= 2;
    if (ctx.gold >= lifePrice && needUrgentLife) {
      actions.push({
        id: 'buy-life',
        priority: 100,
        verdict: 'BUY_NOW',
        title: `Buy Extra Life (${lifePrice}g)`,
        detail: `You have ${ctx.lives}/${ctx.maxLives} lives in Round ${ctx.round}. Dying at 0 lives costs 30% max HP permanently (up to 90%). Refill before bosses.`,
        metricBadge: `${lifePrice}g · Cap ${cfg.lifeMaxPrice}g`,
      });
    } else if (ctx.gold < lifePrice && ctx.lives <= 1) {
      actions.push({
        id: 'save-life',
        priority: 95,
        verdict: 'HOLD_GOLD',
        title: `Hold ${lifePrice}g for Extra Life`,
        detail: `Only ${ctx.lives} life left. Do not spend gold on rerolls or scrolls until you can buy a life (${lifePrice}g on this difficulty).`,
        metricBadge: `Need +${lifePrice - ctx.gold}g`,
      });
    }
  }

  if (input.ltoType === 'souvenir') {
    const verdict: ShopActionVerdict = ctx.gold >= input.ltoCost ? 'BUY_NOW' : 'HOLD_GOLD';
    actions.push({
      id: 'lto-souvenir',
      priority: 94,
      verdict,
      title: ctx.gold >= input.ltoCost ? 'BUY Limited-Time Souvenir immediately' : 'Cannot afford LTO Souvenir (unpinnable)',
      detail: `Souvenirs are only ${ltoSlotProbabilities.souvenirPct}% of LTO rolls, come at -${cfg.limitedTimeDiscountPct}% off, cannot be pinned, and unlock extra souvenir augments for the rest of the run.`,
      metricBadge: `-${cfg.limitedTimeDiscountPct}% OFF · Cannot Pin`,
    });
  } else if (input.ltoType === 'shard') {
    const shardCost = input.ltoCost || Math.round(1400 * (1 - cfg.limitedTimeDiscountPct / 100));
    actions.push({
      id: 'lto-shard',
      priority: 86,
      verdict: ctx.gold >= shardCost ? 'BUY_NOW' : 'SKIP',
      title: ctx.gold >= shardCost ? `Buy Discounted Aghanim's Shard (${shardCost}g)` : 'Skip unaffordable LTO Shard',
      detail: `Shard unlocks Shard-ability augments which roll with Valve's boosted ${cfg.affixRollWeights.shardScepterAbility}x weight (+${cfg.affixRollWeights.increasedForShardScepter} per affix).`,
      metricBadge: `${cfg.affixRollWeights.shardScepterAbility}x Affix Pool`,
    });
  } else if (input.ltoType === 'cleanser') {
    actions.push({
      id: 'lto-cleanser',
      priority: ctx.hasEldritchCurse ? 88 : 25,
      verdict: ctx.hasEldritchCurse && ctx.gold >= input.ltoCost ? 'BUY_NOW' : 'SKIP',
      title: ctx.hasEldritchCurse ? 'Buy Augment Cleanser for your Eldritch curse' : 'Skip Augment Cleanser',
      detail: ctx.hasEldritchCurse
        ? 'Removes Eldritch negative penalties (such as +shop cost or -max HP) while keeping the boosted augment.'
        : 'You have no active Eldritch curse flagged. Save gold for core components or lives.',
      metricBadge: ctx.hasEldritchCurse ? 'Cleanses Curse' : 'No Curse Active',
    });
  } else if (input.ltoType === 'upgrader') {
    actions.push({
      id: 'lto-upgrader',
      priority: ctx.round >= 8 ? 82 : 45,
      verdict: ctx.round >= 8 && ctx.gold >= input.ltoCost ? 'BUY_NOW' : 'SKIP',
      title: ctx.round >= 8 ? 'Buy Augment Upgrader for core Rare/Legendary affix' : 'Skip early Augment Upgrader',
      detail:
        ctx.round >= 8
          ? 'Upgrading a Rare->Legendary or Legendary->Ancient core ability/souvenir augment beats small raw stats in Act 3.'
          : 'In early rounds you rarely have an endgame augment worth upgrading. Spend gold on components first.',
      metricBadge: '+1 Augment Rarity',
    });
  } else if (input.ltoType === 'item' && input.ltoItemId) {
    const ltoItem = itemById.get(input.ltoItemId);
    const discountedCost =
      input.ltoCost > 0
        ? input.ltoCost
        : Math.round((ltoItem?.cost ?? 0) * (1 - cfg.limitedTimeDiscountPct / 100));
    const upgradesToId = hero.limitedTimeUpgrades[input.ltoItemId];
    const upgradesTo = upgradesToId ? itemById.get(upgradesToId) : null;
    const isTarget = input.targetItemIds.includes(input.ltoItemId);
    if (ltoItem) {
      actions.push({
        id: 'lto-item',
        priority: isTarget || upgradesTo ? 85 : 55,
        verdict: ctx.gold >= discountedCost && (isTarget || upgradesTo) ? 'BUY_NOW' : 'SKIP',
        title: upgradesTo
          ? `LTO Special Upgrade: ${ltoItem.name} -> ${upgradesTo.name} (-${cfg.limitedTimeDiscountPct}%)`
          : `LTO ${ltoItem.name} (${discountedCost}g, -${cfg.limitedTimeDiscountPct}%)`,
        detail: upgradesTo
          ? `Valve's m_mapLimitedTimeOfferUpgrades upgrades ${ltoItem.name} into ${upgradesTo.name} for ${hero.name}. Cannot be pinned.`
          : isTarget
            ? `Matches your target build at -${cfg.limitedTimeDiscountPct}% off. Limited Time Offers cannot be pinned, so buy now if affordable.`
            : 'Not in your target build. Do not drain gold on off-build LTOs just because they are 20% off.',
        metricBadge: `${discountedCost}g · Unpinnable`,
      });
    }
  }

  const targetSet = new Set(input.targetItemIds);
  const ownedSet = new Set(input.ownedComponentIds);
  const neededCompIds = new Set<string>();
  for (const tId of input.targetItemIds) {
    const tItem = itemById.get(tId);
    if (tItem) {
      for (const c of tItem.components) {
        if (!ownedSet.has(c)) neededCompIds.add(c);
      }
    }
  }

  const allOffered = [
    ...input.offeredSlotItemIds.map((id) => ({ id, discounted: false })),
    ...(input.discountedItemId ? [{ id: input.discountedItemId, discounted: true }] : []),
  ];

  for (const slot of allOffered) {
    const item = itemById.get(slot.id);
    if (!item) continue;
    const effectiveCost = slot.discounted ? Math.round(item.cost * (1 - cfg.priceDiscountPct / 100)) : item.cost;
    const canAfford = ctx.gold >= effectiveCost;
    const isTarget = targetSet.has(item.id);
    const isNeededComp = neededCompIds.has(item.id);

    if (isTarget) {
      if (canAfford) {
        actions.push({
          id: `buy-target-${item.id}`,
          priority: 92,
          verdict: 'BUY_NOW',
          title: `BUY ${item.name} (${effectiveCost}g${slot.discounted ? ` -${cfg.priceDiscountPct}%` : ''})`,
          detail: `Target item offered and affordable. NEVER leave a wanted affordable item unpinned and unbought — Valve applies a ${cfg.skippedAffordableWeightMultiplier}x (-95%) weight penalty if skipped.`,
          metricBadge: 'Avoid -95% Skip Penalty',
        });
      } else {
        actions.push({
          id: `pin-target-${item.id}`,
          priority: 90,
          verdict: 'PIN',
          title: `PIN ${item.name} (${effectiveCost}g — need +${effectiveCost - ctx.gold}g)`,
          detail: `Pin it now to bypass Valve's ${cfg.alreadySeenNotBoughtWeightMultiplier}x already-seen decay and ${cfg.notAffordableWeightMultiplier}x unaffordable roll penalty next round.`,
          metricBadge: `Save +${effectiveCost - ctx.gold}g`,
        });
      }
    } else if (isNeededComp) {
      if (canAfford) {
        actions.push({
          id: `buy-comp-${item.id}`,
          priority: 84,
          verdict: 'BUY_NOW',
          title: `BUY Bait Component ${item.name} (${effectiveCost}g)`,
          detail: `Holding 1 component multiplies its target upgrade's Valve shop roll weight by ${cfg.upgradeWeightMultiplier}x (or 9.25x for Antiques).`,
          metricBadge: '12x Weight Trigger',
        });
      } else {
        actions.push({
          id: `pin-comp-${item.id}`,
          priority: 72,
          verdict: 'PIN',
          title: `PIN Component ${item.name} (${effectiveCost}g)`,
          detail: `Lock in your target build component for next round.`,
          metricBadge: `Need +${effectiveCost - ctx.gold}g`,
        });
      }
    } else if (canAfford && item.isAntique && hero.antiquePool.includes(item.id)) {
      actions.push({
        id: `trap-${item.id}`,
        priority: 62,
        verdict: 'DANGER_TRAP',
        title: `Skip-Trap Notice: ${item.name} (${effectiveCost}g)`,
        detail: `You can afford this Antique. Skipping it drops its future roll weight to ${cfg.skippedAffordableWeightMultiplier}x (95% lower). That is GOOD if you do not want it (clears your pool!), BAD if you want it later.`,
        metricBadge: '0.05x Weight If Skipped',
      });
    }
  }

  if (input.scrollWorthBuying) {
    actions.push({
      id: 'scroll-warn',
      priority: ctx.round >= 10 ? 70 : 40,
      verdict: ctx.round >= 10 ? 'BUY_NOW' : 'SKIP',
      title: ctx.round >= 10 ? 'Buy Core Augment Scroll (Act 3 Power Spike)' : 'Hold off on standalone Augment Scrolls',
      detail: `Standalone Enchantment Scrolls carry Valve's ${cfg.enchantmentScrollPriceMultiplier}x price multiplier. Only buy early if it is a build-defining Rare/Legendary augment; otherwise buy items that already come socketed.`,
      metricBadge: `${cfg.enchantmentScrollPriceMultiplier}x Price Markup`,
    });
  }

  const hasReadyBaitedTarget = targetOdds.some(
    (t) => t.verdict === 'ROLL_READY' && t.isAffordable && t.hasOwnedComponent
  );
  const allTargetsLocked = targetOdds.length > 0 && targetOdds.every((t) => t.verdict === 'WAIT_ROUND');
  const rerollGoldBuffer = ctx.gold - nextRerollCost;

  if (allTargetsLocked) {
    const earliest = Math.min(...targetOdds.map((t) => t.earliestRound));
    actions.push({
      id: 'reroll-locked',
      priority: 78,
      verdict: 'HOLD_GOLD',
      title: `DO NOT REROLL — Target items locked until Round ${earliest}`,
      detail: `Round ${ctx.round} shop cap is ${roundConfig.shopMaxItemCost.toLocaleString()}g. Rerolling now cannot produce your target items and burns ${nextRerollCost}g.`,
      metricBadge: `Cap ${roundConfig.shopMaxItemCost.toLocaleString()}g`,
    });
  } else if (ctx.round >= 11 && ctx.gold >= nextRerollCost + 1000) {
    actions.push({
      id: 'reroll-late',
      priority: 76,
      verdict: 'REROLL',
      title: `Good window to REROLL (${nextRerollCost}g)`,
      detail: `Act 3 shops have the full ${roundConfig.shopMaxItemCost.toLocaleString()}g cap and peak Legendary affix odds (${affixOdds.legendaryPct}%). Unaffordable items also jump from ${cfg.notAffordableWeightMultiplier}x to ${cfg.notAffordableRerollWeightMultiplier}x on rerolls so you can spot & pin endgame items.`,
      metricBadge: `Next Roll ${nextRerollCost}g`,
    });
  } else if (hasReadyBaitedTarget && rerollGoldBuffer >= 1200 && ctx.rerollsUsedThisRound === 0 && ctx.round >= 6) {
    actions.push({
      id: 'reroll-single',
      priority: 68,
      verdict: 'REROLL',
      title: `1 tactical reroll is EV+ (${nextRerollCost}g)`,
      detail: `You have component bait active, enough gold left (${rerollGoldBuffer.toLocaleString()}g) to buy if it hits, and this is your first roll before quadratic escalation (+${cfg.rerollEscalatingCost}g / +${cfg.rerollQuadraticCost}n²).`,
      metricBadge: `Cost ${nextRerollCost}g`,
    });
  } else {
    actions.push({
      id: 'hold-reroll',
      priority: 64,
      verdict: 'HOLD_GOLD',
      title: `Save Rerolls (${nextRerollCost}g) for Act 2–3 Power Spikes`,
      detail: `Round ${ctx.round} max item cost is ${roundConfig.shopMaxItemCost.toLocaleString()}g (Legendary affix chance ${affixOdds.legendaryPct}%). Rerolling scales quadratically (+${cfg.rerollEscalatingCost}n + ${cfg.rerollQuadraticCost}n²). Wait until you have component bait + gold to buy.`,
      metricBadge: `Roll ${nextRerollCost}g · Cap ${roundConfig.shopMaxItemCost}g`,
    });
  }

  for (const t of targetOdds) {
    if (t.verdict === 'CRAFT_NOW') {
      actions.push({
        id: `craft-${t.item.id}`,
        priority: 98,
        verdict: 'CRAFT',
        title: `CRAFT ${t.item.name} from Inventory`,
        detail: t.advice,
        metricBadge: '0g Craft Ready',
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
