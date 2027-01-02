import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GuideLinks, guideSections, heroPath, type GuideSection } from '../../src/components/GuideLinks';
import type { HeroEntry, MidwayDataset } from '../../src/types/midway';
import { HeroGuide, HeroTable, ItemGuide, NpcGuide, ShopGuide } from './guides';

export const siteUrl = process.env.SITE_URL || 'https://imbios.github.io/midway-of-madness/';

export interface Page {
  path: string;
  title: string;
  description: string;
  section?: GuideSection;
  hero?: HeroEntry;
}

export function pagesFor(dataset: MidwayDataset): Page[] {
  const pages: Page[] = [
    {
      path: '',
      title: 'Dota 2 Midway of Madness Guide | Midway Oracle',
      description: 'Pick your Dota 2 Midway of Madness hero, plan a build and check shop odds. Compare OpenDota win rates, item recipes and event NPC choices.',
    },
    {
      path: 'heroes/',
      section: 'heroes',
      title: 'Midway of Madness Hero Builds & Win Rates | Dota 2',
      description: `Compare ${dataset.heroes.length} Midway of Madness heroes by wins and runs at all ranks and Divine+. Open a hero build for item recipes, teammates and augments.`,
    },
    {
      path: 'items/',
      section: 'items',
      title: 'Midway of Madness Item Recipes & Components | Dota 2',
      description: 'Look up Dota 2 Midway of Madness item prices, recipe fees, upgrades and alternate components. Follow each recipe down to its base items.',
    },
    {
      path: 'antiques/',
      section: 'antiques',
      title: 'Midway of Madness Antiques & Recipes | Dota 2',
      description: 'Find each Antique’s components, gold cost and first eligible shop round in Midway of Madness. Check alternate recipes and which heroes can roll it.',
    },
    {
      path: 'npcs/',
      section: 'npcs',
      title: 'Midway of Madness NPC Offers & Choices | Dota 2',
      description: `Check ${dataset.eventNpcs.length} Midway of Madness event NPCs, including Fortuna and Eggmund. Compare rewards, drawbacks, possible rounds and example decisions.`,
    },
    {
      path: 'shop/',
      section: 'shop',
      title: 'Midway of Madness Shop Odds & Reroll Costs | Dota 2',
      description: 'Check each round’s shop limit, reroll prices and extra life costs. Learn how components affect estimated shop odds in Dota 2 Midway of Madness.',
    },
    ...dataset.heroes.map((hero): Page => ({
      path: heroPath(hero),
      section: 'heroes',
      hero,
      title: `${hero.name} Build & Win Rate | Midway of Madness`,
      description: `Plan a ${hero.name} build for Dota 2 Midway of Madness. Compare ${hero.games.toLocaleString('en-US')} public runs, teammate results, item recipes, Antiques and augments.`,
    })),
  ];
  if (new Set(pages.map((p) => p.path)).size !== pages.length) throw new Error('Duplicate guide path');
  return pages;
}

function breadcrumbs(page: Page) {
  const entries = [{ path: '', name: 'Midway Oracle' }];
  if (page.section) entries.push({ path: `${page.section}/`, name: guideSections[page.section] });
  if (page.hero) entries.push({ path: page.path, name: page.hero.name });
  return entries;
}

export function SearchHead({ page }: { page: Page }) {
  const url = new URL(page.path, siteUrl).href;
  const image = new URL('midway-oracle.png', siteUrl).href;
  const imageAlt = 'Midway Oracle, a Dota 2 Midway of Madness guide';
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': page.section && !page.hero ? 'CollectionPage' : 'WebPage',
        name: page.title,
        url, description: page.description, inLanguage: 'en', image,
        isAccessibleForFree: true,
        ...(page.section
          ? { breadcrumb: { '@id': url + '#breadcrumb' } }
          : { significantLink: Object.keys(guideSections).map((key) => new URL(key + '/', siteUrl).href) }),
      },
      ...(page.section ? [{
        '@type': 'BreadcrumbList',
        '@id': url + '#breadcrumb',
        itemListElement: breadcrumbs(page).map(({ path, name }, index) => ({
          '@type': 'ListItem', position: index + 1, name, item: new URL(path, siteUrl).href,
        })),
      }] : []),
    ],
  };

  return (
    <>
      <title>{page.title}</title>
      <meta name="description" content={page.description} />
      <link rel="canonical" href={url} />
      <meta name="robots" content="max-image-preview:large" />
      {!page.path && <meta name="google-site-verification" content="s_dEAg1zqHCvLU1Uln88pDEQe8cKrOjV1euu7x259ho" />}
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="Midway Oracle" />
      <meta property="og:url" content={url} />
      <meta property="og:title" content={page.title} />
      <meta property="og:description" content={page.description} />
      <meta property="og:image" content={image} />
      <meta property="og:image:type" content="image/png" />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={imageAlt} />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={page.title} />
      <meta name="twitter:description" content={page.description} />
      <meta name="twitter:image" content={image} />
      <meta name="twitter:image:alt" content={imageAlt} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }} />
    </>
  );
}

