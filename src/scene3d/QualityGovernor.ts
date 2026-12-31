/**
 * BeanTelligence — Real-Time QualityGovernor for `@pixi/3d@0.2.1`
 *
 * Targets 60 FPS on capable desktop/laptop GPUs while protecting a strict
 * 30 FPS floor on mobile/iGPU devices.
 *
 * Key `@pixi/3d@0.2.1` invariant:
 * - Never mutates `shadowFilter`, `toneMapping`, or `fog` dynamically after
 *   init (those trigger material shader recompiles).
 * - Scales ONLY zero-recompile runtime knobs: `view.resolution` (safe with
 *   `View3D({ composite: true })`), `view.shadowQuality`, shadow casting on
 *   extreme thermal throttle, and particle budgets.
 */

import type { DirectionalLight, View3D } from '@pixi/3d';
import type { Renderer } from 'pixi.js';
import type {
  QualitySnapshot,
  QualityTier,
  RendererBackend,
} from './sceneTypes.ts';

interface TierProfile {
  readonly maxResolution: number;
  readonly shadowQuality: 'low' | 'medium' | 'high' | 'ultra';
  readonly shadowsEnabled: boolean;
  readonly particleBudget01: number;
}

const TIER_ORDER: readonly QualityTier[] = ['low', 'medium', 'high', 'ultra'];

const TIER_PROFILES: Record<QualityTier, TierProfile> = {
  ultra: {
    maxResolution: 2.0,
    shadowQuality: 'high',
    shadowsEnabled: true,
    particleBudget01: 1.0,
  },
  high: {
    maxResolution: 2.0,
    shadowQuality: 'high',
    shadowsEnabled: true,
    particleBudget01: 0.9,
  },
  medium: {
    maxResolution: 1.65,
    shadowQuality: 'medium',
    shadowsEnabled: true,
    particleBudget01: 0.65,
  },
  low: {
    maxResolution: 1.15,
    shadowQuality: 'low',
    shadowsEnabled: false,
    particleBudget01: 0.3,
  },
};

export interface QualityGovernorOptions {
  /** Override automatic initial tier selection if desired. */
  initialTier?: QualityTier;
  /** Initial external reduced-motion override (merged with OS media query). */
  reducedMotion?: boolean;
  /** Minimum ms between automatic tier changes (hysteresis). Default: 2500. */
  cooldownMs?: number;
}

/** Probed hardware & driver telemetry used to select PowerVR/mobile-safe 3D shaders (`BT-191`). */
export interface GpuHardwareInfo {
  readonly gpuRenderer: string;
  readonly gpuVendor: string;
  readonly depthBits: number;
  readonly hasDepthBuffer: boolean;
  readonly isMobileDevice: boolean;
  readonly isPowerVrOrMobileGpu: boolean;
  readonly urlForceMobileShader: boolean;
  readonly shouldUseMobileStudioShader: boolean;
}

const POWERVR_OR_MOBILE_GPU_RE = /PowerVR|Imagination|IMG\b|Rogue|BXS|DXT|Tensor/i;

function isUrlForceMobileShader(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('mobileShader') === '1';
  } catch {
    return false;
  }
}

/**
 * Safely detects the active PixiJS v8 graphics backend (`webgpu` vs `webgl2`).
 */
export function detectRendererBackend(renderer: Renderer): RendererBackend {
  const name = (renderer.name ?? '').toLowerCase();
  if (name.includes('webgpu') || 'gpu' in renderer) {
    return 'webgpu';
  }
  if (name.includes('webgl') || 'gl' in renderer) {
    return 'webgl2';
  }
  return 'unknown';
}

/**
 * Probes `UNMASKED_RENDERER_WEBGL` / `UNMASKED_VENDOR_WEBGL`, `gl.DEPTH_BITS`,
 * mobile UA/pointer heuristics, PowerVR/Tensor GPU strings, and `?mobileShader=1` (`BT-191`).
 */
