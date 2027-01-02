import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { add, empty, indexes, type Catalog, type Snapshot } from './aggregate';
import { api, candidate, extract, type Match, type Row } from './source';

type Batch = { after: number; through: number; rows: Row[] };

async function readJson(path: string) {
  return JSON.parse(await readFile(path, 'utf8'));
}

async function writeJson(path: string, data: unknown) {
  const tmp = path + '.' + process.pid + '.tmp';
  await writeFile(tmp, JSON.stringify(data) + '\n');
  await rename(tmp, path);
}

export async function valve(sha: string) {
  if (!/^[0-9a-f]{40}$/.test(sha)) throw Error('Invalid Valve revision');
  const paths = [
    'dota/pak01_dir/scripts/npc/npc_ability_ids.txt',
    'dota_addons/dark_carnival/scripts/npc/npc_ability_ids_custom.txt',
  ];
  const files = await Promise.all(
    paths.map(async (path) => {
      const url =
        'https://raw.githubusercontent.com/SteamDatabase/GameTracking-Dota2/' + sha + '/game/' + path;
      const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw Error('Valve definitions HTTP ' + response.status);
      return response.text();
    }),
  );
  return files.join('\n');
}

async function select(request: typeof api, sql: string) {
  const data = await request('explorer?sql=' + encodeURIComponent(sql));
  if (!data || typeof data !== 'object' || !('rows' in data) || !Array.isArray(data.rows))
    throw Error('Invalid Explorer response');
  if ('err' in data && data.err) throw Error(String(data.err));
  return data.rows;
}

async function plan(request: typeof api, after: number, limit: number): Promise<Batch> {
  const [latest] = await select(request, 'SELECT max(match_id) AS mx FROM public_matches');
  const through = Number(latest?.mx) - 300_000;
  if (!Number.isSafeInteger(through)) throw Error('Invalid latest match ID');
  const start = Math.max(after, through - 100_000);
  if (start >= through) return { after, through, rows: [] };
  const rows = await select(
    request,
    `
    SELECT match_id, radiant_win, duration, avg_rank_tier, radiant_team, start_time
    FROM public_matches
    WHERE match_id > ${start} AND match_id <= ${through}
      AND game_mode = 19 AND lobby_type = 12 AND duration >= 180
      AND array_length(radiant_team, 1) = 4 AND NOT (0 = ANY(radiant_team))
    ORDER BY random() LIMIT ${limit}`,
  );
  return { after, through, rows: rows.map(candidate) };
}

export async function collect(root: string, limit: number, request = api, definitions = valve) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 2500)
    throw Error('Usage: bun collector/collect.ts [1-2500]');
  const cache = resolve(root, 'collector/.cache');
  await mkdir(cache, { recursive: true });
  const catalog: Catalog = await readJson(resolve(root, 'public/data/midway-data.json'));
  const sha = catalog.meta.valveCommitSha;
  const path = resolve(root, 'public/data/inventories.json');
  const snapshot: Snapshot = existsSync(path) ? await readJson(path) : empty(sha);
  if (snapshot.sample.valveCommitSha !== sha)
    throw Error('Valve revision changed. Check the item catalog before starting a fresh sample.');
  const after = snapshot.sample.throughMatchId;
  if (!Number.isSafeInteger(after) || after < 0) throw Error('Invalid snapshot cursor');
  const pending = resolve(cache, 'batch.json');
  let batch: Batch | undefined = existsSync(pending) ? await readJson(pending) : undefined;
  if (!batch || batch.after !== after) {
    batch = await plan(request, after, limit);
    if (!batch.rows.length) return snapshot.matches;
    await writeJson(pending, batch);
  }
  const lookup = indexes(catalog, await definitions(sha));
  const seen = new Set<number>();
  const previous = snapshot.matches;
  for (const row of batch.rows) {
    const id = row.match_id;
    if (!Number.isSafeInteger(id) || id <= after || id > batch.through || seen.has(id))
      throw Error('Duplicate or out-of-window match');
    seen.add(id);
    const file = resolve(cache, id + '.json');
    let match: Match | undefined;
    if (existsSync(file)) {
      match = await readJson(file);
      if (match?.match_id !== id) throw Error('Invalid cached match');
    } else {
      match = extract(row, await request('matches/' + id));
      if (match) await writeJson(file, match);
    }
    if (match) add(snapshot, match, lookup);
    if (seen.size % 50 === 0) console.log('Processed', seen.size, 'of', batch.rows.length);
  }
  if (snapshot.matches === previous) throw Error('No usable matches in this batch');
  snapshot.sample.throughMatchId = batch.through;
  snapshot.generatedAt = new Date().toISOString();
  await writeJson(path, snapshot);
  return snapshot.matches;
}

if (import.meta.main) {
  const limit = Number(Bun.argv[2] ?? 250);
  console.log('Total matches', await collect(resolve(import.meta.dir, '..'), limit));
}
