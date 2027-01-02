import { rate } from '../engine/inventoryRanks';
import type { ShopLogger } from './RunJournal';
import { shopDecision } from '../engine/shopDecision';
import { useMemo, useState } from 'react';
import type { ShopSessionState } from '../App';
import { planBuild, type PlannerInput } from '../engine/itemPlanner';
import { formatInterval } from '../engine/draftStats';
import { getItemDisplayName as name } from '../engine/itemRecipes';
import { analyzeTargetItemOdds, shouldPrioritizeLife } from '../engine/shopAdvisor';
import { ItemSummary } from './ItemRecipeTree';

type Props = Omit<PlannerInput, 'incomePct' | 'reserveLife' | 'fill'> & {
  logShop?: ShopLogger;
  toggle: (id: string) => void;
  update: (patch: Partial<ShopSessionState>) => void;
};
const field = 'mt-1 block w-full rounded-lg border border-white/20 bg-[#17121d] p-2 text-sm text-white';
const chip = 'rounded-lg border border-white/20 px-2 py-1 hover:border-[#ffe29a]';
const gold = (n: number) => n.toLocaleString() + 'g';
const sources = {
  limited: 'limited offer', discount: 'discounted offer', offered: 'in shop',
  recipe: 'if recipe available', conditional: 'if offered',
};

