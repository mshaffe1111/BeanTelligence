/**
 * Two-Mode Cupping Engine:
 *   Mode 1 — Quick Taste (fast, friendly star/area/flavor-tag feedback)
 *   Mode 2 — Full SCA 2024 CVA Affective (1–9 scale, cool-down retasting, defects, 100-pt formula)
 *            + Legacy SCA 2004 / `home_1cup` score compatibility
 *   Plus SCA-aligned 9-family Flavor Wheel taxonomy.
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import type {
  CvaAffectiveData,
  QuickAreaRating,
  QuickTasteData,
  TastingScoreKind,
} from '../contracts';

// ---------------------------------------------------------------------------
// 1. SCA-Aligned 9-Family Flavor Wheel Taxonomy
// ---------------------------------------------------------------------------

export interface FlavorWheelFamily {
  id: string;
  label: string;
  colorHex: string;
  notes: string[];
}

export const FLAVOR_WHEEL_FAMILIES: readonly FlavorWheelFamily[] = [
  {
    id: 'fruity',
    label: 'Fruity',
    colorHex: '#C4255C',
    notes: [
      'Blueberry',
      'Strawberry',
      'Raspberry',
      'Blackberry',
      'Blackcurrant',
      'Cherry',
      'Peach',
      'Apricot',
      'Mango',
      'Passionfruit',
      'Pineapple',
      'Apple',
      'Pear',
      'Grape',
      'Lemon',
      'Lime',
      'Bergamot',
      'Blood Orange',
      'Grapefruit',
      'Raisin',
    ],
  },
  {
    id: 'floral',
    label: 'Floral',
    colorHex: '#D4920A',
    notes: [
      'Jasmine',
      'Honeysuckle',
      'Rose',
      'Orange Blossom',
      'Lavender',
      'Chamomile',
      'Hibiscus',
      'Black Tea',
      'Earl Grey',
    ],
  },
  {
    id: 'sweet',
    label: 'Sweet',
    colorHex: '#E05A1E',
    notes: [
      'Brown Sugar',
      'Caramel',
      'Honey',
      'Maple Syrup',
      'Molasses',
      'Vanilla',
      'Toffee',
      'Butterscotch',
      'Panela',
      'Cane Sugar',
      'Marshmallow',
    ],
  },
  {
    id: 'nutty_cocoa',
    label: 'Nutty & Cocoa',
    colorHex: '#2E5266',
    notes: [
      'Milk Chocolate',
      'Dark Chocolate',
      'Cocoa Nib',
      'Hazelnut',
      'Almond',
      'Peanut',
      'Walnut',
      'Pecan',
      'Pistachio',
      'Praline',
    ],
  },
  {
    id: 'spices',
    label: 'Spices',
    colorHex: '#E26D5A',
    notes: [
      'Cinnamon',
      'Cardamom',
      'Clove',
      'Nutmeg',
      'Anise',
      'Black Pepper',
      'Ginger',
    ],
  },
  {
    id: 'roasted',
    label: 'Roasted',
    colorHex: '#1F3A52',
    notes: [
      'Toasted Bread',
      'Malt',
      'Graham Cracker',
      'Smoky',
      'Ashy',
      'Burnt Sugar',
      'Tobacco',
      'Cedar',
    ],
  },
  {
    id: 'green_vegetative',
    label: 'Herbal & Green',
    colorHex: '#147A5E',
    notes: [
      'Mint',
      'Sage',
      'Lemongrass',
      'Green Tea',
      'Herbaceous',
      'Grassy',
      'Peapod',
      'Hay-like',
    ],
  },
  {
    id: 'sour_fermented',
    label: 'Winey & Fermented',
    colorHex: '#8E2965',
    notes: [
      'Red Wine',
      'White Wine',
      'Boozy',
      'Whiskey',
      'Cider',
      'Kombucha',
      'Overripe Fruit',
      'Vinegary',
    ],
  },
  {
    id: 'other',
    label: 'Earthy & Mineral',
    colorHex: '#475569',
    notes: [
      'Earthy',
      'Woody',
      'Papery',
      'Cardboard',
      'Metallic',
      'Astringent',
      'Salty',
      'Musty',
    ],
  },
];

// ---------------------------------------------------------------------------
// 2. Mode 1: Quick Taste Summary Helper
// ---------------------------------------------------------------------------

export interface QuickTasteSummary {
  /** Normalized 0–100 delight index derived from stars + quick areas + makeAgain. */
  delightIndex: number;
  headline: string;
  verdict: string;
  makeAgainLabel: string;
  strongestAreas: string[];
  weakestAreas: string[];
}

const AREA_SCORE: Record<QuickAreaRating, number> = {
  good: 1,
  okay: 0.55,
  notgood: 0.1,
};

