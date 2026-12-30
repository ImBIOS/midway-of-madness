const STEAM_CDN = 'https://cdn.cloudflare.steamstatic.com';
const DOTA_REACT = `${STEAM_CDN}/apps/dota2/images/dota_react`;

const CUSTOM_LOCAL_ITEM_ICONS = new Set([
  'item_dc_devils_will',
  'item_dc_vermillion_robe',
  'item_dark_carnival_socket_tool_cleanse',
  'item_dark_carnival_socket_tool_duplicate',
  'item_dark_carnival_socket_tool_extract',
  'item_dark_carnival_socket_tool_upgrade',
]);

const ITEM_CDN_ALIASES = {
  item_dark_carnival_tome_of_aghanim: 'tome_of_aghanim',
  item_necronomicon_4: 'demonicon',
  item_dc_arcanists_armor: 'force_field',
  item_dc_khanda: 'angels_demise',
  item_dc_fairy_trinket: 'mysterious_hat',
};

const ABILITY_CDN_ALIASES = {
  largo_dc_catchy_lick: 'largo_catchy_lick',
  omniknight_healing_hammer: 'omniknight_hammer_of_purity',
  spectre_spectral: 'spectre_spectral_dagger',
  gyrocopter_side_gunner: 'gyrocopter_flak_cannon',
  shredder_twisted_chakram: 'shredder_chakram',
};

const BROKEN_CDN_REMAP = {
  'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/abilities/omniknight_healing_hammer.png':
    `${DOTA_REACT}/abilities/omniknight_hammer_of_purity.png`,
  'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/abilities/spectre_spectral.png':
    `${DOTA_REACT}/abilities/spectre_spectral_dagger.png`,
  'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/abilities/gyrocopter_side_gunner.png':
    `${DOTA_REACT}/abilities/gyrocopter_flak_cannon.png`,
  'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react/abilities/shredder_twisted_chakram.png':
    `${DOTA_REACT}/abilities/shredder_chakram.png`,
};

const SOUVENIR_EXPLICIT_ICONS = {
  item_dark_carnival_relic_aggrons_lucky_tibia: `${DOTA_REACT}/abilities/ogre_magi_multicast.png`,
  item_dark_carnival_relic_dark_rift_scythe: `${DOTA_REACT}/abilities/abyssal_underlord_firestorm.png`,
  item_dark_carnival_relic_clasureme_cloak: `${DOTA_REACT}/abilities/faceless_void_time_walk.png`,
  item_dark_carnival_relic_commanders_warhorn: `${DOTA_REACT}/abilities/legion_commander_press_the_attack.png`,
  item_dark_carnival_relic_damathryx_belt: `${DOTA_REACT}/abilities/dark_seer_surge.png`,
  item_dark_carnival_relic_proximity_mine: `${DOTA_REACT}/abilities/techies_land_mines.png`,
  item_dark_carnival_relic_flux_repulsor: `${DOTA_REACT}/abilities/arc_warden_flux.png`,
  item_dark_carnival_relic_gatling_core: `${DOTA_REACT}/abilities/troll_warlord_fervor.png`,
  item_dark_carnival_relic_gorgons_gem: `${DOTA_REACT}/abilities/medusa_mana_shield.png`,
  item_dark_carnival_relic_gummy_vitamin: `${DOTA_REACT}/abilities/undying_tombstone.png`,
  item_dark_carnival_relic_jaw_of_the_vile: `${DOTA_REACT}/abilities/life_stealer_feast.png`,
  item_dark_carnival_relic_nishai_totem: `${DOTA_REACT}/abilities/earthshaker_aftershock.png`,
  item_dark_carnival_relic_old_pebble: `${DOTA_REACT}/abilities/tiny_grow.png`,
  item_dark_carnival_relic_oyo_malt_draught: `${DOTA_REACT}/abilities/brewmaster_drunken_brawler.png`,
  item_dark_carnival_relic_quantum_knuckles: `${DOTA_REACT}/abilities/dark_seer_vacuum.png`,
  item_dark_carnival_relic_shopkeepers_favor: `${DOTA_REACT}/items/hand_of_midas.png`,
  item_dark_carnival_relic_eldwurms_heart: `${DOTA_REACT}/abilities/dragon_knight_elder_dragon_form.png`,
  item_dark_carnival_relic_stormcrafters_armor: `${DOTA_REACT}/items/stormcrafter.png`,
  item_dark_carnival_relic_veil_of_avernus: `${DOTA_REACT}/abilities/abaddon_aphotic_shield.png`,
  item_dark_carnival_relic_admirals_cutlass: `${DOTA_REACT}/abilities/kunkka_tidebringer.png`,
  item_dark_carnival_relic_attunement_core: `${DOTA_REACT}/abilities/invoker_quas.png`,
  item_dark_carnival_relic_berserkers_kit: `${DOTA_REACT}/abilities/troll_warlord_berserkers_rage.png`,
};

