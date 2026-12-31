/**
 * BeanTelligence — Sprint 15 (v2.2.0) Signature Tactile Instruments & Canvas Engine
 *
 * 100% bespoke SVG & High-DPI HTML5 Canvas craft (zero stock icon packs, zero emojis,
 * zero em-dashes, zero `<12px` SVG labels, zero NaN coordinates):
 *  1. Post-Pour TRPM5 (130–145°F) Cooling-Cup Sweet-Spot Clock (`computeCupCoolingSnapshot`, `renderCoolingSweetSpotArcSvg`)
 *  2. Blind Sip & Gold Roastery Foil Scratch-Off Reveal (`computeBlindPalateMatch`, `renderRoasteryFoilSealSvg`)
 *  3. Morning Barista Concierge (`recommendMorningConciergePicks`) & Worth Re-Buying Hall of Fame (`computeJoyPerDollarHallOfFame`)
 *  4. High-DPI 1080x1350 Gold Recipe Trading Card PNG + Universal `BTGOLD1:` Cross-Grinder Share Code
 *  5. Coin-Calibrated (US Quarter 24.26 mm / 1 Euro 23.25 mm / Credit Card 85.60 mm) 1:1 Grind Cluster Comparator
 *  6. Vintage Origin & Independent Café Postmark Stamp Book (`buildPassportStamps`, `renderPostmarkStampSvg`)
 */

import type {
  BrewMethodId,
  BrewRecipe,
  BrewTechniqueId,
  CoffeeBag,
  GoldRecipeSharePayload as CoreGoldRecipeSharePayload,
  ProcessMethod,
  RoastLevel,
  ShopDrinkRecord,
  TastingRecord,
  TempUnit,
} from '../../core/contracts.ts';
import {
  classifyBagFlavorPalette,
  computePhysicalPixelsPerMm,
  decodeAndTranslateGoldRecipeShareCode,
  encodeGoldRecipeShareCode as encodeCoreGoldRecipeCode,
  lookupKnownRoasterWebsiteUrl,
  PHYSICAL_CALIBRATION_REFERENCES,
  PHYSICAL_GRIND_CLUSTER_BANDS,
} from '../../core/index.ts';
import type {
  ConciergeMood,
  CoolingVesselType,
  ShelfBagCardViewModel,
} from '../types.ts';
import { escapeHtml, formatRatio, formatTemp, normalizeBagNotes } from './formatters.ts';

// ---------------------------------------------------------------------------
// 1. Post-Pour TRPM5 (130–145°F) Cooling-Cup Sweet-Spot Physics & Thermal Arc
// ---------------------------------------------------------------------------

export type CoolingThermalZone = 'too_hot' | 'aroma_open' | 'trpm5_sweet_spot' | 'juicy_cool';

export interface CupCoolingSnapshot {
  readonly estimatedCupTempF: number;
  readonly estimatedCupTempC: number;
  readonly zone: CoolingThermalZone;
  readonly zoneHeadline: string;
  readonly sensoryWhatToNotice: string;
  readonly secondsToSweetSpot: number;
}

const VESSEL_COOLING_PARAMS: Record<
  CoolingVesselType,
  { readonly dropF: number; readonly minStartF: number; readonly maxStartF: number; readonly k: number; readonly label: string }
> = {
  ceramic_mug: { dropF: 28, minStartF: 155, maxStartF: 180, k: 0.0029, label: 'Ceramic Mug' },
  glass_server: { dropF: 32, minStartF: 152, maxStartF: 176, k: 0.0033, label: 'Glass Carafe' },
  double_wall_tumbler: {
    dropF: 20,
    minStartF: 162,
    maxStartF: 186,
    k: 0.00125,
    label: 'Insulated Tumbler',
  },
};

export function computeCupCoolingSnapshot(
  initialBrewTempF: number,
  vesselType: CoolingVesselType,
  elapsedPostPourS: number,
  ambientF = 70,
): CupCoolingSnapshot {
  const cfg = VESSEL_COOLING_PARAMS[vesselType] ?? VESSEL_COOLING_PARAMS.ceramic_mug;
  const safeBrewF = Number.isFinite(initialBrewTempF) ? initialBrewTempF : 202;
  const safeElapsed = Math.max(0, Number.isFinite(elapsedPostPourS) ? elapsedPostPourS : 0);
  const startCupF = Math.max(cfg.minStartF, Math.min(cfg.maxStartF, safeBrewF - cfg.dropF));
  const tempF = ambientF + (startCupF - ambientF) * Math.exp(-cfg.k * safeElapsed);
  const clampedF = Math.max(ambientF, Math.min(205, tempF));
  const tempC = ((clampedF - 32) * 5) / 9;

  const sweetSpotEntryF = 145;
  let secondsToSweetSpot = 0;
  if (clampedF > sweetSpotEntryF && startCupF > ambientF) {
    const ratio = (sweetSpotEntryF - ambientF) / (clampedF - ambientF);
    if (ratio > 0 && ratio < 1) {
      secondsToSweetSpot = Math.max(0, Math.round(-Math.log(ratio) / cfg.k));
    }
  }

  let zone: CoolingThermalZone = 'trpm5_sweet_spot';
  let zoneHeadline = 'Peak Sweetness Window (130–145°F)';
  let sensoryWhatToNotice =
    '130–145°F is where TRPM5 tongue receptors peak. Sip slowly to taste natural sugars and rounded fruit.';

  if (clampedF > 158) {
    zone = 'too_hot';
    zoneHeadline = 'Scalding Aroma Plume · Let Rest';
    sensoryWhatToNotice =
      'Above 158°F heat numbs sweet receptors. Smell the rising aromatics while the cup settles.';
  } else if (clampedF > 145) {
    zone = 'aroma_open';
    zoneHeadline = 'Aroma Opening · Acidity Leading';
    sensoryWhatToNotice =
      'Bright floral and citrus notes wake up first. Peak TRPM5 sweetness opens right at 145°F.';
  } else if (clampedF < 130) {
    zone = 'juicy_cool';
    zoneHeadline = 'Juicy Clarity · Structural Finish';
    sensoryWhatToNotice =
      'Cooler sips reveal crystal fruit clarity, tea-like sweetness, and clean aftertaste.';
  }

  return {
    estimatedCupTempF: clampedF,
    estimatedCupTempC: tempC,
    zone,
    zoneHeadline,
    sensoryWhatToNotice,
    secondsToSweetSpot,
  };
}

