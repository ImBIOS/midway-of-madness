import fs from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ItemRecipeTree } from '../../components/ItemRecipeTree';
import { ItemsAntiquesView } from '../../components/ItemsAntiquesView';
import type { ItemRecipe, MidwayDataset, ShopItemEntry } from '../../types/midway';
import { itemMatchesSearch } from '../itemRecipes';

const real: MidwayDataset = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'public', 'data', 'midway-data.json'), 'utf8')
);
const realItem = (id: string) => real.items.find((i) => i.id === id)!;

function makeItem(id: string, cost: number, extra: Partial<ShopItemEntry> = {}): ShopItemEntry {
  return {
    id: `item_${id}`,
    name: id,
    description: '',
    cost,
    imgUrl: `https://img.test/${id}.png`,
    isAntique: false,
    excludeInCraftables: false,
    recipes: [],
    components: [],
    buildsInto: [],
    eligibleHeroes: [],
    values: {},
    isLimitedTimePool: false,
    ...extra,
  };
}
const recipe = (recipeCost: number, ...components: string[]): ItemRecipe => ({
  recipeId: 'item_recipe_test',
  recipeCost,
  components,
});
const withItems = (...items: ShopItemEntry[]): MidwayDataset => ({ ...real, items });

const html = (dataset: MidwayDataset, item: ShopItemEntry, compact = false) =>
  renderToStaticMarkup(<ItemRecipeTree dataset={dataset} item={item} compact={compact} />);
const text = (markup: string) =>
  markup.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|').replace(/&#x27;/g, "'");
const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;