export function sitemap(pages: Page[]) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...pages.map((page) => `  <url><loc>${new URL(page.path, siteUrl).href}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n');
}

function content(page: Page, data: MidwayDataset, base: string): ReactNode {
  if (page.hero) return <HeroGuide data={data} hero={page.hero} base={base} />;
  switch (page.section) {
    case 'heroes': return <HeroTable data={data} base={base} />;
    case 'antiques':
    case 'items': return <ItemGuide data={data} base={base} antiques={page.section === 'antiques'} />;
    case 'npcs': return <NpcGuide data={data} base={base} />;
    case 'shop': return <ShopGuide data={data} base={base} />;
  }
}

export function GuideDocument({ page, data, css }: { page: Page; data: MidwayDataset; css: string }) {
  const base = '../'.repeat(page.path.split('/').length - 1);
  const rebaseIcon = <T extends { imgUrl: string | null },>(entry: T): T =>
    entry.imgUrl?.startsWith('./') ? { ...entry, imgUrl: base + entry.imgUrl.slice(2) } : entry;
  data = { ...data, items: data.items.map(rebaseIcon), eventNpcs: data.eventNpcs.map(rebaseIcon) };
  const trail = breadcrumbs(page);
  return (
    <html lang="en" className="dark">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#0a080c" />
        <SearchHead page={page} />
        <link rel="icon" href={base + 'icon.png'} sizes="128x128" type="image/png" />
        <link rel="apple-touch-icon" href={base + 'apple-touch-icon.png'} />
        <link rel="stylesheet" href={base + css} />
      </head>
      <body className="antialiased">
        <a className="skip-link" href="#guide">Skip to guide</a>
        <header className="border-b border-white/10 bg-[#100c15]/90">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-4 sm:px-6">
            <a className="inline-flex items-center gap-3 font-display text-xl font-bold" href={base}>
              <img src={base + 'icon.png'} alt="" width="38" height="38" />
              Midway Oracle
            </a>
            <GuideLinks base={base} current={page.hero ? undefined : page.section} />
          </div>
        </header>
        <main className="reference mx-auto max-w-6xl px-4 pt-6 pb-12 sm:px-6" id="guide">
          <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap gap-2 text-xs text-[#c7bcd2]">
            {trail.map(({ path, name }, index) => (
              <span key={path}>
                {index > 0 && <span aria-hidden="true" className="mr-2">/</span>}
                {index === trail.length - 1 ? <span aria-current="page">{name}</span> : <a href={base + path}>{name}</a>}
              </span>
            ))}
          </nav>
          <p className="font-mono-num text-xs tracking-widest text-[#e2b154] uppercase">Dota 2 · Midway of Madness</p>
          {content(page, data, base)}
        </main>
        <footer className="border-t border-white/10 text-sm text-[#c7bcd2]">
          <div className="mx-auto max-w-6xl space-y-4 px-4 py-7 sm:px-6">
            <p>
              Updated <time dateTime={data.meta.generatedAt}>{data.meta.generatedAt.slice(0, 10)}</time> UTC.
              {' '}Game data from <a className="underline" href={`https://github.com/SteamDatabase/GameTracking-Dota2/tree/${data.meta.valveCommitSha}`}>Valve’s game files</a>.
              {' '}Public match records from <a className="underline" href="https://www.opendota.com/explorer">OpenDota</a>.
            </p>
            <a className="live-only inline-block font-semibold text-[#ffe29a] underline underline-offset-4" href={base}>Open the interactive draft and match guide</a>
          </div>
        </footer>
      </body>
    </html>
  );
}

export function guideHtml(page: Page, data: MidwayDataset, css: string) {
  return '<!doctype html>\n' + renderToStaticMarkup(<GuideDocument page={page} data={data} css={css} />);
}
