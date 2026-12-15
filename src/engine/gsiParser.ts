import type { MidwayDataset } from '../types/midway';
import { convertSteamIdToAccountId } from './playerHistory';

export interface ValveGsiRawPayload {
  provider?: {
    name?: string;
    appid?: number;
    timestamp?: number;
  };
  map?: {
    name?: string;
    matchid?: string;
    game_time?: number;
    clock_time?: number;
    game_state?: string;
    customgamename?: string;
  };
  player?: {
    steamid?: string;
    accountid?: string | number;
    name?: string;
    gold?: number;
    gold_reliable?: number;
    gold_unreliable?: number;
    kills?: number;
    deaths?: number;
  };
  hero?: {
    name?: string;
    id?: number;
    level?: number;
    alive?: boolean;
    health?: number;
    max_health?: number;
    health_percent?: number;
    mana_percent?: number;
  };
  items?: Record<string, { name?: string; purchaser?: number; can_cast?: boolean } | undefined>;
}

export interface ParsedGsiState {
  connected: boolean;
  receivedAt: number;
  accountId: number | null;
  playerName: string | null;
  heroInternalName: string | null;
  heroDisplayName: string | null;
  gold: number | null;
  hasItemsSection: boolean;
  ownedItemIds: string[];
  gameState: string | null;
  clockTimeSec: number | null;
  alive: boolean | null;
  healthPercent: number | null;
  customGameName: string | null;
}

const ITEM_SLOT_KEYS = [
  'slot0',
  'slot1',
  'slot2',
  'slot3',
  'slot4',
  'slot5',
  'slot6',
  'slot7',
  'slot8',
  'backpack0',
  'backpack1',
  'backpack2',
  'stash0',
  'stash1',
  'stash2',
  'stash3',
  'stash4',
  'stash5',
  'neutral0',
];

function asFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function disconnectedState(now: number): ParsedGsiState {
  return {
    connected: false,
    receivedAt: now,
    accountId: null,
    playerName: null,
    heroInternalName: null,
    heroDisplayName: null,
    gold: null,
    hasItemsSection: false,
    ownedItemIds: [],
    gameState: null,
    clockTimeSec: null,
    alive: null,
    healthPercent: null,
    customGameName: null,
  };
}

export function parseValveGsiPayload(
  dataset: MidwayDataset,
  raw: unknown,
  now = Date.now()
): ParsedGsiState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return disconnectedState(now);
  }

  const payload = raw as ValveGsiRawPayload;

  const hasKnownSection =
    (payload.provider && typeof payload.provider === 'object') ||
    (payload.map && typeof payload.map === 'object') ||
    (payload.player && typeof payload.player === 'object') ||
    (payload.hero && typeof payload.hero === 'object') ||
    (payload.items && typeof payload.items === 'object');

  if (!hasKnownSection) {
    return disconnectedState(now);
  }

  if (payload.provider?.appid !== undefined && payload.provider.appid !== 570) {
    return disconnectedState(now);
  }

  let heroInternalName: string | null = null;
  let heroDisplayName: string | null = null;
  const rawHeroName = typeof payload.hero?.name === 'string' ? payload.hero.name.trim() : '';
  const rawHeroId = asFiniteNumber(payload.hero?.id);
  if (rawHeroName || rawHeroId !== null) {
    const matchedHero = dataset.heroes.find(
      (h) => (rawHeroName && h.internalName === rawHeroName) || (rawHeroId !== null && h.id === rawHeroId)
    );
    if (matchedHero) {
      heroInternalName = matchedHero.internalName;
      heroDisplayName = matchedHero.name;
    }
  }

  let gold: number | null = null;
  const directGold = asFiniteNumber(payload.player?.gold);
  if (directGold !== null) {
    gold = Math.max(0, Math.min(50000, Math.round(directGold)));
  } else {
    const rel = asFiniteNumber(payload.player?.gold_reliable);
    const unrel = asFiniteNumber(payload.player?.gold_unreliable);
    if (rel !== null || unrel !== null) {
      gold = Math.max(0, Math.min(50000, Math.round((rel ?? 0) + (unrel ?? 0))));
    }
  }

  const knownItemIds = new Set(dataset.items.map((i) => i.id));
  const ownedSet = new Set<string>();
  const hasItemsSection = Boolean(
    payload.items && typeof payload.items === 'object' && !Array.isArray(payload.items)
  );
  if (hasItemsSection && payload.items) {
    for (const slotKey of ITEM_SLOT_KEYS) {
      const slot = payload.items[slotKey];
      const itemName = typeof slot?.name === 'string' ? slot.name.trim() : '';
      if (!itemName || itemName === 'empty') continue;
      if (knownItemIds.has(itemName)) {
        ownedSet.add(itemName);
      } else if (itemName.startsWith('item_dc_')) {
        const baseFallback = itemName.replace(/^item_dc_/, 'item_');
        if (knownItemIds.has(baseFallback)) ownedSet.add(baseFallback);
      } else if (itemName.startsWith('item_')) {
        const dcFallback = itemName.replace(/^item_/, 'item_dc_');
        if (knownItemIds.has(dcFallback)) ownedSet.add(dcFallback);
      }
    }
  }

  const accountId =
    convertSteamIdToAccountId(payload.player?.accountid) ??
    convertSteamIdToAccountId(payload.player?.steamid);
  const playerName =
    typeof payload.player?.name === 'string' && payload.player.name.trim()
      ? payload.player.name.trim()
      : null;

  return {
    connected: true,
    receivedAt: now,
    accountId,
    playerName,
    heroInternalName,
    heroDisplayName,
    gold,
    hasItemsSection,
    ownedItemIds: [...ownedSet],
    gameState: typeof payload.map?.game_state === 'string' ? payload.map.game_state : null,
    clockTimeSec: asFiniteNumber(payload.map?.clock_time),
    alive: typeof payload.hero?.alive === 'boolean' ? payload.hero.alive : null,
    healthPercent: asFiniteNumber(payload.hero?.health_percent),
    customGameName: typeof payload.map?.customgamename === 'string' ? payload.map.customgamename : null,
  };
}

export function generateValveGsiConfig(port = 41905): string {
  return `"Midway Oracle Live GSI"
{
    "uri"           "http://127.0.0.1:${port}/gsi"
    "timeout"       "5.0"
    "buffer"        "0.1"
    "throttle"      "0.2"
    "heartbeat"     "15.0"
    "data"
    {
        "provider"  "1"
        "map"       "1"
        "player"    "1"
        "hero"      "1"
        "items"     "1"
    }
}
`;
}

export function createSampleGsiPayload(heroInternalName = 'npc_dota_hero_legion_commander'): ValveGsiRawPayload {
  return {
    provider: { name: 'Dota 2', appid: 570, timestamp: Math.floor(Date.now() / 1000) },
    map: {
      name: 'dark_carnival',
      clock_time: 742,
      game_state: 'DOTA_GAMERULES_STATE_GAME_IN_PROGRESS',
      customgamename: 'dark_carnival',
    },
    player: {
      name: 'MidwayPlayer',
      gold: 3450,
      gold_reliable: 2450,
      gold_unreliable: 1000,
    },
    hero: {
      name: heroInternalName,
      level: 14,
      alive: true,
      health_percent: 100,
      mana_percent: 88,
    },
    items: {
      slot0: { name: 'item_wind_lace' },
      slot1: { name: 'item_sange' },
      slot2: { name: 'item_power_treads' },
      slot3: { name: 'empty' },
      backpack0: { name: 'empty' },
    },
  };
}
