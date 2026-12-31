/**
 * BeanTelligence — Fellow × Apple Luminous Product Studio (`#F9F7F3`) Dual-Mode
 * PixiJS v8 + `@pixi/3d@0.2.1` Stage
 *
 * Powers BOTH Front Door (`bar-welcome` — Lovable 3D Beanjamin 2.0 Figurine + Sculptural
 * Meshy Gooseneck Kettle + Steaming Coffee-Cherry Coral Cup + Botanical Bud Vase on Honed
 * Roman Travertine) AND Brew Studio (`brew` — 14 Sculpted Coffee Brewers + Live 3D
 * `ContainerTexture` OLED Barista Scale + Complete Tilting Meshy Gooseneck Kettle +
 * Expressive Beanjamin 2.0) from ONE persistent WebGL2 context (`BT-056` / `BT-066`)
 * with seamless DOM reparenting (`attachToHost` / `reparent`).
 *
 * Permanent Architectural Invariants:
 * 1. Lovable 3D Beanjamin 2.0 ceramic barista figurine (`beanjamin_v2.glb`) with zero crude primitive fallback.
 * 2. EXACT `#F9F7F3` Pixel-for-Pixel Studio Cyclorama Melt (`0px` Gray Box Seam!): `view.background`
 *    and `view.fog` left unset + tight feathered warm-white spotlight halo -> Pixi's
 *    `app.init({ backgroundColor: 0xf9f7f3 })` draws exact `#F9F7F3` along all 4 canvas edges!
 * 3. Mathematical `fitBoundsToViewport()` 90mm Telephoto Camera Solver (`30°`/`31°` FOV): projects
 *    all 8 corners of the active hero AABB against BOTH vertical & horizontal FOV on every resize
 *    -> `0px` clipping across `390×844`, `844×390`, `1280×800`, and `1920×1080`!
 * 4. Permanent `0px` Mobile Canvas Overflow Pin: immediately after every `app.renderer.resize(w, h)`,
 *    pins `canvas.style.position = 'absolute'; inset: '0'; width: '100%'; height: '100%'; maxWidth: '100%'`
 *    and clamps width `<= window.innerWidth` so Pixi `autoDensity` can NEVER blow out mobile width!
 */

import {
  Box,
  Container3D,
  DirectionalLight,
  PointLight,
  Vector3,
  View3D,
} from '@pixi/3d';
import type { Hemisphere } from '@pixi/3d';
import { OrbitCamera, SsaoEffect } from '@pixi/3d/extras';
import { Application } from 'pixi.js';
import type { CubeTexture, Ticker } from 'pixi.js';
import {
  BeanjaminV2Rig,
  loadBeanjaminV2Asset,
} from './effects/BeanjaminV2Rig.ts';
import {
  BrewEffects,
  computeKettleBrewRestX,
  preloadKettleModel,
} from './effects/BrewEffects.ts';
import {
  COUNTER_TOP_Y,
  createSunlitCafeEnvironmentCube,
  SCALE_DECK_Y,
  SunlitBarDiorama,
  WELCOME_BEANJAMIN_ANCHOR,
  WELCOME_CUP_ANCHOR,
  WELCOME_KETTLE_ANCHOR,
} from './environment/sunlitStudio.ts';
import {
  detectRendererBackend,
  QualityGovernor,
} from './QualityGovernor.ts';
import type { QualityGovernorOptions } from './QualityGovernor.ts';
import {
  DEFAULT_SCENE3D_STATE,
  SUNLIT_PALETTE,
  SUNLIT_SAFE_ZONES,
} from './sceneTypes.ts';
import type {
  BarIntentFocus,
  BeanjaminMood,
  BrewMethodId,
  BrewStageDiagnostics,
  CameraPreset,
  ExtractionPointSample,
  RendererBackend,
  Scene3DPhase,
  Scene3DState,
  StageDisplayMode,
  ViewportMode,
  ViewportSafeArea,
  XBloomMachineState,
  XBloomReadoutTelemetry,
} from './sceneTypes.ts';
import { createVesselRig } from './vessels/vesselFactory.ts';
import type { VesselRig } from './vessels/vesselFactory.ts';
import { XBLOOM_STUDIO_CAMERA_BOUNDS } from './vessels/xbloomVessel.ts';
import {
  FELLOW_AIDEN_CAMERA_BOUNDS,
  FLAIR_58_CAMERA_BOUNDS,
} from './vessels/modernSpecialtyVessels.ts';

export interface BrewStage3DOptions {
  /** Optional `QualityGovernor` tuning overrides. */
  readonly quality?: QualityGovernorOptions;
  /** Initial diorama mode (`'bar-welcome' | 'brew'`). Default: `'bar-welcome'`. */
  readonly initialDisplayMode?: StageDisplayMode;
  /** Allow wheel zoom when stage is mounted inside an isolated inspector. Default: false. */
  readonly allowWheelZoom?: boolean;
  /** Opt-in WebGPU (defaults to rock-solid WebGL2 to prevent Chromium Dawn reload crashes — BT-056). */
  readonly preferWebGPU?: boolean;
  /** Optional callback fired when user taps Beanjamin 2.0 on the bar. */
  readonly onBeanjaminTap?: (mood: BeanjaminMood) => void;
}

function normalizeBarIntent(intent: BarIntentFocus): 'none' | 'home-brew' | 'coffee-shop' {
  if (intent === 'home-brew' || intent === 'make') return 'home-brew';
  if (intent === 'coffee-shop' || intent === 'shop') return 'coffee-shop';
  return 'none';
}

/**
 * Resolves the authentic countertop staging platform per brew method (`BT-055` / `BT-086`):
 * - `'trivet'`: Stovetop cast-iron & brass trivet (`moka`, `turkish`) — zero digital scale!
 * - `'none'`: Bare oiled American walnut tabletop (`siphon`, `drip`, `espresso`, `cold`) — flush on bar!
 * - `'scale'`: Live 3D OLED barista scale (all 8 weighed pour-over / hot-immersion brewers)
 */
function resolveBrewPlatformMode(methodId: BrewMethodId): 'scale' | 'trivet' | 'none' {
  if (methodId === 'moka' || methodId === 'turkish') return 'trivet';
  if (
    methodId === 'siphon' ||
    methodId === 'drip' ||
    methodId === 'espresso' ||
    methodId === 'cold' ||
    methodId === 'xbloom' ||
    methodId === 'fellow_aiden' ||
    methodId === 'flair_58'
  ) {
    return 'none';
  }
  return 'scale';
}

const VALID_QA_VESSELS: ReadonlySet<string> = new Set([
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
]);

/** Dynamic Canvas2D display vessels evicted immediately on switch-away for zero GPU texture leaks. */
const DYNAMIC_DISPLAY_VESSELS: ReadonlySet<BrewMethodId> = new Set([
  'xbloom',
  'fellow_aiden',
  'flair_58',
]);

/** Maximum concurrently cached static vessels (LRU eviction caps VRAM across all 25 brewers!). */
const MAX_CACHED_VESSELS = 4;

/** Optional QA-only preview overrides (`?qa=1&previewVessel=...&previewPhase=...&previewPaused=1&previewAccentHex=...&previewStallRescue=1`). */
function resolveQaPreviewOverrides(): {
  readonly vessel?: BrewMethodId;
  readonly phase?: Scene3DPhase;
  readonly progress01?: number;
  readonly isPaused?: boolean;
  readonly accentHex?: string;
  readonly stallRescueActive?: boolean;
  readonly readout?: XBloomReadoutTelemetry;
} | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get('qa') !== '1') return null;
  const vesselRaw = params.get('previewVessel');
  const phaseRaw = params.get('previewPhase');
  const stateRaw = params.get('previewState');
  const patternRaw = params.get('previewPattern');
  const progressRaw = params.get('previewProgress');
  const pausedRaw = params.get('previewPaused');
  const accentRaw = params.get('previewAccentHex');
  const stallRaw = params.get('previewStallRescue');
  const tempRaw = params.get('previewTemp');
  const grindRaw = params.get('previewGrind');
  const rpmRaw = params.get('previewRpm');
  const flowRaw = params.get('previewFlow');
  const pourIdxRaw = params.get('previewPourIdx');
  const pourTotalRaw = params.get('previewPourTotal');
  const stepIdxRaw = params.get('previewStepIdx');
  const totalStepsRaw = params.get('previewTotalSteps');
  const weightRaw = params.get('previewWeight');
  const waterMlRaw = params.get('previewWaterMl');
  if (
    !vesselRaw &&
    !phaseRaw &&
    !stateRaw &&
    !patternRaw &&
    !progressRaw &&
    !pausedRaw &&
    !accentRaw &&
    !stallRaw
  ) {
    return null;
  }

  const validPhases: ReadonlySet<string> = new Set([
    'idle',
    'prep',
    'bloom',
    'pour',
    'steep',
    'drawdown',
    'complete',
    'cupping',
  ]);
  const validStates: ReadonlySet<string> = new Set([
    'IDLE',
    'GRINDING',
    'HEATING',
    'POUR',
    'PAUSED',
    'DONE',
  ]);
  const parsedProg = progressRaw !== null ? Number(progressRaw) : Number.NaN;
  const isPreGround =
    grindRaw !== null &&
    (grindRaw.toLowerCase() === 'null' || grindRaw.toLowerCase() === 'preground');
  const parsedGrind =
    grindRaw !== null && !isPreGround ? Number(grindRaw) : Number.NaN;
  const parsedRpm = rpmRaw !== null ? Number(rpmRaw) : Number.NaN;
  const parsedFlow = flowRaw !== null ? Number(flowRaw) : Number.NaN;
  const parsedPourIdx = pourIdxRaw !== null ? Number(pourIdxRaw) : Number.NaN;
  const parsedPourTotal = pourTotalRaw !== null ? Number(pourTotalRaw) : Number.NaN;
  const parsedStepIdx = stepIdxRaw !== null ? Number(stepIdxRaw) : Number.NaN;
  const parsedTotalSteps = totalStepsRaw !== null ? Number(totalStepsRaw) : Number.NaN;
  const parsedWeight = weightRaw !== null ? Number(weightRaw) : Number.NaN;
  const parsedWaterMl = waterMlRaw !== null ? Number(waterMlRaw) : Number.NaN;
  const parsedTemp: number | 'RT' | 'BP' | undefined =
    tempRaw === 'RT' || tempRaw === 'BP'
      ? tempRaw
      : tempRaw !== null && Number.isFinite(Number(tempRaw))
        ? Number(tempRaw)
        : undefined;

  const hasReadout = Boolean(
    stateRaw ||
      patternRaw ||
      parsedTemp !== undefined ||
      isPreGround ||
      Number.isFinite(parsedGrind) ||
      Number.isFinite(parsedRpm) ||
      Number.isFinite(parsedFlow) ||
      Number.isFinite(parsedPourIdx) ||
      Number.isFinite(parsedStepIdx) ||
      Number.isFinite(parsedWeight) ||
      Number.isFinite(parsedWaterMl),
  );

  return {
    vessel: vesselRaw && VALID_QA_VESSELS.has(vesselRaw) ? (vesselRaw as BrewMethodId) : undefined,
    phase: phaseRaw && validPhases.has(phaseRaw) ? (phaseRaw as Scene3DPhase) : undefined,
    progress01: Number.isFinite(parsedProg) ? Math.max(0, Math.min(1, parsedProg)) : undefined,
    isPaused: pausedRaw === '1' || pausedRaw === 'true' ? true : undefined,
    accentHex: accentRaw && /^#[0-9a-fA-F]{6}$/.test(accentRaw.trim()) ? accentRaw.trim() : undefined,
    stallRescueActive: stallRaw === '1' || stallRaw === 'true' ? true : undefined,
    readout: hasReadout
      ? {
          machineState:
            stateRaw && validStates.has(stateRaw.toUpperCase())
              ? (stateRaw.toUpperCase() as XBloomMachineState)
              : undefined,
          patternLabel: patternRaw ? patternRaw.toUpperCase() : undefined,
          tempC: parsedTemp,
          grindSize: isPreGround
            ? null
            : Number.isFinite(parsedGrind)
              ? parsedGrind
              : undefined,
          rpm: Number.isFinite(parsedRpm) ? parsedRpm : undefined,
          flowRateMlPerS: Number.isFinite(parsedFlow) ? parsedFlow : undefined,
          pourNumber: Number.isFinite(parsedPourIdx) ? parsedPourIdx : undefined,
          pourTotal: Number.isFinite(parsedPourTotal) ? parsedPourTotal : undefined,
          stepIndex: Number.isFinite(parsedStepIdx) ? parsedStepIdx : undefined,
          totalSteps: Number.isFinite(parsedTotalSteps) ? parsedTotalSteps : undefined,
          weightG: Number.isFinite(parsedWeight) ? parsedWeight : undefined,
          totalWaterMl: Number.isFinite(parsedWaterMl) ? parsedWaterMl : undefined,
        }
      : undefined,
  };
}

