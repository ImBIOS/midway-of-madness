import type {
  AugmentEntry,
  HeroEntry,
  MidwayDataset,
  RunContext,
  ShopItemEntry,
  SouvenirEntry,
} from '../types/midway';
import { getHeroAntiques, getHeroAugments, getHeroSouvenirs } from './buildAdvisor';
import { evaluateAllNpcs, type EvaluatedNpc } from './npcAdvisor';
import { analyzeTargetItemOdds, getLifePrice, getNextRerollCost, getRoundConfig } from './shopAdvisor';
import { cleanTooltipCopy, formatAugmentDescription, formatAugmentTitle, formatItemStatSummary } from '../utils/formatters';

export type StepPriority = 'DO_NOW' | 'BUY' | 'SAVE' | 'AVOID';

export interface RoundActionStep {
  id: string;
  priority: StepPriority;
  title: string;
  detail: string;
  imgUrl?: string | null;
}

export interface CoreItemPick {
  phase: 'Early' | 'Mid' | 'Late';
  item: ShopItemEntry;
  unlockRound: number;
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
}

export interface RecommendedAugment {
  id: string;
  title: string;
  detail: string;
  tag: string;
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
  Support: ['item_dc_spell_prism', 'item_dc_timeless_relic', 'item_dc_trickster_cloak', 'item_dc_treads_of_ermacor', 'item_dc_ceremonial_robe'],
  Control: ['item_dc_spell_prism', 'item_dc_timeless_relic', 'item_dc_psychic_headband', 'item_dc_ninja_gear', 'item_dc_minotaur_horn'],
};

function scoreAntiqueForHero(hero: HeroEntry, item: ShopItemEntry, hasCheapBait: boolean): number {
  let score = 0;
  for (const role of hero.roles) {
    const prefs = ROLE_ANTIQUE_AFFINITY[role] ?? [];
    const idx = prefs.indexOf(item.id);
    if (idx !== -1) score += 20 - idx * 3;
  }
  if (hero.primaryAttr === 'str' && /(minotaur|paladin|giant|havoc|apex)/i.test(item.id)) score += 10;
  if (hero.primaryAttr === 'agi' && /(elven|vindicator|ninja|penta|treads|slippers)/i.test(item.id)) score += 10;
  if (hero.primaryAttr === 'int' && /(spell_prism|timeless|ceremonial|psychic|trident|vermillion)/i.test(item.id)) score += 10;
  if (hero.attackType === 'Melee' && /(paladin|minotaur|havoc|vindicator|penta)/i.test(item.id)) score += 6;
  if (hero.attackType === 'Ranged' && /(elven|grove|enchanted_quiver|mind_breaker|spell_prism|timeless)/i.test(item.id)) score += 6;
  if (hasCheapBait) score += 8;
  if (item.cost >= 3500 && item.cost <= 6500) score += 6;
  return score;
}

function buildAntiqueFocus(
  dataset: MidwayDataset,
  hero: HeroEntry,
  ctx: RunContext,
  plan: ReturnType<typeof getHeroAntiques>[number]
): HeroAntiqueFocus {
  const simRound = Math.max(ctx.round, plan.earliestRound);
  const simCtx: RunContext = {
    ...ctx,
    round: simRound,
    gold: Math.max(ctx.gold, plan.item.cost),
  };
  const odds = analyzeTargetItemOdds(dataset, hero, simCtx, plan.item.id, []);
  const bait = plan.cheapestBait;
  const desc = cleanTooltipCopy(plan.item.description) || formatItemStatSummary(plan.item.values);

  let why = `Fits ${hero.name}'s ${hero.roles.slice(0, 2).join(' / ')} kit and unlocks at Round ${plan.earliestRound}.`;
  if (bait && odds && odds.chanceWithBaitPct > odds.chanceNormalShopPct) {
    why = `Buy ${bait.name} (${bait.cost}g) first and hold it. From Round ${plan.earliestRound} onward, ${plan.item.name} shop odds jump from ${odds.chanceNormalShopPct}% to ${odds.chanceWithBaitPct}%.`;
  }

  return {
    item: plan.item,
    description: desc,
    unlockRound: plan.earliestRound,
    requiresShopRecipe: plan.requiresShopRecipe,
    baitComponent: bait,
    normalChancePct: odds?.chanceNormalShopPct ?? 0,
    baitChancePct: odds?.chanceWithBaitPct ?? 0,
    why,
  };
}

