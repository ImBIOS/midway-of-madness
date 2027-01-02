import { itemEvidence, rate } from './inventoryRanks';
import type {
  AugmentEntry,
  HeroEntry,
  MidwayDataset,
  RunContext,
  ShopItemEntry,
  SouvenirEntry,
} from '../types/midway';
import { getHeroAntiques, getHeroAugments, getHeroSouvenirs, type HeroAntiquePlan } from './buildAdvisor';
import { evaluateAllNpcs, type EvaluatedNpc } from './npcAdvisor';
import { analyzeTargetItemOdds, getEarliestShopRound, getLifePrice, getNextRerollCost, getRecipeProgress, getRoundConfig, shouldPrioritizeLife } from './shopAdvisor';
import { cleanTooltipCopy, formatAugmentDescription, formatAugmentTitle, formatItemStatSummary } from '../utils/formatters';

export type StepPriority = 'DO_NOW' | 'BUY' | 'SAVE' | 'AVOID';

export interface RoundActionStep {
  id: string;
  priority: StepPriority;
  title: string;
  detail: string;
  imgUrl?: string | null;
  item?: ShopItemEntry;
}

export interface CoreItemPick {
  phase: 'Early' | 'Mid' | 'Late';
  item: ShopItemEntry;
  unlockRound: number;
  reason: string;
}

export interface HeroAntiqueFocus {
  item: ShopItemEntry;
  description: string;
  unlockRound: number;
  requiresShopRecipe: boolean;
  baitComponent: ShopItemEntry | null;
  normalChancePct: number;
  baitChancePct: number;
  why: string;
  oddsNote: string;
}

export interface RecommendedAugment {
  id: string;
  title: string;
  detail: string;
  tag: string;
  reason: string;
  imgUrl: string | null;
}

export interface HeroRunGameplan {
  actNumber: 1 | 2 | 3;
  actTitle: string;
  roundName: string;
  shopCap: number;
  lifePrice: number;
  nextRerollCost: number;
  stepsNow: RoundActionStep[];
  lifeReserve: number;
  nextCoreChoices: Array<{ item: ShopItemEntry; shopRound: number; balance: number; cost: number; parts: string }>;
  primaryAntique: HeroAntiqueFocus | null;
  backupAntique: HeroAntiqueFocus | null;
  coreItems: CoreItemPick[];
  topSouvenirs: Array<{ souvenir: SouvenirEntry; summary: string; linkedCount: number }>;
  topAugments: RecommendedAugment[];
  activeNpcs: {
    take: EvaluatedNpc[];
    takeGold: EvaluatedNpc[];
    skip: EvaluatedNpc[];
    situational: EvaluatedNpc[];
  };
}

const ROLE_ANTIQUE_AFFINITY: Record<string, string[]> = {
  Frontline: ['item_dc_minotaur_horn', 'item_dc_paladin_sword', 'item_dc_giants_ring', 'item_dc_havoc_hammer', 'item_dc_arcanists_armor'],
  'Boss DPS': ['item_dc_vindicators_axe', 'item_dc_penta_edged_sword', 'item_dc_elven_tunic', 'item_dc_paladin_sword', 'item_dc_mind_breaker'],
  'Wave Clear': ['item_dc_spell_prism', 'item_dc_timeless_relic', 'item_dc_ceremonial_robe', 'item_dc_trident', 'item_dc_vermillion_robe'],
  Support: ['item_dc_spell_prism', 'item_dc_timeless_relic', 'item_dc_trickster_cloak', 'item_treads_of_ermacor', 'item_dc_ceremonial_robe'],
  Control: ['item_dc_spell_prism', 'item_dc_timeless_relic', 'item_dc_psychic_headband', 'item_dc_ninja_gear', 'item_dc_minotaur_horn'],
};

