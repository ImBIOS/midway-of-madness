import { describe, expect, test } from 'vitest';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { add, empty, indexes, type Snapshot } from './aggregate';
import { collect } from './collect';
import { candidate, extract, type Row } from './source';

const catalog = {
  meta: { valveCommitSha: 'a'.repeat(40) },
  heroes: [1, 2, 3, 4].map((id) => ({ id, internalName: 'hero_' + id })),
  items: [{ id: 'item_blink' }, { id: 'item_dc_apex' }],
};
const definitions = async () => '"item_blink" "1"\n"item_dc_apex" "13450"\n"item_other" "4"';
const row: Row = {
  match_id: 500001,
  radiant_win: true,
  duration: 2100,
  radiant_team: [1, 2, 3, 4],
  avg_rank_tier: 70,
  start_time: 100,
};
function details(r: Row) {
  return {
    ...r,
    game_mode: 19,
    lobby_type: 12,
    players: r.radiant_team.map((hero_id, player_slot) => ({
      hero_id,
      player_slot,
      account_id: 987654321,
      personaname: 'private',
      item_0: 13450,
      item_1: 1,
      item_2: 1,
      item_3: 4,
      item_4: 0,
      item_5: 0,
    })),
  };
}

describe('final inventories', () => {
  test('counts one exposure per player for repeated items and unordered pairs', async () => {
    const lookup = indexes(catalog, await definitions());
    const result = empty(catalog.meta.valveCommitSha);
    const loss = { ...row, match_id: 500002, duration: 2099, radiant_win: false, avg_rank_tier: null };
    for (const r of [row, loss]) add(result, extract(r, details(r))!, lookup);
    expect(result.matches).toBe(2);
    expect(result.sample).toMatchObject({ wins: 1, occupiedSlots: 32, unmappedSlots: 8 });
    expect(Object.keys(result.heroes)).toHaveLength(4);
    const hero = result.heroes.hero_1;
    expect(hero).toMatchObject({ games: 2, wins: 1, durationSec: 4199 });
    expect(Object.keys(hero.items).sort()).toEqual(['item_blink', 'item_dc_apex']);
    expect(hero.items.item_blink).toEqual(hero.items.item_dc_apex);
    expect(hero.items.item_blink).toMatchObject({
      games: 2,
      wins: 1,
      highRank: { games: 1, wins: 1 },
      longRuns: { games: 1, wins: 1 },
    });
    expect(hero.pairs).toEqual({ 'item_blink|item_dc_apex': { games: 2, wins: 1 } });
  });

  test('keeps only validated Explorer fields in pending batches', () => {
    expect(candidate({ ...row, account_id: 1234 })).toEqual(row);
    expect(() => candidate({ ...row, radiant_team: [1, 1, 2, 3] })).toThrow();
    expect(() => candidate({ ...row, radiant_team: [1, 2, 3, 4, 4] })).toThrow();
    expect(() => candidate({ ...row, duration: 179 })).toThrow();
    expect(() => candidate({ ...row, radiant_win: null })).toThrow();
  });

  test('discards incomplete or mismatched match details', () => {
    const data = details(row);
    expect(extract(row, null)).toBeUndefined();
    expect(extract(row, { ...data, match_id: 1 })).toBeUndefined();
    expect(extract(row, { ...data, game_mode: 22 })).toBeUndefined();
    expect(extract(row, { ...data, radiant_win: false })).toBeUndefined();
    expect(extract(row, { ...data, players: data.players.slice(1) })).toBeUndefined();
    data.players[0].item_0 = -1;
    expect(extract(row, data)).toBeUndefined();
  });

  test('rejects missing or colliding Valve definitions', () => {
    expect(() => indexes(catalog, '')).toThrow();
    expect(() => indexes(catalog, '"item_blink" "1"\n"item_dc_apex" "1"')).toThrow();
  });
});

test('resumes after interruption, publishes atomically, and advances past sampled IDs', async () => {
  await mkdir(resolve(import.meta.dirname, '.cache'), { recursive: true });
  const root = await mkdtemp(resolve(import.meta.dirname, '.cache/test-'));
  try {
    const dir = resolve(root, 'public/data');
    await mkdir(dir, { recursive: true });
    await writeFile(resolve(dir, 'midway-data.json'), JSON.stringify(catalog));
    const output = resolve(dir, 'inventories.json');
    let latest = 800002;
    let interrupt = true;
    const calls: number[] = [];
    const request = async (path: string) => {
      if (path.startsWith('explorer')) {
        const sql = decodeURIComponent(path);
        if (sql.includes('max(match_id)')) return { rows: [{ mx: latest }] };
        return {
          rows: latest === 800002 ? [row, { ...row, match_id: 500002 }] : [{ ...row, match_id: 500003 }],
        };
      }
      const id = Number(path.split('/')[1]);
      calls.push(id);
      if (interrupt && id === 500002) throw Error('Interrupted');
      return details({ ...row, match_id: id });
    };
    await expect(collect(root, 2, request, definitions)).rejects.toThrow('Interrupted');
    expect(existsSync(output)).toBe(false);
    interrupt = false;
    expect(await collect(root, 2, request, definitions)).toBe(2);
    expect(await collect(root, 2, request, definitions)).toBe(2);
    latest++;
    expect(await collect(root, 1, request, definitions)).toBe(3);
    expect(calls).toEqual([500001, 500002, 500002, 500003]);
    const snapshot: Snapshot = JSON.parse(await readFile(output, 'utf8'));
    expect(snapshot.heroes.hero_1.items.item_blink).toMatchObject({ games: 3, wins: 3 });
    expect(snapshot.sample.throughMatchId).toBe(500003);
    for (const file of await readdir(root, { recursive: true })) {
      if (!file.endsWith('.json')) continue;
      expect(await readFile(resolve(root, file), 'utf8')).not.toMatch(
        /987654321|private|account_id|personaname/,
      );
    }
  } finally {
    await rm(root, { recursive: true });
  }
});

test('keeps first timed purchase separately from repeated and held items',async ()=>{
  const data = details(row);
  Object.assign(data.players[0], {purchase_log:[
    {time:80,key:'blink'}, {time:25,key:'item_blink'}, {time:-1,key:'dc_apex'}, {time:5,key:'invalid'},
  ]});
  const snapshot = empty(catalog.meta.valveCommitSha);
  add(snapshot,extract(row,data)!,indexes(catalog,await definitions()));
  expect(snapshot.sample.purchaseChecks).toBe(4);
  expect(snapshot.sample.purchaseLogs).toBe(1);
  expect(snapshot.heroes.hero_1.purchases).toEqual({item_blink:{games:1,wins:Number(row.radiant_win),firstSeconds:25}});
  expect(snapshot.heroes.hero_1.items.item_dc_apex.games).toBe(1);
});
