const STAT_LABEL_MAP: Record<string, string> = {
  abilitycooldown: 'Cooldown',
  abilitymanacost: 'Mana Cost',
  abilitycastrange: 'Cast Range',
  abilityduration: 'Duration',
  abilitycharges: 'Charges',
  abilitychargerestoretime: 'Charge Restore Time',
  bonus_damage: 'Damage',
  bonus_strength: 'Strength',
  bonus_agility: 'Agility',
  bonus_intellect: 'Intelligence',
  bonus_all_stats: 'All Stats',
  bonus_health: 'Health',
  bonus_mana: 'Mana',
  bonus_armor: 'Armor',
  bonus_evasion: 'Evasion',
  bonus_attack_speed: 'Attack Speed',
  bonus_move_speed: 'Move Speed',
  movement_speed_percent_bonus: 'Move Speed',
  slow_resistance: 'Slow Resistance',
  status_resistance: 'Status Resistance',
  hp_regen_amp: 'HP Regen Amp',
  attack_lifesteal: 'Lifesteal',
  spell_lifesteal: 'Spell Lifesteal',
  spell_amp: 'Spell Amp',
  debuff_amp: 'Debuff Amp',
  manacost_reduction: 'Mana Cost Reduction',
  mana_regen_multiplier: 'Mana Regen Amp',
  cast_speed_pct: 'Cast Speed',
};

const PCT_STAT_KEYS = new Set([
  'bonus_evasion',
  'movement_speed_percent_bonus',
  'slow_resistance',
  'status_resistance',
  'hp_regen_amp',
  'attack_lifesteal',
  'spell_lifesteal',
  'spell_amp',
  'debuff_amp',
  'manacost_reduction',
  'mana_regen_multiplier',
  'cast_speed_pct',
]);

export function cleanTooltipCopy(text: string): string {
  if (!text) return '';
  return text
    .replace(/(\d+)\.0{3,}(?!\d)/g, '$1')
    .replace(/(\d+\.\d*?[1-9])0{2,}(?!\d)/g, '$1')
    .replace(/([.!?])(?:\s*·)+\s*/g, '$1 ')
    .replace(/·(?:\s*·)+/g, ' · ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatStatKey(rawKey: string): string {
  const lowered = rawKey.toLowerCase();
  if (STAT_LABEL_MAP[lowered]) return STAT_LABEL_MAP[lowered];
  return rawKey
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/\bpct\b/gi, '%')
    .replace(/\bdc\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatTierValues(rawValue: string): string {
  const parts = rawValue
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/(\d+)\.0{3,}(?!\d)/g, '$1').replace(/(\d+\.\d*?[1-9])0{2,}(?!\d)/g, '$1'));
  if (parts.length <= 1) return parts[0] ?? '';
  const firstNonZero = parts.findIndex((p) => Number(p) !== 0);
  if (firstNonZero === -1) return parts.join(' / ');
  if (firstNonZero > 0) {
    const active = parts.slice(firstNonZero).join(' / ');
    return `${active} (T${firstNonZero + 1}+)`;
  }
  return parts.join(' / ');
}

export function formatItemStatSummary(values: Record<string, string>): string {
  return Object.entries(values)
    .filter(([, v]) => v && Number(v) !== 0)
    .map(([k, v]) => {
      const cleanedVal = v
        .replace(/(\d+)\.0{3,}(?!\d)/g, '$1')
        .replace(/(\d+\.\d*?[1-9])0{2,}(?!\d)/g, '$1');
      const isPct = PCT_STAT_KEYS.has(k.toLowerCase()) || k.toLowerCase().endsWith('_pct');
      const label = formatStatKey(isPct ? k.replace(/_pct$/i, '') : k);
      const sign = cleanedVal.startsWith('-') || cleanedVal.startsWith('+') ? '' : '+';
      return `${sign}${cleanedVal}${isPct ? '%' : ''} ${label}`;
    })
    .join(' · ');
}

export function formatAugmentTitle(rawName: string, heroName?: string): string {
  let title = rawName
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\bDc\b/g, '')
    .replace(/\bAbility Cooldown\b/g, 'Cooldown')
    .replace(/\bAbility Mana Cost\b/g, 'Mana Cost')
    .replace(/\bAbility Cast Range\b/g, 'Cast Range')
    .replace(/\bAbility Duration\b/g, 'Duration')
    .replace(/\bPct\b/g, '%')
    .replace(/\s+/g, ' ')
    .trim();

  if (heroName) {
    const escaped = heroName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const stripped = title.replace(new RegExp(`^${escaped}\\s+`, 'i'), '').trim();
    if (stripped.length >= 3) {
      title = stripped;
    }
  }
  return title;
}

export function formatAugmentDescription(
  rawDescription: string,
  values: Record<string, string>,
  supportAbility?: string | null,
  heroName?: string
): string {
  const entries = Object.entries(values).filter(([, v]) => v && v !== '0');
  const looksLikeAutoSummary =
    !rawDescription ||
    rawDescription.includes(' — ') ||
    /^[a-z0-9_ ]+:\s*[\d.\-/\s]+(\s*·\s*[a-z0-9_ ]+:\s*[\d.\-/\s]+)*$/i.test(rawDescription.trim());

  if (looksLikeAutoSummary && entries.length > 0) {
    const statText = entries.map(([k, v]) => `${formatStatKey(k)}: ${formatTierValues(v)}`).join(' · ');
    if (supportAbility && !supportAbility.startsWith('item_dark_carnival_relic_')) {
      let ability = supportAbility
        .replace(/^item_/, '')
        .replace(/(?:^|_)dc(?:_|$)/gi, '_')
        .replace(/_+/g, ' ')
        .trim()
        .replace(/\b\w/g, (c) => c.toUpperCase());
      if (heroName) {
        const escaped = heroName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        ability = ability.replace(new RegExp(`^${escaped}\\s+`, 'i'), '').trim() || ability;
      }
      return `${ability}: ${statText}`;
    }
    return statText;
  }

  return cleanTooltipCopy(rawDescription);
}