export function renderCoolingSweetSpotArcSvg(
  snapshot: CupCoolingSnapshot,
  tempUnit: TempUnit,
): string {
  // Arc maps 115°F (right, 0°) -> 195°F (left, 180°) across top semicircle
  const cx = 140;
  const cy = 122;
  const r = 92;
  const tempToRad = (tF: number): number => {
    const frac = Math.max(0, Math.min(1, (195 - tF) / (195 - 115)));
    return Math.PI * (1 - frac);
  };
  const pt = (tF: number, rad = r): { x: number; y: number } => {
    const a = tempToRad(tF);
    return {
      x: +(cx + rad * Math.cos(a)).toFixed(1),
      y: +(cy - rad * Math.sin(a)).toFixed(1),
    };
  };
  const arcPath = (fromF: number, toF: number): string => {
    const p1 = pt(fromF);
    const p2 = pt(toF);
    return `M ${p1.x} ${p1.y} A ${r} ${r} 0 0 1 ${p2.x} ${p2.y}`;
  };

  const needleInner = pt(snapshot.estimatedCupTempF, r - 18);
  const needleOuter = pt(snapshot.estimatedCupTempF, r + 5);
  const needleDot = pt(snapshot.estimatedCupTempF, r);
  const displayTemp =
    tempUnit === 'C'
      ? `${Math.round(snapshot.estimatedCupTempC)}°C`
      : `${Math.round(snapshot.estimatedCupTempF)}°F`;
  const leftLabel = tempUnit === 'C' ? '91°C' : '195°F';
  const peakLabel = tempUnit === 'C' ? '54–63°C' : '130–145°F';
  const rightLabel = tempUnit === 'C' ? '46°C' : '115°F';
  const activeStroke =
    snapshot.zone === 'trpm5_sweet_spot'
      ? '#F5BE4F'
      : snapshot.zone === 'too_hot'
        ? '#E36943'
        : snapshot.zone === 'aroma_open'
          ? '#F0A24B'
          : '#7AC4D6';

  return `
    <svg class="bt-cooling-arc-svg" viewBox="0 0 280 152" width="280" height="152" role="img" aria-label="Cup cooling curve currently at ${escapeHtml(displayTemp)}" xmlns="http://www.w3.org/2000/svg">
      <path d="${arcPath(195, 115)}" fill="none" stroke="rgba(246,243,236,0.16)" stroke-width="14" stroke-linecap="round"/>
      <path d="${arcPath(195, 158)}" fill="none" stroke="#C84620" stroke-width="12" stroke-linecap="round" opacity="0.72"/>
      <path d="${arcPath(158, 145)}" fill="none" stroke="#D98A36" stroke-width="12" opacity="0.82"/>
      <path d="${arcPath(145, 130)}" fill="none" stroke="#F5BE4F" stroke-width="16" stroke-linecap="round"/>
      <path d="${arcPath(130, 115)}" fill="none" stroke="#5FA7BA" stroke-width="12" stroke-linecap="round" opacity="0.82"/>

      <line x1="${needleInner.x}" y1="${needleInner.y}" x2="${needleOuter.x}" y2="${needleOuter.y}" stroke="#FFFDF8" stroke-width="3.6" stroke-linecap="round"/>
      <circle cx="${needleDot.x}" cy="${needleDot.y}" r="6.5" fill="${activeStroke}" stroke="#163024" stroke-width="2.2"/>

      <text x="140" y="96" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="30" font-weight="700" fill="#FFFDF8">${escapeHtml(displayTemp)}</text>
      <text x="140" y="116" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="700" fill="#F5BE4F">PEAK ${escapeHtml(peakLabel)}</text>

      <text x="36" y="142" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="600" fill="rgba(246,243,236,0.78)">${escapeHtml(leftLabel)}</text>
      <text x="140" y="142" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="600" fill="#F5BE4F">Peak Sweetness</text>
      <text x="244" y="142" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="600" fill="rgba(246,243,236,0.78)">${escapeHtml(rightLabel)}</text>
    </svg>
  `;
}

// ---------------------------------------------------------------------------
// 2. Blind Sip & Gold Roastery Foil Scratch-Off Palate Game
// ---------------------------------------------------------------------------

const FLAVOR_FAMILY_KEYWORDS: ReadonlyArray<{ readonly family: string; readonly words: readonly string[] }> = [
  { family: 'Berry', words: ['berry', 'blueberry', 'strawberry', 'raspberry', 'blackberry', 'cranberry', 'currant', 'jam'] },
  { family: 'Citrus', words: ['citrus', 'lemon', 'lime', 'orange', 'tangerine', 'grapefruit', 'bergamot', 'yuzu', 'mandarin'] },
  { family: 'Stone Fruit', words: ['stone fruit', 'peach', 'nectarine', 'apricot', 'plum', 'cherry'] },
  { family: 'Tropical', words: ['tropical', 'mango', 'pineapple', 'passion', 'papaya', 'guava', 'lychee', 'coconut', 'melon'] },
  { family: 'Floral', words: ['floral', 'jasmine', 'rose', 'blossom', 'hibiscus', 'lavender', 'honeysuckle', 'chamomile', 'tea'] },
  { family: 'Cocoa & Chocolate', words: ['chocolate', 'cocoa', 'cacao', 'fudge', 'brownie', 'mocha', 'ganache', 'truffle'] },
  { family: 'Caramel & Sweet', words: ['caramel', 'toffee', 'butterscotch', 'honey', 'maple', 'molasses', 'vanilla', 'brown sugar', 'marshmallow', 'nougat', 'sugar'] },
  { family: 'Nutty', words: ['nut', 'nutty', 'almond', 'hazelnut', 'pecan', 'walnut', 'peanut', 'praline', 'marzipan', 'pistachio'] },
  { family: 'Spice & Herbal', words: ['spice', 'spiced', 'cinnamon', 'clove', 'cardamom', 'ginger', 'pepper', 'anise', 'mint', 'herbal'] },
];

function classifyFlavorFamily(note: string): string {
  const lower = note.toLowerCase();
  for (const entry of FLAVOR_FAMILY_KEYWORDS) {
    if (entry.words.some((w) => lower.includes(w))) return entry.family;
  }
  return 'Other';
}

export interface BlindPalateMatchResult {
  readonly matchCount: number;
  readonly totalRoaster: number;
  readonly exactMatches: readonly string[];
  readonly familyMatches: readonly string[];
  readonly unmatchedPicks: readonly string[];
  readonly headline: string;
  readonly detail: string;
}

