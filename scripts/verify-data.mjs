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

  const linkedSouvenirs = data.souvenirs.filter((s) => s.augmentIds.length > 0).length;
  assert(linkedSouvenirs >= 80, `expected >= 80 souvenirs linked to augments, got ${linkedSouvenirs}`);

  assert(Array.isArray(data.synergies) && data.synergies.length >= 200, `expected >= 200 pair synergies, got ${data.synergies?.length}`);
  assert(Array.isArray(data.topTeams) && data.topTeams.length >= 5, `expected >= 5 top teams, got ${data.topTeams?.length}`);
  assert(Array.isArray(data.souvenirs) && data.souvenirs.length >= 150, `expected >= 150 souvenirs, got ${data.souvenirs?.length}`);
  assert(Array.isArray(data.augments) && data.augments.length >= 500, `expected >= 500 augments, got ${data.augments?.length}`);

  const antiques = data.items.filter((i) => i.isAntique);
  assert(antiques.length >= 20, `expected >= 20 antiques, got ${antiques.length}`);
  assert(data.shopConfig.upgradeWeightMultiplier > 1, 'missing shopConfig.upgradeWeightMultiplier');
  assert(data.shopConfig.skippedAffordableWeightMultiplier > 0 && data.shopConfig.skippedAffordableWeightMultiplier < 1, 'invalid skippedAffordableWeightMultiplier');
  assert(Array.isArray(data.rounds) && data.rounds.length >= 14, `expected >= 14 rounds, got ${data.rounds?.length}`);
  assert(Array.isArray(data.eventNpcs) && data.eventNpcs.length >= 14, `expected >= 14 eventNpcs, got ${data.eventNpcs?.length}`);

  console.log(
    `VERIFIED: ${data.heroes.length} heroes | ${data.meta.totalRuns.toLocaleString()} runs | ` +
      `${antiques.length} antiques | ${data.souvenirs.length} souvenirs | ${data.augments.length} augments | ` +
      `${data.eventNpcs.length} NPCs | ${data.rounds.length} rounds`
  );
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
