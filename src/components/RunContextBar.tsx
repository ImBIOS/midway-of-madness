import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Coins,
  Flame,
  Heart,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import type { DifficultyLevel, HeroEntry, MidwayDataset, RunContext } from '../types/midway';
import { getLifePrice, getNextRerollCost, getRoundConfig } from '../engine/shopAdvisor';
import { NumericInput } from './NumericInput';

const DIFFICULTIES: Array<{ level: DifficultyLevel; name: string; tag: string }> = [
  { level: 0, name: 'Clown', tag: 'Asc 0' },
  { level: 1, name: 'Joker', tag: 'Asc 1' },
  { level: 2, name: 'Jester', tag: 'Asc 2' },
  { level: 3, name: 'Harlequin', tag: 'Asc 3' },
  { level: 4, name: 'Puppet King', tag: 'Asc 4' },
  { level: 5, name: 'Insanity', tag: 'Asc 5+' },
];

interface Props {
  dataset: MidwayDataset;
  ctx: RunContext;
  activeHero: HeroEntry;
  onChange: (patch: Partial<RunContext> | ((prev: RunContext) => RunContext)) => void;
  onResetRun: () => void;
}

export function RunContextBar({ dataset, ctx, activeHero, onChange, onResetRun }: Props) {
  const [heroMenuOpen, setHeroMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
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

  const stepRound = (delta: number) => {
    onChange((prev) => ({
      ...prev,
      round: Math.min(14, Math.max(0, prev.round + delta)),
      rerollsUsedThisRound: 0,
    }));
  };

  return (
    <section
      aria-label="Live match bar"
      className="sticky top-0 z-30 border-b border-[#e2b154]/25 bg-[#0d0a11]/95 backdrop-blur-md"
    >
      <div className="mx-auto max-w-6xl px-4 py-2 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative" ref={menuRef}>
            <button
              ref={triggerRef}
              type="button"
              aria-expanded={heroMenuOpen}
              aria-haspopup="listbox"
              aria-label={`Active hero ${activeHero.name}. Change hero`}
              onClick={() => setHeroMenuOpen((v) => !v)}
              className="flex min-h-[40px] items-center gap-2 rounded-xl border border-[#e2b154]/35 bg-[#1b1524] px-2.5 py-1 text-left transition hover:border-[#e2b154]/70"
            >
              <img
                src={activeHero.portraitUrl}
                alt=""
                className="h-7 w-11 rounded object-cover ring-1 ring-[#e2b154]/40"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="max-w-[130px] truncate text-xs font-bold text-[#fff6e5]">
                    {activeHero.name}
                  </span>
                  <span className="rounded bg-[#e2b154]/20 px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#e2b154]">
                    {activeHero.tier}
                  </span>
                </div>
              </div>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[#e2b154] transition-transform ${heroMenuOpen ? 'rotate-180' : ''}`}
              />
            </button>

            {heroMenuOpen && (
              <div className="absolute left-0 top-full z-50 mt-2 w-72 rounded-xl border border-[#e2b154]/35 bg-[#15101c] p-2.5 shadow-2xl sm:w-80">
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#b3a8bf]" />
                  <input
                    type="text"
                    autoFocus
                    aria-label="Search active hero by name or role"
                    value={heroSearch}
                    onChange={(e) => setHeroSearch(e.target.value)}
                    placeholder="Switch hero..."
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
                          className={`flex min-h-[38px] w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition ${
                            selected ? 'bg-[#e2b154]/20 ring-1 ring-[#e2b154]/50' : 'hover:bg-white/5'
                          }`}
                        >
                          <img src={h.portraitUrl} alt="" className="h-6 w-11 rounded object-cover" loading="lazy" />
                          <div className="flex-1 truncate text-xs font-medium text-[#f3ece1]">{h.name}</div>
                          <div className="font-mono-num text-xs font-semibold text-[#e2b154]">{h.tier}</div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-h-[40px] items-center gap-1 rounded-xl border border-white/15 bg-[#17121f] px-1.5 py-1 text-xs">
              <button
                type="button"
                aria-label="Previous round"
                disabled={ctx.round <= 0}
                onClick={() => stepRound(-1)}
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/5 text-[#e6dff0] hover:bg-white/15 disabled:opacity-35"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
              <select
                aria-label="Current round"
                value={ctx.round}
                onChange={(e) => onChange({ round: Number(e.target.value), rerollsUsedThisRound: 0 })}
                className="bg-transparent px-1 font-mono-num text-xs font-bold text-[#fff6e5]"
              >
                {dataset.rounds.map((r) => (
                  <option key={r.round} value={r.round} className="bg-[#15101c] text-[#f3ece1]">
                    R{r.round} · {r.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label="Next round"
                disabled={ctx.round >= 14}
                onClick={() => stepRound(1)}
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#e2b154] text-[#120d17] hover:bg-[#efc36b] disabled:opacity-35"
              >
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex min-h-[40px] items-center gap-1 rounded-xl border border-[#e2b154]/30 bg-[#17121f] px-2.5 py-1 text-xs">
              <Coins className="h-3.5 w-3.5 shrink-0 text-[#e2b154]" />
              <NumericInput
                ariaLabel="Current gold"
                min={0}
                max={50000}
                step={100}
                value={ctx.gold}
                onChange={(gold) => onChange({ gold })}
                className="w-16 bg-transparent font-mono-num font-bold text-[#e2b154]"
              />
              <span className="text-[#b3a8bf]">g</span>
            </div>

            <div
              className="hidden min-h-[40px] items-center gap-1 rounded-xl border border-white/15 bg-[#17121f] px-2.5 py-1 sm:flex"
              aria-label="Remaining lives"
            >
              {Array.from({ length: ctx.maxLives }).map((_, idx) => {
                const filled = idx < ctx.lives;
                const nextVal = filled && idx + 1 === ctx.lives ? Math.max(0, ctx.lives - 1) : idx + 1;
                return (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Set lives to ${nextVal} of ${ctx.maxLives}`}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        lives: idx < prev.lives && idx + 1 === prev.lives ? Math.max(0, prev.lives - 1) : idx + 1,
                      }))
                    }
                    className="p-0.5 transition hover:scale-110"
                  >
                    <Heart
                      className={`h-4 w-4 ${
                        filled ? 'fill-[#f43f5e] text-[#f43f5e]' : 'text-white/25 hover:text-white/45'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-label={`Match settings (${activeDiff.name}${ctx.hasEldritchCurse ? ', Cursed' : ''})`}
              aria-expanded={moreOpen}
              aria-controls="match-more-settings"
              onClick={() => setMoreOpen((v) => !v)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium transition ${
                moreOpen || ctx.hasEldritchCurse
                  ? 'border-[#e2b154]/50 bg-[#e2b154]/15 text-[#ffe29a]'
                  : 'border-white/15 bg-white/5 text-[#d6cde0] hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{activeDiff.name}</span>
              {ctx.hasEldritchCurse && <span className="h-2 w-2 rounded-full bg-[#f43f5e]" />}
            </button>
          </div>
        </div>

        {moreOpen && (
          <div
            id="match-more-settings"
            className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-white/10 pt-2.5 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#17121f] px-2.5 py-1">
                <Flame className="h-3.5 w-3.5 text-[#f59e0b]" />
                <span className="text-[#b3a8bf]">Difficulty</span>
                <select
                  aria-label="Difficulty"
                  value={ctx.difficulty}
                  onChange={(e) => onChange({ difficulty: Number(e.target.value) as DifficultyLevel })}
                  className="bg-transparent font-semibold text-[#f3ece1]"
                >
                  {DIFFICULTIES.map((d) => (
                    <option key={d.level} value={d.level} className="bg-[#15101c] text-[#f3ece1]">
                      {d.name} ({d.tag})
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-[#17121f] px-2.5 py-1 sm:hidden">
                <Heart className="h-3.5 w-3.5 fill-[#f43f5e] text-[#f43f5e]" />
                <button
                  type="button"
                  aria-label="Decrease remaining lives"
                  onClick={() => onChange((p) => ({ ...p, lives: Math.max(0, p.lives - 1) }))}
                  className="px-1.5 font-mono-num text-[#f3ece1]"
                >
                  -
                </button>
                <span className="font-mono-num font-bold text-[#fff6e5]">
                  {ctx.lives}/{ctx.maxLives}
                </span>
                <button
                  type="button"
                  aria-label="Increase remaining lives"
                  onClick={() => onChange((p) => ({ ...p, lives: Math.min(p.maxLives, p.lives + 1) }))}
                  className="px-1.5 font-mono-num text-[#f3ece1]"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                aria-pressed={ctx.hasEldritchCurse}
                onClick={() => onChange((prev) => ({ ...prev, hasEldritchCurse: !prev.hasEldritchCurse }))}
                className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                  ctx.hasEldritchCurse
                    ? 'border-[#f43f5e]/60 bg-[#f43f5e]/15 text-[#fda4af]'
                    : 'border-white/15 bg-[#17121f] text-[#b3a8bf] hover:text-[#f3ece1]'
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>{ctx.hasEldritchCurse ? 'Eldritch Cursed' : 'No Curse'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onResetRun();
                  setMoreOpen(false);
                }}
                className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[#b3a8bf] hover:border-white/25 hover:text-[#f3ece1]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>New Run</span>
              </button>
            </div>

            <div className="flex items-center gap-3 font-mono-num text-[11px] text-[#b3a8bf]">
              <span>
                Shop Cap <strong className="text-[#f3ece1]">{roundCfg.shopMaxItemCost.toLocaleString()}g</strong>
              </span>
              <span>
                Reroll <strong className="text-[#e2b154]">{nextReroll}g</strong>
              </span>
              <span>
                Life <strong className="text-[#fda4af]">{lifePrice}g</strong>
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
