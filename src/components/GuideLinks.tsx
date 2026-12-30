import type { HeroEntry } from '../types/midway';

export const guideSections = {
  heroes: 'Hero builds & win rates',
  items: 'Item recipes',
  antiques: 'Antiques',
  npcs: 'NPC offers',
  shop: 'Shop & rounds',
};

export type GuideSection = keyof typeof guideSections;

export function heroPath(hero: Pick<HeroEntry, 'name'>) {
  const slug = hero.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `heroes/${slug}/`;
}

export function GuideLinks({ base = './', current }: { base?: string; current?: GuideSection }) {
  return (
    <nav aria-label="Midway of Madness guides" className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
      {Object.entries(guideSections).map(([section, label]) => (
        <a
          key={section}
          href={`${base}${section}/`}
          aria-current={current === section ? 'page' : undefined}
          className="inline-flex min-h-9 items-center font-semibold text-[#ebdff4] underline decoration-[#e2b154]/45 underline-offset-4 hover:text-[#ffe29a] aria-[current]:text-[#ffe29a]"
        >
          {label}
        </a>
      ))}
    </nav>
  );
}
