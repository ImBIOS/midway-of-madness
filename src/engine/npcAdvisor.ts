import type { EventNpcEntry, HeroEntry, MidwayDataset, RunContext } from '../types/midway';
import { getLifePrice, getRoundConfig } from './shopAdvisor';

export type NpcOverallVerdict = 'TAKE' | 'TAKE_GOLD' | 'SITUATIONAL' | 'SKIP';
export type OfferRating = 'BEST' | 'GOOD' | 'SITUATIONAL' | 'AVOID';

export interface EvaluatedNpcOffer {
  id: string;
  label: string;
  description: string;
  rating: OfferRating;
  evNote: string;
}

export interface EvaluatedNpc {
  npc: EventNpcEntry;
  canSpawnThisRound: boolean;
  unlockedAtDifficulty: boolean;
  verdict: NpcOverallVerdict;
  recommendedOfferId: string;
  headline: string;
  reasoning: string;
  vipGoldForAct: number;
  offers: EvaluatedNpcOffer[];
}

function isSpellHeavy(hero: HeroEntry): boolean {
  return (
    hero.primaryAttr === 'int' ||
    hero.roles.includes('Wave Clear') && !['sniper', 'troll_warlord', 'ursa', 'kez', 'windrunner'].includes(hero.slug)
  );
}

function isAoeDependent(hero: HeroEntry): boolean {
  return ['kunkka', 'shredder', 'lina', 'crystal_maiden', 'dark_seer', 'gyrocopter', 'axe', 'mars', 'dawnbreaker', 'invoker', 'keeper_of_the_light', 'snapfire', 'venomancer', 'techies', 'bex'].includes(
    hero.slug
  );
}

function isTankySurvivor(hero: HeroEntry): boolean {
  return hero.roles.includes('Frontline') || hero.primaryAttr === 'str';
}