export function summarizeQuickTaste(quick: QuickTasteData): QuickTasteSummary {
  const areaPairs: Array<[string, QuickAreaRating | undefined]> = [
    ['Aroma', quick.smell],
    ['Flavor', quick.taste],
    ['Aftertaste', quick.aftertaste],
    ['Acidity', quick.acidity],
    ['Sweetness', quick.sweetness],
    ['Body', quick.body],
  ];

  const ratedAreas = areaPairs.filter(
    (pair): pair is [string, QuickAreaRating] => pair[1] !== undefined,
  );
  const strongestAreas = ratedAreas
    .filter(([, v]) => v === 'good')
    .map(([k]) => k);
  const weakestAreas = ratedAreas
    .filter(([, v]) => v === 'notgood')
    .map(([k]) => k);

  let weighted = 0;
  let weightSum = 0;

  if (
    quick.ratingStars !== undefined &&
    Number.isFinite(quick.ratingStars)
  ) {
    const clampedStars = Math.max(0.5, Math.min(5, quick.ratingStars));
    weighted += (clampedStars / 5) * 100 * 0.6;
    weightSum += 0.6;
  }

  if (ratedAreas.length > 0) {
    const avgArea =
      ratedAreas.reduce((acc, [, v]) => acc + AREA_SCORE[v], 0) /
      ratedAreas.length;
    weighted += avgArea * 100 * 0.3;
    weightSum += 0.3;
  }

  if (quick.makeAgain) {
    const maScore =
      quick.makeAgain === 'yes' ? 100 : quick.makeAgain === 'maybe' ? 60 : 15;
    weighted += maScore * 0.1;
    weightSum += 0.1;
  }

  const delightIndex =
    weightSum > 0 ? Math.round(weighted / weightSum) : 70;

  const makeAgainLabel =
    quick.makeAgain === 'yes'
      ? 'Definitely brew again'
      : quick.makeAgain === 'maybe'
        ? 'Worth dialing in'
        : quick.makeAgain === 'no'
          ? 'Skip next time'
          : 'Not decided';

  let headline = 'Solid Everyday Cup';
  if (delightIndex >= 90) headline = 'Gold-Cup Worthy';
  else if (delightIndex >= 80) headline = 'Delicious Cup';
  else if (delightIndex >= 68) headline = 'Promising — Ready to Dial In';
  else if (delightIndex >= 50) headline = 'Needs a Recipe Tweak';
  else headline = 'Off-Balance Cup';

  let verdict: string;
  if (strongestAreas.length > 0 && weakestAreas.length === 0) {
    verdict = `Standout ${strongestAreas.slice(0, 3).join(', ').toLowerCase()}.`;
  } else if (weakestAreas.length > 0) {
    verdict = `Watch ${weakestAreas.slice(0, 2).join(' and ').toLowerCase()} on the next brew.`;
  } else if (quick.flavorsLiked.length > 0) {
    verdict = `Loved the ${quick.flavorsLiked.slice(0, 3).join(', ')} notes.`;
  } else {
    verdict = makeAgainLabel + '.';
  }

  return {
    delightIndex,
    headline,
    verdict,
    makeAgainLabel,
    strongestAreas,
    weakestAreas,
  };
}

// ---------------------------------------------------------------------------
// 3. Mode 2: Official SCA 2024 CVA Affective + Legacy SCA 2004 / home_1cup
// ---------------------------------------------------------------------------

export interface CvaScoreCalculation {
  totalScore: number;
  rawSum: number;
  defectDeduction: number;
  scale: 'cva_2024_affective' | 'sca_2004_legacy';
  sectionsScored: number;
  /** Positive means cup scored higher after cooling retaste; negative means it faded. */
  retasteDelta: number | null;
  classification:
    | 'Outstanding (90+)'
    | 'Excellent (85–89.9)'
    | 'Very Good Specialty (80–84.9)'
    | 'Below Specialty (<80)';
}

function classifySpecialtyScore(score: number): CvaScoreCalculation['classification'] {
  if (score >= 90) return 'Outstanding (90+)';
  if (score >= 85) return 'Excellent (85–89.9)';
  if (score >= 80) return 'Very Good Specialty (80–84.9)';
  return 'Below Specialty (<80)';
}

