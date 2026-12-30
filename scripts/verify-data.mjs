import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.resolve(__dirname, '..', 'public', 'data', 'midway-data.json');

function assert(cond, msg) {
  if (!cond) throw new Error(`DATA VERIFICATION FAILED: ${msg}`);
}

async function main() {
  const raw = await fs.readFile(DATA_PATH, 'utf8');
  const data = JSON.parse(raw);

  assert(data.meta && typeof data.meta.generatedAt === 'string', 'missing meta.generatedAt');
  assert(data.meta.totalRuns >= 100_000, `expected >= 100k runs, got ${data.meta.totalRuns}`);
  assert(data.meta.overallWinRate > 5 && data.meta.overallWinRate < 95, `suspicious winrate ${data.meta.overallWinRate}`);
  assert(Array.isArray(data.heroes) && data.heroes.length >= 28, `expected >= 28 heroes, got ${data.heroes?.length}`);

  for (const h of data.heroes) {
    assert(typeof h.id === 'number' && h.id > 0, `invalid hero id for ${h.name}`);
    assert(h.itemPool.length >= 8, `hero ${h.name} missing itemPool (${h.itemPool.length})`);
    assert(h.antiquePool.length >= 3, `hero ${h.name} missing antiquePool (${h.antiquePool.length})`);
    assert(h.souvenirPool.length >= 10, `hero ${h.name} missing souvenirPool (${h.souvenirPool.length})`);
    assert(h.flexSouvenirPool.length >= 10, `hero ${h.name} missing flexSouvenirPool (${h.flexSouvenirPool.length})`);
    assert(h.games > 0, `hero ${h.name} has 0 games`);
  }

  assert(Array.isArray(data.synergies) && data.synergies.length >= 200, `expected >= 200 pair synergies, got ${data.synergies?.length}`);
  assert(Array.isArray(data.topTeams) && data.topTeams.length >= 5, `expected >= 5 top teams, got ${data.topTeams?.length}`);
  assert(Array.isArray(data.souvenirs) && data.souvenirs.length >= 150, `expected >= 150 souvenirs, got ${data.souvenirs?.length}`);
  assert(Array.isArray(data.augments) && data.augments.length >= 500, `expected >= 500 augments, got ${data.augments?.length}`);

  const linkedSouvenirs = data.souvenirs.filter((s) => s.augmentIds.length > 0).length;
  assert(linkedSouvenirs >= 80, `expected >= 80 souvenirs linked to augments, got ${linkedSouvenirs}`);

  const populatedAugments = data.augments.filter(
    (a) => typeof a.description === 'string' && a.description.trim().length > 0 && Object.keys(a.values ?? {}).length > 0
  ).length;
  const heroAugments = data.augments.filter((a) => a.category === 'hero');
  const populatedHeroAugments = heroAugments.filter(
    (a) => typeof a.description === 'string' && a.description.trim().length > 0 && Object.keys(a.values ?? {}).length > 0
  ).length;
  assert(
    populatedHeroAugments >= Math.floor(heroAugments.length * 0.95),
    `hero augments missing values/descriptions: ${populatedHeroAugments}/${heroAugments.length}`
  );
  assert(
    populatedAugments >= Math.floor(data.augments.length * 0.95),
    `augments missing values/descriptions: ${populatedAugments}/${data.augments.length}`
  );

  const itemsById = new Map(data.items.map((item) => [item.id, item]));
  assert(itemsById.size === data.items.length, 'duplicate item id');
  const checked = new Set();
  const visiting = new Set();
  function verifyItem(item) {
    if (checked.has(item.id)) return;
    assert(!visiting.has(item.id), `circular recipe at ${item.id}`);
    assert(item.id && item.id !== 'item_', 'corrupt blank item id');
    assert(typeof item.name === 'string' && item.name.trim().length > 0, `item ${item.id} has empty name`);
    assert(Number.isFinite(item.cost) && item.cost >= 0, `invalid item cost for ${item.id}`);
    visiting.add(item.id);
    for (const recipe of item.recipes) {
      assert(Number.isFinite(recipe.recipeCost) && recipe.recipeCost >= 0, `invalid fee for ${recipe.recipeId}`);
      assert(recipe.components.length > 0, `empty recipe for ${item.id}`);
    }
    for (const cid of [...item.components, ...item.recipes.flatMap((recipe) => recipe.components)]) {
      const component = itemsById.get(cid);
      assert(component, `item ${item.id} references missing component "${cid}"`);
      verifyItem(component);
    }
    visiting.delete(item.id);
    checked.add(item.id);
  }
  for (const item of data.items) verifyItem(item);
  for (const npc of data.eventNpcs) {
    for (const offer of npc.offers) {
      for (const id of offer.itemIds ?? []) {
        assert(itemsById.has(id), `${npc.name} offer ${offer.id} references missing item ${id}`);
      }
    }
  }
  const reward = (npcId, offerId) => {
    const offer = data.eventNpcs.find((npc) => npc.id === npcId)?.offers.find((entry) => entry.id === offerId);
    return itemsById.get(offer?.itemIds?.[0]);
  };
  const egg = reward('eggmund', 'take_egg');
  if (!egg?.values.heal_suppression_pct) console.warn('Missing Fragile Egg healing penalty');
  const condition = reward('asmodeal', 'unwavering_condition');
  for (const stat of ['max_health', 'magic_resist', 'status_resist', 'bonus_all_stats']) {
    if (!condition?.values[stat]) console.warn(`Missing Unwavering Condition ${stat}`);
  }

  for (const b of data.blessings) {
    assert(!/[{}]/.test(b.description), `blessing ${b.id} has unresolved token: ${b.description}`);
  }

  const antiques = data.items.filter((i) => i.isAntique);
  assert(antiques.length >= 20, `expected >= 20 antiques, got ${antiques.length}`);
  for (const a of antiques) {
    assert(typeof a.description === 'string' && a.description.trim().length > 0, `antique ${a.name} has empty description`);
  }
  for (const it of data.items) {
    assert(!/\.\d{4,}/.test(it.description), `item ${it.name} has unformatted float: ${it.description}`);
  }
  for (const s of data.souvenirs) {
    assert(!/\.\d{4,}/.test(s.description), `souvenir ${s.name} has unformatted float: ${s.description}`);
    assert(!/[.!?]\s*·\s*/.test(s.description), `souvenir ${s.name} has double punctuation: ${s.description}`);
  }
  assert(data.shopConfig.upgradeWeightMultiplier > 1, 'missing shopConfig.upgradeWeightMultiplier');
  assert(data.shopConfig.skippedAffordableWeightMultiplier > 0 && data.shopConfig.skippedAffordableWeightMultiplier < 1, 'invalid skippedAffordableWeightMultiplier');
  assert(Array.isArray(data.rounds) && data.rounds.length >= 15, `expected 15 rounds, got ${data.rounds?.length}`);
  assert(!/sideshow/i.test(data.rounds[4].name), `Round 4 (Act 1 Boss) mislabeled as "${data.rounds[4].name}"`);
  assert(/sideshow/i.test(data.rounds[5].name), `Round 5 (Bonus) mislabeled as "${data.rounds[5].name}"`);
  assert(/cogliacci|finale|final/i.test(data.rounds[14].name), `Round 14 mislabeled as "${data.rounds[14].name}"`);
  assert(Array.isArray(data.eventNpcs) && data.eventNpcs.length >= 14, `expected >= 14 eventNpcs, got ${data.eventNpcs?.length}`);

  const publicDir = path.resolve(__dirname, '..', 'public');
  const checkImg = async (label, url) => {
    assert(typeof url === 'string' && url.trim().length > 0, `${label} is missing imgUrl`);
    if (url.startsWith('./')) {
      const localPath = path.join(publicDir, url.slice(2));
      await fs.access(localPath).catch(() => {
        throw new Error(`DATA VERIFICATION FAILED: ${label} local icon missing at ${localPath}`);
      });
    }
  };
  for (const it of data.items) await checkImg(`item ${it.id}`, it.imgUrl);
  for (const s of data.souvenirs) await checkImg(`souvenir ${s.id}`, s.imgUrl);
  for (const a of data.augments) await checkImg(`augment ${a.id}`, a.imgUrl);
  for (const n of data.eventNpcs) await checkImg(`npc ${n.id}`, n.imgUrl);

  console.log(
    `VERIFIED: ${data.heroes.length} heroes | ${data.meta.totalRuns.toLocaleString()} runs | ` +
      `${antiques.length} antiques | ${data.items.length} items | ${data.souvenirs.length} souvenirs | ` +
      `${populatedHeroAugments}/${heroAugments.length} hero augments populated | ${data.eventNpcs.length} NPCs | ${data.rounds.length} rounds`
  );
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