export function evaluateNpcForContext(
  dataset: MidwayDataset,
  npc: EventNpcEntry,
  ctx: RunContext
): EvaluatedNpc {
  const hero = dataset.heroes.find((h) => h.internalName === ctx.heroInternalName) ?? dataset.heroes[0];
  const roundCfg = getRoundConfig(dataset, ctx.round);
  const lifePrice = getLifePrice(dataset.shopConfig, ctx.difficulty);
  const vipGoldForAct =
    dataset.shopConfig.eventNpcGoldBase + (roundCfg.act - 1) * dataset.shopConfig.eventNpcGoldIncrement;

  const unlockedAtDifficulty = ctx.difficulty >= npc.minAscensionLevel;
  const canSpawnThisRound = unlockedAtDifficulty && npc.spawnRounds.includes(ctx.round);

  const mkOffer = (id: string, rating: OfferRating, evNote: string): EvaluatedNpcOffer => {
    const raw = npc.offers.find((o) => o.id === id) ?? { id, label: id, description: '' };
    return {
      id: raw.id,
      label: raw.label,
      description: raw.description.replace('250-750', String(vipGoldForAct)),
      rating,
      evNote,
    };
  };

  switch (npc.id) {
    case 'fortuna': {
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: 'TAKE',
        recommendedOfferId: 'reach_chest',
        headline: 'Always click Reach for the Chest (+250g EV over Safe Option)',
        reasoning:
          'Reach for the Chest rolls 100-1,000 gold (expected value ~550g plus jackpot upside) vs a flat 300g Safe Option. Unless you are exactly 100-300g shy of a critical Extra Life before a boss, gambling strictly dominates.',
        vipGoldForAct,
        offers: [
          mkOffer('reach_chest', 'BEST', 'EV ~550g (+83% more gold than Safe Option)'),
          mkOffer('safe_gold', ctx.lives <= 1 && ctx.gold < lifePrice && ctx.gold + 300 >= lifePrice ? 'SITUATIONAL' : 'AVOID', 'Guaranteed 300g (-250g EV loss)'),
        ],
      };
    }

    case 'eggmund': {
      const safeToCarry = ctx.lives >= 2 && (isTankySurvivor(hero) || ctx.difficulty <= 2);
      const verdict: NpcOverallVerdict = !unlockedAtDifficulty
        ? 'SKIP'
        : safeToCarry
          ? 'TAKE'
          : 'SITUATIONAL';
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict,
        recommendedOfferId: safeToCarry ? 'take_egg' : 'decline_egg',
        headline: !unlockedAtDifficulty
          ? 'Only spawns on Joker difficulty and above (Ascension 1+)'
          : safeToCarry
            ? `Take the Egg on ${hero.name} — party-wide gold spike after next boss`
            : `High risk on ${hero.name} (${ctx.lives} lives, Asc ${ctx.difficulty}) — let a tankier teammate carry`,
        reasoning:
          'Fragile Egg suppresses incoming healing and shatters if you die, but returning it after the next boss pays gold to all 4 teammates. Have the lowest-death Frontline or ranged backliner carry it, and cash out rather than risking Double or Nothing on Harlequin+.',
        vipGoldForAct,
        offers: [
          mkOffer('take_egg', safeToCarry ? 'BEST' : 'SITUATIONAL', 'Team-wide gold payoff (4x value) if you survive next boss'),
          mkOffer('turn_in_egg', 'BEST', 'Lock in guaranteed team gold after clearing boss'),
          mkOffer('double_or_nothing', ctx.difficulty <= 1 && ctx.lives >= 3 ? 'SITUATIONAL' : 'AVOID', 'Only worth it on Joker with high survivability or for achievement'),
          mkOffer('decline_egg', safeToCarry ? 'AVOID' : 'GOOD', 'Avoid healing suppression if you are fragile or low on lives'),
        ],
      };
    }

    case 'zappy': {
      const preferSpellAmp = isSpellHeavy(hero) && ctx.difficulty <= 1 && ctx.round <= 5;
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: 'TAKE',
        recommendedOfferId: preferSpellAmp ? 'spell_amp' : 'magic_resistance',
        headline: preferSpellAmp
          ? `Take +8% Spell Amp on ${hero.name} (or +15% Magic Resistance for Cogliacci)`
          : 'Take +15% Magic Resistance — massive EHP against Cogliacci and Act 3 Elites',
        reasoning:
          '15% Magic Resistance is worth far more than a standard augment slot and directly counters Cogliacci and Shock/Freezing/Meteoric boss mechanics. On Joker+, survivability outperforms 8% spell amp or flat gold.',
        vipGoldForAct,
        offers: [
          mkOffer('magic_resistance', preferSpellAmp ? 'GOOD' : 'BEST', '+15% Magic Resist — top defensive scaling vs Cogliacci'),
          mkOffer('spell_amp', preferSpellAmp ? 'BEST' : isSpellHeavy(hero) ? 'GOOD' : 'AVOID', '+8% Spell Amp — solid on pure casters, weaker on right-clickers'),
          mkOffer('take_gold', 'AVOID', `${vipGoldForAct}g is easily beaten by permanent +15% MR`),
        ],
      };
    }

    case 'doozy': {
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: 'TAKE',
        recommendedOfferId: 'augment_amplifier',
        headline: 'Take Augment Amplifier in Rounds 12–13 right before Cogliacci',
        reasoning:
          'Doozy has a 100% spawn rate in Rounds 12–13. Augment Amplifier multiplies your entire endgame stack of Rare/Legendary augments for the Cogliacci fight, beating +1 item charge unless your build hinges on a single charged active.',
        vipGoldForAct,
        offers: [
          mkOffer('augment_amplifier', 'BEST', 'Scales every stacked augment right before final boss'),
          mkOffer('extra_charge', 'SITUATIONAL', 'Niche: only pick if relying heavily on charged active item'),
        ],
      };
    }

    case 'asmodeal': {
      const canEverConsider = ctx.difficulty === 0 && ctx.maxLives >= 4 && ctx.round <= 4;
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: 'SKIP',
        recommendedOfferId: 'skip',
        headline: 'SKIP ALL TRADES — permanently losing a Max Life slot wrecks runs',
        reasoning: `Every Asmodeal offer permanently deletes 1 Max Life slot (worth ${lifePrice}g+ per refill and critical against Cogliacci Encore). Hexed Bargain (-10% shop cost, -15% max mana) takes 6,000–8,000g spent just to break even on one life's gold value while also crippling mana pools. Never trade if any teammate already traded.`,
        vipGoldForAct,
        offers: [
          mkOffer('hexed_bargain', canEverConsider ? 'SITUATIONAL' : 'AVOID', `-10% Shop Cost / -15% Max Mana for 1 permanent Max Life (needs >${lifePrice * 10}g spent to break even)`),
          mkOffer('trade_gold', 'AVOID', `Trading permanent Max Life for flat gold loses long-term EV`),
          mkOffer('unwavering_condition', 'AVOID', 'Severe max-life sacrifice — high wipe risk on Joker+'),
        ],
      };
    }

    case 'keeno': {
      const cdrGood = !isAoeDependent(hero) && ['legion_commander', 'marci', 'oracle', 'dazzle', 'largo', 'ursa', 'troll_warlord'].includes(hero.slug);
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: cdrGood && ctx.round <= 7 ? 'SITUATIONAL' : 'TAKE_GOLD',
        recommendedOfferId: cdrGood && ctx.round <= 7 ? 'cooldown_reduction' : 'take_gold',
        headline:
          cdrGood && ctx.round <= 7
            ? `Take Gold (${vipGoldForAct}g) or +9% CDR on single-target ${hero.name}`
            : `Take the Gold (${vipGoldForAct}g) — Keeno's penalties hurt ${hero.name}`,
        reasoning: `Keeno's augments carry steep drawbacks (-30 AoE ruins wave clear on AoE heroes; -8% CDR hurts almost everyone). Consistent community telemetry favors taking ${vipGoldForAct}g to accelerate core items/Antiques unless ${hero.name} ignores AoE completely.`,
        vipGoldForAct,
        offers: [
          mkOffer('take_gold', cdrGood && ctx.round <= 7 ? 'GOOD' : 'BEST', `Clean +${vipGoldForAct}g with zero downside`),
          mkOffer('cooldown_reduction', cdrGood ? 'SITUATIONAL' : 'AVOID', '+9% CDR / -30 AoE — hurts AoE spells and splash'),
          mkOffer('aoe_bonus', 'AVOID', '+65 AoE / -8% CDR — losing cooldown reduction lowers DPS & survivability'),
        ],
      };
    }

    case 'splashy': {
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: 'TAKE_GOLD',
        recommendedOfferId: 'take_gold',
        headline: `Take the Gold (${vipGoldForAct}g) — random attribute swaps are negative EV`,
        reasoning: `Plunge (+30/-20) and Splash (+10/-5) pick RANDOM attributes. On ${hero.name} (${hero.primaryAttr.toUpperCase()}), there is a 2-in-3 chance of losing Strength (HP/survivability) or your primary stat. Take the guaranteed ${vipGoldForAct}g instead.`,
        vipGoldForAct,
        offers: [
          mkOffer('take_gold', 'BEST', `Guaranteed +${vipGoldForAct}g beats random attribute gamble`),
          mkOffer('splash', 'AVOID', 'Random +10/-5 attribute — 67% chance to miss primary stat'),
          mkOffer('plunge', 'AVOID', 'Random +30/-20 attribute — losing 20 STR = -440 HP'),
        ],
      };
    }

    case 'tubby': {
      const preferGrow = isTankySurvivor(hero) && ctx.difficulty >= 2;
      const preferShrink = hero.attackType === 'Ranged' && ctx.difficulty >= 2 && ctx.round >= 6;
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: preferGrow || preferShrink ? 'SITUATIONAL' : 'TAKE_GOLD',
        recommendedOfferId: preferGrow ? 'grow' : preferShrink ? 'shrink' : 'take_gold',
        headline: preferGrow
          ? `Grow (+25% Max HP / -15 MS) fits Frontline ${hero.name}, or take ${vipGoldForAct}g`
          : preferShrink
            ? `Shrink (+65 MS / -10% HP) helps kiting Cogliacci on ${hero.name}, or take ${vipGoldForAct}g`
            : `Take the Gold (${vipGoldForAct}g) — safe value without stat trade-offs`,
        reasoning: `Grow (+25% Max HP, -15 MS) shines on tanky melee frontliners that buy Force Boots/Blink, while Shrink (+65 MS, -10% Max HP) helps ranged dodgers survive Cogliacci spotlight/wheel phases if you won't get one-shot. Early on, ${vipGoldForAct}g accelerates item timing cleanly.`,
        vipGoldForAct,
        offers: [
          mkOffer('grow', preferGrow ? 'BEST' : isTankySurvivor(hero) ? 'GOOD' : 'AVOID', '+25% Max HP / -15 MS — strong on high-HP tanks with mobility items'),
          mkOffer('shrink', preferShrink ? 'BEST' : hero.attackType === 'Ranged' ? 'GOOD' : 'AVOID', '+65 MS / -10% Max HP — strong for dodging boss mechanics'),
          mkOffer('take_gold', preferGrow || preferShrink ? 'GOOD' : 'BEST', `Risk-free +${vipGoldForAct}g`),
        ],
      };
    }

    case 'bashy': {
      const canGlassCannon = hero.attackType === 'Ranged' && ctx.difficulty <= 1;
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: canGlassCannon ? 'SITUATIONAL' : 'TAKE_GOLD',
        recommendedOfferId: canGlassCannon ? 'glass_cannon' : 'take_gold',
        headline: canGlassCannon
          ? `Glass Cannon (+10% dmg / +10% taken) is playable on ranged ${hero.name} at low difficulty, else take ${vipGoldForAct}g`
          : `Take the Gold (${vipGoldForAct}g) — +10% incoming damage causes boss one-shots`,
        reasoning:
          'On Jester/Harlequin/Puppet King/Insanity, bosses and Eldritch blasts already push lethal thresholds. Taking +10% incoming damage for a minor +10% outgoing multiplier is negative EV compared to gold.',
        vipGoldForAct,
        offers: [
          mkOffer('take_gold', canGlassCannon ? 'GOOD' : 'BEST', `Guaranteed +${vipGoldForAct}g without increasing wipe risk`),
          mkOffer('glass_cannon', canGlassCannon ? 'SITUATIONAL' : 'AVOID', '+10% outgoing / +10% incoming — dangerous on Jester+'),
        ],
      };
    }

    case 'pogo': {
      const needCleanse = ctx.hasEldritchCurse && ctx.difficulty >= 2;
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: 'TAKE',
        recommendedOfferId: needCleanse ? 'cleanse_tool' : 'upgrade_tool',
        headline: needCleanse
          ? 'Take Augment Cleanser to remove your Eldritch curse immediately'
          : 'Take Augment Upgrader (+1 rarity) — save it for a core Rare/Legendary augment',
        reasoning: needCleanse
          ? 'You flagged an active Eldritch curse on Jester+. Cleansing a brutal penalty (like +shop item cost or -max HP) while keeping the enhanced augment is massive value.'
          : 'Augment Upgrader guarantees +1 rarity on your best augment (Rare->Legendary or Legendary->Ancient), vastly outperforming a random low-rarity roll.',
        vipGoldForAct,
        offers: [
          mkOffer('upgrade_tool', needCleanse ? 'GOOD' : 'BEST', 'Deterministic +1 rarity upgrade on your strongest augment'),
          mkOffer('cleanse_tool', needCleanse ? 'BEST' : ctx.difficulty >= 2 ? 'SITUATIONAL' : 'AVOID', 'Cleanses Eldritch curses (only relevant Jester+)'),
          mkOffer('random_affix', 'AVOID', 'High variance — usually rolls Common/Uncommon'),
        ],
      };
    }

    case 'ditto': {
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: 'TAKE',
        recommendedOfferId: 'duplicate',
        headline: 'USE THE 1-AUGMENT ISOLATION TRICK — insert an item with ONLY 1 god-roll augment',
        reasoning:
          'Ditto duplicates ONE RANDOM augment on the chosen item. If you place an item that only has 1 socketed Legendary/Ancient core augment (or extract junk augments first), you force a 100% deterministic clone of your strongest augment!',
        vipGoldForAct,
        offers: [
          mkOffer('duplicate', 'BEST', '100% deterministic if item has exactly 1 socketed augment'),
        ],
      };
    }

    case 'recycleseus': {
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: 'SITUATIONAL',
        recommendedOfferId: 'scrap_item',
        headline: 'Scrap a cheap early item carrying Rare/Legendary augments (NEVER scrap a core slot)',
        reasoning:
          'Recycleseus destroys the item to extract all augments cleanly. Huge value in Rounds 9–13 when replacing an early component or stat item that rolled a Legendary/Ancient augment you want to transfer onto an Antique.',
        vipGoldForAct,
        offers: [
          mkOffer('scrap_item', 'SITUATIONAL', 'Free multi-extract for outdated items carrying top augments'),
        ],
      };
    }

    case 'shifty': {
      const tooLate = ctx.round >= 9;
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: tooLate ? 'SKIP' : 'SITUATIONAL',
        recommendedOfferId: tooLate ? 'skip' : 'fill_slots',
        headline: tooLate
          ? `SKIP Shifty in Round ${ctx.round} — losing a core item for 2 rounds before bosses tanks winrate`
          : 'SITUATIONAL: Only hand Shifty a non-essential empty-socket item in Rounds 5–8',
        reasoning:
          'Valve patched Shifty to return your item in 2 rounds (down from 3), but replays still show -2% to -3% winrate when players give up an active combat item right before a boss or tough Act 2/3 wave. Only use him with a spare multi-socket item you can survive 2 stages without.',
        vipGoldForAct,
        offers: [
          mkOffer('fill_slots', tooLate ? 'AVOID' : 'SITUATIONAL', 'Item gone for 2 stages; random augments often low-impact'),
        ],
      };
    }

    case 'smitty': {
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: 'SKIP',
        recommendedOfferId: 'skip',
        headline: 'SKIP unless rerolling an item filled with dead/bricked high-rarity augments',
        reasoning:
          'Smitty transforms all augments on an item into ONE RANDOM ability or souvenir while keeping rarities. Community replay data shows -2% to -3% WR when used on decent items because it frequently lands on low-value skills late in the run. Only gamble if an item has 2+ Legendary/Rare dead augments.',
        vipGoldForAct,
        offers: [
          mkOffer('tune_augments', 'AVOID', 'High variance — only use to rescue a bricked Rare/Legendary item'),
        ],
      };
    }

    case 'rubick': {
      const canTriggerSecret = ctx.difficulty >= 5;
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: canTriggerSecret ? 'TAKE' : 'SKIP',
        recommendedOfferId: 'offer_aghanim',
        headline: canTriggerSecret
          ? 'Insanity Secret Boss Trigger — trade Tome of Aghanim or Scepter to unlock Aghanim (+32 Cogs)'
          : 'Only spawns in Round 1 on Insanity (25% chance)',
        reasoning:
          'On Insanity, Rubick has a 25% chance to appear in Round 1. Handing him a Tome of Aghanim or Aghanim\'s Scepter grants a high-rarity augment AND unlocks secret boss Aghanim, The Apex Mage (65 armor, 35% magic resist, unstunnable, rewards +32 Cogs) after Cogliacci.',
        vipGoldForAct,
        offers: [
          mkOffer('offer_aghanim', canTriggerSecret ? 'BEST' : 'SITUATIONAL', 'Unlocks secret boss Aghanim + high-rarity augment'),
        ],
      };
    }

    default: {
      return {
        npc,
        canSpawnThisRound,
        unlockedAtDifficulty,
        verdict: 'TAKE',
        recommendedOfferId: ctx.round <= 4 ? 'random_souvenir' : 'legendary_souvenir_augment',
        headline:
          ctx.round <= 4
            ? 'Early Run: Prioritize acquiring strong Souvenirs so augments scale them all game'
            : 'Mid/Late Run: Take Legendary Souvenir Augment if you already hold S-tier Souvenirs',
        reasoning:
          'Crumpy awards your Door Prize (Round 0) and post-boss rewards (Rounds 4 & 9). Grabbing build-defining Souvenirs early maximizes the number of Souvenir Augments you see across Acts 2–3.',
        vipGoldForAct,
        offers: [
          mkOffer('random_souvenir', ctx.round <= 4 ? 'BEST' : 'GOOD', 'Expands your permanent souvenir pool early'),
          mkOffer('legendary_souvenir_augment', ctx.round > 4 ? 'BEST' : 'GOOD', 'Massive multiplier once you have core souvenirs'),
          mkOffer('rare_souvenir_augment', 'SITUATIONAL', 'Lower rarity fallback'),
        ],
      };
    }
  }
}

export function evaluateAllNpcs(dataset: MidwayDataset, ctx: RunContext): EvaluatedNpc[] {
  const rankOrder: Record<NpcOverallVerdict, number> = {
    TAKE: 0,
    TAKE_GOLD: 1,
    SITUATIONAL: 2,
    SKIP: 3,
  };
  return dataset.eventNpcs
    .map((npc) => evaluateNpcForContext(dataset, npc, ctx))
    .sort((a, b) => {
      if (a.canSpawnThisRound !== b.canSpawnThisRound) return a.canSpawnThisRound ? -1 : 1;
      if (a.unlockedAtDifficulty !== b.unlockedAtDifficulty) return a.unlockedAtDifficulty ? -1 : 1;
      return rankOrder[a.verdict] - rankOrder[b.verdict];
    });
}
