export type PrimaryAttr = 'str' | 'agi' | 'int' | 'all';
export type AttackType = 'Melee' | 'Ranged';
export type HeroTier = 'S' | 'A' | 'B' | 'C' | 'D';
export type RoleTag = 'Frontline' | 'Boss DPS' | 'Wave Clear' | 'Support' | 'Control';
export type DifficultyLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface DatasetMeta {
  generatedAt: string;
  valveCommitSha: string;
  valveCommitDate: string;
  patchLabel: string;
  opendotaMaxMatchId: number;
  matchWindowSize: number;
  totalRuns: number;
  totalWins: number;
  overallWinRate: number;
  highRankRuns: number;
  highRankWins: number;
  highRankWinRate: number;
  avgWinDurationSec: number;
  dataRangeStart: number;
  dataRangeEnd: number;
  sources: string[];
}

export interface HeroEntry {
  id: number;
  internalName: string;
  slug: string;
  name: string;
  primaryAttr: PrimaryAttr;
  attackType: AttackType;
  portraitUrl: string;
  isFree: boolean;
  unlockCostCogs: number;
  roles: RoleTag[];
  games: number;
  wins: number;
  winRate: number;
  pickRate: number;
  highRankGames: number;
  highRankWins: number;
  highRankWinRate: number;
  avgWinDurationSec: number;
  strengthDelta: number;
  tier: HeroTier;
  itemPool: string[];
  antiquePool: string[];
  souvenirPool: string[];
  flexSouvenirPool: string[];
  limitedTimeUpgrades: Record<string, string>;
}

export interface PairSynergy {
  heroA: number;
  heroB: number;
  games: number;
  wins: number;
  winRate: number;
  synergyLift: number;
}

export interface TeamComp {
  heroIds: number[];
  games: number;
  wins: number;
  winRate: number;
  avgWinDurationSec: number;
}

export interface SouvenirEntry {
  id: string;
  name: string;
  description: string;
  imgUrl: string | null;
  heroInternalName: string | null;
  restriction: string | null;
  activatable: boolean;
  disabled: boolean;
  cost: number;
  values: Record<string, string>;
  augmentIds: string[];
}

export interface AugmentEntry {
  id: string;
  name: string;
  description: string;
  imgUrl: string | null;
  category: 'hero' | 'general' | 'souvenir' | 'event_npc';
  heroInternalName: string | null;
  souvenirId: string | null;
  pool: string;
  supportAbility: string | null;
  maxUpgradeLevel: number;
  isEldritchCapable: boolean;
  values: Record<string, string>;
}

export interface ItemRecipe {
  recipeId: string;
  recipeCost: number;
  components: string[];
}

export interface ShopItemEntry {
  id: string;
  name: string;
  description: string;
  cost: number;
  imgUrl: string | null;
  isAntique: boolean;
  excludeInCraftables: boolean;
  recipes: ItemRecipe[];
  recipeDisabled?: boolean;
  eventOnly?: boolean;
  components: string[];
  buildsInto: string[];
  eligibleHeroes: string[];
  values: Record<string, string>;
  isLimitedTimePool: boolean;
}

export interface RoundConfig {
  round: number;
  act: 1 | 2 | 3;
  name: string;
  isBoss: boolean;
  isBonus: boolean;
  perPlayerGoldPool: number;
  perPlayerXpPool: number;
  shopMinItemCost: number;
  shopMaxItemCost: number;
  rerollBaseCost: number;
  maxAffixLevelRoll: number | null;
  hasShopkeeper: boolean;
  hasCrumpySouvenir: boolean;
  encounters: string[];
}

export interface ShopConfig {
  maxRegularItems: number;
  numDiscountedItems: number;
  numEnchantmentScrolls: number;
  numLimitedTimeOffers: number;
  priceDiscountPct: number;
  limitedTimeDiscountPct: number;
  upgradeWeightMultiplier: number;
  completableRecipeWeightMultiplier: number;
  excludedCraftableRecipeWeightMultiplier: number;
  notAffordableWeightMultiplier: number;
  notAffordableRerollWeightMultiplier: number;
  alreadySeenNotBoughtWeightMultiplier: number;
  skippedAffordableWeightMultiplier: number;
  lowCostUpgradedWeightMultiplier: number;
  lowCostThresholdPct: number;
  antiqueWeightMultiplier: number;
  antiqueUpgradeEffectiveness: number;
  baseLegendaryAffixChance: number;
  escalatingLegendaryAffixChance: number;
  rareAffixChance: number;
  uncommonAffixChance: number;
  enchantmentScrollPriceMultiplier: number;
  limitedTimeMaxCostPctOfGold: number;
  limitedTimeLateRoundStart: number;
  limitedTimeLateRoundMinItemCost: number;
  limitedTimeSlotWeights: Record<string, number>;
  lifeBasePrice: number;
  lifePriceIncreasePerAscension: number;
  lifeMaxPrice: number;
  rerollEscalatingCost: number;
  rerollQuadraticCost: number;
  tomeStartingCost: number;
  tomeEscalatingCost: number;
  eventNpcGoldBase: number;
  eventNpcGoldIncrement: number;
  affixRollWeights: {
    ability: number;
    shardScepterAbility: number;
    innate: number;
    souvenir: number;
    increasedPerAffix: number;
    increasedForShardScepter: number;
  };
}

export interface EventNpcOffer {
  id: string;
  label: string;
  description: string;
  affixId?: string;
  itemIds?: string[];
  values?: Record<string, string>;
}

export interface EventNpcEntry {
  id: string;
  internalId: string;
  name: string;
  subtitle: string;
  imgUrl: string | null;
  spawnType: 'vip_objective' | 'scheduled_group' | 'scheduled_guaranteed' | 'secret' | 'boss_reward';
  spawnChancePct: number;
  spawnRounds: number[];
  minAscensionLevel: number;
  returnVisitDelay: number | null;
  offers: EventNpcOffer[];
}

export interface BlessingInfo {
  id: string;
  name: string;
  description: string;
  category: string;
}

export interface PatchNote {
  dateLabel: string;
  notes: string[];
}

export interface MidwayDataset {
  inventories?: import("../engine/inventoryRanks").Inventories;
  meta: DatasetMeta;
  heroes: HeroEntry[];
  synergies: PairSynergy[];
  topTeams: TeamComp[];
  avoidTeams: TeamComp[];
  souvenirs: SouvenirEntry[];
  augments: AugmentEntry[];
  items: ShopItemEntry[];
  shopConfig: ShopConfig;
  rounds: RoundConfig[];
  eventNpcs: EventNpcEntry[];
  blessings: BlessingInfo[];
  recentChanges: PatchNote[];
}

export interface RunContext {
  heroInternalName: string;
  difficulty: DifficultyLevel;
  round: number;
  gold: number;
  lives: number;
  maxLives: number;
  hasEldritchCurse: boolean;
  rerollsUsedThisRound: number;
}
