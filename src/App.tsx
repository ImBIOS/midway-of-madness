import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Compass,
  Database,
  ExternalLink,
  Github,
  HelpCircle,
  Layers,
  MessageSquarePlus,
  Monitor,
  Radio,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Store,
  Users,
} from 'lucide-react';
import type { HeroEntry, MidwayDataset, RunContext, ShopItemEntry } from './types/midway';
import type { ShopSituationInput } from './engine/shopAdvisor';
import type { LiveLineupQueryResult } from './engine/liveOpenDota';
import { buildHeroGameplan } from './engine/runGuide';
import {
  createSampleGsiPayload,
  parseValveGsiPayload,
  type ParsedGsiState,
} from './engine/gsiParser';
import { analyzeOcrScreenText, type OcrScanResult } from './engine/ocrMatcher';
import { runLocalOcrOnImage } from './engine/ocrRunner';
import {
  captureGameScreen,
  getDesktopGsiStatus,
  installDesktopGsiConfig,
  isTauriDesktop,
  listenDesktopClickThrough,
  listenDesktopGsi,
  listenDesktopScanHotkey,
  setDesktopClickThrough,
  setDesktopOverlayCompact,
  type DesktopGsiStatus,
} from './bridge/desktopBridge';
import { RunContextBar } from './components/RunContextBar';
import { RunGuideView } from './components/RunGuideView';
import { ShopAdvisorView } from './components/ShopAdvisorView';
import { NpcAdvisorView } from './components/NpcAdvisorView';
import { HeroDraftView } from './components/HeroDraftView';
import { CodexView, type CodexSection } from './components/CodexView';
import { OverlayHudView } from './components/OverlayHudView';
import { DesktopModal } from './components/DesktopModal';
import { HelpModal } from './components/HelpModal';

type TabKey = 'draft' | 'guide' | 'shop' | 'npcs' | 'codex';

export interface ShopSessionState {
  ownedComponents: string[];
  offeredSlots: string[];
  discountedId: string | null;
  ltoType: ShopSituationInput['ltoType'];
  ltoItemId: string;
  ltoCost: number;
  scrollWorthBuying: boolean;
}

interface PersistedSessionState {
  teammateIds: number[];
  draftMode: 'all' | 'highRank';
  onlyFree: boolean;
  trackedTargetsByHero: Record<string, string[]>;
  shopState: ShopSessionState;
}

const STORAGE_KEY = 'midway-oracle-context-v1';
const SESSION_KEY = 'midway-oracle-session-v1';
const REPO_URL = 'https://github.com/ImBIOS/midway-of-madness';
const FEEDBACK_URL = 'https://github.com/ImBIOS/midway-of-madness/issues/new';

const DEFAULT_CTX: RunContext = {
  heroInternalName: 'npc_dota_hero_legion_commander',
  difficulty: 2,
  round: 1,
  gold: 800,
  lives: 3,
  maxLives: 3,
  hasEldritchCurse: false,
  rerollsUsedThisRound: 0,
};

const DEFAULT_SHOP_STATE: ShopSessionState = {
  ownedComponents: [],
  offeredSlots: [],
  discountedId: null,
  ltoType: 'souvenir',
  ltoItemId: 'item_force_staff',
  ltoCost: 1600,
  scrollWorthBuying: false,
};

const DEFAULT_SESSION: PersistedSessionState = {
  teammateIds: [],
  draftMode: 'all',
  onlyFree: false,
  trackedTargetsByHero: {},
  shopState: DEFAULT_SHOP_STATE,
};

const TABS: Array<{
  key: TabKey;
  shortcut: string;
  label: string;
  mobileLabel: string;
  icon: typeof ShoppingBag;
}> = [
  { key: 'draft', shortcut: '1', label: 'Pick Hero', mobileLabel: 'Hero', icon: Users },
  { key: 'guide', shortcut: '2', label: 'Play Guide', mobileLabel: 'Guide', icon: Compass },
  { key: 'shop', shortcut: '3', label: 'Shop Calc', mobileLabel: 'Shop', icon: ShoppingBag },
  { key: 'npcs', shortcut: '4', label: 'NPC Offers', mobileLabel: 'NPCs', icon: Store },
  { key: 'codex', shortcut: '5', label: 'Codex & Perks', mobileLabel: 'Codex', icon: BookOpen },
];