const examples = withItems(
  makeItem('dc_apex', 7800, { name: "Apex", recipes: [recipe(3000, "item_dc_vambrace", "item_reaver"), recipe(3000, "item_dc_vambrace", "item_mystic_staff"), recipe(3000, "item_dc_vambrace", "item_eagle")] }),
  makeItem('dc_vambrace', 2000, { name: "Vambrace", recipes: [recipe(990, "item_bracer", "item_bracer"), recipe(990, "item_null_talisman", "item_null_talisman"), recipe(990, "item_wraith_band", "item_wraith_band")] }),
  makeItem('bracer', 505, { name: "Bracer", recipes: [recipe(210, "item_circlet", "item_gauntlets")] }),
  makeItem('circlet', 155, { name: "Circlet" }),
  makeItem('gauntlets', 140, { name: "Gauntlets of Strength" }),
  makeItem('null_talisman', 505, { name: "Null Talisman", recipes: [recipe(210, "item_circlet", "item_mantle")] }),
  makeItem('mantle', 140, { name: "Mantle of Intelligence" }),
  makeItem('wraith_band', 505, { name: "Wraith Band", recipes: [recipe(210, "item_circlet", "item_slippers")] }),
  makeItem('slippers', 140, { name: "Slippers of Agility" }),
  makeItem('reaver', 2800, { name: "Reaver" }),
  makeItem('mystic_staff', 2800, { name: "Mystic Staff" }),
  makeItem('eagle', 2800, { name: "Eaglesong" }),
  makeItem('dagon_5', 7400, { name: "Dagon", recipes: [recipe(0, "item_dagon_4", "item_recipe_dagon")] }),
  makeItem('dagon_4', 6300, { name: "Dagon", recipes: [recipe(0, "item_dagon_3", "item_recipe_dagon")] }),
  makeItem('dagon_3', 5200, { name: "Dagon", recipes: [recipe(0, "item_dagon_2", "item_recipe_dagon")] }),
  makeItem('dagon_2', 4100, { name: "Dagon", recipes: [recipe(0, "item_dagon", "item_recipe_dagon")] }),
  makeItem('dagon', 3000, { name: "Dagon", recipes: [recipe(1100, "item_point_booster", "item_crown", "item_wizard_hat")] }),
  makeItem('point_booster', 1200, { name: "Point Booster" }),
  makeItem('crown', 450, { name: "Crown" }),
  makeItem('wizard_hat', 250, { name: "Wizard Hat" }),
  makeItem('recipe_dagon', 1100, { name: "Dagon Recipe" }),
  makeItem('power_treads', 1400, { name: "Power Treads", recipes: [recipe(0, "item_boots", "item_gloves", "item_belt_of_strength"), recipe(0, "item_boots", "item_gloves", "item_robe"), recipe(0, "item_boots", "item_gloves", "item_boots_of_elves")] }),
  makeItem('boots', 500, { name: "Boots of Speed" }),
  makeItem('gloves', 450, { name: "Gloves of Haste" }),
  makeItem('belt_of_strength', 450, { name: "Belt of Strength" }),
  makeItem('robe', 450, { name: "Robe of the Magi" }),
  makeItem('boots_of_elves', 450, { name: "Band of Elvenskin" }),
  makeItem('buckler', 425, { name: "Buckler", recipeDisabled: true }),
  makeItem('dc_paladin_sword', 4950, { name: "Paladin Sword", recipes: [recipe(1000, "item_sange", "item_vampire_fangs")] }),
  makeItem('sange', 2000, { name: "Sange", recipes: [recipe(550, "item_ogre_axe", "item_belt_of_strength")] }),
  makeItem('ogre_axe', 1000, { name: "Ogre Axe" }),
  makeItem('vampire_fangs', 1850, { name: "Vampire Fangs", recipes: [recipe(300, "item_lifesteal", "item_voodoo_mask")] }),
  makeItem('lifesteal', 900, { name: "Morbid Mask" }),
  makeItem('voodoo_mask', 650, { name: "Voodoo Mask" }),
  makeItem('dc_trident', 7000, { name: "Trident", recipes: [recipe(1000, "item_kaya", "item_sange", "item_yasha"), recipe(1000, "item_kaya_and_sange", "item_yasha"), recipe(1000, "item_sange_and_yasha", "item_kaya"), recipe(1000, "item_yasha_and_kaya", "item_sange")] }),
  makeItem('kaya', 2000, { name: "Kaya", recipes: [recipe(550, "item_staff_of_wizardry", "item_robe")] }),
  makeItem('staff_of_wizardry', 1000, { name: "Staff of Wizardry" }),
  makeItem('yasha', 2000, { name: "Yasha", recipes: [recipe(550, "item_blade_of_alacrity", "item_boots_of_elves")] }),
  makeItem('blade_of_alacrity', 1000, { name: "Blade of Alacrity" }),
  makeItem('kaya_and_sange', 4000, { name: "Kaya and Sange", recipes: [recipe(0, "item_kaya", "item_sange")] }),
  makeItem('sange_and_yasha', 4000, { name: "Sange and Yasha", recipes: [recipe(0, "item_sange", "item_yasha")] }),
  makeItem('yasha_and_kaya', 4000, { name: "Yasha and Kaya", recipes: [recipe(0, "item_yasha", "item_kaya")] }),
);
const example = (id: string) => examples.items.find((i) => i.id === id)!;

