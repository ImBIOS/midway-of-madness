import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import App from '../../src/App';
import { heroPath } from '../../src/components/GuideLinks';
import { formatRecord } from '../../src/engine/heroDraft';
import type { MidwayDataset } from '../../src/types/midway';
import { GuideDocument, pagesFor, SearchHead, siteUrl, sitemap } from './pages';

const data: MidwayDataset = JSON.parse(readFileSync('public/data/midway-data.json', 'utf8'));
const pages = pagesFor(data);
const renderGuide = (path: string) => renderToStaticMarkup(
  <GuideDocument page={pages.find((p) => p.path === path)!} data={data} css="assets/index.css" />
);

describe('Static Midway guides', () => {
  it('renders public draft evidence and crawlable links without a browser or profile', () => {
    const home = renderToStaticMarkup(<App dataset={data} />);
    expect(home).toContain(data.meta.totalRuns.toLocaleString('en-US'));
    expect(home).toContain('Measured results');
    for (const section of ['heroes', 'items', 'antiques', 'npcs', 'shop']) {
      expect(home).toContain(`href="./${section}/"`);
    }
    expect(home).not.toContain('midway-oracle-session');
  });

  it('keeps Search Console verification on the public homepage only', () => {
    for (const page of pages) {
      const head = renderToStaticMarkup(<SearchHead page={page} />);
      expect(head.includes('name="google-site-verification"')).toBe(page.path === '');
    }
  });

  it('keeps canonical hero URLs stable across ranking changes and separates game IDs from names', () => {
    const paths = pages.map((page) => page.path).sort();
    const reversed = pagesFor({ ...data, heroes: [...data.heroes].reverse() });
    expect(reversed.map((page) => page.path).sort()).toEqual(paths);
    expect(heroPath({ name: 'Bex & Bogg' })).toBe('heroes/bex-bogg/');
    expect(heroPath({ name: 'Windranger' })).toBe('heroes/windranger/');
    const xml = sitemap(pages);
    expect(xml).not.toContain('#');
    for (const path of paths) expect(xml).toContain(`<loc>${siteUrl}${path}</loc>`);
    expect(() => pagesFor({ ...data, heroes: [data.heroes[0], data.heroes[0]] })).toThrow('Duplicate guide path');
  });

  it('includes actual records, nested recipes and a playable link on the hero page', () => {
    const hero = data.heroes.find((h) => h.slug === 'windrunner')!;
    const guide = renderGuide(heroPath(hero));
    expect(guide).toContain(formatRecord(hero.wins, hero.games));
    expect(guide).toContain(formatRecord(hero.highRankWins, hero.highRankGames));
    expect(guide).toContain('href="../../#guide/windrunner"');
    expect(guide).toContain('href="../../assets/index.css"');
    expect(guide).toContain('Estimated for round');
    expect(guide).toContain('Recipe');
    expect(guide).toContain('BreadcrumbList');
    expect(guide).not.toContain('midway-data.json');
  });

  it('keeps non-purchasable items, alternate recipes, NPC reasoning and no-shop rounds visible', () => {
    const items = renderGuide('items/');
    const antiques = renderGuide('antiques/');
    const npcs = renderGuide('npcs/');
    const shop = renderGuide('shop/');
    for (const item of data.items) expect(item.isAntique ? antiques : items).toContain(`id="${item.id}"`);
    expect(antiques).toContain('Recipe 3 of 3');
    expect(antiques).toContain('Mantle of Intelligence');
    expect(items).toContain('Valve marks this recipe as disabled');
    expect(npcs).toContain('If every amount is equally likely');
    expect(npcs).toContain('Fragile Egg');
    expect(shop.match(/No shopkeeper/g)).toHaveLength(data.rounds.filter((r) => !r.hasShopkeeper).length);
  });

  it('keeps imported strings inside JSON-LD even if they contain HTML delimiters', () => {
    const name = 'Example </script><b>Hero</b>';
    const hero = { ...data.heroes[0], name };
    const page = pagesFor({ ...data, heroes: [hero] }).at(-1)!;
    const head = renderToStaticMarkup(<SearchHead page={page} />);
    expect(head.match(/<\/script>/g)).toHaveLength(1);
    expect(head).not.toContain('<b>Hero</b>');
    const schema = JSON.parse(head.match(/<script type="application\/ld\+json">(.+)<\/script>/)![1]);
    expect(schema['@graph'][1].itemListElement.at(-1).name).toBe(name);
  });
});
