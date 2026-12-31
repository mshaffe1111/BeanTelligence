/**
 * Taste Analytics & Sensory Chart Data Engine (Powers Sprint 9 Charts & Graphs).
 *
 * Pure, deterministic TypeScript — zero DOM, zero UI framework, zero PixiJS imports.
 * Every computation is NaN-safe across 0-brew empty states, Quick Taste 5-star logs,
 * SCA 2024 CVA Affective (1-9) logs, and legacy SCA 2004 / `home_1cup` (6-10) logs.
 */

import {
  ALL_ELEVATION_BAND_IDS,
  type BagPalateMatchResult,
  type CafePassportSummary,
  type CategoryWinRateEntry,
  type CoffeeBag,
  type CoffeeDialInProgression,
  type ControlChartBrewPoint,
  type ControlChartZoneClass,
  type DialInSymptomId,
  type ElevationBandAnalyticsItem,
  type ElevationBandId,
  type ElevationClass,
  type FlavorFamilyDistributionItem,
  type LegacyRecordMethodId,
  type PalateInsightItem,
  type PalateVsBagOverlay,
  type QuickAreaRating,
  type RoastAgeAndProgressionReport,
  type RoastAgeBucketPoint,
  type SensoryRadarAndFamiliesReport,
  type SensoryRadarAxis,
  type ShopDrinkRecord,
  type TasteAnalyticsFilter,
  type TasteBalanceAndControlReport,
  type TasteBalancePoint,
  type TastingCoffeeSnapshot,
  type TastingRecord,
  type WorkspaceTasteAnalytics,
} from '../contracts';
import {
  canonicalizeOriginCountry,
  findOriginCatalogEntry,
  inferCountryFromRegion,
  splitCombinedOriginAndRegion,
} from '../coffeeCatalogs';
import {
  computeCvaTotal,
  FLAVOR_WHEEL_FAMILIES,
  summarizeQuickTaste,
} from '../cupping/scoring';
import { getBrewMethod, isSupportedBrewMethodId } from '../gear/methods';
import { parseLegacyPhilipsTechniqueDetail } from '../philips/philips5500';
import { computeCo2Freshness, computeExtractionYield } from '../physics/brewEngine';
import {
  formatMethodDisplayName,
  formatProcessMethodCsv,
  formatRoastLevelCsv,
  normalizeCoffeeIdentityKey,
  normalizeCoffeeSearchText,
} from '../storage/schema';

// ---------------------------------------------------------------------------
// 1. Shared Math, Date & Normalization Helpers
// ---------------------------------------------------------------------------

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function parseIsoDayMs(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const m = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isFinite(ms) ? ms : null;
  }
  const ts = Date.parse(trimmed);
  return Number.isFinite(ts) ? ts : null;
}

/**
 * Compute a unified [0..100] enjoyment index for any TastingRecord whether logged via
 * Quick Taste (stars + area chips + makeAgain), SCA 2024 CVA Affective (1-9), or SCA 2004 (6-10).
 */
export function computeTastingEnjoyment0to100(tasting: TastingRecord): number {
  const hasStars =
    tasting.quick.ratingStars !== undefined &&
    Number.isFinite(tasting.quick.ratingStars) &&
    tasting.quick.ratingStars > 0;
  const hasExplicitCvaTotal =
    tasting.cva.totalScore !== undefined &&
    Number.isFinite(tasting.cva.totalScore) &&
    tasting.cva.totalScore > 0;

  const hasCvaSections = [
    tasting.cva.fragrance,
    tasting.cva.aroma,
    tasting.cva.fragranceAroma,
    tasting.cva.flavor,
    tasting.cva.aftertaste,
    tasting.cva.acidity,
    tasting.cva.body,
    tasting.cva.overall,
  ].some((n) => n !== undefined && Number.isFinite(n));

  let cvaScore: number | null = null;
  if (hasExplicitCvaTotal) {
    cvaScore = clamp(tasting.cva.totalScore!, 0, 100);
  } else if (hasCvaSections && tasting.scoreKind !== 'quick') {
    cvaScore = clamp(
      computeCvaTotal(tasting.cva, tasting.scoreKind).totalScore,
      0,
      100,
    );
  }

  let quickScore: number | null = null;
  if (
    hasStars ||
    tasting.quick.makeAgain ||
    tasting.quick.taste ||
    tasting.quick.smell ||
    tasting.quick.acidity ||
    tasting.quick.sweetness ||
    tasting.quick.body
  ) {
    quickScore = clamp(summarizeQuickTaste(tasting.quick).delightIndex, 0, 100);
  }

  let base = 72;
  if (cvaScore !== null && quickScore !== null) {
    base = 0.55 * cvaScore + 0.45 * quickScore;
  } else if (cvaScore !== null) {
    base = cvaScore;
  } else if (quickScore !== null) {
    base = quickScore;
  } else if (tasting.dialIn.symptom === 'great') {
    base = 88;
  } else if (
    tasting.dialIn.symptom &&
    tasting.dialIn.symptom !== 'notforme'
  ) {
    base = 58;
  } else if (tasting.dialIn.symptom === 'notforme') {
    base = 38;
  }

  if (tasting.dialIn.locked && base < 90) {
    base = Math.max(base, 90);
  }

  return round1(clamp(base, 0, 100));
}

function isGoldTasting(t: TastingRecord): boolean {
  return (
    t.dialIn.locked ||
    (t.quick.ratingStars !== undefined && t.quick.ratingStars >= 4.5) ||
    (t.cva.totalScore !== undefined && t.cva.totalScore >= 87)
  );
}

/**
 * Truthful Measured Refractometer TDS predicate (`v2.3.0` Sprint 16):
 * Returns `true` ONLY when `brew.tdsPct` is a positive finite reading AND `brew.tdsMeasured !== false`
 * (preventing physics-modeled `predictedTdsPct` values from masquerading as refractometer data).
 */
export function isTastingMeasuredTds(
  t: Pick<TastingRecord, 'brew'> | null | undefined,
): boolean {
  if (!t) return false;
  return (
    typeof t.brew.tdsPct === 'number' &&
    Number.isFinite(t.brew.tdsPct) &&
    t.brew.tdsPct > 0 &&
    t.brew.tdsMeasured !== false
  );
}

export const ELEVATION_MOUNTAIN_BANDS: ReadonlyArray<{
  readonly bandId: ElevationBandId;
  readonly label: string;
  readonly shortLabel: string;
  readonly minM: number;
  readonly maxM: number;
}> = [
  {
    bandId: ALL_ELEVATION_BAND_IDS[0],
    label: 'Lowland & Valley (<1,200 m)',
    shortLabel: '<1,200 m',
    minM: 0,
    maxM: 1199,
  },
  {
    bandId: ALL_ELEVATION_BAND_IDS[1],
    label: 'Mid-Mountain Foothills (1,200-1,500 m)',
    shortLabel: '1,200-1,500 m',
    minM: 1200,
    maxM: 1499,
  },
  {
    bandId: ALL_ELEVATION_BAND_IDS[2],
    label: 'High Mountain Slope (1,500-1,800 m)',
    shortLabel: '1,500-1,800 m',
    minM: 1500,
    maxM: 1799,
  },
  {
    bandId: ALL_ELEVATION_BAND_IDS[3],
    label: 'Strictly High Grown (1,800-2,000 m)',
    shortLabel: '1,800-2,000 m',
    minM: 1800,
    maxM: 1999,
  },
  {
    bandId: ALL_ELEVATION_BAND_IDS[4],
    label: 'Cloud Forest Peak (2,000 m+)',
    shortLabel: '2,000 m+',
    minM: 2000,
    maxM: 3500,
  },
];

function mapElevationClassToFallbackMeters(
  cls: ElevationClass | string | undefined,
): number | null {
  switch (cls) {
    case 'low':
      return 1050;
    case 'mid':
    case 'medium':
      return 1350;
    case 'high':
      return 1650;
    case 'very_high':
      return 1950;
    default:
      return null;
  }
}

function isPlaceholderGeoToken(val: string | undefined | null): boolean {
  if (!val) return true;
  return /^(?:unknown|n\/?a|none|unspecified|blend|multi-?origin|-+|\?)$/i.test(
    val.trim(),
  );
}

function resolveCanonicalCountry(
  bag?: Partial<CoffeeBag> | null,
  tastingCoffee?: Partial<TastingCoffeeSnapshot> | null,
): string {
  const bagOrig = (bag?.origin ?? '').trim();
  const tastOrig = (tastingCoffee?.origin ?? '').trim();
  const rawOrig = !isPlaceholderGeoToken(bagOrig)
    ? bagOrig
    : !isPlaceholderGeoToken(tastOrig)
      ? tastOrig
      : '';
  const rawReg = (bag?.region || tastingCoffee?.region || '').trim();
  if (rawOrig) {
    const split = splitCombinedOriginAndRegion(rawOrig);
    const country = split
      ? split.country
      : canonicalizeOriginCountry(rawOrig) || inferCountryFromRegion(rawOrig) || '';
    if (country && !isPlaceholderGeoToken(country)) return country;
  }
  if (rawReg && !isPlaceholderGeoToken(rawReg)) {
    const inferred = inferCountryFromRegion(rawReg);
    if (inferred && !isPlaceholderGeoToken(inferred)) return inferred;
  }
  return '';
}

function formatCountryAndRegionGroup(
  originLabel: string,
  regionRaw: string,
): { key: string; label: string } | null {
  const cleanOrigin = originLabel.trim();
  const cleanRegion = regionRaw.trim();
  // BT-217.2: Only include entries with an actual non-empty sub-region (never bare country-only rows duplicating Origins)
  if (!cleanRegion) return null;
  if (
    cleanOrigin &&
    normalizeCoffeeSearchText(cleanOrigin) !==
      normalizeCoffeeSearchText(cleanRegion)
  ) {
    return {
      key: normalizeCoffeeSearchText(`${cleanOrigin} ${cleanRegion}`),
      label: `${cleanOrigin} · ${cleanRegion}`,
    };
  }
  if (cleanOrigin) {
    // Region string merely repeated the country name
    return null;
  }
  return {
    key: normalizeCoffeeSearchText(cleanRegion),
    label: cleanRegion,
  };
}

function resolveCleanRegion(
  bag?: Partial<CoffeeBag> | null,
  tastingCoffee?: Partial<TastingCoffeeSnapshot> | null,
): string {
  const directBagReg = (bag?.region ?? '').trim();
  if (directBagReg && !isPlaceholderGeoToken(directBagReg)) return directBagReg;
  const directTastReg = (tastingCoffee?.region ?? '').trim();
  if (directTastReg && !isPlaceholderGeoToken(directTastReg)) {
    return directTastReg;
  }
  const splitBag = splitCombinedOriginAndRegion((bag?.origin ?? '').trim());
  if (splitBag?.region && !isPlaceholderGeoToken(splitBag.region)) {
    return splitBag.region.trim();
  }
  const splitTast = splitCombinedOriginAndRegion(
    (tastingCoffee?.origin ?? '').trim(),
  );
  if (splitTast?.region && !isPlaceholderGeoToken(splitTast.region)) {
    return splitTast.region.trim();
  }
  return '';
}

/**
 * Infer effective growing elevation in meters from `bag.elevationM`, `tasting.coffee.elevationM`
 * (`BT-215`: strictly bounded to real agricultural elevations `150..3,500 m` so synthetic `99,999 m`
 * test records never pollute `2,000 m+` Peak Cloud Forest), `elevationClass` (`low -> 1050`,
 * `mid/medium -> 1350`, `high -> 1650`, `very_high -> 1950`), or producing-country botanical midpoint.
 */
export function inferCoffeeElevationMeters(
  bag?: Partial<CoffeeBag> | null,
  tastingCoffee?: Partial<TastingCoffeeSnapshot> | null,
): number | null {
  if (
    typeof bag?.elevationM === 'number' &&
    Number.isFinite(bag.elevationM) &&
    bag.elevationM >= 150 &&
    bag.elevationM <= 3500
  ) {
    return Math.round(bag.elevationM);
  }
  if (
    typeof tastingCoffee?.elevationM === 'number' &&
    Number.isFinite(tastingCoffee.elevationM) &&
    tastingCoffee.elevationM >= 150 &&
    tastingCoffee.elevationM <= 3500
  ) {
    return Math.round(tastingCoffee.elevationM);
  }
  const bagClsMeters = mapElevationClassToFallbackMeters(bag?.elevationClass);
  if (bagClsMeters !== null) return bagClsMeters;
  const tastClsMeters = mapElevationClassToFallbackMeters(
    tastingCoffee?.elevationClass,
  );
  if (tastClsMeters !== null) return tastClsMeters;

  const country = resolveCanonicalCountry(bag, tastingCoffee);
  if (country) {
    const entry = findOriginCatalogEntry(country);
    if (entry) {
      return Math.round(
        (entry.typicalElevationM[0] + entry.typicalElevationM[1]) / 2,
      );
    }
  }
  return null;
}

/**
 * Classify an elevation in meters (`150..3,500 m`) into one of the 5 Elevation Mountain strata.
 */
export function classifyElevationBandId(
  elevationM: number | null | undefined,
): ElevationBandId | null {
  if (
    typeof elevationM !== 'number' ||
    !Number.isFinite(elevationM) ||
    elevationM < 150 ||
    elevationM > 3500
  ) {
    return null;
  }
  if (elevationM < 1200) return 'low_under_1200';
  if (elevationM < 1500) return 'mid_1200_1500';
  if (elevationM < 1800) return 'high_1500_1800';
  if (elevationM < 2000) return 'shg_1800_2000';
  return 'cloud_2000_plus';
}

/**
 * Map a `0..100` SCA / CVA cupping score linearly onto a unified `1.0..5.0` star-equivalent
 * (`CVA 60 -> 2.0★`, `CVA 83.33 -> 4.0★`, `CVA 95 -> 5.0★`, clamped `1.0..5.0`).
 */
export function cvaToStarEquivalent(cvaScore: number): number {
  if (!Number.isFinite(cvaScore)) return 3.6;
  return clamp(2.0 + ((cvaScore - 60) / 35) * 3.0, 1.0, 5.0);
}

/**
 * Convert any `TastingRecord` onto a single consistent `1.0..5.0` star-equivalent scale (`BT-217.2`)
 * so Quick-Taste `★` ratings and SCA CVA sheets compete on identical footing without `+9 pt` scale bias.
 */
export function computeTastingStarEquivalent(t: TastingRecord): number {
  if (
    typeof t.quick.ratingStars === 'number' &&
    Number.isFinite(t.quick.ratingStars) &&
    t.quick.ratingStars > 0
  ) {
    return clamp(t.quick.ratingStars, 1.0, 5.0);
  }
  const cva = extractTastingCvaScore0to100(t);
  if (cva !== null) {
    return cvaToStarEquivalent(cva);
  }
  return clamp(computeTastingEnjoyment0to100(t) / 20, 1.0, 5.0);
}

