import type { MidwayDataset, ShopItemEntry } from '../types/midway';
import { expandItemRecipe, type RecipePart } from './itemRecipes';

export interface BuildCost {
  cost: number;
  used: string[];
  missing: string[];
  fees: number;
  inferred: boolean;
  requiresScroll: boolean;
  route: 'buy' | 'craft' | 'owned';
}

function better(plan: BuildCost, best: BuildCost): boolean {
  return plan.cost < best.cost || (plan.cost === best.cost && best.route === 'buy' && plan.used.length > 0);
}

// Keep alternatives that leave different parts available for later siblings.
function plans(part: RecipePart, available: string[]): BuildCost[] {
  if (part.status === 'unknown' || part.status === 'cycle') return [];
  const buy: BuildCost = {
    route: 'buy', cost: part.item.cost, used: [], missing: [part.id],
    fees: 0, inferred: false, requiresScroll: part.status === 'recipe',
  };
  const choices = [buy];
  if (available.includes(part.id)) {
    choices.push({ ...buy, route: 'owned', cost: 0, used: [part.id], missing: [], requiresScroll: false });
  }
  if (part.status !== 'crafted') return choices;

  for (const { fee, parts } of part.options) {
    if (!parts.length || fee.kind === 'unknown') continue;
    const fees = fee.kind === 'none' ? 0 : fee.gold;
    let partial: BuildCost[] = [{
      route: 'craft', cost: fees, fees, inferred: fee.kind === 'inferred',
      requiresScroll: part.item.excludeInCraftables, used: [], missing: [],
    }];
    for (const child of parts) {
      for (let i = 0; i < child.quantity; i++) {
        const next = new Map<string, BuildCost>();
        for (const prefix of partial) {
          const remaining = available.slice();
          for (const id of prefix.used) remaining.splice(remaining.indexOf(id), 1);
          for (const plan of plans(child, remaining)) {
            const used = prefix.used.concat(plan.used);
            const key = JSON.stringify(used.slice().sort());
            const cost = prefix.cost + plan.cost;
            const previous = next.get(key);
            if (previous && previous.cost <= cost) continue;
            next.set(key, {
              route: 'craft', cost, used, missing: prefix.missing.concat(plan.missing),
              fees: prefix.fees + plan.fees, inferred: prefix.inferred || plan.inferred,
              requiresScroll: prefix.requiresScroll || plan.requiresScroll,
            });
          }
        }
        partial = [...next.values()];
      }
    }
    choices.push(...partial);
  }
  return choices;
}

export function buildCost(data: MidwayDataset, item: ShopItemEntry, owned: string[]): BuildCost {
  const options = plans(expandItemRecipe(data, item), owned);
  return options.reduce((best, plan) => better(plan, best) ? plan : best);
}
