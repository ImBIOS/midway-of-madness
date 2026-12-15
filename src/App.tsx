import { useEffect, useMemo, useState } from 'react';
import {
  Database,
  ExternalLink,
  Github,
  Hammer,
  MessageSquarePlus,
  ShoppingBag,
  Sparkles,
  Store,
  Users,
} from 'lucide-react';
import type { MidwayDataset, RunContext } from './types/midway';
import { RunContextBar } from './components/RunContextBar';
import { ShopAdvisorView } from './components/ShopAdvisorView';
import { NpcAdvisorView } from './components/NpcAdvisorView';
import { HeroDraftView } from './components/HeroDraftView';
import { ItemsAntiquesView } from './components/ItemsAntiquesView';
import { SouvenirsAugmentsView } from './components/SouvenirsAugmentsView';

type TabKey = 'shop' | 'npcs' | 'draft' | 'items' | 'souvenirs';

const STORAGE_KEY = 'midway-oracle-context-v1';
const REPO_URL = 'https://github.com/ImBIOS/midway-of-madness';
const FEEDBACK_URL = 'https://github.com/ImBIOS/midway-of-madness/issues/new';

const DEFAULT_CTX: RunContext = {
  heroInternalName: 'npc_dota_hero_legion_commander',
  difficulty: 2,
  round: 7,
  gold: 2800,
  lives: 2,
  maxLives: 3,
  hasEldritchCurse: false,
  rerollsUsedThisRound: 0,
};

const TABS: Array<{ key: TabKey; shortcut: string; label: string; icon: typeof ShoppingBag }> = [
  { key: 'draft', shortcut: '1', label: 'Hero Picker', icon: Users },
  { key: 'shop', shortcut: '2', label: 'Shop Advisor', icon: ShoppingBag },
  { key: 'npcs', shortcut: '3', label: 'NPC Offers', icon: Store },
  { key: 'items', shortcut: '4', label: 'Antiques & Items', icon: Hammer },
  { key: 'souvenirs', shortcut: '5', label: 'Souvenirs & Perks', icon: Sparkles },
];

function loadSavedContext(): RunContext {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CTX;
    return { ...DEFAULT_CTX, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_CTX;
  }
}