function scoreAntiqueForHero(hero: HeroEntry, plan: HeroAntiquePlan) {
  const { item, cheapestBait } = plan;
  const reasons: string[] = [];
  let score = 0;
  for (const role of hero.roles) {
    const idx = ROLE_ANTIQUE_AFFINITY[role]?.indexOf(item.id) ?? -1;
    if (idx < 0) continue;
    score += 20 - idx * 3;
    reasons.push(`${role} fit`);
  }
  if (
    (hero.primaryAttr === 'str' && /minotaur|paladin|giant|havoc|apex/.test(item.id)) ||
    (hero.primaryAttr === 'agi' && /elven|vindicator|ninja|penta|treads|slippers/.test(item.id)) ||
    (hero.primaryAttr === 'int' && /spell_prism|timeless|ceremonial|psychic|trident|vermillion/.test(item.id))
  ) {
    score += 10;
    reasons.push(`${hero.primaryAttr.toUpperCase()} synergy`);
  }
  if (
    (hero.attackType === 'Melee' && /paladin|minotaur|havoc|vindicator|penta/.test(item.id)) ||
    (hero.attackType === 'Ranged' && /elven|grove|enchanted_quiver|mind_breaker|spell_prism|timeless/.test(item.id))
  ) {
    score += 6;
    reasons.push(`${hero.attackType.toLowerCase()} attacks`);
  }
  if (cheapestBait && cheapestBait.cost <= 1800) {
    score += 8;
    reasons.push(`a ${cheapestBait.cost.toLocaleString()}g entry cost`);
  }
  if (item.cost >= 3500 && item.cost <= 6500) {
    score += 6;
    reasons.push('midgame price');
  }
  const why = reasons.length > 0
    ? `We favor this for ${hero.name} based on ${new Intl.ListFormat('en').format(reasons)}.`
    : `This is a fallback from ${hero.name}'s pool. We use the lower price to break ties.`;
  return { plan, score, why };
}

function buildAntiqueFocus(
  dataset: MidwayDataset,
  hero: HeroEntry,
  ctx: RunContext,
  { plan, why }: ReturnType<typeof scoreAntiqueForHero>
): HeroAntiqueFocus {
  const simRound = dataset.rounds.find((r) =>
    r.hasShopkeeper && r.round >= ctx.round && r.shopMinItemCost <= plan.item.cost && plan.item.cost <= r.shopMaxItemCost
  )?.round;
  const simCtx = { ...ctx, round: simRound ?? ctx.round, gold: Math.max(ctx.gold, plan.item.cost) };
  const odds = analyzeTargetItemOdds(dataset, hero, simCtx, plan.item.id, []);
  const bait = plan.cheapestBait;
  const desc = cleanTooltipCopy(plan.item.description) || formatItemStatSummary(plan.item.values);
  const oddsNote = simRound === undefined
    ? 'No remaining regular shop can offer this Antique.'
    : odds && bait
      ? `Estimated for round ${simRound} with ${simCtx.gold.toLocaleString()}g and ${dataset.shopConfig.maxRegularItems} slots. Holding ${bait.name}, the cheapest direct part, raises the Valve shop weight from ${odds.weightWithoutBait} to ${odds.weightWithBait}. Assumes the same gold in both cases, weighted draws without repeats and no other parts.`
      : 'No direct component bonus is available.';

  return {
    item: plan.item,
    description: desc,
    unlockRound: plan.earliestRound,
    requiresShopRecipe: plan.requiresShopRecipe,
    baitComponent: bait,
    normalChancePct: odds?.chanceNormalShopPct ?? 0,
    baitChancePct: odds?.chanceWithBaitPct ?? 0,
    why,
    oddsNote,
  };
}

function corePool(dataset: MidwayDataset, hero: HeroEntry) {
  const itemById = new Map(dataset.items.map((i) => [i.id, i]));
  return hero.itemPool
    .map((id) => itemById.get(id))
    .filter((i): i is ShopItemEntry => i !== undefined && i.id !== 'item_aghanims_shard')
    .sort((a, b) => a.cost - b.cost);
}

