import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanTooltipCopy } from '../src/utils/formatters.ts';
import { enrichDatasetImages, resolveItemImageUrl, resolveNpcImageUrl } from './resolve-images.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT, 'public', 'data', 'midway-data.json');
const TMP_PATH = path.join(ROOT, 'public', 'data', '.tmp-midway-data.json');

const VALVE_RAW = 'https://raw.githubusercontent.com/SteamDatabase/GameTracking-Dota2/master/';
const STEAM_CDN = 'https://cdn.cloudflare.steamstatic.com';
const OPENDOTA_EXPLORER = 'https://api.opendota.com/api/explorer';
const MATCH_WINDOW = Number(process.env.OPENDOTA_MATCH_WINDOW || 5_000_000);

const HERO_ROLE_MAP = {
  npc_dota_hero_legion_commander: ['Frontline', 'Boss DPS', 'Support'],
  npc_dota_hero_largo: ['Frontline', 'Support', 'Control'],
  npc_dota_hero_marci: ['Frontline', 'Boss DPS', 'Support'],
  npc_dota_hero_dark_seer: ['Frontline', 'Wave Clear', 'Support'],
  npc_dota_hero_oracle: ['Support', 'Control'],
  npc_dota_hero_shredder: ['Frontline', 'Wave Clear'],
  npc_dota_hero_venomancer: ['Wave Clear', 'Boss DPS', 'Control'],
  npc_dota_hero_mirana: ['Boss DPS', 'Control', 'Support'],
  npc_dota_hero_hoodwink: ['Wave Clear', 'Boss DPS', 'Control'],
  npc_dota_hero_windrunner: ['Boss DPS', 'Control'],
  npc_dota_hero_gyrocopter: ['Wave Clear', 'Boss DPS'],
  npc_dota_hero_kunkka: ['Frontline', 'Wave Clear', 'Control'],
  npc_dota_hero_sniper: ['Boss DPS', 'Wave Clear'],
  npc_dota_hero_lina: ['Wave Clear', 'Boss DPS'],
  npc_dota_hero_keeper_of_the_light: ['Support', 'Wave Clear'],
  npc_dota_hero_mars: ['Frontline', 'Control'],
  npc_dota_hero_axe: ['Frontline', 'Wave Clear', 'Control'],
  npc_dota_hero_muerta: ['Boss DPS', 'Wave Clear'],
  npc_dota_hero_dawnbreaker: ['Frontline', 'Support', 'Wave Clear'],
  npc_dota_hero_arc_warden: ['Boss DPS', 'Support'],
  npc_dota_hero_techies: ['Wave Clear', 'Control'],
  npc_dota_hero_bex: ['Wave Clear', 'Control'],
  npc_dota_hero_snapfire: ['Wave Clear', 'Support', 'Control'],
  npc_dota_hero_dazzle: ['Support', 'Control'],
  npc_dota_hero_void_spirit: ['Wave Clear', 'Control'],
  npc_dota_hero_kez: ['Boss DPS', 'Wave Clear'],
  npc_dota_hero_crystal_maiden: ['Support', 'Wave Clear', 'Control'],
  npc_dota_hero_troll_warlord: ['Boss DPS', 'Frontline'],
  npc_dota_hero_invoker: ['Wave Clear', 'Control'],
  npc_dota_hero_ursa: ['Boss DPS', 'Frontline'],
  npc_dota_hero_spirit_breaker: ['Frontline', 'Control'],
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function redactUrl(url) {
  return String(url).replace(/(api_key=)[^&\s]+/gi, '$1REDACTED');
}

async function fetchWithRetry(url, { json = false, retries = 6, delayMs = 3000, headers = {} } = {}) {
  const safeUrl = redactUrl(url);
  let lastErr = new Error(`Failed to fetch ${safeUrl}`);
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'ImBIOS-Midway-Of-Madness-Daily-Bot/1.0 (+https://github.com/ImBIOS/midway-of-madness)',
          Accept: json ? 'application/json' : 'text/plain,*/*',
          ...headers,
        },
        signal: AbortSignal.timeout(45_000),
      });
      if (res.status === 429 || res.status >= 500) {
        const retryAfterSec = Number(res.headers.get('retry-after') || 0);
        const wait = retryAfterSec > 0 ? retryAfterSec * 1000 : Math.min(60_000, delayMs * attempt * 2.5);
        lastErr = new Error(`HTTP ${res.status} for ${safeUrl.slice(0, 120)}`);
        console.warn(`[retry ${attempt}/${retries}] HTTP ${res.status}, waiting ${Math.round(wait)}ms`);
        await sleep(wait);
        continue;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${safeUrl}`);
      }
      return json ? await res.json() : await res.text();
    } catch (err) {
      const msg = err instanceof Error ? redactUrl(err.message) : redactUrl(String(err));
      lastErr = new Error(msg);
      if (attempt < retries) {
        await sleep(delayMs * attempt);
      }
    }
  }
  throw lastErr;
}

async function queryOpenDota(sql) {
  const apiKey = process.env.OPENDOTA_API_KEY ? `&api_key=${encodeURIComponent(process.env.OPENDOTA_API_KEY)}` : '';
  const url = `${OPENDOTA_EXPLORER}?sql=${encodeURIComponent(sql)}${apiKey}`;
  const data = await fetchWithRetry(url, { json: true, retries: 6, delayMs: 4000 });
  if (data.err) {
    throw new Error(`OpenDota SQL error: ${data.err}`);
  }
  return data.rows ?? [];
}

function stripCommentsKV(text) {
  let out = '';
  let inQuote = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuote) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inQuote = false;
      }
    } else if (ch === '"') {
      inQuote = true;
      out += ch;
    } else if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else {
      out += ch;
    }
  }
  return out;
}

function parseKV1(rawText) {
  const cleaned = stripCommentsKV(rawText.replace(/^\uFEFF/, ''));
  const tokens = [];
  let i = 0;
  const len = cleaned.length;
  while (i < len) {
    const ch = cleaned[i];
    if (ch <= ' ') {
      i++;
      continue;
    }
    if (ch === '{' || ch === '}') {
      tokens.push(ch);
      i++;
      continue;
    }
    if (ch === '"') {
      i++;
      let str = '';
      while (i < len && cleaned[i] !== '"') {
        if (cleaned[i] === '\\' && i + 1 < len) {
          const esc = cleaned[i + 1];
          if (esc === 'n') str += '\n';
          else if (esc === 't') str += '\t';
          else str += esc;
          i += 2;
        } else {
          str += cleaned[i];
          i++;
        }
      }
      i++;
      tokens.push({ str });
      continue;
    }
    let word = '';
    while (i < len && cleaned[i] > ' ' && cleaned[i] !== '{' && cleaned[i] !== '}') {
      word += cleaned[i];
      i++;
    }
    tokens.push({ str: word });
  }

  let pos = 0;
  function parseBlock() {
    const obj = {};
    while (pos < tokens.length) {
      const tok = tokens[pos];
      if (tok === '}') {
        pos++;
        return obj;
      }
      if (typeof tok === 'object' && tok !== null) {
        const key = tok.str;
        pos++;
        const next = tokens[pos];
        if (next === '{') {
          pos++;
          const val = parseBlock();
          if (obj[key] !== undefined && typeof obj[key] === 'object' && !Array.isArray(obj[key])) {
            Object.assign(obj[key], val);
          } else {
            obj[key] = val;
          }
        } else if (typeof next === 'object' && next !== null) {
          pos++;
          obj[key] = next.str;
        }
      } else {
        pos++;
      }
    }
    return obj;
  }

  return parseBlock();
}

function parseKV3(rawText) {
  const withoutHeader = rawText.replace(/^\uFEFF/, '').replace(/<!--[\s\S]*?-->/g, '');
  const tokens = [];
  let i = 0;
  const len = withoutHeader.length;
  while (i < len) {
    const ch = withoutHeader[i];
    if (ch <= ' ' || ch === ',') {
      i++;
      continue;
    }
    if (ch === '/' && withoutHeader[i + 1] === '/') {
      while (i < len && withoutHeader[i] !== '\n') i++;
      continue;
    }
    if ('{}[]='.includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }
    if (ch === '"') {
      i++;
      let str = '';
      while (i < len && withoutHeader[i] !== '"') {
        if (withoutHeader[i] === '\\' && i + 1 < len) {
          str += withoutHeader[i + 1];
          i += 2;
        } else {
          str += withoutHeader[i];
          i++;
        }
      }
      i++;
      tokens.push({ type: 'str', val: str });
      continue;
    }
    let word = '';
    while (i < len && withoutHeader[i] > ' ' && !'{}[]=,'.includes(withoutHeader[i])) {
      if (withoutHeader[i] === ':' && withoutHeader[i + 1] === '"') {
        word = '';
        i++;
        break;
      }
      word += withoutHeader[i];
      i++;
    }
    if (word) {
      tokens.push({ type: 'id', val: word });
    }
  }

  let pos = 0;
  function parseValue() {
    const tok = tokens[pos];
    if (tok === '{') {
      pos++;
      const obj = {};
      while (pos < tokens.length && tokens[pos] !== '}') {
        const keyTok = tokens[pos++];
        const key = typeof keyTok === 'object' ? keyTok.val : String(keyTok);
        if (tokens[pos] === '=') pos++;
        obj[key] = parseValue();
      }
      if (tokens[pos] === '}') pos++;
      return obj;
    }
    if (tok === '[') {
      pos++;
      const arr = [];
      while (pos < tokens.length && tokens[pos] !== ']') {
        arr.push(parseValue());
      }
      if (tokens[pos] === ']') pos++;
      return arr;
    }
    pos++;
    if (typeof tok === 'object') {
      if (tok.type === 'str') return tok.val;
      if (tok.val === 'true') return true;
      if (tok.val === 'false') return false;
      const num = Number(tok.val);
      return Number.isNaN(num) ? tok.val : num;
    }
    return tok;
  }

  return parseValue();
}

function flattenAbilityValues(rawValues) {
  const out = {};
  if (!rawValues || typeof rawValues !== 'object') return out;
  for (const [k, v] of Object.entries(rawValues)) {
    if (typeof v === 'string' || typeof v === 'number') {
      out[k] = String(v);
    } else if (v && typeof v === 'object' && v.value !== undefined) {
      out[k] = String(v.value);
    }
  }
  return out;
}

function formatTooltipText(raw, values = {}) {
  if (!raw) return '';
  const text = raw
    .replace(/<br\s*\/?>/gi, ' · ')
    .replace(/<h1>(.*?)<\/h1>/gi, '$1: ')
    .replace(/<img[^>]*primary_strength[^>]*>/gi, 'Strength')
    .replace(/<img[^>]*primary_agility[^>]*>/gi, 'Agility')
    .replace(/<img[^>]*primary_intelligence[^>]*>/gi, 'Intelligence')
    .replace(/<[^>]+>/g, '')
    .replace(/\{s:boost_icon\}/g, '')
    .replace(/\{s:([a-zA-Z0-9_]+)\}/g, (_, key) => values[key] ?? values[key.toLowerCase()] ?? '')
    .replace(/%([a-zA-Z0-9_]+)%%/g, (_, key) => `${values[key] ?? values[key.toLowerCase()] ?? key}%`)
    .replace(/%([a-zA-Z0-9_]+)%/g, (_, key) => values[key] ?? values[key.toLowerCase()] ?? key)
    .replace(/%%/g, '%');
  return cleanTooltipCopy(text);
}

const ITEM_STAT_LABELS = {
  bonus_damage: ['Damage', false],
  bonus_strength: ['Strength', false],
  bonus_agility: ['Agility', false],
  bonus_intellect: ['Intelligence', false],
  bonus_all_stats: ['All Stats', false],
  bonus_health: ['Health', false],
  bonus_mana: ['Mana', false],
  bonus_armor: ['Armor', false],
  bonus_evasion: ['Evasion', true],
  bonus_attack_speed: ['Attack Speed', false],
  bonus_move_speed: ['Move Speed', false],
  movement_speed_percent_bonus: ['Move Speed', true],
  slow_resistance: ['Slow Resistance', true],
  status_resistance: ['Status Resistance', true],
  hp_regen_amp: ['HP Regen Amp', true],
  attack_lifesteal: ['Lifesteal', true],
  spell_lifesteal: ['Spell Lifesteal', true],
  spell_amp: ['Spell Amp', true],
  debuff_amp: ['Debuff Amp', true],
  manacost_reduction: ['Mana Cost Reduction', true],
  mana_regen_multiplier: ['Mana Regen Amp', true],
  cast_speed_pct: ['Cast Speed', true],
};

function synthesizeItemDescription(values) {
  return Object.entries(values ?? {})
    .filter(([, v]) => v && Number(v) !== 0)
    .map(([k, v]) => {
      const cleaned = String(v)
        .replace(/(\d+)\.0{3,}(?!\d)/g, '$1')
        .replace(/(\d+\.\d*?[1-9])0{2,}(?!\d)/g, '$1');
      const sign = cleaned.startsWith('-') || cleaned.startsWith('+') ? '' : '+';
      const mapped = ITEM_STAT_LABELS[k.toLowerCase()];
      if (mapped) return `${sign}${cleaned}${mapped[1] ? '%' : ''} ${mapped[0]}`;
      const isPct = k.toLowerCase().endsWith('_pct');
      const label = k
        .replace(/_pct$/i, '')
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
      return `${sign}${cleaned}${isPct ? '%' : ''} ${label}`;
    })
    .join(' · ');
}

function humanizeKey(id) {
  return id
    .replace(/^item_dark_carnival_relic_/, '')
    .replace(/^item_dark_carnival_affix_relic_/, '')
    .replace(/^item_dark_carnival_affix_event_npc_/, '')
    .replace(/^item_dark_carnival_affix_/, '')
    .replace(/^item_dc_/, '')
    .replace(/^item_/, '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function computeTier(strengthDelta) {
  if (strengthDelta >= 6.0) return 'S';
  if (strengthDelta >= 2.8) return 'A';
  if (strengthDelta >= -0.9) return 'B';
  if (strengthDelta >= -3.8) return 'C';
  return 'D';
}

function extractTooltipLookup(locTokens) {
  const lower = new Map();
  for (const [k, v] of Object.entries(locTokens)) {
    lower.set(k.toLowerCase(), v);
  }
  return {
    get(key) {
      return locTokens[key] ?? lower.get(key.toLowerCase()) ?? null;
    },
  };
}

async function main() {
  console.log('[1/5] Fetching Valve commit metadata and dark_carnival files...');
  const ghHeaders = process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
  const [
    commits,
    herolistRaw,
    gameModeVdataRaw,
    itemPoolVdataRaw,
    baseItemsRaw,
    customItemsRaw,
    relicsRaw,
    affixesRaw,
    souvenirAffixesRaw,
    eventNpcAffixesRaw,
    addonEnglishRaw,
    dcEnglishRaw,
    odHeroes,
    odItems,
    odAbilities,
  ] = await Promise.all([
    fetchWithRetry('https://api.github.com/repos/SteamDatabase/GameTracking-Dota2/commits?per_page=1', {
      json: true,
      retries: 2,
      headers: ghHeaders,
    }).catch(() => null),
    fetchWithRetry(`${VALVE_RAW}game/dota_addons/dark_carnival/scripts/npc/herolist.txt`),
    fetchWithRetry(`${VALVE_RAW}game/dota/pak01_dir/scripts/dark_carnival_game_mode.vdata`),
    fetchWithRetry(`${VALVE_RAW}game/dota/pak01_dir/scripts/dark_carnival_game_mode_item_pool.vdata`),
    fetchWithRetry(`${VALVE_RAW}game/dota/pak01_dir/scripts/npc/items.txt`),
    fetchWithRetry(`${VALVE_RAW}game/dota_addons/dark_carnival/scripts/npc/npc_items_custom.txt`),
    fetchWithRetry(`${VALVE_RAW}game/dota_addons/dark_carnival/scripts/npc/npc_items_relics.txt`),
    fetchWithRetry(`${VALVE_RAW}game/dota_addons/dark_carnival/scripts/npc/npc_items_affixes.txt`),
    fetchWithRetry(`${VALVE_RAW}game/dota_addons/dark_carnival/scripts/npc/npc_items_souvenir_affixes.txt`),
    fetchWithRetry(`${VALVE_RAW}game/dota_addons/dark_carnival/scripts/npc/npc_items_affixes_event_npcs.txt`),
    fetchWithRetry(`${VALVE_RAW}game/dota_addons/dark_carnival/resource/addon_english.txt`),
    fetchWithRetry(`${VALVE_RAW}game/dota/pak01_dir/resource/localization/dark_carnival_game_mode_english.txt`),
    fetchWithRetry('https://api.opendota.com/api/constants/heroes', { json: true }),
    fetchWithRetry('https://api.opendota.com/api/constants/items', { json: true }),
    fetchWithRetry('https://api.opendota.com/api/constants/abilities', { json: true }),
  ]);

  const latestCommit = Array.isArray(commits) && commits[0] ? commits[0] : null;
  const valveCommitSha = latestCommit?.sha ?? 'unknown';
  const valveCommitDate = latestCommit?.commit?.author?.date ?? new Date().toISOString();

  console.log('[2/5] Parsing Valve KV1/KV3 definitions...');
  const herolistKV = parseKV1(herolistRaw);
  const activeHeroNames = Object.entries(herolistKV.CustomHeroList ?? {})
    .filter(([, v]) => Number(v) !== 0)
    .map(([k]) => k);

  const gameModeRoot = parseKV3(gameModeVdataRaw);
  const act2 = gameModeRoot.dark_carnival_act2 ?? {};
  const itemPoolRoot = parseKV3(itemPoolVdataRaw);

  const baseItemsKV = parseKV1(baseItemsRaw).DOTAAbilities;
  const customItemsKV = parseKV1(customItemsRaw).DOTAAbilities;
  if (!baseItemsKV || !customItemsKV) throw new Error('Missing Valve item definitions');
  const relicsKV = parseKV1(relicsRaw).DOTAAbilities ?? {};
  const affixesKV = parseKV1(affixesRaw).DOTAAbilities ?? {};
  const souvenirAffixesKV = parseKV1(souvenirAffixesRaw).DOTAAbilities ?? {};
  const eventNpcAffixesKV = parseKV1(eventNpcAffixesRaw).DOTAAbilities ?? {};
  const addonTokens = parseKV1(addonEnglishRaw).lang?.Tokens ?? {};
  const dcTokens = parseKV1(dcEnglishRaw).lang?.Tokens ?? {};

  const addonLoc = extractTooltipLookup(addonTokens);
  const dcLoc = extractTooltipLookup(dcTokens);

  const odHeroByName = new Map();
  const odHeroById = new Map();
  for (const h of Object.values(odHeroes)) {
    odHeroByName.set(h.name, h);
    odHeroById.set(Number(h.id), h);
  }

  const activeHeroIds = activeHeroNames
    .map((n) => odHeroByName.get(n)?.id)
    .filter((id) => typeof id === 'number');
  const activeHeroIdSet = new Set(activeHeroIds);
  const heroIdCsv = activeHeroIds.join(',');

  console.log(`[3/5] Querying live OpenDota Explorer telemetry (${activeHeroIds.length} heroes, window ${MATCH_WINDOW.toLocaleString()} match IDs)...`);
  const maxRows = await queryOpenDota('SELECT max(match_id) AS mx FROM public_matches');
  const maxMatchId = Number(maxRows[0]?.mx ?? 0);
  if (!maxMatchId) {
    throw new Error('Failed to fetch max(match_id) from OpenDota');
  }
  const minMatchId = maxMatchId - MATCH_WINDOW;
  const whereClause = `match_id > ${minMatchId} AND game_mode = 19 AND lobby_type = 12 AND duration >= 180 AND array_length(radiant_team, 1) = 4 AND NOT (0 = ANY(radiant_team))`;

  await sleep(3500);
  const heroAndSummaryRows = await queryOpenDota(`
    WITH m AS (
      SELECT radiant_win, duration, start_time, avg_rank_tier, radiant_team
      FROM public_matches
      WHERE ${whereClause}
    )
    SELECT 0::int AS hero_id,
           count(*)::int AS games,
           sum(CASE WHEN radiant_win THEN 1 ELSE 0 END)::int AS wins,
           round(avg(CASE WHEN radiant_win THEN duration END))::int AS avg_win_dur,
           sum(CASE WHEN avg_rank_tier >= 70 THEN 1 ELSE 0 END)::int AS hr_games,
           sum(CASE WHEN avg_rank_tier >= 70 AND radiant_win THEN 1 ELSE 0 END)::int AS hr_wins,
           min(start_time)::bigint AS min_ts,
           max(start_time)::bigint AS max_ts
    FROM m
    UNION ALL
    SELECT h::int AS hero_id,
           count(*)::int AS games,
           sum(CASE WHEN radiant_win THEN 1 ELSE 0 END)::int AS wins,
           round(avg(CASE WHEN radiant_win THEN duration END))::int AS avg_win_dur,
           sum(CASE WHEN avg_rank_tier >= 70 THEN 1 ELSE 0 END)::int AS hr_games,
           sum(CASE WHEN avg_rank_tier >= 70 AND radiant_win THEN 1 ELSE 0 END)::int AS hr_wins,
           0::bigint AS min_ts,
           0::bigint AS max_ts
    FROM m, unnest(m.radiant_team) AS h
    WHERE h IN (${heroIdCsv})
    GROUP BY 1
  `);
  const summaryRow = heroAndSummaryRows.find((r) => Number(r.hero_id) === 0);
  const heroStatRows = heroAndSummaryRows.filter((r) => Number(r.hero_id) > 0);
  const summary = summaryRow
    ? {
        total_runs: summaryRow.games,
        total_wins: summaryRow.wins,
        avg_win_dur: summaryRow.avg_win_dur,
        min_ts: summaryRow.min_ts,
        max_ts: summaryRow.max_ts,
        hr_runs: summaryRow.hr_games,
        hr_wins: summaryRow.hr_wins,
      }
    : null;
  if (!summary || Number(summary.total_runs) < 10_000) {
    throw new Error(`OpenDota returned too few runs (${summary?.total_runs ?? 0})`);
  }

  await sleep(3500);
  const pairRows = await queryOpenDota(`
    WITH m AS (SELECT radiant_win, radiant_team FROM public_matches WHERE ${whereClause})
    SELECT a::int AS h1,
           b::int AS h2,
           count(*)::int AS games,
           sum(CASE WHEN radiant_win THEN 1 ELSE 0 END)::int AS wins
    FROM m, unnest(m.radiant_team) AS a, unnest(m.radiant_team) AS b
    WHERE a < b AND a IN (${heroIdCsv}) AND b IN (${heroIdCsv})
    GROUP BY 1, 2
    HAVING count(*) >= 50
  `);

  await sleep(3500);
  const teamRows = await queryOpenDota(`
    WITH comps AS (
      SELECT (SELECT array_agg(x ORDER BY x) FROM unnest(radiant_team) x) AS comp,
             count(*)::int AS games,
             sum(CASE WHEN radiant_win THEN 1 ELSE 0 END)::int AS wins,
             round(avg(CASE WHEN radiant_win THEN duration END))::int AS avg_win_dur
      FROM public_matches
      WHERE ${whereClause}
      GROUP BY 1
      HAVING count(*) >= 250
    )
    (SELECT 'top' AS kind, comp, games, wins, avg_win_dur FROM comps ORDER BY (wins::float / games) DESC LIMIT 80)
    UNION ALL
    (SELECT 'avoid' AS kind, comp, games, wins, avg_win_dur FROM comps ORDER BY (wins::float / games) ASC LIMIT 20)
  `);
  const topTeamRows = teamRows.filter((r) => r.kind === 'top');
  const avoidTeamRows = teamRows.filter((r) => r.kind === 'avoid');

  console.log('[4/5] Computing teammate-adjusted hero ratings, synergy matrix, shop config, and catalogs...');
  const totalRuns = Number(summary.total_runs);
  const totalWins = Number(summary.total_wins);
  const overallWinRate = totalWins / totalRuns;
  const highRankRuns = Number(summary.hr_runs || 0);
  const highRankWins = Number(summary.hr_wins || 0);
  const highRankWinRate = highRankRuns > 0 ? highRankWins / highRankRuns : overallWinRate;

  const statByHeroId = new Map();
  for (const row of heroStatRows) {
    const games = Number(row.games);
    const wins = Number(row.wins);
    const hrGames = Number(row.hr_games || 0);
    const hrWins = Number(row.hr_wins || 0);
    statByHeroId.set(Number(row.hero_id), {
      games,
      wins,
      winRate: games > 0 ? wins / games : overallWinRate,
      hrGames,
      hrWins,
      hrWinRate: hrGames > 0 ? hrWins / hrGames : overallWinRate,
      avgWinDurationSec: Number(row.avg_win_dur || summary.avg_win_dur || 2400),
    });
  }

  const pairMap = new Map();
  for (const r of pairRows) {
    const h1 = Number(r.h1);
    const h2 = Number(r.h2);
    const games = Number(r.games);
    const wins = Number(r.wins);
    const key = `${h1}:${h2}`;
    pairMap.set(key, { h1, h2, games, wins, winRate: wins / games });
  }

  function getPair(a, b) {
    const k = a < b ? `${a}:${b}` : `${b}:${a}`;
    return pairMap.get(k);
  }

  const freeHeroSet = new Set(Array.isArray(act2.m_vecPlaytestHeroes) ? act2.m_vecPlaytestHeroes : []);

  const poolByHero = new Map();
  for (const entry of Object.values(itemPoolRoot)) {
    if (entry && typeof entry === 'object' && typeof entry.m_sHeroName === 'string') {
      poolByHero.set(entry.m_sHeroName, {
        items: Array.isArray(entry.m_Items?.m_vecItemNames) ? entry.m_Items.m_vecItemNames : [],
        antiques: Array.isArray(entry.m_Antiques?.m_vecItemNames) ? entry.m_Antiques.m_vecItemNames : [],
        souvenirs: Array.isArray(entry.m_Souvenirs?.m_vecItemNames) ? entry.m_Souvenirs.m_vecItemNames : [],
        flexSouvenirs: Array.isArray(entry.m_FlexSouvenirPool?.m_vecItemNames) ? entry.m_FlexSouvenirPool.m_vecItemNames : [],
      });
    }
  }

  const ltoUpgradesByHero = new Map();
  const rawLtoUpgrades = act2.m_mapLimitedTimeOfferUpgrades ?? {};
  for (const [baseItem, cfg] of Object.entries(rawLtoUpgrades)) {
    const mapping = cfg?.m_mapHeroToUpgrade ?? {};
    for (const [heroName, upgradedItem] of Object.entries(mapping)) {
      if (!ltoUpgradesByHero.has(heroName)) ltoUpgradesByHero.set(heroName, {});
      ltoUpgradesByHero.get(heroName)[baseItem] = upgradedItem;
    }
  }

  const rawStrength = new Map();
  for (const heroId of activeHeroIds) {
    const st = statByHeroId.get(heroId);
    if (!st || st.games < 20) {
      rawStrength.set(heroId, 0);
      continue;
    }
    let weightedLift = 0;
    let totalWeight = 0;
    for (const otherId of activeHeroIds) {
      if (otherId === heroId) continue;
      const p = getPair(heroId, otherId);
      const otherSt = statByHeroId.get(otherId);
      if (!p || !otherSt || p.games < 50) continue;
      const expected = otherSt.winRate;
      weightedLift += (p.winRate - expected) * p.games;
      totalWeight += p.games;
    }
    const teammateAdjustedDelta = totalWeight > 0 ? (weightedLift / totalWeight) * 100 : (st.winRate - overallWinRate) * 100;
    const hrShrink = st.hrGames / (st.hrGames + 500);
    const hrDelta = (st.hrWinRate - highRankWinRate) * 100 * hrShrink;
    const rawDelta = (st.winRate - overallWinRate) * 100;
    const blended = 0.55 * teammateAdjustedDelta + 0.30 * hrDelta + 0.15 * rawDelta;
    rawStrength.set(heroId, blended);
  }

  const meanStrength =
    activeHeroIds.reduce((acc, id) => acc + (rawStrength.get(id) ?? 0), 0) / Math.max(1, activeHeroIds.length);

  const heroes = activeHeroNames
    .map((internalName) => {
      const od = odHeroByName.get(internalName);
      if (!od) return null;
      const id = Number(od.id);
      const st = statByHeroId.get(id) ?? {
        games: 0,
        wins: 0,
        winRate: overallWinRate,
        hrGames: 0,
        hrWins: 0,
        hrWinRate: highRankWinRate,
        avgWinDurationSec: Number(summary.avg_win_dur || 2400),
      };
      const slug = internalName.replace(/^npc_dota_hero_/, '');
      const pool = poolByHero.get(internalName) ?? { items: [], antiques: [], souvenirs: [], flexSouvenirs: [] };
      const strengthDelta = Number(((rawStrength.get(id) ?? 0) - meanStrength).toFixed(2));
      const isFree = freeHeroSet.has(internalName);
      return {
        id,
        internalName,
        slug,
        name: od.localized_name === 'Bex' ? 'Bex & Bogg' : od.localized_name,
        primaryAttr: od.primary_attr ?? 'all',
        attackType: od.attack_type === 'Melee' ? 'Melee' : 'Ranged',
        portraitUrl: `${STEAM_CDN}/apps/dota2/images/dota_react/heroes/${slug}.png`,
        isFree,
        unlockCostCogs: isFree ? 0 : 100,
        roles: HERO_ROLE_MAP[internalName] ?? ['Boss DPS'],
        games: st.games,
        wins: st.wins,
        winRate: Number((st.winRate * 100).toFixed(2)),
        pickRate: Number(((st.games / totalRuns) * 100).toFixed(2)),
        highRankGames: st.hrGames,
        highRankWins: st.hrWins,
        highRankWinRate: Number((st.hrWinRate * 100).toFixed(2)),
        avgWinDurationSec: st.avgWinDurationSec,
        strengthDelta,
        tier: computeTier(strengthDelta),
        itemPool: pool.items,
        antiquePool: pool.antiques,
        souvenirPool: pool.souvenirs,
        flexSouvenirPool: pool.flexSouvenirs,
        limitedTimeUpgrades: ltoUpgradesByHero.get(internalName) ?? {},
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.strengthDelta - a.strengthDelta);

  const heroWrById = new Map(heroes.map((h) => [h.id, h.winRate / 100]));

  const synergies = pairRows
    .map((r) => {
      const heroA = Number(r.h1);
      const heroB = Number(r.h2);
      if (!activeHeroIdSet.has(heroA) || !activeHeroIdSet.has(heroB)) return null;
      const games = Number(r.games);
      const wins = Number(r.wins);
      const wr = wins / games;
      const wrA = heroWrById.get(heroA) ?? overallWinRate;
      const wrB = heroWrById.get(heroB) ?? overallWinRate;
      const expected = wrA + wrB - overallWinRate;
      const lift = (wr - expected) * 100;
      return {
        heroA,
        heroB,
        games,
        wins,
        winRate: Number((wr * 100).toFixed(2)),
        synergyLift: Number(lift.toFixed(2)),
      };
    })
    .filter(Boolean);

  function mapTeamRow(row) {
    const heroIds = Array.isArray(row.comp) ? row.comp.map(Number) : [];
    const games = Number(row.games);
    const wins = Number(row.wins);
    return {
      heroIds,
      games,
      wins,
      winRate: Number(((wins / games) * 100).toFixed(2)),
      avgWinDurationSec: Number(row.avg_win_dur || summary.avg_win_dur || 2400),
    };
  }

  const topTeams = topTeamRows.map(mapTeamRow).filter((t) => t.heroIds.length === 4 && t.heroIds.every((id) => activeHeroIdSet.has(id)));
  const avoidTeams = avoidTeamRows.map(mapTeamRow).filter((t) => t.heroIds.length === 4 && t.heroIds.every((id) => activeHeroIdSet.has(id)));

  const souvenirAugmentMap = new Map();
  const augments = [];

  for (const [id, data] of Object.entries(souvenirAffixesKV)) {
    if (!data || typeof data !== 'object') continue;
    const rawAv = data.AbilityValues && typeof data.AbilityValues === 'object' ? data.AbilityValues : {};
    let support = typeof data.AffixSupportAbility === 'string' ? data.AffixSupportAbility : null;
    const values = flattenAbilityValues(rawAv);
    for (const [avKey, avVal] of Object.entries(rawAv)) {
      if (avKey.startsWith('item_dark_carnival_relic_')) {
        if (!support) support = avKey;
        if (avVal && typeof avVal === 'object') {
          for (const [subK, subV] of Object.entries(avVal)) {
            if (typeof subV === 'string' || typeof subV === 'number') {
              values[subK] = String(subV);
            } else if (subV && typeof subV === 'object' && subV.value !== undefined) {
              values[subK] = String(subV.value);
            }
          }
        }
      }
    }
    const rawName = addonLoc.get(`DOTA_Tooltip_Ability_${id}`) ?? humanizeKey(id);
    const rawDesc = addonLoc.get(`DOTA_Tooltip_ability_${id}_Description`) ?? '';
    const statSummary = Object.entries(values)
      .filter(([, v]) => v && v !== '0')
      .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v.trim().replace(/\s+/g, ' / ')}`)
      .join(' · ');
    if (support) {
      if (!souvenirAugmentMap.has(support)) souvenirAugmentMap.set(support, []);
      souvenirAugmentMap.get(support).push(id);
    }
    augments.push({
      id,
      name: formatTooltipText(rawName, values),
      description: formatTooltipText(rawDesc, values) || statSummary,
      category: 'souvenir',
      heroInternalName: null,
      souvenirId: support,
      pool: String(data.AffixPool ?? 'Souvenir'),
      supportAbility: support,
      maxUpgradeLevel: Number(data.MaxUpgradeLevel ?? 5),
      isEldritchCapable: Boolean(data.EldritchModifier),
      values,
    });
  }

  for (const [id, data] of Object.entries(affixesKV)) {
    if (!data || typeof data !== 'object' || String(data.AffixDropDisabled) === '1') continue;
    const rawAv = data.AbilityValues && typeof data.AbilityValues === 'object' ? data.AbilityValues : {};
    const values = flattenAbilityValues(rawAv);
    let supportAbility = typeof data.AffixSupportAbility === 'string' ? data.AffixSupportAbility : null;
    for (const [avKey, avVal] of Object.entries(rawAv)) {
      if (avVal && typeof avVal === 'object' && avVal.value === undefined) {
        if (!supportAbility) supportAbility = avKey;
        for (const [subK, subV] of Object.entries(avVal)) {
          if (typeof subV === 'string' || typeof subV === 'number') {
            values[subK] = String(subV);
          } else if (subV && typeof subV === 'object' && subV.value !== undefined) {
            values[subK] = String(subV.value);
          }
        }
      }
    }
    const rawName = addonLoc.get(`DOTA_Tooltip_Ability_${id}`) ?? humanizeKey(id);
    const rawDesc = addonLoc.get(`DOTA_Tooltip_ability_${id}_Description`) ?? '';
    const statSummary = Object.entries(values)
      .filter(([, v]) => v && v !== '0')
      .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v.trim().replace(/\s+/g, ' / ')}`)
      .join(' · ');
    const abilityPrefix = supportAbility
      ? `${supportAbility.replace(/^item_/, '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} — `
      : '';
    let heroInternalName = null;
    if (typeof supportAbility === 'string') {
      for (const h of heroes) {
        if (supportAbility.startsWith(`${h.slug}_`)) {
          heroInternalName = h.internalName;
          break;
        }
      }
    }
    if (!heroInternalName) {
      for (const h of heroes) {
        if (id.startsWith(`item_dark_carnival_affix_${h.slug}_`) || id.includes(`_${h.slug}_`)) {
          heroInternalName = h.internalName;
          break;
        }
      }
    }
    augments.push({
      id,
      name: formatTooltipText(rawName, values),
      description: formatTooltipText(rawDesc, values) || (statSummary ? `${abilityPrefix}${statSummary}` : humanizeKey(id)),
      category: heroInternalName ? 'hero' : 'general',
      heroInternalName,
      souvenirId: null,
      pool: String(data.AffixPool ?? (heroInternalName ? 'Hero' : 'General')),
      supportAbility,
      maxUpgradeLevel: Number(data.MaxUpgradeLevel ?? 5),
      isEldritchCapable: Boolean(data.EldritchModifier),
      values,
    });
  }

  const eventNpcAffixById = new Map();
  for (const [id, data] of Object.entries(eventNpcAffixesKV)) {
    if (!data || typeof data !== 'object') continue;
    const values = flattenAbilityValues(data.AbilityValues);
    const rawName = addonLoc.get(`DOTA_Tooltip_Ability_${id}`) ?? humanizeKey(id);
    const rawDesc = addonLoc.get(`DOTA_Tooltip_ability_${id}_Description`) ?? '';
    const entry = {
      id,
      name: formatTooltipText(rawName, values),
      description: formatTooltipText(rawDesc, values),
      category: 'event_npc',
      heroInternalName: null,
      souvenirId: null,
      pool: 'EventNPC',
      supportAbility: null,
      maxUpgradeLevel: 1,
      isEldritchCapable: false,
      values,
    };
    eventNpcAffixById.set(id, entry);
    augments.push(entry);
  }

  const souvenirs = [];
  for (const [id, data] of Object.entries(relicsKV)) {
    if (!data || typeof data !== 'object') continue;
    const disabled = String(data.RelicDisabled) === '1';
    if (disabled) continue;
    const values = flattenAbilityValues(data.AbilityValues);
    const rawName = addonLoc.get(`DOTA_Tooltip_Ability_${id}`) ?? humanizeKey(id);
    const rawDesc = addonLoc.get(`DOTA_Tooltip_ability_${id}_Description`) ?? '';
    const heroRaw = typeof data.RelicHero === 'string' && data.RelicHero.trim() ? data.RelicHero.trim() : null;
    const restrictionRaw = typeof data.RelicRestriction === 'string' && data.RelicRestriction.trim() ? data.RelicRestriction.trim() : null;
    souvenirs.push({
      id,
      name: formatTooltipText(rawName, values),
      description: formatTooltipText(rawDesc, values),
      heroInternalName: heroRaw,
      restriction: restrictionRaw,
      activatable: String(data.RelicActivatable) === '1',
      disabled,
      cost: Number(data.ItemCost ?? 0),
      values,
      augmentIds: souvenirAugmentMap.get(id) ?? [],
    });
  }
  souvenirs.sort((a, b) => a.name.localeCompare(b.name));

  const odItemByFullKey = new Map();
  for (const [shortKey, val] of Object.entries(odItems)) {
    odItemByFullKey.set(`item_${shortKey}`, val);
  }

  const recipesByResult = new Map();
  const disabledRecipes = new Set();
  for (const [id, data] of Object.entries({ ...baseItemsKV, ...customItemsKV })) {
    if (!data || typeof data !== 'object') continue;
    if (data.ItemRecipe === '1' && data.IsObsolete === '1') {
      const result = data.ItemResult ?? baseItemsKV[id]?.ItemResult;
      if (result) disabledRecipes.add(result);
      continue;
    }
    if (data.ItemRecipe === '1' && typeof data.ItemResult === 'string') {
      const resultId = data.ItemResult;
      const reqs = data.ItemRequirements ?? {};
      const list = recipesByResult.get(resultId) ?? [];
      for (const reqLine of Object.values(reqs)) {
        if (typeof reqLine !== 'string') continue;
        const comps = reqLine
          .split(';')
          .map((s) => s.trim().replace(/\*$/, ''))
          .filter(Boolean);
        if (comps.length > 0) {
          list.push({
            recipeId: id,
            recipeCost: Number(data.ItemCost),
            components: comps,
          });
        }
      }
      recipesByResult.set(resultId, list);
    }
  }

  const eligibleHeroesByItem = new Map();
  for (const h of heroes) {
    for (const itemId of [...h.itemPool, ...h.antiquePool]) {
      if (!eligibleHeroesByItem.has(itemId)) eligibleHeroesByItem.set(itemId, new Set());
      eligibleHeroesByItem.get(itemId).add(h.internalName);
    }
  }
  const ltoItemSet = new Set(Array.isArray(act2.m_LimitedTimeOfferItems?.m_vecItemNames) ? act2.m_LimitedTimeOfferItems.m_vecItemNames : []);

  const offerItems = {
    take_egg: ['item_dark_carnival_fragile_egg'],
    unwavering_condition: ['item_dark_carnival_unwavering_condition'],
    upgrade_tool: ['item_dark_carnival_socket_tool_upgrade'],
    cleanse_tool: ['item_dark_carnival_socket_tool_cleanse'],
    offer_aghanim: ['item_ultimate_scepter', 'item_dark_carnival_tome_of_aghanim'],
  };
  const allItemIds = new Set([...eligibleHeroesByItem.keys(), ...ltoItemSet, ...Object.values(offerItems).flat()]);
  for (const [id, data] of Object.entries(customItemsKV)) {
    if (!data || typeof data !== 'object') continue;
    if (id.startsWith('item_dark_carnival_socket_tool_')) {
      allItemIds.add(id);
    }
  }
  const itemMap = new Map();
  for (const id of allItemIds) {
    if (!id || id === 'item_') continue;
    const custom = customItemsKV[id];
    const od = odItemByFullKey.get(id);
    const values = flattenAbilityValues(custom?.AbilityValues);
    const rawName = addonLoc.get(`DOTA_Tooltip_Ability_${id}`) ?? od?.dname ?? humanizeKey(id);
    const rawDesc =
      addonLoc.get(`DOTA_Tooltip_ability_${id}_Description`) ??
      (Array.isArray(od?.hint) ? od.hint.join(' · ') : '');
    const recipes = recipesByResult.get(id) ?? [];
    const components = recipes[0]?.components ?? [];
    for (const recipe of recipes) {
      for (const part of recipe.components) allItemIds.add(part);
    }

    let cost = Number(custom?.ItemCost ?? od?.cost ?? 0);
    if (cost === 0 && components.length > 0) {
      const compSum = components.reduce((sum, cid) => {
        const cCustom = customItemsKV[cid];
        const cOd = odItemByFullKey.get(cid);
        return sum + Number(cCustom?.ItemCost ?? cOd?.cost ?? 0);
      }, 0);
      const recCost = recipes[0]?.recipeCost ?? 0;
      cost = compSum + recCost;
    }

    const isAntique = heroes.some((h) => h.antiquePool.includes(id));

    itemMap.set(id, {
      id,
      name: formatTooltipText(rawName, values),
      description: formatTooltipText(rawDesc, values) || (isAntique ? synthesizeItemDescription(values) : ''),
      cost,
      imgUrl: resolveItemImageUrl(id, od?.img ?? null, custom?.AbilityTextureName ?? null),
      isAntique,
      ...(custom?.ItemPurchasable === '0' && cost === 0 ? { eventOnly: true } : {}),
      excludeInCraftables: String(custom?.ExcludeInCraftables) === '1',
      recipes,
      ...(disabledRecipes.has(id) && !recipes.length ? { recipeDisabled: true } : {}),
      components,
      buildsInto: [],
      eligibleHeroes: [...(eligibleHeroesByItem.get(id) ?? [])],
      values,
      isLimitedTimePool: ltoItemSet.has(id),
    });
  }

  for (const item of itemMap.values()) {
    const seen = new Set();
    const allComps = item.recipes.length > 0 ? item.recipes.flatMap((r) => r.components) : item.components;
    for (const cid of allComps) {
      if (seen.has(cid)) continue;
      seen.add(cid);
      const comp = itemMap.get(cid);
      if (comp && !comp.buildsInto.includes(item.id)) {
        comp.buildsInto.push(item.id);
      }
    }
  }

  const items = [...itemMap.values()].sort((a, b) => Number(b.isAntique) - Number(a.isAntique) || a.name.localeCompare(b.name));

  const rawLtoWeights = act2.m_mapLimitedTimeSlotTypeToWeight ?? {};
  const limitedTimeSlotWeights = {};
  for (const [k, v] of Object.entries(rawLtoWeights)) {
    const cleanKey = k.replace(/^EDarkCarnivalLimitedTimeSlotType_/, '');
    limitedTimeSlotWeights[cleanKey] = Number(v);
  }

  const shopConfig = {
    maxRegularItems: Number(act2.m_nShopMaxItems ?? 3),
    numDiscountedItems: Number(act2.m_nNumDiscountedItems ?? 1),
    numEnchantmentScrolls: Number(act2.m_nNumEnchantmentScrolls ?? 1),
    numLimitedTimeOffers: Number(act2.m_nNumLimitedTimeOffers ?? 1),
    priceDiscountPct: Number(act2.m_flPriceDiscount ?? 20),
    limitedTimeDiscountPct: Number(act2.m_flLimitedTimeOfferPriceDiscount ?? 20),
    upgradeWeightMultiplier: Number(act2.m_flShopUpgradeItemWeightMultiplier ?? 12.0),
    completableRecipeWeightMultiplier: Number(act2.m_flCompletableRecipeWeightMultiplier ?? 0.0),
    excludedCraftableRecipeWeightMultiplier: Number(act2.m_flExcludedInCraftablesCompletableRecipeWeightMultiplier ?? 8.0),
    notAffordableWeightMultiplier: Number(act2.m_flNotAffordableWeightMultiplier ?? 0.04),
    notAffordableRerollWeightMultiplier: Number(act2.m_flNotAffordableRerollWeightMultiplier ?? 0.2),
    alreadySeenNotBoughtWeightMultiplier: Number(act2.m_flAlreadySeenNotBoughtWeightMultiplier ?? 0.5),
    skippedAffordableWeightMultiplier: Number(act2.m_flSkippedAffordableItemsWeightMultiplier ?? 0.05),
    lowCostUpgradedWeightMultiplier: Number(act2.m_flLowCostUpgradedItemWeightMultiplier ?? 0.02),
    lowCostThresholdPct: Number(act2.m_flLowCostThresholdPercentage ?? 20.0),
    antiqueWeightMultiplier: Number(act2.m_flAntiqueWeightMultiplier ?? 0.1),
    antiqueUpgradeEffectiveness: Number(act2.m_flAntiqueUpgradeItemWeightEffectiveness ?? 0.75),
    baseLegendaryAffixChance: Number(act2.m_flBaseLegendaryAffixChance ?? 0.01),
    escalatingLegendaryAffixChance: Number(act2.m_flEscalatingLegendaryAffixChance ?? 0.002),
    rareAffixChance: Number(act2.m_flRareAffixChance ?? 0.08),
    uncommonAffixChance: Number(act2.m_flUncommonAffixChance ?? 0.3),
    enchantmentScrollPriceMultiplier: Number(act2.m_flAffixEnchantmentScrollPriceMultiplier ?? 2.0),
    limitedTimeMaxCostPctOfGold: Number(act2.m_flLimitedTimeOfferMaxCostPercentOfGold ?? 150),
    limitedTimeLateRoundStart: Number(act2.m_nLimitedTimeOfferLateRoundStart ?? 4),
    limitedTimeLateRoundMinItemCost: Number(act2.m_nLimitedTimeOfferLateRoundMinItemCost ?? 1200),
    limitedTimeSlotWeights,
    lifeBasePrice: Number(act2.m_nLifePrice ?? 500),
    lifePriceIncreasePerAscension: Number(act2.m_nLifePriceIncreasePerAscension ?? 100),
    lifeMaxPrice: Number(act2.m_nLifeMaxPrice ?? 800),
    rerollEscalatingCost: Number(act2.m_nRerollEscalatingCost ?? 15),
    rerollQuadraticCost: Number(act2.m_nRerollQuadraticCost ?? 5),
    tomeStartingCost: Number(act2.m_nTomeStartingCost ?? 500),
    tomeEscalatingCost: Number(act2.m_nTomeEscalatingCost ?? 500),
    eventNpcGoldBase: Number(act2.m_nEventNPCGoldRewardBase ?? 250),
    eventNpcGoldIncrement: Number(act2.m_nEventNPCGoldRewardIncrement ?? 250),
    affixRollWeights: {
      ability: Number(act2.m_flAffixAbilityRollWeight ?? 1.0),
      shardScepterAbility: Number(act2.m_flAffixShardScepterAbilityRollWeight ?? 1.25),
      innate: Number(act2.m_flAffixInnateRollWeight ?? 0.5),
      souvenir: Number(act2.m_flAffixSouvenirRollWeight ?? 1.0),
      increasedPerAffix: Number(act2.m_flIncreasedWeightForAbilityAffixPerAffix ?? 0.25),
      increasedForShardScepter: Number(act2.m_flIncreasedWeightForShardScepterAffixes ?? 0.6),
    },
  };

  const roundNameTokens = Array.isArray(act2.m_vecRoundNameLocTokens) ? act2.m_vecRoundNameLocTokens : [];
  const rawRounds = Array.isArray(act2.m_vecRounds) ? act2.m_vecRounds : [];
  const rounds = rawRounds.slice(0, 15).map((r, idx) => {
    const tokenKey =
      idx > 0 && typeof roundNameTokens[idx - 1] === 'string'
        ? roundNameTokens[idx - 1].replace(/^#/, '')
        : '';
    const locName = tokenKey ? dcLoc.get(tokenKey) : null;
    const airlocks = Array.isArray(r.m_vecAirlockEventNPCs) ? r.m_vecAirlockEventNPCs.map((x) => x.m_sEventNPCName) : [];
    const encounters = Array.isArray(r.m_vecEncounterNames) ? r.m_vecEncounterNames : [];
    const isBoss = idx === 4 || idx === 9 || idx === 14;
    const isBonus = idx === 5 || idx === 10;
    const act = idx <= 4 ? 1 : idx <= 9 ? 2 : 3;
    const fallbackName =
      idx === 0
        ? 'Starting Room (Door Prize)'
        : idx === 4
          ? 'Act 1 Boss'
          : idx === 9
            ? 'Act 2 Boss'
            : idx === 14
              ? 'Cogliacci (Final Boss)'
              : `Round ${idx}`;
    return {
      round: idx,
      act,
      name: idx === 0 ? 'Starting Room (Door Prize)' : locName || fallbackName,
      isBoss,
      isBonus,
      perPlayerGoldPool: Number(r.m_nPerPlayerGoldPool ?? 0),
      perPlayerXpPool: Number(r.m_nPerPlayerXPPool ?? 0),
      shopMinItemCost: Number(r.m_nShopMinItemCost ?? 0),
      shopMaxItemCost: Number(r.m_nShopMaxItemCost ?? 10000),
      rerollBaseCost: Number(r.m_nRerollBaseCost ?? (act === 1 ? 50 : act === 2 ? 125 : 200)),
      maxAffixLevelRoll: r.m_nMaxAffixLevelRoll !== undefined ? Number(r.m_nMaxAffixLevelRoll) : null,
      hasShopkeeper: airlocks.includes('npc_dota_dark_carnival_funhouse_event_npc_funhouse_shopkeeper'),
      hasCrumpySouvenir: airlocks.includes('npc_dota_dark_carnival_funhouse_event_npc_crumpy_souvenir'),
      encounters,
    };
  });

  const scheduledMap = new Map();
  for (const s of act2.m_vecScheduledAirlockEventNPCs ?? []) {
    if (s?.m_sEventNPCName) scheduledMap.set(s.m_sEventNPCName, s);
  }
  const groupNpcSet = new Set();
  for (const g of act2.m_vecScheduledAirlockEventNPCGroups ?? []) {
    for (const n of g.m_vecEventNPCNames ?? []) groupNpcSet.add(n);
  }
  const vipRounds = (act2.m_vecOptionalObjectiveRoundGroups ?? []).flatMap((g) => g.m_vecRounds ?? []);

  const npcBlueprints = [
    {
      id: 'fortuna',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_ogre_magi',
      spawnType: 'vip_objective',
      offers: [
        { id: 'reach_chest', labelKey: 'random_gold', descKey: 'random_gold_Description' },
        { id: 'safe_gold', labelKey: 'gain', descKey: 'gain_Description' },
      ],
    },
    {
      id: 'eggmund',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_egg_keeper',
      spawnType: 'scheduled_guaranteed',
      offers: [
        { id: 'take_egg', labelKey: 'take_egg', descKey: 'take_egg_Description' },
        { id: 'turn_in_egg', labelKey: 'turn_in_egg', descKey: 'turn_in_egg_Description' },
        { id: 'double_or_nothing', labelKey: 'double_or_nothing', descKey: 'double_or_nothing_Description' },
        { id: 'decline_egg', labelKey: 'decline_egg', descKey: '' },
      ],
    },
    {
      id: 'zappy',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_zappy',
      spawnType: 'vip_objective',
      offers: [
        { id: 'magic_resistance', labelKey: 'magic_resistance', descKey: 'magic_resistance_Description', affixId: 'item_dark_carnival_affix_event_npc_zappy_magic_resistance' },
        { id: 'spell_amp', labelKey: 'spell_amp', descKey: 'spell_amp_Description', affixId: 'item_dark_carnival_affix_event_npc_zappy_spell_amp' },
        { id: 'take_gold', labelKey: 'gold', descKey: 'gold_Description' },
      ],
    },
    {
      id: 'doozy',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_doozy',
      spawnType: 'scheduled_guaranteed',
      offers: [
        { id: 'augment_amplifier', labelKey: 'universal_amplifier', descKey: '', fallbackDesc: 'Amplifies the power of your augments before the final boss.' },
        { id: 'extra_charge', labelKey: 'item_extra_charge', descKey: '', fallbackDesc: 'Grants +1 charge to a charged active item.' },
      ],
    },
    {
      id: 'asmodeal',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_life_broker',
      spawnType: 'scheduled_group',
      offers: [
        { id: 'trade_gold', labelKey: 'trade_gold', descKey: 'trade_gold_Description' },
        { id: 'hexed_bargain', labelKey: 'trade_shop_discount', descKey: 'trade_shop_discount_Description', affixId: 'item_dark_carnival_affix_event_npc_life_broker_shop_discount' },
        { id: 'unwavering_condition', labelKey: 'trade_unwavering_condition', descKey: 'trade_unwavering_condition_Description' },
      ],
    },
    {
      id: 'tubby',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_tubby',
      spawnType: 'vip_objective',
      offers: [
        { id: 'grow', labelKey: 'grow', descKey: 'grow_Description', affixId: 'item_dark_carnival_affix_event_npc_tiny_grow' },
        { id: 'shrink', labelKey: 'shrink', descKey: 'shrink_Description', affixId: 'item_dark_carnival_affix_event_npc_tiny_shrink' },
        { id: 'take_gold', labelKey: 'gold', descKey: 'gold_Description' },
      ],
    },
    {
      id: 'keeno',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_tonko',
      spawnType: 'vip_objective',
      offers: [
        { id: 'cooldown_reduction', labelKey: 'cooldown_reduction', descKey: 'cooldown_reduction_Description', affixId: 'item_dark_carnival_affix_event_npc_tonko_cooldown_reduction' },
        { id: 'aoe_bonus', labelKey: 'aoe_bonus', descKey: 'aoe_bonus_Description', affixId: 'item_dark_carnival_affix_event_npc_tonko_aoe_bonus' },
        { id: 'take_gold', labelKey: 'gold', descKey: 'gold_Description' },
      ],
    },
    {
      id: 'bashy',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_bashy',
      spawnType: 'vip_objective',
      offers: [
        { id: 'glass_cannon', labelKey: 'glass_cannon', descKey: 'glass_cannon_Description', affixId: 'item_dark_carnival_affix_event_npc_glass_cannon' },
        { id: 'take_gold', labelKey: 'gold', descKey: 'gold_Description' },
      ],
    },
    {
      id: 'splashy',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_splashy',
      spawnType: 'vip_objective',
      offers: [
        { id: 'plunge', labelKey: 'plunge', descKey: 'plunge_Description' },
        { id: 'splash', labelKey: 'splash', descKey: 'splash_Description' },
        { id: 'take_gold', labelKey: 'gold', descKey: 'gold_Description' },
      ],
    },
    {
      id: 'pogo',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_scroll_dealer',
      spawnType: 'vip_objective',
      offers: [
        { id: 'upgrade_tool', labelKey: 'upgrade_tool', descKey: 'upgrade_tool_description' },
        { id: 'cleanse_tool', labelKey: 'cleanse_tool', descKey: 'cleanse_tool_description' },
        { id: 'random_affix', labelKey: 'random_affix', descKey: 'random_affix_description' },
      ],
    },
    {
      id: 'ditto',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_ditto',
      spawnType: 'scheduled_group',
      offers: [
        { id: 'duplicate', labelKey: 'duplicate', descKey: 'duplicate_Description' },
      ],
    },
    {
      id: 'recycleseus',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_scrappy',
      spawnType: 'scheduled_guaranteed',
      offers: [
        { id: 'scrap_item', labelKey: 'scrap', descKey: 'scrap_Description' },
      ],
    },
    {
      id: 'shifty',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_augment_smith',
      spawnType: 'scheduled_group',
      offers: [
        { id: 'fill_slots', labelKey: 'fill', descKey: 'fill_Description' },
      ],
    },
    {
      id: 'smitty',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_augment_tuner',
      spawnType: 'scheduled_group',
      offers: [
        { id: 'tune_augments', labelKey: 'reroll', descKey: 'reroll_Description' },
      ],
    },
    {
      id: 'rubick',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_rubick',
      spawnType: 'secret',
      offers: [
        { id: 'offer_aghanim', labelKey: 'give_item', descKey: '', fallbackDesc: 'Trade a Tome of Aghanim or Aghanim\'s Scepter on Insanity to gain an augment and unlock secret boss Aghanim, The Apex Mage after Cogliacci.' },
      ],
    },
    {
      id: 'crumpy',
      internalId: 'npc_dota_dark_carnival_funhouse_event_npc_crumpy_souvenir',
      spawnType: 'boss_reward',
      offers: [
        { id: 'legendary_souvenir_augment', labelKey: 'augment', descKey: 'augment_description' },
        { id: 'random_souvenir', labelKey: 'random', descKey: '', fallbackDesc: 'Receive a random souvenir for your hero pool.' },
        { id: 'rare_souvenir_augment', labelKey: 'augment_rare', descKey: 'augment_rare_description' },
      ],
    },
  ];

  const eventNpcs = npcBlueprints.map((bp) => {
    const sched = scheduledMap.get(bp.internalId);
    const name = dcLoc.get(`${bp.internalId}:n`) ?? humanizeKey(bp.id);
    const subtitle = formatTooltipText(dcLoc.get(`${bp.internalId}_event_body_description`) ?? '');
    const spawnRounds =
      bp.spawnType === 'vip_objective'
        ? vipRounds
        : bp.spawnType === 'boss_reward'
          ? [0, 4, 9]
          : Array.isArray(sched?.m_vecRounds)
            ? sched.m_vecRounds.map(Number)
            : [];
    const vipPoolCount = Math.max(1, (act2.m_vecOptionalObjectiveVIPs ?? []).length);
    const spawnChancePct =
      bp.spawnType === 'vip_objective'
        ? Number(((3 / vipPoolCount) * 100).toFixed(1))
        : bp.spawnType === 'boss_reward'
          ? 100
          : groupNpcSet.has(bp.internalId)
            ? 50
            : Number(sched?.m_flSpawnChance ?? 100);

    return {
      id: bp.id,
      internalId: bp.internalId,
      name,
      subtitle,
      imgUrl: resolveNpcImageUrl(bp.id),
      spawnType: bp.spawnType,
      spawnChancePct,
      spawnRounds,
      minAscensionLevel: Number(sched?.m_nMinAscensionLevel ?? 0),
      returnVisitDelay: sched?.m_nReturnVisitRoundDelay !== undefined ? Number(sched.m_nReturnVisitRoundDelay) : null,
      offers: bp.offers.map((o) => {
        const affix = o.affixId ? eventNpcAffixById.get(o.affixId) : null;
        const label = formatTooltipText(dcLoc.get(`${bp.internalId}_${o.labelKey}`) ?? humanizeKey(o.id));
        const rawDesc = (o.descKey && dcLoc.get(`${bp.internalId}_${o.descKey}`)) || o.fallbackDesc || affix?.description || '';
        return {
          id: o.id,
          label,
          description: formatTooltipText(o.id === 'double_or_nothing'
            ? rawDesc.replace('{d:gold_reward} gold', 'a larger payout (amount not listed)')
            : rawDesc.replace(/\{d:gold_reward\}/g, '250-750')),
          ...(offerItems[o.id] ? { itemIds: offerItems[o.id] } : {}),
          ...(o.affixId ? { affixId: o.affixId } : {}),
          ...(affix?.values ? { values: affix.values } : {}),
        };
      }),
    };
  });

  const blessings = [];
  const blessingCategoryGuess = (id) => {
    if (id.includes('life') || id.includes('gold') || id.includes('potion')) return 'Resources';
    if (id.includes('shop') || id.includes('reroll') || id.includes('limited_time')) return 'Shop';
    if (id.includes('discount') || id.includes('cost')) return 'Discounts';
    if (id.includes('luck') || id.includes('legendary') || id.includes('augment')) return 'Fortune';
    if (id.includes('armor') || id.includes('health') || id.includes('magic_resistance') || id.includes('revive')) return 'Survival';
    if (id.includes('attack') || id.includes('lifesteal')) return 'Attack';
    if (id.includes('spell') || id.includes('cooldown') || id.includes('aoe') || id.includes('mana') || id.includes('cast_range')) return 'Magic';
    return 'Power';
  };
  for (const [k, v] of Object.entries(dcTokens)) {
    const m = k.match(/^DOTA_LabyrinthBlessing_([a-z0-9_]+)_Name(?::f)?$/);
    if (!m) continue;
    const bid = m[1];
    const descRaw = dcLoc.get(`DOTA_LabyrinthBlessing_${bid}_Desc:f`) ?? dcLoc.get(`DOTA_LabyrinthBlessing_${bid}_Desc`) ?? '';
    const descClean = descRaw
      .replace(/\{s:instance_amount\}/g, 'X')
      .replace(/\{[^}]*plural[^}]*(?:one|=1)\{([^}]+)\}\s*other\{([^}]+)\}\}/g, '$1 / $2');
    blessings.push({
      id: bid,
      name: v,
      description: descClean,
      category: blessingCategoryGuess(bid),
    });
  }

  const recentChanges = [];
  for (let g = 1; g <= 10; g++) {
    const header = dcLoc.get(`DarkCarnival_HeroSelect_RecentChanges_Notes_${g}_Header`);
    if (!header) break;
    const notes = [];
    for (let n = 1; n <= 40; n++) {
      const note = dcLoc.get(`DarkCarnival_HeroSelect_RecentChanges_Notes_${g}_${n}`);
      if (!note) break;
      notes.push(note);
    }
    if (notes.length > 0) {
      recentChanges.push({ dateLabel: header, notes });
    }
  }

  const dataset = {
    meta: {
      generatedAt: new Date().toISOString(),
      valveCommitSha,
      valveCommitDate,
      patchLabel: recentChanges[0]?.dateLabel ?? 'Latest Dota 2 Dark Carnival',
      opendotaMaxMatchId: maxMatchId,
      matchWindowSize: MATCH_WINDOW,
      totalRuns,
      totalWins,
      overallWinRate: Number((overallWinRate * 100).toFixed(2)),
      highRankRuns,
      highRankWins,
      highRankWinRate: Number((highRankWinRate * 100).toFixed(2)),
      avgWinDurationSec: Number(summary.avg_win_dur || 2400),
      dataRangeStart: Number(summary.min_ts || 0),
      dataRangeEnd: Number(summary.max_ts || 0),
      sources: [
        'SteamDatabase/GameTracking-Dota2 (Valve items.txt, dark_carnival vdata & scripts)',
        'OpenDota Public Explorer SQL (game_mode=19, lobby_type=12)',
      ],
    },
    heroes,
    synergies,
    topTeams,
    avoidTeams,
    souvenirs,
    augments,
    items,
    shopConfig,
    rounds,
    eventNpcs,
    blessings,
    recentChanges,
  };

  enrichDatasetImages(dataset, odAbilities);

  console.log('[5/5] Writing atomically and verifying output...');
  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(TMP_PATH, JSON.stringify(dataset, null, 2) + '\n', 'utf8');
  await fs.rename(TMP_PATH, OUTPUT_PATH);

  const stat = await fs.stat(OUTPUT_PATH);
  console.log(
    `OK: Wrote ${OUTPUT_PATH} (${(stat.size / 1024).toFixed(1)} KB) — ` +
      `${heroes.length} heroes, ${totalRuns.toLocaleString()} runs, ${synergies.length} pairs, ` +
      `${souvenirs.length} souvenirs, ${augments.length} augments, ${items.length} items, ${eventNpcs.length} NPCs.`
  );
}

main().catch((err) => {
  console.error('Data pipeline failed:', err);
  process.exit(1);
});
