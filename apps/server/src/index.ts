import { env } from '@midway-fs/env/server';
import { Hono } from 'hono';
import { serveStatic } from 'hono/bun';
import { secureHeaders } from 'hono/secure-headers';
import type { MidwayDataset } from '../../../src/types/midway';
import type { Inventories } from '../../../src/engine/inventoryRanks';
import { createApi } from './api';

function combine(game: MidwayDataset, sample: Inventories) {
  if (!game.heroes.length || !game.items.length || !sample.matches ||
      game.meta.valveCommitSha !== sample.sample.valveCommitSha ||
      Object.values(sample.heroes).reduce((n,h)=>n+h.games,0) !== 4*sample.matches) {
    throw Error('Inconsistent game and inventory snapshots');
  }
  return {...game, inventories:sample};
}
let data = combine(await Bun.file('dist/data/midway-data.json').json(), await Bun.file('dist/data/inventories.json').json());

// GitHub Pages publishes both files together after the daily integrity checks.
async function refresh() {
  const load = async (file:string) => {
    const response = await fetch('https://imbios.github.io/midway-of-madness/data/'+file+'.json',
      {signal:AbortSignal.timeout(15000), redirect:'error'});
    if (!response.ok) throw Error('Snapshot request failed');
    return response.json();
  };
  const [game,sample] = await Promise.all([load('midway-data'),load('inventories')]);
  const next = combine(game,sample);
  if (next.inventories.generatedAt >= data.inventories.generatedAt && next.meta.generatedAt >= data.meta.generatedAt) data = next;
}
if (env.NODE_ENV === 'production') {
  const check = () => refresh().catch(()=>console.warn('Keeping last verified data after refresh failure'));
  void check();
  setInterval(check, 3600000);
}
const app = new Hono();
app.use(secureHeaders({crossOriginResourcePolicy:'cross-origin'}));
app.route('/api', createApi(()=>data));
app.get('/robots.txt',c=>c.text('User-agent: *\nAllow: /\nSitemap: '+new URL('/sitemap.xml',c.req.url).href+'\n'));
app.use('/assets/*',async(c,next)=>{await next(); if(c.res.ok)c.header('Cache-Control','public,max-age=31536000,immutable');});
app.use('/*',serveStatic({root:'./dist'}));
export default {port:env.PORT,fetch:app.fetch};
