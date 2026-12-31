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
 * "Fellow × Apple Luminous Product Studio" 3D material & lighting palette (`BT-080`).
 * Pixel-exact `#F9F7F3` (`oklch(0.978 0.007 78)`) luminous warm-alabaster infinite cyclorama +
 * Sculpted Honed Roman Travertine tasting plinth (`#E8E1D5`) w/ recessed walnut & antique-brass
 * gallery reveal + Kiln Terracotta (`#C44D2A`) + Botanical Canopy Pine (`#265848`).
 */
export const SUNLIT_PALETTE = {
  /** Exact match to UI `--surface-canvas: #F9F7F3` (Luminous Warm Alabaster) for 0px seam! */
  studioCanvas: 0xf9f7f3,
  /** Whisper-soft warm studio gallery cyclorama sweep `#F3EEE6` */
  skyMintMist: 0xf3eee6,
  /** Sculpted honed architectural travertine ceramic-stone plinth `#E8E1D5` */
  terrazzoCounter: 0xe8e1d5,
  /** Clean overhead studio silk diffusion fill `#FFFFFF` */
  hemisphereSky: 0xffffff,
  /** Warm travertine-stone bounce fill `#D8CFC2` */
  hemisphereGround: 0xd8cfc2,
  /** Crisp soft morning studio key light (`3800K`) `#FFF8EC` */
  morningSunKey: 0xfff8ec,
  /** Warm golden-hour rim kicker `#FFDFAD` separating glass edges, brass & Beanjamin glaze */
  skylightRim: 0xffdfad,
  /** Gentle warm studio front glint `#FFEFD6` */
  pendantAccent: 0xffefd6,
  /** Brushed antique brass architectural reveal & trim `#C29240` */
  brushedBrass: 0xc29240,
  /** Kiln-fired Terracotta ceramic `#C44D2A` */
  coralTangerine: 0xc44d2a,
  /** Botanical Canopy Espresso-Bar Pine glaze `#265848` */
  verdigris: 0x265848,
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
