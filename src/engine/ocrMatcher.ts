import type {
  AugmentEntry,
  HeroEntry,
  MidwayDataset,
  RunContext,
  ShopItemEntry,
  SouvenirEntry,
} from '../types/midway';
import { getItemDisplayName, getUpgradeLevel } from './itemRecipes';
import type { ShopSituationInput } from './shopAdvisor';
import { evaluateNpcForContext, type EvaluatedNpc } from './npcAdvisor';
import { formatAugmentDescription, formatAugmentTitle } from '../utils/formatters';

export type OcrSceneType = 'npc' | 'shop' | 'draft_popup' | 'general';

export interface RankedOcrSouvenir {
  souvenir: SouvenirEntry;
  rank: number;
  poolTag: 'Core Pool' | 'Flex Pool' | 'Off-Pool';
  reason: string;
}

export interface RankedOcrAugment {
  augment: AugmentEntry;
  title: string;
  detail: string;
  rank: number;
  tag: string;
  reason: string;
}

export interface OcrScanResult {
  scannedAt: number;
  sceneType: OcrSceneType;
  headline: string;
  recommendation: string;
  matchedNpc: EvaluatedNpc | null;
  matchedItems: ShopItemEntry[];
  matchedSouvenirs: RankedOcrSouvenir[];
  matchedAugments: RankedOcrAugment[];
  detectedRound: number | null;
  detectedHeroInternalName: string | null;
  detectedLtoType: ShopSituationInput['ltoType'] | null;
  detectedEldritch: boolean;
  detectedGold: number | null;
  rawText: string;
}