export function probeGpuHardwareInfo(renderer: Renderer): GpuHardwareInfo {
  const isMobileDevice = isLikelyMobileDevice();
  const urlForceMobileShader = isUrlForceMobileShader();
  const backend = detectRendererBackend(renderer);

  if (backend === 'webgpu') {
    return {
      gpuRenderer: 'WebGPU',
      gpuVendor: 'WebGPU',
      depthBits: 24,
      hasDepthBuffer: true,
      isMobileDevice,
      isPowerVrOrMobileGpu: false,
      urlForceMobileShader,
      shouldUseMobileStudioShader: isMobileDevice || urlForceMobileShader,
    };
  }

  let gpuRenderer = 'unknown';
  let gpuVendor = 'unknown';
  let depthBits = 0;
  let hasDepthBuffer = true;

  const maybeGl = (renderer as unknown as {
    gl?: WebGL2RenderingContext | WebGLRenderingContext;
  }).gl;

  if (maybeGl) {
    try {
      const dbg = maybeGl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const unmaskedRenderer = maybeGl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
        const unmaskedVendor = maybeGl.getParameter(dbg.UNMASKED_VENDOR_WEBGL);
        if (typeof unmaskedRenderer === 'string' && unmaskedRenderer.trim()) {
          gpuRenderer = unmaskedRenderer.trim();
        }
        if (typeof unmaskedVendor === 'string' && unmaskedVendor.trim()) {
          gpuVendor = unmaskedVendor.trim();
        }
      }
      if (gpuRenderer === 'unknown') {
        const fallbackRenderer = maybeGl.getParameter(maybeGl.RENDERER);
        if (typeof fallbackRenderer === 'string' && fallbackRenderer.trim()) {
          gpuRenderer = fallbackRenderer.trim();
        }
      }
      if (gpuVendor === 'unknown') {
        const fallbackVendor = maybeGl.getParameter(maybeGl.VENDOR);
        if (typeof fallbackVendor === 'string' && fallbackVendor.trim()) {
          gpuVendor = fallbackVendor.trim();
        }
      }
      const rawDepthBits = maybeGl.getParameter(maybeGl.DEPTH_BITS);
      if (typeof rawDepthBits === 'number' && Number.isFinite(rawDepthBits)) {
        depthBits = rawDepthBits;
      }
      const attrs = maybeGl.getContextAttributes?.();
      if (attrs && attrs.depth === false) {
        hasDepthBuffer = false;
      }
    } catch {
      // Keep safe defaults if driver blocks parameter query
    }
  }

  const isPowerVrOrMobileGpu = POWERVR_OR_MOBILE_GPU_RE.test(gpuRenderer);
  const shouldUseMobileStudioShader =
    isMobileDevice || isPowerVrOrMobileGpu || urlForceMobileShader;

  return {
    gpuRenderer,
    gpuVendor,
    depthBits,
    hasDepthBuffer,
    isMobileDevice,
    isPowerVrOrMobileGpu,
    urlForceMobileShader,
    shouldUseMobileStudioShader,
  };
}

/**
 * Probes `EXT_color_buffer_float` before attempting any WebGL2 IBL cube-map
 * prefiltering (which `@pixi/3d` documents as throwing when absent).
 * Always returns `true` on WebGPU.
 */
function probeWebGLColorBufferFloat(renderer: Renderer): boolean {
  const backend = detectRendererBackend(renderer);
  if (backend === 'webgpu') {
    return true;
  }
  const maybeGl = (renderer as unknown as { gl?: WebGL2RenderingContext | WebGLRenderingContext }).gl;
  if (!maybeGl || typeof maybeGl.getExtension !== 'function') {
    return false;
  }
  try {
    return Boolean(maybeGl.getExtension('EXT_color_buffer_float'));
  } catch {
    return false;
  }
}

function isLikelyMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const narrowScreen = Math.min(window.innerWidth, window.innerHeight) <= 540;
  const uaMobile = /Android|Pixel|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  return coarsePointer || (narrowScreen && uaMobile) || uaMobile;
}

export class QualityGovernor {
  private _tier: QualityTier;
  private readonly _shadowFilter: 'hard' | 'pcf' | 'pcf-high';
  private readonly _isMobile: boolean;
  private readonly _cooldownMs: number;
  private _frameMsEma = 16.67;
  private _elapsedSinceChangeMs = 0;
  private _sampleCount = 0;
  private _supportsFloatColorBuffer = false;
  private _forceDisableShadowsAndIbl = false;
  private _osReducedMotion = false;
  private _stateReducedMotion = false;
  private _mediaQuery: MediaQueryList | null = null;
  private _mediaListener: ((e: MediaQueryListEvent) => void) | null = null;
  private _boundView: View3D | null = null;
  private _boundKeyLight: DirectionalLight | null = null;
  private _currentResolution = 1;

