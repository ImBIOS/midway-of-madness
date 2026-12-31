import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RunGuideView } from '../../components/RunGuideView';
import type { MidwayDataset, RunContext } from '../../types/midway';
import { evaluateNpcForContext } from '../npcAdvisor';
import { buildHeroGameplan } from '../runGuide';

const dataset: MidwayDataset = JSON.parse(readFileSync('public/data/midway-data.json', 'utf8'));
const hero = dataset.heroes.find((entry) => entry.slug === 'legion_commander')!;
const ctx: RunContext = {
  heroInternalName: hero.internalName, difficulty: 2, round: 7, gold: 4500,
  lives: 1, maxLives: 3, hasEldritchCurse: false, rerollsUsedThisRound: 0,
};
const plan = (patch: Partial<RunContext> = {}) => buildHeroGameplan(dataset, { ...ctx, ...patch }, hero);

describe('Run choices', () => {
  it('compares distinct pool items at the next eligible shop, including the refill budget', () => {
    const { nextCoreChoices, lifeReserve } = plan({ round: 4 });
    expect(lifeReserve).toBe(700);
    expect(nextCoreChoices.map(({ shopRound, balance }) => [shopRound, balance])).toEqual([[5, 0], [5, -100]]);
    expect(new Set(nextCoreChoices.map(({ item }) => item.id)).size).toBe(2);
    for (const { item } of nextCoreChoices) expect(hero.itemPool).toContain(item.id);
    expect(plan({ round: 14 }).nextCoreChoices).toEqual([]);
  });

  it('excludes held purchases and accounts for marked discounts in the current shop', () => {
    const [a, b] = plan().nextCoreChoices;
    const state = { ownedComponents: [a.item.id], offeredSlots: [b.item.id], discountedId: b.item.id };
    const next = buildHeroGameplan(dataset, ctx, hero, state).nextCoreChoices;
    expect(next.some(o => o.item.id === a.item.id)).toBe(false);
    expect(next[0].cost).toBe(Math.round(b.item.cost * (1 - dataset.shopConfig.priceDiscountPct / 100)));
    expect(next[0].balance).toBe(ctx.gold - 700 - next[0].cost);
  });

  it('keeps a life and the Antique affordable when suggesting a reroll', () => {
    const { primaryAntique, lifeReserve, nextRerollCost } = plan();
    const gold = primaryAntique!.item.cost + lifeReserve + nextRerollCost;
    expect(plan({ gold: gold - 1 }).stepsNow.some((s) => s.id === 'act2-save')).toBe(true);
    expect(plan({ gold }).stepsNow.some((s) => s.id === 'act2-reroll-ok')).toBe(true);
  });

  it('shows the alternative Antique and both next purchases in the guide', () => {
    const noop = () => {};
    const html = renderToStaticMarkup(
      <RunGuideView dataset={dataset} activeHero={hero} ctx={ctx} isDesktop={false}
        ocrResult={null} ocrScanning={false} ocrStatus="" onScanScreen={noop} onScanImageFile={noop}
        onClearOcr={noop} onOpenHudMode={noop} onUpdateContext={noop} onTrackAndOpenShop={noop}
        onOpenShopCalc={noop} onOpenNpcs={noop} onOpenCodex={noop} />
    );
    expect(html).toContain(plan().backupAntique!.item.name);
    expect(html).toContain('0g left');
    expect(html).toContain('100g short');
    expect(html).toContain('Our assessment');
  });

  it('labels the uniform chest assumption and guarantees a rescue when possible', () => {
    const npc = dataset.eventNpcs.find(n => n.id === 'fortuna')!;
    const result = evaluateNpcForContext(dataset, npc, { ...ctx, gold: 400 });
    expect(result.recommendedOfferId).toBe('safe_gold');
    expect(result.offers.find(o => o.id === 'reach_chest')!.evNote).toContain('77.7%');
    expect(result.offers.find(o => o.id === 'safe_gold')!.evNote).toContain('0g left');
  });

  it('compares the act payout with the refill cost on either side of the threshold', () => {
    const npc = dataset.eventNpcs.find((entry) => entry.id === 'zappy')!;
    const note = (gold: number) => evaluateNpcForContext(dataset, npc, { ...ctx, gold })
      .offers.find((offer) => offer.id === 'take_gold')!.evNote;
    expect(note(199)).toContain('1g short');
    expect(note(200)).toContain('0g left');
  });
});
