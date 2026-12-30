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
    expect(parsed.hasItemsSection).toBe(true);
    expect(parsed.heroInternalName).toBe('npc_dota_hero_legion_commander');
    expect(parsed.heroDisplayName).toBe('Legion Commander');
    expect(parsed.gold).toBe(3450);
    expect(parsed.ownedItemIds).toContain('item_wind_lace');
    expect(parsed.ownedItemIds).toContain('item_sange');
    expect(parsed.ownedItemIds).not.toContain('empty');
  });

  it('rejects empty objects and non-Dota appids, and clears inventory when items section is empty', () => {
    expect(parseValveGsiPayload(dataset, {}).connected).toBe(false);
    expect(parseValveGsiPayload(dataset, { provider: { appid: 730 } }).connected).toBe(false);
    expect(parseValveGsiPayload(dataset, null).connected).toBe(false);

    const cleared = parseValveGsiPayload(dataset, {
      provider: { appid: 570 },
      items: { slot0: { name: 'empty' }, slot1: { name: 'empty' } },
    });
    expect(cleared.connected).toBe(true);
    expect(cleared.hasItemsSection).toBe(true);
    expect(cleared.ownedItemIds).toEqual([]);
  });

  it('falls back to reliable + unreliable gold and maps bidirectional item_dc_ IDs', () => {
    const reliableOnly = parseValveGsiPayload(dataset, {
      player: { gold_reliable: 900, gold_unreliable: 450 },
      hero: { name: 'npc_dota_hero_oracle' },
      items: { slot0: { name: 'item_vambrace' } },
    });
    expect(reliableOnly.gold).toBe(1350);
    expect(reliableOnly.heroDisplayName).toBe('Oracle');
    const hasVambrace = reliableOnly.ownedItemIds.some((id) => id.includes('vambrace'));
    expect(hasVambrace).toBe(true);
  });

  it('counts separate inventory slots toward recipes that require two copies', () => {
    const parsed = parseValveGsiPayload(dataset, {
      items: { slot0: { name: 'item_hyperstone' }, slot1: { name: 'item_hyperstone' } },
    });
    expect(parsed.ownedItemIds).toEqual(['item_hyperstone', 'item_hyperstone']);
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

  it.each([['Dagon', 'item_dagon'], ['Dagon 5', 'item_dagon_5'], ['Dagon (Level 3)', 'item_dagon_3']])(
    'matches only the displayed upgrade for %s', (name, id) => {
      const scan = analyzeOcrScreenText(dataset, makeCtx(), lc, `Shop  ${name}  Gold 8000`);
      expect(scan.matchedItems.filter((item) => item.name === 'Dagon').map((item) => item.id)).toEqual([id]);
    }
  );

  it('detects an Event NPC even with OCR typos and returns the exact verdict', () => {
    const ocr = 'Stage 2-2   F0rtuna   Thanks for saving me   Reach for the Chest   Safe Option 300g';
    const result = analyzeOcrScreenText(dataset, makeCtx(), lc, ocr);

    expect(result.sceneType).toBe('npc');
    expect(result.matchedNpc?.npc.id).toBe('fortuna');
    expect(result.matchedNpc?.verdict).toBe('TAKE');
    expect(result.detectedRound).toBe(7);
    expect(result.recommendation).toContain('Reach for the Chest');
  });

  it('never recommends clicking an AVOID trap when an Event NPC verdict is SKIP (e.g. Asmodeal)', () => {
    const ocr = 'Stage 2-1  Asmodeal  Hexed Bargain Augment  Demonic Contract';
    const result = analyzeOcrScreenText(dataset, makeCtx({ round: 6 }), lc, ocr);

    expect(result.sceneType).toBe('npc');
    expect(result.matchedNpc?.npc.id).toBe('asmodeal');
    expect(result.matchedNpc?.verdict).toBe('SKIP');
    expect(result.recommendation).toMatch(/^Skip all offers\./);
    expect(result.recommendation).not.toContain('Click "Hexed Bargain');
  });

  it('does not let generic Eldritch text hijack Shop screenshots into Augment popups', () => {
    const ocr = 'Stage 2-3  Eldritch Curse Active  Minotaur Horn 3925  Wind Lace 225  Gold 4100';
    const result = analyzeOcrScreenText(dataset, makeCtx(), lc, ocr);

    expect(result.detectedEldritch).toBe(true);
    expect(result.matchedAugments).toHaveLength(0);
    expect(result.sceneType).toBe('shop');
    expect(result.matchedItems.some((i) => i.name === 'Minotaur Horn')).toBe(true);
  });

  it('detects Shop items, deduplicates substring items, ignores non-gold numbers, and parses 2,450g', () => {
    const ocr = 'Stage 2-3  Dealing 450 damage  Trickster Cloak  Sange and Yasha  2,450g';
    const result = analyzeOcrScreenText(dataset, makeCtx(), lc, ocr);

    expect(result.sceneType).toBe('shop');
    expect(result.detectedGold).toBe(2450);
    const names = result.matchedItems.map((i) => i.name);
    expect(names).toContain('Trickster Cloak');
    expect(names).toContain('Sange and Yasha');
    expect(names).not.toContain('Cloak');
    expect(names).not.toContain('Sange');
    expect(names).not.toContain('Yasha');

    const noGold = analyzeOcrScreenText(dataset, makeCtx(), lc, 'Dealing 450 physical damage in Cloakroom');
    expect(noGold.detectedGold).toBeNull();
    expect(noGold.matchedItems.map((i) => i.name)).not.toContain('Cloak');
  });

  it('detects short 3-letter hero names like Axe and Kez and does not force Round 14 on Cogliacci mention', () => {
    const axeRes = analyzeOcrScreenText(dataset, makeCtx(), lc, 'Hero: Axe  Zappy +15% Magic Resistance vs Cogliacci');
    expect(axeRes.detectedHeroInternalName).toBe('npc_dota_hero_axe');
    expect(axeRes.detectedRound).toBeNull();
  });

  it('does not let Axe souvenir, Keen Optic, or Wheel of Fortune hijack Shop OCR scans', () => {
    const axeShop = analyzeOcrScreenText(
      dataset,
      makeCtx(),
      lc,
      "Stage 2-3  Hero: Axe  Vindicator's Axe 3200  Ogre Axe 1000  Gold 3500"
    );
    expect(axeShop.sceneType).toBe('shop');
    expect(axeShop.matchedSouvenirs).toHaveLength(0);
    expect(axeShop.matchedItems.some((i) => i.name === "Vindicator's Axe")).toBe(true);

    const opticShop = analyzeOcrScreenText(
      dataset,
      makeCtx(),
      lc,
      'Stage 1-2  Keen Optic  Wind Lace 225'
    );
    expect(opticShop.matchedNpc).toBeNull();
    expect(opticShop.sceneType).toBe('shop');

    const wheelSouv = analyzeOcrScreenText(
      dataset,
      makeCtx(),
      lc,
      'Choose a Souvenir:  Wheel of Fortune  Keen Beacon'
    );
    expect(wheelSouv.matchedNpc).toBeNull();
    expect(wheelSouv.sceneType).toBe('draft_popup');
    expect(wheelSouv.matchedSouvenirs.some((s) => s.souvenir.name === 'Wheel of Fortune')).toBe(true);
  });

  it('sorts all matched Souvenirs by hero pool priority before slicing top 4', () => {
    const coreId = lc.souvenirPool[lc.souvenirPool.length - 1];
    const coreSouv = dataset.souvenirs.find((s) => s.id === coreId)!;
    const offSouvs = dataset.souvenirs
      .filter((s) => !lc.souvenirPool.includes(s.id) && !lc.flexSouvenirPool.includes(s.id) && s.name.length >= 6)
      .slice(0, 5);

    const ocr = `Choose a Souvenir: ${offSouvs.map((s) => s.name).join(' | ')} | ${coreSouv.name}`;
    const result = analyzeOcrScreenText(dataset, makeCtx(), lc, ocr);

    expect(result.sceneType).toBe('draft_popup');
    expect(result.matchedSouvenirs[0].souvenir.id).toBe(coreSouv.id);
    expect(result.matchedSouvenirs[0].poolTag).toBe('Core Pool');
  });
});
