import { HeroItems } from './components/HeroItems';
import { ItemBuildPlanner } from './components/ItemBuildPlanner';
import type { FinishedRun } from './engine/runHistory';
import { RunJournal, type ShopLogger } from './components/RunJournal';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Compass,
  ExternalLink,
  Github,
  GripHorizontal,
  HelpCircle,
  Layers,
  MessageSquarePlus,
  Minus,
  Monitor,
  Radio,
  ShoppingBag,
  Store,
  Users,
  X,
} from 'lucide-react';
import type { HeroEntry, MidwayDataset, RunContext, ShopItemEntry } from './types/midway';
import type { ShopSituationInput } from './engine/shopAdvisor';
import type { LiveLineupQueryResult } from './engine/liveOpenDota';
import {
  fetchOpenDotaPlayerProfile,
  parsePersistedPlayerProfile,
  type PersonalWeightMode,
  type PlayerProfileHistory,
} from './engine/playerHistory';
import { buildHeroGameplan } from './engine/runGuide';
import {
  createSampleGsiPayload,
  parseValveGsiPayload,
  type ParsedGsiState,
} from './engine/gsiParser';
import { analyzeOcrScreenText, type OcrScanResult } from './engine/ocrMatcher';
import { runLocalOcrOnImage, terminateOcrWorker } from './engine/ocrRunner';
import {
  captureGameScreen,
  closeDesktopWindow,
  getDesktopGsiStatus,
  installDesktopGsiConfig,
  isTauriDesktop,
  listenDesktopClickThrough,
  listenDesktopGsi,
  listenDesktopScanHotkey,
  minimizeDesktopWindow,
  setDesktopClickThrough,
  setDesktopOverlayCompact,
  type DesktopGsiStatus,
} from './bridge/desktopBridge';
import { GuideLinks } from './components/GuideLinks';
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
  playerProfile: PlayerProfileHistory | null;
  favoriteHeroIds: number[];
  personalWeight: PersonalWeightMode;
  onlyComfort: boolean;
  trackedTargetsByHero: Record<string, string[]>;
  shopState: ShopSessionState;
}

export const STORAGE_KEY = 'midway-oracle-context-v1';
export const SESSION_KEY = 'midway-oracle-session-v1';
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

function freshShop(shop: ShopSessionState): ShopSessionState {
  return { ...DEFAULT_SHOP_STATE, ownedComponents: shop.ownedComponents, ltoType: 'none', ltoItemId: '', ltoCost: 0 };
}

