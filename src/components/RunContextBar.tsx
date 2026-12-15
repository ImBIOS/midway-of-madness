import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Coins, Flame, Heart, Search, ShieldAlert, Sparkles } from 'lucide-react';
import type { DifficultyLevel, HeroEntry, MidwayDataset, RunContext } from '../types/midway';
import { getLifePrice, getNextRerollCost, getRoundConfig } from '../engine/shopAdvisor';

const DIFFICULTIES: Array<{ level: DifficultyLevel; name: string; tag: string }> = [
  { level: 0, name: 'Clown', tag: 'Asc 0' },
  { level: 1, name: 'Joker', tag: 'Asc 1 · Eggmund' },
  { level: 2, name: 'Jester', tag: 'Asc 2 · Eldritch' },
  { level: 3, name: 'Harlequin', tag: 'Asc 3 · Encore' },
  { level: 4, name: 'Puppet King', tag: 'Asc 4 · 2x Elites' },
  { level: 5, name: 'Insanity', tag: 'Asc 5+ · Aghanim' },
];

const GOLD_PRESETS = [600, 1500, 3000, 5000, 8000];

interface Props {
  dataset: MidwayDataset;
  ctx: RunContext;
  activeHero: HeroEntry;
  onChange: (patch: Partial<RunContext>) => void;
}

