/**
 * BeanTelligence — 60-30-10 Sunlit Botanical Specialty Coffee Studio 3D Types & Palette
 *
 * Strictly re-exports canonical brew state types from `@core/contracts` and
 * locks the 3D color world to the Product Owner's Split-Complementary 60-30-10
 * Botanical Specialty Coffee palette: exact `#F6F3EC` Warm Sunlit Cream melt
 * (`0px` seam), Lush Botanical Sage-Celadon (`#C4DCCE`) & Deep Forest (`#183628`),
 * Hand-Rubbed Oiled American Walnut (`#4A2C18`), Brushed Antique Brass (`#C29240`),
 * and Persimmon-Terracotta (`#C84B28`).
 */

import type {
  BeanjaminMood,
  BrewMethodId as CoreBrewMethodId,
  BrewTechniqueId,
  RoastLevel,
  Scene3DPhase,
  Scene3DState as CoreScene3DState,
} from '../core/contracts.ts';

/** All 25 sculpted 3D brew methods (14 classic + live `xbloom` + 10 modern specialty brewers). */
export type BrewMethodId =
  | CoreBrewMethodId
  | 'xbloom'
  | 'orea_v4'
  | 'origami'
  | 'april'
  | 'fellow_stagg_x'
  | 'cafec_deep_27'
  | 'timemore_b75'
  | 'nextlevel_pulsar'
  | 'ceado_hoop'
  | 'fellow_aiden'
  | 'flair_58';

/** Typed 3D stage state contract supporting all 25 canonical brew methods and expressive Beanjamin triggers. */
export type Scene3DState = Omit<CoreScene3DState, 'methodId'> & {
  readonly methodId: BrewMethodId;
  /** True when brew timer is paused mid-brew (triggers Beanjamin empathetic head-tilt). */
  readonly isPaused?: boolean;
  /** Increments on Start Pour or brew step advance (triggers Beanjamin Pixar celebration hop). */
  readonly stepTriggerNonce?: number;
  /** Optional active coffee bag flavor accent hex (e.g. `activeBagPalette.spineAccentHex`) softly tinting the `#/` matte stoneware cup & saucer rim (`S13`). */
  readonly activeBagAccentHex?: string | null;
  /** True when `#/brew`'s 1-tap `Drawdown Slow / Stalling?` rescue is active (shifts Beanjamin to calm steady coach nod). */
  readonly stallRescueActive?: boolean;
};

export type {
  BeanjaminMood,
  BrewTechniqueId,
  RoastLevel,
  Scene3DPhase,
};

/** Responsive layout profile matching BeanTelligence UI breakpoints. */
export type ViewportMode =
  | 'mobile-portrait'
  | 'mobile-landscape'
  | 'laptop'
  | 'desktop';

/**
 * Normalized focal point `(fx, fy)` inside the 3D viewport `[0..1]`.
 * Converted directly to `@pixi/3d` `view.camera.viewOffset = (fx - 0.5, fy - 0.5)`.
 */
export interface ViewportSafeArea {
  focalX: number;
  focalY: number;
  fovDeg?: number;
  distance?: number;
}

/** Auto-scaled rendering tier managed by `QualityGovernor`. */
export type QualityTier = 'ultra' | 'high' | 'medium' | 'low';

/** Active GPU graphics backend resolved by PixiJS v8. */
export type RendererBackend = 'webgpu' | 'webgl2' | 'unknown';

/** Active diorama mode displayed by the shared `BrewStage3D` instance. */
export type StageDisplayMode = 'bar-welcome' | 'brew' | 'mascot' | 'chart';

/** Interactive 3D camera presets (`'beanjamin'` kept as a safe alias to `'bar'`). */
export type CameraPreset = 'bar' | 'pour' | 'scale' | 'beanjamin';

/** Subtle Front Door hover/focus intent steering the 3D craft spotlight & gaze. */
export type BarIntentFocus =
  | 'none'
  | 'neutral'
  | 'home-brew'
  | 'make'
  | 'coffee-shop'
  | 'shop';

/** Type-only backward-compat alias for `stageBridge.ts`. */
export interface ExtractionPointSample {
  readonly eyPct: number;
  readonly tdsPct: number;
  readonly label?: string;
}

/** Live xBloom Studio hardware machine state mirrored onto the 3D OLED & dial status rings. */
export type XBloomMachineState =
  | 'IDLE'
  | 'GRINDING'
  | 'HEATING'
  | 'POUR'
  | 'PAUSED'
  | 'DONE';

