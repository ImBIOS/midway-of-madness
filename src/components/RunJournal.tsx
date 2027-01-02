import { useImperativeHandle, type Ref, useEffect, useRef, useState } from 'react';
import { NotebookPen } from 'lucide-react';
import type { HeroEntry, MidwayDataset, RunContext } from '../types/midway';
import { getHeroAugments, getHeroSouvenirs } from '../engine/buildAdvisor';
import { getItemDisplayName } from '../engine/itemRecipes';
import { getLifePrice, getNextRerollCost, getRoundConfig } from '../engine/shopAdvisor';
import { formatInterval } from '../engine/draftStats';
import {
  compareChoices, personalSignal, emptyJournal, finishRun, journalKey, logDecision, readJournal, sameRun,
  type Choice, type Decision, type FinishedRun, type Journal,
} from '../engine/runHistory';

export type ShopLogger = (id: string, choices: Choice[], shopKey: string) => void;

interface Props {
  logShop?: Ref<ShopLogger>;
  data: MidwayDataset;
  hero: HeroEntry;
  ctx: RunContext;
  offers: string[];
  inventory: string[];
  onHistoryChange?: (runs: FinishedRun[]) => void;
}

const field = 'block mt-1 w-full min-w-0 rounded-lg border border-white/20 bg-[#17121d] px-2 py-2 text-sm text-white';
const button = 'rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold hover:border-[#e2b154] disabled:opacity-40';
const primary = button + ' bg-[#e2b154] text-[#17121d]';

function optionsFor({ data, hero, ctx, offers }: Props) {
  const augments = getHeroAugments(data, hero);
  const souvenirs = getHeroSouvenirs(data, hero);
  const round = getRoundConfig(data, ctx.round);
  const items = [...data.items].sort((a,b) => Number(offers.includes(b.id)) - Number(offers.includes(a.id)) || a.name.localeCompare(b.name));
  const itemOptions = items.map(i => ({
    id: i.id, name: getItemDisplayName(i) + (i.id.startsWith('item_dc_') ? ' · Midway' : ''),
    detail: (offers.includes(i.id) ? 'Offered · ' : '') + i.cost + 'g list',
  }));
  type Option = Choice & { detail?: string };
  const groups: { name: string; options: Option[] }[] = [
    { name: 'Shop action', options: [
      { id: 'save', name: 'Save gold' },
      { id: 'life', name: 'Buy a life', detail: getLifePrice(data.shopConfig, ctx.difficulty) + 'g' },
      { id: 'roll', name: 'Reroll', detail: getNextRerollCost(data.shopConfig, round, ctx.rerollsUsedThisRound) + 'g' },
      { id: 'pin', name: 'Pin an offer' },
      { id: 'buy', name: 'Buy equipment' },
      ...itemOptions.filter(o => offers.includes(o.id)).map(o => ({ ...o, name: 'Buy ' + o.name })),
    ] },
    { name: 'Item purchase', options: itemOptions },
    { name: 'Antique', options: itemOptions.filter(o => hero.antiquePool.includes(o.id)) },
    { name: 'Augment', options: [...augments.heroAugments, ...augments.generalAugments, ...augments.souvenirAugments] },
    { name: 'Souvenir', options: [...souvenirs.corePool, ...souvenirs.flexPool].filter(s => !s.disabled) },
    { name: 'Perk', options: data.blessings },
    ...data.eventNpcs.map(npc => ({
      name: 'NPC · ' + npc.name, options: npc.offers.map(o => ({ id: o.id, name: o.label })),
    })),
  ];
  return groups.map(group => ({
    ...group,
    options: [...new Map<string, Option>([...group.options, { id: 'skip', name: 'Skip' }].map(o => [o.id, o])).values()],
  }));
}