function pickCoreItems(dataset: MidwayDataset, hero: HeroEntry): CoreItemPick[] {
  const itemById = new Map(dataset.items.map((i) => [i.id, i]));
  const pool = hero.itemPool
    .map((id) => itemById.get(id))
    .filter((i): i is ShopItemEntry => i !== undefined && i.id !== 'item_aghanims_shard')
    .sort((a, b) => a.cost - b.cost);

  if (pool.length === 0) return [];

  const earliestRoundForCost = (cost: number) =>
    dataset.rounds.find((r) => r.round > 0 && r.shopMaxItemCost >= cost)?.round ?? 7;

  const picks: CoreItemPick[] = [];
  const used = new Set<string>();

  const pickOne = (phase: CoreItemPick['phase'], candidates: ShopItemEntry[]) => {
    const found = candidates.find((c) => !used.has(c.id)) ?? pool.find((c) => !used.has(c.id));
    if (found) {
      used.add(found.id);
      picks.push({ phase, item: found, unlockRound: earliestRoundForCost(found.cost) });
    }
  };

  pickOne('Early', pool.filter((i) => i.cost <= 3950));
  pickOne(
    'Mid',
    pool.filter((i) => i.cost > 3950 && i.cost <= 5100)
  );
  pickOne('Late', [...pool].reverse());

  return picks;
}

function pickTopAugments(hero: HeroEntry, heroAugments: AugmentEntry[]): RecommendedAugment[] {
  const scored = heroAugments.map((aug) => {
    const title = formatAugmentTitle(aug.name, hero.name);
    const detail = formatAugmentDescription(aug.description, aug.values, aug.supportAbility, hero.name);
    let score = 0;
    let tag = 'Scaling';
    if (/\bLevel\b|additional_levels/i.test(`${title} ${Object.keys(aug.values).join(' ')}`)) {
      score += 30;
      tag = '+Ability Level';
    } else if (/Cooldown|Mana Cost/i.test(title)) {
      score += 24;
      tag = 'Cooldown / Tempo';
    } else if (/Damage|Attack Speed|Crit|Cleave|Bounce|Count|Multishot|Split/i.test(title)) {
      score += 20;
      tag = 'Damage';
    } else if (/Radius|Duration|Armor|Health|Barrier|Shield|Heal|Lifesteal|Leech/i.test(title)) {
      score += 16;
      tag = 'Survivability';
    }
    if (aug.isEldritchCapable) score += 2;
    return { aug, title, detail, tag, score };
  });

  scored.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));

  const picked: RecommendedAugment[] = [];
  const seenAbility = new Map<string, number>();
  for (const s of scored) {
    const ab = s.aug.supportAbility ?? s.aug.id;
    const count = seenAbility.get(ab) ?? 0;
    if (count >= 2) continue;
    seenAbility.set(ab, count + 1);
    picked.push({ id: s.aug.id, title: s.title, detail: s.detail, tag: s.tag, imgUrl: s.aug.imgUrl });
    if (picked.length >= 4) break;
  }
  return picked;
}

