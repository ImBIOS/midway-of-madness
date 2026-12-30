import type { MidwayDataset, ShopItemEntry } from '../types/midway';

export type RecipeFee =
  | { kind: 'explicit'; gold: number }
  | { kind: 'inferred'; gold: number }
  | { kind: 'none' }
  | { kind: 'unknown' };

export interface RecipeOption {
  fee: RecipeFee;
  parts: RecipePart[];
  partsTotal?: number;
}

export type RecipePart = { id: string; name: string; quantity: number } & (
  | { status: 'crafted'; item: ShopItemEntry; options: RecipeOption[] }
  /** `recipe` is a purchasable recipe scroll that the source lists as a part. */
  | { status: 'base' | 'recipe' | 'disabled'; item: ShopItemEntry }
  | { status: 'unlisted-upgrade'; item: ShopItemEntry }
  | { status: 'cycle'; item: ShopItemEntry }
  | { status: 'unknown' }
);

type ItemIndex = ReadonlyMap<string, ShopItemEntry>;

const indexCache = new WeakMap<ShopItemEntry[], ItemIndex>();

function getItemIndex(dataset: MidwayDataset): ItemIndex {
  let index = indexCache.get(dataset.items);
  if (!index) {
    index = new Map(dataset.items.map((i) => [i.id, i]));
    indexCache.set(dataset.items, index);
  }
  return index;
}

export function getUpgradeLevel(item: ShopItemEntry): string | null {
  const match = /^item_(.+)_(\d+)$/.exec(item.id);
  const nameKey = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  return match && match[1] === nameKey ? match[2] : null;
}

export function getItemDisplayName(item: ShopItemEntry): string {
  const level = getUpgradeLevel(item);
  return level ? `${item.name} (level ${level})` : item.name;
}

const isRecipeScroll = (id: string) => id.startsWith('item_recipe_');

function getRecipeSources(item: ShopItemEntry): Array<{ components: string[]; listedFee: number | null }> {
  if (item.recipes.length > 0) {
    return item.recipes.map((r) => ({ components: r.components, listedFee: r.recipeCost }));
  }
  return item.components.length > 0 ? [{ components: item.components, listedFee: null }] : [];
}

function getFee(
  item: ShopItemEntry,
  components: string[],
  listedFee: number | null,
  index: ItemIndex
): RecipeFee {
  if (listedFee !== null) {
    return listedFee === 0 && components.some(isRecipeScroll)
      ? { kind: 'none' }
      : { kind: 'explicit', gold: listedFee };
  }

  let partsCost = 0;
  for (const id of components) {
    const part = index.get(id);
    if (!part) return { kind: 'unknown' };
    partsCost += part.cost;
  }
  const gap = item.cost - partsCost;
  if (gap < 0) return { kind: 'unknown' };
  return gap === 0 ? { kind: 'none' } : { kind: 'inferred', gold: gap };
}

function expandPart(id: string, quantity: number, index: ItemIndex, path: ReadonlySet<string>): RecipePart {
  const item = index.get(id);
  if (!item) return { id, name: `Unknown item (${id || 'no id'})`, quantity, status: 'unknown' };

  const base = { id, name: getItemDisplayName(item), quantity, item };
  if (path.has(id)) return { ...base, status: 'cycle' };
  if (item.recipeDisabled) return { ...base, status: 'disabled' };
  if (isRecipeScroll(id)) return { ...base, status: 'recipe' };

  const options = expandOptions(item, index, path);
  if (options.length > 0) return { ...base, status: 'crafted', options };
  return { ...base, status: getUpgradeLevel(item) ? 'unlisted-upgrade' : 'base' };
}

function expandOptions(item: ShopItemEntry, index: ItemIndex, path: ReadonlySet<string>): RecipeOption[] {
  const nextPath = new Set(path).add(item.id);
  return getRecipeSources(item).map(({ components, listedFee }) => {
    const quantities = new Map<string, number>();
    for (const id of components) quantities.set(id, (quantities.get(id) ?? 0) + 1);
    const partsTotal = listedFee === null || components.some((id) => !index.has(id))
      ? undefined
      : components.reduce((total, id) => total + index.get(id)!.cost, listedFee);
    return {
      fee: getFee(item, components, listedFee, index),
      parts: [...quantities].map(([id, quantity]) => expandPart(id, quantity, index, nextPath)),
      partsTotal: partsTotal === item.cost ? undefined : partsTotal,
    };
  });
}

export function expandItemRecipe(dataset: MidwayDataset, item: ShopItemEntry): RecipePart {
  const index = getItemIndex(dataset);
  return expandPart(item.id, 1, index.has(item.id) ? index : new Map(index).set(item.id, item), new Set());
}

export function itemMatchesSearch(dataset: MidwayDataset, item: ShopItemEntry, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (!q || item.description.toLowerCase().includes(q)) return true;

  const index = getItemIndex(dataset);
  const visited = new Set([item.id]);
  for (const id of visited) {
    const part = id === item.id ? item : index.get(id);
    if ((part ? getItemDisplayName(part) : id).toLowerCase().includes(q)) return true;
    if (!part) continue;
    for (const source of getRecipeSources(part)) source.components.forEach((c) => visited.add(c));
  }
  return false;
}
