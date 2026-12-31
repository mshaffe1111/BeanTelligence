/**
 * Peer-Reviewed Coffee Extraction Physics & Recipe Synthesis Engine.
 *
 * Scientific Grounding:
 *   - UC Davis Coffee Center (Batali, Cotter, Guinard, Ristenpart 2020–2022):
 *       Roast solubility ceilings, independent TDS (strength) vs EY% sensory axes.
 *   - Liang et al. (2021, Scientific Reports):
 *       Percolation beverage-weight EY vs. full-immersion total-water EY accounting
 *       + decaf porous fines & lower total extractable mass.
 *   - Smrke et al. (2018, 2024):
 *       Exponential CO2 degassing decay post-roast -> dynamic bloom water & duration.
 *   - Jonathan Gagné (*The Physics of Filter Coffee*, 2020):
 *       Liquid retention ratios (LRR ~1.8–2.1 g/g), Darcy bed permeability, fines migration.
 *   - International Standard Atmosphere (ISA) + Clausius-Clapeyron Equation:
 *       Exact barometric boiling-point cap at brewing altitude with automatic grind compensation.
 *   - Tetsu Kasuya 4:6 Pulse Method (craft convention, clearly tagged).
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import type {
  AgitationLevel,
  BrewAdaptationSummary,
  BrewMethodId,
  BrewRecipe,
  BrewRecipeRequest,
  BrewTechniqueId,
  Co2FreshnessStage,
  CoffeeBag,
  CustomPourPulseInput,
  ExperienceLevel,
  FilterMedium,
  ImmersionEyBasis,
  KalitaVariantId,
  KettleFillPrediction,
  KettleHeatingMode,
  LegacyRecordMethodId,
  MidBrewStallRescuePlan,
  OmniParticleCalibration,
  PourPhaseKind,
  PourStep,
  Pulse46Options,
  RecipeReason,
  TastingRecord,
  TempUnit,
  UserGrinderCalibration,
  WaterProfile,
  WaterProfileKey,
} from '../contracts';
import { diagnoseBrew } from '../cupping/dialIn';
import { learnPreferences } from '../cupping/preferences';
import {
  findGrinderByNameOrId,
  formatGrinderSetting,
  getGrinderProfile,
  grinderSettingToMicrons,
  micronsToGrinderSetting,
  parseGrinderSettingLabel,
  predictOmniOpticalD50Um,
} from '../gear/grinders';
import { getKalitaVariantSpec } from '../gear/kalitaVariants';
import { getBrewMethod, isSupportedBrewMethodId } from '../gear/methods';
import {
  BREW_TECHNIQUES,
  isTechniqueCompatible,
} from '../gear/techniques';
import {
  classifyElevationMeters,
  normalizeCoffeeIdentityKey,
} from '../storage/schema';
import { attachRecipePourTrajectories } from './pourTrajectory';

// ---------------------------------------------------------------------------
// 1. Water Chemistry Profiles (Hendon / Colonna-Dashwood GH & KH Buffering)
// ---------------------------------------------------------------------------

export const WATER_PROFILES: Record<WaterProfileKey, WaterProfile> = {
  sca_ideal: {
    key: 'sca_ideal',
    name: 'SCA Ideal Target',
    ghPpm: 68,
    khPpm: 40,
    mgPpm: 10,
    caPpm: 11,
    tdsPpm: 120,
    description: 'Balanced Mg²⁺/Ca²⁺ hardness (68 ppm GH) with moderate 40 ppm alkalinity buffer.',
  },
  third_wave_light: {
    key: 'third_wave_light',
    name: 'Light Roast Specialty Water',
    ghPpm: 65,
    khPpm: 25,
    mgPpm: 13,
    caPpm: 5,
    tdsPpm: 110,
    description: 'Magnesium-biased (Mg²⁺ > 80% of GH) with low 25 ppm KH so crisp floral & fruit acids sparkle.',
  },
  soft: {
    key: 'soft',
    name: 'Soft / Low-Mineral Water',
    ghPpm: 22,
    khPpm: 15,
    mgPpm: 3,
    caPpm: 4,
    tdsPpm: 45,
    description: 'Very soft water highlights bright acidity but can taste sharp or hollow without finer extraction.',
  },
  filtered: {
    key: 'filtered',
    name: 'Carbon-Filtered Tap',
    ghPpm: 80,
    khPpm: 48,
    mgPpm: 8,
    caPpm: 19,
    tdsPpm: 140,
    description: 'Clean chlorine-free tap water with balanced everyday mineral buffering.',
  },
  tap_hard: {
    key: 'tap_hard',
    name: 'Hard / High-Alkalinity Tap',
    ghPpm: 165,
    khPpm: 110,
    mgPpm: 10,
    caPpm: 50,
    tdsPpm: 260,
    description: 'Calcium-heavy limestone tap with high bicarbonate KH that buffers & mutes bright light roasts.',
  },
  distilled_remin: {
    key: 'distilled_remin',
    name: 'Remineralized RO / Distilled',
    ghPpm: 70,
    khPpm: 35,
    mgPpm: 13,
    caPpm: 7,
    tdsPpm: 115,
    description: 'Precision Mg²⁺-rich mineral packets in RO/distilled water for repeatable sweet extraction.',
  },
  custom: {
    key: 'custom',
    name: 'Custom Water Profile',
    ghPpm: 68,
    khPpm: 40,
    tdsPpm: 120,
    description: 'User-specified GH and KH mineral targets.',
  },
};

export function getWaterProfile(key?: WaterProfileKey | string): WaterProfile {
  if (key && Object.prototype.hasOwnProperty.call(WATER_PROFILES, key)) {
    return WATER_PROFILES[key as WaterProfileKey];
  }
  return WATER_PROFILES.sca_ideal;
}

// ---------------------------------------------------------------------------
// 2. Core Physics Functions (Altitude Boiling Cap, EY Accounting, Brix->TDS, CO2)
// ---------------------------------------------------------------------------

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Smooth hyperbolic-tangent saturation compression:
 *   - 1:1 linear for |delta| <= knee (preserves every single-factor delta verbatim)
 *   - Smoothly asymptotic toward ±maxAbs beyond knee (prevents extreme multi-factor stacking
 *     from collapsing hot brewers below thermal extraction thresholds, while staying strictly monotonic).
 */
function softCompress(delta: number, knee: number, maxAbs: number): number {
  const abs = Math.abs(delta);
  if (abs <= knee) return delta;
  const headroom = Math.max(0.01, maxAbs - knee);
  const excess = abs - knee;
  const compressed = knee + headroom * Math.tanh(excess / headroom);
  return Math.sign(delta) * Number(compressed.toFixed(1));
}

/**
 * Per-method physical thermal floor (°F) for hot brewers so multi-factor cold stacks
 * (e.g. Dark + Wet-Hulled + Low-Elevation + Chocolate) never violate boiler or vapor-pressure physics.
 */
function getMethodMinTempF(methodId: BrewMethodId): number {
  switch (methodId) {
    case 'siphon':
      return 192;
    case 'moka':
      return 190;
    case 'espresso':
      return 188;
    case 'turkish':
      return 186;
    case 'flair_58':
    case 'philips5500':
      return 185;
    default:
      return 185;
  }
}

/**
 * Plain-English tactile kitchen grind analogy (`BT-137`) so a brand-new coffee lover
 * at 6:45 AM immediately knows how their grounds should look and feel between their fingers.
 */
export function describeGrindKitchenTexture(microns: number): string {
  const um = Number.isFinite(microns) ? clamp(microns, 80, 1600) : 660;
  if (um < 205) return 'Powder-fine, like powdered sugar';
  if (um < 310) return 'Extra-fine, like fine espresso sugar';
  if (um < 430) return 'Fine, like caster baking sugar';
  if (um < 710) return 'Medium-fine, like table salt';
  if (um < 835) return 'Medium, like granulated white sugar';
  if (um < 980) return 'Medium-coarse, like rough beach sand';
  if (um < 1120) return 'Coarse, like kosher salt flakes';
  return 'Extra-coarse, like cracked sea salt';
}

// ---------------------------------------------------------------------------
// 2B. Filter Medium Permeability (Gagné), Cultivar Physics & Flavor-Goal Order
// ---------------------------------------------------------------------------

interface FilterPermeabilitySpec {
  grindDeltaUm: number;
  timeDeltaS: number;
  lrrDelta: number;
  label: string;
}

const FILTER_PERMEABILITY_SPECS: Record<FilterMedium, FilterPermeabilitySpec> = {
  paper_fast: {
    grindDeltaUm: -35,
    timeDeltaS: -15,
    lrrDelta: -0.05,
    label: 'Fast Paper (Abaca / Sibarist)',
  },
  paper_cone: {
    grindDeltaUm: 0,
    timeDeltaS: 0,
    lrrDelta: 0,
    label: 'Standard Cone Paper',
  },
  paper_flat: {
    grindDeltaUm: 0,
    timeDeltaS: 0,
    lrrDelta: 0,
    label: 'Standard Flat-Bottom Paper',
  },
  cloth: {
    grindDeltaUm: 20,
    timeDeltaS: -10,
    lrrDelta: -0.15,
    label: 'Cloth / Nel Flannel',
  },
  paper_thick: {
    grindDeltaUm: 35,
    timeDeltaS: 20,
    lrrDelta: 0.08,
    label: 'Thick Bonded Paper',
  },
  metal_mesh: {
    grindDeltaUm: 45,
    timeDeltaS: -18,
    lrrDelta: -0.25,
    label: 'Metal Mesh / Kone',
  },
  pressurized_basket: {
    grindDeltaUm: 0,
    timeDeltaS: 0,
    lrrDelta: 0,
    label: 'Espresso Metal Basket',
  },
  none: {
    grindDeltaUm: 0,
    timeDeltaS: 0,
    lrrDelta: 0,
    label: 'Unfiltered',
  },
};

/**
 * Parse a freeform or stored filter-medium label (e.g. "Cafec Abaca", "Sibarist Fast",
 * "Chemex Bonded", "Cloth Nel", "Metal Mesh") into a canonical `FilterMedium`.
 */
export function parseFilterMedium(raw?: string): FilterMedium | undefined {
  if (!raw || !raw.trim()) return undefined;
  const s = raw.trim().toLowerCase();
  if (
    s === 'paper_fast' ||
    s === 'paper_cone' ||
    s === 'paper_flat' ||
    s === 'paper_thick' ||
    s === 'metal_mesh' ||
    s === 'cloth' ||
    s === 'pressurized_basket' ||
    s === 'none'
  ) {
    return s;
  }
  if (/chemex|thick|bonded|tabbed|t-?92|cafec\s*light|light\s*roast\s*paper|slow|double\s*paper/.test(s)) {
    return 'paper_thick';
  }
  if (/abaca|sibarist|fast|t-?90|medium[\s-]*dark\s*(?:roast\s*)?paper/.test(s)) {
    return 'paper_fast';
  }
  if (/cloth|nel|flannel|sock|cotton|hemp/.test(s)) return 'cloth';
  if (/metal|mesh|kone|able|stainless|steel|gold\s*tone/.test(s)) return 'metal_mesh';
  if (/flat|wave|kalita|basket\s*paper|melitta\s*flat/.test(s)) return 'paper_flat';
  if (/cone|v60|hario|origami|paper/.test(s)) return 'paper_cone';
  if (/pressur|espresso\s*basket/.test(s)) return 'pressurized_basket';
  if (/none|unfilter/.test(s)) return 'none';
  return undefined;
}

export type VarietalPhysicsClass =
  | 'ethiopian_heirloom'
  | 'gesha_delicate'
  | 'eugenioides_sweet'
  | 'laurina_delicate'
  | 'sl_kenyan'
  | 'giant_bean'
  | 'monsooned_porous'
  | 'yemen_terrace'
  | 'standard';

export interface VarietalPhysicsResult {
  profile: VarietalPhysicsClass;
  isEthiopianFinesProne: boolean;
  matchedTerm?: string;
}

/**
 * Classify botanical cultivar / regional seed-fracture mechanics (Gagné fines migration,
 * Montagnon/RD2 Vision 2023 Pink Bourbon & Chiroso Ethiopian-landrace DNA fracture physics,
 * Coffea eugenioides ultra-low-caffeine confectionary ratio/temp inversion, Laurina fragility,
 * Monsooned Malabar low-density porosity, and Yemen mountain-terrace naturals).
 */
export function classifyVarietalPhysics(
  varietal?: string,
  origin?: string,
): VarietalPhysicsResult {
  const v = (varietal ?? '').trim();
  const o = (origin ?? '').trim();
  const combined = `${v} ${o}`.trim();

  // Montagnon / RD2 Vision / DNA Analytica (2023): Pink Bourbon & Chiroso are genetically Ethiopian landraces!
  const ethVarietalMatch = v.match(
    /\b(heirloom|landrace|74110|74112|74158|kurume|wolisho|dega|jarc|ethiopian|pink\s*bourbon|chiroso|bourbon\s*aj[ií])\b/i,
  );
  const ethOriginMatch = o.match(/\bethiopia\b/i);
  const isEthiopianFinesProne = Boolean(ethVarietalMatch || ethOriginMatch);

  const monsoonedMatch = combined.match(/\b(monsoon(?:ed)?\s*malabar|monsooned)\b/i);
  if (monsoonedMatch) {
    return {
      profile: 'monsooned_porous',
      isEthiopianFinesProne: false,
      matchedTerm: monsoonedMatch[0],
    };
  }

  const eugenioidesMatch = combined.match(/\beugenioides\b/i);
  if (eugenioidesMatch) {
    return {
      profile: 'eugenioides_sweet',
      isEthiopianFinesProne: false,
      matchedTerm: 'Coffea eugenioides',
    };
  }

  const laurinaMatch = v.match(/\b(laurina|bourbon\s*pointu)\b/i);
  if (laurinaMatch) {
    return {
      profile: 'laurina_delicate',
      isEthiopianFinesProne: false,
      matchedTerm: laurinaMatch[0],
    };
  }

  const geshaMatch = v.match(
    /\b(gesha|geisha|sidra|pink\s*bourbon|wush\s*wush|chiroso|stenophylla)\b/i,
  );
  if (geshaMatch) {
    return {
      profile: 'gesha_delicate',
      isEthiopianFinesProne,
      matchedTerm: geshaMatch[0],
    };
  }

  const slMatch = v.match(/\b(sl[\s-]*28|sl[\s-]*34|sl[\s-]*14|ruiru\s*11|batian)\b/i);
  if (slMatch) {
    return {
      profile: 'sl_kenyan',
      isEthiopianFinesProne: false,
      matchedTerm: slMatch[0],
    };
  }

  const giantMatch = v.match(/\b(pacamara|maragogype|maragogipe|maracaturra)\b/i);
  if (giantMatch) {
    return {
      profile: 'giant_bean',
      isEthiopianFinesProne: false,
      matchedTerm: giantMatch[0],
    };
  }

  if (isEthiopianFinesProne) {
    return {
      profile: 'ethiopian_heirloom',
      isEthiopianFinesProne: true,
      matchedTerm: ethVarietalMatch?.[0] ?? ethOriginMatch?.[0],
    };
  }

  const yemenMatch = combined.match(/\b(yemen|yemeni|mokha|mocha\s*mattari|haraz|jaadi|udaini|dawairi)\b/i);
  if (yemenMatch) {
    return {
      profile: 'yemen_terrace',
      isEthiopianFinesProne: false,
      matchedTerm: yemenMatch[0],
    };
  }

  return {
    profile: 'standard',
    isEthiopianFinesProne: false,
  };
}

export type FlavorExtractionGoal =
  | 'floral_clarity'
  | 'boozy_ferment'
  | 'bright_fruit'
  | 'chocolate_body'
  | 'balanced_neutral';

export interface FlavorGoalResult {
  goal: FlavorExtractionGoal;
  matchedNotes: string[];
  summary: string;
}

const FLAVOR_NOTE_PATTERNS: Record<
  Exclude<FlavorExtractionGoal, 'balanced_neutral'>,
  RegExp
> = {
  floral_clarity:
    /\b(jasmine|bergamot|chamomile|orange\s*blossom|blossom|rose|lavender|honeysuckle|elderflower|white\s*tea|oolong|black\s*tea|earl\s*grey|lemongrass|verbena|floral|white\s*peach|tea)\b/i,
  boozy_ferment:
    /\b(red\s*wine|winey|wine|rum|whiskey|bourbon\s*barrel|boozy|ferment\w*|funky?|bubblegum|sangria|brandy|cognac|cardamom|cinnamon|chai|clove|nutmeg|ginger|baking\s*spice|spiced)\b/i,
  bright_fruit:
    /\b(lemon|lime|grapefruit|citrus|blood\s*orange|tangerine|yuzu|hibiscus|cranberry|redcurrant|blackcurrant|currant|raspberry|blackberry|blueberry|strawberry|cherry|pomegranate|passion\s*fruit|tamarind|rhubarb|green\s*apple|crisp\s*apple|kiwi|pineapple|mango|juicy|bright)\b/i,
  chocolate_body:
    /\b(dark\s*chocolate|milk\s*chocolate|baker'?s\s*chocolate|chocolate|cocoa|cacao|hazelnut|almond|walnut|pecan|peanut|praline|marzipan|molasses|toffee|caramel|butterscotch|brown\s*sugar|maple|fudge|nougat|nutty|roasty|smoky|tobacco|cedar)\b/i,
};

const FLAVOR_GOAL_SUMMARIES: Record<FlavorExtractionGoal, string> = {
  floral_clarity:
    'Floral & Tea-Like Clarity: wider ratio, cooler water, and gentle pours preserve delicate volatile aromatics.',
  boozy_ferment:
    'Clean Ferment & Spice Balance: cooler water, coarser grind, and gentle pours keep ester-rich lots juicy instead of boozy.',
  bright_fruit:
    'Bright Fruit & Sugar Balance: warmer, finer extraction dissolves balancing sugars against crisp fruit acids.',
  chocolate_body:
    'Plush Chocolate & Nutty Body: tighter ratio and gentler heat build syrupy sweetness without a bitter dry finish.',
  balanced_neutral:
    'Neutral baseline: balanced cross-profile notes (no directional flavor shift applied).',
};

/**
 * Classify roaster bag tasting notes into an extraction-order chemistry target
 * (organic acids -> volatile florals/sugars -> heavy bitter phenylindanes).
 * Balanced cross-axis notes (e.g. ["Caramel", "Citrus"]) honestly resolve to `balanced_neutral`.
 */
export function classifyFlavorExtractionGoal(
  bagNotes: readonly string[],
  bagNotesRaw?: string,
): FlavorGoalResult {
  const cleanedTokens =
    bagNotes.length > 0
      ? bagNotes.map((n) => n.trim()).filter(Boolean)
      : (bagNotesRaw ?? '')
          .split(/[,;/•|\n]+/)
          .map((n) => n.trim())
          .filter(Boolean);

  if (cleanedTokens.length === 0) {
    return {
      goal: 'balanced_neutral',
      matchedNotes: [],
      summary: FLAVOR_GOAL_SUMMARIES.balanced_neutral,
    };
  }

  const buckets: Record<
    Exclude<FlavorExtractionGoal, 'balanced_neutral'>,
    string[]
  > = {
    floral_clarity: [],
    boozy_ferment: [],
    bright_fruit: [],
    chocolate_body: [],
  };

  for (const token of cleanedTokens) {
    if (FLAVOR_NOTE_PATTERNS.floral_clarity.test(token)) {
      buckets.floral_clarity.push(token);
    } else if (FLAVOR_NOTE_PATTERNS.boozy_ferment.test(token)) {
      buckets.boozy_ferment.push(token);
    } else if (FLAVOR_NOTE_PATTERNS.bright_fruit.test(token)) {
      buckets.bright_fruit.push(token);
    } else if (FLAVOR_NOTE_PATTERNS.chocolate_body.test(token)) {
      buckets.chocolate_body.push(token);
    }
  }

  const ranked = (
    Object.entries(buckets) as Array<
      [Exclude<FlavorExtractionGoal, 'balanced_neutral'>, string[]]
    >
  ).sort((a, b) => b[1].length - a[1].length);

  const [topGoal, topMatches] = ranked[0]!;
  const secondScore = ranked[1]?.[1].length ?? 0;

  if (topMatches.length === 0 || topMatches.length === secondScore) {
    return {
      goal: 'balanced_neutral',
      matchedNotes: [],
      summary: FLAVOR_GOAL_SUMMARIES.balanced_neutral,
    };
  }

  return {
    goal: topGoal,
    matchedNotes: topMatches,
    summary: FLAVOR_GOAL_SUMMARIES[topGoal],
  };
}

export function fToC(f: number): number {
  return Number((((f - 32) * 5) / 9).toFixed(1));
}

export function cToF(c: number): number {
  return Number(((c * 9) / 5 + 32).toFixed(1));
}

/**
 * Format any brew duration cleanly for humans:
 *   - `>= 3600s` (e.g., Cold Brew 15h = 54,000s) -> `"15h"` or `"15h 30m"` (NEVER `"900:00"`!)
 *   - `< 3600s` -> `"M:SS"` (e.g., `"0:29"`, `"3:10"`, `"7:00"`)
 */
export function formatBrewDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '0:00';
  }
  const rounded = Math.round(totalSeconds);
  if (rounded >= 3600) {
    const hours = Math.floor(rounded / 3600);
    const remMins = Math.round((rounded % 3600) / 60);
    if (remMins === 60) {
      return `${hours + 1}h`;
    }
    return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  }
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Exact water boiling point (°C) at altitude (meters) via ISA troposphere pressure
 * + Clausius-Clapeyron enthalpy of vaporization (ΔH_vap = 40,650 J/mol).
 */
export function boilingPointAtAltitudeC(altitudeM: number): number {
  const h = clamp(Number.isFinite(altitudeM) ? altitudeM : 0, -500, 6000);
  const pressureRatio = Math.pow(1 - 2.25577e-5 * h, 5.25588);
  const invT = 1 / 373.15 - (8.31446 / 40650) * Math.log(pressureRatio);
  const boilC = 1 / invT - 273.15;
  return Number(boilC.toFixed(1));
}

export function boilingPointAtAltitudeF(altitudeFt: number): number {
  const hMeters = (Number.isFinite(altitudeFt) ? altitudeFt : 0) * 0.3048;
  return cToF(boilingPointAtAltitudeC(hMeters));
}

/**
 * Standard optical sucrose Brix -> coffee TDS% approximation (craft/empirical ~0.85x).
 */
export function brixToTds(brix: number): number {
  if (!Number.isFinite(brix) || brix <= 0) return 0;
  return Number((brix * 0.85).toFixed(3));
}

export interface ExtractionYieldInput {
  methodId: BrewMethodId;
  doseG: number;
  waterG: number;
  beverageOutG?: number;
  tdsPct: number;
  basis?: ImmersionEyBasis;
}

export interface ExtractionYieldResult {
  eyPct: number;
  eyBeveragePct: number;
  eyTotalWaterPct: number;
  basis: ImmersionEyBasis;
  eyBasisLabel: 'Liang Total-Water' | 'Cup Beverage';
  expectedBeverageOutG: number;
}

/**
 * Compute coffee Extraction Yield (EY%) with strict separation between:
 *   - Percolation / Pressure beverage-weight EY = TDS% * M_beverage / M_dose
 *   - Liang et al. (2021, Scientific Reports, Eq. 4) full-immersion total-water EY:
 *       E_Liang = [TDS / (1 - TDS)] * (M_water / M_dose)
 * Never conflates percolation EY with total-water immersion EY, and never applies
 * uniform-concentration total-water math to pressurized espresso pucks.
 */
export function computeExtractionYield(
  input: ExtractionYieldInput,
): ExtractionYieldResult {
  const safeMethodId: BrewMethodId = isSupportedBrewMethodId(input.methodId)
    ? input.methodId
    : 'v60';
  const method = getBrewMethod(safeMethodId);
  const doseG = Math.max(0.1, Number.isFinite(input.doseG) ? input.doseG : method.defaultDoseG);
  const waterG = Math.max(1, Number.isFinite(input.waterG) ? input.waterG : method.defaultWaterG);
  const tdsPct = Math.max(0, Number.isFinite(input.tdsPct) ? input.tdsPct : 0);

  const isEspresso =
    safeMethodId === 'espresso' ||
    safeMethodId === 'flair_58' ||
    safeMethodId === 'philips5500';
  const expectedBeverageOutG = isEspresso
    ? Number((input.beverageOutG ?? waterG).toFixed(1))
    : Number(
        Math.max(
          waterG * 0.4,
          input.beverageOutG ?? waterG - doseG * method.retentionRatio,
        ).toFixed(1),
      );

  const eyBeveragePct = Number(((tdsPct * expectedBeverageOutG) / doseG).toFixed(2));

  // Exact Liang et al. (2021) Eq. 4 applies ONLY to immersion & hybrid regimes where
  // retained liquid equilibrates near cup TDS; percolation & espresso strictly use beverage-mass EY!
  const tdsFrac = clamp(tdsPct / 100, 0, 0.45);
  const isImmersionOrHybrid =
    method.extractionPhysics === 'immersion' || method.extractionPhysics === 'hybrid';
  const eyTotalWaterPct = isImmersionOrHybrid
    ? Number(
        (((tdsFrac / Math.max(0.5, 1 - tdsFrac)) * (waterG / doseG)) * 100).toFixed(2),
      )
    : eyBeveragePct;

  const requestedBasis: ImmersionEyBasis = input.basis ?? 'liang';
  const effectiveBasis: ImmersionEyBasis = isImmersionOrHybrid
    ? requestedBasis
    : 'beverage';

  const eyPct =
    effectiveBasis === 'liang' && method.extractionPhysics === 'immersion'
      ? eyTotalWaterPct
      : effectiveBasis === 'liang' && method.extractionPhysics === 'hybrid'
        ? Number((eyBeveragePct * 0.55 + eyTotalWaterPct * 0.45).toFixed(2))
        : eyBeveragePct;

  return {
    eyPct,
    eyBeveragePct,
    eyTotalWaterPct,
    basis: effectiveBasis,
    eyBasisLabel: effectiveBasis === 'liang' ? 'Liang Total-Water' : 'Cup Beverage',
    expectedBeverageOutG,
  };
}

/**
 * Compute Smrke et al. (2018, J. Agric. Food Chem. / 2024 ZHAW) roast-dependent
 * CO2 degassing kinetics & dynamic bloom calibration from roast date, optional
 * brew date, optional cryo-freeze offset days, and optional roast level:
 *   - Dark/Medium-Dark porous beans degas ~2-3x faster (peak <=2d, aged >40d)
 *   - Light/Medium-Light dense beans retain CO2 ~2-3x longer (peak <=5d, prime <=38d, aged >70d)
 *   - Medium/Unknown baseline (peak <=3d, fresh <=7d, prime <=28d, aged >60d)
 */
export function computeCo2Freshness(
  roastDate?: string,
  brewDate?: string,
  isFrozen?: boolean,
  freezeDaysOffset?: number,
  roastLevel?: CoffeeBag['roastLevel'],
): {
  days: number | null;
  stage: Co2FreshnessStage;
  bloomMultiplier: number;
  bloomTimeS: number;
  grindDeltaUm: number;
  ratioDelta: number;
} {
  if (!roastDate || !/^\d{4}-\d{2}-\d{2}/.test(roastDate)) {
    return {
      days: null,
      stage: 'unknown',
      bloomMultiplier: 2.2,
      bloomTimeS: 38,
      grindDeltaUm: 0,
      ratioDelta: 0,
    };
  }

  const roastMs = Date.parse(roastDate.slice(0, 10) + 'T00:00:00Z');
  const brewIso =
    brewDate && /^\d{4}-\d{2}-\d{2}/.test(brewDate)
      ? brewDate.slice(0, 10)
      : new Date().toISOString().slice(0, 10);
  const brewMs = Date.parse(brewIso + 'T00:00:00Z');

  if (!Number.isFinite(roastMs) || !Number.isFinite(brewMs)) {
    return {
      days: null,
      stage: 'unknown',
      bloomMultiplier: 2.2,
      bloomTimeS: 38,
      grindDeltaUm: 0,
      ratioDelta: 0,
    };
  }

  const rawDays = Math.max(0, Math.round((brewMs - roastMs) / 86_400_000));
  const frozenCredit =
    isFrozen && freezeDaysOffset && Number.isFinite(freezeDaysOffset)
      ? Math.max(0, freezeDaysOffset)
      : 0;
  const effectiveDays = Math.max(0, rawDays - frozenCredit);

  const isDenseLight = roastLevel === 'light' || roastLevel === 'medium_light';
  const isPorousDark = roastLevel === 'dark' || roastLevel === 'medium_dark';
  const peakMax = isDenseLight ? 5 : isPorousDark ? 2 : 3;
  const freshMax = isDenseLight ? 11 : isPorousDark ? 4 : 7;
  const primeMax = isDenseLight ? 38 : isPorousDark ? 20 : 28;
  const mellowMax = isDenseLight ? 70 : isPorousDark ? 40 : 60;

  if (effectiveDays <= peakMax) {
    return {
      days: effectiveDays,
      stage: 'peak_degas',
      bloomMultiplier: 3.0,
      bloomTimeS: 55,
      grindDeltaUm: 20,
      ratioDelta: 0,
    };
  }
  if (effectiveDays <= freshMax) {
    return {
      days: effectiveDays,
      stage: 'fresh',
      bloomMultiplier: 2.7,
      bloomTimeS: 45,
      grindDeltaUm: 10,
      ratioDelta: 0,
    };
  }
  if (effectiveDays <= primeMax) {
    return {
      days: effectiveDays,
      stage: 'prime',
      bloomMultiplier: 2.5,
      bloomTimeS: 40,
      grindDeltaUm: 0,
      ratioDelta: 0,
    };
  }
  if (effectiveDays <= mellowMax) {
    return {
      days: effectiveDays,
      stage: 'mellow',
      bloomMultiplier: 2.3,
      bloomTimeS: 35,
      grindDeltaUm: -12,
      ratioDelta: -0.15,
    };
  }
  return {
    days: effectiveDays,
    stage: 'aged',
    bloomMultiplier: 2.2,
    bloomTimeS: 35,
    grindDeltaUm: -22,
    ratioDelta: -0.4,
  };
}

// ---------------------------------------------------------------------------
// 3. Timed PourStep[] Generators for ALL 14 Brew Methods x 4 Techniques
// ---------------------------------------------------------------------------

interface StepBuildParams {
  methodId: BrewMethodId;
  techniqueId: BrewTechniqueId;
  kalitaVariant?: KalitaVariantId;
  doseG: number;
  waterG: number;
  hotWaterG: number;
  iceG: number;
  expectedYieldG: number;
  bloomWaterG: number;
  bloomTimeS: number;
  totalTimeS: number;
  tempF: number;
  pulse46: Pulse46Options;
  agitationLevel: AgitationLevel;
  roastLevel: CoffeeBag['roastLevel'];
  process: CoffeeBag['process'];
  decaf: boolean;
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function wG(n: number): number {
  return Math.round(n);
}

function dG(n: number): string {
  const rounded = r1(n);
  return Number.isInteger(rounded) ? String(Math.round(rounded)) : rounded.toFixed(1);
}

function buildPrepTip(p: StepBuildParams): string {
  const isFlashIced = p.techniqueId === 'flash' && p.iceG > 0;
  const isPorousOrFermented =
    p.roastLevel === 'dark' ||
    p.roastLevel === 'medium_dark' ||
    p.decaf ||
    p.process === 'natural' ||
    p.process === 'anaerobic' ||
    p.process === 'carbonic' ||
    p.process === 'co_ferment' ||
    p.process === 'thermal_shock' ||
    p.process === 'wet_hulled';
  const isDenseLight =
    (p.roastLevel === 'light' || p.roastLevel === 'medium_light') &&
    !isPorousOrFermented;

  if (isFlashIced) {
    if (p.methodId === 'chemex') {
      return `Align the 3-ply fold over the front spout, rinse paper hot and discard rinse, then load ${wG(p.iceG)}g ice in the carafe and dose ${dG(p.doseG)}g.`;
    }
    if (p.methodId === 'xbloom') {
      return `Rinse your flat paper filter, seat Omni Dripper 2 on the cradle, load ${wG(p.iceG)}g ice in the carafe, and dose ${dG(p.doseG)}g beans.`;
    }
    if (p.methodId === 'fellow_aiden') {
      return `Rinse basket paper, load ${wG(p.iceG)}g ice into the Aiden thermal carafe, fill tank past ${wG(p.hotWaterG + 60)} mL, and dose ${dG(p.doseG)}g.`;
    }
    if (p.methodId === 'kalita' && p.kalitaVariant) {
      const kv = getKalitaVariantSpec(p.kalitaVariant);
      return `${kv.preheatCue} Then load ${wG(p.iceG)}g ice into the server and dose ${dG(p.doseG)}g grounds.`;
    }
    return `Rinse your paper filter hot and discard rinse first, then load ${wG(p.iceG)}g ice into the server and dose ${dG(p.doseG)}g grounds.`;
  }

  switch (p.methodId) {
    case 'v60':
      return `Rinse cone paper with hot water and discard rinse before leveling ${dG(p.doseG)}g grounds in the cone.`;
    case 'kalita': {
      if (p.kalitaVariant) {
        const kv = getKalitaVariantSpec(p.kalitaVariant);
        return `${kv.preheatCue} Level ${dG(p.doseG)}g grounds.`;
      }
      return `Rinse wave paper lightly down the center without flattening pleats, discard rinse, and level ${dG(p.doseG)}g grounds.`;
    }
    case 'chemex':
      return `Align the 3-ply fold over the front spout air vent, rinse well with boiling water, discard rinse, and dose ${dG(p.doseG)}g.`;
    case 'switch':
      return `Open the switch valve to rinse cone paper with hot water, discard rinse, then dose ${dG(p.doseG)}g grounds.`;
    case 'clever':
      return `Rinse paper filter with hot water, discard rinse, and rest Clever on the counter so its valve stays closed.`;
    case 'siphon':
      return `Soak cloth filter in warm water, hook spring cleanly onto the upper funnel tube, and wipe the lower glass bulb dry.`;
    case 'aeropress':
      return p.techniqueId === 'aeropress_inverted'
        ? `Seat the rubber plunger firmly 2 cm into the chamber upside-down on a flat counter and add ${dG(p.doseG)}g grounds.`
        : p.techniqueId === 'aeropress_prismo'
          ? `Pre-warm your Prismo valve cap and metal filter with hot water, lock onto chamber over a mug, and dose ${dG(p.doseG)}g.`
          : `Rinse paper cap with hot water, twist cap onto chamber over a sturdy mug, and add ${dG(p.doseG)}g grounds.`;
    case 'press':
      return `Warm the French press carafe with hot water, discard rinse, and add ${dG(p.doseG)}g coarse grounds.`;
    case 'moka': {
      const boilerStartF = isDenseLight ? 195 : isPorousOrFermented ? 160 : 180;
      return `Pre-heat boiler kettle water (~${boilerStartF}°F) and keep a cool damp towel ready to chill the base at the finish.`;
    }
    case 'turkish':
      return `Measure ${wG(p.hotWaterG)}g warm starter water (~140°F) and ${dG(p.doseG)}g powder-fine coffee into a dry cezve off heat.`;
    case 'phin':
      return `Warm the metal phin chamber and serving glass with hot water, discard rinse, and level ${dG(p.doseG)}g grounds.`;
    case 'espresso':
      return `Flush group head briefly to stabilize temperature, wipe your preheated basket dry, and dose ${dG(p.doseG)}g.`;
    case 'drip':
      return `Rinse basket filter with hot water, discard rinse, level ${dG(p.doseG)}g grounds, and fill the reservoir with ${wG(p.hotWaterG)}g water.`;
    case 'cold':
      return `Set out a clean lidded jar with ${dG(p.doseG)}g coarse grounds and ${wG(p.hotWaterG)}g cool filtered water.`;
    case 'xbloom':
      return `Fill the rear water tank past ${Math.max(250, wG(p.hotWaterG + 50))} mL, seat Omni Dripper 2 with a rinsed flat filter, and load ${dG(p.doseG)}g beans.`;
    case 'orea_v4':
      return `Seat your wave or negotiated flat paper snug in the Orea V4, rinse hot, discard rinse, and level ${dG(p.doseG)}g grounds.`;
    case 'origami':
      return `Seat your cone or wave paper gently into the 20 Origami folds, preheat well with hot water, discard rinse, and dose ${dG(p.doseG)}g.`;
    case 'april':
      return `Rest wave paper lightly on the April raised floor fins without pressing pleats flat, rinse hot, discard rinse, and dose ${dG(p.doseG)}g.`;
    case 'fellow_stagg_x':
      return `Rinse your flat wave filter with hot water inside the vacuum Stagg [X], discard rinse, and level ${dG(p.doseG)}g grounds.`;
    case 'cafec_deep_27':
      return `Fold the 27-degree Abaca paper seam crisp, rinse hot to hug the narrow cone, discard rinse, and dose ${dG(p.doseG)}g.`;
    case 'timemore_b75':
      return `Rinse your 155 wave filter gently in the 75-degree B75 basket, discard rinse, and tap ${dG(p.doseG)}g grounds level.`;
    case 'nextlevel_pulsar':
      return `Close the Pulsar valve, wet the 80mm flat paper disc flush to the floor, drain rinse, re-close valve, and level ${dG(p.doseG)}g.`;
    case 'ceado_hoop':
      return `Clamp a rinsed round paper filter between the Hoop tower and base over your mug, then level ${dG(p.doseG)}g grounds inside.`;
    case 'fellow_aiden':
      return `Insert the ${p.hotWaterG >= 450 ? 'blue batch flat' : 'green single-serve cone'} basket with rinsed paper, dose ${dG(p.doseG)}g, and fill tank past ${wG(p.hotWaterG + 60)} mL.`;
    case 'flair_58': {
      const heatLed = isDenseLight ? 'High (95°C / 3 LEDs)' : isPorousOrFermented ? 'Low (85°C / 1 LED)' : 'Medium (90°C / 2 LEDs)';
      return `Preheat Flair 58 brew cylinder on ${heatLed}, WDT and tamp ${dG(p.doseG)}g in your 58mm basket, and warm your puck screen.`;
    }
    case 'philips5500':
      return `Check the Philips 5500 AquaClean water tank and bean hopper; turn the internal 12-step ceramic dial ONLY while actively grinding (1 step at a time, allow 3-5 SAS shots to settle).`;
  }
}

const KETTLE_POURED_METHODS = new Set<BrewMethodId>([
  'v60',
  'kalita',
  'chemex',
  'switch',
  'clever',
  'aeropress',
  'press',
  'phin',
  'orea_v4',
  'origami',
  'april',
  'fellow_stagg_x',
  'cafec_deep_27',
  'timemore_b75',
  'nextlevel_pulsar',
  'ceado_hoop',
]);

/**
 * Predict total kettle fill water (g) from Clausius-Clapeyron saturation vapor-pressure
 * proximity P_sat(T_brew) / P_sat(T_boil,alt), heated water mass, active multi-pour hold duration,
 * Gagné Ch. 4 laminar spout-head & thermal-mass heel buffer, and filter-rinse allowance.
 * Returns `{ applicable: false, ... }` for inline-tank / heated-chamber gear (`xbloom`, `fellow_aiden`, `flair_58`)
 * and `null` for classic non-kettle or cold methods (`cold`, `espresso`, `drip`, `moka`, `turkish`, `siphon`).
 */
export function computeKettleFillPrediction(params: {
  methodId: BrewMethodId;
  hotWaterG: number;
  tempF: number;
  altitudeBoilCapF: number;
  totalTimeS: number;
  filterMedium: FilterMedium;
  heatingMode?: KettleHeatingMode;
}): KettleFillPrediction | null {
  const normalizedHeatingMode: KettleHeatingMode =
    params.heatingMode === 'stovetop'
      ? 'stovetop'
      : params.heatingMode === 'pid'
        ? 'pid'
        : 'electric_pid';

  if (params.methodId === 'xbloom') {
    const pourWaterG = r1(Math.max(0, params.hotWaterG));
    const minReservoirMl = Math.max(
      250,
      Math.ceil((pourWaterG + 45) / 10) * 10,
    );
    return {
      applicable: false,
      heatingMode: normalizedHeatingMode,
      pourWaterG,
      evapLossG: 0,
      pourBufferG: 0,
      filterRinseG: 0,
      recommendedFillG: minReservoirMl,
      withRinseFillG: minReservoirMl,
      summary: `xBloom Studio heats water inline from its rear reservoir (no gooseneck kettle needed); keep at least ${minReservoirMl} mL brew water in the tank.`,
    };
  }
  if (params.methodId === 'fellow_aiden') {
    const pourWaterG = r1(Math.max(0, params.hotWaterG));
    const minTankMl = Math.max(300, Math.ceil((pourWaterG + 60) / 10) * 10);
    return {
      applicable: false,
      heatingMode: normalizedHeatingMode,
      pourWaterG,
      evapLossG: 0,
      pourBufferG: 0,
      filterRinseG: 0,
      recommendedFillG: minTankMl,
      withRinseFillG: minTankMl,
      summary: `Fellow Aiden heats and pulses water automatically from its removable PID tank (no gooseneck kettle needed); fill tank past ${minTankMl} mL.`,
    };
  }
  if (params.methodId === 'flair_58') {
    const targetYieldG = r1(Math.max(0, params.hotWaterG));
    const chamberFillG = Math.max(95, Math.ceil((targetYieldG + 55) / 5) * 5);
    return {
      applicable: false,
      heatingMode: normalizedHeatingMode,
      pourWaterG: targetYieldG,
      evapLossG: 0,
      pourBufferG: 0,
      filterRinseG: 0,
      recommendedFillG: chamberFillG,
      withRinseFillG: chamberFillG,
      summary: `Flair 58 uses its active 85/90/95°C heated cylinder (no gooseneck pour-over needed); boil ~${chamberFillG}g water to top off the brew head cleanly.`,
    };
  }
  if (params.methodId === 'philips5500') {
    const targetYieldG = r1(Math.max(0, params.hotWaterG));
    const minTankMl = Math.max(
      300,
      Math.ceil((targetYieldG + 80) / 10) * 10,
    );
    return {
      applicable: false,
      heatingMode: normalizedHeatingMode,
      pourWaterG: targetYieldG,
      evapLossG: 0,
      pourBufferG: 0,
      filterRinseG: 0,
      recommendedFillG: minTankMl,
      withRinseFillG: minTankMl,
      summary: `Philips 5500 LatteGo heats water inline via its AquaClean reservoir (no gooseneck kettle needed); keep at least ${minTankMl} mL in the tank.`,
    };
  }
  if (!KETTLE_POURED_METHODS.has(params.methodId) || params.hotWaterG <= 0) {
    return null;
  }

  const pourWaterG = r1(params.hotWaterG);
  const brewTempK = (params.tempF - 32) * (5 / 9) + 273.15;
  const boilTempK =
    (Math.max(params.tempF, params.altitudeBoilCapF) - 32) * (5 / 9) + 273.15;
  // Clausius-Clapeyron vapor-pressure ratio: ΔH_vap / R ≈ 40,660 / 8.3145 = 4890.3 K
  const pSatRatio = clamp(
    Math.exp(4890.3 * (1 / boilTempK - 1 / brewTempK)),
    0.15,
    1.0,
  );

  const isStagedPour =
    params.methodId === 'v60' ||
    params.methodId === 'kalita' ||
    params.methodId === 'chemex' ||
    params.methodId === 'switch' ||
    params.methodId === 'phin' ||
    params.methodId === 'orea_v4' ||
    params.methodId === 'origami' ||
    params.methodId === 'april' ||
    params.methodId === 'fellow_stagg_x' ||
    params.methodId === 'cafec_deep_27' ||
    params.methodId === 'timemore_b75' ||
    params.methodId === 'nextlevel_pulsar';
  const massScale = clamp(0.82 + pourWaterG / 1400, 0.85, 1.45);
  const holdBonusG = isStagedPour
    ? clamp((params.totalTimeS - 60) * 0.022, 1.2, 4.5)
    : 0;
  const pidEvapG = Math.round(
    clamp((3.5 + 15.5 * Math.pow(pSatRatio, 2.6)) * massScale + holdBonusG, 5, 32),
  );
  // Stovetop kettles overshoot into an unmetered rolling boil (+14..18g vigorous steam boil-off)
  const stovetopExtraG =
    normalizedHeatingMode === 'stovetop'
      ? Math.round(clamp(14 + 4 * pSatRatio, 14, 18))
      : 0;
  const evapLossG = pidEvapG + stovetopExtraG;

  // Gagné (The Physics of Filter Coffee, Ch. 4): draining a gooseneck kettle below ~40–50g
  // drops water thermal mass 8–12°F and breaks laminar spout pressure head.
  const pourBufferG = isStagedPour
    ? pourWaterG >= 450
      ? 50
      : 45
    : 35;

  const filterRinseG =
    params.filterMedium === 'paper_thick'
      ? 60
      : params.filterMedium === 'paper_cone' ||
          params.filterMedium === 'paper_flat' ||
          params.filterMedium === 'paper_fast'
        ? 45
        : 0;

  const recommendedFillG = Math.round(pourWaterG + evapLossG + pourBufferG);
  const withRinseFillG = Math.round(
    pourWaterG + evapLossG + pourBufferG + filterRinseG,
  );

  const steamModeLabel =
    normalizedHeatingMode === 'stovetop'
      ? 'stovetop rolling-boil steam loss'
      : 'PID steam boil-off';
  const summary =
    filterRinseG > 0
      ? `Fill kettle to ~${withRinseFillG}g (${recommendedFillG}g if pre-rinsed separately): covers ${pourWaterG}g pour + ~${evapLossG}g ${steamModeLabel} + ${pourBufferG}g thermal/spout buffer + ${filterRinseG}g paper rinse.`
      : `Fill kettle to ~${recommendedFillG}g: covers ${pourWaterG}g pour + ~${evapLossG}g ${steamModeLabel} + ${pourBufferG}g thermal heel buffer.`;

  return {
    applicable: true,
    heatingMode: normalizedHeatingMode,
    pourWaterG,
    evapLossG,
    pourBufferG,
    filterRinseG,
    recommendedFillG,
    withRinseFillG,
    summary,
  };
}

/** Alias of `computeKettleFillPrediction` supporting `KettleHeatingMode` (`'electric_pid' | 'pid' | 'stovetop'`). */
export const computeKettleFill = computeKettleFillPrediction;

/**
 * Reconcile positive raw pour shares into exact integer grams (>= 1g when total >= N)
 * whose sum equals `Math.round(totalWaterG)` with 0g rounding drift (Hamilton / Largest-Remainder
 * method + final-pour remainder clamping).
 */
function reconcileIntegerPours(
  rawSharesG: readonly number[],
  totalWaterG: number,
): { poursG: number[]; cumulativeG: number[] } {
  const targetTotal = Math.max(0, Math.round(totalWaterG));
  const n = rawSharesG.length;
  if (n === 0) return { poursG: [], cumulativeG: [] };
  if (n === 1) return { poursG: [targetTotal], cumulativeG: [targetTotal] };

  const rawPositive = rawSharesG.map((v) =>
    Number.isFinite(v) && v > 0 ? v : 0,
  );
  const rawSum = rawPositive.reduce((a, b) => a + b, 0);
  const scaled =
    rawSum > 0
      ? rawPositive.map((v) => (v / rawSum) * targetTotal)
      : rawPositive.map(() => targetTotal / n);

  const minPerStep = targetTotal >= n ? 1 : 0;
  const floors = scaled.map((v) => Math.max(minPerStep, Math.floor(v)));
  const currentSum = floors.reduce((a, b) => a + b, 0);

  if (currentSum < targetTotal) {
    const order = scaled
      .map((v, idx) => ({ idx, frac: v - Math.floor(v) }))
      .sort((a, b) => b.frac - a.frac || a.idx - b.idx);
    const rem = targetTotal - currentSum;
    for (let i = 0; i < rem; i++) {
      floors[order[i % n]!.idx]! += 1;
    }
  } else if (currentSum > targetTotal) {
    let excess = currentSum - targetTotal;
    for (let i = n - 1; i >= 0 && excess > 0; i--) {
      const reducible = Math.min(excess, Math.max(0, floors[i]! - minPerStep));
      floors[i]! -= reducible;
      excess -= reducible;
    }
  }

  const priorSum = floors.slice(0, n - 1).reduce((a, b) => a + b, 0);
  floors[n - 1] = Math.max(0, targetTotal - priorSum);

  const cumulativeG: number[] = [];
  let running = 0;
  for (const g of floors) {
    running += g;
    cumulativeG.push(running);
  }
  return { poursG: floors, cumulativeG };
}

function buildPourSteps(p: StepBuildParams): PourStep[] {
  const steps: PourStep[] = [];
  let idx = 0;
  const push = (step: Omit<PourStep, 'index'>) => {
    steps.push({ index: idx++, ...step });
  };
  const hotTotalG = Math.max(1, Math.round(p.hotWaterG));
  const yieldTotalG = Math.max(1, Math.round(p.expectedYieldG));
  const iceTotalG = Math.max(0, Math.round(p.iceG));
  const isAidenAuto = p.methodId === 'fellow_aiden';

  // Optional prep/ice placement step for Flash Iced (strictly positive duration so t=0 starts on Step 1!)
  const isFlashIced = p.techniqueId === 'flash' && iceTotalG > 0;
  const usesPaperFilter =
    p.methodId !== 'press' &&
    p.methodId !== 'moka' &&
    p.methodId !== 'turkish' &&
    p.methodId !== 'phin' &&
    p.methodId !== 'espresso' &&
    p.methodId !== 'flair_58' &&
    p.methodId !== 'philips5500' &&
    p.methodId !== 'siphon' &&
    p.methodId !== 'cold';
  let timeOffset = 0;
  if (isFlashIced) {
    const flashPrepInstruction =
      p.methodId === 'chemex'
        ? `Align 3-ply fold over front spout, rinse hot and discard rinse first, then add ${iceTotalG}g ice to carafe and tare.`
        : isAidenAuto
          ? `Load ${dG(p.doseG)}g grounds into your rinsed Aiden basket, place ${iceTotalG}g ice into the thermal carafe, and close the lid.`
          : usesPaperFilter
            ? `Rinse paper filter hot and discard rinse first, then place ${iceTotalG}g ice into the empty server and tare.`
            : `Place ${iceTotalG}g clean ice cubes directly into the server below your brewer and tare the scale.`;
    push({
      kind: 'ice',
      label: 'Load Carafe Ice',
      instruction: flashPrepInstruction,
      startTimeS: 0,
      endTimeS: 10,
      pourWaterG: 0,
      cumulativeWaterG: 0,
      isIceStep: true,
    });
    timeOffset = 10;
  }

  // Tetsu Kasuya 4:6 Pulse Pours (reconciled to 0g integer sum drift!)
  if (p.techniqueId === 'pulse') {
    const first40 = hotTotalG * 0.4;
    const rem60 = hotTotalG - first40;
    const p1Share =
      p.pulse46.balance === 'bright'
        ? 0.58
        : p.pulse46.balance === 'sweet'
          ? 0.42
          : 0.5;
    const balanceSplitLabel =
      p.pulse46.balance === 'bright'
        ? '58/42 bright acidity split'
        : p.pulse46.balance === 'sweet'
          ? '42/58 sweet split'
          : '50/50 balanced split';
    const strengthCount =
      p.pulse46.strength === 'light'
        ? 2
        : p.pulse46.strength === 'strong'
          ? 4
          : 3;
    const raw46Shares = [
      first40 * p1Share,
      first40 * (1 - p1Share),
      ...Array.from({ length: strengthCount }, () => rem60 / strengthCount),
    ];
    const { poursG, cumulativeG } = reconcileIntegerPours(raw46Shares, hotTotalG);
    const pour1 = poursG[0]!;
    const pour2 = poursG[1]!;
    const cum1 = cumulativeG[0]!;
    const cum2 = cumulativeG[1]!;

    let t = 0;
    push({
      kind: 'bloom',
      label: isAidenAuto
        ? 'Aiden PID 4:6 Bloom Pulse 1'
        : '4:6 Pour 1 (Acidity/Sweetness)',
      instruction: isAidenAuto
        ? `Aiden pulses ${pour1}g via the PID showerhead (${balanceSplitLabel}) and pauses 45s while the bed drains.`
        : `Pour ${pour1}g evenly to saturate grounds (${balanceSplitLabel}), then let the bed nearly drain.`,
      startTimeS: t,
      endTimeS: t + 45,
      pourWaterG: pour1,
      cumulativeWaterG: cum1,
      flowRateGps: r1(pour1 / 12),
      agitationCue: isAidenAuto
        ? 'Automated PID showerhead bloom pulse'
        : p.agitationLevel === 'gentle'
          ? 'Gentle low-height center spiral'
          : p.agitationLevel === 'active'
            ? 'Brisk spiral wet + 3s bloom swirl'
            : 'Even spiral wet',
    });
    t += 45;

    push({
      kind: 'pour',
      label: isAidenAuto
        ? 'Aiden PID 4:6 Pulse 2 (40% Mark)'
        : '4:6 Pour 2 (Finish First 40%)',
      instruction: isAidenAuto
        ? `Aiden dispenses ${pour2}g across the showerhead to ${cum2}g total, finishing the first 40% sweetness split.`
        : `Pour ${pour2}g in calm circles to ${cum2}g to finish the first 40%, then let slurry drain.`,
      startTimeS: t,
      endTimeS: t + 45,
      pourWaterG: pour2,
      cumulativeWaterG: cum2,
      flowRateGps: r1(pour2 / 12),
      agitationCue: isAidenAuto
        ? 'Closed-lid PID showerhead dispersion'
        : p.agitationLevel === 'gentle'
          ? 'Calm laminar center pour'
          : p.agitationLevel === 'active'
            ? 'Energetic concentric spiral'
            : 'Steady concentric spiral',
    });
    t += 45;

    const pulseDur = Math.max(30, Math.round(105 / strengthCount));
    for (let k = 1; k <= strengthCount; k++) {
      const amt = poursG[1 + k]!;
      const cum = cumulativeG[1 + k]!;
      push({
        kind: k === strengthCount ? 'drawdown' : 'pour',
        label: isAidenAuto
          ? `Aiden PID Strength Pulse ${k}/${strengthCount}`
          : `4:6 Strength Pulse ${k}/${strengthCount}`,
        instruction: isAidenAuto
          ? k === strengthCount
            ? `Aiden pulses the final ${amt}g to ${cum}g total; let the basket finish draining and swirl the carafe.`
            : `Aiden pulses ${amt}g through the PID showerhead to ${cum}g and pauses between intervals.`
          : k === strengthCount
            ? `Pour final ${amt}g pulse to ${cum}g total and let the bed draw down cleanly.`
            : `Pour ${amt}g pulse to ${cum}g and wait for the bed to drain before the next pulse.`,
        startTimeS: t,
        endTimeS: t + pulseDur,
        pourWaterG: amt,
        cumulativeWaterG: cum,
        flowRateGps: r1(amt / 12),
        agitationCue: isAidenAuto
          ? 'Automated PID pulse interval'
          : k === strengthCount
            ? p.agitationLevel === 'gentle'
              ? 'Hands off, natural settle'
              : p.agitationLevel === 'active'
                ? 'Confident Rao spin to level bed'
                : 'Light settling swirl'
            : p.agitationLevel === 'gentle'
              ? 'Low center pour'
              : 'Center-out spiral',
      });
      t += pulseDur;
    }
  } else if (p.techniqueId === 'hoffmann') {
    // James Hoffmann Better 1-Cup 5-Pulse (5 x 20% pulses reconciled to 0g integer sum drift!)
    const { poursG, cumulativeG } = reconcileIntegerPours([1, 1, 1, 1, 1], hotTotalG);
    const [b1, b2, b3, b4, b5] = poursG as [number, number, number, number, number];
    const [c1, c2, c3, c4, c5] = cumulativeG as [number, number, number, number, number];
    push({
      kind: 'bloom',
      label: isAidenAuto ? 'Aiden PID Bloom Pulse 1/5 (20%)' : 'Hoffmann Swirl Bloom (20%)',
      instruction: isAidenAuto
        ? `Aiden dispenses ${b1}g over ${dG(p.doseG)}g grounds inside the sealed chamber and blooms 45s.`
        : `Pour ${b1}g over ${dG(p.doseG)}g grounds, swirl gently until every grain is wet, and bloom 45s.`,
      startTimeS: 0,
      endTimeS: 45,
      pourWaterG: b1,
      cumulativeWaterG: c1,
      flowRateGps: r1(b1 / 10),
      agitationCue: isAidenAuto
        ? 'PID showerhead bloom under closed thermal lid'
        : 'Gentle bloom swirl until dry clumps vanish',
    });
    push({
      kind: 'pour',
      label: isAidenAuto ? 'Aiden PID Pulse 2/5 (40%)' : 'Pulse 2 of 5 (40% Mark)',
      instruction: isAidenAuto
        ? `Aiden pulses ${b2}g across the showerhead to ${c2}g total while holding PID slurry temperature steady.`
        : `Pour ${b2}g in steady circles to ${c2}g total, then pause 10s while keeping slurry warm.`,
      startTimeS: 45,
      endTimeS: 70,
      pourWaterG: b2,
      cumulativeWaterG: c2,
      flowRateGps: r1(b2 / 12),
    });
    push({
      kind: 'pour',
      label: isAidenAuto ? 'Aiden PID Pulse 3/5 (60%)' : 'Pulse 3 of 5 (60% Mark)',
      instruction: isAidenAuto
        ? `Aiden pulses ${b3}g through the showerhead to ${c3}g total to keep single-cup extraction hot and even.`
        : `Pour ${b3}g smoothly to ${c3}g total to hold single-cup thermal mass high and even.`,
      startTimeS: 70,
      endTimeS: 90,
      pourWaterG: b3,
      cumulativeWaterG: c3,
      flowRateGps: r1(b3 / 10),
    });
    push({
      kind: 'pour',
      label: isAidenAuto ? 'Aiden PID Pulse 4/5 (80%)' : 'Pulse 4 of 5 (80% Mark)',
      instruction: isAidenAuto
        ? `Aiden pulses ${b4}g evenly across the basket to ${c4}g total without disturbing the sealed chamber.`
        : `Pour ${b4}g in calm center-out circles to ${c4}g total without splashing high up the walls.`,
      startTimeS: 90,
      endTimeS: 110,
      pourWaterG: b4,
      cumulativeWaterG: c4,
      flowRateGps: r1(b4 / 10),
    });
    push({
      kind: 'pour',
      label: isAidenAuto ? 'Aiden PID Pulse 5/5 (100%)' : 'Pulse 5 of 5 (100% Mark)',
      instruction: isAidenAuto
        ? `Aiden dispenses the final ${b5}g to ${c5}g total so every ground finishes submerged at target heat.`
        : `Pour the final ${b5}g gently to ${c5}g total so all grounds stay evenly submerged.`,
      startTimeS: 110,
      endTimeS: 130,
      pourWaterG: b5,
      cumulativeWaterG: c5,
      flowRateGps: r1(b5 / 10),
    });
    push({
      kind: 'drawdown',
      label: isAidenAuto ? 'Sealed Chamber Drawdown & Carafe Swirl' : 'Two-Way Swirl & Level Drawdown',
      instruction: isAidenAuto
        ? 'Wait for Aiden to chime at final drawdown, then swirl the thermal carafe gently before pouring.'
        : 'Give one light clockwise and counterclockwise swirl, then let the cup finish draining cleanly.',
      startTimeS: 130,
      endTimeS: Math.max(175, p.totalTimeS),
      pourWaterG: 0,
      cumulativeWaterG: c5,
      agitationCue: isAidenAuto
        ? 'Hands off basket; swirl carafe after finish chime'
        : '1 gentle clockwise + counterclockwise swirl',
    });
  } else if (p.techniqueId === 'hedrick_121') {
    // Lance Hedrick 1-2-1: 1 generous 3x bloom -> 2-minute (120s) complete CO2 degas -> 1 laminar pour
    const rawB = Math.min(Math.max(p.doseG * 3, p.bloomWaterG), hotTotalG * 0.36);
    const { poursG, cumulativeG } = reconcileIntegerPours(
      [rawB, Math.max(1, hotTotalG - rawB)],
      hotTotalG,
    );
    const [bWater, rem] = poursG as [number, number];
    const [c1, c2] = cumulativeG as [number, number];
    const pourEnd = 120 + Math.max(25, Math.round(rem / 6.2));
    push({
      kind: 'bloom',
      label: '1-2-1 Deep 2-Minute Bloom',
      instruction: `Pour ${bWater}g briskly over ${dG(p.doseG)}g grounds, swirl to wet all pockets, and degas a full 2 minutes.`,
      startTimeS: 0,
      endTimeS: 120,
      pourWaterG: bWater,
      cumulativeWaterG: c1,
      flowRateGps: r1(bWater / 8),
      agitationCue: 'Thorough bloom swirl or wet WDT, then full 120s rest',
    });
    push({
      kind: 'pour',
      label: 'Single Unbroken Laminar Pour',
      instruction: `Pour the remaining ${rem}g in one steady laminar spiral (~6 g/s) straight to ${c2}g total.`,
      startTimeS: 120,
      endTimeS: pourEnd,
      pourWaterG: rem,
      cumulativeWaterG: c2,
      flowRateGps: 6.2,
      agitationCue: 'Steady laminar stream (~6 g/s) just above breakup height',
    });
    push({
      kind: 'drawdown',
      label: 'Leveling Spin & Clean Drawdown',
      instruction: 'Give one gentle horizontal leveling spin and let the fully degassed bed drain crystal clean.',
      startTimeS: pourEnd,
      endTimeS: Math.max(pourEnd + 45, p.totalTimeS),
      pourWaterG: 0,
      cumulativeWaterG: c2,
      agitationCue: 'Single leveling spin for flat bed',
    });
  } else if (p.techniqueId === 'rao_two_pour') {
    // Scott Rao 2-Pour + Horizontal Spin (or Aiden 2-Pulse PID profile)
    const rawB = Math.min(Math.max(p.doseG * 3, p.bloomWaterG), hotTotalG * 0.32);
    const rawRem = Math.max(1, hotTotalG - rawB);
    const { poursG, cumulativeG } = reconcileIntegerPours(
      [rawB, rawRem * 0.56, rawRem * 0.44],
      hotTotalG,
    );
    const [bWater, p1, p2] = poursG as [number, number, number];
    const [c1, c2, c3] = cumulativeG as [number, number, number];
    const t1 = Math.max(45, p.bloomTimeS);
    const t2 = t1 + 35;
    const t3 = t2 + 35;
    push({
      kind: 'bloom',
      label: isAidenAuto ? 'Aiden PID 3x Bloom' : 'Rao Excavating Bloom (3x)',
      instruction: isAidenAuto
        ? `Aiden dispenses ${bWater}g across the showerhead over ${dG(p.doseG)}g grounds and blooms ${t1}s.`
        : `Pour ${bWater}g over ${dG(p.doseG)}g grounds, swirl or gently excavate dry clumps, and let bloom ${t1}s.`,
      startTimeS: 0,
      endTimeS: t1,
      pourWaterG: bWater,
      cumulativeWaterG: c1,
      flowRateGps: r1(bWater / 9),
      agitationCue: isAidenAuto
        ? 'Automated PID showerhead bloom'
        : 'Gentle swirl or spoon excavation so zero dry pockets remain',
    });
    push({
      kind: 'pour',
      label: isAidenAuto ? 'Aiden PID Deep Pulse 1' : 'Rao Main Pour 1 (To ~60%)',
      instruction: isAidenAuto
        ? `Aiden pulses ${p1}g through the PID showerhead to ${c2}g total to build a warm, even slurry.`
        : `Pour ${p1}g in even concentric circles to ${c2}g total to establish a warm, deep slurry.`,
      startTimeS: t1,
      endTimeS: t2,
      pourWaterG: p1,
      cumulativeWaterG: c2,
      flowRateGps: r1(p1 / 18),
    });
    push({
      kind: 'pour',
      label: isAidenAuto ? 'Aiden PID Deep Pulse 2' : 'Rao Main Pour 2 + Spin',
      instruction: isAidenAuto
        ? `Aiden pulses the final ${p2}g via the PID showerhead to ${c3}g total inside the closed chamber.`
        : `Before the bed drains past halfway, pour ${p2}g smoothly to ${c3}g total to lock in heat.`,
      startTimeS: t2,
      endTimeS: t3,
      pourWaterG: p2,
      cumulativeWaterG: c3,
      flowRateGps: r1(p2 / 18),
    });
    push({
      kind: 'drawdown',
      label: isAidenAuto ? 'PID Basket Drawdown & Carafe Swirl' : 'Rao Spin & Table-Flat Drawdown',
      instruction: isAidenAuto
        ? 'Let Aiden finish draining into the thermal carafe, then swirl the carafe gently before serving.'
        : 'Give one gentle horizontal Rao spin so the coffee bed finishes table-flat as it drains.',
      startTimeS: t3,
      endTimeS: Math.max(t3 + 45, p.totalTimeS),
      pourWaterG: 0,
      cumulativeWaterG: c3,
      agitationCue: isAidenAuto
        ? 'Swirl carafe after Aiden finish chime'
        : 'Horizontal Rao spin to wash grounds off filter walls',
    });
  } else if (p.techniqueId === 'osmotic_flow') {
    // Cafec Osmotic Flow: center-dome micro-stream preserving outer fines rim (0g integer drift!)
    const rawB = Math.min(p.doseG * 2.2, hotTotalG * 0.25);
    const rawRem = Math.max(1, hotTotalG - rawB);
    const { poursG, cumulativeG } = reconcileIntegerPours(
      [rawB, rawRem * 0.52, rawRem * 0.48],
      hotTotalG,
    );
    const [bWater, p1, p2] = poursG as [number, number, number];
    const [c1, c2, c3] = cumulativeG as [number, number, number];
    const t1 = 40;
    const t2 = 95;
    const t3 = 150;
    push({
      kind: 'bloom',
      label: 'Osmotic Center-Drop Dome',
      instruction: `Drip ${bWater}g slowly onto the very center of ${dG(p.doseG)}g grounds so a coffee dome swells upward.`,
      startTimeS: 0,
      endTimeS: t1,
      pourWaterG: bWater,
      cumulativeWaterG: c1,
      flowRateGps: r1(bWater / 15),
      agitationCue: 'Ultra-gentle center drops, zero swirling',
    });
    push({
      kind: 'pour',
      label: 'Center-Coin Micro-Stream 1',
      instruction: `Feed ${p1}g in a coin-sized center thread to ${c2}g without washing the outer grounds rim.`,
      startTimeS: t1,
      endTimeS: t2,
      pourWaterG: p1,
      cumulativeWaterG: c2,
      flowRateGps: r1(p1 / 40),
      agitationCue: 'Coin-sized center pour preserving expanding dome wall',
    });
    push({
      kind: 'pour',
      label: 'Center-Dome Sweet Finish',
      instruction: `Continue pouring ${p2}g gently into the center dome to ${c3}g while peripheral fines stay trapped.`,
      startTimeS: t2,
      endTimeS: t3,
      pourWaterG: p2,
      cumulativeWaterG: c3,
      flowRateGps: r1(p2 / 40),
    });
    push({
      kind: 'drawdown',
      label: 'Calm Dome Settle & Lift',
      instruction: 'Lift the dripper cleanly once the center dome settles so bitter tail drops stay behind.',
      startTimeS: t3,
      endTimeS: Math.max(180, p.totalTimeS),
      pourWaterG: 0,
      cumulativeWaterG: c3,
      agitationCue: 'Hands off, zero swirl',
    });
  } else if (p.techniqueId === 'april_50_50') {
    // Patrik Rolf April 50/50 Split: two equal 50% blocks at 0:00 and 0:35, each 30% circle + 70% center
    const { poursG, cumulativeG } = reconcileIntegerPours([0.5, 0.5], hotTotalG);
    const [half1, half2] = poursG as [number, number];
    const [cum1, cum2] = cumulativeG as [number, number];
    const c1 = Math.round(half1 * 0.3);
    const m1 = half1 - c1;
    const c2 = Math.round(half2 * 0.3);
    const m2 = half2 - c2;
    push({
      kind: 'bloom',
      label: '0:00 First 50% (30/70 Circle + Center)',
      instruction: `At 0:00, pour ${c1}g in a brisk outer circle then ${m1}g dead-center to reach ${cum1}g.`,
      startTimeS: 0,
      endTimeS: 35,
      pourWaterG: half1,
      cumulativeWaterG: cum1,
      flowRateGps: r1(half1 / 10),
      agitationCue: '30% fast circle (3s) -> 70% center pour (7s)',
    });
    push({
      kind: 'pour',
      label: '0:35 Second 50% (30/70 Circle + Center)',
      instruction: `At 0:35, pour ${c2}g in a brisk outer circle then ${m2}g dead-center to reach ${cum2}g.`,
      startTimeS: 35,
      endTimeS: 80,
      pourWaterG: half2,
      cumulativeWaterG: cum2,
      flowRateGps: r1(half2 / 10),
      agitationCue: '30% fast circle (3s) -> 70% center pour (7s)',
    });
    push({
      kind: 'drawdown',
      label: 'Nordic Flat-Bed Drawdown',
      instruction: 'Hands off the flat-bottom brewer and let the two-block brew drain sweet and tea-clean.',
      startTimeS: 80,
      endTimeS: Math.max(165, p.totalTimeS),
      pourWaterG: 0,
      cumulativeWaterG: cum2,
    });
  } else if (p.techniqueId === 'gagne_zero_bypass') {
    // Jonathan Gagné Steeped-Valve Zero-Bypass (Pulsar / Switch / Clever / AeroPress / Hoop)
    const rawB = Math.min(Math.max(p.doseG * 3, p.bloomWaterG), hotTotalG * 0.32);
    const rawRem = Math.max(1, hotTotalG - rawB);
    const { poursG, cumulativeG } = reconcileIntegerPours(
      [rawB, rawRem * 0.52, rawRem * 0.48],
      hotTotalG,
    );
    const [bWater, p1, p2] = poursG as [number, number, number];
    const [c1, c2, c3] = cumulativeG as [number, number, number];
    push({
      kind: 'bloom',
      label: '60s Closed-Valve Steeped Bloom',
      instruction: `With valve closed, pour ${bWater}g gently over ${dG(p.doseG)}g grounds and steep 60s for full saturation.`,
      startTimeS: 0,
      endTimeS: 60,
      pourWaterG: bWater,
      cumulativeWaterG: c1,
      valveState: 'closed',
      agitationCue: 'Gentle pocket-free wet with valve closed 60s',
    });
    push({
      kind: 'pour',
      label: 'Open Valve & Shallow Dispersion 1',
      instruction: `Open the valve partway and add ${p1}g gently to ${c2}g, holding ~1 cm shallow head.`,
      startTimeS: 60,
      endTimeS: 120,
      pourWaterG: p1,
      cumulativeWaterG: c2,
      valveState: 'open',
      flowRateGps: r1(p1 / 25),
    });
    push({
      kind: 'pour',
      label: 'Zero-Bypass Piston Pulse 2',
      instruction: `Add the final ${p2}g calmly to ${c3}g so zero-bypass water moves like a level piston.`,
      startTimeS: 120,
      endTimeS: 175,
      pourWaterG: p2,
      cumulativeWaterG: c3,
      valveState: 'open',
      flowRateGps: r1(p2 / 25),
    });
    push({
      kind: 'drawdown',
      label: 'Uniform Zero-Bypass Drawdown',
      instruction: 'Let the flat zero-bypass bed finish draining evenly into your server with zero swirling needed.',
      startTimeS: 175,
      endTimeS: Math.max(230, p.totalTimeS),
      pourWaterG: 0,
      cumulativeWaterG: c3,
      valveState: 'open',
    });
  } else if (p.techniqueId === 'aeropress_inverted') {
    const steepEnd = Math.max(115, p.totalTimeS - 40);
    push({
      kind: 'pour',
      label: 'Inverted Chamber Fill & Stir',
      instruction: `With plunger inverted securely, pour ${hotTotalG}g water over ${dG(p.doseG)}g grounds and stir gently 5 times.`,
      startTimeS: 0,
      endTimeS: 24,
      pourWaterG: hotTotalG,
      cumulativeWaterG: hotTotalG,
      agitationCue: '5 calm back-and-forth paddle strokes',
    });
    push({
      kind: 'steep',
      label: 'Zero-Drip Full Immersion Steep',
      instruction: 'Steep undisturbed in full zero-drip immersion so sweet sugars dissolve evenly across every particle.',
      startTimeS: 24,
      endTimeS: steepEnd,
      pourWaterG: 0,
      cumulativeWaterG: hotTotalG,
    });
    push({
      kind: 'agitate',
      label: 'Cap Filter & Confident Flip',
      instruction: 'Lock on your rinsed filter cap, hold both chamber and plunger firmly, and flip onto your mug.',
      startTimeS: steepEnd,
      endTimeS: steepEnd + 10,
      pourWaterG: 0,
      cumulativeWaterG: hotTotalG,
    });
    push({
      kind: 'press',
      label: 'Settled 30-Second Press',
      instruction: 'Wait 5s for grounds to settle, then press smoothly for 30s and stop at the soft hiss.',
      startTimeS: steepEnd + 10,
      endTimeS: Math.max(steepEnd + 40, p.totalTimeS),
      pourWaterG: 0,
      cumulativeWaterG: hotTotalG,
    });
  } else if (p.techniqueId === 'aeropress_prismo') {
    push({
      kind: 'pour',
      label: 'Hot Concentrate Fill Above Valve',
      instruction: `Pour ${hotTotalG}g hot water over ${dG(p.doseG)}g fine grounds above your Prismo flow-control valve.`,
      startTimeS: 0,
      endTimeS: 8,
      pourWaterG: hotTotalG,
      cumulativeWaterG: hotTotalG,
      valveState: 'closed',
    });
    push({
      kind: 'agitate',
      label: 'Brisk 20s Stir & Covered Steep',
      instruction: 'Stir briskly for 20s to dissolve rich solids, then steep covered until 1:00 on the clock.',
      startTimeS: 8,
      endTimeS: 60,
      pourWaterG: 0,
      cumulativeWaterG: hotTotalG,
      agitationCue: '20s energetic stir to unlock espresso-style sweetness',
      valveState: 'closed',
    });
    push({
      kind: 'press',
      label: 'Firm Valve Press for Crema Shot',
      instruction: 'Press firmly straight down through the valve into your cup for a velvety crema-topped shot.',
      startTimeS: 60,
      endTimeS: Math.max(85, p.totalTimeS),
      pourWaterG: 0,
      cumulativeWaterG: hotTotalG,
      valveState: 'open',
    });
  } else if (p.techniqueId === 'espresso_turbo') {
    // Cameron & Hendon (2020, Matter) 6-Bar Turbo Shot (15-17s pull, <=19s total timeline, lever-aware for Flair 58!)
    const pullDur = Math.max(14, Math.min(17, p.totalTimeS));
    const isFlair = p.methodId === 'flair_58';
    const rawPre = Math.min(4, Math.max(1, yieldTotalG * 0.12));
    const { poursG, cumulativeG } = reconcileIntegerPours(
      [rawPre, Math.max(1, yieldTotalG - rawPre)],
      yieldTotalG,
    );
    const [preG, pullG] = poursG as [number, number];
    const [c1, c2] = cumulativeG as [number, number];
    push({
      kind: 'prep',
      label: isFlair ? 'Load 58mm Basket & Fill Cylinder' : 'WDT & Light Level Tamp',
      instruction: isFlair
        ? `WDT and tamp ${dG(p.doseG)}g turbo grounds level, lock 58mm portafilter, and fill the heated cylinder.`
        : `Dose ${dG(p.doseG)}g coarser turbo grounds, declump thoroughly with WDT, and tamp light and level.`,
      startTimeS: 0,
      endTimeS: 2,
      pourWaterG: 0,
      cumulativeWaterG: 0,
    });
    push({
      kind: 'bloom',
      label: isFlair ? '2-Bar Lever Pre-Infusion' : 'Fast 6-Bar Puck Saturation',
      instruction: isFlair
        ? `Ease the walnut lever to ~2 bar until ${preG}g of golden drops coat the bottomless basket.`
        : `Engage flow smoothly toward 6 bar until ${preG}g of golden drops coat the basket floor.`,
      startTimeS: 2,
      endTimeS: 5,
      pourWaterG: preG,
      cumulativeWaterG: c1,
    });
    push({
      kind: 'press',
      label: isFlair
        ? `6-Bar Lever Turbo Pull to ${c2}g`
        : `6-Bar Turbo Pull to ${c2}g`,
      instruction: isFlair
        ? `Pull the walnut lever smoothly at ~6 bar for ${pullDur}s, adding ${pullG}g to finish at ${c2}g out.`
        : `Hold ~6 bar for a fast ${pullDur}s turbo pull, pulling ${pullG}g more to cut right at ${c2}g yield.`,
      startTimeS: 5,
      endTimeS: 2 + pullDur,
      pourWaterG: pullG,
      cumulativeWaterG: c2,
      flowRateGps: r1(c2 / Math.max(10, pullDur - 3)),
    });
  } else if (p.techniqueId === 'espresso_blooming') {
    // Scott Rao 30-Second Blooming Lever / Profiled Espresso (authentic walnut-lever wording on Flair 58!)
    const pullEnd = Math.max(52, p.totalTimeS);
    const isFlair = p.methodId === 'flair_58';
    const rawPre = Math.min(3, Math.max(1, yieldTotalG * 0.1));
    const { poursG, cumulativeG } = reconcileIntegerPours(
      [rawPre, Math.max(1, yieldTotalG - rawPre)],
      yieldTotalG,
    );
    const [preG, pullG] = poursG as [number, number];
    const [c1, c2] = cumulativeG as [number, number];
    push({
      kind: 'prep',
      label: isFlair ? 'Lock 58mm Basket & Fill Cylinder' : 'WDT, Tamp & Warm Puck Screen',
      instruction: isFlair
        ? `WDT and tamp ${dG(p.doseG)}g light-roast grounds, seat puck screen, and fill the heated 58mm cylinder.`
        : `Dose ${dG(p.doseG)}g fine light-roast grounds, WDT evenly, tamp level, and seat your puck screen.`,
      startTimeS: 0,
      endTimeS: 5,
      pourWaterG: 0,
      cumulativeWaterG: 0,
    });
    push({
      kind: 'pour',
      label: isFlair ? '2-Bar Lever Pre-Infusion' : '2-Bar Pre-Wetting Fill',
      instruction: isFlair
        ? `Press the walnut lever gently at ~2 bar until ${preG}g of dark drops appear across the basket.`
        : `Fill gently at ~2 bar until ${preG}g of first dark drops saturate the entire puck evenly.`,
      startTimeS: 5,
      endTimeS: 12,
      pourWaterG: preG,
      cumulativeWaterG: c1,
    });
    push({
      kind: 'bloom',
      label: '30-Second Zero-Flow Puck Bloom',
      instruction: isFlair
        ? 'Hold the walnut lever at zero flow for 30s while cylinder heat unlocks dense light-roast sugars.'
        : 'Hold zero flow for a full 30-second bloom pause while hot water unlocks dense sugars.',
      startTimeS: 12,
      endTimeS: 42,
      pourWaterG: 0,
      cumulativeWaterG: c1,
    });
    push({
      kind: 'press',
      label: isFlair
        ? `8-to-4 Bar Declining Lever Pull (${c2}g)`
        : `8-to-4 Bar Declining Pull (${c2}g)`,
      instruction: isFlair
        ? `Pull the walnut lever to ~8 bar then taper to 4 bar, extracting ${pullG}g more to ${c2}g out.`
        : `Ramp smoothly to ~8 bar then taper toward 4 bar, pulling ${pullG}g more to stop at ${c2}g out.`,
      startTimeS: 42,
      endTimeS: pullEnd,
      pourWaterG: pullG,
      cumulativeWaterG: c2,
      flowRateGps: r1(c2 / Math.max(10, pullEnd - 42)),
    });
  } else {

  // Method-specific authentic step schedules for ALL 25 brewers (distinct dripper geometry, bypass & thermal physics!)
  const isPorousOrFermented =
    p.roastLevel === 'dark' ||
    p.roastLevel === 'medium_dark' ||
    p.decaf ||
    p.process === 'natural' ||
    p.process === 'anaerobic' ||
    p.process === 'carbonic' ||
    p.process === 'co_ferment' ||
    p.process === 'thermal_shock' ||
    p.process === 'wet_hulled';
  const isDenseLight =
    (p.roastLevel === 'light' || p.roastLevel === 'medium_light') &&
    !isPorousOrFermented;

  switch (p.methodId) {
    // 1. HARIO V60 — 60° spiral-ribbed cone (~25–35% side-wall bypass); adapts pour structure by batch thermal mass!
    case 'v60': {
      const rawB = Math.min(p.bloomWaterG, hotTotalG * 0.35);
      const rawRem = Math.max(1, hotTotalG - rawB);
      const t1 = p.bloomTimeS;

      if (hotTotalG <= 220) {
        const { poursG, cumulativeG } = reconcileIntegerPours([rawB, rawRem], hotTotalG);
        const [bWater, rem] = poursG as [number, number];
        const [c1, c2] = cumulativeG as [number, number];
        const t2 = Math.max(t1 + 35, Math.round(t1 + (p.totalTimeS - t1) * 0.58));

        push({
          kind: 'bloom',
          label: 'V60 Spiral Bloom',
          instruction: isFlashIced
            ? `Pour ${bWater}g low (~2 cm) over ${dG(p.doseG)}g grounds in your pre-rinsed cone and let CO₂ degas.`
            : `Pour ${bWater}g low (~2 cm) over ${dG(p.doseG)}g grounds in your rinsed cone until wet, then let CO₂ degas.`,
          startTimeS: 0,
          endTimeS: t1,
          pourWaterG: bWater,
          cumulativeWaterG: c1,
          flowRateGps: r1(bWater / 10),
          agitationCue:
            p.agitationLevel === 'gentle'
              ? 'Gentle low-height wet, skip vigorous swirling'
              : p.agitationLevel === 'active'
                ? 'Brisk 4s bloom swirl to saturate dense cone core'
                : 'Swirl gently 2s to level bloom bed',
        });
        push({
          kind: 'pour',
          label: 'Single Continuous Main Pour',
          instruction: `Keep spout low (~2–3 cm) and pour ${rem}g in one steady spiral to ${c2}g to hold single-cup heat.`,
          startTimeS: t1,
          endTimeS: t2,
          pourWaterG: rem,
          cumulativeWaterG: c2,
          flowRateGps: r1(rem / Math.max(20, t2 - t1)),
          agitationCue:
            p.agitationLevel === 'gentle'
              ? 'Low laminar center stream (~4 g/s) to minimize fines migration'
              : p.agitationLevel === 'active'
                ? 'Steady concentric spiral (~6 g/s) keeping single-cup slurry hot'
                : 'Calm center-out spiral (~5 g/s), avoid pouring on paper ribs',
        });
        push({
          kind: 'drawdown',
          label: 'Final Cone Drawdown',
          instruction:
            p.agitationLevel === 'gentle'
              ? 'Hands off the cone and let the slurry drain calmly without swirling so fines stay off the tip.'
              : p.agitationLevel === 'active'
                ? 'Give one confident horizontal Rao spin to flatten the cone walls and let it draw down evenly.'
                : 'Give one gentle horizontal spin to flatten the bed, then let the cone finish draining.',
          startTimeS: t2,
          endTimeS: Math.max(t2 + 25, p.totalTimeS),
          pourWaterG: 0,
          cumulativeWaterG: c2,
          agitationCue:
            p.agitationLevel === 'gentle'
              ? 'No swirl, natural drawdown'
              : p.agitationLevel === 'active'
                ? 'Confident horizontal Rao spin'
                : 'One light settling spin',
        });
      } else if (hotTotalG >= 400) {
        const { poursG, cumulativeG } = reconcileIntegerPours(
          [rawB, rawRem * 0.36, rawRem * 0.34, rawRem * 0.3],
          hotTotalG,
        );
        const [bWater, p1, p2, p3] = poursG as [number, number, number, number];
        const [c1, c2, c3, c4] = cumulativeG as [number, number, number, number];
        const span = Math.max(90, p.totalTimeS - t1);
        const t2 = t1 + Math.round(span * 0.24);
        const t3 = t1 + Math.round(span * 0.48);
        const t4 = t1 + Math.round(span * 0.72);

        push({
          kind: 'bloom',
          label: 'V60 Spiral Bloom',
          instruction: isFlashIced
            ? `Pour ${bWater}g low (~2 cm) over ${dG(p.doseG)}g grounds in your pre-rinsed cone and let CO₂ degas.`
            : `Pour ${bWater}g low (~2 cm) over ${dG(p.doseG)}g grounds in your rinsed cone until wet, then let CO₂ degas.`,
          startTimeS: 0,
          endTimeS: t1,
          pourWaterG: bWater,
          cumulativeWaterG: c1,
          flowRateGps: r1(bWater / 10),
          agitationCue:
            p.agitationLevel === 'gentle'
              ? 'Gentle low-height wet, skip vigorous swirling'
              : p.agitationLevel === 'active'
                ? 'Brisk 4s bloom swirl to saturate dense cone core'
                : 'Swirl gently 2s to level bloom bed',
        });
        push({
          kind: 'pour',
          label: 'Carafe Pour 1 (Establish Slurry)',
          instruction: `Pour ${p1}g in calm center circles to ${c2}g, staying off the ribbed cone walls.`,
          startTimeS: t1,
          endTimeS: t2,
          pourWaterG: p1,
          cumulativeWaterG: c2,
          flowRateGps: r1(p1 / Math.max(15, t2 - t1)),
          agitationCue: 'Low spout height (~5–6 g/s), center-focused spiral',
        });
        push({
          kind: 'pour',
          label: 'Carafe Pour 2 (Maintain Head)',
          instruction: `Once slurry drops ~1.5 cm, pour ${p2}g smoothly to ${c3}g to hold slurry heat.`,
          startTimeS: t2,
          endTimeS: t3,
          pourWaterG: p2,
          cumulativeWaterG: c3,
          flowRateGps: r1(p2 / Math.max(15, t3 - t2)),
          agitationCue:
            p.agitationLevel === 'gentle'
              ? 'Calm center stream, avoid stirring settled fines'
              : 'Steady center-out spiral (~5 g/s)',
        });
        push({
          kind: 'pour',
          label: 'Carafe Final Pour',
          instruction: `Pour the final ${p3}g in a low spiral to ${c4}g to wash stray grounds off the walls.`,
          startTimeS: t3,
          endTimeS: t4,
          pourWaterG: p3,
          cumulativeWaterG: c4,
          flowRateGps: r1(p3 / Math.max(15, t4 - t3)),
          agitationCue: 'Low center spiral (~4–5 g/s)',
        });
        push({
          kind: 'drawdown',
          label: 'Final Cone Drawdown',
          instruction:
            p.agitationLevel === 'gentle'
              ? 'Hands off the cone and let the deep carafe bed drain cleanly without swirling.'
              : 'Give one gentle horizontal Rao spin to level the deep bed and let drawdown finish.',
          startTimeS: t4,
          endTimeS: Math.max(t4 + 30, p.totalTimeS),
          pourWaterG: 0,
          cumulativeWaterG: c4,
          agitationCue:
            p.agitationLevel === 'gentle'
              ? 'No swirl, natural drain'
              : 'Gentle horizontal spin to flatten bed',
        });
      } else {
        const { poursG, cumulativeG } = reconcileIntegerPours(
          [rawB, rawRem * 0.55, rawRem * 0.45],
          hotTotalG,
        );
        const [bWater, midPour, finalPour] = poursG as [number, number, number];
        const [c1, c2, c3] = cumulativeG as [number, number, number];
        const t2 = t1 + Math.round((p.totalTimeS - t1) * 0.35);
        const t3 = t1 + Math.round((p.totalTimeS - t1) * 0.68);

        push({
          kind: 'bloom',
          label: 'V60 Spiral Bloom',
          instruction: isFlashIced
            ? `Pour ${bWater}g low (~2 cm) over ${dG(p.doseG)}g grounds in your pre-rinsed cone and let CO₂ degas.`
            : `Pour ${bWater}g low (~2 cm) over ${dG(p.doseG)}g grounds in your rinsed cone until wet, then let CO₂ degas.`,
          startTimeS: 0,
          endTimeS: t1,
          pourWaterG: bWater,
          cumulativeWaterG: c1,
          flowRateGps: r1(bWater / 10),
          agitationCue:
            p.agitationLevel === 'gentle'
              ? 'Gentle low-height wet, skip vigorous swirling'
              : p.agitationLevel === 'active'
                ? 'Brisk 4s bloom swirl to saturate dense cone core'
                : 'Swirl gently 2s to level bloom bed',
        });
        push({
          kind: 'pour',
          label: 'First Main Pour (Low Height)',
          instruction: `Keep spout ~2–3 cm low and pour ${midPour}g in a calm spiral to ${c2}g, staying off paper ribs.`,
          startTimeS: t1,
          endTimeS: t2,
          pourWaterG: midPour,
          cumulativeWaterG: c2,
          flowRateGps: r1(midPour / Math.max(15, t2 - t1)),
          agitationCue:
            p.agitationLevel === 'gentle'
              ? 'Low laminar stream (~4 g/s) to minimize fines migration'
              : p.agitationLevel === 'active'
                ? 'Higher-energy concentric spiral (~6–7 g/s) to suspend dense grounds'
                : 'Low-drop circular spiral (~5 g/s)',
        });
        push({
          kind: 'pour',
          label: 'Second Main Pour',
          instruction: `Once slurry drops halfway, pour the final ${finalPour}g smoothly in center circles to ${c3}g total.`,
          startTimeS: t2,
          endTimeS: t3,
          pourWaterG: finalPour,
          cumulativeWaterG: c3,
          flowRateGps: r1(finalPour / Math.max(15, t3 - t2)),
          agitationCue:
            p.agitationLevel === 'gentle'
              ? 'Calm center pour, avoid disturbing filter walls'
              : p.agitationLevel === 'active'
                ? 'Brisk center-out spiral to wash high-and-dry grounds into bed'
                : 'Low center-out spiral to wash stray grounds gently',
        });
        push({
          kind: 'drawdown',
          label: 'Final Cone Drawdown',
          instruction:
            p.agitationLevel === 'gentle'
              ? 'Hands off the cone now and let the bed drain calmly for clean, non-astringent clarity.'
              : p.agitationLevel === 'active'
                ? 'Give a confident horizontal Rao spin to knock grounds off the wall for a flat bed.'
                : 'Give one gentle horizontal spin to flatten the bed, then let it draw down cleanly.',
          startTimeS: t3,
          endTimeS: Math.max(t3 + 25, p.totalTimeS),
          pourWaterG: 0,
          cumulativeWaterG: c3,
          agitationCue:
            p.agitationLevel === 'gentle'
              ? 'No swirl, let drain naturally'
              : p.agitationLevel === 'active'
                ? 'Confident Rao spin to flatten bed'
                : 'Swirl once to flatten the bed',
        });
      }
      break;
    }

    // 2. KALITA FAMILY — All 8 Wave 155/185 models + Kalita 102 3-Hole Trapezoid Wedge (`BT-165`)
    case 'kalita': {
      const kv = p.kalitaVariant ? getKalitaVariantSpec(p.kalitaVariant) : null;
      const isTrapezoid102 = kv?.id === 'kalita_102_trapezoid';
      const isCompact155 = kv?.sizeClass === '155';
      const isTsubame = kv?.drainGeometry === 'tsubame_raised_3hole';
      const isCeramic = kv?.brewerMaterial === 'ceramic' && !isTrapezoid102;
      const isGlass = kv?.brewerMaterial === 'glass';
      const has155OverflowRisk =
        kv?.overflowWarningAboveDoseG !== null &&
        kv?.overflowWarningAboveDoseG !== undefined &&
        p.doseG > kv.overflowWarningAboveDoseG;
      const has185ShallowBed =
        kv?.shallowBedWarningBelowDoseG !== null &&
        kv?.shallowBedWarningBelowDoseG !== undefined &&
        p.doseG < kv.shallowBedWarningBelowDoseG;

      const rawB = Math.min(p.bloomWaterG, hotTotalG * 0.3);
      const rawRem = Math.max(1, hotTotalG - rawB);
      const pulseCount =
        has155OverflowRisk || hotTotalG >= 400 ? 4 : 3;
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawB, ...Array.from({ length: pulseCount }, () => rawRem / pulseCount)],
        hotTotalG,
      );
      const bWater = poursG[0]!;
      const t1 = p.bloomTimeS;
      const activeSpan = Math.max(75, Math.round((p.totalTimeS - t1) * 0.72));
      const pulseDur = Math.max(20, Math.round(activeSpan / pulseCount));

      if (isTrapezoid102) {
        push({
          kind: 'bloom',
          label: '#102 Trapezoid Wedge Bloom',
          instruction: isFlashIced
            ? `Pour ${bWater}g along the center ridge of your folded #102 trapezoid wedge paper over ${dG(p.doseG)}g grounds to bloom.`
            : `Pour ${bWater}g in a gentle oval along the V-wedge center of your folded #102 trapezoid paper over ${dG(p.doseG)}g grounds.`,
          startTimeS: 0,
          endTimeS: t1,
          pourWaterG: bWater,
          cumulativeWaterG: cumulativeG[0]!,
          flowRateGps: r1(bWater / 10),
          agitationCue:
            'Oval center-to-ridge wet inside folded #102 wedge paper',
        });

        let t = t1;
        for (let k = 1; k <= pulseCount; k++) {
          const amt = poursG[k]!;
          const cum = cumulativeG[k]!;
          push({
            kind: 'pour',
            label: `#102 Wedge Oval Pour ${k}/${pulseCount}`,
            instruction:
              k === pulseCount
                ? `Pour final ${amt}g in calm oval strokes along the V-wedge to ${cum}g, keeping slurry 1.5 cm below the #102 rim.`
                : `Pour ${amt}g from center outward in oval strokes along the #102 trapezoid wedge to ${cum}g before the next pulse.`,
            startTimeS: t,
            endTimeS: t + pulseDur,
            pourWaterG: amt,
            cumulativeWaterG: cum,
            flowRateGps: r1(amt / Math.max(10, Math.round(pulseDur * 0.55))),
            agitationCue:
              'Calm oval strokes along #102 trapezoid V-wedge (~4 g/s)',
          });
          t += pulseDur;
        }

        push({
          kind: 'drawdown',
          label: '3-Hole Trapezoid Wedge Drawdown',
          instruction:
            'Hands off the Kalita 102 and let the sloped V-wedge drain smoothly through its 3 bottom holes for classic rounded body.',
          startTimeS: t,
          endTimeS: Math.max(t + 25, p.totalTimeS),
          pourWaterG: 0,
          cumulativeWaterG: hotTotalG,
          agitationCue: 'Natural 3-hole trapezoid wedge settle',
        });
        break;
      }

      const bloomLabel = isTsubame
        ? `Tsubame #${kv!.sizeClass} Raised-Floor Bloom`
        : isCeramic
          ? `Hasami #${kv!.sizeClass} Porcelain Bloom`
          : isGlass
            ? 'Wave #185 Glass Rib Bloom'
            : isCompact155
              ? 'Wave #155 Compact Flat-Bed Bloom'
              : kv
                ? 'Wave #185 Stamped Anti-Sag Bloom'
                : 'Wave Flat-Bed Bloom';

      const paperRef = isCompact155 ? '#155 compact wave filter' : kv ? '#185 wave filter' : 'wave filter';
      push({
        kind: 'bloom',
        label: bloomLabel,
        instruction: isFlashIced
          ? `Pour ${bWater}g in tight center circles over ${dG(p.doseG)}g grounds in your pre-rinsed ${paperRef} to bloom.`
          : `Pour ${bWater}g in ${isCompact155 || has185ShallowBed ? 'coin-sized' : 'nickel-sized'} center circles over ${dG(p.doseG)}g grounds in your ${paperRef} without flattening pleats.`,
        startTimeS: 0,
        endTimeS: t1,
        pourWaterG: bWater,
        cumulativeWaterG: cumulativeG[0]!,
        flowRateGps: r1(bWater / 10),
        agitationCue:
          kv?.proneToPaperSag || p.agitationLevel === 'gentle'
            ? 'Low inner-circle pour so wet wave paper never seals the 3 drain holes'
            : isTsubame
              ? 'Even spiral wet over embossed Tsubame drain ridges'
              : 'Gentle nickel-sized spiral + light tap to level flat bed',
      });

      let t = t1;
      for (let k = 1; k <= pulseCount; k++) {
        const amt = poursG[k]!;
        const cum = cumulativeG[k]!;
        const batchGuardNote = has155OverflowRisk
          ? ' Keep slurry low below the compact #155 rim so foam never overflows.'
          : has185ShallowBed
            ? ' Stay tight in the center of the wide #185 floor to keep the shallow bed even.'
            : '';
        push({
          kind: 'pour',
          label: isTsubame
            ? `Tsubame Brisk Pulse ${k}/${pulseCount}`
            : isCompact155
              ? `#155 Solo Pulse ${k}/${pulseCount}`
              : `Shallow Pulse ${k}/${pulseCount}`,
          instruction:
            k === pulseCount
              ? `Pour final ${amt}g in center circles to ${cum}g, keeping water shallow (~1–1.5 cm) so 3 bottom holes flow free.${batchGuardNote}`
              : `Pour ${amt}g in calm center circles to ${cum}g, keeping slurry shallow (~1.5 cm) before the next pulse.${batchGuardNote}`,
          startTimeS: t,
          endTimeS: t + pulseDur,
          pourWaterG: amt,
          cumulativeWaterG: cum,
          flowRateGps: r1(amt / Math.max(10, Math.round(pulseDur * 0.55))),
          agitationCue:
            kv?.proneToPaperSag || p.agitationLevel === 'gentle'
              ? 'Low-height center pour (~4 g/s), avoid compressing wet paper over 3 holes'
              : isTsubame
                ? 'Steady concentric circles (~5 g/s); embossed Tsubame floor vents freely'
                : p.agitationLevel === 'active'
                  ? 'Steady shallow spiral (~5 g/s) maintaining flat-bed thermal stability'
                  : 'Nickel-sized center circles (~4–5 g/s), never flood wave rim',
        });
        t += pulseDur;
      }

      push({
        kind: 'drawdown',
        label: isTsubame
          ? 'Tsubame Unclogged Drawdown'
          : isCeramic
            ? 'Hasami Porcelain Flat Drawdown'
            : 'Flat-Bed Level Drawdown',
        instruction:
          kv?.proneToPaperSag || p.agitationLevel === 'gentle'
            ? 'Skip swirling so fines and wet paper never seal the 3 stamped exit holes, and let the flat bed drain smooth.'
            : isTsubame
              ? 'Let the embossed Tsubame drain ridges finish pulling the flat bed dry ~18s faster with crisp sweetness.'
              : 'Give a tiny wiggle only if grounds cling to pleats, then let the 3-hole base drain flat.',
        startTimeS: t,
        endTimeS: Math.max(t + 25, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
        agitationCue:
          kv?.proneToPaperSag || p.agitationLevel === 'gentle'
            ? 'No swirl, prevents 3-hole stalling'
            : 'Minimal gentle settle to protect flat-bed permeability',
      });
      break;
    }

    // 3. CHEMEX — Smooth ribless 60° glass cone + thick 3-ply bonded paper + single spout air-channel (3.5–5 g/s intermittent pours!)
    case 'chemex': {
      const rawB = Math.min(p.bloomWaterG, hotTotalG * 0.28);
      const rawRem = Math.max(1, hotTotalG - rawB);
      const pulseCount = hotTotalG >= 520 ? 3 : 2;
      const pulseShares = pulseCount === 2 ? [0.55, 0.45] : [0.38, 0.34, 0.28];
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawB, ...pulseShares.map((sh) => rawRem * sh)],
        hotTotalG,
      );
      const bWater = poursG[0]!;
      const t1 = p.bloomTimeS;
      const activeSpan = Math.max(85, Math.round((p.totalTimeS - t1) * 0.68));
      const pulseDur = Math.max(25, Math.round(activeSpan / pulseCount));

      push({
        kind: 'bloom',
        label: 'Chemex 3-Ply Bloom',
        instruction: isFlashIced
          ? `Keep the 3-ply fold open over the front spout air vent, then pour ${bWater}g to wet all ${dG(p.doseG)}g grounds.`
          : `Keep the 3-ply fold over the front spout air vent to stop vapor-lock, then pour ${bWater}g over ${dG(p.doseG)}g grounds.`,
        startTimeS: 0,
        endTimeS: t1,
        pourWaterG: bWater,
        cumulativeWaterG: cumulativeG[0]!,
        flowRateGps: r1(bWater / 10),
        agitationCue:
          p.agitationLevel === 'gentle'
            ? 'Gentle circular wet, verify spout air channel stays open'
            : 'Even wet + gentle paddle fold to clear dry pockets',
      });

      let t = t1;
      for (let k = 1; k <= pulseCount; k++) {
        const amt = poursG[k]!;
        const cum = cumulativeG[k]!;
        push({
          kind: 'pour',
          label: `Chemex Steady Pour ${k}/${pulseCount}`,
          instruction:
            k === pulseCount
              ? `Top up with the final ${amt}g at 3.5–5 g/s to ${cum}g, staying ~1.5 cm below the glass rim.`
              : `Pour ${amt}g at a calm 3.5–5 g/s spiral to ${cum}g and let the bed recede slightly.`,
          startTimeS: t,
          endTimeS: t + pulseDur,
          pourWaterG: amt,
          cumulativeWaterG: cum,
          flowRateGps: r1(amt / Math.max(18, Math.round(pulseDur * 0.72))),
          agitationCue:
            p.agitationLevel === 'gentle'
              ? 'Calm 3.5–4 g/s center spiral, keep paper off air vent'
              : 'Steady 4–5 g/s concentric spiral, 1.5 cm below rim',
        });
        t += pulseDur;
      }

      push({
        kind: 'drawdown',
        label: '3-Ply Bonded Drawdown',
        instruction:
          'Keep the spout air vent clear as the 3-ply filter finishes draining, then lift filter and swirl carafe.',
        startTimeS: t,
        endTimeS: Math.max(t + 35, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
        agitationCue:
          p.agitationLevel === 'active'
            ? 'One gentle swirl before final drain'
            : 'Hands off, let thick 3-ply paper trap fines & oils',
      });
      break;
    }

    // 4. HARIO SWITCH — Sequential hybrid percolation + closed steep (Kasuya Devil thermal-decline on porous/fermented lots!)
    case 'switch': {
      const rawB = Math.min(p.bloomWaterG, hotTotalG * 0.35);
      const rawOpenTarget = Math.max(rawB + 1, hotTotalG * 0.45);
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawB, Math.max(1, rawOpenTarget - rawB), Math.max(1, hotTotalG - rawOpenTarget)],
        hotTotalG,
      );
      const [bWater, openAddG, steepPour] = poursG as [number, number, number];
      const [c1, openCumG, c3] = cumulativeG as [number, number, number];
      const t1 = p.bloomTimeS;
      const openDur = isDenseLight ? 40 : 35;
      const steepDur = isDenseLight ? 90 : isPorousOrFermented ? 55 : 70;
      const t2 = t1 + openDur;
      const t3 = t2 + steepDur;
      const kasuyaCoolF = Math.max(162, Math.round(p.tempF - 20));

      push({
        kind: 'bloom',
        label: 'Open-Valve Bloom',
        instruction: `With switch lever DOWN (open), pour ${bWater}g in a low circle over ${dG(p.doseG)}g grounds to bloom.`,
        startTimeS: 0,
        endTimeS: t1,
        pourWaterG: bWater,
        cumulativeWaterG: c1,
        valveState: 'open',
        agitationCue: 'Gentle circular wet with valve open',
      });
      push({
        kind: 'pour',
        label: 'Open-Valve Percolation',
        instruction: `Keep switch OPEN and pour ${openAddG}g calmly to ${openCumG}g at ${Math.round(p.tempF)}°F for bright aromatics.`,
        startTimeS: t1,
        endTimeS: t2,
        pourWaterG: openAddG,
        cumulativeWaterG: openCumG,
        valveState: 'open',
        agitationCue: 'Steady low-height center spiral',
      });
      push({
        kind: 'steep',
        label: isPorousOrFermented
          ? `Close Switch & Thermal-Decline Steep (${steepDur}s)`
          : `Close Switch & Immersion Steep (${steepDur}s)`,
        instruction: isPorousOrFermented
          ? `Flip switch UP (closed), cool kettle ~20°F (Kasuya ~${kasuyaCoolF}°F), pour ${steepPour}g to ${c3}g, and steep closed ${steepDur}s.`
          : `Flip switch UP (closed), pour the remaining ${steepPour}g gently to ${c3}g to submerge the crust, and steep closed ${steepDur}s.`,
        startTimeS: t2,
        endTimeS: t3,
        pourWaterG: steepPour,
        cumulativeWaterG: c3,
        valveState: 'closed',
        agitationCue:
          p.agitationLevel === 'gentle'
            ? 'Closed-valve calm rest, submerge crust gently with water stream'
            : 'Closed-valve full immersion rest so sweetness extracts evenly',
      });
      push({
        kind: 'drawdown',
        label: 'Click Switch & Drain',
        instruction:
          p.agitationLevel === 'gentle'
            ? 'Click switch DOWN (open) and let the brew drain calmly without swirling.'
            : 'Click switch DOWN (open), swirl once gently to level the bed, and let it drain.',
        startTimeS: t3,
        endTimeS: Math.max(t3 + 45, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: c3,
        valveState: 'open',
      });
      break;
    }

    // 5. CLEVER DRIPPER — James Hoffmann Water-First anti-fines immersion with roast-calibrated steep duration!
    case 'clever': {
      const targetSteepDur = isDenseLight ? 135 : isPorousOrFermented ? 90 : 115;
      const steepEnd = Math.max(95, Math.min(20 + targetSteepDur, Math.max(95, p.totalTimeS - 70)));
      push({
        kind: 'pour',
        label: 'Water-First Fill & Dose',
        instruction: `Pour all ${hotTotalG}g hot water into rinsed Clever FIRST, then stir in ${dG(p.doseG)}g grounds on top to stop stalling.`,
        startTimeS: 0,
        endTimeS: 20,
        pourWaterG: hotTotalG,
        cumulativeWaterG: hotTotalG,
        valveState: 'closed',
        agitationCue:
          p.agitationLevel === 'gentle'
            ? '2 calm folds just to submerge floating grounds'
            : 'Gentle paddle submerge (3–4 strokes) to wet every clump',
      });
      push({
        kind: 'steep',
        label: `Full Immersion Steep (${Math.round(steepEnd - 20)}s)`,
        instruction: 'Cover lid to hold slurry heat and let the coffee steep undisturbed.',
        startTimeS: 20,
        endTimeS: steepEnd,
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
        valveState: 'closed',
      });
      push({
        kind: 'agitate',
        label: 'Break Crust & Settle Fines',
        instruction: 'Gently stir the top crust so grounds sink, then wait 25s for fines to settle.',
        startTimeS: steepEnd,
        endTimeS: steepEnd + 25,
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
        valveState: 'closed',
        agitationCue: '2 gentle top-crust stirs + 25s settle',
      });
      push({
        kind: 'drawdown',
        label: 'Set on Carafe & Drain',
        instruction: 'Set Clever onto your mug or server to open the valve and drain completely.',
        startTimeS: steepEnd + 25,
        endTimeS: Math.max(steepEnd + 75, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
        valveState: 'open',
      });
      break;
    }

    case 'siphon': {
      push({
        kind: 'prep',
        label: 'Vapor Rise to Upper Chamber',
        instruction: `Heat ${hotTotalG}g water in the lower bulb until vapor pushes it into the top globe (~${Math.round(p.tempF)}°F).`,
        startTimeS: 0,
        endTimeS: 35,
        pourWaterG: hotTotalG,
        cumulativeWaterG: hotTotalG,
      });
      push({
        kind: 'steep',
        label: 'Immersion Steep & Paddle Fold',
        instruction: `Add ${dG(p.doseG)}g coffee, fold gently with a bamboo paddle, and steep over low heat.`,
        startTimeS: 35,
        endTimeS: isDenseLight ? 115 : isPorousOrFermented ? 90 : 105,
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
        agitationCue: 'Gentle figure-8 fold at start & 15s before drawdown',
      });
      const siphonPullStart = isDenseLight ? 115 : isPorousOrFermented ? 90 : 105;
      push({
        kind: 'drawdown',
        label: 'Kill Heat & Vacuum Drawdown',
        instruction: 'Remove heat, give one gentle whirlpool stir, and let vacuum pull coffee through the cloth filter.',
        startTimeS: siphonPullStart,
        endTimeS: Math.max(siphonPullStart + 50, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
      });
      break;
    }

    case 'aeropress': {
      const steepEnd = Math.max(85, p.totalTimeS - 35);
      push({
        kind: 'pour',
        label: 'Add Water & Seal Plunger',
        instruction: `Pour ${hotTotalG}g water over ${dG(p.doseG)}g grounds, then insert plunger 1 cm to hold a vacuum seal.`,
        startTimeS: 0,
        endTimeS: 15,
        pourWaterG: hotTotalG,
        cumulativeWaterG: hotTotalG,
        agitationCue: 'Wet all grounds evenly',
      });
      push({
        kind: 'steep',
        label: 'Immersion Steep',
        instruction: 'Let coffee steep calmly in full immersion to build round sweetness without channeling.',
        startTimeS: 15,
        endTimeS: steepEnd - 15,
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
      });
      push({
        kind: 'agitate',
        label: 'Gentle Swirl & Settle',
        instruction:
          p.agitationLevel === 'gentle'
            ? 'Give one light half-swirl to sink floating grounds, then pause 15s for fines to settle.'
            : p.agitationLevel === 'active'
              ? 'Give 4 brisk paddle stirs plus a leveling swirl, then pause 15s to settle.'
              : 'Swirl the AeroPress gently to sink the crust, then wait 15s for the bed to level.',
        startTimeS: steepEnd - 15,
        endTimeS: steepEnd,
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
        agitationCue:
          p.agitationLevel === 'gentle'
            ? 'Light single swirl, minimal turbulence'
            : p.agitationLevel === 'active'
              ? '4 brisk stirs + leveling swirl'
              : '2-second gentle circular swirl',
      });
      push({
        kind: 'press',
        label: 'Slow 30-Second Press',
        instruction: 'Press gently for ~30s and stop right as you hear the soft air hiss.',
        startTimeS: steepEnd,
        endTimeS: Math.max(steepEnd + 30, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
      });
      break;
    }

    // 8. FRENCH PRESS — Hoffmann crust-break, foam skim & 5-minute gravity fines settling (roast-timed steep!)
    case 'press': {
      const steepEnd = isDenseLight ? 270 : isPorousOrFermented ? 210 : 240;
      const steepLabelMin = (steepEnd / 60).toFixed(steepEnd % 60 === 0 ? 0 : 1);
      push({
        kind: 'pour',
        label: 'Full Immersion Pour',
        instruction: `Pour all ${hotTotalG}g hot water evenly over ${dG(p.doseG)}g coarse grounds to wet every particle.`,
        startTimeS: 0,
        endTimeS: 20,
        pourWaterG: hotTotalG,
        cumulativeWaterG: hotTotalG,
      });
      push({
        kind: 'steep',
        label: `${steepLabelMin}-Minute Steep`,
        instruction: 'Let steep undisturbed so the top crust traps aromatics while extraction builds sweetness.',
        startTimeS: 20,
        endTimeS: steepEnd,
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
      });
      push({
        kind: 'agitate',
        label: 'Break Crust & Skim Foam',
        instruction: 'Stir the top crust gently so grounds sink, then skim off floating foam with two spoons.',
        startTimeS: steepEnd,
        endTimeS: steepEnd + 25,
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
        agitationCue: 'Skim surface foam with 2 spoons',
      });
      push({
        kind: 'drawdown',
        label: '5-Minute Gravity Settle & Surface Pour',
        instruction: 'Rest 4–5 minutes for silt to settle, hold mesh right at the surface without plunging, and pour gently.',
        startTimeS: steepEnd + 25,
        endTimeS: Math.max(steepEnd + 265, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
      });
      break;
    }

    // 9. MOKA POT — Navarini et al. (2009) & Gianino (2007) dual headspace-air/vapor-pressure thermodynamics!
    case 'moka': {
      const boilerStartF = isDenseLight ? 195 : isPorousOrFermented ? 160 : 180;
      push({
        kind: 'prep',
        label: `Pre-Heat Boiler (~${boilerStartF}°F) & Load Basket`,
        instruction: `Fill base with ${hotTotalG}g warm water (~${boilerStartF}°F) below the valve, level ${dG(p.doseG)}g untamped grounds, and screw tight.`,
        startTimeS: 0,
        endTimeS: 45,
        pourWaterG: hotTotalG,
        cumulativeWaterG: hotTotalG,
      });
      push({
        kind: 'pour',
        label: 'Gentle Low-Heat Pressure Flow',
        instruction: 'Heat on low flame with lid open until a steady honey-like stream rises calmly up the spout.',
        startTimeS: 45,
        endTimeS: 130,
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
      });
      push({
        kind: 'finish',
        label: 'Cut Heat Before Steam Sputtering',
        instruction: 'The instant flow blonds and starts sputtering, pull off heat and chill the base under cold water.',
        startTimeS: 130,
        endTimeS: Math.max(150, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
      });
      break;
    }

    // 10. TURKISH / CEZVE — World Cezve/Ibrik Championship 140°F warm start & narrow-neck köpük emulsion rise!
    case 'turkish': {
      const targetPeakF = Math.round(p.tempF);
      push({
        kind: 'prep',
        label: 'Dissolve Powder-Fine Grounds (140°F Start)',
        instruction: `Stir ${dG(p.doseG)}g powder-fine coffee into ${hotTotalG}g warm water (~140°F, ramping to ${targetPeakF}°F) until lump-free.`,
        startTimeS: 0,
        endTimeS: 20,
        pourWaterG: hotTotalG,
        cumulativeWaterG: hotTotalG,
      });
      push({
        kind: 'steep',
        label: `Slow Köpük Foam Rise to ${targetPeakF}°F`,
        instruction: `Heat slowly on low flame (~2 min) toward ${targetPeakF}°F without stirring as a velvety foam ring rises.`,
        startTimeS: 20,
        endTimeS: 135,
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
      });
      push({
        kind: 'finish',
        label: `Pull at ${targetPeakF}°F & Settle`,
        instruction: `Lift off heat right at ${targetPeakF}°F before boiling, pour slowly to keep the foam, and settle 2 minutes.`,
        startTimeS: 135,
        endTimeS: Math.max(150, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
      });
      break;
    }

    case 'phin': {
      const rawB = Math.min(p.doseG * 1.5, hotTotalG * 0.3);
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawB, Math.max(1, hotTotalG - rawB)],
        hotTotalG,
      );
      const [bWater, mainWater] = poursG as [number, number];
      const [c1, c2] = cumulativeG as [number, number];
      push({
        kind: 'bloom',
        label: 'Phin Chamber Bloom',
        instruction: `Level ${dG(p.doseG)}g grounds, rest the gravity press lightly on top, and pour ${bWater}g to bloom 45s.`,
        startTimeS: 0,
        endTimeS: 45,
        pourWaterG: bWater,
        cumulativeWaterG: c1,
      });
      push({
        kind: 'pour',
        label: 'Fill Chamber & Cap Lid',
        instruction: `Pour the remaining ${mainWater}g gently to ${c2}g total and cap the lid to hold heat.`,
        startTimeS: 45,
        endTimeS: 75,
        pourWaterG: mainWater,
        cumulativeWaterG: c2,
      });
      push({
        kind: 'drawdown',
        label: 'Slow Gravity Drip (~1 drop/sec)',
        instruction: 'Let the phin drip steadily (~1 drop/sec) for 4–5 minutes into your glass or condensed milk.',
        startTimeS: 75,
        endTimeS: Math.max(300, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: c2,
      });
      break;
    }

    case 'espresso': {
      const shotTime = Math.max(24, Math.min(33, p.totalTimeS));
      const prepEnd = 5;
      const preInfEnd = 11;
      const pullEnd = Math.max(preInfEnd + 18, prepEnd + shotTime);
      const rawPre = Math.min(2, Math.max(1, yieldTotalG * 0.08));
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawPre, Math.max(1, yieldTotalG - rawPre)],
        yieldTotalG,
      );
      const [preG, pullG] = poursG as [number, number];
      const [c1, c2] = cumulativeG as [number, number];
      push({
        kind: 'prep',
        label: 'WDT, Level & Tamp Puck',
        instruction: `Dose ${dG(p.doseG)}g into a warm basket, declump with WDT, tamp level, and lock into the group.`,
        startTimeS: 0,
        endTimeS: prepEnd,
        pourWaterG: 0,
        cumulativeWaterG: 0,
      });
      push({
        kind: 'bloom',
        label: 'Pre-Infusion',
        instruction: `Pre-infuse gently at low pressure until ${preG}g of dark drops bead across the bottom basket.`,
        startTimeS: prepEnd,
        endTimeS: preInfEnd,
        pourWaterG: preG,
        cumulativeWaterG: c1,
      });
      push({
        kind: 'press',
        label: `9-Bar Pull to ${c2}g Yield`,
        instruction: `Pull smoothly at ~9 bar, extracting ${pullG}g more to stop right at ${c2}g in cup (~${shotTime}s).`,
        startTimeS: preInfEnd,
        endTimeS: pullEnd,
        pourWaterG: pullG,
        cumulativeWaterG: c2,
        flowRateGps: r1(c2 / Math.max(15, shotTime - 6)),
      });
      break;
    }

    case 'drip': {
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [hotTotalG * 0.18, hotTotalG * 0.82],
        hotTotalG,
      );
      const [bloomG, mainG] = poursG as [number, number];
      const [c1, c2] = cumulativeG as [number, number];
      push({
        kind: 'prep',
        label: isFlashIced ? 'Load Basket & Reservoir' : 'Rinse Filter & Load Reservoir',
        instruction: isFlashIced
          ? `Level ${dG(p.doseG)}g grounds in your pre-rinsed basket and fill the reservoir with ${hotTotalG}g fresh water.`
          : `Rinse basket filter, level ${dG(p.doseG)}g grounds flat, and fill the reservoir with ${hotTotalG}g fresh water.`,
        startTimeS: 0,
        endTimeS: 15,
        pourWaterG: 0,
        cumulativeWaterG: 0,
      });
      push({
        kind: 'bloom',
        label: 'Showerhead Bloom',
        instruction: `Start the brew cycle so the first ${bloomG}g of hot water wets and blooms the coffee bed.`,
        startTimeS: 15,
        endTimeS: 55,
        pourWaterG: bloomG,
        cumulativeWaterG: c1,
      });
      push({
        kind: 'drawdown',
        label: 'Batch Percolation & Swirl Carafe',
        instruction: `Let the machine brew the remaining ${mainG}g to ${c2}g total, then swirl the carafe before serving.`,
        startTimeS: 55,
        endTimeS: Math.max(240, p.totalTimeS),
        pourWaterG: mainG,
        cumulativeWaterG: c2,
      });
      break;
    }

    case 'cold': {
      const steepSec = Math.max(36000, p.totalTimeS);
      push({
        kind: 'pour',
        label: 'Combine Coarse Grounds & Cold Water',
        instruction: `Pour ${hotTotalG}g cool filtered water over ${dG(p.doseG)}g coarse grounds and stir until every bean is wet.`,
        startTimeS: 0,
        endTimeS: 60,
        pourWaterG: hotTotalG,
        cumulativeWaterG: hotTotalG,
      });
      push({
        kind: 'steep',
        label: `Slow Steep (${formatBrewDuration(steepSec)})`,
        instruction: `Cover and steep ${formatBrewDuration(steepSec)} on a cool counter (~65–68°F, or add ~2h if chilled in the fridge).`,
        startTimeS: 60,
        endTimeS: steepSec,
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
      });
      push({
        kind: 'drawdown',
        label: 'Filter Through Paper for Clean Concentrate',
        instruction: 'Strain through mesh and a wet paper filter for clean concentrate, then dilute 1:1 over ice.',
        startTimeS: steepSec,
        endTimeS: steepSec + 300,
        pourWaterG: 0,
        cumulativeWaterG: hotTotalG,
      });
      break;
    }

    // 15. xBLOOM STUDIO — Integrated 48mm grinder + 3.0-3.5 mL/s kinematic inline-heated spout + Omni Dripper 2 cradle
    case 'xbloom': {
      const rawB = Math.min(p.bloomWaterG, hotTotalG * 0.3);
      const rawRem = Math.max(1, hotTotalG - rawB);
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawB, rawRem * 0.54, rawRem * 0.46],
        hotTotalG,
      );
      const [bWater, p1, p2] = poursG as [number, number, number];
      const [c1, c2, c3] = cumulativeG as [number, number, number];
      const t1 = p.bloomTimeS;
      const span = Math.max(80, p.totalTimeS - t1);
      const t2 = t1 + Math.round(span * 0.36);
      const t3 = t1 + Math.round(span * 0.72);

      push({
        kind: 'bloom',
        label: 'xBloom Spiral Bloom',
        instruction: `Dispense ${bWater}g in a 3.0 mL/s spiral over ${dG(p.doseG)}g grounds in Omni Dripper 2 to bloom.`,
        startTimeS: 0,
        endTimeS: t1,
        pourWaterG: bWater,
        cumulativeWaterG: c1,
        flowRateGps: 3.0,
        agitationCue:
          p.agitationLevel === 'gentle'
            ? 'Spiral nozzle wet, cradle shaker off'
            : 'Spiral nozzle wet + post-bloom cradle shaker agitation',
      });
      push({
        kind: 'pour',
        label: 'Kinematic Spiral Pour 1',
        instruction: `Pour ${p1}g in a 3.3 mL/s spiral to ${c2}g total to extract bright aromatics evenly.`,
        startTimeS: t1,
        endTimeS: t2,
        pourWaterG: p1,
        cumulativeWaterG: c2,
        flowRateGps: 3.3,
        agitationCue: 'Kinematic spiral trajectory (~3.3 mL/s)',
      });
      push({
        kind: 'pour',
        label: 'Kinematic Center Pour 2',
        instruction: `Pour final ${p2}g in a calm 3.1 mL/s center stream to ${c3}g total for sweet balance.`,
        startTimeS: t2,
        endTimeS: t3,
        pourWaterG: p2,
        cumulativeWaterG: c3,
        flowRateGps: 3.1,
        agitationCue:
          p.agitationLevel === 'active'
            ? 'Circular trajectory + brief tail shaker agitation'
            : 'Gentle center stream (~3.1 mL/s), zero shaker agitation',
      });
      push({
        kind: 'drawdown',
        label: 'Omni Flat-Bed Drawdown',
        instruction:
          'Let Omni Dripper 2 finish draining completely into the carafe, then swirl gently before serving.',
        startTimeS: t3,
        endTimeS: Math.max(t3 + 25, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: c3,
        agitationCue: 'Hands off cradle until scale drip stabilizes',
      });
      break;
    }

    // 16. OREA V3 / V4 — 73° low-bypass flat-bottom competition dripper
    case 'orea_v4': {
      const rawB = Math.min(p.bloomWaterG, hotTotalG * 0.3);
      const rawRem = Math.max(1, hotTotalG - rawB);
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawB, rawRem * 0.54, rawRem * 0.46],
        hotTotalG,
      );
      const [bWater, p1, p2] = poursG as [number, number, number];
      const [c1, c2, c3] = cumulativeG as [number, number, number];
      const t1 = p.bloomTimeS;
      const t2 = t1 + 35;
      const t3 = t2 + 35;
      push({
        kind: 'bloom',
        label: 'Orea V4 Low-Bypass Bloom',
        instruction: `Pour ${bWater}g in tight center circles over ${dG(p.doseG)}g grounds in your Orea V4 to bloom.`,
        startTimeS: 0,
        endTimeS: t1,
        pourWaterG: bWater,
        cumulativeWaterG: c1,
        flowRateGps: r1(bWater / 9),
        agitationCue: 'Gentle flat-bed swirl to wet corners evenly',
      });
      push({
        kind: 'pour',
        label: 'Fast Flat-Bed Pour 1',
        instruction: `Pour ${p1}g smoothly in quarter-sized circles to ${c2}g without riding up the sidewalls.`,
        startTimeS: t1,
        endTimeS: t2,
        pourWaterG: p1,
        cumulativeWaterG: c2,
        flowRateGps: r1(p1 / 16),
      });
      push({
        kind: 'pour',
        label: 'Sweet Center Finish Pour',
        instruction: `Pour the final ${p2}g in a calm center stream to ${c3}g total for juicy sweetness.`,
        startTimeS: t2,
        endTimeS: t3,
        pourWaterG: p2,
        cumulativeWaterG: c3,
        flowRateGps: r1(p2 / 16),
      });
      push({
        kind: 'drawdown',
        label: 'Open-Ring Flat Drawdown',
        instruction: 'Give one tiny leveling wiggle and let the Orea flat floor drain fast and even.',
        startTimeS: t3,
        endTimeS: Math.max(t3 + 35, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: c3,
      });
      break;
    }

    // 17. ORIGAMI DRIPPER — 20 vertical air-channel folds (supports both Cone & Kalita Wave flat papers!)
    case 'origami': {
      const rawB = Math.min(p.bloomWaterG, hotTotalG * 0.3);
      const rawRem = Math.max(1, hotTotalG - rawB);
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawB, rawRem * 0.55, rawRem * 0.45],
        hotTotalG,
      );
      const [bWater, p1, p2] = poursG as [number, number, number];
      const [c1, c2, c3] = cumulativeG as [number, number, number];
      const t1 = p.bloomTimeS;
      const t2 = t1 + 36;
      const t3 = t2 + 36;
      push({
        kind: 'bloom',
        label: 'Origami 20-Fold Bloom',
        instruction: `Pour ${bWater}g gently over ${dG(p.doseG)}g grounds in your Origami filter and let trapped gas bloom.`,
        startTimeS: 0,
        endTimeS: t1,
        pourWaterG: bWater,
        cumulativeWaterG: c1,
        flowRateGps: r1(bWater / 9),
        agitationCue: 'Keep stream off outer 20 fluted ribs during bloom',
      });
      push({
        kind: 'pour',
        label: '20-Channel Aromatic Pour 1',
        instruction: `Pour ${p1}g in calm concentric circles to ${c2}g total, staying clear of the paper folds.`,
        startTimeS: t1,
        endTimeS: t2,
        pourWaterG: p1,
        cumulativeWaterG: c2,
        flowRateGps: r1(p1 / 18),
      });
      push({
        kind: 'pour',
        label: 'Origami Balance Pour 2',
        instruction: `As the slurry recedes halfway, pour ${p2}g smoothly into the center to ${c3}g total.`,
        startTimeS: t2,
        endTimeS: t3,
        pourWaterG: p2,
        cumulativeWaterG: c3,
        flowRateGps: r1(p2 / 18),
      });
      push({
        kind: 'drawdown',
        label: 'Vented Fluted Drawdown',
        instruction: 'Hands off the Origami folds so all 20 air channels vent smoothly until the bed drains flat.',
        startTimeS: t3,
        endTimeS: Math.max(t3 + 35, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: c3,
      });
      break;
    }

    // 18. APRIL BREWER — Patrik Rolf Copenhagen raised-fin flat-bottom 2-block structure
    case 'april': {
      const { poursG, cumulativeG } = reconcileIntegerPours([0.5, 0.5], hotTotalG);
      const [half1, half2] = poursG as [number, number];
      const [cum1, cum2] = cumulativeG as [number, number];
      const c1 = Math.round(half1 * 0.3);
      const m1 = half1 - c1;
      const c2 = Math.round(half2 * 0.3);
      const m2 = half2 - c2;
      push({
        kind: 'bloom',
        label: 'April Block 1 (30/70 Split)',
        instruction: `Pour ${c1}g in a quick circle over ${dG(p.doseG)}g grounds, then ${m1}g center to hit ${cum1}g.`,
        startTimeS: 0,
        endTimeS: 35,
        pourWaterG: half1,
        cumulativeWaterG: cum1,
        flowRateGps: r1(half1 / 10),
        agitationCue: '30% outer circle -> 70% center pour inside 10s',
      });
      push({
        kind: 'pour',
        label: 'April Block 2 (0:35 Split)',
        instruction: `At 0:35, pour ${c2}g in a quick circle then ${m2}g center to reach ${cum2}g total.`,
        startTimeS: 35,
        endTimeS: 80,
        pourWaterG: half2,
        cumulativeWaterG: cum2,
        flowRateGps: r1(half2 / 10),
      });
      push({
        kind: 'drawdown',
        label: 'Raised-Fin Nordic Drawdown',
        instruction: 'Let the April raised bottom fins drain completely without swirling, then swirl your server.',
        startTimeS: 80,
        endTimeS: Math.max(165, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: cum2,
      });
      break;
    }

    // 19. FELLOW STAGG [X] — Vacuum double-wall SS + 10-hole anti-clog flat floor
    case 'fellow_stagg_x': {
      const rawB = Math.min(p.bloomWaterG, hotTotalG * 0.3);
      const rawRem = Math.max(1, hotTotalG - rawB);
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawB, rawRem * 0.54, rawRem * 0.46],
        hotTotalG,
      );
      const [bWater, p1, p2] = poursG as [number, number, number];
      const [c1, c2, c3] = cumulativeG as [number, number, number];
      const t1 = p.bloomTimeS;
      const t2 = t1 + 38;
      const t3 = t2 + 38;
      push({
        kind: 'bloom',
        label: 'Stagg [X] Vacuum-Wall Bloom',
        instruction: `Pour ${bWater}g in tight center circles over ${dG(p.doseG)}g grounds inside your insulated Stagg [X].`,
        startTimeS: 0,
        endTimeS: t1,
        pourWaterG: bWater,
        cumulativeWaterG: c1,
        flowRateGps: r1(bWater / 10),
      });
      push({
        kind: 'pour',
        label: 'Insulated Flat-Bed Pour 1',
        instruction: `Pour ${p1}g steadily in center spirals to ${c2}g while double-wall steel holds slurry heat.`,
        startTimeS: t1,
        endTimeS: t2,
        pourWaterG: p1,
        cumulativeWaterG: c2,
        flowRateGps: r1(p1 / 18),
      });
      push({
        kind: 'pour',
        label: '10-Hole Balance Pour 2',
        instruction: `Pour the remaining ${p2}g calmly into the center to ${c3}g without flooding the wave pleats.`,
        startTimeS: t2,
        endTimeS: t3,
        pourWaterG: p2,
        cumulativeWaterG: c3,
        flowRateGps: r1(p2 / 18),
      });
      push({
        kind: 'drawdown',
        label: '10-Hole Anti-Clog Drawdown',
        instruction: 'Let the 10-hole bump floor finish draining into your mug for syrupy flat-bed sweetness.',
        startTimeS: t3,
        endTimeS: Math.max(t3 + 35, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: c3,
      });
      break;
    }

    // 20. CAFEC DEEP 27 — Ultra-steep 27° micro-dose tall filtration column (6-15g)
    case 'cafec_deep_27': {
      const rawB = Math.min(p.bloomWaterG, hotTotalG * 0.28);
      const rawRem = Math.max(1, hotTotalG - rawB);
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawB, rawRem * 0.54, rawRem * 0.46],
        hotTotalG,
      );
      const [bWater, p1, p2] = poursG as [number, number, number];
      const [c1, c2, c3] = cumulativeG as [number, number, number];
      const t1 = Math.min(40, p.bloomTimeS);
      const t2 = t1 + 28;
      const t3 = t2 + 28;
      push({
        kind: 'bloom',
        label: 'Deep 27 Micro-Column Bloom',
        instruction: `Pour ${bWater}g dead-center over ${dG(p.doseG)}g grounds in the narrow 27-degree cone and bloom ${t1}s.`,
        startTimeS: 0,
        endTimeS: t1,
        pourWaterG: bWater,
        cumulativeWaterG: c1,
        flowRateGps: r1(bWater / 8),
        agitationCue: 'Center-only wet; tall 27° column self-saturates without swirling',
      });
      push({
        kind: 'pour',
        label: 'Deep Column Pulse 1',
        instruction: `Pour ${p1}g in a dime-sized center stream to ${c2}g without overflowing the narrow cone.`,
        startTimeS: t1,
        endTimeS: t2,
        pourWaterG: p1,
        cumulativeWaterG: c2,
        flowRateGps: r1(p1 / 14),
      });
      push({
        kind: 'pour',
        label: 'Deep Column Pulse 2',
        instruction: `Once slurry drops ~1.5 cm, pour ${p2}g gently dead-center to ${c3}g total.`,
        startTimeS: t2,
        endTimeS: t3,
        pourWaterG: p2,
        cumulativeWaterG: c3,
        flowRateGps: r1(p2 / 14),
      });
      push({
        kind: 'drawdown',
        label: '27-Degree Tall-Bed Drawdown',
        instruction: 'Let the tall micro-dose coffee column finish draining cleanly for bright, full-bodied sweetness.',
        startTimeS: t3,
        endTimeS: Math.max(t3 + 30, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: c3,
      });
      break;
    }

    // 21. TIMEMORE B75 — 75° steep wall + 20 ribs + raised fast-flow flat grid
    case 'timemore_b75': {
      const rawB = Math.min(p.bloomWaterG, hotTotalG * 0.3);
      const rawRem = Math.max(1, hotTotalG - rawB);
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawB, rawRem * 0.54, rawRem * 0.46],
        hotTotalG,
      );
      const [bWater, p1, p2] = poursG as [number, number, number];
      const [c1, c2, c3] = cumulativeG as [number, number, number];
      const t1 = p.bloomTimeS;
      const t2 = t1 + 32;
      const t3 = t2 + 32;
      push({
        kind: 'bloom',
        label: 'B75 Crystal-Eye Bloom',
        instruction: `Pour ${bWater}g in quick center spirals over ${dG(p.doseG)}g grounds in your B75 and bloom ${t1}s.`,
        startTimeS: 0,
        endTimeS: t1,
        pourWaterG: bWater,
        cumulativeWaterG: c1,
        flowRateGps: r1(bWater / 9),
      });
      push({
        kind: 'pour',
        label: '75-Degree Fast Pulse 1',
        instruction: `Pour ${p1}g smoothly in concentric circles to ${c2}g as the suspended grid flows briskly.`,
        startTimeS: t1,
        endTimeS: t2,
        pourWaterG: p1,
        cumulativeWaterG: c2,
        flowRateGps: r1(p1 / 15),
      });
      push({
        kind: 'pour',
        label: '75-Degree Sweet Pulse 2',
        instruction: `Pour the final ${p2}g into the center circle to ${c3}g total for crisp fruit balance.`,
        startTimeS: t2,
        endTimeS: t3,
        pourWaterG: p2,
        cumulativeWaterG: c3,
        flowRateGps: r1(p2 / 15),
      });
      push({
        kind: 'drawdown',
        label: 'Suspended-Grid Drawdown',
        instruction: 'Hands off the B75 and let the fast 20-rib flat floor finish draining cleanly.',
        startTimeS: t3,
        endTimeS: Math.max(t3 + 30, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: c3,
      });
      break;
    }

    // 22. NEXTLEVEL PULSAR — 80mm valved zero-bypass cylinder + dual dispersion shower cap
    case 'nextlevel_pulsar': {
      const rawB = Math.min(Math.max(p.doseG * 3, p.bloomWaterG), hotTotalG * 0.3);
      const rawRem = Math.max(1, hotTotalG - rawB);
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawB, rawRem * 0.52, rawRem * 0.48],
        hotTotalG,
      );
      const [bWater, p1, p2] = poursG as [number, number, number];
      const [c1, c2, c3] = cumulativeG as [number, number, number];
      push({
        kind: 'bloom',
        label: 'Pulsar Closed-Valve Steeped Bloom',
        instruction: `With Pulsar valve closed, pour ${bWater}g over ${dG(p.doseG)}g grounds, seat dispersion cap, and bloom 55s.`,
        startTimeS: 0,
        endTimeS: 55,
        pourWaterG: bWater,
        cumulativeWaterG: c1,
        valveState: 'closed',
        agitationCue: 'Gentle pocket-free swirl at 0:10 with valve closed',
      });
      push({
        kind: 'pour',
        label: 'Dispersion Cap Pulse 1',
        instruction: `Open Pulsar valve to ~2 o'clock and pour ${p1}g onto the dispersion cap to ${c2}g.`,
        startTimeS: 55,
        endTimeS: 115,
        pourWaterG: p1,
        cumulativeWaterG: c2,
        valveState: 'open',
        flowRateGps: r1(p1 / 24),
      });
      push({
        kind: 'pour',
        label: 'Dispersion Cap Pulse 2',
        instruction: `Pour the remaining ${p2}g onto the dispersion cap to ${c3}g, holding ~1.5 cm shallow head.`,
        startTimeS: 115,
        endTimeS: 170,
        pourWaterG: p2,
        cumulativeWaterG: c3,
        valveState: 'open',
        flowRateGps: r1(p2 / 24),
      });
      push({
        kind: 'drawdown',
        label: 'Zero-Bypass Cylinder Drawdown',
        instruction: 'Open valve fully for the last drawdown and let the zero-bypass bed drain table-flat.',
        startTimeS: 170,
        endTimeS: Math.max(225, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: c3,
        valveState: 'open',
      });
      break;
    }

    // 23. CEADO HOOP — Hands-off radial outer-moat zero-bypass infusion column
    case 'ceado_hoop': {
      const { poursG, cumulativeG } = reconcileIntegerPours([0.6, 0.4], hotTotalG);
      const [firstFill, secondFill] = poursG as [number, number];
      const [c1, c2] = cumulativeG as [number, number];
      push({
        kind: 'pour',
        label: 'Outer Moat Radial Fill 1',
        instruction: `Pour ${firstFill}g directly into the outer Hoop moat (never onto the grounds!) so side holes feed inward.`,
        startTimeS: 0,
        endTimeS: 35,
        pourWaterG: firstFill,
        cumulativeWaterG: c1,
        flowRateGps: r1(firstFill / 12),
        agitationCue: 'Hands-off radial side-hole wetting',
      });
      push({
        kind: 'pour',
        label: 'Outer Moat Top-Up Fill',
        instruction: `Top up the outer moat with the remaining ${secondFill}g to ${c2}g total and step back.`,
        startTimeS: 35,
        endTimeS: 75,
        pourWaterG: secondFill,
        cumulativeWaterG: c2,
        flowRateGps: r1(secondFill / 12),
      });
      push({
        kind: 'drawdown',
        label: 'Hands-Off Radial Percolation',
        instruction: 'Let radial hydrostatic pressure feed and drain the zero-bypass coffee column completely into your mug.',
        startTimeS: 75,
        endTimeS: Math.max(220, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: c2,
      });
      break;
    }

    // 24. FELLOW AIDEN — PID inline-heated dual-showerhead precision pulse brewer
    case 'fellow_aiden': {
      const rawBloom = Math.min(p.doseG * 2.5, hotTotalG * 0.28);
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawBloom, Math.max(1, hotTotalG - rawBloom)],
        hotTotalG,
      );
      const [bloomG, pulsesG] = poursG as [number, number];
      const [c1, c2] = cumulativeG as [number, number];
      push({
        kind: 'prep',
        label: 'Load Aiden Basket & Close Lid',
        instruction: `Level ${dG(p.doseG)}g grounds in your rinsed Aiden basket, close the thermal lid, and start the profile.`,
        startTimeS: 0,
        endTimeS: 12,
        pourWaterG: 0,
        cumulativeWaterG: 0,
      });
      push({
        kind: 'bloom',
        label: `PID Showerhead Bloom (${Math.round(p.tempF)}°F)`,
        instruction: `Aiden dispenses ${bloomG}g at ${Math.round(p.tempF)}°F across the PID showerhead and pauses ${p.bloomTimeS}s to degas.`,
        startTimeS: 12,
        endTimeS: 12 + p.bloomTimeS,
        pourWaterG: bloomG,
        cumulativeWaterG: c1,
      });
      push({
        kind: 'drawdown',
        label: 'PID Pulse Percolation & Swirl',
        instruction: `Let Aiden pulse the remaining ${pulsesG}g via the showerhead to ${c2}g total, then swirl the carafe.`,
        startTimeS: 12 + p.bloomTimeS,
        endTimeS: Math.max(195, p.totalTimeS),
        pourWaterG: pulsesG,
        cumulativeWaterG: c2,
      });
      break;
    }

    // 25. FLAIR 58 LEVER — Heated 58mm direct manual lever espresso (2-bar pre-infusion + declining 6-9 bar walnut lever pull)
    case 'flair_58': {
      const shotDur = Math.max(26, Math.min(40, p.totalTimeS));
      const rawPre = Math.min(3, Math.max(1, yieldTotalG * 0.08));
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawPre, Math.max(1, yieldTotalG - rawPre)],
        yieldTotalG,
      );
      const [preG, pullG] = poursG as [number, number];
      const [c1, c2] = cumulativeG as [number, number];
      push({
        kind: 'prep',
        label: 'Lock 58mm Portafilter & Fill Cylinder',
        instruction: `Lock in your tamped ${dG(p.doseG)}g 58mm basket with puck screen and fill the preheated cylinder.`,
        startTimeS: 0,
        endTimeS: 6,
        pourWaterG: 0,
        cumulativeWaterG: 0,
      });
      push({
        kind: 'bloom',
        label: '2-Bar Tactile Lever Pre-Infusion',
        instruction: `Ease the walnut lever gently at ~2 bar for 7s until ${preG}g of dark drops coat the basket.`,
        startTimeS: 6,
        endTimeS: 13,
        pourWaterG: preG,
        cumulativeWaterG: c1,
      });
      push({
        kind: 'press',
        label: `6-to-9 Bar Declining Lever Pull (${c2}g)`,
        instruction: `Pull the walnut lever smoothly at ~6-9 bar declining pressure, extracting ${pullG}g more to ${c2}g out.`,
        startTimeS: 13,
        endTimeS: 6 + shotDur,
        pourWaterG: pullG,
        cumulativeWaterG: c2,
        flowRateGps: r1(c2 / Math.max(14, shotDur - 7)),
      });
      break;
    }

    // 26. PHILIPS 5500 LATTEGO — 12-step internal flat ceramic grinder + SAS dosing + pressurized brew group
    case 'philips5500': {
      const cycleDur = Math.max(30, Math.min(55, p.totalTimeS));
      const rawPre = Math.min(4, Math.max(1, yieldTotalG * 0.1));
      const { poursG, cumulativeG } = reconcileIntegerPours(
        [rawPre, Math.max(1, yieldTotalG - rawPre)],
        yieldTotalG,
      );
      const [preG, pullG] = poursG as [number, number];
      const [c1, c2] = cumulativeG as [number, number];
      push({
        kind: 'prep',
        label: 'Philips 5500 Thermal Rinse & Cup Prep',
        instruction: `Let Philips 5500 finish its hot startup rinse into a catch cup, then center your mug beneath the dual spouts.`,
        startTimeS: 0,
        endTimeS: 6,
        pourWaterG: 0,
        cumulativeWaterG: 0,
      });
      push({
        kind: 'bloom',
        label: '12-Step Ceramic Grind & SAS Pre-Wet',
        instruction: `Flat ceramic burrs grind ~${dG(p.doseG)}g (turn hopper dial ONLY while grinding!) and SAS pre-wets ${preG}g.`,
        startTimeS: 6,
        endTimeS: 15,
        pourWaterG: preG,
        cumulativeWaterG: c1,
      });
      push({
        kind: 'press',
        label: `Pressurized Brew Group Pull (${c2}g Out)`,
        instruction: `Thermoblock extracts ${pullG}g more at ~${Math.round(p.tempF)}°F to finish cleanly at ${c2}g crema-crowned yield.`,
        startTimeS: 15,
        endTimeS: Math.max(24, cycleDur),
        pourWaterG: pullG,
        cumulativeWaterG: c2,
        flowRateGps: r1(c2 / Math.max(12, cycleDur - 15)),
      });
      break;
    }
  }
  }

  // Iced After chilling step
  const isEspressoStepMode =
    p.methodId === 'espresso' ||
    p.methodId === 'flair_58' ||
    p.methodId === 'philips5500';
  if (p.techniqueId === 'iceafter' && iceTotalG > 0) {
    const lastEnd = steps[steps.length - 1]?.endTimeS ?? p.totalTimeS;
    const totalWithIceG = Math.round(p.waterG);
    push({
      kind: 'ice',
      label: isEspressoStepMode ? 'Pour Espresso Over Ice' : 'Pour Brew Over Ice',
      instruction:
        isEspressoStepMode
          ? `Swirl your fresh ${yieldTotalG}g espresso shot, pour over ${iceTotalG}g ice cubes, and stir 10s to chill.`
          : `Swirl the hot brew, pour smoothly over ${iceTotalG}g fresh ice cubes, and stir 10s to flash-chill.`,
      startTimeS: lastEnd,
      endTimeS: lastEnd + 15,
      pourWaterG: 0,
      cumulativeWaterG: totalWithIceG,
      isIceStep: true,
    });
  }

  // Shift all non-initial steps cleanly by timeOffset (e.g. Flash Iced 0..10s ice-load prep!)
  if (timeOffset > 0) {
    for (let i = 1; i < steps.length; i++) {
      const s = steps[i]!;
      s.startTimeS += timeOffset;
      s.endTimeS = Math.max(s.startTimeS + 1, s.endTimeS + timeOffset);
    }
  }

  // Exact integer pour-sum reconciliation: guarantee sum(pourWaterG) === Math.round(hotWaterG) (0g drift!)
  const expectedPourTotalG = isEspressoStepMode ? yieldTotalG : hotTotalG;
  let lastPourIdx = -1;
  let pourSum = 0;
  for (let i = 0; i < steps.length; i++) {
    const roundedStepG = Math.max(0, Math.round(steps[i]!.pourWaterG));
    steps[i]!.pourWaterG = roundedStepG;
    if (roundedStepG > 0) {
      pourSum += roundedStepG;
      lastPourIdx = i;
    }
  }
  if (lastPourIdx >= 0 && expectedPourTotalG !== pourSum) {
    const residual = expectedPourTotalG - pourSum;
    steps[lastPourIdx]!.pourWaterG = Math.max(
      0,
      steps[lastPourIdx]!.pourWaterG + residual,
    );
  }
  let runningWaterG = 0;
  for (const s of steps) {
    if (s.pourWaterG > 0) {
      runningWaterG += s.pourWaterG;
    }
    if (s.isIceStep && p.techniqueId === 'iceafter') {
      s.cumulativeWaterG = Math.round(p.waterG);
    } else {
      s.cumulativeWaterG = runningWaterG;
    }
  }

  return steps;
}

// ---------------------------------------------------------------------------
// 4. Main Peer-Reviewed Recipe Synthesis Engine
// ---------------------------------------------------------------------------

/**
 * Synthesize a physically honest, fully explained coffee recipe using EVERY
 * essential coffee field, gear calibration, altitude boil cap, water profile,
 * and closed-loop tasting/dial-in history.
 */
export function synthesizeBrewRecipe(request: BrewRecipeRequest): BrewRecipe {
  const { coffee } = request;
  const warnings: string[] = [];
  const reasons: RecipeReason[] = [];

  // Guard legacy / non-brewer methodIds (e.g. 'philips5500', 'cupping', 'other') so synthesis NEVER throws (BT-065)
  const rawMethodId = String(request.methodId ?? 'v60');
  let methodId: BrewMethodId;
  if (isSupportedBrewMethodId(rawMethodId)) {
    methodId = rawMethodId;
  } else {
    const looksEspresso = /philips|lattego|superauto|espresso/i.test(rawMethodId);
    methodId = looksEspresso ? 'espresso' : 'v60';
    warnings.push(
      `Unsupported legacy brewer "${rawMethodId}": mapped safely to ${getBrewMethod(methodId).name}.`,
    );
  }
  const method = getBrewMethod(methodId);

  // Guard incompatible technique gracefully (never throw or emit invalid recipe)
  let techniqueId: BrewTechniqueId = request.techniqueId ?? 'standard';
  if (!isTechniqueCompatible(methodId, techniqueId)) {
    warnings.push(
      `${techniqueId} technique is not suited for ${method.name}; switched to Standard recipe.`,
    );
    techniqueId = 'standard';
  }

  const isCold = methodId === 'cold';
  const isEspresso =
    methodId === 'espresso' ||
    methodId === 'flair_58' ||
    methodId === 'philips5500';
  const isGravityFilter =
    method.extractionPhysics === 'percolation' ||
    method.extractionPhysics === 'hybrid';
  const isGravityDrainHybrid =
    methodId === 'switch' ||
    methodId === 'clever' ||
    methodId === 'nextlevel_pulsar';

  const activeKalitaSpec =
    methodId === 'kalita' && request.kalitaVariant
      ? getKalitaVariantSpec(request.kalitaVariant)
      : null;

  // Active filtration medium (Gagné Darcy permeability & LRR physics; BT-182: Kalita 102 forces #102 trapezoid cone paper over flat wave!)
  const effectiveFilterMedium: FilterMedium =
    activeKalitaSpec?.id === 'kalita_102_trapezoid' &&
    (!request.filterMedium || request.filterMedium === 'paper_flat')
      ? 'paper_cone'
      : (request.filterMedium ??
        activeKalitaSpec?.nativeFilterMedium ??
        method.filterMedium);
  const isPaperFilter =
    effectiveFilterMedium === 'paper_fast' ||
    effectiveFilterMedium === 'paper_cone' ||
    effectiveFilterMedium === 'paper_flat' ||
    effectiveFilterMedium === 'paper_thick';

  // First-principles beverage-yield ratio scaling: dR_bev / R_bev = const across V60 (R_bev=14) vs Phin (R_bev=4.55)
  const ratioScale = isEspresso
    ? 1.0
    : clamp((method.defaultRatio - method.retentionRatio) / 14.0, 0.28, 1.0);
  const scaleRatio = (delta: number): number =>
    Number((delta * ratioScale).toFixed(2));

  // Regime-scaled fines sensitivity: paper percolation (1.0x) > non-paper perc (0.75x) > hybrid (0.70x) > moka (0.65x) > immersion (0.45x)
  const finesScale =
    method.extractionPhysics === 'percolation'
      ? isPaperFilter
        ? 1.0
        : 0.75
      : method.extractionPhysics === 'hybrid'
        ? 0.7
        : method.extractionPhysics === 'immersion'
          ? 0.45
          : 0.65;

  const hasValidTargetDose =
    request.targetDoseG !== undefined &&
    Number.isFinite(request.targetDoseG) &&
    request.targetDoseG > 0;
  const hasValidTargetWater =
    request.targetWaterG !== undefined &&
    Number.isFinite(request.targetWaterG) &&
    request.targetWaterG > 0;
  const hasDirectRatio =
    request.targetRatio !== undefined &&
    Number.isFinite(request.targetRatio) &&
    request.targetRatio > 0;
  const impliedPairRatio =
    !hasDirectRatio && hasValidTargetDose && hasValidTargetWater
      ? clamp(
          request.targetWaterG! / request.targetDoseG!,
          method.minRatio,
          method.maxRatio,
        )
      : undefined;
  const hasExplicitRatio = hasDirectRatio || impliedPairRatio !== undefined;
  let tempF = method.defaultTempF;
  let grindUm = method.defaultGrindUm;
  let ratio = hasDirectRatio
    ? request.targetRatio!
    : impliedPairRatio !== undefined
      ? impliedPairRatio
      : method.defaultRatio;
  let totalTimeS = method.defaultBrewTimeS;
  let extraBloomTimeS = 0;
  let extraDrawdownTimeS = 0;
  let filterLrrDelta = 0;
  let needsGentleAgitation = false;
  let wantsActiveAgitation = false;

  // Helper: only shift ratio automatically when user has NOT locked an explicit targetRatio (BT-065)
  const addRatioDelta = (delta: number) => {
    if (!hasExplicitRatio) ratio += delta;
  };

  // --- FACTOR 1: Roast Level (UC Davis / Batali / Smrke + Cameron & Hendon 2020 Matter Espresso) ---
  switch (coffee.roastLevel) {
    case 'light': {
      const grindShift = isEspresso ? 8 : 35;
      const rShift = isEspresso ? 0.35 : scaleRatio(0.3);
      if (!isCold) tempF += 4;
      grindUm -= grindShift;
      addRatioDelta(rShift);
      reasons.push({
        factor: 'Roast Level (Light)',
        summary: isCold
          ? 'Finer grind & longer cold steep (+2h) to unlock dense, less-porous light roast without heat.'
          : isEspresso
            ? 'Hotter water, wider 1:2.35+ pull & restrained grind to hit high EY without puck channeling.'
            : 'Hotter water & finer grind for dense, less-porous light roast.',
        detail: isCold
          ? 'Light roasts retain tighter cell walls and lower porosity; in cold immersion, increased surface area and longer steep time compensate for low thermal energy (Fuller & Rao 2017).'
          : isEspresso
            ? 'Per Cameron & Hendon (2020, Matter), overly fine light-roast espresso pucks clump and channel; a slightly longer ratio extracts dense light beans more evenly.'
            : 'Light roasts retain tighter cell walls and lower porosity, requiring more thermal energy and surface area to reach sweet 20–21% EY.',
        deltaSummary: isCold
          ? `-${grindShift} µm, +${rShift} ratio, +2h steep`
          : `+4°F, -${grindShift} µm, +${rShift} ratio`,
        evidenceTier: 'peer_reviewed',
        citation: isCold
          ? 'Fuller & Rao (2017, Scientific Reports); UC Davis Coffee Center'
          : isEspresso
            ? 'Cameron, Morisco & Hendon (2020, Matter); Batali et al. (UC Davis)'
            : 'Batali et al. (UC Davis Coffee Center); Smrke et al. (2018)',
      });
      break;
    }
    case 'medium_light': {
      const grindShift = isEspresso ? 5 : 15;
      const rShift = isEspresso ? 0.15 : scaleRatio(0.1);
      if (!isCold) tempF += 2;
      grindUm -= grindShift;
      addRatioDelta(rShift);
      reasons.push({
        factor: 'Roast Level (Medium-Light)',
        summary: isCold
          ? 'Slightly finer grind & +1h cold steep to highlight origin fruit and sweetness.'
          : 'Slightly warmer & finer to highlight origin fruit and sweetness.',
        detail: isCold
          ? 'Moderately dense structure extracts cleanly in cold water with extra surface area and contact time.'
          : 'Moderately dense structure extracts cleanly with a gentle thermal boost.',
        deltaSummary: isCold
          ? `-${grindShift} µm, +1h steep`
          : `+2°F, -${grindShift} µm, +${rShift} ratio`,
        evidenceTier: 'peer_reviewed',
        citation: 'UC Davis Coffee Center solubility model',
      });
      break;
    }
    case 'medium':
      reasons.push({
        factor: 'Roast Level (Medium)',
        summary: isCold
          ? 'Balanced baseline solubility with centered grind and 15h cold steep.'
          : 'Balanced baseline solubility with centered temp and grind.',
        detail:
          'Balanced bean porosity unlocks caramel sweetness and rounded acidity without scorching.',
        evidenceTier: 'peer_reviewed',
      });
      break;
    case 'medium_dark': {
      const grindShift = isEspresso ? 12 : 35;
      const rShift = isEspresso ? -0.15 : scaleRatio(-0.4);
      if (!isCold) tempF -= 5;
      grindUm += grindShift;
      addRatioDelta(rShift);
      reasons.push({
        factor: 'Roast Level (Medium-Dark)',
        summary: isCold
          ? 'Coarser grind & shorter cold steep (-1h) to prevent roasty over-extraction.'
          : 'Cooler water & coarser grind to prevent bitter over-extraction.',
        detail: isCold
          ? 'Expanded porous cell structure dissolves quickly even in cold water; coarsening and shortening steep time keeps cocoa notes smooth.'
          : 'Expanded porous cell structure extracts rapidly; lowering temperature suppresses harsh roast bitterness.',
        deltaSummary: isCold
          ? `+${grindShift} µm, ${rShift} ratio, -1h steep`
          : `-5°F, +${grindShift} µm, ${rShift} ratio`,
        evidenceTier: 'peer_reviewed',
        citation: 'Batali et al. (UC Davis)',
      });
      break;
    }
    case 'dark': {
      const grindShift = isEspresso ? 20 : 70;
      const rShift = isEspresso ? -0.3 : scaleRatio(-0.8);
      if (!isCold) tempF -= 10;
      grindUm += grindShift;
      addRatioDelta(rShift);
      needsGentleAgitation = true;
      reasons.push({
        factor: 'Roast Level (Dark)',
        summary: isCold
          ? 'Coarser grind, tighter ratio & shorter cold steep (-3h) to keep dark cocoa smooth without ashy bitterness.'
          : 'Much cooler water, coarser grind, tighter ratio & gentle agitation to tame ashy bitterness.',
        detail: isCold
          ? 'Brittle, highly porous dark-roasted beans dissolve bitter pyrolysis compounds quickly; a coarser grind and 12h steep preserve velvety chocolate sweetness.'
          : 'Brittle, highly porous dark-roasted beans dissolve bitter pyrolysis compounds fast at high temperature and shed extra fines.',
        deltaSummary: isCold
          ? `+${grindShift} µm, ${rShift} ratio, -3h steep`
          : `-10°F, +${grindShift} µm, ${rShift} ratio, gentle`,
        evidenceTier: 'peer_reviewed',
        citation: 'UC Davis Coffee Center roast porosity research',
      });
      break;
    }
    case 'unknown':
      reasons.push({
        factor: 'Roast Level (Unknown)',
        summary: 'Using balanced medium baseline until roast level is known.',
        detail: 'Select a roast level if visible on the bag for sharper calibration.',
        evidenceTier: 'craft_convention',
      });
      break;
  }

  // --- FACTOR 1B: Objective Agtron Spectrophotometry (Ground Color + Whole-vs-Ground Roast Delta Δ) ---
  if (
    coffee.agtronGround !== undefined &&
    Number.isFinite(coffee.agtronGround) &&
    coffee.agtronGround >= 20 &&
    coffee.agtronGround <= 105
  ) {
    const expectedGroundAgtron =
      coffee.roastLevel === 'light'
        ? 75
        : coffee.roastLevel === 'medium_light'
          ? 65
          : coffee.roastLevel === 'medium'
            ? 55
            : coffee.roastLevel === 'medium_dark'
              ? 45
              : coffee.roastLevel === 'dark'
                ? 35
                : 55;
    const agtronOffset = coffee.agtronGround - expectedGroundAgtron;
    if (Math.abs(agtronOffset) >= 6) {
      const agtronTempF = isCold
        ? 0
        : Number(clamp(agtronOffset * 0.12, -2.5, 2.5).toFixed(1));
      const agtronGrindUm = isEspresso
        ? Math.round(clamp(-agtronOffset * 0.35, -6, 6))
        : Math.round(clamp(-agtronOffset * 1.1, -18, 22));
      tempF += agtronTempF;
      grindUm += agtronGrindUm;
      reasons.push({
        factor: `Agtron Ground Color (${coffee.agtronGround} vs ${expectedGroundAgtron} expected)`,
        summary: isCold
          ? agtronOffset > 0
            ? 'Measured lighter internal color than bag label: fined grind for cold-water surface extraction.'
            : 'Measured darker internal color than bag label: coarsened grind to keep cold brew smooth.'
          : agtronOffset > 0
            ? 'Measured lighter internal color than bag label: boosted thermal and surface energy.'
            : 'Measured darker internal color than bag label: cooled and coarsened to prevent bitterness.',
        detail:
          'Near-infrared ground Agtron directly measures internal cellular caramelization and solubility beyond subjective roast labels.',
        deltaSummary: isCold
          ? `${agtronGrindUm >= 0 ? '+' : ''}${agtronGrindUm} µm`
          : `${agtronTempF >= 0 ? '+' : ''}${agtronTempF}°F, ${agtronGrindUm >= 0 ? '+' : ''}${agtronGrindUm} µm`,
        evidenceTier: 'peer_reviewed',
        citation: 'SCA Gourmet Agtron spectrophotometric roast-solubility scale',
      });
    }

    // Whole-vs-Ground Roast Delta (Δ = Ground - Whole): Δ >= 15 indicates scorched shell + dense underdeveloped core!
    if (
      coffee.agtronWhole !== undefined &&
      Number.isFinite(coffee.agtronWhole) &&
      coffee.agtronWhole >= 20 &&
      coffee.agtronWhole <= 105
    ) {
      const roastDelta = Number((coffee.agtronGround - coffee.agtronWhole).toFixed(1));
      if (roastDelta >= 15) {
        if (!isCold) tempF -= 1.5;
        needsGentleAgitation = true;
        warnings.push(
          isCold
            ? `Wide Agtron roast spread (Δ ${roastDelta}: Whole ${coffee.agtronWhole} vs Ground ${coffee.agtronGround}) indicates a darker exterior around a denser core; stir gently so brittle dark outer fines do not over-extract.`
            : `Wide Agtron roast spread (Δ ${roastDelta}: Whole ${coffee.agtronWhole} vs Ground ${coffee.agtronGround}) indicates a darker exterior around a denser core; lowered temp and agitation to avoid simultaneous bitter/sour extraction.`,
        );
        reasons.push({
          factor: `Agtron Roast Delta (Δ ${roastDelta})`,
          summary: isCold
            ? 'Gentle stirring to balance darker exterior against denser bean core in cold steep.'
            : 'Moderated heat & gentle flow to balance darker exterior against denser bean core.',
          detail:
            'A wide ground-minus-whole Agtron spread signals steep conductive roast gradients; brittle dark outer fines over-extract fast under aggressive handling.',
          deltaSummary: isCold ? 'gentle' : '-1.5°F, gentle',
          evidenceTier: 'physics_model',
        });
      }
    }
  }

  // --- FACTOR 2: Roast Date / Roast-Dependent CO2 Degassing (Smrke et al. 2018 J. Agric. Food Chem.) ---
  const co2 = computeCo2Freshness(
    coffee.roastDate,
    request.brewDate,
    coffee.isFrozen,
    coffee.freezeDaysOffset,
    coffee.roastLevel,
  );
  grindUm += isEspresso ? Math.round(co2.grindDeltaUm * 0.4) : co2.grindDeltaUm;
  addRatioDelta(isEspresso ? co2.ratioDelta * 0.25 : scaleRatio(co2.ratioDelta));
  if (co2.days !== null) {
    if (
      isEspresso &&
      (coffee.roastLevel === 'light' || coffee.roastLevel === 'medium_light') &&
      co2.days < 12
    ) {
      warnings.push(
        `Light-roast espresso at ${co2.days}d post-roast still traps stubborn CO₂ in dense cell walls (Smrke 2018); resting 12–21 days stabilizes 9-bar flow and cuts channeling.`,
      );
    } else if (co2.stage === 'peak_degas') {
      warnings.push(
        isCold
          ? `Ultra-fresh beans (${co2.days}d post-roast): high CO₂ creates buoyant bubbles, so stir grounds twice in the first minute to release gas during cold steeping.`
          : isEspresso
            ? `Ultra-fresh beans (${co2.days}d post-roast): high CO₂ increases crema foaming and puck channeling, so use gentle pre-infusion or rest a few extra days.`
            : `Ultra-fresh beans (${co2.days}d post-roast): high CO₂ can cause bubbly uneven extraction, so bloom was extended to ${co2.bloomTimeS}s.`,
      );
    } else if (co2.stage === 'aged') {
      warnings.push(
        `Aged beans (${co2.days}d post-roast): tightened ratio & fined grind to recover body and sweetness.`,
      );
    }
    const stageText = co2.stage.replace('_', ' ');
    reasons.push({
      factor: `Freshness & CO₂ (${co2.days}d post-roast)`,
      summary: isCold
        ? co2.stage === 'peak_degas' || co2.stage === 'fresh'
          ? `Cold steep degassing (${stageText}): stir thoroughly at start so trapped CO₂ escapes cleanly (no hot bloom required).`
          : co2.stage === 'aged'
            ? `Aged beans (${stageText}): fined grind & tightened ratio to restore cold-steep sweetness and body.`
            : `Prime degassing window for calm cold-water immersion without excess gas float.`
        : isEspresso
          ? co2.stage === 'peak_degas' || co2.stage === 'fresh'
            ? `High trapped CO₂ (${stageText}): gentle pre-infusion & rested puck flow keep 9-bar shots stable.`
            : co2.stage === 'aged'
              ? `Low residual CO₂ (${stageText}): tightened grind & ratio to maintain 9-bar puck resistance and crema.`
              : `Prime espresso degassing window for steady 9-bar flow and silky crema.`
          : `Bloom scaled to ${co2.bloomMultiplier}× dose for ${co2.bloomTimeS}s (${stageText}).`,
      detail: isCold
        ? co2.stage === 'peak_degas' || co2.stage === 'fresh'
          ? 'Freshly roasted grounds trap CO₂ pockets that cause crust floating during cold steeping; a thorough initial stir wets every particle evenly.'
          : co2.stage === 'aged'
            ? 'Minimal CO₂ remains; a slightly finer grind and tighter concentrate ratio rebuild aromatic punch.'
            : 'Beans are in their prime degassing window for balanced, smooth cold-water extraction.'
        : isEspresso
          ? co2.stage === 'peak_degas' || co2.stage === 'fresh'
            ? 'Trapped CO₂ gas resists pressurized water permeation and accelerates channeling under 9 bar (Smrke 2018).'
            : co2.stage === 'aged'
              ? 'Degas-depleted beans offer less hydraulic resistance under 9 bar, requiring finer grind to preserve target shot time.'
              : 'Balanced residual CO₂ delivers stable 9-bar hydraulic resistance and tight crema.'
          : co2.stage === 'peak_degas' || co2.stage === 'fresh'
            ? 'High trapped CO₂ creates buoyant gas pockets; larger, longer bloom clears gas so main pours extract evenly.'
            : co2.stage === 'aged'
              ? 'Minimal CO₂ remains; shorter bloom, finer grind, and slightly tighter ratio rebuild cup vibrancy.'
              : 'Beans are in their prime degassing window for balanced extraction.',
      deltaSummary: isCold
        ? co2.grindDeltaUm !== 0
          ? `${co2.grindDeltaUm > 0 ? '+' : ''}${co2.grindDeltaUm} µm (cold steep)`
          : 'Cold steep baseline'
        : isEspresso
          ? co2.grindDeltaUm !== 0
            ? `${Math.round(co2.grindDeltaUm * 0.4)} µm (puck resistance)`
            : 'Prime espresso window'
          : `Bloom ${co2.bloomMultiplier}× / ${co2.bloomTimeS}s`,
      evidenceTier: 'peer_reviewed',
      citation: 'Smrke et al. (2018, 2024) CO₂ degassing kinetics',
    });
  }

  // --- FACTOR 3: Processing Method (Regime-Scaled Fines & Cellular Permeability) ---
  switch (coffee.process) {
    case 'honey': {
      const grindShift = isEspresso ? 6 : Math.round(15 * finesScale);
      if (!isCold) tempF -= 2;
      grindUm += grindShift;
      reasons.push({
        factor: 'Process (Honey)',
        summary: isCold
          ? 'Slightly coarser grind for mucilage-rich sweetness in cold immersion.'
          : 'Slightly cooler & coarser for mucilage-rich sweetness.',
        detail: 'Residual fruit mucilage raises surface solubility, extracting sweet notes earlier.',
        deltaSummary: isCold ? `+${grindShift} µm` : `-2°F, +${grindShift} µm`,
        evidenceTier: 'physics_model',
      });
      break;
    }
    case 'natural': {
      const grindShift = isEspresso ? 10 : Math.round(28 * finesScale);
      if (!isCold) tempF -= 3;
      grindUm += grindShift;
      reasons.push({
        factor: 'Process (Natural)',
        summary: isCold
          ? 'Coarser grind for porous fruit-dried beans in cold immersion.'
          : 'Cooler water & coarser grind for porous fruit-dried beans.',
        detail:
          'Whole-cherry drying increases bean porosity and soluble fruit sugars, making naturals extract faster and shed more fines (scaled by filtration regime).',
        deltaSummary: isCold ? `+${grindShift} µm` : `-3°F, +${grindShift} µm`,
        evidenceTier: 'physics_model',
      });
      break;
    }
    case 'thermal_shock': {
      const grindShift = isEspresso ? 14 : Math.round(42 * finesScale);
      if (!isCold) tempF -= 5;
      grindUm += grindShift;
      needsGentleAgitation = true;
      reasons.push({
        factor: 'Process (Thermal Shock)',
        summary: isCold
          ? 'Coarser grind & gentle handling for high-permeability thermal-shock washed beans.'
          : 'Lower temp, coarser grind & gentle pours for high-permeability thermal-shock washed beans.',
        detail:
          'Alternating hot-and-cold water thermal shockwaves during washed processing open micro-pores and seal delicate aromatics without anaerobic funk, so gentler extraction preserves crisp fruit clarity.',
        deltaSummary: isCold
          ? `+${grindShift} µm, gentle`
          : `-5°F, +${grindShift} µm, gentle agitation`,
        evidenceTier: 'physics_model',
      });
      break;
    }
    case 'anaerobic':
    case 'carbonic':
    case 'co_ferment': {
      const grindShift = isEspresso ? 14 : Math.round(42 * finesScale);
      if (!isCold) tempF -= 5;
      grindUm += grindShift;
      needsGentleAgitation = true;
      const fermentLabel =
        coffee.process === 'anaerobic'
          ? 'Anaerobic'
          : coffee.process === 'carbonic'
            ? 'Carbonic Maceration'
            : 'Co-Ferment';
      reasons.push({
        factor: `Process (${fermentLabel})`,
        summary: isCold
          ? 'Coarser grind & gentle stir to keep fermented lots juicy rather than boozy in cold steep.'
          : 'Lower temp, coarser grind & gentle pours to keep ferments juicy rather than boozy.',
        detail:
          'Extended fermentation breaks down cell walls and concentrates volatile esters, so aggressive extraction quickly turns astringent.',
        deltaSummary: isCold
          ? `+${grindShift} µm, gentle`
          : `-5°F, +${grindShift} µm, gentle agitation`,
        evidenceTier: 'physics_model',
      });
      break;
    }
    case 'wet_hulled': {
      const grindShift = isEspresso ? 12 : Math.round(35 * finesScale);
      if (!isCold) tempF -= 4;
      grindUm += grindShift;
      needsGentleAgitation = true;
      reasons.push({
        factor: 'Process (Wet-Hulled / Giling Basah)',
        summary: isCold
          ? 'Coarser grind & shorter cold steep (-1h) for spongy, fast-extracting Indonesian structure.'
          : 'Cooler, coarser & gentler for spongy, fast-extracting Indonesian structure.',
        detail: 'High-moisture hulling leaves a porous cellular matrix that over-extracts easily.',
        deltaSummary: isCold
          ? `+${grindShift} µm, -1h steep, gentle`
          : `-4°F, +${grindShift} µm, gentle`,
        evidenceTier: 'physics_model',
      });
      break;
    }
    case 'washed':
      reasons.push({
        factor: 'Process (Washed)',
        summary: 'Clean, intact cell structure with baseline extraction kinetics.',
        detail: 'Washed coffees tolerate full extraction cleanly, rewarding clarity.',
        evidenceTier: 'physics_model',
      });
      break;
    default:
      break;
  }

  // --- FACTOR 4: Elevation / Bean Density ---
  const effElevClass =
    coffee.elevationM !== undefined && coffee.elevationM > 0
      ? classifyElevationMeters(coffee.elevationM)
      : coffee.elevationClass;

  if (effElevClass === 'very_high') {
    const grindShift = isEspresso ? 6 : 16;
    if (!isCold) tempF += 2;
    grindUm -= grindShift;
    if (coffee.process === 'washed') wantsActiveAgitation = true;
    reasons.push({
      factor: `Elevation (${coffee.elevationM ? `${coffee.elevationM}m` : 'Very High'})`,
      summary: isCold
        ? 'Finer grind for ultra-dense high-altitude beans in cold water.'
        : 'Warmer & finer for ultra-dense high-altitude beans.',
      detail: 'Slow high-altitude cherry maturation yields hard, dense seeds with tightly packed organic acids.',
      deltaSummary: isCold ? `-${grindShift} µm` : `+2°F, -${grindShift} µm`,
      evidenceTier: 'physics_model',
    });
  } else if (effElevClass === 'high') {
    const grindShift = isEspresso ? 3 : 8;
    if (!isCold) tempF += 1;
    grindUm -= grindShift;
    if (coffee.process === 'washed') wantsActiveAgitation = true;
    reasons.push({
      factor: `Elevation (${coffee.elevationM ? `${coffee.elevationM}m` : 'High'})`,
      summary: isCold
        ? 'Slightly finer grind for dense high-grown seed structure.'
        : 'Slight boost for dense high-grown seed structure.',
      detail: 'High-grown specialty beans benefit from slightly higher extraction to open floral/fruit complexity.',
      deltaSummary: isCold ? `-${grindShift} µm` : `+1°F, -${grindShift} µm`,
      evidenceTier: 'physics_model',
    });
  } else if (effElevClass === 'low') {
    const grindShift = isEspresso ? 6 : 18;
    if (!isCold) tempF -= 2;
    grindUm += grindShift;
    reasons.push({
      factor: `Elevation (${coffee.elevationM ? `${coffee.elevationM}m` : 'Lower'})`,
      summary: isCold
        ? 'Coarser grind for softer low-elevation beans.'
        : 'Gentler temp & coarser grind for softer low-elevation beans.',
      detail: 'Lower-grown beans are softer and extract faster with less extraction energy.',
      deltaSummary: isCold ? `+${grindShift} µm` : `-2°F, +${grindShift} µm`,
      evidenceTier: 'physics_model',
    });
  }

  // --- FACTOR 5: Three-Tier Specialty Decaf Chemistry (CO2 vs EA Sugarcane vs Swiss/Mountain Water — Liang et al. 2021) ---
  if (coffee.decaf) {
    const isCo2Decaf = coffee.decafProcess === 'co2';
    const isEaDecaf = coffee.decafProcess === 'ea_sugarcane';
    if (!isCo2Decaf) {
      needsGentleAgitation = true;
    }
    const tempDrop = isCo2Decaf ? 2 : isEaDecaf ? 3 : 4;
    if (!isCold) tempF -= tempDrop;

    let decafGrindShift: number;
    if (isEspresso) {
      decafGrindShift = isCo2Decaf ? -6 : isEaDecaf ? -10 : -12; // Brittle decaf puck runs fast under 9 bar
    } else if (method.extractionPhysics === 'percolation' && isPaperFilter) {
      decafGrindShift = isCo2Decaf ? 20 : isEaDecaf ? 40 : 58; // CO2 preserves structure; SWP sheds most fines!
    } else if (method.extractionPhysics === 'immersion') {
      decafGrindShift = isCo2Decaf ? 10 : isEaDecaf ? 18 : 26;
    } else {
      decafGrindShift = isCo2Decaf ? 14 : isEaDecaf ? 30 : 44; // Hybrid / metal / moka
    }
    grindUm += decafGrindShift;
    const baseRatioDrop = isCo2Decaf ? -0.3 : isEaDecaf ? -0.5 : -0.6;
    const rShift = isEspresso
      ? isCo2Decaf
        ? -0.05
        : -0.1
      : scaleRatio(baseRatioDrop);
    addRatioDelta(rShift);
    const decafName =
      coffee.decafProcess === 'co2'
        ? 'Supercritical CO₂'
        : coffee.decafProcess === 'ea_sugarcane'
          ? 'EA Sugarcane'
          : coffee.decafProcess === 'swiss_water'
            ? 'Swiss Water'
            : coffee.decafProcess === 'mountain_water'
              ? 'Mountain Water'
              : coffee.decafProcess === 'methylene_chloride'
                ? 'Methylene Chloride'
                : 'Decaffeinated';
    reasons.push({
      factor: `Decaf (${decafName})`,
      summary: isCold
        ? isCo2Decaf
          ? 'Light cold-steep decaf moderation: Supercritical CO₂ preserves cellular matrix closest to regular Arabica.'
          : 'Coarser grind, tighter ratio & shorter cold steep (-1h) to manage brittle decaf solubility.'
        : isEspresso
          ? `Cooler temp & finer puck grind (${decafGrindShift} µm) to hold 9-bar resistance on ${decafName} decaf.`
          : isCo2Decaf
            ? 'Light decaf adjustment: Supercritical CO₂ preserves cellular matrix closest to regular Arabica.'
            : 'Coarser grind, cooler water, tighter ratio & gentle pours to manage brittle decaf fines.',
      detail: isCo2Decaf
        ? 'Supercritical CO₂ selectively extracts caffeine with minimal water-soaking cell damage, producing far fewer choking micro-fines than water-leached decafs.'
        : isEaDecaf
          ? 'Steam-opened EA Sugarcane decaf retains sweet cane esters and moderate porosity; coarsening and moderating extraction keeps sweetness clean.'
          : 'Water-processed decaf (Swiss Water / Mountain Water) weakens cell walls and sheds extra micro-fines that extract fast and clog gravity paper filters.',
      deltaSummary: isEspresso
        ? `-${tempDrop}°F, ${decafGrindShift} µm, ${rShift} ratio`
        : isCold
          ? `+${decafGrindShift} µm, ${rShift} ratio, -1h steep`
          : `-${tempDrop}°F, +${decafGrindShift} µm, ${rShift} ratio`,
      evidenceTier: 'peer_reviewed',
      citation: 'Liang et al. (2021) decaf extraction & brittle fines hydraulics',
    });
  }

  // --- FACTOR 6A: Coffee Species (Arabica, Robusta, Blend, Liberica, Excelsa) ---
  if (coffee.species === 'robusta' || coffee.species === 'blend') {
    const grindShift = isEspresso ? 10 : 25;
    const rShift = isEspresso ? -0.15 : scaleRatio(-0.5);
    if (!isCold) tempF -= 5;
    grindUm += grindShift;
    addRatioDelta(rShift);
    reasons.push({
      factor: `Species (${coffee.species === 'robusta' ? 'Robusta' : 'Arabica/Robusta Blend'})`,
      summary: isCold
        ? 'Coarser grind & tighter ratio to highlight chocolate body and curb chlorogenic bitterness.'
        : 'Cooler water & tighter ratio to highlight chocolate body and curb chlorogenic bitterness.',
      detail: 'Robusta contains nearly double the caffeine and chlorogenic acids of Arabica.',
      deltaSummary: isCold
        ? `+${grindShift} µm, ${rShift} ratio`
        : `-5°F, +${grindShift} µm, ${rShift} ratio`,
      evidenceTier: 'peer_reviewed',
    });
  } else if (coffee.species === 'liberica' || coffee.species === 'excelsa') {
    const grindShift = isEspresso ? 8 : 24;
    if (!isCold) tempF += 2;
    grindUm -= grindShift;
    extraBloomTimeS += 15;
    extraDrawdownTimeS += 15;
    wantsActiveAgitation = true;
    const speciesLabel =
      coffee.species === 'excelsa'
        ? 'Excelsa / C. liberica var. dewevrei'
        : 'Liberica / C. liberica';
    reasons.push({
      factor: `Species (${speciesLabel})`,
      summary: isCold
        ? 'Finer grind & +1h longer cold steep to penetrate thick fibrous cell walls.'
        : 'Warmer water, finer grind & +15s hydration to penetrate thick fibrous cell walls.',
      detail:
        `${speciesLabel} produces large, dense, woody seeds that under-extract sourly without extra extraction energy and contact time.`,
      deltaSummary: isCold
        ? `-${grindShift} µm, +1h steep`
        : `+2°F, -${grindShift} µm, +15s bloom/contact`,
      evidenceTier: 'physics_model',
      citation: 'Coffea liberica / var. dewevrei cellular wall porosity & solubility literature',
    });
  }

  // --- FACTOR 6B: Varietal & Cultivar Seed-Fracture Physics (Zero Placebo!) ---
  const varietalPhysics = classifyVarietalPhysics(coffee.varietal, coffee.origin);
  if (varietalPhysics.profile === 'gesha_delicate') {
    const rShift = isEspresso ? 0.1 : scaleRatio(0.3);
    if (!isCold) tempF -= 1.5;
    addRatioDelta(rShift);
    needsGentleAgitation = true;

    let ethFinesUm = 0;
    let ethDragS = 0;
    if (varietalPhysics.isEthiopianFinesProne) {
      if (method.extractionPhysics === 'percolation' && isPaperFilter) {
        ethFinesUm = 22;
        ethDragS = 10;
      } else if (isGravityDrainHybrid) {
        ethFinesUm = 12;
        ethDragS = 6;
      }
      grindUm += ethFinesUm;
      extraDrawdownTimeS += ethDragS;
    }

    const deltas: string[] = [];
    if (!isCold) deltas.push('-1.5°F');
    if (ethFinesUm > 0) deltas.push(`+${ethFinesUm} µm fines guard`);
    deltas.push(`+${rShift} ratio`);
    deltas.push('gentle');
    reasons.push({
      factor: `Cultivar (${varietalPhysics.matchedTerm ?? 'Gesha / Delicate'})`,
      summary: isCold
        ? 'Wider clarity ratio & calm immersion preserve delicate floral aromatics in cold brew.'
        : ethFinesUm > 0
          ? 'Wider clarity ratio, gentler heat, low agitation & Ethiopian fines guard for clean florals.'
          : 'Wider clarity ratio, gentler heat & low agitation to showcase delicate floral aromatics.',
      detail:
        ethFinesUm > 0
          ? 'Aromatic Ethiopian-lineage landraces (incl. DNA-verified Pink Bourbon & Chiroso) pair high floral clarity with a brittle 30–40 µm micro-fines fracture tail that benefits from calm pours and fines protection.'
          : 'Aromatic landraces (Gesha, Sidra, Stenophylla) shine at slightly higher brew ratios without high-turbulence astringency.',
      deltaSummary: deltas.join(', '),
      evidenceTier: 'physics_model',
      citation: 'Jonathan Gagné (Coffee Ad Astra); Montagnon / RD2 Vision (2023) landrace genomics',
    });
  } else if (varietalPhysics.profile === 'eugenioides_sweet') {
    const grindShift = isEspresso ? 6 : 16;
    const rShift = isEspresso ? -0.15 : scaleRatio(-0.6);
    if (!isCold) tempF -= 5;
    grindUm += grindShift;
    addRatioDelta(rShift);
    needsGentleAgitation = true;
    reasons.push({
      factor: 'Species / Varietal (Coffea eugenioides)',
      summary: isCold
        ? 'Tighter ratio, coarser grind & gentle immersion concentrate Eugenioides’ marshmallow/cereal-milk sweetness.'
        : 'Tighter ~1:15 ratio, cooler water (-5°F) & slightly coarser grind protect ultra-low-caffeine Eugenioides sweetness.',
      detail:
        'Coffea eugenioides (~0.3–0.6% caffeine, diploid parent of Arabica; Matt Winton 2021 WBrC) has virtually zero bitter alkaloids and lower seed density, so standard 1:17 high-heat pours wash out its delicate sugars.',
      deltaSummary: isCold
        ? `+${grindShift} µm, ${rShift} ratio, gentle`
        : `-5°F, +${grindShift} µm, ${rShift} ratio, gentle`,
      evidenceTier: 'physics_model',
      citation: 'Matt Winton (2021 World Brewers Cup) & Coffea eugenioides extraction chemistry',
    });
  } else if (varietalPhysics.profile === 'ethiopian_heirloom') {
    let finesUm = 0;
    let dragS = 0;
    const tempBump = isCold ? 0 : 1;
    if (method.extractionPhysics === 'percolation' && isPaperFilter) {
      finesUm = 22;
      dragS = 10;
      needsGentleAgitation = true;
    } else if (isGravityDrainHybrid) {
      finesUm = 12;
      dragS = 6;
      needsGentleAgitation = true;
    }
    grindUm += finesUm;
    extraDrawdownTimeS += dragS;
    tempF += tempBump;

    if (finesUm > 0 || tempBump > 0) {
      const deltas: string[] = [];
      if (tempBump > 0) deltas.push(`+${tempBump}°F`);
      if (finesUm > 0) {
        deltas.push(`+${finesUm} µm`);
        deltas.push(`+${dragS}s`);
        deltas.push('gentle');
      }
      const isNonPaperPercolation = isGravityFilter && !isPaperFilter;
      reasons.push({
        factor: `Cultivar (${varietalPhysics.matchedTerm ?? 'Ethiopian Heirloom'})`,
        summary:
          finesUm > 0
            ? 'Coarser grind & gentle pours prevent dense Ethiopian heirloom fines from choking paper.'
            : isNonPaperPercolation
              ? 'Slight thermal boost for dense Ethiopian landrace seeds (non-paper filter passes aromatic oils & drains faster without paper-pore clogging).'
              : 'Slight thermal boost for dense Ethiopian landrace seeds (zero clogging penalty in immersion/pressure).',
        detail:
          finesUm > 0
            ? 'Dense, brittle Ethiopian heirloom seeds fracture with a heavy micro-fines tail that migrates into paper pores unless coarsened and poured calmly.'
            : isNonPaperPercolation
              ? 'Through cloth or metal mesh on a gravity dripper, Ethiopian heirloom micro-fines pass cleanly without stalling paper pores, preserving aromatic oils and brisk flow.'
              : 'In full-immersion or pressurized extraction, Ethiopian heirloom micro-fines do not stall gravity paper flow.',
        deltaSummary: deltas.join(', '),
        evidenceTier: 'physics_model',
        citation: 'Jonathan Gagné, The Physics of Filter Coffee (Ethiopian fines migration)',
      });
    } else {
      reasons.push({
        factor: `Cultivar (${varietalPhysics.matchedTerm ?? 'Ethiopian Heirloom'})`,
        summary: 'Neutral baseline for cold immersion (heirloom fines do not stall cold steeping).',
        detail: 'No grind or temperature shift needed during long cold-water immersion.',
        deltaSummary: 'Baseline (0 shift)',
        evidenceTier: 'physics_model',
      });
    }
  } else if (varietalPhysics.profile === 'sl_kenyan') {
    const grindShift = isEspresso ? 4 : 12;
    const rShift = isEspresso ? 0.1 : scaleRatio(0.2);
    if (!isCold) tempF += 1;
    grindUm -= grindShift;
    addRatioDelta(rShift);
    wantsActiveAgitation = true;
    reasons.push({
      factor: `Cultivar (${varietalPhysics.matchedTerm ?? 'Kenyan SL'})`,
      summary: isCold
        ? 'Finer grind & wider ratio to balance intense blackcurrant phosphoric/malic acidity in cold brew.'
        : 'Warmer, finer & wider extraction to balance intense blackcurrant phosphoric/malic acidity.',
      detail:
        'SL28/SL34 cultivars carry high organic acid loads; extracting deeper dissolves balancing sugars for juicy sweetness.',
      deltaSummary: isCold
        ? `-${grindShift} µm, +${rShift} ratio`
        : `+1°F, -${grindShift} µm, +${rShift} ratio`,
      evidenceTier: 'physics_model',
    });
  } else if (varietalPhysics.profile === 'giant_bean') {
    const grindShift =
      method.extractionPhysics === 'percolation' && isPaperFilter
        ? 16
        : isGravityDrainHybrid
          ? 8
          : 0;
    grindUm += grindShift;
    extraBloomTimeS += 5;
    needsGentleAgitation = true;
    const deltas: string[] = [];
    if (grindShift > 0) deltas.push(`+${grindShift} µm`);
    deltas.push(isCold ? 'gentle' : '+5s bloom', ...(isCold ? [] : ['gentle']));
    reasons.push({
      factor: `Cultivar (${varietalPhysics.matchedTerm ?? 'Pacamara / Maragogype'})`,
      summary: isCold
        ? 'Gentle initial stir for oversized, uneven-density Pacamara/Maragogype seeds.'
        : 'Extra bloom hydration & calmer flow to prevent channeling in oversized, uneven-density beans.',
      detail:
        'Large-seeded Pacamara and Maragogype lots grind with a broader particle spread; gentler extraction stabilizes cup clarity.',
      deltaSummary: deltas.join(', '),
      evidenceTier: 'physics_model',
    });
  } else if (varietalPhysics.profile === 'laurina_delicate') {
    if (!isCold) tempF -= 3;
    needsGentleAgitation = true;
    reasons.push({
      factor: `Cultivar (${varietalPhysics.matchedTerm ?? 'Laurina / Bourbon Pointu'})`,
      summary: isCold
        ? 'Gentle immersion protects naturally low-caffeine Laurina’s delicate sweet aromatics.'
        : 'Cooler water & gentle pours protect naturally low-caffeine Laurina’s delicate sweet aromatics.',
      detail:
        'Laurina (~0.6% caffeine) carries fragile papaya/fig volatiles that flatten or turn papery under aggressive extraction.',
      deltaSummary: isCold ? 'gentle' : '-3°F, gentle',
      evidenceTier: 'physics_model',
    });
  } else if (varietalPhysics.profile === 'monsooned_porous') {
    const grindShift = isEspresso ? 10 : Math.round(32 * finesScale);
    const rShift = isEspresso ? -0.1 : scaleRatio(-0.3);
    if (!isCold) tempF -= 4;
    grindUm += grindShift;
    addRatioDelta(rShift);
    needsGentleAgitation = true;
    reasons.push({
      factor: `Origin Process (${varietalPhysics.matchedTerm ?? 'Monsooned Malabar'})`,
      summary: isCold
        ? 'Coarser grind & tighter ratio for swollen, ultra-porous monsoon-aged beans.'
        : 'Cooler water, coarser grind & tighter ratio for swollen, ultra-porous monsoon-aged beans.',
      detail:
        'Months of monsoon humidity swell Indian Malabar beans into exceptionally soft, low-density, low-acid structures that over-extract muddy/woody fast.',
      deltaSummary: isCold
        ? `+${grindShift} µm, ${rShift} ratio, gentle`
        : `-4°F, +${grindShift} µm, ${rShift} ratio, gentle`,
      evidenceTier: 'physics_model',
    });
  } else if (varietalPhysics.profile === 'yemen_terrace') {
    const tempBump = isCold ? 0 : 1.5;
    tempF += tempBump;
    if (tempBump > 0) {
      reasons.push({
        factor: `Terroir (${varietalPhysics.matchedTerm ?? 'Yemen Mountain Terrace'})`,
        summary: 'Slight thermal boost (+1.5°F) to penetrate dense, dry-farmed Yemeni mountain seeds.',
        detail:
          'High-elevation rugged terraced Yemeni naturals remain unusually dense despite whole-cherry drying, benefiting from steady heat to unlock spice and cocoa.',
        deltaSummary: `+${tempBump}°F`,
        evidenceTier: 'physics_model',
      });
    }
  } else if (coffee.varietal && coffee.varietal.trim().length > 0) {
    reasons.push({
      factor: `Cultivar (${coffee.varietal.trim()})`,
      summary: 'Neutral baseline: standard Arabica seed-fracture profile (no directional shift).',
      detail: 'Standard Arabica cultivars follow the core roast, process, and elevation physics directly.',
      deltaSummary: 'Baseline (0 shift)',
      evidenceTier: 'physics_model',
    });
  }

  // --- FACTOR 6C: Extraction-Order Flavor Goal from Bag Tasting Notes (Zero Placebo!) ---
  const flavorGoal = classifyFlavorExtractionGoal(
    coffee.bagNotes,
    coffee.bagNotesRaw,
  );
  if (flavorGoal.goal === 'floral_clarity') {
    const grindShift =
      method.extractionPhysics === 'percolation' || isGravityDrainHybrid ? 8 : 4;
    const rShift = isEspresso ? 0.1 : scaleRatio(0.35);
    if (!isCold) tempF -= 2;
    grindUm += grindShift;
    addRatioDelta(rShift);
    needsGentleAgitation = true;
    reasons.push({
      factor: `Flavor Extraction Goal (${flavorGoal.matchedNotes.slice(0, 3).join(', ')})`,
      summary: isCold
        ? 'Floral & Tea-Like Clarity: wider ratio and coarser grind keep cold-steeped floral aromatics transparent.'
        : flavorGoal.summary,
      detail:
        'Volatile floral monoterpenes (linalool, geraniol) lose transparency under aggressive extraction; wider ratio and calm handling keep aromatics clean.',
      deltaSummary: isCold
        ? `+${grindShift} µm, +${rShift} ratio, gentle`
        : `-2°F, +${grindShift} µm, +${rShift} ratio, gentle`,
      evidenceTier: 'physics_model',
    });
  } else if (flavorGoal.goal === 'boozy_ferment') {
    const grindShift = isEspresso ? 6 : 18;
    if (!isCold) tempF -= 2.5;
    grindUm += grindShift;
    needsGentleAgitation = true;
    reasons.push({
      factor: `Flavor Extraction Goal (${flavorGoal.matchedNotes.slice(0, 3).join(', ')})`,
      summary: isCold
        ? 'Clean Ferment & Spice Balance: coarser grind and gentle cold immersion keep ester-rich lots juicy instead of boozy.'
        : flavorGoal.summary,
      detail:
        'Ferment-forward esters and spice phenolics extract fast; moderating extraction prevents harsh boozy bite.',
      deltaSummary: isCold
        ? `+${grindShift} µm, gentle`
        : `-2.5°F, +${grindShift} µm, gentle`,
      evidenceTier: 'physics_model',
    });
  } else if (flavorGoal.goal === 'bright_fruit') {
    const grindShift = isEspresso ? 4 : 12;
    const rShift = isEspresso ? 0.1 : scaleRatio(0.2);
    if (!isCold) tempF += 1.5;
    grindUm -= grindShift;
    addRatioDelta(rShift);
    wantsActiveAgitation = true;
    reasons.push({
      factor: `Flavor Extraction Goal (${flavorGoal.matchedNotes.slice(0, 3).join(', ')})`,
      summary: isCold
        ? 'Bright Fruit & Sugar Balance: finer cold-steep grind and wider ratio dissolve balancing sugars against fruit acids.'
        : flavorGoal.summary,
      detail:
        'Bright organic acids dissolve early; pushing extraction slightly deeper brings slower-dissolving sugars into balance against citrus/berry acidity.',
      deltaSummary: isCold
        ? `-${grindShift} µm, +${rShift} ratio`
        : `+1.5°F, -${grindShift} µm, +${rShift} ratio`,
      evidenceTier: 'physics_model',
    });
  } else if (flavorGoal.goal === 'chocolate_body') {
    const grindShift = isEspresso ? 3 : 6;
    const rShift = isEspresso ? -0.1 : scaleRatio(-0.4);
    if (!isCold) tempF -= 1.5;
    grindUm += grindShift;
    addRatioDelta(rShift);
    reasons.push({
      factor: `Flavor Extraction Goal (${flavorGoal.matchedNotes.slice(0, 3).join(', ')})`,
      summary: isCold
        ? 'Plush Chocolate & Nutty Body: tighter ratio and slightly coarser grind build syrupy cold-brew sweetness.'
        : flavorGoal.summary,
      detail:
        'Tighter ratio lifts tactile body while slightly moderated extraction stops late bitter phenylindanes from drying out cocoa sweetness.',
      deltaSummary: isCold
        ? `+${grindShift} µm, ${rShift} ratio`
        : `-1.5°F, +${grindShift} µm, ${rShift} ratio`,
      evidenceTier: 'physics_model',
    });
  } else if (coffee.bagNotes.length > 0) {
    reasons.push({
      factor: 'Flavor Extraction Goal (Balanced Notes)',
      summary: flavorGoal.summary,
      detail:
        `Bag notes (${coffee.bagNotes.slice(0, 3).join(', ')}) span balanced sweetness and acidity, keeping core extraction physics centered with zero artificial bias.`,
      deltaSummary: 'Baseline (0 shift)',
      evidenceTier: 'physics_model',
    });
  }

  // --- FACTOR 7A: Independent Two-Axis Water Chemistry (GH Binding + KH Alkalinity Buffering) ---
  const waterProfile = request.waterProfile ?? getWaterProfile('sca_ideal');
  const isLightAcidityRoast =
    coffee.roastLevel === 'light' || coffee.roastLevel === 'medium_light';
  let waterGrindDelta = 0;
  let waterTempDelta = 0;
  const waterAxisNotes: string[] = [];

  // Axis 1: Total Hardness (GH — Mg²⁺ / Ca²⁺ flavor-compound binding, Hendon et al. 2014)
  if (waterProfile.ghPpm <= 30) {
    const ghUm = isEspresso ? -6 : isCold ? -28 : -20;
    waterGrindDelta += ghUm;
    waterAxisNotes.push(
      `Low hardness (${waterProfile.ghPpm} ppm GH) extracts fewer flavor-binding ions (${ghUm} µm finer)`,
    );
  } else if (waterProfile.ghPpm >= 130) {
    const ghUm = isEspresso ? 1 : 4;
    waterGrindDelta += ghUm;
    waterAxisNotes.push(
      `High mineral hardness (${waterProfile.ghPpm} ppm GH) builds heavy body (+${ghUm} µm moderation)`,
    );
  }

  // Axis 1B: Cation Speciation (Mg²⁺ vs Ca²⁺ binding affinity — Hendon et al. 2014 J. Agric. Food Chem.)
  let cationSpeciationNote = '';
  if (waterProfile.mgPpm !== undefined && waterProfile.caPpm !== undefined) {
    const mgGh = waterProfile.mgPpm * 4.116;
    const caGh = waterProfile.caPpm * 2.497;
    const totalSpecGh = mgGh + caGh;
    if (totalSpecGh > 0) {
      const mgShare = mgGh / totalSpecGh;
      const mgPct = Math.round(mgShare * 100);
      const caPct = 100 - mgPct;
      cationSpeciationNote = `Mineral breakout: ${waterProfile.mgPpm} mg/L Mg²⁺ (${mgPct}% GH, binds bright fruity/floral aromatics) vs ${waterProfile.caPpm} mg/L Ca²⁺ (${caPct}% GH, rounds creamy body)`;
      if (waterProfile.ghPpm > 30 && mgShare >= 0.72) {
        const mgShift = isEspresso ? 1 : 2;
        waterGrindDelta += mgShift;
        waterAxisNotes.push(
          `${cationSpeciationNote}; Mg²⁺-dominant binding (+${mgShift} µm cleaner)`,
        );
      } else if (waterProfile.ghPpm > 30 && mgShare <= 0.28) {
        const caShift = isEspresso ? -1 : -2;
        waterGrindDelta += caShift;
        waterAxisNotes.push(
          `${cationSpeciationNote}; Ca²⁺-heavy rounding (${caShift} µm to preserve sparkle)`,
        );
      } else {
        waterAxisNotes.push(cationSpeciationNote);
      }
    }
  }

  // Axis 2: Carbonate Alkalinity (KH — HCO₃⁻ organic acid buffering, Colonna-Dashwood & Hendon 2015)
  // Always evaluated INDEPENDENTLY of GH (catches ion-exchange softened water: low GH + high KH!)
  if (waterProfile.khPpm > 40) {
    const khExcess = waterProfile.khPpm - 40;
    const rawUm = Math.round(clamp(khExcess * 0.25, 1, 20));
    const khUm = -(
      isEspresso
        ? Math.max(1, Math.round(rawUm * 0.35))
        : isCold
          ? Math.round(rawUm * 1.5)
          : rawUm
    );
    const lightAcidityExtraF =
      !isCold && isLightAcidityRoast && waterProfile.khPpm >= 65 ? 0.4 : 0;
    const khTempF = isCold
      ? 0
      : Number((clamp(khExcess * 0.03, 0.2, 2.0) + lightAcidityExtraF).toFixed(1));
    waterGrindDelta += khUm;
    waterTempDelta += khTempF;
    waterAxisNotes.push(
      `Elevated alkalinity (${waterProfile.khPpm} ppm KH) buffers organic acids (${khTempF > 0 ? `+${khTempF}°F, ` : ''}${khUm} µm)`,
    );
    if (waterProfile.khPpm >= 80) {
      warnings.push(
        `High water alkalinity (${waterProfile.khPpm} ppm KH) can mute bright acidity; consider filtered or remineralized water.`,
      );
    }
  } else if (waterProfile.khPpm < 40) {
    const khBelow = 40 - waterProfile.khPpm;
    const rawUm = Math.round(clamp(khBelow * 0.3, 1, 8));
    const khUm = isEspresso ? Math.max(1, Math.round(rawUm * 0.35)) : rawUm;
    waterGrindDelta += khUm;
    waterAxisNotes.push(
      `Low alkalinity (${waterProfile.khPpm} ppm KH) preserves crisp acidity (+${khUm} µm cleaner)`,
    );
  }

  grindUm += waterGrindDelta;
  if (!isCold) tempF += waterTempDelta;

  if (waterGrindDelta !== 0 || waterTempDelta !== 0) {
    const deltaTokens: string[] = [];
    if (waterTempDelta !== 0) {
      deltaTokens.push(`${waterTempDelta > 0 ? '+' : ''}${waterTempDelta}°F`);
    }
    if (waterGrindDelta !== 0) {
      deltaTokens.push(`${waterGrindDelta > 0 ? '+' : ''}${waterGrindDelta} µm`);
    }
    reasons.push({
      factor: `Water Chemistry (${waterProfile.name})`,
      summary:
        waterProfile.ghPpm <= 30 && waterProfile.khPpm >= 80
          ? isCold
            ? 'Softened high-alkalinity water: finer grind to counter missing minerals AND bicarbonate buffering.'
            : 'Softened high-alkalinity water: finer grind + higher temp to counter missing minerals AND bicarbonate buffering.'
          : waterProfile.khPpm >= 80
            ? 'Extraction bump to cut through high-alkalinity acid buffering.'
            : waterProfile.ghPpm <= 30
              ? 'Finer grind to boost sweetness in low-mineral soft water.'
              : waterProfile.khPpm < 40
                ? 'Slightly cleaner grind for low-buffer specialty water.'
                : 'Subtle extraction calibration for moderate water alkalinity.',
      detail: `${waterAxisNotes.join('; ')}.`,
      deltaSummary: deltaTokens.join(', '),
      evidenceTier: 'peer_reviewed',
      citation: 'Hendon et al. (2014) J. Agric. Food Chem.; Colonna-Dashwood & Hendon (2015)',
    });
  } else if (cationSpeciationNote) {
    reasons.push({
      factor: `Water Chemistry (${waterProfile.name})`,
      summary: `Balanced SCA target (${waterProfile.ghPpm} ppm GH / ${waterProfile.khPpm} ppm KH), zero corrective shift needed.`,
      detail: `${cationSpeciationNote}.`,
      deltaSummary: `${waterProfile.ghPpm} GH / ${waterProfile.khPpm} KH`,
      evidenceTier: 'peer_reviewed',
      citation: 'Hendon et al. (2014) J. Agric. Food Chem.; Colonna-Dashwood & Hendon (2015)',
    });
  }

  // --- FACTOR 7B: Filter Medium Permeability & LRR (Gagné *The Physics of Filter Coffee* + Origami 20-Rib Cone vs. Wave) ---
  let techniqueOrGeometryEyShift = 0;
  if (methodId === 'origami' && effectiveFilterMedium === 'paper_flat') {
    // Origami with Kalita Wave 155/185 pleated paper: pleats lock into all 20 folds, sealing sidewall air-gap bypass!
    grindUm += 45;
    extraDrawdownTimeS += 32;
    filterLrrDelta += 0.05;
    techniqueOrGeometryEyShift += 0.3;
    reasons.push({
      factor: 'Origami 20-Rib Wave vs. Cone Hydrodynamics',
      summary:
        'Wave paper seated in Origami folds seals peripheral air-channel bypass: coarsened +45 µm for round flat-bed sweetness.',
      detail:
        'Conical paper rides open across Origami’s 20 deep vertical flutes for fast high-clarity drainage, whereas Kalita Wave pleats nest into the flutes to create a low-bypass flat bed.',
      deltaSummary: '+45 µm, +32s, LRR +0.05',
      evidenceTier: 'physics_model',
      citation: 'Jonathan Gagné (2020) & Origami 20-flute cone/wave bypass physics',
    });
  } else if (
    effectiveFilterMedium !== method.filterMedium &&
    (request.filterMedium !== undefined || activeKalitaSpec === null) &&
    (isGravityFilter || methodId === 'press')
  ) {
    const nativeSpec = FILTER_PERMEABILITY_SPECS[method.filterMedium];
    const activeSpec = FILTER_PERMEABILITY_SPECS[effectiveFilterMedium];
    const relGrindUm = activeSpec.grindDeltaUm - nativeSpec.grindDeltaUm;
    const relTimeS = activeSpec.timeDeltaS - nativeSpec.timeDeltaS;
    const relLrr = Number((activeSpec.lrrDelta - nativeSpec.lrrDelta).toFixed(2));

    if (relGrindUm !== 0 || relTimeS !== 0 || relLrr !== 0) {
      grindUm += relGrindUm;
      extraDrawdownTimeS += relTimeS;
      filterLrrDelta += relLrr;
      const dParts: string[] = [];
      if (relGrindUm !== 0) dParts.push(`${relGrindUm > 0 ? '+' : ''}${relGrindUm} µm`);
      if (relTimeS !== 0) dParts.push(`${relTimeS > 0 ? '+' : ''}${relTimeS}s`);
      if (relLrr !== 0) dParts.push(`LRR ${relLrr > 0 ? '+' : ''}${relLrr}`);
      reasons.push({
        factor: `Filter Medium (${activeSpec.label})`,
        summary:
          relGrindUm < 0
            ? `Ground ${relGrindUm} µm finer to match faster filter permeability without thin under-extraction.`
            : `Coarsened +${relGrindUm} µm to match ${activeSpec.label.toLowerCase()} flow resistance & fines trapping.`,
        detail: `Swapping ${nativeSpec.label} → ${activeSpec.label} shifts Darcy filter resistance and bed retention ratio (LRR).`,
        deltaSummary: dParts.join(', '),
        evidenceTier: 'physics_model',
        citation: 'Jonathan Gagné, The Physics of Filter Coffee (Measured Filter Permeability)',
      });
    }
  }

  // --- FACTOR 7C: Brewer Material, Kalita 9-Variant Hydrodynamics (`BT-165`), & Preheating Thermodynamics ---
  let materialThermalCompF = 0;
  let materialSlurryDropExtraF = 0;
  if (activeKalitaSpec) {
    grindUm += activeKalitaSpec.grindDeltaUm;
    if (!isCold) {
      tempF += activeKalitaSpec.tempDeltaF;
      materialSlurryDropExtraF += activeKalitaSpec.slurryThermalDeltaF;
    }
    extraDrawdownTimeS += activeKalitaSpec.drawdownDeltaS;
    techniqueOrGeometryEyShift += activeKalitaSpec.eyShiftPct;
    if (activeKalitaSpec.proneToPaperSag) {
      needsGentleAgitation = true;
    }
    if (
      !isCold &&
      request.preheat === 'none' &&
      (activeKalitaSpec.brewerMaterial === 'ceramic' ||
        activeKalitaSpec.brewerMaterial === 'glass')
    ) {
      const coldPenaltyF =
        activeKalitaSpec.brewerMaterial === 'ceramic' ? 2.0 : 1.5;
      tempF += coldPenaltyF;
      materialSlurryDropExtraF += 3.0;
      warnings.push(
        `Unpreheated ${activeKalitaSpec.shortLabel} absorbs heavy bloom heat: bumped kettle +${coldPenaltyF}°F (a boiling filter rinse is strongly recommended).`,
      );
    }
    const kvDeltas: string[] = [
      `${activeKalitaSpec.grindDeltaUm >= 0 ? '+' : ''}${activeKalitaSpec.grindDeltaUm} µm`,
    ];
    if (activeKalitaSpec.tempDeltaF !== 0 && !isCold) {
      kvDeltas.push(
        `${activeKalitaSpec.tempDeltaF > 0 ? '+' : ''}${activeKalitaSpec.tempDeltaF}°F`,
      );
    }
    if (activeKalitaSpec.drawdownDeltaS !== 0) {
      kvDeltas.push(
        `${activeKalitaSpec.drawdownDeltaS > 0 ? '+' : ''}${activeKalitaSpec.drawdownDeltaS}s`,
      );
    }
    kvDeltas.push(activeKalitaSpec.paperLabel);
    reasons.push({
      factor: `Kalita Dripper Geometry (${activeKalitaSpec.name})`,
      summary: activeKalitaSpec.physicsNote,
      detail: activeKalitaSpec.scienceWhy,
      deltaSummary: kvDeltas.join(', '),
      evidenceTier: activeKalitaSpec.evidenceTier,
      citation:
        'Jonathan Gagné (The Physics of Filter Coffee) & Kalita Tsubame / Hasami / #102 hydrodynamics',
    });
  } else if (!isCold && !isEspresso) {
    const mat = request.brewerMaterial;
    const pre = request.preheat;
    if (mat === 'ceramic') {
      if (pre === 'none') {
        materialThermalCompF = 4.0;
        materialSlurryDropExtraF = 6.5;
        warnings.push(
          'Unpreheated ceramic brewer steals heavy thermal energy: bumped kettle +4°F (a boiling rinse is strongly recommended).',
        );
      } else if (pre === 'warm_rinse') {
        materialThermalCompF = 2.0;
        materialSlurryDropExtraF = 3.5;
      } else {
        materialThermalCompF = 1.0;
        materialSlurryDropExtraF = 2.0;
      }
    } else if (mat === 'glass') {
      if (pre === 'none') {
        materialThermalCompF = 3.0;
        materialSlurryDropExtraF = 5.0;
        warnings.push(
          'Unpreheated glass brewer absorbs slurry heat: bumped kettle +3°F (rinse with hot water first).',
        );
      } else if (pre === 'warm_rinse') {
        materialThermalCompF = 1.5;
        materialSlurryDropExtraF = 2.5;
      } else {
        materialThermalCompF = 0.5;
        materialSlurryDropExtraF = 1.2;
      }
    } else if (mat === 'metal') {
      // Metals heat fast but radiate continuously into room air via high thermal conductivity k
      materialThermalCompF = pre === 'none' ? 2.0 : 1.5;
      materialSlurryDropExtraF = pre === 'none' ? 3.5 : 2.5;
    } else if (mat === 'plastic') {
      // Polypropylene plastic has lowest c_p & k — best slurry heat retention (Gagné Ch. 4)!
      materialThermalCompF = 0;
      materialSlurryDropExtraF = pre === 'none' ? 0.8 : 0;
    }

    if (materialThermalCompF > 0 && mat) {
      tempF += materialThermalCompF;
      reasons.push({
        factor: `Brewer Thermal Mass (${mat}, ${pre ? pre.replace('_', ' ') : 'rinsed'})`,
        summary: `Compensated kettle +${materialThermalCompF}°F for ${mat} ${mat === 'metal' ? 'conductive heat radiation' : 'thermal sink heat loss'}.`,
        detail:
          mat === 'metal'
            ? 'Highly conductive steel/copper drippers heat quickly but continuously radiate slurry heat into ambient air during drawdown.'
            : 'High specific-heat ceramic and glass walls pull thermal energy out of the slurry during initial pours unless aggressively preheated.',
        deltaSummary: `+${materialThermalCompF}°F kettle`,
        evidenceTier: 'peer_reviewed',
        citation: 'Jonathan Gagné, The Physics of Filter Coffee (Ch. 4 Thermodynamics)',
      });
    }
  }

  // --- FACTOR 8: Grinder Burr Fines, DiFluid Omni Span & Hendon (2016) Cryo-Frozen Bean Grinding ---
  const grinderProfile = getGrinderProfile(request.grinderId);
  if (isEspresso && grinderProfile.filterOnly) {
    warnings.push(
      grinderProfile.burrType === 'blade'
        ? `${grinderProfile.name} cannot grind uniform fine espresso because blade mills create boulders and dust that choke or channel 9-bar shots.`
        : `${grinderProfile.name} is a filter-only grinder and cannot grind true espresso.`,
    );
  } else if (isEspresso && grinderProfile.id === 'timemore-s3') {
    warnings.push(
      'Timemore Chestnut S3 is optimized as a filter grinder; Espresso settings (Dial 0.0–1.5) require tight zeroing and high torque.',
    );
  }

  // Uman, Hendon, Perger & Colonna-Dashwood (2016, Scientific Reports):
  // Grinding chilled/frozen beans fractures into a narrower, more uniform PSD with smaller mean particle size!
  if (coffee.isFrozen) {
    const cryoUm = isEspresso ? 6 : 18;
    grindUm += cryoUm;
    wantsActiveAgitation = true;
    reasons.push({
      factor: 'Cryo-Frozen Bean Grinding (Hendon 2016)',
      summary: `Coarsened +${cryoUm} µm because frozen beans shatter into a finer, tighter particle distribution.`,
      detail:
        'Per Uman, Hendon et al. (2016, Scientific Reports), grinding chilled/frozen coffee reduces mean particle diameter and narrows PSD spread, extracting faster and more uniformly at a given burr gap.',
      deltaSummary: `+${cryoUm} µm (uniform PSD)`,
      evidenceTier: 'peer_reviewed',
      citation: 'Uman, Hendon, Perger & Colonna-Dashwood (2016, Scientific Reports)',
    });
  }

  const omniSpan = request.omniCalibration?.span;
  if (
    omniSpan !== undefined &&
    Number.isFinite(omniSpan) &&
    omniSpan > 0 &&
    isGravityFilter &&
    (omniSpan > 1.35 || omniSpan < 0.95)
  ) {
    if (omniSpan > 1.35) {
      const fineOffset = Math.round(clamp((omniSpan - 1.2) * 80, 10, 45));
      grindUm += fineOffset;
      needsGentleAgitation = true;
      reasons.push({
        factor: `DiFluid Omni Fines Distribution (Span ${omniSpan.toFixed(2)})`,
        summary: `Opened grind +${fineOffset} µm for measured wider particle span.`,
        detail:
          'Your DiFluid Omni particle scan measured elevated fines spread; coarsening prevents late-drawdown astringency.',
        deltaSummary: `+${fineOffset} µm`,
        evidenceTier: 'empirical_personal',
      });
    } else {
      const unimodalOffset = Math.round(clamp((1.05 - omniSpan) * 80, 10, 35));
      grindUm -= unimodalOffset;
      wantsActiveAgitation = true;
      reasons.push({
        factor: `DiFluid Omni Unimodal Distribution (Span ${omniSpan.toFixed(2)})`,
        summary: `Tightened grind -${unimodalOffset} µm for measured narrow particle span.`,
        detail:
          'Your DiFluid Omni scan shows a clean unimodal grind distribution that tolerates finer extraction without choking.',
        deltaSummary: `-${unimodalOffset} µm`,
        evidenceTier: 'empirical_personal',
      });
    }
  } else if (grinderProfile.finesFactor >= 1.15 && isGravityFilter) {
    const fineOffset = Math.round((grinderProfile.finesFactor - 1.0) * 140);
    grindUm += fineOffset;
    needsGentleAgitation = true;
    reasons.push({
      factor: `Grinder Fines Profile (${grinderProfile.name})`,
      summary: `Opened grind +${fineOffset} µm to offset extra fines from ${grinderProfile.burrType.replace('_', ' ')} burrs.`,
      detail: 'Wider particle distributions generate more choking micro-fines; coarsening median target keeps drawdown steady.',
      deltaSummary: `+${fineOffset} µm`,
      evidenceTier: 'physics_model',
    });
  } else if (grinderProfile.finesFactor <= 0.9 && isGravityFilter) {
    grindUm -= 20;
    wantsActiveAgitation = true;
    reasons.push({
      factor: `Unimodal Flat Burrs (${grinderProfile.name})`,
      summary: 'Tightened grind -20 µm for clean low-fines flat burrs.',
      detail: 'Low fines production drains faster, allowing a slightly finer setting for higher sweet extraction without astringency.',
      deltaSummary: '-20 µm',
      evidenceTier: 'physics_model',
    });
  }

  // --- FACTOR 9: Brew Technique Adjustments (Standard, 4:6 Pulse, Flash Iced, Iced After — BT-061) ---
  const pulse46: Pulse46Options = request.pulse46 ?? {
    balance: 'balanced',
    strength: 'medium',
  };
  const hasExplicitIceShare =
    request.iceSharePct !== undefined &&
    Number.isFinite(request.iceSharePct) &&
    request.iceSharePct > 0;
  let iceShare = 0;

  if (techniqueId === 'pulse') {
    grindUm += 75;
    totalTimeS = Math.max(totalTimeS, 210);
    reasons.push({
      factor: 'Technique (4:6 Pulse Pours)',
      summary: `Coarsened grind +75 µm for multi-pulse drainage (${pulse46.balance} / ${pulse46.strength}).`,
      detail:
        'Multiple bed-drainage cycles increase agitation and total contact time, requiring a coarser grind to stay clean and sweet.',
      deltaSummary: '+75 µm, 4–6 pulses',
      evidenceTier: 'craft_convention',
      citation: 'Tetsu Kasuya 2016 World Brewers Cup 4:6 method',
    });
  } else if (techniqueId === 'flash') {
    iceShare = hasExplicitIceShare
      ? clamp(request.iceSharePct!, 15, 60) / 100
      : 0.4;
    const icePctLabel = Math.round(iceShare * 100);
    const hotPctLabel = 100 - icePctLabel;
    grindUm -= isEspresso ? 10 : 70;
    if (!isCold) tempF += 2;
    addRatioDelta(scaleRatio(-0.4));
    reasons.push({
      factor: 'Technique (Flash Iced)',
      summary: `${icePctLabel}% carafe ice + ${hotPctLabel}% hot brew water; ground finer (-70 µm) to hit full extraction.`,
      detail:
        `Because only ${hotPctLabel}% of the water passes hot through the coffee bed, grinding finer and bumping temp keeps EY near 20% while ice locks in volatile aromatics.`,
      deltaSummary: `${icePctLabel}% ice, -70 µm, +2°F`,
      evidenceTier: 'physics_model',
    });
  } else if (techniqueId === 'iceafter') {
    iceShare = hasExplicitIceShare
      ? clamp(request.iceSharePct!, 15, 60) / 100
      : 0.28;
    const icePctLabel = Math.round(iceShare * 100);
    const iceRatioDelta = isEspresso ? 0 : scaleRatio(-1.0);
    addRatioDelta(iceRatioDelta);
    reasons.push({
      factor: 'Technique (Iced After)',
      summary: `Brewed slightly stronger hot, then chilled over ${icePctLabel}% ice afterward.`,
      detail:
        'Tighter hot brew ratio prevents the cup from tasting diluted once poured over ice.',
      deltaSummary: `${icePctLabel}% serving ice, ${iceRatioDelta} ratio`,
      evidenceTier: 'craft_convention',
    });
  } else if (techniqueId === 'hoffmann') {
    grindUm -= 35;
    if (!isCold) tempF += 2.0;
    addRatioDelta(scaleRatio(0.45));
    extraDrawdownTimeS += 12;
    techniqueOrGeometryEyShift += 0.45;
    wantsActiveAgitation = true;
    reasons.push({
      factor: 'Technique (James Hoffmann 5-Pulse 1-Cup)',
      summary:
        'Ground -35 µm finer with +2°F hotter 5-pulse schedule to keep single-cup slurry temperature high.',
      detail:
        'Five rapid 20% pulses hold thermal mass steady in smaller doses while finer grind and gentle bloom/drawdown swirls unlock sweet 20.5%+ extraction.',
      deltaSummary: '-35 µm, +2°F, 5 pulses',
      evidenceTier: 'craft_convention',
      citation: 'James Hoffmann Better 1-Cup V60 protocol',
    });
  } else if (techniqueId === 'hedrick_121') {
    grindUm -= 25;
    if (!isCold) tempF += 2.0;
    extraBloomTimeS += 65; // Extends bloom to 105-120s!
    extraDrawdownTimeS += 45;
    techniqueOrGeometryEyShift += 0.4;
    wantsActiveAgitation = true;
    reasons.push({
      factor: 'Technique (Lance Hedrick 1-2-1)',
      summary:
        'Extended 2-minute degassing bloom + -25 µm finer grind for one unbroken laminar main pour.',
      detail:
        'Letting trapped CO2 vent completely over 120 seconds removes hydrophobic gas pockets so a single laminar stream extracts evenly with high clarity.',
      deltaSummary: '-25 µm, +2°F, 120s bloom',
      evidenceTier: 'physics_model',
      citation: 'Lance Hedrick 1-2-1 protocol & Smrke CO2 degassing kinetics',
    });
  } else if (techniqueId === 'rao_two_pour') {
    grindUm -= 20;
    if (!isCold) tempF += 1.5;
    addRatioDelta(scaleRatio(0.35));
    extraDrawdownTimeS += 15;
    techniqueOrGeometryEyShift += 0.5;
    wantsActiveAgitation = true;
    reasons.push({
      factor: 'Technique (Scott Rao 2-Pour + Leveling Spin)',
      summary:
        'Fined -20 µm with +1.5°F thermal boost and two deep pours plus horizontal Rao leveling spin.',
      detail:
        'Two deep pours maximize slurry thermal mass and maintain uniform hydraulic head while the gentle Rao spin prevents high-and-dry wall channeling.',
      deltaSummary: '-20 µm, +1.5°F, +0.35 ratio',
      evidenceTier: 'physics_model',
      citation: 'Scott Rao & Jonathan Gagné flat-bed percolation physics',
    });
  } else if (techniqueId === 'osmotic_flow') {
    grindUm += 45;
    if (!isCold) tempF -= 3.0;
    addRatioDelta(scaleRatio(-0.45));
    extraDrawdownTimeS += 10;
    techniqueOrGeometryEyShift -= 0.35;
    needsGentleAgitation = true;
    reasons.push({
      factor: 'Technique (Cafec Osmotic Flow)',
      summary:
        'Coarsened +45 µm and cooled -3°F for a center-dome micro-stream that leaves outer fines undisturbed.',
      detail:
        'Feeding a gentle center thread into the expanding CO2 dome keeps peripheral grounds acting as a natural fines wall, accentuating plush sweetness over sharp acidity.',
      deltaSummary: '+45 µm, -3°F, center dome',
      evidenceTier: 'craft_convention',
      citation: 'Shigeyoshi Nakatsuka (Cafec Japan) Osmotic Flow method',
    });
  } else if (techniqueId === 'april_50_50') {
    grindUm += 55;
    if (!isCold) tempF -= 2.0;
    addRatioDelta(scaleRatio(0.4));
    extraDrawdownTimeS -= 10;
    techniqueOrGeometryEyShift -= 0.15;
    reasons.push({
      factor: 'Technique (Patrik Rolf April 50/50)',
      summary:
        'Coarsened +55 µm with -2°F Nordic heat for two equal 50% blocks (30% circle + 70% center).',
      detail:
        'Splitting brew water into two identical 0:00 and 0:35 circle-plus-center pours avoids choking flat-bottom papers and yields transparent, tea-clean sweetness.',
      deltaSummary: '+55 µm, -2°F, 2x 50% pours',
      evidenceTier: 'craft_convention',
      citation: 'Patrik Rolf (April Coffee Copenhagen) competition recipe',
    });
  } else if (techniqueId === 'gagne_zero_bypass') {
    grindUm += 70;
    if (!isCold) tempF += 2.0;
    addRatioDelta(scaleRatio(0.8));
    extraBloomTimeS += 20;
    extraDrawdownTimeS += 35;
    techniqueOrGeometryEyShift += 0.65;
    needsGentleAgitation = true;
    reasons.push({
      factor: 'Technique (Jonathan Gagné Zero-Bypass Valve)',
      summary:
        'Coarsened +70 µm at a wider +0.8 ratio with a 60s closed-valve bloom for piston-even zero-bypass extraction.',
      detail:
        'Eliminating peripheral wall bypass forces 100% of brew water uniformly through the bed, reaching sweet 21%+ EY at coarser grinds without fine-channel astringency.',
      deltaSummary: '+70 µm, +2°F, +0.8 ratio',
      evidenceTier: 'peer_reviewed',
      citation: 'Jonathan Gagné, The Physics of Filter Coffee (Zero-Bypass Percolation)',
    });
  } else if (techniqueId === 'aeropress_inverted') {
    grindUm += 35;
    if (!isCold) tempF -= 2.0;
    addRatioDelta(-0.5);
    extraDrawdownTimeS += 25;
    techniqueOrGeometryEyShift += 0.25;
    reasons.push({
      factor: 'Technique (Inverted AeroPress Steep)',
      summary:
        'Full zero-drip inverted immersion (+35 µm coarser, -0.5 richer ratio, +25s steep) before flip and 30s press.',
      detail:
        'Brewing plunger-down eliminates early gravity bypass before pressing, building fuller syrupy immersion body.',
      deltaSummary: '+35 µm, -2°F, -0.5 ratio',
      evidenceTier: 'craft_convention',
      citation: 'World AeroPress Championship inverted immersion method',
    });
  } else if (techniqueId === 'aeropress_prismo') {
    grindUm -= 135;
    if (!isCold) tempF += 3.0;
    if (!hasExplicitRatio) {
      ratio = 3.2;
    }
    totalTimeS = 85;
    filterLrrDelta -= 0.55;
    techniqueOrGeometryEyShift += 0.2;
    wantsActiveAgitation = true;
    reasons.push({
      factor: 'Technique (Fellow Prismo / Flow-Control Shot)',
      summary:
        'Concentrated 1:3.2 espresso-style valve press (-135 µm finer, +3°F hotter, brisk 20s stir).',
      detail:
        'Pressure-actuated valve prevents drip-through while fine grounds and vigorous stirring build high-TDS velvety concentrate for milk drinks or Americanos.',
      deltaSummary: '1:3.2 ratio, -135 µm, +3°F',
      evidenceTier: 'craft_convention',
      citation: 'Fellow Prismo flow-control espresso-style concentrate protocol',
    });
  } else if (techniqueId === 'espresso_turbo') {
    grindUm += 75;
    tempF -= 2.0;
    addRatioDelta(0.75);
    totalTimeS = 16;
    techniqueOrGeometryEyShift += 0.75;
    reasons.push({
      factor: 'Technique (Hendon / Cameron 6-Bar Turbo Shot)',
      summary:
        'Coarsened +75 µm and pulled faster (~16s at 6 bar) to 1:2.75+ for higher, channel-free extraction yield.',
      detail:
        'Per Cameron, Morisco, Foster & Hendon (2020, Matter), fine 9-bar espresso pucks suffer localized clogging; coarsening at 6 bar restores homogeneous flow and boosts EY%.',
      deltaSummary: '+75 µm, 16s @ 6 bar, +0.75 ratio',
      evidenceTier: 'peer_reviewed',
      citation: 'Cameron, Morisco, Foster & Hendon (2020, Matter)',
    });
  } else if (techniqueId === 'espresso_blooming') {
    grindUm -= 12;
    tempF += 2.5;
    addRatioDelta(0.5);
    totalTimeS = 54;
    techniqueOrGeometryEyShift += 0.95;
    reasons.push({
      factor: 'Technique (Scott Rao 30s Blooming Lever Shot)',
      summary:
        'Fined -12 µm with +2.5°F heat, 30s zero-flow puck soak, and declining 8-to-4 bar pull to 1:2.6+.',
      detail:
        'Pausing flow for 30 seconds after low-pressure wetting equalizes internal particle moisture and dissolves dense light-roast sugars before pressure ramps.',
      deltaSummary: '-12 µm, +2.5°F, 30s bloom pause',
      evidenceTier: 'physics_model',
      citation: 'Scott Rao Blooming Espresso & lever pressure-decline profiling',
    });
  }

  // Soft hyperbolic saturation damping on stacked hot temperature deltas (1:1 up to ±10°F, smooth cap toward ±14°F)
  if (!isCold) {
    tempF = Number(
      (
        method.defaultTempF +
        softCompress(tempF - method.defaultTempF, 10, 14)
      ).toFixed(1),
    );
  }

  // Resolve 3-tier hydraulic agitation guidance (gentle safety always overrides active!)
  const agitationLevel: AgitationLevel = needsGentleAgitation
    ? 'gentle'
    : wantsActiveAgitation &&
        (coffee.roastLevel === 'light' ||
          coffee.roastLevel === 'medium_light' ||
          coffee.species === 'liberica' ||
          coffee.species === 'excelsa')
      ? 'active'
      : 'moderate';

  // --- FACTOR 9B: Darcy Bed-Depth Grind Scaling & Batch Thermal-Mass Compensation (Gagné Ch. 2 & 4) ---
  let batchThermalCompF = 0;
  if (isGravityFilter && methodId !== 'phin') {
    const prelimRatio = clamp(ratio, method.minRatio, method.maxRatio);
    const hasExplicitBatchSize =
      (request.targetWaterG !== undefined &&
        Number.isFinite(request.targetWaterG) &&
        request.targetWaterG > 0) ||
      (request.targetDoseG !== undefined &&
        Number.isFinite(request.targetDoseG) &&
        request.targetDoseG > 0);
    const prelimWaterG =
      techniqueId === 'aeropress_prismo' && !hasValidTargetDose
        ? !hasValidTargetWater
          ? 58
          : request.targetWaterG! > 90
            ? Math.round(
                clamp(50 + ((request.targetWaterG! - 100) / 160) * 16, 48, 75),
              )
            : Math.round(clamp(request.targetWaterG!, 36, 78))
        : request.targetWaterG !== undefined &&
            Number.isFinite(request.targetWaterG) &&
            request.targetWaterG > 0
          ? request.targetWaterG
          : request.targetDoseG !== undefined &&
              Number.isFinite(request.targetDoseG) &&
              request.targetDoseG > 0
            ? request.targetDoseG * prelimRatio
            : (activeKalitaSpec?.defaultWaterG ?? method.defaultWaterG);
    const prelimMaxDose =
      techniqueId === 'aeropress_prismo'
        ? 24
        : (method.maxDoseG ?? 250);
    const prelimDoseG =
      request.targetDoseG !== undefined &&
      Number.isFinite(request.targetDoseG) &&
      request.targetDoseG > 0
        ? clamp(request.targetDoseG, 4, 250)
        : clamp(prelimWaterG / prelimRatio, 4, prelimMaxDose);
    const doseDeltaG =
      prelimDoseG - (activeKalitaSpec?.defaultDoseG ?? method.defaultDoseG);
    if (methodId === 'cafec_deep_27') {
      // Ultra-narrow 27° cone already builds a tall column on 6–10g micro-doses (never over-fine 6g!),
      // while 11–15g extra-tall columns coarsen +6 µm/g to preserve brisk drawdown.
      if (prelimDoseG > 15.5) {
        warnings.push(
          `Cafec Deep 27 micro-cone holds ~15g max dry grounds (${r1(prelimDoseG)}g requested); reduce dose to 6–15g to prevent cone overflow.`,
        );
      }
      const deep27Um =
        doseDeltaG > 1.0
          ? Math.round(clamp(doseDeltaG * 6, 0, 48))
          : doseDeltaG < -1.5
            ? -6
            : 0;
      if (deep27Um !== 0) {
        grindUm += deep27Um;
        reasons.push({
          factor: `Deep 27° Narrow-Column Scaling (${r1(prelimDoseG)}g micro-dose)`,
          summary:
            deep27Um > 0
              ? `Coarsened +${deep27Um} µm for a tall ${r1(prelimDoseG)}g column inside the steep 27° cone.`
              : 'Held micro-dose grind steady (-6 µm gentle touch) because the 27° cone preserves full bed depth at 6g.',
          detail:
            'A 27° cone triples bed height per gram vs. a 60° V60, avoiding shallow-bed under-extraction on 6–10g micro-doses.',
          deltaSummary: `${deep27Um >= 0 ? '+' : ''}${deep27Um} µm`,
          evidenceTier: 'physics_model',
          citation: 'Cafec 27° narrow-angle column geometry & Darcy bed-depth scaling',
        });
      }
    } else if (Math.abs(doseDeltaG) >= 1.5) {
      const bedDepthUm = Math.round(clamp(doseDeltaG * 5, -35, 75));
      grindUm += bedDepthUm;
      reasons.push({
        factor: `Darcy Bed-Depth Scaling (${r1(prelimDoseG)}g dose)`,
        summary:
          bedDepthUm > 0
            ? `Coarsened +${bedDepthUm} µm for a deeper coffee bed so drawdown stays crisp.`
            : `Fined ${bedDepthUm} µm for a shallower single-cup bed to maintain contact time.`,
        detail:
          'Per Darcy’s Law (ΔP ∝ L / d²), taller filter beds increase hydraulic resistance; scaling grind with batch size preserves even percolation.',
        deltaSummary: `${bedDepthUm >= 0 ? '+' : ''}${bedDepthUm} µm`,
        evidenceTier: 'physics_model',
        citation: 'Jonathan Gagné, The Physics of Filter Coffee (Ch. 2)',
      });
    }

    // Batch-size thermal mass (A/V ∝ V^(-1/3)): small single cups lose slurry heat faster; large carafes hold heat!
    if (hasExplicitBatchSize && !isCold && methodId !== 'drip') {
      if (prelimWaterG <= 210 && method.defaultWaterG >= 260) {
        batchThermalCompF = 1.5;
        tempF += batchThermalCompF;
        reasons.push({
          factor: `Single-Cup Thermal Mass (${Math.round(prelimWaterG)}g)`,
          summary: 'Bumped kettle +1.5°F to offset faster surface-area cooling in a small single-cup slurry.',
          detail:
            'Small pour-over volumes have a higher surface-area-to-volume ratio (A/V), cooling faster against ambient air and paper.',
          deltaSummary: '+1.5°F kettle',
          evidenceTier: 'physics_model',
          citation: 'Jonathan Gagné (Ch. 4) & Scott Rao thermal-mass analysis',
        });
      } else if (prelimWaterG >= 460 && method.defaultWaterG <= 360) {
        batchThermalCompF = -1.5;
        tempF += batchThermalCompF;
        reasons.push({
          factor: `Carafe Thermal Retention (${Math.round(prelimWaterG)}g)`,
          summary: 'Eased kettle -1.5°F because a larger slurry volume retains heat noticeably longer.',
          detail:
            'Higher water thermal mass buffers ambient cooling during longer carafe drawdowns.',
          deltaSummary: '-1.5°F kettle',
          evidenceTier: 'physics_model',
          citation: 'Jonathan Gagné (Ch. 4) batch thermal mass',
        });
      }
    }

    // SCA Golden Cup Automatic Drip 1–2 inch (2.5–5.0 cm) bed-depth guardrail
    if (methodId === 'drip') {
      if (prelimWaterG < 280) {
        warnings.push(
          `Shallow drip basket warning (${Math.round(prelimWaterG)}g): SCA Golden Cup requires 1–2 in bed depth; small batches drain fast and can taste thin unless ground finer.`,
        );
      } else if (prelimWaterG > 1150) {
        warnings.push(
          `Deep drip basket warning (${Math.round(prelimWaterG)}g): beds deeper than 2 in compact under water weight, so use a coarser grind to avoid basket overflow.`,
        );
      }
    }
  }

  // --- FACTOR 10: Closed-Loop History Adaptation (Gold Lock > Symptom Dial-In > High-Rated Winner > Cross-Coffee) ---
  let adaptedFromHistory: BrewAdaptationSummary = {
    applied: false,
    source: 'none',
    basedOnCount: 0,
    tempDeltaF: 0,
    grindDeltaUm: 0,
    ratioDelta: 0,
    summary: 'Fresh science baseline (no prior history applied).',
    confidence01: 0,
  };
  let lockedGrinderSetting: number | null = null;
  let dialAnchorSetting: number | null = null;
  let dialGrindDirection: -1 | 0 | 1 = 0;
  let sameCoffeeMeasuredEy: number | undefined;

  const isSameGrinderLog = (loggedGrinderName?: string): boolean => {
    if (!loggedGrinderName || !loggedGrinderName.trim()) return true;
    const found = findGrinderByNameOrId(loggedGrinderName);
    return !found || found.id === grinderProfile.id;
  };

  const history = request.history ?? [];
  if (history.length > 0) {
    const coffeeKey = normalizeCoffeeIdentityKey(coffee.roaster, coffee.name);
    const sameCoffeeMethod = history
      .filter(
        (t) =>
          (t.coffeeId === coffee.coffeeId ||
            normalizeCoffeeIdentityKey(t.coffee.roaster, t.coffee.coffeeName) ===
              coffeeKey) &&
          t.brew.methodId === methodId,
      )
      .sort((a, b) => (b.savedAt || b.cuppingDate).localeCompare(a.savedAt || a.cuppingDate));

    // Extract recent real DiFluid R2 measured EY on this coffee+method if logged (BT-062)
    const measuredRows = sameCoffeeMethod.filter(
      (t) =>
        t.brew.tdsPct !== undefined &&
        t.brew.tdsPct > 0 &&
        t.brew.eyPct !== undefined &&
        t.brew.eyPct >= 13 &&
        t.brew.eyPct <= 26,
    );
    if (measuredRows.length > 0) {
      const avgEy =
        measuredRows.slice(0, 3).reduce((acc, t) => acc + (t.brew.eyPct ?? 0), 0) /
        Math.min(3, measuredRows.length);
      sameCoffeeMeasuredEy = Number(avgEy.toFixed(2));
    }

    const goldLock: TastingRecord | undefined = sameCoffeeMethod.find(
      (t) => t.dialIn.locked,
    );
    // BT-182: Relative physical delta between active Kalita variant and baseline Wave 185 Stamped Steel,
    // so switching Kalita variants ALWAYS adapts grind, temp, time, and filter even on Gold-locked Kalita bags!
    const baselineKalita185 = getKalitaVariantSpec('wave_185_steel');
    const relKalitaGrindUm = activeKalitaSpec
      ? activeKalitaSpec.grindDeltaUm - baselineKalita185.grindDeltaUm
      : 0;
    const relKalitaTempF = activeKalitaSpec
      ? Number(
          (activeKalitaSpec.tempDeltaF - baselineKalita185.tempDeltaF).toFixed(
            1,
          ),
        )
      : 0;

    if (goldLock) {
      const origTemp = tempF;
      const origGrind = grindUm;
      const origRatio = ratio;
      if (goldLock.brew.tempF !== undefined && !isCold) {
        tempF = Number((goldLock.brew.tempF + relKalitaTempF).toFixed(1));
      }

      // BT-060 & BT-182: Honor exact saved `grindSetting` on baseline brewer/variant, while applying
      // non-baseline Kalita variant hydrodynamic grind shifts (`relKalitaGrindUm !== 0`) cleanly!
      const parsedGoldSetting = isSameGrinderLog(goldLock.brew.grinderName)
        ? parseGrinderSettingLabel(request.grinderId, goldLock.brew.grindSetting)
        : null;
      if (parsedGoldSetting !== null) {
        const goldBaseUm =
          relKalitaGrindUm !== 0
            ? grinderSettingToMicrons(
                request.grinderId,
                parsedGoldSetting,
                request.grinderCalibration,
              )
            : (goldLock.brew.grindTargetUm ??
              grinderSettingToMicrons(
                request.grinderId,
                parsedGoldSetting,
                request.grinderCalibration,
              ));
        if (relKalitaGrindUm === 0) {
          lockedGrinderSetting = parsedGoldSetting;
          grindUm = goldBaseUm;
        } else {
          lockedGrinderSetting = null;
          grindUm = goldBaseUm + relKalitaGrindUm;
        }
      } else if (goldLock.brew.grindTargetUm !== undefined) {
        grindUm = goldLock.brew.grindTargetUm + relKalitaGrindUm;
      }

      if (goldLock.brew.ratio !== undefined && !hasExplicitRatio) {
        ratio = goldLock.brew.ratio;
      }
      adaptedFromHistory = {
        applied: true,
        source: 'locked_gold',
        basedOnCount: 1,
        tempDeltaF: Number((tempF - origTemp).toFixed(1)),
        grindDeltaUm: Math.round(grindUm - origGrind),
        ratioDelta: Number((ratio - origRatio).toFixed(2)),
        summary:
          activeKalitaSpec && (relKalitaGrindUm !== 0 || relKalitaTempF !== 0)
            ? `Replaying your locked Gold Cup recipe adapted for ${activeKalitaSpec.shortLabel}.`
            : 'Replaying your locked Gold Cup recipe for this exact coffee & brewer.',
        confidence01: 1.0,
      };
      reasons.push({
        factor: 'Locked Gold Cup Replay',
        summary: adaptedFromHistory.summary,
        detail: 'Your verified favorite brew settings override baseline estimates.',
        evidenceTier: 'empirical_personal',
      });
    } else if (sameCoffeeMethod.length > 0) {
      const latest = sameCoffeeMethod[0]!;
      const sym = latest.quick.symptom || latest.dialIn.symptom;
      if (sym && sym !== 'great' && sym !== 'notforme') {
        const advice = diagnoseBrew(sym, undefined, { methodId, techniqueId });
        const d = advice.nextBrewDeltas;

        // BT-060: Anchor from actual logged grinder click when available so bitter -> STRICTLY coarser!
        const parsedPrevSetting = isSameGrinderLog(latest.brew.grinderName)
          ? parseGrinderSettingLabel(request.grinderId, latest.brew.grindSetting)
          : null;
        const baseTemp =
          latest.brew.tempF !== undefined
            ? latest.brew.tempF + relKalitaTempF
            : tempF;
        const baseGrind =
          parsedPrevSetting !== null
            ? grinderSettingToMicrons(
                request.grinderId,
                parsedPrevSetting,
                request.grinderCalibration,
              ) + relKalitaGrindUm
            : latest.brew.grindTargetUm !== undefined
              ? latest.brew.grindTargetUm + relKalitaGrindUm
              : grindUm;
        const baseRatio = latest.brew.ratio ?? ratio;

        if (!isCold) tempF = baseTemp + d.tempDeltaF;
        grindUm = baseGrind + d.grindDeltaUm;
        if (!hasExplicitRatio) ratio = baseRatio + d.ratioDelta;
        totalTimeS = Math.max(20, totalTimeS + d.timeDeltaS);

        if (
          parsedPrevSetting !== null &&
          d.grindDeltaUm !== 0 &&
          relKalitaGrindUm === 0
        ) {
          dialAnchorSetting = parsedPrevSetting;
          dialGrindDirection = d.grindDeltaUm > 0 ? 1 : -1;
        }

        adaptedFromHistory = {
          applied: true,
          source: 'same_coffee_dial',
          basedOnCount: sameCoffeeMethod.length,
          tempDeltaF: d.tempDeltaF,
          grindDeltaUm: d.grindDeltaUm,
          ratioDelta: d.ratioDelta,
          summary: `Dialed in from your last brew ("${sym}"): ${advice.plainSummary}`,
          confidence01: 0.85,
        };
        reasons.push({
          factor: 'Closed-Loop Dial-In',
          summary: adaptedFromHistory.summary,
          detail: advice.likelyCause,
          deltaSummary: `${d.grindDeltaUm >= 0 ? '+' : ''}${d.grindDeltaUm} µm, ${d.tempDeltaF >= 0 ? '+' : ''}${d.tempDeltaF}°F`,
          evidenceTier: 'empirical_personal',
        });
      } else {
        // BT-062: Honor strong non-Gold same-coffee winners (4.0-5.0★ / >=86 CVA / symptom='great')
        const winners = sameCoffeeMethod
          .filter((t) => {
            const ts = t.quick.symptom || t.dialIn.symptom;
            const unresolved = Boolean(ts && ts !== 'great' && ts !== 'notforme');
            return (
              !unresolved &&
              ((t.quick.ratingStars ?? 0) >= 4.0 ||
                (t.cva.totalScore ?? 0) >= 86 ||
                ts === 'great')
            );
          })
          .sort((a, b) => {
            const scoreA =
              (a.quick.ratingStars ?? 3.5) * 20 +
              (a.cva.totalScore ?? 80) +
              (a.quick.symptom === 'great' ? 6 : 0);
            const scoreB =
              (b.quick.ratingStars ?? 3.5) * 20 +
              (b.cva.totalScore ?? 80) +
              (b.quick.symptom === 'great' ? 6 : 0);
            return scoreB - scoreA;
          });

        const bestWinner = winners[0];
        if (bestWinner) {
          const origTemp = tempF;
          const origGrind = grindUm;
          const origRatio = ratio;
          const isFiveStar =
            (bestWinner.quick.ratingStars ?? 0) >= 4.8 ||
            (bestWinner.cva.totalScore ?? 0) >= 90;
          const w = isFiveStar ? 0.85 : 0.75;

          if (bestWinner.brew.tempF !== undefined && !isCold) {
            tempF = Number(
              (
                tempF * (1 - w) +
                (bestWinner.brew.tempF + relKalitaTempF) * w
              ).toFixed(1),
            );
          }

          const parsedWinSetting = isSameGrinderLog(bestWinner.brew.grinderName)
            ? parseGrinderSettingLabel(request.grinderId, bestWinner.brew.grindSetting)
            : null;
          const rawWinnerGrindUm =
            parsedWinSetting !== null
              ? grinderSettingToMicrons(
                  request.grinderId,
                  parsedWinSetting,
                  request.grinderCalibration,
                )
              : bestWinner.brew.grindTargetUm;
          const winnerGrindUm =
            rawWinnerGrindUm !== undefined
              ? rawWinnerGrindUm + relKalitaGrindUm
              : undefined;
          if (winnerGrindUm !== undefined) {
            grindUm = Math.round(grindUm * (1 - w) + winnerGrindUm * w);
          }

          if (bestWinner.brew.ratio !== undefined && !hasExplicitRatio) {
            ratio = Number((ratio * (1 - w) + bestWinner.brew.ratio * w).toFixed(2));
          }

          const starStr =
            bestWinner.quick.ratingStars !== undefined
              ? `${bestWinner.quick.ratingStars}★`
              : bestWinner.cva.totalScore !== undefined
                ? `${bestWinner.cva.totalScore.toFixed(1)} CVA`
                : 'great';
          adaptedFromHistory = {
            applied: true,
            source: 'same_coffee_winner',
            basedOnCount: winners.length,
            tempDeltaF: Number((tempF - origTemp).toFixed(1)),
            grindDeltaUm: Math.round(grindUm - origGrind),
            ratioDelta: Number((ratio - origRatio).toFixed(2)),
            summary: `Anchored to your winning ${starStr} brew on this coffee & brewer.`,
            confidence01: isFiveStar ? 0.92 : 0.82,
          };
          reasons.push({
            factor: `Prior Winning Brew (${starStr})`,
            summary: adaptedFromHistory.summary,
            detail:
              'Blends strongly toward your proven high-rated cup on this exact coffee & brewer.',
            deltaSummary: `${adaptedFromHistory.grindDeltaUm >= 0 ? '+' : ''}${adaptedFromHistory.grindDeltaUm} µm, ${adaptedFromHistory.tempDeltaF >= 0 ? '+' : ''}${adaptedFromHistory.tempDeltaF}°F`,
            evidenceTier: 'empirical_personal',
          });
        }
      }
    } else {
      const learned = learnPreferences(history, coffee, methodId);
      if (learned.sampleCount >= 2 && learned.confidence01 >= 0.25) {
        const appliedTemp = isCold ? 0 : learned.preferredTempOffsetF;
        const appliedGrind = isEspresso
          ? Math.round(learned.preferredGrindOffsetUm * 0.35)
          : learned.preferredGrindOffsetUm;
        const appliedRatio = !hasExplicitRatio
          ? isEspresso
            ? Number((learned.preferredRatioOffset * 0.25).toFixed(2))
            : learned.preferredRatioOffset
          : 0;

        tempF += appliedTemp;
        grindUm += appliedGrind;
        ratio += appliedRatio;

        adaptedFromHistory = {
          applied:
            Math.abs(appliedTemp) > 0 ||
            Math.abs(appliedGrind) > 0 ||
            Math.abs(appliedRatio) > 0,
          source: 'cross_coffee_preference',
          basedOnCount: learned.sampleCount,
          tempDeltaF: appliedTemp,
          grindDeltaUm: appliedGrind,
          ratioDelta: appliedRatio,
          summary: learned.summary,
          confidence01: learned.confidence01,
        };
        if (adaptedFromHistory.applied) {
          reasons.push({
            factor: 'Personal Palate Adaptation',
            summary: learned.summary,
            detail:
              'Conservative Empirical Bayes nudge derived from your previous liked cups across similar coffees.',
            deltaSummary: `${appliedGrind >= 0 ? '+' : ''}${appliedGrind} µm, ${appliedTemp >= 0 ? '+' : ''}${appliedTemp}°F, ${appliedRatio >= 0 ? '+' : ''}${appliedRatio} ratio`,
            evidenceTier: 'empirical_personal',
          });
        }
      }
    }
  }

  // --- FACTOR 11: Brewing Altitude Boiling-Point Cap (ISA + Clausius-Clapeyron — BT-065) ---
  const altitudeM =
    request.altitudeM !== undefined && Number.isFinite(request.altitudeM)
      ? request.altitudeM
      : (request.altitudeFt !== undefined && Number.isFinite(request.altitudeFt)
          ? request.altitudeFt
          : 0) * 0.3048;
  const altitudeBoilCapC = boilingPointAtAltitudeC(altitudeM);
  const altitudeBoilCapF = cToF(altitudeBoilCapC);
  const practicalPourCapF = Number((altitudeBoilCapF - 0.5).toFixed(1));
  let wasBoilCapped = false;

  // Compare against sea-level-clamped target so low altitudes (e.g. 820 ft, boil=210.6°F) NEVER falsely show "(Alt)" at 210°F!
  // xBloom Studio's proportional inline heater regulates numbered steps up to 95°C (203°F); Flair 58 cylinder regulates up to ~96°C (205°F).
  const seaLevelCeilingF =
    methodId === 'xbloom'
      ? 203
      : methodId === 'philips5500'
        ? 204
        : methodId === 'flair_58'
          ? 205
          : 210;
  const seaLevelTargetTempF = isCold
    ? clamp(Math.round(tempF), 38, 75)
    : Number(clamp(tempF, 175, seaLevelCeilingF).toFixed(1));

  if (!isCold && altitudeM > 0 && practicalPourCapF < seaLevelTargetTempF - 0.05) {
    const deficitC = fToC(seaLevelTargetTempF) - fToC(practicalPourCapF);
    tempF = practicalPourCapF;
    wasBoilCapped = true;
    const compUm = Math.round(Math.max(8, deficitC * 12));
    if (lockedGrinderSetting === null) {
      grindUm -= isEspresso ? Math.round(compUm * 0.4) : compUm;
    }
    warnings.push(
      `Altitude boiling cap (${altitudeBoilCapF}°F / ${altitudeBoilCapC}°C at ${Math.round(altitudeM)}m): capped brew temp and fined grind -${compUm} µm to preserve extraction.`,
    );
    reasons.push({
      factor: `Altitude Boiling Cap (${Math.round(altitudeM)}m)`,
      summary: `Capped water at ${tempF}°F (boil = ${altitudeBoilCapF}°F) and compensated -${compUm} µm finer.`,
      detail:
        'Lower barometric pressure reduces water’s boiling point per the Clausius-Clapeyron relation; grinding finer recovers lost thermal extraction rate.',
      deltaSummary: `Cap ${tempF}°F, -${compUm} µm`,
      evidenceTier: 'peer_reviewed',
      citation: 'ISA Troposphere + Clausius-Clapeyron boiling relation',
    });
  }

  // --- Clamp All Physical Parameters Strictly Within Safe Method Bounds ---
  ratio = Number(clamp(ratio, method.minRatio, method.maxRatio).toFixed(2));
  const maxHotTempF = Math.min(seaLevelCeilingF, practicalPourCapF);
  const rawMinHotTempF =
    adaptedFromHistory.source === 'locked_gold'
      ? 175
      : getMethodMinTempF(methodId);
  const effectiveMinHotTempF = Math.min(rawMinHotTempF, maxHotTempF);
  tempF = isCold
    ? clamp(Math.round(tempF), 38, 75)
    : Number(clamp(tempF, effectiveMinHotTempF, maxHotTempF).toFixed(1));
  const tempC = fToC(tempF);
  grindUm = Math.round(
    clamp(grindUm, method.grindRangeUm[0], method.grindRangeUm[1]),
  );

  // Dose & Water reconciliation — preserve user's exact targetWaterG (e.g. 250g / 500g),
  // exact independent (targetDoseG + targetWaterG) pairs, AND exact target/locked ratio,
  // while enforcing physical basket/chamber ceilings (`doseG <= method.maxDoseG` & Fellow Prismo
  // concentrate chamber scaling — BT-047 & BT-144) so filter-scale water carryover NEVER overflows a brewer!
  let doseG: number;
  let waterG: number;
  if (hasValidTargetDose && hasValidTargetWater && !hasDirectRatio) {
    const minDose = isEspresso ? 7 : 4;
    const maxDose = isEspresso ? 32 : 250;
    const minWater = isEspresso ? 18 : 15;
    const maxWater =
      methodId === 'philips5500' ? 360 : isEspresso ? 90 : 3000;
    doseG = r1(clamp(request.targetDoseG!, minDose, maxDose));
    const clampedWater = r1(clamp(request.targetWaterG!, minWater, maxWater));
    if (isEspresso && request.targetWaterG! > maxWater) {
      warnings.push(
        `Espresso target yield capped from ${Math.round(request.targetWaterG!)}g to ${clampedWater}g (realistic ${method.shortName} range: ${minWater}-${maxWater}g out).`,
      );
    }
    const rawPairRatio = clampedWater / doseG;
    if (rawPairRatio >= method.minRatio && rawPairRatio <= method.maxRatio) {
      waterG = clampedWater;
      ratio = Number(rawPairRatio.toFixed(2));
    } else {
      ratio = Number(
        clamp(rawPairRatio, method.minRatio, method.maxRatio).toFixed(2),
      );
      waterG = r1(doseG * ratio);
      warnings.push(
        `Requested water/dose ratio (1:${rawPairRatio.toFixed(1)}) clamped to safe ${method.name} bounds (1:${ratio}).`,
      );
    }
  } else if (hasValidTargetDose) {
    doseG = r1(
      clamp(request.targetDoseG!, isEspresso ? 7 : 4, isEspresso ? 32 : 250),
    );
    waterG = r1(doseG * ratio);
  } else if (techniqueId === 'aeropress_prismo') {
    // BT-144: Fellow Prismo brews 1:3.2 espresso-style concentrate shots (~58g water / ~18g dose);
    // rescale full-cup AeroPress carryover (e.g. 218g) cleanly into [48, 75]g water / [15, 24]g dose!
    const rawReqWater = hasValidTargetWater ? request.targetWaterG! : 58;
    if (!hasValidTargetWater) {
      waterG = 58;
    } else if (rawReqWater > 90) {
      waterG = Math.round(
        clamp(50 + ((rawReqWater - 100) / 160) * 16, 48, 75),
      );
      warnings.push(
        `Fellow Prismo brews concentrated espresso-style shots: scaled chamber water from ${Math.round(rawReqWater)}g to ${waterG}g.`,
      );
    } else {
      waterG = r1(clamp(rawReqWater, 36, 78));
    }
    const rawDose = waterG / ratio;
    doseG = r1(clamp(rawDose, 12, 24));
    if (rawDose < 12 || rawDose > 24) {
      waterG = Math.max(1, Math.round(doseG * ratio));
    }
  } else {
    const requestedWater = hasValidTargetWater
      ? request.targetWaterG!
      : (activeKalitaSpec?.defaultWaterG ?? method.defaultWaterG);
    if (isEspresso) {
      const minYield = method.minWaterG ?? 18;
      const maxYield = method.maxWaterG ?? 90;
      const clampedYield = r1(clamp(requestedWater, minYield, maxYield));
      if (requestedWater > maxYield) {
        warnings.push(
          `Espresso target yield capped from ${Math.round(requestedWater)}g to ${clampedYield}g (realistic ${method.shortName} range: ${minYield}-${maxYield}g out).`,
        );
      }
      waterG = clampedYield;
      const maxChamberDose = method.maxDoseG ?? 26;
      const rawDose = waterG / ratio;
      doseG = r1(clamp(rawDose, 7, maxChamberDose));
      if (rawDose < 7 || rawDose > maxChamberDose) {
        waterG = Math.max(1, Math.round(doseG * ratio));
      }
    } else {
      waterG = r1(clamp(requestedWater, 15, 3000));
      const maxChamberDose = method.maxDoseG ?? 250;
      const rawDose = waterG / ratio;
      doseG = r1(clamp(rawDose, 4, maxChamberDose));
      if (rawDose > maxChamberDose) {
        waterG = Math.max(1, Math.round(doseG * ratio));
        warnings.push(
          `Capped coffee dose at ${doseG}g (${method.name} physical chamber limit) and scaled water to ${waterG}g at 1:${ratio}.`,
        );
      } else if (rawDose < 4) {
        waterG = Math.max(1, Math.round(doseG * ratio));
      }
    }
  }

  const iceG = iceShare > 0 ? r1(waterG * iceShare) : 0;
  const hotWaterG = r1(Math.max(0.5, waterG - iceG));

  if (activeKalitaSpec) {
    if (
      activeKalitaSpec.overflowWarningAboveDoseG !== null &&
      doseG > activeKalitaSpec.overflowWarningAboveDoseG
    ) {
      warnings.push(
        `${activeKalitaSpec.name} basket holds ${activeKalitaSpec.recommendedDoseRangeG[0]}-${activeKalitaSpec.recommendedDoseRangeG[1]}g comfortably (${doseG}g requested); split into smaller center pulses below the #${activeKalitaSpec.sizeClass} rim or step up to a 185 dripper to prevent overflow.`,
      );
    } else if (
      activeKalitaSpec.shallowBedWarningBelowDoseG !== null &&
      doseG < activeKalitaSpec.shallowBedWarningBelowDoseG
    ) {
      warnings.push(
        `Shallow #${activeKalitaSpec.sizeClass} bed (${doseG}g in ${activeKalitaSpec.shortLabel}, ideal ${activeKalitaSpec.recommendedDoseRangeG[0]}-${activeKalitaSpec.recommendedDoseRangeG[1]}g): keep pours tight in the center or use a compact 155 basket so water does not channel shallow.`,
      );
    }
  }
  const isLightRoast =
    coffee.roastLevel === 'light' || coffee.roastLevel === 'medium_light';
  const effectiveBloomMult = isLightRoast
    ? Math.max(2.5, co2.bloomMultiplier)
    : Math.max(2.2, co2.bloomMultiplier);
  const effectiveBloomTimeS = isLightRoast
    ? Math.max(40, co2.bloomTimeS)
    : Math.max(35, co2.bloomTimeS);
  // Tight-chamber concentrated brewers (Phin, Moka, Turkish) bloom at authentic chamber
  // proportions (1.3-1.8x) so CO2 freshness scales smoothly without hitting the water cap.
  const isTightChamber =
    methodId === 'phin' || methodId === 'moka' || methodId === 'turkish';
  const bloomWaterG =
    isCold || isEspresso
      ? 0
      : isTightChamber
        ? r1(Math.min(hotWaterG * 0.42, doseG * (effectiveBloomMult * 0.6)))
        : r1(Math.min(hotWaterG * 0.35, doseG * effectiveBloomMult));
  const bloomTimeS =
    isCold || isEspresso
      ? 0
      : Math.min(
          techniqueId === 'hedrick_121' ? 125 : 75,
          effectiveBloomTimeS + extraBloomTimeS,
        );

  // Map microns -> calibrated grinder setting (honoring locked Gold Cup setting & bitter/sour directionality!)
  let mappedGrind = micronsToGrinderSetting(
    request.grinderId,
    grindUm,
    request.grinderCalibration,
  );
  if (lockedGrinderSetting !== null) {
    mappedGrind = {
      grinder: grinderProfile,
      setting: lockedGrinderSetting,
      label: formatGrinderSetting(grinderProfile, lockedGrinderSetting),
      clamped: false,
    };
  } else if (dialAnchorSetting !== null && dialGrindDirection !== 0) {
    const step = grinderProfile.stepSize >= 1 ? grinderProfile.stepSize : grinderProfile.stepSize;
    if (
      dialGrindDirection > 0 &&
      mappedGrind.setting <= dialAnchorSetting &&
      dialAnchorSetting < grinderProfile.maxSetting
    ) {
      const nudgedSetting = Math.min(
        grinderProfile.maxSetting,
        Number((dialAnchorSetting + step).toFixed(2)),
      );
      mappedGrind = {
        grinder: grinderProfile,
        setting: nudgedSetting,
        label: formatGrinderSetting(grinderProfile, nudgedSetting),
        clamped: nudgedSetting >= grinderProfile.maxSetting,
      };
      grindUm = Math.round(
        clamp(
          grinderSettingToMicrons(
            request.grinderId,
            nudgedSetting,
            request.grinderCalibration,
          ),
          method.grindRangeUm[0],
          method.grindRangeUm[1],
        ),
      );
    } else if (
      dialGrindDirection < 0 &&
      mappedGrind.setting >= dialAnchorSetting &&
      dialAnchorSetting > grinderProfile.minSetting
    ) {
      const nudgedSetting = Math.max(
        grinderProfile.minSetting,
        Number((dialAnchorSetting - step).toFixed(2)),
      );
      mappedGrind = {
        grinder: grinderProfile,
        setting: nudgedSetting,
        label: formatGrinderSetting(grinderProfile, nudgedSetting),
        clamped: nudgedSetting <= grinderProfile.minSetting,
      };
      grindUm = Math.round(
        clamp(
          grinderSettingToMicrons(
            request.grinderId,
            nudgedSetting,
            request.grinderCalibration,
          ),
          method.grindRangeUm[0],
          method.grindRangeUm[1],
        ),
      );
    }
  }
  const predictedOpticalD50Um = predictOmniOpticalD50Um(
    mappedGrind.grinder.id,
    mappedGrind.setting,
    request.omniCalibration,
  );
  const grindMicronLabel =
    predictedOpticalD50Um !== undefined
      ? `${predictedOpticalD50Um} µm D50`
      : `${grindUm} µm`;

  const isFilterFocusedGrinder =
    Boolean(grinderProfile.filterOnly) || grinderProfile.id === 'timemore-s3';
  const atZeroTouchFloor =
    grinderProfile.minSetting <= 1 && mappedGrind.setting <= grinderProfile.minSetting;

  if (methodId === 'turkish' && grinderProfile.burrType === 'blade') {
    warnings.push(
      `Blade grinder limit: ${grinderProfile.name} cannot produce true powder-fine Turkish (~150 µm); blade mills overheat beans and leave coarse boulders, so use a dedicated burr or Turkish mill.`,
    );
  } else if (methodId === 'turkish' && isFilterFocusedGrinder) {
    warnings.push(
      `Burr-rub limit: ${grinderProfile.name} is a filter-focused grinder, so powder-fine Turkish (~150 µm) sits at or below burr zero-point (${mappedGrind.label}); back off a few clicks or use a dedicated Turkish grinder to prevent burr contact.`,
    );
  } else if (
    methodId === 'turkish' &&
    (atZeroTouchFloor ||
      (grinderProfile.minUm > 175 &&
        (mappedGrind.clamped || mappedGrind.setting <= grinderProfile.minSetting)))
  ) {
    warnings.push(
      `Burr-clearance limit: ${grinderProfile.name} bottoms out near ${grinderProfile.minUm} µm (${mappedGrind.label}); verify burr clearance before grinding powder-fine Turkish.`,
    );
  } else if (
    isEspresso &&
    !isFilterFocusedGrinder &&
    (atZeroTouchFloor || (grinderProfile.minUm > 250 && mappedGrind.clamped))
  ) {
    warnings.push(
      `Burr-rub limit: target espresso grind (${grindMicronLabel}) sits right at ${grinderProfile.name}'s zero-point (${mappedGrind.label}); verify burr clearance before grinding.`,
    );
  } else if (mappedGrind.clamped) {
    warnings.push(
      `Target grind (${grindMicronLabel}) sits near the limit of ${mappedGrind.grinder.name} (${mappedGrind.label}).`,
    );
  }

  // Dynamic brew duration responding to dose/water batch size, grind resistance, process fines, roast & CO2 (BT-062 & BT-096)
  if (!isCold && !isEspresso) {
    const volSlope = isGravityFilter ? 0.22 : 0.12;
    const volDeltaS = Math.round(
      clamp((waterG - method.defaultWaterG) * volSlope, -36, 75),
    );
    const grindDragS = Math.round(
      clamp((method.defaultGrindUm - grindUm) * 0.18, -22, 30),
    );
    const processDragS =
      coffee.process === 'anaerobic' ||
      coffee.process === 'carbonic' ||
      coffee.process === 'co_ferment' ||
      coffee.process === 'thermal_shock'
        ? 15
        : coffee.process === 'natural'
          ? 12
          : coffee.process === 'wet_hulled'
            ? 10
            : coffee.process === 'honey'
              ? 6
              : 0;
    const decafDragS = coffee.decaf && isGravityFilter ? 18 : 0;
    const roastTimeS =
      coffee.roastLevel === 'light'
        ? 6
        : coffee.roastLevel === 'medium_light'
          ? 3
          : coffee.roastLevel === 'medium_dark'
            ? -5
            : coffee.roastLevel === 'dark'
              ? -9
              : 0;
    const co2TimeS =
      co2.stage === 'peak_degas'
        ? 12
        : co2.stage === 'fresh'
          ? 6
          : co2.stage === 'aged'
            ? -6
            : 0;

    totalTimeS = Math.round(
      clamp(
        totalTimeS +
          volDeltaS +
          grindDragS +
          processDragS +
          decafDragS +
          roastTimeS +
          co2TimeS +
          extraDrawdownTimeS,
        Math.max(60, Math.round(method.defaultBrewTimeS * 0.65)),
        Math.round(method.defaultBrewTimeS * 1.65),
      ),
    );
  } else if (isEspresso) {
    if (techniqueId === 'espresso_turbo') {
      const turboDeltaS = Math.round(
        clamp((method.defaultGrindUm + 75 - grindUm) * 0.08, -2, 3),
      );
      totalTimeS = Math.round(clamp(16 + turboDeltaS, 14, 19));
    } else if (techniqueId === 'espresso_blooming') {
      const bloomShotDeltaS = Math.round(
        clamp((method.defaultGrindUm - 12 - grindUm) * 0.1, -4, 5),
      );
      totalTimeS = Math.round(clamp(54 + bloomShotDeltaS, 48, 60));
    } else {
      const grindShotS = Math.round(
        clamp((method.defaultGrindUm - grindUm) * 0.12, -5, 5),
      );
      const maxStdShot =
        methodId === 'philips5500' ? 55 : methodId === 'flair_58' ? 40 : 33;
      totalTimeS = Math.round(clamp(totalTimeS + grindShotS, 24, maxStdShot));
    }
  } else if (isCold) {
    // Fuller & Rao (2017, Scientific Reports) + porosity-scaled Cold Brew steep window (11h–18h):
    // Dense light roasts & Liberica need 16–17h; porous dark/wet-hulled/decaf reach sweet equilibrium in 12–13h!
    const coldRoastDeltaS =
      coffee.roastLevel === 'light'
        ? 7200
        : coffee.roastLevel === 'medium_light'
          ? 3600
          : coffee.roastLevel === 'medium_dark'
            ? -3600
            : coffee.roastLevel === 'dark'
              ? -10800
              : 0;
    const coldSpeciesDeltaS =
      coffee.species === 'liberica' || coffee.species === 'excelsa' ? 3600 : 0;
    const coldPorosityDeltaS =
      coffee.decaf || coffee.process === 'wet_hulled' ? -3600 : 0;
    totalTimeS = Math.round(
      clamp(
        totalTimeS + coldRoastDeltaS + coldSpeciesDeltaS + coldPorosityDeltaS,
        39600, // 11h min
        64800, // 18h max
      ),
    );
  }

  // Dynamic physically-responsive target EY% + exact mass-balance inverse TDS solver (BT-062 & BT-065)
  const roastCeiling =
    coffee.roastLevel === 'light'
      ? 19.9
      : coffee.roastLevel === 'medium_light'
        ? 20.4
        : coffee.roastLevel === 'medium'
          ? 20.2
          : coffee.roastLevel === 'medium_dark'
            ? 19.5
            : coffee.roastLevel === 'dark'
              ? 18.8
              : 20.0;
  const rawProcessEyShift =
    coffee.process === 'anaerobic' ||
    coffee.process === 'carbonic' ||
    coffee.process === 'co_ferment' ||
    coffee.process === 'thermal_shock'
      ? 0.9
      : coffee.process === 'natural'
        ? 0.55
        : coffee.process === 'wet_hulled'
          ? 0.45
          : coffee.process === 'honey'
            ? 0.3
            : 0;
  // Dark-roasted porous beans already hit high pyrolysis solubility; damp redundant process EY lift
  const processEyShift =
    coffee.roastLevel === 'dark' ? rawProcessEyShift * 0.45 : rawProcessEyShift;
  const elevEyShift =
    effElevClass === 'very_high'
      ? -0.4
      : effElevClass === 'high'
        ? -0.15
        : effElevClass === 'low'
          ? 0.3
          : 0;
  const decafPenalty = coffee.decaf ? -1.3 : 0;
  const speciesEyShift =
    coffee.species === 'robusta'
      ? -1.25
      : coffee.species === 'blend'
        ? -0.55
        : coffee.species === 'liberica' || coffee.species === 'excelsa'
          ? -0.5
          : 0;
  const waterEyShift = clamp(
    (waterProfile.ghPpm - 68) * 0.004 - (waterProfile.khPpm - 40) * 0.003,
    -0.4,
    0.4,
  );
  // Subtle kinetic adjustment (damped so roast/process solubility differences aren't cancelled out)
  const kineticsScale = method.extractionPhysics === 'immersion' ? 0.15 : 0.35;
  const paramEyShift = clamp(
    kineticsScale *
      ((tempF - method.defaultTempF) * 0.05 +
        ((method.defaultGrindUm - grindUm) / 100) * 0.3 +
        (ratio - method.defaultRatio) * 0.25),
    -0.9,
    0.9,
  );
  const methodMidEy =
    (method.targetEyRangePct[0] + method.targetEyRangePct[1]) / 2;
  let targetEyPct = clamp(
    (roastCeiling * 0.65 + methodMidEy * 0.35) +
      processEyShift +
      elevEyShift +
      decafPenalty +
      speciesEyShift +
      waterEyShift +
      paramEyShift +
      techniqueOrGeometryEyShift,
    16.5,
    methodId === 'phin' ? 18.6 : 23.2,
  );
  if (sameCoffeeMeasuredEy !== undefined) {
    targetEyPct = clamp(
      targetEyPct * 0.65 + sameCoffeeMeasuredEy * 0.35,
      15.5,
      23.2,
    );
  }

  const minRetentionFloor = techniqueId === 'aeropress_prismo' ? 1.15 : 1.4;
  const effectiveRetentionRatio = clamp(
    method.retentionRatio + filterLrrDelta,
    minRetentionFloor,
    2.35,
  );
  const expectedYieldG = isEspresso
    ? waterG
    : r1(Math.max(waterG * 0.45, waterG - doseG * effectiveRetentionRatio));

  // Exact mass-balance inverse TDS solver guaranteeing <= 0.05% EY<->TDS conservation across ALL 14 methods & bases!
  // Physical note (Liang et al. 2021): full immersion equilibrium TDS is governed by total-water partition
  // regardless of whether the user chooses 'liang' or 'beverage' reporting basis (toggling display basis
  // changes reported EY, never magically inflating Cold Brew / French Press TDS!).
  const requestedBasis: ImmersionEyBasis = request.immersionBasis ?? 'liang';
  const effectiveBasis: ImmersionEyBasis =
    method.extractionPhysics === 'immersion' || method.extractionPhysics === 'hybrid'
      ? requestedBasis
      : 'beverage';
  const targetE = targetEyPct / 100;
  const rWater = waterG / doseG;
  const rBev = expectedYieldG / doseG;

  let solvedTdsPct: number;
  if (method.extractionPhysics === 'immersion') {
    // Exact inverse of Liang Eq. 4: E = [t / (1 - t)] * R_water => t = E / (R_water + E)
    solvedTdsPct = (targetE / (rWater + targetE)) * 100;
  } else if (method.extractionPhysics === 'hybrid') {
    // Physical hybrid equilibrium TDS is invariant to reporting basis ('liang' vs 'beverage');
    // prevents impossible >30% total-water EY on 1:3.2 Prismo concentrates when viewing beverage basis!
    let t = targetE / Math.max(0.1, 0.55 * rBev + 0.45 * rWater);
    for (let iter = 0; iter < 5; iter++) {
      const denom = 0.55 * rBev + (0.45 * rWater) / Math.max(0.5, 1 - t);
      t = targetE / Math.max(0.1, denom);
    }
    solvedTdsPct = t * 100;
  } else {
    solvedTdsPct = (targetEyPct * doseG) / expectedYieldG;
  }
  const predictedTdsPct = Number(clamp(solvedTdsPct, 0.3, 18.0).toFixed(2));

  const eyResult = computeExtractionYield({
    methodId,
    doseG,
    waterG,
    beverageOutG: expectedYieldG,
    tdsPct: predictedTdsPct,
    basis: effectiveBasis,
  });

  const extractionZone: BrewRecipe['extractionZone'] =
    eyResult.eyPct < 18.0
      ? 'under'
      : eyResult.eyPct > 22.5
        ? 'over'
        : 'balanced';

  const strengthZone: BrewRecipe['strengthZone'] =
    predictedTdsPct < 1.15
      ? 'light'
      : predictedTdsPct <= 1.55
        ? 'balanced'
        : predictedTdsPct <= 2.4
          ? 'strong'
          : 'concentrated';

  // Modeled peak slurry temperature inside the brewer (Gagné Ch. 4: Kettle Temp != Slurry Temp!)
  // Uses method.thermalLossF + material heat-sink/radiation + batch A/V factor.
  const baseKettleDropF = isCold
    ? 0
    : isEspresso || methodId === 'moka' || methodId === 'turkish' || methodId === 'siphon'
      ? method.thermalLossF
      : method.thermalLossF + 3.5; // Stream-air cooling + initial dry-grounds heat capacity (~3.5°F)
  const batchSlurryOffsetF =
    isGravityFilter && !isCold && methodId !== 'drip'
      ? clamp((method.defaultWaterG - waterG) * 0.008, -1.5, 2.0)
      : 0;
  const totalSlurryDropF = isCold
    ? 0
    : clamp(
        baseKettleDropF + materialSlurryDropExtraF + batchSlurryOffsetF,
        0,
        18,
      );
  const predictedSlurryTempF = isCold
    ? tempF
    : Number(clamp(tempF - totalSlurryDropF, 165, tempF).toFixed(1));
  const predictedSlurryTempC = fToC(predictedSlurryTempF);

  // Generate authentic timed PourStep[] schedule & dry pre-brew prepTip
  const stepParams: StepBuildParams = {
    methodId,
    techniqueId,
    ...(activeKalitaSpec ? { kalitaVariant: activeKalitaSpec.id } : {}),
    doseG,
    waterG,
    hotWaterG,
    iceG,
    expectedYieldG,
    bloomWaterG,
    bloomTimeS,
    totalTimeS,
    tempF,
    pulse46,
    agitationLevel,
    roastLevel: coffee.roastLevel,
    process: coffee.process,
    decaf: coffee.decaf,
  };
  const prepTip = buildPrepTip(stepParams);
  const steps = attachRecipePourTrajectories(buildPourSteps(stepParams), {
    methodId,
    techniqueId,
    kalitaVariant: activeKalitaSpec?.id,
    coffee,
  });

  const finalStepEnd = steps[steps.length - 1]?.endTimeS ?? totalTimeS;
  const resolvedTotalTimeS = Math.max(totalTimeS, finalStepEnd);
  const kettleFill = computeKettleFillPrediction({
    methodId,
    hotWaterG,
    tempF,
    altitudeBoilCapF,
    totalTimeS: resolvedTotalTimeS,
    filterMedium: effectiveFilterMedium,
    heatingMode: request.kettleHeatingMode,
  });

  const scienceWhy = activeKalitaSpec
    ? `${activeKalitaSpec.scienceWhy} Dialed to ${mappedGrind.label} (${grindMicronLabel}) at ${tempF}°F for 1:${ratio} (${doseG}g / ${waterG}g) targeting ${eyResult.eyPct}% EY.`
    : `${method.name} (${techniqueId}) dialed to ${mappedGrind.label} (${grindMicronLabel}) at ${tempF}°F for 1:${ratio} (${doseG}g / ${waterG}g) targeting ${eyResult.eyPct}% EY and ${predictedTdsPct}% TDS.`;

  return {
    methodId,
    techniqueId,
    ...(activeKalitaSpec ? { kalitaVariant: activeKalitaSpec.id } : {}),
    doseG,
    waterG,
    hotWaterG,
    iceG,
    ratio,
    expectedYieldG,
    kettleFill,
    tempF,
    tempC,
    predictedSlurryTempF,
    predictedSlurryTempC,
    altitudeBoilCapF,
    altitudeBoilCapC,
    wasBoilCapped,
    grindUm,
    predictedOpticalD50Um,
    grinderId: mappedGrind.grinder.id,
    grinderName: mappedGrind.grinder.name,
    grinderSetting: mappedGrind.setting,
    grinderSettingLabel: mappedGrind.label,
    grindTextureAnalogy: describeGrindKitchenTexture(
      predictedOpticalD50Um ?? grindUm,
    ),
    bloomWaterG,
    bloomTimeS,
    totalTimeS: resolvedTotalTimeS,
    prepTip,
    steps,
    predictedTdsPct,
    predictedEyPct: eyResult.eyPct,
    predictedEyBeveragePct: eyResult.eyBeveragePct,
    predictedEyTotalWaterPct: eyResult.eyTotalWaterPct,
    eyBasis: eyResult.basis,
    eyBasisLabel: eyResult.eyBasisLabel,
    extractionZone,
    strengthZone,
    co2FreshnessDays: co2.days,
    co2FreshnessStage: co2.stage,
    effectiveFilterMedium,
    agitationLevel,
    flavorGoalSummary: flavorGoal.summary,
    scienceWhy,
    reasons,
    adaptedFromHistory,
    warnings,
  };
}

/** Alias of `BrewRecipeRequest` & `synthesizeBrewRecipe` for advisor/variant callers (`BT-165`). */
export type BrewRecipeInput = BrewRecipeRequest;
export const computeBrewRecipe = synthesizeBrewRecipe;

export interface RecipeDialInDeltaInput {
  readonly grindDeltaUm: number;
  readonly tempDeltaF: number;
  readonly timeDeltaS: number;
}

/**
 * Physics-safe dial-in delta applier for an existing `BrewRecipe` (S4-CORE-2).
 *   - Keeps Cold Brew strictly inside `[38°F, 75°F]` (never jumping to `175°F`!).
 *   - Keeps hot brewers within `[175°F, min(210°F, altitudeBoilCapF - 1°F)]`.
 *   - Re-syncs any PourStep label/instruction referencing the old peak temperature
 *     (e.g. Turkish Steps 1–3 and Siphon Step 1) so the stat card and Step 1 ALWAYS agree 100%.
 */
export function applyRecipeDialInDeltas(
  recipe: BrewRecipe,
  deltas: RecipeDialInDeltaInput,
  calibration?: UserGrinderCalibration,
  omniCalibration?: OmniParticleCalibration,
): BrewRecipe {
  const grindDelta = Number.isFinite(deltas.grindDeltaUm) ? deltas.grindDeltaUm : 0;
  const tempDelta = Number.isFinite(deltas.tempDeltaF) ? deltas.tempDeltaF : 0;
  const timeDelta = Number.isFinite(deltas.timeDeltaS) ? deltas.timeDeltaS : 0;

  if (grindDelta === 0 && tempDelta === 0 && timeDelta === 0) {
    return recipe;
  }

  const method = getBrewMethod(recipe.methodId);
  const isCold = recipe.methodId === 'cold';
  const nextGrindUm = Math.round(
    clamp(
      recipe.grindUm + grindDelta,
      method.grindRangeUm[0],
      method.grindRangeUm[1],
    ),
  );
  const mapped = micronsToGrinderSetting(
    recipe.grinderId,
    nextGrindUm,
    calibration,
  );

  const practicalCapF = Number((recipe.altitudeBoilCapF - 0.5).toFixed(1));
  const seaLevelCeilingF =
    recipe.methodId === 'xbloom'
      ? 203
      : recipe.methodId === 'philips5500'
        ? 204
        : recipe.methodId === 'flair_58'
          ? 205
          : 210;
  const nextTempF = isCold
    ? clamp(Math.round(recipe.tempF), 38, 75)
    : Number(
        clamp(
          recipe.tempF + tempDelta,
          175,
          Math.min(seaLevelCeilingF, practicalCapF),
        ).toFixed(1),
      );
  const nextTempC = fToC(nextTempF);
  const appliedTempDeltaF = nextTempF - recipe.tempF;
  const nextSlurryTempF = isCold
    ? nextTempF
    : Number(
        clamp(recipe.predictedSlurryTempF + appliedTempDeltaF, 160, nextTempF).toFixed(
          1,
        ),
      );
  const nextSlurryTempC = fToC(nextSlurryTempF);

  const oldRoundedF = Math.round(recipe.tempF);
  const newRoundedF = Math.round(nextTempF);
  const syncedSteps =
    oldRoundedF !== newRoundedF
      ? recipe.steps.map((step) => {
          const oldToken = `${oldRoundedF}°F`;
          const newToken = `${newRoundedF}°F`;
          if (
            !step.label.includes(oldToken) &&
            !step.instruction.includes(oldToken)
          ) {
            return step;
          }
          return {
            ...step,
            label: step.label.split(oldToken).join(newToken),
            instruction: step.instruction.split(oldToken).join(newToken),
          };
        })
      : recipe.steps;

  const minTimeS = isCold ? 28800 : 20;
  const nextTotalTimeS = Math.max(
    minTimeS,
    Math.round(recipe.totalTimeS + timeDelta),
  );
  const nextKettleFill = computeKettleFillPrediction({
    methodId: recipe.methodId,
    hotWaterG: recipe.hotWaterG,
    tempF: nextTempF,
    altitudeBoilCapF: recipe.altitudeBoilCapF,
    totalTimeS: nextTotalTimeS,
    filterMedium: recipe.effectiveFilterMedium,
    heatingMode: recipe.kettleFill?.heatingMode,
  });

  const nextOpticalD50Um =
    omniCalibration !== undefined
      ? predictOmniOpticalD50Um(recipe.grinderId, mapped.setting, omniCalibration)
      : recipe.predictedOpticalD50Um !== undefined
        ? predictOmniOpticalD50Um(recipe.grinderId, mapped.setting, {
            grinderId: recipe.grinderId,
            dial: recipe.grinderSettingLabel,
            d50Um: recipe.predictedOpticalD50Um,
          })
        : undefined;

  return {
    ...recipe,
    grindUm: nextGrindUm,
    predictedOpticalD50Um: nextOpticalD50Um,
    grinderSetting: mapped.setting,
    grinderSettingLabel: mapped.label,
    grindTextureAnalogy: describeGrindKitchenTexture(
      nextOpticalD50Um ?? nextGrindUm,
    ),
    tempF: nextTempF,
    tempC: nextTempC,
    predictedSlurryTempF: nextSlurryTempF,
    predictedSlurryTempC: nextSlurryTempC,
    kettleFill: nextKettleFill,
    totalTimeS: nextTotalTimeS,
    steps: syncedSteps,
  };
}

/**
 * 20-Year Coffee Experimenter Stage-by-Stage Custom Per-Pulse Override (`BT-138`).
 *
 * Accepts an arbitrary user-authored `CustomPourPulseInput[]` sequence, enforces
 * Clausius-Clapeyron local boiling-point safety on every stage temperature, and
 * recomputes cumulative `PourStep[]` targets, `hotWaterG`, `waterG`, `ratio`,
 * `expectedYieldG`, `totalTimeS`, volume-weighted `predictedSlurryTempC`/`F`,
 * `kettleFill`, and pulse-fractionated percolation/immersion `predictedEyPct` & `predictedTdsPct`.
 */
export function applyCustomPourPulses(
  baseRecipe: BrewRecipe,
  pulses: readonly CustomPourPulseInput[],
  tempUnit: TempUnit = 'F',
): BrewRecipe {
  if (!Array.isArray(pulses) || pulses.length === 0) {
    return baseRecipe;
  }

  const method = getBrewMethod(baseRecipe.methodId);
  const isCold = baseRecipe.methodId === 'cold';
  const isEspresso =
    baseRecipe.methodId === 'espresso' ||
    baseRecipe.methodId === 'flair_58' ||
    baseRecipe.methodId === 'philips5500';
  const maxAllowedC = isCold
    ? 25
    : Number(
        Math.min(
          baseRecipe.methodId === 'xbloom'
            ? 95
            : baseRecipe.methodId === 'philips5500' ||
                baseRecipe.methodId === 'flair_58'
              ? 96
              : 99,
          baseRecipe.altitudeBoilCapC - 0.3,
        ).toFixed(1),
      );
  const minAllowedC = isCold ? 3 : 20;

  const sortedPulses = [...pulses]
    .map((raw, idx) => {
      const waterDeltaG =
        Number.isFinite(raw.waterDeltaG) && raw.waterDeltaG >= 0
          ? r1(clamp(raw.waterDeltaG, 0, 3000))
          : 0;
      const durationS =
        Number.isFinite(raw.durationS) && raw.durationS > 0
          ? Math.max(1, Math.round(clamp(raw.durationS, 1, 72000)))
          : 25;
      const startS =
        Number.isFinite(raw.startS) && raw.startS >= 0
          ? Math.round(clamp(raw.startS, 0, 72000))
          : idx * 30;
      const stageTempC =
        raw.tempC !== undefined && Number.isFinite(raw.tempC)
          ? Number(clamp(raw.tempC, minAllowedC, maxAllowedC).toFixed(1))
          : Number(clamp(baseRecipe.tempC, minAllowedC, maxAllowedC).toFixed(1));
      const label =
        (raw.label ?? '').trim() ||
        (idx === 0 ? 'Custom Bloom' : `Custom Pulse ${idx + 1}`);
      return {
        label,
        waterDeltaG,
        startS,
        durationS,
        stageTempC,
        agitation: raw.agitation,
        note: raw.note?.trim(),
      };
    })
    .sort((a, b) => a.startS - b.startS);

  // Preserve leading Flash-Iced carafe-ice step if baseRecipe uses Flash Iced and user pulses are hot pours
  const steps: PourStep[] = [];
  let cursorS = 0;
  let cumWaterG = 0;
  const baseIceG =
    baseRecipe.iceG > 0 &&
    (baseRecipe.techniqueId === 'flash' || baseRecipe.techniqueId === 'iceafter')
      ? baseRecipe.iceG
      : 0;

  if (baseRecipe.techniqueId === 'flash' && baseIceG > 0) {
    steps.push({
      index: 0,
      kind: 'ice',
      label: 'Load Carafe Ice',
      instruction: `Rinse filter hot and discard rinse first, then place ${wG(baseIceG)}g clean ice into the server and tare.`,
      startTimeS: 0,
      endTimeS: 10,
      pourWaterG: 0,
      cumulativeWaterG: 0,
      isIceStep: true,
    });
    cursorS = 10;
  }

  let weightedTempSum = 0;
  let activePourCount = 0;

  sortedPulses.forEach((p, idx) => {
    const startTimeS = Math.max(cursorS, p.startS);
    const endTimeS = Math.max(startTimeS + 1, startTimeS + p.durationS);
    cumWaterG = r1(cumWaterG + p.waterDeltaG);
    if (p.waterDeltaG > 0) {
      activePourCount++;
      weightedTempSum += p.stageTempC * p.waterDeltaG;
    }

    const tempDisplay =
      tempUnit === 'C'
        ? `${p.stageTempC}°C`
        : `${Math.round(cToF(p.stageTempC))}°F`;
    const agPhrase =
      p.agitation === 'active'
        ? 'with brisk swirl'
        : p.agitation === 'gentle'
          ? 'with calm low stream'
          : 'in steady circles';
    const noteSuffix = p.note ? ` (${p.note.replace(/—/g, '-')})` : '';

    const instruction =
      p.waterDeltaG > 0
        ? `Pour ${wG(p.waterDeltaG)}g at ${tempDisplay} ${agPhrase} to reach ${wG(cumWaterG)}g total${noteSuffix}.`
        : `Hold and let the coffee bed drain or steep for ${p.durationS}s at ${wG(cumWaterG)}g total${noteSuffix}.`;

    const kind: PourPhaseKind =
      p.waterDeltaG <= 0
        ? idx === sortedPulses.length - 1
          ? 'drawdown'
          : 'steep'
        : idx === 0
          ? 'bloom'
          : 'pour';

    steps.push({
      index: steps.length,
      kind,
      label: p.label.replace(/—/g, '-'),
      instruction,
      startTimeS,
      endTimeS,
      pourWaterG: p.waterDeltaG,
      cumulativeWaterG: cumWaterG,
      ...(p.waterDeltaG > 0
        ? { flowRateGps: r1(p.waterDeltaG / Math.max(4, Math.min(p.durationS, 20))) }
        : {}),
      ...(p.agitation
        ? {
            agitationCue:
              p.agitation === 'active'
                ? 'Active swirl / turbulence'
                : p.agitation === 'gentle'
                  ? 'Gentle laminar low-agitation stream'
                  : 'Moderate concentric pour',
          }
        : {}),
    });
    cursorS = endTimeS;
  });

  if (baseRecipe.techniqueId === 'iceafter' && baseIceG > 0) {
    steps.push({
      index: steps.length,
      kind: 'ice',
      label: isEspresso ? 'Pour Espresso Over Ice' : 'Pour Brew Over Ice',
      instruction: `Swirl the hot brew and pour smoothly over ${wG(baseIceG)}g fresh ice cubes to chill.`,
      startTimeS: cursorS,
      endTimeS: cursorS + 15,
      pourWaterG: 0,
      cumulativeWaterG: r1(cumWaterG + baseIceG),
      isIceStep: true,
    });
    cursorS += 15;
  }

  const nextHotWaterG = cumWaterG > 0 ? cumWaterG : baseRecipe.hotWaterG;
  const nextWaterG = r1(nextHotWaterG + baseIceG);
  const nextDoseG = Math.max(0.5, baseRecipe.doseG);
  const nextRatio = Number((nextWaterG / nextDoseG).toFixed(2));
  const nextTotalTimeS = Math.max(10, cursorS);

  const primaryTempC =
    cumWaterG > 0
      ? Number(clamp(weightedTempSum / cumWaterG, minAllowedC, maxAllowedC).toFixed(1))
      : Number(clamp(baseRecipe.tempC, minAllowedC, maxAllowedC).toFixed(1));
  const primaryTempF = cToF(primaryTempC);
  const wasBoilCapped =
    !isCold &&
    sortedPulses.some(
      (raw, idx) =>
        pulses[idx]?.tempC !== undefined &&
        Number.isFinite(pulses[idx]!.tempC!) &&
        pulses[idx]!.tempC! > maxAllowedC + 0.05 &&
        raw.stageTempC <= maxAllowedC,
    );

  const baseDropC = Math.max(0, baseRecipe.tempC - baseRecipe.predictedSlurryTempC);
  const nextSlurryTempC = isCold
    ? primaryTempC
    : Number(clamp(primaryTempC - baseDropC, 18, primaryTempC).toFixed(1));
  const nextSlurryTempF = cToF(nextSlurryTempC);

  const nextExpectedYieldG = isEspresso
    ? nextWaterG
    : r1(
        Math.max(
          nextWaterG * 0.45,
          nextWaterG - nextDoseG * method.retentionRatio,
        ),
      );

  // Physics-coupled EY% & TDS% shift from custom pulse fractionation, ratio, thermal shift, and contact time:
  // More clean fresh-water pulses in percolation maintain higher concentration gradient (Gagné / Liang 2021).
  const basePourCount = Math.max(
    1,
    baseRecipe.steps.filter((s) => s.pourWaterG > 0).length,
  );
  const pulseCountShiftEy =
    method.extractionPhysics === 'percolation' ||
    method.extractionPhysics === 'hybrid'
      ? clamp((activePourCount - basePourCount) * 0.24, -0.7, 0.9)
      : 0;
  const ratioShiftEy = clamp((nextRatio - baseRecipe.ratio) * 0.28, -1.6, 1.6);
  const tempShiftEy = isCold
    ? 0
    : clamp((primaryTempC - baseRecipe.tempC) * 0.09, -1.2, 1.0);
  const timeShiftEy = isCold
    ? 0
    : clamp(
        ((nextTotalTimeS - baseRecipe.totalTimeS) /
          Math.max(25, baseRecipe.totalTimeS)) *
          1.1,
        -1.0,
        1.1,
      );

  const nextTargetEy = clamp(
    baseRecipe.predictedEyPct +
      pulseCountShiftEy +
      ratioShiftEy +
      tempShiftEy +
      timeShiftEy,
    13.5,
    24.5,
  );

  let nextTdsPct: number;
  if (method.extractionPhysics === 'immersion') {
    const e = nextTargetEy / 100;
    const rw = nextWaterG / nextDoseG;
    nextTdsPct = (e / Math.max(0.2, rw + e)) * 100;
  } else {
    nextTdsPct = (nextTargetEy * nextDoseG) / Math.max(5, nextExpectedYieldG);
  }
  const clampedTdsPct = Number(clamp(nextTdsPct, 0.3, 18.0).toFixed(2));
  const eyRes = computeExtractionYield({
    methodId: baseRecipe.methodId,
    doseG: nextDoseG,
    waterG: nextWaterG,
    beverageOutG: nextExpectedYieldG,
    tdsPct: clampedTdsPct,
    basis: baseRecipe.eyBasis,
  });

  const extractionZone: BrewRecipe['extractionZone'] =
    eyRes.eyPct < 18.0 ? 'under' : eyRes.eyPct > 22.5 ? 'over' : 'balanced';
  const strengthZone: BrewRecipe['strengthZone'] =
    clampedTdsPct < 1.15
      ? 'light'
      : clampedTdsPct <= 1.55
        ? 'balanced'
        : clampedTdsPct <= 2.4
          ? 'strong'
          : 'concentrated';

  const decoratedSteps = attachRecipePourTrajectories(steps, {
    methodId: baseRecipe.methodId,
    techniqueId: baseRecipe.techniqueId,
    kalitaVariant: baseRecipe.kalitaVariant,
  });
  const firstWaterStep = decoratedSteps.find((s) => s.pourWaterG > 0);
  const nextKettleFill = computeKettleFillPrediction({
    methodId: baseRecipe.methodId,
    hotWaterG: nextHotWaterG,
    tempF: primaryTempF,
    altitudeBoilCapF: baseRecipe.altitudeBoilCapF,
    totalTimeS: nextTotalTimeS,
    filterMedium: baseRecipe.effectiveFilterMedium,
    heatingMode: baseRecipe.kettleFill?.heatingMode,
  });

  const customReason: RecipeReason = {
    factor: `Custom Per-Pulse Schedule (${activePourCount} Pour${activePourCount === 1 ? '' : 's'})`,
    summary: `User-authored ${sortedPulses.length}-stage schedule (${nextHotWaterG}g hot water at ~${tempUnit === 'C' ? `${primaryTempC}°C` : `${Math.round(primaryTempF)}°F`}, 1:${nextRatio}).`,
    detail:
      'Recomputed cumulative pulse masses, volume-weighted slurry heat, local boiling-point safety, and percolation/immersion mass-transfer extraction yield.',
    deltaSummary: `${activePourCount} pours, 1:${nextRatio}, ${formatBrewDuration(nextTotalTimeS)}`,
    evidenceTier: 'physics_model',
  };

  return {
    ...baseRecipe,
    waterG: nextWaterG,
    hotWaterG: nextHotWaterG,
    iceG: baseIceG,
    ratio: nextRatio,
    expectedYieldG: nextExpectedYieldG,
    kettleFill: nextKettleFill,
    tempF: primaryTempF,
    tempC: primaryTempC,
    predictedSlurryTempF: nextSlurryTempF,
    predictedSlurryTempC: nextSlurryTempC,
    wasBoilCapped: baseRecipe.wasBoilCapped || wasBoilCapped,
    grindTextureAnalogy:
      baseRecipe.grindTextureAnalogy ??
      describeGrindKitchenTexture(
        baseRecipe.predictedOpticalD50Um ?? baseRecipe.grindUm,
      ),
    hasCustomPulses: true,
    bloomWaterG: firstWaterStep ? firstWaterStep.pourWaterG : 0,
    bloomTimeS: firstWaterStep
      ? Math.max(0, firstWaterStep.endTimeS - firstWaterStep.startTimeS)
      : 0,
    totalTimeS: nextTotalTimeS,
    steps: decoratedSteps,
    predictedTdsPct: clampedTdsPct,
    predictedEyPct: eyRes.eyPct,
    predictedEyBeveragePct: eyRes.eyBeveragePct,
    predictedEyTotalWaterPct: eyRes.eyTotalWaterPct,
    extractionZone,
    strengthZone,
    reasons: [
      customReason,
      ...baseRecipe.reasons.filter(
        (r) => !r.factor.startsWith('Custom Per-Pulse Schedule'),
      ),
    ],
  };
}

// ---------------------------------------------------------------------------
// 5. Method-Aware SCA Brewing Control Chart Projection (Screen 4 Crisp 2D SVG)
// ---------------------------------------------------------------------------

export interface ControlChartPoint {
  id: string;
  label: string;
  eyPct: number;
  tdsPct: number;
  /** Normalized [0, 1] plot coordinates (x = EY left->right, y = TDS bottom->top). */
  xNorm: number;
  yNorm: number;
  kind: 'current' | 'history' | 'gold';
  date?: string;
  methodId?: LegacyRecordMethodId;
  ratingStars?: number;
  cvaScore?: number;
  isModeled: boolean;
}

export interface ControlChartAxis {
  min: number;
  max: number;
  ticks: number[];
  label: string;
}

export interface ControlChartRatioLine {
  ratio: number;
  label: string;
  x0Norm: number;
  y0Norm: number;
  x1Norm: number;
  y1Norm: number;
}

export interface ControlChartData {
  methodId: BrewMethodId;
  chartRegime: 'filter' | 'concentrate' | 'espresso';
  eyAxis: ControlChartAxis;
  tdsAxis: ControlChartAxis;
  sweetSpot: {
    eyMin: number;
    eyMax: number;
    tdsMin: number;
    tdsMax: number;
    x0Norm: number;
    x1Norm: number;
    y0Norm: number;
    y1Norm: number;
  };
  ratioLines: ControlChartRatioLine[];
  currentPoint: ControlChartPoint;
  historyPoints: ControlChartPoint[];
  eyBasis: ImmersionEyBasis;
  eyBasisNote: string;
}

function chartRegimeForMethod(
  methodId: BrewMethodId,
  recipeRatio = 3.2,
): 'filter' | 'concentrate' | 'espresso' {
  if (methodId === 'philips5500') {
    return recipeRatio > 4.5 ? 'concentrate' : 'espresso';
  }
  if (methodId === 'espresso' || methodId === 'flair_58') return 'espresso';
  if (
    methodId === 'moka' ||
    methodId === 'turkish' ||
    methodId === 'phin' ||
    methodId === 'cold'
  ) {
    return 'concentrate';
  }
  return 'filter';
}

function buildNumericTicks(min: number, max: number, step: number): number[] {
  const ticks: number[] = [];
  const start = Math.ceil(min / step) * step;
  for (let v = start; v <= max + step * 0.001; v += step) {
    ticks.push(Number(v.toFixed(2)));
  }
  return ticks;
}

function clipRatioLineToBounds(
  ratio: number,
  slopeTdsPerEy: number,
  eyMin: number,
  eyMax: number,
  tdsMin: number,
  tdsMax: number,
): { ey0: number; tds0: number; ey1: number; tds1: number } | null {
  // TDS = slopeTdsPerEy * EY -> find intersection segment with [eyMin, eyMax] x [tdsMin, tdsMax]
  if (slopeTdsPerEy <= 0 || !Number.isFinite(slopeTdsPerEy)) return null;
  const eyFromTdsMin = tdsMin / slopeTdsPerEy;
  const eyFromTdsMax = tdsMax / slopeTdsPerEy;
  const ey0 = Math.max(eyMin, eyFromTdsMin);
  const ey1 = Math.min(eyMax, eyFromTdsMax);
  if (ey1 <= ey0 + 0.1) return null;
  const tds0 = ey0 * slopeTdsPerEy;
  const tds1 = ey1 * slopeTdsPerEy;
  if (!Number.isFinite(ratio)) return null;
  return { ey0, tds0, ey1, tds1 };
}

/**
 * Project the current brew recipe and matching historical brews onto an authentic,
 * method-aware SCA Brewing Control Chart (Extraction Yield % vs. Strength TDS %).
 * Automatically scales axes for Filter/Immersion, Concentrate (Moka/Turkish/Phin/Cold),
 * and 9-Bar Espresso, with clipped constant-ratio iso-lines and normalized SVG coordinates.
 */
export function buildControlChartData(
  recipe: BrewRecipe,
  history: readonly TastingRecord[] = [],
  coffee?: Pick<CoffeeBag, 'coffeeId' | 'legacyCoffeeIds' | 'roaster' | 'name'>,
): ControlChartData {
  const method = getBrewMethod(recipe.methodId);
  const regime = chartRegimeForMethod(recipe.methodId, recipe.ratio);

  // Extract matching historical points for this coffee in the same strength regime
  const idSet = new Set<string>();
  let coffeeIdentity: string | null = null;
  if (coffee) {
    if (coffee.coffeeId) idSet.add(coffee.coffeeId.trim().toLowerCase());
    for (const lid of coffee.legacyCoffeeIds ?? []) {
      if (lid) idSet.add(lid.trim().toLowerCase());
    }
    const k = normalizeCoffeeIdentityKey(coffee.roaster, coffee.name);
    if (k !== '||') coffeeIdentity = k;
  }

  interface RawHistPoint {
    id: string;
    label: string;
    eyPct: number;
    tdsPct: number;
    kind: 'history' | 'gold';
    date: string;
    methodId: LegacyRecordMethodId;
    ratingStars?: number;
    cvaScore?: number;
    isModeled: boolean;
  }

  const rawHist: RawHistPoint[] = [];
  if (history.length > 0 && coffee) {
    const matched = history
      .filter((t) => {
        const cid = t.coffeeId.trim().toLowerCase();
        const rk = normalizeCoffeeIdentityKey(t.coffee.roaster, t.coffee.coffeeName);
        return idSet.has(cid) || (coffeeIdentity !== null && rk === coffeeIdentity);
      })
      .sort((a, b) => {
        const da = a.cuppingDate || a.savedAt.slice(0, 10) || '';
        const db = b.cuppingDate || b.savedAt.slice(0, 10) || '';
        return da.localeCompare(db);
      });

    let tryNum = 0;
    for (const t of matched) {
      tryNum++;
      let ey = t.brew.eyPct;
      let tds = t.brew.tdsPct;
      let isModeled = false;

      // Recompute EY if refractometer TDS + brew masses were logged without EY
      if (
        (ey === undefined || !Number.isFinite(ey)) &&
        tds !== undefined &&
        Number.isFinite(tds) &&
        tds > 0 &&
        t.brew.doseG &&
        t.brew.waterG
      ) {
        const calc = computeExtractionYield({
          methodId: recipe.methodId,
          doseG: t.brew.doseG,
          waterG: t.brew.waterG,
          beverageOutG: t.brew.outG,
          tdsPct: tds,
          basis: recipe.eyBasis,
        });
        ey = calc.eyPct;
      }

      // Fall back to modeled EY & modeled TDS when refractometer wasn't used
      if (
        (ey === undefined || !Number.isFinite(ey)) &&
        t.brew.eyModelPct !== undefined &&
        Number.isFinite(t.brew.eyModelPct)
      ) {
        ey = t.brew.eyModelPct;
        isModeled = true;
      }
      if (
        ey !== undefined &&
        Number.isFinite(ey) &&
        (tds === undefined || !Number.isFinite(tds) || tds <= 0)
      ) {
        const effRatio = t.brew.ratio ?? recipe.ratio;
        const denom =
          method.extractionPhysics === 'immersion' || recipe.methodId === 'espresso'
            ? Math.max(1, effRatio)
            : Math.max(1, effRatio - method.retentionRatio);
        tds = Number((ey / denom).toFixed(2));
        isModeled = true;
      }

      if (
        ey === undefined ||
        tds === undefined ||
        !Number.isFinite(ey) ||
        !Number.isFinite(tds) ||
        ey <= 0 ||
        tds <= 0
      ) {
        continue;
      }

      // Skip wildly cross-regime outliers (e.g. a 10% TDS espresso dot on a 1.3% filter chart)
      if (regime === 'filter' && tds > 3.2) continue;
      if (regime === 'espresso' && tds < 3.5) continue;

      rawHist.push({
        id: t.id,
        label: `Try #${tryNum}`,
        eyPct: Number(ey.toFixed(2)),
        tdsPct: Number(tds.toFixed(2)),
        kind: t.dialIn.locked ? 'gold' : 'history',
        date: t.cuppingDate || t.savedAt.slice(0, 10),
        methodId: t.brew.methodId,
        ratingStars: t.quick.ratingStars,
        cvaScore: t.cva.totalScore,
        isModeled,
      });
    }
  }

  // Baseline axis domains per regime, expanded cleanly if current/history points sit near edges
  let eyMin = 14;
  let eyMax = 26;
  let tdsMin = regime === 'espresso' ? 6.0 : regime === 'concentrate' ? 1.5 : 0.9;
  let tdsMax = regime === 'espresso' ? 14.0 : regime === 'concentrate' ? 5.0 : 1.8;
  const tdsStep = regime === 'espresso' ? 2.0 : regime === 'concentrate' ? 0.5 : 0.15;

  const allEys = [
    recipe.predictedEyPct,
    method.targetEyRangePct[0],
    method.targetEyRangePct[1],
    ...rawHist.map((p) => p.eyPct),
  ];
  const allTdss = [
    recipe.predictedTdsPct,
    method.targetTdsRangePct[0],
    method.targetTdsRangePct[1],
    ...rawHist.map((p) => p.tdsPct),
  ];

  const minPointEy = Math.min(...allEys);
  const maxPointEy = Math.max(...allEys);
  if (minPointEy < eyMin + 0.5) eyMin = Math.max(8, Math.floor(minPointEy - 1));
  if (maxPointEy > eyMax - 0.5) eyMax = Math.min(32, Math.ceil(maxPointEy + 1));

  const minPointTds = Math.min(...allTdss);
  const maxPointTds = Math.max(...allTdss);
  if (minPointTds < tdsMin + tdsStep * 0.25) {
    tdsMin = Math.max(
      0.2,
      Number((Math.floor((minPointTds - tdsStep * 0.5) / tdsStep) * tdsStep).toFixed(2)),
    );
  }
  if (maxPointTds > tdsMax - tdsStep * 0.25) {
    tdsMax = Number(
      (Math.ceil((maxPointTds + tdsStep * 0.5) / tdsStep) * tdsStep).toFixed(2),
    );
  }

  const normX = (ey: number): number =>
    Number(clamp((ey - eyMin) / Math.max(0.1, eyMax - eyMin), 0, 1).toFixed(4));
  const normY = (tds: number): number =>
    Number(clamp((tds - tdsMin) / Math.max(0.05, tdsMax - tdsMin), 0, 1).toFixed(4));

  const sweetSpot = {
    eyMin: method.targetEyRangePct[0],
    eyMax: method.targetEyRangePct[1],
    tdsMin: method.targetTdsRangePct[0],
    tdsMax: method.targetTdsRangePct[1],
    x0Norm: normX(method.targetEyRangePct[0]),
    x1Norm: normX(method.targetEyRangePct[1]),
    y0Norm: normY(method.targetTdsRangePct[0]),
    y1Norm: normY(method.targetTdsRangePct[1]),
  };

  // Constant-ratio diagonal iso-lines
  const candidateRatios =
    regime === 'espresso'
      ? [1.5, 2.0, 2.5, 3.0]
      : regime === 'concentrate'
        ? [6, 8, 10, 12]
        : [13, 15, 16, 17, 18];

  const ratioLines: ControlChartRatioLine[] = [];
  for (const r of candidateRatios) {
    const denom =
      regime === 'espresso' ||
      (method.extractionPhysics === 'immersion' && recipe.eyBasis === 'liang')
        ? r
        : Math.max(1, r - method.retentionRatio);
    const slope = 1 / denom;
    const seg = clipRatioLineToBounds(r, slope, eyMin, eyMax, tdsMin, tdsMax);
    if (!seg) continue;
    ratioLines.push({
      ratio: r,
      label: `1:${r}`,
      x0Norm: normX(seg.ey0),
      y0Norm: normY(seg.tds0),
      x1Norm: normX(seg.ey1),
      y1Norm: normY(seg.tds1),
    });
  }

  const currentPoint: ControlChartPoint = {
    id: 'current-recipe',
    label: 'This Brew',
    eyPct: recipe.predictedEyPct,
    tdsPct: recipe.predictedTdsPct,
    xNorm: normX(recipe.predictedEyPct),
    yNorm: normY(recipe.predictedTdsPct),
    kind: 'current',
    methodId: recipe.methodId,
    isModeled: true,
  };

  const historyPoints: ControlChartPoint[] = rawHist.map((h) => ({
    ...h,
    xNorm: normX(h.eyPct),
    yNorm: normY(h.tdsPct),
  }));

  const eyBasisNote =
    recipe.eyBasis === 'liang' && method.extractionPhysics === 'immersion'
      ? 'Liang (2021) total-water immersion EY basis'
      : recipe.eyBasis === 'liang' && method.extractionPhysics === 'hybrid'
        ? 'Hybrid percolation/immersion EY basis'
        : 'Gagné / SCA beverage-weight EY basis';

  return {
    methodId: recipe.methodId,
    chartRegime: regime,
    eyAxis: {
      min: eyMin,
      max: eyMax,
      ticks: buildNumericTicks(eyMin, eyMax, 2),
      label: 'Extraction Yield (EY %)',
    },
    tdsAxis: {
      min: tdsMin,
      max: tdsMax,
      ticks: buildNumericTicks(tdsMin, tdsMax, tdsStep),
      label: 'Strength (TDS %)',
    },
    sweetSpot,
    ratioLines,
    currentPoint,
    historyPoints,
    eyBasis: recipe.eyBasis,
    eyBasisNote,
  };
}

// ---------------------------------------------------------------------------
// 6. Physics-Driven Pour-Flow Sparkline Data (Screen 3 Technique Wave Cards)
// ---------------------------------------------------------------------------

export interface PourCurvePoint {
  /** Normalized elapsed time in [0, 1]. */
  t01: number;
  /** Normalized active pour flow intensity in [0, 1]. */
  flow01: number;
  /** Strictly non-decreasing cumulative liquid fraction in [0, 1]. */
  cumulative01: number;
  phase: PourPhaseKind;
}

export interface TechniquePourCurve {
  techniqueId: BrewTechniqueId;
  methodId: BrewMethodId;
  /** Concise 3–5 word taste outcome for the Technique Card subtitle. */
  tasteOutcome: string;
  pourCount: number;
  iceFraction: number;
  points: PourCurvePoint[];
}

const TECHNIQUE_TASTE_OUTCOMES: Record<BrewTechniqueId, string> = {
  standard: 'Balanced sweetness & clarity',
  pulse: 'Bright layered pulse control',
  flash: 'Crisp aromatic flash-chill',
  iceafter: 'Smooth slow-chilled body',
  hoffmann: 'Hot 5-pulse single-cup sweetness',
  hedrick_121: '2-min bloom crystal clarity',
  rao_two_pour: 'High-evenness flat-bed sweetness',
  osmotic_flow: 'Plush center-dome syrupy body',
  april_50_50: 'Tea-clean Nordic 50/50 balance',
  gagne_zero_bypass: 'Lush piston-even zero-bypass',
  aeropress_inverted: 'Full zero-drip immersion body',
  aeropress_prismo: 'Velvety 1:3.2 espresso-style shot',
  espresso_turbo: 'Juicy 16s 6-bar turbo clarity',
  espresso_blooming: 'Syrupy 30s-bloom light-roast pull',
};

const REFERENCE_CURVE_COFFEE: CoffeeBag = {
  id: 'curve-ref',
  coffeeId: 'curve-ref',
  roaster: 'Reference',
  name: 'Balanced Washed',
  origin: 'Colombia',
  species: 'arabica',
  blend: false,
  roastLevel: 'medium',
  process: 'washed',
  decaf: false,
  elevationClass: 'mid',
  roastDate: '2026-12-16',
  bagNotes: ['Caramel', 'Citrus'],
};

/**
 * Compute normalized, physics-driven pour-rhythm curve points directly from
 * `synthesizeBrewRecipe()`'s real timed `PourStep[]` schedule (zero fake squiggles).
 */
export function buildTechniquePourCurve(
  techniqueId: BrewTechniqueId,
  methodId: BrewMethodId = 'v60',
): TechniquePourCurve {
  const effectiveMethodId: BrewMethodId = isTechniqueCompatible(
    methodId,
    techniqueId,
  )
    ? methodId
    : (BREW_TECHNIQUES[techniqueId]?.compatibleMethods[0] ?? 'v60');

  const recipe = synthesizeBrewRecipe({
    coffee: REFERENCE_CURVE_COFFEE,
    methodId: effectiveMethodId,
    techniqueId,
    grinderId: 'timemore-s3',
    brewDate: '2026-12-30',
  });

  const totalS = Math.max(1, recipe.totalTimeS);
  const iceFraction =
    recipe.waterG > 0 ? Number((recipe.iceG / recipe.waterG).toFixed(2)) : 0;

  // Build active pour sub-windows from real steps so flow waves & cumulative mass are physically faithful
  interface FlowSegment {
    startS: number;
    endS: number;
    pourEndS: number;
    startWaterG: number;
    endWaterG: number;
    peakFlowGps: number;
    phase: PourPhaseKind;
  }

  const segments: FlowSegment[] = [];
  let prevCumG = 0;
  let maxFlowGps = 0.001;
  let pourCount = 0;

  for (const step of recipe.steps) {
    const durS = Math.max(1, step.endTimeS - step.startTimeS);
    const addedG = Math.max(0, step.cumulativeWaterG - prevCumG);

    if (addedG > 0 || step.pourWaterG > 0) {
      pourCount++;
      // Bloom and 4:6 pulses pour briskly in the first fraction of the step, then rest/drain
      const activeFrac =
        step.kind === 'bloom'
          ? 0.28
          : techniqueId === 'pulse'
            ? 0.32
            : step.kind === 'ice'
              ? 0.85
              : 0.62;
      const pourDurS = Math.max(2, Math.min(durS, durS * activeFrac));
      const avgGps = Math.max(addedG, step.pourWaterG) / pourDurS;
      if (avgGps > maxFlowGps) maxFlowGps = avgGps;

      segments.push({
        startS: step.startTimeS,
        endS: Math.max(step.endTimeS, step.startTimeS + 1),
        pourEndS: step.startTimeS + pourDurS,
        startWaterG: prevCumG,
        endWaterG: Math.max(prevCumG, step.cumulativeWaterG),
        peakFlowGps: avgGps,
        phase: step.kind,
      });
    } else {
      segments.push({
        startS: step.startTimeS,
        endS: Math.max(step.endTimeS, step.startTimeS + 1),
        pourEndS: step.startTimeS,
        startWaterG: prevCumG,
        endWaterG: Math.max(prevCumG, step.cumulativeWaterG),
        peakFlowGps: 0,
        phase: step.kind,
      });
    }

    prevCumG = Math.max(prevCumG, step.cumulativeWaterG);
  }

  const maxCumG = Math.max(1, prevCumG);
  const sampleCount = 32;
  const points: PourCurvePoint[] = [];
  let runningCum01 = 0;

  for (let i = 0; i <= sampleCount; i++) {
    const t01 = Number((i / sampleCount).toFixed(4));
    const tS = t01 * totalS;

    // Locate matching step segment
    let seg = segments[segments.length - 1];
    for (const candidate of segments) {
      if (tS >= candidate.startS && tS <= candidate.endS) {
        seg = candidate;
        break;
      }
    }

    let flow01 = 0;
    let cum01 = runningCum01;
    let phase: PourPhaseKind = seg?.phase ?? 'drawdown';

    if (i === 0) {
      flow01 = 0;
      cum01 = 0;
      phase = segments[0]?.phase ?? 'bloom';
    } else if (i === sampleCount) {
      flow01 = 0;
      cum01 = 1;
      phase = segments[segments.length - 1]?.phase ?? 'drawdown';
    } else if (seg) {
      if (seg.peakFlowGps > 0 && tS >= seg.startS && tS <= seg.pourEndS) {
        const u = clamp(
          (tS - seg.startS) / Math.max(0.5, seg.pourEndS - seg.startS),
          0,
          1,
        );
        // Smooth raised-cosine pulse wave scaled by physical flow intensity
        const bell = 0.5 * (1 - Math.cos(2 * Math.PI * u));
        flow01 = Number(
          clamp((seg.peakFlowGps / maxFlowGps) * bell, 0, 1).toFixed(3),
        );
        // Smooth ease-in-out cumulative liquid rise during active pouring
        const ease = 0.5 * (1 - Math.cos(Math.PI * u));
        const waterAtT =
          seg.startWaterG + (seg.endWaterG - seg.startWaterG) * ease;
        cum01 = waterAtT / maxCumG;
      } else if (seg.endWaterG > seg.startWaterG && tS > seg.pourEndS) {
        cum01 = seg.endWaterG / maxCumG;
      } else {
        cum01 = seg.endWaterG / maxCumG;
      }
    }

    // Enforce strict non-decreasing monotonicity in [0, 1]
    runningCum01 = Number(clamp(Math.max(runningCum01, cum01), 0, 1).toFixed(4));
    points.push({
      t01,
      flow01,
      cumulative01: runningCum01,
      phase,
    });
  }

  return {
    techniqueId,
    methodId: effectiveMethodId,
    tasteOutcome: TECHNIQUE_TASTE_OUTCOMES[techniqueId],
    pourCount: Math.max(1, pourCount),
    iceFraction,
    points,
  };
}

// ---------------------------------------------------------------------------
// 7. Audience-Aware Recipe Coaching (Newbie / Enthusiast / Expert)
// ---------------------------------------------------------------------------

export interface RecipeCoaching {
  level: ExperienceLevel;
  headline: string;
  quickTip: string;
  whyBullets: string[];
}

function humanRoastLabel(roast: CoffeeBag['roastLevel']): string {
  switch (roast) {
    case 'light':
      return 'light-roast';
    case 'medium_light':
      return 'medium-light';
    case 'medium':
      return 'medium-roast';
    case 'medium_dark':
      return 'medium-dark';
    case 'dark':
      return 'dark-roast';
    default:
      return 'balanced';
  }
}

function humanProcessLabel(proc: CoffeeBag['process']): string {
  switch (proc) {
    case 'washed':
      return 'washed';
    case 'natural':
      return 'natural-process';
    case 'honey':
      return 'honey-process';
    case 'anaerobic':
      return 'anaerobic';
    case 'wet_hulled':
      return 'wet-hulled';
    case 'carbonic':
      return 'carbonic';
    case 'co_ferment':
      return 'co-fermented';
    case 'thermal_shock':
      return 'thermal-shock';
    default:
      return 'specialty';
  }
}

/**
 * Generate audience-adapted recipe coaching tailored to this specific coffee,
 * brew method, and user experience level (`newbie` | `enthusiast` | `expert`).
 */
export function buildRecipeCoaching(
  recipe: BrewRecipe,
  coffee: CoffeeBag,
  level: ExperienceLevel,
): RecipeCoaching {
  const method = getBrewMethod(recipe.methodId);
  const coffeeLabel = coffee.name.trim() || 'this coffee';
  const roastText = humanRoastLabel(coffee.roastLevel);
  const procText = humanProcessLabel(coffee.process);
  const durText = formatBrewDuration(recipe.totalTimeS);
  const isCold = recipe.methodId === 'cold';
  const grindDisplay =
    recipe.predictedOpticalD50Um !== undefined
      ? `${recipe.predictedOpticalD50Um} µm D50`
      : `~${recipe.grindUm} µm`;
  const expertGrindDisplay =
    recipe.predictedOpticalD50Um !== undefined
      ? `${recipe.predictedOpticalD50Um} µm D50`
      : `${recipe.grindUm} µm`;

  // --- LEVEL 1: NEWBIE (Warm, zero-jargon everyday kitchen English) ---
  if (level === 'newbie') {
    let headline: string;
    if (recipe.adaptedFromHistory.source === 'locked_gold') {
      headline = `Your saved Gold Cup for ${coffeeLabel}: pour calmly and enjoy.`;
    } else if (coffee.decaf) {
      headline = `Gentle ${method.shortName} recipe tuned so decaf stays sweet, never muddy.`;
    } else if (coffee.roastLevel === 'light' || coffee.roastLevel === 'medium_light') {
      headline = `Warm, steady ${method.shortName} brew to bring out ${coffeeLabel}'s fruit and sweetness.`;
    } else if (coffee.roastLevel === 'dark' || coffee.roastLevel === 'medium_dark') {
      headline = `Cooler, smooth ${method.shortName} recipe to keep chocolate notes rich without bitterness.`;
    } else {
      headline = `Balanced ${method.shortName} recipe tailored for ${coffeeLabel}.`;
    }

    const isPaperBrewer =
      recipe.methodId !== 'press' &&
      recipe.methodId !== 'moka' &&
      recipe.methodId !== 'turkish' &&
      recipe.methodId !== 'phin' &&
      recipe.methodId !== 'espresso' &&
      recipe.methodId !== 'flair_58' &&
      recipe.methodId !== 'philips5500' &&
      recipe.methodId !== 'siphon' &&
      recipe.methodId !== 'cold';
    const textureCue = recipe.grindTextureAnalogy
      ? ` (${recipe.grindTextureAnalogy.toLowerCase()})`
      : '';
    let quickTip: string;
    if (recipe.co2FreshnessStage === 'peak_degas' && recipe.co2FreshnessDays !== null) {
      if (
        recipe.methodId === 'espresso' ||
        recipe.methodId === 'flair_58' ||
        recipe.methodId === 'philips5500'
      ) {
        quickTip = `These beans are only ${recipe.co2FreshnessDays} days off roast; fresh gas makes espresso extra foamy, so resting them a few more days helps sweeten the shot.`;
      } else if (isCold || recipe.bloomTimeS <= 0) {
        quickTip = `These beans are super fresh (${recipe.co2FreshnessDays} days off roast): stir the grounds well in the first minute so trapped bubbles escape cleanly.`;
      } else {
        quickTip = `These beans are only ${recipe.co2FreshnessDays} days off roast: let the bubbly bloom rest a full ${recipe.bloomTimeS} seconds before pouring more.`;
      }
    } else if (coffee.decaf) {
      quickTip = isPaperBrewer
        ? `Pour slowly and skip swirling, since decaf beans crumble more easily and can slow down paper filters.`
        : `Decaf beans release flavor quickly, so gentle heat and calm handling keep your ${method.shortName} cup smooth, never muddy.`;
    } else if (recipe.wasBoilCapped) {
      quickTip = `Water boils a little cooler at your elevation (${recipe.altitudeBoilCapF}°F), so we ground a notch finer to keep the cup sweet.`;
    } else if (isCold) {
      quickTip = `Stir once so every coarse ground${textureCue} is wet, steep ${durText}, and strain through a wet paper filter for a clean concentrate.`;
    } else if (recipe.methodId === 'espresso') {
      quickTip = `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel}${textureCue}, tamp level, and stop the shot right at ${recipe.expectedYieldG}g in the cup.`;
    } else if (recipe.methodId === 'flair_58') {
      quickTip = `Preheat your Flair 58 cylinder, set ${recipe.grinderName} to ${recipe.grinderSettingLabel}${textureCue}, pre-infuse gently at 2 bar, and pull smoothly to ${recipe.expectedYieldG}g.`;
    } else if (recipe.methodId === 'philips5500') {
      quickTip = `Use ${recipe.grinderSettingLabel} (turn internal ceramic knob ONLY while grinding, 1 step at a time, and give SAS 3-5 shots to settle) and brew cleanly to ~${recipe.expectedYieldG}g.`;
    } else if (recipe.methodId === 'moka') {
      quickTip = `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel}${textureCue}, fill the base with warm water below the valve, level grounds loosely, and pull off heat before sputtering.`;
    } else if (recipe.methodId === 'turkish') {
      quickTip = `Stir powder-fine grounds${textureCue} into warm water before heating, simmer slowly over low flame, and lift right before boiling to keep the velvety foam.`;
    } else if (recipe.methodId === 'press') {
      quickTip = `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel}${textureCue}, steep calmly, skim off top foam, and wait 5 minutes before resting the screen at the surface to pour.`;
    } else if (recipe.methodId === 'clever') {
      quickTip = `Pour hot water into your rinsed Clever first, add grounds${textureCue} on top, steep covered, then place onto your mug to drain cleanly.`;
    } else if (recipe.methodId === 'aeropress') {
      quickTip = `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel}${textureCue}, seal the plunger right after pouring, steep calmly, and stop pressing at the soft air hiss.`;
    } else if (recipe.methodId === 'drip') {
      quickTip = `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel}${textureCue}, rinse the basket filter, level the grounds flat, and swirl the carafe when the brew finishes.`;
    } else if (recipe.methodId === 'fellow_aiden') {
      quickTip = `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel}${textureCue}, load your rinsed Aiden basket, close the thermal lid, and let the PID showerhead pulse to ${durText}.`;
    } else if (recipe.methodId === 'siphon') {
      quickTip = `Let hot water rise to the upper globe, fold grounds${textureCue} in gently with your paddle, then remove heat so vacuum draws a crisp cup.`;
    } else if (recipe.methodId === 'phin') {
      quickTip = `Set the gravity press gently over your grounds${textureCue}, bloom briefly, cap the lid, and let it drip slowly (~1 drop per second).`;
    } else if (recipe.methodId === 'xbloom') {
      quickTip = `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel}, seat Omni Dripper 2 cleanly on the cradle, and let the kinematic spout finish around ${durText}.`;
    } else if (recipe.methodId === 'nextlevel_pulsar') {
      quickTip = `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel}${textureCue}, close the Pulsar valve for a calm bloom, then pour onto the dispersion cap toward ${durText}.`;
    } else if (recipe.methodId === 'ceado_hoop') {
      quickTip = `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel}${textureCue}, pour hot water into the outer Hoop moat only, and relax while radial flow finishes near ${durText}.`;
    } else if (recipe.methodId === 'cafec_deep_27') {
      quickTip = `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel}${textureCue}, pour gently dead-center into the narrow 27-degree cone, and finish near ${durText}.`;
    } else if (
      recipe.methodId === 'kalita' ||
      recipe.methodId === 'orea_v4' ||
      recipe.methodId === 'april' ||
      recipe.methodId === 'fellow_stagg_x' ||
      recipe.methodId === 'timemore_b75'
    ) {
      quickTip = `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel}${textureCue}, pour in calm center circles without flooding the flat wave pleats, and aim to finish around ${durText}.`;
    } else {
      quickTip = `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel}${textureCue}, pour in calm circular spirals, and aim to finish around ${durText}.`;
    }

    const whyBullets: string[] = [];
    if (isCold) {
      whyBullets.push(
        `Cool water + ${durText} steep: slow soaking pulls out sweet cocoa flavors while leaving harsh sourness behind.`,
      );
    } else {
      const tempReason =
        coffee.roastLevel === 'light' || coffee.roastLevel === 'medium_light'
          ? 'lighter beans are denser, so hotter water helps unlock their natural fruit and sweetness.'
          : coffee.roastLevel === 'dark' || coffee.roastLevel === 'medium_dark'
            ? 'darker beans open up fast, so cooler water keeps the finish smooth instead of smoky.'
            : 'warm, steady heat brings out balanced sweetness without harshness.';
      whyBullets.push(
        `Water at ${recipe.tempF}°F (${recipe.tempC}°C): ${tempReason}`,
      );
    }

    whyBullets.push(
      `Grind at ${recipe.grinderSettingLabel}: sized for ${method.name} and ${procText} beans so water flows evenly without rushing or clogging.`,
    );

    if (recipe.bloomTimeS > 0 && recipe.bloomWaterG > 0) {
      whyBullets.push(
        `${recipe.bloomTimeS}-second bloom (${recipe.bloomWaterG}g water): lets trapped roast bubbles escape first so the rest of your pour tastes sweet and even.`,
      );
    } else if (recipe.iceG > 0) {
      whyBullets.push(
        `${recipe.iceG}g ice + ${recipe.hotWaterG}g hot water: chills the coffee fast so bright aromas stay crisp rather than watered down.`,
      );
    } else {
      whyBullets.push(
        `${recipe.doseG}g coffee to ${recipe.waterG}g water: keeps cup strength rich and balanced without feeling watery or heavy.`,
      );
    }

    if (recipe.adaptedFromHistory.applied) {
      whyBullets.push(
        `Adjusted from your earlier cups so this brew moves closer to what you already enjoy.`,
      );
    }

    return { level, headline, quickTip, whyBullets };
  }

  // --- LEVEL 2: ENTHUSIAST (Specialty coffee craft: roast, process, freshness, grind & ratio) ---
  if (level === 'enthusiast') {
    const headline =
      recipe.adaptedFromHistory.source === 'locked_gold'
        ? `Gold Cup Replay · ${method.name} 1:${recipe.ratio} (${recipe.grinderSettingLabel})`
        : `${method.name} · 1:${recipe.ratio} at ${recipe.tempF}°F · ${roastText} ${procText} dial`;

    const quickTip = recipe.adaptedFromHistory.applied
      ? `${recipe.adaptedFromHistory.summary} Target ${recipe.grinderSettingLabel} (${grindDisplay}) and finish near ${durText}.`
      : isCold
        ? `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel} (${grindDisplay}), steep cool around ${recipe.tempF}°F, and aim for a ${durText} total brew.`
        : `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel} (${grindDisplay}), brew with ${recipe.tempF}°F water (slurry ~${Math.round(recipe.predictedSlurryTempF)}°F), and aim for a ${durText} total brew.`;

    const whyBullets = recipe.reasons
      .slice(0, 4)
      .map((r) => `${r.factor}: ${r.summary}`);

    if (whyBullets.length < 3) {
      whyBullets.push(
        `Cup balance: 1:${recipe.ratio} (${recipe.doseG}g / ${recipe.waterG}g) targeting ${recipe.strengthZone} body and ${recipe.extractionZone} sweetness.`,
      );
    }

    return { level, headline, quickTip, whyBullets };
  }

  // --- LEVEL 3: EXPERT (Lab-grade extraction physics: EY%, TDS%, basis, degassing, LRR, boil cap) ---
  const basisTag =
    recipe.eyBasis === 'liang' && method.extractionPhysics === 'immersion'
      ? 'Liang total-water'
      : recipe.eyBasis === 'liang' && method.extractionPhysics === 'hybrid'
        ? 'Hybrid'
        : 'Beverage-mass';

  const headline = `Target ${recipe.predictedEyPct}% EY (${basisTag}) · ${recipe.predictedTdsPct}% TDS · ${expertGrindDisplay} (${recipe.grinderSettingLabel})`;

  let quickTip: string;
  if (recipe.adaptedFromHistory.applied) {
    const d = recipe.adaptedFromHistory;
    quickTip = `History adaptation (${d.source}, n=${d.basedOnCount}, conf=${Math.round(d.confidence01 * 100)}%): Δgrind ${d.grindDeltaUm >= 0 ? '+' : ''}${d.grindDeltaUm} µm, Δtemp ${d.tempDeltaF >= 0 ? '+' : ''}${d.tempDeltaF}°F, Δratio ${d.ratioDelta >= 0 ? '+' : ''}${d.ratioDelta}.`;
  } else if (method.extractionPhysics === 'immersion') {
    quickTip = `Immersion retention LRR = ${method.retentionRatio} g/g yields ~${recipe.expectedYieldG}g out (EY_bev ${recipe.predictedEyBeveragePct}% vs Liang EY_total ${recipe.predictedEyTotalWaterPct}%).`;
  } else if (recipe.wasBoilCapped) {
    quickTip = `Altitude Clausius-Clapeyron cap active (${recipe.altitudeBoilCapC}°C / ${recipe.altitudeBoilCapF}°F); grind auto-compensated finer to hold ${recipe.predictedEyPct}% EY.`;
  } else {
    quickTip = `Expected beverage yield ${recipe.expectedYieldG}g (LRR ${method.retentionRatio} g/g) at 1:${recipe.ratio}; tune ±35 µm if actual drawdown drifts >15s from ${durText}.`;
  }

  const whyBullets: string[] = recipe.reasons.slice(0, 5).map((r) => {
    const delta = r.deltaSummary ? ` [${r.deltaSummary}]` : '';
    const tier = r.evidenceTier === 'peer_reviewed' ? 'Tier A' : r.evidenceTier === 'physics_model' ? 'Tier B' : r.evidenceTier === 'empirical_personal' ? 'Tier C' : 'Tier D';
    return `${r.factor} (${tier})${delta}: ${r.detail}`;
  });

  whyBullets.push(
    `Hydraulics & Thermal Mass: ${recipe.doseG}g dose / ${recipe.waterG}g total (${recipe.hotWaterG}g hot${recipe.iceG > 0 ? ` + ${recipe.iceG}g ice` : ''}) -> ~${recipe.expectedYieldG}g yield; modeled slurry ~${recipe.predictedSlurryTempF}°F (${recipe.predictedSlurryTempC}°C) vs kettle ${recipe.tempF}°F; local boil ${recipe.altitudeBoilCapC}°C (${recipe.altitudeBoilCapF}°F).`,
  );

  if (
    recipe.methodId === 'espresso' ||
    recipe.methodId === 'turkish' ||
    coffee.roastLevel === 'dark' ||
    coffee.roastLevel === 'medium_dark'
  ) {
    whyBullets.push(
      'Electrostatic RDT (Méndez Harper & Hendon 2023, Matter): 1–2 fine water spritzes (~20 µL/g) before grinding neutralizes triboelectric static clumping and boosts puck/bed uniformity.',
    );
  }

  return { level, headline, quickTip, whyBullets };
}

// ---------------------------------------------------------------------------
// 8. Kettle-In-Hand Mid-Brew Stall Rescue (`BT-131` — All 25 Brewers)
// ---------------------------------------------------------------------------

function formatClockMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe >= 3600) {
    return formatBrewDuration(safe);
  }
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? `0${secs}` : String(secs)}`;
}

/**
 * Compute live kettle-in-hand stall rescue guidance (`BT-131`) across all 25 brewers
 * grounded in Darcy's Law (`Q = k * A * ΔP / (μ * L)`) and pure-water bypass mass balance:
 *   - Stops remaining swirls/spins immediately so migrating `<100 µm` micro-fines stop blinding filter pores.
 *   - Gives brewer-specific mechanical relief (Chemex 3-ply spout air-lock check, flat-bed shallow ~1.5 cm head,
 *     Switch/Clever/Pulsar immediate 100% valve release, AeroPress/Flair 58 gentle pressure relief).
 *   - Sets a clean pull-off cutoff timestamp (`target + 25-30s`) before bitter phenylindane/polyphenol tail extraction,
 *     paired with exact pure hot-water bypass top-up grams and pre-queued `'choked'` next-brew dial-in delta.
 */
export function buildMidBrewStallRescuePlan(
  recipe: BrewRecipe,
  elapsedS: number,
  tempUnit: TempUnit = 'F',
): MidBrewStallRescuePlan {
  const safeElapsedS =
    Number.isFinite(elapsedS) && elapsedS >= 0 ? Math.round(elapsedS) : 0;
  const method = getBrewMethod(recipe.methodId);
  const chokedAdvice = diagnoseBrew('choked', undefined, {
    methodId: recipe.methodId,
    techniqueId: recipe.techniqueId,
  });
  const nextBrewGrindDeltaUm = Math.max(
    15,
    Math.round(chokedAdvice.nextBrewDeltas.grindDeltaUm),
  );

  const isCold = recipe.methodId === 'cold';
  const isEspresso =
    recipe.methodId === 'espresso' ||
    recipe.methodId === 'flair_58' ||
    recipe.methodId === 'philips5500';
  const isValved =
    recipe.methodId === 'switch' ||
    recipe.methodId === 'clever' ||
    recipe.methodId === 'nextlevel_pulsar';
  const isFlatWave =
    recipe.methodId === 'kalita' ||
    recipe.methodId === 'orea_v4' ||
    recipe.methodId === 'april' ||
    recipe.methodId === 'fellow_stagg_x' ||
    recipe.methodId === 'timemore_b75';
  const isAutoMachine =
    recipe.methodId === 'xbloom' ||
    recipe.methodId === 'fellow_aiden' ||
    recipe.methodId === 'drip';

  const extraCutoffMarginS = isCold
    ? 0
    : isEspresso
      ? 12
      : recipe.methodId === 'chemex' || recipe.methodId === 'phin'
        ? 30
        : 25;
  const cutoffTimeS = isCold
    ? recipe.totalTimeS
    : Math.max(
        safeElapsedS + (isEspresso ? 6 : 12),
        recipe.totalTimeS + extraCutoffMarginS,
      );
  const cutoffClockLabel = formatClockMmSs(cutoffTimeS);

  const supportsHotBypass =
    !isCold &&
    !isEspresso &&
    recipe.methodId !== 'moka' &&
    recipe.methodId !== 'turkish' &&
    recipe.methodId !== 'press' &&
    recipe.methodId !== 'siphon' &&
    recipe.methodId !== 'phin';

  const hotBypassTopUpG = supportsHotBypass
    ? Math.round(clamp(recipe.expectedYieldG * 0.065, 10, 28))
    : 0;
  const bypassTempLabel =
    tempUnit === 'C'
      ? `${Math.round(recipe.tempC)}°C`
      : `${Math.round(recipe.tempF)}°F`;

  let headline: string;
  let immediateAction: string;
  let immediateActions: string[];

  if (recipe.methodId === 'chemex') {
    headline = 'Chemex Stall Rescue: Vent the Spout & Skip Swirls';
    immediateAction = `Lift the 3-ply paper edge slightly off the front spout to break any air-lock, skip swirls, pour gently dead-center, and pull filter at ${cutoffClockLabel} (add ~${hotBypassTopUpG}g ${bypassTempLabel} bypass water if short).`;
    immediateActions = [
      'Check the front glass pouring spout and lift the 3-ply paper edge slightly if an air-lock sealed the carafe.',
      'Skip all remaining swirls and pour any remaining water slowly dead-center (~3 g/s) off the glass walls.',
      `Pull the filter at ${cutoffClockLabel} before bitter tail drips finish, and top the carafe with ~${hotBypassTopUpG}g ${bypassTempLabel} kettle water if liquid stayed trapped.`,
    ];
  } else if (isFlatWave) {
    headline = `${method.shortName} Stall Rescue: Shallow Center Pour & Zero Swirls`;
    immediateAction = `Skip remaining swirls, pour gently dead-center with a shallow ~1.5 cm head so wet paper lifts off the drain floor, and pull dripper at ${cutoffClockLabel} with ~${hotBypassTopUpG}g ${bypassTempLabel} bypass water if needed.`;
    immediateActions = [
      'Stop all swirling immediately so migrating micro-fines stop packing into the flat wave filter pores.',
      'Feed any remaining water gently dead-center (~2.5-3 g/s), keeping slurry shallow (~1.5 cm) so water weight stops pressing wet paper over the drain holes.',
      `Lift ${method.shortName} off your server at ${cutoffClockLabel} and top up with ~${hotBypassTopUpG}g clean ${bypassTempLabel} kettle water if liquid remained above the bed.`,
    ];
  } else if (isValved) {
    headline = `${method.shortName} Stall Rescue: Open Valve 100% & Pull Clean`;
    immediateAction = `Open the ${method.shortName} release valve 100% wide right now, skip stirring or swirling, and lift brewer off your server at ${cutoffClockLabel} (add ~${hotBypassTopUpG}g ${bypassTempLabel} bypass water if needed).`;
    immediateActions = [
      `Open the ${method.shortName} release valve 100% wide immediately and skip any remaining closed-valve hold.`,
      'Keep hands off with zero swirling or stirring so fines stay settled in the upper bed.',
      `Pull the brewer off your cup at ${cutoffClockLabel} and add ~${hotBypassTopUpG}g ${bypassTempLabel} kettle water directly to the cup if slow liquid stays behind.`,
    ];
  } else if (recipe.methodId === 'aeropress') {
    headline = 'AeroPress Stall Rescue: Ease Off Plunger Force';
    immediateAction = `Ease off plunger force immediately (pressing harder compacts the puck), rest gentle forearm weight, and stop at ${cutoffClockLabel} with ~${hotBypassTopUpG}g ${bypassTempLabel} bypass water if short.`;
    immediateActions = [
      'Ease off heavy downward force right away, since pushing harder compacts fine grounds tighter against the filter.',
      'Pause 3 seconds, then rest steady, gentle forearm weight on the plunger without forcing the hiss.',
      `Stop pressing by ${cutoffClockLabel} and top your mug with ~${hotBypassTopUpG}g ${bypassTempLabel} water if concentrate stayed trapped.`,
    ];
  } else if (recipe.methodId === 'flair_58') {
    headline = 'Flair 58 Choked Puck Rescue: Ease Lever to 4-5 Bar';
    immediateAction = `Ease the walnut lever back to ~4-5 bar so the fine puck stays permeable instead of locking solid, and pull your cup cleanly by ${cutoffClockLabel}.`;
    immediateActions = [
      'Ease the walnut lever down to ~4-5 bar immediately instead of forcing 9 bar into a tight puck.',
      'Hold steady gentle lever pressure as drops coalesce into a slow syrupy stream.',
      `Pull your cup out cleanly by ${cutoffClockLabel} (even if a few grams short) before dry astringency extracts.`,
    ];
  } else if (recipe.methodId === 'philips5500') {
    headline = 'Philips 5500 Choked Puck Rescue: Stop Early & Step Hopper Coarser While Grinding';
    immediateAction = `Tap Stop by ${cutoffClockLabel} if the spouts only drip, rinse the removable brew group in lukewarm tap water, and turn the internal ceramic hopper knob 1 step coarser ONLY WHILE GRINDING on your next shot (allow 3-5 SAS shots to settle).`;
    immediateActions = [
      `Tap Stop on the Philips 5500 touchscreen by ${cutoffClockLabel} rather than forcing bitter drops through a locked puck.`,
      'On your very next shot, turn the internal ceramic hopper dial 1 step coarser ONLY while the burrs are actively spinning (never while idle).',
      'Allow 3-5 Saeco Adapting System (SAS) shots to settle, or lower Aroma Strength by 1 bean if oily dark beans compacted the chamber.',
    ];
  } else if (recipe.methodId === 'espresso') {
    headline = 'Choked Shot Rescue: Hold Gentle Flow & Cut Clean';
    immediateAction = `Let low-pressure pre-infusion saturate the tight puck if available, avoid over-running past ${cutoffClockLabel}, and pull your cup early before harsh bitters build.`;
    immediateActions = [
      'If your machine has pre-infusion or flow control, hold gentle ~4-6 bar pressure so channels do not blow open.',
      `Cut the shot cleanly by ${cutoffClockLabel} rather than letting a choked trickle run past 45-50 seconds.`,
      'If the shot yielded short and ultra-syrupy, a tiny splash of hot water opens up the sweetness right away.',
    ];
  } else if (recipe.methodId === 'moka') {
    headline = 'Moka Pot Stall Rescue: Lower Flame & Quench Before Sputter';
    immediateAction = `Drop stove heat to low right away and chill the boiler base under cool tap water by ${cutoffClockLabel} before steam sputters through the puck.`;
    immediateActions = [
      'Lower your stove flame immediately so rising boiler pressure stays calm instead of blowing steam jets.',
      `The moment flow slows or blonds (or by ${cutoffClockLabel}), pull off heat and run cool tap water over the metal base.`,
      'Next pot, fill the basket level without tamping and grind a step coarser.',
    ];
  } else if (recipe.methodId === 'ceado_hoop') {
    headline = 'Ceado Hoop Stall Rescue: Hands Off & Early Tower Lift';
    immediateAction = `Do not swirl or tap the Hoop tower; let radial flow feed calmly, lift the brewer off your mug at ${cutoffClockLabel}, and add ~${hotBypassTopUpG}g ${bypassTempLabel} water if moat water remains.`;
    immediateActions = [
      'Keep the Hoop completely still on your mug, since tapping shakes fine particles down onto the bottom paper.',
      `Lift the Hoop off your mug onto a saucer at ${cutoffClockLabel} so slow tail water never turns dry.`,
      `Add ~${hotBypassTopUpG}g clean ${bypassTempLabel} water straight into your mug if moat water remained unbrewed.`,
    ];
  } else if (isAutoMachine) {
    headline = `${method.shortName} Stall Rescue: Pull Dripper/Basket at ${cutoffClockLabel}`;
    immediateAction = `Keep hands off the bed with zero swirling; once pulses finish, remove the basket or carafe at ${cutoffClockLabel} and top up with ~${hotBypassTopUpG}g ${bypassTempLabel} water if slow liquid remains.`;
    immediateActions = [
      `Let ${method.shortName} finish dispensing water without swirling or shaking the filter bed.`,
      `At ${cutoffClockLabel}, lift the dripper/basket (or slide out the carafe onto a coaster) to cut off bitter tail drips.`,
      `Top your carafe with ~${hotBypassTopUpG}g ${bypassTempLabel} hot water if trapped slurry left your cup slightly concentrated.`,
    ];
  } else if (recipe.methodId === 'siphon') {
    headline = 'Siphon Stall Rescue: Gentle Center Stir & Warm Cloth Release';
    immediateAction = `Remove the heat source completely, make one gentle paddle pass across the center to clear the cloth filter, and break vacuum at ${cutoffClockLabel} if stalled.`;
    immediateActions = [
      'Pull the burner completely away from the lower glass bulb so cooling vapor builds steady vacuum.',
      'Sweep the bamboo paddle gently across the center once without scraping fine grounds into the cloth.',
      `If a dome stalls past ${cutoffClockLabel}, ease the upper funnel slightly to break vacuum cleanly.`,
    ];
  } else if (recipe.methodId === 'phin') {
    headline = 'Phin Stall Rescue: Loosen the Gravity Press Insert';
    immediateAction = `Lift the lid and nudge the inner perforated press plate slightly loose with a spoon tip so trapped grounds unseal, finishing by ${cutoffClockLabel}.`;
    immediateActions = [
      'Uncap the phin lid and lightly nudge or twist the inner gravity press plate with a clean spoon tip to relieve over-compaction.',
      'Re-cap the lid to hold heat without pressing the insert back down tightly.',
      `Remove the phin chamber from your glass at ${cutoffClockLabel} so late bitter drops stay out of your cup.`,
    ];
  } else if (recipe.methodId === 'press') {
    headline = 'French Press Mesh Rescue: Lift Plunger & Surface-Pour';
    immediateAction = `Pull the plunger back up 2 cm to clear clogged mesh fines, wait 30s for silt to settle, and pour gently through the screen resting right at the surface.`;
    immediateActions = [
      'Never force a stiff French press plunger down, which sprays hot slurry and drives bitter silt through the screen.',
      'Pull the mesh screen up ~2 cm, wait 30 seconds for fines to drop, and rest the screen just under the liquid surface.',
      `Pour smoothly into your mug by ${cutoffClockLabel} and leave the bottom sludge layer in the carafe.`,
    ];
  } else if (recipe.methodId === 'turkish') {
    headline = 'Turkish Cezve Rescue: Lift Before Boil & Settle 2 Minutes';
    immediateAction = `Lift the cezve off heat immediately before foam boils over, pour slowly into your demitasse, and let powder grounds settle a full 2 minutes.`;
    immediateActions = [
      'Pull the cezve off the flame right away before a rolling boil churns bitter sediment into the foam.',
      'Pour in one calm low motion into your demitasse cup.',
      'Give the cup 2 full minutes to settle undisturbed so every sip stays velvety smooth.',
    ];
  } else if (isCold) {
    headline = 'Cold Brew Filter Rescue: Decant Clear Liquid First';
    immediateAction = `Pour the clear upper cold brew through your wet paper filter first before dumping heavy bottom sludge, so micro-fines only hit the paper at the very end.`;
    immediateActions = [
      'Let the steeping jar sit still for 3 minutes so coarse grounds and silt settle to the bottom.',
      'Pour the clear top two-thirds through your pre-wetted paper filter first while pores are wide open.',
      'Pour the settled bottom grounds in last (or swap in a fresh paper filter if straining a large pitcher).',
    ];
  } else {
    // Conical pour-overs: v60, origami, cafec_deep_27
    headline = `${method.shortName} Stall Rescue: Center-Only Pour & Early Lift`;
    immediateAction = `Skip all remaining swirls, pour gently dead-center (~3 g/s) off the paper walls, and pull ${method.shortName} at ${cutoffClockLabel} with ~${hotBypassTopUpG}g ${bypassTempLabel} bypass water if needed.`;
    immediateActions = [
      'Skip every remaining swirl or spin right now so fines stop washing down into the cone tip.',
      'Pour any remaining water slowly dead-center (~2.5-3 g/s) from low height (~2 cm), staying completely off the paper walls.',
      `Lift ${method.shortName} off your carafe at ${cutoffClockLabel} and add ~${hotBypassTopUpG}g clean ${bypassTempLabel} kettle water if slow liquid stayed trapped.`,
    ];
  }

  const bypassCoaching =
    hotBypassTopUpG > 0
      ? `Pulling at ${cutoffClockLabel} leaves bitter late phenolics behind; topping your server with ~${hotBypassTopUpG}g clean ${bypassTempLabel} water restores sweet balanced strength without astringency.`
      : `Cutting contact cleanly at ${cutoffClockLabel} protects your cup's natural sweetness from harsh late-stage over-extraction.`;

  const rescuedSteps: PourStep[] = recipe.steps.map((step) => {
    if (step.endTimeS <= safeElapsedS) {
      return step;
    }
    if (step.isIceStep) {
      return step;
    }
    if (step.pourWaterG <= 0 && step.kind === 'drawdown') {
      const ddInstruction =
        hotBypassTopUpG > 0
          ? `Zero swirling; pull brewer at ${cutoffClockLabel} and top carafe with ~${hotBypassTopUpG}g ${bypassTempLabel} water if liquid remains.`
          : `Zero swirling or forcing; finish cleanly by ${cutoffClockLabel} so late bitterness stays out of your cup.`;
      return {
        ...step,
        instruction: ddInstruction,
        agitationCue: 'Hands off, zero swirling (stall rescue active)',
        ...(isValved ? { valveState: 'open' as const } : {}),
      };
    }
    if (
      step.pourWaterG > 0 &&
      !isEspresso &&
      !isCold &&
      !isAutoMachine &&
      recipe.methodId !== 'moka' &&
      recipe.methodId !== 'turkish' &&
      recipe.methodId !== 'siphon' &&
      recipe.methodId !== 'ceado_hoop'
    ) {
      return {
        ...step,
        instruction: `Pour ${step.pourWaterG}g slowly dead-center to ${step.cumulativeWaterG}g total, staying off the walls with zero swirling.`,
        agitationCue: 'Calm low-height center stream (~3 g/s), zero swirl',
        pourTrajectory: 'center_column' as const,
        pourRadiusMax01: 0.15,
        pourHeightCm: 2.5,
        pourTrajectoryLabel: 'Stall Rescue Center · 2.5 cm',
        pourTrajectoryWhy:
          'Low dead-center stream stops migrating fines from packing into paper sidewalls during a slow drawdown.',
        ...(isValved ? { valveState: 'open' as const } : {}),
      };
    }
    return {
      ...step,
      ...(step.agitationCue
        ? { agitationCue: 'Calm low-turbulence handling, zero swirl' }
        : {}),
    };
  });

  const nextBrewCoaching = `No sweat, we queued +${nextBrewGrindDeltaUm} µm coarser on Taste + Fix Next Brew so your next ${method.shortName} cup flows effortlessly.`;

  return {
    methodId: recipe.methodId,
    techniqueId: recipe.techniqueId,
    headline,
    immediateAction,
    immediateActions,
    cutoffTimeS,
    cutoffClockLabel,
    hotBypassTopUpG,
    bypassTempLabel,
    bypassCoaching,
    rescuedSteps,
    nextBrewGrindDeltaUm,
    queuedSymptom: 'choked',
    nextBrewCoaching,
  };
}
