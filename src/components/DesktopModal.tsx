import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Keyboard,
  Monitor,
  Radio,
  ScanSearch,
  ShieldCheck,
  X,
} from 'lucide-react';
import { generateValveGsiConfig } from '../engine/gsiParser';
import type { DesktopGsiStatus } from '../bridge/desktopBridge';

interface Props {
  open: boolean;
  isDesktop: boolean;
  gsiStatus: DesktopGsiStatus | null;
  gsiConnected: boolean;
  onClose: () => void;
  onInstallDesktopGsi: () => Promise<void>;
  onOpenHudMode: () => void;
  onRunDemoGsi: () => void;
}

const RELEASES_URL = 'https://github.com/ImBIOS/midway-of-madness/releases/latest';

export function DesktopModal({
  open,
  isDesktop,
  gsiStatus,
  gsiConnected,
  onClose,
  onInstallDesktopGsi,
  onOpenHudMode,
  onRunDemoGsi,
}: Props) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const [copiedFlag, setCopiedFlag] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      prevFocus?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  const copyLaunchOption = async () => {
    try {
      await navigator.clipboard.writeText('-gamestateintegration');
      setCopiedFlag(true);
      window.setTimeout(() => setCopiedFlag(false), 2000);
    } catch {
      return;
    }
  };

  const downloadGsiCfg = () => {
    const content = generateValveGsiConfig(41905);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gamestate_integration_midway_oracle.cfg';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleInstallGsi = async () => {
    setInstalling(true);
    try {
      await onInstallDesktopGsi();
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="desktop-modal-title"
        className="carnival-panel-gold animate-panel-enter max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono-num text-xs uppercase tracking-[0.18em] text-[#2dd4bf]">
              In-Game Desktop Overlay · Valve GSI · Local Screen OCR
            </p>
            <h2 id="desktop-modal-title" className="mt-1 text-xl font-bold text-[#fff6e5] sm:text-2xl">
              Midway Oracle Desktop Overlay
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close overlay setup"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-[#d6cde0] hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-4 text-xs text-[#d6cde0]">
          {!isDesktop && (
            <section className="rounded-xl border border-[#e2b154]/40 bg-[#140f1d] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#fff6e5]">
                    <Monitor className="h-4 w-4 text-[#e2b154]" />
                    Download Native Desktop Overlay (Windows, Linux, macOS)
                  </h3>
                  <p className="mt-1 text-xs text-[#b3a8bf]">
                    Always-on-top transparent HUD with automatic Valve GSI sync (Hero, Gold, Owned Components) and
                    1-key F9 local Screen OCR for Shop, Event NPCs, and Augment popups.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={RELEASES_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#e2b154] px-3.5 py-2 text-xs font-bold text-[#120d17] hover:bg-[#efc36b]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download v1.0.0</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenHudMode();
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#2dd4bf]/45 bg-[#2dd4bf]/15 px-3 py-2 text-xs font-semibold text-[#7cf3e2] hover:bg-[#2dd4bf]/25"
                  >
                    <span>Open Web / Steam Overlay HUD</span>
                  </button>
                </div>
              </div>
            </section>
          )}

          <section className="rounded-xl border border-white/10 bg-[#110d17] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#f3ece1]">
                <Radio className="h-4 w-4 text-[#2dd4bf]" />
                1. Valve Game State Integration (Auto Hero, Gold &amp; Inventory)
              </h3>
              <span
                className={`rounded-full px-2 py-0.5 font-mono-num text-[11px] font-semibold ${
                  gsiConnected ? 'bg-[#2dd4bf]/20 text-[#7cf3e2]' : 'bg-white/10 text-[#b3a8bf]'
                }`}
              >
                {gsiConnected ? 'CONNECTED' : gsiStatus?.running ? `LISTENING :${gsiStatus.port}` : 'PORT 41905'}
              </span>
            </div>

            <ol className="mt-2.5 list-decimal space-y-2 pl-5 leading-relaxed text-[#cfc6da]">
              <li>
                In Steam, right-click <strong>Dota 2</strong> → <strong>Properties</strong> →{' '}
                <strong>Launch Options</strong> and add{' '}
                <code className="rounded bg-white/10 px-1.5 py-0.5 text-[#e2b154]">-gamestateintegration</code>.
                <button
                  type="button"
                  onClick={copyLaunchOption}
                  className="ml-2 inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] text-[#f3ece1] hover:bg-white/15"
                >
                  {copiedFlag ? <CheckCircle2 className="h-3 w-3 text-[#2dd4bf]" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedFlag ? 'Copied' : 'Copy'}</span>
                </button>
              </li>
              <li>
                Install <code className="text-[#2dd4bf]">gamestate_integration_midway_oracle.cfg</code> into{' '}
                <code className="text-[#b3a8bf]">dota 2 beta/game/dota/cfg/gamestate_integration/</code>:
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {isDesktop ? (
                    <button
                      type="button"
                      disabled={installing}
                      onClick={handleInstallGsi}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#2dd4bf] px-3 py-1 text-xs font-bold text-[#0c1415] hover:bg-[#5eead4] disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{installing ? 'Installing...' : '1-Click Auto-Install GSI Config'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={downloadGsiCfg}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#2dd4bf]/45 bg-[#2dd4bf]/12 px-3 py-1 text-xs font-semibold text-[#7cf3e2] hover:bg-[#2dd4bf]/20"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download .cfg File</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onRunDemoGsi}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1 text-xs text-[#d6cde0] hover:bg-white/10"
                  >
                    <span>Test Sample GSI Packet</span>
                  </button>
                </div>
              </li>
            </ol>
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-[#110d17] p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#f3ece1]">
                <Keyboard className="h-4 w-4 text-[#e2b154]" />
                Desktop Hotkeys
              </h3>
              <dl className="mt-2 space-y-1.5">
                {[
                  ['F8', 'Show or hide overlay window'],
                  ['F9', 'Scan Dota 2 screen (local OCR)'],
                  ['F10', 'Toggle click-through mouse lock'],
                  ['Ctrl+V', 'Paste screenshot in Web HUD'],
                ].map(([k, d]) => (
                  <div key={k} className="flex items-center justify-between gap-2">
                    <dt>
                      <kbd className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono-num text-[11px] text-[#fff6e5]">
                        {k}
                      </kbd>
                    </dt>
                    <dd className="text-[#b3a8bf]">{d}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="rounded-xl border border-[#2dd4bf]/30 bg-[#10181b] p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#7cf3e2]">
                <ShieldCheck className="h-4 w-4 text-[#2dd4bf]" />
                100% VAC-Safe &amp; Offline
              </h3>
              <ul className="mt-2 space-y-1.5 leading-relaxed text-[#cfc6da]">
                <li className="flex items-start gap-1.5">
                  <ScanSearch className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2dd4bf]" />
                  <span>Reads only official Valve GSI JSON and local screen pixels (offline WASM OCR).</span>
                </li>
                <li>• Zero memory reading, zero DLL injection, zero game file modification.</li>
                <li>• 100% open source — inspect every Rust &amp; TypeScript line on GitHub.</li>
              </ul>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
