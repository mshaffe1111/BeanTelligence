/**
 * BeanTelligence — Canonical Core Contracts
 *
 * Single source of truth consumed by:
 *   - src/core/**   (Coffee Science, Storage, AI Prompt Parser)
 *   - src/ui/**     (UI/UX Views & View-Models)
 *   - src/scene3d/** (PixiJS v8 + @pixi/3d Stage & Beanjamin)
 *   - src/app/**    (App Platform, Persistence, Audio, Future BLE Hardware)
 *
 * STRICT BOUNDARY: 100% pure TypeScript. Zero DOM, zero UI framework, zero PixiJS imports.
 */

// ---------------------------------------------------------------------------
// 1. Experience, Units & Evidence Taxonomy
// ---------------------------------------------------------------------------

export type ExperienceLevel = 'newbie' | 'enthusiast' | 'expert';
export type LegacyExperienceLevel = 'new' | 'comfortable' | 'expert';

export type TempUnit = 'F' | 'C';
export type WeightUnit = 'g' | 'oz';
export type WaterUnit = 'g' | 'ml' | 'oz';
export type ElevationUnit = 'ft' | 'm';

/**
 * Immersion EY accounting basis:
 * - 'liang': Total-water-poured immersion EY (Liang et al. 2021, Scientific Reports) —
 *            accounts for dissolved solids suspended in retained interstitial water.
 * - 'beverage': Classic beverage-mass EY = TDS% * M_beverage / M_dose.
 */
export type ImmersionEyBasis = 'liang' | 'beverage';

export type SoundMode = 'off' | 'chime' | 'voice';

export type EvidenceTier =
  | 'peer_reviewed'
  | 'physics_model'
  | 'empirical_personal'
  | 'craft_convention';

// ---------------------------------------------------------------------------
// 2. Universal Gear: 26 Brew Methods, 14 Techniques, 30 Calibrated Grinders
// ---------------------------------------------------------------------------

export const ALL_BREW_METHOD_IDS = [
  'v60',
  'kalita',
  'chemex',
  'switch',
  'clever',
  'siphon',
  'aeropress',
  'press',
  'moka',
  'turkish',
  'phin',
  'espresso',
  'drip',
  'cold',
  'xbloom',
  'orea_v4',
  'origami',
  'april',
  'fellow_stagg_x',
  'cafec_deep_27',
  'timemore_b75',
  'nextlevel_pulsar',
  'ceado_hoop',
  'fellow_aiden',
  'flair_58',
  'philips5500',
] as const;

export type BrewMethodId = (typeof ALL_BREW_METHOD_IDS)[number];

/**
 * Superset used on historical TastingRecords so legacy entries from super-autos
 * (e.g. "Philips 5500 LatteGo") or formal "SCA cupping" bowls round-trip losslessly.
 */
export type LegacyRecordMethodId = BrewMethodId | 'philips5500' | 'cupping';

export type BrewMethodCategory =
  | 'percolation'
  | 'hybrid'
  | 'immersion'
  | 'pressure'
  | 'cold';

export type ExtractionPhysicsMode =
  | 'percolation'
  | 'immersion'
  | 'hybrid'
  | 'pressure';

export const ALL_BREW_TECHNIQUE_IDS = [
  'standard',
  'pulse',
  'flash',
  'iceafter',
  'hoffmann',
  'hedrick_121',
  'rao_two_pour',
  'osmotic_flow',
  'april_50_50',
  'gagne_zero_bypass',
  'aeropress_inverted',
  'aeropress_prismo',
  'espresso_turbo',
  'espresso_blooming',
] as const;

export type BrewTechniqueId = (typeof ALL_BREW_TECHNIQUE_IDS)[number];

export type FilterMedium =
  | 'paper_fast'
  | 'paper_cone'
  | 'paper_flat'
  | 'paper_thick'
  | 'metal_mesh'
  | 'cloth'
  | 'pressurized_basket'
  | 'none';

export type AgitationLevel = 'gentle' | 'moderate' | 'active';

export type BrewerMaterial = 'plastic' | 'ceramic' | 'glass' | 'metal';
export type PreheatLevel = 'none' | 'warm_rinse' | 'boiling_rinse';

export interface BrewMethodSpec {
  id: BrewMethodId;
  name: string;
  shortName: string;
  legacyDisplayNames: string[];
  category: BrewMethodCategory;
  extractionPhysics: ExtractionPhysicsMode;
  supportsTechniques: BrewTechniqueId[];
  defaultRatio: number;
  minRatio: number;
  maxRatio: number;
  defaultDoseG: number;
  defaultWaterG: number;
  minDoseG?: number;
  maxDoseG?: number;
  minWaterG?: number;
  maxWaterG?: number;
  usesGooseneckKettle?: boolean;
  supportsIcedFlashBrew?: boolean;
  supportsPulse46?: boolean;
  supportedFilters?: FilterMedium[];
  defaultTempF: number;
  defaultGrindUm: number;
  grindRangeUm: [number, number];
  defaultBrewTimeS: number;
  /** Liquid retention ratio (g water retained per g dry coffee, Gagné ~1.8–2.1). */
  retentionRatio: number;
  filterMedium: FilterMedium;
  /** Target beverage TDS% range [min, max]. */
  targetTdsRangePct: [number, number];
  /** Target EY% range [min, max]. */
  targetEyRangePct: [number, number];
  vesselGeometryKey: string;
  description: string;
  scienceNote: string;
}

export interface BrewTechniqueSpec {
  id: BrewTechniqueId;
  legacyKey: string;
  name: string;
  shortName: string;
  description: string;
  compatibleMethods: BrewMethodId[];
  evidenceTier: EvidenceTier;
  creatorAttribution?: string;
  beginnerFriendly?: boolean;
  plainOneLiner?: string;
}

export type GrinderBurrType =
  | 'conical_hand'
  | 'conical_electric'
  | 'flat_electric'
  | 'blade'
  | 'built_in';

export type GrinderScaleUnit =
  | 'clicks'
  | 'dial'
  | 'numbers'
  | 'rotations_clicks'
  | 'step';

export interface GrinderCalibrationAnchor {
  setting: number;
  microns: number;
  label?: string;
}

export interface GrinderProfile {
  id: string;
  name: string;
  brand: string;
  aliases: string[];
  burrType: GrinderBurrType;
  burrSizeMm?: number;
  scaleUnit: GrinderScaleUnit;
  minSetting: number;
  maxSetting: number;
  stepSize: number;
  umPerStep: number;
  minUm: number;
  maxUm: number;
  /** Monotonic calibration anchors mapping numeric grinder setting -> median particle size (µm). */
  anchors: GrinderCalibrationAnchor[];
  /** Relative fines factor (0.85 unimodal flat, 1.0 conical reference, 1.35 blade). */
  finesFactor: number;
  /** Formatting prefix/template e.g. "Click {v}" or "Dial {v}". */
  settingTemplate: string;
  /** Optional physical ring/detent notation style (e.g. Timemore S3 tenth-dial, Fellow Ode Gen 2 .0/.1/.2). */
  dialNotation?: 'default' | 'tenth_dial' | 'third_detent';
  /** True when grinder is designed for filter/immersion and cannot grind true 9-bar espresso. */
  filterOnly?: boolean;
  notes?: string;
}

export interface OmniParticleCalibration {
  /** Canonical grinder ID on which this DiFluid Omni scan was recorded (e.g. `'timemore-s3'`). */
  readonly grinderId?: string;
  /** Dial setting label recorded during DiFluid Omni scan (e.g. "6.5"). */
  dial?: string;
  /** Parsed numeric dial value if available. */
  dialNumber?: number;
  /** 10th-percentile optical particle size (µm). */
  d10Um?: number;
  /** Median (50th-percentile) optical particle size (µm). */
  d50Um?: number;
  /** 90th-percentile optical particle size (µm). */
  d90Um?: number;
  /** Relative distribution span = (D90 - D10) / D50. */
  span?: number;
}

export interface UserGrinderCalibration {
  grinderId: string;
  /** Positive offset shifts recommended setting coarser (+steps); negative shifts finer. */
  offsetSteps: number;
  /** Optional direct micron shift applied before mapping to clicks/dial. */
  offsetUm?: number;
  /** Optional multiplicative slope adjustment (default 1.0). */
  scaleFactor?: number;
  updatedAt?: string;
}

// ---------------------------------------------------------------------------
// 3. Coffee Bag Metadata (All Essential Fields + v6 Extensions)
// ---------------------------------------------------------------------------

export type RoastLevel =
  | 'light'
  | 'medium_light'
  | 'medium'
  | 'medium_dark'
  | 'dark'
  | 'unknown';

export type ProcessMethod =
  | 'washed'
  | 'natural'
  | 'honey'
  | 'anaerobic'
  | 'wet_hulled'
  | 'carbonic'
  | 'co_ferment'
  | 'thermal_shock'
  | 'unknown';

export type ElevationClass = 'low' | 'mid' | 'high' | 'very_high' | 'unknown';

export type CoffeeSpecies =
  | 'arabica'
  | 'robusta'
  | 'liberica'
  | 'excelsa'
  | 'blend'
  | 'unknown';

export type DecafProcess =
  | 'none'
  | 'swiss_water'
  | 'mountain_water'
  | 'ea_sugarcane'
  | 'co2'
  | 'methylene_chloride'
  | 'unknown';

export interface CoffeeUnknownFlags {
  roastLevel?: boolean;
  process?: boolean;
  elevation?: boolean;
  roastDate?: boolean;
  origin?: boolean;
  varietal?: boolean;
  decaf?: boolean;
}