export function computeBlindPalateMatch(
  pickedNotes: readonly string[],
  roasterBagNotes: readonly string[],
): BlindPalateMatchResult {
  const cleanPicked = pickedNotes.map((n) => n.trim()).filter(Boolean);
  const cleanRoaster = roasterBagNotes.map((n) => n.trim()).filter(Boolean);
  if (cleanRoaster.length === 0) {
    return {
      matchCount: cleanPicked.length,
      totalRoaster: 0,
      exactMatches: [],
      familyMatches: [],
      unmatchedPicks: [],
      headline: cleanPicked.length > 0 ? `You spotted ${cleanPicked.join(' · ')}` : 'Foil peeled',
      detail: 'This bag has no printed roaster notes yet, so your blind palate just wrote the first tasting profile!',
    };
  }

  const exactMatches: string[] = [];
  const familyMatches: string[] = [];
  const unmatchedPicks: string[] = [];
  const matchedRoasterIdx = new Set<number>();
  const matchedPickIdx = new Set<number>();

  // Pass 1 (BT-201): Strict 1-to-1 exact/direct note hits (broad family chips like "Berry" vs "Blackberry" wait for Pass 2)
  for (let pIdx = 0; pIdx < cleanPicked.length; pIdx++) {
    const pick = cleanPicked[pIdx];
    const pickLow = pick.toLowerCase();
    const pickFam = classifyFlavorFamily(pick);
    const isBroadFamilyLabel = pickFam !== 'Other' && pickLow === pickFam.toLowerCase();
    for (let rIdx = 0; rIdx < cleanRoaster.length; rIdx++) {
      if (matchedRoasterIdx.has(rIdx)) continue;
      const rn = cleanRoaster[rIdx];
      const rnLow = rn.toLowerCase();
      const directHit =
        rnLow === pickLow ||
        (!isBroadFamilyLabel && (rnLow.includes(pickLow) || pickLow.includes(rnLow)));
      if (directHit) {
        matchedRoasterIdx.add(rIdx);
        matchedPickIdx.add(pIdx);
        exactMatches.push(rn);
        break;
      }
    }
  }

  // Pass 2 (BT-201): Strict 1-to-1 flavor-family matches (each picked chip claims at most 1 roaster note)
  for (let pIdx = 0; pIdx < cleanPicked.length; pIdx++) {
    if (matchedPickIdx.has(pIdx)) continue;
    const pick = cleanPicked[pIdx];
    const pickFam = classifyFlavorFamily(pick);
    let claimed = false;
    if (pickFam !== 'Other') {
      for (let rIdx = 0; rIdx < cleanRoaster.length; rIdx++) {
        if (matchedRoasterIdx.has(rIdx)) continue;
        const rn = cleanRoaster[rIdx];
        if (classifyFlavorFamily(rn) === pickFam) {
          matchedRoasterIdx.add(rIdx);
          matchedPickIdx.add(pIdx);
          familyMatches.push(`${pick} ~ ${rn} (${pickFam})`);
          claimed = true;
          break;
        }
      }
    }
    if (!claimed) {
      unmatchedPicks.push(pick);
    }
  }

  const matchCount = exactMatches.length + familyMatches.length;
  const totalRoaster = cleanRoaster.length;

  let headline = 'Fresh Palate Perspective!';
  if (matchCount === totalRoaster && unmatchedPicks.length === 0) {
    headline = `${matchCount}/${totalRoaster} Perfect Palate Match! Dialed-in nose.`;
  } else if (matchCount > 0 && unmatchedPicks.length > 0) {
    headline = `${matchCount}/${totalRoaster} Matched · Extra note${unmatchedPicks.length === 1 ? '' : 's'} tasted: ${unmatchedPicks.join(', ')}`;
  } else if (matchCount >= 2) {
    headline = `${matchCount}/${totalRoaster} Palate Match! Dialed-in nose.`;
  } else if (matchCount === 1) {
    headline = `1/${totalRoaster} Flavor ${exactMatches.length === 1 ? 'Match' : 'Family Match'}!`;
  } else if (unmatchedPicks.length > 0) {
    headline = `0/${totalRoaster} Matched · Extra note${unmatchedPicks.length === 1 ? '' : 's'} tasted: ${unmatchedPicks.join(', ')}`;
  }

  const detailParts: string[] = [`Roaster printed: ${cleanRoaster.join(', ')}.`];
  if (exactMatches.length > 0) {
    detailParts.push(`Direct hits: ${exactMatches.join(', ')}.`);
  }
  if (familyMatches.length > 0) {
    detailParts.push(`Family matches: ${familyMatches.join(', ')}.`);
  }
  if (unmatchedPicks.length > 0) {
    detailParts.push(`Off-label notes you tasted: ${unmatchedPicks.join(', ')}.`);
  }
  if (matchCount === 0 && unmatchedPicks.length === 0) {
    detailParts.push('Every palate emphasizes different aromatics as the cup cools.');
  }

  return {
    matchCount,
    totalRoaster,
    exactMatches,
    familyMatches,
    unmatchedPicks,
    headline,
    detail: detailParts.join(' '),
  };
}

export function renderRoasteryFoilSealSvg(
  peeled: boolean,
  roasterNotes: readonly string[],
): string {
  if (peeled) {
    const chips =
      roasterNotes.length > 0
        ? roasterNotes.slice(0, 4).join(' · ')
        : 'No printed notes on this bag';
    return `
      <svg class="bt-foil-seal-svg is-peeled" viewBox="0 0 320 74" width="320" height="74" role="img" aria-label="Peeled roaster tasting notes: ${escapeHtml(chips)}" xmlns="http://www.w3.org/2000/svg">
        <rect x="2" y="2" width="316" height="70" rx="8" fill="#FFF8E7" stroke="#C88A1B" stroke-width="1.6"/>
        <path d="M 274 2 L 318 2 L 318 32 Q 294 24 274 2 Z" fill="#D49B38" opacity="0.85"/>
        <text x="16" y="26" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="800" fill="#8A5708">ROASTER LABEL REVEALED</text>
        <text x="16" y="52" font-family="Fraunces, Georgia, serif" font-size="16" font-weight="700" fill="#183628">${escapeHtml(chips.slice(0, 38))}</text>
      </svg>
    `;
  }
  return `
    <svg class="bt-foil-seal-svg" viewBox="0 0 320 78" width="320" height="78" role="img" aria-label="Sealed gold roastery foil hiding printed tasting notes" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="bt-gold-foil-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#B97B18"/>
          <stop offset="35%" stop-color="#E7BA5A"/>
          <stop offset="65%" stop-color="#C88A1B"/>
          <stop offset="100%" stop-color="#8C590C"/>
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="316" height="74" rx="8" fill="url(#bt-gold-foil-grad)" stroke="#6D4308" stroke-width="1.5"/>
      <rect x="8" y="8" width="304" height="62" rx="5" fill="none" stroke="rgba(255,248,231,0.55)" stroke-width="1.2" stroke-dasharray="4 3"/>
      <circle cx="38" cy="39" r="16" fill="#183628" stroke="#FFF8E7" stroke-width="1.5"/>
      <ellipse cx="38" cy="39" rx="5.5" ry="8" fill="#E7BA5A" transform="rotate(-18 38 39)"/>
      <path d="M 36 32 C 39 36 39 42 36 46" fill="none" stroke="#183628" stroke-width="1.6" stroke-linecap="round" transform="rotate(-18 38 39)"/>
      <text x="66" y="34" font-family="Fraunces, Georgia, serif" font-size="16" font-weight="700" fill="#1B120B">Roaster Foil Seal Active</text>
      <text x="66" y="54" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="700" fill="#2C1D11">Sip blind first · Pick 2–3 notes below</text>
    </svg>
  `;
}