/** Optional live xBloom Studio NFC card / BLE (`FFE2`) / Bench Simulator telemetry mirrored onto the 3D OLED & rotary dials. */
export interface XBloomReadoutTelemetry {
  /** Conical burr grind size (`1..80` on Studio, `null` or `0` for grinder off / pre-ground). */
  readonly grindSize?: number | null;
  /** BLE / Bench Simulator alias for `grindSize` (`1..80`, or `null` / `0` for pre-ground). */
  readonly grindSetting?: number | null;
  /** Legacy alias for `grindSize` (`1..80`, or `0` for pre-ground). */
  readonly grindStep?: number;
  /** Conical burr motor speed (`60..120` RPM). */
  readonly rpm?: number;
  /** Live kinematic water spout flow rate in mL/s (`0..3.5`). */
  readonly flowRateMlPerS?: number;
  /** Canonical xBloom pour pattern (`'center' | 'circular' | 'spiral' | 'river'`). */
  readonly pattern?: 'center' | 'circular' | 'spiral' | 'river' | 'CENTER' | 'CIRCULAR' | 'SPIRAL';
  /** BLE / Bench Simulator alias for `pattern`. */
  readonly pourPattern?: 'center' | 'circular' | 'spiral' | 'river' | 'CENTER' | 'CIRCULAR' | 'SPIRAL';
  /** Legacy uppercase pattern label override. */
  readonly patternLabel?: string;
  /** Live machine operating state (`IDLE / GRINDING / HEATING / POUR / PAUSED / DONE`). */
  readonly machineState?: XBloomMachineState;
  /** Active pour stage index (`1`-based, e.g. `1` in `POUR 1/4`). */
  readonly pourNumber?: number;
  /** Total pour stages in active recipe (e.g. `4` in `POUR 1/4`). */
  readonly pourTotal?: number;
  /** Zero-based active step index from BLE / Bench Simulator (`0` renders `POUR 1/N`). */
  readonly stepIndex?: number;
  /** Total recipe steps alias from BLE / Bench Simulator (`4` renders `POUR X/4`). */
  readonly totalSteps?: number;
  /** Water temperature in °C (`40..95`) or xBloom special markers `'RT'` (room temp) / `'BP'` (boil). */
  readonly tempC?: number | 'RT' | 'BP';
  /** Live dispensed water / integrated scale readout in grams. */
  readonly weightG?: number;
  /** Recipe target total water volume in mL (for `60/240mL` live telemetry display). */
  readonly totalWaterMl?: number;
  /** Target dry coffee dose in grams. */
  readonly doseG?: number;
  /** Optional Omni Dripper 2 cradle mechanical shaker agitation mode. */
  readonly agitation?: 'none' | 'before' | 'after' | 'both';
}

/** Snapshot of live performance & capability telemetry from `QualityGovernor`. */
export interface QualitySnapshot {
  tier: QualityTier;
  fpsEma: number;
  frameMsEma: number;
  viewResolution: number;
  shadowQuality: 'low' | 'medium' | 'high' | 'ultra';
  shadowFilter: 'hard' | 'pcf' | 'pcf-high';
  shadowsEnabled: boolean;
  particleBudget01: number;
  reducedMotion: boolean;
  supportsFloatColorBuffer: boolean;
}

/** Read-only diagnostic summary exposed for automated QA and live tuning. */
export interface BrewStageDiagnostics {
  initialized: boolean;
  disposed: boolean;
  backend: RendererBackend;
  viewportMode: ViewportMode;
  displayMode: StageDisplayMode;
  cameraPreset: CameraPreset;
  barIntentFocus: BarIntentFocus;
  canvasWidth: number;
  canvasHeight: number;
  quality: QualitySnapshot;
  activeMethodId: BrewMethodId;
  activePhase: Scene3DPhase;
  cameraFocal: { x: number; y: number };
  beanjaminGlbLoaded: boolean;
  beanjaminClip: string;
  kettleGlbLoaded: boolean;
  iblActive: boolean;
  cachedVesselCount: number;
}

/**
 * Split-Complementary 60-30-10 Sunlit Botanical Specialty Coffee Studio Palette (`BT-080`/`BT-082`).
 * - 60% Warm Sunlit Cream `#F6F3EC` infinite cyclorama (`0px` seam against `--surface-canvas`)
 * - 30% Deep Botanical Forest `#183628` + Lush Botanical Sage-Celadon studio glow + Oiled Walnut
 * - 10% Persimmon-Terracotta `#C84B28` + Brushed Antique Brass `#C29240`
 */