function pickCoreItems(dataset: MidwayDataset, pool: ShopItemEntry[]): CoreItemPick[] {
  const picks: CoreItemPick[] = [];
  const used = new Set<string>();

  const pickOne = (phase: CoreItemPick['phase'], candidates: ShopItemEntry[], reason: string) => {
    const match = candidates.find((c) => !used.has(c.id));
    const item = match ?? pool.find((c) => !used.has(c.id));
    if (!item) return;
    used.add(item.id);
    picks.push({
      phase, item, unlockRound: getEarliestShopRound(dataset, item.cost),
      reason: match ? reason : 'No unused item fits this budget, so take the cheapest remaining option.',
    });
  };

  pickOne('Early', pool.filter((i) => i.cost <= 3950),
    'The cheapest core option at or below 3,950g leaves more gold for your next purchase.');
  pickOne('Mid', pool.filter((i) => i.cost > 3950 && i.cost <= 5100),
    'The lowest price in our 3,951 to 5,100g band keeps the next upgrade affordable.');
  pickOne('Late', [...pool].reverse(),
    'Save the most expensive remaining option for when the shop cap and your budget are higher.');

  return picks;
}

function pickTopAugments(hero: HeroEntry, heroAugments: AugmentEntry[]): RecommendedAugment[] {
  const scored = heroAugments.map((aug) => {
    const title = formatAugmentTitle(aug.name, hero.name);
    const detail = formatAugmentDescription(aug.description, aug.values, aug.supportAbility, hero.name);
    let score = 0;
    let tag = 'Scaling';
    let reason = 'A flexible upgrade when no higher-priority effect is available.';
    if (/\bLevel\b|additional_levels/i.test(`${title} ${Object.keys(aug.values).join(' ')}`)) {
      score += 30;
      tag = '+Ability Level';
      reason = 'An extra level can improve several parts of the same ability.';
    } else if (/Cooldown|Mana Cost/i.test(title)) {
      score += 24;
      tag = 'Cooldown / Tempo';
      reason = 'Lower cost or cooldown lets you cast more often in long fights.';
    } else if (/Damage|Attack Speed|Crit|Cleave|Bounce|Count|Multishot|Split/i.test(title)) {
      score += 20;
      tag = 'Damage';
      reason = 'More damage or extra hits help clear waves and shorten fights.';
    } else if (/Radius|Duration|Armor|Health|Barrier|Shield|Heal|Lifesteal|Leech/i.test(title)) {
      score += 16;
      tag = 'Survivability';
      reason = 'A defensive or utility upgrade gives you more room for error.';
    }
    if (aug.isEldritchCapable) score += 2;
    return { aug, title, detail, tag, score, reason };
  });

  scored.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

  const picked: RecommendedAugment[] = [];
  const seenAbility = new Map<string, number>();
  for (const s of scored) {
    const ab = s.aug.supportAbility ?? s.aug.id;
    const count = seenAbility.get(ab) ?? 0;
    if (count >= 2) continue;
    seenAbility.set(ab, count + 1);
    picked.push({ id: s.aug.id, title: s.title, detail: s.detail, tag: s.tag, reason: s.reason, imgUrl: s.aug.imgUrl });
    if (picked.length >= 4) break;
  }
  return picked;
}

