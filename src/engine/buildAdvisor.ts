import type { AugmentEntry, HeroEntry, MidwayDataset, ShopItemEntry, SouvenirEntry } from '../types/midway';
import { getEarliestShopRound, getRecipeComponentIds } from './shopAdvisor';

export interface HeroSouvenirGroups {
  corePool: SouvenirEntry[];
  flexPool: SouvenirEntry[];
}

export interface HeroAntiquePlan {
  item: ShopItemEntry;
  components: ShopItemEntry[];
  earliestRound: number;
  cheapestBait: ShopItemEntry | null;
  requiresShopRecipe: boolean;
}

export interface StrangeExchangeStep {
  phase: string;
  targetPoints: number;
  cumulativeCogs: number;
  priorityPerks: string[];
  why: string;
}

export function getHeroSouvenirs(dataset: MidwayDataset, hero: HeroEntry): HeroSouvenirGroups {
  const byId = new Map(dataset.souvenirs.map((s) => [s.id, s]));
  const corePool = hero.souvenirPool
    .map((id) => byId.get(id))
    .filter((s): s is SouvenirEntry => Boolean(s));
  const flexPool = hero.flexSouvenirPool
    .map((id) => byId.get(id))
    .filter((s): s is SouvenirEntry => Boolean(s));
  return { corePool, flexPool };
}

export function getHeroAntiques(dataset: MidwayDataset, hero: HeroEntry): HeroAntiquePlan[] {
  const itemById = new Map(dataset.items.map((i) => [i.id, i]));
  return hero.antiquePool
    .map((id) => itemById.get(id))
    .filter((i): i is ShopItemEntry => Boolean(i))
    .map((item) => {
      const components = [...new Set(getRecipeComponentIds(item).flat())]
        .map((cid) => itemById.get(cid))
        .filter((c): c is ShopItemEntry => Boolean(c));
      const cheapestBait = [...components].sort((a, b) => a.cost - b.cost)[0] ?? null;
      return {
        item,
        components,
        earliestRound: getEarliestShopRound(dataset, item.cost),
        cheapestBait,
        requiresShopRecipe: item.excludeInCraftables,
      };
    })
    .sort((a, b) => a.earliestRound - b.earliestRound || a.item.cost - b.item.cost);
}

export function getHeroAugments(dataset: MidwayDataset, hero: HeroEntry): {
  heroAugments: AugmentEntry[];
  generalAugments: AugmentEntry[];
  souvenirAugments: AugmentEntry[];
} {
  const heroAugments = dataset.augments.filter((a) => a.heroInternalName === hero.internalName);
  const generalAugments = dataset.augments.filter((a) => a.category === 'general');
  const groups = getHeroSouvenirs(dataset, hero);
  const compatibleSouvenirIds = new Set(
    [...groups.corePool, ...groups.flexPool].map((s) => s.id)
  );
  const souvenirAugments = dataset.augments.filter(
    (a) => a.category === 'souvenir' && (!a.souvenirId || compatibleSouvenirIds.has(a.souvenirId))
  );
  return { heroAugments, generalAugments, souvenirAugments };
}

export function cogsForPerkPoints(points: number): number {
  const n = Math.max(0, Math.min(80, Math.floor(points)));
  return n * 20 + n * (n - 1);
}

export function maxPointsForCogs(cogs: number): number {
  let pts = 0;
  while (pts < 80 && cogsForPerkPoints(pts + 1) <= cogs) {
    pts++;
  }
  return pts;
}

export const STRANGE_EXCHANGE_ROADMAP: StrangeExchangeStep[] = [
  {
    phase: '1. First Priority (Before Joker)',
    targetPoints: 6,
    cumulativeCogs: cogsForPerkPoints(6),
    priorityPerks: ['Resources line -> Extra Life (4th node)'],
    why: 'An extra life gives you room for a mistake before you need to spend shop gold on a refill.',
  },
  {
    phase: '2. Early power and shop options',
    targetPoints: 15,
    cumulativeCogs: cogsForPerkPoints(15),
    priorityPerks: ['Power -> Starting Augment', 'Resources -> Extra Life', 'Shop -> Extra Shop Slot'],
    why: 'A starting augment helps in the first room. One more shop slot gives you another chance to find a needed part without paying for a reroll.',
  },
  {
    phase: '3. Jester & Harlequin Progression',
    targetPoints: 30,
    cumulativeCogs: cogsForPerkPoints(30),
    priorityPerks: ['Shop -> Extra Limited Offer & Free Reroll', 'Fortune -> Legendary Augments (2x chance)', 'Survival -> Magic Resistance & Armor'],
    why: 'Extra offers and a free reroll give you more choices. Add resistance or armor if you lose lives before reaching the boss.',
  },
  {
    phase: '4. Puppet King & Insanity Endgame',
    targetPoints: 55,
    cumulativeCogs: cogsForPerkPoints(55),
    priorityPerks: ['Discounts -> Bigger Discounts & Cheaper Lives', 'Fortune -> Lucky Charm & Extra Augments', 'Role Capstone (Attack or Magic tree)'],
    why: 'Discounts leave more gold for later rounds. Choose Attack for a basic attack build or Magic if most of your damage comes from spells.',
  },
];