function resolveQaPreviewMethodOverride(methodId: BrewMethodId): BrewMethodId {
  return resolveQaPreviewOverrides()?.vessel ?? methodId;
}

interface HeroAabb {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

interface CameraDirectionSpec {
  /** Unit-ish direction vector FROM target TO camera. */
  readonly dirX: number;
  readonly dirY: number;
  readonly dirZ: number;
  /** Extra breathing margin factor around all 4 viewport edges (e.g. 0.14 = 14%). */
  readonly margin: number;
  /** Optional subtle center shift applied after AABB midpoint. */
  readonly targetBiasX?: number;
  readonly targetBiasY?: number;
  readonly targetBiasZ?: number;
  /** Optional minimum camera distance floor override for tight macro close-ups (default `2.2`). */
  readonly minDist?: number;
}

/** Exact outer hero AABB enclosing the full Oiled American Walnut tabletop (`x: -1.86..+2.02`) + brass rim + bud vase. */
const WELCOME_HERO_BOUNDS: HeroAabb = {
  minX: -1.94,
  maxX: 2.10,
  minY: -0.10,
  maxY: 1.34,
  minZ: -0.98,
  maxZ: 1.04,
};

const BREW_BAR_BOUNDS: HeroAabb = {
  minX: -1.84,
  maxX: 2.38,
  minY: -0.10,
  maxY: 3.24,
  minZ: -1.04,
  maxZ: 1.18,
};

/** Centered hero AABB for self-contained brewers (`espresso`, `moka`, `cold`, `siphon`, `turkish`, `drip`). */
const BREW_SOLO_BOUNDS: HeroAabb = {
  minX: -1.78,
  maxX: 1.54,
  minY: -0.10,
  maxY: 2.48,
  minZ: -1.18,
  maxZ: 1.22,
};

/** Tight perpendicular macro AABB framing the arm's-length 3D scale OLED + lower glass coffee meniscus (`BT-157`). */
const BREW_SCALE_BOUNDS: HeroAabb = {
  minX: -0.68,
  maxX: 0.68,
  minY: -0.04,
  maxY: 0.70,
  minZ: 0.14,
  maxZ: 1.24,
};

const BREW_EXTRACTION_MACRO_BOUNDS: HeroAabb = {
  minX: -0.68,
  maxX: 0.68,
  minY: 0.0,
  maxY: 0.96,
  minZ: -0.45,
  maxZ: 0.65,
};

/**
 * Mathematical Frustum-Fit Solver: computes the exact camera position and target so
 * ALL 8 corners of `box` fit cleanly inside `(width × height)` with generous breathing
 * margins on ALL 4 edges across ANY aspect ratio (`390×844`, `844×390`, `1280×800`, `1920×1080`)!
 */
function fitBoundsToViewport(
  box: HeroAabb,
  spec: CameraDirectionSpec,
  width: number,
  height: number,
  vFovDeg: number,
  outPos: Vector3,
  outTarget: Vector3,
): void {
  const cx = (box.minX + box.maxX) * 0.5 + (spec.targetBiasX ?? 0);
  const cy = (box.minY + box.maxY) * 0.5 + (spec.targetBiasY ?? 0);
  const cz = (box.minZ + box.maxZ) * 0.5 + (spec.targetBiasZ ?? 0);
  outTarget.set(cx, cy, cz);

  // Normalized vector FROM target TO camera (view forward points along -fwd)
  const dirLen = Math.hypot(spec.dirX, spec.dirY, spec.dirZ) || 1;
  const fx = spec.dirX / dirLen;
  const fy = spec.dirY / dirLen;
  const fz = spec.dirZ / dirLen;

  // Orthonormal camera right = normalize(worldUp × dir)
  let rx = fz;
  let ry = 0;
  let rz = -fx;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  rx /= rLen;
  ry /= rLen;
  rz /= rLen;

  // Orthonormal camera up = dir × right
  const ux = fy * rz - fz * ry;
  const uy = fz * rx - fx * rz;
  const uz = fx * ry - fy * rx;

  const aspect = Math.max(0.45, width / Math.max(1, height));
  const vFovRad = (vFovDeg * Math.PI) / 180;
  const tanHalfV = Math.tan(vFovRad * 0.5);
  const tanHalfH = tanHalfV * aspect;

  const minFloor = spec.minDist ?? 2.2;
  let requiredDist = minFloor;
  const xs = [box.minX, box.maxX];
  const ys = [box.minY, box.maxY];
  const zs = [box.minZ, box.maxZ];

  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        const dx = x - cx;
        const dy = y - cy;
        const dz = z - cz;
        const projRight = Math.abs(dx * rx + dy * ry + dz * rz);
        const projUp = Math.abs(dx * ux + dy * uy + dz * uz);
        const projCamAxis = dx * fx + dy * fy + dz * fz;

        const dH = projRight / tanHalfH + projCamAxis;
        const dV = projUp / tanHalfV + projCamAxis;
        if (dH > requiredDist) requiredDist = dH;
        if (dV > requiredDist) requiredDist = dV;
      }
    }
  }

  const paddedDist = Math.max(Math.min(1.45, minFloor), Math.min(20.0, requiredDist * (1 + spec.margin)));
  outPos.set(
    cx + fx * paddedDist,
    Math.max(0.32, cy + fy * paddedDist),
    cz + fz * paddedDist,
  );
}

/** Infer responsive viewport profile from live container dimensions. */
function inferViewportMode(width: number, height: number): ViewportMode {
  if (width <= 640 && height >= width * 0.85) {
    return 'mobile-portrait';
  }
  if (height <= 460 && width > height) {
    return 'mobile-landscape';
  }
  if (width < 1380) {
    return 'laptop';
  }
  return 'desktop';
}

export class BrewStage3D {
  private readonly _options: BrewStage3DOptions;
  private readonly _governor: QualityGovernor;

  private _host: HTMLElement | null = null;
  private _hostResizeObserver: ResizeObserver | null = null;
  private _app: Application | null = null;
  private _view: View3D | null = null;
  private _orbit: OrbitCamera | null = null;
  private _ssao: SsaoEffect | null = null;

  /** Owned scene groups under `view.root` (never clear `view.root` itself!). */
  private _lightingRig: Container3D | null = null;
  private _sceneRoot: Container3D | null = null;
  private _vesselSlot: Container3D | null = null;
  private _effectsSlot: Container3D | null = null;
  private _keyLight: DirectionalLight | null = null;
  private _accentLight: PointLight | null = null;

  /** Botanical Daylight Studio IBL CubeTexture & Scandinavian Micro-Terrazzo Diorama. */
  private _envCube: { readonly cube: CubeTexture; dispose(): void } | null = null;
  private _iblActive = false;
  private _diorama: SunlitBarDiorama | null = null;

  /** Lazily built cache of all 14 sculpted brew vessels. */
  private readonly _vesselCache = new Map<BrewMethodId, VesselRig>();
  private _activeVessel: VesselRig | null = null;
  private _activeVesselBaseY = SCALE_DECK_Y;

  /** Complete dual-mode Meshy Gooseneck Kettle + calibrated spout stream + sunlit steam. */
  private _effects: BrewEffects | null = null;
  /** Lovable 3D Beanjamin 2.0 collectible ceramic barista figurine (`public/models/beanjamin_v2.glb`). */
  private _beanjaminV2: BeanjaminV2Rig | null = null;

  private _state: Scene3DState = { ...DEFAULT_SCENE3D_STATE };
  private _lastScaleWeightG = 0;
  private _xbloomReadout: XBloomReadoutTelemetry | null = null;
  private _backend: RendererBackend = 'unknown';
  private _displayMode: StageDisplayMode;
  private _cameraPreset: CameraPreset = 'bar';
  private _barIntentFocus: BarIntentFocus = 'none';
  private _viewportMode: ViewportMode = 'desktop';
  private _pinnedViewportMode: ViewportMode | null = null;
  private _safeArea: Required<ViewportSafeArea> = { ...SUNLIT_SAFE_ZONES.desktop };

  private _initialized = false;
  private _disposed = false;
  private _paused = false;
  private _timeSec = 0;
  private _smoothedWater01 = DEFAULT_SCENE3D_STATE.waterLevel01;
  private _smoothedBloom01 = DEFAULT_SCENE3D_STATE.slurryBloom01;
  private _smoothedPour01 = DEFAULT_SCENE3D_STATE.pourFlowRate01;
  private _userInteracting = false;
  private _cameraTransitioning = false;
  private _welcomeReturnTimer = 0;
  private _welcomeFittedDist = 7.9;
  private _lastObservedWidth = 0;
  private _lastObservedHeight = 0;
  private _pointerNormX = 0;
  private _pointerNormY = 0;

  /** Zero-allocation scratch objects for deterministic ticker loop. */
  private readonly _targetViewOffset = { x: 0, y: 0 };
  private readonly _currentViewOffset = { x: 0, y: 0 };
  private readonly _cameraGoalPos = new Vector3(0.18, 1.38, 4.4);
  private readonly _cameraGoalTarget = new Vector3(0.14, 0.56, 0.0);
  private readonly _pourWorldScratch = { x: 0, y: 0, z: 0 };
  private readonly _pourClearanceScratch = { topRimWorldY: 2.32, rightExtentX: 1.07 };
  private readonly _steamWorldScratch = { x: 0, y: 0, z: 0 };

