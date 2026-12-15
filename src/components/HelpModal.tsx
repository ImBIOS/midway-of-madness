import { useEffect, useRef } from 'react';
import { BookOpen, Keyboard, Scale, Sparkles, X } from 'lucide-react';
import type { MidwayDataset } from '../types/midway';

interface Props {
  open: boolean;
  dataset: MidwayDataset;
  onClose: () => void;
}

export function HelpModal({ open, dataset, onClose }: Props) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);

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

  const cfg = dataset.shopConfig;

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
        aria-labelledby="help-modal-title"
        className="carnival-panel-gold animate-panel-enter max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-5 sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-mono-num text-xs uppercase tracking-[0.18em] text-[#e2b154]">
              Midway Oracle Guide &amp; Formulas
            </p>
            <h2 id="help-modal-title" className="mt-1 text-xl font-bold text-[#fff6e5] sm:text-2xl">
              How to use this advisor mid-run
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-[#d6cde0] hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5 text-sm text-[#d6cde0]">
          <section className="rounded-xl border border-white/10 bg-[#110d17] p-4">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#f3ece1]">
              <Sparkles className="h-4 w-4 text-[#e2b154]" />
              10-second run workflow
            </h3>
            <ol className="mt-2.5 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-[#c7bdd0]">
              <li>
                In <strong>Pick Hero</strong> (<kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num">1</kbd>
                ), click the 1 to 3 heroes your teammates locked, then click <strong>Pick &amp; Open Play Guide</strong>.
              </li>
              <li>
                Stay on <strong>Play Guide</strong> (<kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num">2</kbd>
                ) during your match. Tap <strong>Next Round</strong> after each room to see your round-by-round actions,
                best Antique bait trick, core items, Souvenirs, Augments, and active Event NPCs.
              </li>
              <li>
                Need exact reroll or pin math on a tricky shop? Press{' '}
                <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num">3</kbd> for <strong>Shop Calc</strong>{' '}
                or <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num">4</kbd> for all 16{' '}
                <strong>NPC Offers</strong>.
              </li>
            </ol>
          </section>

          <section className="rounded-xl border border-white/10 bg-[#110d17] p-4">
            <h3 className="flex items-center gap-2 text-base font-bold text-[#f3ece1]">
              <Scale className="h-4 w-4 text-[#2dd4bf]" />
              Exact Valve shop mechanics used in calculations
            </h3>
            <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-[#c7bdd0]">
              <li>
                <strong className="text-[#f3ece1]">Component bait ({cfg.upgradeWeightMultiplier}x):</strong> Owning one
                component boosts its upgrade roll weight by {cfg.upgradeWeightMultiplier}x (and{' '}
                {(1 + (cfg.upgradeWeightMultiplier - 1) * cfg.antiqueUpgradeEffectiveness).toFixed(2)}x on Antiques via{' '}
                {cfg.antiqueUpgradeEffectiveness} effectiveness). Source key:{' '}
                <code className="text-[#e2b154]">m_flShopUpgradeItemWeightMultiplier</code>.
              </li>
              <li>
                <strong className="text-[#fda4af]">Skip-affordable trap ({cfg.skippedAffordableWeightMultiplier}x):</strong>{' '}
                Leaving an item you can afford unbought and unpinned drops its future weight by 95%. Source key:{' '}
                <code className="text-[#e2b154]">m_flSkippedAffordableItemsWeightMultiplier</code>.
              </li>
              <li>
                <strong className="text-[#e2b154]">
                  Unaffordable shift ({cfg.notAffordableWeightMultiplier}x vs {cfg.notAffordableRerollWeightMultiplier}x):
                </strong>{' '}
                Initial shop rolls suppress items above your gold to {cfg.notAffordableWeightMultiplier}x; rerolls raise
                that 5x to {cfg.notAffordableRerollWeightMultiplier}x so you can spot and pin big upgrades.
              </li>
              <li>
                <strong className="text-[#5eead4]">
                  Shop-recipe Antiques ({cfg.excludedCraftableRecipeWeightMultiplier}x):
                </strong>{' '}
                Antiques flagged <code className="text-[#e2b154]">ExcludeInCraftables</code> cannot auto-craft from
                inventory; holding all components boosts their shop recipe by {cfg.excludedCraftableRecipeWeightMultiplier}x.
              </li>
              <li>
                <strong className="text-[#f3ece1]">Reroll escalation:</strong> Each reroll in a stage adds{' '}
                <code className="text-[#e2b154]">+{cfg.rerollEscalatingCost}n + {cfg.rerollQuadraticCost}n²</code> gold
                above the round base cost.
              </li>
            </ul>
          </section>

          <section className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-[#110d17] p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#f3ece1]">
                <Keyboard className="h-4 w-4 text-[#e2b154]" />
                Keyboard shortcuts
              </h3>
              <dl className="mt-2 space-y-1.5 text-xs">
                {[
                  ['1-5', 'Switch primary tabs'],
                  ['?', 'Open or close this guide'],
                  ['Esc', 'Close modals and hero picker'],
                  ['← / →', 'Move focus across tab bar'],
                ].map(([key, desc]) => (
                  <div key={key} className="flex items-center justify-between gap-2">
                    <dt>
                      <kbd className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono-num text-[11px] text-[#fff6e5]">
                        {key}
                      </kbd>
                    </dt>
                    <dd className="text-[#b3a8bf]">{desc}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#110d17] p-4">
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#f3ece1]">
                <BookOpen className="h-4 w-4 text-[#2dd4bf]" />
                Data sources
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#b3a8bf]">
                Hero win rates, duo synergy lifts, and 4-hero squads update daily from{' '}
                <strong>OpenDota Explorer</strong> ({dataset.meta.totalRuns.toLocaleString()} public runs). Shop
                weights, item pools, antiques, souvenirs, augments, and NPC offers parse directly from{' '}
                <strong>Valve Dark Carnival game files</strong> (<code className="text-[#e2b154]">SteamDatabase/GameTracking-Dota2</code>). Event NPC
                take/skip verdicts pair Valve offer values with community meta heuristics because OpenDota does not
                record per-NPC choices.
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
