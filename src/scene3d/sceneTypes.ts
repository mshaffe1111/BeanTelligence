/**
 * BeanTelligence — "Botanical Daylight Craft" 3D Types & Palette Tokens
 *
 * Strictly re-exports canonical brew state types from `@core/contracts` and
 * locks the 3D color world to the Product Owner's Botanical Daylight Craft
 * palette: exact `#F4F8F8` sky melt (zero gray box seam), pale Scandinavian
 * honed micro-terrazzo (`#E6EEF0`), brushed brass (`#C8943E`), Botanical Jade
 * (`#0B7268`), Coffee-Cherry Tangerine (`#D94B22`), and fresh botanical leaf
 * green (`#227A54`). Zero creepy mascot, zero brown/tan mud!
 */

import type {
  BeanjaminMood,
  BrewMethodId,
  BrewTechniqueId,
  RoastLevel,
  Scene3DPhase,
  Scene3DState,
} from '../core/contracts.ts';

export type {
  BeanjaminMood,
  BrewMethodId,
  BrewTechniqueId,
  RoastLevel,
  Scene3DPhase,
  Scene3DState,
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
 * "Beanjamin's Terracotta & Linen Espresso Bar" material & lighting palette (`BT-032` / `BT-057`).
 * Warm sunlit travertine linen `#EDE4D5` canvas melt (`0px` seam — zero sterile white void,
 * zero dark/black mode!) + Toasted American Oak counter `#8E5C38` + Kiln Terracotta `#C24E2D` +
 * Botanical Canopy Pine `#2A5C4A` + Brushed Antique Brass `#C8943E` + Cream Stoneware `#F7F1E5`.
 */
export const SUNLIT_PALETTE = {
  /** Exact match to UI `--surface-canvas: #EDE4D5` (Sun-Baked Travertine Linen) for 0px seam! */
  studioCanvas: 0xede4d5,
  /** Sun-warmed travertine plaster wall `#E4D7C2` */
  skyMintMist: 0xe4d7c2,
  /** Rich toasted American Oak barista countertop `#94613B` */
  terrazzoCounter: 0x94613b,
  /** Bright warm morning skylight fill `#FDF5E6` */
  hemisphereSky: 0xfdf5e6,
  /** Warm toasted-oak counter bounce fill `#C6A882` */
  hemisphereGround: 0xc6a882,
  /** Warm `3000K` golden morning window sunlight key `#FFF0D4` */
  morningSunKey: 0xfff0d4,
  /** Warm golden rim backlight `#FFD28A` separating glass rims, brass & Beanjamin ceramic glaze */
  skylightRim: 0xffd28a,
  /** Cozy Edison morning studio pendant accent `#FFE2B0` */
  pendantAccent: 0xffe2b0,
  /** Warm brushed antique brass bar lip & coaster trim `#C8943E` */
  brushedBrass: 0xc8943e,
  /** Kiln-fired Terracotta ceramic `#C24E2D` */
  coralTangerine: 0xc24e2d,
  /** Botanical Canopy Espresso-Bar Pine ceramic glaze `#2A5C4A` */
  verdigris: 0x2a5c4a,
  /** Fresh Coffee-Leaf botanical green `#3B7D48` */
  botanicalLeaf: 0x3b7d48,
  /** Warm hammered copper accent `#C45C2C` */
  copper: 0xc45c2c,
  /** Warm unbleached cream stoneware ceramic `#F7F1E5` (kettle coaster, saucer, bud vase) */
  ceramicCream: 0xf7f1e5,
  /** Matte espresso-charcoal barista hardware (kettle & scale body) `#262220` */
  baristaObsidian: 0x262220,
  /** Optical borosilicate crystal glass w/ subtle cool-quartz rim clarity */
  borosilicateGlass: 0xd8ecea,
  /** Turned American Walnut accent (Chemex collar, back shelf, espresso handle) */
  walnut: 0x5c3820,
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
  /** Semantic accents harmonized to Terracotta & Linen Espresso Bar */
  cobalt: 0x2a5c4a,
  vermilion: 0xc24e2d,
  yuzu: 0xc8943e,
  matcha: 0x3b7d48,
} as const;

/** Unified palette alias used across all 14 sculpted brew vessels. */
export const KILN_POP_PALETTE = SUNLIT_PALETTE;

/** Safe-zone camera defaults per viewport profile. */
export const SUNLIT_SAFE_ZONES: Record<ViewportMode, Required<ViewportSafeArea>> = {
  'mobile-portrait': {
    focalX: 0.5,
    focalY: 0.5,
    fovDeg: 36,
    distance: 5.4,
  },
  'mobile-landscape': {
    focalX: 0.5,
    focalY: 0.5,
    fovDeg: 34,
    distance: 5.2,
  },
  laptop: {
    focalX: 0.5,
    focalY: 0.5,
    fovDeg: 34,
    distance: 5.2,
  },
  desktop: {
    focalX: 0.5,
    focalY: 0.5,
    fovDeg: 33,
    distance: 5.1,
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
