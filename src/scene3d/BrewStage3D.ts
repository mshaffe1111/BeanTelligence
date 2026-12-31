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
  Scene3DState,
  StageDisplayMode,
  ViewportMode,
  ViewportSafeArea,
} from './sceneTypes.ts';
import { createVesselRig } from './vessels/vesselFactory.ts';
import type { VesselRig } from './vessels/vesselFactory.ts';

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
 * Resolves the authentic countertop staging platform per brew method (`BT-055`):
 * - `'trivet'`: Stovetop cast-iron & brass trivet (`moka`, `turkish`) — zero digital scale!
 * - `'none'`: Bare micro-terrazzo plinth (`siphon`, `drip`, `espresso`) — flush on counter!
 * - `'scale'`: Live 3D OLED barista scale (all 9 weighed pour-over / immersion brewers)
 */
function resolveBrewPlatformMode(methodId: BrewMethodId): 'scale' | 'trivet' | 'none' {
  if (methodId === 'moka' || methodId === 'turkish') return 'trivet';
  if (methodId === 'siphon' || methodId === 'drip' || methodId === 'espresso') return 'none';
  return 'scale';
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
}

const WELCOME_HERO_BOUNDS: HeroAabb = {
  minX: -1.68,
  maxX: 1.84,
  minY: -0.10,
  maxY: 1.30,
  minZ: -0.94,
  maxZ: 0.94,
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

const BREW_POUR_BOUNDS: HeroAabb = {
  minX: -0.98,
  maxX: 1.78,
  minY: 1.15,
  maxY: 3.12,
  minZ: -0.94,
  maxZ: 0.94,
};

const BREW_SCALE_BOUNDS: HeroAabb = {
  minX: -1.08,
  maxX: 1.16,
  minY: 0.0,
  maxY: 1.66,
  minZ: -0.92,
  maxZ: 1.16,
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

  let requiredDist = 2.2;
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

  const paddedDist = Math.max(2.1, Math.min(9.6, requiredDist * (1 + spec.margin)));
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
  private _lastObservedWidth = 0;
  private _lastObservedHeight = 0;

  /** Zero-allocation scratch objects for deterministic ticker loop. */
  private readonly _targetViewOffset = { x: 0, y: 0 };
  private readonly _currentViewOffset = { x: 0, y: 0 };
  private readonly _cameraGoalPos = new Vector3(0.18, 1.38, 4.4);
  private readonly _cameraGoalTarget = new Vector3(0.14, 0.56, 0.0);
  private readonly _pourWorldScratch = { x: 0, y: 0, z: 0 };
  private readonly _pourClearanceScratch = { topRimWorldY: 2.32, rightExtentX: 1.07 };
  private readonly _steamWorldScratch = { x: 0, y: 0, z: 0 };

  private _tickHandler: ((ticker: Ticker) => void) | null = null;
  private _windowResizeHandler: (() => void) | null = null;
  private _visibilityHandler: (() => void) | null = null;
  private _contextLostHandler: ((ev: Event) => void) | null = null;
  private _contextRestoredHandler: (() => void) | null = null;
  private _postLayoutRafId: number | null = null;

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
      if (!this._paused) {
        this._app.ticker.start();
      }
      this.resizeToHost();
      this._app.render();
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
    // `app.init({ backgroundColor: 0xf9f7f3 })` melts pixel-for-pixel into
    // `--surface-canvas: #F9F7F3` (Luminous Warm Alabaster) with `0px` seam!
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
    if (this._governor.supportsFloatColorBuffer) {
      const env = createSunlitCafeEnvironmentCube();
      if (env) {
        this._envCube = env;
        view.environment = env.cube;
        this._iblActive = true;
      }
    }

    this._effects = new BrewEffects(this._effectsSlot);
    this._beanjaminV2 = new BeanjaminV2Rig(this._sceneRoot, () => {
      this._options.onBeanjaminTap?.(this._state.beanjaminMood);
    });
    this._activateVessel(this._state.methodId);
    // BT-048 + BT-056: Snap kettle & coaster synchronously BEFORE Frame 0, and load GLBs
    // completely non-blocking so `<canvas>` mounts in `< 80 ms` with ZERO watchdog collision!
    this._syncKettleRestPose();
    void this._effects.loadKettleModel().then((loaded) => {
      if (loaded && !this._disposed) {
        if (this._state.phase !== 'bloom' && this._state.phase !== 'pour') {
          this._syncKettleRestPose();
        }
        this._app?.render();
      }
    });
    void this._beanjaminV2.loadModel().then((loaded) => {
      if (loaded && !this._disposed) {
        this._recomputeCameraTransition();
        this._app?.render();
      }
    });

    const cam = view.camera;
    cam.near = 0.12;
    cam.far = 42;

    const orbit = new OrbitCamera({
      view,
      target: this._cameraGoalTarget,
      autoUpdate: false,
      enableDamping: true,
      dampingFactor: 0.09,
      enablePan: false,
      enableZoom: Boolean(this._options.allowWheelZoom),
      minDistance: 2.0,
      maxDistance: 10.0,
      minPolarAngle: 0.22,
      maxPolarAngle: Math.PI / 2 - 0.1, // Never clip underneath the terrazzo bar!
      minAzimuthAngle: -Math.PI * 0.44,
      maxAzimuthAngle: Math.PI * 0.44,
      rotateSpeed: 0.65,
      autoRotate: false,
      preventContextMenu: false,
      touches: {
        one: 'rotate',
        two: 'none',
      },
    });
    orbit.on('start', () => {
      this._userInteracting = true;
      this._cameraTransitioning = false;
      view.cursor = 'grabbing';
    });
    orbit.on('end', () => {
      this._userInteracting = false;
      view.cursor = 'grab';
    });
    view.cursor = 'grab';
    this._orbit = orbit;

    this._bindHostResizeObserver(host);
    this._windowResizeHandler = (): void => {
      this.resizeToHost();
    };
    this._visibilityHandler = (): void => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        this.resizeToHost();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._windowResizeHandler);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._visibilityHandler);
    }

    this._tickHandler = (ticker: Ticker): void => {
      this._onTick(ticker);
    };
    app.ticker.add(this._tickHandler);

    this._initialized = true;

    // Measure exact live container, solve mathematical frustum-fit camera, & paint Frame 0!
    // Also double-pump rAF so mobile cold-start CSS layout settling NEVER leaves a blank canvas (BT-042)!
    this.resizeToHost();
    this._applyModeAndPose(true);
    orbit.saveState();
    app.render();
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
    this.resizeToHost();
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

  /**
   * Deterministically measures `host`, clamps width `<= window.innerWidth`, resizes
   * Pixi's renderer buffer, re-pins 100% CSS containment (preventing Pixi `autoDensity`
   * pixel-width overflow!), re-solves frustum-fit camera distance, and renders immediately.
   */
  resizeToHost(): void {
    if (this._disposed || !this._app || !this._view || !this._host) {
      return;
    }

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
      return;
    }

    const sizeChanged =
      width !== this._lastObservedWidth || height !== this._lastObservedHeight;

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

    if (sizeChanged && !this._userInteracting) {
      this._computeFittedCameraGoal(width, height, this._cameraGoalPos, this._cameraGoalTarget);
      this._view.camera.position.copyFrom(this._cameraGoalPos);
      this._view.camera.lookAt(this._cameraGoalTarget);
      if (this._orbit) {
        this._orbit.target.copyFrom(this._cameraGoalTarget);
        this._orbit.update();
      }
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
    this._diorama?.setScaleReadout(weightG, elapsedS, this._state.extractionEyPct);
  }

  /**
   * Push fresh coffee brew / extraction telemetry into the 3D stage.
   * Swaps sculpted 3D vessels instantaneously when `methodId` changes.
   */
  updateState(partial: Partial<Scene3DState>): void {
    const prevMethod = this._state.methodId;
    this._state = { ...this._state, ...partial };
    this._governor.setReducedMotion(this._state.reducedMotion);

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
      this._displayMode = 'brew';
      this._applyModeAndPose(false);
      this.setCameraPreset('pour');
      return;
    }

    const normalizedMode: StageDisplayMode = mode === 'mascot' ? 'bar-welcome' : mode;
    const changed = this._displayMode !== normalizedMode;
    this._displayMode = normalizedMode;
    if (normalizedMode === 'brew' && this._cameraPreset === 'pour') {
      this._cameraPreset = 'bar';
    }
    if (changed || this._cameraPreset !== 'bar') {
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
    if (typeof document !== 'undefined' && this._visibilityHandler) {
      document.removeEventListener('visibilitychange', this._visibilityHandler);
      this._visibilityHandler = null;
    }
    if (this._postLayoutRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._postLayoutRafId);
      this._postLayoutRafId = null;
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
    if (this._postLayoutRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._postLayoutRafId);
      this._postLayoutRafId = null;
    }
    this._postLayoutRafId = requestAnimationFrame(() => {
      if (this._disposed) return;
      this.resizeToHost();
      this._postLayoutRafId = requestAnimationFrame(() => {
        this._postLayoutRafId = null;
        if (this._disposed) return;
        this.resizeToHost();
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
    const w = this._lastObservedWidth || this._host?.clientWidth || 640;
    const h = this._lastObservedHeight || this._host?.clientHeight || 480;
    this._computeFittedCameraGoal(w, h, this._cameraGoalPos, this._cameraGoalTarget);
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
      const tightZoom = this._barIntentFocus === 'none' ? 0.08 : 0.05;

      fitBoundsToViewport(
        WELCOME_HERO_BOUNDS,
        {
          dirX: intentDirX,
          dirY: 0.28,
          dirZ: 1.0,
          margin: tightZoom,
          targetBiasX: intentShiftX,
          targetBiasY: -0.02,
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
      fitBoundsToViewport(
        BREW_POUR_BOUNDS,
        {
          dirX: 0.2,
          dirY: 0.88,
          dirZ: 0.86,
          margin: 0.12,
          targetBiasY: -0.06,
        },
        width,
        height,
        vFov,
        outPos,
        outTarget,
      );
      return;
    }

    if (this._cameraPreset === 'scale') {
      fitBoundsToViewport(
        BREW_SCALE_BOUNDS,
        {
          dirX: 0.06,
          dirY: 0.34,
          dirZ: 1.0,
          margin: 0.14,
          targetBiasY: -0.06,
        },
        width,
        height,
        vFov,
        outPos,
        outTarget,
      );
      return;
    }

    // Default Brew Studio `'bar'` hero framing (`BT-080` 90mm heroic studio presence!):
    // On mobile portrait (`width <= 460 && height <= 360`), HUD controls live cleanly below the
    // canvas (`BT-068`), so we frame tightly around the brewer + lifted pouring kettle + snug
    // Beanjamin 2.0 (~65-80% larger subject presence!) while keeping 100% kettle headroom (`BT-049`)!
    const compactMobileBrew = width <= 460 && height <= 360;
    const usesKettle = this._activeVessel?.usesGooseneckPour ?? true;
    const env = this._activeVessel?.pourEnvelope;
    const baseMaxY =
      usesKettle && env
        ? Math.max(3.68, this._activeVesselBaseY + env.topRimY + 1.50)
        : usesKettle
          ? BREW_BAR_BOUNDS.maxY + 0.44
          : BREW_SOLO_BOUNDS.maxY;
    const minY = -0.10;
    const mobileHeadroomY = compactMobileBrew ? 0.24 : 0;

    const hasBeanjamin = this._beanjaminV2?.isLoaded ?? false;
    const leftBoundX = hasBeanjamin
      ? compactMobileBrew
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
          minX: hasBeanjamin ? (compactMobileBrew ? -1.68 : -1.96) : -1.38,
          minY,
          maxY: BREW_SOLO_BOUNDS.maxY + (compactMobileBrew ? 0.16 : 0),
        };

    fitBoundsToViewport(
      fittedBounds,
      {
        dirX: usesKettle ? 0.10 : 0.20,
        dirY: 0.32,
        dirZ: 1.0,
        margin: compactMobileBrew ? 0.05 : 0.09,
        targetBiasX: usesKettle ? (compactMobileBrew ? 0.06 : 0.04) : 0.0,
        targetBiasY: compactMobileBrew ? -0.04 : -0.04,
      },
      width,
      height,
      vFov,
      outPos,
      outTarget,
    );
  }

  /** Syncs diorama props, vessel visibility, and fitted camera pose cleanly. */
  private _applyModeAndPose(snapCamera: boolean): void {
    const isWelcome = this._displayMode === 'bar-welcome' || this._displayMode === 'mascot';
    const isBrew = !isWelcome;

    this._diorama?.setMode(isWelcome ? 'bar-welcome' : 'brew');
    if (this._vesselSlot) {
      this._vesselSlot.visible = isBrew;
    }

    // BT-048: Snap kettle cleanly to Front Door dock OR Brew Studio coaster immediately on every mode sync!
    if (isWelcome || (this._state.phase !== 'bloom' && this._state.phase !== 'pour')) {
      this._syncKettleRestPose();
    }

    const w = this._lastObservedWidth || this._host?.clientWidth || 640;
    const h = this._lastObservedHeight || this._host?.clientHeight || 480;
    this._computeFittedCameraGoal(w, h, this._cameraGoalPos, this._cameraGoalTarget);

    if (snapCamera && this._view) {
      this._view.camera.position.copyFrom(this._cameraGoalPos);
      this._view.camera.lookAt(this._cameraGoalTarget);
      if (this._orbit) {
        this._orbit.target.copyFrom(this._cameraGoalTarget);
        this._orbit.update();
        this._orbit.saveState();
      }
      this._cameraTransitioning = false;
    } else {
      this._cameraTransitioning = true;
    }
  }

  private _activateVessel(methodId: BrewMethodId): void {
    if (!this._vesselSlot) return;

    if (this._activeVessel && this._activeVessel.methodId === methodId) {
      this._activeVessel.root.visible = true;
      return;
    }

    if (this._activeVessel) {
      this._activeVessel.root.visible = false;
    }

    let rig = this._vesselCache.get(methodId);
    if (!rig) {
      rig = createVesselRig(methodId);
      this._vesselSlot.addChild(rig.root);
      this._vesselCache.set(methodId, rig);
    }

    rig.root.visible = true;
    this._activeVessel = rig;
    const platform = resolveBrewPlatformMode(methodId);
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
      color: SUNLIT_PALETTE.morningSunKey,
      intensity: 2.65,
      castShadow: this._governor.getSnapshot().shadowsEnabled,
      position: { x: 4.8, y: 6.4, z: 4.2 },
      shadow: { bias: 0.0008, normalBias: 0.015 },
      parent: rig,
    });
    key.lookAt({ x: 0, y: 0.72, z: 0 });
    this._keyLight = key;

    const rim = new DirectionalLight({
      color: SUNLIT_PALETTE.skylightRim,
      intensity: 1.55,
      castShadow: false,
      position: { x: -4.0, y: 4.8, z: -2.6 },
      parent: rig,
    });
    rim.lookAt({ x: 0.22, y: 0.85, z: 0 });

    const fill = new DirectionalLight({
      color: 0xeef3f7,
      intensity: 0.56,
      castShadow: false,
      position: { x: -4.4, y: 2.9, z: 3.4 },
      parent: rig,
    });
    fill.lookAt({ x: 0.1, y: 0.65, z: 0 });

    const accent = new PointLight({
      color: SUNLIT_PALETTE.pendantAccent,
      intensity: 1.55,
      range: 8.5,
      position: { x: 0.8, y: 2.35, z: 2.1 },
      parent: rig,
    });
    this._accentLight = accent;
  }

  private _applySafeAreaTarget(width: number, height: number): void {
    if (!this._view || this._view.destroyed) return;
    const aspect = width / Math.max(1, height);

    if (this._displayMode === 'bar-welcome' || this._displayMode === 'mascot') {
      this._view.camera.fov = aspect < 0.9 ? 31 : 30;
      this._targetViewOffset.x = 0;
      this._targetViewOffset.y = 0;
    } else {
      this._view.camera.fov = this._safeArea.fovDeg;
      this._targetViewOffset.x = this._safeArea.focalX - 0.5;
      this._targetViewOffset.y = this._safeArea.focalY - 0.5;
    }
  }

  /** Single deterministic frame loop driven by `app.ticker` (zero per-frame allocations). */
  private _onTick(ticker: Ticker): void {
    if (this._disposed || !this._view) return;

    const dtSec = Math.min(0.05, Math.max(0.001, ticker.deltaMS / 1000));
    this._timeSec += dtSec;

    // 1. Sample frame pacing & auto-scale GPU quality tier smoothly.
    this._governor.sample(ticker.deltaMS);
    const reduced = this._governor.reducedMotion;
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

    // 3. Smooth damped camera preset / intent-focus transitions.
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

    // 4. Step deterministic OrbitCamera (`autoUpdate: false`).
    this._orbit?.update(ticker);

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

      const impact = this._effects
        ? this._effects.update({
            ticker,
            timeSec: this._timeSec,
            phase: this._state.phase,
            pourFlow01: this._smoothedPour01,
            tempC: this._state.tempC,
            particleBudget01: this._governor.particleBudget01,
            reducedMotion: reduced,
            isBrewMode: true,
            barIntentFocus: 'none',
            pourTargetWorld: this._pourWorldScratch,
            pourClearanceWorld: this._pourClearanceScratch,
            pourSpiralRadius: vessel.pourSpiralRadius,
            steamOriginWorld: this._steamWorldScratch,
            usesGooseneckPour: vessel.usesGooseneckPour,
          })
        : { localX: 0, localZ: 0 };

      vessel.update({
        timeSec: this._timeSec,
        phase: this._state.phase,
        progress01: this._state.progress01,
        waterLevel01: this._smoothedWater01,
        bloom01: this._smoothedBloom01,
        pourFlow01: this._smoothedPour01,
        roastLevel: this._state.roastLevel,
        tempC: this._state.tempC,
        reducedMotion: reduced,
        pourLocalX: impact.localX,
        pourLocalZ: impact.localZ,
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

      this._beanjaminV2.update({
        dtSec,
        timeSec: this._timeSec,
        isBrewMode,
        phase: this._state.phase,
        barIntentFocus: this._barIntentFocus,
        reducedMotion: reduced,
        anchorX: anchor.x,
        anchorY: anchor.y,
        anchorZ: anchor.z,
        baseRotY: anchor.rotY,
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
          ? 0.55
          : 0
        : this._barIntentFocus !== 'none'
          ? 0.45
          : 0;
      this._accentLight.intensity = 2.2 + activeBoost;
    }
  }
}