describe('ItemRecipeTree with fixed recipe examples', () => {
  it.each([false, true])('shows every Apex alternative down to the base items (compact=%s)', (compact) => {
    const out = text(html(examples, example('item_dc_apex'), compact)).replace(/\|/g, '');
    for (const name of ['Reaver', 'Mystic Staff', 'Eaglesong']) expect(count(out, name)).toBe(1);
    // Three Apex recipes, each with a Vambrace that itself has three recipes.
    expect(count(out, 'Vambrace')).toBe(3);
    expect(count(out, 'Recipe 1 of 3')).toBe(4);
    expect(count(out, 'OR Recipe 3 of 3')).toBe(4);
    for (const name of ['2× Bracer', '2× Null Talisman', '2× Wraith Band']) expect(count(out, name)).toBe(3);
    expect(count(out, 'Gauntlets of Strength')).toBe(3);
    expect(out).toContain('+ Recipe 3,000g');
  });

  it('follows every Dagon upgrade down to the level one ingredients', () => {
    const out = text(html(examples, example('item_dagon_5'))).replace(/\|/g, '');
    for (const level of [4, 3, 2]) expect(out).toContain(`Dagon (level ${level})`);
    for (const part of ['Point Booster', 'Crown', 'Wizard Hat']) expect(out).toContain(part);
    expect(count(out, 'Dagon Recipe')).toBe(4);
    expect(out).not.toMatch(/not in game data|inferred/);
  });

  it('preserves each Power Treads option and marks obsolete recipes', () => {
    const treads = text(html(examples, example('item_power_treads')));
    expect(count(treads, 'Boots of Speed')).toBe(3);
    for (const part of ['Belt of Strength', 'Robe of the Magi', 'Band of Elvenskin']) {
      expect(count(treads, part)).toBe(1);
    }
    expect(text(html(examples, example('item_buckler')))).toContain('recipe as disabled');
  });

  it('flags a discrepancy between the parts total and the listed price', () => {
    const sword = example('item_dc_paladin_sword');
    const total = sword.recipes[0].components.reduce((n, id) => n + example(id).cost, sword.recipes[0].recipeCost);
    const out = text(html(examples, sword));
    expect(total).not.toBe(sword.cost);
    expect(out).toContain(`Parts and fee total ${total.toLocaleString()}g. The listed item price differs.`);
  });

  it('separates the four Trident recipes', () => {
    const out = text(html(examples, example('item_dc_trident')));
    expect(count(out, 'OR ')).toBe(3);
    expect(out).toContain('Recipe 4 of 4');
    expect(count(out, '+ Recipe 1,000g')).toBe(4);
  });

});

describe('ItemRecipeTree with the shipped dataset', () => {
  it('renders every item with span and img only, so it is valid inside a button', () => {
    for (const item of real.items) {
      const tags = new Set([...html(real, item, true).matchAll(/<([a-z]+)/g)].map((m) => m[1]));
      expect([...tags].filter((t) => t !== 'span' && t !== 'img'), item.id).toEqual([]);
    }
  });

  it('never leaves a known component unexpanded', () => {
    for (const item of real.items) {
      const out = text(html(real, item)).replace(/\|/g, '');
      expect(out, item.id).not.toMatch(/Unknown item|loops back/);
      const seen = new Set<string>();
      const visit = (current: ShopItemEntry) => {
        for (const id of [...current.components, ...current.recipes.flatMap((r) => r.components)]) {
          if (seen.has(id)) continue;
          seen.add(id);
          expect(out, `${item.id} should show ${id}`).toContain(realItem(id).name);
          visit(realItem(id));
        }
      };
      visit(item);
    }
  });
});

