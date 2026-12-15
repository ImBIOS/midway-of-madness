import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { MidwayDataset, RunContext } from '../../types/midway';
import { createSampleGsiPayload, generateValveGsiConfig, parseValveGsiPayload } from '../gsiParser';
import { analyzeOcrScreenText } from '../ocrMatcher';

const dataset: MidwayDataset = JSON.parse(
  readFileSync(path.resolve(__dirname, '../../../public/data/midway-data.json'), 'utf8')
);

function makeCtx(overrides: Partial<RunContext> = {}): RunContext {
  return {
    heroInternalName: 'npc_dota_hero_legion_commander',
    difficulty: 2,
    round: 7,
    gold: 2800,
    lives: 2,
    maxLives: 3,
    hasEldritchCurse: false,
    rerollsUsedThisRound: 0,
    ...overrides,
  };
}

describe('Valve Game State Integration (GSI) Parser', () => {
  it('parses hero, gold, and owned inventory items cleanly from Valve GSI JSON', () => {
    const sample = createSampleGsiPayload('npc_dota_hero_legion_commander');
    const parsed = parseValveGsiPayload(dataset, sample, 1700000000000);

    expect(parsed.connected).toBe(true);
    expect(parsed.heroInternalName).toBe('npc_dota_hero_legion_commander');
    expect(parsed.heroDisplayName).toBe('Legion Commander');
    expect(parsed.gold).toBe(3450);
    expect(parsed.ownedItemIds).toContain('item_wind_lace');
    expect(parsed.ownedItemIds).toContain('item_sange');
    expect(parsed.ownedItemIds).not.toContain('empty');
  });

  it('falls back to reliable + unreliable gold and safely handles malformed payloads', () => {
    const reliableOnly = parseValveGsiPayload(dataset, {
      player: { gold_reliable: 900, gold_unreliable: 450 },
      hero: { name: 'npc_dota_hero_oracle' },
    });
    expect(reliableOnly.gold).toBe(1350);
    expect(reliableOnly.heroDisplayName).toBe('Oracle');

    const bogus = parseValveGsiPayload(dataset, null);
    expect(bogus.connected).toBe(false);
    expect(bogus.ownedItemIds).toEqual([]);
  });

  it('generates valid Valve GSI config targeting localhost', () => {
    const cfg = generateValveGsiConfig(41905);
    expect(cfg).toContain('"uri"');
    expect(cfg).toContain('http://127.0.0.1:41905/gsi');
    expect(cfg).toContain('"items"');
  });
});

describe('Midway Screen OCR Fuzzy Matcher', () => {
  const lc = dataset.heroes.find((h) => h.slug === 'legion_commander')!;

  it('detects an Event NPC even with OCR typos and returns the exact verdict', () => {
    const ocr = 'Stage 2-2   F0rtuna   Thanks for saving me   Reach for the Chest   Safe Option 300g';
    const result = analyzeOcrScreenText(dataset, makeCtx(), lc, ocr);

    expect(result.sceneType).toBe('npc');
    expect(result.matchedNpc?.npc.id).toBe('fortuna');
    expect(result.matchedNpc?.verdict).toBe('TAKE');
    expect(result.detectedRound).toBe(7);
    expect(result.recommendation).toContain('Reach for the Chest');
  });

  it('detects Shop items, Antiques, Limited-Time Souvenirs, and round stage', () => {
    const ocr = 'Stage 2-3  LIMITED TIME -20% OFF Souvenir  Min0taur H0rn 3925  Wind Lace 225  Gold 4100';
    const result = analyzeOcrScreenText(dataset, makeCtx(), lc, ocr);

    expect(result.sceneType).toBe('shop');
    expect(result.detectedRound).toBe(8);
    expect(result.detectedLtoType).toBe('souvenir');
    expect(result.detectedGold).toBe(4100);
    expect(result.matchedItems.some((i) => i.name === 'Minotaur Horn')).toBe(true);
    expect(result.matchedItems.some((i) => i.name === 'Wind Lace')).toBe(true);
  });

  it('detects and ranks Souvenir draft popup options against the active hero pool', () => {
    const coreId = lc.souvenirPool[0];
    const coreSouv = dataset.souvenirs.find((s) => s.id === coreId)!;
    const offSouv = dataset.souvenirs.find(
      (s) => !lc.souvenirPool.includes(s.id) && !lc.flexSouvenirPool.includes(s.id)
    )!;

    const ocr = `Choose a Souvenir:  ${offSouv.name}   |   ${coreSouv.name}`;
    const result = analyzeOcrScreenText(dataset, makeCtx(), lc, ocr);

    expect(result.sceneType).toBe('draft_popup');
    expect(result.matchedSouvenirs.length).toBeGreaterThanOrEqual(2);
    expect(result.matchedSouvenirs[0].souvenir.id).toBe(coreSouv.id);
    expect(result.matchedSouvenirs[0].poolTag).toBe('Core Pool');
  });
});