export function buildHeroGameplan(
  dataset: MidwayDataset,
  ctx: RunContext,
  hero: HeroEntry
): HeroRunGameplan {
  const roundCfg = getRoundConfig(dataset, ctx.round);
  const lifePrice = getLifePrice(dataset.shopConfig, ctx.difficulty);
  const nextRerollCost = getNextRerollCost(dataset.shopConfig, roundCfg, ctx.rerollsUsedThisRound);

  const actNumber: 1 | 2 | 3 = ctx.round <= 4 ? 1 : ctx.round <= 9 ? 2 : 3;
  const actTitle =
    actNumber === 1
      ? 'Act 1: Build Economy & Bait Setup'
      : actNumber === 2
        ? 'Act 2: Antique Spike & Boss Prep'
        : 'Act 3: Finish Build & Beat Cogliacci';

  const heroAntiques = getHeroAntiques(dataset, hero);
  const rankedAntiques = [...heroAntiques].sort(
    (a, b) =>
      scoreAntiqueForHero(hero, b.item, Boolean(b.cheapestBait && b.cheapestBait.cost <= 1800)) -
        scoreAntiqueForHero(hero, a.item, Boolean(a.cheapestBait && a.cheapestBait.cost <= 1800)) ||
      a.item.cost - b.item.cost
  );

  const primaryAntique = rankedAntiques[0] ? buildAntiqueFocus(dataset, hero, ctx, rankedAntiques[0]) : null;
  const backupAntique = rankedAntiques[1] ? buildAntiqueFocus(dataset, hero, ctx, rankedAntiques[1]) : null;

  const coreItems = pickCoreItems(dataset, hero);

  const souvenirGroups = getHeroSouvenirs(dataset, hero);
  const topSouvenirs = [...souvenirGroups.corePool]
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

  if (ctx.lives < ctx.maxLives) {
    const isBossSoon = ctx.round === 4 || ctx.round === 9 || ctx.round >= 13;
    if (ctx.lives <= 1 || isBossSoon || ctx.gold >= lifePrice + 400) {
      stepsNow.push({
        id: 'refill-life',
        priority: 'DO_NOW',
        title: `Buy an Extra Life (${lifePrice}g)`,
        detail:
          ctx.lives === 0
            ? 'You are at 0 lives. Dying again permanently cuts 30% max HP (up to 90%). Refill immediately.'
            : `You have ${ctx.lives}/${ctx.maxLives} lives before ${isBossSoon ? 'a boss fight' : 'harder waves'}. Refilling now protects your run.`,
      });
    }
  }

  if (ctx.hasEldritchCurse && ctx.difficulty >= 2) {
    const cleanserItem = dataset.items.find((i) => i.id === 'item_dark_carnival_socket_tool_cleanse');
    stepsNow.push({
      id: 'cleanse-curse',
      priority: 'DO_NOW',
      title: 'Cleanse your Eldritch Curse soon',
      detail: 'Grab an Augment Cleanser from Pogo or a -20% Limited-Time Shop offer before the Act boss.',
      imgUrl: cleanserItem?.imgUrl ?? null,
    });
  }

  if (ctx.round === 0) {
    stepsNow.push({
      id: 'r0-door-prize',
      priority: 'DO_NOW',
      title: 'Grab your Starting Room Door Prize & pick a Core Souvenir',
      detail: topSouvenirs[0]
        ? `Prioritize ${hero.name}'s Core Souvenirs like ${topSouvenirs.slice(0, 2).map((s) => s.souvenir.name).join(' or ')} so Souvenir Augments scale them all run.`
        : 'Pick a Core Souvenir early so Souvenir Augments can upgrade it throughout your run.',
      imgUrl: topSouvenirs[0]?.souvenir.imgUrl ?? null,
    });
  } else if (actNumber === 1) {
    if (primaryAntique?.baitComponent) {
      stepsNow.push({
        id: 'act1-bait',
        priority: 'BUY',
        title: `Buy ${primaryAntique.baitComponent.name} (${primaryAntique.baitComponent.cost}g) if offered`,
        detail: `Hold this 1 component in your inventory. Starting at Round ${primaryAntique.unlockRound}, it boosts ${primaryAntique.item.name} shop odds from ${primaryAntique.normalChancePct}% to ${primaryAntique.baitChancePct}%.`,
        imgUrl: primaryAntique.baitComponent.imgUrl,
      });
    }
    stepsNow.push({
      id: 'act1-lto-souvenir',
      priority: 'BUY',
      title: 'Always buy Limited-Time Souvenirs (-20% off)',
      detail: 'Limited-Time Offers cannot be pinned and give extra Souvenir Augment slots for the rest of the run.',
      imgUrl: topSouvenirs[0]?.souvenir.imgUrl ?? null,
    });
    stepsNow.push({
      id: 'act1-no-reroll',
      priority: 'AVOID',
      title: `Do NOT reroll the shop in Act 1 (${nextRerollCost}g+)`,
      detail: `Round ${ctx.round} shop items are capped at ${roundCfg.shopMaxItemCost.toLocaleString()}g. Save your gold for Act 2 when real Antiques and 4k-6k core items unlock.`,
    });
  } else if (actNumber === 2) {
    if (primaryAntique) {
      if (ctx.round >= primaryAntique.unlockRound) {
        stepsNow.push({
          id: 'act2-antique-live',
          priority: 'BUY',
          title: `Hunt ${primaryAntique.item.name} (${primaryAntique.item.cost.toLocaleString()}g) — unlocked now`,
          detail: primaryAntique.baitComponent
            ? `Hold ${primaryAntique.baitComponent.name} (${primaryAntique.baitComponent.cost}g) to boost odds to ${primaryAntique.baitChancePct}%. If ${primaryAntique.item.name} shows up and you are short on gold, PIN it.`
            : `If ${primaryAntique.item.name} appears in your shop, buy it or PIN it so you do not lose it.`,
          imgUrl: primaryAntique.item.imgUrl,
        });
      } else {
        stepsNow.push({
          id: 'act2-antique-prep',
          priority: 'SAVE',
          title: `Prep for ${primaryAntique.item.name} (unlocks Round ${primaryAntique.unlockRound})`,
          detail: primaryAntique.baitComponent
            ? `Pick up ${primaryAntique.baitComponent.name} (${primaryAntique.baitComponent.cost}g) before Round ${primaryAntique.unlockRound} and save gold so you can buy immediately.`
            : `Save gold until Round ${primaryAntique.unlockRound} when ${primaryAntique.item.name} enters the shop pool.`,
          imgUrl: primaryAntique.item.imgUrl,
        });
      }
    }
    stepsNow.push({
      id: 'act2-skip-trap',
      priority: 'AVOID',
      title: 'Never leave an affordable item you want unbought',
      detail: 'Leaving an item you can afford in the shop drops its future roll weight by 95%. Either buy it right away or click PIN.',
    });
    if (ctx.gold >= 3000) {
      stepsNow.push({
        id: 'act2-reroll-ok',
        priority: 'BUY',
        title: `1-2 rerolls are worth it here (${nextRerollCost}g next)`,
        detail: `You have ${ctx.gold.toLocaleString()}g and a ${roundCfg.shopMaxItemCost.toLocaleString()}g shop cap. Reroll only if you still have gold left to buy or pin your target.`,
      });
    } else {
      stepsNow.push({
        id: 'act2-save',
        priority: 'SAVE',
        title: `Hold gold for spikes (skip ${nextRerollCost}g rerolls while low)`,
        detail: 'Keep gold above 2,500g so you never miss a -20% Limited-Time Souvenir or your target Antique.',
      });
    }
  } else {
    if (ctx.round >= 14) {
      stepsNow.push({
        id: 'act3-finale',
        priority: 'DO_NOW',
        title: 'Round 14 Grand Finale: spend ALL remaining gold now',
        detail: `This is the final boss (Cogliacci). Buy Extra Lives (${lifePrice}g), finish any upgrade, or buy Augment Scrolls. Leftover gold has zero value after this wave.`,
      });
    } else {
      stepsNow.push({
        id: 'act3-finish',
        priority: 'BUY',
        title: primaryAntique
          ? `Finish ${primaryAntique.item.name} + late core items before Round 14`
          : 'Finish your final core items and stack defensive augments',
        detail: `Act 3 has the full ${roundCfg.shopMaxItemCost.toLocaleString()}g cap and highest Legendary Augment odds. Roll aggressively once you hold a component bait.`,
        imgUrl: primaryAntique?.item.imgUrl ?? null,
      });
      stepsNow.push({
        id: 'act3-boss-prep',
        priority: 'SAVE',
        title: 'Prioritize Magic Resist, BKB/Survivability & 3/3 Lives for Cogliacci',
        detail: 'Act 3 Elites and Cogliacci deal heavy magic burst. Take Zappy (+15% MR) and keep Extra Lives topped up.',
      });
    }
  }

  return {
    actNumber,
    actTitle,
    roundName: roundCfg.name,
    shopCap: roundCfg.shopMaxItemCost,
    lifePrice,
    nextRerollCost,
    stepsNow: stepsNow.slice(0, 4),
    primaryAntique,
    backupAntique,
    coreItems,
    topSouvenirs,
    topAugments,
    activeNpcs,
  };
}