const VALID_TAB_KEYS = new Set<TabKey>(TABS.map((t) => t.key));

function readLocationState(desktopDefaultHud: boolean): {
  tab: TabKey;
  codexSection: CodexSection;
  hudMode: boolean;
} {
  const raw = window.location.hash.replace(/^#/, '');
  if (raw === 'hud') return { tab: 'guide', codexSection: 'items', hudMode: true };
  if (raw === 'items') return { tab: 'codex', codexSection: 'items', hudMode: false };
  if (raw === 'souvenirs') return { tab: 'codex', codexSection: 'souvenirs', hudMode: false };
  if (VALID_TAB_KEYS.has(raw as TabKey)) {
    return { tab: raw as TabKey, codexSection: 'items', hudMode: false };
  }
  return { tab: desktopDefaultHud ? 'guide' : 'draft', codexSection: 'items', hudMode: desktopDefaultHud };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asFiniteInt(v: unknown, fallback: number, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.round(v)));
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

const VALID_LTO_TYPES = new Set<ShopSituationInput['ltoType']>([
  'souvenir',
  'shard',
  'upgrader',
  'cleanser',
  'item',
  'none',
]);

function loadSavedContext(): RunContext {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CTX;
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return DEFAULT_CTX;
    const maxLives = asFiniteInt(parsed.maxLives, DEFAULT_CTX.maxLives, 1, 5);
    return {
      heroInternalName:
        typeof parsed.heroInternalName === 'string' && parsed.heroInternalName.trim()
          ? parsed.heroInternalName
          : DEFAULT_CTX.heroInternalName,
      difficulty: asFiniteInt(parsed.difficulty, DEFAULT_CTX.difficulty, 0, 5) as RunContext['difficulty'],
      round: asFiniteInt(parsed.round, DEFAULT_CTX.round, 0, 14),
      gold: asFiniteInt(parsed.gold, DEFAULT_CTX.gold, 0, 50000),
      lives: asFiniteInt(parsed.lives, DEFAULT_CTX.lives, 0, maxLives),
      maxLives,
      hasEldritchCurse:
        typeof parsed.hasEldritchCurse === 'boolean' ? parsed.hasEldritchCurse : DEFAULT_CTX.hasEldritchCurse,
      rerollsUsedThisRound: asFiniteInt(parsed.rerollsUsedThisRound, DEFAULT_CTX.rerollsUsedThisRound, 0, 50),
    };
  } catch {
    return DEFAULT_CTX;
  }
}

function loadSavedSession(): PersistedSessionState {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return DEFAULT_SESSION;
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return DEFAULT_SESSION;

    const teammateIds = Array.isArray(parsed.teammateIds)
      ? [
          ...new Set(
            parsed.teammateIds.filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0)
          ),
        ].slice(0, 3)
      : [];

    const trackedTargetsByHero: Record<string, string[]> = {};
    if (isPlainObject(parsed.trackedTargetsByHero)) {
      for (const [k, v] of Object.entries(parsed.trackedTargetsByHero)) {
        if (Array.isArray(v)) {
          trackedTargetsByHero[k] = asStringArray(v);
        }
      }
    }

    const rawShop = isPlainObject(parsed.shopState) ? parsed.shopState : {};
    const ltoType =
      typeof rawShop.ltoType === 'string' && VALID_LTO_TYPES.has(rawShop.ltoType as ShopSituationInput['ltoType'])
        ? (rawShop.ltoType as ShopSituationInput['ltoType'])
        : DEFAULT_SHOP_STATE.ltoType;

    const shopState: ShopSessionState = {
      ownedComponents: asStringArray(rawShop.ownedComponents),
      offeredSlots: asStringArray(rawShop.offeredSlots).slice(0, 4),
      discountedId: typeof rawShop.discountedId === 'string' && rawShop.discountedId ? rawShop.discountedId : null,
      ltoType,
      ltoItemId:
        typeof rawShop.ltoItemId === 'string' && rawShop.ltoItemId ? rawShop.ltoItemId : DEFAULT_SHOP_STATE.ltoItemId,
      ltoCost: asFiniteInt(rawShop.ltoCost, DEFAULT_SHOP_STATE.ltoCost, 0, 20000),
      scrollWorthBuying: typeof rawShop.scrollWorthBuying === 'boolean' ? rawShop.scrollWorthBuying : false,
    };

    return {
      teammateIds,
      draftMode: parsed.draftMode === 'highRank' ? 'highRank' : 'all',
      onlyFree: typeof parsed.onlyFree === 'boolean' ? parsed.onlyFree : false,
      trackedTargetsByHero,
      shopState,
    };
  } catch {
    return DEFAULT_SESSION;
  }
}