  private _tickHandler: ((ticker: Ticker) => void) | null = null;
  private _pointerMoveHandler: ((ev: PointerEvent) => void) | null = null;
  private _pointerLeaveHandler: (() => void) | null = null;
  private _windowResizeHandler: (() => void) | null = null;
  private _windowBlurHandler: (() => void) | null = null;
  private _pointerCancelHandler: (() => void) | null = null;
  private _visibilityHandler: (() => void) | null = null;
  private _contextLostHandler: ((ev: Event) => void) | null = null;
  private _contextRestoredHandler: (() => void) | null = null;
  private _postLayoutRafId: number | null = null;
  private _iblRafId: number | null = null;
  private _glbWaitTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: BrewStage3DOptions = {}) {
    this._options = options;
    this._displayMode =
      options.initialDisplayMode === 'chart'
        ? 'brew'
        : (options.initialDisplayMode ?? 'bar-welcome');
    this._governor = new QualityGovernor(options.quality);

    // Eagerly warm `public/models/kettle.glb` (131 KB) & `public/models/beanjamin_v2.glb`!
    void preloadKettleModel();
    void loadBeanjaminV2Asset();
  }

  /**
   * Initializes PixiJS v8 + `@pixi/3d@0.2.1` inside `host` with WebGPU primary
   * and graceful WebGL2 fallback, then attaches our deterministic `ResizeObserver`.
   */
  async init(
    host: HTMLElement,
    initialState?: Partial<Scene3DState>,
  ): Promise<void> {
    if (this._disposed) {
      throw new Error('BrewStage3D instance has already been disposed.');
    }
    if (this._initialized) {
      await this.attachToHost(
        host,
        this._displayMode === 'bar-welcome' ? 'bar-welcome' : 'brew',
        initialState,
      );
      return;
    }

    this._host = host;
    this._ensureHostContainment(host);

    if (initialState) {
      this._state = { ...this._state, ...initialState };
      this._governor.setReducedMotion(this._state.reducedMotion);
    }

    const app = await this._createApplicationWithFallback(host);

    if (this._disposed) {
      app.destroy(true);
      return;
    }

    this._app = app;
    this._backend = detectRendererBackend(app.renderer);

    app.canvas.style.touchAction = 'pan-y';
    app.canvas.setAttribute('aria-label', "Beanjamin's Terracotta & Linen 3D Coffee Bar");
    host.appendChild(app.canvas);
    this._pinCanvasCss();

    // BT-056: Graceful WebGL context loss/recovery handlers so transient GPU resets never kill the stage!
    this._contextLostHandler = (ev: Event): void => {
      ev.preventDefault();
      this._app?.ticker.stop();
    };
    this._contextRestoredHandler = (): void => {
      if (this._disposed || !this._app) return;
      this._diorama?.forceRedrawScaleOled();
      this._activeVessel?.onContextRestored?.();
      if (!this._paused) {
        this._app.ticker.start();
      }
      this.resizeToHost();
      if (!this._paused) {
        this._app.render();
      }
    };
    app.canvas.addEventListener('webglcontextlost', this._contextLostHandler, false);
    app.canvas.addEventListener('webglcontextrestored', this._contextRestoredHandler, false);

    // Warm sunlit daylight hemisphere baseline (fallback if WebGL2 lacks float IBL).
    const studioHemisphere: Hemisphere = {
      skyColor: SUNLIT_PALETTE.hemisphereSky,
      groundColor: SUNLIT_PALETTE.hemisphereGround,
      intensity: 1.0,
    };

    const enableSsao =
      this._backend === 'webgpu' &&
      this._governor.tier === 'ultra';
    this._ssao = enableSsao
      ? new SsaoEffect({ radius: 0.24, intensity: 0.55 })
      : null;

    // CRITICAL: Leave `background` and `fog` UNSET so Pixi's non-tone-mapped
    // `app.init({ backgroundColor: 0xf6f3ec })` melts pixel-for-pixel into
    // `--surface-canvas: #F6F3EC` (Warm Sunlit Cream) with `0px` seam!
    const view = new View3D({
      autoResize: true,
      composite: true,
      cull: 'off',
      resolution: this._governor.initialResolution,
      shadowQuality: this._governor.initialShadowQuality,
      shadowFilter: this._governor.initialShadowFilter,
      environment: studioHemisphere,
      toneMapping: 'aces',
      exposure: 1.05,
      passes: this._ssao ? [this._ssao] : [],
    });
    app.stage.addChild(view);
    this._view = view;
    // Pause auto-started ticker during bounded GLB preload so Frame 0 NEVER renders from origin (0,0,0) before camera fit!
    app.ticker.stop();

    // Dedicated structural subtrees under `view.root` — NEVER clear or hide `view.root`.
    this._lightingRig = new Container3D({ label: 'lightingRig', parent: view.root });
    this._sceneRoot = new Container3D({ label: 'sceneRoot', parent: view.root });
    this._vesselSlot = new Container3D({
      label: 'vesselSlot',
      position: { x: 0, y: SCALE_DECK_Y, z: 0 },
      parent: this._sceneRoot,
    });
    this._effectsSlot = new Container3D({ label: 'effectsSlot', parent: this._sceneRoot });

    this._buildStudioLighting(this._lightingRig);
    this._diorama = new SunlitBarDiorama(this._sceneRoot, app.renderer);

    this._governor.attach(app.renderer, view, this._keyLight);

    this._effects = new BrewEffects(this._effectsSlot);
    this._beanjaminV2 = new BeanjaminV2Rig(this._sceneRoot, () => {
      this._options.onBeanjaminTap?.(this._state.beanjaminMood);
    });
    this._activateVessel(this._state.methodId);
    // BT-048 + BT-056 + Cold-Load Pop-In Guard:
    // Snap kettle & coaster synchronously BEFORE Frame 0 (with sculpted stand-in already seated on
    // the brass coaster if GLB is still streaming), AND give `kettle.glb` + `beanjamin_v2.glb` a
    // bounded 750ms head-start before painting Frame 0 so cold-profile loads render the real Meshy
    // kettle & Beanjamin on pixel 1 with ZERO empty coaster and ZERO 4000ms watchdog collision!
    this._syncKettleRestPose();
    const kettleReady = this._effects.loadKettleModel().then((loaded) => {
      if (loaded && !this._disposed) {
        if (this._state.phase !== 'bloom' && this._state.phase !== 'pour') {
          this._syncKettleRestPose();
        }
        this._app?.render();
      }
    });
    // BT-153: Prevent async `beanjaminReady` during pre-init wait from running before `_initialized`
    // with fallback 640x480 dimensions and locking a close desktop distance on 390x844 mobile!
    const beanjaminReady = this._beanjaminV2.loadModel().then((loaded) => {
      if (loaded && !this._disposed && this._initialized) {
        this._recomputeCameraTransition();
        this._app?.render();
      }
    });
    await Promise.race([
      Promise.all([kettleReady, beanjaminReady]),
      new Promise<void>((resolve) => {
        this._glbWaitTimer = setTimeout(() => {
          this._glbWaitTimer = null;
          resolve();
        }, 750);
      }),
    ]);
    if (this._glbWaitTimer !== null) {
      clearTimeout(this._glbWaitTimer);
      this._glbWaitTimer = null;
    }
    if (this._disposed) {
      return;
    }

    const cam = view.camera;
    cam.near = 0.12;
    cam.far = 42;

    // Pre-fit camera pose BEFORE constructing OrbitCamera so its constructor update() NEVER
    // clamps initial radius to minDistance inside the walnut tabletop.
    const initW = Math.max(64, Math.round(app.screen.width || host.clientWidth || 390));
    const initH = Math.max(64, Math.round(app.screen.height || host.clientHeight || 240));
    this._applySafeAreaTarget(initW, initH);
    this._computeFittedCameraGoal(initW, initH, this._cameraGoalPos, this._cameraGoalTarget);
    cam.position.copyFrom(this._cameraGoalPos);
    cam.lookAt(this._cameraGoalTarget);
    const initIsWelcome = this._displayMode === 'bar-welcome' || this._displayMode === 'mascot';
    const initDist = Math.max(1.4, this._cameraGoalPos.distanceTo(this._cameraGoalTarget));
    if (initIsWelcome) {
      this._welcomeFittedDist = initDist;
    }

    const orbit = new OrbitCamera({
      view,
      target: new Vector3(
        this._cameraGoalTarget.x,
        this._cameraGoalTarget.y,
        this._cameraGoalTarget.z,
      ),
      autoUpdate: false,
      enableDamping: !this._governor.reducedMotion,
      dampingFactor: 0.09,
      enablePan: false,
      enableZoom: false,
      minDistance: initIsWelcome ? this._welcomeFittedDist : 0.95,
      maxDistance: initIsWelcome ? this._welcomeFittedDist : 22.0,
      minPolarAngle: initIsWelcome ? 1.08 : 0.34,
      maxPolarAngle: initIsWelcome ? 1.38 : 1.44,
      minAzimuthAngle: initIsWelcome ? -0.36 : -0.78,
      maxAzimuthAngle: initIsWelcome ? 0.36 : 0.78,
      rotateSpeed: initIsWelcome ? 0.50 : 0.65,
      autoRotate: false,
      preventContextMenu: false,
      mouseButtons: {
        left: 'rotate',
        middle: 'none',
        right: 'none',
      },
      touches: {
        one: 'rotate',
        two: 'none',
      },
    });
    orbit.on('start', () => {
      this._userInteracting = true;
      this._cameraTransitioning = false;
      this._welcomeReturnTimer = 0;
      view.cursor = 'grabbing';
    });
    orbit.on('end', () => {
      this._userInteracting = false;
      view.cursor = 'grab';
      if (this._displayMode === 'bar-welcome' || this._displayMode === 'mascot') {
        this._welcomeReturnTimer = 1.2;
      }
    });
    view.cursor = 'grab';
    this._orbit = orbit;
    this._syncOrbitConstraintsForMode();

    this._pointerCancelHandler = (): void => {
      this._forceReleaseOrbitDrag();
    };
    app.canvas.addEventListener('pointercancel', this._pointerCancelHandler, false);
    app.canvas.addEventListener('lostpointercapture', this._pointerCancelHandler, false);

    // Subtle pointer gaze tracking for expressive 3D Beanjamin (`BT-125`)
    this._pointerMoveHandler = (ev: PointerEvent): void => {
      const rect = app.canvas.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      this._pointerNormX = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      this._pointerNormY = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
    };
    this._pointerLeaveHandler = (): void => {
      this._pointerNormX = 0;
      this._pointerNormY = 0;
    };
    app.canvas.addEventListener('pointermove', this._pointerMoveHandler, { passive: true });
    app.canvas.addEventListener('pointerleave', this._pointerLeaveHandler, { passive: true });

    this._bindHostResizeObserver(host);
    this._windowResizeHandler = (): void => {
      this.resizeToHost();
    };
    this._windowBlurHandler = (): void => {
      this._forceReleaseOrbitDrag();
    };
    this._visibilityHandler = (): void => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        this.resizeToHost();
      } else {
        this._forceReleaseOrbitDrag();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._windowResizeHandler);
      window.addEventListener('blur', this._windowBlurHandler);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._visibilityHandler);
    }

    this._tickHandler = (ticker: Ticker): void => {
      this._onTick(ticker);
    };
    app.ticker.add(this._tickHandler);

    this._initialized = true;

    // Measure exact live container, solve mathematical frustum-fit camera, & paint Frame 0
    // IMMEDIATELY with lightweight Hemisphere fill (< 40ms, zero blank cold-load flash — BT-086!),
    // then upgrade to our linear HDR `rg11b10ufloat` Studio Softbox IBL on the very next frame!
    this.resizeToHost(true);
    this._applyModeAndPose(true);
    orbit.saveState();
    if (!this._paused) {
      app.ticker.start();
      app.render();
    }

    if (this._governor.supportsFloatColorBuffer) {
      const upgradeIbl = (): void => {
        if (this._disposed || !this._view || this._view.destroyed || this._iblActive) return;
        const env = createSunlitCafeEnvironmentCube();
        if (env) {
          this._envCube = env;
          this._view.environment = env.cube;
          this._iblActive = true;
          this._app?.render();
        }
      };
      if (typeof requestAnimationFrame === 'function') {
        this._iblRafId = requestAnimationFrame(() => {
          this._iblRafId = null;
          upgradeIbl();
        });
      } else {
        upgradeIbl();
      }
    }

    this._schedulePostLayoutSync();
  }

  /**
   * Seamless Dual-Mode Stage Attachment (`'bar-welcome'` for Front Door, `'brew'` for Brew Studio).
   * Re-parents the single live WebGPU/WebGL2 `<canvas>` directly into `host` without
   * destroying the GPU context or reloading `kettle.glb`!
   */
  async attachToHost(
    host: HTMLElement,
    mode: 'bar-welcome' | 'brew',
    initialState?: Partial<Scene3DState>,
  ): Promise<void> {
    if (this._disposed) {
      throw new Error('BrewStage3D instance has already been disposed.');
    }

    this._displayMode = mode;
    this._cameraPreset = 'bar';
    if (mode === 'brew') {
      this._barIntentFocus = 'none';
    }

    if (!this._initialized) {
      await this.init(host, initialState);
      return;
    }

    this.reparent(host);

    if (initialState) {
      this.updateState(initialState);
    }

    this._applyModeAndPose(true);
    this._app?.render();
    this._schedulePostLayoutSync();
  }

  /**
   * Moves the single persistent WebGL2 `<canvas>` cleanly into `newHost` without creating
   * a second WebGL context (`BT-066`), rebinds the `ResizeObserver`, resumes the ticker,
   * and resizes immediately.
   */
  reparent(newHost: HTMLElement): void {
    if (this._disposed || !this._initialized || !this._app) {
      return;
    }
    if (newHost !== this._host || this._app.canvas.parentElement !== newHost) {
      this._host = newHost;
      this._ensureHostContainment(newHost);
      newHost.appendChild(this._app.canvas);
      this._pinCanvasCss();
      this._bindHostResizeObserver(newHost);
    }
    this.setPaused(false);
    // BT-153: Force immediate camera & renderer resync on every route reparent (even when
    // clientWidth/clientHeight match the previous route!) so close-up Brew distances never carry onto `#/`.
    this.resizeToHost(true);
    this._applyModeAndPose(true);
    this._schedulePostLayoutSync();
  }

  /**
   * Pauses or resumes the `app.ticker` cleanly when switching to non-3D SPA routes
   * (`#/gear`, `#/shop`, `#/cupping`, `#/dial-in`) while preserving the single persistent
   * WebGL2 context (`BT-066`).
   */
  setPaused(paused: boolean): void {
    this._paused = paused;
    if (this._disposed || !this._app) {
      return;
    }
    if (paused) {
      this._app.ticker.stop();
    } else {
      this._app.ticker.start();
      this._app.render();
    }
  }

  /** Measures live connected host bounds clamped to viewport width (`BT-153`). */
  private _measureHostSize(): { readonly width: number; readonly height: number } | null {
    if (!this._host || !this._host.isConnected) return null;
    const rect = this._host.getBoundingClientRect();
    const maxViewportW =
      typeof window !== 'undefined' && window.innerWidth > 0
        ? window.innerWidth
        : 4096;
    const rawW = this._host.clientWidth || rect.width;
    const rawH = this._host.clientHeight || rect.height;
    const width = Math.min(maxViewportW, Math.round(rawW));
    const height = Math.round(rawH);
    if (width < 24 || height < 24) {
      return null;
    }
    return { width, height };
  }

  /**
   * Deterministically measures `host`, clamps width `<= window.innerWidth`, resizes
   * Pixi's renderer buffer, re-pins 100% CSS containment (preventing Pixi `autoDensity`
   * pixel-width overflow!), re-solves frustum-fit camera distance, and renders immediately.
   */
  resizeToHost(forceSnap = false): void {
    if (
      this._disposed ||
      this._paused ||
      !this._app ||
      !this._view ||
      !this._host ||
      !this._host.isConnected
    ) {
      return;
    }

    const measured = this._measureHostSize();
    if (!measured) {
      return;
    }
    const { width, height } = measured;

    const screenMismatch =
      Math.round(this._app.screen.width) !== width ||
      Math.round(this._app.screen.height) !== height;
    const sizeChanged =
      width !== this._lastObservedWidth ||
      height !== this._lastObservedHeight ||
      screenMismatch;

    if (sizeChanged) {
      this._lastObservedWidth = width;
      this._lastObservedHeight = height;
      this._app.renderer.resize(width, height);
      // CRITICAL: Override Pixi `autoDensity` inline pixel width immediately so narrow
      // mobile flex/grid containers NEVER lock at stale desktop widths (e.g. 504px)!
      this._pinCanvasCss();
    }

    if (!this._pinnedViewportMode) {
      this._viewportMode = inferViewportMode(width, height);
      this._safeArea = { ...SUNLIT_SAFE_ZONES[this._viewportMode] };
    }

    this._applySafeAreaTarget(width, height);

    if ((sizeChanged || forceSnap) && !this._userInteracting) {
      this._currentViewOffset.x = this._targetViewOffset.x;
      this._currentViewOffset.y = this._targetViewOffset.y;
      this._view.camera.viewOffset.set(
        this._currentViewOffset.x,
        this._currentViewOffset.y,
      );
      this._computeFittedCameraGoal(width, height, this._cameraGoalPos, this._cameraGoalTarget);
      this._syncWelcomeDistanceLock();
      this._syncOrbitConstraintsForMode();
      this._view.camera.position.copyFrom(this._cameraGoalPos);
      this._view.camera.lookAt(this._cameraGoalTarget);
      if (this._orbit) {
        this._orbit.target.copyFrom(this._cameraGoalTarget);
        this._resetOrbitDeltas();
        this._orbit.update();
        this._orbit.saveState();
      }
      this._diorama?.orientBackdropToCamera(
        this._view.camera.position.x,
        this._view.camera.position.z,
      );
      this._cameraTransitioning = false;
    }

    this._app.render();
  }

  /**
   * Subtle Front Door hover/focus reactivity:
   * - `'home-brew'` (`Make Coffee`): smoothly shifts spotlight & subtle gaze toward the Meshy Kettle!
   * - `'coffee-shop'` (`At a Coffee Shop`): warms & leans focus toward the steaming Coral Café Cup!
   * - `'none'`: restores serene centered gallery balance.
   */
  setBarIntentFocus(intent: BarIntentFocus): void {
    const normalized = normalizeBarIntent(intent);
    if (this._barIntentFocus === normalized) return;
    this._barIntentFocus = normalized;
    if (this._displayMode === 'bar-welcome' && this._initialized) {
      this._recomputeCameraTransition();
    }
  }

  /** Smoothly transition between useful 3D camera views (`'bar' | 'pour' | 'scale' | 'beanjamin'`). */
  setCameraPreset(preset: CameraPreset): void {
    this._cameraPreset = preset === 'beanjamin' ? 'bar' : preset;
    this._recomputeCameraTransition();
  }

  /** Updates the live glowing OLED timer & gram readout on the 3D barista scale (`ContainerTexture`). */
  setScaleReadout(weightG: number, elapsedS: number): void {
    this._lastScaleWeightG = Math.max(0, weightG);
    this._diorama?.setScaleReadout(weightG, elapsedS, this._state.extractionEyPct);
  }

  /** Streams live xBloom NFC card / BLE (`FFE2`) / Bench Simulator telemetry onto the 3D xBloom Studio OLED & rotary dials. */
  setXBloomReadout(readout: Partial<XBloomReadoutTelemetry> | null): void {
    if (readout === null) {
      this._xbloomReadout = null;
      if (this._activeVessel?.methodId !== 'xbloom') {
        this._disposeXBloomVessel();
      }
      return;
    }
    this._xbloomReadout = this._xbloomReadout
      ? { ...this._xbloomReadout, ...readout }
      : { ...readout };
  }

  /**
   * Push fresh coffee brew / extraction telemetry into the 3D stage.
   * Swaps sculpted 3D vessels instantaneously when `methodId` changes.
   */
  updateState(
    partial: Partial<Scene3DState> & { readonly xbloomReadout?: XBloomReadoutTelemetry },
  ): void {
    const prevMethod = this._state.methodId;
    const { xbloomReadout, ...scenePartial } = partial;
    if (xbloomReadout !== undefined) {
      this.setXBloomReadout(xbloomReadout);
    }
    this._state = { ...this._state, ...scenePartial };
    this._governor.setReducedMotion(this._state.reducedMotion);
    if ('activeBagAccentHex' in scenePartial) {
      this._diorama?.setWelcomeCupAccentHex(this._state.activeBagAccentHex);
    }

    // BT-005: Force empty 0.0g idle carafe immediately regardless of upstream idle placeholder waterLevel01!
    if (this._state.phase === 'idle' || this._state.phase === 'prep') {
      this._smoothedWater01 = 0;
    }

    if (this._initialized && this._state.methodId !== prevMethod) {
      this._activateVessel(this._state.methodId);
    }

    // BT-048: Whenever entering non-pouring phases in brew mode, ensure kettle stays cleanly docked on coaster!
    if (
      this._initialized &&
      this._displayMode === 'brew' &&
      (this._state.phase === 'idle' || this._state.phase === 'prep')
    ) {
      this._syncKettleRestPose();
    }
  }

  /** Backward-compat no-op preserved while callers migrate off deleted Play-Doh terrain. */
  setExtractionHistory(_samples: readonly ExtractionPointSample[]): void {
    // 2D SVG SCA Control Chart lives in UI behind the Physics toggle.
  }

  /** Explicitly lock responsive layout framing and safe-zone focal center. */
  setViewportLayout(
    mode: ViewportMode,
    safeArea?: Partial<ViewportSafeArea>,
  ): void {
    this._pinnedViewportMode = mode;
    this._viewportMode = mode;
    const preset = SUNLIT_SAFE_ZONES[mode];
    this._safeArea = {
      focalX: safeArea?.focalX ?? preset.focalX,
      focalY: safeArea?.focalY ?? preset.focalY,
      fovDeg: safeArea?.fovDeg ?? preset.fovDeg,
      distance: safeArea?.distance ?? preset.distance,
    };
    this.resizeToHost();
  }

  /** Switch diorama mode cleanly (`'bar-welcome' | 'brew'`; maps legacy `'chart'` -> `'pour'`). */
  setDisplayMode(mode: StageDisplayMode): void {
    if (mode === 'chart') {
      const changed = this._displayMode !== 'brew';
      this._displayMode = 'brew';
      this._applyModeAndPose(changed);
      this.setCameraPreset('pour');
      return;
    }

    const normalizedMode: StageDisplayMode = mode === 'mascot' ? 'bar-welcome' : mode;
    const changed = this._displayMode !== normalizedMode;
    this._displayMode = normalizedMode;
    if (normalizedMode === 'brew' && this._cameraPreset === 'pour') {
      this._cameraPreset = 'bar';
    }
    if (changed) {
      // Instant snap across route/mode switches so `#/brew` Scale macro distance can NEVER carry onto `#/`.
      this._cameraPreset = 'bar';
      this._applyModeAndPose(true);
      this._schedulePostLayoutSync();
    } else if (this._cameraPreset !== 'bar') {
      this._cameraPreset = 'bar';
      this._applyModeAndPose(false);
    }
  }

  /** Smoothly reset camera pose back to the active diorama mode's fitted hero framing. */
  resetCamera(): void {
    this.setCameraPreset('bar');
    this._view?.camera.resetHistory();
  }

  /** Read-only performance, renderer backend, Kettle, & IBL telemetry for QA checks. */
  getDiagnostics(): BrewStageDiagnostics {
    return {
      initialized: this._initialized,
      disposed: this._disposed,
      backend: this._backend,
      viewportMode: this._viewportMode,
      displayMode: this._displayMode,
      cameraPreset: this._cameraPreset,
      barIntentFocus: this._barIntentFocus,
      canvasWidth: this._app?.screen.width ?? 0,
      canvasHeight: this._app?.screen.height ?? 0,
      quality: this._governor.getSnapshot(),
      activeMethodId: this._state.methodId,
      activePhase: this._state.phase,
      cameraFocal: {
        x: Math.round((this._currentViewOffset.x + 0.5) * 1000) / 1000,
        y: Math.round((this._currentViewOffset.y + 0.5) * 1000) / 1000,
      },
      beanjaminGlbLoaded: this._beanjaminV2?.isLoaded ?? false,
      beanjaminClip: this._beanjaminV2?.isLoaded ? 'idle_v2' : 'pending',
      kettleGlbLoaded: this._effects?.isKettleLoaded ?? false,
      iblActive: this._iblActive,
      cachedVesselCount: this._vesselCache.size,
    };
  }

  /** Complete GPU, texture, geometry, observer, listener, and DOM cleanup. */
  dispose(): void {
    if (this._disposed) {
      return;
    }
    this._disposed = true;
    this._initialized = false;

    this._hostResizeObserver?.disconnect();
    this._hostResizeObserver = null;

    if (typeof window !== 'undefined' && this._windowResizeHandler) {
      window.removeEventListener('resize', this._windowResizeHandler);
      this._windowResizeHandler = null;
    }
    if (typeof window !== 'undefined' && this._windowBlurHandler) {
      window.removeEventListener('blur', this._windowBlurHandler);
      this._windowBlurHandler = null;
    }
    if (typeof document !== 'undefined' && this._visibilityHandler) {
      document.removeEventListener('visibilitychange', this._visibilityHandler);
      this._visibilityHandler = null;
    }
    if (this._postLayoutRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._postLayoutRafId);
      this._postLayoutRafId = null;
    }
    if (this._iblRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._iblRafId);
      this._iblRafId = null;
    }
    if (this._glbWaitTimer !== null) {
      clearTimeout(this._glbWaitTimer);
      this._glbWaitTimer = null;
    }

    this._governor.dispose();

    if (this._app) {
      this._app.ticker.stop();
      if (this._tickHandler) {
        this._app.ticker.remove(this._tickHandler);
        this._tickHandler = null;
      }
      if (this._contextLostHandler) {
        this._app.canvas.removeEventListener('webglcontextlost', this._contextLostHandler, false);
        this._contextLostHandler = null;
      }
      if (this._contextRestoredHandler) {
        this._app.canvas.removeEventListener('webglcontextrestored', this._contextRestoredHandler, false);
        this._contextRestoredHandler = null;
      }
      if (this._pointerCancelHandler) {
        this._app.canvas.removeEventListener('pointercancel', this._pointerCancelHandler, false);
        this._app.canvas.removeEventListener('lostpointercapture', this._pointerCancelHandler, false);
        this._pointerCancelHandler = null;
      }
      if (this._pointerMoveHandler) {
        this._app.canvas.removeEventListener('pointermove', this._pointerMoveHandler);
        this._pointerMoveHandler = null;
      }
      if (this._pointerLeaveHandler) {
        this._app.canvas.removeEventListener('pointerleave', this._pointerLeaveHandler);
        this._pointerLeaveHandler = null;
      }
    }

    if (this._orbit) {
      this._orbit.destroy();
      this._orbit = null;
    }

    if (this._view && !this._view.destroyed) {
      this._view.destroy({ children: true });
      this._view = null;
    }

    this._ssao?.destroy();
    this._ssao = null;

    this._envCube?.dispose();
    this._envCube = null;
    this._iblActive = false;

    this._diorama?.dispose();
    this._diorama = null;

    this._effects?.dispose();
    this._effects = null;

    this._beanjaminV2?.dispose();
    this._beanjaminV2 = null;

    for (const rig of this._vesselCache.values()) {
      rig.dispose();
    }
    this._vesselCache.clear();
    this._activeVessel = null;

    if (this._app) {
      const canvas = this._app.canvas;
      const existingGl =
        (this._app.renderer as unknown as {
          gl?: WebGL2RenderingContext | WebGLRenderingContext;
        })?.gl ?? null;
      this._app.destroy(true);
      try {
        existingGl?.getExtension?.('WEBGL_lose_context')?.loseContext?.();
      } catch {
        // Ignore if context was already released by PixiJS destroy
      }
      if (canvas.parentElement === this._host) {
        canvas.remove();
      }
      this._app = null;
    }

    this._lightingRig = null;
    this._sceneRoot = null;
    this._vesselSlot = null;
    this._effectsSlot = null;
    this._keyLight = null;
    this._accentLight = null;
    this._host = null;
  }

  private _ensureHostContainment(host: HTMLElement): void {
    if (typeof window !== 'undefined' && window.getComputedStyle(host).position === 'static') {
      host.style.position = 'relative';
    }
    host.style.overflow = 'hidden';
  }

  /**
   * Pins canvas CSS cleanly inside `host` AFTER every Pixi `renderer.resize()` call
   * so Pixi `autoDensity` pixel widths can NEVER push a flex/grid container wider than viewport!
   */
  private _pinCanvasCss(): void {
    if (!this._app) return;
    const canvas = this._app.canvas;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.maxWidth = '100%';
    canvas.style.maxHeight = '100%';
  }

  private _schedulePostLayoutSync(): void {
    if (this._disposed || typeof requestAnimationFrame !== 'function') return;
    if (this._postLayoutRafId !== null && typeof cancelAnimationFrame !== 'function') {
      this._postLayoutRafId = null;
    }
    if (this._postLayoutRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._postLayoutRafId);
      this._postLayoutRafId = null;
    }
    const syncIfChanged = (): void => {
      if (this._disposed || this._paused) return;
      const measured = this._measureHostSize();
      if (!measured) return;
      const changed =
        measured.width !== this._lastObservedWidth ||
        measured.height !== this._lastObservedHeight ||
        (this._app
          ? Math.round(this._app.screen.width) !== measured.width ||
            Math.round(this._app.screen.height) !== measured.height
          : false);
      if (changed) {
        this.resizeToHost(true);
        this._applyModeAndPose(true);
      } else {
        this.resizeToHost(false);
      }
    };
    this._postLayoutRafId = requestAnimationFrame(() => {
      syncIfChanged();
      this._postLayoutRafId = requestAnimationFrame(() => {
        this._postLayoutRafId = null;
        syncIfChanged();
      });
    });
  }

  private _bindHostResizeObserver(host: HTMLElement): void {
    this._hostResizeObserver?.disconnect();
    this._hostResizeObserver = null;
    if (typeof ResizeObserver === 'undefined') return;

    this._hostResizeObserver = new ResizeObserver(() => {
      this.resizeToHost();
    });
    this._hostResizeObserver.observe(host);
  }

  private _recomputeCameraTransition(): void {
    if (!this._initialized) return;
    const measured = this._measureHostSize();
    const w = measured?.width || this._lastObservedWidth || 640;
    const h = measured?.height || this._lastObservedHeight || 480;
    this._applySafeAreaTarget(w, h);
    this._computeFittedCameraGoal(w, h, this._cameraGoalPos, this._cameraGoalTarget);
    this._syncWelcomeDistanceLock();
    this._syncOrbitConstraintsForMode();
    this._cameraTransitioning = true;
    this._userInteracting = false;
  }

  /** Computes mathematically fitted camera pose for current mode, preset, intent, and aspect! */
  private _computeFittedCameraGoal(
    width: number,
    height: number,
    outPos: Vector3,
    outTarget: Vector3,
  ): void {
    const vFov = this._view?.camera.fov ?? this._safeArea.fovDeg;

    if (this._displayMode === 'bar-welcome' || this._displayMode === 'mascot') {
      const intentShiftX =
        this._barIntentFocus === 'home-brew'
          ? 0.28
          : this._barIntentFocus === 'coffee-shop'
            ? -0.28
            : 0;
      const intentDirX =
        this._barIntentFocus === 'home-brew'
          ? 0.16
          : this._barIntentFocus === 'coffee-shop'
            ? -0.16
            : 0.04;
      const winAspect =
        typeof window !== 'undefined' && window.innerHeight > 0
          ? window.innerWidth / window.innerHeight
          : width / Math.max(1, height);
      const winH =
        typeof window !== 'undefined' && window.innerHeight > 0
          ? window.innerHeight
          : height;
      const isMobilePortrait = width <= 640 && winAspect < 1.05;
      const isSnugMobilePortrait = isMobilePortrait && height <= 325;
      const isMobileLandscape = winAspect >= 1.5 && winH <= 460;
      const isWideEditorial = !isMobilePortrait && !isMobileLandscape && (winAspect > 1.55 || width >= 980);
      const canvasAspect = width / Math.max(1, height);
      const tightZoom = isSnugMobilePortrait
        ? -0.02
        : isMobilePortrait
          ? -0.04
          : isMobileLandscape
            ? 0.045
            : canvasAspect < 1.35
              ? 0.09
              : this._barIntentFocus === 'none'
                ? 0.07
                : 0.05;

      fitBoundsToViewport(
        WELCOME_HERO_BOUNDS,
        {
          dirX: intentDirX,
          dirY: isSnugMobilePortrait
            ? 0.35
            : isMobilePortrait
              ? 0.37
              : isMobileLandscape
                ? 0.26
                : isWideEditorial
                  ? 0.24
                  : 0.28,
          dirZ: 1.0,
          margin: tightZoom,
          targetBiasX: intentShiftX,
          // Center cleanly inside snug `BT-108` (`248..325px`) mobile portrait stages with zero top/bottom clip!
          targetBiasY: isSnugMobilePortrait
            ? 0.04
            : isMobilePortrait
              ? -0.06
              : isMobileLandscape
                ? -0.02
                : isWideEditorial
                  ? -0.10
                  : -0.02,
        },
        width,
        height,
        vFov,
        outPos,
        outTarget,
      );
      return;
    }

    if (this._cameraPreset === 'pour') {
      const methodId = this._activeVessel?.methodId ?? this._state.methodId;
      const usesKettle = this._activeVessel?.usesGooseneckPour ?? true;
      const env = this._activeVessel?.pourEnvelope;
      const targetLocalY = this._activeVessel?.pourTargetLocal.y ?? 1.86;
      const rimWorldY = this._activeVesselBaseY + (env?.topRimY ?? 2.25);
      const targetWorldY = this._activeVesselBaseY + targetLocalY;

      let dynamicPourBounds: HeroAabb;
      let pourSpec: CameraDirectionSpec;

      if (usesKettle) {
        // Gooseneck pour-over & immersion brewers (V60, Kalita, Chemex, Switch, Clever, AeroPress, Press, Phin):
        // Guarantee full kettle walnut handle + raised plunger headroom (AeroPress 2.96 / Press 2.62)!
        const extraTopY =
          methodId === 'aeropress'
            ? Math.max(rimWorldY + 1.26, this._activeVesselBaseY + 3.12)
            : methodId === 'press'
              ? Math.max(rimWorldY + 1.26, this._activeVesselBaseY + 2.86)
              : rimWorldY + 1.26;
        const rightSpan = Math.max(1.94, (env?.rightExtentX ?? 1.07) + 0.90);
        dynamicPourBounds = {
          minX: -0.92,
          maxX: rightSpan,
          minY: Math.max(0.75, targetWorldY - 0.42),
          maxY: extraTopY,
          minZ: -0.84,
          maxZ: 0.84,
        };
        pourSpec = {
          dirX: 0.14,
          dirY: 1.18,
          dirZ: 0.74,
          margin: 0.08,
          targetBiasX: 0.04,
          targetBiasY: -0.02,
        };
      } else if (methodId === 'espresso') {
        // Eye-level barista shot-pull angle framing 58mm portafilter, twin streams, Coral cup & brew paddle (`S7-M4-3D-POLISH`)!
        dynamicPourBounds = {
          minX: -0.76,
          maxX: 1.48,
          minY: 0.08,
          maxY: 1.66,
          minZ: -0.45,
          maxZ: 0.88,
        };
        pourSpec = {
          dirX: 0.12,
          dirY: 0.34,
          dirZ: 1.0,
          margin: 0.08,
          targetBiasX: 0.20,
          targetBiasY: -0.02,
        };
      } else if (methodId === 'turkish') {
        // Full copper cezve mouth + rising golden foam + entire long angled walnut handle (`x = +1.44, y = 1.65`)!
        dynamicPourBounds = {
          minX: -0.86,
          maxX: 1.58,
          minY: 0.18,
          maxY: 1.78,
          minZ: -0.78,
          maxZ: 0.78,
        };
        pourSpec = {
          dirX: 0.10,
          dirY: 0.88,
          dirZ: 0.86,
          margin: 0.08,
          targetBiasX: 0.08,
          targetBiasY: -0.02,
        };
      } else if (methodId === 'moka') {
        // Upper octagonal Moka chamber + open hinged lid (`y = 2.52`) + curved Italian handle (`x = 1.22`)!
        dynamicPourBounds = {
          minX: -0.94,
          maxX: 1.38,
          minY: 0.88,
          maxY: 2.66,
          minZ: -0.82,
          maxZ: 0.82,
        };
        pourSpec = {
          dirX: 0.12,
          dirY: 0.72,
          dirZ: 0.96,
          margin: 0.08,
          targetBiasX: 0.04,
          targetBiasY: -0.02,
        };
      } else if (methodId === 'xbloom') {
        // Focused overhead Omni Dripper 2 + orbiting kinematic nozzle & 48mm grinder shoulder,
        // with extra compact-viewport top clearance so floating UI status pills never overlap the hopper!
        const compactXBloomPour = width <= 520 || height <= 360;
        dynamicPourBounds = XBLOOM_STUDIO_CAMERA_BOUNDS.pour;
        pourSpec = {
          dirX: 0.16,
          dirY: compactXBloomPour ? 0.52 : 0.56,
          dirZ: 1.0,
          margin: compactXBloomPour ? 0.16 : 0.08,
          targetBiasX: 0.03,
          targetBiasY: compactXBloomPour ? 0.12 : 0.02,
        };
      } else if (methodId === 'fellow_aiden') {
        const compactAidenPour = width <= 520 || height <= 360;
        dynamicPourBounds = FELLOW_AIDEN_CAMERA_BOUNDS.pour;
        pourSpec = {
          dirX: 0.12,
          dirY: 0.44,
          dirZ: 1.0,
          margin: compactAidenPour ? 0.14 : 0.08,
          targetBiasY: compactAidenPour ? 0.08 : 0.0,
        };
      } else if (methodId === 'flair_58') {
        const compactFlairPour = width <= 520 || height <= 360;
        dynamicPourBounds = FLAIR_58_CAMERA_BOUNDS.pour;
        pourSpec = {
          dirX: 0.18,
          dirY: 0.36,
          dirZ: 1.0,
          margin: compactFlairPour ? 0.14 : 0.08,
          targetBiasY: compactFlairPour ? 0.08 : 0.0,
        };
      } else if (methodId === 'siphon') {
        // Upper vacuum glass brewing globe + slurry + stainless collar (`y = 1.12..2.48`)!
        dynamicPourBounds = {
          minX: -0.96,
          maxX: 1.06,
          minY: 1.12,
          maxY: 2.48,
          minZ: -0.82,
          maxZ: 0.82,
        };
        pourSpec = {
          dirX: 0.14,
          dirY: 0.74,
          dirZ: 0.94,
          margin: 0.08,
          targetBiasY: -0.02,
        };
      } else {
        // Drip & Cold Brew upper brewing/filter chambers + full carafe handles (`rightExtentX <= 1.10`)!
        dynamicPourBounds = {
          minX: -0.96,
          maxX: Math.max(1.22, (env?.rightExtentX ?? 1.08) + 0.16),
          minY: Math.max(0.68, targetWorldY - 0.95),
          maxY: rimWorldY + 0.28,
          minZ: -0.82,
          maxZ: 0.82,
        };
        pourSpec = {
          dirX: 0.14,
          dirY: 0.78,
          dirZ: 0.92,
          margin: 0.08,
          targetBiasY: -0.02,
        };
      }

      fitBoundsToViewport(
        dynamicPourBounds,
        pourSpec,
        width,
        height,
        vFov,
        outPos,
        outTarget,
      );
      return;
    }

    if (this._cameraPreset === 'scale') {
      const methodId = this._activeVessel?.methodId ?? this._state.methodId;
      const platform = resolveBrewPlatformMode(methodId);
      const isScalePlatform = platform === 'scale';

      let macroBounds: HeroAabb = isScalePlatform
        ? BREW_SCALE_BOUNDS
        : BREW_EXTRACTION_MACRO_BOUNDS;
      let macroDirX = isScalePlatform ? 0.0 : 0.08;
      let macroDirY = isScalePlatform ? 0.28 : 0.30;

      if (!isScalePlatform) {
        if (methodId === 'espresso') {
          // Close-up Coral-Tangerine demitasse + swirling tiger-stripe crema & twin streams!
          macroBounds = {
            minX: -0.78,
            maxX: 0.88,
            minY: 0.04,
            maxY: 1.10,
            minZ: -0.25,
            maxZ: 0.88,
          };
          macroDirX = 0.06;
          macroDirY = 0.30;
        } else if (methodId === 'xbloom') {
          // BT-142: Tight perpendicular front-console macro framing 3 knurled dials + enlarged 512x160 OLED + lower server meniscus!
          macroBounds = XBLOOM_STUDIO_CAMERA_BOUNDS.scale;
          macroDirX = 0.03;
          macroDirY = 0.42;
        } else if (methodId === 'fellow_aiden') {
          // Front circular 256x256 TFT push-dial + matte-black thermal carafe bay macro
          macroBounds = FELLOW_AIDEN_CAMERA_BOUNDS.scale;
          macroDirX = 0.05;
          macroDirY = 0.24;
        } else if (methodId === 'flair_58') {
          // Naked bottomless 58mm walnut portafilter + single tiger-stripe espresso stream + swirling crema demitasse
          macroBounds = FLAIR_58_CAMERA_BOUNDS.scale;
          macroDirX = 0.12;
          macroDirY = 0.28;
        } else if (methodId === 'siphon') {
          // Full lower vacuum bulb + glowing halogen burner (`y = 0..1.38`)!
          macroBounds = {
            minX: -0.92,
            maxX: 0.96,
            minY: -0.02,
            maxY: 1.38,
            minZ: -0.68,
            maxZ: 0.76,
          };
        } else if (methodId === 'moka') {
          // Cast-iron & brass stovetop trivet + Moka boiler + angled brass safety valve!
          macroBounds = {
            minX: -1.04,
            maxX: 1.24,
            minY: -0.02,
            maxY: 1.36,
            minZ: -0.82,
            maxZ: 0.92,
          };
        } else if (methodId === 'turkish') {
          // Stovetop trivet + hammered copper cezve waist + full angled walnut handle!
          macroBounds = {
            minX: -0.98,
            maxX: 1.56,
            minY: -0.02,
            maxY: 1.72,
            minZ: -0.78,
            maxZ: 0.86,
          };
        } else {
          // Drip & Cold Brew lower glass immersion/drip carafes + handles!
          macroBounds = {
            minX: -0.92,
            maxX: 1.20,
            minY: -0.02,
            maxY: 1.36,
            minZ: -0.72,
            maxZ: 0.82,
          };
        }
      }

      const compactScaleViewport = width <= 520 || height <= 320;
      const isXBloomScale = methodId === 'xbloom';
      const isOledScaleMacro = isScalePlatform || isXBloomScale;
      fitBoundsToViewport(
        macroBounds,
        {
          dirX: macroDirX,
          dirY: isOledScaleMacro ? 0.42 : macroDirY,
          dirZ: 1.0,
          margin: isOledScaleMacro
            ? compactScaleViewport
              ? 0.05
              : 0.06
            : 0.08,
          // Keep the arm's-length 3D OLED LCD / xBloom front console dead-center & >= 24px tall (`BT-142` / `BT-157`)!
          targetBiasX: isXBloomScale ? 0.02 : 0,
          targetBiasY: isXBloomScale
            ? 0.02
            : isScalePlatform
              ? compactScaleViewport
                ? 0.05
                : 0.01
              : -0.03,
          minDist: isOledScaleMacro ? 1.05 : undefined,
        },
        width,
        height,
        vFov,
        outPos,
        outTarget,
      );
      return;
    }

    // Default Brew Studio `'bar'` hero framing (`BT-080` / `BT-146` Elevated Gooseneck Pour Headroom):
    const isPortraitMobileBrew = width <= 520;
    const compactMobileBrew = width <= 460 && height <= 360;
    const usesKettle = this._activeVessel?.usesGooseneckPour ?? true;
    const env = this._activeVessel?.pourEnvelope;
    const activeId = this._activeVessel?.methodId;
    const isTallSolo =
      activeId === 'xbloom' || activeId === 'fellow_aiden' || activeId === 'flair_58';
    const soloTopY = Math.max(
      BREW_SOLO_BOUNDS.maxY,
      activeId === 'flair_58' ? 2.86 : this._activeVesselBaseY + (env?.topRimY ?? 2.2) + 0.36,
    );
    const soloRightX =
      activeId === 'xbloom' || activeId === 'fellow_aiden' || activeId === 'flair_58'
        ? 1.24
        : Math.max(
            BREW_SOLO_BOUNDS.maxX,
            (env?.rightExtentX ?? 1.1) + 0.24,
          );
    // Exact upper AABB of the elevated pouring gooseneck kettle (lid knob + tilted walnut handle + lift arch):
    // `computeKettlePourPivot` lifts pivot to `max(pourTargetY + 0.72, topRimWorldY + 0.725)`,
    // and the tilted lid knob/handle reaches `+0.84` above pivot during active BLOOM / POUR (`BT-146`).
    const pourTargetWorldY =
      this._activeVesselBaseY + (this._activeVessel?.pourTargetLocal.y ?? env?.topRimY ?? 1.8);
    const topRimWorldY = this._activeVesselBaseY + (env?.topRimY ?? 2.0);
    const kettlePourPivotY = Math.max(pourTargetWorldY + 0.72, topRimWorldY + 0.725);
    const kettlePourTopY = kettlePourPivotY + 0.84;

    const baseMaxY =
      usesKettle && env
        ? Math.max(3.74, kettlePourTopY + 0.16)
        : usesKettle
          ? BREW_BAR_BOUNDS.maxY + 0.64
          : soloTopY;
    const minY = -0.10;
    // Portrait phones (`390x844`, `360x780`) display the status pill + drag hint along the top ~23%
    // of the stage canvas — reserve dedicated vertical headroom above the pouring kettle lid knob!
    const mobileHeadroomY = isPortraitMobileBrew
      ? usesKettle
        ? 0.92
        : isTallSolo
          ? 0.56
          : 0.22
      : compactMobileBrew
        ? 0.24
        : 0;

    const hasBeanjamin = this._beanjaminV2?.isLoaded ?? false;
    const leftBoundX = hasBeanjamin
      ? isPortraitMobileBrew
        ? -1.78
        : -2.06
      : -1.36;

    const fittedBounds: HeroAabb = usesKettle
      ? {
          minX: leftBoundX,
          maxX: env
            ? Math.max(2.86, computeKettleBrewRestX(env.rightExtentX) + 0.88)
            : BREW_BAR_BOUNDS.maxX,
          minY,
          maxY: baseMaxY + mobileHeadroomY,
          minZ: -1.14,
          maxZ: 1.20,
        }
      : {
          ...BREW_SOLO_BOUNDS,
          minX: hasBeanjamin ? (isPortraitMobileBrew ? -1.68 : -1.96) : -1.38,
          maxX: soloRightX,
          minY,
          maxY: soloTopY + mobileHeadroomY,
        };

    fitBoundsToViewport(
      fittedBounds,
      {
        dirX: usesKettle ? 0.10 : 0.20,
        dirY: 0.32,
        dirZ: 1.0,
        margin: isPortraitMobileBrew ? (usesKettle ? 0.07 : isTallSolo ? 0.08 : 0.05) : 0.09,
        targetBiasX: usesKettle ? (isPortraitMobileBrew ? 0.06 : 0.04) : 0.0,
        targetBiasY: isPortraitMobileBrew
          ? usesKettle
            ? 0.16
            : isTallSolo
              ? 0.06
              : -0.04
          : -0.04,
      },
      width,
      height,
      vFov,
      outPos,
      outTarget,
    );
  }

  /** Zeroes residual OrbitCamera damping deltas, pan offset, and zoom scale cleanly. */
  private _resetOrbitDeltas(): void {
    if (!this._orbit) return;
    const raw = this._orbit as unknown as {
      _sphericalDelta?: { set(r: number, phi: number, theta: number): void };
      _panOffset?: { set(x: number, y: number, z: number): void };
      _scale?: number;
    };
    raw._sphericalDelta?.set(0, 0, 0);
    raw._panOffset?.set(0, 0, 0);
    if (typeof raw._scale === 'number') {
      raw._scale = 1;
    }
  }

  /**
   * Locks Front Door (`#/`) orbit radius strictly to its mathematically fitted showcase distance
   * so no drag, resize, or route switch can ever zoom into the walnut tabletop or clip heroes.
   */
  private _syncWelcomeDistanceLock(): void {
    const isWelcome = this._displayMode === 'bar-welcome' || this._displayMode === 'mascot';
    if (!this._orbit) return;
    if (isWelcome) {
      const goalDist = Math.max(
        1.4,
        this._cameraGoalPos.distanceTo(this._cameraGoalTarget),
      );
      this._welcomeFittedDist = goalDist;
      this._orbit.minDistance = goalDist;
      this._orbit.maxDistance = goalDist;
    } else {
      this._orbit.minDistance = 0.95;
      this._orbit.maxDistance = 22.0;
    }
  }

  /**
   * Immediately clears any stuck `OrbitCamera` pointer drag state on `pointercancel`,
   * `lostpointercapture`, `window.blur`, or tab hide so `#/` & `#/brew` never lock up (`BT-092`).
   */
  private _forceReleaseOrbitDrag(): void {
    const wasInteracting = this._userInteracting;
    this._userInteracting = false;
    if (this._view && !this._view.destroyed) {
      this._view.cursor = 'grab';
    }
    if (this._orbit) {
      const raw = this._orbit as unknown as {
        _pointers?: number[];
        _pointerPositions?: Map<number, unknown>;
        _gesture?: string;
      };
      if (Array.isArray(raw._pointers)) raw._pointers.length = 0;
      if (raw._pointerPositions instanceof Map) raw._pointerPositions.clear();
      if (typeof raw._gesture === 'string') raw._gesture = 'none';
      this._resetOrbitDeltas();
    }
    if (
      wasInteracting &&
      (this._displayMode === 'bar-welcome' || this._displayMode === 'mascot')
    ) {
      this._welcomeReturnTimer = 0.8;
    }
  }

  /**
   * Enforces tight, unbreakable showcase orbit constraints on Front Door (`#/`) vs.
   * wider inspection bounds on Brew Studio (`#/brew`) (`BT-092`).
   */
  private _syncOrbitConstraintsForMode(): void {
    const isWelcome = this._displayMode === 'bar-welcome' || this._displayMode === 'mascot';
    if (this._app) {
      this._app.canvas.style.touchAction = isWelcome ? 'pan-y' : 'none';
    }
    if (!this._orbit) return;
    if (isWelcome) {
      this._orbit.minAzimuthAngle = -0.36;
      this._orbit.maxAzimuthAngle = 0.36;
      this._orbit.minPolarAngle = 1.08;
      this._orbit.maxPolarAngle = 1.38;
      this._orbit.minDistance = this._welcomeFittedDist;
      this._orbit.maxDistance = this._welcomeFittedDist;
      this._orbit.enableZoom = false;
      this._orbit.enablePan = false;
      this._orbit.rotateSpeed = 0.50;
    } else {
      this._orbit.minAzimuthAngle = -0.78;
      this._orbit.maxAzimuthAngle = 0.78;
      this._orbit.minPolarAngle = 0.34;
      this._orbit.maxPolarAngle = 1.44;
      this._orbit.minDistance = 0.95;
      this._orbit.maxDistance = 22.0;
      this._orbit.enableZoom = Boolean(this._options.allowWheelZoom);
      this._orbit.enablePan = false;
      this._orbit.rotateSpeed = 0.65;
    }
  }

  /** Syncs diorama props, vessel visibility, orbit bounds, and fitted camera pose cleanly. */
  private _applyModeAndPose(snapCamera: boolean): void {
    const isWelcome = this._displayMode === 'bar-welcome' || this._displayMode === 'mascot';
    const isBrew = !isWelcome;

    this._welcomeReturnTimer = 0;
    this._forceReleaseOrbitDrag();

    this._diorama?.setMode(isWelcome ? 'bar-welcome' : 'brew');
    this._diorama?.setHideBackdropProps(
      isBrew && (this._cameraPreset === 'pour' || this._cameraPreset === 'scale'),
    );
    if (this._vesselSlot) {
      this._vesselSlot.visible = isBrew;
    }

    // BT-048: Snap kettle cleanly to Front Door dock OR Brew Studio coaster immediately on every mode sync!
    if (isWelcome || (this._state.phase !== 'bloom' && this._state.phase !== 'pour')) {
      this._syncKettleRestPose();
    }

    // BT-153: Always measure live connected host bounds & sync renderer/FOV/viewOffset BEFORE
    // solving fitted camera distance so cold-open & `#/brew -> #/` never inherit stale bounds!
    const measured = this._measureHostSize();
    if (measured && this._app) {
      const needsResize =
        measured.width !== this._lastObservedWidth ||
        measured.height !== this._lastObservedHeight ||
        Math.round(this._app.screen.width) !== measured.width ||
        Math.round(this._app.screen.height) !== measured.height;
      if (needsResize) {
        this._lastObservedWidth = measured.width;
        this._lastObservedHeight = measured.height;
        this._app.renderer.resize(measured.width, measured.height);
        this._pinCanvasCss();
      }
    }

    const w = measured?.width || this._lastObservedWidth || 640;
    const h = measured?.height || this._lastObservedHeight || 480;
    if (!this._pinnedViewportMode) {
      this._viewportMode = inferViewportMode(w, h);
      this._safeArea = { ...SUNLIT_SAFE_ZONES[this._viewportMode] };
    }
    this._applySafeAreaTarget(w, h);
    this._computeFittedCameraGoal(w, h, this._cameraGoalPos, this._cameraGoalTarget);
    this._syncWelcomeDistanceLock();
    this._syncOrbitConstraintsForMode();

    if (snapCamera && this._view) {
      this._currentViewOffset.x = this._targetViewOffset.x;
      this._currentViewOffset.y = this._targetViewOffset.y;
      this._view.camera.viewOffset.set(
        this._currentViewOffset.x,
        this._currentViewOffset.y,
      );
      this._view.camera.position.copyFrom(this._cameraGoalPos);
      this._view.camera.lookAt(this._cameraGoalTarget);
      if (this._orbit) {
        this._orbit.target.copyFrom(this._cameraGoalTarget);
        this._resetOrbitDeltas();
        this._orbit.update();
        this._orbit.saveState();
      }
      this._diorama?.orientBackdropToCamera(
        this._view.camera.position.x,
        this._view.camera.position.z,
      );
      this._cameraTransitioning = false;
    } else {
      this._cameraTransitioning = true;
    }
  }

  /** Immediately disposes a cached vessel rig and releases all GPU geometries, materials & Canvas2D textures. */
  private _disposeCachedVessel(methodId: BrewMethodId): void {
    const rig = this._vesselCache.get(methodId);
    if (!rig) return;
    if (this._activeVessel === rig) {
      this._activeVessel = null;
    }
    this._vesselCache.delete(methodId);
    // Detach Container3D subtree BEFORE freeing Geometry3D buffers so ShadowRenderPassGl
    // can never visit a detached/zombie Mesh3D after live 25-brewer LRU eviction!
    rig.root.visible = false;
    rig.root.removeFromParent();
    rig.dispose();
    if (!rig.root.destroyed) {
      rig.root.destroy({ children: true });
    }
  }

  /** Convenience helper disposing xBloom Studio's dynamic 512x160 Canvas2D OLED rig cleanly. */
  private _disposeXBloomVessel(): void {
    this._disposeCachedVessel('xbloom');
  }

  private _activateVessel(methodId: BrewMethodId): void {
    if (!this._vesselSlot) return;
    const resolvedMethodId = resolveQaPreviewMethodOverride(methodId);

    if (this._activeVessel && this._activeVessel.methodId === resolvedMethodId) {
      this._activeVessel.root.visible = true;
      return;
    }

    if (this._activeVessel) {
      const prevId = this._activeVessel.methodId;
      if (DYNAMIC_DISPLAY_VESSELS.has(prevId) && resolvedMethodId !== prevId) {
        this._disposeCachedVessel(prevId);
      } else {
        this._activeVessel.root.visible = false;
      }
    }

    let rig = this._vesselCache.get(resolvedMethodId);
    if (rig) {
      // Refresh LRU position by re-inserting at end of Map
      this._vesselCache.delete(resolvedMethodId);
      this._vesselCache.set(resolvedMethodId, rig);
    } else {
      rig = createVesselRig(resolvedMethodId);
      this._vesselSlot.addChild(rig.root);
      this._vesselCache.set(resolvedMethodId, rig);
    }

    // Bounded LRU eviction (`MAX_CACHED_VESSELS = 4`) keeps VRAM flat across all 25 brewers!
    if (this._vesselCache.size > MAX_CACHED_VESSELS) {
      for (const cachedId of this._vesselCache.keys()) {
        if (cachedId !== resolvedMethodId) {
          this._disposeCachedVessel(cachedId);
          if (this._vesselCache.size <= MAX_CACHED_VESSELS) break;
        }
      }
    }

    rig.root.visible = true;
    this._activeVessel = rig;
    const platform = resolveBrewPlatformMode(resolvedMethodId);
    this._activeVesselBaseY = platform === 'none' ? COUNTER_TOP_Y : SCALE_DECK_Y;
    this._vesselSlot.position.y = this._activeVesselBaseY;
    this._diorama?.setBrewPlinthUsesKettle(rig.usesGooseneckPour);
    this._diorama?.setBrewPlatformMode(platform);
    if (this._displayMode === 'brew' && this._state.phase !== 'bloom' && this._state.phase !== 'pour') {
      this._syncKettleRestPose();
    }

    if (this._initialized && this._displayMode === 'brew') {
      this._recomputeCameraTransition();
    }
  }

  /** Synchronously docks the Meshy kettle onto its exact active-mode resting coaster (`BT-048`). */
  private _syncKettleRestPose(): void {
    if (!this._effects) return;
    const isBrew = this._displayMode === 'brew';
    const usesKettle = this._activeVessel?.usesGooseneckPour ?? true;
    const rightExtentX = this._activeVessel?.pourEnvelope.rightExtentX ?? 1.07;
    this._effects.snapToRestPose(isBrew, usesKettle, rightExtentX);
  }

  /**
   * Initializes PixiJS v8 with rock-solid **WebGL2 first** (`BT-056`) so consecutive mobile
   * hard reloads NEVER hit `pixi.js@8.24.0`'s leaking `isWebGPUSupported()` Dawn `GPUDevice`
   * path or Chromium's shared GPU process crash breaker (`kMaxGpuProcessCrashes = 3`).
   *
   * WebGPU remains cleanly available via explicit opt-in (`options.preferWebGPU` or `?gpu=webgpu`)
   * using a zero-leak manual `requestAdapter` + `requestDevice` probe (destroying any late device).
   */
  private async _createApplicationWithFallback(
    host: HTMLElement,
  ): Promise<Application> {
    const baseResolution = Math.min(
      typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
      2,
    );

    const rect = host.getBoundingClientRect();
    const maxW =
      typeof window !== 'undefined' && window.innerWidth > 0
        ? window.innerWidth
        : 4096;
    const initW = Math.min(maxW, Math.max(64, Math.round(host.clientWidth || rect.width) || 390));
    const initH = Math.max(64, Math.round(host.clientHeight || rect.height) || 240);

    const commonInit = {
      width: initW,
      height: initH,
      antialias: true,
      resolution: baseResolution,
      autoDensity: true,
      backgroundColor: SUNLIT_PALETTE.studioCanvas,
      powerPreference: 'high-performance' as const,
      failIfMajorPerformanceCaveat: false,
    };

    const optInWebGPU =
      Boolean(this._options.preferWebGPU) ||
      (typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('gpu') === 'webgpu');

    if (optInWebGPU && typeof navigator !== 'undefined' && 'gpu' in navigator) {
      let aborted = false;
      let timeoutId: ReturnType<typeof setTimeout> | null = null;
      let probeDevice: GPUDevice | null = null;
      try {
        const gpuApi = (navigator as Navigator & { gpu?: GPU }).gpu;
        if (gpuApi) {
          const pair = await Promise.race([
            (async () => {
              const adapter = await gpuApi.requestAdapter({
                powerPreference: 'high-performance',
              });
              if (!adapter || aborted || this._disposed) return null;
              const device = await adapter.requestDevice();
              if (aborted || this._disposed) {
                try {
                  device.destroy();
                } catch {
                  // Ignore late teardown errors
                }
                return null;
              }
              probeDevice = device;
              return { adapter, device };
            })(),
            new Promise<null>((resolve) => {
              timeoutId = setTimeout(() => {
                aborted = true;
                resolve(null);
              }, 900);
            }),
          ]);
          if (timeoutId !== null) clearTimeout(timeoutId);
          if (pair && !this._disposed) {
            const webgpuApp = new Application();
            await webgpuApp.init({
              ...commonInit,
              preference: 'webgpu',
              gpu: pair,
            });
            return webgpuApp;
          }
        }
      } catch {
        if (timeoutId !== null) clearTimeout(timeoutId);
        if (probeDevice) {
          try {
            (probeDevice as GPUDevice).destroy();
          } catch {
            // Ignore partial WebGPU teardown before WebGL2 fallback
          }
        }
      }
    }

    const webglApp = new Application();
    await webglApp.init({
      ...commonInit,
      preference: 'webgl',
      preferWebGLVersion: 2,
    });
    return webglApp;
  }

  /**
   * 3-Point Fellow/Apple Product-Studio Lighting Rig (`BT-080`):
   * - Crisp morning studio key (`#FFF8EC`) sculpting travertine, glass ribs & ceramic glazes
   * - Warm golden rim kicker (`#FFDFAD`) carving bright silhouette edges on glass, brass & kettle
   * - Subtle cool-neutral opposite skylight fill (`#EFF3F6`) modeling form without washing out AO
   * - Gentle front-right studio glint accent tracking Front Door intent & active pour!
   */
  private _buildStudioLighting(rig: Container3D): void {
    const key = new DirectionalLight({
      color: 0xfff7ea,
      intensity: 2.40,
      castShadow: this._governor.getSnapshot().shadowsEnabled,
      position: { x: 4.8, y: 6.4, z: 4.2 },
      shadow: {
        bias: 0.0008,
        normalBias: 0.015,
        bounds: Box.fromCenterSize({ x: 0.18, y: 1.15, z: 0 }, { x: 6.0, y: 4.2, z: 3.4 }),
      },
      parent: rig,
    });
    key.lookAt({ x: 0, y: 0.72, z: 0 });
    this._keyLight = key;

    const rim = new DirectionalLight({
      color: 0xffe4bc,
      intensity: 1.15,
      castShadow: false,
      position: { x: -4.0, y: 4.8, z: -2.6 },
      parent: rig,
    });
    rim.lookAt({ x: 0.22, y: 0.85, z: 0 });

    const fill = new DirectionalLight({
      color: 0xf6f2ea,
      intensity: 0.72,
      castShadow: false,
      position: { x: -4.4, y: 2.9, z: 3.4 },
      parent: rig,
    });
    fill.lookAt({ x: 0.1, y: 0.65, z: 0 });

    const accent = new PointLight({
      color: SUNLIT_PALETTE.pendantAccent,
      intensity: 0.85,
      range: 9.5,
      position: { x: 0.6, y: 2.95, z: 2.55 },
      parent: rig,
    });
    this._accentLight = accent;
  }

  private _applySafeAreaTarget(width: number, height: number): void {
    if (!this._view || this._view.destroyed) return;
    const aspect = width / Math.max(1, height);

    if (this._displayMode === 'bar-welcome' || this._displayMode === 'mascot') {
      const winAspect =
        typeof window !== 'undefined' && window.innerHeight > 0
          ? window.innerWidth / window.innerHeight
          : aspect;
      const winH =
        typeof window !== 'undefined' && window.innerHeight > 0
          ? window.innerHeight
          : height;
      const isMobilePortrait = width <= 640 && winAspect < 1.05;
      const isMobileLandscape = winAspect >= 1.5 && winH <= 460;
      const isWideEditorial = !isMobilePortrait && !isMobileLandscape && (winAspect > 1.55 || width >= 980);
      this._view.camera.fov = isMobilePortrait ? 33 : aspect < 0.9 ? 31 : 30;
      this._targetViewOffset.x = 0;
      // Center dead-clean inside snug `BT-108` (`height <= 325px`) mobile portrait hosts so the bud vase sprig
      // and walnut brass rim stay 100% unclipped across all 5-direction drags, while keeping taller fallback hosts balanced!
      this._targetViewOffset.y = isMobilePortrait
        ? height <= 325
          ? -0.025
          : height >= 360
            ? -0.145
            : -0.09
        : isMobileLandscape
          ? 0
          : isWideEditorial
            ? -0.05
            : 0;
    } else {
      this._view.camera.fov = this._safeArea.fovDeg;
      this._targetViewOffset.x = this._safeArea.focalX - 0.5;
      this._targetViewOffset.y = this._safeArea.focalY - 0.5;
    }
  }

  /** Single deterministic frame loop driven by `app.ticker` (zero per-frame allocations). */
  private _onTick(ticker: Ticker): void {
    if (this._disposed || !this._view) return;

    // BT-153: Per-frame zero-allocation container-dimension self-check catches cold CSS layout
    // settling or synchronous route swaps even when zero `window.resize` event ever fires!
    if (!this._userInteracting && this._host && this._host.isConnected && this._app) {
      const maxVw =
        typeof window !== 'undefined' && window.innerWidth > 0 ? window.innerWidth : 4096;
      const cw = Math.min(maxVw, Math.round(this._host.clientWidth));
      const ch = Math.round(this._host.clientHeight);
      if (
        cw >= 24 &&
        ch >= 24 &&
        (cw !== this._lastObservedWidth ||
          ch !== this._lastObservedHeight ||
          Math.round(this._app.screen.width) !== cw ||
          Math.round(this._app.screen.height) !== ch)
      ) {
        this.resizeToHost(true);
      }
    }

    const dtSec = Math.min(0.05, Math.max(0.001, ticker.deltaMS / 1000));
    this._timeSec += dtSec;

    // 1. Sample frame pacing & auto-scale GPU quality tier smoothly.
    this._governor.sample(ticker.deltaMS);
    const reduced = this._governor.reducedMotion;
    if (this._orbit) {
      this._orbit.enableDamping = !reduced;
    }
    if (this._ssao) {
      this._ssao.enabled = this._governor.tier === 'ultra';
    }

    // 2. Smoothly damp camera `viewOffset`.
    const smoothK = reduced ? 1 : 1 - Math.exp(-8 * dtSec);
    this._currentViewOffset.x +=
      (this._targetViewOffset.x - this._currentViewOffset.x) * smoothK;
    this._currentViewOffset.y +=
      (this._targetViewOffset.y - this._currentViewOffset.y) * smoothK;
    this._view.camera.viewOffset.set(
      this._currentViewOffset.x,
      this._currentViewOffset.y,
    );

    // 3. Gently spring Front Door (`#/`) back to its showcase pose 1.2s after drag release (`BT-092`).
    if (
      this._welcomeReturnTimer > 0 &&
      !this._userInteracting &&
      (this._displayMode === 'bar-welcome' || this._displayMode === 'mascot')
    ) {
      this._welcomeReturnTimer -= dtSec;
      if (this._welcomeReturnTimer <= 0) {
        this._welcomeReturnTimer = 0;
        this._recomputeCameraTransition();
      }
    }

    // 3b. Smooth damped camera preset / intent-focus transitions.
    if (this._cameraTransitioning && !this._userInteracting && this._orbit) {
      const camK = reduced ? 1 : 1 - Math.exp(-6.0 * dtSec);
      const camPos = this._view.camera.position;
      camPos.set(
        camPos.x + (this._cameraGoalPos.x - camPos.x) * camK,
        camPos.y + (this._cameraGoalPos.y - camPos.y) * camK,
        camPos.z + (this._cameraGoalPos.z - camPos.z) * camK,
      );
      const tgt = this._orbit.target;
      tgt.set(
        tgt.x + (this._cameraGoalTarget.x - tgt.x) * camK,
        tgt.y + (this._cameraGoalTarget.y - tgt.y) * camK,
        tgt.z + (this._cameraGoalTarget.z - tgt.z) * camK,
      );
      const distSq =
        (camPos.x - this._cameraGoalPos.x) ** 2 +
        (camPos.y - this._cameraGoalPos.y) ** 2 +
        (camPos.z - this._cameraGoalPos.z) ** 2;
      if (distSq < 0.0004 || reduced) {
        camPos.copyFrom(this._cameraGoalPos);
        tgt.copyFrom(this._cameraGoalTarget);
        this._cameraTransitioning = false;
      }
    }

    // 4. Step deterministic OrbitCamera (`autoUpdate: false`), pin Front Door target/distance,
    //    self-heal any non-finite vector, and keep studio backdrop camera-facing!
    const isWelcomeTick = this._displayMode === 'bar-welcome' || this._displayMode === 'mascot';
    if (isWelcomeTick && this._orbit && !this._cameraTransitioning) {
      this._orbit.target.copyFrom(this._cameraGoalTarget);
      this._orbit.minDistance = this._welcomeFittedDist;
      this._orbit.maxDistance = this._welcomeFittedDist;
    }
    this._orbit?.update(ticker);
    const liveCamPos = this._view.camera.position;
    if (
      !Number.isFinite(liveCamPos.x) ||
      !Number.isFinite(liveCamPos.y) ||
      !Number.isFinite(liveCamPos.z)
    ) {
      liveCamPos.copyFrom(this._cameraGoalPos);
      this._view.camera.lookAt(this._cameraGoalTarget);
      if (this._orbit) {
        this._orbit.target.copyFrom(this._cameraGoalTarget);
        this._resetOrbitDeltas();
        this._orbit.update();
      }
    }
    this._diorama?.orientBackdropToCamera(
      this._view.camera.position.x,
      this._view.camera.position.z,
    );
    const frameQaPreview = resolveQaPreviewOverrides();
    this._diorama?.setWelcomeCupAccentHex(
      frameQaPreview?.accentHex ?? this._state.activeBagAccentHex,
    );
    this._diorama?.updateCupGlazeHarmony(dtSec, reduced);

    // 5. Smoothly interpolate coffee physics variables (BT-005: strict 0.0 empty carafe during idle/prep!).
    const physicsK = reduced ? 1 : 1 - Math.exp(-5 * dtSec);
    const targetWater01 =
      this._state.phase === 'idle' || this._state.phase === 'prep'
        ? 0
        : this._state.waterLevel01;
    this._smoothedWater01 +=
      (targetWater01 - this._smoothedWater01) * physicsK;
    if (targetWater01 === 0 && this._smoothedWater01 < 0.01) {
      this._smoothedWater01 = 0;
    }
    this._smoothedBloom01 +=
      (this._state.slurryBloom01 - this._smoothedBloom01) * physicsK;
    this._smoothedPour01 +=
      (this._state.pourFlowRate01 - this._smoothedPour01) * physicsK;

    // 6. Drive complete Meshy Gooseneck Kettle, calibrated water stream, steam, and active vessel!
    const isBrewMode = this._displayMode === 'brew';
    const qaMethodOverride = resolveQaPreviewMethodOverride(this._state.methodId);
    if (isBrewMode && this._activeVessel && qaMethodOverride !== this._activeVessel.methodId) {
      this._activateVessel(this._state.methodId);
    }
    if (isBrewMode && this._activeVessel) {
      const vessel = this._activeVessel;
      const baseY = this._activeVesselBaseY;
      this._pourWorldScratch.x = vessel.pourTargetLocal.x;
      this._pourWorldScratch.y = baseY + vessel.pourTargetLocal.y;
      this._pourWorldScratch.z = vessel.pourTargetLocal.z;
      this._pourClearanceScratch.topRimWorldY = baseY + vessel.pourEnvelope.topRimY;
      this._pourClearanceScratch.rightExtentX = vessel.pourEnvelope.rightExtentX;

      this._steamWorldScratch.x = vessel.steamOriginLocal.x;
      this._steamWorldScratch.y = baseY + vessel.steamOriginLocal.y;
      this._steamWorldScratch.z = vessel.steamOriginLocal.z;

      const qaPreview = resolveQaPreviewOverrides();
      const effectivePhase = qaPreview?.phase ?? this._state.phase;
      const effectiveProgress = qaPreview?.progress01 ?? this._state.progress01;
      const qaState = qaPreview?.readout?.machineState;
      const effectiveWater =
        (qaState && qaState !== 'IDLE' && qaState !== 'GRINDING' && qaState !== 'HEATING') ||
        (qaPreview?.phase && qaPreview.phase !== 'idle' && qaPreview.phase !== 'prep')
          ? Math.max(0.45, this._smoothedWater01)
          : this._smoothedWater01;
      const effectiveBloom =
        qaPreview?.phase === 'bloom' ? 0.85 : this._smoothedBloom01;
      const effectivePour =
        qaState === 'POUR' || qaPreview?.phase === 'pour' || qaPreview?.phase === 'bloom'
          ? Math.max(0.72, this._smoothedPour01)
          : qaState || qaPreview?.phase
            ? 0
            : this._smoothedPour01;
      const effectiveReadout = qaPreview?.readout
        ? this._xbloomReadout
          ? { ...this._xbloomReadout, ...qaPreview.readout }
          : qaPreview.readout
        : (this._xbloomReadout ?? undefined);

      const impact = this._effects
        ? this._effects.update({
            ticker,
            timeSec: this._timeSec,
            phase: effectivePhase,
            pourFlow01: effectivePour,
            tempC: this._state.tempC,
            particleBudget01: this._governor.particleBudget01,
            reducedMotion: reduced,
            isBrewMode: true,
            barIntentFocus: 'none',
            pourTargetWorld: this._pourWorldScratch,
            pourClearanceWorld: this._pourClearanceScratch,
            pourSpiralRadius: vessel.pourSpiralRadius,
            techniqueId: this._state.techniqueId,
            steamOriginWorld: this._steamWorldScratch,
            usesGooseneckPour: vessel.usesGooseneckPour,
          })
        : { localX: 0, localZ: 0 };

      vessel.update({
        timeSec: this._timeSec,
        phase: effectivePhase,
        progress01: effectiveProgress,
        waterLevel01: effectiveWater,
        bloom01: effectiveBloom,
        pourFlow01: effectivePour,
        roastLevel: this._state.roastLevel,
        tempC: this._state.tempC,
        reducedMotion: reduced,
        pourLocalX: impact.localX,
        pourLocalZ: impact.localZ,
        scaleWeightG: this._lastScaleWeightG,
        xbloomReadout: effectiveReadout,
      });
    } else if (this._effects) {
      // Front Door (`bar-welcome`): gentle sunlit steam rising from the Coral-Tangerine cup!
      this._steamWorldScratch.x = WELCOME_CUP_ANCHOR.x;
      this._steamWorldScratch.y = COUNTER_TOP_Y + 0.48;
      this._steamWorldScratch.z = WELCOME_CUP_ANCHOR.z;
      this._effects.update({
        ticker,
        timeSec: this._timeSec,
        phase: 'idle',
        pourFlow01: 0,
        tempC: 88,
        particleBudget01: this._governor.particleBudget01,
        reducedMotion: reduced,
        isBrewMode: false,
        barIntentFocus: this._barIntentFocus,
        pourTargetWorld: this._steamWorldScratch,
        pourClearanceWorld: this._pourClearanceScratch,
        pourSpiralRadius: 0.1,
        steamOriginWorld: this._steamWorldScratch,
        usesGooseneckPour: false,
      });
    }

    // 6b. Step expressive 3D Beanjamin 2.0 figurine on Front Door & Brew Studio (zero primitive fallback!)
    if (this._beanjaminV2) {
      const compactMobileBrew =
        isBrewMode &&
        this._lastObservedWidth <= 460 &&
        this._lastObservedHeight <= 360;
      const anchor = isBrewMode && this._activeVessel
        ? {
            x: compactMobileBrew
              ? Math.max(-1.38, this._activeVessel.beanjaminAnchor.x + 0.22)
              : Math.max(-1.54, this._activeVessel.beanjaminAnchor.x + 0.10),
            y: COUNTER_TOP_Y,
            z: compactMobileBrew ? 0.26 : this._activeVessel.beanjaminAnchor.z,
            rotY: this._activeVessel.beanjaminAnchor.rotY,
          }
        : {
            x: WELCOME_BEANJAMIN_ANCHOR.x,
            y: WELCOME_BEANJAMIN_ANCHOR.y,
            z: WELCOME_BEANJAMIN_ANCHOR.z,
            rotY: 0.26,
          };

      // Smoothly tuck Beanjamin out during tight macro `Scale` & solo close-up `Pour` lenses so his face is NEVER half-sliced at the left edge!
      const isTightMacroLens =
        isBrewMode &&
        (this._cameraPreset === 'scale' ||
          (this._cameraPreset === 'pour' && !(this._activeVessel?.usesGooseneckPour ?? true)));

      const qaOverride = frameQaPreview;
      const beanjaminPhase = qaOverride?.phase ?? this._state.phase;
      const beanjaminPaused = qaOverride?.isPaused ?? this._state.isPaused;
      const beanjaminStallCoach = qaOverride?.stallRescueActive ?? this._state.stallRescueActive;

      this._beanjaminV2.update({
        dtSec,
        timeSec: this._timeSec,
        isBrewMode,
        phase: beanjaminPhase,
        barIntentFocus: this._barIntentFocus,
        reducedMotion: reduced,
        anchorX: anchor.x,
        anchorY: anchor.y,
        anchorZ: anchor.z,
        baseRotY: anchor.rotY,
        isPaused: beanjaminPaused,
        stallRescueActive: beanjaminStallCoach,
        stepTriggerNonce: this._state.stepTriggerNonce,
        pointerNormX: this._pointerNormX,
        pointerNormY: this._pointerNormY,
        activeBrewerX: this._activeVessel?.pourTargetLocal.x ?? 0,
        hideForMacro: isTightMacroLens,
      });
    }

    // 7. Subtle spotlight tracking on Front Door intent hover OR warm lift during active pour.
    if (this._accentLight) {
      const targetLightX = !isBrewMode
        ? this._barIntentFocus === 'home-brew'
          ? WELCOME_KETTLE_ANCHOR.x
          : this._barIntentFocus === 'coffee-shop'
            ? WELCOME_CUP_ANCHOR.x
            : 0.0
        : -0.6;
      const lx = this._accentLight.position.x;
      this._accentLight.position.x = lx + (targetLightX - lx) * smoothK;

      const activeBoost = isBrewMode
        ? this._state.phase === 'pour' || this._state.phase === 'bloom'
          ? 0.42
          : 0
        : this._barIntentFocus !== 'none'
          ? 0.28
          : 0;
      this._accentLight.intensity = 0.85 + activeBoost;
    }
  }
}