export interface CoffeeBag {
  /** Stable local shelf ID. */
  id: string;
  /** Canonical coffee_id UUID (matches legacy history rows). */
  coffeeId: string;
  /** Additional legacy coffee_id UUIDs merged into this same (roaster, name) shelf entry. */
  legacyCoffeeIds?: string[];
  roaster: string;
  name: string;
  origin: string;
  region?: string;
  varietal?: string;
  species: CoffeeSpecies;
  blend: boolean;
  roastLevel: RoastLevel;
  process: ProcessMethod;
  decaf: boolean;
  decafProcess?: DecafProcess;
  elevationClass: ElevationClass;
  elevationM?: number;
  /** ISO YYYY-MM-DD when available. */
  roastDate?: string;
  bagNotes: string[];
  /** Exact raw bag_notes string preserved (including multiline notes) for lossless CSV round-trip. */
  bagNotesRaw?: string;
  bagWeightG?: number;
  remainingG?: number;
  price?: number;
  currency?: string;
  finished?: boolean;
  unknownFlags?: CoffeeUnknownFlags;
  detailsGuessed?: boolean;
  /** Optional v6 optical color / cryo-freeze metadata preserved across versions. */
  agtronWhole?: number;
  agtronGround?: number;
  agtronScale?: string;
  isFrozen?: boolean;
  frozenDate?: string;
  freezeDaysOffset?: number;
  purchaseCity?: string;
  purchaseState?: string;
  purchaseDate?: string;
  roasterUrl?: string;
  /** Derived shelf summary fields (computed from tastings/prices). */
  brewCount?: number;
  goldLockedTastingId?: string;
  bestRatingStars?: number;
  bestCvaScore?: number;
  lastBrewedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

// ---------------------------------------------------------------------------
// 4. Water Chemistry, Brew Recipe & Timed Pour Steps
// ---------------------------------------------------------------------------

export type WaterProfileKey =
  | 'sca_ideal'
  | 'third_wave_light'
  | 'soft'
  | 'filtered'
  | 'tap_hard'
  | 'distilled_remin'
  | 'custom';

export interface WaterProfile {
  key: WaterProfileKey;
  name: string;
  /** Total hardness (GH) as mg/L CaCO3. */
  ghPpm: number;
  /** Carbonate hardness / alkalinity (KH) as mg/L CaCO3. */
  khPpm: number;
  /** Optional elemental magnesium (Mg²⁺, mg/L) — higher charge-density binding to bright aromatics (Hendon 2014). */
  mgPpm?: number;
  /** Optional elemental calcium (Ca²⁺, mg/L) — rounder creamy body binding (Hendon 2014). */
  caPpm?: number;
  tdsPpm?: number;
  description: string;
}

export interface RecipeReason {
  factor: string;
  summary: string;
  detail: string;
  deltaSummary?: string;
  evidenceTier: EvidenceTier;
  citation?: string;
}

export type PourPhaseKind =
  | 'prep'
  | 'bloom'
  | 'pour'
  | 'steep'
  | 'agitate'
  | 'press'
  | 'drawdown'
  | 'ice'
  | 'finish';

export const ALL_POUR_TRAJECTORY_KINDS = [
  'full_spiral',
  'modified_spiral',
  'circle_to_center',
  'center_column',
  'outer_moat',
  'dispersion_screen',
  'none',
] as const;

export type PourTrajectoryKind = (typeof ALL_POUR_TRAJECTORY_KINDS)[number];

export interface PourStep {
  index: number;
  kind: PourPhaseKind;
  label: string;
  instruction: string;
  startTimeS: number;
  endTimeS: number;
  /** Water added during this step (g). */
  pourWaterG: number;
  /** Target cumulative scale weight at end of this step (g). */
  cumulativeWaterG: number;
  flowRateGps?: number;
  agitationCue?: string;
  valveState?: 'open' | 'closed';
  isIceStep?: boolean;
  /** Research-backed dripper x bean x pulse-stage pour trajectory (`BT-186`). */
  pourTrajectory?: PourTrajectoryKind;
  /** Normalized outer trajectory radius [0..1.25] relative to coffee bed radius R (`BT-186`). */
  pourRadiusMax01?: number;
  /** Recommended gooseneck spout height above slurry/bed in cm (`2.5..11`, `BT-186`). */
  pourHeightCm?: number;
  /** Crisp human UI badge for this step's pour trajectory (`BT-186`). */
  pourTrajectoryLabel?: string;
  /** Plain-English fluid-dynamics explanation citing Gagné / Rolf / CAFEC physics (`BT-186`). */
  pourTrajectoryWhy?: string;
}

export interface BrewAdaptationSummary {
  applied: boolean;
  source:
    | 'none'
    | 'locked_gold'
    | 'same_coffee_winner'
    | 'same_coffee_dial'
    | 'cross_coffee_preference'
    | 'combined';
  basedOnCount: number;
  tempDeltaF: number;
  grindDeltaUm: number;
  ratioDelta: number;
  summary: string;
  confidence01: number;
}

export interface Pulse46Options {
  /** Acidity/sweetness balance in first 40%: bright (more first pour), balanced, sweet (more second pour). */
  balance: 'bright' | 'balanced' | 'sweet';
  /** Strength in remaining 60%: light (2 pours), medium (3 pours), strong (4 pours). */
  strength: 'light' | 'medium' | 'strong';
}

export interface BrewRecipeRequest {
  coffee: CoffeeBag;
  methodId: BrewMethodId;
  techniqueId: BrewTechniqueId;
  grinderId: string;
  grinderCalibration?: UserGrinderCalibration;
  /** Optional DiFluid Omni optical particle calibration anchor from user gear prefs. */
  omniCalibration?: OmniParticleCalibration;
  targetWaterG?: number;
  targetDoseG?: number;
  /** Override brew ratio (water : dose). Locked verbatim when provided. */
  targetRatio?: number;
  /** Optional ice percentage (15–60%) honored for BOTH Flash Iced and Iced After techniques. */
  iceSharePct?: number;
  altitudeFt?: number;
  altitudeM?: number;
  waterProfile?: WaterProfile;
  /** Optional filter paper/medium override (e.g. fast Abaca/Sibarist paper, thick bonded, cloth, metal mesh) driving Gagné permeability & LRR physics. */
  filterMedium?: FilterMedium;
  brewerMaterial?: BrewerMaterial;
  preheat?: PreheatLevel;
  immersionBasis?: ImmersionEyBasis;
  /** Explicit ISO date (YYYY-MM-DD) for deterministic CO2 degassing math. */
  brewDate?: string;
  pulse46?: Pulse46Options;
  /** Optional kettle heat-source mode ('electric_pid' gentle hold vs 'stovetop' vigorous rolling boil-off). */
  kettleHeatingMode?: KettleHeatingMode;
  /** Optional physical Kalita dripper model/material variant (`BT-165`) when `methodId === 'kalita'`. */
  kalitaVariant?: KalitaVariantId;
  /** Prior tastings for closed-loop per-coffee dial-in + conservative cross-coffee adaptation. */
  history?: TastingRecord[];
  experienceLevel?: ExperienceLevel;
}

export type Co2FreshnessStage =
  | 'peak_degas'
  | 'fresh'
  | 'prime'
  | 'mellow'
  | 'aged'
  | 'unknown';

export type KettleHeatingMode = 'electric_pid' | 'pid' | 'stovetop';

export interface KettleFillPrediction {
  readonly applicable: boolean;
  /** Kettle heating mode ('electric_pid' low hold evaporation vs 'stovetop' vigorous boil-off). */
  readonly heatingMode?: KettleHeatingMode;
  /** Actual hot water poured from kettle (g; e.g. 288g, or 172.8g on Flash Iced). */
  readonly pourWaterG: number;
  /** Vapor-pressure steam boil-off during kettle heat-up & active pour hold (g). */
  readonly evapLossG: number;
  /** Gagné Ch. 4 laminar spout-head & thermal-mass heel buffer left in kettle (g). */
  readonly pourBufferG: number;
  /** Paper-filter hot rinse allowance (~45–60g for paper filters, 0g for cloth/metal). */
  readonly filterRinseG: number;
  /** Math.round(pourWaterG + evapLossG + pourBufferG). */
  readonly recommendedFillG: number;
  /** Math.round(pourWaterG + evapLossG + pourBufferG + filterRinseG). */
  readonly withRinseFillG: number;
  /** Concise human coaching string explaining kettle fill & buffers. */
  readonly summary: string;
}

export interface BrewRecipe {
  methodId: BrewMethodId;
  techniqueId: BrewTechniqueId;
  doseG: number;
  /** Total liquid mass (hotWaterG + iceG). */
  waterG: number;
  hotWaterG: number;
  iceG: number;
  /** Total water-to-coffee ratio (waterG / doseG). */
  ratio: number;
  /** Expected beverage weight out in cup (g) after coffee bed liquid retention. */
  expectedYieldG: number;
  /** Physics-based kettle fill prediction (steam boil-off + Gagné spout/thermal heel + filter rinse), or null for non-kettle/cold methods. */
  readonly kettleFill?: KettleFillPrediction | null;
  tempF: number;
  tempC: number;
  /** Modeled peak slurry temperature (°F) inside the brewer after kettle->dripper/material/batch thermal loss (Gagné Ch. 4). */
  predictedSlurryTempF: number;
  /** Modeled peak slurry temperature (°C) inside the brewer. */
  predictedSlurryTempC: number;
  altitudeBoilCapF: number;
  altitudeBoilCapC: number;
  wasBoilCapped: boolean;
  grindUm: number;
  /** Predicted DiFluid Omni optical volume-median D50 (µm) when Omni calibration is present. */
  predictedOpticalD50Um?: number;
  grinderId: string;
  grinderName: string;
  grinderSetting: number;
  grinderSettingLabel: string;
  /** Plain-English tactile kitchen grind analogy for beginners (e.g. "Medium-fine, like table salt"). */
  grindTextureAnalogy?: string;
  /** True when custom per-pulse recipe tinkering (`applyCustomPourPulses`) overrides the base schedule. */
  hasCustomPulses?: boolean;
  bloomWaterG: number;
  bloomTimeS: number;
  totalTimeS: number;
  /** Concise pre-brew dry/rinse setup coaching shown before starting the active pour timer. */
  readonly prepTip?: string;
  steps: PourStep[];
  predictedTdsPct: number;
  /** Primary EY% according to eyBasis. */
  predictedEyPct: number;
  /** Beverage-weight EY% = (TDS% * M_bev) / M_dose. */
  predictedEyBeveragePct: number;
  /** Total-water EY% via Liang et al. (2021) Eq. 4 for immersion/hybrid (or beverage EY for percolation/pressure). */
  predictedEyTotalWaterPct: number;
  eyBasis: ImmersionEyBasis;
  /** Human-clear EY basis label so UI never confuses Liang total-water EY with cup beverage EY. */
  eyBasisLabel: 'Liang Total-Water' | 'Cup Beverage';
  extractionZone: 'under' | 'balanced' | 'over';
  strengthZone: 'light' | 'balanced' | 'strong' | 'concentrated';
  co2FreshnessDays: number | null;
  co2FreshnessStage: Co2FreshnessStage;
  /** Active filtration medium governing Gagné Darcy permeability & liquid retention ratio (LRR). */
  effectiveFilterMedium: FilterMedium;
  /** 3-tier hydraulic agitation guidance reflected directly in timed PourStep[] cues. */
  agitationLevel: AgitationLevel;
  /** Honest summary of extraction-order flavor goal derived from bag tasting notes (or neutral baseline). */
  flavorGoalSummary: string;
  /** Active physical Kalita model/material variant (`BT-165`) when `methodId === 'kalita'` and variant physics are engaged. */
  kalitaVariant?: KalitaVariantId;
  /** Concise causal physics rationale summarizing why the brewer/variant & bean parameters were chosen. */
  scienceWhy?: string;
  reasons: RecipeReason[];
  adaptedFromHistory: BrewAdaptationSummary;
  warnings: string[];
}

export interface CustomPourPulseInput {
  readonly label: string;
  readonly waterDeltaG: number;
  readonly startS: number;
  readonly durationS: number;
  readonly tempC?: number;
  readonly agitation?: AgitationLevel;
  readonly note?: string;
}

export interface CoffeeLearningCard {
  readonly id: string;
  readonly term: string;
  readonly plainTitle: string;
  readonly warmExplanation: string;
  readonly masterNote: string;
}

export type BagFlavorPaletteId =
  | 'berry_rose'
  | 'citrus_apricot'
  | 'floral_sage'
  | 'cacao_hazelnut'
  | 'spiced_terracotta'
  | 'tropical_coral';

export interface BagFlavorPalette {
  readonly familyId: BagFlavorPaletteId;
  readonly paletteId: BagFlavorPaletteId;
  readonly label: string;
  readonly cardSurfaceHex: string;
  readonly spineAccentHex: string;
  readonly inkHex: string;
  readonly foilBadgeHex: string;
  readonly tastingMoodLine: string;
}

// ---------------------------------------------------------------------------
// 5. Two-Mode Cupping (Quick Taste + Full SCA/CVA Affective) & Dial-In
// ---------------------------------------------------------------------------

export type TastingScoreKind = 'quick' | 'cva_affective' | 'home_1cup';
export type QuickAreaRating = 'notgood' | 'okay' | 'good';
export type MakeAgainChoice = 'yes' | 'maybe' | 'no' | '';
export type VsExpectedChoice = 'less' | 'same' | 'more' | '';
export type CoolingShift = 'better' | 'same' | 'faded' | 'worse' | '';

export const ALL_DIAL_IN_SYMPTOM_IDS = [
  'great',
  'sour',
  'bitter',
  'astringent',
  'thin',
  'strong',
  'hollow',
  'muted',
  'muddy',
  'burnt',
  'uneven',
  'choked',
  'gassy',
  'papery',
  'stale',
  'notforme',
] as const;

export type DialInSymptomId = (typeof ALL_DIAL_IN_SYMPTOM_IDS)[number];

export interface QuickTasteData {
  ratingStars?: number;
  makeAgain?: MakeAgainChoice;
  smell?: QuickAreaRating;
  taste?: QuickAreaRating;
  aftertaste?: QuickAreaRating;
  acidity?: QuickAreaRating;
  sweetness?: QuickAreaRating;
  body?: QuickAreaRating;
  flavorsLiked: string[];
  flavorsNotLiked: string[];
  symptom?: DialInSymptomId | '';
  vsAcidity?: VsExpectedChoice;
  vsBody?: VsExpectedChoice;
  vsSweetness?: VsExpectedChoice;
}

export interface CvaFirstImpressions {
  flavor?: number;
  aftertaste?: number;
  acidity?: number;
  sweetness?: number;
  body?: number;
  overall?: number;
}

export interface CvaIntensities {
  acidity?: number;
  body?: number;
  sweetness?: number;
  bitterness?: number;
  astringency?: number;
  clarity?: number;
  fragrance?: number;
  padXY?: [number, number];
}

export interface CvaAffectiveData {
  /** SCA 2024 CVA Affective (1–9 scale) or legacy SCA 2004 (6–10 scale). */
  fragrance?: number;
  aroma?: number;
  fragranceAroma?: number;
  flavor?: number;
  aftertaste?: number;
  acidity?: number;
  sweetness?: number;
  body?: number;
  balance?: number;
  overall?: number;
  uniformity?: number;
  cleanCup?: number;
  taintCups?: number;
  faultCups?: number;
  defectDeduction?: number;
  defectType?: string;
  defectNotes?: string;
  totalScore?: number;
  retasted?: boolean;
  firstImpressions?: CvaFirstImpressions;
  intensities?: CvaIntensities;
  cooling?: {
    acidity?: CoolingShift;
    sweetness?: CoolingShift;
    bitterness?: CoolingShift;
  };
  aftertasteLength?: 'short' | 'medium' | 'long' | '';
  flavorWords: {
    fragranceAroma: string[];
    flavor: string[];
    aftertaste: string[];
    acidity: string[];
    body: string[];
  };
  sectionNotes: {
    fragranceAroma?: string;
    aroma?: string;
    flavor?: string;
    aftertaste?: string;
    acidity?: string;
    sweetness?: string;
    body?: string;
    balance?: string;
    overall?: string;
  };
  aromaVials: string[];
  aromaKit: string[];
}

export interface TastingCoffeeSnapshot {
  roaster: string;
  coffeeName: string;
  origin: string;
  region?: string;
  process: ProcessMethod;
  processRaw: string;
  roastLevel: RoastLevel;
  roastLevelRaw: string;
  elevationClass: ElevationClass;
  elevationClassRaw: string;
  elevationM?: number;
  roastDate?: string;
  daysSinceRoast?: number;
  varietal?: string;
  bagNotesRaw?: string;
  decaf: boolean;
  decafProcess?: DecafProcess;
  blend?: boolean;
  blendRaw?: string;
  species?: CoffeeSpecies;
  detailsGuessed?: boolean;
  isFrozen?: boolean;
  frozenDate?: string;
  freezeDaysOffset?: number;
}

export interface TastingBrewSnapshot {
  methodId: LegacyRecordMethodId;
  methodRaw: string;
  techniqueId: BrewTechniqueId;
  techniqueRaw?: string;
  techniqueDetail?: string;
  brewStyle?: string;
  attempt: number;
  doseG?: number;
  waterG?: number;
  ratio?: number;
  ratioRecommended?: number;
  tempF?: number;
  tempC?: number;
  tempRecommendedF?: number;
  grindTargetUm?: number;
  grindSetting?: string;
  grinderType?: string;
  grinderName?: string;
  targetTimeS?: number;
  actualTimeS?: number;
  outG?: number;
  tdsPct?: number;
  /** True when `tdsPct` came from a physical refractometer/user entry; false when physics-modeled. */
  readonly tdsMeasured?: boolean;
  eyPct?: number;
  eyModelPct?: number;
  eyTotalPct?: number;
  agitation?: string;
  waterType?: string;
  waterAlkalinityMgL?: number;
  waterHardnessMgL?: number;
  filter?: string;
  pourNotes?: string;
  adjustmentNote?: string;
}

export interface TastingRecord {
  id: string;
  coffeeId: string;
  schemaVersion: string;
  savedAt: string;
  cuppingDate: string;
  mode: string;
  scoreKind: TastingScoreKind;
  coffee: TastingCoffeeSnapshot;
  brew: TastingBrewSnapshot;
  quick: QuickTasteData;
  cva: CvaAffectiveData;
  dialIn: {
    symptom?: DialInSymptomId | '';
    change?: string;
    fromId?: string;
    locked: boolean;
  };
  generalNotes?: string;
  setupJson?: Record<string, unknown>;
  recipeAdaptationJson?: Record<string, unknown>;
  cvaIntensityJson?: Record<string, unknown>;
  /** Full original CSV cell map (for untouched cell preservation on lossless export). */
  rawRow?: Record<string, string>;
  /** Any extra/unknown CSV columns beyond the canonical 129-column schema. */
  rawExtra: Record<string, string>;
}

export interface DialInAdjustment {
  parameter:
    | 'grind'
    | 'temp'
    | 'ratio'
    | 'time'
    | 'agitation'
    | 'bloom'
    | 'water'
    | 'beans';
  direction:
    | 'finer'
    | 'coarser'
    | 'hotter'
    | 'cooler'
    | 'stronger'
    | 'weaker'
    | 'longer'
    | 'shorter'
    | 'gentler'
    | 'more'
    | 'rest'
    | 'check';
  magnitudeLabel: string;
  deltaUm?: number;
  deltaTempF?: number;
  deltaRatio?: number;
  deltaTimeS?: number;
  priority: 1 | 2 | 3;
  why: string;
  evidenceTier: EvidenceTier;
}

export interface DialInAdvice {
  symptom: DialInSymptomId;
  symptomLabel: string;
  plainSummary: string;
  likelyCause: string;
  adjustments: DialInAdjustment[];
  nextBrewDeltas: {
    grindDeltaUm: number;
    tempDeltaF: number;
    ratioDelta: number;
    timeDeltaS: number;
  };
  evidenceTier: EvidenceTier;
  canLockAsGold: boolean;
}

export interface LearnedPreferenceProfile {
  sampleCount: number;
  preferredRatioOffset: number;
  preferredTempOffsetF: number;
  preferredGrindOffsetUm: number;
  preferredRoastLevels: RoastLevel[];
  preferredProcesses: ProcessMethod[];
  likedFlavorTags: Array<{ tag: string; count: number }>;
  dislikedFlavorTags: Array<{ tag: string; count: number }>;
  confidence01: number;
  summary: string;
}

// ---------------------------------------------------------------------------
// 6. Legacy Prices CSV (18 cols), Shops CSV (26 cols), Preferences & Save Snapshot
// ---------------------------------------------------------------------------

export interface PriceBagRecord {
  coffee: string;
  roaster: string;
  currency: string;
  bagPrice?: number;
  bagSize?: number;
  /** Optional normalized bag weight in grams for shelf/spend selectors. */
  bagWeightG?: number;
  sizeUnit: string;
  doseG?: number;
  costPerCup?: number;
  cupsPerDay?: number;
  costPerMonth?: number;
  date: string;
  kind: string;
  roastDate: string;
  finished: boolean;
  finishedRaw: string;
  city: string;
  state: string;
  roastLevel: string;
  remainingG?: number;
  rawRow?: Record<string, string>;
  rawExtra: Record<string, string>;
}

export interface ShopDrinkRecord {
  row: string;
  date: string;
  shop: string;
  city: string;
  region: string;
  country: string;
  drink: string;
  menuName: string;
  hotOrIced: string;
  size: string;
  amount: string;
  unit: string;
  currency: string;
  price?: number;
  overall: string;
  beans: string;
  orderAgain: string;
  worthThePrice: string;
  favorite: string;
  notes: string;
  milk: string;
  extraShots: string;
  flavor: string;
  howOrdered: string;
  strength: string;
  sweetness: string;
  rawRow?: Record<string, string>;
  rawExtra: Record<string, string>;
}

export interface UserGearPrefs {
  grinderKey: string;
  grinderName: string;
  grinderType: string;
  waterType?: string;
  waterAlk?: string;
  waterGH?: string;
  waterProfileKey?: WaterProfileKey | string;
  filter?: string;
  altitudeFt?: number;
  kettle?: string;
  scale?: string;
  ownedBrewers: LegacyRecordMethodId[];
  brewerMaterial?: BrewerMaterial;
  preheat?: PreheatLevel;
  /** Parsed DiFluid Omni optical particle-size calibration from `gear.ble`. */
  omniCalibration?: OmniParticleCalibration;
  ble?: Record<string, unknown>;
  rawExtra?: Record<string, unknown>;
}

export interface UserPreferences {
  experienceLevel: ExperienceLevel;
  legacyLevel: LegacyExperienceLevel;
  waterUnit: WaterUnit;
  coffeeUnit: WeightUnit;
  tempUnit: TempUnit;
  elevUnit: ElevationUnit;
  sound: SoundMode;
  timerAudioMode?: SoundMode | string;
  coach: string;
  theme: string;
  immersionBasis: ImmersionEyBasis;
  gear: UserGearPrefs;
  calibrations: Record<string, UserGrinderCalibration>;
  rawCalib?: Record<string, unknown>;
  /** Full original prefs object preserved so zero unknown preference keys are ever lost. */
  rawPrefs: Record<string, unknown>;
}

export type SaveFileFormat =
  | 'v6_json'
  | 'history_csv'
  | 'prices_csv'
  | 'shops_csv'
  | 'multipart_txt'
  | 'nb1_code';

export interface WorkspaceCounts {
  coffeeCount: number;
  brewCount: number;
  goldCount: number;
  cafeCount: number;
  priceBagCount: number;
  historyColumnCount: number;
  pricesColumnCount: number;
  shopsColumnCount: number;
}

export interface SavedWorkspaceSnapshot {
  schema: string;
  version: number;
  exportedAt: string;
  sourceFormat: SaveFileFormat;
  coffees: CoffeeBag[];
  tastings: TastingRecord[];
  priceBags: PriceBagRecord[];
  shopDrinks: ShopDrinkRecord[];
  prefs: UserPreferences;
  aromaKit?: Record<string, unknown>;
  /** Exact CSV header order preserved for lossless round-trip export. */
  historyHeaders: string[];
  pricesHeaders: string[];
  shopsHeaders: string[];
  /** Preserved raw `keys` map from v6 JSON / localStorage (draft, safety snapshot, migration meta, null flags, etc.). */
  preservedKeys: Record<string, string | null>;
  /** Preserved `extraKeys` map (e.g. `brew-and-cup-aroma-kit-v1`). */
  preservedExtraKeys: Record<string, string | null>;
  counts: WorkspaceCounts;
}

// ---------------------------------------------------------------------------
// 7. Universal Web-Searching AI Coffee Prompt & Parser
// ---------------------------------------------------------------------------

export interface AiPromptOptions {
  coffeeName?: string;
  roaster?: string;
  mode?: 'either' | 'bag_photo' | 'name_lookup';
  extraHint?: string;
}

export interface AiCoffeeParseResult {
  bag: Partial<CoffeeBag>;
  confidence: 'high' | 'medium' | 'low';
  sourceType: 'structured_ai' | 'json_block' | 'raw_bag_text' | 'mixed';
  parsedFields: string[];
  missingRecommendedFields: string[];
  unknownFields: string[];
  warnings: string[];
}

// ---------------------------------------------------------------------------
// 8. 3D Scene Contract (Consumed by Agent 2's PixiJS v8 + @pixi/3d Stage)
// ---------------------------------------------------------------------------

export type Scene3DPhase =
  | 'idle'
  | 'prep'
  | 'bloom'
  | 'pour'
  | 'steep'
  | 'drawdown'
  | 'complete'
  | 'cupping';

export type BeanjaminMood =
  | 'greet'
  | 'curious'
  | 'brew'
  | 'pour'
  | 'sip'
  | 'celebrate'
  | 'think'
  | 'fix';

export interface Scene3DState {
  methodId: BrewMethodId;
  techniqueId: BrewTechniqueId;
  phase: Scene3DPhase;
  /** Overall brew timeline progress in [0, 1]. */
  progress01: number;
  /** Current water fill level inside brewer / carafe in [0, 1]. */
  waterLevel01: number;
  /** Coffee bed CO2 bloom swell / crust expansion in [0, 1]. */
  slurryBloom01: number;
  /** Active gooseneck pour stream flow rate in [0, 1]. */
  pourFlowRate01: number;
  tempC: number;
  roastLevel: RoastLevel;
  extractionEyPct: number;
  tdsPct: number;
  targetEyPct: number;
  targetTdsPct: number;
  beanjaminMood: BeanjaminMood;
  beanjaminLine: string;
  reducedMotion: boolean;
  /** True when active pour timer is paused mid-brew (`elapsedS > 0 && !running && !completed`). */
  isPaused?: boolean;
  /** Monotonically incrementing nonce firing on Start Pour & step transitions for Beanjamin celebration hops. */
  stepTriggerNonce?: number;
  /** Dynamic active-bag flavor palette spine accent hex harmonizing 3D stoneware cup glaze & saucer rim. */
  activeBagAccentHex?: string | null;
  /** True when user toggles `#bt-brew-stall-rescue` on `#/brew`, shifting Beanjamin into a calm coach nod. */
  stallRescueActive?: boolean;
  /** Progress [0..1] within the currently active PourStep (drives plungers, levers, valve drains — `BT-164`). */
  stepProgress01?: number;
  /** For valve/steep-and-release brewers (Switch, Clever, Pulsar): false while steeping closed, true when releasing/draining (`BT-164`). */
  valveOpen?: boolean;
  /** Normalized step action token ('bloom' | 'spiral_pour' | 'center_pour' | 'moat_pour' | 'steep' | 'valve_release' | 'plunge' | 'lever_pull' | 'siphon_up' | 'siphon_down' | 'swirl' | 'drawdown' | 'machine_milk' | 'machine_espresso' — `BT-164`). */
  stepActionKind?: string;
  /** Active Kalita model/material variant when `methodId === 'kalita'` (`BT-165`). */
  kalitaVariant?: KalitaVariantId;
  /** Active gooseneck stream pour trajectory across the coffee bed (`BT-186`). */
  pourTrajectory?: PourTrajectoryKind;
  /** Normalized outer trajectory radius [0..1.25] relative to coffee bed radius R (`BT-186`). */
  pourRadiusMax01?: number;
  /** Active gooseneck spout pour height above the coffee bed in cm (`BT-186`). */
  pourHeightCm?: number | null;
  /** Short human UI/3D badge for the active pour trajectory (`BT-186`). */
  pourTrajectoryLabel?: string;
  /** Plain-English fluid-dynamics explanation for the active pour trajectory (`BT-186`). */
  pourTrajectoryWhy?: string;
  /** Optional `#/` living coffee-bar time-of-day lighting mood (`v2.2.0` Sprint 15). */
  timeOfDayMood?: BaristaTimeOfDayMood;
}

// ---------------------------------------------------------------------------
// 9. Future-Ready Hardware Seam (Phase 2+ BLE Scales, Refractometers, Brewers)
// ---------------------------------------------------------------------------

export type HardwareDeviceKind =
  | 'scale'
  | 'refractometer'
  | 'smart_brewer'
  | 'grinder_sensor'
  | 'thermometer';

export type HardwareConnectionState =
  | 'disconnected'
  | 'scanning'
  | 'connecting'
  | 'connected'
  | 'error';

export interface HardwareDeviceDescriptor {
  id: string;
  name: string;
  brand: string;
  kind: HardwareDeviceKind;
  transport: 'web-bluetooth' | 'usb-serial' | 'mock';
  autoConnect?: boolean;
  lastConnectedAt?: string;
}

export interface ScaleReading {
  timestampMs: number;
  weightG: number;
  flowRateGps?: number;
  timerRunning?: boolean;
  batteryPct?: number;
}

export interface RefractometerReading {
  timestampMs: number;
  tdsPct: number;
  tempC?: number;
  refractiveIndex?: number;
  brand?: string;
}

export interface SmartBrewerTelemetry {
  timestampMs: number;
  state: string;
  waterTempC?: number;
  targetTempC?: number;
  dispensedG?: number;
}

export type HardwareUnsubscribe = () => void;

export interface HardwareDevicePort {
  isSupported(): boolean;
  getConnectionState(kind?: HardwareDeviceKind): HardwareConnectionState;
  getConnectedDevices(): HardwareDeviceDescriptor[];
  scan(kind: HardwareDeviceKind): Promise<HardwareDeviceDescriptor[]>;
  connect(deviceId: string): Promise<HardwareDeviceDescriptor>;
  disconnect(deviceId?: string): Promise<void>;
  tareScale?(deviceId?: string): Promise<void>;
  startScaleTimer?(deviceId?: string): Promise<void>;
  stopScaleTimer?(deviceId?: string): Promise<void>;
  requestRefractometerRead?(deviceId?: string): Promise<RefractometerReading>;
  onScaleReading(cb: (reading: ScaleReading) => void): HardwareUnsubscribe;
  onRefractometerReading(
    cb: (reading: RefractometerReading) => void,
  ): HardwareUnsubscribe;
  onSmartBrewerTelemetry(
    cb: (telemetry: SmartBrewerTelemetry) => void,
  ): HardwareUnsubscribe;
  onConnectionChange(
    cb: (
      state: HardwareConnectionState,
      device?: HardwareDeviceDescriptor,
      error?: string,
    ) => void,
  ): HardwareUnsubscribe;
}

// ---------------------------------------------------------------------------
// 10. Taste Analytics, Barista Calculators & xBloom Smart Brewer Contracts
// ---------------------------------------------------------------------------

export const ALL_ELEVATION_BAND_IDS = [
  'low_under_1200',
  'mid_1200_1500',
  'high_1500_1800',
  'shg_1800_2000',
  'cloud_2000_plus',
] as const;

export type ElevationBandId = (typeof ALL_ELEVATION_BAND_IDS)[number];

export interface ElevationBandAnalyticsItem {
  readonly bandId: ElevationBandId;
  readonly label: string;
  readonly shortLabel: string;
  readonly minM: number;
  readonly maxM: number;
  readonly bagCount: number;
  readonly brewCount: number;
  readonly meanEnjoyment0to100: number | null;
  readonly meanStars: number | null;
  readonly meanCvaScore: number | null;
  readonly meanMeasuredTdsPct: number | null;
  readonly topFlavors: readonly string[];
  readonly coffeeIds: readonly string[];
  readonly tastingIds: readonly string[];
}

export interface BagPalateMatchResult {
  /** Personal palate affinity percentage [0..99] (50 baseline when 0 tastings). */
  readonly matchPct: number;
  /** Concise wheelhouse headline (e.g. "92% Match · High-Altitude Washed Citrus Wheelhouse"). */
  readonly headline: string;
  /** Data-backed plain-English reasons explaining why this bag fits (or stretches) the user's palate. */
  readonly reasons: readonly string[];
}

export interface TasteAnalyticsFilter {
  coffeeId?: string;
  /**
   * Optional currently active counter bag ID used ONLY to anchor `sensory.currentBagOverlay`
   * when `coffeeId` is unset ("All Shelf"), without filtering out other tastings!
   */
  activeCoffeeId?: string | null;
  roaster?: string;
  origin?: string;
  readonly region?: string;
  readonly elevationBand?: ElevationBandId | 'all';
  readonly flavorNote?: string;
  readonly scoreMode?: 'all' | 'quick_stars' | 'sca_cva' | 'measured_tds';
  process?: ProcessMethod | 'all';
  roastLevel?: RoastLevel | 'all';
  methodId?: LegacyRecordMethodId | 'all';
  /** Trailing window in days relative to `now` (e.g. 30, 90, 365). */
  dateRangeDays?: number;
  onlyGold?: boolean;
  /** Reference ISO date (YYYY-MM-DD) for deterministic date-window filtering. */
  now?: string;
}

export interface SensoryRadarAxis {
  id: string;
  label: string;
  /** Normalized [0..100] score for radar polygon plotting. */
  score0to100: number;
  rawAverage: number | null;
  sampleCount: number;
  colorHex: string;
}

export interface FlavorFamilyDistributionItem {
  familyId: string;
  label: string;
  colorHex: string;
  bagNoteHits: number;
  tastedLikedHits: number;
  tastedDislikedHits: number;
  /** Normalized [0..100] dominance intensity across the filtered workspace. */
  score0to100: number;
  /** Percentage share of all positive flavor mentions (sums to ~100% when non-empty). */
  sharePct: number;
  topNotes: Array<{ note: string; count: number }>;
  readonly coffeeIds?: readonly string[];
  readonly tastingIds?: readonly string[];
}

export interface PalateVsBagOverlay {
  coffeeId: string;
  coffeeName: string;
  roaster: string;
  axes: Array<{ id: string; label: string; colorHex: string }>;
  personalPolygon0to100: number[];
  bagPolygon0to100: number[];
  /** Cosine/overlap affinity percentage [0..100] between user's liked palate and the target bag. */
  alignmentScorePct: number;
  summary: string;
}

export interface SensoryRadarAndFamiliesReport {
  totalTastings: number;
  totalBags: number;
  cvaAxes: SensoryRadarAxis[];
  flavorFamilies: FlavorFamilyDistributionItem[];
  topLikedNotes: Array<{
    note: string;
    count: number;
    familyId: string;
    colorHex: string;
  }>;
  topDislikedNotes: Array<{
    note: string;
    count: number;
    familyId: string;
    colorHex: string;
  }>;
  currentBagOverlay: PalateVsBagOverlay | null;
}

export interface TasteBalancePoint {
  tastingId: string;
  coffeeId: string;
  coffeeName: string;
  roaster: string;
  methodId: LegacyRecordMethodId;
  cuppingDate: string;
  /** Extraction balance axis [-1 = sour/under .. 0 = balanced .. +1 = bitter/over]. */
  extractionX: number;
  /** Strength axis [-1 = weak/watery .. 0 = balanced .. +1 = heavy/intense]. */
  strengthY: number;
  enjoyment0to100: number;
  ratingStars?: number;
  cvaTotalScore?: number;
  symptom?: DialInSymptomId | '';
  locked: boolean;
  source: 'cva_pad' | 'measured_ey_tds' | 'symptom_inferred';
}

export type ControlChartZoneClass =
  | 'sca_ideal'
  | 'immersion_ideal'
  | 'concentrate_ideal'
  | 'espresso_ideal'
  | 'under_extracted'
  | 'over_extracted'
  | 'weak'
  | 'strong';

export interface ControlChartBrewPoint {
  tastingId: string;
  coffeeId: string;
  coffeeName: string;
  roaster: string;
  methodId: LegacyRecordMethodId;
  cuppingDate: string;
  tdsPct: number;
  eyPct: number;
  ratio: number;
  isMeasured: boolean;
  zoneClass: ControlChartZoneClass;
  enjoyment0to100: number;
  locked: boolean;
}

export interface TasteBalanceAndControlReport {
  balancePoints: TasteBalancePoint[];
  sweetSpotCentroid: {
    extractionX: number;
    strengthY: number;
    radius: number;
    sampleCount: number;
  };
  quadrantCounts: {
    sweetSpot: number;
    sourWeak: number;
    sourStrong: number;
    bitterWeak: number;
    bitterStrong: number;
  };
  controlPoints: ControlChartBrewPoint[];
  idealZoneSummary: {
    inIdealCount: number;
    totalCount: number;
    hitRatePct: number;
    measuredCount: number;
    modeledCount: number;
  };
}

export interface RoastAgeBucketPoint {
  bucketId: string;
  label: string;
  minDays: number;
  maxDays: number | null;
  midpointDays: number;
  sampleCount: number;
  meanEnjoyment0to100: number | null;
  smoothedEnjoyment0to100: number | null;
  goldCount: number;
  readonly coffeeIds?: readonly string[];
  readonly tastingIds?: readonly string[];
}

export interface CoffeeDialInProgression {
  coffeeId: string;
  coffeeName: string;
  roaster: string;
  attemptCount: number;
  locked: boolean;
  scoreDeltaFirstToBest: number;
  readonly scoreDeltaFirstToLast: number;
  grindConvergenceSpanUm: number | null;
  attempts: Array<{
    attemptIndex: number;
    tastingId: string;
    cuppingDate: string;
    methodId: LegacyRecordMethodId;
    enjoyment0to100: number;
    grindUm?: number;
    grindSetting?: string;
    tempF?: number;
    ratio?: number;
    symptom?: DialInSymptomId | '';
    locked: boolean;
  }>;
}

export interface CategoryWinRateEntry {
  key: string;
  label: string;
  brewCount: number;
  goldCount: number;
  goldRatePct: number;
  rawMean0to100: number;
  /** Empirical-Bayes shrinkage score toward workspace prior mean so 1-cup flukes do not outrank 10-cup winners. */
  bayesianScore0to100: number;
  readonly coffeeIds?: readonly string[];
  readonly tastingIds?: readonly string[];
  readonly bagCount?: number;
  readonly meanStars?: number | null;
  readonly meanCvaScore?: number | null;
  readonly meanMeasuredTdsPct?: number | null;
  readonly topFlavors?: readonly string[];
}

export interface CafePassportSummary {
  totalDrinks: number;
  uniqueShops: number;
  uniqueCities: number;
  totalSpend: number;
  meanPrice: number | null;
  orderAgainRatePct: number;
  worthThePriceRatePct: number;
  favoriteCount: number;
  hotCount: number;
  icedCount: number;
  topShops: Array<{
    shop: string;
    city: string;
    visits: number;
    avgPrice: number | null;
  }>;
  topDrinks: Array<{ drink: string; count: number }>;
}

export interface RoastAgeAndProgressionReport {
  roastAgeCurve: RoastAgeBucketPoint[];
  empiricalPeakWindow: {
    bucketId: string;
    label: string;
    minDays: number;
    maxDays: number | null;
    peakScore0to100: number;
    confidence: 'high' | 'medium' | 'low';
  } | null;
  dialInSeries: CoffeeDialInProgression[];
  originLeaderboard: CategoryWinRateEntry[];
  processLeaderboard: CategoryWinRateEntry[];
  brewerLeaderboard: CategoryWinRateEntry[];
  readonly regionLeaderboard?: readonly CategoryWinRateEntry[];
  readonly roastLevelLeaderboard?: readonly CategoryWinRateEntry[];
  readonly elevationBands?: readonly ElevationBandAnalyticsItem[];
  readonly personalTdsSweetSpot?: {
    readonly minTdsPct: number;
    readonly maxTdsPct: number;
    readonly idealTdsPct: number;
    readonly minEyPct: number;
    readonly maxEyPct: number;
    readonly idealEyPct: number;
    readonly measuredSampleCount: number;
    readonly summary: string;
  } | null;
  cafePassport: CafePassportSummary;
}

export type PalateInsightCategory =
  | 'sweet_spot'
  | 'roast_age'
  | 'origin_process'
  | 'brewer'
  | 'cafe';

export interface PalateInsightItem {
  id: string;
  category: PalateInsightCategory;
  headline: string;
  detail: string;
  metricBadge: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface WorkspaceTasteAnalytics {
  filter: TasteAnalyticsFilter;
  filteredBagCount: number;
  filteredTastingCount: number;
  sensory: SensoryRadarAndFamiliesReport;
  balanceAndControl: TasteBalanceAndControlReport;
  progression: RoastAgeAndProgressionReport;
  insights: PalateInsightItem[];
}

export type XBloomModelId = 'studio' | 'original';
export type XBloomCupType = 'xpod' | 'omni_dripper_2' | 'other';
export type XBloomPourPattern = 'center' | 'circular' | 'spiral' | 'river';
export type XBloomAgitationMode = 'none' | 'before' | 'after' | 'both';
export type XBloomSpecialTemp = 'RT' | 'BP';
export type XBloomGrinderRpm = 60 | 70 | 80 | 90 | 100 | 110 | 120;

export interface XBloomPourStage {
  pourNumber: number;
  label: string;
  /** Integer pour volume in mL (hardware requires exact integer mL). */
  volumeMl: number;
  /** Temperature in °C (40-95) or 'RT' (~22°C Samo bloom) / 'BP' (~100°C boil). */
  tempC: number | XBloomSpecialTemp;
  /** Resolved numeric temperature in °C used for physics modeling and NFC/BLE encoding. */
  effectiveTempC: number;
  /** Kinematic spout flow rate in mL/s (3.0-3.5 in 0.1 steps on Studio; 3.5 fixed on Original). */
  flowRateMlPerS: number;
  pattern: XBloomPourPattern;
  /** Hardware pattern byte: 0 = Centered, 1 = Circular ('river' normalizes here), 2 = Spiral. */
  hardwarePatternCode: 0 | 1 | 2;
  /** Post-pour pause duration in integer seconds (0-255 standard, up to 360 extended). */
  pauseS: number;
  /** Mechanical dripper-cradle shaker agitation (locked to 'none' when cupType === 'other'). */
  agitation: XBloomAgitationMode;
  /** 2-bit bitmask: 0 = none, 1 = before, 2 = after, 3 = both. */
  hardwareAgitationMask: 0 | 1 | 2 | 3;
  /** Automatic <=127 mL firmware sub-packet segmentation preview for large pours. */
  firmwareSubPacketsMl: number[];
}

export interface XBloomRecipeCard {
  id: string;
  /** Up to 7-character ASCII NFC card identifier (e.g. "BT001"). */
  xid: string;
  title: string;
  subtitle?: string;
  model: XBloomModelId;
  cupType: XBloomCupType;
  doseG: number;
  /** Sum of integer pour volumes in mL (equals Math.round(hotWaterG)). */
  totalWaterMl: number;
  /** Optional carafe ice mass (g) for Japanese Flash-Iced xBloom recipes. */
  carafeIceG: number;
  /** Total brew ratio ((totalWaterMl + carafeIceG) / doseG). */
  ratio: number;
  useBuiltInGrinder: boolean;
  /** 1-80 on Studio, 1-30 on Original, or null when pre-ground / external grinder. */
  grindSize: number | null;
  predictedMicrons: number | null;
  rpm: XBloomGrinderRpm;
  rpmReason: string;
  pours: XBloomPourStage[];
  estimatedTotalTimeS: number;
  bypassWaterMl: number;
  notes: string[];
  warnings: string[];
  evidenceTier: EvidenceTier;
}

// ---------------------------------------------------------------------------
// 11. Sprint 13 Commercial Gold Master Contracts (`BT-131`, `BT-133`, `BT-135`)
// ---------------------------------------------------------------------------

export interface MidBrewStallRescuePlan {
  readonly methodId: BrewMethodId;
  readonly techniqueId: BrewTechniqueId;
  readonly headline: string;
  /** Primary concise kettle-in-hand rescue sentence for live `#/brew` banner. */
  readonly immediateAction: string;
  /** Structured 2-3 bullet actions tailored to the active brewer's hydrodynamics. */
  readonly immediateActions: readonly string[];
  /** Hard contact-time cutoff (s) to pull the dripper/finish before bitter astringent tail extraction. */
  readonly cutoffTimeS: number;
  /** Formatted M:SS clock label for `cutoffTimeS` (e.g. `"3:35"`). */
  readonly cutoffClockLabel: string;
  /** Clean hot kettle water bypass grams to top into the carafe if pulled early (`0` when not applicable). */
  readonly hotBypassTopUpG: number;
  /** Formatted kettle temperature label in user's `TempUnit` (e.g. `"201°F"` or `"94°C"`). */
  readonly bypassTempLabel: string;
  /** Warm 1-line explanation of early-pull + hot-bypass mass-balance rescue. */
  readonly bypassCoaching: string;
  /** Adapted live `PourStep[]` stripping remaining swirl/spin agitation cues from unfinished steps. */
  readonly rescuedSteps: readonly PourStep[];
  /** Recommended coarser micron delta for the next brew from `diagnoseBrew('choked', ...)`. */
  readonly nextBrewGrindDeltaUm: number;
  /** Pre-selected symptom ready for 1-tap `Taste + Fix Next Brew` (`#/cupping`). */
  readonly queuedSymptom: DialInSymptomId;
  /** Encouraging next-brew preview line for `#/brew` -> `#/cupping` handoff. */
  readonly nextBrewCoaching: string;
}

export interface UsualCafeOrderPreset {
  readonly id: string;
  readonly label: string;
  readonly sublabel: string;
  readonly shop: string;
  readonly drink: string;
  readonly hotOrIced: string;
  readonly milk: string;
  readonly price?: number;
  readonly currency?: string;
  readonly count: number;
  readonly favorite: boolean;
  /** Full 26-column + `rawExtra` template preserved for lossless 1-tap repeat logging. */
  readonly template: Partial<ShopDrinkRecord>;
}

// ---------------------------------------------------------------------------
// 12. Sprint 14 Philips 5500 LatteGo Super-Automatic Contracts (`BT-158`)
// ---------------------------------------------------------------------------

export const ALL_PHILIPS_5500_DRINK_IDS = [
  'espresso',
  'coffee',
  'americano',
  'cappuccino',
  'latte_macchiato',
  'flat_white',
  'cafe_au_lait',
  'caffe_latte',
  'cortado',
  'espresso_lungo',
  'ristretto',
  'italiano',
  'iced_coffee',
  'iced_americano',
  'iced_latte',
  'iced_cappuccino',
  'iced_cafe_au_lait',
  'iced_caffe_latte',
  'iced_flat_white',
  'travel_mug',
] as const;

export type Philips5500DrinkId = (typeof ALL_PHILIPS_5500_DRINK_IDS)[number];

export type Philips5500TempLevel = 'low' | 'medium' | 'high';

export type Philips5500MilkType =
  | 'whole'
  | 'oat'
  | 'almond'
  | 'skim'
  | 'soy'
  | 'none';

export interface Philips5500MachineState {
  drink: Philips5500DrinkId;
  milkType: Philips5500MilkType;
  /** Internal 12-step flat ceramic hopper setting (1 = finest ~250 µm .. 12 = coarsest ~580 µm). */
  hopperStep: number;
  /** 1..5 bean aroma strength (~7.0g, 8.2g, 9.3g, 10.4g, 11.5g SAS dry coffee puck). */
  aromaStrength: 1 | 2 | 3 | 4 | 5;
  /** 1..3 front-panel coffee length bars. */
  coffeeBar: 1 | 2 | 3;
  /** 0..3 LatteGo cyclonic milk foam length bars. */
  milkBar: 0 | 1 | 2 | 3;
  /** 0..3 hot bypass water length bars (Americano / Italiano / Iced Americano). */
  waterBar: 0 | 1 | 2 | 3;
  /** Thermoblock brew temperature: low (~190°F), medium (~196°F), high (~201°F). */
  temp: Philips5500TempLevel;
  /** +~8.8g Ristretto booster puck (~30 mL) without over-extracting primary puck. */
  extraShot: boolean;
  /** 2x twin-cup sequential grind & brew cycle (supported on black short/medium drinks). */
  twoX: boolean;
  /** Pre-ground bypass doser chute (~8.5g single level scoop; disables ExtraShot & 2x). */
  scoopMode: boolean;
  /** Serving glass ice mass (g, e.g. 120..180g) for Philips 5500 Iced drinks. */
  iceG: number;
  /** Target thermal tumbler size in mL for Travel Mug programs. */
  travelSizeMl: 240 | 360 | 470;
  /** 0..5 Saeco Adapting System (SAS) self-calibration shots remaining after a hopper step change. */
  sasShotsRemaining: number;
  /** 0..625+ cups tracked on the active AquaClean water filter cartridge (~5,000 cups / 8 filters). */
  aquaCleanCupsUsed: number;
  /** Optional milk-bean chemistry pairing note when brewing high-acid light roasts with milk. */
  milkPairingNote?: string;
}

export interface Philips5500DrinkSpec {
  readonly id: Philips5500DrinkId;
  readonly name: string;
  readonly shortName: string;
  readonly category: 'black' | 'milk' | 'iced' | 'travel';
  readonly isIced: boolean;
  readonly usesMilk: boolean;
  readonly usesHotWaterBypass: boolean;
  /** True when LatteGo froths milk into the cup BEFORE coffee (e.g. Flat White, Latte Macchiato). */
  readonly milkFirst: boolean;
  readonly supportsTwoX: boolean;
  readonly supportsExtraShot: boolean;
  /** Dispensed coffee/espresso volume (mL) for front-panel coffeeBar 1, 2, 3. */
  readonly coffeeMlBars: readonly [number, number, number];
  /** Dispensed LatteGo cyclonic milk volume (mL) for milkBar 1, 2, 3 (or null for black drinks). */
  readonly milkMlBars: readonly [number, number, number] | null;
  /** Dispensed hot bypass water volume (mL) for waterBar 1, 2, 3 (or null when no bypass). */
  readonly waterMlBars: readonly [number, number, number] | null;
  readonly defaultAromaStrength: 1 | 2 | 3 | 4 | 5;
  readonly defaultCoffeeBar: 1 | 2 | 3;
  readonly defaultMilkBar: 0 | 1 | 2 | 3;
  readonly defaultWaterBar: 0 | 1 | 2 | 3;
  readonly defaultIceG: number;
  readonly description: string;
}

export interface ParsedLegacyPhilipsDetail {
  readonly matched: boolean;
  readonly drinkId: Philips5500DrinkId;
  readonly drinkLabel: string;
  readonly aromaStrength: 1 | 2 | 3 | 4 | 5;
  readonly extraShot: boolean;
  readonly twoX: boolean;
  readonly scoopMode: boolean;
  readonly tempLevel: Philips5500TempLevel;
  readonly tempF: number;
  readonly tempC: number;
  readonly tempLabel: string;
  readonly hopperStep: number;
  readonly hopperStepExplicit: boolean;
  readonly grindLabel: string;
  readonly grindUm: number;
  readonly puckDoseG: number;
  readonly extraShotDoseG: number;
  /** Total dry coffee mass (g) across primary puck + ExtraShot (+ 2x if active). */
  readonly doseG: number;
  readonly coffeeMlRange?: readonly [number, number];
  readonly coffeeMl: number;
  readonly extraShotMl: number;
  readonly waterBypassMlRange?: readonly [number, number];
  readonly waterBypassMl: number;
  readonly milkMlRange?: readonly [number, number];
  readonly milkMl: number;
  /** Single-cycle coffee + ExtraShot + bypass water mass (g) dispensed by the machine. */
  readonly machineLiquidG: number;
  /** Logged `outG` when available, otherwise `machineLiquidG + milkMl`. */
  readonly effectiveBeverageOutG: number;
  /** Effective beverage-to-dry-coffee ratio (`effectiveBeverageOutG / doseG`). */
  readonly ratio: number;
  /** Physically bounded super-auto Extraction Yield % when `measuredTdsPct` is provided. */
  readonly estimatedEyPct?: number;
  /** Rich human summary for `#/shelf` Tries & Diffs (e.g. `"Americano (5 Beans + Extra Shot · ~20.3g → 270g)"`). */
  readonly summaryLabel: string;
  /** Full 1-line `#/shelf` try diff summary with Hopper Step, drink, temp, and optional TDS%. */
  readonly compactTrySummary: string;
}

// ---------------------------------------------------------------------------
// 13. Sprint 14 Kalita 9-Variant Hydrodynamics & Bean-Brewer Matchmaker (`BT-165`, `BT-173`, `BT-174`)
// ---------------------------------------------------------------------------

export const ALL_KALITA_VARIANT_IDS = [
  'wave_185_steel',
  'wave_155_steel',
  'tsubame_185_steel',
  'tsubame_185_copper',
  'tsubame_155_copper',
  'wave_185_ceramic',
  'wave_155_ceramic',
  'wave_185_glass',
  'kalita_102_trapezoid',
] as const;

export type KalitaVariantId = (typeof ALL_KALITA_VARIANT_IDS)[number];

export type KalitaSizeClass = '185' | '155' | '102';

export type KalitaDrainGeometry =
  | 'flat_stamped_3hole'
  | 'tsubame_raised_3hole'
  | 'molded_rib_3hole'
  | 'trapezoid_wedge_3hole';

export type KalitaPaperType = 'wave_185' | 'wave_155' | 'trapezoid_102';

export interface KalitaVariantSpec {
  readonly id: KalitaVariantId;
  readonly name: string;
  readonly shortLabel: string;
  readonly tag: string;
  readonly sizeClass: KalitaSizeClass;
  readonly brewerMaterial: BrewerMaterial;
  readonly drainGeometry: KalitaDrainGeometry;
  readonly paperType: KalitaPaperType;
  readonly paperLabel: string;
  readonly nativeFilterMedium: FilterMedium;
  readonly defaultDoseG: number;
  readonly defaultWaterG: number;
  readonly recommendedDoseRangeG: readonly [number, number];
  /** Single-cup overflow warning threshold (g) for 155 / 102 baskets, or null. */
  readonly overflowWarningAboveDoseG: number | null;
  /** Shallow flat-bed warning threshold (g) for wide 185 floors, or null. */
  readonly shallowBedWarningBelowDoseG: number | null;
  /** Hydrodynamic grind shift (µm) relative to base Kalita reference. */
  readonly grindDeltaUm: number;
  /** Kettle temperature compensation (°F) for dripper thermal mass / conductivity. */
  readonly tempDeltaF: number;
  /** Extra slurry thermal drop (°F) into dripper walls/air relative to base Kalita. */
  readonly slurryThermalDeltaF: number;
  /** Intrinsic drawdown time shift (s) from floor drain geometry & bed aspect ratio. */
  readonly drawdownDeltaS: number;
  /** Extraction yield uniformity / flow efficiency shift (% EY). */
  readonly eyShiftPct: number;
  /** True when flat stamped floor risks wet wave paper sagging/sealing the 3 drain holes. */
  readonly proneToPaperSag: boolean;
  readonly preheatCue: string;
  readonly pourPatternCue: string;
  readonly physicsNote: string;
  readonly scienceWhy: string;
  readonly evidenceTier: EvidenceTier;
}

export interface BrewerMatchCandidate {
  readonly methodId: BrewMethodId;
  readonly methodName: string;
  readonly score: number;
  readonly badge: string;
  readonly headlineReason: string;
  readonly recommendedKalitaVariant?: KalitaVariantId;
  readonly isOwned: boolean;
}

export interface BeanBrewerMatchReport {
  readonly bagDisplayName: string;
  readonly bestOwned: BrewerMatchCandidate | null;
  readonly runnerUpOwned: BrewerMatchCandidate | null;
  readonly bestOverall: BrewerMatchCandidate;
  readonly topCandidates: readonly BrewerMatchCandidate[];
}

export interface BeanRecipeProofItem {
  readonly id:
    | 'thermal_density'
    | 'process_fines'
    | 'age_bloom'
    | 'geometry_ratio';
  readonly factorLabel: string;
  readonly recipeEffect: string;
}

// ---------------------------------------------------------------------------
// 14. Sprint 14 Household Counter Status & True Coffee Spend Ledger (`BT-187`)
// ---------------------------------------------------------------------------

export const ALL_SHELF_STORAGE_STATUSES = [
  'active',
  'low',
  'freezer',
  'finished',
] as const;

export type ShelfStorageStatus = (typeof ALL_SHELF_STORAGE_STATUSES)[number];

export interface CoffeeSpendSummary {
  readonly currencySymbol: string;
  readonly thisMonthBeansSpend: number;
  readonly thisMonthCafeSpend: number;
  readonly thisMonthTotalSpend: number;
  readonly activeMonthKey?: string;
  readonly activeMonthLabel?: string;
  readonly allTimeBeansSpend: number;
  readonly allTimeCafeSpend: number;
  readonly allTimeTotalSpend: number;
  readonly pricedBagCount: number;
  readonly cafeVisitCount: number;
  readonly avgHomeCostPerCup: number | null;
  readonly avgCafeDrinkCost: number | null;
}

// ---------------------------------------------------------------------------
// 15. Sprint 15 (`v2.2.0`) Signature Breakthrough Contracts
//     (TRPM5 Cooling Clock, Blind Palate & Salami Lesson, Morning Concierge,
//      Joy-per-Dollar Hall of Fame, BTGOLD1 Cross-Grinder Share Codec,
//      Tasting Passport Postmarks & Coin-Calibrated 1:1 Grind Comparator)
// ---------------------------------------------------------------------------

export const ALL_COOLING_VESSEL_IDS = [
  'ceramic_mug',
  'glass_server',
  'double_wall_tumbler',
] as const;

export type CoolingVesselId = (typeof ALL_COOLING_VESSEL_IDS)[number];
export type CupVesselType = CoolingVesselId;

export type CoolingSensoryZone =
  | 'too_hot'
  | 'aroma_open'
  | 'trpm5_sweet_spot'
  | 'juicy_cool';
export type CupThermalZone = CoolingSensoryZone;

export interface CoolingVesselSpec {
  readonly id: CoolingVesselId;
  readonly label: string;
  readonly shortLabel: string;
  /** Immediate slurry-to-vessel wall thermal drop (°F) on pour-out / decant. */
  readonly initialDropF: number;
  /** Newtonian cooling rate constant k (s^-1) in open room air. */
  readonly decayPerSecondK: number;
  readonly description: string;
}

export interface CupCoolingCurveInput {
  readonly initialBrewTempF: number;
  readonly vesselType: CoolingVesselId;
  readonly elapsedPostPourS: number;
  readonly ambientF?: number;
}

export interface CupCoolingTimelinePoint {
  readonly elapsedS: number;
  readonly tempF: number;
  readonly tempC: number;
  readonly zone: CoolingSensoryZone;
}

export interface CupCoolingCurveResult {
  readonly vesselType: CoolingVesselId;
  readonly initialPourCupTempF: number;
  readonly estimatedCupTempF: number;
  readonly estimatedCupTempC: number;
  readonly zone: CoolingSensoryZone;
  readonly zoneHeadline: string;
  readonly sensoryWhatToNotice: string;
  readonly secondsToSweetSpot: number;
  readonly progressToSweetSpot01: number;
  readonly inPeakSweetSpot: boolean;
  readonly sweetSpotRangeF: readonly [number, number];
  readonly sweetSpotRangeC: readonly [number, number];
  readonly evidenceTier: EvidenceTier;
}

export interface BlindPalateFamilyMatch {
  readonly pickedNote: string;
  readonly matchedRoasterNote: string;
  readonly familyId: string;
  readonly familyLabel: string;
  readonly colorHex: string;
}

export interface BlindPalateMatchResult {
  readonly matchScore0to100: number;
  readonly exactMatches: readonly string[];
  readonly familyMatches: readonly BlindPalateFamilyMatch[];
  readonly missedRoasterNotes: readonly string[];
  readonly bonusNotesTasted: readonly string[];
  readonly headline: string;
  readonly celebrationCopy: string;
}

export interface SalamiSplitPourCupStage {
  readonly cupNumber: 1 | 2 | 3;
  readonly phaseId: 'early_acids' | 'mid_sugars' | 'late_tannins';
  readonly title: string;
  readonly extractionWindowLabel: string;
  readonly timeShareLabel: string;
  readonly dominantCompounds: string;
  readonly whatYouTaste: string;
  readonly dialInTakeaway: string;
}

export interface SalamiSplitPourLesson {
  readonly title: string;
  readonly subtitle: string;
  readonly howToRunIt: string;
  readonly cups: readonly [
    SalamiSplitPourCupStage,
    SalamiSplitPourCupStage,
    SalamiSplitPourCupStage,
  ];
  readonly combineAllThreeTip: string;
  readonly evidenceTier: EvidenceTier;
}

export const ALL_CONCIERGE_MOOD_IDS = [
  'bright_juicy',
  'sweet_chocolatey',
  'fast_espresso',
  'surprise_me',
] as const;

export type ConciergeMoodId = (typeof ALL_CONCIERGE_MOOD_IDS)[number];

export type BaristaTimeOfDayMood =
  | 'morning_sunrise'
  | 'midday_cafe'
  | 'evening_edison';

export interface MorningConciergePick {
  readonly coffee: CoffeeBag;
  readonly coffeeId: string;
  readonly rank: number;
  readonly score0to100: number;
  readonly badge: string;
  readonly headline: string;
  readonly whyPicked: string;
  readonly suggestedMethodId: BrewMethodId;
  readonly suggestedMethodName: string;
  readonly roastAgeDays: number | null;
  readonly storageStatus: ShelfStorageStatus;
  readonly isSleepSafeChoice: boolean;
  readonly isFinishTheBagAlert: boolean;
  readonly halfCafTip?: string;
}

export interface MorningConciergeReport {
  readonly timeOfDayMood: BaristaTimeOfDayMood;
  readonly isLateDayCaffeineWindow: boolean;
  readonly mood: ConciergeMoodId;
  readonly greetingHeadline: string;
  readonly picks: readonly MorningConciergePick[];
  readonly topPick: MorningConciergePick | null;
}

export interface JoyPerDollarEntry {
  readonly coffeeId: string;
  readonly coffeeName: string;
  readonly roaster: string;
  readonly origin: string;
  readonly enjoyment0to100: number;
  readonly bagPrice: number;
  readonly purchasedWeightG: number;
  readonly trueCostPerCup: number;
  readonly joyPerDollarScore: number;
  readonly brewCount: number;
  readonly hasGoldLock: boolean;
  readonly roasterUrl: string | null;
  readonly verdictBadge: string;
  readonly summaryLine: string;
}

export type PassportStampShape = 'circular' | 'hexagonal' | 'diamond' | 'oval';

export interface TastingPassportStamp {
  readonly id: string;
  readonly kind: 'origin_country' | 'independent_cafe';
  readonly title: string;
  readonly subtitle: string;
  readonly postmarkCityOrRegion: string;
  readonly country: string;
  readonly shape: PassportStampShape;
  readonly accentHex: string;
  readonly firstDateIso: string;
  readonly latestDateIso: string;
  readonly count: number;
  readonly highlightNote: string;
}

export interface PhysicalCalibrationReference {
  readonly id: 'us_quarter' | 'euro_1_coin' | 'id1_credit_card';
  readonly label: string;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly shape: 'circle' | 'rounded_rect';
  readonly standardCitation: string;
}

export interface PhysicalGrindClusterBand {
  readonly id:
    | 'espresso_200'
    | 'aeropress_450'
    | 'pourover_650'
    | 'french_press_950';
  readonly label: string;
  readonly targetD50Um: number;
  readonly particleDiameterMm: number;
  readonly particleRangeMm: readonly [number, number];
  readonly kitchenAnalogy: string;
  readonly typicalBrewers: string;
}

export interface GoldRecipeSharePulse {
  readonly label: string;
  readonly pourWaterG: number;
  readonly startTimeS: number;
  readonly durationS: number;
  readonly tempC?: number;
}

export interface GoldRecipeSharePayload {
  readonly coffeeName: string;
  readonly roaster: string;
  readonly origin?: string;
  readonly roastLevel?: RoastLevel;
  readonly process?: ProcessMethod;
  readonly decaf?: boolean;
  readonly notes?: readonly string[];
  readonly methodId: BrewMethodId;
  readonly techniqueId?: BrewTechniqueId;
  readonly kalitaVariant?: KalitaVariantId;
  readonly doseG: number;
  readonly waterG: number;
  readonly tempF: number;
  readonly totalTimeS: number;
  /** Canonical cross-grinder particle-size target (`D50 µm`). */
  readonly targetGrindUm: number;
  readonly sourceGrinderId?: string;
  readonly sourceGrinderName?: string;
  readonly sourceSettingLabel?: string;
  readonly pulses?: readonly GoldRecipeSharePulse[];
}

export interface DecodedGoldRecipeShare {
  readonly valid: boolean;
  readonly error?: string;
  readonly codeVersion: 'BTGOLD1';
  readonly payload: GoldRecipeSharePayload | null;
  readonly targetGrinderId: string | null;
  readonly targetGrinderName: string | null;
  readonly translatedSettingLabel: string | null;
  readonly translatedSettingNumber: number | null;
  readonly translatedMicrons: number | null;
  readonly clampedToGrinderRange: boolean;
  readonly translationNote: string;
}
