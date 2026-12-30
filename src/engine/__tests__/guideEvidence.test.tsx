import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RunGuideView } from '../../components/RunGuideView';
import { ItemRecipeTree } from '../../components/ItemRecipeTree';
import type { MidwayDataset, RunContext } from '../../types/midway';
import { buildHeroGameplan } from '../runGuide';
import { evaluateShopSituation } from '../shopAdvisor';

const dataset: MidwayDataset = JSON.parse(readFileSync('public/data/midway-data.json', 'utf8'));
const hero = dataset.heroes.find((h) => h.slug === 'legion_commander')!;
const context: RunContext = {
  heroInternalName: hero.internalName, difficulty: 3, round: 6, gold: 800,
  lives: 2, maxLives: 3, hasEldritchCurse: false, rerollsUsedThisRound: 0,
};
const noop = () => {};

describe('Play Match', () => {
  it('shows the selected recipes next to the advice and its inputs', () => {
    const plan = buildHeroGameplan(dataset, context, hero);
    const out = renderToStaticMarkup(
      <RunGuideView dataset={dataset} activeHero={hero} ctx={context} isDesktop={false}
        ocrResult={null} ocrScanning={false} ocrStatus="" onScanScreen={noop} onScanImageFile={noop}
        onClearOcr={noop} onOpenHudMode={noop} onUpdateContext={noop} onTrackAndOpenShop={noop}
        onOpenShopCalc={noop} onOpenNpcs={noop} onOpenCodex={noop} />
    );
    const selected = plan.primaryAntique!;
    expect(out).toContain(renderToStaticMarkup(<ItemRecipeTree dataset={dataset} item={selected.item} />));
    expect(out).toContain(selected.oddsNote);
    expect(out).toContain('Our pick');
    for (const { item, reason } of plan.coreItems) {
      expect(out).toContain(renderToStaticMarkup(<ItemRecipeTree dataset={dataset} item={item} compact />));
      expect(out).toContain(reason);
    }
    expect(out).toContain('linked augments');
    expect(out).not.toMatch(/undefined|NaN/);
  });

  it('uses the same refill priority in the guide and calculator', () => {
    const report = evaluateShopSituation(dataset, context, {
      targetItemIds: [], ownedComponentIds: [], offeredSlotItemIds: [], discountedItemId: null,
      ltoType: 'none', ltoItemId: null, ltoCost: 0, scrollWorthBuying: false,
    });
    const plan = buildHeroGameplan(dataset, context, hero);
    expect(report.actions[0].id).toBe('buy-life');
    expect(plan.stepsNow[0].id).toBe('refill-life');
    expect(plan.stepsNow[0].title).toContain(`${report.lifePrice}g`);
  });
});