function DecisionForm({ props, journal, save }: {
  props: Props;
  journal: Journal;
  save: (journal: Journal) => void;
}) {
  const { ctx, data, inventory, offers } = props;
  const groups = optionsFor(props);
  const [category, setCategory] = useState('Shop action');
  const [pick, setPick] = useState('');
  const [others, setOthers] = useState<string[]>([]);
  const group = groups.find(g => g.name === category) ?? groups[0];
  const asChoice = ({ id, name }: Choice) => ({ id, name });
  const chosen = group.options.find(o => o.id === pick);
  const alternatives = group.options.filter(o => others.includes(o.id) && o.id !== pick).map(asChoice);
  const patch = data.meta.patchLabel;
  const comparisons = chosen && alternatives.length
    ? compareChoices(journal.finished, ctx, patch, category, [chosen, ...alternatives]) : [];
  const active = journal.active;
  const canLog = !active || (sameRun(active, ctx, patch) && (active.decisions.at(-1)?.context.round ?? 0) <= ctx.round);
  const recent = new Map<string, Decision>();
  for (const run of journal.finished) {
    if (!sameRun(run, ctx, patch)) continue;
    for (const entry of run.decisions) {
      if (entry.context.round !== ctx.round || entry.context.lives !== ctx.lives || !entry.alternatives.length) continue;
      const ids = [entry.chosen, ...entry.alternatives].map(o => o.id).sort();
      const available = groups.find(g => g.name === entry.category)?.options;
      if (!available || !ids.every(id => available.some(o => o.id === id))) continue;
      const key = JSON.stringify([entry.category, ids]);
      if (!recent.has(key)) recent.set(key, entry);
    }
    if (recent.size >= 3) break;
  }
  const options = (exclude: string[]) => group.options.filter(o => !exclude.includes(o.id)).map(o =>
    <option key={o.id} value={o.id}>{o.name}{o.detail ? ' · ' + o.detail : ''}</option>);
  return <>
    {recent.size > 0 && <div className="flex flex-wrap items-center gap-2">
      <span className="text-[#5eead4]">Compare past choices here</span>
      {[...recent.entries()].slice(0, 3).map(([key, entry]) =>
        <button key={key} className={button + ' max-w-full break-words text-left'} onClick={() => {
          setCategory(entry.category);
          setPick(entry.chosen.id);
          setOthers(entry.alternatives.map(o => o.id));
        }}>{entry.category} · {[entry.chosen, ...entry.alternatives].map(o => o.name).join(' vs ')}</button>)}
    </div>}
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="min-w-0">Decision
        <select className={field} value={category} onChange={e => { setCategory(e.target.value); setPick(''); setOthers([]); }}>
          {groups.map(g => <option key={g.name}>{g.name}</option>)}
        </select>
      </label>
      <label className="min-w-0">Your choice
        <select className={field} value={chosen?.id ?? ''} onChange={e => { setPick(e.target.value); setOthers(others.filter(id => id !== e.target.value)); }}>
          <option value="">Select an action</option>{options([])}
        </select>
      </label>
      <label className="min-w-0">Other choices you had
        <select className={field} value="" onChange={e => { if (e.target.value) setOthers([...others, e.target.value]); }}>
          <option value="">Add an alternative</option>{options([pick, ...others])}
        </select>
      </label>
    </div>
    {alternatives.length > 0 && <div className="flex flex-wrap gap-2">
      {alternatives.map(o => <button className={button} key={o.id} onClick={() => setOthers(others.filter(id => id !== o.id))}>{o.name} ×</button>)}
    </div>}
    {comparisons.length > 0 ? <div className="space-y-2 rounded-xl bg-black/25 p-3">
      <strong className="text-[#5eead4]">Your results with these options</strong>
      {comparisons.map(row => <div key={row.id} className="flex flex-wrap justify-between gap-1">
        <span>{row.name}</span>
        <span>{row.games ? row.wins + '/' + row.games + ' wins · ' + (100 * row.wins / row.games).toFixed(1) + '% · ' + formatInterval(row.wins, row.games) + ' · ' + row.cleared + '/' + row.games + ' cleared this round' : 'No comparable runs'}</span>
      </div>)}
      <p className="text-[#ffe29a]">{personalSignal(comparisons)}</p>
      <p className="text-[#c7bcd2]">First matching choice per completed run with this hero, patch, difficulty, round and lives. Gold, inventory and teams can differ. These records cannot prove which choice caused a win.</p>
    </div> : <p className="text-[#c7bcd2]">Select the alternatives you actually had to compare results. A single choice only goes into your log.</p>}
    {!canLog && <p role="alert">Your open run has a different hero, difficulty, patch or later round. Return to that run, finish it or discard it.</p>}
    <button className={primary} disabled={!chosen || !canLog} onClick={() => {
      if (!chosen) return;
      const at = Date.now();
      const run = active ?? { hero: ctx.heroInternalName, difficulty: ctx.difficulty, patch, started: at, decisions: [] };
      save({ ...journal, active: logDecision(run, {
        at, context: ctx, category, chosen: asChoice(chosen), alternatives, inventory, offers,
      }, patch) });
    }}>{active ? 'Log choice' : 'Start run and log choice'}</button>
  </>;
}