export function RunContextBar({ dataset, ctx, activeHero, onChange }: Props) {
  const [heroMenuOpen, setHeroMenuOpen] = useState(false);
  const [heroSearch, setHeroSearch] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setHeroMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const roundCfg = getRoundConfig(dataset, ctx.round);
  const lifePrice = getLifePrice(dataset.shopConfig, ctx.difficulty);
  const nextReroll = getNextRerollCost(dataset.shopConfig, roundCfg, ctx.rerollsUsedThisRound);

  const filteredHeroes = dataset.heroes.filter(
    (h) =>
      h.name.toLowerCase().includes(heroSearch.trim().toLowerCase()) ||
      h.roles.some((r) => r.toLowerCase().includes(heroSearch.trim().toLowerCase()))
  );

  return (
    <section
      aria-label="Live run context"
      className="sticky top-0 z-30 border-b border-[#e2b154]/20 bg-[#0d0a11]/95 backdrop-blur-md"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-2 sm:px-6">
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setHeroMenuOpen((v) => !v)}
            className="flex items-center gap-2 rounded-lg border border-[#e2b154]/35 bg-[#1b1524] px-2 py-1 text-left transition hover:border-[#e2b154]/70"
          >
            <img
              src={activeHero.portraitUrl}
              alt={activeHero.name}
              className="h-7 w-12 rounded object-cover ring-1 ring-[#e2b154]/40"
            />
            <div className="min-w-[100px]">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-[#f3ece1]">{activeHero.name}</span>
                <span className="rounded bg-[#e2b154]/20 px-1 font-mono-num text-[10px] font-semibold text-[#e2b154]">
                  {activeHero.tier}
                </span>
              </div>
              <div className="font-mono-num text-[10px] text-[#a69bb0]">
                {activeHero.winRate.toFixed(1)}% · {activeHero.attackType} · {activeHero.primaryAttr.toUpperCase()}
              </div>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-[#e2b154]" />
          </button>

          {heroMenuOpen && (
            <div className="absolute left-0 top-full z-50 mt-2 w-80 rounded-xl border border-[#e2b154]/30 bg-[#15101c] p-2.5 shadow-2xl">
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#a69bb0]" />
                <input
                  type="text"
                  autoFocus
                  value={heroSearch}
                  onChange={(e) => setHeroSearch(e.target.value)}
                  placeholder="Search 31 heroes or role..."
                  className="w-full rounded-lg border border-white/10 bg-[#0d0a11] py-1.5 pl-8 pr-3 text-xs text-[#f3ece1] placeholder-[#7a6f85] focus:border-[#e2b154]/60 focus:outline-none"
                />
              </div>
              <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
                {filteredHeroes.map((h) => {
                  const selected = h.internalName === activeHero.internalName;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => {
                        onChange({ heroInternalName: h.internalName });
                        setHeroMenuOpen(false);
                        setHeroSearch('');
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition ${
                        selected ? 'bg-[#e2b154]/20 ring-1 ring-[#e2b154]/50' : 'hover:bg-white/5'
                      }`}
                    >
                      <img src={h.portraitUrl} alt={h.name} className="h-6 w-11 rounded object-cover" loading="lazy" />
                      <div className="flex-1 truncate">
                        <div className="text-xs font-medium text-[#f3ece1]">{h.name}</div>
                        <div className="text-[10px] text-[#a69bb0]">{h.roles.join(' · ')}</div>
                      </div>
                      <div className="text-right font-mono-num">
                        <div className="text-xs font-semibold text-[#e2b154]">{h.tier}</div>
                        <div className="text-[10px] text-[#2dd4bf]">{h.winRate.toFixed(1)}%</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <label className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#17121f] px-2 py-1.5 text-xs">
          <Flame className="h-3.5 w-3.5 text-[#f59e0b]" />
          <select
            aria-label="Difficulty"
            value={ctx.difficulty}
            onChange={(e) => onChange({ difficulty: Number(e.target.value) as DifficultyLevel })}
            className="bg-transparent font-medium text-[#f3ece1] focus:outline-none"
          >
            {DIFFICULTIES.map((d) => (
              <option key={d.level} value={d.level} className="bg-[#15101c] text-[#f3ece1]">
                {d.name} ({d.tag})
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#17121f] px-2 py-1.5 text-xs">
          <Sparkles className="h-3.5 w-3.5 text-[#2dd4bf]" />
          <select
            aria-label="Current round"
            value={ctx.round}
            onChange={(e) => onChange({ round: Number(e.target.value), rerollsUsedThisRound: 0 })}
            className="bg-transparent font-mono-num font-semibold text-[#f3ece1] focus:outline-none"
          >
            {dataset.rounds.slice(1, 14).map((r) => (
              <option key={r.round} value={r.round} className="bg-[#15101c] text-[#f3ece1]">
                R{r.round} · Act {r.act} (Cap {r.shopMaxItemCost >= 1000 ? `${r.shopMaxItemCost / 1000}k` : r.shopMaxItemCost})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-[#e2b154]/25 bg-[#17121f] px-2 py-1 text-xs">
          <Coins className="h-3.5 w-3.5 text-[#e2b154]" />
          <input
            type="number"
            aria-label="Current gold"
            min={0}
            max={50000}
            step={100}
            value={ctx.gold}
            onChange={(e) => onChange({ gold: Math.max(0, Number(e.target.value) || 0) })}
            className="w-14 bg-transparent font-mono-num font-semibold text-[#e2b154] focus:outline-none"
          />
          <span className="text-[#a69bb0]">g</span>
          <div className="ml-0.5 hidden items-center gap-1 xl:flex">
            {GOLD_PRESETS.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => onChange({ gold: amt })}
                className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] transition ${
                  ctx.gold === amt
                    ? 'bg-[#e2b154]/25 text-[#e2b154]'
                    : 'bg-white/5 text-[#a69bb0] hover:bg-white/10 hover:text-[#f3ece1]'
                }`}
              >
                {amt >= 1000 ? `${amt / 1000}k` : amt}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#17121f] px-2 py-1 text-xs">
          <Heart className="h-3.5 w-3.5 text-[#f43f5e]" />
          <button
            type="button"
            aria-label="Decrease lives"
            onClick={() => onChange({ lives: Math.max(0, ctx.lives - 1) })}
            className="h-5 w-5 rounded bg-white/5 font-mono-num text-[#f3ece1] hover:bg-white/15"
          >
            -
          </button>
          <span className="font-mono-num font-semibold text-[#f3ece1]">
            {ctx.lives}/{ctx.maxLives}
          </span>
          <button
            type="button"
            aria-label="Increase lives"
            onClick={() => onChange({ lives: Math.min(ctx.maxLives, ctx.lives + 1) })}
            className="h-5 w-5 rounded bg-white/5 font-mono-num text-[#f3ece1] hover:bg-white/15"
          >
            +
          </button>
        </div>

        <button
          type="button"
          onClick={() => onChange({ hasEldritchCurse: !ctx.hasEldritchCurse })}
          className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
            ctx.hasEldritchCurse
              ? 'border-[#f43f5e]/60 bg-[#f43f5e]/15 text-[#fda4af]'
              : 'border-white/10 bg-[#17121f] text-[#a69bb0] hover:text-[#f3ece1]'
          }`}
          title="Toggle if you hold an Eldritch cursed augment (Jester+)"
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          <span>{ctx.hasEldritchCurse ? 'Cursed' : 'Clean'}</span>
        </button>

        <div className="ml-auto hidden items-center gap-2.5 font-mono-num text-[11px] text-[#a69bb0] 2xl:flex">
          <span>
            Cap <strong className="text-[#f3ece1]">{roundCfg.shopMaxItemCost.toLocaleString()}g</strong>
          </span>
          <span>
            Roll <strong className="text-[#e2b154]">{nextReroll}g</strong>
          </span>
          <span>
            Life <strong className="text-[#f43f5e]">{lifePrice}g</strong>
          </span>
        </div>
      </div>
    </section>
  );
}
