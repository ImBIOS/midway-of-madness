import { memo, useMemo, type ReactNode } from 'react';
import type { MidwayDataset, ShopItemEntry } from '../types/midway';
import { expandItemRecipe, getItemDisplayName, type RecipeFee, type RecipeOption, type RecipePart } from '../engine/itemRecipes';

interface Props {
  dataset: MidwayDataset;
  item: ShopItemEntry;
  compact?: boolean;
}

const STATUS_NOTE: Record<RecipePart['status'], string | null> = {
  crafted: null,
  base: 'base',
  disabled: 'recipe disabled in game data',
  recipe: 'recipe scroll',
  'unlisted-upgrade': 'recipe not in game data',
  cycle: 'loops back, stopped here',
  unknown: 'not in game data',
};

function FeeChip({ fee }: { fee: RecipeFee }) {
  if (fee.kind === 'none') return null;
  if (fee.kind === 'explicit') {
    return (
      <span className="inline-block rounded border border-[#e2b154]/30 bg-[#e2b154]/10 px-1.5 py-0.5 font-mono-num text-[#e2b154]">
        {fee.gold > 0 ? `+ Recipe ${fee.gold.toLocaleString()}g` : 'No recipe fee'}
      </span>
    );
  }
  return (
    <span
      className="inline-block rounded border border-dashed border-white/20 px-1.5 py-0.5 text-[#b3a8bf]"
      title={
        fee.kind === 'inferred'
          ? 'The source lists no recipe fee. This is the item price minus the price of its parts.'
          : 'The source lists no recipe fee, and the known prices do not explain one.'
      }
    >
      {fee.kind === 'inferred' ? `+ ${fee.gold.toLocaleString()}g inferred price gap` : 'Recipe fee unknown'}
    </span>
  );
}

function PartLabel({ part }: { part: RecipePart }) {
  const item = part.status === 'unknown' ? null : part.item;
  const note = STATUS_NOTE[part.status];
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1 rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[#f3ece1]">
      {item?.imgUrl && (
        <img src={item.imgUrl} alt="" width="20" height="14" loading="lazy" className="h-3.5 w-5 shrink-0 rounded-sm object-cover" />
      )}
      <span className="min-w-0 [overflow-wrap:anywhere]">
        {part.quantity > 1 && <span className="font-mono-num font-semibold text-[#e2b154]">{part.quantity}× </span>}
        {part.name}
        {item && (
          <span className="font-mono-num text-[#b3a8bf]">
            {' '}
            {item.cost.toLocaleString()}g{part.quantity > 1 && ' each'}
          </span>
        )}
        {note && <span className={part.status === 'base' ? 'text-[#9f93ab]' : 'text-[#fda4af]'}> · {note}</span>}
      </span>
    </span>
  );
}

function RecipeOptions({ options, compact }: { options: RecipeOption[]; compact: boolean }) {
  return options.map((option, idx) => (
    <span
      key={idx}
      className={`block min-w-0 ${idx > 0 ? 'mt-1.5 border-t border-dashed border-[#e2b154]/25 pt-1.5' : ''}`}
    >
      {options.length > 1 && (
        <span className="mb-1 block font-semibold text-[#e2b154]">
          {idx > 0 && 'OR '}Recipe {idx + 1} of {options.length}
        </span>
      )}
      <span className={`flex min-w-0 flex-wrap items-center ${compact ? 'gap-1' : 'gap-1.5'}`}>
        {option.parts.map((part) =>
          part.status === 'crafted' ? (
            <span key={part.id} className="block w-full min-w-0">
              <PartLabel part={part} />
              <span
                className={`block min-w-0 border-l border-[#e2b154]/30 ${compact ? 'ml-1 mt-1 pl-1.5' : 'ml-2 mt-1.5 pl-2.5'}`}
              >
                <RecipeOptions options={part.options} compact={compact} />
              </span>
            </span>
          ) : (
            <PartLabel key={part.id} part={part} />
          )
        )}
        <FeeChip fee={option.fee} />
        {option.partsTotal !== undefined && (
          <span className="block w-full text-[#e6c680]">
            Parts and fee total {option.partsTotal.toLocaleString()}g. The listed item price differs.
          </span>
        )}
      </span>
    </span>
  ));
}

/**
 * Renders only `span` and `img`, so it is valid inside a button.
 */
export const ItemRecipeTree = memo(function ItemRecipeTree({ dataset, item, compact = false }: Props) {
  const root = useMemo(() => expandItemRecipe(dataset, item), [dataset, item]);
  return (
    <span className="block min-w-0 max-w-full whitespace-normal text-left text-[11px] font-normal normal-case leading-snug tracking-normal">
      {root.status === 'disabled' ? (
        <span className="text-[#e6c680]">Valve marks this recipe as disabled. No active components.</span>
      ) : root.status === 'crafted' ? (
        <RecipeOptions options={root.options} compact={compact} />
      ) : (
        <span className="text-[#b3a8bf]">
          {root.status === 'base'
            ? 'Base item. It has no components.'
            : root.status === 'recipe'
              ? 'Recipe scroll. It has no components.'
              : 'The game data lists no recipe for this item.'}
        </span>
      )}
    </span>
  );
});

export function ItemSummary({
  dataset,
  item,
  children,
}: {
  dataset: MidwayDataset;
  item: ShopItemEntry;
  children?: ReactNode;
}) {
  return (
    <span className="block w-full min-w-0 text-left">
      <span className="flex min-w-0 items-center gap-1.5 text-xs">
        {item.imgUrl && <img src={item.imgUrl} alt="" width="24" height="16" loading="lazy" className="h-4 w-6 shrink-0 rounded-sm object-cover" />}
        <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{getItemDisplayName(item)}</span>
        <span className="ml-auto flex shrink-0 items-center gap-1 font-mono-num text-[11px] text-[#b3a8bf]">
          {item.eventOnly ? 'Event item' : `${item.cost.toLocaleString()}g`}{children}
        </span>
      </span>
      <span className="mt-1 block min-w-0">
        <ItemRecipeTree dataset={dataset} item={item} compact />
      </span>
    </span>
  );
}