// ---------------------------------------------------------------------------
// 3. Morning Barista Concierge + Worth Re-Buying? Joy-per-Dollar Hall of Fame
// ---------------------------------------------------------------------------

export interface ConciergeRecommendation {
  readonly bag: CoffeeBag;
  readonly score: number;
  readonly headlineReason: string;
  readonly badges: readonly string[];
  readonly suggestedMethodId: BrewMethodId | null;
}

export function recommendMorningConciergePicks(
  coffees: readonly CoffeeBag[],
  shelfCards: readonly ShelfBagCardViewModel[] | undefined,
  tastings: readonly TastingRecord[],
  localHour: number,
  mood: ConciergeMood,
  eveningDecafOnly = false,
): ConciergeRecommendation[] {
  const openBags = coffees.filter((c) => !c.finished);
  const pool = eveningDecafOnly
    ? openBags.filter((c) => c.decaf || (c.decafProcess && c.decafProcess !== 'none'))
    : openBags;
  const targetPool = pool.length > 0 ? pool : openBags;
  const nowMs = Date.now();
  const isEvening = localHour >= 16 || localHour < 5;

  const ranked = targetPool.map((bag, idx) => {
    let score = 50;
    const badges: string[] = [];
    const reasons: string[] = [];
    // BT-202: Deprioritize synthetic QA/test bag names so real specialty bags lead Morning Concierge
    if (/hostile|test bean/i.test(bag.name ?? '')) {
      score -= 40;
    }
    const isDecaf = Boolean(bag.decaf || (bag.decafProcess && bag.decafProcess !== 'none'));
    const shelfMatch = shelfCards?.find((s) => s.bag.id === bag.id || s.bag.coffeeId === bag.coffeeId);
    const notesStr = normalizeBagNotes(bag.bagNotes, bag.bagNotesRaw, 8).join(' ').toLowerCase();
    const metaStr = `${bag.origin ?? ''} ${bag.region ?? ''} ${bag.process ?? ''} ${bag.roastLevel ?? ''} ${notesStr}`.toLowerCase();

    if (isEvening) {
      if (isDecaf) {
        score += 34;
        badges.push('Sleep-Safe Decaf');
        reasons.push('decaf keeps evening sleep clean');
      } else {
        score -= 10;
      }
    } else if (!isDecaf) {
      score += 6;
    }

    // Peak degassing window (Day 8–22)
    if (bag.roastDate) {
      const ms = Date.parse(`${bag.roastDate.slice(0, 10)}T00:00:00Z`);
      if (Number.isFinite(ms)) {
        const ageD = Math.max(0, Math.floor((nowMs - ms) / 86_400_000));
        if (ageD >= 8 && ageD <= 22) {
          score += 22;
          badges.push(`Day ${ageD} Peak`);
          reasons.push(`sitting right in its Day ${ageD} peak flavor window`);
        } else if (ageD > 22 && ageD <= 40) {
          score += 10;
          badges.push(`Day ${ageD} Ready`);
        }
      }
    }

    if (shelfMatch?.storageStatus === 'low') {
      score += 18;
      badges.push('Running Low');
      reasons.push('running low so finish while still aromatic');
    }

    const bagTastings = tastings.filter((t) => t.coffeeId === bag.id || t.coffeeId === bag.coffeeId);
    const hasGold = bagTastings.some((t) => t.dialIn.locked || t.id === bag.goldLockedTastingId);
    if (hasGold) {
      score += 12;
      badges.push('Gold Locked');
    }

    let suggestedMethodId: BrewMethodId | null = null;
    if (mood === 'bright_juicy') {
      if (bag.roastLevel === 'light' || bag.roastLevel === 'medium_light') score += 20;
      if (/washed|ethiopia|kenya|panama|floral|citrus|berry|peach|bergamot/i.test(metaStr)) {
        score += 22;
        reasons.push('bright juicy fruit and crisp clarity');
      }
      suggestedMethodId = 'v60';
    } else if (mood === 'sweet_chocolate') {
      if (bag.roastLevel === 'medium' || bag.roastLevel === 'medium_dark' || bag.roastLevel === 'dark') {
        score += 20;
      }
      if (/natural|honey|colombia|brazil|guatemala|chocolate|cocoa|caramel|nut|toffee/i.test(metaStr)) {
        score += 22;
        reasons.push('rich cocoa and sweet caramel comfort');
      }
      suggestedMethodId = 'kalita';
    } else if (mood === 'fast_espresso') {
      if (bag.roastLevel === 'medium' || bag.roastLevel === 'medium_dark' || bag.roastLevel === 'dark') {
        score += 18;
      }
      if (/chocolate|caramel|blend|espresso|nut|sweet/i.test(metaStr)) score += 16;
      reasons.push('fast 60s syrupy pressure shot');
      suggestedMethodId = 'philips5500';
    } else {
      // Surprise Me: boost least recently brewed or day-seeded rotation
      const daySeed = new Date().getDate();
      score += ((idx * 17 + daySeed * 13) % 23);
      if (bagTastings.length === 0) {
        score += 14;
        reasons.push('untasted bag waiting on your bar');
      }
    }

    const headlineReason =
      reasons.length > 0
        ? `Picked for ${reasons.slice(0, 2).join(' and ')}.`
        : 'Balanced specialty match for right now.';

    return {
      bag,
      score,
      headlineReason,
      badges: badges.slice(0, 3),
      suggestedMethodId,
    };
  });

  return ranked.sort((a, b) => b.score - a.score).slice(0, 3);
}

export interface JoyPerDollarEntry {
  readonly bag: CoffeeBag;
  readonly costPerCup: number;
  readonly enjoymentScore: number;
  readonly joyPerDollar: number;
  readonly ratingLabel: string;
  readonly verdictLabel: string;
  readonly safeRoasterUrl: string | null;
}

function sanitizeSafeHttpsUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export function parseCostPerCupLabelNumber(label: string | null | undefined): number | null {
  if (!label) return null;
  const m = label.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const num = Number(m[1]);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function computeJoyPerDollarHallOfFame(
  coffees: readonly CoffeeBag[],
  tastings: readonly TastingRecord[],
  shelfBags?: readonly { readonly bag: CoffeeBag; readonly costPerCupLabel?: string | null }[],
): JoyPerDollarEntry[] {
  const shelfCostById = new Map<string, string>();
  for (const sb of shelfBags ?? []) {
    if (sb.costPerCupLabel) {
      shelfCostById.set(sb.bag.id, sb.costPerCupLabel);
      shelfCostById.set(sb.bag.coffeeId, sb.costPerCupLabel);
    }
  }
  const entries: JoyPerDollarEntry[] = [];
  for (const bag of coffees) {
    const shelfLabel = shelfCostById.get(bag.id) ?? shelfCostById.get(bag.coffeeId) ?? null;
    const shelfParsed = parseCostPerCupLabelNumber(shelfLabel);
    const price = typeof bag.price === 'number' && Number.isFinite(bag.price) && bag.price > 0 ? bag.price : 0;
    if (price <= 0 && shelfParsed === null) continue;
    const weightG =
      typeof bag.bagWeightG === 'number' && Number.isFinite(bag.bagWeightG) && bag.bagWeightG >= 36
        ? bag.bagWeightG
        : 340;
    const costPerCup = shelfParsed !== null ? shelfParsed : (price * 18) / weightG;

    const matching = tastings.filter((t) => t.coffeeId === bag.id || t.coffeeId === bag.coffeeId);
    let bestStars = typeof bag.bestRatingStars === 'number' ? bag.bestRatingStars : 0;
    let bestCva = typeof bag.bestCvaScore === 'number' ? bag.bestCvaScore : 0;
    let makeAgainYes = 0;
    for (const t of matching) {
      if (typeof t.quick.ratingStars === 'number' && t.quick.ratingStars > bestStars) {
        bestStars = t.quick.ratingStars;
      }
      if (typeof t.cva.totalScore === 'number' && t.cva.totalScore > bestCva) {
        bestCva = t.cva.totalScore;
      }
      if (t.quick.makeAgain === 'yes' || t.dialIn.locked) makeAgainYes += 1;
    }

    // BT-209: Never rank unrated (0-tasting) bags with a fake fallback score above real rated coffees!
    if (matching.length === 0 && bestStars <= 0 && bestCva < 50) continue;
    if (bestStars <= 0 && bestCva < 50) continue;

    const enjoymentScore =
      bestCva >= 50
        ? Math.min(100, Math.round(bestCva))
        : Math.min(100, Math.round(bestStars * 20));
    const joyPerDollar = enjoymentScore / Math.max(0.35, costPerCup);
    const ratingLabel =
      bestStars > 0
        ? `${bestStars.toFixed(bestStars % 1 === 0 ? 0 : 1)} / 5`
        : `${bestCva.toFixed(0)} SCA`;
    const verdictLabel =
      joyPerDollar >= 55 || makeAgainYes > 0
        ? 'Instant Re-Buy'
        : joyPerDollar >= 38
          ? 'Great Value'
          : 'Treat Lot';

    entries.push({
      bag,
      costPerCup,
      enjoymentScore,
      joyPerDollar,
      ratingLabel,
      verdictLabel,
      safeRoasterUrl:
        sanitizeSafeHttpsUrl(bag.roasterUrl) ??
        sanitizeSafeHttpsUrl(lookupKnownRoasterWebsiteUrl(bag.roaster) ?? undefined),
    });
  }
  return entries.sort((a, b) => b.joyPerDollar - a.joyPerDollar).slice(0, 5);
}

// ---------------------------------------------------------------------------
// 4. High-DPI 1080x1350 Gold Recipe Trading Card PNG & BTGOLD1: Cross-Grinder Code
// ---------------------------------------------------------------------------

export interface GoldRecipeSharePayload {
  readonly v: 1;
  readonly coffeeName: string;
  readonly roaster: string;
  readonly origin: string;
  readonly process: string;
  readonly roastLevel: string;
  readonly methodId: BrewMethodId;
  readonly methodName: string;
  readonly techniqueId: string;
  readonly doseG: number;
  readonly waterG: number;
  readonly tempF: number;
  readonly totalTimeS: number;
  readonly targetGrindUm: number;
  readonly grinderLabel: string;
  readonly ratingLabel: string;
  readonly notes: readonly string[];
}

const KNOWN_ORIGIN_COUNTRIES: readonly string[] = [
  'Ethiopia',
  'Colombia',
  'Kenya',
  'Panama',
  'Guatemala',
  'Costa Rica',
  'Brazil',
  'Peru',
  'Honduras',
  'El Salvador',
  'Rwanda',
  'Burundi',
  'Yemen',
  'Indonesia',
  'Sumatra',
  'Java',
  'Mexico',
  'Nicaragua',
  'Bolivia',
  'Ecuador',
  'Tanzania',
  'Uganda',
  'India',
  'Papua New Guinea',
  'Hawaii',
  'Jamaica',
  'Thailand',
  'Vietnam',
  'Yunnan',
  'China',
];

export function resolveKnownCoffeeOrigin(bag: CoffeeBag | null | undefined): string {
  if (!bag) return '';
  const raw = (bag.origin ?? '').trim();
  if (raw && !/^(unknown|n\/a|none|unspecified|-+)$/i.test(raw)) {
    return raw;
  }
  const haystack = `${bag.name ?? ''} ${bag.region ?? ''}`;
  for (const country of KNOWN_ORIGIN_COUNTRIES) {
    if (new RegExp(`\\b${country.replace(/\s+/g, '\\s+')}\\b`, 'i').test(haystack)) {
      return country;
    }
  }
  return '';
}

export function buildGoldRecipeSharePayload(
  bag: CoffeeBag | null,
  recipe: BrewRecipe | null,
  methodName: string,
  ratingLabel: string,
): GoldRecipeSharePayload {
  const d50 =
    recipe && typeof recipe.predictedOpticalD50Um === 'number' && Number.isFinite(recipe.predictedOpticalD50Um)
      ? Math.round(recipe.predictedOpticalD50Um)
      : Math.round(recipe?.grindUm ?? 640);
  const resolvedOrigin = resolveKnownCoffeeOrigin(bag);
  const cleanRegion =
    bag?.region && !/^(unknown|n\/a|none)$/i.test(bag.region.trim()) ? bag.region.trim() : '';
  const originLine = [resolvedOrigin, cleanRegion].filter(Boolean).join(' · ') || 'Specialty Lot';
  return {
    v: 1,
    coffeeName: bag?.name?.trim() || 'Specialty Pour-Over',
    roaster: bag?.roaster?.trim() || 'BeanTelligence Studio',
    origin: originLine,
    process: bag?.process && bag.process !== 'unknown' ? bag.process : 'washed',
    roastLevel: bag?.roastLevel && bag.roastLevel !== 'unknown' ? bag.roastLevel : 'medium_light',
    methodId: recipe?.methodId ?? 'v60',
    methodName: methodName || 'Hario V60',
    techniqueId: recipe?.techniqueId ?? 'standard',
    doseG: +(recipe?.doseG ?? 18).toFixed(1),
    waterG: Math.round(recipe?.waterG ?? 288),
    tempF: Math.round(recipe?.tempF ?? 204),
    totalTimeS: Math.round(recipe?.totalTimeS ?? 195),
    targetGrindUm: d50,
    grinderLabel: (recipe?.grinderSettingLabel ?? 'Medium-Fine').replace(/\s*\([^)]*\)/g, '').trim(),
    ratingLabel: ratingLabel || 'Gold Cup',
    notes: bag ? normalizeBagNotes(bag.bagNotes, bag.bagNotesRaw, 4) : [],
  };
}

