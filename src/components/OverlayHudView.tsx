import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  GripHorizontal,
  Loader2,
  Lock,
  Maximize2,
  Minus,
  Radio,
  ScanSearch,
  Settings2,
  Sparkles,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import type { HeroEntry, MidwayDataset, RunContext } from '../types/midway';
import type { ParsedGsiState } from '../engine/gsiParser';
import type { OcrScanResult } from '../engine/ocrMatcher';
import type { DesktopGsiStatus } from '../bridge/desktopBridge';
import type { EvaluatedNpc } from '../engine/npcAdvisor';
import { buildHeroGameplan } from '../engine/runGuide';

interface Props {
  dataset: MidwayDataset;
  ctx: RunContext;
  activeHero: HeroEntry;
  isDesktop: boolean;
  gsiState: ParsedGsiState | null;
  gsiStatus: DesktopGsiStatus | null;
  gsiLive: boolean;
  gsiIsDemo: boolean;
  canLockClickThrough: boolean;
  ocrResult: OcrScanResult | null;
  ocrScanning: boolean;
  ocrStatus: string;
  clickThrough: boolean;
  opacityPct: number;
  onChangeOpacity: (pct: number) => void;
  onToggleClickThrough: () => void;
  onScanScreen: () => void;
  onScanImageFile: (file: File) => void;
  onInstallDesktopGsi: () => Promise<void>;
  onRunDemoGsi: () => void;
  onRunDemoOcr: () => void;
  onClearOcr: () => void;
  onOpenDesktopSetup: () => void;
  onExitHud: () => void;
  onMinimizeWindow: () => void;
  onCloseWindow: () => void;
  onUpdateContext: (patch: Partial<RunContext> | ((prev: RunContext) => RunContext)) => void;
}

function getNpcShortAction(e: EvaluatedNpc): string {
  if (e.verdict === 'SKIP' || e.recommendedOfferId === 'skip') {
    return 'SKIP ALL OFFERS';
  }
  const best = e.offers.find((o) => o.id === e.recommendedOfferId);
  return best ? `Click "${best.label}"` : e.headline;
}

