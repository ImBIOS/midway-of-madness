import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Coins,
  Flame,
  Heart,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { DifficultyLevel, HeroEntry, MidwayDataset, RunContext } from '../types/midway';
import { getLifePrice, getNextRerollCost, getRoundConfig } from '../engine/shopAdvisor';
import { NumericInput } from './NumericInput';

const DIFFICULTIES: Array<{ level: DifficultyLevel; name: string; shortName: string; tag: string }> = [
  { level: 0, name: 'Clown', shortName: 'Clown', tag: 'Asc 0' },
  { level: 1, name: 'Joker', shortName: 'Joker', tag: 'Asc 1 · Eggmund' },
  { level: 2, name: 'Jester', shortName: 'Jester', tag: 'Asc 2 · Eldritch' },
  { level: 3, name: 'Harlequin', shortName: 'Harlequin', tag: 'Asc 3 · Encore' },
  { level: 4, name: 'Puppet King', shortName: 'Puppet King', tag: 'Asc 4 · 2x Elites' },
  { level: 5, name: 'Insanity', shortName: 'Insanity', tag: 'Asc 5+ · Aghanim' },
];

const GOLD_PRESETS = [600, 1500, 3000, 5000, 8000];

interface Props {
  dataset: MidwayDataset;
  ctx: RunContext;
  activeHero: HeroEntry;
  onChange: (patch: Partial<RunContext> | ((prev: RunContext) => RunContext)) => void;
  onResetRun: () => void;
}