export function buildHeroGameplan(
  dataset: MidwayDataset,
  ctx: RunContext,
  hero: HeroEntry,
  shopState?: { ownedComponents: string[]; discountedId: string | null }
): HeroRunGameplan {
  const roundCfg = getRoundConfig(dataset, ctx.round);
  const lifePrice = getLifePrice(dataset.shopConfig, ctx.difficulty);
  const nextRerollCost = getNextRerollCost(dataset.shopConfig, roundCfg, ctx.rerollsUsedThisRound);

  const actNumber = roundCfg.act;
  const actTitle =
    actNumber === 1
      ? 'Act 1: Build Economy & Bait Setup'
      : actNumber === 2
        ? 'Act 2: Antique Spike & Boss Prep'
        : 'Act 3: Finish Build & Beat Cogliacci';

  const owned = shopState?.ownedComponents ?? [];
  const itemIndex = new Map(dataset.items.map(i => [i.id, i]));
  const evidence = itemEvidence(dataset, hero);
  const rankedAntiques = getHeroAntiques(dataset, hero)
    .filter(plan => !owned.includes(plan.item.id))
    .map(plan => {
      const row = evidence.get(plan.item.id);
      if (!row) return scoreAntiqueForHero(hero, plan);
      return { plan, score: 1 / row.rank,
        why: `OpenDota final inventories for ${hero.name} · ${row.wins}/${row.games} wins (${rate(row)}). Ranked by the lower 95% bound.` };
    })
    .sort((a, b) => (evidence.get(a.plan.item.id)?.rank ?? Infinity) - (evidence.get(b.plan.item.id)?.rank ?? Infinity)
      || b.score - a.score || a.plan.item.cost - b.plan.item.cost);

  const primaryAntique = rankedAntiques[0] ? buildAntiqueFocus(dataset, hero, ctx, rankedAntiques[0]) : null;
  const backupAntique = rankedAntiques[1] ? buildAntiqueFocus(dataset, hero, ctx, rankedAntiques[1]) : null;

  const pool = corePool(dataset, hero);
  const observed = pool.filter(i => evidence.has(i.id) && !owned.includes(i.id))
    .sort((a,b) => evidence.get(a.id)!.rank - evidence.get(b.id)!.rank);
  const coreItems = observed.length ? observed.slice(0,3).map((item, i): CoreItemPick => {
    const record = evidence.get(item.id)!;
    return {phase: (['Early','Mid','Late'] as const)[i], item, unlockRound: getEarliestShopRound(dataset, item.cost),
      reason: `#${record.rank} in final inventories · ${record.wins}/${record.games} wins (${rate(record)}).`};
  }) : pickCoreItems(dataset, pool);
  const lifeReserve = shouldPrioritizeLife(ctx, lifePrice) ? lifePrice : 0;
  const afterRefill = ctx.gold - lifeReserve;
  const nextCoreChoices = pool.flatMap((item) => {
    if (owned.includes(item.id) || item.eventOnly) return [];
    const shop = dataset.rounds.find((r) => r.round >= ctx.round && r.hasShopkeeper &&
      r.shopMinItemCost <= item.cost && item.cost <= r.shopMaxItemCost);
    if (!shop) return [];
    const cost = shop.round === ctx.round && shopState?.discountedId === item.id
      ? Math.round(item.cost * (1 - dataset.shopConfig.priceDiscountPct / 100)) : item.cost;
    const recipe = getRecipeProgress(item, itemIndex, owned)
      .filter(r => r.ownedCount > 0)
      .sort((a,b) => a.missingGold + a.recipeCost - b.missingGold - b.recipeCost)[0];
    const parts = recipe ? `${recipe.ownedCount}/${recipe.components.length} direct parts owned · ${recipe.missingGold}g in missing parts + ${recipe.recipeCost}g ${recipe.recipeCostInferred ? 'estimated ' : ''}fee.${item.excludeInCraftables ? ' Shop recipe required.' : ''}` : '';
    return [{ item, shopRound: shop.round, cost, balance: afterRefill - cost, parts }];
  }).sort((a, b) => a.shopRound - b.shopRound || a.cost - b.cost).slice(0, 2);

  const souvenirGroups = getHeroSouvenirs(dataset, hero);
  const topSouvenirs = souvenirGroups.corePool.filter(s => !s.disabled)
    .sort((a, b) => b.augmentIds.length - a.augmentIds.length || a.cost - b.cost)
    .slice(0, 4)
    .map((souvenir) => ({
      souvenir,
      summary: cleanTooltipCopy(souvenir.description),
      linkedCount: souvenir.augmentIds.length,
    }));

  const augGroups = getHeroAugments(dataset, hero);
  const topAugments = pickTopAugments(hero, augGroups.heroAugments);

  const allNpcs = evaluateAllNpcs(dataset, ctx).filter((n) => n.canSpawnThisRound && n.unlockedAtDifficulty);
  const activeNpcs = {
    take: allNpcs.filter((n) => n.verdict === 'TAKE'),
    takeGold: allNpcs.filter((n) => n.verdict === 'TAKE_GOLD'),
    skip: allNpcs.filter((n) => n.verdict === 'SKIP'),
    situational: allNpcs.filter((n) => n.verdict === 'SITUATIONAL'),
  };

  const stepsNow: RoundActionStep[] = [];

  const cfg = dataset.shopConfig;
  const budget = `${ctx.gold.toLocaleString()}g${lifeReserve ? ` (${lifeReserve}g reserved for a life)` : ''}`;
  const cap = `${roundCfg.shopMaxItemCost.toLocaleString()}g`;
  const nearBoss = roundCfg.isBoss || dataset.rounds[ctx.round + 1]?.isBoss;
  if (lifeReserve > 0) {
    stepsNow.push({
      id: 'refill-life',
      priority: 'DO_NOW',
      title: ctx.gold >= lifePrice ? `Refill a life when available (${lifePrice}g)` : `Save ${lifePrice - ctx.gold}g more for a life`,
      detail: `You have ${ctx.lives}/${ctx.maxLives} lives and ${ctx.gold.toLocaleString()}g. A refill costs ${lifePrice}g at this difficulty. Keep a spare ${nearBoss ? 'for the boss' : 'before buying another upgrade'}.`,
    });
  }

  if (ctx.hasEldritchCurse && ctx.difficulty >= 2) {
    const item = dataset.items.find((i) => i.id === 'item_dark_carnival_socket_tool_cleanse');
    stepsNow.push({
      id: 'cleanse-curse',
      priority: 'DO_NOW',
      title: 'Look for an Augment Cleanser',
      detail: 'You marked an active curse. Check Pogo or a limited-time offer. A Cleanser removes a normal curse but destroys a full Eldritch augment.',
      item,
      imgUrl: item?.imgUrl,
    });
  }

  if (ctx.round === 0) {
    stepsNow.push({
      id: 'r0-door-prize',
      priority: 'DO_NOW',
      title: 'Choose a core souvenir for your Door Prize',
      detail: topSouvenirs[0]
        ? `${topSouvenirs[0].souvenir.name} has ${topSouvenirs[0].linkedCount} linked augments. Taking it early gives you more rounds to find those upgrades.`
        : 'Pick a core souvenir early so you have more rounds to find its upgrades.',
      imgUrl: topSouvenirs[0]?.souvenir.imgUrl,
    });
  } else if (ctx.round >= 14) {
    stepsNow.push({
      id: 'act3-finale',
      priority: 'DO_NOW',
      title: 'Use your remaining gold before the finale',
      detail: `Round ${ctx.round} has no regular shop. Spend your ${budget} at the last available opportunity. A life costs ${lifePrice}g, and there is no later round to save for.`,
    });
  } else if (!roundCfg.hasShopkeeper) {
    stepsNow.push({
      id: 'no-shop',
      priority: 'SAVE',
      title: 'Keep your gold for the next shop',
      detail: `Round ${ctx.round} has no regular shopkeeper in the game files. Use your current items and check for a souvenir reward after the fight.`,
    });
  } else if (actNumber === 1) {
    const bait = primaryAntique?.baitComponent;
    if (primaryAntique && bait) {
      const available = bait.cost <= roundCfg.shopMaxItemCost && afterRefill >= bait.cost;
      stepsNow.push({
        id: 'act1-bait',
        priority: available ? 'BUY' : 'SAVE',
        title: `${available ? 'Buy' : 'Plan for'} ${bait.name} (${bait.cost.toLocaleString()}g)${available ? ' if offered' : ''}`,
        detail: `This is the cheapest direct part of ${primaryAntique.item.name}. ${available ? 'Hold it to increase the shop weight.' : `You have ${budget} and this round’s shop cap is ${cap}.`} The Antique first fits the cap in round ${primaryAntique.unlockRound}.`,
        item: bait,
        imgUrl: bait.imgUrl,
      });
    }
    stepsNow.push({
      id: 'act1-lto-souvenir',
      priority: 'BUY',
      title: `Consider limited-time souvenirs (${cfg.limitedTimeDiscountPct}% off)`,
      detail: 'You cannot pin these offers. A useful early souvenir has more rounds to benefit from augments, so favor one that fits your build.',
      imgUrl: topSouvenirs[0]?.souvenir.imgUrl,
    });
    stepsNow.push({
      id: 'act1-no-reroll',
      priority: 'AVOID',
      title: `Save the ${nextRerollCost}g reroll fee`,
      detail: `The round ${ctx.round} cap is ${cap}. Rerolling cannot reveal a more expensive item, so save for the higher caps in Act 2.`,
    });
  } else if (actNumber === 2) {
    if (primaryAntique) {
      const { item, unlockRound, baitComponent } = primaryAntique;
      const unlocked = ctx.round >= unlockRound;
      stepsNow.push({
        id: unlocked ? 'act2-antique-live' : 'act2-antique-prep',
        priority: unlocked && afterRefill >= item.cost ? 'BUY' : 'SAVE',
        title: unlocked ? `Watch for ${item.name} (${item.cost.toLocaleString()}g)` : `Plan for ${item.name} in round ${unlockRound}`,
        detail: `You have ${budget} and the cap is ${cap}. ${unlocked
          ? afterRefill >= item.cost ? 'Buy it if it fits your build.' : `Pin it if offered while you save ${(item.cost - afterRefill).toLocaleString()}g more.`
          : `It costs ${item.cost.toLocaleString()}g. Save until the cap rises.`}${baitComponent ? ` Holding ${baitComponent.name} increases its shop weight.` : ''}`,
        item,
        imgUrl: item.imgUrl,
      });
    }
    stepsNow.push({
      id: 'act2-skip-trap',
      priority: 'AVOID',
      title: 'Pin an affordable target before you leave',
      detail: `The game setting for a skipped affordable item is ${cfg.skippedAffordableWeightMultiplier}× its usual weight. Pinning keeps the offer available.`,
    });
    const reserve = primaryAntique ? primaryAntique.item.cost + lifeReserve : lifePrice;
    const canRoll = ctx.gold >= reserve + nextRerollCost && (!primaryAntique || ctx.round >= primaryAntique.unlockRound);
    stepsNow.push({
      id: canRoll ? 'act2-reroll-ok' : 'act2-save',
      priority: canRoll ? 'BUY' : 'SAVE',
      title: canRoll ? `Consider one ${nextRerollCost}g reroll` : `Keep the ${nextRerollCost}g reroll fee`,
      detail: `You have ${budget}. We reserve ${reserve.toLocaleString()}g for ${primaryAntique ? lifeReserve ? 'your Antique and a life' : 'your Antique' : 'a life'} and only roll when the target is available and the fee fits above that reserve.`,
    });
  } else {
    stepsNow.push({
      id: 'act3-finish',
      priority: primaryAntique && afterRefill < primaryAntique.item.cost ? 'SAVE' : 'BUY',
      title: primaryAntique ? `Finish ${primaryAntique.item.name} before round 14` : 'Finish your core items before round 14',
      detail: `Round ${ctx.round} allows items up to ${cap}. With ${budget}, check the missing parts before spending ${nextRerollCost}g on another roll.`,
      item: primaryAntique?.item,
      imgUrl: primaryAntique?.item.imgUrl,
    });
    stepsNow.push({
      id: 'act3-boss-prep',
      priority: 'SAVE',
      title: 'Prepare for burst damage in the finale',
      detail: `You have ${ctx.lives}/${ctx.maxLives} lives. We favor magic resistance and a spare life to survive mistakes, especially if you are losing health quickly.`,
    });
  }

  return {
    actNumber,
    actTitle,
    roundName: roundCfg.name,
    shopCap: roundCfg.shopMaxItemCost,
    lifePrice,
    nextRerollCost,
    lifeReserve,
    nextCoreChoices,
    stepsNow: stepsNow.slice(0, 4),
    primaryAntique,
    backupAntique,
    coreItems,
    topSouvenirs,
    topAugments,
    activeNpcs,
  };
}