export const SUNLIT_PALETTE = {
  /** Exact match to UI `--surface-canvas: #F6F3EC` (Warm Sunlit Cream) for 0px seam! */
  studioCanvas: 0xf6f3ec,
  /** Lush Botanical Sage-Celadon studio arch wash `#C4DCCE` */
  skyMintMist: 0xc4dcce,
  /** Oiled American Walnut barista tabletop base `#4A2C18` */
  terrazzoCounter: 0x4a2c18,
  /** Clean overhead studio silk diffusion fill `#FFFFFF` */
  hemisphereSky: 0xffffff,
  /** Warm sunlit walnut & cream bounce fill `#D8CFC2` */
  hemisphereGround: 0xd8cfc2,
  /** Crisp soft morning studio key light (`3800K`) `#FFF8EC` */
  morningSunKey: 0xfff8ec,
  /** Warm golden-hour rim kicker `#FFDFAD` separating glass edges, brass & Beanjamin glaze */
  skylightRim: 0xffdfad,
  /** Gentle warm studio front glint `#FFEFD6` */
  pendantAccent: 0xffefd6,
  /** Brushed antique brass architectural reveal & trim `#C29240` */
  brushedBrass: 0xc29240,
  /** Persimmon-Terracotta ceramic accent `#C84B28` */
  coralTangerine: 0xc84b28,
  /** Deep Botanical Forest-Sage glaze `#1F543D` */
  verdigris: 0x1f543d,
  /** Fresh Coffee-Leaf botanical green `#3B7A48` */
  botanicalLeaf: 0x3b7a48,
  /** Warm hammered copper accent `#C45C2C` */
  copper: 0xc45c2c,
  /** Luminous porcelain stoneware ceramic `#FBF8F3` */
  ceramicCream: 0xfbf8f3,
  /** Matte espresso-charcoal studio hardware (kettle, coaster & scale body) `#22201E` */
  baristaObsidian: 0x22201e,
  /** Optical borosilicate crystal glass w/ cool quartz studio refraction tint */
  borosilicateGlass: 0x7a9a9c,
  /** Turned American Walnut accent (Chemex collar, plinth reveal, espresso handle) */
  walnut: 0x583721,
  /** Roasted espresso bean dark chestnut */
  espressoBean: 0x3b2214,
  /** Light roast dry coffee bed */
  roastLight: 0x8a5430,
  /** Medium roast dry coffee bed */
  roastMedium: 0x5c341b,
  /** Dark roast dry coffee bed */
  roastDark: 0x311a0f,
  /** Rich jewel-amber / dark mahogany brewed coffee */
  brewAmber: 0x2c0e04,
  /** Natural unbleached ivory paper filter */
  paperFilter: 0xf6eedf,
  /** Semantic accents harmonized to Luminous Warm Alabaster Studio */
  cobalt: 0x265848,
  vermilion: 0xc44d2a,
  yuzu: 0xc29240,
  matcha: 0x3b7a48,
} as const;

/** Unified palette alias used across all 14 sculpted brew vessels. */
export const KILN_POP_PALETTE = SUNLIT_PALETTE;

/** Heroic 90mm product-studio telephoto camera defaults per viewport profile (`BT-080`). */
export const SUNLIT_SAFE_ZONES: Record<ViewportMode, Required<ViewportSafeArea>> = {
  'mobile-portrait': {
    focalX: 0.5,
    focalY: 0.5,
    fovDeg: 31,
    distance: 4.8,
  },
  'mobile-landscape': {
    focalX: 0.5,
    focalY: 0.5,
    fovDeg: 31,
    distance: 4.8,
  },
  laptop: {
    focalX: 0.5,
    focalY: 0.5,
    fovDeg: 30,
    distance: 4.9,
  },
  desktop: {
    focalX: 0.5,
    focalY: 0.5,
    fovDeg: 30,
    distance: 4.9,
  },
};

/** Default idle state used before live recipe telemetry arrives (`0.0g` empty carafe!). */
export const DEFAULT_SCENE3D_STATE: Scene3DState = {
  methodId: 'v60',
  techniqueId: 'standard',
  phase: 'idle',
  progress01: 0,
  waterLevel01: 0,
  slurryBloom01: 0,
  pourFlowRate01: 0,
  tempC: 93,
  roastLevel: 'medium_light',
  extractionEyPct: 20.0,
  tdsPct: 1.35,
  targetEyPct: 20.0,
  targetTdsPct: 1.35,
  beanjaminMood: 'greet',
  beanjaminLine: '',
  reducedMotion: false,
};