export function encodeGoldRecipeShareCode(payload: GoldRecipeSharePayload): string {
  const corePayload: CoreGoldRecipeSharePayload = {
    coffeeName: payload.coffeeName,
    roaster: payload.roaster,
    origin: payload.origin,
    roastLevel: payload.roastLevel as RoastLevel,
    process: payload.process as ProcessMethod,
    notes: payload.notes,
    methodId: payload.methodId,
    techniqueId: payload.techniqueId as BrewTechniqueId,
    doseG: payload.doseG,
    waterG: payload.waterG,
    tempF: payload.tempF,
    totalTimeS: payload.totalTimeS,
    targetGrindUm: payload.targetGrindUm,
    sourceSettingLabel: payload.grinderLabel,
  };
  return encodeCoreGoldRecipeCode(corePayload);
}

export interface DecodedGoldRecipeCode {
  readonly payload: GoldRecipeSharePayload;
  readonly translatedGrinderName: string;
  readonly translatedSettingLabel: string;
}

export function decodeGoldRecipeShareCode(
  rawInput: string,
  activeGrinderId: string,
): DecodedGoldRecipeCode | null {
  const res = decodeAndTranslateGoldRecipeShareCode(rawInput, activeGrinderId);
  if (!res.valid || !res.payload) return null;
  const p = res.payload;
  const payload: GoldRecipeSharePayload = {
    v: 1,
    coffeeName: p.coffeeName || 'Shared Gold Cup',
    roaster: p.roaster || 'Roaster',
    origin: p.origin || 'Specialty Lot',
    process: p.process || 'washed',
    roastLevel: p.roastLevel || 'medium_light',
    methodId: p.methodId,
    methodName: p.methodId.toUpperCase(),
    techniqueId: p.techniqueId || 'standard',
    doseG: p.doseG,
    waterG: p.waterG,
    tempF: p.tempF,
    totalTimeS: p.totalTimeS,
    targetGrindUm: p.targetGrindUm,
    grinderLabel: res.translatedSettingLabel || p.sourceSettingLabel || 'Calibrated',
    ratingLabel: 'Gold Cup',
    notes: p.notes ?? [],
  };
  return {
    payload,
    translatedGrinderName: res.targetGrinderName || activeGrinderId,
    translatedSettingLabel: res.translatedSettingLabel || 'Calibrated',
  };
}

export function renderGoldRecipeTradingCardPng(
  payload: GoldRecipeSharePayload,
  bagForPalette: CoffeeBag | null,
  tempUnit: TempUnit,
): { readonly dataUrl: string; readonly filename: string } {
  const w = 1080;
  const h = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const safeName = payload.coffeeName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'gold-recipe';
  if (!ctx) return { dataUrl: '', filename: `beantelligence-${safeName}.png` };

  const palette = classifyBagFlavorPalette(bagForPalette);
  // Dark espresso collectible card background
  ctx.fillStyle = '#1B1410';
  ctx.fillRect(0, 0, w, h);

  // Inner parchment-warm roastery card body
  ctx.fillStyle = '#F6F3EC';
  ctx.fillRect(48, 48, w - 96, h - 96);

  // Flavor-palette top collector band
  ctx.fillStyle = palette.spineAccentHex || '#C84620';
  ctx.fillRect(48, 48, w - 96, 26);

  // Deep forest header plaque
  ctx.fillStyle = '#183628';
  ctx.fillRect(48, 74, w - 96, 224);

  // Brass border frame
  ctx.strokeStyle = '#C88A1B';
  ctx.lineWidth = 4;
  ctx.strokeRect(64, 90, w - 128, h - 154);

  // Header brand & Gold badge
  ctx.fillStyle = '#F5BE4F';
  ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('BEANTELLIGENCE · GOLD RECIPE TRADING CARD', 96, 146);

  ctx.fillStyle = '#FFFDF8';
  ctx.font = '700 54px "Fraunces", Georgia, serif';
  const titleWords = payload.coffeeName.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const word of titleWords) {
    const cand = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(cand).width > 860 && cur) {
      lines.push(cur);
      cur = word;
    } else {
      cur = cand;
    }
  }
  if (cur) lines.push(cur);
  lines.slice(0, 2).forEach((ln, idx) => {
    ctx.fillText(ln, 96, 212 + idx * 62);
  });

  // Roaster & origin strip
  ctx.fillStyle = '#183628';
  ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
  const cleanOriginDisplay =
    payload.origin && !/^unknown$/i.test(payload.origin.trim()) ? payload.origin.trim() : '';
  const roasterOriginLine = cleanOriginDisplay
    ? `${payload.roaster} · ${cleanOriginDisplay}`
    : payload.roaster;
  ctx.fillText(roasterOriginLine, 96, 368, 864);
  ctx.fillStyle = '#524840';
  ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    `${payload.roastLevel.replace('_', '-')} roast · ${payload.process} process · ${payload.ratingLabel}`,
    96,
    414,
    864,
  );

  // 2x3 Machined Telemetry Grid
  const tempDisplay = formatTemp(payload.tempF, ((payload.tempF - 32) * 5) / 9, tempUnit);
  const mins = Math.floor(payload.totalTimeS / 60);
  const secs = String(payload.totalTimeS % 60).padStart(2, '0');
  const cells: Array<{ k: string; v: string; sub: string }> = [
    { k: 'BREWER', v: payload.methodName, sub: payload.techniqueId },
    { k: 'UNIVERSAL GRIND', v: `${payload.targetGrindUm} µm D50`, sub: payload.grinderLabel },
    { k: 'DOSE : WATER', v: `${payload.doseG.toFixed(1)}g : ${payload.waterG}g`, sub: formatRatio(payload.waterG / Math.max(1, payload.doseG)) },
    { k: 'WATER TEMP', v: tempDisplay, sub: 'Target kettle temp' },
    { k: 'BREW TIME', v: `${mins}:${secs}`, sub: 'Total drawdown' },
    { k: 'TASTING SCORE', v: payload.ratingLabel, sub: 'Gold Cup Verified' },
  ];
  cells.forEach((cell, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = 96 + col * 452;
    const y = 468 + row * 184;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x, y, 428, 160);
    ctx.strokeStyle = 'rgba(24, 54, 40, 0.2)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, 428, 160);
    ctx.fillStyle = '#6A5D52';
    ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(cell.k, x + 24, y + 42);
    ctx.fillStyle = '#183628';
    ctx.font = '700 40px "Fraunces", Georgia, serif';
    ctx.fillText(cell.v.slice(0, 18), x + 24, y + 96);
    ctx.fillStyle = '#C84620';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(cell.sub.slice(0, 26), x + 24, y + 136);
  });

  // Flavor notes band
  const notesLine =
    payload.notes.length > 0 ? payload.notes.join('  ·  ') : 'Dialed-In Specialty Cup';
  ctx.fillStyle = '#FFF8E7';
  ctx.fillRect(96, 1036, 880, 96);
  ctx.strokeStyle = '#C88A1B';
  ctx.lineWidth = 2;
  ctx.strokeRect(96, 1036, 880, 96);
  ctx.fillStyle = '#183628';
  ctx.font = '700 30px "Fraunces", Georgia, serif';
  ctx.fillText(`Notes: ${notesLine.slice(0, 46)}`, 124, 1094, 824);

  // BTGOLD1 footer
  const code = encodeGoldRecipeShareCode(payload);
  ctx.fillStyle = '#183628';
  ctx.fillRect(96, 1156, 880, 104);
  ctx.fillStyle = '#F5BE4F';
  ctx.font = '700 21px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('UNIVERSAL D50 \u00B5m SHARE CODE · PASTE IN BEANTELLIGENCE', 120, 1196, 816);
  ctx.fillStyle = '#FFFDF8';
  ctx.font = '600 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(code.slice(0, 62) + (code.length > 62 ? '...' : ''), 120, 1234, 816);

  return {
    dataUrl: canvas.toDataURL('image/png'),
    filename: `beantelligence-${safeName}.png`,
  };
}