function extractTastingCvaScore0to100(t: TastingRecord): number | null {
  if (
    typeof t.cva.totalScore === 'number' &&
    Number.isFinite(t.cva.totalScore) &&
    t.cva.totalScore > 0
  ) {
    return round1(clamp(t.cva.totalScore, 0, 100));
  }
  const hasCvaSections = [
    t.cva.fragrance,
    t.cva.aroma,
    t.cva.fragranceAroma,
    t.cva.flavor,
    t.cva.aftertaste,
    t.cva.acidity,
    t.cva.body,
    t.cva.overall,
  ].some((n) => typeof n === 'number' && Number.isFinite(n) && n > 0);
  if (hasCvaSections && t.scoreKind !== 'quick') {
    const computed = computeCvaTotal(t.cva, t.scoreKind).totalScore;
    if (Number.isFinite(computed) && computed > 0) {
      return round1(clamp(computed, 0, 100));
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// 2. Workspace Filtering (`filterAnalyticsWorkspace`)
// ---------------------------------------------------------------------------

export interface FilteredAnalyticsWorkspace {
  coffees: CoffeeBag[];
  tastings: TastingRecord[];
  shopDrinks: ShopDrinkRecord[];
  targetBag: CoffeeBag | null;
}

export function filterAnalyticsWorkspace(
  input: {
    coffees: readonly CoffeeBag[];
    tastings: readonly TastingRecord[];
    shopDrinks?: readonly ShopDrinkRecord[];
    activeCoffeeId?: string | null;
  },
  filter: TasteAnalyticsFilter = {},
): FilteredAnalyticsWorkspace {
  const nowMs =
    parseIsoDayMs(filter.now) ??
    Date.UTC(
      new Date().getUTCFullYear(),
      new Date().getUTCMonth(),
      new Date().getUTCDate(),
    );

  const bagByKey = new Map<string, CoffeeBag>();
  const bagById = new Map<string, CoffeeBag>();
  for (const bag of input.coffees) {
    const k = normalizeCoffeeIdentityKey(bag.roaster, bag.name);
    if (k !== '||') bagByKey.set(k, bag);
    bagById.set(bag.id.trim().toLowerCase(), bag);
    bagById.set(bag.coffeeId.trim().toLowerCase(), bag);
    for (const lid of bag.legacyCoffeeIds ?? []) {
      bagById.set(lid.trim().toLowerCase(), bag);
    }
  }

  const wantedCid = (filter.coffeeId ?? '').trim().toLowerCase();
  const preferredActiveCid = (
    filter.activeCoffeeId ??
    input.activeCoffeeId ??
    ''
  )
    .trim()
    .toLowerCase();
  const explicitFilterBag = wantedCid ? bagById.get(wantedCid) ?? null : null;
  const targetBagIdentityKey = explicitFilterBag
    ? normalizeCoffeeIdentityKey(
        explicitFilterBag.roaster,
        explicitFilterBag.name,
      )
    : '';
  const targetBagIdSet = new Set<string>();
  if (wantedCid) targetBagIdSet.add(wantedCid);
  if (explicitFilterBag) {
    targetBagIdSet.add(explicitFilterBag.id.trim().toLowerCase());
    targetBagIdSet.add(explicitFilterBag.coffeeId.trim().toLowerCase());
    for (const lid of explicitFilterBag.legacyCoffeeIds ?? []) {
      targetBagIdSet.add(lid.trim().toLowerCase());
    }
  }

  const roasterNorm = normalizeCoffeeSearchText(filter.roaster);
  const originNorm = normalizeCoffeeSearchText(filter.origin);
  const regionNorm = normalizeCoffeeSearchText(filter.region);
  const elevationBandFilter =
    filter.elevationBand && filter.elevationBand !== 'all'
      ? filter.elevationBand
      : null;
  const flavorNorm = normalizeCoffeeSearchText(filter.flavorNote);
  const matchedFlavorFamilyId = flavorNorm
    ? (FLAVOR_WHEEL_FAMILIES.find(
        (f) =>
          f.id.toLowerCase() === (filter.flavorNote ?? '').trim().toLowerCase() ||
          normalizeCoffeeSearchText(f.label) === flavorNorm,
      )?.id ?? null)
    : null;
  const scoreModeFilter =
    filter.scoreMode && filter.scoreMode !== 'all' ? filter.scoreMode : null;
  const processFilter =
    filter.process && filter.process !== 'all' ? filter.process : null;
  const roastFilter =
    filter.roastLevel && filter.roastLevel !== 'all' ? filter.roastLevel : null;
  const methodFilter =
    filter.methodId && filter.methodId !== 'all' ? filter.methodId : null;
  const rangeDays =
    filter.dateRangeDays !== undefined &&
    Number.isFinite(filter.dateRangeDays) &&
    filter.dateRangeDays > 0
      ? filter.dateRangeDays
      : null;

  const notesMatchFlavorFilter = (rawNotes: ReadonlyArray<string | undefined>): boolean => {
    if (!flavorNorm) return true;
    const joinedNorm = normalizeCoffeeSearchText(
      rawNotes.filter(Boolean).join(' '),
    );
    if (joinedNorm.includes(flavorNorm)) return true;
    if (matchedFlavorFamilyId) {
      for (const note of splitSensoryNotesList(rawNotes)) {
        if (matchNoteToFlavorFamilies(note).includes(matchedFlavorFamilyId)) {
          return true;
        }
      }
    }
    return false;
  };

  const filteredTastings = input.tastings.filter((t) => {
    const tKey = normalizeCoffeeIdentityKey(
      t.coffee.roaster,
      t.coffee.coffeeName,
    );
    const linkedBag =
      bagById.get(t.coffeeId.trim().toLowerCase()) ?? bagByKey.get(tKey);

    if (wantedCid) {
      const cidMatch =
        targetBagIdSet.has(t.coffeeId.trim().toLowerCase()) ||
        (targetBagIdentityKey !== '' && tKey === targetBagIdentityKey);
      if (!cidMatch) return false;
    }

    if (roasterNorm) {
      const rNorm = normalizeCoffeeSearchText(
        t.coffee.roaster || linkedBag?.roaster || '',
      );
      if (!rNorm.includes(roasterNorm)) return false;
    }

    if (originNorm) {
      const oNorm = normalizeCoffeeSearchText(
        [
          t.coffee.origin,
          canonicalizeOriginCountry(t.coffee.origin),
          t.coffee.region,
          linkedBag?.origin,
          linkedBag ? canonicalizeOriginCountry(linkedBag.origin) : '',
          linkedBag?.region,
          resolveCanonicalCountry(linkedBag, t.coffee),
        ]
          .filter(Boolean)
          .join(' '),
      );
      if (!oNorm.includes(originNorm)) return false;
    }

    if (regionNorm) {
      const resolvedCountry = resolveCanonicalCountry(linkedBag, t.coffee);
      const resolvedReg = resolveCleanRegion(linkedBag, t.coffee);
      const regHaystack = normalizeCoffeeSearchText(
        [
          resolvedCountry && resolvedReg
            ? `${resolvedCountry} ${resolvedReg}`
            : '',
          t.coffee.region,
          splitCombinedOriginAndRegion(t.coffee.origin)?.region,
          linkedBag?.region,
          linkedBag ? splitCombinedOriginAndRegion(linkedBag.origin)?.region : '',
          !resolvedReg ? resolvedCountry : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
      if (!regHaystack.includes(regionNorm)) return false;
    }

    if (elevationBandFilter) {
      const elevM = inferCoffeeElevationMeters(linkedBag, t.coffee);
      if (classifyElevationBandId(elevM) !== elevationBandFilter) return false;
    }

    if (flavorNorm) {
      const hasFlavor = notesMatchFlavorFilter([
        ...t.quick.flavorsLiked,
        ...t.cva.flavorWords.fragranceAroma,
        ...t.cva.flavorWords.flavor,
        ...t.cva.flavorWords.aftertaste,
        ...t.cva.flavorWords.acidity,
        ...t.cva.flavorWords.body,
        ...(linkedBag?.bagNotes ?? []),
        linkedBag?.bagNotesRaw,
        t.coffee.bagNotesRaw,
      ]);
      if (!hasFlavor) return false;
    }

    if (scoreModeFilter === 'quick_stars') {
      if (!((t.quick.ratingStars ?? 0) > 0)) return false;
    } else if (scoreModeFilter === 'sca_cva') {
      const hasCva =
        (t.cva.totalScore ?? 0) > 0 ||
        t.mode === 'cva' ||
        extractTastingCvaScore0to100(t) !== null;
      if (!hasCva) return false;
    } else if (scoreModeFilter === 'measured_tds') {
      if (!isTastingMeasuredTds(t)) return false;
    }

    if (processFilter) {
      const proc =
        t.coffee.process !== 'unknown'
          ? t.coffee.process
          : linkedBag?.process ?? 'unknown';
      if (proc !== processFilter) return false;
    }

    if (roastFilter) {
      const rl =
        t.coffee.roastLevel !== 'unknown'
          ? t.coffee.roastLevel
          : linkedBag?.roastLevel ?? 'unknown';
      if (rl !== roastFilter) return false;
    }

    if (methodFilter && t.brew.methodId !== methodFilter) {
      return false;
    }

    if (filter.onlyGold && !isGoldTasting(t)) {
      return false;
    }

    if (rangeDays !== null) {
      const tMs = parseIsoDayMs(t.cuppingDate || t.savedAt);
      if (tMs === null) return false;
      const ageDays = Math.round((nowMs - tMs) / 86_400_000);
      if (ageDays < -1 || ageDays > rangeDays) return false;
    }

    return true;
  });

  const activeBagKeysFromTastings = new Set<string>();
  for (const t of filteredTastings) {
    const k = normalizeCoffeeIdentityKey(t.coffee.roaster, t.coffee.coffeeName);
    if (k !== '||') activeBagKeysFromTastings.add(k);
    activeBagKeysFromTastings.add(t.coffeeId.trim().toLowerCase());
  }

  const hasBrewSpecificFilter =
    methodFilter !== null ||
    rangeDays !== null ||
    Boolean(filter.onlyGold) ||
    scoreModeFilter !== null;

  const filteredCoffees = input.coffees.filter((bag) => {
    const bKey = normalizeCoffeeIdentityKey(bag.roaster, bag.name);
    const matchedViaTasting =
      activeBagKeysFromTastings.has(bKey) ||
      activeBagKeysFromTastings.has(bag.id.trim().toLowerCase()) ||
      activeBagKeysFromTastings.has(bag.coffeeId.trim().toLowerCase()) ||
      (bag.legacyCoffeeIds ?? []).some((lid) =>
        activeBagKeysFromTastings.has(lid.trim().toLowerCase()),
      );

    if (wantedCid) {
      const cidMatch =
        targetBagIdSet.has(bag.id.trim().toLowerCase()) ||
        targetBagIdSet.has(bag.coffeeId.trim().toLowerCase()) ||
        (bag.legacyCoffeeIds ?? []).some((lid) =>
          targetBagIdSet.has(lid.trim().toLowerCase()),
        ) ||
        (targetBagIdentityKey !== '' && bKey === targetBagIdentityKey);
      if (!cidMatch) return false;
    }
    if (roasterNorm && !normalizeCoffeeSearchText(bag.roaster).includes(roasterNorm)) {
      return false;
    }
    if (
      originNorm &&
      !normalizeCoffeeSearchText(
        [
          bag.origin,
          canonicalizeOriginCountry(bag.origin),
          bag.region,
          resolveCanonicalCountry(bag, null),
        ]
          .filter(Boolean)
          .join(' '),
      ).includes(originNorm)
    ) {
      return false;
    }
    if (regionNorm) {
      const bagCountry = resolveCanonicalCountry(bag, null);
      const bagReg = resolveCleanRegion(bag, null);
      const bagRegNorm = normalizeCoffeeSearchText(
        [
          bagCountry && bagReg ? `${bagCountry} ${bagReg}` : '',
          bag.region,
          splitCombinedOriginAndRegion(bag.origin)?.region,
          !bagReg ? bagCountry : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
      if (!bagRegNorm.includes(regionNorm) && !matchedViaTasting) return false;
    }
    if (elevationBandFilter) {
      const bagElevM = inferCoffeeElevationMeters(bag, null);
      if (
        classifyElevationBandId(bagElevM) !== elevationBandFilter &&
        !matchedViaTasting
      ) {
        return false;
      }
    }
    if (flavorNorm) {
      const bagHasFlavor = notesMatchFlavorFilter([
        ...(bag.bagNotes ?? []),
        bag.bagNotesRaw,
      ]);
      if (!bagHasFlavor && !matchedViaTasting) return false;
    }
    if (processFilter && bag.process !== processFilter) return false;
    if (roastFilter && bag.roastLevel !== roastFilter) return false;
    if (filter.onlyGold) {
      const bagIsGold =
        Boolean(bag.goldLockedTastingId) ||
        (bag.bestRatingStars ?? 0) >= 4.5 ||
        (bag.bestCvaScore ?? 0) >= 87 ||
        matchedViaTasting;
      if (!bagIsGold) return false;
    }
    if (hasBrewSpecificFilter && !matchedViaTasting) {
      return false;
    }
    return true;
  });

  const rawShops = input.shopDrinks ?? [];
  const filteredShopDrinks = rawShops.filter((d) => {
    if (!d.shop.trim() && !d.drink.trim()) return false;
    if (rangeDays !== null) {
      const dMs = parseIsoDayMs(d.date);
      if (dMs === null) return false;
      const ageDays = Math.round((nowMs - dMs) / 86_400_000);
      if (ageDays < -1 || ageDays > rangeDays) return false;
    }
    return true;
  });

  let resolvedTargetBag: CoffeeBag | null = explicitFilterBag;
  if (!resolvedTargetBag && preferredActiveCid) {
    resolvedTargetBag =
      filteredCoffees.find(
        (b) =>
          b.id.trim().toLowerCase() === preferredActiveCid ||
          b.coffeeId.trim().toLowerCase() === preferredActiveCid ||
          (b.legacyCoffeeIds ?? []).some(
            (lid) => lid.trim().toLowerCase() === preferredActiveCid,
          ),
      ) ??
      bagById.get(preferredActiveCid) ??
      null;
  }
  if (!resolvedTargetBag) {
    resolvedTargetBag =
      filteredCoffees.length > 0 ? filteredCoffees[0]! : null;
  }

  return {
    coffees: filteredCoffees,
    tastings: filteredTastings,
    shopDrinks: filteredShopDrinks,
    targetBag: resolvedTargetBag,
  };
}

// ---------------------------------------------------------------------------
// 3. Sensory Flavor Profile Radar & 9-Family Breakdown
// ---------------------------------------------------------------------------

const FAMILY_SYNONYM_MAP: ReadonlyArray<readonly [string, RegExp]> = [
  [
    'fruity',
    /\b(?:fruit|fruity|berry|berries|blueberry|strawberry|raspberry|blackberry|blackcurrant|currant|cassis|cranberry|cherry|peach|white peach|apricot|nectarine|plum|mango|papaya|passion\s*fruit|pineapple|guava|lychee|melon|apple|honeycrisp|fuji|gala|pear|grape|citrus|lemon|lime|bergamot|orange|tangerine|mandarin|grapefruit|yuzu|raisin|fig|date|tropical|stone\s*fruit|jammy|juicy)\b/i,
  ],
  [
    'floral',
    /\b(?:floral|flower|blossom|jasmine|honeysuckle|rose|lavender|chamomile|hibiscus|violet|lilac|elderflower|neroli|earl grey|black tea|white tea|oolong|florals)\b/i,
  ],
  [
    'sweet',
    /\b(?:sweet|brown sugar|cane sugar|caramel|honey|maple|molasses|vanilla|toffee|butterscotch|panela|piloncillo|marshmallow|nougat|praline|syrupy|candy|custard|cream)\b/i,
  ],
  [
    'nutty_cocoa',
    /\b(?:chocolate|dark chocolate|milk chocolate|cocoa|cacao|fudge|mocha|nut|nutty|hazelnut|almond|peanut|walnut|pecan|pistachio|cashew|macadamia|marzipan)\b/i,
  ],
  [
    'spices',
    /\b(?:spice|spiced|spicy|cinnamon|cardamom|clove|nutmeg|anise|star anise|pepper|ginger|allspice|chai|coriander)\b/i,
  ],
  [
    'roasted',
    /\b(?:roast|roasted|roasty|toast|toasted|malt|malty|graham|biscuit|pastry|cereal|grain|smoky|smoke|ash|ashy|burnt|tobacco|pipe tobacco|cedar|char)\b/i,
  ],
  [
    'green_vegetative',
    /\b(?:herbal|herb|herbaceous|mint|spearmint|peppermint|sage|lemongrass|thyme|basil|green tea|matcha|grassy|grass|vegetal|peapod|hay|straw|olive|savory|pine|eucalyptus)\b/i,
  ],
  [
    'sour_fermented',
    /\b(?:wine|winey|red wine|white wine|boozy|rum|whiskey|whisky|brandy|cognac|champagne|sangria|cider|kombucha|ferment|fermented|funky|overripe|vinegar|vinegary|tart|tangy|lactic)\b/i,
  ],
  [
    'other',
    /\b(?:earthy|earth|wood|woody|oak|papery|paper|cardboard|metallic|mineral|salty|umami|musty|leathery|leather|astringent)\b/i,
  ],
];

const SENSORY_DEFECT_OR_FRICTION_NOTE_RE =
  /^(?:drying|dry|astringent|papery|paper|cardboard|woody|wood|stale|flat|hollow|watery|thin|harsh|bitter|sour|metallic|ashy|ash|burnt|char|medicinal|rubbery|musty|moldy|grassy|under-?ripe|phenolic|acrid|chalky|gritty|muddy)$/i;

const TITLE_CASE_MINOR_WORDS = new Set(['and', 'of', 'in', 'with', 'a', 'the']);

/**
 * Split raw or array note strings across commas, semicolons, slashes, bullets, AND
 * sentence-period separators (e.g. `"Jasmine. Honeycrisp. Cardamom."` -> 3 distinct notes).
 */
export function splitSensoryNotesList(
  inputs: ReadonlyArray<string | undefined>,
): string[] {
  const out: string[] = [];
  for (const raw of inputs) {
    if (!raw) continue;
    const parts = raw.split(/[,;\n/|•]+|\.(?=\s+\p{L})|\.+$/u);
    for (const part of parts) {
      const cleaned = part.replace(/^[\s.,;:!?-]+|[\s.,;:!?-]+$/g, '').trim();
      if (cleaned) out.push(cleaned);
    }
  }
  return out;
}

/**
 * Format a sensory descriptor in clean Title Case (`"BLACKBERRY"` -> `"Blackberry"`,
 * `"DARK CHOCOLATE"` -> `"Dark Chocolate"`, `"cherry"` -> `"Cherry"`).
 */
export function formatSensoryNoteDisplay(rawNote: string): string {
  const cleaned = rawNote
    .replace(/^[\s.,;:!?-]+|[\s.,;:!?-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';

  return cleaned
    .split(' ')
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && TITLE_CASE_MINOR_WORDS.has(lower)) {
        return lower;
      }
      return lower
        .split('-')
        .map((seg) =>
          seg.length > 0 ? seg.charAt(0).toUpperCase() + seg.slice(1) : seg,
        )
        .join('-');
    })
    .join(' ');
}

function isSensoryDefectOrFrictionNote(note: string): boolean {
  const cleaned = note.replace(/^[\s.,;:!?-]+|[\s.,;:!?-]+$/g, '').trim();
  return SENSORY_DEFECT_OR_FRICTION_NOTE_RE.test(cleaned);
}

/**
 * Map a raw tasting note string into one or more of the 9 SCA `FLAVOR_WHEEL_FAMILIES` IDs.
 */
export function matchNoteToFlavorFamilies(note: string): string[] {
  const cleaned = note.trim();
  if (!cleaned) return [];
  const matched: string[] = [];

  for (const fam of FLAVOR_WHEEL_FAMILIES) {
    if (
      fam.notes.some(
        (w) => w.toLowerCase() === cleaned.toLowerCase(),
      )
    ) {
      matched.push(fam.id);
    }
  }

  for (const [famId, re] of FAMILY_SYNONYM_MAP) {
    if (!matched.includes(famId) && re.test(cleaned)) {
      matched.push(famId);
    }
  }

  return matched;
}

const QUICK_AREA_TO_0_100: Record<QuickAreaRating, number> = {
  good: 88,
  okay: 58,
  notgood: 22,
};

function normalizeCvaSectionTo100(
  val: number | undefined,
  isLegacy10Scale: boolean,
): number | null {
  if (val === undefined || !Number.isFinite(val)) return null;
  if (isLegacy10Scale || val > 9.01) {
    // Legacy SCA 2004 6.0-10.0 scale (6.0 -> 25, 8.0 -> 75, 9.0 -> 90, 10.0 -> 100)
    return clamp(round1(((val - 5.0) / 5.0) * 100), 0, 100);
  }
  // Official SCA 2024 CVA Affective 1-9 hedonic scale (1 -> 0, 5 -> 50, 7 -> 75, 9 -> 100)
  return clamp(round1(((val - 1.0) / 8.0) * 100), 0, 100);
}

function buildBagFamilyVector0to100(bag: CoffeeBag, bagTastings: readonly TastingRecord[]): number[] {
  const weights = new Map<string, number>();
  for (const fam of FLAVOR_WHEEL_FAMILIES) weights.set(fam.id, 0);

  const rawNotes = splitSensoryNotesList([
    ...(bag.bagNotes ?? []),
    bag.bagNotesRaw,
  ]);

  const seenBagNotes = new Set<string>();
  rawNotes.forEach((n, idx) => {
    const key = n.toLowerCase();
    if (seenBagNotes.has(key) || isSensoryDefectOrFrictionNote(n)) return;
    seenBagNotes.add(key);
    const boost = idx === 0 ? 1.35 : 1.0;
    for (const famId of matchNoteToFlavorFamilies(n)) {
      weights.set(famId, (weights.get(famId) ?? 0) + 3.0 * boost);
    }
  });

  for (const t of bagTastings) {
    const seenInCup = new Set<string>();
    const tastingWords = splitSensoryNotesList([
      ...t.quick.flavorsLiked,
      ...t.cva.flavorWords.fragranceAroma,
      ...t.cva.flavorWords.flavor,
      ...t.cva.flavorWords.aftertaste,
      ...t.cva.flavorWords.acidity,
    ]);
    for (const w of tastingWords) {
      const key = formatSensoryNoteDisplay(w).toLowerCase();
      if (!key || seenInCup.has(key) || isSensoryDefectOrFrictionNote(w)) continue;
      seenInCup.add(key);
      for (const famId of matchNoteToFlavorFamilies(w)) {
        weights.set(famId, (weights.get(famId) ?? 0) + 1.5);
      }
    }
  }

  // Gentle botanical process/roast priors so bags with sparse notes still render an honest polygon
  if (
    bag.process === 'anaerobic' ||
    bag.process === 'carbonic' ||
    bag.process === 'co_ferment' ||
    bag.process === 'thermal_shock'
  ) {
    weights.set('sour_fermented', (weights.get('sour_fermented') ?? 0) + 2.2);
    weights.set('fruity', (weights.get('fruity') ?? 0) + 1.6);
  } else if (bag.process === 'natural') {
    weights.set('fruity', (weights.get('fruity') ?? 0) + 2.2);
    weights.set('sweet', (weights.get('sweet') ?? 0) + 1.2);
  } else if (bag.process === 'honey') {
    weights.set('sweet', (weights.get('sweet') ?? 0) + 2.0);
    weights.set('fruity', (weights.get('fruity') ?? 0) + 1.4);
  } else if (bag.process === 'wet_hulled') {
    weights.set('green_vegetative', (weights.get('green_vegetative') ?? 0) + 1.8);
    weights.set('spices', (weights.get('spices') ?? 0) + 1.4);
    weights.set('other', (weights.get('other') ?? 0) + 1.2);
  } else if (bag.process === 'washed') {
    weights.set('floral', (weights.get('floral') ?? 0) + 1.2);
    weights.set('fruity', (weights.get('fruity') ?? 0) + 1.2);
  }

  if (bag.roastLevel === 'light' || bag.roastLevel === 'medium_light') {
    weights.set('fruity', (weights.get('fruity') ?? 0) + 1.0);
    weights.set('floral', (weights.get('floral') ?? 0) + 0.9);
  } else if (bag.roastLevel === 'medium') {
    weights.set('sweet', (weights.get('sweet') ?? 0) + 1.2);
    weights.set('nutty_cocoa', (weights.get('nutty_cocoa') ?? 0) + 1.2);
  } else if (bag.roastLevel === 'medium_dark' || bag.roastLevel === 'dark') {
    weights.set('nutty_cocoa', (weights.get('nutty_cocoa') ?? 0) + 1.8);
    weights.set('roasted', (weights.get('roasted') ?? 0) + 2.0);
  }

  const vals = FLAVOR_WHEEL_FAMILIES.map((f) => weights.get(f.id) ?? 0);
  const maxVal = Math.max(...vals, 0);
  if (maxVal <= 0) {
    return FLAVOR_WHEEL_FAMILIES.map(() => 25);
  }
  return vals.map((v) => round1(clamp((v / maxVal) * 100, 0, 100)));
}

function buildPersonalPalateVector0to100(
  allCoffees: readonly CoffeeBag[],
  allTastings: readonly TastingRecord[],
): number[] {
  const weights = new Map<string, number>();
  for (const fam of FLAVOR_WHEEL_FAMILIES) weights.set(fam.id, 0);

  const bagByKey = new Map<string, CoffeeBag>();
  for (const b of allCoffees) {
    const k = normalizeCoffeeIdentityKey(b.roaster, b.name);
    if (k !== '||') bagByKey.set(k, b);
  }

  for (const t of allTastings) {
    const enjoyment = computeTastingEnjoyment0to100(t);
    const positiveWeight = enjoyment >= 85 ? 1.5 : enjoyment >= 72 ? 1.0 : 0.35;
    const seenPositiveInCup = new Set<string>();
    const seenDislikedInCup = new Set<string>();

    for (const liked of splitSensoryNotesList(t.quick.flavorsLiked)) {
      const key = formatSensoryNoteDisplay(liked).toLowerCase();
      if (!key || seenPositiveInCup.has(key) || isSensoryDefectOrFrictionNote(liked)) {
        continue;
      }
      seenPositiveInCup.add(key);
      for (const famId of matchNoteToFlavorFamilies(liked)) {
        weights.set(famId, (weights.get(famId) ?? 0) + 2.5 * positiveWeight);
      }
    }
    if (enjoyment >= 70) {
      const cvaWords = splitSensoryNotesList([
        ...t.cva.flavorWords.fragranceAroma,
        ...t.cva.flavorWords.flavor,
        ...t.cva.flavorWords.aftertaste,
        ...t.cva.flavorWords.acidity,
      ]);
      for (const w of cvaWords) {
        const key = formatSensoryNoteDisplay(w).toLowerCase();
        if (!key || seenPositiveInCup.has(key) || isSensoryDefectOrFrictionNote(w)) {
          continue;
        }
        seenPositiveInCup.add(key);
        for (const famId of matchNoteToFlavorFamilies(w)) {
          weights.set(famId, (weights.get(famId) ?? 0) + 1.4 * positiveWeight);
        }
      }
      const linked = bagByKey.get(
        normalizeCoffeeIdentityKey(t.coffee.roaster, t.coffee.coffeeName),
      );
      const seenBagInCup = new Set<string>();
      const bagNotes = splitSensoryNotesList([
        ...(linked?.bagNotes ?? []),
        linked ? linked.bagNotesRaw : t.coffee.bagNotesRaw,
      ]);
      for (const bn of bagNotes) {
        const key = formatSensoryNoteDisplay(bn).toLowerCase();
        if (!key || seenBagInCup.has(key) || isSensoryDefectOrFrictionNote(bn)) {
          continue;
        }
        seenBagInCup.add(key);
        for (const famId of matchNoteToFlavorFamilies(bn)) {
          weights.set(famId, (weights.get(famId) ?? 0) + 1.1 * positiveWeight);
        }
      }
    }
    for (const disliked of splitSensoryNotesList(t.quick.flavorsNotLiked)) {
      const key = formatSensoryNoteDisplay(disliked).toLowerCase();
      if (!key || seenDislikedInCup.has(key)) continue;
      seenDislikedInCup.add(key);
      for (const famId of matchNoteToFlavorFamilies(disliked)) {
        weights.set(
          famId,
          Math.max(0, (weights.get(famId) ?? 0) - 1.2),
        );
      }
    }
  }

  const vals = FLAVOR_WHEEL_FAMILIES.map((f) => weights.get(f.id) ?? 0);
  const maxVal = Math.max(...vals, 0);
  if (maxVal <= 0) {
    return FLAVOR_WHEEL_FAMILIES.map(() => 50);
  }
  return vals.map((v) => round1(clamp((v / maxVal) * 100, 0, 100)));
}

function cosineSimilarityPct(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length && i < b.length; i++) {
    dot += a[i]! * b[i]!;
    normA += a[i]! * a[i]!;
    normB += b[i]! * b[i]!;
  }
  if (normA <= 1e-9 || normB <= 1e-9) return 50;
  return Math.round(clamp((dot / Math.sqrt(normA * normB)) * 100, 0, 100));
}

export function buildSensoryRadarAndFamilies(
  coffees: readonly CoffeeBag[],
  tastings: readonly TastingRecord[],
  filter: TasteAnalyticsFilter = {},
): SensoryRadarAndFamiliesReport {
  const scoped = filterAnalyticsWorkspace({ coffees, tastings }, filter);

  // 1. 7-Axis Sensory Affective Radar
  const axisDefs: ReadonlyArray<{
    id: string;
    label: string;
    colorHex: string;
    extract: (t: TastingRecord) => { norm: number | null; raw: number | null };
  }> = [
    {
      id: 'fragrance_aroma',
      label: 'Fragrance & Aroma',
      colorHex: '#D4920A',
      extract: (t) => {
        const isLegacy =
          t.scoreKind === 'home_1cup' ||
          (t.cva.fragranceAroma !== undefined && t.cva.fragrance === undefined);
        const cvaVals = [t.cva.fragrance, t.cva.aroma, t.cva.fragranceAroma].filter(
          (n): n is number => n !== undefined && Number.isFinite(n),
        );
        if (cvaVals.length > 0) {
          const avg = cvaVals.reduce((a, b) => a + b, 0) / cvaVals.length;
          return { norm: normalizeCvaSectionTo100(avg, isLegacy), raw: round2(avg) };
        }
        if (t.quick.smell) {
          return { norm: QUICK_AREA_TO_0_100[t.quick.smell], raw: null };
        }
        return { norm: null, raw: null };
      },
    },
    {
      id: 'flavor',
      label: 'Flavor',
      colorHex: '#C4255C',
      extract: (t) => {
        const isLegacy =
          t.scoreKind === 'home_1cup' ||
          (t.cva.fragranceAroma !== undefined && t.cva.fragrance === undefined);
        if (t.cva.flavor !== undefined && Number.isFinite(t.cva.flavor)) {
          return {
            norm: normalizeCvaSectionTo100(t.cva.flavor, isLegacy),
            raw: round2(t.cva.flavor),
          };
        }
        if (t.quick.taste) {
          return { norm: QUICK_AREA_TO_0_100[t.quick.taste], raw: null };
        }
        return { norm: null, raw: null };
      },
    },
    {
      id: 'aftertaste',
      label: 'Aftertaste',
      colorHex: '#8E2965',
      extract: (t) => {
        const isLegacy =
          t.scoreKind === 'home_1cup' ||
          (t.cva.fragranceAroma !== undefined && t.cva.fragrance === undefined);
        if (t.cva.aftertaste !== undefined && Number.isFinite(t.cva.aftertaste)) {
          return {
            norm: normalizeCvaSectionTo100(t.cva.aftertaste, isLegacy),
            raw: round2(t.cva.aftertaste),
          };
        }
        if (t.quick.aftertaste) {
          return { norm: QUICK_AREA_TO_0_100[t.quick.aftertaste], raw: null };
        }
        return { norm: null, raw: null };
      },
    },
    {
      id: 'acidity',
      label: 'Acidity',
      colorHex: '#E05A1E',
      extract: (t) => {
        const isLegacy =
          t.scoreKind === 'home_1cup' ||
          (t.cva.fragranceAroma !== undefined && t.cva.fragrance === undefined);
        if (t.cva.acidity !== undefined && Number.isFinite(t.cva.acidity)) {
          return {
            norm: normalizeCvaSectionTo100(t.cva.acidity, isLegacy),
            raw: round2(t.cva.acidity),
          };
        }
        if (t.quick.acidity) {
          return { norm: QUICK_AREA_TO_0_100[t.quick.acidity], raw: null };
        }
        return { norm: null, raw: null };
      },
    },
    {
      id: 'sweetness',
      label: 'Sweetness',
      colorHex: '#E26D5A',
      extract: (t) => {
        const isLegacy =
          t.scoreKind === 'home_1cup' ||
          (t.cva.fragranceAroma !== undefined && t.cva.fragrance === undefined);
        if (
          !isLegacy &&
          t.cva.sweetness !== undefined &&
          Number.isFinite(t.cva.sweetness)
        ) {
          return {
            norm: normalizeCvaSectionTo100(t.cva.sweetness, false),
            raw: round2(t.cva.sweetness),
          };
        }
        if (t.quick.sweetness) {
          return { norm: QUICK_AREA_TO_0_100[t.quick.sweetness], raw: null };
        }
        if (
          isLegacy &&
          t.cva.sweetness !== undefined &&
          Number.isFinite(t.cva.sweetness)
        ) {
          return {
            norm: normalizeCvaSectionTo100(t.cva.sweetness, true),
            raw: round2(t.cva.sweetness),
          };
        }
        return { norm: null, raw: null };
      },
    },
    {
      id: 'body',
      label: 'Mouthfeel & Body',
      colorHex: '#2E5266',
      extract: (t) => {
        const isLegacy =
          t.scoreKind === 'home_1cup' ||
          (t.cva.fragranceAroma !== undefined && t.cva.fragrance === undefined);
        if (t.cva.body !== undefined && Number.isFinite(t.cva.body)) {
          return {
            norm: normalizeCvaSectionTo100(t.cva.body, isLegacy),
            raw: round2(t.cva.body),
          };
        }
        if (t.quick.body) {
          return { norm: QUICK_AREA_TO_0_100[t.quick.body], raw: null };
        }
        return { norm: null, raw: null };
      },
    },
    {
      id: 'overall',
      label: 'Overall',
      colorHex: '#147A5E',
      extract: (t) => {
        const isLegacy =
          t.scoreKind === 'home_1cup' ||
          (t.cva.fragranceAroma !== undefined && t.cva.fragrance === undefined);
        if (t.cva.overall !== undefined && Number.isFinite(t.cva.overall)) {
          return {
            norm: normalizeCvaSectionTo100(t.cva.overall, isLegacy),
            raw: round2(t.cva.overall),
          };
        }
        if (
          t.quick.ratingStars !== undefined &&
          Number.isFinite(t.quick.ratingStars) &&
          t.quick.ratingStars > 0
        ) {
          return {
            norm: clamp(round1((t.quick.ratingStars / 5) * 100), 0, 100),
            raw: round2(t.quick.ratingStars),
          };
        }
        return { norm: null, raw: null };
      },
    },
  ];

  const cvaAxes: SensoryRadarAxis[] = axisDefs.map((def) => {
    const norms: number[] = [];
    const raws: number[] = [];
    for (const t of scoped.tastings) {
      const res = def.extract(t);
      if (res.norm !== null) norms.push(res.norm);
      if (res.raw !== null) raws.push(res.raw);
    }
    return {
      id: def.id,
      label: def.label,
      score0to100:
        norms.length > 0
          ? round1(norms.reduce((a, b) => a + b, 0) / norms.length)
          : 0,
      rawAverage:
        raws.length > 0
          ? round2(raws.reduce((a, b) => a + b, 0) / raws.length)
          : null,
      sampleCount: norms.length,
      colorHex: def.colorHex,
    };
  });

  // 2. 9-Family Flavor Wheel Distribution & Top Note Frequencies
  const bagByLookup = new Map<string, CoffeeBag>();
  for (const b of coffees) {
    const k = normalizeCoffeeIdentityKey(b.roaster, b.name);
    if (k !== '||') bagByLookup.set(k, b);
    bagByLookup.set(b.id.trim().toLowerCase(), b);
    bagByLookup.set(b.coffeeId.trim().toLowerCase(), b);
    for (const lid of b.legacyCoffeeIds ?? []) {
      bagByLookup.set(lid.trim().toLowerCase(), b);
    }
  }

  const famAcc = new Map<
    string,
    {
      bagHits: number;
      likedHits: number;
      dislikedHits: number;
      notesCount: Map<string, { display: string; count: number }>;
      coffeeIds: Set<string>;
      tastingIds: Set<string>;
    }
  >();
  for (const fam of FLAVOR_WHEEL_FAMILIES) {
    famAcc.set(fam.id, {
      bagHits: 0,
      likedHits: 0,
      dislikedHits: 0,
      notesCount: new Map(),
      coffeeIds: new Set(),
      tastingIds: new Set(),
    });
  }

  const globalLikedNotes = new Map<
    string,
    { display: string; count: number; familyId: string; colorHex: string }
  >();
  const globalDislikedNotes = new Map<
    string,
    { display: string; count: number; familyId: string; colorHex: string }
  >();

  const colorByFam = new Map(
    FLAVOR_WHEEL_FAMILIES.map((f) => [f.id, f.colorHex]),
  );

  const recordFamilyNote = (
    famId: string,
    rawNote: string,
    kind: 'bag' | 'liked' | 'disliked',
    sourceIds?: { coffeeId?: string; tastingId?: string },
  ) => {
    const bucket = famAcc.get(famId);
    if (!bucket) return;
    const display = formatSensoryNoteDisplay(rawNote);
    const normKey = display.toLowerCase();
    if (!normKey) return;

    if (kind === 'bag') {
      bucket.bagHits++;
    } else if (kind === 'liked') {
      bucket.likedHits++;
    } else {
      bucket.dislikedHits++;
    }

    if (kind !== 'disliked') {
      const prev = bucket.notesCount.get(normKey);
      if (prev) prev.count++;
      else bucket.notesCount.set(normKey, { display, count: 1 });
      if (sourceIds?.coffeeId) bucket.coffeeIds.add(sourceIds.coffeeId);
      if (sourceIds?.tastingId) bucket.tastingIds.add(sourceIds.tastingId);
    }
  };

  const recordGlobalSentimentNote = (
    rawNote: string,
    sentiment: 'liked' | 'disliked',
    sourceIds?: { coffeeId?: string; tastingId?: string },
  ) => {
    const display = formatSensoryNoteDisplay(rawNote);
    if (!display) return;
    const fams = matchNoteToFlavorFamilies(display);
    const primaryFam = fams[0] ?? 'other';
    const hex = colorByFam.get(primaryFam) ?? '#475569';
    const key = display.toLowerCase();
    const targetMap =
      sentiment === 'liked' ? globalLikedNotes : globalDislikedNotes;
    const prev = targetMap.get(key);
    if (prev) {
      prev.count++;
    } else {
      targetMap.set(key, {
        display,
        count: 1,
        familyId: primaryFam,
        colorHex: hex,
      });
    }
    for (const famId of fams) {
      recordFamilyNote(famId, display, sentiment, sourceIds);
    }
  };

  for (const bag of scoped.coffees) {
    const bagNotes = splitSensoryNotesList([
      ...(bag.bagNotes ?? []),
      bag.bagNotesRaw,
    ]);
    const unique = new Set<string>();
    for (const note of bagNotes) {
      const display = formatSensoryNoteDisplay(note);
      const low = display.toLowerCase();
      if (!low || unique.has(low) || isSensoryDefectOrFrictionNote(display)) {
        continue;
      }
      unique.add(low);
      for (const famId of matchNoteToFlavorFamilies(display)) {
        recordFamilyNote(famId, display, 'bag', { coffeeId: bag.id });
      }
    }
  }

  for (const t of scoped.tastings) {
    const enjoyment = computeTastingEnjoyment0to100(t);
    const linkedBag =
      bagByLookup.get(t.coffeeId.trim().toLowerCase()) ??
      bagByLookup.get(
        normalizeCoffeeIdentityKey(t.coffee.roaster, t.coffee.coffeeName),
      );
    const resolvedCid = linkedBag?.id ?? t.coffeeId;
    const seenPositiveNotesInCup = new Set<string>();
    const seenDislikedNotesInCup = new Set<string>();

    const recordCupNote = (rawNote: string, sentiment: 'liked' | 'disliked') => {
      const display = formatSensoryNoteDisplay(rawNote);
      const key = display.toLowerCase();
      if (!key) return;
      if (
        seenPositiveNotesInCup.has(key) ||
        seenDislikedNotesInCup.has(key)
      ) {
        return;
      }
      if (sentiment === 'liked') {
        seenPositiveNotesInCup.add(key);
      } else {
        seenDislikedNotesInCup.add(key);
      }
      recordGlobalSentimentNote(display, sentiment, {
        coffeeId: resolvedCid,
        tastingId: t.id,
      });
    };

    for (const note of splitSensoryNotesList(t.quick.flavorsNotLiked)) {
      recordCupNote(note, 'disliked');
    }

    for (const note of splitSensoryNotesList(t.quick.flavorsLiked)) {
      if (isSensoryDefectOrFrictionNote(note)) {
        recordCupNote(note, 'disliked');
      } else {
        recordCupNote(note, 'liked');
      }
    }

    const cvaWordSections: ReadonlyArray<{
      words: readonly string[];
      sectionScore?: number;
    }> = [
      {
        words: t.cva.flavorWords.fragranceAroma,
        sectionScore:
          t.cva.fragrance ?? t.cva.aroma ?? t.cva.fragranceAroma,
      },
      { words: t.cva.flavorWords.flavor, sectionScore: t.cva.flavor },
      { words: t.cva.flavorWords.aftertaste, sectionScore: t.cva.aftertaste },
      { words: t.cva.flavorWords.acidity, sectionScore: t.cva.acidity },
      { words: t.cva.flavorWords.body, sectionScore: t.cva.body },
    ];

    for (const sec of cvaWordSections) {
      const lowSectionRating =
        sec.sectionScore !== undefined &&
        Number.isFinite(sec.sectionScore) &&
        sec.sectionScore < 6;
      for (const note of splitSensoryNotesList(sec.words)) {
        if (
          isSensoryDefectOrFrictionNote(note) ||
          lowSectionRating ||
          enjoyment < 68
        ) {
          recordCupNote(note, 'disliked');
        } else {
          recordCupNote(note, 'liked');
        }
      }
    }
  }

  const rawPosWeights = FLAVOR_WHEEL_FAMILIES.map((fam) => {
    const acc = famAcc.get(fam.id)!;
    // Tasted liked notes carry 1.5x weight over unread bag-label claims
    return acc.bagHits * 1.0 + acc.likedHits * 1.5;
  });
  const maxFamWeight = Math.max(...rawPosWeights, 0);
  const sumFamWeight = rawPosWeights.reduce((a, b) => a + b, 0);

  const flavorFamilies: FlavorFamilyDistributionItem[] =
    FLAVOR_WHEEL_FAMILIES.map((fam, idx) => {
      const acc = famAcc.get(fam.id)!;
      const w = rawPosWeights[idx]!;
      const topNotes = Array.from(acc.notesCount.values())
        .sort((a, b) => b.count - a.count || a.display.localeCompare(b.display))
        .slice(0, 5)
        .map((n) => ({ note: n.display, count: n.count }));
      return {
        familyId: fam.id,
        label: fam.label,
        colorHex: fam.colorHex,
        bagNoteHits: acc.bagHits,
        tastedLikedHits: acc.likedHits,
        tastedDislikedHits: acc.dislikedHits,
        score0to100:
          maxFamWeight > 0 ? round1((w / maxFamWeight) * 100) : 0,
        sharePct:
          sumFamWeight > 0 ? round1((w / sumFamWeight) * 100) : 0,
        topNotes,
        coffeeIds: Array.from(acc.coffeeIds),
        tastingIds: Array.from(acc.tastingIds),
      };
    });

  const topLikedNotes = Array.from(globalLikedNotes.values())
    .sort((a, b) => b.count - a.count || a.display.localeCompare(b.display))
    .slice(0, 12)
    .map((x) => ({
      note: x.display,
      count: x.count,
      familyId: x.familyId,
      colorHex: x.colorHex,
    }));

  const topDislikedNotes = Array.from(globalDislikedNotes.values())
    .sort((a, b) => b.count - a.count || a.display.localeCompare(b.display))
    .slice(0, 8)
    .map((x) => ({
      note: x.display,
      count: x.count,
      familyId: x.familyId,
      colorHex: x.colorHex,
    }));

  // 3. Personal Preference vs. Target Bag Overlay
  let currentBagOverlay: PalateVsBagOverlay | null = null;
  if (scoped.targetBag) {
    const bag = scoped.targetBag;
    const bagKey = normalizeCoffeeIdentityKey(bag.roaster, bag.name);
    const bagTastings = tastings.filter(
      (t) =>
        t.coffeeId.trim().toLowerCase() === bag.coffeeId.trim().toLowerCase() ||
        normalizeCoffeeIdentityKey(t.coffee.roaster, t.coffee.coffeeName) ===
          bagKey,
    );
    const personalPolygon0to100 = buildPersonalPalateVector0to100(
      coffees,
      tastings,
    );
    const bagPolygon0to100 = buildBagFamilyVector0to100(bag, bagTastings);
    const alignmentScorePct =
      tastings.length > 0
        ? cosineSimilarityPct(personalPolygon0to100, bagPolygon0to100)
        : 50;

    let summary: string;
    if (tastings.length === 0) {
      summary = `Brew and taste a cup or two of ${bag.name} and we will map how it fits the flavors you love most.`;
    } else if (alignmentScorePct >= 80) {
      summary = `${bag.name} sits right in your wheelhouse (${alignmentScorePct}% match with the flavor families you enjoy most).`;
    } else if (alignmentScorePct >= 58) {
      summary = `${bag.name} hits a sweet middle ground (${alignmentScorePct}% overlap with your usual favorites plus fresh contrast).`;
    } else {
      summary = `${bag.name} is a fun change of pace on your bar (${alignmentScorePct}% overlap with your usual shelf favorites).`;
    }

    currentBagOverlay = {
      coffeeId: bag.id,
      coffeeName: bag.name,
      roaster: bag.roaster,
      axes: FLAVOR_WHEEL_FAMILIES.map((f) => ({
        id: f.id,
        label: f.label,
        colorHex: f.colorHex,
      })),
      personalPolygon0to100,
      bagPolygon0to100,
      alignmentScorePct,
      summary,
    };
  }

  return {
    totalTastings: scoped.tastings.length,
    totalBags: scoped.coffees.length,
    cvaAxes,
    flavorFamilies,
    topLikedNotes,
    topDislikedNotes,
    currentBagOverlay,
  };
}

// ---------------------------------------------------------------------------
// 4. 2D Taste Balance Scatter & SCA Extraction Control Chart Dataset
// ---------------------------------------------------------------------------

const SYMPTOM_BALANCE_VECTORS: Record<
  DialInSymptomId,
  readonly [number, number]
> = {
  great: [0.0, 0.0],
  sour: [-0.62, -0.1],
  bitter: [0.62, 0.12],
  astringent: [0.72, 0.18],
  thin: [-0.18, -0.65],
  strong: [0.12, 0.68],
  hollow: [-0.42, -0.45],
  muted: [-0.15, -0.22],
  muddy: [0.32, 0.48],
  burnt: [0.78, 0.35],
  uneven: [0.28, -0.2],
  choked: [0.58, 0.38],
  gassy: [-0.35, -0.15],
  papery: [-0.1, -0.35],
  stale: [0.15, -0.25],
  notforme: [0.0, 0.0],
};

function classifyControlChartZone(
  methodId: LegacyRecordMethodId,
  tdsPct: number,
  eyPct: number,
  ratio: number,
): ControlChartZoneClass {
  if (methodId === 'espresso' || methodId === 'flair_58') {
    if (eyPct < 18) return 'under_extracted';
    if (eyPct > 22.5) return 'over_extracted';
    if (tdsPct < 7.5) return 'weak';
    if (tdsPct > 12.5) return 'strong';
    return 'espresso_ideal';
  }

  if (methodId === 'philips5500') {
    if (eyPct < 18) return 'under_extracted';
    if (eyPct > 23.5) return 'over_extracted';
    if (tdsPct >= 5.0 || ratio <= 4.5) {
      if (tdsPct < 5.0) return 'weak';
      if (tdsPct > 12.0) return 'strong';
      return 'espresso_ideal';
    }
    if (tdsPct < 1.35) return 'weak';
    if (tdsPct > 5.0) return 'strong';
    return 'concentrate_ideal';
  }

  const isConcentrate =
    methodId === 'moka' ||
    methodId === 'phin' ||
    methodId === 'turkish' ||
    methodId === 'cold' ||
    (methodId === 'aeropress' && ratio > 0 && ratio < 11.5);

  if (isConcentrate) {
    if (eyPct < 17.5) return 'under_extracted';
    if (eyPct > 22.5) return 'over_extracted';
    if (tdsPct < 1.65) return 'weak';
    if (tdsPct > 5.5) return 'strong';
    return 'concentrate_ideal';
  }

  const isImmersion =
    methodId === 'press' ||
    methodId === 'clever' ||
    methodId === 'switch' ||
    methodId === 'siphon' ||
    methodId === 'cupping';

  if (isImmersion) {
    if (eyPct < 18) return 'under_extracted';
    if (eyPct > 22) return 'over_extracted';
    if (tdsPct < 1.15) return 'weak';
    if (tdsPct > 1.6) return 'strong';
    return 'immersion_ideal';
  }

  // Classic SCA percolation filter target: 18-22% EY, 1.15-1.45% TDS
  if (eyPct < 18) return 'under_extracted';
  if (eyPct > 22) return 'over_extracted';
  if (tdsPct < 1.15) return 'weak';
  if (tdsPct > 1.45) return 'strong';
  return 'sca_ideal';
}

function estimateControlPointForTasting(t: TastingRecord): {
  tdsPct: number;
  eyPct: number;
  ratio: number;
  isMeasured: boolean;
} {
  // BT-158: Philips 5500 LatteGo super-automatic true multi-puck + bypass accounting
  if (t.brew.methodId === 'philips5500') {
    const hasMeasuredTds = isTastingMeasuredTds(t);
    const parsedPhilips = parseLegacyPhilipsTechniqueDetail(
      t.brew.techniqueDetail || t.brew.pourNotes || '',
      t.brew.outG,
      hasMeasuredTds ? t.brew.tdsPct : undefined,
      t.brew.grindSetting,
    );
    const doseG =
      t.brew.doseG !== undefined &&
      Number.isFinite(t.brew.doseG) &&
      t.brew.doseG > 0
        ? t.brew.doseG
        : parsedPhilips.doseG;
    const outG =
      t.brew.outG !== undefined &&
      Number.isFinite(t.brew.outG) &&
      t.brew.outG > 0
        ? t.brew.outG
        : t.brew.waterG !== undefined &&
            Number.isFinite(t.brew.waterG) &&
            t.brew.waterG > 0
          ? t.brew.waterG
          : parsedPhilips.effectiveBeverageOutG;
    const ratio =
      t.brew.ratio !== undefined &&
      Number.isFinite(t.brew.ratio) &&
      t.brew.ratio > 0
        ? round2(clamp(t.brew.ratio, 0.5, 40))
        : round2(clamp(outG / Math.max(1, doseG), 0.5, 40));

    if (hasMeasuredTds && t.brew.tdsPct !== undefined) {
      const tdsPct = round2(clamp(t.brew.tdsPct, 0.05, 28));
      const rawLoggedEy =
        t.brew.eyPct !== undefined &&
        Number.isFinite(t.brew.eyPct) &&
        t.brew.eyPct > 0 &&
        t.brew.eyPct <= 24.5
          ? t.brew.eyPct
          : t.brew.eyTotalPct !== undefined &&
              Number.isFinite(t.brew.eyTotalPct) &&
              t.brew.eyTotalPct > 0 &&
              t.brew.eyTotalPct <= 24.5
            ? t.brew.eyTotalPct
            : undefined;
      const eyPct =
        rawLoggedEy !== undefined
          ? round1(clamp(rawLoggedEy, 14.0, 23.4))
          : (parsedPhilips.estimatedEyPct ??
            round1(clamp((tdsPct * outG) / Math.max(1, doseG), 14.0, 23.4)));
      return { tdsPct, eyPct, ratio, isMeasured: true };
    }

    const symptom = t.dialIn.symptom || t.quick.symptom || '';
    let eyPct =
      t.brew.eyModelPct !== undefined &&
      Number.isFinite(t.brew.eyModelPct) &&
      t.brew.eyModelPct > 0
        ? t.brew.eyModelPct
        : 20.4;
    if (symptom === 'sour' || symptom === 'hollow') eyPct -= 2.0;
    else if (
      symptom === 'bitter' ||
      symptom === 'astringent' ||
      symptom === 'burnt'
    ) {
      eyPct += 1.8;
    }
    eyPct = round1(clamp(eyPct, 14, 23.4));
    const tdsPct = round2(
      clamp((eyPct * doseG) / Math.max(20, parsedPhilips.machineLiquidG), 1.1, 11.5),
    );
    return { tdsPct, eyPct, ratio, isMeasured: false };
  }

  const supported = isSupportedBrewMethodId(t.brew.methodId)
    ? getBrewMethod(t.brew.methodId)
    : null;
  const defaultRatio = supported?.defaultRatio ?? 16;
  const lrr = supported?.retentionRatio ?? 2.0;
  const physicsMode = supported?.extractionPhysics ?? 'percolation';

  const doseG =
    t.brew.doseG !== undefined &&
    Number.isFinite(t.brew.doseG) &&
    t.brew.doseG > 0
      ? t.brew.doseG
      : supported?.defaultDoseG ?? 18;
  const safeBrewRatio =
    t.brew.ratio !== undefined &&
    Number.isFinite(t.brew.ratio) &&
    t.brew.ratio > 0
      ? t.brew.ratio
      : null;
  const waterG =
    t.brew.waterG !== undefined &&
    Number.isFinite(t.brew.waterG) &&
    t.brew.waterG > 0
      ? t.brew.waterG
      : doseG * (safeBrewRatio ?? defaultRatio);
  const ratio =
    safeBrewRatio !== null
      ? round2(clamp(safeBrewRatio, 0.5, 40))
      : round2(clamp(waterG / Math.max(1, doseG), 0.5, 40));

  // Measured refractometer TDS% path (truthful: skips unmeasured physics guesses where tdsMeasured === false)
  if (isTastingMeasuredTds(t) && t.brew.tdsPct !== undefined) {
    const tdsPct = round2(clamp(t.brew.tdsPct, 0.05, 28));
    const rawLoggedEy =
      t.brew.eyPct !== undefined && Number.isFinite(t.brew.eyPct) && t.brew.eyPct > 0
        ? t.brew.eyPct
        : t.brew.eyTotalPct !== undefined &&
            Number.isFinite(t.brew.eyTotalPct) &&
            t.brew.eyTotalPct > 0
          ? t.brew.eyTotalPct
          : undefined;
    if (rawLoggedEy !== undefined) {
      return {
        tdsPct,
        eyPct: round1(clamp(rawLoggedEy, 2, 36)),
        ratio,
        isMeasured: true,
      };
    }
    const safeOutG =
      t.brew.outG !== undefined && Number.isFinite(t.brew.outG) && t.brew.outG > 0
        ? t.brew.outG
        : undefined;
    const calc = computeExtractionYield({
      methodId: isSupportedBrewMethodId(t.brew.methodId)
        ? t.brew.methodId
        : t.brew.methodId === 'cupping'
          ? 'press'
          : 'drip',
      doseG,
      waterG,
      beverageOutG: safeOutG,
      tdsPct,
    });
    return {
      tdsPct,
      eyPct: round1(clamp(calc.eyPct, 2, 36)),
      ratio,
      isMeasured: true,
    };
  }

  // Physics-modeled fallback path
  const symptom = t.dialIn.symptom || t.quick.symptom || '';
  const finiteLoggedEy = [
    t.brew.eyModelPct,
    t.brew.eyTotalPct,
    t.brew.eyPct,
  ].find((v): v is number => v !== undefined && Number.isFinite(v) && v > 0);
  let eyPct =
    finiteLoggedEy ??
    (supported
      ? (supported.targetEyRangePct[0] + supported.targetEyRangePct[1]) / 2
      : 19.8);

  if (finiteLoggedEy === undefined) {
    if (symptom === 'sour' || symptom === 'hollow') eyPct -= 2.1;
    else if (symptom === 'bitter' || symptom === 'astringent' || symptom === 'burnt')
      eyPct += 2.2;
    else if (symptom === 'choked') eyPct += 1.6;
  }
  eyPct = round1(clamp(eyPct, 11, 28));

  const eyFrac = eyPct / 100;
  let tdsFrac: number;
  if (t.brew.methodId === 'espresso') {
    const safeOutG =
      t.brew.outG !== undefined && Number.isFinite(t.brew.outG) && t.brew.outG > 0
        ? t.brew.outG
        : undefined;
    const shotRatio = safeOutG ? safeOutG / doseG : Math.max(1.2, ratio);
    tdsFrac = eyFrac / Math.max(1.0, shotRatio);
  } else if (physicsMode === 'immersion' || t.brew.methodId === 'cupping') {
    // Liang et al. (2021) Eq. 4 inverted: EY = (TDS / (1 - TDS)) * R  =>  TDS = EY / (R + EY)
    tdsFrac = eyFrac / Math.max(1.5, ratio + eyFrac);
  } else {
    // Exact percolation conservation of mass: TDS = EY / (EY + R - LRR)
    const denom = Math.max(1.2, eyFrac + ratio - lrr);
    tdsFrac = eyFrac / denom;
  }

  const tdsPct = round2(clamp(tdsFrac * 100, 0.4, 18));
  return { tdsPct, eyPct, ratio, isMeasured: false };
}

export function buildTasteBalanceScatterAndControlDataset(
  coffees: readonly CoffeeBag[],
  tastings: readonly TastingRecord[],
  filter: TasteAnalyticsFilter = {},
): TasteBalanceAndControlReport {
  const scoped = filterAnalyticsWorkspace({ coffees, tastings }, filter);

  const balancePoints: TasteBalancePoint[] = [];
  const controlPoints: ControlChartBrewPoint[] = [];

  const quadrantCounts = {
    sweetSpot: 0,
    sourWeak: 0,
    sourStrong: 0,
    bitterWeak: 0,
    bitterStrong: 0,
  };

  const sweetSpotRadius = 0.28;
  let centroidWeightSum = 0;
  let centroidXSum = 0;
  let centroidYSum = 0;
  let centroidCount = 0;

  let inIdealCount = 0;
  let measuredCount = 0;
  let modeledCount = 0;

  for (const t of scoped.tastings) {
    const enjoyment = computeTastingEnjoyment0to100(t);
    const control = estimateControlPointForTasting(t);
    const zoneClass = classifyControlChartZone(
      t.brew.methodId,
      control.tdsPct,
      control.eyPct,
      control.ratio,
    );

    const isIdealZone =
      zoneClass === 'sca_ideal' ||
      zoneClass === 'immersion_ideal' ||
      zoneClass === 'concentrate_ideal' ||
      zoneClass === 'espresso_ideal';

    if (isIdealZone) inIdealCount++;
    if (control.isMeasured) measuredCount++;
    else modeledCount++;

    controlPoints.push({
      tastingId: t.id,
      coffeeId: t.coffeeId,
      coffeeName: t.coffee.coffeeName,
      roaster: t.coffee.roaster,
      methodId: t.brew.methodId,
      cuppingDate: t.cuppingDate || t.savedAt.slice(0, 10),
      tdsPct: control.tdsPct,
      eyPct: control.eyPct,
      ratio: control.ratio,
      isMeasured: control.isMeasured,
      zoneClass,
      enjoyment0to100: enjoyment,
      locked: t.dialIn.locked,
    });

    // 2D Taste Balance coordinates [-1..+1] x [-1..+1]
    let extractionX = 0;
    let strengthY = 0;
    let source: TasteBalancePoint['source'] = 'symptom_inferred';

    const pad = t.cva.intensities?.padXY;
    if (
      pad &&
      Number.isFinite(pad[0]) &&
      Number.isFinite(pad[1])
    ) {
      extractionX = clamp(pad[0], -1, 1);
      strengthY = clamp(pad[1], -1, 1);
      source = 'cva_pad';
    } else if (control.isMeasured) {
      const spec = isSupportedBrewMethodId(t.brew.methodId)
        ? getBrewMethod(t.brew.methodId)
        : null;
      const targetEyMid = spec
        ? (spec.targetEyRangePct[0] + spec.targetEyRangePct[1]) / 2
        : 20.0;
      const targetTdsMid = spec
        ? (spec.targetTdsRangePct[0] + spec.targetTdsRangePct[1]) / 2
        : 1.3;
      const tdsHalfSpan =
        t.brew.methodId === 'espresso'
          ? 2.5
          : targetTdsMid > 1.8
            ? 0.9
            : 0.32;
      extractionX = clamp((control.eyPct - targetEyMid) / 3.5, -1, 1);
      strengthY = clamp((control.tdsPct - targetTdsMid) / tdsHalfSpan, -1, 1);
      source = 'measured_ey_tds';
    } else {
      const sym = (t.dialIn.symptom || t.quick.symptom || '') as
        | DialInSymptomId
        | '';
      if (sym && sym in SYMPTOM_BALANCE_VECTORS) {
        const vec = SYMPTOM_BALANCE_VECTORS[sym];
        extractionX = vec[0];
        strengthY = vec[1];
      }
      if (t.quick.vsBody === 'more') strengthY += 0.18;
      else if (t.quick.vsBody === 'less') strengthY -= 0.18;
      if (t.quick.vsAcidity === 'more') extractionX -= 0.15;
      else if (t.quick.vsAcidity === 'less') extractionX += 0.12;
      extractionX = clamp(extractionX, -1, 1);
      strengthY = clamp(strengthY, -1, 1);
    }

    extractionX = round2(extractionX);
    strengthY = round2(strengthY);

    const dist = Math.hypot(extractionX, strengthY);
    if (dist <= sweetSpotRadius) {
      quadrantCounts.sweetSpot++;
    } else if (extractionX < 0 && strengthY <= 0) {
      quadrantCounts.sourWeak++;
    } else if (extractionX < 0 && strengthY > 0) {
      quadrantCounts.sourStrong++;
    } else if (extractionX >= 0 && strengthY <= 0) {
      quadrantCounts.bitterWeak++;
    } else {
      quadrantCounts.bitterStrong++;
    }

    if (enjoyment >= 78 || t.dialIn.locked) {
      const w = Math.max(0.2, (enjoyment - 60) / 40) + (t.dialIn.locked ? 0.5 : 0);
      centroidXSum += extractionX * w;
      centroidYSum += strengthY * w;
      centroidWeightSum += w;
      centroidCount++;
    }

    balancePoints.push({
      tastingId: t.id,
      coffeeId: t.coffeeId,
      coffeeName: t.coffee.coffeeName,
      roaster: t.coffee.roaster,
      methodId: t.brew.methodId,
      cuppingDate: t.cuppingDate || t.savedAt.slice(0, 10),
      extractionX,
      strengthY,
      enjoyment0to100: enjoyment,
      ratingStars:
        t.quick.ratingStars !== undefined && Number.isFinite(t.quick.ratingStars)
          ? t.quick.ratingStars
          : undefined,
      cvaTotalScore:
        t.cva.totalScore !== undefined && Number.isFinite(t.cva.totalScore)
          ? t.cva.totalScore
          : undefined,
      symptom: t.dialIn.symptom || t.quick.symptom,
      locked: t.dialIn.locked,
      source,
    });
  }

  const totalCount = controlPoints.length;
  return {
    balancePoints,
    sweetSpotCentroid: {
      extractionX:
        centroidWeightSum > 0 ? round2(centroidXSum / centroidWeightSum) : 0,
      strengthY:
        centroidWeightSum > 0 ? round2(centroidYSum / centroidWeightSum) : 0,
      radius: sweetSpotRadius,
      sampleCount: centroidCount,
    },
    quadrantCounts,
    controlPoints,
    idealZoneSummary: {
      inIdealCount,
      totalCount,
      hitRatePct:
        totalCount > 0 ? round1((inIdealCount / totalCount) * 100) : 0,
      measuredCount,
      modeledCount,
    },
  };
}

// ---------------------------------------------------------------------------
// 5. Roast-Age Peak Curve, Dial-In Progression, Leaderboards & Café Passport
// ---------------------------------------------------------------------------

const ROAST_AGE_BUCKETS: ReadonlyArray<{
  bucketId: string;
  label: string;
  minDays: number;
  maxDays: number | null;
  midpointDays: number;
}> = [
  { bucketId: '0_3d', label: '0-3d Gassy', minDays: 0, maxDays: 3, midpointDays: 1.5 },
  { bucketId: '4_7d', label: '4-7d Opening', minDays: 4, maxDays: 7, midpointDays: 5.5 },
  { bucketId: '8_14d', label: '8-14d Peak Early', minDays: 8, maxDays: 14, midpointDays: 11 },
  { bucketId: '15_28d', label: '15-28d Prime', minDays: 15, maxDays: 28, midpointDays: 21.5 },
  { bucketId: '29_45d', label: '29-45d Mellow', minDays: 29, maxDays: 45, midpointDays: 37 },
  { bucketId: '46_plus', label: '46d+ Resting', minDays: 46, maxDays: null, midpointDays: 56 },
];

function resolveTastingRoastAgeDays(
  t: TastingRecord,
  linkedBag?: CoffeeBag,
): number | null {
  if (
    t.coffee.daysSinceRoast !== undefined &&
    Number.isFinite(t.coffee.daysSinceRoast) &&
    t.coffee.daysSinceRoast >= 0
  ) {
    return Math.round(t.coffee.daysSinceRoast);
  }
  const roastDate = t.coffee.roastDate || linkedBag?.roastDate;
  const brewDate = (t.cuppingDate || t.savedAt || '').slice(0, 10);
  if (!roastDate || !brewDate) return null;

  const freshness = computeCo2Freshness(
    roastDate,
    brewDate,
    t.coffee.isFrozen ?? linkedBag?.isFrozen,
    t.coffee.freezeDaysOffset ?? linkedBag?.freezeDaysOffset,
  );
  return freshness.days;
}

interface LeaderboardDrillAccumulator {
  label: string;
  scores: number[];
  starEquivalents: number[];
  goldCount: number;
  coffeeIds: Set<string>;
  tastingIds: Set<string>;
  stars: number[];
  cvaScores: number[];
  measuredTds: number[];
  flavorCounts: Map<string, { display: string; count: number }>;
}

function getOrCreateDrillAcc(
  groups: Map<string, LeaderboardDrillAccumulator>,
  key: string,
  label: string,
): LeaderboardDrillAccumulator {
  let acc = groups.get(key);
  if (!acc) {
    acc = {
      label,
      scores: [],
      starEquivalents: [],
      goldCount: 0,
      coffeeIds: new Set(),
      tastingIds: new Set(),
      stars: [],
      cvaScores: [],
      measuredTds: [],
      flavorCounts: new Map(),
    };
    groups.set(key, acc);
  }
  return acc;
}

function addFlavorsToDrillAcc(
  acc: LeaderboardDrillAccumulator,
  rawNotes: ReadonlyArray<string | undefined>,
): void {
  const seen = new Set<string>();
  for (const raw of splitSensoryNotesList(rawNotes)) {
    const display = formatSensoryNoteDisplay(raw);
    const low = display.toLowerCase();
    if (!low || seen.has(low) || isSensoryDefectOrFrictionNote(display)) {
      continue;
    }
    seen.add(low);
    const prev = acc.flavorCounts.get(low);
    if (prev) prev.count++;
    else acc.flavorCounts.set(low, { display, count: 1 });
  }
}

function recordTastingIntoDrillAcc(
  acc: LeaderboardDrillAccumulator,
  t: TastingRecord,
  enjoyment: number,
  gold: boolean,
  resolvedCoffeeId: string,
  linkedBag?: CoffeeBag,
): void {
  acc.scores.push(enjoyment);
  acc.starEquivalents.push(computeTastingStarEquivalent(t));
  if (gold) acc.goldCount++;
  acc.tastingIds.add(t.id);
  if (resolvedCoffeeId) acc.coffeeIds.add(resolvedCoffeeId);
  if (
    typeof t.quick.ratingStars === 'number' &&
    Number.isFinite(t.quick.ratingStars) &&
    t.quick.ratingStars > 0
  ) {
    acc.stars.push(t.quick.ratingStars);
  }
  const cva = extractTastingCvaScore0to100(t);
  if (cva !== null) acc.cvaScores.push(cva);
  if (isTastingMeasuredTds(t) && t.brew.tdsPct !== undefined) {
    acc.measuredTds.push(t.brew.tdsPct);
  }
  addFlavorsToDrillAcc(acc, [
    ...t.quick.flavorsLiked,
    ...t.cva.flavorWords.fragranceAroma,
    ...t.cva.flavorWords.flavor,
    ...t.cva.flavorWords.aftertaste,
    ...(linkedBag?.bagNotes ?? []),
    linkedBag?.bagNotesRaw,
    t.coffee.bagNotesRaw,
  ]);
}

function buildBayesianLeaderboard(
  groups: Map<string, LeaderboardDrillAccumulator>,
): CategoryWinRateEntry[] {
  // BT-217.2: Unified 1..5 star-equivalent Empirical-Bayes shrinkage (priorMeanStars = 3.60, priorWeight = 2.5)
  const priorMeanStars = 3.6;
  const priorWeight = 2.5;
  const ranked: Array<{ entry: CategoryWinRateEntry; exactBayesianStars: number }> =
    [];

  for (const [key, g] of groups.entries()) {
    const n = g.starEquivalents.length;
    // Exclude 0-cup unrated rows from winner leaderboards (pre-seeded shelf bags still enrich bagCount/coffeeIds on n >= 1 entries)
    if (n === 0) continue;

    const starSum = g.starEquivalents.reduce((a, b) => a + b, 0);
    const meanStarEq = starSum / n;
    const bayesianStars =
      (starSum + priorWeight * priorMeanStars) / (n + priorWeight);
    const topFlavors = Array.from(g.flavorCounts.values())
      .sort((a, b) => b.count - a.count || a.display.localeCompare(b.display))
      .slice(0, 4)
      .map((x) => x.display);

    ranked.push({
      exactBayesianStars: bayesianStars,
      entry: {
        key,
        label: g.label,
        brewCount: n,
        goldCount: g.goldCount,
        goldRatePct: round1((g.goldCount / n) * 100),
        rawMean0to100: round1(meanStarEq * 20),
        bayesianScore0to100: round1(bayesianStars * 20),
        coffeeIds: Array.from(g.coffeeIds),
        tastingIds: Array.from(g.tastingIds),
        bagCount: g.coffeeIds.size,
        meanStars:
          g.stars.length > 0
            ? round2(g.stars.reduce((a, b) => a + b, 0) / g.stars.length)
            : null,
        meanCvaScore:
          g.cvaScores.length > 0
            ? round1(
                g.cvaScores.reduce((a, b) => a + b, 0) / g.cvaScores.length,
              )
            : null,
        meanMeasuredTdsPct:
          g.measuredTds.length > 0
            ? round2(
                g.measuredTds.reduce((a, b) => a + b, 0) /
                  g.measuredTds.length,
              )
            : null,
        topFlavors,
      },
    });
  }

  return ranked
    .sort(
      (a, b) =>
        b.exactBayesianStars - a.exactBayesianStars ||
        b.entry.brewCount - a.entry.brewCount ||
        (b.entry.bagCount ?? 0) - (a.entry.bagCount ?? 0) ||
        a.entry.label.localeCompare(b.entry.label),
    )
    .map((x) => x.entry);
}

function buildCafePassportSummary(
  shopDrinks: readonly ShopDrinkRecord[],
): CafePassportSummary {
  const shopsSet = new Set<string>();
  const citiesSet = new Set<string>();
  const shopGroups = new Map<
    string,
    { shop: string; city: string; visits: number; prices: number[] }
  >();
  const drinkCounts = new Map<string, { drink: string; count: number }>();

  let totalSpend = 0;
  let pricedCount = 0;
  let orderAgainYes = 0;
  let orderAgainJudged = 0;
  let worthYes = 0;
  let worthJudged = 0;
  let favoriteCount = 0;
  let hotCount = 0;
  let icedCount = 0;

  for (const d of shopDrinks) {
    const shopTrim = d.shop.trim();
    const cityTrim = d.city.trim();
    const drinkTrim = (d.drink || d.menuName).trim();

    if (shopTrim) {
      const sKey = normalizeCoffeeSearchText(shopTrim);
      shopsSet.add(sKey);
      const grp = shopGroups.get(sKey);
      if (grp) {
        grp.visits++;
        if (d.price !== undefined && Number.isFinite(d.price) && d.price > 0) {
          grp.prices.push(d.price);
        }
      } else {
        shopGroups.set(sKey, {
          shop: shopTrim,
          city: cityTrim,
          visits: 1,
          prices:
            d.price !== undefined && Number.isFinite(d.price) && d.price > 0
              ? [d.price]
              : [],
        });
      }
    }

    if (cityTrim) {
      citiesSet.add(normalizeCoffeeSearchText(`${cityTrim} ${d.region}`));
    }

    if (drinkTrim) {
      const dKey = normalizeCoffeeSearchText(drinkTrim);
      const prev = drinkCounts.get(dKey);
      if (prev) prev.count++;
      else drinkCounts.set(dKey, { drink: drinkTrim, count: 1 });
    }

    if (d.price !== undefined && Number.isFinite(d.price) && d.price > 0) {
      totalSpend += d.price;
      pricedCount++;
    }

    const oa = d.orderAgain.trim().toLowerCase();
    if (oa === 'yes' || oa === 'true' || oa === 'y') {
      orderAgainYes++;
      orderAgainJudged++;
    } else if (oa === 'no' || oa === 'maybe' || oa === 'false') {
      orderAgainJudged++;
    }

    const wp = d.worthThePrice.trim().toLowerCase();
    if (wp === 'yes' || wp === 'true' || wp === 'y') {
      worthYes++;
      worthJudged++;
    } else if (wp === 'no' || wp === 'maybe' || wp === 'false') {
      worthJudged++;
    }

    const fav = d.favorite.trim().toLowerCase();
    if (fav === 'yes' || fav === 'true' || fav === '1' || fav === 'y') {
      favoriteCount++;
    }

    const temp = d.hotOrIced.trim().toLowerCase();
    if (temp.includes('ice') || temp.includes('cold')) icedCount++;
    else if (temp.includes('hot') || temp.includes('warm')) hotCount++;
  }

  const topShops = Array.from(shopGroups.values())
    .sort((a, b) => b.visits - a.visits || a.shop.localeCompare(b.shop))
    .slice(0, 6)
    .map((s) => ({
      shop: s.shop,
      city: s.city,
      visits: s.visits,
      avgPrice:
        s.prices.length > 0
          ? round2(s.prices.reduce((a, b) => a + b, 0) / s.prices.length)
          : null,
    }));

  const topDrinks = Array.from(drinkCounts.values())
    .sort((a, b) => b.count - a.count || a.drink.localeCompare(b.drink))
    .slice(0, 6);

  return {
    totalDrinks: shopDrinks.length,
    uniqueShops: shopsSet.size,
    uniqueCities: citiesSet.size,
    totalSpend: round2(totalSpend),
    meanPrice: pricedCount > 0 ? round2(totalSpend / pricedCount) : null,
    orderAgainRatePct:
      orderAgainJudged > 0
        ? round1((orderAgainYes / orderAgainJudged) * 100)
        : 0,
    worthThePriceRatePct:
      worthJudged > 0 ? round1((worthYes / worthJudged) * 100) : 0,
    favoriteCount,
    hotCount,
    icedCount,
    topShops,
    topDrinks,
  };
}

export function buildRoastAgeAndProgressionAnalytics(
  coffees: readonly CoffeeBag[],
  tastings: readonly TastingRecord[],
  shopDrinks: readonly ShopDrinkRecord[] = [],
  filter: TasteAnalyticsFilter = {},
): RoastAgeAndProgressionReport {
  const scoped = filterAnalyticsWorkspace(
    { coffees, tastings, shopDrinks },
    filter,
  );

  const bagByKey = new Map<string, CoffeeBag>();
  const bagById = new Map<string, CoffeeBag>();
  for (const b of coffees) {
    const k = normalizeCoffeeIdentityKey(b.roaster, b.name);
    if (k !== '||') bagByKey.set(k, b);
    bagById.set(b.id.trim().toLowerCase(), b);
    bagById.set(b.coffeeId.trim().toLowerCase(), b);
    for (const lid of b.legacyCoffeeIds ?? []) {
      bagById.set(lid.trim().toLowerCase(), b);
    }
  }

  // 1. Roast-Age Bucketed Curve + 3-Tap Gaussian Smoothing + Drill-Down IDs
  const bucketScores: number[][] = ROAST_AGE_BUCKETS.map(() => []);
  const bucketGolds: number[] = ROAST_AGE_BUCKETS.map(() => 0);
  const bucketCoffeeIds: Array<Set<string>> = ROAST_AGE_BUCKETS.map(
    () => new Set(),
  );
  const bucketTastingIds: Array<Set<string>> = ROAST_AGE_BUCKETS.map(
    () => new Set(),
  );

  // 2. Per-coffee dial-in progression & category / elevation mountain accumulators
  const byCoffeeGroup = new Map<
    string,
    {
      coffeeId: string;
      coffeeName: string;
      roaster: string;
      records: Array<{ t: TastingRecord; enjoyment: number }>;
    }
  >();
  const originGroups = new Map<string, LeaderboardDrillAccumulator>();
  const regionGroups = new Map<string, LeaderboardDrillAccumulator>();
  const processGroups = new Map<string, LeaderboardDrillAccumulator>();
  const roastGroups = new Map<string, LeaderboardDrillAccumulator>();
  const brewerGroups = new Map<string, LeaderboardDrillAccumulator>();
  const elevationGroups = new Map<ElevationBandId, LeaderboardDrillAccumulator>();
  for (const band of ELEVATION_MOUNTAIN_BANDS) {
    getOrCreateDrillAcc(elevationGroups, band.bandId, band.label);
  }

  // Pre-seed bean/shelf dimensions from ALL scoped shelf bags so unbrewed Peru/Cajamarca/2000m+ bags
  // appear in `bagCount` & `coffeeIds` on drill-down even before their first brew!
  for (const bag of scoped.coffees) {
    const bagNotes = [...(bag.bagNotes ?? []), bag.bagNotesRaw];
    const originLabel = resolveCanonicalCountry(bag, null);
    if (originLabel) {
      const oKey = normalizeCoffeeSearchText(originLabel);
      const oAcc = getOrCreateDrillAcc(originGroups, oKey, originLabel);
      oAcc.coffeeIds.add(bag.id);
      addFlavorsToDrillAcc(oAcc, bagNotes);
    }

    const regionRaw = resolveCleanRegion(bag, null);
    const regionGroup = formatCountryAndRegionGroup(originLabel, regionRaw);
    if (regionGroup) {
      const rAcc = getOrCreateDrillAcc(
        regionGroups,
        regionGroup.key,
        regionGroup.label,
      );
      rAcc.coffeeIds.add(bag.id);
      addFlavorsToDrillAcc(rAcc, bagNotes);
    }

    if (bag.process !== 'unknown') {
      const pAcc = getOrCreateDrillAcc(
        processGroups,
        bag.process,
        formatProcessMethodCsv(bag.process),
      );
      pAcc.coffeeIds.add(bag.id);
      addFlavorsToDrillAcc(pAcc, bagNotes);
    }

    if (bag.roastLevel !== 'unknown') {
      const rlAcc = getOrCreateDrillAcc(
        roastGroups,
        bag.roastLevel,
        formatRoastLevelCsv(bag.roastLevel),
      );
      rlAcc.coffeeIds.add(bag.id);
      addFlavorsToDrillAcc(rlAcc, bagNotes);
    }

    const bagElevBand = classifyElevationBandId(
      inferCoffeeElevationMeters(bag, null),
    );
    if (bagElevBand) {
      const eAcc = elevationGroups.get(bagElevBand)!;
      eAcc.coffeeIds.add(bag.id);
      addFlavorsToDrillAcc(eAcc, bagNotes);
    }
  }

  const measuredControlSamples: Array<{
    tdsPct: number;
    eyPct: number;
    enjoyment: number;
    locked: boolean;
    isEspressoOrConcentrate: boolean;
  }> = [];

  for (const t of scoped.tastings) {
    const enjoyment = computeTastingEnjoyment0to100(t);
    const gold = isGoldTasting(t);

    const tKey = normalizeCoffeeIdentityKey(
      t.coffee.roaster,
      t.coffee.coffeeName,
    );
    const linkedBag =
      bagById.get(t.coffeeId.trim().toLowerCase()) ?? bagByKey.get(tKey);
    const resolvedCoffeeId = linkedBag?.id ?? t.coffeeId;

    if (isTastingMeasuredTds(t)) {
      const ctrl = estimateControlPointForTasting(t);
      if (ctrl.isMeasured) {
        measuredControlSamples.push({
          tdsPct: ctrl.tdsPct,
          eyPct: ctrl.eyPct,
          enjoyment,
          locked: t.dialIn.locked,
          isEspressoOrConcentrate:
            ctrl.tdsPct >= 3.2 ||
            t.brew.methodId === 'espresso' ||
            t.brew.methodId === 'flair_58',
        });
      }
    }

    const ageDays = resolveTastingRoastAgeDays(t, linkedBag);
    if (ageDays !== null && ageDays >= 0) {
      const bIdx = ROAST_AGE_BUCKETS.findIndex(
        (b) =>
          ageDays >= b.minDays &&
          (b.maxDays === null || ageDays <= b.maxDays),
      );
      if (bIdx >= 0) {
        bucketScores[bIdx]!.push(enjoyment);
        if (gold) bucketGolds[bIdx]!++;
        bucketCoffeeIds[bIdx]!.add(resolvedCoffeeId);
        bucketTastingIds[bIdx]!.add(t.id);
      }
    }

    const groupKey = tKey !== '||' ? tKey : t.coffeeId;
    const existingGrp = byCoffeeGroup.get(groupKey);
    if (existingGrp) {
      existingGrp.records.push({ t, enjoyment });
    } else {
      byCoffeeGroup.set(groupKey, {
        coffeeId: resolvedCoffeeId,
        coffeeName: linkedBag?.name || t.coffee.coffeeName,
        roaster: linkedBag?.roaster || t.coffee.roaster,
        records: [{ t, enjoyment }],
      });
    }

    const originLabel = resolveCanonicalCountry(linkedBag, t.coffee);
    if (originLabel) {
      const oKey = normalizeCoffeeSearchText(originLabel);
      const oAcc = getOrCreateDrillAcc(originGroups, oKey, originLabel);
      recordTastingIntoDrillAcc(
        oAcc,
        t,
        enjoyment,
        gold,
        resolvedCoffeeId,
        linkedBag,
      );
    }

    const regionRaw = resolveCleanRegion(linkedBag, t.coffee);
    const regionGroup = formatCountryAndRegionGroup(originLabel, regionRaw);
    if (regionGroup) {
      const rAcc = getOrCreateDrillAcc(
        regionGroups,
        regionGroup.key,
        regionGroup.label,
      );
      recordTastingIntoDrillAcc(
        rAcc,
        t,
        enjoyment,
        gold,
        resolvedCoffeeId,
        linkedBag,
      );
    }

    const proc =
      t.coffee.process !== 'unknown'
        ? t.coffee.process
        : linkedBag?.process ?? 'unknown';
    if (proc !== 'unknown') {
      const pAcc = getOrCreateDrillAcc(
        processGroups,
        proc,
        formatProcessMethodCsv(proc),
      );
      recordTastingIntoDrillAcc(
        pAcc,
        t,
        enjoyment,
        gold,
        resolvedCoffeeId,
        linkedBag,
      );
    }

    const roastLvl =
      t.coffee.roastLevel !== 'unknown'
        ? t.coffee.roastLevel
        : linkedBag?.roastLevel ?? 'unknown';
    if (roastLvl !== 'unknown') {
      const rlAcc = getOrCreateDrillAcc(
        roastGroups,
        roastLvl,
        formatRoastLevelCsv(roastLvl),
      );
      recordTastingIntoDrillAcc(
        rlAcc,
        t,
        enjoyment,
        gold,
        resolvedCoffeeId,
        linkedBag,
      );
    }

    const elevBand = classifyElevationBandId(
      inferCoffeeElevationMeters(linkedBag, t.coffee),
    );
    if (elevBand) {
      const eAcc = elevationGroups.get(elevBand)!;
      recordTastingIntoDrillAcc(
        eAcc,
        t,
        enjoyment,
        gold,
        resolvedCoffeeId,
        linkedBag,
      );
    }

    const methodId = t.brew.methodId;
    // BT-209: SCA cupping bowl evaluation is a sensory protocol, not a brewer; exclude from brewerLeaderboard
    if (methodId !== 'cupping') {
      const mAcc = getOrCreateDrillAcc(
        brewerGroups,
        methodId,
        formatMethodDisplayName(methodId),
      );
      recordTastingIntoDrillAcc(
        mAcc,
        t,
        enjoyment,
        gold,
        resolvedCoffeeId,
        linkedBag,
      );
    }
  }

  const rawBucketMeans: Array<number | null> = ROAST_AGE_BUCKETS.map(
    (_, idx) => {
      const arr = bucketScores[idx]!;
      return arr.length > 0
        ? round1(arr.reduce((a, b) => a + b, 0) / arr.length)
        : null;
    },
  );

  const roastAgeCurve: RoastAgeBucketPoint[] = ROAST_AGE_BUCKETS.map(
    (b, idx) => {
      const mean = rawBucketMeans[idx]!;
      let wSum = 0;
      let valSum = 0;
      const kernel: ReadonlyArray<readonly [number, number]> = [
        [idx - 1, 0.22],
        [idx, 0.56],
        [idx + 1, 0.22],
      ];
      for (const [nIdx, kW] of kernel) {
        if (nIdx < 0 || nIdx >= ROAST_AGE_BUCKETS.length) continue;
        const nMean = rawBucketMeans[nIdx]!;
        const nCount = bucketScores[nIdx]!.length;
        if (nMean !== null && nCount > 0) {
          const effW = kW * Math.sqrt(nCount);
          valSum += nMean * effW;
          wSum += effW;
        }
      }
      return {
        bucketId: b.bucketId,
        label: b.label,
        minDays: b.minDays,
        maxDays: b.maxDays,
        midpointDays: b.midpointDays,
        sampleCount: bucketScores[idx]!.length,
        meanEnjoyment0to100: mean,
        smoothedEnjoyment0to100: wSum > 0 ? round1(valSum / wSum) : null,
        goldCount: bucketGolds[idx]!,
        coffeeIds: Array.from(bucketCoffeeIds[idx]!),
        tastingIds: Array.from(bucketTastingIds[idx]!),
      };
    },
  );

  let empiricalPeakWindow: RoastAgeAndProgressionReport['empiricalPeakWindow'] =
    null;
  // BT-209 & RC3: Pick the true highest-scoring populated 0-45d bucket by meanEnjoyment0to100 (never 46d+ stale tail,
  // and never a Gaussian-smoothed valley below an adjacent plotted 0-45d bucket!)
  const populatedBuckets = roastAgeCurve.filter(
    (pt) =>
      pt.sampleCount > 0 &&
      pt.meanEnjoyment0to100 !== null &&
      pt.maxDays !== null &&
      pt.minDays <= 42,
  );
  if (populatedBuckets.length > 0) {
    const datedSamples0to45 = populatedBuckets.reduce(
      (sum, pt) => sum + pt.sampleCount,
      0,
    );
    const best = [...populatedBuckets].sort(
      (a, b) =>
        (b.meanEnjoyment0to100 ?? 0) - (a.meanEnjoyment0to100 ?? 0) ||
        b.sampleCount - a.sampleCount,
    )[0]!;
    const confidence: 'high' | 'medium' | 'low' =
      best.sampleCount >= 5 && datedSamples0to45 >= 10
        ? 'high'
        : best.sampleCount >= 3
          ? 'medium'
          : 'low';
    empiricalPeakWindow = {
      bucketId: best.bucketId,
      label: best.label,
      minDays: best.minDays,
      maxDays: best.maxDays,
      peakScore0to100: best.meanEnjoyment0to100!,
      confidence,
    };
  }

  // Dial-in progression series per coffee
  const dialInSeries: CoffeeDialInProgression[] = Array.from(
    byCoffeeGroup.values(),
  )
    .map((grp) => {
      const sorted = [...grp.records].sort((a, b) => {
        const dayA = parseIsoDayMs(a.t.cuppingDate || a.t.savedAt);
        const dayB = parseIsoDayMs(b.t.cuppingDate || b.t.savedAt);
        if (dayA !== null && dayB !== null && dayA !== dayB) {
          return dayA - dayB;
        }
        const savedA = a.t.savedAt ? Date.parse(a.t.savedAt) : Number.NaN;
        const savedB = b.t.savedAt ? Date.parse(b.t.savedAt) : Number.NaN;
        if (
          Number.isFinite(savedA) &&
          Number.isFinite(savedB) &&
          savedA !== savedB
        ) {
          return savedA - savedB;
        }
        if (a.t.brew.attempt !== b.t.brew.attempt) {
          return a.t.brew.attempt - b.t.brew.attempt;
        }
        const da = a.t.cuppingDate || a.t.savedAt;
        const db = b.t.cuppingDate || b.t.savedAt;
        if (da !== db) return da.localeCompare(db);
        return a.t.id.localeCompare(b.t.id);
      });

      // BT-217.1: Keep every attempt of a coffee on a single unified scale (starEq * 20 when any attempt has stars;
      // pure CVA 0..100 only when all attempts are pure CVA) so sparkline direction & printed Last-First delta never contradict!
      const anyAttemptHasStars = sorted.some(
        ({ t }) =>
          typeof t.quick.ratingStars === 'number' &&
          Number.isFinite(t.quick.ratingStars) &&
          t.quick.ratingStars > 0,
      );
      const allAttemptsHavePureCva =
        !anyAttemptHasStars &&
        sorted.every(({ t }) => extractTastingCvaScore0to100(t) !== null);

      const attempts = sorted.map(({ t }, idx) => {
        const consistentEnjoyment = allAttemptsHavePureCva
          ? extractTastingCvaScore0to100(t)!
          : round1(computeTastingStarEquivalent(t) * 20);
        const philipsParsed =
          t.brew.methodId === 'philips5500'
            ? parseLegacyPhilipsTechniqueDetail(
                t.brew.techniqueDetail || t.brew.pourNotes || '',
                t.brew.outG,
                t.brew.tdsPct,
                t.brew.grindSetting,
              )
            : null;
        return {
          attemptIndex: idx + 1,
          tastingId: t.id,
          cuppingDate: t.cuppingDate || t.savedAt.slice(0, 10),
          methodId: t.brew.methodId,
          enjoyment0to100: consistentEnjoyment,
          grindUm:
            t.brew.grindTargetUm !== undefined &&
            Number.isFinite(t.brew.grindTargetUm)
              ? t.brew.grindTargetUm
              : philipsParsed?.grindUm,
          grindSetting: t.brew.grindSetting ?? philipsParsed?.grindLabel,
          tempF:
            t.brew.tempF !== undefined && Number.isFinite(t.brew.tempF)
              ? t.brew.tempF
              : philipsParsed?.tempF,
          ratio:
            t.brew.ratio !== undefined && Number.isFinite(t.brew.ratio)
              ? t.brew.ratio
              : philipsParsed?.ratio,
          symptom: t.dialIn.symptom || t.quick.symptom,
          locked: t.dialIn.locked,
        };
      });

      const firstScore = attempts[0]?.enjoyment0to100 ?? 0;
      const lastScore =
        attempts[attempts.length - 1]?.enjoyment0to100 ?? firstScore;
      const bestScore = Math.max(
        ...attempts.map((a) => a.enjoyment0to100),
        firstScore,
      );
      const grinds = attempts
        .map((a) => a.grindUm)
        .filter((u): u is number => u !== undefined && Number.isFinite(u));
      const grindConvergenceSpanUm =
        grinds.length >= 2
          ? Math.round(Math.max(...grinds) - Math.min(...grinds))
          : null;

      return {
        coffeeId: grp.coffeeId,
        coffeeName: grp.coffeeName,
        roaster: grp.roaster,
        attemptCount: attempts.length,
        locked: attempts.some((a) => a.locked),
        scoreDeltaFirstToBest: round1(bestScore - firstScore),
        scoreDeltaFirstToLast: round1(lastScore - firstScore),
        grindConvergenceSpanUm,
        attempts,
      };
    })
    .sort(
      (a, b) =>
        b.attemptCount - a.attemptCount ||
        Number(b.locked) - Number(a.locked) ||
        a.coffeeName.localeCompare(b.coffeeName),
    );

  const elevationBands: ElevationBandAnalyticsItem[] =
    ELEVATION_MOUNTAIN_BANDS.map((band) => {
      const acc = elevationGroups.get(band.bandId)!;
      const n = acc.scores.length;
      const topFlavors = Array.from(acc.flavorCounts.values())
        .sort((a, b) => b.count - a.count || a.display.localeCompare(b.display))
        .slice(0, 4)
        .map((x) => x.display);
      return {
        bandId: band.bandId,
        label: band.label,
        shortLabel: band.shortLabel,
        minM: band.minM,
        maxM: band.maxM,
        bagCount: acc.coffeeIds.size,
        brewCount: n,
        meanEnjoyment0to100:
          n > 0
            ? round1(acc.scores.reduce((a, b) => a + b, 0) / n)
            : null,
        meanStars:
          acc.stars.length > 0
            ? round2(acc.stars.reduce((a, b) => a + b, 0) / acc.stars.length)
            : null,
        meanCvaScore:
          acc.cvaScores.length > 0
            ? round1(
                acc.cvaScores.reduce((a, b) => a + b, 0) / acc.cvaScores.length,
              )
            : null,
        meanMeasuredTdsPct:
          acc.measuredTds.length > 0
            ? round2(
                acc.measuredTds.reduce((a, b) => a + b, 0) /
                  acc.measuredTds.length,
              )
            : null,
        topFlavors,
        coffeeIds: Array.from(acc.coffeeIds),
        tastingIds: Array.from(acc.tastingIds),
      };
    });

  let personalTdsSweetSpot: RoastAgeAndProgressionReport['personalTdsSweetSpot'] =
    null;
  if (measuredControlSamples.length > 0) {
    const filterSamples = measuredControlSamples.filter(
      (s) => !s.isEspressoOrConcentrate,
    );
    const espressoSamples = measuredControlSamples.filter(
      (s) => s.isEspressoOrConcentrate,
    );
    const regimePool =
      filterSamples.length >= espressoSamples.length
        ? filterSamples
        : espressoSamples;
    const isEspressoRegime = regimePool === espressoSamples && filterSamples.length === 0 || espressoSamples.length > filterSamples.length;

    const lovedPool = regimePool.filter((s) => s.enjoyment >= 78 || s.locked);
    const sortedByEnjoyment = [...regimePool].sort(
      (a, b) => b.enjoyment - a.enjoyment,
    );
    const activePool =
      lovedPool.length > 0
        ? lovedPool
        : sortedByEnjoyment.slice(0, Math.max(1, Math.ceil(regimePool.length / 2)));

    let wSum = 0;
    let tdsWSum = 0;
    let eyWSum = 0;
    for (const s of activePool) {
      const w = Math.max(0.25, (s.enjoyment - 55) / 45) + (s.locked ? 0.4 : 0);
      wSum += w;
      tdsWSum += s.tdsPct * w;
      eyWSum += s.eyPct * w;
    }

    const idealTdsPct = round2(tdsWSum / Math.max(1e-6, wSum));
    const idealEyPct = round1(eyWSum / Math.max(1e-6, wSum));
    const sortedTds = activePool.map((s) => s.tdsPct).sort((a, b) => a - b);
    const sortedEy = activePool.map((s) => s.eyPct).sort((a, b) => a - b);
    const minSpanTds = isEspressoRegime ? 0.35 : 0.04;
    const minSpanEy = 0.6;
    const rawMinTds = sortedTds[0]!;
    const rawMaxTds = sortedTds[sortedTds.length - 1]!;
    const minTdsPct = round2(
      Math.max(0.05, Math.min(rawMinTds, idealTdsPct - minSpanTds)),
    );
    const maxTdsPct = round2(
      Math.min(28, Math.max(rawMaxTds, idealTdsPct + minSpanTds)),
    );
    const rawMinEy = sortedEy[0]!;
    const rawMaxEy = sortedEy[sortedEy.length - 1]!;
    const minEyPct = round1(
      Math.max(10, Math.min(rawMinEy, idealEyPct - minSpanEy)),
    );
    const maxEyPct = round1(
      Math.min(32, Math.max(rawMaxEy, idealEyPct + minSpanEy)),
    );
    const regimeWord = isEspressoRegime ? 'espresso' : 'filter';
    const totalMeasured = measuredControlSamples.length;

    personalTdsSweetSpot = {
      minTdsPct,
      maxTdsPct,
      idealTdsPct,
      minEyPct,
      maxEyPct,
      idealEyPct,
      measuredSampleCount: totalMeasured,
      summary: `Across ${totalMeasured} refractometer-measured ${totalMeasured === 1 ? 'cup' : 'cups'}, your highest-rated ${regimeWord} brews center around ${idealTdsPct.toFixed(2)}% TDS (${minTdsPct.toFixed(2)}-${maxTdsPct.toFixed(2)}%) and ${idealEyPct.toFixed(1)}% EY.`,
    };
  }

  return {
    roastAgeCurve,
    empiricalPeakWindow,
    dialInSeries,
    originLeaderboard: buildBayesianLeaderboard(originGroups),
    regionLeaderboard: buildBayesianLeaderboard(regionGroups),
    processLeaderboard: buildBayesianLeaderboard(processGroups),
    roastLevelLeaderboard: buildBayesianLeaderboard(roastGroups),
    brewerLeaderboard: buildBayesianLeaderboard(brewerGroups),
    elevationBands,
    personalTdsSweetSpot,
    cafePassport: buildCafePassportSummary(scoped.shopDrinks),
  };
}

// ---------------------------------------------------------------------------
// 6. Deterministic Evidence-Backed Palate Insights & Master Aggregator
// ---------------------------------------------------------------------------

/**
 * Synthesize concise, quantitative, zero-fluff palate & extraction insights directly
 * from computed workspace analytics (zero em-dashes, zero generic filler).
 */
export function synthesizePalateInsights(
  analytics: Omit<WorkspaceTasteAnalytics, 'insights'> | WorkspaceTasteAnalytics,
): PalateInsightItem[] {
  const insights: PalateInsightItem[] = [];
  const { sensory, balanceAndControl, progression, filteredTastingCount, filteredBagCount } =
    analytics;

  // 1. Extraction Sweet-Spot & Control Zone Hit-Rate Insight
  const iz = balanceAndControl.idealZoneSummary;
  if (iz.totalCount > 0) {
    const qc = balanceAndControl.quadrantCounts;
    const sourCount = qc.sourWeak + qc.sourStrong;
    const bitterCount = qc.bitterWeak + qc.bitterStrong;
    let driftPhrase: string;
    if (sourCount > bitterCount && sourCount >= 2) {
      driftPhrase = `When a cup misses, it tends to run bright and under-extracted (${sourCount} sour or hollow vs ${bitterCount} bitter), so a touch finer grind usually brings the sweetness right back.`;
    } else if (bitterCount > sourCount && bitterCount >= 2) {
      driftPhrase = `When a cup misses, it leans a bit heavy and over-extracted (${bitterCount} bitter or muddy vs ${sourCount} sour), so opening the grind slightly keeps your finish clean.`;
    } else {
      const cx = balanceAndControl.sweetSpotCentroid.extractionX;
      const cy = balanceAndControl.sweetSpotCentroid.strengthY;
      driftPhrase = `Your favorite sips cluster right near the balanced sweet spot (${cx >= 0 ? '+' : ''}${cx.toFixed(2)}, ${cy >= 0 ? '+' : ''}${cy.toFixed(2)}).`;
    }
    const basisNote =
      iz.measuredCount > 0
        ? ` (${iz.measuredCount} measured on refractometer, ${iz.modeledCount} physics-modeled)`
        : '';

    insights.push({
      id: 'insight-sweet-spot',
      category: 'sweet_spot',
      headline: `Your sweet-spot rhythm: ${Math.round(iz.hitRatePct)}% of cups right in the pocket`,
      detail: `${iz.inIdealCount} of ${iz.totalCount} brews${basisNote} landed cleanly inside their brewer's sweet window. ${driftPhrase}`,
      metricBadge: `${iz.inIdealCount}/${iz.totalCount} ideal`,
      confidence:
        iz.totalCount >= 10 ? 'high' : iz.totalCount >= 4 ? 'medium' : 'low',
    });
  }

  // 2. Roast-Age Peak Window Insight
  const peak = progression.empiricalPeakWindow;
  if (peak) {
    const freshBuckets = progression.roastAgeCurve.filter(
      (b) => b.maxDays !== null && b.maxDays <= 7 && b.sampleCount > 0 && b.meanEnjoyment0to100 !== null,
    );
    let freshAvg: number | null = null;
    if (freshBuckets.length > 0 && peak.minDays >= 8) {
      const totalFreshSamples = freshBuckets.reduce((s, b) => s + b.sampleCount, 0);
      const weightedFresh = freshBuckets.reduce(
        (s, b) => s + (b.meanEnjoyment0to100 ?? 0) * b.sampleCount,
        0,
      );
      if (totalFreshSamples > 0) {
        freshAvg = weightedFresh / totalFreshSamples;
      }
    }
    const deltaVsFresh =
      freshAvg !== null ? round1(peak.peakScore0to100 - freshAvg) : null;
    const rangeText =
      peak.maxDays !== null
        ? `Days ${peak.minDays}-${peak.maxDays}`
        : `Day ${peak.minDays}+`;
    const peakBucket = progression.roastAgeCurve.find(
      (b) => b.bucketId === peak.bucketId,
    );
    const sampleCount = peakBucket?.sampleCount ?? 1;

    insights.push({
      id: 'insight-roast-age',
      category: 'roast_age',
      headline:
        deltaVsFresh !== null && deltaVsFresh >= 0.5
          ? `Your beans sing brightest ${rangeText} off roast (+${deltaVsFresh.toFixed(1)} pts vs super-fresh)`
          : `Your beans sing brightest ${rangeText} off roast (${peak.peakScore0to100.toFixed(1)} pts)`,
      detail: `Giving beans a little rest pays off on your bar: cups in the ${peak.label} window tasted sweetest across ${sampleCount} ${sampleCount === 1 ? 'cup' : 'cups'}${peakBucket && peakBucket.goldCount > 0 ? ` (${peakBucket.goldCount} Gold)` : ''}.`,
      metricBadge:
        deltaVsFresh !== null && deltaVsFresh >= 0.5
          ? `+${deltaVsFresh.toFixed(1)} pts`
          : `${peak.peakScore0to100.toFixed(1)} pts`,
      confidence: peak.confidence,
    });
  }

  // 3. Top Process / Origin & Sensory Family Insight
  const topProcess = progression.processLeaderboard.find(
    (e) => e.brewCount > 0,
  );
  const topOrigin = progression.originLeaderboard.find((e) => e.brewCount > 0);
  const topFamilies = [...sensory.flavorFamilies]
    .filter((f) => f.score0to100 > 0)
    .sort((a, b) => b.score0to100 - a.score0to100)
    .slice(0, 2);

  if (topProcess || topOrigin) {
    const primary = topProcess ?? topOrigin!;
    const originClause =
      topProcess && topOrigin
        ? `You especially light up for ${topOrigin.label} coffees (${topOrigin.bayesianScore0to100.toFixed(1)} palate score across ${topOrigin.brewCount} ${topOrigin.brewCount === 1 ? 'cup' : 'cups'}).`
        : `You have locked in ${primary.goldCount} Gold ${primary.goldCount === 1 ? 'cup' : 'cups'} (${primary.goldRatePct}% Gold rate) in this style.`;
    const famClause =
      topFamilies.length > 0
        ? ` Your happiest sips lean toward ${topFamilies.map((f) => f.label).join(' and ')} notes.`
        : '';

    insights.push({
      id: 'insight-origin-process',
      category: 'origin_process',
      headline: `Palate favorite: ${primary.label} coffees average ${primary.rawMean0to100.toFixed(1)} across ${primary.brewCount} ${primary.brewCount === 1 ? 'cup' : 'cups'}`,
      detail: `${originClause}${famClause}`,
      metricBadge: `${primary.bayesianScore0to100.toFixed(1)} score`,
      confidence:
        primary.brewCount >= 6
          ? 'high'
          : primary.brewCount >= 3
            ? 'medium'
            : 'low',
    });
  } else if (filteredTastingCount === 0 && filteredBagCount > 0 && sensory.currentBagOverlay) {
    insights.push({
      id: 'insight-shelf-ready',
      category: 'origin_process',
      headline: `Your coffee shelf is ready: ${filteredBagCount} ${filteredBagCount === 1 ? 'bag' : 'bags'} waiting for a first pour`,
      detail: sensory.currentBagOverlay.summary,
      metricBadge: `${filteredBagCount} ${filteredBagCount === 1 ? 'bag' : 'bags'}`,
      confidence: 'low',
    });
  }

  // 4. Most Consistent Brewer & Multi-Try Dial-In Convergence Insight
  const topBrewer =
    progression.brewerLeaderboard.find((b) => b.brewCount >= 2) ??
    progression.brewerLeaderboard[0];
  if (topBrewer) {
    const multiTry = progression.dialInSeries.filter((s) => s.attemptCount >= 2);
    const meanGain =
      multiTry.length > 0
        ? round1(
            multiTry.reduce((s, c) => s + c.scoreDeltaFirstToBest, 0) /
              multiTry.length,
          )
        : null;

    insights.push({
      id: 'insight-brewer',
      category: 'brewer',
      headline: `Go-to brewer on your bar: ${topBrewer.label} averages ${topBrewer.rawMean0to100.toFixed(1)} (${Math.round(topBrewer.goldRatePct)}% Gold)`,
      detail:
        meanGain !== null && meanGain > 0
          ? `You have brewed ${topBrewer.brewCount} ${topBrewer.brewCount === 1 ? 'cup' : 'cups'} on ${topBrewer.label}, and dialing in lifts your cups by +${meanGain.toFixed(1)} pts from Try #1 to best cup across ${multiTry.length} ${multiTry.length === 1 ? 'coffee' : 'coffees'}.`
          : `You have enjoyed ${topBrewer.brewCount} ${topBrewer.brewCount === 1 ? 'cup' : 'cups'} on ${topBrewer.label} with ${topBrewer.goldCount} Gold ${topBrewer.goldCount === 1 ? 'lock' : 'locks'}.`,
      metricBadge: `${Math.round(topBrewer.goldRatePct)}% Gold`,
      confidence:
        topBrewer.brewCount >= 6
          ? 'high'
          : topBrewer.brewCount >= 3
            ? 'medium'
            : 'low',
    });
  }

  // 5. Cafe Passport Insight
  const cafe = progression.cafePassport;
  if (cafe.totalDrinks > 0) {
    const priceBit =
      cafe.meanPrice !== null ? ` averaging $${cafe.meanPrice.toFixed(2)} a cup` : '';
    const leadDrinkBit = cafe.topDrinks[0]
      ? `, with ${cafe.topDrinks[0].drink} leading your orders (${cafe.topDrinks[0].count}x)`
      : '';
    insights.push({
      id: 'insight-cafe',
      category: 'cafe',
      headline: `Your cafe passport: ${cafe.totalDrinks} ${cafe.totalDrinks === 1 ? 'drink' : 'drinks'} across ${cafe.uniqueShops} ${cafe.uniqueShops === 1 ? 'shop' : 'shops'}`,
      detail: `You would happily order ${Math.round(cafe.orderAgainRatePct)}% of those drinks again${priceBit}${leadDrinkBit}.`,
      metricBadge: `${Math.round(cafe.orderAgainRatePct)}% reorder`,
      confidence:
        cafe.totalDrinks >= 8
          ? 'high'
          : cafe.totalDrinks >= 3
            ? 'medium'
            : 'low',
    });
  }

  return insights;
}

export function buildWorkspaceTasteAnalytics(
  input: {
    coffees: readonly CoffeeBag[];
    tastings: readonly TastingRecord[];
    shopDrinks?: readonly ShopDrinkRecord[];
    activeCoffeeId?: string | null;
  },
  filter: TasteAnalyticsFilter = {},
): WorkspaceTasteAnalytics {
  const effectiveFilter: TasteAnalyticsFilter =
    input.activeCoffeeId !== undefined && filter.activeCoffeeId === undefined
      ? { ...filter, activeCoffeeId: input.activeCoffeeId }
      : filter;
  const scoped = filterAnalyticsWorkspace(input, effectiveFilter);
  const base: Omit<WorkspaceTasteAnalytics, 'insights'> = {
    filter: effectiveFilter,
    filteredBagCount: scoped.coffees.length,
    filteredTastingCount: scoped.tastings.length,
    sensory: buildSensoryRadarAndFamilies(
      input.coffees,
      input.tastings,
      effectiveFilter,
    ),
    balanceAndControl: buildTasteBalanceScatterAndControlDataset(
      input.coffees,
      input.tastings,
      effectiveFilter,
    ),
    progression: buildRoastAgeAndProgressionAnalytics(
      input.coffees,
      input.tastings,
      input.shopDrinks ?? [],
      effectiveFilter,
    ),
  };
  return {
    ...base,
    insights: synthesizePalateInsights(base),
  };
}

/**
 * Compute a personal Vivino-style `% Palate Match` (`0..99`, `50` baseline when 0 tastings)
 * combining 9-family sensory cosine affinity, liked/disliked descriptor overlap, and
 * Empirical-Bayes shrunk historical enjoyment across origin/region, process, elevation band, and roast level.
 */
export function computeBagPalateMatchPct(
  bag: CoffeeBag,
  coffees: readonly CoffeeBag[],
  tastings: readonly TastingRecord[],
): BagPalateMatchResult {
  if (tastings.length === 0) {
    return {
      matchPct: 50,
      headline: '50% Baseline · Log Your First Tasting to Personalize',
      reasons: [
        'Once you rate your first few cups, every bag on your shelf gets a personal match score across flavors, origins, processes, and elevations you enjoy most.',
      ],
    };
  }

  const bagByLookup = new Map<string, CoffeeBag>();
  for (const b of coffees) {
    const k = normalizeCoffeeIdentityKey(b.roaster, b.name);
    if (k !== '||') bagByLookup.set(k, b);
    bagByLookup.set(b.id.trim().toLowerCase(), b);
    bagByLookup.set(b.coffeeId.trim().toLowerCase(), b);
    for (const lid of b.legacyCoffeeIds ?? []) {
      bagByLookup.set(lid.trim().toLowerCase(), b);
    }
  }

  const targetIdentityKey = normalizeCoffeeIdentityKey(bag.roaster, bag.name);
  const targetIdSet = new Set<string>([
    bag.id.trim().toLowerCase(),
    bag.coffeeId.trim().toLowerCase(),
    ...(bag.legacyCoffeeIds ?? []).map((x) => x.trim().toLowerCase()),
  ]);

  const bagTastings: TastingRecord[] = [];
  let globalSum = 0;

  const targetCountry = resolveCanonicalCountry(bag, null);
  const targetCountryKey = normalizeCoffeeSearchText(targetCountry);
  const targetRegion = resolveCleanRegion(bag, null);
  const targetRegionKey = normalizeCoffeeSearchText(targetRegion);
  const targetElevM = inferCoffeeElevationMeters(bag, null);
  const targetElevBand = classifyElevationBandId(targetElevM);

  const countryScores: number[] = [];
  const regionScores: number[] = [];
  const processScores: number[] = [];
  const elevScores: number[] = [];
  const roastScores: number[] = [];
  const likedDescriptorCounts = new Map<string, number>();
  const dislikedDescriptorCounts = new Map<string, number>();

  for (const t of tastings) {
    const enj = computeTastingEnjoyment0to100(t);
    globalSum += enj;

    const tKey = normalizeCoffeeIdentityKey(
      t.coffee.roaster,
      t.coffee.coffeeName,
    );
    const linked =
      bagByLookup.get(t.coffeeId.trim().toLowerCase()) ?? bagByLookup.get(tKey);

    if (
      targetIdSet.has(t.coffeeId.trim().toLowerCase()) ||
      (targetIdentityKey !== '||' && tKey === targetIdentityKey)
    ) {
      bagTastings.push(t);
    }

    const cCountry = resolveCanonicalCountry(linked, t.coffee);
    if (
      targetCountryKey &&
      normalizeCoffeeSearchText(cCountry) === targetCountryKey
    ) {
      countryScores.push(enj);
    }

    const cReg = resolveCleanRegion(linked, t.coffee);
    if (targetRegionKey && normalizeCoffeeSearchText(cReg) === targetRegionKey) {
      regionScores.push(enj);
    }

    const cProc =
      t.coffee.process !== 'unknown'
        ? t.coffee.process
        : (linked?.process ?? 'unknown');
    if (bag.process !== 'unknown' && cProc === bag.process) {
      processScores.push(enj);
    }

    const cElevBand = classifyElevationBandId(
      inferCoffeeElevationMeters(linked, t.coffee),
    );
    if (targetElevBand && cElevBand === targetElevBand) {
      elevScores.push(enj);
    }

    const cRoast =
      t.coffee.roastLevel !== 'unknown'
        ? t.coffee.roastLevel
        : (linked?.roastLevel ?? 'unknown');
    if (bag.roastLevel !== 'unknown' && cRoast === bag.roastLevel) {
      roastScores.push(enj);
    }

    if (enj >= 75) {
      for (const w of splitSensoryNotesList([
        ...t.quick.flavorsLiked,
        ...t.cva.flavorWords.flavor,
        ...t.cva.flavorWords.fragranceAroma,
      ])) {
        const low = formatSensoryNoteDisplay(w).toLowerCase();
        if (low && !isSensoryDefectOrFrictionNote(w)) {
          likedDescriptorCounts.set(
            low,
            (likedDescriptorCounts.get(low) ?? 0) + 1,
          );
        }
      }
    }
    for (const d of splitSensoryNotesList(t.quick.flavorsNotLiked)) {
      const low = formatSensoryNoteDisplay(d).toLowerCase();
      if (low) {
        dislikedDescriptorCounts.set(
          low,
          (dislikedDescriptorCounts.get(low) ?? 0) + 1,
        );
      }
    }
  }

  const globalMean = clamp(globalSum / tastings.length, 45, 94);
  const shrink = (arr: readonly number[], priorW = 2.0): number => {
    if (arr.length === 0) return globalMean;
    const sum = arr.reduce((a, b) => a + b, 0);
    return (sum + priorW * globalMean) / (arr.length + priorW);
  };

  const personalVec = buildPersonalPalateVector0to100(coffees, tastings);
  const bagVec = buildBagFamilyVector0to100(bag, bagTastings);
  let flavorAffinity = cosineSimilarityPct(personalVec, bagVec);

  const seenBagDescLow = new Set<string>();
  const bagDescriptors: string[] = [];
  for (const rawDesc of splitSensoryNotesList([
    ...(bag.bagNotes ?? []),
    bag.bagNotesRaw,
  ])) {
    const formatted = formatSensoryNoteDisplay(rawDesc);
    const low = formatted.toLowerCase();
    if (
      !formatted ||
      !low ||
      seenBagDescLow.has(low) ||
      isSensoryDefectOrFrictionNote(formatted)
    ) {
      continue;
    }
    seenBagDescLow.add(low);
    bagDescriptors.push(formatted);
  }

  const matchedLikedNotes: string[] = [];
  let descriptorDelta = 0;
  for (const desc of bagDescriptors) {
    const low = desc.toLowerCase();
    if ((likedDescriptorCounts.get(low) ?? 0) > 0) {
      matchedLikedNotes.push(desc);
      descriptorDelta += 4;
    }
    if ((dislikedDescriptorCounts.get(low) ?? 0) > 0) {
      descriptorDelta -= 5;
    }
  }
  flavorAffinity = clamp(flavorAffinity + clamp(descriptorDelta, -10, 10), 15, 99);

  const originShrink = shrink(countryScores);
  const regionBonus =
    regionScores.length > 0 && shrink(regionScores, 1.5) >= 84 ? 3 : 0;
  const originAffinity = clamp(originShrink + regionBonus, 20, 99);
  const processAffinity = clamp(shrink(processScores), 20, 99);
  const elevAffinity = clamp(shrink(elevScores), 20, 99);
  const roastAffinity = clamp(shrink(roastScores), 20, 99);

  let composite =
    0.38 * flavorAffinity +
    0.2 * originAffinity +
    0.16 * processAffinity +
    0.14 * elevAffinity +
    0.12 * roastAffinity;

  if (bagTastings.length > 0) {
    const ownMean =
      bagTastings.reduce((s, t) => s + computeTastingEnjoyment0to100(t), 0) /
      bagTastings.length;
    composite = 0.68 * composite + 0.32 * ownMean;
    if (
      Boolean(bag.goldLockedTastingId) ||
      bagTastings.some((t) => t.dialIn.locked)
    ) {
      composite += 4;
    }
    if (
      bagTastings.some(
        (t) =>
          t.dialIn.symptom === 'notforme' || t.quick.symptom === 'notforme',
      )
    ) {
      composite -= 10;
    }
  }

  const matchPct = Math.round(clamp(composite, 18, 99));

  const reasons: string[] = [];
  if (matchedLikedNotes.length > 0) {
    reasons.push(
      `Carries ${matchedLikedNotes.slice(0, 2).join(' and ')}, matching specific flavor notes you rated highly in past cups.`,
    );
  } else {
    const topBagFamIdx = bagVec.indexOf(Math.max(...bagVec));
    const topFamLabel =
      FLAVOR_WHEEL_FAMILIES[Math.max(0, topBagFamIdx)]?.label ?? 'Specialty';
    reasons.push(
      `${flavorAffinity}% flavor-wheel overlap with your palate around ${topFamLabel} notes.`,
    );
  }

  if (countryScores.length > 0 && targetCountry) {
    const countryAvg = round1(
      countryScores.reduce((a, b) => a + b, 0) / countryScores.length,
    );
    const regClause =
      regionScores.length > 0 && targetRegion ? ` (${targetRegion})` : '';
    reasons.push(
      `Your ${countryScores.length} past ${targetCountry}${regClause} ${countryScores.length === 1 ? 'cup' : 'cups'} averaged ${countryAvg}/100 enjoyment.`,
    );
  } else if (processScores.length > 0 && bag.process !== 'unknown') {
    const procAvg = round1(
      processScores.reduce((a, b) => a + b, 0) / processScores.length,
    );
    reasons.push(
      `${formatProcessMethodCsv(bag.process)} coffees average ${procAvg}/100 across ${processScores.length} logged ${processScores.length === 1 ? 'brew' : 'brews'}.`,
    );
  }

  if (elevScores.length > 0 && targetElevBand) {
    const bandSpec = ELEVATION_MOUNTAIN_BANDS.find(
      (b) => b.bandId === targetElevBand,
    );
    const elevAvg = round1(
      elevScores.reduce((a, b) => a + b, 0) / elevScores.length,
    );
    if (bandSpec) {
      reasons.push(
        `Grown in the ${bandSpec.shortLabel} elevation band where your brews average ${elevAvg}/100.`,
      );
    }
  }

  const traitTokens: string[] = [];
  if (targetElevM !== null && targetElevM >= 1800) {
    traitTokens.push('High-Altitude');
  } else if (targetCountry) {
    traitTokens.push(targetCountry);
  }
  if (bag.process !== 'unknown') {
    traitTokens.push(formatProcessMethodCsv(bag.process));
  }
  if (bagDescriptors[0]) {
    traitTokens.push(bagDescriptors[0]);
  }
  const styleDescriptor =
    traitTokens.slice(0, 3).join(' ') || 'Specialty Lot';

  const tierWord =
    matchPct >= 86
      ? 'Wheelhouse'
      : matchPct >= 74
        ? 'Strong Palate Fit'
        : 'Contrast Explorer';
  const headline = `${matchPct}% Match · ${styleDescriptor} ${tierWord}`;

  return {
    matchPct,
    headline,
    reasons: reasons.slice(0, 3),
  };
}
