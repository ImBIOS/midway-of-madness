import { buildTable, minimums, winningBuilds } from '../../../src/engine/winningBuilds';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { MidwayDataset, RunContext } from '../../../src/types/midway';
import { inventoryRanks, selectCounts } from '../../../src/engine/inventoryRanks';
import { planBuild } from '../../../src/engine/itemPlanner';
import { shopDecision } from '../../../src/engine/shopDecision';

const id = z.string().max(96);
const action = z.strictObject({
  hero: id,
  round: z.int().min(0).max(14),
  gold: z.int().min(0).max(100000),
  difficulty: z.int().min(0).max(5).default(0),
  lives: z.int().min(0).max(5).default(3),
  maxLives: z.int().min(1).max(5).default(3),
  rolls: z.int().min(0).max(100).default(0),
  offers: z.array(id).max(12).default([]),
  inventory: z.array(id).max(24).default([]),
  targets: z.array(id).max(6).default([]),
  discount: id.nullable().default(null),
  limited: z.strictObject({ id, price: z.int().min(1).max(100000) }).optional(),
  incomePct: z.int().min(0).max(100).default(100),
  reserveLife: z.boolean().optional(),
});

export function createApi(read: () => MidwayDataset) {
  const api = new Hono();
  api.get('/health', c => {
    const data = read();
    return c.json({status:'ok', heroes:data.heroes.length, matches:data.inventories?.matches ?? 0,
      generatedAt:data.inventories?.generatedAt, patch:data.meta.patchLabel});
  });
  api.get('/game', c => {
    const {inventories: _inventory,...game} = read();
    return c.json(game);
  });
  api.get('/inventories', c => {
    const snapshot = read().inventories;
    return snapshot ? c.json(snapshot) : c.json({error:'No sample for this patch'}, 503);
  });
  api.get('/heroes/:hero/builds', c => {
    const data = read();
    const hero = data.heroes.find(h => h.slug === c.req.param('hero'));
    if (!hero) return c.json({error:'Unknown hero slug'},404);
    const group = c.req.query('group') ?? 'all';
    const sort = c.req.query('sort') ?? 'confidence';
    const min = Number(c.req.query('min') ?? '2');
    if ((group !== 'all' && group !== 'longRuns' && group !== 'highRank') ||
        (sort !== 'confidence' && sort !== 'wins' && sort !== 'popular') ||
        !minimums.some(n=>n===min)) return c.json({error:'Invalid build filters'},400);
    const stats = buildTable(data.inventories?.heroes[hero.internalName],group);
    const [full,five,four,three] = winningBuilds(stats,sort,min);
    return c.json({hero:hero.slug,group,sort,min,games:stats.games,wins:stats.wins,full,five,four,three});
  });
  api.get('/heroes/:hero/items', c => {
    const data = read();
    const hero = data.heroes.find(h => h.slug === c.req.param('hero'));
    if (!hero) return c.json({error:'Unknown hero slug'},404);
    const group = c.req.query('group') ?? 'all';
    if (group !== 'all' && group !== 'longRuns' && group !== 'highRank') return c.json({error:'Unknown group'},400);
    const sample = data.inventories?.heroes[hero.internalName];
    const records = sample && selectCounts(sample,group);
    const items = inventoryRanks(data,hero,group).map(({item, wins, games, interval},i) => ({
      rank:i+1, id:item.id, name:item.name, cost:item.cost, wins, games, winRate:wins/games, interval,
    }));
    return c.json({hero:hero.slug, group, wins:records?.wins ?? 0, games:records?.games ?? 0,
      source:'OpenDota final inventories', generatedAt:data.inventories?.generatedAt, items});
  });
  api.post('/decision', bodyLimit({maxSize:8192}), async c => {
    const parsed = action.safeParse(await c.req.json().catch(()=>null));
    if (!parsed.success) return c.json({error:'Invalid decision inputs', fields:parsed.error.issues.map(i=>i.path)},400);
    const v = parsed.data;
    const data = read();
    const hero = data.heroes.find(h => h.slug === v.hero);
    if (!hero) return c.json({error:'Unknown hero slug'},404);
    const ids = new Set(data.items.map(i=>i.id));
    const pool = new Set([...hero.itemPool,...hero.antiquePool]);
    const round = data.rounds.find(r=>r.round===v.round);
    if (!round || v.lives > v.maxLives || v.offers.length > data.shopConfig.maxRegularItems ||
        new Set(v.offers).size !== v.offers.length || v.targets.some(i=>!pool.has(i) && !data.inventories?.heroes[hero.internalName]?.items[i]) ||
        (v.discount !== null && !v.offers.includes(v.discount)) ||
        (v.limited && !ids.has(v.limited.id)) || v.inventory.some(i=>!ids.has(i)) ||
        v.offers.some(id => !data.items.some(i=>i.id===id && !i.eventOnly && i.cost>=round.shopMinItemCost && i.cost<=round.shopMaxItemCost))) {
      return c.json({error:'Invalid inventory, lives or shop selection'},400);
    }
    const ctx: RunContext = {heroInternalName:hero.internalName, round:v.round, gold:v.gold,
      lives:v.lives, maxLives:v.maxLives, difficulty:v.difficulty as RunContext['difficulty'],
      rerollsUsedThisRound:v.rolls, hasEldritchCurse:false};
    const input = {data,hero,ctx,targets:v.targets,runs:[],incomePct:v.incomePct,reserveLife:v.reserveLife,
      shop:{ownedComponents:v.inventory,offeredSlots:v.offers,discountedId:v.discount,
        ltoType:v.limited ? 'item' as const : 'none' as const,ltoItemId:v.limited?.id ?? '',
        ltoCost:v.limited?.price ?? 0,scrollWorthBuying:false}};
    const plan = planBuild(input);
    const decision = shopDecision(input,plan);
    return c.json({action:decision?.pick.id ?? 'no-shop', reason:decision?.reason ?? 'No shopkeeper',
      price:decision?.pick.cost ?? 0, reserve:plan.reserve, rollCost:decision?.roll,
      estimatedOfferChancePct:decision?.chance,
      bestAffordableRankedItem:decision?.bestAffordable?.id ?? null,
      estimatedHigherRankChancePct:decision?.complete ? decision.higherChance : null,
      goals:plan.details.map(d=>d.item.id),
      offers:decision?.offers.map(o=>({id:o.id,cost:o.cost,fit:o.fit,rank:o.evidence?.rank,
        wins:o.evidence?.wins,games:o.evidence?.games,interval:o.evidence?.interval,pair:o.pair})),
      purchases:plan.best.ledger.flatMap(r=>r.purchases.map(p=>({round:r.round.round,id:p.item.id,cost:p.cost,source:p.source})))});
  });
  return api;
}