export function RunContextBar({ dataset, ctx, activeHero, onChange, onResetRun }: Props) {
  const [heroMenuOpen, setHeroMenuOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const [heroSearch, setHeroSearch] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!heroMenuOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setHeroMenuOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setHeroMenuOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [heroMenuOpen]);

  const roundCfg = getRoundConfig(dataset, ctx.round);
  const lifePrice = getLifePrice(dataset.shopConfig, ctx.difficulty);
  const nextReroll = getNextRerollCost(dataset.shopConfig, roundCfg, ctx.rerollsUsedThisRound);
  const activeDiff = DIFFICULTIES.find((d) => d.level === ctx.difficulty) ?? DIFFICULTIES[2];

  const filteredHeroes = dataset.heroes.filter(
    (h) =>
      h.name.toLowerCase().includes(heroSearch.trim().toLowerCase()) ||
      h.roles.some((r) => r.toLowerCase().includes(heroSearch.trim().toLowerCase()))
  );

  return (
    <section
      aria-label="Live run context"
      className="sticky top-0 z-30 border-b border-[#e2b154]/25 bg-[#0d0a11]/95 backdrop-blur-md"
    >
      <div className="mx-auto max-w-7xl px-4 py-2 sm:px-6">
        <div className="flex items-center justify-between gap-2 md:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <img
              src={activeHero.portraitUrl}
              alt={activeHero.name}
              className="h-8 w-12 shrink-0 rounded object-cover ring-1 ring-[#e2b154]/45"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-xs font-semibold text-[#f3ece1]">{activeHero.name}</span>
                <span className="rounded bg-[#e2b154]/20 px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#e2b154]">
                  {activeHero.tier}
                </span>
              </div>
              <div className="truncate font-mono-num text-[11px] text-[#b3a8bf]">
                {activeDiff.shortName} · R{ctx.round} · {ctx.gold.toLocaleString()}g · {ctx.lives}/{ctx.maxLives} ♥
                {ctx.hasEldritchCurse ? ' · Cursed' : ''}
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-expanded={mobileExpanded}
            aria-controls="run-context-controls"
            onClick={() => setMobileExpanded((v) => !v)}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-[#e2b154]/40 bg-[#1b1524] px-3 py-1.5 text-xs font-semibold text-[#f5ce7a]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{mobileExpanded ? 'Done' : 'Edit Run'}</span>
          </button>
        </div>

        <div
          id="run-context-controls"
          className={`${
            mobileExpanded ? 'mt-2.5 flex border-t border-white/10 pt-2.5' : 'hidden'
          } flex-wrap items-center gap-1.5 md:mt-0 md:flex md:border-t-0 md:pt-0`}
        >
          <div className="relative w-full sm:w-auto" ref={menuRef}>
            <button
              ref={triggerRef}
              type="button"
              aria-expanded={heroMenuOpen}
              aria-haspopup="listbox"
              aria-label={`Active hero ${activeHero.name}. Change hero`}
              onClick={() => setHeroMenuOpen((v) => !v)}
              className="flex min-h-[40px] w-full items-center gap-2 rounded-lg border border-[#e2b154]/35 bg-[#1b1524] px-2 py-1 text-left transition hover:border-[#e2b154]/70 sm:w-auto"
            >
              <img
                src={activeHero.portraitUrl}
                alt=""
                className="h-7 w-11 rounded object-cover ring-1 ring-[#e2b154]/40"
              />
              <div className="min-w-[96px] flex-1">
                <div className="flex items-center gap-1">
                  <span className="max-w-[125px] truncate text-xs font-semibold text-[#f3ece1]">{activeHero.name}</span>
                  <span className="rounded bg-[#e2b154]/20 px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#e2b154]">
                    {activeHero.tier}
                  </span>
                </div>
                <div className="font-mono-num text-[11px] text-[#b3a8bf]">
                  {activeHero.winRate.toFixed(1)}% · {activeHero.attackType} · {activeHero.primaryAttr.toUpperCase()}
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[#e2b154] transition-transform ${heroMenuOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {heroMenuOpen && (
              <div className="absolute left-0 top-full z-50 mt-2 w-full rounded-xl border border-[#e2b154]/35 bg-[#15101c] p-2.5 shadow-2xl sm:w-80">
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#b3a8bf]" />
                  <input
                    type="text"
                    autoFocus
                    aria-label="Search active hero by name or role"
                    value={heroSearch}
                    onChange={(e) => setHeroSearch(e.target.value)}
                    placeholder="Search 31 heroes or role..."
                    className="min-h-[36px] w-full rounded-lg border border-white/15 bg-[#0d0a11] py-1.5 pl-8 pr-3 text-xs text-[#f3ece1] placeholder-[#9f93ab]"
                  />
                </div>
                <div
                  role="listbox"
                  aria-label="Choose active hero"
                  className="max-h-72 space-y-1 overflow-y-auto pr-1"
                >
                  {filteredHeroes.length === 0 ? (
                    <div className="px-2 py-4 text-center text-xs text-[#b3a8bf]">
                      No hero matches &quot;{heroSearch}&quot;.
                    </div>
                  ) : (
                    filteredHeroes.map((h) => {
                      const selected = h.internalName === activeHero.internalName;
                      return (
                        <button
                          key={h.id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            onChange({ heroInternalName: h.internalName });
                            setHeroMenuOpen(false);
                            setHeroSearch('');
                          }}
                          className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition ${
                            selected ? 'bg-[#e2b154]/20 ring-1 ring-[#e2b154]/50' : 'hover:bg-white/5'
                          }`}
                        >
                          <img src={h.portraitUrl} alt="" className="h-6 w-11 rounded object-cover" loading="lazy" />
                          <div className="flex-1 truncate">
                            <div className="text-xs font-medium text-[#f3ece1]">{h.name}</div>
                            <div className="text-[11px] text-[#b3a8bf]">{h.roles.join(' · ')}</div>
                          </div>
                          <div className="text-right font-mono-num">
                            <div className="text-xs font-semibold text-[#e2b154]">{h.tier}</div>
                            <div className="text-[11px] text-[#2dd4bf]">{h.winRate.toFixed(1)}%</div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <label className="flex min-h-[38px] w-full items-center gap-1.5 rounded-lg border border-white/15 bg-[#17121f] px-2.5 py-1 text-xs md:w-auto md:px-2">
            <Flame className="h-3.5 w-3.5 shrink-0 text-[#f59e0b]" />
            <select
              aria-label="Difficulty"
              value={ctx.difficulty}
              onChange={(e) => onChange({ difficulty: Number(e.target.value) as DifficultyLevel })}
              className="min-w-0 flex-1 bg-transparent font-medium text-[#f3ece1] md:max-w-[165px]"
            >
              {DIFFICULTIES.map((d) => (
                <option key={d.level} value={d.level} className="bg-[#15101c] text-[#f3ece1]">
                  {d.name} ({d.tag})
                </option>
              ))}
            </select>
          </label>

          <label className="flex min-h-[38px] w-full items-center gap-1.5 rounded-lg border border-white/15 bg-[#17121f] px-2.5 py-1 text-xs md:w-auto md:px-2">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#2dd4bf]" />
            <select
              aria-label="Current round"
              value={ctx.round}
              onChange={(e) => onChange({ round: Number(e.target.value), rerollsUsedThisRound: 0 })}
              className="min-w-0 flex-1 bg-transparent font-mono-num font-semibold text-[#f3ece1] md:max-w-[205px]"
            >
              {dataset.rounds.map((r) => (
                <option key={r.round} value={r.round} className="bg-[#15101c] text-[#f3ece1]">
                  R{r.round} · {r.name} (Cap {r.shopMaxItemCost >= 1000 ? `${r.shopMaxItemCost / 1000}k` : r.shopMaxItemCost})
                </option>
              ))}
            </select>
          </label>

          <div className="flex min-h-[38px] items-center gap-1 rounded-lg border border-[#e2b154]/30 bg-[#17121f] px-2 py-1 text-xs">
            <Coins className="h-3.5 w-3.5 shrink-0 text-[#e2b154]" />
            <NumericInput
              ariaLabel="Current gold"
              min={0}
              max={50000}
              step={100}
              value={ctx.gold}
              onChange={(gold) => onChange({ gold })}
              className="w-16 bg-transparent font-mono-num font-semibold text-[#e2b154]"
            />
            <span className="text-[#b3a8bf]">g</span>
            <div className="ml-1 hidden items-center gap-1 2xl:flex">
              {GOLD_PRESETS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => onChange({ gold: amt })}
                  className={`min-h-[28px] rounded px-2 py-0.5 font-mono-num text-[11px] transition ${
                    ctx.gold === amt
                      ? 'bg-[#e2b154]/25 text-[#ffe29a]'
                      : 'bg-white/5 text-[#b3a8bf] hover:bg-white/10 hover:text-[#f3ece1]'
                  }`}
                >
                  {amt >= 1000 ? `${amt / 1000}k` : amt}
                </button>
              ))}
            </div>
          </div>

          <div className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#17121f] px-2 py-1 text-xs">
            <Heart className="h-3.5 w-3.5 text-[#f43f5e]" />
            <button
              type="button"
              aria-label="Decrease remaining lives"
              onClick={() => onChange((prev) => ({ ...prev, lives: Math.max(0, prev.lives - 1) }))}
              className="flex h-8 w-8 items-center justify-center rounded-md bg-white/10 font-mono-num text-sm text-[#f3ece1] hover:bg-white/20"
            >
              -
            </button>
            <span className="min-w-[28px] text-center font-mono-num font-semibold text-[#f3ece1]">
              {ctx.lives}/{ctx.maxLives}
            </span>
            <button
              type="button"
              aria-label="Increase remaining lives"
              onClick={() => onChange((prev) => ({ ...prev, lives: Math.min(prev.maxLives, prev.lives + 1) }))}
              className="flex h-8 w-8 items-center justify-center rounded-md bg-white/10 font-mono-num text-sm text-[#f3ece1] hover:bg-white/20"
            >
              +
            </button>
          </div>

          <button
            type="button"
            aria-pressed={ctx.hasEldritchCurse}
            onClick={() => onChange((prev) => ({ ...prev, hasEldritchCurse: !prev.hasEldritchCurse }))}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              ctx.hasEldritchCurse
                ? 'border-[#f43f5e]/60 bg-[#f43f5e]/15 text-[#fda4af]'
                : 'border-white/15 bg-[#17121f] text-[#b3a8bf] hover:text-[#f3ece1]'
            }`}
            title="Toggle if you hold an Eldritch cursed augment (Jester+)"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>{ctx.hasEldritchCurse ? 'Cursed' : 'Clean'}</span>
          </button>

          <button
            type="button"
            onClick={onResetRun}
            aria-label="Reset run context to defaults"
            title="Reset run state (Round 1, 800g, 2/3 lives)"
            className="flex min-h-[38px] items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-xs text-[#b3a8bf] transition hover:border-white/25 hover:text-[#f3ece1]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="md:hidden lg:inline">Reset</span>
          </button>

          <div className="ml-auto hidden items-center gap-2.5 font-mono-num text-[11px] text-[#b3a8bf] 2xl:flex">
            <span>
              Cap <strong className="text-[#f3ece1]">{roundCfg.shopMaxItemCost.toLocaleString()}g</strong>
            </span>
            <span>
              Roll <strong className="text-[#e2b154]">{nextReroll}g</strong>
            </span>
            <span>
              Life <strong className="text-[#fda4af]">{lifePrice}g</strong>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