const DEFAULT_SESSION: PersistedSessionState = {
  teammateIds: [],
  draftMode: 'all',
  onlyFree: false,
  playerProfile: null,
  favoriteHeroIds: [],
  personalWeight: 'balanced',
  onlyComfort: false,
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
  const raw = typeof window === 'undefined' ? '' : window.location.hash.slice(1);
  if (raw.startsWith('guide/')) return { tab: 'guide', codexSection: 'items', hudMode: false };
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

function linkedHero(dataset: MidwayDataset) {
  if (typeof window === 'undefined') return;
  const slug = /^#guide\/([a-z0-9_]+)$/.exec(window.location.hash)?.[1];
  return dataset.heroes.find((hero) => hero.slug === slug);
}

function loadSavedContext(): RunContext {
  if (typeof window === 'undefined') return DEFAULT_CTX;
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
  if (typeof window === 'undefined') return DEFAULT_SESSION;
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
      offeredSlots: asStringArray(rawShop.offeredSlots),
      discountedId: typeof rawShop.discountedId === 'string' && rawShop.discountedId ? rawShop.discountedId : null,
      ltoType,
      ltoItemId:
        typeof rawShop.ltoItemId === 'string' && rawShop.ltoItemId ? rawShop.ltoItemId : DEFAULT_SHOP_STATE.ltoItemId,
      ltoCost: asFiniteInt(rawShop.ltoCost, DEFAULT_SHOP_STATE.ltoCost, 0, 20000),
      scrollWorthBuying: typeof rawShop.scrollWorthBuying === 'boolean' ? rawShop.scrollWorthBuying : false,
    };

    const favoriteHeroIds = Array.isArray(parsed.favoriteHeroIds)
      ? [
          ...new Set(
            parsed.favoriteHeroIds.filter(
              (x): x is number => typeof x === 'number' && Number.isInteger(x) && x > 0
            )
          ),
        ].slice(0, 40)
      : [];

    const personalWeight: PersonalWeightMode =
      parsed.personalWeight === 'comfort' || parsed.personalWeight === 'meta'
        ? parsed.personalWeight
        : 'balanced';

    const playerProfile = parsePersistedPlayerProfile(parsed.playerProfile);

    return {
      teammateIds,
      draftMode: parsed.draftMode === 'highRank' ? 'highRank' : 'all',
      onlyFree: typeof parsed.onlyFree === 'boolean' ? parsed.onlyFree : false,
      playerProfile,
      favoriteHeroIds,
      personalWeight,
      onlyComfort: typeof parsed.onlyComfort === 'boolean' ? parsed.onlyComfort : false,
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

export default function App({ dataset }: { dataset: MidwayDataset }) {
  const isDesktop = useMemo(() => isTauriDesktop(), []);
  const initialRoute = readLocationState(isDesktop);
  const [tab, setTabState] = useState<TabKey>(initialRoute.tab);
  const [codexSection, setCodexSection] = useState<CodexSection>(initialRoute.codexSection);
  const [hudMode, setHudModeState] = useState<boolean>(initialRoute.hudMode);
  const [ctx, setCtx] = useState<RunContext>(() => {
    const saved = loadSavedContext();
    const hero = linkedHero(dataset);
    return hero ? { ...saved, heroInternalName: hero.internalName } : saved;
  });
  const logShop = useRef<ShopLogger>(null);
  const [finishedRuns, setFinishedRuns] = useState<FinishedRun[]>([]);
  const [session, setSession] = useState<PersistedSessionState>(loadSavedSession);
  const [liveDraftResult, setLiveDraftResult] = useState<LiveLineupQueryResult | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [desktopModalOpen, setDesktopModalOpen] = useState(false);
  const [gsiState, setGsiState] = useState<ParsedGsiState | null>(null);
  const [gsiIsDemo, setGsiIsDemo] = useState(false);
  const [gsiNowMs, setGsiNowMs] = useState(() => Date.now());
  const [gsiStatus, setGsiStatus] = useState<DesktopGsiStatus | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrScanResult | null>(null);
  const [ocrScanning, setOcrScanning] = useState(false);
  const [ocrStatus, setOcrStatus] = useState('');
  const [clickThrough, setClickThrough] = useState(false);
  const [hudOpacity, setHudOpacity] = useState(95);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const ctxRef = useRef<RunContext>(ctx);
  const scanningRef = useRef(false);
  const gsiLiveRef = useRef(false);
  const autoSyncedGsiAccountRef = useRef<number | null>(null);
  const applyGsiRef = useRef<(rawPayload: unknown, announce?: boolean, isDemo?: boolean) => void>(() => {});
  const desktopScanRef = useRef<() => Promise<void>>(async () => {});
  const showToastRef = useRef<(message: string) => void>(() => {});

  const gsiLive = Boolean(
    gsiState?.connected && !gsiIsDemo && gsiNowMs - gsiState.receivedAt < 40_000
  );

  useEffect(() => {
    gsiLiveRef.current = gsiLive;
  }, [gsiLive]);

  useEffect(() => {
    if (!gsiState?.connected || gsiIsDemo) return;
    const id = window.setInterval(() => setGsiNowMs(Date.now()), 10_000);
    return () => window.clearInterval(id);
  }, [gsiState?.connected, gsiIsDemo]);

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
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (window.location.hash !== `#${nextTab}`) {
      window.history.pushState(null, '', `#${nextTab}`);
    }
  }, []);

  const setHudMode = useCallback(
    (enabled: boolean) => {
      setHudModeState(enabled);
      const targetHash = enabled ? '#hud' : `#${tab}`;
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, '', targetHash);
      }
    },
    [tab]
  );

  useEffect(() => {
    if (!isDesktop) return;
    void setDesktopOverlayCompact(hudMode).catch(() => undefined);
  }, [isDesktop, hudMode]);

  useEffect(() => {
    if (isDesktop && hudMode) {
      document.documentElement.classList.add('desktop-hud-transparent');
      document.body.classList.add('desktop-hud-transparent');
    } else {
      document.documentElement.classList.remove('desktop-hud-transparent');
      document.body.classList.remove('desktop-hud-transparent');
    }
    return () => {
      document.documentElement.classList.remove('desktop-hud-transparent');
      document.body.classList.remove('desktop-hud-transparent');
    };
  }, [isDesktop, hudMode]);

  useEffect(() => {
    function onHashChange() {
      if (window.location.hash === '#main-content') return;
      const next = readLocationState(false);
      const hero = linkedHero(dataset);
      if (hero) setCtx((prev) => ({ ...prev, heroInternalName: hero.internalName }));
      setHudModeState(next.hudMode);
      setTabState(next.tab);
      if (next.tab === 'codex') setCodexSection(next.codexSection);
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [dataset]);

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
    (rawPayload: unknown, announce = false, isDemo = false) => {
      const now = Date.now();
      const parsed = parseValveGsiPayload(dataset, rawPayload, now);
      if (!parsed.connected) return;
      setGsiState(parsed);
      setGsiIsDemo(isDemo);
      setGsiNowMs(now);
      setCtx((prev) => ({
        ...prev,
        ...(parsed.heroInternalName ? { heroInternalName: parsed.heroInternalName } : {}),
        ...(parsed.gold !== null ? { gold: parsed.gold } : {}),
      }));
      if (parsed.hasItemsSection) {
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
          `${isDemo ? 'Demo' : 'Valve'} GSI synced: ${parsed.heroDisplayName ?? 'Hero'} · ${parsed.gold ?? 0}g · ${parsed.ownedItemIds.length} items`
        );
      }
    },
    [dataset, showToast]
  );

  const applyOcrTextResult = useCallback(
    (rawText: string) => {
      const currentCtx = ctxRef.current;
      const hero =
        dataset.heroes.find((h) => h.internalName === currentCtx.heroInternalName) ?? dataset.heroes[0];
      const result = analyzeOcrScreenText(dataset, currentCtx, hero, rawText);
      setOcrResult(result);

      const isGsiActive = gsiLiveRef.current;
      if (
        result.detectedRound !== null ||
        (!isGsiActive && result.detectedGold !== null) ||
        result.detectedEldritch ||
        (!isGsiActive && result.detectedHeroInternalName)
      ) {
        setCtx((prev) => ({
          ...prev,
          ...(result.detectedRound !== null
            ? {
                round: result.detectedRound,
                ...(prev.round !== result.detectedRound ? { rerollsUsedThisRound: 0 } : {}),
              }
            : {}),
          ...(!isGsiActive && result.detectedGold !== null ? { gold: result.detectedGold } : {}),
          ...(result.detectedEldritch ? { hasEldritchCurse: true } : {}),
          ...(!isGsiActive && result.detectedHeroInternalName
            ? { heroInternalName: result.detectedHeroInternalName }
            : {}),
        }));
      }

      if (result.detectedRound !== null && result.detectedRound !== currentCtx.round) {
        setSession(prev => ({ ...prev, shopState: freshShop(prev.shopState) }));
      }
      if (result.sceneType === 'shop') {
        const ltoMatchedItem =
          result.detectedLtoType === 'item' ? result.matchedItems[0] ?? null : null;
        setSession((prev) => ({
          ...prev,
          shopState: {
            ...prev.shopState,
            ...(result.matchedItems.length > 0
              ? { offeredSlots: result.matchedItems.filter((item) => item !== ltoMatchedItem && !item.eventOnly).slice(0, dataset.shopConfig.maxRegularItems).map((i) => i.id) }
              : {}),
            ...(result.detectedLtoType ? { ltoType: result.detectedLtoType } : {}),
            ...(ltoMatchedItem
              ? {
                  ltoItemId: ltoMatchedItem.id,
                  ltoCost: Math.max(0, Math.round(ltoMatchedItem.cost * (1 - dataset.shopConfig.limitedTimeDiscountPct / 100))),
                }
              : {}),
          },
        }));
      }
      showToast(result.headline);
    },
    [dataset, showToast]
  );

  const handleScanImageSource = useCallback(
    async (source: string | Blob) => {
      if (scanningRef.current) return;
      scanningRef.current = true;
      setOcrScanning(true);
      setOcrStatus('Preparing screenshot...');
      try {
        const text = await runLocalOcrOnImage(source, setOcrStatus);
        applyOcrTextResult(text);
      } catch (err: unknown) {
        showToast(err instanceof Error ? `OCR failed: ${err.message}` : 'OCR scan failed');
      } finally {
        scanningRef.current = false;
        setOcrScanning(false);
        setOcrStatus('');
      }
    },
    [applyOcrTextResult, showToast]
  );

  const handleDesktopScreenScan = useCallback(async () => {
    if (!isDesktop || scanningRef.current) return;
    scanningRef.current = true;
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
      scanningRef.current = false;
      setOcrScanning(false);
      setOcrStatus('');
    }
  }, [isDesktop, applyOcrTextResult, showToast]);

  useEffect(() => {
    applyGsiRef.current = applyGsiPayload;
  }, [applyGsiPayload]);

  useEffect(() => {
    desktopScanRef.current = handleDesktopScreenScan;
  }, [handleDesktopScreenScan]);

  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

  useEffect(() => {
    if (!isDesktop) return;
    let cancelled = false;
    const unsubs: Array<() => void> = [];

    const register = (promise: Promise<() => void>) => {
      void promise
        .then((fn) => {
          if (cancelled) {
            fn();
          } else {
            unsubs.push(fn);
          }
        })
        .catch(() => undefined);
    };

    void getDesktopGsiStatus()
      .then((st) => {
        if (!cancelled) setGsiStatus(st);
      })
      .catch(() => undefined);

    register(listenDesktopGsi((payload) => applyGsiRef.current(payload, false, false)));
    register(
      listenDesktopScanHotkey(() => {
        void desktopScanRef.current();
      })
    );
    register(
      listenDesktopClickThrough((enabled) => {
        setClickThrough(enabled);
        showToastRef.current(
          enabled ? 'Overlay click-through locked (press Alt+F10 or Tray to unlock)' : 'Overlay interactive'
        );
      })
    );

    return () => {
      cancelled = true;
      for (const fn of unsubs) fn();
    };
  }, [isDesktop]);

  useEffect(() => {
    const detectedId = gsiState?.connected && !gsiIsDemo ? gsiState.accountId : null;
    if (!detectedId || session.playerProfile) return;
    if (autoSyncedGsiAccountRef.current === detectedId) return;
    autoSyncedGsiAccountRef.current = detectedId;
    const controller = new AbortController();
    const validIds = new Set(dataset.heroes.map((h) => h.id));
    void fetchOpenDotaPlayerProfile(detectedId, validIds, controller.signal)
      .then((profile) => {
        if (controller.signal.aborted) return;
        setSession((prev) => (prev.playerProfile ? prev : { ...prev, playerProfile: profile }));
        showToastRef.current(
          profile.isPrivateOrEmpty
            ? `Detected Dota 2 account #${detectedId} (no public matches — star comfort heroes manually)`
            : `Auto-synced hero history for ${profile.personaName} from Valve GSI`
        );
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [gsiState?.connected, gsiState?.accountId, gsiIsDemo, dataset, session.playerProfile]);

  useEffect(() => {
    const onUnload = () => {
      void terminateOcrWorker();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            if (!hudMode && tab !== 'guide') setTab('guide');
            void handleScanImageSource(blob);
          }
          break;
        }
      }
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [hudMode, tab, setTab, handleScanImageSource]);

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
    return dataset.heroes.find((h) => h.internalName === ctx.heroInternalName) ?? dataset.heroes[0];
  }, [dataset, ctx.heroInternalName]);

  useEffect(() => {
    if (window.location.hash.startsWith('#guide/') && linkedHero(dataset) !== activeHero) {
      window.history.replaceState(null, '', `#guide/${activeHero.slug}`);
    }
  }, [dataset, activeHero]);

  const activeTrackedTargets = useMemo(() => {
    const saved = session.trackedTargetsByHero[activeHero.internalName];
    if (saved !== undefined) {
      return saved.filter(
        (id) => activeHero.antiquePool.includes(id) || activeHero.itemPool.includes(id)
      );
    }
    return getDefaultTargetsForHero(dataset, activeHero);
  }, [dataset, activeHero, session.trackedTargetsByHero]);

  const updateContext = (patch: Partial<RunContext> | ((prev: RunContext) => RunContext)) => {
    const next = typeof patch === 'function' ? patch(ctx) : { ...ctx, ...patch };
    if (next.round !== ctx.round) setSession(prev => ({ ...prev, shopState: freshShop(prev.shopState) }));
    setCtx(next);
  };

  const resetRunContext = () => {
    setSession(prev => ({ ...prev, shopState: freshShop(DEFAULT_SHOP_STATE) }));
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
    const heroName = dataset.heroes.find((h) => h.internalName === internalName)?.name ?? 'Hero';
    updateContext({ heroInternalName: internalName });
    setTab('guide');
    showToast(`Locked ${heroName} — follow your Round ${ctx.round} Play Guide`);
  };

  const openCodexAt = (section: CodexSection = 'items') => {
    setCodexSection(section);
    setTab('codex');
  };

  const handleInstallDesktopGsi = async () => {
    try {
      const res = await installDesktopGsiConfig();
      const st = await getDesktopGsiStatus();
      setGsiStatus(st);
      showToast(`Installed Valve GSI config in ${res.dotaDir}`);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not locate Dota 2 install folder');
    }
  };

  const handleToggleClickThrough = async () => {
    const next = !clickThrough;
    if (isDesktop) {
      try {
        await setDesktopClickThrough(next);
        setClickThrough(next);
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Could not toggle click-through lock');
      }
    } else {
      setClickThrough(next);
    }
  };

  const canLockClickThrough = Boolean(
    gsiStatus?.hotkeys.toggleClickThrough || gsiStatus?.trayAvailable
  );

  const runDemoGsi = () => {
    applyGsiPayload(createSampleGsiPayload(activeHero?.internalName), true, true);
  };

  const runDemoOcr = () => {
    applyOcrTextResult(
      'Stage 2-2  Fortuna  Thanks for saving me  Reach for the Chest  Safe Option 300g  Gold 3450'
    );
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const proKey: TabKey = tab === 'npcs' || tab === 'codex' ? tab : 'shop';
    const primaryKeys: TabKey[] = ['draft', 'guide', proKey];
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % primaryKeys.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + primaryKeys.length) % primaryKeys.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = primaryKeys.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      setTab(primaryKeys[nextIdx]);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  if (hudMode) {
    return (
      <div className={isDesktop ? 'min-h-screen p-2' : 'min-h-screen px-3 py-6'}>
        <OverlayHudView
          dataset={dataset}
          ctx={ctx}
          activeHero={activeHero}
          isDesktop={isDesktop}
          gsiState={gsiState}
          gsiStatus={gsiStatus}
          gsiLive={gsiLive}
          gsiIsDemo={gsiIsDemo}
          canLockClickThrough={canLockClickThrough}
          ocrResult={ocrResult}
          ocrScanning={ocrScanning}
          ocrStatus={ocrStatus}
          clickThrough={clickThrough}
          opacityPct={hudOpacity}
          onChangeOpacity={setHudOpacity}
          onToggleClickThrough={handleToggleClickThrough}
          onScanScreen={handleDesktopScreenScan}
          onScanImageFile={(file) => void handleScanImageSource(file)}
          onInstallDesktopGsi={handleInstallDesktopGsi}
          onRunDemoGsi={runDemoGsi}
          onRunDemoOcr={runDemoOcr}
          onClearOcr={() => setOcrResult(null)}
          onOpenDesktopSetup={() => setDesktopModalOpen(true)}
          onExitHud={() => setHudMode(false)}
          onMinimizeWindow={() => void minimizeDesktopWindow()}
          onCloseWindow={() => void closeDesktopWindow()}
          onUpdateContext={updateContext}
        />

        <DesktopModal
          open={desktopModalOpen}
          isDesktop={isDesktop}
          gsiStatus={gsiStatus}
          gsiLive={gsiLive}
          onClose={() => setDesktopModalOpen(false)}
          onInstallDesktopGsi={handleInstallDesktopGsi}
          onOpenHudMode={() => setHudMode(true)}
          onRunDemoGsi={runDemoGsi}
        />

        <HelpModal open={helpOpen} dataset={dataset} onClose={() => setHelpOpen(false)} />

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
    timeZone: isDesktop ? undefined : 'UTC',
    timeZoneName: 'short',
  });

  return (
    <div className="min-h-screen pb-16">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {isDesktop && (
        <div
          data-tauri-drag-region
          className="flex cursor-move select-none items-center justify-between border-b border-white/10 bg-[#0a080d] px-3 py-1.5 text-[11px] text-[#b3a8bf]"
        >
          <div data-tauri-drag-region className="flex items-center gap-1.5 font-semibold text-[#e6dff0]">
            <GripHorizontal className="pointer-events-none h-3.5 w-3.5 text-[#b3a8bf]" />
            <span className="pointer-events-none">Midway Oracle Desktop · Drag bar to move</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void minimizeDesktopWindow()}
              aria-label="Minimize window"
              className="flex h-6 w-6 items-center justify-center rounded border border-white/10 bg-white/5 text-[#d6cde0] hover:bg-white/15"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void closeDesktopWindow()}
              aria-label="Close window"
              className="flex h-6 w-6 items-center justify-center rounded border border-white/10 bg-white/5 text-[#d6cde0] hover:border-[#f43f5e]/50 hover:bg-[#f43f5e]/20 hover:text-[#fda4af]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <header className="border-b border-white/10 bg-[#0d0a11]/85">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img src="./icon.png" width="38" height="38" alt="" className="shrink-0" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-[#fff6e5] min-[420px]:text-lg sm:text-xl">
                  Midway Oracle <span className="inline-block text-[#e2b154]">· Midway of Madness</span>
                </h1>
                {gsiLive && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#2dd4bf]/50 bg-[#2dd4bf]/15 px-2 py-0.5 font-mono-num text-[11px] font-semibold text-[#7cf3e2]">
                    <Radio className="h-3 w-3 animate-pulse" /> GSI LIVE
                  </span>
                )}
              </div>
              <p className="font-mono-num text-[11px] text-[#b3a8bf]">
                Dota 2 guide · Synced {updatedDate}
              </p>
            </div>
          </div>

          <div className="live-only flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setHudMode(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#2dd4bf]/45 bg-[#2dd4bf]/15 px-3 py-1.5 font-semibold text-[#7cf3e2] transition hover:bg-[#2dd4bf]/25"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Compact HUD</span>
            </button>
            <button
              type="button"
              onClick={() => setDesktopModalOpen(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#e2b154]/45 bg-[#e2b154]/12 px-3 py-1.5 font-semibold text-[#ffe29a] transition hover:bg-[#e2b154]/22"
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>{isDesktop ? 'GSI & Hotkeys' : 'Desktop Overlay'}</span>
            </button>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="Open help and keyboard shortcuts"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#e6dff0] transition hover:border-[#e2b154]/50 hover:bg-white/10"
              title="Guide & shortcuts (?)"
            >
              <HelpCircle className="h-4 w-4 text-[#e2b154]" />
            </button>
          </div>
        </div>
      </header>

      <nav aria-label="Main steps" className="live-only border-b border-white/10 bg-[#100c15]/90">
        <div className="mx-auto max-w-6xl px-4 py-2 sm:px-6">
          <div className="grid grid-cols-3 gap-2" role="tablist" aria-label="Midway Oracle steps">
            {[
              {
                key: 'draft' as TabKey,
                active: tab === 'draft',
                step: '1',
                label: 'Pick Hero',
                icon: Users,
              },
              {
                key: 'guide' as TabKey,
                active: tab === 'guide',
                step: '2',
                label: 'Play Match',
                icon: Compass,
              },
              {
                key: (tab === 'npcs' || tab === 'codex' ? tab : 'shop') as TabKey,
                active: tab === 'shop' || tab === 'npcs' || tab === 'codex',
                step: '3',
                label: 'Pro Tools',
                icon: ShoppingBag,
              },
            ].map((item, idx) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.step}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  id={`tab-${item.key}`}
                  type="button"
                  role="tab"
                  aria-selected={item.active}
                  aria-controls={item.active ? `panel-${tab}` : undefined}
                  tabIndex={item.active ? 0 : -1}
                  onClick={() => setTab(item.key)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition sm:text-sm ${
                    item.active
                      ? 'border-[#e2b154]/70 bg-[#e2b154]/18 text-[#fff6e5] shadow-sm'
                      : 'border-white/10 bg-white/[0.02] text-[#b3a8bf] hover:border-white/20 hover:bg-white/5 hover:text-[#f3ece1]'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono-num text-[11px] font-bold ${
                      item.active ? 'bg-[#e2b154] text-[#120d17]' : 'bg-white/10 text-[#b3a8bf]'
                    }`}
                  >
                    {item.step}
                  </span>
                  <Icon className={`hidden h-4 w-4 shrink-0 sm:inline ${item.active ? 'text-[#e2b154]' : ''}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {(tab === 'shop' || tab === 'npcs' || tab === 'codex') && (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 border-t border-white/10 pt-2">
              {(
                [
                  { key: 'shop', label: 'Shop Odds Calc', icon: ShoppingBag },
                  { key: 'npcs', label: 'All 16 Event NPCs', icon: Store },
                  { key: 'codex', label: 'Antiques & Codex', icon: BookOpen },
                ] as const
              ).map(({ key, label, icon: Icon }) => {
                const active = tab === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTab(key)}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? 'border-[#2dd4bf]/60 bg-[#2dd4bf]/15 text-[#99f6e4]'
                        : 'border-white/10 bg-white/[0.03] text-[#b3a8bf] hover:text-[#f3ece1]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </nav>

      {tab !== 'draft' && (
        <RunContextBar
          dataset={dataset}
          ctx={ctx}
          activeHero={activeHero}
          onChange={updateContext}
          onResetRun={resetRunContext}
        />
      )}

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 pt-5 sm:px-6">
        {['guide','shop','draft'].includes(tab) && <HeroItems key={activeHero.id} dataset={dataset} hero={activeHero} targets={activeTrackedTargets} toggle={toggleTarget} />}
        {tab !== 'draft' && <RunJournal logShop={logShop} data={dataset} hero={activeHero} ctx={ctx} inventory={session.shopState.ownedComponents} offers={session.shopState.offeredSlots} onHistoryChange={setFinishedRuns} />}
        {(tab === 'guide' || tab === 'shop') && (
          <ItemBuildPlanner logShop={(id, choices) => logShop.current?.(id, choices)} key={activeHero.id} data={dataset} ctx={ctx} hero={activeHero} runs={finishedRuns}
            shop={session.shopState} targets={activeTrackedTargets} toggle={toggleTarget} update={updateShopState} />
        )}
        <div
          id={`panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          className={tab === 'draft' ? undefined : 'animate-panel-enter'}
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
              playerProfile={session.playerProfile}
              favoriteHeroIds={session.favoriteHeroIds}
              personalWeight={session.personalWeight}
              onlyComfort={session.onlyComfort}
              detectedGsiAccountId={gsiState?.connected && !gsiIsDemo ? gsiState.accountId : null}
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
              onChangePlayerProfile={(nextProfile) =>
                setSession((prev) => ({
                  ...prev,
                  playerProfile: nextProfile,
                  ...(nextProfile === null && prev.favoriteHeroIds.length === 0
                    ? { onlyComfort: false }
                    : {}),
                }))
              }
              onToggleFavoriteHero={(heroId) =>
                setSession((prev) => {
                  const exists = prev.favoriteHeroIds.includes(heroId);
                  const nextFavs = exists
                    ? prev.favoriteHeroIds.filter((id) => id !== heroId)
                    : [...prev.favoriteHeroIds, heroId];
                  return {
                    ...prev,
                    favoriteHeroIds: nextFavs,
                    ...(nextFavs.length === 0 && (!prev.playerProfile || prev.playerProfile.isPrivateOrEmpty)
                      ? { onlyComfort: false }
                      : {}),
                  };
                })
              }
              onClearFavorites={() =>
                setSession((prev) => ({
                  ...prev,
                  favoriteHeroIds: [],
                  ...(!prev.playerProfile || prev.playerProfile.isPrivateOrEmpty
                    ? { onlyComfort: false }
                    : {}),
                }))
              }
              onChangePersonalWeight={(nextWeight) =>
                setSession((prev) => ({ ...prev, personalWeight: nextWeight }))
              }
              onChangeOnlyComfort={(nextOnlyComfort) =>
                setSession((prev) => ({ ...prev, onlyComfort: nextOnlyComfort }))
              }
              onChangeLiveResult={setLiveDraftResult}
              onLockAndStartGuide={lockHeroAndStartGuide}
            />
          )}
          {tab === 'guide' && (
            <RunGuideView
              shopState={session.shopState}
              dataset={dataset}
              ctx={ctx}
              activeHero={activeHero}
              isDesktop={isDesktop}
              ocrResult={ocrResult}
              ocrScanning={ocrScanning}
              ocrStatus={ocrStatus}
              onScanScreen={handleDesktopScreenScan}
              onScanImageFile={(file) => void handleScanImageSource(file)}
              onClearOcr={() => setOcrResult(null)}
              onOpenHudMode={() => setHudMode(true)}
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
        {!isDesktop && (
          <section className="mt-10 border-t border-white/10 pt-5">
            <h2 className="mb-2 text-lg font-bold text-[#ffe29a]">Midway of Madness guides</h2>
            <GuideLinks />
          </section>
        )}
      </main>

      <footer className="mx-auto mt-14 max-w-6xl border-t border-white/10 px-4 pt-6 text-xs text-[#a99eb5] sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <strong className="text-[#e6dff0]">Midway Oracle</strong> is free, ad-free, and open source. Daily sync scheduled via GitHub Actions using{' '}
            <a
              href={`https://github.com/SteamDatabase/GameTracking-Dota2/tree/${dataset.meta.valveCommitSha}`}
              target="_blank"
              rel="noreferrer"
              className="text-[#e2b154] underline decoration-[#e2b154]/40"
            >
              SteamDatabase/GameTracking-Dota2
            </a>{' '}
            and{' '}
            <a
              href="https://www.opendota.com/explorer"
              target="_blank"
              rel="noreferrer"
              className="text-[#2dd4bf] underline decoration-[#2dd4bf]/40"
            >
              OpenDota Explorer
            </a>
            .
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={FEEDBACK_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#d6cde0] hover:text-[#ffe29a]"
            >
              <MessageSquarePlus className="h-3.5 w-3.5 text-[#e2b154]" />
              <span>Feedback</span>
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#d6cde0] hover:text-[#fff6e5]"
            >
              <Github className="h-3.5 w-3.5" />
              <span>GitHub</span>
              <ExternalLink className="h-3 w-3 opacity-70" />
            </a>
          </div>
        </div>
      </footer>

      <HelpModal open={helpOpen} dataset={dataset} onClose={() => setHelpOpen(false)} />
      <DesktopModal
        open={desktopModalOpen}
        isDesktop={isDesktop}
        gsiStatus={gsiStatus}
        gsiLive={gsiLive}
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