describe('ItemRecipeTree fees and statuses', () => {
  const a = makeItem('Alpha', 100);
  const b = makeItem('Beta', 200);

  it('labels a listed fee as a recipe and an unlisted difference as inferred', () => {
    const listed = makeItem('Listed', 999, { recipes: [recipe(50, a.id, b.id)] });
    const unlisted = makeItem('Unlisted', 450, { components: [a.id, b.id] });
    const data = withItems(a, b, listed, unlisted);
    expect(text(html(data, listed))).toContain('+ Recipe 50g');
    expect(html(data, listed)).not.toContain('inferred');
    expect(text(html(data, unlisted))).toContain('+ 150g inferred price gap');
    expect(text(html(data, unlisted))).not.toContain('Recipe 150g');
  });

  it('adds no fee when the parts explain the whole price', () => {
    const exact = makeItem('Exact', 300, { components: [a.id, b.id] });
    expect(text(html(withItems(a, b, exact), exact))).not.toMatch(/recipe|gap/i);
  });

  it('shows a recipe scroll as a priced part and does not also claim there is no fee', () => {
    const scroll = makeItem('Scroll', 75, { id: 'item_recipe_wand' });
    const upgraded = makeItem('Upgraded', 175, { recipes: [recipe(0, a.id, scroll.id)] });
    const free = makeItem('Free', 100, { recipes: [recipe(0, a.id)] });
    const data = withItems(a, scroll, upgraded, free);
    const out = text(html(data, upgraded)).replace(/\|/g, '');
    expect(out).toContain('Scroll 75g · recipe scroll');
    expect(out).not.toContain('No recipe fee');
    expect(text(html(data, free))).toContain('No recipe fee');
  });

  it('does not guess a fee when a part is missing or costs more than the item', () => {
    const missing = makeItem('Missing', 900, { components: [a.id, 'item_ghost'] });
    const cheap = makeItem('Cheap', 50, { components: [a.id] });
    const data = withItems(a, missing, cheap);
    const out = text(html(data, missing));
    expect(out).toContain('Unknown item (item_ghost)');
    expect(out).toContain('Recipe fee unknown');
    expect(out).not.toContain('gap');
    expect(text(html(data, cheap))).toContain('Recipe fee unknown');
  });

  it('counts duplicate parts and shows icon, price and base status', () => {
    const pair = makeItem('Pair', 200, { components: [a.id, a.id] });
    const out = html(withItems(a, pair), pair);
    expect(text(out).replace(/\|/g, '')).toContain('2× Alpha 100g each · base');
    expect(out).toContain('src="https://img.test/Alpha.png"');
  });

  it('stops at a cycle and still shows the parts beside it', () => {
    const x = makeItem('Xray', 500, { components: ['item_Yankee'] });
    const y = makeItem('Yankee', 400, { components: ['item_Xray', a.id] });
    const out = text(html(withItems(a, x, y), x)).replace(/\|/g, '');
    expect(count(out, 'loops back')).toBe(1);
    expect(out).toContain('Alpha');
  });

  it('expands a part shared by two branches in both of them', () => {
    const shared = makeItem('Shared', 100, { components: [a.id] });
    const left = makeItem('Left', 100, { components: [shared.id] });
    const right = makeItem('Right', 100, { components: [shared.id] });
    const top = makeItem('Top', 200, { components: [left.id, right.id] });
    const out = text(html(withItems(a, shared, left, right, top), top));
    expect(count(out, 'Alpha')).toBe(2);
    expect(out).not.toContain('loops back');
  });

  it('says when an item is base, and does not call an unlisted upgrade base', () => {
    const dagon = makeItem('Dagon', 7400, { id: 'item_dagon_5' });
    const user = makeItem('User', 7400, { components: [dagon.id] });
    const data = withItems(a, dagon, user);
    expect(text(html(data, a))).toContain('Base item');
    expect(text(html(data, user))).toContain('recipe not in game data');
    expect(text(html(data, user))).not.toContain('· base');
  });
});

describe('itemMatchesSearch', () => {
  it('matches parts nested inside alternative recipes', () => {
    // Null Talisman is only in the second Vambrace recipe, two levels below Apex.
    expect(itemMatchesSearch(examples, example('item_dc_apex'), ' mantle of INT ')).toBe(true);
    expect(itemMatchesSearch(examples, example('item_dc_apex'), 'hyperstone')).toBe(false);
  });

  it('terminates on cycles and matches unknown ids', () => {
    const x = makeItem('Xray', 1, { components: ['item_Yankee'] });
    const y = makeItem('Yankee', 1, { components: ['item_Xray', 'item_ghost'] });
    const data = withItems(x, y);
    expect(itemMatchesSearch(data, x, 'ghost')).toBe(true);
    expect(itemMatchesSearch(data, x, 'zulu')).toBe(false);
  });
});

describe('ItemsAntiquesView', () => {
  it('offers the full catalogue and explains bait advice', () => {
    const hero = real.heroes.find((h) => h.antiquePool.length > 0)!;
    const out = text(
      renderToStaticMarkup(
        <ItemsAntiquesView dataset={real} activeHero={hero} trackedTargets={[]} onTrackAndOpenShop={() => {}} />
      )
    ).replace(/\|/g, '');
    expect(out).toContain(`All Items (${real.items.length})`);
    expect(count(out, 'Full Recipe')).toBe(hero.antiquePool.length);
    expect(count(out, 'Best bait:')).toBe(count(out, 'Owning a direct component multiplies'));
    expect(count(out, 'Best bait:')).toBeGreaterThan(0);
  });
});