function normalizeOcrText(raw: string): string {
  return raw
    .replace(/[\u2018\u2019'`]/g, "'")
    .replace(/[|]/g, 'l')
    .replace(/[^a-zA-Z0-9'%\-:\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizeFuzzyDigits(text: string): string {
  return text
    .replace(/0/g, 'o')
    .replace(/1/g, 'l')
    .replace(/5/g, 's')
    .replace(/3/g, 'e');
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholePhrase(haystack: string, phrase: string): boolean {
  if (!phrase) return false;
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(phrase)}(?:$|[^a-z0-9])`);
  return re.test(haystack);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

function matchesPhrase(
  haystackNorm: string,
  haystackFuzzy: string,
  words: string[],
  targetName: string,
  allowShortExact = false
): number {
  const targetNorm = normalizeOcrText(targetName);
  const minLen = allowShortExact ? 3 : 4;
  if (targetNorm.length < minLen) return 0;

  if (containsWholePhrase(haystackNorm, targetNorm)) {
    return 100 + targetNorm.length;
  }

  if (targetNorm.length < 4) return 0;

  const targetFuzzy = normalizeFuzzyDigits(targetNorm);
  if (containsWholePhrase(haystackFuzzy, targetFuzzy)) {
    return 95 + targetFuzzy.length;
  }

  const targetTokens = targetFuzzy.split(' ').filter((t) => t.length >= 2);
  if (targetTokens.length === 0) return 0;

  if (targetTokens.length === 1) {
    const token = targetTokens[0];
    if (token.length < 5) return 0;
    const maxDist = token.length >= 7 ? 2 : 1;
    for (const w of words) {
      if (Math.abs(w.length - token.length) > maxDist) continue;
      const dist = levenshtein(w, token);
      if (dist <= maxDist) {
        return 85 - dist * 8 + token.length;
      }
    }
    return 0;
  }

  let matchedCount = 0;
  for (const tk of targetTokens) {
    const maxDist = tk.length >= 6 ? 1 : 0;
    const found = words.some((w) => {
      if (w === tk) return true;
      if (maxDist === 0 || Math.abs(w.length - tk.length) > maxDist) return false;
      return levenshtein(w, tk) <= maxDist;
    });
    if (found) matchedCount++;
  }

  const ratio = matchedCount / targetTokens.length;
  if (targetTokens.length === 2 && matchedCount === 2) return 82 + targetFuzzy.length;
  if (targetTokens.length >= 3 && ratio >= 0.75) return Math.round(70 + ratio * 15 + targetFuzzy.length);
  return 0;
}

function detectRoundFromOcr(norm: string): number | null {
  if (/grand\s*finale/.test(norm)) return 14;
  if (/sideshow\s*2/.test(norm)) return 10;
  if (/sideshow\s*1/.test(norm)) return 5;
  if (/starting\s*room|door\s*prize/.test(norm)) return 0;

  const stageFinale = norm.match(/stage\s*([12])\s*[:-]?\s*finale/);
  if (stageFinale) return stageFinale[1] === '1' ? 4 : 9;

  const stageMatch = norm.match(/stage\s*([123])\s*[-:]\s*([123])/);
  if (stageMatch) {
    const act = Number(stageMatch[1]);
    const sub = Number(stageMatch[2]);
    if (act === 1) return sub;
    if (act === 2) return 5 + sub;
    if (act === 3) return 10 + sub;
  }

  const roundMatch = norm.match(/\bround\s*(\d{1,2})\b/);
  if (roundMatch) {
    const r = Number(roundMatch[1]);
    if (r >= 0 && r <= 14) return r;
  }

  return null;
}

function detectLtoFromOcr(norm: string): ShopSituationInput['ltoType'] | null {
  const hasLtoHint = /limited[\s\-]*time|20%\s*off|-20%|unpinnable|special\s*offer/.test(norm);
  if (!hasLtoHint) return null;
  if (/souvenir/.test(norm)) return 'souvenir';
  if (/aghanim'?s?\s*shard|\bshard\b/.test(norm)) return 'shard';
  if (/cleanser/.test(norm)) return 'cleanser';
  if (/upgrader/.test(norm)) return 'upgrader';
  return 'item';
}

function detectGoldFromOcr(rawText: string): number | null {
  const explicitLabel = rawText.match(/\bgold\s*[:=]?\s*(\d{1,2},?\d{3}|\d{3,5})\b/i);
  if (explicitLabel) {
    const n = Number(explicitLabel[1].replace(/,/g, ''));
    if (Number.isFinite(n) && n >= 0 && n <= 50000) return n;
  }
  const suffixGold = rawText.match(/(?:^|[^a-zA-Z0-9])(\d{1,2},\d{3})\s*g\b/i);
  if (suffixGold) {
    const n = Number(suffixGold[1].replace(/,/g, ''));
    if (Number.isFinite(n) && n >= 0 && n <= 50000) return n;
  }
  return null;
}

function deduplicateSubstringItems(
  hits: Array<{ score: number; item: ShopItemEntry; normName: string }>
): ShopItemEntry[] {
  const sorted = [...hits].sort((a, b) => b.normName.length - a.normName.length || b.score - a.score);
  const kept: Array<{ score: number; item: ShopItemEntry; normName: string }> = [];
  for (const h of sorted) {
    const isContained = kept.some(
      (existing) => existing.normName !== h.normName && containsWholePhrase(existing.normName, h.normName)
    );
    if (!isContained) kept.push(h);
  }
  kept.sort((a, b) => b.score - a.score || b.item.cost - a.item.cost);
  return kept.slice(0, 6).map((x) => x.item);
}

export function analyzeOcrScreenText(
  dataset: MidwayDataset,
  ctx: RunContext,
  activeHero: HeroEntry,
  rawText: string,
  now = Date.now()
): OcrScanResult {
  const norm = normalizeOcrText(rawText);
  const fuzzy = normalizeFuzzyDigits(norm);
  const words = fuzzy.split(' ').filter(Boolean);

  const detectedRound = detectRoundFromOcr(norm);
  const detectedLtoType = detectLtoFromOcr(norm);
  const detectedEldritch = /eldritch\s*curse|cursed\s*augment/.test(norm);
  const detectedGold = detectGoldFromOcr(rawText);

  const evalCtx: RunContext = {
    ...ctx,
    round: detectedRound ?? ctx.round,
    gold: detectedGold ?? ctx.gold,
    hasEldritchCurse: detectedEldritch || ctx.hasEldritchCurse,
  };

  let bestNpc: { score: number; npc: MidwayDataset['eventNpcs'][number] } | null = null;
  for (const npc of dataset.eventNpcs) {
    const npcNorm = normalizeOcrText(npc.name);
    const npcFuzzy = normalizeFuzzyDigits(npcNorm);
    let score = containsWholePhrase(norm, npcNorm)
      ? 100 + npcNorm.length
      : containsWholePhrase(fuzzy, npcFuzzy)
        ? 95 + npcFuzzy.length
        : 0;
    let matchedOfferCount = 0;
    for (const offer of npc.offers) {
      const offerScore = matchesPhrase(norm, fuzzy, words, offer.label);
      if (offerScore > 0) {
        score += 25;
        matchedOfferCount++;
      }
    }
    if (score === 0 && matchedOfferCount > 0) {
      score = matchesPhrase(norm, fuzzy, words, npc.name) + matchedOfferCount * 25;
    }
    if (score >= 78 && (!bestNpc || score > bestNpc.score)) {
      bestNpc = { score, npc };
    }
  }
  const matchedNpc = bestNpc ? evaluateNpcForContext(dataset, bestNpc.npc, evalCtx) : null;

  const itemHits: Array<{ score: number; item: ShopItemEntry; normName: string }> = [];
  for (const item of dataset.items) {
    const level = getUpgradeLevel(item);
    const name = level ? `${item.name} ${level}` : item.name;
    const score = level
      ? containsWholePhrase(norm, normalizeOcrText(name)) || containsWholePhrase(norm, normalizeOcrText(getItemDisplayName(item)))
        ? 100 + name.length
        : 0
      : matchesPhrase(norm, fuzzy, words, name);
    if (score >= 82) {
      itemHits.push({ score, item, normName: normalizeOcrText(name) });
    }
  }
  const matchedItems = deduplicateSubstringItems(itemHits);
  const matchedItemNorms = matchedItems.map((i) => normalizeOcrText(i.name));

  const coreSouvenirSet = new Set(activeHero.souvenirPool);
  const flexSouvenirSet = new Set(activeHero.flexSouvenirPool);
  const souvenirHits: Array<{ score: number; s: SouvenirEntry }> = [];
  for (const s of dataset.souvenirs) {
    const sNorm = normalizeOcrText(s.name);
    const shadowedByItem = matchedItemNorms.some((inorm) => containsWholePhrase(inorm, sNorm));
    if (shadowedByItem) continue;
    const score = matchesPhrase(norm, fuzzy, words, s.name, false);
    if (score >= 84) {
      souvenirHits.push({ score, s });
    }
  }
  souvenirHits.sort((a, b) => {
    const aPrio = coreSouvenirSet.has(a.s.id) ? 3 : flexSouvenirSet.has(a.s.id) ? 2 : 1;
    const bPrio = coreSouvenirSet.has(b.s.id) ? 3 : flexSouvenirSet.has(b.s.id) ? 2 : 1;
    return bPrio - aPrio || b.score - a.score || b.s.augmentIds.length - a.s.augmentIds.length;
  });
  const matchedSouvenirs: RankedOcrSouvenir[] = souvenirHits.slice(0, 4).map((entry, idx) => {
    const poolTag = coreSouvenirSet.has(entry.s.id)
      ? 'Core Pool'
      : flexSouvenirSet.has(entry.s.id)
        ? 'Flex Pool'
        : 'Off-Pool';
    return {
      souvenir: entry.s,
      rank: idx + 1,
      poolTag,
      reason:
        poolTag === 'Core Pool'
          ? `In ${activeHero.name}'s Core Pool (${entry.s.augmentIds.length} scaling augments)`
          : poolTag === 'Flex Pool'
            ? `In ${activeHero.name}'s Flex Pool (${entry.s.augmentIds.length} augments)`
            : `Outside ${activeHero.name}'s primary pools`,
    };
  });

  const relevantAugments = dataset.augments.filter((a) => {
    const nameLower = a.name.trim().toLowerCase();
    if (nameLower === 'eldritch' || nameLower === 'cursed') return false;
    return a.heroInternalName === activeHero.internalName || a.category === 'general';
  });
  const augmentHits: Array<{ score: number; aug: AugmentEntry; title: string; detail: string }> = [];
  for (const aug of relevantAugments) {
    const title = formatAugmentTitle(aug.name, activeHero.name);
    const score = Math.max(
      matchesPhrase(norm, fuzzy, words, title),
      matchesPhrase(norm, fuzzy, words, aug.name)
    );
    if (score >= 84) {
      augmentHits.push({
        score,
        aug,
        title,
        detail: formatAugmentDescription(aug.description, aug.values, aug.supportAbility, activeHero.name),
      });
    }
  }
  const scoreAugRank = (x: (typeof augmentHits)[number]) => {
    let s = x.aug.heroInternalName === activeHero.internalName ? 30 : 0;
    if (/\bLevel\b/i.test(x.title)) s += 25;
    if (/Cooldown|Mana Cost/i.test(x.title)) s += 20;
    if (/Damage|Attack Speed|Radius|Duration/i.test(x.title)) s += 15;
    return s;
  };
  augmentHits.sort((a, b) => scoreAugRank(b) - scoreAugRank(a) || b.score - a.score);
  const matchedAugments: RankedOcrAugment[] = augmentHits.slice(0, 4).map((entry, idx) => ({
    augment: entry.aug,
    title: entry.title,
    detail: entry.detail,
    rank: idx + 1,
    reason: /\bLevel\b/i.test(entry.title)
      ? 'An extra level can improve several effects of one ability.'
      : /Cooldown|Mana Cost/i.test(entry.title)
        ? 'This helps you cast more often in long fights.'
        : /Damage|Attack Speed|Radius|Duration/i.test(entry.title)
          ? 'We favor damage, reach or uptime when clearing waves.'
          : entry.aug.heroInternalName === activeHero.internalName
            ? `It upgrades one of ${activeHero.name}’s own abilities.`
            : 'A general stat upgrade is a fallback when no hero upgrade fits.',
    tag: entry.aug.heroInternalName === activeHero.internalName ? `${activeHero.name} Ability` : 'General Stat',
  }));

  let detectedHeroInternalName: string | null = null;
  let bestHeroScore = 0;
  for (const h of dataset.heroes) {
    const s = matchesPhrase(norm, fuzzy, words, h.name, true);
    if (s >= 90 && s > bestHeroScore) {
      bestHeroScore = s;
      detectedHeroInternalName = h.internalName;
    }
  }

  let sceneType: OcrSceneType = 'general';
  let headline = 'No Midway shop, NPC, or draft cards detected in screenshot';
  let recommendation =
    'Capture the Funhouse Shop, an Event NPC offer popup, or a Souvenir/Augment choice screen (or paste a clearer screenshot).';

  if (matchedNpc) {
    sceneType = 'npc';
    headline = `Event NPC Detected: ${matchedNpc.npc.name} (${matchedNpc.verdict.replace('_', ' ')})`;
    if (matchedNpc.verdict === 'SKIP' || matchedNpc.recommendedOfferId === 'skip') {
      recommendation = `Skip all offers. ${matchedNpc.headline}`;
    } else {
      const bestOffer = matchedNpc.offers.find((o) => o.id === matchedNpc.recommendedOfferId);
      recommendation = bestOffer
        ? `Click "${bestOffer.label}". ${matchedNpc.headline}`
        : matchedNpc.headline;
    }
  } else if (matchedSouvenirs.length > 0 || matchedAugments.length > 0) {
    sceneType = 'draft_popup';
    if (matchedSouvenirs.length > 0) {
      const top = matchedSouvenirs[0];
      headline = `Souvenir Popup Detected (${matchedSouvenirs.length} matched)`;
      recommendation = `Pick #1 ${top.souvenir.name}. ${top.reason}.`;
    } else {
      const top = matchedAugments[0];
      headline = `Augment Popup Detected (${matchedAugments.length} matched)`;
      recommendation = `Pick #1 ${top.title} (${top.detail}).`;
    }
  } else if (matchedItems.length > 0 || detectedLtoType !== null) {
    sceneType = 'shop';
    const names = matchedItems.slice(0, dataset.shopConfig.maxRegularItems).map(getItemDisplayName).join(', ');
    headline =
      matchedItems.length > 0
        ? `Shop Detected: ${names}`
        : `Limited-Time Shop Offer Detected (${detectedLtoType})`;
    if (detectedLtoType === 'souvenir') {
      recommendation = `Consider the ${dataset.shopConfig.limitedTimeDiscountPct}% discount if the souvenir fits your build. You cannot pin a limited-time offer.`;
    } else if (matchedItems.some((i) => i.isAntique)) {
      const ant = matchedItems.find((i) => i.isAntique)!;
      recommendation = `${ant.name} costs ${ant.cost.toLocaleString()}g. ${evalCtx.gold >= ant.cost
        ? `Buy or pin it if you want it. Skipping an affordable item reduces its shop weight to ${dataset.shopConfig.skippedAffordableWeightMultiplier}×.`
        : `Pin it if you want it. You are ${(ant.cost - evalCtx.gold).toLocaleString()}g short.`}`;
    } else {
      recommendation = `Loaded ${matchedItems.length} shop item(s) into Shop Calc. Review BUY / PIN actions right now.`;
    }
  }

  return {
    scannedAt: now,
    sceneType,
    headline,
    recommendation,
    matchedNpc,
    matchedItems,
    matchedSouvenirs,
    matchedAugments,
    detectedRound,
    detectedHeroInternalName,
    detectedLtoType,
    detectedEldritch,
    detectedGold,
    rawText,
  };
}