// ---------------------------------------------------------------------------
// 5. Coin-Calibrated (US Quarter / 1 Euro / Credit Card) 1:1 Grind Comparator
// ---------------------------------------------------------------------------

export type CoinReferenceId = 'us_quarter' | 'euro_1' | 'credit_card';

const COIN_TO_CORE_REF_ID: Record<CoinReferenceId, 'us_quarter' | 'euro_1_coin' | 'id1_credit_card'> = {
  us_quarter: 'us_quarter',
  euro_1: 'euro_1_coin',
  credit_card: 'id1_credit_card',
};

export const COIN_REFERENCES: ReadonlyArray<{
  readonly id: CoinReferenceId;
  readonly label: string;
  readonly physicalMm: number;
  readonly shape: 'circle' | 'bar';
  readonly hint: string;
}> = [
  {
    id: 'us_quarter',
    label: 'US Quarter',
    physicalMm: PHYSICAL_CALIBRATION_REFERENCES[0]?.widthMm ?? 24.26,
    shape: 'circle',
    hint: '24.26 mm diameter',
  },
  {
    id: 'euro_1',
    label: '1 Euro Coin',
    physicalMm: PHYSICAL_CALIBRATION_REFERENCES[1]?.widthMm ?? 23.25,
    shape: 'circle',
    hint: '23.25 mm diameter',
  },
  {
    id: 'credit_card',
    label: 'Credit Card',
    physicalMm: PHYSICAL_CALIBRATION_REFERENCES[2]?.widthMm ?? 85.6,
    shape: 'bar',
    hint: '85.60 mm width',
  },
];

export function renderCoinCalibratedGrindSvg(params: {
  readonly pxPerMm: number;
  readonly referenceId: CoinReferenceId;
  readonly activeTargetUm: number;
}): { readonly calibrationHtml: string; readonly clustersHtml: string } {
  const ref = COIN_REFERENCES.find((c) => c.id === params.referenceId) ?? COIN_REFERENCES[0];
  const rawPxPerMm = Math.max(2.2, Math.min(8.5, Number.isFinite(params.pxPerMm) ? params.pxPerMm : 3.78));
  const refPx = +(ref.physicalMm * rawPxPerMm).toFixed(1);
  const safePxPerMm = computePhysicalPixelsPerMm(refPx, COIN_TO_CORE_REF_ID[ref.id]);

  const calibrationHtml =
    ref.shape === 'circle'
      ? `
        <div class="bt-coin-cal-stage">
          <div class="bt-coin-cal-ring" style="width:${refPx}px;height:${refPx}px;" role="img" aria-label="${escapeHtml(ref.label)} 1:1 calibration ring at ${ref.physicalMm} millimeters">
            <span class="bt-coin-cal-ring__label bt-tnum">${escapeHtml(ref.label)}</span>
            <span class="bt-coin-cal-ring__mm bt-tnum">${ref.physicalMm} mm</span>
          </div>
        </div>
      `
      : `
        <div class="bt-coin-cal-stage bt-coin-cal-stage--bar">
          <div class="bt-coin-cal-bar" style="width:${Math.min(340, refPx)}px;" role="img" aria-label="Standard credit card 85.60 mm calibration edge">
            <span class="bt-coin-cal-bar__tick"></span>
            <span class="bt-coin-cal-bar__label bt-tnum">${escapeHtml(ref.label)} · ${ref.physicalMm} mm</span>
            <span class="bt-coin-cal-bar__tick"></span>
          </div>
        </div>
      `;

  const grainCounts = [38, 28, 22, 16];
  // Deterministic polygonal grains scaled strictly to canonical PHYSICAL_GRIND_CLUSTER_BANDS!
  const clustersHtml = PHYSICAL_GRIND_CLUSTER_BANDS
    .map((band, cIdx) => {
      const isMatch = Math.abs(band.targetD50Um - params.activeTargetUm) <= 130;
      const dPx = Math.max(0.9, band.particleDiameterMm * safePxPerMm);
      const count = grainCounts[cIdx] ?? 20;
      const grains: string[] = [];
      for (let i = 0; i < count; i++) {
        const seed = (cIdx + 1) * 97 + i * 37;
        const gx = 12 + ((seed * 29) % 108);
        const gy = 10 + ((seed * 43) % 44);
        const jitter = 0.78 + ((seed % 5) * 0.11);
        const rx = +(dPx * 0.5 * jitter).toFixed(2);
        const ry = +(dPx * 0.42 * (1.2 - jitter * 0.25)).toFixed(2);
        const rot = (seed * 31) % 180;
        const tone = i % 3 === 0 ? '#2C180E' : i % 3 === 1 ? '#4A2918' : '#633821';
        grains.push(
          `<ellipse cx="${gx}" cy="${gy}" rx="${rx}" ry="${ry}" fill="${tone}" transform="rotate(${rot} ${gx} ${gy})"/>`,
        );
      }
      return `
        <div class="bt-grind-cluster-card ${isMatch ? 'is-target' : ''}">
          <div class="bt-grind-cluster-card__head">
            <strong class="bt-tnum">${escapeHtml(band.label)}</strong>
            ${isMatch ? '<span class="bt-grind-cluster-badge">Your Recipe</span>' : ''}
          </div>
          <div class="bt-grind-cluster-paper" aria-label="${escapeHtml(band.label)} true 1:1 particle cluster">
            <svg width="132" height="64" viewBox="0 0 132 64" xmlns="http://www.w3.org/2000/svg">
              <rect x="0" y="0" width="132" height="64" rx="4" fill="#FFFEFA"/>
              ${grains.join('')}
            </svg>
          </div>
          <span class="bt-grind-cluster-card__sub">${escapeHtml(band.kitchenAnalogy)}</span>
        </div>
      `;
    })
    .join('');

  return { calibrationHtml, clustersHtml };
}