  constructor(options: QualityGovernorOptions = {}) {
    this._isMobile = isLikelyMobileDevice();
    this._forceDisableShadowsAndIbl = this._isMobile || isUrlForceMobileShader();
    this._cooldownMs = options.cooldownMs ?? 2500;
    this._stateReducedMotion = Boolean(options.reducedMotion);

    // Pick initial tier conservatively by hardware capabilities.
    const cores =
      typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
        ? navigator.hardwareConcurrency
        : 4;
    if (options.initialTier) {
      this._tier = options.initialTier;
    } else if (this._isMobile) {
      // Modern 6-8 core Retina phones start at crisp 2.0x DPR (`high`); `sample()` still steps down automatically if FPS dips!
      this._tier = cores >= 6 ? 'high' : 'low';
    } else {
      this._tier = cores >= 8 ? 'ultra' : 'high';
    }

    // Lock shadowFilter ONCE before View3D constructs materials (zero mid-run recompiles).
    this._shadowFilter = this._isMobile || this._tier === 'low' ? 'hard' : 'pcf';

    // Watch OS prefers-reduced-motion media query.
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this._mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this._osReducedMotion = this._mediaQuery.matches;
      this._mediaListener = (event: MediaQueryListEvent): void => {
        this._osReducedMotion = event.matches;
      };
      this._mediaQuery.addEventListener('change', this._mediaListener);
    }
  }

  /** Locked shadow filter to pass into `new View3D({ shadowFilter })`. */
  get initialShadowFilter(): 'hard' | 'pcf' | 'pcf-high' {
    return this._shadowFilter;
  }

  /** Initial shadow quality to pass into `new View3D({ shadowQuality })`. */
  get initialShadowQuality(): 'low' | 'medium' | 'high' | 'ultra' {
    return TIER_PROFILES[this._tier].shadowQuality;
  }

  /** Initial view resolution to pass into `new View3D({ resolution })`. */
  get initialResolution(): number {
    return this._computeTargetResolution(this._tier);
  }

  /** Effective reduced-motion flag (OS preference OR user app preference). */
  get reducedMotion(): boolean {
    return this._osReducedMotion || this._stateReducedMotion;
  }

  /** Active particle emission multiplier in `[0.25, 1.0]`. */
  get particleBudget01(): number {
    const base = TIER_PROFILES[this._tier].particleBudget01;
    return this.reducedMotion ? Math.min(base, 0.25) : base;
  }

  /** Whether the active renderer safely supports float IBL prefiltering. */
  get supportsFloatColorBuffer(): boolean {
    return this._supportsFloatColorBuffer;
  }

  /** Current tier (`ultra | high | medium | low`). */
  get tier(): QualityTier {
    return this._tier;
  }

  /** Update user-controlled reduced-motion preference from `Scene3DState`. */
  setReducedMotion(enabled: boolean): void {
    this._stateReducedMotion = enabled;
  }

  /**
   * Bind the live `View3D`, key shadow-casting light, and renderer capabilities.
   */
  attach(
    renderer: Renderer,
    view: View3D,
    keyLight: DirectionalLight | null,
    gpuInfo?: GpuHardwareInfo,
  ): void {
    this._boundView = view;
    this._boundKeyLight = keyLight;

    const probed = gpuInfo ?? probeGpuHardwareInfo(renderer);
    if (probed.shouldUseMobileStudioShader) {
      // BT-191: NEVER enable `sampler2DArrayShadow` shadow passes or `rg11b10ufloat` float-IBL FBOs
      // on Android/iOS/Mobile/PowerVR/Tensor GPUs or `?mobileShader=1`!
      this._forceDisableShadowsAndIbl = true;
    }

    this._supportsFloatColorBuffer = this._forceDisableShadowsAndIbl
      ? false
      : probeWebGLColorBufferFloat(renderer);

    // On WebGPU desktop, allow starting on high/ultra smoothly; on WebGL2 mobile stay conservative.
    const backend = detectRendererBackend(renderer);
    if (backend === 'webgl2' && this._tier === 'ultra') {
      this._tier = 'high';
    }
    this._applyTier(this._tier);
  }

  /** Permanently disables shadow maps and float IBL when runtime Pixel Self-Test trips fallback (`BT-191`). */
  forceMobileSafeMode(): void {
    this._forceDisableShadowsAndIbl = true;
    this._supportsFloatColorBuffer = false;
    if (this._boundKeyLight && !this._boundKeyLight.destroyed) {
      this._boundKeyLight.castShadow = false;
    }
  }

  /**
   * Sample frame delta time once per `app.ticker` tick and smoothly adjust tier
   * with hysteresis so 60 FPS desktop / 30 FPS mobile floor stays rock-solid.
   */
  sample(deltaMs: number): void {
    // Ignore tab-hidden spikes (> 250ms) so switching tabs doesn't crush quality.
    if (!Number.isFinite(deltaMs) || deltaMs <= 0 || deltaMs > 250) {
      return;
    }

    const alpha = this._sampleCount < 20 ? 0.14 : 0.05;
    this._frameMsEma = this._frameMsEma * (1 - alpha) + deltaMs * alpha;
    this._sampleCount += 1;
    this._elapsedSinceChangeMs += deltaMs;

    // Wait for warm-up and hysteresis cooldown before changing tiers.
    if (this._sampleCount < 35 || this._elapsedSinceChangeMs < this._cooldownMs) {
      return;
    }

    const fps = 1000 / Math.max(1, this._frameMsEma);
    const downThreshold = this._isMobile ? 32 : 46;
    const upThreshold = this._isMobile ? 54 : 58;
    const currentIndex = TIER_ORDER.indexOf(this._tier);

    if (fps < downThreshold && currentIndex > 0) {
      this._tier = TIER_ORDER[currentIndex - 1];
      this._elapsedSinceChangeMs = 0;
      this._applyTier(this._tier);
    } else if (fps > upThreshold && currentIndex < TIER_ORDER.length - 1) {
      // Cap mobile automatic upgrades at 'high' to prevent battery/thermal thrashing.
      const maxIndex = this._isMobile ? TIER_ORDER.indexOf('high') : TIER_ORDER.length - 1;
      if (currentIndex < maxIndex) {
        this._tier = TIER_ORDER[currentIndex + 1];
        this._elapsedSinceChangeMs = 0;
        this._applyTier(this._tier);
      }
    }
  }

  /** Read-only snapshot for diagnostics and HUD telemetry. */
  getSnapshot(): QualitySnapshot {
    const profile = TIER_PROFILES[this._tier];
    const shadowsEnabled = this._forceDisableShadowsAndIbl ? false : profile.shadowsEnabled;
    return {
      tier: this._tier,
      fpsEma: Math.round((1000 / Math.max(1, this._frameMsEma)) * 10) / 10,
      frameMsEma: Math.round(this._frameMsEma * 100) / 100,
      viewResolution: this._currentResolution,
      shadowQuality: profile.shadowQuality,
      shadowFilter: this._shadowFilter,
      shadowsEnabled,
      particleBudget01: this.particleBudget01,
      reducedMotion: this.reducedMotion,
      supportsFloatColorBuffer: this._supportsFloatColorBuffer,
    };
  }

  /** Clean up media query listeners and references. */
  dispose(): void {
    if (this._mediaQuery && this._mediaListener) {
      this._mediaQuery.removeEventListener('change', this._mediaListener);
    }
    this._mediaQuery = null;
    this._mediaListener = null;
    this._boundView = null;
    this._boundKeyLight = null;
  }

  private _computeTargetResolution(tier: QualityTier): number {
    const dpr =
      typeof window !== 'undefined' && typeof window.devicePixelRatio === 'number'
        ? Math.min(Math.max(window.devicePixelRatio, 1), 2)
        : 1;
    const cap = TIER_PROFILES[tier].maxResolution;
    return Math.round(Math.min(dpr, cap) * 100) / 100;
  }

  private _applyTier(tier: QualityTier): void {
    const profile = TIER_PROFILES[tier];
    this._currentResolution = this._computeTargetResolution(tier);

    if (this._boundView && !this._boundView.destroyed) {
      this._boundView.resolution = this._currentResolution;
      this._boundView.shadowQuality = profile.shadowQuality;
    }
    if (this._boundKeyLight && !this._boundKeyLight.destroyed) {
      this._boundKeyLight.castShadow = this._forceDisableShadowsAndIbl
        ? false
        : profile.shadowsEnabled;
    }
  }
}
