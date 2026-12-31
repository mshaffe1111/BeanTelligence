/**
 * BeanTelligence — Sprint 16 (v2.3.0) Shared Palate, Elevation, Review & Cluster Helpers
 *
 * Single source of truth consumed across CuppingReview, CoffeeShelf, LabCalculatorsPanel,
 * labCharts, and CoffeeLab so reviews, elevation strata, measured TDS badges, palate match %,
 * and overlapping brew clusters stay 100% consistent with zero duplicate logic.
 */

import type {
  BrewMethodId,
  CoffeeBag,
  ControlChartBrewPoint,
  TasteBalancePoint,
  TastingRecord,
} from '../../core/contracts.ts';
import {
  canonicalizeOriginCountry,
  solveRefractometerExtraction,
  splitCombinedOriginAndRegion,
} from '../../core/index.ts';
import { normalizeBagNotes } from './formatters.ts';
import { resolveKnownCoffeeOrigin } from './sprint15Instruments.ts';

export const EDIT_TASTING_SESSION_KEY = 'bt_edit_tasting_id';
export const INSPECT_LAB_TASTING_SESSION_KEY = 'bt_lab_inspect_tasting_id';
export const CUPPING_TARGET_TAB_SESSION_KEY = 'bt_cup_target_tab';

// BT-205 & BT-206: Unified modal scroll-lock + Android Back / popstate / bt:close-top-modal guard
const openModalStack: Array<{ readonly id: string; readonly onClose: () => void }> = [];
let modalListenersAttached = false;

function syncModalDocumentFlags(): void {
  if (typeof document === 'undefined') return;
  const hasOpen = openModalStack.length > 0;
  document.documentElement.classList.toggle('bt-modal-open', hasOpen);
  if (hasOpen) {
    document.documentElement.dataset.btModalOpen = '1';
  } else {
    delete document.documentElement.dataset.btModalOpen;
  }
}

function closeTopRegisteredModal(): boolean {
  const top = openModalStack.pop();
  syncModalDocumentFlags();
  if (!top) return false;
  try {
    top.onClose();
  } catch {
    // ignore modal close errors
  }
  return true;
}

function ensureModalGlobalListeners(): void {
  if (modalListenersAttached || typeof window === 'undefined') return;
  modalListenersAttached = true;
  window.addEventListener('bt:close-top-modal', () => {
    closeTopRegisteredModal();
  });
  window.addEventListener('popstate', () => {
    if (openModalStack.length > 0) {
      closeTopRegisteredModal();
    }
  });
}

export function setModalOverlayState(
  ownerId: string,
  isOpen: boolean,
  onClose?: () => void,
): void {
  ensureModalGlobalListeners();
  const idx = openModalStack.findIndex((m) => m.id === ownerId);
  if (isOpen) {
    const wasEmpty = openModalStack.length === 0;
    if (idx >= 0) openModalStack.splice(idx, 1);
    openModalStack.push({ id: ownerId, onClose: onClose ?? (() => undefined) });
    syncModalDocumentFlags();
    if (
      wasEmpty &&
      typeof window !== 'undefined' &&
      typeof window.history?.pushState === 'function' &&
      !(window.history.state && (window.history.state as { btModal?: boolean }).btModal)
    ) {
      try {
        window.history.pushState({ btModal: true, btModalOwner: ownerId }, '', window.location.href);
      } catch {
        // ignore restricted history environments
      }
    }
  } else if (idx >= 0) {
    openModalStack.splice(idx, 1);
    syncModalDocumentFlags();
    if (
      openModalStack.length === 0 &&
      typeof window !== 'undefined' &&
      typeof window.history?.replaceState === 'function' &&
      window.history.state &&
      (window.history.state as { btModal?: boolean }).btModal
    ) {
      try {
        window.history.replaceState(null, '', window.location.href);
      } catch {
        // ignore
      }
    }
  }
}

function tastingChronoKey(t: TastingRecord): string {
  const datePart = (t.cuppingDate || t.savedAt || '').slice(0, 10);
  const savedPart = t.savedAt || datePart;
  const attemptPad = String(Math.max(0, Math.round(t.brew.attempt || 0))).padStart(4, '0');
  return `${datePart}|${savedPart}|${attemptPad}|${t.id}`;
}

/** BT-204: Sort tastings strictly earliest -> latest so Try #1 is ALWAYS oldest and Try #N is newest! */
export function sortTastingsChronologicallyAsc(
  tastings: readonly TastingRecord[],
): TastingRecord[] {
  return [...tastings].sort((a, b) => tastingChronoKey(a).localeCompare(tastingChronoKey(b)));
}

export function buildChronologicalTryNumberMap(
  tastings: readonly TastingRecord[],
): Map<string, number> {
  const asc = sortTastingsChronologicallyAsc(tastings);
  const countByCoffee = new Map<string, number>();
  const map = new Map<string, number>();
  for (const t of asc) {
    const nextN = (countByCoffee.get(t.coffeeId) ?? 0) + 1;
    countByCoffee.set(t.coffeeId, nextN);
    map.set(t.id, nextN);
  }
  return map;
}

