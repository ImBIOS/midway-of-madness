import type { EventNpcEntry, HeroEntry, MidwayDataset, RunContext, ShopItemEntry } from '../types/midway';
import { getLifePrice, getRoundConfig } from './shopAdvisor';

/** SITUATIONAL means the pick has a listed drawback or only pays off under the condition in the headline. */
export type NpcOverallVerdict = 'TAKE' | 'TAKE_GOLD' | 'SITUATIONAL' | 'SKIP';
export type OfferRating = 'BEST' | 'GOOD' | 'SITUATIONAL' | 'AVOID';

export interface EvaluatedNpcOffer {
  id: string;
  label: string;
  description: string;
  rating: OfferRating;
  evNote: string;
  items: ShopItemEntry[];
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

interface Advice {
  verdict: NpcOverallVerdict;
  /** An offer id, or 'skip'. */
  pick: string;
  headline: string;
  reasoning: string;
  offers: Record<string, [rating: OfferRating, note: string]>;
}

function offerItems(dataset: MidwayDataset, npc: EventNpcEntry, offerId: string): ShopItemEntry[] {
  const ids = npc.offers.find((o) => o.id === offerId)?.itemIds ?? [];
  return ids.map((id) => dataset.items.find((it) => it.id === id)).filter((it): it is ShopItemEntry => !!it);
}

const LOW_AOE_HEROES = ['legion_commander', 'marci', 'oracle', 'dazzle', 'largo', 'ursa', 'troll_warlord'];
const RIGHT_CLICK_WAVE_CLEARERS = ['sniper', 'kez'];

function isSpellHeavy(hero: HeroEntry): boolean {
  return (
    hero.primaryAttr === 'int' ||
    (hero.roles.includes('Wave Clear') && !RIGHT_CLICK_WAVE_CLEARERS.includes(hero.slug))
  );
}

function isTankySurvivor(hero: HeroEntry): boolean {
  return hero.roles.includes('Frontline') || hero.primaryAttr === 'str';
}

const gold = (amount: number) => `${amount.toLocaleString('en-US')}g`;

function adviseNpc(dataset: MidwayDataset, npc: EventNpcEntry, ctx: RunContext, vipGold: number): Advice {
  const hero = dataset.heroes.find((h) => h.internalName === ctx.heroInternalName) ?? dataset.heroes[0];
  const { act } = getRoundConfig(dataset, ctx.round);
  const vip = gold(vipGold);
  /** The numbers in an offer's own text, in reading order. */
  const nums = (offerId: string): number[] =>
    (npc.offers.find((o) => o.id === offerId)?.description.match(/\d+/g) ?? []).map(Number);
  const shopPrice = (offerId: string): number | null =>
    offerItems(dataset, npc, offerId)[0]?.cost ?? null;

  switch (npc.id) {
    case 'fortuna': {
      const [min, max] = nums('reach_chest');
      const [safe] = nums('safe_gold');
      const lifePrice = getLifePrice(dataset.shopConfig, ctx.difficulty);
      const average = (min + max) / 2;
      const aboveSafe = Math.max(0, max - Math.max(safe, min - 1)) / (max - min + 1);
      const estimate = `Assuming every whole-gold payout is equally likely, the average is ${gold(average)} and the chance to beat ${gold(safe)} is ${(aboveSafe * 100).toFixed(1)}%. Actual odds are unknown.`;
      const safeBuysLife =
        ctx.lives <= 1 &&
        ctx.lives < ctx.maxLives &&
        ctx.gold + min < lifePrice &&
        ctx.gold + safe >= lifePrice;
      return {
        verdict: 'TAKE',
        pick: safeBuysLife ? 'safe_gold' : 'reach_chest',
        headline: safeBuysLife
          ? `Take the safe ${gold(safe)}: it covers a ${gold(lifePrice)} Extra Life`
          : `Open the chest: ${min}–${gold(max)} against a flat ${gold(safe)}`,
        reasoning: safeBuysLife
          ? `You are on your last life with ${gold(ctx.gold)}. The chest can pay as little as ${gold(min)}, which would leave you short.`
          : `If every amount is equally likely, the chest averages ${gold((min + max) / 2)}. The real odds are not published. Take the safe ${gold(safe)} when it completes a purchase you need now.`,
        offers: {
          reach_chest: safeBuysLife
            ? ['SITUATIONAL', `${min}–${gold(max)}. A low roll misses the Extra Life. ${estimate}`]
            : ['BEST', `${min}–${gold(max)}. ${estimate}`],
          safe_gold: safeBuysLife
            ? ['BEST', `${gold(safe)} guaranteed, enough for the Extra Life with ${gold(ctx.gold + safe - lifePrice)} left.`]
            : ['SITUATIONAL', `${gold(safe)} guaranteed. You would have ${gold(ctx.gold + safe)}. Best when it completes a purchase.`],
        },
      };
    }

    case 'eggmund': {
      const healingPenalty = offerItems(dataset, npc, 'take_egg')[0]?.values.heal_suppression_pct;
      const healing = healingPenalty ? `${healingPenalty}% less healing` : 'less healing (amount not listed)';
      const carry = ctx.lives >= 2;
      return {
        verdict: 'SITUATIONAL',
        pick: carry ? 'take_egg' : 'decline_egg',
        headline: carry
          ? 'Take the egg if you can reach the next boss without dying'
          : 'Decline the egg on your last life',
        reasoning: carry
          ? `Returning it after the next boss pays your whole party. Until then you receive ${healing}, and one death breaks it. Turn it in when he returns.`
          : `You receive ${healing} while carrying it. A teammate with lives to spare can carry it instead.`,
        offers: {
          take_egg: carry
            ? ['BEST', `Party-wide gold for ${healing} until the next boss is dead.`]
            : ['AVOID', `You receive ${healing}, a risk with one life left.`],
          turn_in_egg: ['GOOD', 'On his return visit, this secures the party gold.'],
          double_or_nothing: ['AVOID', 'Risks gold you already earned on one more boss. The larger payout is not listed.'],
          decline_egg: carry
            ? ['SITUATIONAL', 'Right if you die often or depend on healing.']
            : ['BEST', 'Keeps your healing at full strength.'],
        },
      };
    }

    case 'zappy': {
      const [resist] = nums('magic_resistance');
      const [amp] = nums('spell_amp');
      const caster = isSpellHeavy(hero);
      const preferAmp = caster && ctx.difficulty <= 1 && ctx.lives >= 2;
      return {
        verdict: 'TAKE',
        pick: preferAmp ? 'spell_amp' : 'magic_resistance',
        headline: preferAmp
          ? `Take +${amp}% Spell Amplification on ${hero.name}`
          : `Take +${resist}% Magic Resistance`,
        reasoning: preferAmp
          ? `${hero.name}'s abilities hit harder, and you have lives to spare at a low difficulty. Take +${resist}% Magic Resistance instead if magic damage is what kills you.`
          : `It cuts the magic damage you take and has no listed drawback. ${
              caster
                ? `+${amp}% Spell Amplification only helps if you live to cast.`
                : `${hero.name} gets less from +${amp}% Spell Amplification.`
            }`,
        offers: {
          magic_resistance: [preferAmp ? 'GOOD' : 'BEST', `+${resist}% Magic Resistance. Does nothing against physical damage.`],
          spell_amp: preferAmp
            ? ['BEST', `+${amp}% Spell Amplification raises your ability damage.`]
            : caster
              ? ['GOOD', `+${amp}% Spell Amplification. More damage, no extra safety.`]
              : ['AVOID', `+${amp}% Spell Amplification does not boost attack damage.`],
          take_gold: ['SITUATIONAL', `${vip} once. Only if it completes a key item now.`],
        },
      };
    }

    case 'doozy':
      return {
        verdict: 'TAKE',
        pick: 'augment_amplifier',
        headline: 'Take the Augment Amplifier if you have several augments',
        reasoning:
          'It gains value with every augment you own, while the extra charge helps one active item. The amplifier percentage is not listed in the game data.',
        offers: {
          augment_amplifier: ['BEST', 'Boosts your augments. Amount not listed.'],
          extra_charge: ['SITUATIONAL', '+1 charge. Better if one active item carries your build.'],
        },
      };

    case 'asmodeal': {
      const stats = offerItems(dataset, npc, 'unwavering_condition')[0]?.values;
      const [, discount, manaLoss] = nums('hexed_bargain');
      return {
        verdict: 'SKIP',
        pick: 'skip',
        headline: 'Skip: every trade costs 1 max life slot',
        reasoning: `You would drop from ${ctx.maxLives} to ${ctx.maxLives - 1} max lives. ${vip} or a ${discount}% shop discount does not buy that slot back.`,
        offers: {
          trade_gold: ['AVOID', `${vip} once for a max life slot.`],
          hexed_bargain: [
            'AVOID',
            `-${discount}% Shop Cost, -${manaLoss}% Max Mana. You must spend ${gold((vipGold * 100) / discount)} to save ${vip}.`,
          ],
          unwavering_condition: [
            'AVOID',
            stats?.max_health && stats.magic_resist && stats.status_resist && stats.bonus_all_stats
              ? `Caps Max Health at ${Number(stats.max_health).toLocaleString('en-US')}. Gives +${stats.magic_resist}% Magic Resistance, +${stats.status_resist}% Status Resistance and +${stats.bonus_all_stats} all stats.`
              : 'The full item stats are not listed. We prefer keeping the max life slot.',
          ],
        },
      };
    }

    case 'keeno': {
      const [cdr, aoeLoss] = nums('cooldown_reduction');
      const [aoe, cdrLoss] = nums('aoe_bonus');
      const lowAoe = LOW_AOE_HEROES.includes(hero.slug);
      const takeCdr = lowAoe && act < 3;
      return {
        verdict: takeCdr ? 'SITUATIONAL' : 'TAKE_GOLD',
        pick: takeCdr ? 'cooldown_reduction' : 'take_gold',
        headline: takeCdr
          ? `Take +${cdr}% Cooldown Reduction on ${hero.name}`
          : `Take ${vip} instead of Keeno's trade-offs`,
        reasoning: takeCdr
          ? `${hero.name} relies little on area spells, so -${aoeLoss} Area of Effect costs less than usual. Take ${vip} if your items add splash or area damage.`
          : lowAoe
            ? `In Act 3, ${vip} helps finish an item now, and the cooldown bonus has few stages left to pay off.`
            : `Each augment weakens something ${hero.name} uses: -${aoeLoss} Area of Effect or -${cdrLoss}% Cooldown Reduction. Gold has no drawback.`,
        offers: {
          cooldown_reduction: [
            takeCdr ? 'BEST' : lowAoe ? 'SITUATIONAL' : 'AVOID',
            `+${cdr}% Cooldown Reduction, -${aoeLoss} Area of Effect. ${lowAoe ? 'Fits a hero with few area spells.' : 'Shrinks your area spells.'}`,
          ],
          aoe_bonus: ['AVOID', `+${aoe} Area of Effect, -${cdrLoss}% Cooldown Reduction. You cast less often.`],
          take_gold: [takeCdr ? 'GOOD' : 'BEST', `${vip} with no drawback.`],
        },
      };
    }

    case 'splashy': {
      const [plungeGain, plungeLoss] = nums('plunge');
      const [splashGain, splashLoss] = nums('splash');
      const risk =
        hero.primaryAttr === 'all'
          ? `${hero.name} uses all three attributes, so every roll costs something.`
          : `The loss can land on ${hero.name}'s primary attribute, ${hero.primaryAttr.toUpperCase()}.`;
      return {
        verdict: 'TAKE_GOLD',
        pick: 'take_gold',
        headline: `Take ${vip} instead of a random attribute swap`,
        reasoning: `You do not choose which attribute rises or falls. ${risk}`,
        offers: {
          plunge: ['AVOID', `+${plungeGain} random attribute, -${plungeLoss} another. The larger swing either way.`],
          splash: ['SITUATIONAL', `+${splashGain} random attribute, -${splashLoss} another. The milder gamble.`],
          take_gold: ['BEST', `${vip} you can spend on stats you choose.`],
        },
      };
    }

    case 'tubby': {
      const [hp, slow] = nums('grow');
      const [speed, hpLoss] = nums('shrink');
      const tanky = isTankySurvivor(hero);
      const ranged = hero.attackType === 'Ranged';
      const hard = ctx.difficulty >= 2;
      const pick = hard && tanky ? 'grow' : hard && ranged ? 'shrink' : 'take_gold';
      return {
        verdict: pick === 'take_gold' ? 'TAKE_GOLD' : 'SITUATIONAL',
        pick,
        headline:
          pick === 'grow'
            ? `Take Grow on ${hero.name}: +${hp}% Max HP, -${slow} Movement Speed`
            : pick === 'shrink'
              ? `Take Shrink on ${hero.name}: +${speed} Movement Speed, -${hpLoss}% Max HP`
              : `Take ${vip} and avoid the stat trade-off`,
        reasoning:
          pick === 'grow'
            ? `${hero.name} fights up close, where extra health matters more than ${slow} Movement Speed. Take ${vip} if you already struggle to reach fights.`
            : pick === 'shrink'
              ? `${hero.name} fights at range and can use the speed to dodge. Take ${vip} if single hits already nearly kill you.`
              : hard
                ? `${hero.name} is a melee hero without a frontline build, so neither body size is a clear gain.`
                : `At this difficulty, an earlier item is worth more than Grow's health or Shrink's speed.`,
        offers: {
          grow: [
            pick === 'grow' ? 'BEST' : tanky ? 'GOOD' : 'SITUATIONAL',
            `+${hp}% Max HP, -${slow} Movement Speed. ${tanky ? 'Suits a frontline hero.' : 'Only if you need the health.'}`,
          ],
          shrink: [
            pick === 'shrink' ? 'BEST' : ranged && !tanky ? 'GOOD' : 'AVOID',
            `+${speed} Movement Speed, -${hpLoss}% Max HP. ${ranged && !tanky ? 'Helps you keep your distance.' : 'Costs health you need up close.'}`,
          ],
          take_gold: [pick === 'take_gold' ? 'BEST' : 'GOOD', `${vip} with no drawback.`],
        },
      };
    }

    case 'bashy': {
      const [dealt, taken] = nums('glass_cannon');
      const takeCannon = hero.attackType === 'Ranged' && ctx.difficulty <= 1 && ctx.lives >= 2;
      return {
        verdict: takeCannon ? 'SITUATIONAL' : 'TAKE_GOLD',
        pick: takeCannon ? 'glass_cannon' : 'take_gold',
        headline: takeCannon
          ? `Take Glass Cannon on ${hero.name}: deal ${dealt}% more, take ${taken}% more`
          : `Take ${vip} and avoid ${taken}% more incoming damage`,
        reasoning: takeCannon
          ? `${hero.name} can stay at range, and you have lives to spare at a low difficulty. Take ${vip} if you are often caught.`
          : `Glass Cannon adds ${dealt}% damage but makes every hit on you ${taken}% stronger. ${
              ctx.lives <= 1
                ? 'You are on your last life.'
                : ctx.difficulty > 1
                  ? 'That risk grows with difficulty.'
                  : `${hero.name} has to fight in melee range.`
            }`,
        offers: {
          glass_cannon: [
            takeCannon ? 'BEST' : 'AVOID',
            `+${dealt}% damage dealt, +${taken}% damage taken. ${takeCannon ? 'Works while you keep your distance.' : 'Too risky here.'}`,
          ],
          take_gold: [takeCannon ? 'GOOD' : 'BEST', `${vip} with no drawback.`],
        },
      };
    }

    case 'pogo': {
      const cursed = ctx.hasEldritchCurse;
      const [cleanserCount] = npc.offers.find((o) => o.id === 'cleanse_tool')?.label.match(/\d+/) ?? ['1'];
      const upgraderPrice = shopPrice('upgrade_tool');
      const cleanserPrice = shopPrice('cleanse_tool');
      const upgraderNote = `+1 rarity on one augment.${upgraderPrice === null ? '' : ` Costs ${gold(upgraderPrice)} in the shop.`}`;
      const cleanserNote = `${cleanserCount} ${cleanserCount === '1' ? 'Cleanser' : 'Cleansers'}.${cleanserPrice === null ? '' : ` Each costs ${gold(cleanserPrice)} in the shop.`}`;
      return {
        verdict: 'TAKE',
        pick: cursed ? 'cleanse_tool' : 'upgrade_tool',
        headline: cursed
          ? 'Choose a Cleanser for the curse you reported'
          : 'Take the Augment Upgrader for your most important augment',
        reasoning: cursed
          ? 'A normal augment loses only its Eldritch power. A full Eldritch augment is destroyed, so check which kind you have before using one.'
          : 'You choose which augment gains 1 rarity. The random augment may not fit your build at all.',
        offers: {
          upgrade_tool: [cursed ? 'GOOD' : 'BEST', upgraderNote],
          cleanse_tool: cursed
            ? ['BEST', cleanserNote]
            : ['SITUATIONAL', `${cleanserNote} Only useful against an Eldritch curse.`],
          random_affix: ['AVOID', 'Random augment, random rarity. You control neither.'],
        },
      };
    }

    case 'ditto':
      return {
        verdict: 'TAKE',
        pick: 'duplicate',
        headline: 'Hand over an item whose only augment is one you want twice',
        reasoning:
          'Ditto copies a random augment from the item. With one augment on it, the result is certain. Each extra augment adds a chance of copying the wrong one.',
        offers: { duplicate: ['BEST', '1 random augment from the item is copied.'] },
      };

    case 'recycleseus':
      return {
        verdict: 'SITUATIONAL',
        pick: 'scrap_item',
        headline: 'Scrap an item you plan to replace, if its augments are worth keeping',
        reasoning: 'You keep every augment but lose the item for good. Never scrap one your build still needs.',
        offers: { scrap_item: ['SITUATIONAL', 'All augments returned, item destroyed.'] },
      };

    case 'shifty': {
      const stages = nums('fill_slots')[0];
      const boss = dataset.rounds.find((r) => r.isBoss && r.round >= ctx.round && r.round <= ctx.round + stages);
      return {
        verdict: boss ? 'SKIP' : 'SITUATIONAL',
        pick: boss ? 'skip' : 'fill_slots',
        headline: boss
          ? `Skip: the Round ${boss.round} boss is too close to lend an item`
          : `Lend a spare item with empty slots for ${stages} stages`,
        reasoning: boss
          ? `Shifty keeps the item for ${stages} stages. You want your full build for the boss.`
          : `Every empty slot comes back filled, but you do not choose the augments. Lend something you can fight without.`,
        offers: {
          fill_slots: [boss ? 'AVOID' : 'SITUATIONAL', `Fills every empty slot. Item gone for ${stages} stages.`],
        },
      };
    }

    case 'smitty':
      return {
        verdict: 'SKIP',
        pick: 'skip',
        headline: "Skip unless the item's augments are already useless to you",
        reasoning:
          'Every augment on the item moves to one random ability or souvenir. Rarities stay the same, but you can lose effects your build relies on.',
        offers: { tune_augments: ['AVOID', 'All augments retargeted at random. Rarities kept.'] },
      };

    case 'rubick': {
      const price = shopPrice('offer_aghanim');
      return {
        verdict: 'SITUATIONAL',
        pick: 'offer_aghanim',
        headline: 'Trade an Aghanim item if you want to try for the secret boss',
        reasoning: `You give up the item for an augment, and its rarity is not listed. Keep your Aghanim's Scepter if your build depends on it. The secret boss adds another fight after Cogliacci.`,
        offers: {
          offer_aghanim: [
            'SITUATIONAL',
            `Costs you a Tome of Aghanim or an Aghanim's Scepter${price === null ? '' : ` (${gold(price)})`}. Augment rarity not listed.`,
          ],
        },
      };
    }

    case 'crumpy': {
      const early = ctx.round <= 4;
      return {
        verdict: 'TAKE',
        pick: early ? 'random_souvenir' : 'legendary_souvenir_augment',
        headline: early
          ? 'Take a souvenir now and augment it later'
          : 'Take the Legendary augment if you own a souvenir you rely on',
        reasoning: early
          ? 'Souvenir augments need a souvenir to improve. An early one also has more stages to pay off.'
          : 'It strengthens a souvenir you already use, though which one is random. Take a new souvenir if yours do not fit your build.',
        offers: {
          random_souvenir: [early ? 'BEST' : 'GOOD', 'One random souvenir. Its fit is luck.'],
          legendary_souvenir_augment: [early ? 'GOOD' : 'BEST', 'Random Legendary augment for one of your souvenirs.'],
          rare_souvenir_augment: ['SITUATIONAL', 'Random Rare augment. Only if Legendary is not offered.'],
        },
      };
    }

    default:
      return {
        verdict: 'SITUATIONAL',
        pick: 'none',
        headline: 'No advice for this NPC yet. Compare the offers below.',
        reasoning: 'This NPC is newer than our strategy notes.',
        offers: {},
      };
  }
}

export function evaluateNpcForContext(
  dataset: MidwayDataset,
  npc: EventNpcEntry,
  ctx: RunContext
): EvaluatedNpc {
  const { act } = getRoundConfig(dataset, ctx.round);
  const vipGoldForAct =
    dataset.shopConfig.eventNpcGoldBase + (act - 1) * dataset.shopConfig.eventNpcGoldIncrement;
  const unlockedAtDifficulty = ctx.difficulty >= npc.minAscensionLevel;
  const advice = adviseNpc(dataset, npc, ctx, vipGoldForAct);

  const lifePrice = getLifePrice(dataset.shopConfig, ctx.difficulty);
  const total = ctx.gold + vipGoldForAct;
  const refill = ctx.lives < ctx.maxLives
    ? total >= lifePrice
      ? ` After a ${gold(lifePrice)} refill you would have ${gold(total - lifePrice)} left.`
      : ` Still ${gold(lifePrice - total)} short of a refill.`
    : '';

  const offers = npc.offers.map((raw): EvaluatedNpcOffer => {
    const [rating, evNote] = advice.offers[raw.id] ?? ['SITUATIONAL', 'No advice for this offer yet.'];
    return {
      id: raw.id,
      label: raw.label,
      description: npc.id === 'eggmund' ? raw.description : raw.description.replace('250-750', String(vipGoldForAct)),
      rating: unlockedAtDifficulty ? rating : 'SITUATIONAL',
      evNote: raw.id === 'take_gold' && unlockedAtDifficulty
        ? `${evNote} Balance after taking gold would be ${gold(total)}.${refill}`
        : evNote,
      items: offerItems(dataset, npc, raw.id),
    };
  });

  return {
    npc,
    canSpawnThisRound: unlockedAtDifficulty && npc.spawnRounds.includes(ctx.round),
    unlockedAtDifficulty,
    verdict: unlockedAtDifficulty ? advice.verdict : 'SKIP',
    recommendedOfferId: unlockedAtDifficulty ? advice.pick : 'skip',
    headline: unlockedAtDifficulty ? advice.headline : `Only appears from Ascension ${npc.minAscensionLevel}`,
    reasoning: unlockedAtDifficulty
      ? advice.reasoning
      : `Your run is set to Ascension ${ctx.difficulty}. If ${npc.name} is on your screen, correct the difficulty setting.`,
    vipGoldForAct,
    offers,
  };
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