export function OverlayHudView({
  dataset,
  ctx,
  activeHero,
  isDesktop,
  gsiState,
  gsiStatus,
  gsiLive,
  gsiIsDemo,
  canLockClickThrough,
  ocrResult,
  ocrScanning,
  ocrStatus,
  clickThrough,
  opacityPct,
  onChangeOpacity,
  onToggleClickThrough,
  onScanScreen,
  onScanImageFile,
  onInstallDesktopGsi,
  onRunDemoGsi,
  onRunDemoOcr,
  onClearOcr,
  onOpenDesktopSetup,
  onExitHud,
  onMinimizeWindow,
  onCloseWindow,
  onUpdateContext,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedNpcId, setSelectedNpcId] = useState<string | null>(null);
  const [showMoreSteps, setShowMoreSteps] = useState(false);
  const [copiedFlag, setCopiedFlag] = useState(false);
  const [installingGsi, setInstallingGsi] = useState(false);

  const plan = useMemo(() => buildHeroGameplan(dataset, ctx, activeHero), [dataset, ctx, activeHero]);

  const stepRound = (delta: number) => {
    setSelectedNpcId(null);
    onUpdateContext((prev) => ({
      ...prev,
      round: Math.min(14, Math.max(0, prev.round + delta)),
      rerollsUsedThisRound: 0,
    }));
  };

  const allActiveNpcs = useMemo(
    () => [
      ...plan.activeNpcs.take,
      ...plan.activeNpcs.takeGold,
      ...plan.activeNpcs.situational,
      ...plan.activeNpcs.skip,
    ],
    [plan.activeNpcs]
  );

  const selectedNpc = useMemo(
    () => allActiveNpcs.find((n) => n.npc.id === selectedNpcId) ?? null,
    [allActiveNpcs, selectedNpcId]
  );

  const copyFlag = async () => {
    try {
      await navigator.clipboard.writeText('-gamestateintegration');
      setCopiedFlag(true);
      window.setTimeout(() => setCopiedFlag(false), 1800);
    } catch {
      return;
    }
  };

  const handleQuickInstall = async () => {
    setInstallingGsi(true);
    try {
      await onInstallDesktopGsi();
    } finally {
      setInstallingGsi(false);
    }
  };

  const showQuickGsiBanner = isDesktop && gsiStatus !== null && !gsiStatus.configInstalled && !gsiLive;

  return (
    <div
      className="mx-auto w-full max-w-[410px] select-none"
      style={{ opacity: Math.max(0.45, Math.min(1, opacityPct / 100)) }}
    >
      <div className="carnival-panel-gold overflow-hidden rounded-2xl border border-[#e2b154]/50 shadow-2xl">
        <div
          data-tauri-drag-region
          className="flex cursor-move items-center justify-between gap-1.5 border-b border-white/10 bg-[#120d18]/95 px-2.5 py-2"
        >
          <div
            data-tauri-drag-region
            className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-[#fff6e5]"
          >
            <GripHorizontal className="pointer-events-none h-3.5 w-3.5 shrink-0 text-[#b3a8bf]" />
            <Sparkles className="pointer-events-none h-3.5 w-3.5 shrink-0 text-[#e2b154]" />
            <span className="pointer-events-none truncate">Midway HUD</span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onOpenDesktopSetup}
              className={`inline-flex min-h-[28px] items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono-num text-[11px] font-semibold transition ${
                gsiLive
                  ? 'border-[#2dd4bf]/50 bg-[#2dd4bf]/15 text-[#7cf3e2]'
                  : gsiIsDemo && gsiState?.connected
                    ? 'border-[#e2b154]/45 bg-[#e2b154]/15 text-[#ffe29a]'
                    : 'border-white/15 bg-white/5 text-[#b3a8bf] hover:text-[#fff6e5]'
              }`}
              title="Valve Game State Integration status and setup"
            >
              <Radio className={`h-3 w-3 ${gsiLive ? 'animate-pulse text-[#2dd4bf]' : ''}`} />
              <span>{gsiLive ? 'GSI LIVE' : gsiIsDemo && gsiState?.connected ? 'DEMO' : 'GSI'}</span>
            </button>

            {isDesktop && (
              <button
                type="button"
                disabled={!clickThrough && !canLockClickThrough}
                onClick={onToggleClickThrough}
                aria-label="Toggle click-through overlay lock"
                title={
                  canLockClickThrough
                    ? 'Toggle click-through lock (Alt+F10 or System Tray to unlock)'
                    : 'Unavailable on this session'
                }
                className={`inline-flex min-h-[28px] items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono-num text-[11px] transition disabled:opacity-40 ${
                  clickThrough
                    ? 'border-[#f43f5e]/55 bg-[#f43f5e]/20 text-[#fda4af]'
                    : 'border-white/15 bg-white/5 text-[#d6cde0] hover:bg-white/10'
                }`}
              >
                {clickThrough ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                <span>Lock</span>
              </button>
            )}

            <button
              type="button"
              onClick={onExitHud}
              aria-label="Expand to full Midway Oracle view"
              title="Open full view"
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 text-[11px] font-medium text-[#d6cde0] hover:bg-white/10"
            >
              <Maximize2 className="h-3 w-3" />
              <span>Full</span>
            </button>

            {isDesktop && (
              <>
                <button
                  type="button"
                  onClick={onMinimizeWindow}
                  aria-label="Minimize overlay window"
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/5 text-[#d6cde0] hover:bg-white/15"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onCloseWindow}
                  aria-label="Close overlay window"
                  className="flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-white/5 text-[#d6cde0] hover:border-[#f43f5e]/50 hover:bg-[#f43f5e]/20 hover:text-[#fda4af]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="space-y-2.5 p-3">
          {showQuickGsiBanner && (
            <div className="rounded-xl border border-[#e2b154]/40 bg-[#191322] p-2.5 text-[11px]">
              <div className="font-semibold text-[#ffe29a]">Auto-sync Hero &amp; Gold (2 clicks):</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={installingGsi}
                  onClick={handleQuickInstall}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#2dd4bf] px-2.5 py-1 font-bold text-[#0c1415] hover:bg-[#5eead4] disabled:opacity-60"
                >
                  <CheckCircle2 className="h-3 w-3" />
                  <span>{installingGsi ? 'Installing...' : '1. Install GSI'}</span>
                </button>
                <button
                  type="button"
                  onClick={copyFlag}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1 font-medium text-[#f3ece1] hover:bg-white/15"
                >
                  <Copy className="h-3 w-3" />
                  <span>{copiedFlag ? 'Copied!' : '2. Copy Launch Flag'}</span>
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#100c15] p-2">
            <div className="flex min-w-0 items-center gap-2">
              <img
                src={activeHero.portraitUrl}
                alt={activeHero.name}
                className="h-9 w-14 shrink-0 rounded-lg object-cover ring-1 ring-[#e2b154]/50"
              />
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-[#fff6e5]">{activeHero.name}</div>
                <div className="font-mono-num text-[11px] text-[#b3a8bf]">
                  R{ctx.round} · {ctx.gold.toLocaleString()}g · {ctx.lives}/{ctx.maxLives} ♥
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-label="Previous round"
                disabled={ctx.round <= 0}
                onClick={() => stepRound(-1)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-[#e6dff0] hover:bg-white/15 disabled:opacity-35"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Next round"
                disabled={ctx.round >= 14}
                onClick={() => stepRound(1)}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#e2b154] px-2.5 text-[11px] font-bold text-[#120d17] hover:bg-[#efc36b] disabled:opacity-35"
              >
                <span>R{Math.min(14, ctx.round + 1)}</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={ocrScanning}
              onClick={isDesktop ? onScanScreen : () => fileInputRef.current?.click()}
              className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#2dd4bf] px-3 py-2 text-xs font-bold text-[#0c1415] transition hover:bg-[#5eead4] disabled:opacity-60"
            >
              {ocrScanning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isDesktop ? (
                <Camera className="h-4 w-4" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              <span>
                {ocrScanning
                  ? 'Reading screen...'
                  : isDesktop
                    ? 'Scan Dota Screen (Alt+F9)'
                    : 'Scan or Paste Screenshot'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenDesktopSetup}
              aria-label="Open Overlay & GSI Setup"
              title="GSI & Hotkey Setup"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#e2b154]/45 bg-[#e2b154]/12 text-[#ffe29a] transition hover:bg-[#e2b154]/22"
            >
              <Settings2 className="h-4 w-4" />
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              aria-label="Upload Dota 2 screenshot for OCR scan"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onScanImageFile(f);
                e.target.value = '';
              }}
            />
          </div>

          {!isDesktop && !ocrResult && !ocrScanning && (
            <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-[#b3a8bf]">
              <span>Tip: Press Ctrl+V to paste screenshot</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onRunDemoOcr}
                  className="font-semibold text-[#2dd4bf] hover:underline"
                >
                  Demo OCR
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={onRunDemoGsi}
                  className="font-semibold text-[#e2b154] hover:underline"
                >
                  Demo GSI
                </button>
              </div>
            </div>
          )}

          {ocrScanning && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-[#2dd4bf]/40 bg-[#2dd4bf]/10 px-3 py-2 text-xs text-[#99f6e4]"
            >
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              <span>{ocrStatus || 'Running local offline OCR on Dota 2 HUD...'}</span>
            </div>
          )}

          {ocrResult && (
            <div className="rounded-xl border border-[#2dd4bf]/55 bg-[#0f1d20]/95 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#7cf3e2]">
                  {ocrResult.matchedNpc?.npc.imgUrl ? (
                    <img
                      src={ocrResult.matchedNpc.npc.imgUrl}
                      alt={ocrResult.matchedNpc.npc.name}
                      className="h-7 w-10 shrink-0 rounded object-cover ring-1 ring-[#2dd4bf]/50"
                    />
                  ) : (
                    <ScanSearch className="h-4 w-4 shrink-0 text-[#2dd4bf]" />
                  )}
                  <span>{ocrResult.headline}</span>
                </div>
                <button
                  type="button"
                  aria-label="Dismiss OCR scan result"
                  onClick={onClearOcr}
                  className="rounded p-0.5 text-[#b3a8bf] hover:bg-white/10 hover:text-[#fff6e5]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-1.5 text-xs font-medium leading-relaxed text-[#fff6e5]">
                {ocrResult.recommendation}
              </p>

              {ocrResult.matchedItems.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {ocrResult.matchedItems.map((item) => (
                    <span
                      key={item.id}
                      className={`inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 font-mono-num text-[11px] ${
                        item.isAntique
                          ? 'border-[#e2b154]/60 bg-[#e2b154]/20 font-semibold text-[#ffe29a]'
                          : 'border-white/15 bg-white/5 text-[#e6dff0]'
                      }`}
                    >
                      {item.imgUrl && (
                        <img src={item.imgUrl} alt="" className="h-4 w-6 rounded-sm object-cover" />
                      )}
                      <span>{item.name}</span>
                      <span className="text-[#b3a8bf]">{item.cost}g</span>
                    </span>
                  ))}
                </div>
              )}

              {ocrResult.matchedSouvenirs.length > 0 && (
                <ul className="mt-2 space-y-1 text-[11px]">
                  {ocrResult.matchedSouvenirs.map((s) => (
                    <li
                      key={s.souvenir.id}
                      className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 ${
                        s.rank === 1 ? 'bg-[#2dd4bf]/20 font-semibold text-[#fff6e5]' : 'bg-white/5 text-[#b3a8bf]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {s.souvenir.imgUrl && (
                          <img src={s.souvenir.imgUrl} alt="" className="h-5 w-5 shrink-0 rounded object-cover" />
                        )}
                        <span className="truncate">
                          #{s.rank} {s.souvenir.name}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono-num text-[#7cf3e2]">{s.poolTag}</span>
                    </li>
                  ))}
                </ul>
              )}

              {ocrResult.matchedAugments.length > 0 && (
                <ul className="mt-2 space-y-1 text-[11px]">
                  {ocrResult.matchedAugments.map((a) => (
                    <li
                      key={a.augment.id}
                      className={`flex items-center gap-1.5 rounded-md px-2 py-1 ${
                        a.rank === 1 ? 'bg-[#e2b154]/20 font-semibold text-[#fff6e5]' : 'bg-white/5 text-[#b3a8bf]'
                      }`}
                    >
                      {a.augment.imgUrl && (
                        <img src={a.augment.imgUrl} alt="" className="h-5 w-5 shrink-0 rounded object-cover" />
                      )}
                      <span className="truncate">
                        #{a.rank} {a.title}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {plan.stepsNow[0] && (
            <div className="rounded-xl border border-[#e2b154]/35 bg-[#140f1d] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-num text-[11px] font-bold uppercase tracking-wider text-[#e2b154]">
                  Round {ctx.round}: Do This Now
                </span>
                {plan.stepsNow.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setShowMoreSteps((v) => !v)}
                    className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#b3a8bf] hover:text-[#fff6e5]"
                  >
                    <span>{showMoreSteps ? 'Less' : `+${Math.min(2, plan.stepsNow.length - 1)} tips`}</span>
                    {showMoreSteps ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  </button>
                )}
              </div>
              <div className="mt-1.5 flex items-start gap-2.5">
                {plan.stepsNow[0].imgUrl && (
                  <img
                    src={plan.stepsNow[0].imgUrl}
                    alt=""
                    className="h-8 w-11 shrink-0 rounded-md object-cover ring-1 ring-[#e2b154]/45"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[#fff6e5]">{plan.stepsNow[0].title}</div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#cfc6da]">{plan.stepsNow[0].detail}</p>
                </div>
              </div>

              {showMoreSteps && (
                <div className="mt-2 space-y-1.5 border-t border-white/10 pt-2">
                  {plan.stepsNow.slice(1, 3).map((step, i) => (
                    <div key={step.id} className="text-[11px]">
                      <div className="font-semibold text-[#f3ece1]">
                        {i + 2}. {step.title}
                      </div>
                      <p className="text-[#b3a8bf]">{step.detail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {plan.primaryAntique && (
            <div className="rounded-xl border border-white/10 bg-[#16111e] px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 font-semibold text-[#ffe29a]">
                  {plan.primaryAntique.item.imgUrl && (
                    <img
                      src={plan.primaryAntique.item.imgUrl}
                      alt={plan.primaryAntique.item.name}
                      className="h-6 w-8 shrink-0 rounded object-cover ring-1 ring-[#e2b154]/50"
                    />
                  )}
                  <span className="truncate">Chase: {plan.primaryAntique.item.name}</span>
                </span>
                <span className="shrink-0 font-mono-num text-[11px] font-bold text-[#2dd4bf]">
                  {plan.primaryAntique.normalChancePct}% → {plan.primaryAntique.baitChancePct}%
                </span>
              </div>
              {plan.primaryAntique.baitComponent && (
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#d6cde0]">
                  {plan.primaryAntique.baitComponent.imgUrl && (
                    <img
                      src={plan.primaryAntique.baitComponent.imgUrl}
                      alt={plan.primaryAntique.baitComponent.name}
                      className="h-4 w-6 shrink-0 rounded-sm object-cover ring-1 ring-[#2dd4bf]/45"
                    />
                  )}
                  <span>
                    Buy bait: <strong>{plan.primaryAntique.baitComponent.name}</strong> (
                    {plan.primaryAntique.baitComponent.cost}g) · Rd {plan.primaryAntique.unlockRound}+
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-[#110d17] p-2.5 text-[11px]">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-mono-num uppercase tracking-wider text-[#b3a8bf]">
                Tap NPC You Meet (Rd {ctx.round})
              </span>
              {selectedNpc && (
                <button
                  type="button"
                  onClick={() => setSelectedNpcId(null)}
                  className="text-[11px] text-[#b3a8bf] hover:text-[#fff6e5]"
                >
                  Clear
                </button>
              )}
            </div>

            {allActiveNpcs.length === 0 ? (
              <div className="text-[#9f93ab]">No Event NPC spawns this round.</div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1">
                  {allActiveNpcs.map((e) => {
                    const active = selectedNpcId === e.npc.id;
                    const colorCls =
                      e.verdict === 'TAKE'
                        ? active
                          ? 'border-[#2dd4bf] bg-[#2dd4bf]/25 text-[#fff6e5]'
                          : 'border-[#2dd4bf]/35 bg-[#2dd4bf]/10 text-[#7cf3e2] hover:bg-[#2dd4bf]/20'
                        : e.verdict === 'SKIP'
                          ? active
                            ? 'border-[#f43f5e] bg-[#f43f5e]/25 text-[#fff6e5]'
                            : 'border-[#f43f5e]/35 bg-[#f43f5e]/10 text-[#fda4af] hover:bg-[#f43f5e]/20'
                          : active
                            ? 'border-[#e2b154] bg-[#e2b154]/25 text-[#fff6e5]'
                            : 'border-[#e2b154]/35 bg-[#e2b154]/10 text-[#ffe29a] hover:bg-[#e2b154]/20';
                    return (
                      <button
                        key={e.npc.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedNpcId(active ? null : e.npc.id)}
                        className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-1 font-medium transition ${colorCls}`}
                      >
                        {e.npc.imgUrl && (
                          <img src={e.npc.imgUrl} alt="" className="h-4 w-5 shrink-0 rounded-sm object-cover" />
                        )}
                        <span>{e.npc.name}</span>
                      </button>
                    );
                  })}
                </div>

                {selectedNpc && (
                  <div
                    className={`mt-2 flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs ${
                      selectedNpc.verdict === 'SKIP'
                        ? 'border-[#f43f5e]/50 bg-[#f43f5e]/15 text-[#ffe4e6]'
                        : selectedNpc.verdict === 'TAKE'
                          ? 'border-[#2dd4bf]/50 bg-[#2dd4bf]/15 text-[#e6fffb]'
                          : 'border-[#e2b154]/50 bg-[#e2b154]/15 text-[#fff6e5]'
                    }`}
                  >
                    {selectedNpc.npc.imgUrl && (
                      <img
                        src={selectedNpc.npc.imgUrl}
                        alt={selectedNpc.npc.name}
                        className="h-8 w-11 shrink-0 rounded object-cover ring-1 ring-white/25"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-bold">
                        {selectedNpc.npc.name}: {getNpcShortAction(selectedNpc)}
                      </div>
                      <p className="mt-0.5 text-[11px] opacity-90">{selectedNpc.headline}</p>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px] text-[#b3a8bf]">
            <label className="flex flex-1 items-center gap-2">
              <Eye className="h-3.5 w-3.5 shrink-0 text-[#e2b154]" />
              <span>Opacity</span>
              <input
                type="range"
                aria-label="Overlay opacity"
                min={50}
                max={100}
                value={opacityPct}
                onChange={(e) => onChangeOpacity(Number(e.target.value))}
                className="h-1.5 flex-1 accent-[#e2b154]"
              />
              <span className="w-8 text-right font-mono-num">{opacityPct}%</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
