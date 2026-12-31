import { formatInterval, rateGap } from '../../src/engine/draftStats';
import type { ReactNode } from 'react';
import { heroPath } from '../../src/components/GuideLinks';
import { ItemRecipeTree } from '../../src/components/ItemRecipeTree';
import { formatRecord, formatSamplePeriod } from '../../src/engine/heroDraft';
import { getItemDisplayName } from '../../src/engine/itemRecipes';
import { evaluateNpcForContext } from '../../src/engine/npcAdvisor';
import { buildHeroGameplan } from '../../src/engine/runGuide';
import { getEarliestShopRound, getLifePrice, getNextRerollCost } from '../../src/engine/shopAdvisor';
import type { HeroEntry, MidwayDataset, RunContext, ShopItemEntry } from '../../src/types/midway';
import { cleanTooltipCopy } from '../../src/utils/formatters';

interface GuideProps {
  data: MidwayDataset;
  base: string;
}

const gold = (n: number) => `${n.toLocaleString('en-US')}g`;
const exampleRun = (hero: HeroEntry): RunContext => ({
  heroInternalName: hero.internalName,
  difficulty: 2, round: 1, gold: 800, lives: 3, maxLives: 3,
  hasEldritchCurse: false, rerollsUsedThisRound: 0,
});

function Heading({ title, children, href, action }: {
  title: string; children: ReactNode; href: string; action: string;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-5">
      <div className="max-w-3xl">
        <h1>{title}</h1>
        <p className="max-w-2xl">{children}</p>
      </div>
      <a className="guide-action" href={href}>{action} <span aria-hidden="true">→</span></a>
    </div>
  );
}

function Record({ label, wins, games }: { label: string; wins: number; games: number }) {
  return (
    <div>
      <span className="block text-xs text-[#c7bcd2]">{label}</span>
      <strong className="font-mono-num text-lg text-[#5eead4]">
        {games ? `${(100 * wins / games).toFixed(2)}%` : 'No sample'}
      </strong>
      <span className="block text-xs text-[#c7bcd2]">{formatRecord(wins, games)}</span>
      {games > 0 && <span className="block text-xs text-[#c7bcd2]">{formatInterval(wins, games)}</span>}
    </div>
  );
}

function HeroRecords({ hero }: { hero: HeroEntry }) {
  return (
    <>
      <Record label="All ranks" wins={hero.wins} games={hero.games} />
      <Record label="Divine+" wins={hero.highRankWins} games={hero.highRankGames} />
    </>
  );
}

function Sample({ data }: Pick<GuideProps, 'data'>) {
  return (
    <p className="mb-4 max-w-3xl text-sm">
      OpenDota public matches from {formatSamplePeriod(data.meta)}. Divine+ means the match’s average rank was Divine or higher.
      {' '}Across all heroes, teams recorded {formatRecord(data.meta.totalWins, data.meta.totalRuns)} ({data.meta.overallWinRate}%).
      {' '}Wider 95% Wilson confidence intervals (CI) mean more sampling uncertainty. Small differences may be noise.
    </p>
  );
}

export function HeroTable({ data, base }: GuideProps) {
  const heroes = [...data.heroes].sort((a, b) => b.winRate - a.winRate || b.games - a.games);
  return (
    <>
      <Heading title="Hero builds and win rates" href={base + '#draft'} action="Compare your team">
        All {heroes.length} heroes ranked by win rate across all ranks. Choose a hero to check their teammates, build and ability augments.
        The interactive draft also weighs team composition and your own history.
      </Heading>
      <Sample data={data} />
      <ol className="carnival-panel divide-y divide-white/10 rounded-2xl">
        {heroes.map((hero, i) => (
          <li key={hero.id} className="grid grid-cols-2 items-start gap-3 px-4 py-4 sm:px-6 md:grid-cols-[2fr_1fr_1fr] md:items-center">
            <div className="col-span-full flex items-center gap-3 md:col-span-1">
              <span className="font-mono-num w-5 text-xs text-[#e2b154]">{i + 1}</span>
              <img alt="" src={hero.portraitUrl} width="72" height="41" loading={i < 4 ? 'eager' : 'lazy'} className="rounded-lg" />
              <div>
                <a className="font-display text-lg font-bold" href={base + heroPath(hero)}>{hero.name}</a>
                <p className="text-xs">{hero.roles.join(' · ')}</p>
              </div>
            </div>
            <HeroRecords hero={hero} />
          </li>
        ))}
      </ol>
    </>
  );
}