export function ItemBuildPlanner({ data, ctx, hero, shop, targets, runs, toggle, update, logShop }: Props) {
  const [incomePct, setIncome] = useState(100);
  const [reserveMode, setReserve] = useState('auto');
  const [fill, setFill] = useState(true);
  const plan = useMemo(() => planBuild({ data, ctx, hero, shop, targets, runs, incomePct, fill,
    reserveLife: reserveMode === 'auto' ? undefined : reserveMode === 'yes' }),
    [data, ctx, hero, shop, targets, runs, incomePct, fill, reserveMode]);
  const decision = useMemo(() => shopDecision({data, hero, ctx, shop, targets, runs}, plan),
    [data, hero, ctx, shop, targets, runs, plan]);
  const { best, alternative, details, reserve, items } = plan;
  const inventory = shop.ownedComponents;
  const round = data.rounds.find(r => r.round === ctx.round);
  const offers = shop.offeredSlots;
  const byId = useMemo(() => new Map(data.items.map(i => [i.id, i])), [data.items]);
  const catalog = useMemo(() => data.items.slice().sort((a,b) => name(a).localeCompare(name(b))), [data.items]);
  const label = (id: string) => byId.has(id) ? name(byId.get(id)!) : id;
  const first = best.ledger.find(row => row.purchases.length);
  const next = first?.purchases[0];
  const available = Math.max(0, ctx.gold - reserve);
  const title = next && first
    ? (first.round.round === ctx.round ? 'Now' : 'Save for R' + first.round.round) + ' · ' +
      name(next.item) + ' · ' + gold(next.cost) + ' ' + sources[next.source]
    : !details.length ? 'Choose a target to start' : 'No purchase fits the remaining shops and budget';
  const summarize = (route: typeof best) => {
    const steps = route.ledger.flatMap(row => row.purchases.map(p => 'R' + row.round.round + ' ' + name(p.item)));
    return <><strong>{route.completed}/{details.length} complete · {gold(route.spent)} spent · {gold(route.gold)} left</strong>
      <div>{steps.join(' → ') || 'Save through the final round'}</div></>;
  };
  return (<>
    {decision && <section className="carnival-panel mb-3 rounded-2xl border border-[#5eead4]/40 p-4 text-sm leading-relaxed text-[#cdc5d5]" id="shop-decision" tabIndex={-1} aria-label="Shop decision">
      <div className="text-xs font-semibold uppercase tracking-wider text-[#5eead4]">Shop decision · Round {ctx.round}</div>
      <h2 className="mt-1 text-xl font-bold text-[#ffe29a]">{decision.pick.name} · {gold(ctx.gold - decision.pick.cost)} left</h2>
      {targets.length>=3 && <p className="my-1 text-xs text-[#5eead4]">Following {targets.length} targets · {targets.map(label).join(' · ')}. Only hero-pool items count toward reroll odds.</p>}
      <p>{decision.reason} {gold(reserve)} reserved for a life.</p>
      <p className="my-2 text-[#5eead4]">{decision.favorite ? 'Strongest observed record among entered choices.' : 'No proven win-rate favorite. This choice uses build costs and available item records.'}</p>
      {round?.hasShopkeeper && <div className="mb-3 flex flex-wrap items-end gap-2">
        <label className="min-w-0">Regular offers · {offers.length}/{data.shopConfig.maxRegularItems}
          <select className={field} value="" disabled={offers.length >= data.shopConfig.maxRegularItems}
            onChange={e => update({ offeredSlots: [...offers, e.target.value] })}>
            <option disabled value="">Add current shop item</option>
            {catalog.filter(i => !i.eventOnly && !offers.includes(i.id) && i.cost > 0 &&
              i.cost >= round.shopMinItemCost && i.cost <= round.shopMaxItemCost).map(i =>
              <option key={i.id} value={i.id}>{name(i)} · {gold(i.cost)}{i.isAntique ? ' · Antique' : ''}</option>)}
          </select>
        </label>
        {offers.map(id => <div className="flex flex-wrap gap-1" key={id}>
          <button className={chip} onClick={() => update({ offeredSlots: offers.filter(i => i !== id),
            discountedId: shop.discountedId === id ? null : shop.discountedId })}>Remove offer · {label(id)} ×</button>
          <button className={chip + ' aria-pressed:bg-[#5eead4]/20'} aria-pressed={shop.discountedId === id}
            aria-label={'Discount ' + label(id)} onClick={() => update({ discountedId: shop.discountedId === id ? null : id })}>
            {shop.discountedId === id ? '✓ ' : ''}−{data.shopConfig.priceDiscountPct}%
          </button>
        </div>)}
      </div>}

      {decision.records.some(r => r.games) && <div className="mb-2 flex flex-wrap gap-2 text-xs">
        {decision.records.map(r => <span className="rounded-lg bg-white/5 p-2" key={r.id}>{r.name} · {r.games ?
          r.wins+'/'+r.games+' wins · '+formatInterval(r.wins,r.games) : 'No matched runs'}</span>)}
      </div>}
      <div className="grid gap-2 md:grid-cols-3">
        {decision.offers.map(o => <div key={o.id} className="min-w-0 rounded-lg border border-white/10 p-2 text-xs">
          <strong className="text-[#ffe29a]">{gold(o.cost)} · {o.cost > available ? gold(o.cost-available)+' short' : gold(available-o.cost)+' spare'}</strong>
          <ItemSummary dataset={data} item={o.item} />
          {o.evidence ? <p className="my-1 text-[#5eead4]">#{o.evidence.rank} · {rate(o.evidence)} · {o.evidence.wins}/{o.evidence.games} final-inventory wins · {formatInterval(o.evidence.wins,o.evidence.games)}</p>
            : <p>No final-inventory sample for this item.</p>}
          {o.pair && <p>Most common held pair with {label(o.pair.id)} · {o.pair.wins}/{o.pair.games} wins · {formatInterval(o.pair.wins,o.pair.games)}</p>}
          <p>{o.fit}. {o.net > 0 && 'Net saving ' + gold(o.net) + '.'}</p>
        </div>)}
      </div>
      <p className="mt-2">Reroll · {gold(decision.roll)} · {decision.remaining < 0 ? gold(-decision.remaining)+' short after reserve' :
        gold(decision.remaining)+' spendable afterward · '+decision.chance+'% estimated chance of a new affordable goal'}</p>
      {decision.complete && decision.bestAffordable && decision.higherChance !== null && <p className="text-xs text-[#ffe29a]">
        Best ranked new item you can afford now · {name(decision.bestAffordable.item)} (#{decision.bestAffordable.evidence?.rank}).
        {' '}After the fee, {decision.higherChance}% estimated chance of a new higher-ranked item you can afford at list price. This excludes limited offers and future discounts.
      </p>}
      {!!decision.hits.length && <p className="text-xs">{decision.hits.map(h => name(h.item)+' '+gold(h.item.cost)).join(' · ')}</p>}
      {logShop && decision.choices.length > 1 && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <span>Log what you did</span>
        {decision.choices.map(c => <button key={c.id} className={chip} onClick={() =>
          logShop(c.id, decision.choices.map(({id,name}) => ({id,name})), decision.shopKey)}>{c.name}</button>)}
        <span>Records these alternatives locally. Finish the run in Run history.</span>
      </div>}
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-[#ffe29a]">Compare wins and see how the decision was made</summary>
        {decision.records.map(r => <div key={r.id} className="my-1"><strong>{r.name}</strong> · {r.games ?
          r.wins+'/'+r.games+' wins · '+(100*r.wins/r.games).toFixed(1)+'% · '+formatInterval(r.wins,r.games) : 'No matching outcomes'}</div>)}
        <p>Use the buttons above to log a priced decision. We count the first matching choice per finished run with this hero, patch, difficulty, round, lives, offer prices, reroll fee and affordable choices. A favorite requires a full shop. Gold, teammates and inventory may differ. A favorite needs a lower 95% bound above every other upper bound. This cannot prove an item caused a win.</p>
        <p className="mt-2">Otherwise we favor tracked items among confirmed purchases in this round’s plan, then inventory rank. We favor rerolling a full shop above 50% or any positive chance at the last shop. This is a judgment. Odds model weighted draws without replacement at post-roll gold, using held parts and skipped offers. They measure appearances, not wins.</p>
      </details>
    </section>}
    <details className="carnival-panel mb-4 min-w-0 rounded-2xl border border-[#5eead4]/30 p-4 text-xs leading-relaxed text-[#cdc5d5]">
      <summary className="cursor-pointer text-sm text-[#5eead4]">
        <strong>Item build planner</strong> · {best.completed}/{details.length} projected
        <span className="mt-1 block font-semibold text-[#ffe29a]">{decision ? "Conditional roadmap · " : ""}{title}</span>
        <span className="block text-xs text-[#cdc5d5]">{gold(available)} spendable · {gold(reserve)} reserved · {incomePct}% of future pools · Edit &amp; compare</span>
      </summary>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="min-w-0">Track a goal
          <select className={field} value="" onChange={e => toggle(e.target.value)}>
            <option disabled value="">Choose {hero.name} equipment</option>
            {items.filter(i => !targets.includes(i.id)).map(i => <option key={i.id} value={i.id}>{name(i)} · {gold(i.cost)}</option>)}
          </select>
        </label>
        <label className="min-w-0">Add to inventory
          <select className={field} value="" onChange={e => update({ ownedComponents: [...inventory, e.target.value] })}>
            <option disabled value="">One copy at a time</option>
            {catalog.map(i => <option key={i.id} value={i.id}>{name(i)} · {gold(i.cost)}{i.isAntique ? ' · Antique' : ''}</option>)}
          </select>
        </label>
        <label>Life reserve
          <select className={field} value={reserveMode} onChange={e => setReserve(e.target.value)}>
            <option value="auto">Guide default · {gold(shouldPrioritizeLife(ctx, plan.lifePrice) ? plan.lifePrice : 0)}</option>
            <option value="yes">Hold {gold(plan.lifePrice)}</option><option value="no">Spend freely</option>
          </select>
        </label>
        <label>Assumed pool share · {incomePct}%
          <input type="range" min="0" max="100" step="5" value={incomePct} onChange={e => setIncome(+e.target.value)} className="mt-3 block w-full accent-[#5eead4]" />
        </label>
      </div>
      <div className="my-3 flex flex-wrap items-center gap-2">
        <label><input type="checkbox" checked={fill} onChange={e => setFill(e.target.checked)} /> Suggest goals in open slots</label>
        {targets.map((id,i) => <button key={i} className={chip} onClick={() => toggle(id)}>Untrack {label(id)}{inventory.includes(id) ? ' ✓ owned' : ''} ×</button>)}
      </div>
      {!!inventory.length && <div className="mb-3 flex flex-wrap items-center gap-2">Inventory
        {inventory.map((id, index) => <button key={index} className={chip} onClick={() => update({
          ownedComponents: inventory.filter((_, i) => i !== index),
        })}>Remove {label(id)} ×</button>)}
      </div>}
      {!!plan.overflow.length && <p>Queued after the first four unfinished targets · {plan.overflow.map(name).join(', ')}</p>}
      {best.component && <div className="mb-3 rounded-xl border border-[#5eead4]/30 p-3">
        <h3 className="text-sm text-[#5eead4]">Buy this component first · {gold(best.component.cost)}</h3>
        <ItemSummary item={best.component.item} dataset={data} />
        <div>Without this purchase · {summarize(plan.baseline)}</div>
      </div>}
      <p>Tracked goals come first. Default Antiques use final-inventory evidence when available and role fit otherwise. Suggestions aim for one Antique. Within each group we rank by personal comparisons won minus lost, then affordable known offers or ready recipes, then final-inventory rank, then remaining cost. These preferences do not predict win rates.</p>
      <div className="my-3 grid gap-3 md:grid-cols-2">
        {details.map(({ item, estimate, current, record, signal, availableNow, publicRecord }) => {
          const odds = analyzeTargetItemOdds(data, hero, ctx, item.id, inventory);
          const cost = current?.cost ?? estimate.cost;
          return <div key={item.id} className="min-w-0 rounded-xl border border-white/10 bg-black/15 p-3">
            <div className="mb-2 flex items-center justify-between text-[#5eead4]">
              {targets.includes(item.id) ? 'Tracked' : signal ? 'Personal comparison ' + (signal > 0 ? '+' : '') + signal : availableNow ? 'Available now' : publicRecord ? 'Inventory rank #' + publicRecord.rank : 'Budget suggestion'}
              {!targets.includes(item.id) && <button className={chip} onClick={() => toggle(item.id)}>Track</button>}
            </div>
            <ItemSummary dataset={data} item={item} />
            <p className="mt-2 text-[#ffe29a]">{gold(cost)} · {current ? sources[current.source] : 'not available now'} · {cost > available ? gold(cost - available) + ' short' : gold(available - cost) + ' spare'}</p>
            {estimate.route === 'craft' && <p>Recipe estimate {gold(estimate.cost)} including {gold(estimate.fees)} {estimate.inferred ? 'estimated' : 'listed'} fees.
              {' '}Use {estimate.used.map(label).join(', ') || 'no held parts'} · Need {estimate.missing.map(label).join(', ') || 'no more parts'}{estimate.requiresScroll && ' + shop scroll'}.</p>}
            {odds?.eligibleThisRound && <p>Estimated shop chance at current gold · {odds.hasOwnedComponent ? odds.chanceWithBaitPct : odds.chanceNormalShopPct}%</p>}
            {publicRecord && <p>OpenDota · #{publicRecord.rank} · {publicRecord.wins}/{publicRecord.games} wins · {formatInterval(publicRecord.wins,publicRecord.games)}</p>}
            {record ? <div>{record.wins}/{record.games} wins · {formatInterval(record.wins, record.games)} · {record.cleared} cleared the round
              {record.evidence.map(line => <p key={line}>{line}</p>)}</div> : <p>No matching personal outcomes.</p>}
          </div>;
        })}
      </div>
      <p>Each quote uses your current inventory independently. The roadmap spends each copy once. Personal comparisons match patch, hero, difficulty, round and lives. Only non-overlapping 95% win intervals count as a preference. Outcomes show association only.</p>
      <div className="my-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-[#5eead4]/10 p-3"><h3 className="text-sm text-[#5eead4]">Recommended order</h3>{summarize(best)}</div>
        <div className="rounded-xl bg-white/5 p-3"><h3 className="text-sm text-[#ffe29a]">{plan.different ? 'Price-only picks' : plan.swap ? 'Try ' + name(plan.swap) : 'Save for the most expensive first'}</h3>{summarize(alternative)}
          {alternative.order.filter(i => !best.order.includes(i)).map(item => <div className="mt-2" key={item.id}>
            <ItemSummary dataset={data} item={item} />
          </div>)}
        </div>
      </div>
      {plan.buyNow && <div className="mb-3 rounded-xl border border-white/10 p-3">
        <h3 className="text-sm text-[#ffe29a]">What if you buy the current offer?</h3>
        {summarize(plan.buyNow)}
        <p>{best.completed === plan.buyNow.completed && best.trackedDone === plan.buyNow.trackedDone
          ? 'Combined purchase rounds · ' + best.timing + ' if you wait vs ' + plan.buyNow.timing + ' if you buy now. Lower means earlier overall.'
          : 'Tracked goals completed · ' + best.trackedDone + ' if you wait vs ' + plan.buyNow.trackedDone + ' if you buy now.'}</p>
      </div>}
      {!!best.completed && <p className="mb-2 text-[#5eead4]">To keep these purchase dates, collect at least {plan.minimumShare}% of each round’s pool at a constant rate. {best.gold === alternative.gold ? 'Both routes leave the same gold.' :
        'The recommended route leaves ' + gold(Math.abs(best.gold - alternative.gold)) + (best.gold > alternative.gold ? ' more.' : ' less.')}</p>}
      <p>Compared {plan.tested} scenarios by tracked goals completed, total completions, summed lower win bounds for completed goals, earliest combined finish rounds, then least spent. Each order tests waiting versus buying what fits, with up to one offered component bought ahead. Gold pools are credited after each round at your chosen share. Other spending and rerolls are excluded.</p>
      <h3 className="mt-4 text-sm font-semibold text-[#ffe29a]">Round-by-round forecast</h3>
      <p>Only entered regular offers count this round when supplied. Future offers, missing parts and scrolls are conditional. Recipe fees are budgeted even where the game charge is uncertain.</p>
      {best.ledger.map(({ round, opening, closing, purchases, income }) => (
        <div key={round.round} className="grid gap-1 border-b border-white/10 py-2 sm:grid-cols-[9rem_1fr_auto]">
          <span>R{round.round} · {round.hasShopkeeper ? gold(round.shopMaxItemCost) + ' cap' : 'No shop'}</span>
          <div>{purchases.length ? purchases.map(p => <p key={p.item.id} className="text-[#5eead4]">
            {name(p.item)} · {gold(p.cost)} {sources[p.source]}
            {p.route === 'craft' && ' · use ' + (p.used.map(label).join(', ') || 'no held parts') + ' · need ' + (p.missing.map(label).join(', ') || 'no parts') + (p.requiresScroll ? ' + scroll' : '') + ' · fees ' + gold(p.fees)}
          </p>) : 'Hold gold'}</div>
          <span className="font-mono-num">{gold(opening)} → {gold(closing)}{round.perPlayerGoldPool > 0 && round.round !== best.ledger.at(-1)?.round.round && ' + ' + gold(income) + ' of ' + gold(round.perPlayerGoldPool)}</span>
        </div>
      ))}
      {!!best.pending.length && <p className="mt-2 text-[#ffe29a]">Unfinished · {best.pending.map(name).join(', ')}</p>}
    </details>
  </>);
}