function getDefaultTargetsForHero(dataset: MidwayDataset, hero: HeroEntry): string[] {
  const gameplan = buildHeroGameplan(dataset, DEFAULT_CTX, hero);
  if (gameplan.primaryAntique) {
    return [gameplan.primaryAntique.item.id];
  }
  const itemById = new Map(dataset.items.map((i) => [i.id, i]));
  const heroCoreItems = hero.itemPool
    .map((id) => itemById.get(id))
    .filter((i): i is ShopItemEntry => Boolean(i))
    .sort((a, b) => a.cost - b.cost);
  const firstCraftableCore = heroCoreItems.find((i) => i.components.length > 0) ?? heroCoreItems[0];
  return firstCraftableCore ? [firstCraftableCore.id] : [];
}

export default function App() {
  const isDesktop = useMemo(() => isTauriDesktop(), []);
  const initialRoute = readLocationState(isDesktop);
  const [dataset, setDataset] = useState<MidwayDataset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [tab, setTabState] = useState<TabKey>(initialRoute.tab);
  const [codexSection, setCodexSection] = useState<CodexSection>(initialRoute.codexSection);
  const [hudMode, setHudModeState] = useState<boolean>(initialRoute.hudMode);
  const [ctx, setCtx] = useState<RunContext>(loadSavedContext);
  const [session, setSession] = useState<PersistedSessionState>(loadSavedSession);
  const [liveDraftResult, setLiveDraftResult] = useState<LiveLineupQueryResult | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [desktopModalOpen, setDesktopModalOpen] = useState(false);
  const [gsiState, setGsiState] = useState<ParsedGsiState | null>(null);
  const [gsiStatus, setGsiStatus] = useState<DesktopGsiStatus | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrScanResult | null>(null);
  const [ocrScanning, setOcrScanning] = useState(false);
  const [ocrStatus, setOcrStatus] = useState('');
  const [clickThrough, setClickThrough] = useState(false);
  const [hudOpacity, setHudOpacity] = useState(95);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const datasetRef = useRef<MidwayDataset | null>(null);
  const ctxRef = useRef<RunContext>(ctx);

  useEffect(() => {
    datasetRef.current = dataset;
  }, [dataset]);

  useEffect(() => {
    ctxRef.current = ctx;
  }, [ctx]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  const setTab = useCallback((nextTab: TabKey) => {
    setHudModeState(false);
    setTabState(nextTab);
    if (window.location.hash !== `#${nextTab}`) {
      window.history.pushState(null, '', `#${nextTab}`);
    }
  }, []);

  const setHudMode = useCallback(
    (enabled: boolean) => {
      setHudModeState(enabled);
      if (isDesktop) {
        void setDesktopOverlayCompact(enabled).catch(() => undefined);
      }
      const targetHash = enabled ? '#hud' : `#${tab}`;
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, '', targetHash);
      }
    },
    [isDesktop, tab]
  );

  useEffect(() => {
    if (isDesktop && hudMode) {
      document.body.classList.add('desktop-hud-transparent');
    } else {
      document.body.classList.remove('desktop-hud-transparent');
    }
    return () => document.body.classList.remove('desktop-hud-transparent');
  }, [isDesktop, hudMode]);

  useEffect(() => {
    function onHashChange() {
      const next = readLocationState(false);
      setHudModeState(next.hudMode);
      setTabState(next.tab);
      if (next.tab === 'codex') setCodexSection(next.codexSection);
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    const dataUrl = `${import.meta.env.BASE_URL}data/midway-data.json`;
    fetch(dataUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<MidwayDataset>;
      })
      .then((json) => {
        if (!cancelled) setDataset(json);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load daily dataset');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(ctx));
    } catch {
      return;
    }
  }, [ctx]);

  useEffect(() => {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      return;
    }
  }, [session]);

  const applyGsiPayload = useCallback(
    (rawPayload: unknown, announce = false) => {
      const ds = datasetRef.current;
      if (!ds) return;
      const parsed = parseValveGsiPayload(ds, rawPayload);
      if (!parsed.connected) return;
      setGsiState(parsed);
      setCtx((prev) => ({
        ...prev,
        ...(parsed.heroInternalName ? { heroInternalName: parsed.heroInternalName } : {}),
        ...(parsed.gold !== null ? { gold: parsed.gold } : {}),
      }));
      if (parsed.ownedItemIds.length > 0) {
        setSession((prev) => ({
          ...prev,
          shopState: {
            ...prev.shopState,
            ownedComponents: parsed.ownedItemIds,
          },
        }));
      }
      if (announce) {
        showToast(
          `Valve GSI synced: ${parsed.heroDisplayName ?? 'Hero'} · ${parsed.gold ?? 0}g · ${parsed.ownedItemIds.length} items`
        );
      }
    },
    [showToast]
  );

  const applyOcrTextResult = useCallback(
    (rawText: string) => {
      const ds = datasetRef.current;
      if (!ds) return;
      const currentCtx = ctxRef.current;
      const hero =
        ds.heroes.find((h) => h.internalName === currentCtx.heroInternalName) ?? ds.heroes[0];
      const result = analyzeOcrScreenText(ds, currentCtx, hero, rawText);
      setOcrResult(result);

      if (result.detectedRound !== null || result.detectedGold !== null || result.detectedEldritch || result.detectedHeroInternalName) {
        setCtx((prev) => ({
          ...prev,
          ...(result.detectedRound !== null ? { round: result.detectedRound } : {}),
          ...(result.detectedGold !== null ? { gold: result.detectedGold } : {}),
          ...(result.detectedEldritch ? { hasEldritchCurse: true } : {}),
          ...(!gsiState?.connected && result.detectedHeroInternalName
            ? { heroInternalName: result.detectedHeroInternalName }
            : {}),
        }));
      }

      if (result.matchedItems.length > 0 || result.detectedLtoType !== null) {
        setSession((prev) => ({
          ...prev,
          shopState: {
            ...prev.shopState,
            ...(result.matchedItems.length > 0
              ? { offeredSlots: result.matchedItems.slice(0, 4).map((i) => i.id) }
              : {}),
            ...(result.detectedLtoType ? { ltoType: result.detectedLtoType } : {}),
          },
        }));
      }
      showToast(result.headline);
    },
    [gsiState?.connected, showToast]
  );

  const handleScanImageSource = useCallback(
    async (source: string | Blob) => {
      if (ocrScanning) return;
      setOcrScanning(true);
      setOcrStatus('Preparing screenshot...');
      try {
        const text = await runLocalOcrOnImage(source, setOcrStatus);
        applyOcrTextResult(text);
      } catch (err: unknown) {
        showToast(err instanceof Error ? `OCR failed: ${err.message}` : 'OCR scan failed');
      } finally {
        setOcrScanning(false);
        setOcrStatus('');
      }
    },
    [ocrScanning, applyOcrTextResult, showToast]
  );

  const handleDesktopScreenScan = useCallback(async () => {
    if (!isDesktop || ocrScanning) return;
    setOcrScanning(true);
    setOcrStatus('Capturing Dota 2 window...');
    try {
      const cap = await captureGameScreen();
      setOcrStatus(`OCR scanning ${cap.sourceTitle}...`);
      const text = await runLocalOcrOnImage(cap.dataUrl, setOcrStatus);
      applyOcrTextResult(text);
    } catch (err: unknown) {
      showToast(err instanceof Error ? `Screen capture failed: ${err.message}` : 'Screen capture failed');
    } finally {
      setOcrScanning(false);
      setOcrStatus('');
    }
  }, [isDesktop, ocrScanning, applyOcrTextResult, showToast]);

  useEffect(() => {
    if (!isDesktop) return;
    let unsubGsi = () => {};
    let unsubScan = () => {};
    let unsubLock = () => {};
    void getDesktopGsiStatus()
      .then((st) => setGsiStatus(st))
      .catch(() => undefined);
    void listenDesktopGsi((payload) => applyGsiPayload(payload, false)).then((fn) => {
      unsubGsi = fn;
    });
    void listenDesktopScanHotkey(() => {
      void handleDesktopScreenScan();
    }).then((fn) => {
      unsubScan = fn;
    });
    void listenDesktopClickThrough((enabled) => {
      setClickThrough(enabled);
      showToast(enabled ? 'Overlay click-through locked (press F10 to unlock)' : 'Overlay interactive');
    }).then((fn) => {
      unsubLock = fn;
    });
    return () => {
      unsubGsi();
      unsubScan();
      unsubLock();
    };
  }, [isDesktop, applyGsiPayload, handleDesktopScreenScan, showToast]);

  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            if (!hudMode) setHudModeState(true);
            void handleScanImageSource(blob);
          }
          break;
        }
      }
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [hudMode, handleScanImageSource]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '?') {
        e.preventDefault();
        setHelpOpen((prev) => !prev);
        return;
      }
      if (helpOpen || desktopModalOpen) return;
      const found = TABS.find((t) => t.shortcut === e.key);
      if (found) setTab(found.key);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setTab, helpOpen, desktopModalOpen]);

  const activeHero = useMemo(() => {
    if (!dataset) return null;
    return dataset.heroes.find((h) => h.internalName === ctx.heroInternalName) ?? dataset.heroes[0];
  }, [dataset, ctx.heroInternalName]);

  const activeTrackedTargets = useMemo(() => {
    if (!dataset || !activeHero) return [];
    const saved = session.trackedTargetsByHero[activeHero.internalName];
    if (saved !== undefined) {
      return saved.filter(
        (id) => activeHero.antiquePool.includes(id) || activeHero.itemPool.includes(id)
      );
    }
    return getDefaultTargetsForHero(dataset, activeHero);
  }, [dataset, activeHero, session.trackedTargetsByHero]);

  const updateContext = (patch: Partial<RunContext> | ((prev: RunContext) => RunContext)) => {
    setCtx((prev) => (typeof patch === 'function' ? patch(prev) : { ...prev, ...patch }));
  };

  const resetRunContext = () => {
    setCtx((prev) => ({
      ...DEFAULT_CTX,
      heroInternalName: prev.heroInternalName,
      round: 1,
      gold: 800,
      lives: 3,
      hasEldritchCurse: false,
      rerollsUsedThisRound: 0,
    }));
    showToast('Reset run state to Round 1, 800g, 3/3 lives');
  };

  const toggleTarget = (itemId: string) => {
    if (!dataset || !activeHero) return;
    const heroKey = activeHero.internalName;
    setSession((prev) => {
      const current = prev.trackedTargetsByHero[heroKey] ?? getDefaultTargetsForHero(dataset, activeHero);
      const next = current.includes(itemId) ? current.filter((x) => x !== itemId) : [...current, itemId];
      return {
        ...prev,
        trackedTargetsByHero: {
          ...prev.trackedTargetsByHero,
          [heroKey]: next,
        },
      };
    });
  };

  const restoreDefaultTargets = () => {
    if (!dataset || !activeHero) return;
    const heroKey = activeHero.internalName;
    const defaults = getDefaultTargetsForHero(dataset, activeHero);
    setSession((prev) => ({
      ...prev,
      trackedTargetsByHero: {
        ...prev.trackedTargetsByHero,
        [heroKey]: defaults,
      },
    }));
    showToast(`Loaded default shop targets for ${activeHero.name}`);
  };

  const trackAndOpenShop = (itemId: string) => {
    if (!dataset || !activeHero) return;
    const itemName = dataset.items.find((i) => i.id === itemId)?.name ?? 'Item';
    const heroKey = activeHero.internalName;
    setSession((prev) => {
      const current = prev.trackedTargetsByHero[heroKey] ?? getDefaultTargetsForHero(dataset, activeHero);
      const next = current.includes(itemId) ? current : [...current, itemId];
      return {
        ...prev,
        trackedTargetsByHero: {
          ...prev.trackedTargetsByHero,
          [heroKey]: next,
        },
      };
    });
    setTab('shop');
    showToast(`Tracking ${itemName} in Shop Calc`);
  };

  const updateShopState = (
    patch: Partial<ShopSessionState> | ((prev: ShopSessionState) => ShopSessionState)
  ) => {
    setSession((prev) => ({
      ...prev,
      shopState:
        typeof patch === 'function' ? patch(prev.shopState) : { ...prev.shopState, ...patch },
    }));
  };

  const resetShopState = () => {
    setSession((prev) => ({
      ...prev,
      shopState: DEFAULT_SHOP_STATE,
    }));
    updateContext({ rerollsUsedThisRound: 0 });
    showToast('Reset shop state for this round');
  };

  const lockHeroAndStartGuide = (internalName: string) => {
    const heroName = dataset?.heroes.find((h) => h.internalName === internalName)?.name ?? 'Hero';
    updateContext({ heroInternalName: internalName });
    setTab('guide');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast(`Locked ${heroName} — follow your Round ${ctx.round} Play Guide`);
  };

  const openCodexAt = (section: CodexSection = 'items') => {
    setCodexSection(section);
    setTab('codex');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleInstallDesktopGsi = async () => {
    try {
      const res = await installDesktopGsiConfig(41905);
      const st = await getDesktopGsiStatus();
      setGsiStatus(st);
      showToast(`Installed Valve GSI config in ${res.dotaDir}`);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not locate Dota 2 install folder');
    }
  };

  const handleToggleClickThrough = async () => {
    const next = !clickThrough;
    setClickThrough(next);
    if (isDesktop) {
      await setDesktopClickThrough(next);
    }
  };

  const runDemoGsi = () => {
    applyGsiPayload(createSampleGsiPayload(activeHero?.internalName), true);
  };

  const runDemoOcr = () => {
    applyOcrTextResult(
      'Stage 2-2  Fortuna  Thanks for saving me  Reach for the Chest  Safe Option 300g  Gold 3450'
    );
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TABS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      setTab(TABS[nextIdx].key);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="carnival-panel-gold max-w-md rounded-2xl p-6 text-center">
          <h1 className="text-xl font-bold text-[#fda4af]">Could not load daily Midway dataset</h1>
          <p className="mt-2 text-xs text-[#b3a8bf]">{error}</p>
          <button
            type="button"
            onClick={() => setLoadAttempt((n) => n + 1)}
            className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#e2b154] px-4 py-2 text-xs font-bold text-[#120d17] hover:bg-[#efc36b]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry download</span>
          </button>
        </div>
      </div>
    );
  }

  if (!dataset || !activeHero) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6" role="status" aria-live="polite">
        <div className="flex items-center gap-3 font-mono-num text-sm text-[#e2b154]">
          <Database className="h-5 w-5 animate-pulse" />
          <span>Loading live daily OpenDota and Valve Dark Carnival dataset...</span>
        </div>
      </div>
    );
  }

  if (hudMode) {
    return (
      <div className={isDesktop ? 'min-h-screen p-2' : 'min-h-screen px-3 py-6'}>
        <OverlayHudView
          dataset={dataset}
          ctx={ctx}
          activeHero={activeHero}
          isDesktop={isDesktop}
          gsiState={gsiState}
          ocrResult={ocrResult}
          ocrScanning={ocrScanning}
          ocrStatus={ocrStatus}
          clickThrough={clickThrough}
          opacityPct={hudOpacity}
          onChangeOpacity={setHudOpacity}
          onToggleClickThrough={handleToggleClickThrough}
          onScanScreen={handleDesktopScreenScan}
          onScanImageFile={(file) => void handleScanImageSource(file)}
          onRunDemoGsi={runDemoGsi}
          onRunDemoOcr={runDemoOcr}
          onClearOcr={() => setOcrResult(null)}
          onOpenDesktopSetup={() => setDesktopModalOpen(true)}
          onExitHud={() => setHudMode(false)}
          onUpdateContext={updateContext}
        />

        <DesktopModal
          open={desktopModalOpen}
          isDesktop={isDesktop}
          gsiStatus={gsiStatus}
          gsiConnected={Boolean(gsiState?.connected)}
          onClose={() => setDesktopModalOpen(false)}
          onInstallDesktopGsi={handleInstallDesktopGsi}
          onOpenHudMode={() => setHudMode(true)}
          onRunDemoGsi={runDemoGsi}
        />

        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="pointer-events-none fixed bottom-3 right-3 z-50 max-w-xs"
        >
          {toast && (
            <div className="carnival-panel-gold animate-panel-enter flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#fff6e5] shadow-2xl">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2dd4bf]" />
              <span>{toast}</span>
            </div>
          )}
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
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <header className="border-b border-white/10 bg-[#0d0a11]/85">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#e2b154]/50 bg-gradient-to-br from-[#2a1f36] to-[#120d17] text-[#e2b154] shadow-lg">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-[#fff6e5] sm:text-2xl">
                  Midway Oracle
                </h1>
                <span className="telemetry-chip rounded-full px-2.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#5eead4]">
                  DAILY LIVE DATA
                </span>
                {gsiState?.connected && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#2dd4bf]/50 bg-[#2dd4bf]/15 px-2 py-0.5 font-mono-num text-[11px] font-semibold text-[#7cf3e2]">
                    <Radio className="h-3 w-3 animate-pulse" /> GSI LIVE
                  </span>
                )}
              </div>
              <p className="font-mono-num text-[11px] text-[#b3a8bf]">
                {dataset.meta.totalRuns.toLocaleString()} OpenDota runs · Valve{' '}
                {dataset.meta.valveCommitSha.slice(0, 7)} · Synced {updatedDate}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setHudMode(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#2dd4bf]/45 bg-[#2dd4bf]/15 px-3 py-1.5 font-semibold text-[#7cf3e2] transition hover:bg-[#2dd4bf]/25"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>HUD Mode</span>
            </button>
            <button
              type="button"
              onClick={() => setDesktopModalOpen(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#e2b154]/45 bg-[#e2b154]/12 px-3 py-1.5 font-semibold text-[#ffe29a] transition hover:bg-[#e2b154]/22"
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>{isDesktop ? 'GSI Setup' : 'Desktop Overlay'}</span>
            </button>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="Open guide and keyboard shortcuts"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 font-medium text-[#e6dff0] transition hover:border-[#e2b154]/50 hover:bg-white/10"
            >
              <HelpCircle className="h-3.5 w-3.5 text-[#e2b154]" />
              <span className="hidden sm:inline">Guide</span>
              <kbd className="hidden rounded bg-white/10 px-1.5 py-0.5 font-mono-num text-[11px] text-[#b3a8bf] sm:inline">
                ?
              </kbd>
            </button>
            <a
              href={FEEDBACK_URL}
              target="_blank"
              rel="noreferrer"
              aria-label="Submit feedback on GitHub Issues"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 font-medium text-[#d6cde0] transition hover:bg-white/10"
            >
              <MessageSquarePlus className="h-3.5 w-3.5 text-[#e2b154]" />
              <span className="hidden md:inline">Feedback</span>
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              aria-label="Open Source GitHub repository"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 font-medium text-[#d6cde0] transition hover:bg-white/10"
            >
              <Github className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Open Source</span>
              <ExternalLink className="h-3 w-3 opacity-70" />
            </a>
          </div>
        </div>
      </header>

      <RunContextBar
        dataset={dataset}
        ctx={ctx}
        activeHero={activeHero}
        onChange={updateContext}
        onResetRun={resetRunContext}
      />

      <nav aria-label="Main sections" className="border-b border-white/10 bg-[#100c15]/85">
        <div
          role="tablist"
          aria-label="Advisor views"
          className="mx-auto grid max-w-7xl grid-cols-5 gap-1 px-2 py-2 sm:flex sm:items-center sm:gap-1.5 sm:px-6 sm:py-2.5"
        >
          {TABS.map(({ key, shortcut, label, mobileLabel, icon: Icon }, idx) => {
            const active = tab === key;
            return (
              <button
                key={key}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`tab-${key}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`panel-${key}`}
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(key)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`flex min-h-[46px] flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-1.5 text-[11px] font-semibold transition sm:min-h-[40px] sm:flex-row sm:gap-2 sm:px-3.5 sm:py-2 sm:text-xs ${
                  active
                    ? 'border-[#e2b154]/65 bg-[#e2b154]/15 text-[#fff6e5] shadow-sm'
                    : 'border-transparent bg-transparent text-[#b3a8bf] hover:border-white/15 hover:bg-white/5 hover:text-[#f3ece1]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#e2b154]' : ''}`} />
                <span className="sm:hidden">{mobileLabel}</span>
                <span className="hidden sm:inline">{label}</span>
                <kbd className="hidden rounded bg-white/10 px-1.5 py-0.5 font-mono-num text-[11px] text-[#b3a8bf] md:inline">
                  {shortcut}
                </kbd>
              </button>
            );
          })}
        </div>
      </nav>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        <div
          id={`panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          className="animate-panel-enter"
          key={tab}
        >
          {tab === 'draft' && (
            <HeroDraftView
              dataset={dataset}
              activeHero={activeHero}
              teammateIds={session.teammateIds}
              mode={session.draftMode}
              onlyFree={session.onlyFree}
              liveResult={liveDraftResult}
              onChangeTeammates={(next) =>
                setSession((prev) => ({
                  ...prev,
                  teammateIds: typeof next === 'function' ? next(prev.teammateIds) : next,
                }))
              }
              onChangeMode={(nextMode) =>
                setSession((prev) => ({ ...prev, draftMode: nextMode }))
              }
              onChangeOnlyFree={(nextFree) =>
                setSession((prev) => ({ ...prev, onlyFree: nextFree }))
              }
              onChangeLiveResult={setLiveDraftResult}
              onLockAndStartGuide={lockHeroAndStartGuide}
            />
          )}
          {tab === 'guide' && (
            <RunGuideView
              dataset={dataset}
              ctx={ctx}
              activeHero={activeHero}
              onUpdateContext={updateContext}
              onTrackAndOpenShop={trackAndOpenShop}
              onOpenShopCalc={() => setTab('shop')}
              onOpenNpcs={() => setTab('npcs')}
              onOpenCodex={openCodexAt}
            />
          )}
          {tab === 'shop' && (
            <ShopAdvisorView
              dataset={dataset}
              ctx={ctx}
              activeHero={activeHero}
              trackedTargets={activeTrackedTargets}
              shopState={session.shopState}
              onToggleTarget={toggleTarget}
              onRestoreDefaultTargets={restoreDefaultTargets}
              onUpdateShopState={updateShopState}
              onResetShopState={resetShopState}
              onUpdateContext={updateContext}
              onOpenGuide={() => setHelpOpen(true)}
              onBackToPlayGuide={() => setTab('guide')}
            />
          )}
          {tab === 'npcs' && <NpcAdvisorView dataset={dataset} ctx={ctx} activeHero={activeHero} />}
          {tab === 'codex' && (
            <CodexView
              dataset={dataset}
              activeHero={activeHero}
              trackedTargets={activeTrackedTargets}
              section={codexSection}
              onChangeSection={setCodexSection}
              onTrackAndOpenShop={trackAndOpenShop}
            />
          )}
        </div>
      </main>

      <footer className="mx-auto mt-14 max-w-7xl border-t border-white/10 px-4 pt-6 text-xs text-[#a99eb5] sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <strong className="text-[#e6dff0]">Midway Oracle</strong> is free, ad-free, and open source. Updated daily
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

      <HelpModal open={helpOpen} dataset={dataset} onClose={() => setHelpOpen(false)} />
      <DesktopModal
        open={desktopModalOpen}
        isDesktop={isDesktop}
        gsiStatus={gsiStatus}
        gsiConnected={Boolean(gsiState?.connected)}
        onClose={() => setDesktopModalOpen(false)}
        onInstallDesktopGsi={handleInstallDesktopGsi}
        onOpenHudMode={() => setHudMode(true)}
        onRunDemoGsi={runDemoGsi}
      />

      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed bottom-4 right-4 z-50 max-w-sm"
      >
        {toast && (
          <div className="carnival-panel-gold animate-panel-enter flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-[#fff6e5] shadow-2xl">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2dd4bf]" />
            <span>{toast}</span>
          </div>
        )}
      </div>
    </div>
  );
}
