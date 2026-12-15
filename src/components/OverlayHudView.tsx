import { useMemo, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Coins,
  Eye,
  GripHorizontal,
  Loader2,
  Lock,
  Maximize2,
  Radio,
  ScanSearch,
  Settings2,
  Sparkles,
  Unlock,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import type { HeroEntry, MidwayDataset, RunContext } from '../types/midway';
import type { ParsedGsiState } from '../engine/gsiParser';
import type { OcrScanResult } from '../engine/ocrMatcher';
import { buildHeroGameplan } from '../engine/runGuide';

interface Props {
  dataset: MidwayDataset;
  ctx: RunContext;
  activeHero: HeroEntry;
  isDesktop: boolean;
  gsiState: ParsedGsiState | null;
  ocrResult: OcrScanResult | null;
  ocrScanning: boolean;
  ocrStatus: string;
  clickThrough: boolean;
  opacityPct: number;
  onChangeOpacity: (pct: number) => void;
  onToggleClickThrough: () => void;
  onScanScreen: () => void;
  onScanImageFile: (file: File) => void;
  onRunDemoGsi: () => void;
  onRunDemoOcr: () => void;
  onClearOcr: () => void;
  onOpenDesktopSetup: () => void;
  onExitHud: () => void;
  onUpdateContext: (patch: Partial<RunContext> | ((prev: RunContext) => RunContext)) => void;
}

export function OverlayHudView({
  dataset,
  ctx,
  activeHero,
  isDesktop,
  gsiState,
  ocrResult,
  ocrScanning,
  ocrStatus,
  clickThrough,
  opacityPct,
  onChangeOpacity,
  onToggleClickThrough,
  onScanScreen,
  onScanImageFile,
  onRunDemoGsi,
  onRunDemoOcr,
  onClearOcr,
  onOpenDesktopSetup,
  onExitHud,
  onUpdateContext,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const plan = useMemo(() => buildHeroGameplan(dataset, ctx, activeHero), [dataset, ctx, activeHero]);

  const setRound = (nextRound: number) => {
    const clamped = Math.min(14, Math.max(0, nextRound));
    onUpdateContext((prev) => ({ ...prev, round: clamped, rerollsUsedThisRound: 0 }));
  };

  return (
    <div
      className="mx-auto w-full max-w-[410px] select-none"
      style={{ opacity: Math.max(0.45, Math.min(1, opacityPct / 100)) }}
    >
      <div className="carnival-panel-gold overflow-hidden rounded-2xl border border-[#e2b154]/50 shadow-2xl">
        <div
          data-tauri-drag-region
          className="flex cursor-move items-center justify-between gap-2 border-b border-white/10 bg-[#120d18]/95 px-3 py-2"
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#fff6e5]" data-tauri-drag-region>
            <GripHorizontal className="h-3.5 w-3.5 text-[#b3a8bf]" />
            <Sparkles className="h-3.5 w-3.5 text-[#e2b154]" />
            <span>Midway HUD</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenDesktopSetup}
              className={`inline-flex min-h-[28px] items-center gap-1 rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-semibold transition ${
                gsiState?.connected
                  ? 'border-[#2dd4bf]/50 bg-[#2dd4bf]/15 text-[#7cf3e2]'
                  : 'border-white/15 bg-white/5 text-[#b3a8bf] hover:text-[#fff6e5]'
              }`}
              title="Valve Game State Integration status and setup"
            >
              <Radio className={`h-3 w-3 ${gsiState?.connected ? 'animate-pulse text-[#2dd4bf]' : ''}`} />
              <span>{gsiState?.connected ? 'GSI LIVE' : 'GSI'}</span>
            </button>

            {isDesktop && (
              <button
                type="button"
                onClick={onToggleClickThrough}
                aria-label="Toggle click-through overlay lock"
                title="Toggle click-through lock (F10)"
                className={`inline-flex min-h-[28px] items-center gap-1 rounded-md border px-2 py-0.5 font-mono-num text-[11px] transition ${
                  clickThrough
                    ? 'border-[#f43f5e]/55 bg-[#f43f5e]/20 text-[#fda4af]'
                    : 'border-white/15 bg-white/5 text-[#d6cde0] hover:bg-white/10'
                }`}
              >
                {clickThrough ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                <span>F10</span>
              </button>
            )}

            <button
              type="button"
              onClick={onExitHud}
              aria-label="Expand to full Midway Oracle view"
              title="Expand to full view"
              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] font-medium text-[#d6cde0] hover:bg-white/10"
            >
              <Maximize2 className="h-3 w-3" />
              <span>Full</span>
            </button>
          </div>
        </div>

        <div className="space-y-3 p-3">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#100c15] p-2.5">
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
                onClick={() => setRound(ctx.round - 1)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-[#e6dff0] hover:bg-white/15 disabled:opacity-35"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Next round"
                disabled={ctx.round >= 14}
                onClick={() => setRound(ctx.round + 1)}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#e2b154] px-2.5 text-[11px] font-bold text-[#120d17] hover:bg-[#efc36b] disabled:opacity-35"
              >
                <span>R{Math.min(14, ctx.round + 1)}</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={ocrScanning}
              onClick={isDesktop ? onScanScreen : () => fileInputRef.current?.click()}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-[#2dd4bf] px-3 py-1.5 text-xs font-bold text-[#0c1415] transition hover:bg-[#5eead4] disabled:opacity-60"
            >
              {ocrScanning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : isDesktop ? (
                <Camera className="h-3.5 w-3.5" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>{ocrScanning ? 'Scanning...' : isDesktop ? 'Scan Screen (F9)' : 'Scan Screenshot'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenDesktopSetup}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#e2b154]/45 bg-[#e2b154]/12 px-3 py-1.5 text-xs font-semibold text-[#ffe29a] transition hover:bg-[#e2b154]/20"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>{isDesktop ? 'GSI & Hotkeys' : 'Get Desktop App'}</span>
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
              <span>Tip: Press Ctrl+V to paste any Dota 2 screenshot</span>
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
              <span>{ocrStatus || 'Running offline OCR on Dota 2 HUD...'}</span>
            </div>
          )}

          {ocrResult && (
            <div className="rounded-xl border border-[#2dd4bf]/50 bg-[#101c1f]/95 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#7cf3e2]">
                  <ScanSearch className="h-4 w-4 shrink-0 text-[#2dd4bf]" />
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
              <p className="mt-1.5 text-xs leading-relaxed text-[#f3ece1]">{ocrResult.recommendation}</p>

              {ocrResult.matchedSouvenirs.length > 0 && (
                <ul className="mt-2 space-y-1 text-[11px]">
                  {ocrResult.matchedSouvenirs.map((s) => (
                    <li
                      key={s.souvenir.id}
                      className={`flex items-center justify-between rounded-md px-2 py-1 ${
                        s.rank === 1 ? 'bg-[#2dd4bf]/20 font-semibold text-[#fff6e5]' : 'bg-white/5 text-[#b3a8bf]'
                      }`}
                    >
                      <span>
                        #{s.rank} {s.souvenir.name}
                      </span>
                      <span className="font-mono-num text-[#7cf3e2]">{s.poolTag}</span>
                    </li>
                  ))}
                </ul>
              )}

              {ocrResult.matchedAugments.length > 0 && (
                <ul className="mt-2 space-y-1 text-[11px]">
                  {ocrResult.matchedAugments.map((a) => (
                    <li
                      key={a.augment.id}
                      className={`rounded-md px-2 py-1 ${
                        a.rank === 1 ? 'bg-[#e2b154]/20 font-semibold text-[#fff6e5]' : 'bg-white/5 text-[#b3a8bf]'
                      }`}
                    >
                      #{a.rank} {a.title}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <div className="font-mono-num text-[11px] font-semibold uppercase tracking-wider text-[#e2b154]">
              Round {ctx.round}: Do This Now
            </div>
            {plan.stepsNow.slice(0, 3).map((step, i) => (
              <div key={step.id} className="rounded-xl border border-white/10 bg-[#120e18]/90 px-3 py-2 text-xs">
                <div className="font-semibold text-[#fff6e5]">
                  {i + 1}. {step.title}
                </div>
                <p className="mt-0.5 text-[11px] leading-snug text-[#b3a8bf]">{step.detail}</p>
              </div>
            ))}
          </div>

          {plan.primaryAntique && (
            <div className="rounded-xl border border-[#e2b154]/30 bg-[#16111e] px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#ffe29a]">Chase: {plan.primaryAntique.item.name}</span>
                <span className="font-mono-num text-[11px] text-[#2dd4bf]">
                  {plan.primaryAntique.normalChancePct}% → {plan.primaryAntique.baitChancePct}%
                </span>
              </div>
              {plan.primaryAntique.baitComponent && (
                <div className="mt-0.5 text-[11px] text-[#d6cde0]">
                  Hold 1 bait: <strong>{plan.primaryAntique.baitComponent.name}</strong> (
                  {plan.primaryAntique.baitComponent.cost}g) · Rd {plan.primaryAntique.unlockRound}+
                </div>
              )}
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-[#110d17] px-3 py-2 text-[11px]">
            <div className="mb-1 font-mono-num uppercase tracking-wider text-[#b3a8bf]">
              Round {ctx.round} Event NPCs
            </div>
            {plan.activeNpcs.take.length + plan.activeNpcs.takeGold.length + plan.activeNpcs.skip.length === 0 ? (
              <div className="text-[#9f93ab]">No Event NPC spawns this round.</div>
            ) : (
              <div className="space-y-1">
                {plan.activeNpcs.take.length > 0 && (
                  <div className="flex items-start gap-1.5 text-[#7cf3e2]">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      <strong>Take:</strong> {plan.activeNpcs.take.map((n) => n.npc.name).join(', ')}
                    </span>
                  </div>
                )}
                {plan.activeNpcs.takeGold.length > 0 && (
                  <div className="flex items-start gap-1.5 text-[#ffe29a]">
                    <Coins className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      <strong>Gold:</strong> {plan.activeNpcs.takeGold.map((n) => n.npc.name).join(', ')}
                    </span>
                  </div>
                )}
                {plan.activeNpcs.skip.length > 0 && (
                  <div className="flex items-start gap-1.5 text-[#fda4af]">
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      <strong>Skip:</strong> {plan.activeNpcs.skip.map((n) => n.npc.name).join(', ')}
                    </span>
                  </div>
                )}
              </div>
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