const GENERAL_AUGMENT_ICON_RULES = [
  [/attack\s*speed/i, `${DOTA_REACT}/items/hyperstone.png`],
  [/attack\s*damage|base\s*damage|damage\s*pct/i, `${DOTA_REACT}/items/blades_of_attack.png`],
  [/spell\s*amp|magic\s*damage/i, `${DOTA_REACT}/items/kaya.png`],
  [/cooldown/i, `${DOTA_REACT}/items/octarine_core.png`],
  [/mana\s*regen|mana\s*cost|max\s*mana|\bmana\b/i, `${DOTA_REACT}/items/energy_booster.png`],
  [/armor/i, `${DOTA_REACT}/items/platemail.png`],
  [/magic\s*resist/i, `${DOTA_REACT}/items/cloak.png`],
  [/lifesteal/i, `${DOTA_REACT}/items/lifesteal.png`],
  [/health|max\s*hp|\bregen\b/i, `${DOTA_REACT}/items/vitality_booster.png`],
  [/move\s*speed|movement/i, `${DOTA_REACT}/items/boots.png`],
  [/cast\s*range|attack\s*range|radius|aoe/i, `${DOTA_REACT}/items/aether_lens.png`],
  [/evasion/i, `${DOTA_REACT}/items/talisman_of_evasion.png`],
  [/crit/i, `${DOTA_REACT}/items/lesser_crit.png`],
  [/gold|bounty/i, `${DOTA_REACT}/items/hand_of_midas.png`],
  [/strength|all\s*stats/i, `${DOTA_REACT}/items/ogre_axe.png`],
  [/agility/i, `${DOTA_REACT}/items/blade_of_alacrity.png`],
  [/intelligence/i, `${DOTA_REACT}/items/staff_of_wizardry.png`],
];

