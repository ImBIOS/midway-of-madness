import { readFileSync } from 'node:fs';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { defineConfig } from 'vite';
import App from '../../src/App';
import type { MidwayDataset } from '../../src/types/midway';
import { guideHtml, pagesFor, SearchHead, sitemap } from './pages';

export default defineConfig({
  plugins: [{
    name: 'midway-static-guides',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const index = bundle['index.html'];
        const entry = Object.values(bundle).find((chunk) => chunk.type === 'chunk' && chunk.isEntry);
        const css = entry?.type === 'chunk' && entry.viteMetadata?.importedCss.values().next().value;
        if (index?.type !== 'asset' || typeof index.source !== 'string' || !css) {
          this.error('The Vite HTML entry and its stylesheet are required to publish guides.');
        }
        const data: MidwayDataset = JSON.parse(readFileSync('public/data/midway-data.json', 'utf8'));
        const pages = pagesFor(data);
        const [home, ...guides] = pages;
        const bodyFont = Object.keys(bundle).find((file) => file.includes('plus-jakarta-sans-') && file.endsWith('.woff2'));
        const preload = bodyFont ? <link rel="preload" href={'./' + bodyFont} as="font" type="font/woff2" crossOrigin="anonymous" /> : null;
        index.source = index.source
          .replace('<title>Midway Oracle</title>', () => renderToStaticMarkup(<>{preload}<SearchHead page={home} /></>))
          .replace('<div id="root"></div>', () => renderToString(
            <div id="root" data-snapshot={data.meta.generatedAt}><App dataset={data} /></div>
          ));
        if (!index.source.includes('rel="canonical"') || !index.source.includes('<h1')) {
          this.error('The homepage is missing its canonical URL or pre-rendered draft.');
        }
        for (const page of guides) {
          this.emitFile({ type: 'asset', fileName: page.path + 'index.html', source: guideHtml(page, data, css) });
        }
        this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap(pages) });
      },
    },
  }],
});
