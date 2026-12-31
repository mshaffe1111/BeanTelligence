/**
 * Morning Barista Concierge, Joy-per-Dollar Hall of Fame, Visual Origin & Café
 * Tasting Passport Postmarks, and Coin-Calibrated `1:1` Physical Grind Cluster
 * Reference Constants (`v2.2.0` Sprint 15).
 *
 * Scientific & Data-Integrity Grounding:
 *   - Time-of-Day Sleep Guard (`localHour >= 15`): Gardiner et al. (2023, *Sleep Med. Rev.*)
 *     & IOM (2001) `t_{1/2} = 5.0 h` CYP1A2 clearance; prioritizes decaf and naturally
 *     low-caffeine cultivars (*Laurina*, *Eugenioides*) after 3:00 PM or coaches a 12g / half-caf split.
 *   - Peak CO₂ Degassing Window: Smrke et al. (2018, *J. Agric. Food Chem.*; 2024) roast-resting
 *     permeability & headspace aroma curve (`Day 8-22` filter peak; earlier window on porous dark/decaf).
 *   - Spouse-Proof True Cost Per Cup: Reuses `computeBagCostPerCup` (`price * doseG / purchasedWeightG`)
 *     from `../shelf/shelfSelectors` so unlogged household cups never distort value rankings.
 *   - Physical `1:1` Millimeter Calibration: Official US Mint (`31 USC 5112`), European Central Bank
 *     (`Regulation (EU) No 729/2014`), and ISO/IEC 7810 ID-1 card dimensions.
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports, zero emoji, zero em-dashes.
 */

import {
  ALL_CONCIERGE_MOOD_IDS,
  type BaristaTimeOfDayMood,
  type BrewMethodId,
  type CoffeeBag,
  type ConciergeMoodId,
  type JoyPerDollarEntry,
  type MorningConciergePick,
  type MorningConciergeReport,
  type PassportStampShape,
  type PhysicalCalibrationReference,
  type PhysicalGrindClusterBand,
  type PriceBagRecord,
  type ShelfStorageStatus,
  type ShopDrinkRecord,
  type TastingPassportStamp,
  type TastingRecord,
} from '../contracts';
import { recommendBestBrewersForBag } from '../advisor/beanBrewerMatchmaker';
import {
  computeTastingEnjoyment0to100,
  splitSensoryNotesList,
} from '../analytics/tasteAnalytics';
import {
  canonicalizeOriginCountry,
  inferCountryFromRegion,
  splitCombinedOriginAndRegion,
} from '../coffeeCatalogs';
import { getBrewMethod, isSupportedBrewMethodId } from '../gear/methods';
import { computeCo2Freshness } from '../physics/brewEngine';
import {
  computeBagCostPerCup,
  convertBagSizeToGrams,
  isShelfStorageStatus,
  resolveHouseholdShelfStatus,
} from '../shelf/shelfSelectors';
import {
  normalizeCoffeeIdentityKey,
  normalizeCoffeeSearchText,
  normalizeMethodId,
} from '../storage/schema';

const VALID_CONCIERGE_MOOD_SET: ReadonlySet<string> = new Set<string>(
  ALL_CONCIERGE_MOOD_IDS,
);

const BRIGHT_JUICY_NOTES_RE =
  /\b(?:citrus|lemon|lime|bergamot|grapefruit|orange|tangerine|mandarin|yuzu|berry|blueberry|strawberry|raspberry|blackberry|blackcurrant|cranberry|cherry|peach|white peach|apricot|nectarine|plum|mango|pineapple|passion\s*fruit|guava|lychee|floral|jasmine|hibiscus|rose|honeysuckle|tea|juicy|crisp|sparkling|honeycrisp|apple)\b/i;

const SWEET_CHOCOLATEY_NOTES_RE =
  /\b(?:chocolate|dark chocolate|milk chocolate|cocoa|cacao|fudge|mocha|caramel|toffee|butterscotch|brown sugar|cane sugar|maple|molasses|honey|vanilla|praline|nougat|marshmallow|hazelnut|almond|walnut|pecan|peanut|macadamia|nutty|cinnamon|cardamom|biscuit|graham|pastry)\b/i;

const LOW_CAFFEINE_CULTIVAR_RE =
  /\b(?:laurina|bourbon\s*pointu|eugenioides|aramosa|decaf|swiss\s*water|sugarcane\s*ea|mountain\s*water)\b/i;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function isConciergeMoodId(value: unknown): value is ConciergeMoodId {
  return typeof value === 'string' && VALID_CONCIERGE_MOOD_SET.has(value);
}

export function normalizeConciergeMoodId(
  raw?: string | null,
): ConciergeMoodId {
  if (isConciergeMoodId(raw)) return raw;
  const clean = (raw ?? '').trim().toLowerCase();
  if (
    clean === 'fast_machine' ||
    clean === 'espresso' ||
    clean === 'fast' ||
    clean === 'quick'
  ) {
    return 'fast_espresso';
  }
  if (
    clean === 'bright' ||
    clean === 'juicy' ||
    clean === 'fruity' ||
    clean === 'floral'
  ) {
    return 'bright_juicy';
  }
  if (
    clean === 'sweet' ||
    clean === 'chocolate' ||
    clean === 'chocolatey' ||
    clean === 'cozy'
  ) {
    return 'sweet_chocolatey';
  }
  return 'surprise_me';
}

/**
 * Map local clock hour (`0..23`) onto the `#/` living coffee-bar lighting & hospitality mood.
 */
export function resolveBaristaTimeOfDay(
  localHour?: number,
): BaristaTimeOfDayMood {
  const safeHour =
    typeof localHour === 'number' && Number.isFinite(localHour)
      ? ((Math.floor(localHour) % 24) + 24) % 24
      : 8;
  if (safeHour >= 5 && safeHour <= 10) {
    return 'morning_sunrise';
  }
  if (safeHour >= 11 && safeHour <= 16) {
    return 'midday_cafe';
  }
  return 'evening_edison';
}

export type ShelfStatusLookup =
  | Readonly<Record<string, ShelfStorageStatus | string | undefined>>
  | ReadonlyMap<string, ShelfStorageStatus | string | undefined>;

export interface RecommendMorningConciergeInput {
  readonly coffees: readonly CoffeeBag[];
  readonly tastings?: readonly TastingRecord[];
  readonly localHour?: number;
  readonly mood?: ConciergeMoodId | string | null;
  readonly storageStatuses?: ShelfStatusLookup;
  readonly ownedBrewers?: readonly string[];
  readonly activeMethodId?: BrewMethodId;
  readonly todayIso?: string;
  readonly maxPicks?: number;
}

function lookupExplicitShelfStatus(
  bag: CoffeeBag,
  lookup?: ShelfStatusLookup,
): ShelfStorageStatus | undefined {
  if (!lookup) return undefined;
  const idKey = normalizeCoffeeIdentityKey(bag.roaster, bag.name);
  const candidates = [bag.id, bag.coffeeId, idKey];
  for (const key of candidates) {
    if (!key) continue;
    const val =
      lookup instanceof Map
        ? lookup.get(key)
        : (lookup as Record<string, ShelfStorageStatus | string | undefined>)[
            key
          ];
    if (isShelfStorageStatus(val)) {
      return val;
    }
  }
  return undefined;
}

