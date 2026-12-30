import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pagesFor, siteUrl } from './site/pages';

const root = new URL(siteUrl);
const output = 'dist';
const data = JSON.parse(readFileSync(join(output, 'data/midway-data.json'), 'utf8'));
const pages = pagesFor(data);
const xml = readFileSync(join(output, 'sitemap.xml'), 'utf8');
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const expected = pages.map((page) => new URL(page.path, root).href);
assert.deepEqual(urls.sort(), expected.sort(), 'Sitemap must list every canonical page once');
const uniqueTitles = new Set();
const uniqueDescriptions = new Set();
const ids = new Map();
const links = new Map();
let checkedLinks = 0;

for (const page of pages) {
  const url = new URL(page.path, root).href;
  const html = readFileSync(join(output, page.path, 'index.html'), 'utf8');
  const check = (condition, what) => assert(condition, `${url} · ${what}`);
  const anchors = new Set();
  const targets = [];
  ids.set(url, anchors);
  links.set(url, targets);
  const metadata = new Map();
  const canonicals = [];
  let headings = 0;
  let title = '';
  let body = '';
  let json = '';
  const rewriter = new HTMLRewriter()
    .on('head title', { text(t) { title += t.text; } })
    .on('head meta', { element(e) {
      const key = e.getAttribute('property') ?? e.getAttribute('name');
      if (!key) return;
      check(!metadata.has(key), 'Duplicate ' + key);
      metadata.set(key, e.getAttribute('content'));
    } })
    .on('link[rel="canonical"]', { element(e) { canonicals.push(e.getAttribute('href')); } })
    .on('script[type="application/ld+json"]', { text(t) { json += t.text; } })
    .on('body h1', { element() { headings++; } })
    .on('main', { text(t) { body += t.text; } })
    .on('[id]', { element(e) {
      const id = e.getAttribute('id');
      check(!anchors.has(id), 'Duplicate id ' + id);
      anchors.add(id);
    } })
    .on('a', { element(e) {
      const href = e.getAttribute('href');
      check(href && !/^javascript:/i.test(href), 'Non-crawlable link');
      const target = new URL(href, url);
      if (target.origin === root.origin) targets.push(target);
    } })
    .on('img, script[src], link[href]', { element(e) {
      if (e.tagName === 'img') {
        check(e.hasAttribute('alt'), 'Image missing alt');
        check(Number(e.getAttribute('width')) > 0 && Number(e.getAttribute('height')) > 0, 'Image missing dimensions');
      }
      if (e.getAttribute('rel') === 'canonical') return;
      const asset = new URL(e.getAttribute('href') ?? e.getAttribute('src'), url);
      if (asset.origin === root.origin) {
        check(asset.href.startsWith(siteUrl) && existsSync(join(output, asset.pathname.slice(root.pathname.length))),
          'Missing or misplaced asset ' + asset.href);
      }
    } });
  rewriter.transform(html);
  check(headings === 1 && body.trim().length > 200, 'Missing heading or main content');
  check(!/\b(?:undefined|NaN|Infinity)\b/.test(body), 'Invalid data in main content');
  check(title && !uniqueTitles.has(title), 'Missing or repeated title');
  uniqueTitles.add(title);
  const description = metadata.get('description');
  check(description && !uniqueDescriptions.has(description), 'Missing or repeated description');
  uniqueDescriptions.add(description);
  check(!/noindex|nofollow|none/i.test(metadata.get('robots') || ''), 'Blocked by robots meta');
  check(metadata.get('viewport')?.includes('device-width'), 'Missing mobile viewport');
  check(canonicals.length === 1 && canonicals[0] === url && metadata.get('og:url') === url, 'Wrong canonical');
  check(metadata.get('og:image') === siteUrl + 'midway-oracle.png' && metadata.get('twitter:image') === metadata.get('og:image'), 'Broken social preview');
  const graph = JSON.parse(json)['@graph'];
  check(graph[0].url === url && graph[0].description === page.description, 'Wrong structured data');
  if (page.path) {
    check(!html.includes('type="module"'), 'Static guide should work without the app bundle');
    check(graph[1]?.itemListElement.at(-1).item === url, 'Breadcrumb does not end at the current page');
  } else {
    check(body.includes(data.meta.totalRuns.toLocaleString('en-US')), 'Draft missing from initial HTML');
    check(html.includes(`data-snapshot="${data.meta.generatedAt}"`), 'Draft snapshot differs from the published data');
  }
  if (page.hero) {
    const { wins, games, highRankWins, highRankGames } = page.hero;
    for (const n of [wins, games, highRankWins, highRankGames]) {
      check(body.includes(n.toLocaleString('en-US')), 'Missing hero record');
    }
  }
}

const reachable = new Set([siteUrl]);
for (const url of reachable) {
  for (const target of links.get(url)) {
    const hash = target.hash;
    target.hash = '';
    assert(links.has(target.href), `Broken guide link on ${url} to ${target.href}`);
    reachable.add(target.href);
    const appAction = target.href === siteUrl && (/^#(draft|npcs|items|shop)$/.test(hash)
      || data.heroes.some((hero) => hash === '#guide/' + hero.slug));
    assert(!hash || appAction || ids.get(target.href).has(hash.slice(1)), `Broken anchor on ${url} to ${target.href}${hash}`);
    checkedLinks++;
  }
}
assert.equal(reachable.size, pages.length, 'Some pages cannot be reached from the homepage');
for (const item of data.items) {
  const path = item.isAntique ? 'antiques/' : 'items/';
  assert(ids.get(siteUrl + path).has(item.id), 'Missing recipe ' + item.id);
}
for (const npc of data.eventNpcs) assert(ids.get(siteUrl + 'npcs/').has(npc.id), 'Missing NPC ' + npc.id);
const preview = readFileSync(join(output, 'midway-oracle.png'));
assert.equal(preview.toString('ascii', 1, 4), 'PNG');
assert.deepEqual([preview.readUInt32BE(16), preview.readUInt32BE(20)], [1200, 630]);
console.log(`Verified ${pages.length} static pages, ${checkedLinks} internal links, ${data.items.length} items and ${data.eventNpcs.length} NPCs.`);
