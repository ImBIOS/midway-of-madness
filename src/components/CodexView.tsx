import { BookOpen, Hammer, Sparkles } from 'lucide-react';
import type { HeroEntry, MidwayDataset } from '../types/midway';
import { ItemsAntiquesView } from './ItemsAntiquesView';
import { SouvenirsAugmentsView } from './SouvenirsAugmentsView';

export type CodexSection = 'items' | 'souvenirs' | 'augments' | 'perks' | 'patches';

interface Props {
  dataset: MidwayDataset;
  activeHero: HeroEntry;
  trackedTargets: string[];
  section: CodexSection;
  onChangeSection: (next: CodexSection) => void;
  onTrackAndOpenShop: (itemId: string) => void;
}

export function CodexView({
  dataset,
  activeHero,
  trackedTargets,
  section,
  onChangeSection,
  onTrackAndOpenShop,
}: Props) {
  const isItems = section === 'items';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#120e18]/90 px-4 py-3">
        <div className="flex items-center gap-2 text-xs text-[#b3a8bf]">
          <BookOpen className="h-4 w-4 text-[#e2b154]" />
          <span>Full Reference Codex for</span>
          <strong className="text-[#f3ece1]">{activeHero.name}</strong>
        </div>

        <div className="inline-flex flex-wrap rounded-lg border border-white/15 bg-[#17121f] p-0.5 text-xs">
          <button
            type="button"
            aria-pressed={isItems}
            onClick={() => onChangeSection('items')}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 py-1 font-medium transition ${
              isItems ? 'bg-[#e2b154]/25 text-[#fff6e5]' : 'text-[#b3a8bf] hover:text-[#f3ece1]'
            }`}
          >
            <Hammer className="h-3.5 w-3.5" />
            <span>Antiques &amp; Items</span>
          </button>
          <button
            type="button"
            aria-pressed={!isItems}
            onClick={() => onChangeSection(isItems ? 'souvenirs' : section)}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-3 py-1 font-medium transition ${
              !isItems ? 'bg-[#2dd4bf]/20 text-[#99f6e4]' : 'text-[#b3a8bf] hover:text-[#f3ece1]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Souvenirs, Augments &amp; Cogs</span>
          </button>
        </div>
      </div>

      {isItems ? (
        <ItemsAntiquesView
          dataset={dataset}
          activeHero={activeHero}
          trackedTargets={trackedTargets}
          onTrackAndOpenShop={onTrackAndOpenShop}
        />
      ) : (
        <SouvenirsAugmentsView
          dataset={dataset}
          activeHero={activeHero}
          subtab={section}
          onChangeSubtab={onChangeSection}
        />
      )}
    </div>
  );
}