function isSleepSafeBag(bag: CoffeeBag): boolean {
  const legacyDecaf = (bag as unknown as { isDecaf?: boolean }).isDecaf;
  if (bag.decaf || legacyDecaf) return true;
  if (bag.decafProcess && bag.decafProcess !== 'none') return true;
  const probe = `${bag.name} ${bag.varietal ?? ''} ${bag.bagNotesRaw ?? ''}`;
  return LOW_CAFFEINE_CULTIVAR_RE.test(probe);
}

function deterministicDaySeed(todayIso: string, bagKey: string): number {
  const combined = `${todayIso}::${bagKey}`;
  let h = 2166136261;
  for (let i = 0; i < combined.length; i++) {
    h ^= combined.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

function pickFastEspressoMethod(
  bag: CoffeeBag,
  ownedBrewers?: readonly string[],
  activeMethodId?: BrewMethodId,
  todayIso?: string,
): { methodId: BrewMethodId; methodName: string } {
  const fastOrder: readonly BrewMethodId[] = [
    'philips5500',
    'espresso',
    'xbloom',
    'flair_58',
    'aeropress',
    'moka',
  ];
  const ownedSet = new Set<BrewMethodId>();
  for (const raw of ownedBrewers ?? []) {
    if (!raw || !raw.trim()) continue;
    const trimmed = raw.trim();
    if (isSupportedBrewMethodId(trimmed)) {
      ownedSet.add(trimmed);
    } else {
      const norm = normalizeMethodId(trimmed);
      if (isSupportedBrewMethodId(norm)) ownedSet.add(norm);
    }
  }

  if (activeMethodId && fastOrder.includes(activeMethodId)) {
    if (ownedSet.size === 0 || ownedSet.has(activeMethodId)) {
      return {
        methodId: activeMethodId,
        methodName: getBrewMethod(activeMethodId).name,
      };
    }
  }

  for (const fastId of fastOrder) {
    if (ownedSet.has(fastId)) {
      return {
        methodId: fastId,
        methodName: getBrewMethod(fastId).name,
      };
    }
  }

  const match = recommendBestBrewersForBag(bag, {
    ownedBrewers,
    remainingGrams: bag.remainingG,
    activeMethodId,
    brewDate: todayIso,
  });
  if (ownedSet.size > 0 && match.bestOwned) {
    return {
      methodId: match.bestOwned.methodId,
      methodName: match.bestOwned.methodName,
    };
  }
  return {
    methodId: 'espresso',
    methodName: getBrewMethod('espresso').name,
  };
}

function buildGreetingHeadline(
  timeOfDayMood: BaristaTimeOfDayMood,
  isLateDay: boolean,
  mood: ConciergeMoodId,
  hasSleepSafeTopPick: boolean,
): string {
  const moodPhrase =
    mood === 'bright_juicy'
      ? 'bright, juicy clarity'
      : mood === 'sweet_chocolatey'
        ? 'sweet chocolate and caramel comfort'
        : mood === 'fast_espresso'
          ? 'fast, syrupy crema and zero fuss'
          : 'today’s standout shelf match';

  if (isLateDay) {
    return hasSleepSafeTopPick
      ? `Evening Bar Concierge: Sleep-safe picks tuned for ${moodPhrase}`
      : `Afternoon & Evening Concierge: Gentle-caffeine tips for ${moodPhrase}`;
  }
  if (timeOfDayMood === 'morning_sunrise') {
    return `Morning Barista Concierge: Fresh counter picks for ${moodPhrase}`;
  }
  return `Midday Barista Concierge: Dialed-in counter picks for ${moodPhrase}`;
}

/**
 * Rank the user's open counter bags (`'active'` and `'low'`, falling back to `'freezer'` only if
 * zero counter bags are open) by Time-of-Day caffeine safety (`>= 15:00`), Smrke peak CO₂ degassing
 * (`Day 8-22`), `"Finish the Bag"` remnant priority, Gold-lock history, and 1-tap mood.
 */
export function recommendMorningConciergePicks(
  input: RecommendMorningConciergeInput,
): MorningConciergeReport;
export function recommendMorningConciergePicks(
  coffees: readonly CoffeeBag[],
  tastings?: readonly TastingRecord[],
  localHour?: number,
  mood?: ConciergeMoodId | string | null,
  todayIso?: string,
): MorningConciergeReport;
export function recommendMorningConciergePicks(
  arg1: RecommendMorningConciergeInput | readonly CoffeeBag[],
  arg2?: readonly TastingRecord[],
  arg3?: number,
  arg4?: ConciergeMoodId | string | null,
  arg5?: string,
): MorningConciergeReport {
  const isObj = !Array.isArray(arg1);
  const coffees = isObj
    ? (arg1 as RecommendMorningConciergeInput).coffees
    : (arg1 as readonly CoffeeBag[]);
  const tastings = isObj
    ? ((arg1 as RecommendMorningConciergeInput).tastings ?? [])
    : (arg2 ?? []);
  const rawHour = isObj
    ? (arg1 as RecommendMorningConciergeInput).localHour
    : arg3;
  const rawMood = isObj ? (arg1 as RecommendMorningConciergeInput).mood : arg4;
  const storageStatuses = isObj
    ? (arg1 as RecommendMorningConciergeInput).storageStatuses
    : undefined;
  const ownedBrewers = isObj
    ? (arg1 as RecommendMorningConciergeInput).ownedBrewers
    : undefined;
  const activeMethodId = isObj
    ? (arg1 as RecommendMorningConciergeInput).activeMethodId
    : undefined;
  const todayIso =
    (isObj
      ? (arg1 as RecommendMorningConciergeInput).todayIso
      : arg5) ?? new Date().toISOString().slice(0, 10);
  const maxPicks = clamp(
    isObj ? ((arg1 as RecommendMorningConciergeInput).maxPicks ?? 3) : 3,
    1,
    10,
  );

  const safeHour =
    typeof rawHour === 'number' && Number.isFinite(rawHour)
      ? ((Math.floor(rawHour) % 24) + 24) % 24
      : 8;
  const timeOfDayMood = resolveBaristaTimeOfDay(safeHour);
  const isLateDayCaffeineWindow = safeHour >= 15 || safeHour <= 3;
  const mood = normalizeConciergeMoodId(rawMood);

  // Index historical tastings by coffee identity & IDs
  const tastingsByBagKey = new Map<string, TastingRecord[]>();
  const pushTasting = (key: string, t: TastingRecord) => {
    if (!key || key === '||') return;
    let bucket = tastingsByBagKey.get(key);
    if (!bucket) {
      bucket = [];
      tastingsByBagKey.set(key, bucket);
    }
    bucket.push(t);
  };
  for (const t of tastings) {
    pushTasting(t.coffeeId.trim().toLowerCase(), t);
    pushTasting(
      normalizeCoffeeIdentityKey(t.coffee.roaster, t.coffee.coffeeName),
      t,
    );
  }

  const annotated = coffees.map((bag) => {
    const explicit = lookupExplicitShelfStatus(bag, storageStatuses);
    const status = resolveHouseholdShelfStatus(bag, {
      explicitStatus: explicit,
    });
    return { bag, status };
  });

  const counterEligible = annotated.filter(
    (x) => x.status === 'active' || x.status === 'low',
  );
  const freezerDecafAvailable = annotated.some(
    (x) => x.status === 'freezer' && isSleepSafeBag(x.bag),
  );
  const pool =
    counterEligible.length > 0
      ? counterEligible
      : annotated.filter((x) => x.status === 'freezer');

  if (pool.length === 0) {
    return {
      timeOfDayMood,
      isLateDayCaffeineWindow,
      mood,
      greetingHeadline: buildGreetingHeadline(
        timeOfDayMood,
        isLateDayCaffeineWindow,
        mood,
        false,
      ),
      picks: [],
      topPick: null,
    };
  }

  interface InternalCandidate {
    readonly bag: CoffeeBag;
    readonly status: ShelfStorageStatus;
    readonly rawScore: number;
    readonly score0to100: number;
    readonly badge: string;
    readonly headline: string;
    readonly whyPicked: string;
    readonly suggestedMethodId: BrewMethodId;
    readonly suggestedMethodName: string;
    readonly roastAgeDays: number | null;
    readonly isSleepSafeChoice: boolean;
    readonly isFinishTheBagAlert: boolean;
    readonly halfCafTip?: string;
  }

  const candidates: InternalCandidate[] = pool.map(({ bag, status }) => {
    let rawScore = 64;
    const reasons: string[] = [];

    const sleepSafe = isSleepSafeBag(bag);
    const freshness = computeCo2Freshness(
      bag.roastDate,
      todayIso,
      bag.isFrozen || status === 'freezer',
      bag.freezeDaysOffset,
    );
    const roastAgeDays = freshness.days;

    const remG =
      typeof bag.remainingG === 'number' && Number.isFinite(bag.remainingG)
        ? bag.remainingG
        : null;
    const isFinishTheBagAlert =
      status === 'low' || (remG !== null && remG > 6 && remG <= 28);

    // Collect deduplicated tastings for this bag
    const seenTIds = new Set<string>();
    const bagTastings: TastingRecord[] = [];
    for (const lookupKey of [
      bag.id.trim().toLowerCase(),
      bag.coffeeId.trim().toLowerCase(),
      ...(bag.legacyCoffeeIds ?? []).map((x) => x.trim().toLowerCase()),
      normalizeCoffeeIdentityKey(bag.roaster, bag.name),
    ]) {
      for (const t of tastingsByBagKey.get(lookupKey) ?? []) {
        if (!seenTIds.has(t.id)) {
          seenTIds.add(t.id);
          bagTastings.push(t);
        }
      }
    }

    const meanEnjoyment =
      bagTastings.length > 0
        ? bagTastings.reduce(
            (acc, t) => acc + computeTastingEnjoyment0to100(t),
            0,
          ) / bagTastings.length
        : null;
    const hasGold =
      Boolean(bag.goldLockedTastingId) ||
      bagTastings.some((t) => t.dialIn.locked);

    const notesList = splitSensoryNotesList([
      ...(bag.bagNotes ?? []),
      bag.bagNotesRaw,
    ]);
    const notesText = notesList.join(' ');
    const topNotes =
      notesList.slice(0, 2).join(' and ') ||
      (bag.roastLevel === 'light' || bag.roastLevel === 'medium_light'
        ? 'bright origin aromatics'
        : 'sweet caramelized body');

    // 1. Late-Day Caffeine Sleep Safety (`>= 15:00`)
    let halfCafTip: string | undefined;
    if (isLateDayCaffeineWindow) {
      if (sleepSafe) {
        rawScore += 32;
        reasons.push('sleep-safe decaf or low-caffeine chemistry for evening sipping');
      } else {
        rawScore -= 15;
        halfCafTip = freezerDecafAvailable
          ? 'Late-day sleep tip: split 50/50 half-caf with a frozen decaf dose or brew a 12g micro-cup so caffeine clears comfortably before bedtime.'
          : 'Late-day sleep tip: brew a compact 12g single cup (one-third less caffeine than 18g) to protect deep sleep tonight.';
      }
    } else if (sleepSafe) {
      // Morning/midday: decaf stays available without artificially outranking caffeinated morning drivers
      rawScore -= 4;
    }

    // 2. Smrke et al. (2018/2024) Peak CO₂ Degassing Window
    const isPorousFastDegas =
      sleepSafe ||
      bag.roastLevel === 'dark' ||
      bag.roastLevel === 'medium_dark';
    const peakLo = isPorousFastDegas ? 4 : 8;
    const peakHi = isPorousFastDegas ? 18 : 22;

    if (status === 'freezer') {
      rawScore -= 6;
      reasons.push('preserved in your Freezer Vault for zero-thaw grinding');
    } else if (roastAgeDays !== null) {
      if (roastAgeDays >= peakLo && roastAgeDays <= peakHi) {
        rawScore += 16;
        reasons.push(`sitting right in its Day ${roastAgeDays} peak flavor window`);
      } else if (roastAgeDays >= 4 && roastAgeDays <= 30) {
        rawScore += 8;
        reasons.push(`well-rested at Day ${roastAgeDays} off roast`);
      } else if (roastAgeDays <= 2) {
        rawScore -= 10;
        reasons.push(`very fresh at Day ${roastAgeDays} (give an extra 15s bloom rest)`);
      } else if (roastAgeDays > 42) {
        rawScore -= 5;
      }
    }

    // 3. Household "Finish the Bag" Priority
    if (isFinishTheBagAlert) {
      rawScore += 13;
      reasons.push(
        remG !== null && remG <= 28
          ? `about ${Math.round(remG)}g left, perfect for a final celebratory cup`
          : 'marked Running Low on your counter, great to enjoy while aromatics are vibrant',
      );
    }

    // 4. Mood Alignment
    if (mood === 'bright_juicy') {
      if (bag.roastLevel === 'light' || bag.roastLevel === 'medium_light') {
        rawScore += 13;
      } else if (bag.roastLevel === 'dark' || bag.roastLevel === 'medium_dark') {
        rawScore -= 14;
      }
      if (BRIGHT_JUICY_NOTES_RE.test(notesText)) {
        rawScore += 12;
        reasons.push(`bursting with ${topNotes}`);
      }
      if (
        bag.process === 'washed' ||
        bag.process === 'anaerobic' ||
        bag.process === 'carbonic' ||
        bag.process === 'thermal_shock'
      ) {
        rawScore += 7;
      }
    } else if (mood === 'sweet_chocolatey') {
      if (
        bag.roastLevel === 'medium' ||
        bag.roastLevel === 'medium_dark' ||
        bag.roastLevel === 'dark'
      ) {
        rawScore += 13;
      } else if (bag.roastLevel === 'light') {
        rawScore -= 6;
      }
      if (SWEET_CHOCOLATEY_NOTES_RE.test(notesText)) {
        rawScore += 14;
        reasons.push(`loaded with cozy ${topNotes}`);
      }
      if (bag.process === 'honey' || bag.process === 'natural') {
        rawScore += 6;
      }
    } else if (mood === 'fast_espresso') {
      if (
        bag.roastLevel === 'medium' ||
        bag.roastLevel === 'medium_dark' ||
        bag.roastLevel === 'dark'
      ) {
        rawScore += 14;
      }
      if (SWEET_CHOCOLATEY_NOTES_RE.test(notesText)) {
        rawScore += 9;
      }
      if (bag.process === 'natural' || bag.process === 'honey') {
        rawScore += 6;
      }
      reasons.push(`extracts plush crema and ${topNotes} in under 90 seconds`);
    } else {
      // 'surprise_me': spotlight under-explored bags & unique processes with deterministic daily variety
      if (bagTastings.length === 0) {
        rawScore += 12;
        reasons.push('unbrewed on your shelf and ready for its debut cup');
      } else if (bagTastings.length === 1) {
        rawScore += 7;
        reasons.push('only brewed once so far and ready for Try #2');
      }
      if (
        bag.process === 'co_ferment' ||
        bag.process === 'thermal_shock' ||
        bag.process === 'carbonic' ||
        bag.process === 'anaerobic' ||
        bag.process === 'honey'
      ) {
        rawScore += 6;
      }
      rawScore +=
        deterministicDaySeed(
          todayIso,
          normalizeCoffeeIdentityKey(bag.roaster, bag.name) || bag.id,
        ) * 5;
    }

    // 5. Historical Track Record & Gold Lock
    if (hasGold) {
      rawScore += 9;
      reasons.push('backed by your locked Gold recipe');
    } else if (meanEnjoyment !== null && meanEnjoyment >= 86) {
      rawScore += 7;
      reasons.push(`averaging ${round1(meanEnjoyment)}/100 in your tasting log`);
    } else if (meanEnjoyment !== null && meanEnjoyment < 62) {
      rawScore -= 10;
    }

    // 6. Brewer Pairing
    let suggestedMethodId: BrewMethodId;
    let suggestedMethodName: string;
    if (mood === 'fast_espresso') {
      const fastPick = pickFastEspressoMethod(
        bag,
        ownedBrewers,
        activeMethodId,
        todayIso,
      );
      suggestedMethodId = fastPick.methodId;
      suggestedMethodName = fastPick.methodName;
    } else {
      const brewerMatch = recommendBestBrewersForBag(bag, {
        ownedBrewers,
        remainingGrams: bag.remainingG,
        activeMethodId,
        brewDate: todayIso,
      });
      const chosen = brewerMatch.bestOwned ?? brewerMatch.bestOverall;
      suggestedMethodId = chosen.methodId;
      suggestedMethodName = chosen.methodName;
    }

    let badge = 'Barista Top Pick';
    if (isLateDayCaffeineWindow && sleepSafe) {
      badge = 'Sleep-Safe Evening Pick';
    } else if (isFinishTheBagAlert) {
      badge = 'Finish the Bag Peak';
    } else if (
      roastAgeDays !== null &&
      roastAgeDays >= peakLo &&
      roastAgeDays <= peakHi
    ) {
      badge = `Day ${roastAgeDays} Peak Window`;
    } else if (hasGold) {
      badge = 'Gold Lock Favorite';
    } else if (bagTastings.length === 0) {
      badge = 'First-Cup Discovery';
    }

    const displayBag = bag.roaster
      ? `${bag.roaster} ${bag.name}`
      : bag.name || 'Counter Lot';
    const headline = `${displayBag} on ${suggestedMethodName}`;
    const whySummary =
      reasons.length > 0
        ? reasons.slice(0, 2).join(', ')
        : `balanced ${topNotes} profile`;
    const whyPicked = `Picked for ${whySummary}.`;

    return {
      bag,
      status,
      rawScore,
      score0to100: Math.round(clamp(rawScore, 35, 99)),
      badge,
      headline,
      whyPicked,
      suggestedMethodId,
      suggestedMethodName,
      roastAgeDays,
      isSleepSafeChoice: sleepSafe,
      isFinishTheBagAlert,
      ...(halfCafTip ? { halfCafTip } : {}),
    };
  });

  candidates.sort((a, b) => {
    if (Math.abs(b.rawScore - a.rawScore) > 1e-6) {
      return b.rawScore - a.rawScore;
    }
    return a.bag.name.localeCompare(b.bag.name);
  });

  const picks: MorningConciergePick[] = candidates
    .slice(0, maxPicks)
    .map((cand, idx) => ({
      coffee: cand.bag,
      coffeeId: cand.bag.coffeeId || cand.bag.id,
      rank: idx + 1,
      score0to100: cand.score0to100,
      badge: cand.badge,
      headline: cand.headline,
      whyPicked: cand.whyPicked,
      suggestedMethodId: cand.suggestedMethodId,
      suggestedMethodName: cand.suggestedMethodName,
      roastAgeDays: cand.roastAgeDays,
      storageStatus: cand.status,
      isSleepSafeChoice: cand.isSleepSafeChoice,
      isFinishTheBagAlert: cand.isFinishTheBagAlert,
      ...(cand.halfCafTip ? { halfCafTip: cand.halfCafTip } : {}),
    }));

  const topPick = picks[0] ?? null;
  return {
    timeOfDayMood,
    isLateDayCaffeineWindow,
    mood,
    greetingHeadline: buildGreetingHeadline(
      timeOfDayMood,
      isLateDayCaffeineWindow,
      mood,
      Boolean(topPick?.isSleepSafeChoice),
    ),
    picks,
    topPick,
  };
}

// ---------------------------------------------------------------------------
// 2. Known Roaster Storefront Directory & Joy-per-Dollar Hall of Fame
// ---------------------------------------------------------------------------

const SAFE_HTTPS_URL_RE =
  /^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?:\/[^\s"<>{}|\\^`[\]]*)?$/i;

const KNOWN_ROASTER_URLS: ReadonlyArray<readonly [string, string]> = [
  ['onyx', 'https://onyxcoffeelab.com'],
  ['onyx coffee lab', 'https://onyxcoffeelab.com'],
  ['counter culture', 'https://counterculturecoffee.com'],
  ['counter culture coffee', 'https://counterculturecoffee.com'],
  ['sey', 'https://www.seycoffee.com'],
  ['sey coffee', 'https://www.seycoffee.com'],
  ['dak', 'https://www.dakcoffeeroasters.com'],
  ['dak coffee roasters', 'https://www.dakcoffeeroasters.com'],
  ['black white', 'https://www.blackwhiteroasters.com'],
  ['black and white', 'https://www.blackwhiteroasters.com'],
  ['black white roasters', 'https://www.blackwhiteroasters.com'],
  ['intelligentsia', 'https://www.intelligentsia.com'],
  ['stumptown', 'https://www.stumptowncoffee.com'],
  ['blue bottle', 'https://bluebottlecoffee.com'],
  ['verve', 'https://www.vervecoffee.com'],
  ['verve coffee', 'https://www.vervecoffee.com'],
  ['george howell', 'https://georgehowellcoffee.com'],
  ['la cabra', 'https://lacabra.com'],
  ['tim wendelboe', 'https://timwendelboe.no'],
  ['manhattan', 'https://manhattancoffeeroasters.com'],
  ['manhattan coffee roasters', 'https://manhattancoffeeroasters.com'],
  ['friedhats', 'https://friedhats.com'],
  ['coffee collective', 'https://coffeecollective.dk'],
  ['the coffee collective', 'https://coffeecollective.dk'],
  ['square mile', 'https://shop.squaremilecoffee.com'],
  ['april', 'https://www.aprilcoffeeroasters.com'],
  ['april coffee', 'https://www.aprilcoffeeroasters.com'],
  ['koppi', 'https://www.koppi.se'],
  ['prodigal', 'https://getprodigal.com'],
  ['hydrangea', 'https://hydrangea.coffee'],
  ['passenger', 'https://passengercoffee.com'],
  ['heart', 'https://www.heartroasters.com'],
  ['heart roasters', 'https://www.heartroasters.com'],
  ['coava', 'https://coavacoffee.com'],
  ['ritual', 'https://ritualcoffee.com'],
  ['equator', 'https://www.equatorcoffees.com'],
  ['sightglass', 'https://sightglasscoffee.com'],
  ['proud mary', 'https://proudmarycoffee.com'],
  ['monogram', 'https://monogramcoffee.com'],
  ['hatch', 'https://www.hatchcrafted.com'],
  ['rogue wave', 'https://roguewavecoffee.ca'],
  ['phil sebastian', 'https://philsebastian.com'],
  ['phil and sebastian', 'https://philsebastian.com'],
  ['pilot', 'https://pilotcoffeeroasters.com'],
  ['pilot coffee', 'https://pilotcoffeeroasters.com'],
  ['luna', 'https://enjoylunacoffee.com'],
  ['sweet bloom', 'https://sweetbloomcoffee.com'],
  ['methodical', 'https://methodicalcoffee.com'],
  ['perc', 'https://perccoffee.com'],
  ['brandywine', 'https://www.brandywinecoffeeroasters.com'],
  ['little waves', 'https://littlewaves.coffee'],
  ['metric', 'https://metriccoffee.com'],
  ['ruby', 'https://rubycoffeeroasters.com'],
  ['madcap', 'https://madcapcoffee.com'],
  ['pts', 'https://ptscoffee.com'],
  ['sump', 'https://www.sumpcoffee.com'],
  ['klatch', 'https://www.klatchcoffee.com'],
  ['cat cloud', 'https://catandcloud.com'],
  ['cat and cloud', 'https://catandcloud.com'],
];

const KNOWN_ROASTER_URL_MAP = new Map<string, string>(KNOWN_ROASTER_URLS);

/**
 * Resolve a verified `https://` roaster storefront link without fabricating unverified domains.
 */
export function lookupKnownRoasterWebsiteUrl(
  roasterName: string,
  existingUrl?: string | null,
): string | null {
  const cleanExisting = (existingUrl ?? '').trim();
  if (cleanExisting && SAFE_HTTPS_URL_RE.test(cleanExisting)) {
    return cleanExisting;
  }
  const norm = normalizeCoffeeSearchText(roasterName)
    .replace(/\b(?:coffee|roasters|roasting|co|company|lab|cafe)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const fullNorm = normalizeCoffeeSearchText(roasterName);

  const direct =
    KNOWN_ROASTER_URL_MAP.get(fullNorm) ?? KNOWN_ROASTER_URL_MAP.get(norm);
  if (direct) return direct;

  for (const [key, url] of KNOWN_ROASTER_URLS) {
    if (key.length >= 4 && (fullNorm === key || fullNorm.startsWith(`${key} `))) {
      return url;
    }
  }
  return null;
}

export interface ComputeJoyPerDollarInput {
  readonly coffees: readonly CoffeeBag[];
  readonly priceBags?: readonly PriceBagRecord[];
  readonly tastings?: readonly TastingRecord[];
  readonly standardDoseG?: number;
}

function hasExplicitTastingScore(t: TastingRecord): boolean {
  if (
    typeof t.quick.ratingStars === 'number' &&
    Number.isFinite(t.quick.ratingStars) &&
    t.quick.ratingStars > 0
  ) {
    return true;
  }
  if (
    typeof t.cva.totalScore === 'number' &&
    Number.isFinite(t.cva.totalScore) &&
    t.cva.totalScore > 0
  ) {
    return true;
  }
  if (t.dialIn.locked) return true;
  return [
    t.cva.fragrance,
    t.cva.aroma,
    t.cva.fragranceAroma,
    t.cva.flavor,
    t.cva.aftertaste,
    t.cva.acidity,
    t.cva.body,
    t.cva.overall,
  ].some((n) => typeof n === 'number' && Number.isFinite(n) && n > 0);
}

function isTastingRecordLike(item: unknown): item is TastingRecord {
  return (
    typeof item === 'object' &&
    item !== null &&
    'cva' in item &&
    'quick' in item &&
    'brew' in item
  );
}

/**
 * Build the ranked `"Worth Re-Buying?"` Joy-per-Dollar Hall of Fame combining empirical
 * tasting enjoyment (`0..100`) with spouse-proof dose-aware cost-per-cup matching `shelfSelectors.ts`
 * (`priceBag.doseG > 0` else `18g`, with `priceBag.costPerCup` fallback).
 */
export function computeJoyPerDollarHallOfFame(
  input: ComputeJoyPerDollarInput,
): readonly JoyPerDollarEntry[];
export function computeJoyPerDollarHallOfFame(
  coffees: readonly CoffeeBag[],
  priceBags?: readonly PriceBagRecord[],
  tastings?: readonly TastingRecord[],
  standardDoseG?: number,
): readonly JoyPerDollarEntry[];
export function computeJoyPerDollarHallOfFame(
  coffees: readonly CoffeeBag[],
  tastings: readonly TastingRecord[],
  priceBags?: readonly PriceBagRecord[],
  standardDoseG?: number,
): readonly JoyPerDollarEntry[];
export function computeJoyPerDollarHallOfFame(
  arg1: ComputeJoyPerDollarInput | readonly CoffeeBag[],
  arg2?: readonly PriceBagRecord[] | readonly TastingRecord[],
  arg3?: readonly TastingRecord[] | readonly PriceBagRecord[],
  arg4?: number,
): readonly JoyPerDollarEntry[] {
  const isObj = !Array.isArray(arg1);
  const coffees = isObj
    ? (arg1 as ComputeJoyPerDollarInput).coffees
    : (arg1 as readonly CoffeeBag[]);
  const arg2IsTastings =
    Array.isArray(arg2) && arg2.length > 0 && isTastingRecordLike(arg2[0]);
  const priceBags: readonly PriceBagRecord[] = isObj
    ? ((arg1 as ComputeJoyPerDollarInput).priceBags ?? [])
    : arg2IsTastings
      ? ((arg3 as readonly PriceBagRecord[] | undefined) ?? [])
      : ((arg2 as readonly PriceBagRecord[] | undefined) ?? []);
  const tastings: readonly TastingRecord[] = isObj
    ? ((arg1 as ComputeJoyPerDollarInput).tastings ?? [])
    : arg2IsTastings
      ? (arg2 as readonly TastingRecord[])
      : ((arg3 as readonly TastingRecord[] | undefined) ?? []);
  const rawDose = isObj
    ? (arg1 as ComputeJoyPerDollarInput).standardDoseG
    : arg4;
  const standardDoseG =
    typeof rawDose === 'number' && Number.isFinite(rawDose) && rawDose > 0
      ? rawDose
      : 18;

  const priceByIdentity = new Map<
    string,
    {
      bagPrice: number;
      weightG: number;
      doseG: number;
      costPerCup?: number;
    }
  >();
  for (const pb of priceBags) {
    if (
      (typeof pb.bagPrice !== 'number' ||
        !Number.isFinite(pb.bagPrice) ||
        pb.bagPrice <= 0) &&
      (typeof pb.costPerCup !== 'number' ||
        !Number.isFinite(pb.costPerCup) ||
        pb.costPerCup <= 0)
    ) {
      continue;
    }
    const key = normalizeCoffeeIdentityKey(pb.roaster, pb.coffee);
    if (key === '||') continue;
    const weightG =
      (typeof pb.bagWeightG === 'number' &&
      Number.isFinite(pb.bagWeightG) &&
      pb.bagWeightG > 0
        ? pb.bagWeightG
        : convertBagSizeToGrams(pb.bagSize, pb.sizeUnit)) ?? 340;
    const doseG =
      typeof pb.doseG === 'number' && Number.isFinite(pb.doseG) && pb.doseG > 0
        ? pb.doseG
        : standardDoseG;
    priceByIdentity.set(key, {
      bagPrice:
        typeof pb.bagPrice === 'number' &&
        Number.isFinite(pb.bagPrice) &&
        pb.bagPrice > 0
          ? pb.bagPrice
          : Number(((pb.costPerCup ?? 0) * (weightG / doseG)).toFixed(2)),
      weightG,
      doseG,
      ...(typeof pb.costPerCup === 'number' &&
      Number.isFinite(pb.costPerCup) &&
      pb.costPerCup > 0
        ? { costPerCup: pb.costPerCup }
        : {}),
    });
  }

  const tastingsByKey = new Map<string, TastingRecord[]>();
  const addTasting = (k: string, t: TastingRecord) => {
    if (!k || k === '||') return;
    let arr = tastingsByKey.get(k);
    if (!arr) {
      arr = [];
      tastingsByKey.set(k, arr);
    }
    arr.push(t);
  };
  for (const t of tastings) {
    addTasting(t.coffeeId.trim().toLowerCase(), t);
    addTasting(
      normalizeCoffeeIdentityKey(t.coffee.roaster, t.coffee.coffeeName),
      t,
    );
  }

  const entries: JoyPerDollarEntry[] = [];
  const seenIdentity = new Set<string>();

  for (const bag of coffees) {
    const idKey = normalizeCoffeeIdentityKey(bag.roaster, bag.name);
    const dedupKey = idKey !== '||' ? idKey : bag.coffeeId || bag.id;
    if (seenIdentity.has(dedupKey)) continue;

    const matchedPrice = idKey !== '||' ? priceByIdentity.get(idKey) : undefined;
    const bagPrice =
      typeof bag.price === 'number' && Number.isFinite(bag.price) && bag.price > 0
        ? bag.price
        : matchedPrice?.bagPrice;
    if (bagPrice === undefined || bagPrice <= 0) continue;

    const purchasedWeightG =
      typeof bag.bagWeightG === 'number' &&
      Number.isFinite(bag.bagWeightG) &&
      bag.bagWeightG > 0
        ? bag.bagWeightG
        : (matchedPrice?.weightG ?? 340);
    // BT-217.3: Match shelfSelectors.ts dose-aware cost-per-cup (priceBag.doseG when > 0, else standardDoseG 18g, with priceBag.costPerCup fallback)
    const doseForCost = matchedPrice?.doseG ?? standardDoseG;
    const trueCostPerCup =
      computeBagCostPerCup(bagPrice, purchasedWeightG, doseForCost) ??
      (matchedPrice?.costPerCup !== undefined
        ? Number(matchedPrice.costPerCup.toFixed(2))
        : null);
    if (trueCostPerCup === null || trueCostPerCup <= 0) continue;

    const seenTIds = new Set<string>();
    const bagTastings: TastingRecord[] = [];
    for (const lk of [
      bag.id.trim().toLowerCase(),
      bag.coffeeId.trim().toLowerCase(),
      ...(bag.legacyCoffeeIds ?? []).map((x) => x.trim().toLowerCase()),
      idKey,
    ]) {
      for (const t of tastingsByKey.get(lk) ?? []) {
        if (!seenTIds.has(t.id)) {
          seenTIds.add(t.id);
          bagTastings.push(t);
        }
      }
    }

    // BT-209: Strictly exclude unrated / unbrewed bags so 0-tasting bags never rank as Re-Buys
    const ratedTastings = bagTastings.filter(hasExplicitTastingScore);
    let enjoyment0to100: number | null = null;
    if (ratedTastings.length > 0) {
      const sum = ratedTastings.reduce(
        (acc, t) => acc + computeTastingEnjoyment0to100(t),
        0,
      );
      enjoyment0to100 = round1(sum / ratedTastings.length);
    } else if (
      (bag.brewCount ?? 0) > 0 &&
      typeof bag.bestCvaScore === 'number' &&
      Number.isFinite(bag.bestCvaScore) &&
      bag.bestCvaScore > 0
    ) {
      enjoyment0to100 = round1(clamp(bag.bestCvaScore, 0, 100));
    } else if (
      (bag.brewCount ?? 0) > 0 &&
      typeof bag.bestRatingStars === 'number' &&
      Number.isFinite(bag.bestRatingStars) &&
      bag.bestRatingStars > 0
    ) {
      enjoyment0to100 = round1(clamp(bag.bestRatingStars * 20, 0, 100));
    }

    if (enjoyment0to100 === null) continue;
    seenIdentity.add(dedupKey);

    const hasGoldLock =
      Boolean(bag.goldLockedTastingId) ||
      bagTastings.some((t) => t.dialIn.locked);
    const joyPerDollarScore = round1(
      enjoyment0to100 / Math.max(0.25, trueCostPerCup),
    );

    let verdictBadge: string;
    if (enjoyment0to100 >= 86 && trueCostPerCup <= 1.45) {
      verdictBadge = 'Daily Steal Re-Buy';
    } else if (enjoyment0to100 >= 89 && trueCostPerCup > 2.25) {
      verdictBadge = 'Special-Occasion Splurge';
    } else if (enjoyment0to100 >= 85) {
      verdictBadge = 'Worth Every Penny';
    } else if (enjoyment0to100 >= 75 && trueCostPerCup <= 1.35) {
      verdictBadge = 'Solid Daily Value';
    } else if (enjoyment0to100 < 68) {
      verdictBadge = 'Skip Re-Order';
    } else {
      verdictBadge = 'Good Rotation Bag';
    }

    const roasterUrl = lookupKnownRoasterWebsiteUrl(bag.roaster);
    const summaryLine = `${enjoyment0to100}/100 enjoyment at $${trueCostPerCup.toFixed(2)}/cup ($${bagPrice.toFixed(2)} for ${Math.round(purchasedWeightG)}g).`;

    entries.push({
      coffeeId: bag.coffeeId || bag.id,
      coffeeName: bag.name || 'Specialty Lot',
      roaster: bag.roaster || 'Independent Roaster',
      origin: bag.origin || 'Unknown Origin',
      enjoyment0to100,
      bagPrice,
      purchasedWeightG,
      trueCostPerCup,
      joyPerDollarScore,
      brewCount: Math.max(bag.brewCount ?? 0, bagTastings.length),
      hasGoldLock,
      roasterUrl,
      verdictBadge,
      summaryLine,
    });
  }

  // Keep genuinely loved coffees (>= 70 enjoyment) above low-enjoyment bags so cheap disliked beans never top the Hall of Fame
  entries.sort((a, b) => {
    const aLoved = a.enjoyment0to100 >= 70 ? 1 : 0;
    const bLoved = b.enjoyment0to100 >= 70 ? 1 : 0;
    if (bLoved !== aLoved) return bLoved - aLoved;
    if (Math.abs(b.joyPerDollarScore - a.joyPerDollarScore) > 1e-6) {
      return b.joyPerDollarScore - a.joyPerDollarScore;
    }
    return b.enjoyment0to100 - a.enjoyment0to100;
  });

  return entries;
}

// ---------------------------------------------------------------------------
// 3. Visual Origin Country & Independent Café Tasting Passport Stamps
// ---------------------------------------------------------------------------

const PASSPORT_STAMP_SHAPES: readonly PassportStampShape[] = [
  'circular',
  'hexagonal',
  'diamond',
  'oval',
];

const PASSPORT_INK_PALETTE: readonly string[] = [
  '#B84A39',
  '#2E6B5E',
  '#8C5A2B',
  '#3D5A80',
  '#7A3E65',
  '#9E6B24',
];

function hashStringIndex(seed: string, modulo: number): number {
  let h = 5381;
  for (let i = 0; i < seed.length; i++) {
    h = ((h << 5) + h + seed.charCodeAt(i)) >>> 0;
  }
  return h % modulo;
}

function cleanIsoDate(raw?: string | null): string | null {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1]! : null;
}

function resolveCanonicalBagCountryAndRegion(
  rawOrigin?: string,
  rawRegion?: string,
): { country: string; region: string } | null {
  const split = splitCombinedOriginAndRegion(rawOrigin ?? '');
  let country = canonicalizeOriginCountry(split?.country || rawOrigin || '');
  const region = (rawRegion || split?.region || '').trim();

  if (
    (!country ||
      country.toLowerCase() === 'unknown' ||
      country.toLowerCase() === 'blend') &&
    region
  ) {
    const inferred = inferCountryFromRegion(region);
    if (inferred) country = inferred;
  }

  const lower = (country ?? '').trim().toLowerCase();
  if (
    !country ||
    lower === 'unknown' ||
    lower === 'blend' ||
    lower === 'multi-origin' ||
    lower === 'n/a'
  ) {
    return null;
  }
  return { country: country.trim(), region };
}

export interface BuildTastingPassportInput {
  readonly coffees?: readonly CoffeeBag[];
  readonly tastings?: readonly TastingRecord[];
  readonly shopDrinks?: readonly ShopDrinkRecord[];
}

/**
 * Assemble deduplicated Origin Country & Independent Café postmark stamps for the `#/lab`
 * and `#/shelf` Visual Tasting Passport Book (strictly excluding `row === 'home'` seed rows).
 */
export function buildTastingPassportStamps(
  input: BuildTastingPassportInput,
): readonly TastingPassportStamp[];
export function buildTastingPassportStamps(
  coffees?: readonly CoffeeBag[],
  tastings?: readonly TastingRecord[],
  shopDrinks?: readonly ShopDrinkRecord[],
): readonly TastingPassportStamp[];
export function buildTastingPassportStamps(
  arg1?: BuildTastingPassportInput | readonly CoffeeBag[],
  arg2?: readonly TastingRecord[],
  arg3?: readonly ShopDrinkRecord[],
): readonly TastingPassportStamp[] {
  const isObj = arg1 !== undefined && !Array.isArray(arg1);
  const coffees = isObj
    ? ((arg1 as BuildTastingPassportInput).coffees ?? [])
    : ((arg1 as readonly CoffeeBag[] | undefined) ?? []);
  const tastings = isObj
    ? ((arg1 as BuildTastingPassportInput).tastings ?? [])
    : (arg2 ?? []);
  const shopDrinks = isObj
    ? ((arg1 as BuildTastingPassportInput).shopDrinks ?? [])
    : (arg3 ?? []);

  interface OriginAccum {
    readonly country: string;
    readonly regions: Set<string>;
    readonly lotNames: Set<string>;
    readonly notes: string[];
    count: number;
    firstDateIso: string;
    latestDateIso: string;
  }

  const origins = new Map<string, OriginAccum>();
  const bumpOrigin = (
    country: string,
    region: string,
    lotName: string,
    dateIso: string | null,
    noteSample?: string,
  ) => {
    const key = country.toLowerCase();
    let acc = origins.get(key);
    const safeDate = dateIso ?? '2026-01-01';
    if (!acc) {
      acc = {
        country,
        regions: new Set<string>(),
        lotNames: new Set<string>(),
        notes: [],
        count: 0,
        firstDateIso: safeDate,
        latestDateIso: safeDate,
      };
      origins.set(key, acc);
    }
    acc.count++;
    if (region) acc.regions.add(region);
    if (lotName) acc.lotNames.add(lotName);
    if (noteSample && acc.notes.length < 3 && !acc.notes.includes(noteSample)) {
      acc.notes.push(noteSample);
    }
    if (dateIso) {
      if (dateIso < acc.firstDateIso) acc.firstDateIso = dateIso;
      if (dateIso > acc.latestDateIso) acc.latestDateIso = dateIso;
    }
  };

  for (const bag of coffees) {
    const resolved = resolveCanonicalBagCountryAndRegion(bag.origin, bag.region);
    if (!resolved) continue;
    const d =
      cleanIsoDate(bag.purchaseDate) ??
      cleanIsoDate(bag.roastDate) ??
      cleanIsoDate(bag.createdAt) ??
      cleanIsoDate(bag.lastBrewedAt);
    const firstNote = splitSensoryNotesList([
      ...(bag.bagNotes ?? []),
      bag.bagNotesRaw,
    ])[0];
    bumpOrigin(
      resolved.country,
      resolved.region,
      bag.name,
      d,
      firstNote,
    );
  }

  for (const t of tastings) {
    const resolved = resolveCanonicalBagCountryAndRegion(
      t.coffee.origin,
      t.coffee.region,
    );
    if (!resolved) continue;
    const d = cleanIsoDate(t.cuppingDate) ?? cleanIsoDate(t.savedAt);
    const firstLiked = splitSensoryNotesList(t.quick.flavorsLiked)[0];
    bumpOrigin(
      resolved.country,
      resolved.region,
      t.coffee.coffeeName,
      d,
      firstLiked,
    );
  }

  const originStamps: TastingPassportStamp[] = [...origins.values()].map(
    (acc) => {
      const regionList = [...acc.regions].slice(0, 2);
      const regionLabel =
        regionList.length > 0 ? regionList.join(' · ') : 'Specialty Highlands';
      const shape =
        PASSPORT_STAMP_SHAPES[
          hashStringIndex(`origin:${acc.country}`, PASSPORT_STAMP_SHAPES.length)
        ]!;
      const accentHex =
        PASSPORT_INK_PALETTE[
          hashStringIndex(`ink:${acc.country}`, PASSPORT_INK_PALETTE.length)
        ]!;
      const lotSample = [...acc.lotNames][0] ?? 'Single-Origin Lot';
      const highlightNote =
        acc.notes.length > 0
          ? `${lotSample} (${acc.notes.slice(0, 2).join(', ')})`
          : lotSample;

      return {
        id: `origin:${normalizeCoffeeSearchText(acc.country).replace(/\s+/g, '_')}`,
        kind: 'origin_country',
        title: acc.country.toUpperCase(),
        subtitle: `${acc.lotNames.size || 1} ${acc.lotNames.size === 1 ? 'coffee' : 'coffees'} explored`,
        postmarkCityOrRegion: regionLabel,
        country: acc.country,
        shape,
        accentHex,
        firstDateIso: acc.firstDateIso,
        latestDateIso: acc.latestDateIso,
        count: acc.count,
        highlightNote,
      };
    },
  );

  interface CafeAccum {
    readonly shop: string;
    readonly city: string;
    readonly region: string;
    readonly country: string;
    readonly drinks: string[];
    count: number;
    firstDateIso: string;
    latestDateIso: string;
  }

  const cafes = new Map<string, CafeAccum>();
  for (const drink of shopDrinks) {
    if ((drink.row ?? '').trim().toLowerCase() === 'home') continue;
    const shopName = (drink.shop ?? '').trim();
    if (!shopName) continue;
    const city = (drink.city ?? '').trim();
    const key = `${normalizeCoffeeSearchText(shopName)}||${normalizeCoffeeSearchText(city)}`;
    const d = cleanIsoDate(drink.date) ?? '2026-01-01';
    let acc = cafes.get(key);
    if (!acc) {
      acc = {
        shop: shopName,
        city,
        region: (drink.region ?? '').trim(),
        country: (drink.country ?? '').trim() || 'Independent Cafe',
        drinks: [],
        count: 0,
        firstDateIso: d,
        latestDateIso: d,
      };
      cafes.set(key, acc);
    }
    acc.count++;
    const drinkTitle = (drink.menuName || drink.drink || '').trim();
    if (drinkTitle && acc.drinks.length < 3 && !acc.drinks.includes(drinkTitle)) {
      acc.drinks.push(drinkTitle);
    }
    if (d < acc.firstDateIso) acc.firstDateIso = d;
    if (d > acc.latestDateIso) acc.latestDateIso = d;
  }

  const cafeStamps: TastingPassportStamp[] = [...cafes.values()].map((acc) => {
    const cityRegion =
      [acc.city, acc.region].filter(Boolean).join(', ') || 'Neighborhood Bar';
    const shape =
      PASSPORT_STAMP_SHAPES[
        hashStringIndex(`cafe:${acc.shop}:${acc.city}`, PASSPORT_STAMP_SHAPES.length)
      ]!;
    const accentHex =
      PASSPORT_INK_PALETTE[
        hashStringIndex(`cafeink:${acc.shop}`, PASSPORT_INK_PALETTE.length)
      ]!;
    return {
      id: `cafe:${normalizeCoffeeSearchText(`${acc.shop} ${acc.city}`).replace(/\s+/g, '_')}`,
      kind: 'independent_cafe',
      title: acc.shop,
      subtitle: `${acc.count} ${acc.count === 1 ? 'visit' : 'visits'} stamped`,
      postmarkCityOrRegion: cityRegion,
      country: acc.country,
      shape,
      accentHex,
      firstDateIso: acc.firstDateIso,
      latestDateIso: acc.latestDateIso,
      count: acc.count,
      highlightNote: acc.drinks[0] ?? 'Signature Cafe Pour',
    };
  });

  const combined = [...originStamps, ...cafeStamps];
  combined.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.title.localeCompare(b.title);
  });
  return combined;
}

// ---------------------------------------------------------------------------
// 4. Coin & ISO ID-1 `1:1` Physical Grind Cluster Comparator References
// ---------------------------------------------------------------------------

export const PHYSICAL_CALIBRATION_REFERENCES: readonly PhysicalCalibrationReference[] =
  [
    {
      id: 'us_quarter',
      label: 'US Quarter Coin (24.26 mm)',
      widthMm: 24.26,
      heightMm: 24.26,
      shape: 'circle',
      standardCitation:
        'United States Mint statutory specification (31 USC 5112): 24.26 mm (0.955 in) diameter.',
    },
    {
      id: 'euro_1_coin',
      label: '1 Euro Coin (23.25 mm)',
      widthMm: 23.25,
      heightMm: 23.25,
      shape: 'circle',
      standardCitation:
        'European Central Bank / Council Regulation (EU) No 729/2014: 23.25 mm outer diameter.',
    },
    {
      id: 'id1_credit_card',
      label: 'Standard Wallet Card (85.60 mm)',
      widthMm: 85.6,
      heightMm: 53.98,
      shape: 'rounded_rect',
      standardCitation:
        'ISO/IEC 7810 ID-1 international card geometry standard: 85.60 mm × 53.98 mm.',
    },
  ];

export const PHYSICAL_GRIND_CLUSTER_BANDS: readonly PhysicalGrindClusterBand[] =
  [
    {
      id: 'espresso_200',
      label: 'Espresso Fine (~200 µm)',
      targetD50Um: 200,
      particleDiameterMm: 0.2,
      particleRangeMm: [0.15, 0.28],
      kitchenAnalogy: 'Fine powdered sugar / soft flour dust',
      typicalBrewers: '9-Bar Espresso, Flair 58 Lever, Moka Pot, Philips 5500 Fine',
    },
    {
      id: 'aeropress_450',
      label: 'AeroPress & Micro-Cone (~450 µm)',
      targetD50Um: 450,
      particleDiameterMm: 0.45,
      particleRangeMm: [0.35, 0.55],
      kitchenAnalogy: 'Fine table salt / caster sugar',
      typicalBrewers: 'AeroPress, Cafec Deep 27, Kalita 155 Tsubame, Siphon',
    },
    {
      id: 'pourover_650',
      label: 'Pour-Over Filter (~650 µm)',
      targetD50Um: 650,
      particleDiameterMm: 0.65,
      particleRangeMm: [0.52, 0.8],
      kitchenAnalogy: 'Crisp sea salt / granulated sugar crystals',
      typicalBrewers: 'Hario V60, Origami, Orea V4, Kalita 185, xBloom Studio, Switch',
    },
    {
      id: 'french_press_950',
      label: 'Immersion Coarse (~950 µm)',
      targetD50Um: 950,
      particleDiameterMm: 0.95,
      particleRangeMm: [0.8, 1.18],
      kitchenAnalogy: 'Coarse raw demerara sugar / flaky kosher salt',
      typicalBrewers: 'French Press, Cold Brew, Kasuya 4:6 Coarse, SCA Cupping',
    },
  ];

/**
 * Compute exact screen CSS pixels-per-millimeter (`px / mm`) once the user aligns the on-screen
 * circle or card outline with a real coin or wallet card held against their glass.
 */
export function computePhysicalPixelsPerMm(
  measuredWidthPx: number,
  referenceId: PhysicalCalibrationReference['id'] = 'us_quarter',
): number {
  const ref =
    PHYSICAL_CALIBRATION_REFERENCES.find((r) => r.id === referenceId) ??
    PHYSICAL_CALIBRATION_REFERENCES[0]!;
  const safePx =
    typeof measuredWidthPx === 'number' && Number.isFinite(measuredWidthPx)
      ? clamp(measuredWidthPx, 24, 4096)
      : ref.widthMm * 6;
  return Number((safePx / ref.widthMm).toFixed(4));
}