export function RunJournal(props: Props) {
  const { data, hero, ctx } = props;
  const [open, setOpen] = useState(false);
  const [journal, setJournal] = useState(emptyJournal);
  const [raw, setRaw] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<'' | 'discard' | 'clear'>('');
  const [ending, setEnding] = useState<number | null>(null);
  const notify = useRef(props.onHistoryChange);
  useEffect(() => { notify.current = props.onHistoryChange; }, [props.onHistoryChange]);

  function load() {
    try {
      const stored = localStorage.getItem(journalKey);
      setRaw(stored);
      const next = readJournal(stored);
      setJournal(next);
      notify.current?.(next.finished);
      setError('');
    } catch {
      setJournal(emptyJournal);
      notify.current?.([]);
      setError('Cannot read local history. Check browser storage or clear the saved history.');
    }
  }
  useEffect(() => {
    load();
    const sync = (e: StorageEvent) => { if (!e.key || e.key === journalKey) { load(); setConfirm(''); setEnding(null); } };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  function save(next: Journal) {
    try {
      if (localStorage.getItem(journalKey) !== raw) {
        setError('History changed in another tab. Reload history before saving again.');
        return;
      }
      const value = JSON.stringify(next);
      if (next === emptyJournal) localStorage.removeItem(journalKey);
      else localStorage.setItem(journalKey, value);
      setRaw(next === emptyJournal ? null : value);
      setJournal(next);
      notify.current?.(next.finished);
      setEnding(null);
      setError('');
      setConfirm('');
    } catch {
      setError('Could not save. Check available device storage and reload history.');
    }
  }
  useImperativeHandle(props.logShop, () => (id: string, choices: Choice[], shopKey: string) => {
    const chosen = choices.find(c => c.id === id);
    if (!chosen) return;
    const at = Date.now();
    const patch = data.meta.patchLabel;
    const run = journal.active ?? { hero: hero.internalName, difficulty: ctx.difficulty, patch, started: at, decisions: [] };
    try {
      save({ ...journal, active: logDecision(run, {
        at, context: ctx, category: 'Shop action', chosen, alternatives: choices.filter(c => c.id !== id),
        inventory: props.inventory, offers: props.offers, shopKey,
      }, patch) });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not log this decision.');
    }
    setOpen(true);
  });
  const { active, finished } = journal;
  const last = active?.decisions.at(-1);
  const minimum = last?.context.round ?? 0;
  const endRound = Math.max(minimum, ending ?? (active && sameRun(active, ctx, data.meta.patchLabel) ? ctx.round : minimum));
  const heroName = (id: string) => data.heroes.find(h => h.internalName === id)?.name ?? id;
  const itemName = (id: string) => data.items.find(i => i.id === id)?.name ?? id;
  return <section className="live-only carnival-panel mb-5 rounded-xl text-xs leading-relaxed" aria-label="Personal run history">
    <button className="flex w-full flex-wrap items-center gap-2 px-4 py-3 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
      <NotebookPen size={16} className="text-[#e2b154]" />
      <strong>Run history</strong>
      <span className="text-[#c7bcd2]">{active ? heroName(active.hero) + ' · ' + active.decisions.length + ' logged' : 'Optional · on this device'}</span>
      <span className="ml-auto font-semibold text-[#ffe29a]">{open ? 'Close' : 'Compare choices'}</span>
    </button>
    {open && <div className="space-y-3 border-t border-white/10 p-4">
      <p>Only choices you log are saved. The latest 200 finished runs stay in this browser. No account IDs or uploads.</p>
      <p className="text-[#5eead4]">{hero.name} · Difficulty {ctx.difficulty} · Round {ctx.round} · {ctx.lives}/{ctx.maxLives} lives · {ctx.gold}g · {props.inventory.length} items held · {props.offers.length} offers</p>
      {error ? <div role="alert">{error} <button className={button} onClick={load}>Reload history</button></div> :
        <DecisionForm key={[hero.id, ctx.round, ctx.difficulty].join("-")} props={props} journal={journal} save={save} />}
      {active && last && <div className="space-y-2 border-t border-white/10 pt-3">
        <p role="status">Saved for {heroName(active.hero)} · Difficulty {active.difficulty} · Round {minimum} · {last.category} · {last.chosen.name}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button className={button} onClick={() => save({ ...journal, active: active.decisions.length === 1 ? null : { ...active, decisions: active.decisions.slice(0,-1) } })}>Undo last choice</button>
          <label>Last round played <select className="rounded bg-[#17121d] p-2" value={endRound} onChange={e => setEnding(Number(e.target.value))}>
            {data.rounds.filter(r => r.round >= minimum).map(r => <option key={r.round}>{r.round}</option>)}
          </select></label>
          <button className={button} onClick={() => save(finishRun(journal,true,endRound,Date.now()))}>Finish with win</button>
          <button className={button} onClick={() => save(finishRun(journal,false,endRound,Date.now()))}>Finish with loss</button>
          <button className={button} onClick={() => setConfirm('discard')}>Discard run</button>
        </div>
      </div>}
      {finished.length > 0 && <details>
        <summary className="cursor-pointer font-semibold text-[#ffe29a]">Completed runs · {finished.filter(r => r.won).length} wins / {finished.length} runs</summary>
        {finished.map((run,index) => <details className="mt-2 rounded-lg bg-black/25 p-2" key={run.started}>
          <summary className="cursor-pointer">{run.won ? 'Win' : 'Loss'} · {heroName(run.hero)} · Difficulty {run.difficulty} · Round {run.lastRound} · {new Date(run.ended).toLocaleDateString()}</summary>
          {run.decisions.map((d,i) => <div className="my-2 border-l border-[#e2b154]/50 pl-2" key={i}>
            <strong>Round {d.context.round} · {d.category} · {d.chosen.name}</strong>
            <p>{d.context.gold}g · {d.context.lives} lives · Alternatives: {d.alternatives.map(c => c.name).join(', ') || 'None logged'}</p>
            <p>Held: {d.inventory.map(itemName).join(', ') || 'None recorded'} · Offered: {d.offers.map(itemName).join(', ') || 'None recorded'}</p>
          </div>)}
          <button className={button} onClick={() => save({ ...journal, finished: finished.map((r,i) => i === index ? { ...r, won: !r.won } : r) })}>Correct to {run.won ? 'loss' : 'win'}</button>
        </details>)}
      </details>}
      {(active || finished.length > 0 || error) && <button className={button} onClick={() => setConfirm('clear')}>Clear history</button>}
      {confirm && <div className="flex flex-wrap items-center gap-2" role="group">
        {confirm === 'clear' ? 'Delete all your local run history?' : 'Discard this unfinished run?'}
        <button className={button} onClick={() => save(confirm === 'clear' ? emptyJournal : { ...journal, active: null })}>Yes, delete</button>
        <button className={button} onClick={() => setConfirm('')}>Cancel</button>
      </div>}
    </div>}
  </section>;
}