function ItemCard({ data, base, item, children, listing = false }: GuideProps & {
  item: ShopItemEntry; children?: ReactNode; listing?: boolean;
}) {
  const name = getItemDisplayName(item);
  const title = (
    <>
      {item.imgUrl && <img src={item.imgUrl} alt="" width="52" height="38" loading="lazy" className="rounded-md" />}
      <a href={`${base}${item.isAntique ? 'antiques' : 'items'}/#${item.id}`}>{name}</a>
      <span className="font-mono-num ml-auto text-sm text-[#ffe29a]">{item.eventOnly ? 'Event item' : gold(item.cost)}</span>
    </>
  );
  const summary = item.isAntique && cleanTooltipCopy(item.description);
  return (
    <article id={listing ? item.id : undefined} className="carnival-panel space-y-3 rounded-2xl p-4">
      {listing ? <h2 className="item-title">{title}</h2> : <h3 className="item-title">{title}</h3>}
      {listing && data.items.some((other) => other !== item && getItemDisplayName(other) === name) && (
        <p className="text-sm">{item.id.startsWith('item_dc_') ? 'Midway version' : 'Standard version'}</p>
      )}
      {children}
      {listing && summary && <p>{summary}</p>}
      {listing && item.isAntique && (
        <p className="text-sm">
          The shop cap first covers this price in round {getEarliestShopRound(data, item.cost)}.{' '}
          {item.excludeInCraftables && 'The recipe must come from the shop. '}
          {item.eligibleHeroes.length === data.heroes.length
            ? 'Available to all heroes.'
            : 'Eligible heroes include ' + data.heroes.filter((h) => item.eligibleHeroes.includes(h.internalName)).map((h) => h.name).join(', ') + '.'}
        </p>
      )}
      <div className="border-t border-white/10 pt-3">
        <ItemRecipeTree dataset={data} item={item} compact />
      </div>
    </article>
  );
}