export default function App() {
  const [dataset, setDataset] = useState<MidwayDataset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>('draft');
  const [ctx, setCtx] = useState<RunContext>(loadSavedContext);
  const [trackedTargets, setTrackedTargets] = useState<string[]>([]);

  useEffect(() => {
    const dataUrl = `${import.meta.env.BASE_URL}data/midway-data.json`;
    fetch(dataUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<MidwayDataset>;
      })
      .then((json) => setDataset(json))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load daily dataset'));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(ctx));
    } catch {
    }
  }, [ctx]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      const found = TABS.find((t) => t.shortcut === e.key);
      if (found) setTab(found.key);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeHero = useMemo(() => {
    if (!dataset) return null;
    return dataset.heroes.find((h) => h.internalName === ctx.heroInternalName) ?? dataset.heroes[0];
  }, [dataset, ctx.heroInternalName]);

  const updateContext = (patch: Partial<RunContext>) => {
    setCtx((prev) => ({ ...prev, ...patch }));
  };

  const toggleTarget = (itemId: string) => {
    setTrackedTargets((prev) => (prev.includes(itemId) ? prev.filter((x) => x !== itemId) : [...prev, itemId]));
  };

  const trackAndOpenShop = (itemId: string) => {
    setTrackedTargets((prev) => (prev.includes(itemId) ? prev : [...prev, itemId]));
    setTab('shop');
  };

  const lockHeroAndOpenShop = (internalName: string) => {
    updateContext({ heroInternalName: internalName });
    setTab('shop');
  };

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="carnival-panel-gold max-w-md rounded-2xl p-6 text-center">
          <h1 className="text-xl font-bold text-[#fda4af]">Could not load daily Midway dataset</h1>
          <p className="mt-2 text-xs text-[#a69bb0]">{error}</p>
        </div>
      </div>
    );
  }

  if (!dataset || !activeHero) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="flex items-center gap-3 font-mono-num text-sm text-[#e2b154]">
          <Database className="h-5 w-5 animate-pulse" />
          <span>Loading live daily OpenDota + Valve Dark Carnival dataset...</span>
        </div>
      </div>
    );
  }

  const updatedDate = new Date(dataset.meta.generatedAt).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });

  return (
    <div className="min-h-screen pb-16">
      <header className="border-b border-white/10 bg-[#0d0a11]/85">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#e2b154]/50 bg-gradient-to-br from-[#2a1f36] to-[#120d17] text-[#e2b154] shadow-lg">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-[#fff6e5] sm:text-2xl">
                  Midway Oracle
                </h1>
                <span className="rounded-full border border-[#2dd4bf]/40 bg-[#2dd4bf]/10 px-2 py-0.5 font-mono-num text-[10px] font-semibold text-[#5eead4]">
                  DAILY LIVE DATA
                </span>
              </div>
              <p className="font-mono-num text-[11px] text-[#a69bb0]">
                {dataset.meta.totalRuns.toLocaleString()} OpenDota runs · Valve{' '}
                {dataset.meta.valveCommitSha.slice(0, 7)} · Synced {updatedDate}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <a
              href={FEEDBACK_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#e2b154]/40 bg-[#e2b154]/10 px-3 py-1.5 font-medium text-[#f5ce7a] transition hover:bg-[#e2b154]/20"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span>Feedback</span>
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 font-medium text-[#d6cde0] transition hover:bg-white/10"
            >
              <Github className="h-3.5 w-3.5" />
              <span>Open Source</span>
              <ExternalLink className="h-3 w-3 opacity-60" />
            </a>
          </div>
        </div>
      </header>

      <RunContextBar
        dataset={dataset}
        ctx={ctx}
        activeHero={activeHero}
        onChange={updateContext}
      />

      <nav aria-label="Main sections" className="border-b border-white/10 bg-[#100c15]/80">
        <div className="mx-auto flex max-w-7xl items-center gap-1.5 overflow-x-auto px-4 py-2.5 sm:px-6">
          {TABS.map(({ key, shortcut, label, icon: Icon }) => {
            const active = tab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  active
                    ? 'border-[#e2b154]/60 bg-[#e2b154]/15 text-[#fff6e5] shadow-sm'
                    : 'border-transparent bg-transparent text-[#a69bb0] hover:border-white/10 hover:bg-white/5 hover:text-[#f3ece1]'
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? 'text-[#e2b154]' : ''}`} />
                <span>{label}</span>
                <kbd className="hidden rounded bg-white/10 px-1.5 py-0.5 font-mono-num text-[10px] text-[#a69bb0] sm:inline">
                  {shortcut}
                </kbd>
              </button>
            );
          })}
        </div>
      </nav>

      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {tab === 'shop' && (
          <ShopAdvisorView
            dataset={dataset}
            ctx={ctx}
            activeHero={activeHero}
            trackedTargets={trackedTargets}
            onToggleTarget={toggleTarget}
            onUpdateContext={updateContext}
          />
        )}
        {tab === 'npcs' && <NpcAdvisorView dataset={dataset} ctx={ctx} activeHero={activeHero} />}
        {tab === 'draft' && (
          <HeroDraftView
            dataset={dataset}
            activeHero={activeHero}
            onSelectActiveHero={(name) => updateContext({ heroInternalName: name })}
            onLockAndOpenShop={lockHeroAndOpenShop}
          />
        )}
        {tab === 'items' && (
          <ItemsAntiquesView
            dataset={dataset}
            activeHero={activeHero}
            trackedTargets={trackedTargets}
            onTrackAndOpenShop={trackAndOpenShop}
          />
        )}
        {tab === 'souvenirs' && <SouvenirsAugmentsView dataset={dataset} activeHero={activeHero} />}
      </main>

      <footer className="mx-auto mt-14 max-w-7xl border-t border-white/10 px-4 pt-6 text-xs text-[#8e8299] sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <strong className="text-[#d6cde0]">Midway Oracle</strong> is free, ad-free, and open source. Updated daily
            via GitHub Actions from{' '}
            <a
              href="https://github.com/SteamDatabase/GameTracking-Dota2"
              target="_blank"
              rel="noreferrer"
              className="text-[#e2b154] underline decoration-[#e2b154]/40"
            >
              SteamDatabase/GameTracking-Dota2
            </a>{' '}
            and{' '}
            <a
              href="https://www.opendota.com/"
              target="_blank"
              rel="noreferrer"
              className="text-[#2dd4bf] underline decoration-[#2dd4bf]/40"
            >
              OpenDota Explorer
            </a>
            .
          </div>
          <div className="font-mono-num text-[11px]">
            Patch: {dataset.meta.patchLabel} · Valve SHA {dataset.meta.valveCommitSha.slice(0, 8)} · Max Match #
            {dataset.meta.opendotaMaxMatchId.toLocaleString()}
          </div>
        </div>
      </footer>
    </div>
  );
}