// ---------------------------------------------------------------------------
// 6. Interactive Vintage Origin & Independent Café Postmark Stamp Book
// ---------------------------------------------------------------------------

export interface PassportStampEntry {
  readonly id: string;
  readonly kind: 'origin' | 'cafe';
  readonly title: string;
  readonly subtitle: string;
  readonly count: number;
  readonly latestDate: string;
}

export function buildPassportStamps(
  coffees: readonly CoffeeBag[],
  shopDrinks: readonly ShopDrinkRecord[],
): PassportStampEntry[] {
  const originMap = new Map<string, { count: number; region: string; date: string }>();
  for (const bag of coffees) {
    const rawOrigin = resolveKnownCoffeeOrigin(bag);
    if (!rawOrigin) continue;
    const key = rawOrigin.toLowerCase();
    const prev = originMap.get(key);
    const dt = (bag.roastDate || bag.createdAt || '').slice(0, 10);
    if (!prev) {
      originMap.set(key, { count: 1, region: (bag.region ?? '').trim(), date: dt });
    } else {
      prev.count += 1;
      if (!prev.region && bag.region) prev.region = bag.region.trim();
      if (dt > prev.date) prev.date = dt;
    }
  }

  const cafeMap = new Map<string, { title: string; city: string; count: number; date: string }>();
  for (const d of shopDrinks) {
    const name = (d.shop ?? '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const prev = cafeMap.get(key);
    const cityStr = [d.city, d.region].filter(Boolean).join(', ');
    const dt = (d.date || '').slice(0, 10);
    if (!prev) {
      cafeMap.set(key, { title: name, city: cityStr || 'Specialty Café', count: 1, date: dt });
    } else {
      prev.count += 1;
      if (!prev.city && cityStr) prev.city = cityStr;
      if (dt > prev.date) prev.date = dt;
    }
  }

  const stamps: PassportStampEntry[] = [];
  for (const [k, v] of originMap.entries()) {
    const title = k.replace(/\b\w/g, (m) => m.toUpperCase());
    stamps.push({
      id: `origin:${k}`,
      kind: 'origin',
      title,
      subtitle: v.region || 'Coffee Origin',
      count: v.count,
      latestDate: v.date || 'Brewed',
    });
  }
  for (const [k, v] of cafeMap.entries()) {
    stamps.push({
      id: `cafe:${k}`,
      kind: 'cafe',
      title: v.title,
      subtitle: v.city,
      count: v.count,
      latestDate: v.date || 'Visited',
    });
  }
  return stamps.sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
}

export function renderPostmarkStampSvg(stamp: PassportStampEntry, idx: number): string {
  // QA-3: Unmistakable Origin (warm terracotta wax seal) vs Café (deep forest/espresso postmark)
  const isOrigin = stamp.kind === 'origin';
  const ink = isOrigin
    ? idx % 2 === 0
      ? '#B93A18'
      : '#9E4C10'
    : idx % 2 === 0
      ? '#183628'
      : '#1E3F54';
  const badge = isOrigin ? 'ORIGIN' : 'CAFÉ';
  const tally = `${stamp.count}×`;
  const titleShort = stamp.title.length > 13 ? `${stamp.title.slice(0, 12).trim()}.` : stamp.title;
  const subShort = stamp.subtitle.length > 15 ? `${stamp.subtitle.slice(0, 14).trim()}.` : stamp.subtitle;

  let frame = '';
  if (isOrigin) {
    frame =
      idx % 2 === 0
        ? `<polygon points="72,6 130,39 130,105 72,138 14,105 14,39" fill="rgba(200,70,32,0.06)" stroke="${ink}" stroke-width="2.6"/><polygon points="72,15 122,43 122,101 72,129 22,101 22,43" fill="none" stroke="${ink}" stroke-width="1.2" stroke-dasharray="3 2"/>`
        : `<rect x="10" y="16" width="124" height="112" rx="12" fill="rgba(200,70,32,0.06)" stroke="${ink}" stroke-width="2.6"/><rect x="17" y="23" width="110" height="98" rx="8" fill="none" stroke="${ink}" stroke-width="1.2" stroke-dasharray="4 2"/>`;
  } else {
    frame =
      idx % 2 === 0
        ? `<circle cx="72" cy="72" r="65" fill="rgba(24,54,40,0.05)" stroke="${ink}" stroke-width="2.6"/><circle cx="72" cy="72" r="57" fill="none" stroke="${ink}" stroke-width="1.2" stroke-dasharray="3 3"/>`
        : `<circle cx="72" cy="72" r="64" fill="rgba(24,54,40,0.05)" stroke="${ink}" stroke-width="2.4"/><path d="M 14 54 Q 34 48 54 54 T 94 54 T 130 54 M 14 92 Q 34 86 54 92 T 94 92 T 130 92" fill="none" stroke="${ink}" stroke-width="1.1" opacity="0.45"/>`;
  }

  return `
    <svg class="bt-postmark-svg" viewBox="0 0 144 144" width="136" height="136" role="img" aria-label="${escapeHtml(stamp.title)} ${badge.toLowerCase()} stamp (${tally})" xmlns="http://www.w3.org/2000/svg">
      ${frame}
      <text x="72" y="44" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="800" fill="${ink}" letter-spacing="1">${badge} · ${escapeHtml(tally)}</text>
      <text x="72" y="74" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-size="13.5" font-weight="700" fill="${ink}">${escapeHtml(titleShort)}</text>
      <text x="72" y="96" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="600" fill="${ink}" opacity="0.88">${escapeHtml(subShort)}</text>
      <text x="72" y="116" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="700" fill="${ink}" opacity="0.76">${escapeHtml(stamp.latestDate.slice(0, 10))}</text>
    </svg>
  `;
}