export function HeroGuide({ data, hero, base }: GuideProps & { hero: HeroEntry }) {
  const plan = buildHeroGameplan(data, exampleRun(hero), hero);
  const antique = plan.primaryAntique;
  const pairs = data.synergies
    .filter((p) => (p.heroA === hero.id || p.heroB === hero.id) && p.games > 0)
    .sort((a, b) => b.winRate - a.winRate || b.games - a.games)
    .slice(0, 3);

  return (
    <>
      <Heading title={`${hero.name} build and win rate`} href={`${base}#guide/${hero.slug}`} action={`Play as ${hero.name}`}>
        {hero.attackType} · {hero.roles.join(' · ')} · {hero.isFree ? 'Free hero' : `${hero.unlockCostCogs} Cogs to unlock`}.
        {' '}Use the live guide to adjust this build to your round, gold and remaining lives.
      </Heading>
      <div className="carnival-panel-gold mb-4 grid grid-cols-2 items-start gap-4 rounded-2xl p-5 sm:grid-cols-[auto_1fr_1fr] sm:items-center sm:gap-8">
        <img src={hero.portraitUrl} alt={hero.name} width="170" height="96" className="col-span-full rounded-xl sm:col-span-1" />
        <HeroRecords hero={hero} />
      </div>
      <Sample data={data} />
      {pairs.length > 0 && (
        <section>
          <h2>Teammates with the highest pair win rates</h2>
          <p>These are all-rank results for teams containing both heroes. The other two picks and player skill also affect the result.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {pairs.map((pair) => {
              const ally = data.heroes.find((h) => h.id === (pair.heroA === hero.id ? pair.heroB : pair.heroA));
              return ally && (
                <a className="pair-link carnival-panel flex flex-wrap items-center justify-between gap-2 rounded-xl p-4" key={ally.id} href={base + heroPath(ally)}>
                  <strong>{ally.name}</strong>
                  <Record label="Together" wins={pair.wins} games={pair.games} />
                  {hero.games > 0 && <span className="text-xs">{rateGap(pair.winRate, hero.winRate)} vs {hero.name} across all teammates (percentage points)</span>}
                </a>
              );
            })}
          </div>
        </section>
      )}
      <h2>Suggested items for {hero.name}</h2>
      <p className="mb-4 max-w-3xl">We choose core items by price and Antiques by role and attribute fit. The match records above can’t tell us which items caused a win.</p>
      <div className="grid items-start gap-4 md:grid-cols-2">
        {plan.coreItems.map(({ phase, item, unlockRound, reason }) => (
          <ItemCard key={item.id} data={data} item={item} base={base}>
            <p><strong>{phase} game · Round {unlockRound} onward.</strong> {reason}</p>
          </ItemCard>
        ))}
        {antique && (
          <ItemCard data={data} item={antique.item} base={base}>
            <p><strong>Antique · Round {antique.unlockRound} onward.</strong> {antique.why}</p>
            {antique.baitComponent && (
              <p>
                Estimated chance per shop goes from {antique.normalChancePct}% to {antique.baitChancePct}% with {antique.baitComponent.name}.
                {' '}{antique.oddsNote} <a href={base + 'shop/'}>How shop odds work</a>
              </p>
            )}
          </ItemCard>
        )}
      </div>
      <h2>Ability augments</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {plan.topAugments.map((aug) => (
          <li key={aug.id} className="carnival-panel rounded-xl p-4">
            <h3>{aug.title}</h3>
            <p>{aug.detail}</p>
            <p className="mt-2">{aug.reason}</p>
          </li>
        ))}
      </ul>
      {plan.topSouvenirs.length > 0 && (
        <>
          <h2>Souvenirs</h2>
          <p className="mb-4">We favor more compatible augments for flexibility and break ties by lower cost.</p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {plan.topSouvenirs.map(({ souvenir, summary, linkedCount }) => (
              <li key={souvenir.id} className="carnival-panel rounded-xl p-4">
                <h3>{souvenir.name}</h3>
                <p className="mb-2 text-sm">{linkedCount} compatible augments · {gold(souvenir.cost)}</p>
                <p>{summary}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export function ItemGuide({ data, base, antiques }: GuideProps & { antiques: boolean }) {
  const items = data.items.filter((i) => i.isAntique === antiques);
  const letters = new Map<string, string>();
  for (const item of items) {
    const letter = item.name[0].toUpperCase();
    if (!letters.has(letter)) letters.set(letter, item.id);
  }
  return (
    <>
      <Heading title={antiques ? 'Antique recipes and hero pools' : 'Item recipes and components'} href={base + '#items'} action="Open the item finder">
        {antiques
          ? <>Check all {items.length} Antiques, including the first round each fits under the shop cap. For basic ingredients, see <a href={base + 'items/'}>item recipes</a>.</>
          : <>Browse {items.length} items and their upgrades. Each branch shows the parts needed to build the item above it. See <a href={base + 'antiques/'}>Antique recipes</a> for special shop items.</>}
        {' '}If a listed price differs from the cost of its parts and fee, we show both amounts.
      </Heading>
      <nav aria-label="Jump to an item by first letter" className="mb-5 flex flex-wrap gap-2">
        {[...letters].map(([letter, id]) => <a className="guide-jump" key={letter} href={'#' + id}>{letter}</a>)}
      </nav>
      <div className="grid items-start gap-4 md:grid-cols-2">
        {items.map((item) => {
          const upgrades = item.buildsInto.map((id) => data.items.find((i) => i.id === id)).filter((i) => i !== undefined);
          return (
            <ItemCard key={item.id} data={data} base={base} item={item} listing>
              {upgrades.length > 0 && (
                <p className="text-sm">
                  Builds into{' '}
                  {upgrades.map((upgrade, i) => (
                    <span key={upgrade.id}>{i > 0 && ', '}
                      <a href={`${base}${upgrade.isAntique ? 'antiques' : 'items'}/#${upgrade.id}`}>{getItemDisplayName(upgrade)}</a>
                    </span>
                  ))}
                </p>
              )}
            </ItemCard>
          );
        })}
      </div>
    </>
  );
}

export function NpcGuide({ data, base }: GuideProps) {
  const hero = data.heroes.find((h) => h.slug === 'legion_commander') ?? data.heroes[0];
  return (
    <>
      <Heading title="Event NPC offers and choices" href={base + '#npcs'} action="Get advice for your run">
        Find all {data.eventNpcs.length} NPCs by name. The offers come from Valve’s game data. Our example decisions use {hero.name} with
        {' '}800 gold, three lives and no curse at the first possible round. Public matches do not report NPC choices.
      </Heading>
      <nav aria-label="Jump to NPC" className="mb-6 flex flex-wrap gap-2">
        {data.eventNpcs.map((npc) => <a className="guide-jump" href={'#' + npc.id} key={npc.id}>{npc.name}</a>)}
      </nav>
      <div className="grid items-start gap-5 md:grid-cols-2">
        {data.eventNpcs.map((npc) => {
          const run = exampleRun(hero);
          run.round = npc.spawnRounds[0] ?? run.round;
          run.difficulty = Math.max(run.difficulty, npc.minAscensionLevel) as RunContext['difficulty'];
          const example = evaluateNpcForContext(data, npc, run);
          return (
            <article id={npc.id} key={npc.id} className="carnival-panel space-y-3 rounded-2xl p-5">
              <h2 className="item-title">
                {npc.imgUrl && <img alt="" src={npc.imgUrl} width="50" height="36" loading="lazy" className="rounded-md" />}
                <a href={'#' + npc.id}>{npc.name}</a>
              </h2>
              <p className="text-sm">Possible rounds · {npc.spawnRounds.join(', ')} · Ascension {npc.minAscensionLevel}+</p>
              <ul className="divide-y divide-white/10">
                {npc.offers.map((offer, i) => (
                  <li className="space-y-2 py-3" key={offer.id}>
                    <h3>{offer.label}</h3>
                    {offer.description && <p>{offer.description}</p>}
                    {example.offers[i].items.map((item) => (
                      <ItemCard data={data} base={base} item={item} key={item.id} />
                    ))}
                  </li>
                ))}
              </ul>
              <div className="rounded-xl bg-[#2dd4bf]/5 p-4">
                <span className="font-mono-num text-xs text-[#5eead4]">Our pick · Round {run.round} · Ascension {run.difficulty}</span>
                <h3 className="mt-1">{example.headline}</h3>
                <p className="mt-2">{example.reasoning}</p>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}

export function ShopGuide({ data, base }: GuideProps) {
  const cfg = data.shopConfig;
  const first = data.rounds.find((r) => r.hasShopkeeper)!;
  return (
    <>
      <Heading title="Shop odds and reroll costs" href={base + '#shop'} action="Calculate your shop odds">
        Check the highest price the Funhouse Shop allows each round. The cap controls which items can appear. Your gold and the parts you hold affect their chances.
      </Heading>
      <h2>Shop limits by round</h2>
      <div className="carnival-panel overflow-hidden rounded-2xl">
        <table className="w-full text-left text-xs sm:text-base">
          <thead>
            <tr><th scope="col">Round</th><th scope="col">Item cap</th><th scope="col">First reroll</th><th scope="col">Second reroll</th></tr>
          </thead>
          <tbody>
            {data.rounds.map((r) => (
              <tr key={r.round}>
                <th scope="row">{r.round} · {r.name}</th>
                {r.hasShopkeeper ? (
                  <>
                    <td>{gold(r.shopMaxItemCost)}</td>
                    <td>{gold(getNextRerollCost(cfg, r, 0))}</td>
                    <td>{gold(getNextRerollCost(cfg, r, 1))}</td>
                  </>
                ) : <td colSpan={3} className="text-[#b3a8bf]">No shopkeeper</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="max-w-3xl space-y-4">
        <h2>What does the next reroll cost?</h2>
        <p>Start with the first reroll price in the table. For <em>n</em> rerolls already used this round, add {cfg.rerollEscalatingCost} × <em>n</em> + {cfg.rerollQuadraticCost} × <em>n</em>² gold.
          {' '}For example, the first three rerolls in round {first.round} cost {[0, 1, 2].map((n) => gold(getNextRerollCost(cfg, first, n))).join(', ')} in order.</p>
        <h2>How much gold should I save for a life?</h2>
        <p>Extra lives start at {gold(getLifePrice(cfg, 0))} on Ascension 0, increase by {gold(cfg.lifePriceIncreasePerAscension)} per level and cap at {gold(cfg.lifeMaxPrice)}.
          {' '}On your last life, we suggest keeping that amount before you reroll. A reroll can leave you with the same problem and less gold to fix it.</p>
        <h2>How do components change the odds?</h2>
        <p>Our calculator uses Valve’s weights to estimate up to {cfg.maxRegularItems} regular draws without repeats. A direct component multiplies a regular upgrade’s weight by {cfg.upgradeWeightMultiplier}.
          {' '}An <a href={base + 'antiques/'}>Antique</a> starts at {cfg.antiqueWeightMultiplier} times normal weight and gets {cfg.antiqueUpgradeEffectiveness * 100}% of the extra boost.</p>
        <p>Several items can share the same part. Each eligible upgrade gets its own weight increase, so a {cfg.upgradeWeightMultiplier}× weight does not mean a {cfg.upgradeWeightMultiplier}× chance.
          {' '}The calculator shows model estimates. Public match data does not measure how often a specific shop offer appears.</p>
      </div>
    </>
  );
}