function clampScore(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Compute official SCA 2024 CVA Affective 100-point score OR legacy SCA 2004 `home_1cup` total.
 *
 * SCA 2024 CVA Affective Form (104-2024):
 *   8 sections (Fragrance, Aroma, Flavor, Aftertaste, Acidity, Sweetness, Mouthfeel/Body, Overall)
 *   each rated 1–9 (5 = neither like nor dislike, 9 = like extremely):
 *     S = 0.65625 * sum(8 scores) + 52.75 - defectDeduction
 *   Where defectDeduction = 2 * nonUniformCups + 4 * defectiveCups (or explicit `defectDeduction`).
 */
export function computeCvaTotal(
  cva: CvaAffectiveData,
  scoreKind: TastingScoreKind = 'cva_affective',
): CvaScoreCalculation {
  const taintCups =
    cva.taintCups !== undefined && Number.isFinite(cva.taintCups)
      ? Math.max(0, cva.taintCups)
      : 0;
  const faultCups =
    cva.faultCups !== undefined && Number.isFinite(cva.faultCups)
      ? Math.max(0, cva.faultCups)
      : 0;
  const explicitDeduction =
    cva.defectDeduction !== undefined && Number.isFinite(cva.defectDeduction)
      ? Math.max(0, cva.defectDeduction)
      : taintCups * 2 + faultCups * 4;

  // Compute retaste delta when firstImpressions are present
  let retasteDelta: number | null = null;
  if (cva.firstImpressions) {
    const pairs: Array<[number | undefined, number | undefined]> = [
      [cva.firstImpressions.flavor, cva.flavor],
      [cva.firstImpressions.aftertaste, cva.aftertaste],
      [cva.firstImpressions.acidity, cva.acidity],
      [cva.firstImpressions.sweetness, cva.sweetness],
      [cva.firstImpressions.body, cva.body],
      [cva.firstImpressions.overall, cva.overall],
    ];
    const diffs = pairs
      .filter(
        (p): p is [number, number] =>
          p[0] !== undefined &&
          p[1] !== undefined &&
          Number.isFinite(p[0]) &&
          Number.isFinite(p[1]),
      )
      .map(([first, final]) => final - first);
    if (diffs.length > 0) {
      const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
      retasteDelta = Number(avg.toFixed(2));
    }
  }

  // Legacy SCA 2004 / home_1cup mode (combined fragranceAroma + balance + cleanCup/uniformity on 6–10 scale)
  if (scoreKind === 'home_1cup' || (cva.fragranceAroma !== undefined && cva.fragrance === undefined)) {
    const attrs = [
      cva.fragranceAroma,
      cva.flavor,
      cva.aftertaste,
      cva.acidity,
      cva.body,
      cva.balance,
      cva.overall,
    ].filter((n): n is number => n !== undefined && Number.isFinite(n));

    const qualitySum = attrs.reduce((a, b) => a + clampScore(b, 6, 10), 0);
    // In 1-cup home cupping, uniformity is often blank (default 10), clean_cup & sweetness up to 10
    const uniformity =
      cva.uniformity !== undefined && Number.isFinite(cva.uniformity)
        ? clampScore(cva.uniformity, 0, 10)
        : 10;
    const cleanCup =
      cva.cleanCup !== undefined && Number.isFinite(cva.cleanCup)
        ? clampScore(cva.cleanCup, 0, 10)
        : 10;
    const sweetness =
      cva.sweetness !== undefined && Number.isFinite(cva.sweetness)
        ? clampScore(cva.sweetness, 0, 10)
        : 10;

    // If all 7 quality attributes are present, total is sum + 30 - defects; otherwise average-scale to 7
    const scaledQuality =
      attrs.length > 0 ? (qualitySum / attrs.length) * 7 : 7 * 7.5;
    const rawSum = Number((scaledQuality + uniformity + cleanCup + sweetness).toFixed(2));
    const totalScore = Number(
      clampScore(rawSum - explicitDeduction, 0, 100).toFixed(2),
    );

    return {
      totalScore,
      rawSum,
      defectDeduction: explicitDeduction,
      scale: 'sca_2004_legacy',
      sectionsScored: attrs.length,
      retasteDelta,
      classification: classifySpecialtyScore(totalScore),
    };
  }

  // Official SCA 2024 CVA Affective (8 sections, each 1–9)
  const sections = [
    cva.fragrance,
    cva.aroma,
    cva.flavor,
    cva.aftertaste,
    cva.acidity,
    cva.sweetness,
    cva.body,
    cva.overall,
  ].filter((n): n is number => n !== undefined && Number.isFinite(n));

  const sectionsScored = sections.length;
  // If fewer than 8 sections are entered yet, estimate remaining with current mean (or neutral 5)
  const meanScore =
    sectionsScored > 0
      ? sections.reduce((a, b) => a + clampScore(b, 1, 9), 0) / sectionsScored
      : 5;
  const rawSum = Number((meanScore * 8).toFixed(2));
  const cvaRaw = 0.65625 * rawSum + 52.75 - explicitDeduction;
  const totalScore = Number(clampScore(cvaRaw, 0, 100).toFixed(2));

  return {
    totalScore,
    rawSum,
    defectDeduction: explicitDeduction,
    scale: 'cva_2024_affective',
    sectionsScored,
    retasteDelta,
    classification: classifySpecialtyScore(totalScore),
  };
}