const NPC_ICONS = {
  rubick: `${DOTA_REACT}/heroes/rubick.png`,
};

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholePhrase(text, phrase) {
  return new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(phrase)}(?:$|[^a-z0-9])`, 'i').test(text);
}

export function resolveItemImageUrl(itemId, odImg, customTextureName) {
  if (CUSTOM_LOCAL_ITEM_ICONS.has(itemId)) {
    return `./icons/items/${itemId}.svg`;
  }
  if (odImg) {
    return `${STEAM_CDN}${odImg.split('?')[0]}`;
  }
  if (ITEM_CDN_ALIASES[itemId]) {
    return `${DOTA_REACT}/items/${ITEM_CDN_ALIASES[itemId]}.png`;
  }
  if (typeof customTextureName === 'string' && customTextureName && !customTextureName.includes('/')) {
    const clean = customTextureName.replace(/^item_/, '');
    return `${DOTA_REACT}/items/${clean}.png`;
  }
  const stripped = itemId.replace(/^item_dc_/, '').replace(/^item_/, '');
  if (stripped) {
    return `${DOTA_REACT}/items/${stripped}.png`;
  }
  return null;
}

export function resolveNpcImageUrl(npcId) {
  return NPC_ICONS[npcId] ?? `./icons/npcs/${npcId}.svg`;
}

export function enrichDatasetImages(dataset, odAbilities = {}) {
  const heroPortraitByInternal = new Map(dataset.heroes.map((h) => [h.internalName, h.portraitUrl]));
  const heroSlugs = new Set(dataset.heroes.map((h) => h.slug));

  const validHeroAbilities = new Map();
  const abilByDname = [];
  const abilBySuffix = new Map();

  for (const [key, val] of Object.entries(odAbilities)) {
    if (!val || typeof val !== 'object' || !val.img) continue;
    const rawImg = `${STEAM_CDN}${String(val.img).split('?')[0]}`;
    const cleanImg = BROKEN_CDN_REMAP[rawImg] ?? rawImg;
    validHeroAbilities.set(key, cleanImg);
    if (key.startsWith('special_bonus_') || key.includes('neutral') || key.includes('creep') || key.includes('tornado_')) {
      continue;
    }
    const isPlayableHeroAbil = [...heroSlugs].some((s) => key.startsWith(`${s}_`));
    if (typeof val.dname === 'string' && val.dname.trim().length >= 5) {
      abilByDname.push({
        key,
        dname: val.dname.trim().toLowerCase(),
        img: cleanImg,
        priority: isPlayableHeroAbil ? 2 : 1,
      });
    }
    const parts = key.split('_');
    if (parts.length >= 2) {
      const s1 = parts.slice(1).join('_');
      if (!abilBySuffix.has(s1) || isPlayableHeroAbil) abilBySuffix.set(s1, cleanImg);
      if (parts.length >= 3) {
        const s2 = parts.slice(2).join('_');
        if (!abilBySuffix.has(s2) || isPlayableHeroAbil) abilBySuffix.set(s2, cleanImg);
      }
    }
  }
  abilByDname.sort((a, b) => b.priority - a.priority || b.dname.length - a.dname.length);

  for (const item of dataset.items) {
    if (!item.imgUrl) {
      item.imgUrl = resolveItemImageUrl(item.id, null, null);
    }
  }

  for (const npc of dataset.eventNpcs) {
    npc.imgUrl = resolveNpcImageUrl(npc.id);
  }

  const souvenirImgById = new Map();
  for (const s of dataset.souvenirs) {
    let img = SOUVENIR_EXPLICIT_ICONS[s.id] ?? null;
    const slug = s.id.replace(/^item_dark_carnival_relic_/, '');
    if (!img && abilBySuffix.has(slug)) {
      img = abilBySuffix.get(slug);
    }
    if (!img) {
      const haystack = `${s.name} ${s.description}`;
      const ownerHeroSlug = s.heroInternalName
        ? s.heroInternalName.replace(/^npc_dota_hero_/, '')
        : null;
      if (ownerHeroSlug) {
        const heroHit = abilByDname.find(
          (a) => a.key.startsWith(`${ownerHeroSlug}_`) && containsWholePhrase(haystack, a.dname)
        );
        if (heroHit) img = heroHit.img;
      }
      if (!img) {
        const anyHit = abilByDname.find((a) => containsWholePhrase(haystack, a.dname));
        if (anyHit) img = anyHit.img;
      }
    }
    if (!img && s.heroInternalName && heroPortraitByInternal.has(s.heroInternalName)) {
      img = heroPortraitByInternal.get(s.heroInternalName);
    }
    s.imgUrl = img ?? `${DOTA_REACT}/items/relic.png`;
    souvenirImgById.set(s.id, s.imgUrl);
  }

  const npcImgById = new Map(dataset.eventNpcs.map((n) => [n.id, n.imgUrl]));
  for (const aug of dataset.augments) {
    let img = null;
    if (aug.category === 'hero') {
      const sup = aug.supportAbility;
      if (sup) {
        const aliased = ABILITY_CDN_ALIASES[sup] ?? sup;
        const stripped = aliased.replace(/_dc$/, '');
        if (validHeroAbilities.has(aliased)) {
          img = validHeroAbilities.get(aliased);
        } else if (validHeroAbilities.has(stripped)) {
          img = validHeroAbilities.get(stripped);
        }
      }
      if (!img && aug.heroInternalName && heroPortraitByInternal.has(aug.heroInternalName)) {
        img = heroPortraitByInternal.get(aug.heroInternalName);
      }
    } else if (aug.category === 'souvenir' && aug.souvenirId) {
      img = souvenirImgById.get(aug.souvenirId) ?? null;
    } else if (aug.category === 'event_npc') {
      const npcKey = dataset.eventNpcs.find((n) => aug.id.includes(`_${n.id}_`))?.id;
      img = (npcKey ? npcImgById.get(npcKey) : null) ?? `${DOTA_REACT}/items/tome_of_knowledge.png`;
    } else {
      const text = `${aug.name} ${aug.description}`;
      for (const [re, url] of GENERAL_AUGMENT_ICON_RULES) {
        if (re.test(text)) {
          img = url;
          break;
        }
      }
      if (!img) img = `${DOTA_REACT}/items/ultimate_orb.png`;
    }
    aug.imgUrl = img;
  }

  return dataset;
}