/** BT-204: Case-insensitive flavor deduplication preferring Title Case ("Honey" over "honey"). */
export function dedupeFlavorNotesCaseInsensitive(notes: readonly string[]): string[] {
  const byKey = new Map<string, string>();
  for (const raw of notes) {
    const clean = (raw ?? '').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    const existing = byKey.get(key);
    if (!existing) {
      const titled =
        clean === clean.toLowerCase()
          ? clean.replace(/(^|[\s\-/])([a-z])/g, (_m, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`)
          : clean;
      byKey.set(key, titled);
    } else if (existing === existing.toLowerCase() && clean !== clean.toLowerCase()) {
      byKey.set(key, clean);
    }
  }
  return [...byKey.values()];
}

export function buildCountryRegionLabel(
  bag: CoffeeBag | null | undefined,
  fallbackOrigin?: string,
  fallbackRegion?: string,
): string {
  const country =
    resolveBagOriginClean(bag) ||
    (fallbackOrigin && fallbackOrigin.toLowerCase() !== 'unknown'
      ? canonicalizeOriginCountry(fallbackOrigin)
      : '');
  const region =
    resolveBagRegionClean(bag) ||
    (fallbackRegion && fallbackRegion.toLowerCase() !== 'unknown' ? fallbackRegion.trim() : '');
  if (country && region && region.toLowerCase() !== country.toLowerCase()) {
    return `${country} · ${region}`;
  }
  return country || region || '';
}

export function isTastingTdsMeasured(t: TastingRecord | null | undefined): boolean {
  if (!t) return false;
  const tds = t.brew.tdsPct;
  if (typeof tds !== 'number' || !Number.isFinite(tds) || tds <= 0) return false;
  const measuredFlag = (t.brew as { tdsMeasured?: boolean }).tdsMeasured;
  return measuredFlag !== false;
}

export function getTastingMeasuredTdsPct(t: TastingRecord | null | undefined): number | null {
  if (!isTastingTdsMeasured(t) || !t) return null;
  return Number((t.brew.tdsPct ?? 0).toFixed(2));
}

export function getTastingEffectiveEyPct(t: TastingRecord | null | undefined): number | null {
  if (!t) return null;
  if (typeof t.brew.eyPct === 'number' && Number.isFinite(t.brew.eyPct) && t.brew.eyPct > 0) {
    return Number(t.brew.eyPct.toFixed(1));
  }
  const tds = getTastingMeasuredTdsPct(t);
  if (tds === null) return null;
  const methodId = (t.brew.methodId || 'v60') as BrewMethodId;
  const solved = solveRefractometerExtraction({
    methodId,
    doseG: t.brew.doseG && t.brew.doseG > 0 ? t.brew.doseG : 18,
    waterPouredG: t.brew.waterG && t.brew.waterG > 0 ? t.brew.waterG : 288,
    beverageWeightG: t.brew.outG && t.brew.outG > 0 ? t.brew.outG : undefined,
    tdsPct: tds,
  });
  return Number.isFinite(solved.primaryEyPct) && solved.primaryEyPct > 0
    ? Number(solved.primaryEyPct.toFixed(1))
    : null;
}

export function describeTdsEyZone(
  tdsPct: number,
  eyPct: number,
  isEspresso = false,
): string {
  if (isEspresso || tdsPct >= 4.5) {
    if (eyPct >= 18 && eyPct <= 22.5 && tdsPct >= 7.5 && tdsPct <= 12.5) return 'Espresso Sweet Spot';
    if (eyPct < 18) return 'Under-Extracted Shot';
    if (eyPct > 22.5) return 'Over-Extracted Shot';
    return tdsPct < 7.5 ? 'Lungo / Light Shot' : 'Ristretto / Syrupy';
  }
  if (eyPct >= 18 && eyPct <= 22 && tdsPct >= 1.15 && tdsPct <= 1.45) return 'SCA Sweet Spot';
  if (eyPct >= 18 && eyPct <= 22 && tdsPct > 1.45 && tdsPct <= 1.65) return 'Rich & Balanced';
  if (eyPct < 18) return 'Under-Extracted (Sour)';
  if (eyPct > 22) return 'Over-Extracted (Bitter)';
  if (tdsPct < 1.15) return 'Tea-Like / Light';
  return 'Bold / Concentrated';
}

export function getTastingUnifiedScore0to100(t: TastingRecord): number {
  if (typeof t.cva.totalScore === 'number' && Number.isFinite(t.cva.totalScore) && t.cva.totalScore >= 50) {
    return Number(Math.min(100, t.cva.totalScore).toFixed(1));
  }
  if (typeof t.quick.ratingStars === 'number' && Number.isFinite(t.quick.ratingStars) && t.quick.ratingStars > 0) {
    return Number(Math.min(100, t.quick.ratingStars * 20).toFixed(1));
  }
  return 0;
}

export function getTastingStarRating(t: TastingRecord): number {
  if (typeof t.quick.ratingStars === 'number' && Number.isFinite(t.quick.ratingStars) && t.quick.ratingStars > 0) {
    return t.quick.ratingStars;
  }
  return 0;
}

export function getTastingCvaScore(t: TastingRecord | null | undefined): number | null {
  if (!t) return null;
  if (typeof t.cva.totalScore === 'number' && Number.isFinite(t.cva.totalScore) && t.cva.totalScore >= 50) {
    return Number(t.cva.totalScore.toFixed(1));
  }
  return null;
}

export function getTastingFlavors(t: TastingRecord): string[] {
  const raw = [
    ...(t.quick.flavorsLiked ?? []),
    ...(t.cva.flavorWords?.flavor ?? []),
    ...(t.cva.flavorWords?.fragranceAroma ?? []),
  ];
  return dedupeFlavorNotesCaseInsensitive(raw);
}

export function resolveBagOriginClean(bag: CoffeeBag | null | undefined): string {
  if (!bag) return '';
  const raw = (bag.origin ?? '').trim();
  if (raw && !/^(unknown|n\/a|none|unspecified|-+)$/i.test(raw)) {
    const split = splitCombinedOriginAndRegion(raw);
    const country = split ? split.country : canonicalizeOriginCountry(raw);
    if (country && country.toLowerCase() !== 'unknown') return country;
  }
  return resolveKnownCoffeeOrigin(bag);
}

export function resolveBagRegionClean(bag: CoffeeBag | null | undefined): string {
  if (!bag) return '';
  const reg = (bag.region ?? '').trim();
  if (reg && !/^(unknown|n\/a|none|-+)$/i.test(reg)) return reg;
  const split = splitCombinedOriginAndRegion((bag.origin ?? '').trim());
  return split?.region?.trim() ?? '';
}

export function parseElevationMeters(bag: CoffeeBag | null | undefined): number | null {
  if (!bag) return null;
  if (
    typeof bag.elevationM === 'number' &&
    Number.isFinite(bag.elevationM) &&
    bag.elevationM >= 200 &&
    bag.elevationM <= 3500
  ) {
    return Math.round(bag.elevationM);
  }
  switch (bag.elevationClass) {
    case 'low':
      return 1050;
    case 'mid':
      return 1380;
    case 'high':
      return 1700;
    case 'very_high':
      return 2050;
    default:
      return null;
  }
}

export interface ElevationBandSpec {
  readonly id: 'valley' | 'foothills' | 'highland' | 'cloud_ridge' | 'cloud_forest';
  readonly label: string;
  readonly rangeLabel: string;
  readonly minM: number;
  readonly maxM: number;
  readonly typicalFlavorHint: string;
}

export const ELEVATION_STRATA: readonly ElevationBandSpec[] = [
  {
    id: 'valley',
    label: 'Low Valley',
    rangeLabel: '<1,200m',
    minM: 0,
    maxM: 1199,
    typicalFlavorHint: 'Soft chocolate, roasted nut, mellow low acid',
  },
  {
    id: 'foothills',
    label: 'Foothills',
    rangeLabel: '1,200–1,500m',
    minM: 1200,
    maxM: 1500,
    typicalFlavorHint: 'Caramel, milk cocoa, sweet stone fruit',
  },
  {
    id: 'highland',
    label: 'Highland Slope',
    rangeLabel: '1,500–1,800m',
    minM: 1501,
    maxM: 1800,
    typicalFlavorHint: 'Balanced citrus, berry jam, syrupy clarity',
  },
  {
    id: 'cloud_ridge',
    label: 'Cloud Ridge',
    rangeLabel: '1,800–2,000m',
    minM: 1801,
    maxM: 2000,
    typicalFlavorHint: 'Dense beans, sparkling acidity, peach & floral',
  },
  {
    id: 'cloud_forest',
    label: 'Peak Cloud Forest',
    rangeLabel: '2,000m+',
    minM: 2001,
    maxM: 9999,
    typicalFlavorHint: 'Jasmine, bergamot, silky tea-like Geisha clarity',
  },
];

export function classifyElevationBand(elevationM: number | null): ElevationBandSpec | null {
  if (elevationM === null || !Number.isFinite(elevationM) || elevationM <= 0) return null;
  for (const band of ELEVATION_STRATA) {
    if (elevationM >= band.minM && elevationM <= band.maxM) return band;
  }
  return ELEVATION_STRATA[ELEVATION_STRATA.length - 1];
}

export interface ElevationBandStats {
  readonly band: ElevationBandSpec;
  readonly coffeeCount: number;
  readonly tastingCount: number;
  readonly avgStars: number | null;
  readonly avgScore0to100: number | null;
  readonly avgMeasuredTds: number | null;
  readonly topFlavors: readonly string[];
  readonly coffees: readonly CoffeeBag[];
  readonly tastingIds: readonly string[];
}

export function buildElevationMountainStats(
  coffees: readonly CoffeeBag[],
  tastings: readonly TastingRecord[],
): ElevationBandStats[] {
  const byBagId = new Map<string, TastingRecord[]>();
  for (const t of tastings) {
    const arr = byBagId.get(t.coffeeId) ?? [];
    arr.push(t);
    byBagId.set(t.coffeeId, arr);
  }

  return ELEVATION_STRATA.map((band) => {
    const matchedBags: CoffeeBag[] = [];
    const matchedTastings: TastingRecord[] = [];
    const flavorCounts = new Map<string, number>();

    for (const bag of coffees) {
      const m = parseElevationMeters(bag);
      const b = classifyElevationBand(m);
      if (b?.id !== band.id) continue;
      matchedBags.push(bag);

      const idSet = new Set<string>([bag.id, bag.coffeeId, ...(bag.legacyCoffeeIds ?? [])]);
      for (const id of idSet) {
        const list = byBagId.get(id);
        if (list) {
          for (const t of list) {
            if (!matchedTastings.some((x) => x.id === t.id)) {
              matchedTastings.push(t);
            }
          }
        }
      }
      for (const note of normalizeBagNotes(bag.bagNotes, bag.bagNotesRaw, 5)) {
        const key = note.trim();
        if (key) flavorCounts.set(key, (flavorCounts.get(key) ?? 0) + 1);
      }
    }

    let starSum = 0;
    let starN = 0;
    let scoreSum = 0;
    let scoreN = 0;
    let tdsSum = 0;
    let tdsN = 0;

    for (const t of matchedTastings) {
      const st = getTastingStarRating(t);
      if (st > 0) {
        starSum += st;
        starN += 1;
      }
      const sc = getTastingUnifiedScore0to100(t);
      if (sc > 0) {
        scoreSum += sc;
        scoreN += 1;
      }
      const tds = getTastingMeasuredTdsPct(t);
      if (tds !== null) {
        tdsSum += tds;
        tdsN += 1;
      }
      for (const fl of getTastingFlavors(t)) {
        flavorCounts.set(fl, (flavorCounts.get(fl) ?? 0) + 2);
      }
    }

    const topFlavors = [...flavorCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([n]) => n);

    return {
      band,
      coffeeCount: matchedBags.length,
      tastingCount: matchedTastings.length,
      avgStars: starN > 0 ? Number((starSum / starN).toFixed(1)) : null,
      avgScore0to100: scoreN > 0 ? Number((scoreSum / scoreN).toFixed(1)) : null,
      avgMeasuredTds: tdsN > 0 ? Number((tdsSum / tdsN).toFixed(2)) : null,
      topFlavors,
      coffees: matchedBags,
      tastingIds: matchedTastings.map((t) => t.id),
    };
  });
}

export interface BagReviewSummary {
  readonly bag: CoffeeBag;
  readonly tastings: readonly TastingRecord[];
  readonly tastingCount: number;
  readonly bestStars: number;
  readonly avgStars: number;
  readonly bestCva: number | null;
  readonly bestScore0to100: number;
  readonly latestMeasuredTdsPct: number | null;
  readonly latestMeasuredEyPct: number | null;
  readonly hasGold: boolean;
  readonly latestDate: string;
  readonly originClean: string;
  readonly regionClean: string;
  readonly elevationM: number | null;
  readonly palateMatchPct: number | null;
}

export function computeBagPalateMatchEstimate(
  bag: CoffeeBag,
  coffees: readonly CoffeeBag[],
  tastings: readonly TastingRecord[],
): { readonly matchPct: number | null; readonly reasons: readonly string[] } {
  if (tastings.length === 0) {
    return { matchPct: null, reasons: [] };
  }

  const likedFlavorWeights = new Map<string, number>();
  const originWeights = new Map<string, number>();
  const processWeights = new Map<string, number>();
  const roastWeights = new Map<string, number>();

  const bagById = new Map<string, CoffeeBag>();
  for (const c of coffees) {
    bagById.set(c.id, c);
    bagById.set(c.coffeeId, c);
  }

  for (const t of tastings) {
    const score = getTastingUnifiedScore0to100(t);
    const weight = score >= 85 || t.dialIn.locked ? 2.2 : score >= 75 ? 1.2 : score > 0 && score < 60 ? -1.0 : 0.4;
    for (const fl of getTastingFlavors(t)) {
      const k = fl.toLowerCase();
      likedFlavorWeights.set(k, (likedFlavorWeights.get(k) ?? 0) + weight);
    }
    const refBag = bagById.get(t.coffeeId);
    const orig = (resolveBagOriginClean(refBag) || t.coffee.origin || '').trim().toLowerCase();
    if (orig && orig !== 'unknown') {
      originWeights.set(orig, (originWeights.get(orig) ?? 0) + weight);
    }
    const proc = (refBag?.process || t.coffee.process || '').toLowerCase();
    if (proc && proc !== 'unknown') {
      processWeights.set(proc, (processWeights.get(proc) ?? 0) + weight);
    }
    const roast = (refBag?.roastLevel || t.coffee.roastLevel || '').toLowerCase();
    if (roast && roast !== 'unknown') {
      roastWeights.set(roast, (roastWeights.get(roast) ?? 0) + weight);
    }
  }

  let pct = 64;
  const reasons: string[] = [];

  const bagNotes = normalizeBagNotes(bag.bagNotes, bag.bagNotesRaw, 6);
  let flavorBonus = 0;
  const matchedFlavors: string[] = [];
  for (const n of bagNotes) {
    const low = n.toLowerCase();
    let hit = likedFlavorWeights.get(low) ?? 0;
    if (hit === 0) {
      for (const [k, v] of likedFlavorWeights.entries()) {
        if (k.includes(low) || low.includes(k)) {
          hit += v * 0.6;
          break;
        }
      }
    }
    if (hit > 0) {
      flavorBonus += Math.min(8, hit * 3.5);
      matchedFlavors.push(n);
    } else if (hit < 0) {
      flavorBonus -= 6;
    }
  }
  pct += Math.min(20, Math.max(-15, flavorBonus));
  if (matchedFlavors.length > 0) {
    reasons.push(`Notes you love: ${matchedFlavors.slice(0, 2).join(', ')}`);
  }

  const orig = resolveBagOriginClean(bag).toLowerCase();
  if (orig && (originWeights.get(orig) ?? 0) > 0) {
    pct += Math.min(10, (originWeights.get(orig) ?? 0) * 3.5);
    reasons.push(`${resolveBagOriginClean(bag)} winner`);
  }
  const proc = (bag.process ?? '').toLowerCase();
  if (proc && proc !== 'unknown' && (processWeights.get(proc) ?? 0) > 0) {
    pct += Math.min(6, (processWeights.get(proc) ?? 0) * 2.2);
  }
  const roast = (bag.roastLevel ?? '').toLowerCase();
  if (roast && roast !== 'unknown' && (roastWeights.get(roast) ?? 0) > 0) {
    pct += Math.min(5, (roastWeights.get(roast) ?? 0) * 2);
  }

  // Own tasting history reinforces confidence
  const idSet = new Set<string>([bag.id, bag.coffeeId, ...(bag.legacyCoffeeIds ?? [])]);
  const own = tastings.filter((t) => idSet.has(t.coffeeId));
  if (own.length > 0) {
    const bestOwn = Math.max(...own.map(getTastingUnifiedScore0to100));
    if (bestOwn > 0) {
      pct = pct * 0.45 + bestOwn * 0.55;
    }
  }

  return {
    matchPct: Math.max(38, Math.min(99, Math.round(pct))),
    reasons,
  };
}

export function summarizeBagReviews(
  bag: CoffeeBag,
  coffees: readonly CoffeeBag[],
  tastings: readonly TastingRecord[],
): BagReviewSummary {
  const idSet = new Set<string>([bag.id, bag.coffeeId, ...(bag.legacyCoffeeIds ?? [])]);
  const matching = sortTastingsChronologicallyAsc(
    tastings.filter((t) => idSet.has(t.coffeeId)),
  );
  let bestStars = typeof bag.bestRatingStars === 'number' ? bag.bestRatingStars : 0;
  let starSum = 0;
  let starN = 0;
  let bestCva: number | null =
    typeof bag.bestCvaScore === 'number' && bag.bestCvaScore >= 50 ? bag.bestCvaScore : null;
  let bestScore0to100 = 0;
  let latestMeasuredTdsPct: number | null = null;
  let latestMeasuredEyPct: number | null = null;
  let hasGold = Boolean(bag.goldLockedTastingId);
  let latestDate = bag.roastDate || bag.createdAt?.slice(0, 10) || '';

  for (const t of matching) {
    const st = getTastingStarRating(t);
    if (st > 0) {
      if (st > bestStars) bestStars = st;
      starSum += st;
      starN += 1;
    }
    const cva = getTastingCvaScore(t);
    if (cva !== null && (bestCva === null || cva > bestCva)) {
      bestCva = cva;
    }
    const sc = getTastingUnifiedScore0to100(t);
    if (sc > bestScore0to100) bestScore0to100 = sc;
    const tds = getTastingMeasuredTdsPct(t);
    if (tds !== null) {
      latestMeasuredTdsPct = tds;
      latestMeasuredEyPct = getTastingEffectiveEyPct(t);
    }
    if (t.dialIn.locked) hasGold = true;
    const dt = t.cuppingDate || t.savedAt.slice(0, 10);
    if (dt > latestDate) latestDate = dt;
  }

  if (bestScore0to100 === 0) {
    if (bestCva !== null) bestScore0to100 = bestCva;
    else if (bestStars > 0) bestScore0to100 = bestStars * 20;
  }

  const palate = computeBagPalateMatchEstimate(bag, coffees, tastings);

  return {
    bag,
    tastings: matching,
    tastingCount: matching.length,
    bestStars,
    avgStars: starN > 0 ? Number((starSum / starN).toFixed(1)) : bestStars,
    bestCva,
    bestScore0to100,
    latestMeasuredTdsPct,
    latestMeasuredEyPct,
    hasGold,
    latestDate,
    originClean: resolveBagOriginClean(bag),
    regionClean: resolveBagRegionClean(bag),
    elevationM: parseElevationMeters(bag),
    palateMatchPct: palate.matchPct,
  };
}

export interface BrewPointCluster {
  readonly clusterKey: string;
  readonly tastingIds: readonly string[];
  readonly centerX: number;
  readonly centerY: number;
}

export function clusterBalancePoints(points: readonly TasteBalancePoint[]): Map<string, string[]> {
  const clusters: Array<{ cx: number; cy: number; ids: string[] }> = [];
  for (const pt of points) {
    let joined = false;
    for (const c of clusters) {
      if (Math.hypot(pt.extractionX - c.cx, pt.strengthY - c.cy) <= 0.08) {
        c.ids.push(pt.tastingId);
        joined = true;
        break;
      }
    }
    if (!joined) {
      clusters.push({ cx: pt.extractionX, cy: pt.strengthY, ids: [pt.tastingId] });
    }
  }
  const balMap = new Map<string, string[]>();
  for (const c of clusters) {
    for (const id of c.ids) {
      balMap.set(id, c.ids);
    }
  }
  return balMap;
}

export function clusterControlPoints(
  points: readonly ControlChartBrewPoint[],
  isEspressoDomain: boolean,
): Map<string, string[]> {
  const eyTol = 0.65;
  const tdsTol = isEspressoDomain ? 0.45 : 0.07;
  const clusters: Array<{ ey: number; tds: number; ids: string[] }> = [];
  for (const pt of points) {
    let joined = false;
    for (const c of clusters) {
      if (Math.abs(pt.eyPct - c.ey) <= eyTol && Math.abs(pt.tdsPct - c.tds) <= tdsTol) {
        c.ids.push(pt.tastingId);
        joined = true;
        break;
      }
    }
    if (!joined) {
      clusters.push({ ey: pt.eyPct, tds: pt.tdsPct, ids: [pt.tastingId] });
    }
  }
  const map = new Map<string, string[]>();
  for (const c of clusters) {
    for (const id of c.ids) {
      map.set(id, c.ids);
    }
  }
  return map;
}

export interface PalateDriverSideSummary {
  readonly cupCount: number;
  readonly avgStars: number | null;
  readonly avgScore0to100: number | null;
  readonly topRegion: string;
  readonly topProcess: string;
  readonly topRoast: string;
  readonly avgElevationM: number | null;
  readonly avgGrindUm: number | null;
  readonly avgTempF: number | null;
  readonly avgMeasuredTdsPct: number | null;
  readonly topNotes: readonly string[];
}

export interface PalateDriverComparisonRow {
  readonly id: 'tds' | 'dial' | 'terroir' | 'notes';
  readonly label: string;
  readonly topValue: string;
  readonly lowValue: string;
  readonly deltaBadge: string;
  readonly topBarPct: number;
  readonly lowBarPct: number;
}

export interface PalateDriverComparison {
  readonly ready: boolean;
  readonly top: PalateDriverSideSummary;
  readonly low: PalateDriverSideSummary;
  readonly rows: readonly PalateDriverComparisonRow[];
  readonly topLovedNotes: readonly string[];
  readonly lowOffNotesAndSymptoms: readonly string[];
  readonly takeaway: string;
}

const SYMPTOM_READABLE_LABELS: Record<string, string> = {
  sour: 'Too Sour',
  bitter: 'Too Bitter',
  thin: 'Weak & Watery',
  weak: 'Weak & Watery',
  strong: 'Heavy & Muddy',
  heavy: 'Heavy & Muddy',
  astringent: 'Dry / Astringent',
  hollow: 'Flat / Hollow',
};

function summarizeDriverCohort(
  cohort: readonly { readonly t: TastingRecord; readonly bag: CoffeeBag | null; readonly score: number }[],
): PalateDriverSideSummary {
  const regionCounts = new Map<string, number>();
  const procCounts = new Map<string, number>();
  const roastCounts = new Map<string, number>();
  const likedNoteCounts = new Map<string, number>();

  let starSum = 0;
  let starN = 0;
  let scoreSum = 0;
  let elevSum = 0;
  let elevN = 0;
  let grindSum = 0;
  let grindN = 0;
  let tempSum = 0;
  let tempN = 0;
  let tdsSum = 0;
  let tdsN = 0;

  for (const item of cohort) {
    const { t, bag, score } = item;
    scoreSum += score;
    const st = getTastingStarRating(t);
    if (st > 0) {
      starSum += st;
      starN += 1;
    }
    const reg = buildCountryRegionLabel(bag, t.coffee.origin, t.coffee.region);
    if (reg) regionCounts.set(reg, (regionCounts.get(reg) ?? 0) + 1);
    const proc = (bag?.process && bag.process !== 'unknown' ? bag.process : t.coffee.process) || '';
    if (proc && proc !== 'unknown') procCounts.set(proc, (procCounts.get(proc) ?? 0) + 1);
    const roast = (bag?.roastLevel && bag.roastLevel !== 'unknown' ? bag.roastLevel : t.coffee.roastLevel) || '';
    if (roast && roast !== 'unknown') roastCounts.set(roast, (roastCounts.get(roast) ?? 0) + 1);
    const rawTastingElev =
      typeof t.coffee.elevationM === 'number' &&
      Number.isFinite(t.coffee.elevationM) &&
      t.coffee.elevationM >= 200 &&
      t.coffee.elevationM <= 3500
        ? Math.round(t.coffee.elevationM)
        : null;
    const elev = parseElevationMeters(bag) ?? rawTastingElev;
    if (elev && elev >= 200 && elev <= 3500) {
      elevSum += elev;
      elevN += 1;
    }
    if (typeof t.brew.grindTargetUm === 'number' && Number.isFinite(t.brew.grindTargetUm) && t.brew.grindTargetUm > 100) {
      grindSum += t.brew.grindTargetUm;
      grindN += 1;
    }
    if (typeof t.brew.tempF === 'number' && Number.isFinite(t.brew.tempF) && t.brew.tempF > 100) {
      tempSum += t.brew.tempF;
      tempN += 1;
    }
    const tds = getTastingMeasuredTdsPct(t);
    if (tds !== null) {
      tdsSum += tds;
      tdsN += 1;
    }
    for (const fl of getTastingFlavors(t)) {
      const clean = fl.trim();
      if (clean) likedNoteCounts.set(clean, (likedNoteCounts.get(clean) ?? 0) + 1);
    }
  }

  const pickTop = (m: Map<string, number>): string =>
    [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? '--';

  const topNotes = dedupeFlavorNotesCaseInsensitive(
    [...likedNoteCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 4)
      .map(([n]) => n),
  );

  return {
    cupCount: cohort.length,
    avgStars: starN > 0 ? Number((starSum / starN).toFixed(1)) : null,
    avgScore0to100: cohort.length > 0 ? Number((scoreSum / cohort.length).toFixed(1)) : null,
    topRegion: pickTop(regionCounts),
    topProcess: pickTop(procCounts),
    topRoast: pickTop(roastCounts),
    avgElevationM: elevN > 0 ? Math.round(elevSum / elevN) : null,
    avgGrindUm: grindN > 0 ? Math.round(grindSum / grindN) : null,
    avgTempF: tempN > 0 ? Math.round(tempSum / tempN) : null,
    avgMeasuredTdsPct: tdsN > 0 ? Number((tdsSum / tdsN).toFixed(2)) : null,
    topNotes,
  };
}

/** BT-207 & BT-214: Discriminative "Why You Love Your Top Cups" Palate Driver Comparison */
export function computePalateDriverComparison(
  coffees: readonly CoffeeBag[],
  tastings: readonly TastingRecord[],
): PalateDriverComparison {
  const bagById = new Map<string, CoffeeBag>();
  for (const c of coffees) {
    bagById.set(c.id, c);
    bagById.set(c.coffeeId, c);
    for (const leg of c.legacyCoffeeIds ?? []) bagById.set(leg, c);
  }
  const scored = tastings
    .map((t) => {
      const st = getTastingStarRating(t);
      const sc = st > 0 ? st * 20 : getTastingUnifiedScore0to100(t);
      return {
        t,
        bag: bagById.get(t.coffeeId) ?? null,
        score: sc,
        stars: st > 0 ? st : sc / 20,
      };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length < 2) {
    const empty = summarizeDriverCohort([]);
    return {
      ready: false,
      top: scored.length === 1 ? summarizeDriverCohort(scored) : empty,
      low: empty,
      rows: [],
      topLovedNotes: [],
      lowOffNotesAndSymptoms: [],
      takeaway: 'Rate 2+ cups to compare what separates your favorite cups from your least favorite ones.',
    };
  }

  const sliceSize = Math.max(1, Math.min(6, Math.floor(scored.length / 2)));
  const topCohort = scored.slice(0, sliceSize);
  const lowCohort = scored.slice(-sliceSize);
  const top = summarizeDriverCohort(topCohort);
  const low = summarizeDriverCohort(lowCohort);

  // 1. Vault-wide rating lift by Origin/Region & Altitude Stratum (guaranteed distinct Top vs Lowest!)
  const vaultMeanStars = scored.reduce((acc, x) => acc + x.stars, 0) / scored.length;
  const traitStats = new Map<
    string,
    { label: string; groupKey: string; sum: number; n: number }
  >();
  const addTrait = (key: string, label: string, groupKey: string, stars: number): void => {
    const prev = traitStats.get(key) ?? { label, groupKey, sum: 0, n: 0 };
    prev.sum += stars;
    prev.n += 1;
    traitStats.set(key, prev);
  };
  for (const item of scored) {
    const country = resolveBagOriginClean(item.bag) || canonicalizeOriginCountry(item.t.coffee.origin || '');
    const reg = buildCountryRegionLabel(item.bag, item.t.coffee.origin, item.t.coffee.region);
    if (country && country.toLowerCase() !== 'unknown') {
      addTrait(`origin:${country.toLowerCase()}`, country, country.toLowerCase(), item.stars);
    }
    if (reg && reg.includes(' · ')) {
      addTrait(`region:${reg.toLowerCase()}`, reg, country.toLowerCase() || reg.toLowerCase(), item.stars);
    }
    const rawElev =
      typeof item.t.coffee.elevationM === 'number' &&
      item.t.coffee.elevationM >= 200 &&
      item.t.coffee.elevationM <= 3500
        ? item.t.coffee.elevationM
        : null;
    const band = classifyElevationBand(parseElevationMeters(item.bag) ?? rawElev);
    if (band) {
      addTrait(`elev:${band.id}`, `${band.rangeLabel} ${band.label}`, `elev:${band.id}`, item.stars);
    }
  }
  const allTraits = [...traitStats.values()].map((tr) => {
    const mean = tr.sum / tr.n;
    // Bayesian lift dampens 1-cup flukes so 8-cup Ethiopia beats 1-cup flukes
    const bayesMean = (tr.n * mean + 2.0 * vaultMeanStars) / (tr.n + 2.0);
    return { ...tr, mean, lift: bayesMean - vaultMeanStars };
  });
  const multiCupTraits = allTraits.filter((tr) => tr.n >= 2);
  const pool = multiCupTraits.length >= 2 ? multiCupTraits : allTraits;
  const bestTrait = [...pool].sort((a, b) => b.lift - a.lift || b.n - a.n)[0] ?? null;
  const worstTrait =
    [...pool]
      .filter((tr) => !bestTrait || (tr.label !== bestTrait.label && tr.groupKey !== bestTrait.groupKey))
      .sort((a, b) => a.lift - b.lift || b.n - a.n)[0] ??
    [...allTraits]
      .filter((tr) => !bestTrait || tr.label !== bestTrait.label)
      .sort((a, b) => a.lift - b.lift || b.n - a.n)[0] ??
    null;

  // 2. Discriminative Loved Notes (over-indexing in Top) vs Logged Off-Notes & Dial-In Symptoms (NEVER bag-label Berry/Cherry on Lowest!)
  const lowLikedSet = new Set<string>();
  for (const item of lowCohort) {
    for (const fl of getTastingFlavors(item.t)) {
      lowLikedSet.add(fl.trim().toLowerCase());
    }
  }
  const topNoteCounts = new Map<string, number>();
  for (const item of topCohort) {
    for (const fl of getTastingFlavors(item.t)) {
      const clean = fl.trim();
      if (!clean) continue;
      // Weight notes exclusive to top cups higher so shared bag-label words don't dominate
      const weight = lowLikedSet.has(clean.toLowerCase()) ? 1 : 2.5;
      topNoteCounts.set(clean, (topNoteCounts.get(clean) ?? 0) + weight);
    }
  }
  const topLovedNotes = dedupeFlavorNotesCaseInsensitive(
    [...topNoteCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 4)
      .map(([n]) => n),
  );

  const offCounts = new Map<string, number>();
  for (const item of lowCohort) {
    for (const bad of item.t.quick.flavorsNotLiked ?? []) {
      const clean = bad.trim();
      if (clean) offCounts.set(clean, (offCounts.get(clean) ?? 0) + 2);
    }
    const sym = (item.t.dialIn.symptom ?? '').trim().toLowerCase();
    if (sym && sym !== 'great') {
      const readable = SYMPTOM_READABLE_LABELS[sym] ?? sym;
      offCounts.set(readable, (offCounts.get(readable) ?? 0) + 1.5);
    }
  }
  const lowOffNotesAndSymptoms = dedupeFlavorNotesCaseInsensitive(
    [...offCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 4)
      .map(([n]) => n),
  );

  // 3. Build 4 Visual Horizontal Comparison Rows
  const tdsTopStr = top.avgMeasuredTdsPct !== null ? `${top.avgMeasuredTdsPct.toFixed(2)}% TDS` : 'No R2 readings yet';
  const tdsLowStr = low.avgMeasuredTdsPct !== null ? `${low.avgMeasuredTdsPct.toFixed(2)}% TDS` : 'No R2 readings yet';
  const tdsDelta =
    top.avgMeasuredTdsPct !== null && low.avgMeasuredTdsPct !== null
      ? (() => {
          const d = top.avgMeasuredTdsPct - low.avgMeasuredTdsPct;
          return Math.abs(d) < 0.02
            ? 'Similar strength'
            : `${d > 0 ? '+' : ''}${d.toFixed(2)}% ${Math.abs(top.avgMeasuredTdsPct - 1.35) < Math.abs(low.avgMeasuredTdsPct - 1.35) ? '· Closer to sweet spot' : ''}`;
        })()
      : 'Add DiFluid R2 readings';
  const tdsMaxRef = Math.max(1.8, top.avgMeasuredTdsPct ?? 1.4, low.avgMeasuredTdsPct ?? 1.4);

  const dialTopParts: string[] = [];
  if (top.avgTempF) dialTopParts.push(`${top.avgTempF}°F`);
  if (top.avgGrindUm) dialTopParts.push(`${top.avgGrindUm} µm`);
  const dialLowParts: string[] = [];
  if (low.avgTempF) dialLowParts.push(`${low.avgTempF}°F`);
  if (low.avgGrindUm) dialLowParts.push(`${low.avgGrindUm} µm`);
  const dialDeltaParts: string[] = [];
  if (top.avgTempF && low.avgTempF && top.avgTempF !== low.avgTempF) {
    const dt = top.avgTempF - low.avgTempF;
    dialDeltaParts.push(`${dt > 0 ? '+' : ''}${dt}°F`);
  }
  if (top.avgGrindUm && low.avgGrindUm && Math.abs(top.avgGrindUm - low.avgGrindUm) >= 5) {
    const dg = top.avgGrindUm - low.avgGrindUm;
    dialDeltaParts.push(`${Math.abs(dg)} µm ${dg < 0 ? 'finer' : 'coarser'}`);
  }

  const terroirTopStr = bestTrait
    ? `${bestTrait.label} · ★ ${bestTrait.mean.toFixed(1)} (${bestTrait.n} ${bestTrait.n === 1 ? 'cup' : 'cups'})`
    : 'Add origins & altitudes';
  const terroirLowStr = worstTrait
    ? `${worstTrait.label} · ★ ${worstTrait.mean.toFixed(1)} (${worstTrait.n} ${worstTrait.n === 1 ? 'cup' : 'cups'})`
    : 'Needs 2+ origins';
  const terroirDeltaStr =
    bestTrait && worstTrait
      ? `+${Math.max(0, bestTrait.mean - worstTrait.mean).toFixed(1)}★ lift`
      : 'Terroir lift';

  const rows: PalateDriverComparisonRow[] = [
    {
      id: 'tds',
      label: 'Measured Strength (TDS %)',
      topValue: tdsTopStr,
      lowValue: tdsLowStr,
      deltaBadge: tdsDelta,
      topBarPct: top.avgMeasuredTdsPct !== null ? Math.min(100, Math.max(18, (top.avgMeasuredTdsPct / tdsMaxRef) * 100)) : 0,
      lowBarPct: low.avgMeasuredTdsPct !== null ? Math.min(100, Math.max(18, (low.avgMeasuredTdsPct / tdsMaxRef) * 100)) : 0,
    },
    {
      id: 'dial',
      label: 'Water Temp & Grind Dial',
      topValue: dialTopParts.join(' · ') || '--',
      lowValue: dialLowParts.join(' · ') || '--',
      deltaBadge: dialDeltaParts.join(' · ') || 'Matched recipe dial',
      topBarPct: top.avgTempF ? Math.min(100, Math.max(20, ((top.avgTempF - 185) / 27) * 100)) : 50,
      lowBarPct: low.avgTempF ? Math.min(100, Math.max(20, ((low.avgTempF - 185) / 27) * 100)) : 50,
    },
    {
      id: 'terroir',
      label: 'Standout Terroir (vs. Vault Avg)',
      topValue: terroirTopStr,
      lowValue: terroirLowStr,
      deltaBadge: terroirDeltaStr,
      topBarPct: bestTrait ? Math.min(100, Math.max(18, ((bestTrait.mean - 2.0) / 3.0) * 100)) : 0,
      lowBarPct: worstTrait ? Math.min(100, Math.max(18, ((worstTrait.mean - 2.0) / 3.0) * 100)) : 0,
    },
    {
      id: 'notes',
      label: 'Loved Notes vs. Logged Off-Notes',
      topValue: topLovedNotes.join(' · ') || 'Log liked cup notes',
      lowValue: lowOffNotesAndSymptoms.join(' · ') || 'No off-notes or defects logged',
      deltaBadge:
        lowOffNotesAndSymptoms.length > 0
          ? `${lowOffNotesAndSymptoms.length} friction ${lowOffNotesAndSymptoms.length === 1 ? 'signal' : 'signals'}`
          : 'Clean low-end cups',
      topBarPct: topLovedNotes.length > 0 ? Math.min(100, 40 + topLovedNotes.length * 15) : 0,
      lowBarPct: lowOffNotesAndSymptoms.length > 0 ? Math.min(100, 35 + lowOffNotesAndSymptoms.length * 15) : 0,
    },
  ];

  // BT-214: Crisp natural English takeaway with explicit verb "lands"
  const hints: string[] = [];
  if (bestTrait && bestTrait.lift > 0.05) {
    hints.push(`your best cups lean toward ${bestTrait.label} (★ ${bestTrait.mean.toFixed(1)})`);
  }
  if (top.avgMeasuredTdsPct !== null && low.avgMeasuredTdsPct !== null && Math.abs(top.avgMeasuredTdsPct - low.avgMeasuredTdsPct) >= 0.04) {
    hints.push(`measured strength lands around ${top.avgMeasuredTdsPct.toFixed(2)}% TDS`);
  } else if (dialDeltaParts.length > 0) {
    hints.push(`brews are dialed ${dialDeltaParts.join(' and ')}`);
  }
  const takeaway =
    hints.length > 0
      ? `Your palate lights up when ${hints.join(' and ')}.`
      : `Comparing your top ${top.cupCount} rated cups against your lowest ${low.cupCount} cups across extraction, dial-in, and terroir lift.`;

  return {
    ready: true,
    top,
    low,
    rows,
    topLovedNotes,
    lowOffNotesAndSymptoms,
    takeaway,
  };
}
