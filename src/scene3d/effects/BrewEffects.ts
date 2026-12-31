/**
 * BeanTelligence — Complete Sculptural Meshy Gooseneck Kettle + Calibrated Pour Stream + Steam (`@pixi/3d@0.2.1`)
 *
 * ZERO floating severed spouts!
 * - Preloads & mounts our optimized 131 KB Meshy sculptural Matte-Charcoal,
 *   Walnut & Brass Gooseneck Pour-Over Kettle (`public/models/kettle.glb`).
 * - Dual-Mode Choreography:
 *     1. Front Door (`bar-welcome`): Rests proudly center-right on the brushed-brass
 *        bar coaster (`WELCOME_KETTLE_ANCHOR`) curving its swan-neck spout toward
 *        the steaming Coral-Tangerine tasting cup; subtly responds to `barIntentFocus`.
 *     2. Brew Studio (`brew`): Rests on its right-side cork & brass coaster during idle;
 *        lifts smoothly along a natural pour arc, tilts forward around center-of-mass,
 *        and emits a crystal water `RibbonGeometry` stream from its vertex-measured
 *        pouring lip (`-0.974 * halfW, +0.535 * halfH`) with `< 2mm` alignment!
 * - Drives warm backlit GPU `ParticleSystem3D` steam wisps (`autoUpdate: false`)
 *   above Screen 1's steaming Coral-Tangerine cup AND Brew Studio's hot coffee bed!
 */

import {
  Container3D,
  FlatMaterial,
  Material3D,
  Mesh3D,
  Model3D,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from '@pixi/3d';
import type { Scene3DSource, ShaderBit } from '@pixi/3d';
import {
  ConeShape,
  ParticleSystem3D,
  RibbonGeometry,
} from '@pixi/3d/extras';
import { Assets, Texture } from 'pixi.js';
import type { Ticker } from 'pixi.js';
import { WELCOME_KETTLE_ANCHOR, WELCOME_V60_ANCHOR } from '../environment/sunlitStudio.ts';
import {
  createLatheGeometry,
  createTubeAlongCurveGeometry,
  sampleCatmullRom3D,
} from '../geometry/lathe.ts';
import type { MobileStudioMaterialRegistry } from '../materials/mobileStudioMaterial.ts';
import { SUNLIT_PALETTE } from '../sceneTypes.ts';
import type {
  ActiveBrewStepKind,
  BarIntentFocus,
  BrewMethodId,
  BrewTechniqueId,
  InstrumentMotionCue,
  PourTrajectoryKind,
  Scene3DPhase,
} from '../sceneTypes.ts';

export interface BrewEffectsUpdateParams {
  readonly ticker: Ticker;
  readonly timeSec: number;
  readonly methodId?: BrewMethodId;
  readonly phase: Scene3DPhase;
  readonly pourFlow01: number;
  readonly waterLevel01?: number;
  readonly bloom01?: number;
  readonly tempC: number;
  readonly particleBudget01: number;
  readonly reducedMotion: boolean;
  /** True in Brew Studio (`brew`); false on Front Door (`bar-welcome`) where kettle rests at hero dock. */
  readonly isBrewMode: boolean;
  /** Subtle Front Door hover focus (`'none' | 'home-brew' | 'coffee-shop'`). */
  readonly barIntentFocus: BarIntentFocus;
  /** World-space origin above vessel where water stream should enter. */
  readonly pourTargetWorld: { readonly x: number; readonly y: number; readonly z: number };
  /** Exact world-space rim height & horizontal clearance envelope (`BT-040`). */
  readonly pourClearanceWorld: {
    readonly topRimWorldY: number;
    readonly rightExtentX: number;
    readonly rimOuterRadius?: number;
  };
  /** Safe concentric pour spiral radius inside the vessel mouth. */
  readonly pourSpiralRadius: number;
  /** Active brew technique ID (e.g. `osmotic_flow` switches open cones to a CENTER dime bullseye). */
  readonly techniqueId?: BrewTechniqueId;
  /** True when `#/brew`'s 1-tap `Drawdown Slow / Stalling?` rescue is active (`BT-162`): forces CENTER dime bullseye & skips swirl arcs. */
  readonly stallRescueActive?: boolean;
  /** Explicit step choreography kind (`BT-164`) overriding spiral vs center vs steep/drain/swirl cues. */
  readonly activeStepKind?: ActiveBrewStepKind;
  /** Physically true 3D pour trajectory geometry (`BT-186`). */
  readonly pourTrajectory?: PourTrajectoryKind;
  /** Normalized maximum pour radius fraction of inner coffee bed `R_bed` (`BT-186`, e.g. `0.88`, `0.58`, `0.15`). */
  readonly pourRadiusMax01?: number;
  /** Optional active step progress `[0..1]` synchronizing live kettle spout & stream sweep (`BT-186`). */
  readonly stepProgress01?: number;
  /** Target pour height in cm above the slurry (`BT-176`: `3 cm` low gentle vs `11 cm` high Gagné agitation). */
  readonly pourHeightCm?: number | null;
  /** Explicit kettle retraction flag (`BT-176`: tilts kettle upright & retracts out-of-frame on rest/degas/drain). */
  readonly kettleRetracted?: boolean;
  /** Explicit interactive 3D barista instrument motion cue (`BT-176`). */
  readonly instrumentMotionCue?: InstrumentMotionCue;
  /** World Y base of the active brew vessel (scale deck or walnut tabletop) for valve/tool anchoring. */
  readonly vesselBaseY?: number;
  /** World-space origin where warm steam rises from (welcome cup or hot brewer). */
  readonly steamOriginWorld: { readonly x: number; readonly y: number; readonly z: number };
  /** False for Espresso/Siphon/Moka/Cold Brew where gooseneck kettle stays resting on counter. */
  readonly usesGooseneckPour: boolean;
  /** Optional post-pour cooling cup temperature in °F (`Sprint 15 TRPM5`: `130-145°F` relaxes steam & lights golden sweet-spot rim shimmer). */
  readonly postPourCoolingTempF?: number | null;
  /** Optional `#/` Front Door scaled pour target when staging a non-V60 open-top dripper (`Chemex`, `Kalita`, `Switch`, `Origami`, etc.) (`Sprint 15`). */
  readonly welcomeCustomPourTarget?: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly rimY: number;
  } | null;
  /** True on `#/` when a self-contained countertop machine (`Philips 5500`, `xBloom`, `Flair 58`, etc.) is staged so the gooseneck kettle hides cleanly (`Sprint 15`). */
  readonly welcomeHideKettle?: boolean;
}

export interface PourImpactPoint {
  readonly localX: number;
  readonly localZ: number;
  /** Active `#/` Front Door cyclic pour-over blend (`[0..1]`, `BT-177`). */
  readonly welcomePour01?: number;
  /** Active `#/` Front Door V60 server fill cycle (`[0..1]`, `BT-177`). */
  readonly welcomeServerFill01?: number;
}

const STREAM_POINT_COUNT = 22;
const KETTLE_TARGET_HEIGHT = 1.06;
const WELCOME_KETTLE_SCALE = 0.48;

/**
 * Exact vertex-measured tilted kettle clearance constants from `kettle_raw.glb`
 * (scaled to `KETTLE_TARGET_HEIGHT = 1.06`, max tilt `0.44 rad`):
 * - Lowest belly/neck vertex sits `0.635` below pivot Y -> guarantees `kettleBodyWorldMinY >= topRimY + 0.085`!
 * - Resting spout tip extends `0.84` left of rest X -> guarantees `>= 0.09` idle daylight gap from any handle!
 */
const KETTLE_TILTED_BOTTOM_OFFSET = 0.635;
const KETTLE_SPOUT_LEFT_REACH = 0.87;
const KETTLE_IDLE_SPOUT_REACH = 0.85;
const KETTLE_MIN_RIM_CLEARANCE = 0.09;
const KETTLE_MIN_IDLE_GAP = 0.16;

/** Exact measured inner open-cone coaching plane radius `R_bed` per brewer (`BT-186` / `BT-192.1`). */
const VESSEL_BED_RADIUS: Partial<Record<BrewMethodId, number>> = {
  v60: 0.56,
  switch: 0.58,
  clever: 0.56,
  chemex: 0.56,
  kalita: 0.52,
  press: 0.50,
  siphon: 0.42,
  phin: 0.38,
  origami: 0.44,
  april: 0.40,
  orea_v4: 0.36,
  fellow_stagg_x: 0.36,
  timemore_b75: 0.34,
  nextlevel_pulsar: 0.35,
  aeropress: 0.29,
  cafec_deep_27: 0.25,
  ceado_hoop: 0.374, // 1.15 * 0.374 = 0.430 -> dead-center of outer terracotta water moat!
};

function resolveCoffeeBedRadius(methodId?: BrewMethodId, rimOuterRadius?: number): number {
  if (methodId && typeof VESSEL_BED_RADIUS[methodId] === 'number') {
    return VESSEL_BED_RADIUS[methodId]!;
  }
  return Math.max(0.22, (rimOuterRadius ?? 0.65) * 0.56);
}

/** Resolves the canonical `BT-186` 3D pour trajectory with full backward-compatible fallbacks. */
function resolvePourTrajectory(params: BrewEffectsUpdateParams): PourTrajectoryKind {
  if (params.stallRescueActive) return 'center_column';
  if (params.pourTrajectory && params.pourTrajectory !== 'none') {
    return params.pourTrajectory;
  }
  if (params.methodId === 'ceado_hoop') return 'outer_moat';
  if (params.methodId === 'april') return 'circle_to_center';
  if (params.methodId === 'nextlevel_pulsar') return 'dispersion_screen';
  if (
    params.activeStepKind === 'pour_center' ||
    params.techniqueId === 'osmotic_flow' ||
    params.techniqueId === 'gagne_zero_bypass'
  ) {
    return 'center_column';
  }
  return 'full_spiral';
}

/** Smooth S-hook inward curve from `(0.78, 0)` to `(0, 0)` in unit `R_bed` space for Patrik Rolf / April `circle_to_center`. */
const CIRCLE_TO_CENTER_HOOK_POINTS = sampleCatmullRom3D(
  [
    { x: 0.78, y: 0.012, z: 0.0 },
    { x: 0.66, y: 0.012, z: 0.34 },
    { x: 0.38, y: 0.012, z: 0.32 },
    { x: 0.16, y: 0.012, z: 0.12 },
    { x: 0.0, y: 0.012, z: 0.0 },
  ],
  8,
);

function sampleUnitHookPoint(t: number): { readonly x: number; readonly z: number } {
  const clamped = Math.max(0, Math.min(1, t));
  const idxF = clamped * (CIRCLE_TO_CENTER_HOOK_POINTS.length - 1);
  const i0 = Math.floor(idxF);
  const i1 = Math.min(CIRCLE_TO_CENTER_HOOK_POINTS.length - 1, i0 + 1);
  const frac = idxF - i0;
  const p0 = CIRCLE_TO_CENTER_HOOK_POINTS[i0];
  const p1 = CIRCLE_TO_CENTER_HOOK_POINTS[i1];
  return {
    x: p0.x + (p1.x - p0.x) * frac,
    z: p0.z + (p1.z - p0.z) * frac,
  };
}

/** Computes collision-free world-space kettle rest X for a brewer's right handle extent. */
export function computeKettleBrewRestX(rightExtentX: number): number {
  return Math.max(1.76, rightExtentX + KETTLE_IDLE_SPOUT_REACH + KETTLE_MIN_IDLE_GAP);
}

/** Computes collision-free world-space kettle pour pivot `(x, y)` strictly above `topRimWorldY` (`BT-040` / `BT-176`),
 *  physically raising/lowering the spout for `3 cm` low gentle vs. `11 cm` high Gagné laminar agitation pours! */
export function computeKettlePourPivot(
  hitX: number,
  hitY: number,
  topRimWorldY: number,
  pourHeightCm?: number | null,
): { readonly x: number; readonly y: number } {
  const minSafePivotY = topRimWorldY + KETTLE_TILTED_BOTTOM_OFFSET + KETTLE_MIN_RIM_CLEARANCE;
  const cm = typeof pourHeightCm === 'number' && Number.isFinite(pourHeightCm) ? pourHeightCm : 6;
  const heightNorm = Math.max(0, Math.min(1, (cm - 2) / 10)); // 3cm -> 0.10, 6cm -> 0.40, 11cm -> 0.90
  const heightLift = heightNorm * 0.62; // 3cm -> +0.06 (low gentle), 11cm -> +0.56 (visibly tall laminar!)
  return {
    x: hitX + KETTLE_SPOUT_LEFT_REACH + 0.015,
    y: Math.max(hitY + 0.66, minSafePivotY) + heightLift,
  };
}

/** Module-level singleton preload cache for `public/models/kettle.glb` (131 KB). */
let cachedKettleSource: Scene3DSource | null = null;
let cachedKettlePromise: Promise<Scene3DSource | null> | null = null;

function resolveKettleModelUrl(): string {
  const base =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env?.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}models/kettle.glb`;
}

/** Preloads our 131 KB Meshy Gooseneck Kettle GLB eagerly on app startup. */
export function preloadKettleModel(url = resolveKettleModelUrl()): Promise<void> {
  if (cachedKettleSource) {
    return Promise.resolve();
  }
  if (!cachedKettlePromise) {
    cachedKettlePromise = Assets.load<Scene3DSource>(url)
      .then((source) => {
        cachedKettleSource = source;
        return source;
      })
      .catch(() => {
        cachedKettlePromise = null;
        return null;
      });
  }
  return cachedKettlePromise.then(() => undefined);
}

/** Soft curling sunlit steam cloud texture (shimmers crisply against the honed dark-slate café arch!). */
function createSteamWispTexture(): Texture | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0, 'rgba(255, 246, 224, 0.74)');
  grad.addColorStop(0.42, 'rgba(252, 241, 218, 0.42)');
  grad.addColorStop(0.76, 'rgba(248, 238, 220, 0.14)');
  grad.addColorStop(1, 'rgba(246, 243, 236, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

/**
 * Dual WGSL + GLSL `@pixi/3d` `ShaderBit` animating falling specular laminar streaks
 * & crisp glossy Fresnel edges along `RibbonGeometry`'s `vUV.x` (arc length) and `vUV.y` (width).
 */
const flowingWaterStreamBit: ShaderBit = {
  name: 'beantelligenceFlowingWaterStream',
  bindings: {
    material: {
      flowSpeed: 'f32',
      flowIntensity: 'f32',
    },
  },
  gpu: {
    fragment: {
      material: /* wgsl */ `{
        let edge = abs(input.vUV.y - 0.5) * 2.0;
        let band1 = 0.5 + 0.5 * sin(input.vUV.x * 26.0 - global.uTime * material.flowSpeed);
        let band2 = 0.5 + 0.5 * sin(input.vUV.x * 50.0 - global.uTime * (material.flowSpeed * 1.48) + input.vUV.y * 5.2);
        let streak = (band1 * 0.62 + band2 * 0.38) * (1.0 - edge * 0.45);
        let fres = edge * edge;
        albedo = mix(vec3<f32>(0.50, 0.80, 0.94), vec3<f32>(0.97, 0.99, 1.0), clamp(streak * 0.72 + fres * 0.58, 0.0, 1.0));
        emissive += vec3<f32>(0.86, 0.96, 1.0) * (streak * 0.34 + fres * 0.28) * material.flowIntensity;
        alpha *= smoothstep(1.0, 0.76, edge) * (0.72 + streak * 0.28);
      }`,
    },
  },
  gl: {
    fragment: {
      material: /* glsl */ `{
        float edge = abs(vUV.y - 0.5) * 2.0;
        float band1 = 0.5 + 0.5 * sin(vUV.x * 26.0 - uTime * material.flowSpeed);
        float band2 = 0.5 + 0.5 * sin(vUV.x * 50.0 - uTime * (material.flowSpeed * 1.48) + vUV.y * 5.2);
        float streak = (band1 * 0.62 + band2 * 0.38) * (1.0 - edge * 0.45);
        float fres = edge * edge;
        albedo = mix(vec3(0.50, 0.80, 0.94), vec3(0.97, 0.99, 1.0), clamp(streak * 0.72 + fres * 0.58, 0.0, 1.0));
        emissive += vec3(0.86, 0.96, 1.0) * (streak * 0.34 + fres * 0.28) * material.flowIntensity;
        alpha *= smoothstep(1.0, 0.76, edge) * (0.72 + streak * 0.28);
      }`,
    },
  },
};

/** Grounded radial AO contact shadow disc under the Brew Studio kettle coaster (`BT-080`). */
function createCoasterShadowTexture(): Texture | null {
  if (typeof document === 'undefined') return null;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
  grad.addColorStop(0, 'rgba(28, 22, 16, 0.48)');
  grad.addColorStop(0.5, 'rgba(34, 28, 20, 0.22)');
  grad.addColorStop(0.84, 'rgba(42, 34, 26, 0.05)');
  grad.addColorStop(1, 'rgba(42, 34, 26, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

export class BrewEffects {
  readonly root: Container3D;

  private readonly _kettleGroup: Container3D;
  private readonly _kettlePivot: Container3D;
  private readonly _coasterGroup: Container3D;
  private _kettleModel: Model3D | null = null;
  private _kettleStandInGroup: Container3D | null = null;
  private _kettleClonedMats: Array<{ destroy(): void }> = [];
  private _kettleWelcomeModelMats: Array<Material3D | FlatMaterial> = [];
  private _kettleBrewObsidianMat: Material3D | null = null;
  private _kettleUsingBrewMat = false;
  private _kettleLoaded = false;
  private _mobileRegistry: MobileStudioMaterialRegistry | null = null;
  private _disposed = false;

  /**
   * Exact pouring-lip coordinates inside `_kettlePivot` measured directly from
   * `kettle_raw.glb` leftmost spout vertices (`halfFracs: [-0.974, +0.535, -0.01]`).
   */
  private readonly _spoutTipLocal = new Vector3(-0.82, 0.28, -0.004);
  private readonly _spoutTipWorld = new Vector3();

  private readonly _streamRibbon: RibbonGeometry;
  private readonly _streamMesh: Mesh3D;
  private readonly _streamMat: Material3D;
  private readonly _welcomeStreamRibbon: RibbonGeometry;
  private readonly _welcomeStreamMesh: Mesh3D;
  private readonly _welcomeStreamMat: Material3D;
  private readonly _streamPoints = new Float32Array(STREAM_POINT_COUNT * 3);
  private readonly _welcomeStreamPoints = new Float32Array(STREAM_POINT_COUNT * 3);

  /** Expanding concentric dual-phase ripple rings right where the pour stream hits the coffee slurry! */
  private readonly _rippleMesh: Mesh3D;
  private readonly _rippleMat: Material3D;
  private readonly _rippleMeshOuter: Mesh3D;
  private readonly _rippleMatOuter: Material3D;

  /** Live 3D Barista Pour-Target Coaching Ring & 6 Physically True `BT-186` Unit-`R_bed` Pour Trajectories. */
  private readonly _guideGroup: Container3D;
  private readonly _guideOuterRingMesh: Mesh3D;
  private readonly _guideOuterRingMat: Material3D;
  private readonly _guideSpiralContainer: Container3D;
  private readonly _guideSpiralCurveMesh: Mesh3D;
  private readonly _guideSpiralCurveMat: Material3D;
  private readonly _guideSpiralArrowMat: Material3D;
  private readonly _guideStartDotGroup: Container3D;
  private readonly _guideStartCoreMat: Material3D;
  private readonly _guideStartHaloMat: Material3D;
  private readonly _guideMidWaveMesh: Mesh3D;
  private readonly _guideMidWaveMat: Material3D;
  private readonly _guideInnerRingMesh: Mesh3D;
  private readonly _guideInnerRingMat: Material3D;
  private readonly _guideCenterDimeMesh: Mesh3D;
  private readonly _guideCenterDimeMat: Material3D;
  private readonly _guideBeadMesh: Mesh3D;
  private readonly _guideBeadMat: Material3D;

  /** `BT-186` Dedicated Unit-Radius (`R_bed = 1.0`) 3D Top-View Trajectory Assemblies. */
  private readonly _trajNoBypassRimGroup: Container3D;
  private readonly _trajNoBypassRimMat: Material3D;
  private readonly _trajModSpiralGroup: Container3D;
  private readonly _trajModSpiralCurveContainer: Container3D;
  private readonly _trajModSpiralMat: Material3D;
  private readonly _trajModQuietRefMat: Material3D;
  private readonly _trajCircleToCenterGroup: Container3D;
  private readonly _trajCircleMat: Material3D;
  private readonly _trajCenterColumnGroup: Container3D;
  private readonly _trajCenterInwardMat: Material3D;
  private readonly _trajOuterMoatGroup: Container3D;
  private readonly _trajOuterMoatMat: Material3D;
  private readonly _trajDispersionGroup: Container3D;
  private readonly _trajDispersionMat: Material3D;

  /** `BT-176` Interactive 3D Barista Instrument Coaching Overlays & Sculpted Tools. */
  private readonly _heightDatumGroup: Container3D;
  private readonly _heightDatumRodMesh: Mesh3D;
  private readonly _heightDatumTopTick: Mesh3D;
  private readonly _heightDatumMidTickA: Mesh3D;
  private readonly _heightDatumMidTickB: Mesh3D;
  private readonly _heightDatumMat: Material3D;

  private readonly _valveChevronGroup: Container3D;
  private readonly _valveArrowPivot: Container3D;
  private readonly _valveChevronMat: Material3D;
  private readonly _valvePulseRingMesh: Mesh3D;
  private readonly _valvePulseRingMat: Material3D;

  private readonly _stirSpoonGroup: Container3D;
  private readonly _tamperGroup: Container3D;
  private readonly _bodySwirlGroup: Container3D;
  private readonly _bodySwirlMat: Material3D;
  private readonly _bodyShakeGroup: Container3D;
  private readonly _bodyShakeMat: Material3D;

  /** `Sprint 15` Post-Pour `TRPM5` (`130°F–145°F`) Peak Sweetness warm golden cup-rim shimmer halo. */
  private readonly _trpm5SweetSpotGroup: Container3D;
  private readonly _trpm5OuterRingMesh: Mesh3D;
  private readonly _trpm5InnerRingMesh: Mesh3D;
  private readonly _trpm5HaloMat: Material3D;

  /** Rotating twin directional swirl/steep/drawdown arc cue (`Milestone 4`). */
  private readonly _swirlArcGroup: Container3D;
  private readonly _swirlArcMat: Material3D;
  private readonly _swirlHeadMat: Material3D;

  /** Glistening golden-crema CO₂ bloom degas micro-bubbles & crust swell dome (`Milestone 4`). */
  private readonly _bloomBubbleGroup: Container3D;
  private readonly _bloomDomeMesh: Mesh3D;
  private readonly _bloomDomeMat: Material3D;
  private readonly _bloomBubbleMat: Material3D;
  private readonly _bloomBubbles: ReadonlyArray<{
    readonly mesh: Mesh3D;
    readonly angle: number;
    readonly radiusFrac: number;
    readonly baseScale: number;
    readonly phaseOffset: number;
    readonly speed: number;
  }>;

  private readonly _steamSystem: ParticleSystem3D | null;
  private readonly _steamTexture: Texture | null;
  private readonly _coasterShadowTexture: Texture | null;

  private readonly _disposableGeos: Array<{ destroy(destroyBuffers?: boolean): void }> = [];
  private readonly _disposableMats: Array<{ destroy(): void }> = [];

  /** Smooth blend `[0..1]`: 0 = resting on Brew Studio coaster, 1 = actively pouring above brewer. */
  private _pourPose01 = 0;

  /** Smooth intent highlight lift `[0..1]` when Front Door hovers `Make Coffee`. */
  private _welcomeFocus01 = 0;

  /** Baseline rest position of the complete kettle on the right side of the Brew Studio bar. */
  private _brewRestX = 2.08;
  private readonly _brewRestY = 0.562; // Base radius 0.394 sits cleanly at y = 0.032 on coaster
  private readonly _brewRestZ = -0.14;

  /** Last known mode/vessel state so async `kettle.glb` arrival ALWAYS snaps cleanly to its coaster (BT-048)! */
  private _lastIsBrewMode = false;
  private _lastUsesGooseneckPour = true;
  private _lastRightExtentX = 1.07;

  constructor(parent: Container3D) {
    this.root = new Container3D({ label: 'brewEffectsRoot', parent });

    // 1. Brew Studio Kettle Resting Coaster (sized 0.48 to hug exact 0.394 kettle base!)
    this._coasterGroup = new Container3D({
      label: 'kettleCoaster',
      position: { x: this._brewRestX, y: 0.002, z: this._brewRestZ },
      parent: this.root,
    });
    const coasterGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.46, y: 0 },
        { r: 0.48, y: 0.022 },
        { r: 0.45, y: 0.032 },
        { r: 0, y: 0.032 },
      ],
      radialSegments: 44,
    });
    const slateCoasterMat = new Material3D({
      baseColor: 0x2b2724, // Honed matte dark espresso-basalt coaster
      roughness: 0.80,
      metallic: 0,
      ior: 1.38,
      specular: { factor: 0.20, color: 0xfff2e4 },
    });
    const brassRingGeo = new TorusGeometry({
      radius: 0.47,
      tube: 0.01,
      radialSegments: 10,
      tubularSegments: 44,
    });
    const brassMat = new Material3D({
      baseColor: SUNLIT_PALETTE.brushedBrass,
      metallic: 0.94,
      roughness: 0.22,
    });
    this._disposableGeos.push(coasterGeo, brassRingGeo);
    this._disposableMats.push(slateCoasterMat, brassMat);

    this._coasterShadowTexture = createCoasterShadowTexture();
    if (this._coasterShadowTexture) {
      const cShadowGeo = new PlaneGeometry({ width: 1.24, height: 1.24 });
      const cShadowMat = new FlatMaterial({
        baseColorTexture: this._coasterShadowTexture,
        alphaMode: 'blend',
        alpha: 0.88,
        fog: false,
      });
      this._disposableGeos.push(cShadowGeo);
      this._disposableMats.push(cShadowMat);
      new Mesh3D({
        label: 'kettleCoasterContactShadow',
        geometry: cShadowGeo,
        material: cShadowMat,
        rotation: { x: -Math.PI / 2, y: 0, z: 0 },
        position: { x: 0, y: 0.001, z: 0 },
        castShadow: false,
        receiveShadow: false,
        parent: this._coasterGroup,
      });
    }

    new Mesh3D({ label: 'kettleSlateCoaster', geometry: coasterGeo, material: slateCoasterMat, castShadow: true, receiveShadow: true, parent: this._coasterGroup });
    new Mesh3D({
      label: 'kettleCoasterBrassRim',
      geometry: brassRingGeo,
      material: brassMat,
      position: { x: 0, y: 0.025, z: 0 },
      parent: this._coasterGroup,
    });

    // 2. Complete Tilting Meshy Gooseneck Kettle Container (pivots cleanly around center of mass!)
    this._kettleGroup = new Container3D({ label: 'kettleRootGroup', parent: this.root });
    this._kettlePivot = new Container3D({
      label: 'gooseneckKettlePivot',
      position: { x: WELCOME_KETTLE_ANCHOR.x, y: 0.6, z: WELCOME_KETTLE_ANCHOR.z },
      rotation: { x: 0, y: -0.24, z: 0 },
      parent: this._kettleGroup,
    });

    // 3. Dynamic Ballistic Parabolic Pour Stream (`RibbonGeometry`, zero alloc per frame)
    const widths = new Float32Array(STREAM_POINT_COUNT);
    for (let i = 0; i < STREAM_POINT_COUNT; i++) {
      const t = i / (STREAM_POINT_COUNT - 1);
      widths[i] = 0.038 * (1 - 0.3 * t) + (t > 0.88 ? (t - 0.88) * 0.14 : 0);
    }

    this._streamRibbon = new RibbonGeometry({
      points: this._streamPoints,
      width: widths,
      widthUnits: 'world',
      dynamic: true,
    });
    this._streamMat = new Material3D({
      baseColor: 0x9cd8f4,
      roughness: 0.02,
      metallic: 0.06,
      alphaMode: 'blend',
      alpha: 0.90,
      specular: { factor: 1.0, color: 0xffffff },
      clearcoat: { factor: 1.0, roughness: 0.015 },
      emissive: { color: 0xe6f8ff, strength: 0.22 },
      extraBits: [flowingWaterStreamBit],
    });
    this._streamMat.data.flowSpeed = 18.0;
    this._streamMat.data.flowIntensity = 1.0;
    this._disposableGeos.push(this._streamRibbon);
    this._disposableMats.push(this._streamMat);

    this._streamMesh = new Mesh3D({
      label: 'gooseneckWaterStream',
      geometry: this._streamRibbon,
      material: this._streamMat,
      castShadow: false,
      receiveShadow: false,
      visible: false,
      parent: this.root,
    });

    // 3a-ii. `BT-190 #4` Thicker (`2.8×`) Luminous Warm Golden-Amber Pour Stream strictly for `#/` Home Start Stage!
    const welcomeWidths = new Float32Array(STREAM_POINT_COUNT);
    for (let i = 0; i < STREAM_POINT_COUNT; i++) {
      const t = i / (STREAM_POINT_COUNT - 1);
      welcomeWidths[i] = 0.068 * (1 - 0.28 * t) + (t > 0.85 ? (t - 0.85) * 0.20 : 0);
    }
    this._welcomeStreamRibbon = new RibbonGeometry({
      points: this._welcomeStreamPoints,
      width: welcomeWidths,
      widthUnits: 'world',
      dynamic: true,
    });
    this._welcomeStreamMat = new Material3D({
      baseColor: 0xf5b142,
      roughness: 0.06,
      metallic: 0.04,
      alphaMode: 'blend',
      alpha: 0.96,
      doubleSided: true,
      specular: { factor: 1.0, color: 0xfff5d8 },
      clearcoat: { factor: 1.0, roughness: 0.03 },
      emissive: { color: 0xffc858, strength: 1.05 },
    });
    this._disposableGeos.push(this._welcomeStreamRibbon);
    this._disposableMats.push(this._welcomeStreamMat);
    this._welcomeStreamMesh = new Mesh3D({
      label: 'welcomeGoldenPourStream',
      geometry: this._welcomeStreamRibbon,
      material: this._welcomeStreamMat,
      castShadow: false,
      receiveShadow: false,
      visible: false,
      parent: this.root,
    });
    this._welcomeStreamMesh.renderOrder = 9;

    // Dedicated sleek All-Matte-Obsidian Studio Kettle Material for `#/brew` (`BT-190 #1`: zero white sleeve cuff / flesh-brown arm illusion!)
    this._kettleBrewObsidianMat = new Material3D({
      baseColor: 0x222120,
      roughness: 0.56,
      metallic: 0.14,
      ior: 1.42,
      specular: { factor: 0.36, color: 0xfff5e8 },
    });
    this._disposableMats.push(this._kettleBrewObsidianMat);

    // 3b. Dual Phase-Staggered Concentric Surface Ripple Rings tracking the pour impact point!
    const rippleGeo = new TorusGeometry({
      radius: 0.16,
      tube: 0.011,
      radialSegments: 10,
      tubularSegments: 32,
    });
    this._rippleMat = new Material3D({
      baseColor: 0xf5e5ce,
      roughness: 0.08,
      alphaMode: 'blend',
      alpha: 0.68,
      clearcoat: { factor: 0.92, roughness: 0.04 },
      emissive: { color: 0xfff5e4, strength: 0.24 },
    });
    this._rippleMatOuter = this._rippleMat.clone({ alpha: 0.56 });
    this._disposableGeos.push(rippleGeo);
    this._disposableMats.push(this._rippleMat, this._rippleMatOuter);

    this._rippleMesh = new Mesh3D({
      label: 'pourImpactRipple',
      geometry: rippleGeo,
      material: this._rippleMat,
      visible: false,
      castShadow: false,
      receiveShadow: false,
      parent: this.root,
    });
    this._rippleMesh.renderOrder = 8;

    this._rippleMeshOuter = new Mesh3D({
      label: 'pourImpactRippleOuter',
      geometry: rippleGeo,
      material: this._rippleMatOuter,
      visible: false,
      castShadow: false,
      receiveShadow: false,
      parent: this.root,
    });
    this._rippleMeshOuter.renderOrder = 8;

    // 3b-ii. `Sprint 15` Post-Pour `TRPM5` (`130°F–145°F`) Peak Sweetness warm honey-gold rim shimmer!
    this._trpm5SweetSpotGroup = new Container3D({
      label: 'trpm5SweetSpotShimmerGroup',
      visible: false,
      parent: this.root,
    });
    const trpm5OuterGeo = new TorusGeometry({
      radius: 0.68,
      tube: 0.018,
      radialSegments: 12,
      tubularSegments: 56,
    });
    const trpm5InnerGeo = new TorusGeometry({
      radius: 0.56,
      tube: 0.013,
      radialSegments: 10,
      tubularSegments: 48,
    });
    this._trpm5HaloMat = new Material3D({
      baseColor: 0xffc94c,
      roughness: 0.14,
      metallic: 0.06,
      alphaMode: 'blend',
      alpha: 0.78,
      emissive: { color: 0xffb832, strength: 1.15 },
    });
    this._disposableGeos.push(trpm5OuterGeo, trpm5InnerGeo);
    this._disposableMats.push(this._trpm5HaloMat);
    this._trpm5OuterRingMesh = new Mesh3D({
      label: 'trpm5SweetSpotOuterShimmer',
      geometry: trpm5OuterGeo,
      material: this._trpm5HaloMat,
      castShadow: false,
      receiveShadow: false,
      parent: this._trpm5SweetSpotGroup,
    });
    this._trpm5OuterRingMesh.renderOrder = 11;
    this._trpm5InnerRingMesh = new Mesh3D({
      label: 'trpm5SweetSpotInnerShimmer',
      geometry: trpm5InnerGeo,
      material: this._trpm5HaloMat,
      position: { x: 0, y: 0.018, z: 0 },
      castShadow: false,
      receiveShadow: false,
      parent: this._trpm5SweetSpotGroup,
    });
    this._trpm5InnerRingMesh.renderOrder = 11;

    // 3c. Live 3D Barista Pour-Target Coaching Ring & Glowing Lead Bead (`BT-093`)
    this._guideGroup = new Container3D({
      label: 'pourCoachGuideGroup',
      visible: false,
      parent: this.root,
    });

    const guideOuterGeo = new TorusGeometry({
      radius: 0.26,
      tube: 0.017,
      radialSegments: 14,
      tubularSegments: 56,
    });
    this._guideOuterRingMat = new Material3D({
      baseColor: 0xe69830,
      roughness: 0.20,
      metallic: 0.08,
      alphaMode: 'blend',
      alpha: 0.90,
      emissive: { color: 0xffb342, strength: 1.05 },
    });
    this._guideOuterRingMesh = new Mesh3D({
      label: 'pourCoachOuterRing',
      geometry: guideOuterGeo,
      material: this._guideOuterRingMat,
      castShadow: false,
      receiveShadow: false,
      parent: this._guideGroup,
    });
    this._guideOuterRingMesh.renderOrder = 10;

    // -------------------------------------------------------------------------
    // `BT-186` Unit-Radius (`R_bed = 1.0`) Sculpted 3D Pour Trajectory Guides:
    // Every geometry below is built in unit coffee-bed space (`r = 0..1.0`) and
    // scaled by exact `R_bed` so `88%` spirals reach the TRUE outer coffee bed!
    // -------------------------------------------------------------------------

    // Shared unit-space sculpted directional arrowhead (`➤`, pointing +X)
    const unitArrowWingGeo = createTubeAlongCurveGeometry({
      path: [
        { x: -0.068, y: 0, z: -0.056 },
        { x: 0.076, y: 0, z: 0 },
        { x: -0.068, y: 0, z: 0.056 },
      ],
      radius: (t) => 0.017 + Math.sin(t * Math.PI) * 0.011,
      radialSegments: 8,
    });
    const unitArrowBarbGeo = createTubeAlongCurveGeometry({
      path: [
        { x: -0.052, y: 0, z: 0 },
        { x: 0.068, y: 0, z: 0 },
      ],
      radius: 0.017,
      radialSegments: 8,
    });
    this._guideSpiralArrowMat = new Material3D({
      baseColor: 0xfff9e6,
      roughness: 0.12,
      metallic: 0.04,
      alphaMode: 'blend',
      alpha: 0.98,
      emissive: { color: 0xffd25e, strength: 1.85 },
    });
    this._disposableGeos.push(unitArrowWingGeo, unitArrowBarbGeo);
    this._disposableMats.push(this._guideSpiralArrowMat);

    const mountUnitArrow = (
      parentNode: Container3D,
      label: string,
      px: number,
      pz: number,
      rotY: number,
      mat: Material3D,
      scale = 1.0,
      yOffset = 0.026,
    ): void => {
      const node = new Container3D({
        label,
        position: { x: px, y: yOffset, z: pz },
        rotation: { x: 0, y: rotY, z: 0 },
        scale: { x: scale, y: scale, z: scale },
        parent: parentNode,
      });
      new Mesh3D({
        label: `${label}_wing`,
        geometry: unitArrowWingGeo,
        material: mat,
        castShadow: false,
        receiveShadow: false,
        parent: node,
      }).renderOrder = 11;
      new Mesh3D({
        label: `${label}_barb`,
        geometry: unitArrowBarbGeo,
        material: mat,
        castShadow: false,
        receiveShadow: false,
        parent: node,
      }).renderOrder = 11;
    };

    // 1. FULL `88%` OUTWARD ARCHIMEDES SPIRAL (`3.75` full concentric turns `0.08 -> 0.88` + 6 tangent `➤` arrowheads!)
    this._guideSpiralContainer = new Container3D({
      label: 'pourCoachArchimedesSpiralGroup',
      visible: false,
      parent: this._guideGroup,
    });
    const fullSpiralPts: Array<{ x: number; y: number; z: number }> = [];
    const fullSpiralSteps = 136;
    const fullSpiralTurns = 3.75;
    for (let i = 0; i <= fullSpiralSteps; i++) {
      const u = i / fullSpiralSteps;
      const r = 0.08 + u * 0.80; // 0.08 -> 0.88 R_bed!
      const theta = u * fullSpiralTurns * Math.PI * 2;
      fullSpiralPts.push({
        x: Math.cos(theta) * r,
        y: 0.012,
        z: Math.sin(theta) * r,
      });
    }
    const guideSpiralCurveGeo = createTubeAlongCurveGeometry({
      path: fullSpiralPts,
      radius: (t) => 0.018 + t * 0.010,
      radialSegments: 8,
    });
    this._guideSpiralCurveMat = new Material3D({
      baseColor: 0xffba49,
      roughness: 0.16,
      metallic: 0.08,
      alphaMode: 'blend',
      alpha: 0.92,
      emissive: { color: 0xffa62b, strength: 1.32 },
    });
    this._guideSpiralCurveMesh = new Mesh3D({
      label: 'pourCoachArchimedesSpiral',
      geometry: guideSpiralCurveGeo,
      material: this._guideSpiralCurveMat,
      castShadow: false,
      receiveShadow: false,
      parent: this._guideSpiralContainer,
    });
    this._guideSpiralCurveMesh.renderOrder = 10;

    const fullArrowUs = [0.16, 0.32, 0.48, 0.64, 0.80, 0.94];
    const fullDThetaDu = fullSpiralTurns * Math.PI * 2;
    const fullDRDu = 0.80;
    for (let i = 0; i < fullArrowUs.length; i++) {
      const u = fullArrowUs[i];
      const r = 0.08 + u * fullDRDu;
      const theta = u * fullDThetaDu;
      const dx = fullDRDu * Math.cos(theta) - r * fullDThetaDu * Math.sin(theta);
      const dz = fullDRDu * Math.sin(theta) + r * fullDThetaDu * Math.cos(theta);
      mountUnitArrow(
        this._guideSpiralContainer,
        `fullSpiralArrow_${i}`,
        Math.cos(theta) * r,
        Math.sin(theta) * r,
        Math.atan2(-dz, dx),
        this._guideSpiralArrowMat,
        1.05,
      );
    }

    // Segmented `4 mm No-Bypass Rim Ring` at exact `0.95 R_bed` (`16` crisp amber-cream dashed arc segments!)
    this._trajNoBypassRimGroup = new Container3D({
      label: 'pourCoachNoBypassRimGroup',
      visible: false,
      parent: this._guideGroup,
    });
    this._trajNoBypassRimMat = new Material3D({
      baseColor: 0xf7dda2,
      roughness: 0.24,
      alphaMode: 'blend',
      alpha: 0.66,
      emissive: { color: 0xffd07a, strength: 0.65 },
    });
    this._disposableMats.push(this._trajNoBypassRimMat);
    const noBypassSegCount = 16;
    for (let s = 0; s < noBypassSegCount; s++) {
      const a0 = (s / noBypassSegCount) * Math.PI * 2 + 0.04;
      const a1 = ((s + 0.62) / noBypassSegCount) * Math.PI * 2;
      const segPts: Array<{ x: number; y: number; z: number }> = [];
      for (let k = 0; k <= 5; k++) {
        const a = a0 + (k / 5) * (a1 - a0);
        segPts.push({ x: Math.cos(a) * 0.95, y: 0.010, z: Math.sin(a) * 0.95 });
      }
      const segGeo = createTubeAlongCurveGeometry({ path: segPts, radius: 0.014, radialSegments: 6 });
      this._disposableGeos.push(segGeo);
      new Mesh3D({
        label: `noBypassRimDash_${s}`,
        geometry: segGeo,
        material: this._trajNoBypassRimMat,
        castShadow: false,
        receiveShadow: false,
        parent: this._trajNoBypassRimGroup,
      }).renderOrder = 10;
    }

    // 2. MODIFIED `58%` INNER-TWO-THIRDS SPIRAL (`2.25` turns `0.10 -> 0.58` + 4 `➤` arrowheads + quiet `0.88` outer reference ring!)
    this._trajModSpiralGroup = new Container3D({
      label: 'pourCoachModifiedSpiralGroup',
      visible: false,
      parent: this._guideGroup,
    });
    this._trajModSpiralCurveContainer = new Container3D({
      label: 'pourCoachModifiedSpiralCurveInner',
      parent: this._trajModSpiralGroup,
    });
    this._trajModSpiralMat = new Material3D({
      baseColor: 0xff9a38,
      roughness: 0.16,
      metallic: 0.06,
      alphaMode: 'blend',
      alpha: 0.94,
      emissive: { color: 0xff8a24, strength: 1.38 },
    });
    this._trajModQuietRefMat = new Material3D({
      baseColor: 0xd6e8dd,
      roughness: 0.28,
      alphaMode: 'blend',
      alpha: 0.42,
      emissive: { color: 0x9fd8ba, strength: 0.45 },
    });
    this._disposableMats.push(this._trajModSpiralMat, this._trajModQuietRefMat);

    const modPts: Array<{ x: number; y: number; z: number }> = [];
    const modSteps = 84;
    const modTurns = 2.25;
    for (let i = 0; i <= modSteps; i++) {
      const u = i / modSteps;
      const r = 0.10 + u * 0.48; // 0.10 -> 0.58 R_bed!
      const theta = u * modTurns * Math.PI * 2;
      modPts.push({ x: Math.cos(theta) * r, y: 0.012, z: Math.sin(theta) * r });
    }
    const modCurveGeo = createTubeAlongCurveGeometry({
      path: modPts,
      radius: (t) => 0.020 + t * 0.010,
      radialSegments: 8,
    });
    this._disposableGeos.push(modCurveGeo);
    new Mesh3D({
      label: 'modifiedSpiralRibbon',
      geometry: modCurveGeo,
      material: this._trajModSpiralMat,
      castShadow: false,
      receiveShadow: false,
      parent: this._trajModSpiralCurveContainer,
    }).renderOrder = 10;

    const modArrowUs = [0.22, 0.46, 0.70, 0.92];
    const modDThetaDu = modTurns * Math.PI * 2;
    const modDRDu = 0.48;
    for (let i = 0; i < modArrowUs.length; i++) {
      const u = modArrowUs[i];
      const r = 0.10 + u * modDRDu;
      const theta = u * modDThetaDu;
      const dx = modDRDu * Math.cos(theta) - r * modDThetaDu * Math.sin(theta);
      const dz = modDRDu * Math.sin(theta) + r * modDThetaDu * Math.cos(theta);
      mountUnitArrow(
        this._trajModSpiralCurveContainer,
        `modSpiralArrow_${i}`,
        Math.cos(theta) * r,
        Math.sin(theta) * r,
        Math.atan2(-dz, dx),
        this._guideSpiralArrowMat,
        1.0,
      );
    }
    // Faint quiet outer reference ring at `0.88 R_bed` contrasting untouched outer `58%..88%` bed wall!
    for (let s = 0; s < 16; s++) {
      const a0 = (s / 16) * Math.PI * 2 + 0.05;
      const a1 = ((s + 0.56) / 16) * Math.PI * 2;
      const segPts: Array<{ x: number; y: number; z: number }> = [];
      for (let k = 0; k <= 4; k++) {
        const a = a0 + (k / 4) * (a1 - a0);
        segPts.push({ x: Math.cos(a) * 0.88, y: 0.008, z: Math.sin(a) * 0.88 });
      }
      const refGeo = createTubeAlongCurveGeometry({ path: segPts, radius: 0.013, radialSegments: 6 });
      this._disposableGeos.push(refGeo);
      new Mesh3D({
        label: `modQuietOuterRef_${s}`,
        geometry: refGeo,
        material: this._trajModQuietRefMat,
        castShadow: false,
        receiveShadow: false,
        parent: this._trajModSpiralGroup,
      }).renderOrder = 10;
    }

    // 3. `circle_to_center` (Patrik Rolf / April Hybrid): Bold `0.78 R_bed` outer wetting circle + S-hook -> `● CENTER`!
    this._trajCircleToCenterGroup = new Container3D({
      label: 'pourCoachCircleToCenterGroup',
      visible: false,
      parent: this._guideGroup,
    });
    this._trajCircleMat = new Material3D({
      baseColor: 0xffc045,
      roughness: 0.16,
      metallic: 0.08,
      alphaMode: 'blend',
      alpha: 0.94,
      emissive: { color: 0xffb32c, strength: 1.42 },
    });
    this._disposableMats.push(this._trajCircleMat);

    const outerCircleGeo = new TorusGeometry({
      radius: 0.78,
      tube: 0.025,
      radialSegments: 12,
      tubularSegments: 64,
    });
    const hookGeo = createTubeAlongCurveGeometry({
      path: CIRCLE_TO_CENTER_HOOK_POINTS,
      radius: (t) => 0.024 - t * 0.004,
      radialSegments: 8,
    });
    const ctcCenterDiscGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.14, y: 0 },
        { r: 0.14, y: 0.018 },
        { r: 0, y: 0.018 },
      ],
      radialSegments: 28,
    });
    const ctcCenterRingGeo = new TorusGeometry({
      radius: 0.21,
      tube: 0.020,
      radialSegments: 10,
      tubularSegments: 36,
    });
    this._disposableGeos.push(outerCircleGeo, hookGeo, ctcCenterDiscGeo, ctcCenterRingGeo);

    new Mesh3D({
      label: 'circleToCenterOuterRing',
      geometry: outerCircleGeo,
      material: this._trajCircleMat,
      position: { x: 0, y: 0.012, z: 0 },
      castShadow: false,
      receiveShadow: false,
      parent: this._trajCircleToCenterGroup,
    }).renderOrder = 10;
    new Mesh3D({
      label: 'circleToCenterSHook',
      geometry: hookGeo,
      material: this._trajCircleMat,
      castShadow: false,
      receiveShadow: false,
      parent: this._trajCircleToCenterGroup,
    }).renderOrder = 10;
    new Mesh3D({
      label: 'circleToCenterBullseye',
      geometry: ctcCenterDiscGeo,
      material: this._guideSpiralArrowMat,
      position: { x: 0, y: 0.014, z: 0 },
      castShadow: false,
      receiveShadow: false,
      parent: this._trajCircleToCenterGroup,
    }).renderOrder = 11;
    new Mesh3D({
      label: 'circleToCenterHalo',
      geometry: ctcCenterRingGeo,
      material: this._trajCircleMat,
      position: { x: 0, y: 0.016, z: 0 },
      castShadow: false,
      receiveShadow: false,
      parent: this._trajCircleToCenterGroup,
    }).renderOrder = 11;

    // 2 clockwise arrowheads on the `0.78 R_bed` circle
    for (const a of [Math.PI * 0.62, Math.PI * 1.48]) {
      mountUnitArrow(
        this._trajCircleToCenterGroup,
        `ctcCircleArrow_${a.toFixed(2)}`,
        Math.cos(a) * 0.78,
        Math.sin(a) * 0.78,
        Math.atan2(-Math.cos(a), -Math.sin(a)),
        this._guideSpiralArrowMat,
        1.25,
      );
    }
    // 2 inward-guiding arrowheads along the S-hook curve straight into `(0, 0)`!
    for (const uH of [0.38, 0.72]) {
      const pA = sampleUnitHookPoint(uH);
      const pB = sampleUnitHookPoint(Math.min(1, uH + 0.06));
      mountUnitArrow(
        this._trajCircleToCenterGroup,
        `ctcHookArrow_${uH}`,
        pA.x,
        pA.z,
        Math.atan2(-(pB.z - pA.z), pB.x - pA.x),
        this._guideSpiralArrowMat,
        1.15,
      );
    }

    // 4. `center_column` (`0.15 R_bed` Stationary Center Bullseye + 4 Inward Radial Hydraulic Arrows N/E/S/W!)
    this._trajCenterColumnGroup = new Container3D({
      label: 'pourCoachCenterColumnGroup',
      visible: false,
      parent: this._guideGroup,
    });
    this._trajCenterInwardMat = new Material3D({
      baseColor: 0x45e898,
      roughness: 0.16,
      alphaMode: 'blend',
      alpha: 0.94,
      emissive: { color: 0x52f5a6, strength: 1.45 },
    });
    this._disposableMats.push(this._trajCenterInwardMat);

    const centerTargetRingGeo = new TorusGeometry({
      radius: 0.18,
      tube: 0.026,
      radialSegments: 12,
      tubularSegments: 40,
    });
    const centerBullDiscGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.125, y: 0 },
        { r: 0.125, y: 0.020 },
        { r: 0, y: 0.020 },
      ],
      radialSegments: 28,
    });
    const inwardShaftGeo = createTubeAlongCurveGeometry({
      path: [
        { x: 0.66, y: 0.016, z: 0 },
        { x: 0.30, y: 0.016, z: 0 },
      ],
      radius: 0.022,
      radialSegments: 8,
    });
    this._disposableGeos.push(centerTargetRingGeo, centerBullDiscGeo, inwardShaftGeo);

    new Mesh3D({
      label: 'centerColumnBullseye',
      geometry: centerBullDiscGeo,
      material: this._guideSpiralArrowMat,
      position: { x: 0, y: 0.014, z: 0 },
      castShadow: false,
      receiveShadow: false,
      parent: this._trajCenterColumnGroup,
    }).renderOrder = 11;
    new Mesh3D({
      label: 'centerColumnTargetRing',
      geometry: centerTargetRingGeo,
      material: this._trajModSpiralMat,
      position: { x: 0, y: 0.016, z: 0 },
      castShadow: false,
      receiveShadow: false,
      parent: this._trajCenterColumnGroup,
    }).renderOrder = 11;

    // 4 inward-pointing radial hydraulic arrows (N / E / S / W from `0.66R -> 0.25R`)!
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const radialHolder = new Container3D({
        label: `centerInwardHydraulicArrow_${i}`,
        rotation: { x: 0, y: a, z: 0 },
        parent: this._trajCenterColumnGroup,
      });
      new Mesh3D({
        label: `centerInwardShaft_${i}`,
        geometry: inwardShaftGeo,
        material: this._trajCenterInwardMat,
        castShadow: false,
        receiveShadow: false,
        parent: radialHolder,
      }).renderOrder = 10;
      mountUnitArrow(
        radialHolder,
        `centerInwardHead_${i}`,
        0.28,
        0,
        Math.PI, // Points strictly inward along -X toward `(0, 0)`!
        this._trajCenterInwardMat,
        1.25,
        0.022,
      );
    }

    // 5. `outer_moat` (`Ceado Hoop` `1.15 R_bed` Outer Annular Moat Ring + 4 Orbital `➤` Arrowheads — NEVER on center grounds!)
    this._trajOuterMoatGroup = new Container3D({
      label: 'pourCoachOuterMoatGroup',
      visible: false,
      parent: this._guideGroup,
    });
    this._trajOuterMoatMat = new Material3D({
      baseColor: 0xffba38,
      roughness: 0.16,
      alphaMode: 'blend',
      alpha: 0.94,
      emissive: { color: 0xffc84a, strength: 1.48 },
    });
    this._disposableMats.push(this._trajOuterMoatMat);
    const moatRingGeo = new TorusGeometry({
      radius: 1.15,
      tube: 0.038,
      radialSegments: 12,
      tubularSegments: 64,
    });
    this._disposableGeos.push(moatRingGeo);
    new Mesh3D({
      label: 'outerMoatAnnularRing',
      geometry: moatRingGeo,
      material: this._trajOuterMoatMat,
      position: { x: 0, y: 0.014, z: 0 },
      castShadow: false,
      receiveShadow: false,
      parent: this._trajOuterMoatGroup,
    }).renderOrder = 10;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI * 0.25;
      mountUnitArrow(
        this._trajOuterMoatGroup,
        `outerMoatOrbitalArrow_${i}`,
        Math.cos(a) * 1.15,
        Math.sin(a) * 1.15,
        Math.atan2(-Math.cos(a), -Math.sin(a)),
        this._guideSpiralArrowMat,
        1.35,
      );
    }

    // 6. `dispersion_screen` (`NextLevel Pulsar` `0.42 R_bed` Concentric Shower-Screen Ring + Low `2.5 cm` Datum!)
    this._trajDispersionGroup = new Container3D({
      label: 'pourCoachDispersionScreenGroup',
      visible: false,
      parent: this._guideGroup,
    });
    this._trajDispersionMat = new Material3D({
      baseColor: 0x45e096,
      roughness: 0.18,
      alphaMode: 'blend',
      alpha: 0.90,
      emissive: { color: 0x52f2a6, strength: 1.32 },
    });
    this._disposableMats.push(this._trajDispersionMat);
    const dispOuterGeo = new TorusGeometry({ radius: 0.42, tube: 0.026, radialSegments: 12, tubularSegments: 48 });
    const dispInnerGeo = new TorusGeometry({ radius: 0.20, tube: 0.018, radialSegments: 10, tubularSegments: 36 });
    this._disposableGeos.push(dispOuterGeo, dispInnerGeo);
    new Mesh3D({
      label: 'dispersionScreenOuterRing',
      geometry: dispOuterGeo,
      material: this._trajDispersionMat,
      position: { x: 0, y: 0.014, z: 0 },
      castShadow: false,
      parent: this._trajDispersionGroup,
    }).renderOrder = 10;
    new Mesh3D({
      label: 'dispersionScreenInnerRing',
      geometry: dispInnerGeo,
      material: this._trajCircleMat,
      position: { x: 0, y: 0.016, z: 0 },
      castShadow: false,
      parent: this._trajDispersionGroup,
    }).renderOrder = 10;

    // High-contrast glowing `START` origin ring/disc (`BT-176` / `BT-186`)!
    this._guideStartDotGroup = new Container3D({
      label: 'pourCoachStartOriginGroup',
      visible: false,
      parent: this._guideGroup,
    });
    const startCoreGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.036, y: 0 },
        { r: 0.036, y: 0.014 },
        { r: 0, y: 0.014 },
      ],
      radialSegments: 24,
    });
    const startHaloGeo = new TorusGeometry({
      radius: 0.056,
      tube: 0.011,
      radialSegments: 10,
      tubularSegments: 32,
    });
    this._guideStartCoreMat = new Material3D({
      baseColor: 0xfffaf0,
      roughness: 0.10,
      alphaMode: 'blend',
      alpha: 0.98,
      emissive: { color: 0xffebb8, strength: 2.1 },
    });
    this._guideStartHaloMat = new Material3D({
      baseColor: 0xd94b22,
      roughness: 0.18,
      alphaMode: 'blend',
      alpha: 0.94,
      emissive: { color: 0xff6e38, strength: 1.55 },
    });
    this._disposableGeos.push(startCoreGeo, startHaloGeo);
    this._disposableMats.push(this._guideStartCoreMat, this._guideStartHaloMat);
    new Mesh3D({
      label: 'pourCoachStartCore',
      geometry: startCoreGeo,
      material: this._guideStartCoreMat,
      position: { x: 0, y: 0.016, z: 0 },
      castShadow: false,
      receiveShadow: false,
      parent: this._guideStartDotGroup,
    }).renderOrder = 12;
    new Mesh3D({
      label: 'pourCoachStartHalo',
      geometry: startHaloGeo,
      material: this._guideStartHaloMat,
      position: { x: 0, y: 0.020, z: 0 },
      castShadow: false,
      receiveShadow: false,
      parent: this._guideStartDotGroup,
    }).renderOrder = 12;

    // Expanding concentric spiral wave ring (sweeps center -> rim on SPIRAL pours — `BT-157`)
    const guideMidWaveGeo = new TorusGeometry({
      radius: 0.26,
      tube: 0.013,
      radialSegments: 12,
      tubularSegments: 48,
    });
    this._guideMidWaveMat = new Material3D({
      baseColor: 0xf27d38,
      roughness: 0.20,
      metallic: 0.05,
      alphaMode: 'blend',
      alpha: 0.72,
      emissive: { color: 0xff8d3f, strength: 1.0 },
    });
    this._guideMidWaveMesh = new Mesh3D({
      label: 'pourCoachMidWaveRing',
      geometry: guideMidWaveGeo,
      material: this._guideMidWaveMat,
      visible: false,
      castShadow: false,
      receiveShadow: false,
      parent: this._guideGroup,
    });
    this._guideMidWaveMesh.renderOrder = 10;

    const guideInnerGeo = new TorusGeometry({
      radius: 0.105,
      tube: 0.013,
      radialSegments: 12,
      tubularSegments: 40,
    });
    this._guideInnerRingMat = new Material3D({
      baseColor: 0xf5be58,
      roughness: 0.22,
      metallic: 0.06,
      alphaMode: 'blend',
      alpha: 0.72,
      emissive: { color: 0xffcc62, strength: 0.92 },
    });
    this._guideInnerRingMesh = new Mesh3D({
      label: 'pourCoachInnerRing',
      geometry: guideInnerGeo,
      material: this._guideInnerRingMat,
      castShadow: false,
      receiveShadow: false,
      parent: this._guideGroup,
    });
    this._guideInnerRingMesh.renderOrder = 10;

    // Pulsing central warm-brass dime target disc (distinct CENTER pour bullseye — `BT-157`)
    const centerDimeGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.072, y: 0 },
        { r: 0.072, y: 0.012 },
        { r: 0, y: 0.012 },
      ],
      radialSegments: 28,
    });
    this._guideCenterDimeMat = new Material3D({
      baseColor: 0xd96b24,
      roughness: 0.18,
      metallic: 0.10,
      alphaMode: 'blend',
      alpha: 0.80,
      emissive: { color: 0xf27d2e, strength: 1.05 },
    });
    this._guideCenterDimeMesh = new Mesh3D({
      label: 'pourCoachCenterDime',
      geometry: centerDimeGeo,
      material: this._guideCenterDimeMat,
      visible: false,
      castShadow: false,
      receiveShadow: false,
      parent: this._guideGroup,
    });
    this._guideCenterDimeMesh.renderOrder = 10;

    const guideBeadGeo = new SphereGeometry({
      radius: 0.044,
      widthSegments: 18,
      heightSegments: 14,
    });
    this._guideBeadMat = new Material3D({
      baseColor: 0xfff8e8,
      roughness: 0.12,
      metallic: 0.05,
      alphaMode: 'blend',
      alpha: 0.98,
      emissive: { color: 0xff9b3e, strength: 1.65 },
    });
    this._guideBeadMesh = new Mesh3D({
      label: 'pourCoachLeadBead',
      geometry: guideBeadGeo,
      material: this._guideBeadMat,
      castShadow: false,
      receiveShadow: false,
      parent: this._guideGroup,
    });
    this._guideBeadMesh.renderOrder = 11;

    this._disposableGeos.push(
      guideOuterGeo,
      guideSpiralCurveGeo,
      guideMidWaveGeo,
      guideInnerGeo,
      centerDimeGeo,
      guideBeadGeo,
    );
    this._disposableMats.push(
      this._guideOuterRingMat,
      this._guideSpiralCurveMat,
      this._guideMidWaveMat,
      this._guideInnerRingMat,
      this._guideCenterDimeMat,
      this._guideBeadMat,
    );

    // 3d. Rotating Twin Directional Swirl / Steep / Drawdown Arc Cue (`Milestone 4`)
    this._swirlArcGroup = new Container3D({
      label: 'pourCoachSwirlArcGroup',
      visible: false,
      parent: this._guideGroup,
    });
    this._swirlArcMat = new Material3D({
      baseColor: 0x329263,
      roughness: 0.20,
      metallic: 0.04,
      alphaMode: 'blend',
      alpha: 0.86,
      emissive: { color: 0x4de097, strength: 0.92 },
    });
    this._swirlHeadMat = new Material3D({
      baseColor: 0xeafff3,
      roughness: 0.14,
      alphaMode: 'blend',
      alpha: 0.94,
      emissive: { color: 0x62f2aa, strength: 1.35 },
    });
    const swirlHeadGeo = new SphereGeometry({
      radius: 0.028,
      widthSegments: 14,
      heightSegments: 10,
    });
    this._disposableGeos.push(swirlHeadGeo);
    this._disposableMats.push(this._swirlArcMat, this._swirlHeadMat);

    for (let arm = 0; arm < 2; arm++) {
      const baseAngle = arm * Math.PI + 0.22;
      const arcSpan = 1.12;
      const pts: Array<{ x: number; y: number; z: number }> = [];
      const steps = 14;
      for (let s = 0; s <= steps; s++) {
        const a = baseAngle + (s / steps) * arcSpan;
        pts.push({ x: Math.cos(a) * 0.26, y: 0.015, z: Math.sin(a) * 0.26 });
      }
      const arcGeo = createTubeAlongCurveGeometry({
        path: pts,
        radius: (t) => 0.007 + t * 0.013,
        radialSegments: 10,
      });
      this._disposableGeos.push(arcGeo);
      const arcMesh = new Mesh3D({
        label: `swirlDirectionalArc_${arm}`,
        geometry: arcGeo,
        material: this._swirlArcMat,
        castShadow: false,
        receiveShadow: false,
        parent: this._swirlArcGroup,
      });
      arcMesh.renderOrder = 11;

      const tipAngle = baseAngle + arcSpan;
      const headMesh = new Mesh3D({
        label: `swirlArcHead_${arm}`,
        geometry: swirlHeadGeo,
        material: this._swirlHeadMat,
        position: { x: Math.cos(tipAngle) * 0.26, y: 0.015, z: Math.sin(tipAngle) * 0.26 },
        castShadow: false,
        receiveShadow: false,
        parent: this._swirlArcGroup,
      });
      headMesh.renderOrder = 11;
    }

    // 3e. Glistening Golden-Crema CO₂ Bloom Micro-Bubbles & Gentle Crust Swell Dome (`Milestone 4`)
    this._bloomBubbleGroup = new Container3D({
      label: 'bloomDegasBubbleGroup',
      visible: false,
      parent: this.root,
    });
    const bloomDomeGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.048 },
        { r: 0.09, y: 0.042 },
        { r: 0.18, y: 0.024 },
        { r: 0.24, y: 0.0 },
      ],
      radialSegments: 32,
    });
    this._bloomDomeMat = new Material3D({
      baseColor: 0xc9823c,
      roughness: 0.26,
      metallic: 0.02,
      alphaMode: 'blend',
      alpha: 0.34,
      clearcoat: { factor: 0.88, roughness: 0.08 },
      emissive: { color: 0xa85f1b, strength: 0.26 },
    });
    this._bloomDomeMesh = new Mesh3D({
      label: 'bloomCremaSwellDome',
      geometry: bloomDomeGeo,
      material: this._bloomDomeMat,
      castShadow: false,
      receiveShadow: false,
      parent: this._bloomBubbleGroup,
    });
    this._bloomDomeMesh.renderOrder = 9;

    const bubbleGeo = new SphereGeometry({
      radius: 0.032,
      widthSegments: 14,
      heightSegments: 10,
    });
    this._bloomBubbleMat = new Material3D({
      baseColor: 0xf7d89c,
      roughness: 0.08,
      metallic: 0.04,
      alphaMode: 'blend',
      alpha: 0.92,
      clearcoat: { factor: 0.98, roughness: 0.03 },
      emissive: { color: 0xde8e35, strength: 0.65 },
    });
    this._disposableGeos.push(bloomDomeGeo, bubbleGeo);
    this._disposableMats.push(this._bloomDomeMat, this._bloomBubbleMat);

    const bubbleSpecs: Array<{
      readonly mesh: Mesh3D;
      readonly angle: number;
      readonly radiusFrac: number;
      readonly baseScale: number;
      readonly phaseOffset: number;
      readonly speed: number;
    }> = [];
    const goldenAngle = 2.39996323;
    for (let i = 0; i < 14; i++) {
      const mesh = new Mesh3D({
        label: `bloomCo2Bubble_${i}`,
        geometry: bubbleGeo,
        material: this._bloomBubbleMat,
        castShadow: false,
        receiveShadow: false,
        parent: this._bloomBubbleGroup,
      });
      mesh.renderOrder = 10;
      bubbleSpecs.push({
        mesh,
        angle: i * goldenAngle,
        radiusFrac: Math.min(0.92, 0.14 + Math.sqrt((i + 0.5) / 14) * 0.78),
        baseScale: 0.62 + ((i * 37) % 10) * 0.072,
        phaseOffset: i * 0.71,
        speed: 1.15 + ((i * 19) % 7) * 0.16,
      });
    }
    this._bloomBubbles = bubbleSpecs;

    // 4. GPU Vertex-Simulated Curling Sunlit Steam Wisps (`ParticleSystem3D`, `autoUpdate: false`)
    this._steamTexture = createSteamWispTexture();
    if (this._steamTexture) {
      this._steamSystem = new ParticleSystem3D({
        label: 'brewSteamParticles',
        texture: this._steamTexture,
        blendMode: 'normal',
        billboard: 'spherical',
        capacity: 120,
        emitRate: 0,
        shape: new ConeShape({ angle: 16, radius: 0.12 }),
        life: [1.3, 2.2],
        speed: [0.22, 0.40],
        size: [0.14, 0.24],
        sizeEnd: [0.46, 0.74],
        alpha: [0.28, 0.42],
        alphaEnd: 0,
        color: 0xeee8df,
        colorEnd: 0xf6f3ec,
        gravity: -0.02,
        drag: 0.65,
        spin: [-0.45, 0.45],
        startRotation: [0, Math.PI * 2],
        autoUpdate: false,
        position: { x: 0, y: 1.5, z: 0 },
        parent: this.root,
      });
      this._steamSystem.renderOrder = 12;
    } else {
      this._steamSystem = null;
    }

    // 5. `BT-176` 3D Vertical Brass/Amber Pour-Height Datum Bracket (`3 cm` low gentle vs `11 cm` high Gagné agitation)
    this._heightDatumGroup = new Container3D({
      label: 'pourHeightDatumGroup',
      visible: false,
      parent: this.root,
    });
    this._heightDatumMat = new Material3D({
      baseColor: 0xf4be52,
      roughness: 0.20,
      metallic: 0.52,
      alphaMode: 'blend',
      alpha: 0.94,
      emissive: { color: 0xffb83c, strength: 1.25 },
    });
    const datumRodGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.011, y: 0 },
        { r: 0.011, y: 1.0 },
        { r: 0, y: 1.0 },
      ],
      radialSegments: 12,
    });
    const datumTickGeo = createTubeAlongCurveGeometry({
      path: [
        { x: -0.10, y: 0, z: 0 },
        { x: 0.04, y: 0, z: 0 },
      ],
      radius: 0.011,
      radialSegments: 8,
    });
    const datumMiniTickGeo = createTubeAlongCurveGeometry({
      path: [
        { x: -0.048, y: 0, z: 0 },
        { x: 0.02, y: 0, z: 0 },
      ],
      radius: 0.008,
      radialSegments: 8,
    });
    this._disposableGeos.push(datumRodGeo, datumTickGeo, datumMiniTickGeo);
    this._disposableMats.push(this._heightDatumMat);

    this._heightDatumRodMesh = new Mesh3D({
      label: 'pourHeightDatumRod',
      geometry: datumRodGeo,
      material: this._heightDatumMat,
      castShadow: false,
      receiveShadow: false,
      parent: this._heightDatumGroup,
    });
    this._heightDatumRodMesh.renderOrder = 11;
    new Mesh3D({
      label: 'pourHeightDatumBottomTick',
      geometry: datumTickGeo,
      material: this._heightDatumMat,
      position: { x: 0, y: 0, z: 0 },
      castShadow: false,
      parent: this._heightDatumGroup,
    }).renderOrder = 11;
    this._heightDatumTopTick = new Mesh3D({
      label: 'pourHeightDatumTopTick',
      geometry: datumTickGeo,
      material: this._heightDatumMat,
      position: { x: 0, y: 1.0, z: 0 },
      castShadow: false,
      parent: this._heightDatumGroup,
    });
    this._heightDatumTopTick.renderOrder = 11;
    this._heightDatumMidTickA = new Mesh3D({
      label: 'pourHeightDatumMidTickA',
      geometry: datumMiniTickGeo,
      material: this._heightDatumMat,
      position: { x: 0, y: 0.33, z: 0 },
      castShadow: false,
      parent: this._heightDatumGroup,
    });
    this._heightDatumMidTickA.renderOrder = 11;
    this._heightDatumMidTickB = new Mesh3D({
      label: 'pourHeightDatumMidTickB',
      geometry: datumMiniTickGeo,
      material: this._heightDatumMat,
      position: { x: 0, y: 0.66, z: 0 },
      castShadow: false,
      parent: this._heightDatumGroup,
    });
    this._heightDatumMidTickB.renderOrder = 11;

    // 6. `BT-176` Large Unmistakable Glowing 3D Directional Valve / Cap Chevron Arrow + Pulse Ring
    this._valveChevronGroup = new Container3D({
      label: 'valveDirectionalChevronGroup',
      visible: false,
      parent: this.root,
    });
    this._valveArrowPivot = new Container3D({
      label: 'valveArrowPivot',
      parent: this._valveChevronGroup,
    });
    this._valveChevronMat = new Material3D({
      baseColor: 0x38e58c,
      roughness: 0.16,
      metallic: 0.12,
      alphaMode: 'blend',
      alpha: 0.96,
      emissive: { color: 0x45f59c, strength: 1.85 },
    });
    this._valvePulseRingMat = new Material3D({
      baseColor: 0xfff7dc,
      roughness: 0.18,
      alphaMode: 'blend',
      alpha: 0.85,
      emissive: { color: 0x45f59c, strength: 1.45 },
    });
    // Sculpted bold 3D vertical arrow (points +Y by default; rotate Z by PI for bold DOWN arrow!)
    const valveArrowHeadGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.30 },
        { r: 0.135, y: 0.11 },
        { r: 0.058, y: 0.11 },
        { r: 0.058, y: -0.14 },
        { r: 0, y: -0.14 },
      ],
      radialSegments: 24,
    });
    const valvePulseRingGeo = new TorusGeometry({
      radius: 0.19,
      tube: 0.018,
      radialSegments: 10,
      tubularSegments: 36,
    });
    this._disposableGeos.push(valveArrowHeadGeo, valvePulseRingGeo);
    this._disposableMats.push(this._valveChevronMat, this._valvePulseRingMat);

    new Mesh3D({
      label: 'valveDirectionalArrowMesh',
      geometry: valveArrowHeadGeo,
      material: this._valveChevronMat,
      castShadow: false,
      receiveShadow: false,
      parent: this._valveArrowPivot,
    }).renderOrder = 12;
    this._valvePulseRingMesh = new Mesh3D({
      label: 'valvePulseTargetRing',
      geometry: valvePulseRingGeo,
      material: this._valvePulseRingMat,
      rotation: { x: Math.PI / 2, y: 0, z: 0 },
      castShadow: false,
      receiveShadow: false,
      parent: this._valveChevronGroup,
    });
    this._valvePulseRingMesh.renderOrder = 12;

    // 7. `BT-176` Sculpted 3D Brushed-Stainless Barista Stir Spoon (`stir_crust`)
    this._stirSpoonGroup = new Container3D({
      label: 'baristaStirSpoonGroup',
      visible: false,
      parent: this.root,
    });
    const spoonMetalMat = new Material3D({
      baseColor: 0xe6ebf0,
      metallic: 0.94,
      roughness: 0.16,
      specular: { factor: 0.95, color: 0xffffff },
    });
    const spoonHandleGeo = createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0, y: 0.04, z: 0 },
          { x: 0.03, y: 0.34, z: 0 },
          { x: 0.12, y: 0.68, z: 0.02 },
          { x: 0.24, y: 1.02, z: 0.04 },
        ],
        8,
      ),
      radius: (t) => 0.015 + t * 0.016,
      ovalScale: 0.42,
      radialSegments: 12,
    });
    const spoonBowlGeo = createLatheGeometry({
      points: [
        { r: 0, y: -0.05 },
        { r: 0.045, y: -0.035 },
        { r: 0.068, y: 0.01 },
        { r: 0.048, y: 0.055 },
        { r: 0, y: 0.07 },
      ],
      radialSegments: 22,
    });
    this._disposableGeos.push(spoonHandleGeo, spoonBowlGeo);
    this._disposableMats.push(spoonMetalMat);
    new Mesh3D({
      label: 'stirSpoonHandle',
      geometry: spoonHandleGeo,
      material: spoonMetalMat,
      castShadow: true,
      parent: this._stirSpoonGroup,
    });
    new Mesh3D({
      label: 'stirSpoonBowl',
      geometry: spoonBowlGeo,
      material: spoonMetalMat,
      scale: { x: 0.58, y: 1.25, z: 1.05 },
      castShadow: true,
      parent: this._stirSpoonGroup,
    });

    // 8. `BT-176` Sculpted 3D 58mm Calibrated Barista Tamper (`tamp_level`)
    this._tamperGroup = new Container3D({
      label: 'baristaTamperGroup',
      visible: false,
      parent: this.root,
    });
    const tamperWalnutMat = new Material3D({
      baseColor: SUNLIT_PALETTE.walnut,
      roughness: 0.58,
      metallic: 0,
      specular: { factor: 0.28, color: 0xffebd6 },
    });
    const tamperBaseGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.24, y: 0 },
        { r: 0.245, y: 0.018 },
        { r: 0.24, y: 0.095 },
        { r: 0.16, y: 0.13 },
        { r: 0.085, y: 0.18 },
        { r: 0, y: 0.18 },
      ],
      radialSegments: 40,
    });
    const tamperHandleGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.18 },
        { r: 0.09, y: 0.18 },
        { r: 0.075, y: 0.30 },
        { r: 0.155, y: 0.48 },
        { r: 0.15, y: 0.57 },
        { r: 0.08, y: 0.63 },
        { r: 0, y: 0.65 },
      ],
      radialSegments: 36,
    });
    const tamperCollarGeo = new TorusGeometry({
      radius: 0.125,
      tube: 0.016,
      radialSegments: 10,
      tubularSegments: 36,
    });
    this._disposableGeos.push(tamperBaseGeo, tamperHandleGeo, tamperCollarGeo);
    this._disposableMats.push(tamperWalnutMat);
    new Mesh3D({
      label: 'tamperSteelPiston',
      geometry: tamperBaseGeo,
      material: spoonMetalMat,
      castShadow: true,
      parent: this._tamperGroup,
    });
    new Mesh3D({
      label: 'tamperBrassCollar',
      geometry: tamperCollarGeo,
      material: brassMat,
      position: { x: 0, y: 0.165, z: 0 },
      parent: this._tamperGroup,
    });
    new Mesh3D({
      label: 'tamperWalnutHandle',
      geometry: tamperHandleGeo,
      material: tamperWalnutMat,
      castShadow: true,
      parent: this._tamperGroup,
    });

    // 9. `BT-176` Outer Dripper Body Wrist-Swirl Orbital Arcs & Level-Shake Opposing Chevron Bars
    this._bodySwirlGroup = new Container3D({
      label: 'bodyWristSwirlCueGroup',
      visible: false,
      parent: this.root,
    });
    this._bodySwirlMat = new Material3D({
      baseColor: 0x3ce392,
      roughness: 0.16,
      alphaMode: 'blend',
      alpha: 0.90,
      emissive: { color: 0x4ef5a4, strength: 1.45 },
    });
    this._disposableMats.push(this._bodySwirlMat);
    for (let arm = 0; arm < 2; arm++) {
      const a0 = arm * Math.PI + 0.18;
      const span = 1.18;
      const arcPts: Array<{ x: number; y: number; z: number }> = [];
      for (let s = 0; s <= 16; s++) {
        const a = a0 + (s / 16) * span;
        arcPts.push({ x: Math.cos(a) * 0.96, y: 0, z: Math.sin(a) * 0.96 });
      }
      const bArcGeo = createTubeAlongCurveGeometry({
        path: arcPts,
        radius: (t) => 0.015 + t * 0.016,
        radialSegments: 10,
      });
      this._disposableGeos.push(bArcGeo);
      new Mesh3D({
        label: `bodyWristSwirlArc_${arm}`,
        geometry: bArcGeo,
        material: this._bodySwirlMat,
        castShadow: false,
        parent: this._bodySwirlGroup,
      }).renderOrder = 11;
      // Tip arrowhead tangent at arc end!
      const tipA = a0 + span;
      const tipNode = new Container3D({
        label: `bodyWristSwirlTip_${arm}`,
        position: { x: Math.cos(tipA) * 0.96, y: 0, z: Math.sin(tipA) * 0.96 },
        rotation: { x: 0, y: Math.atan2(-Math.cos(tipA), -Math.sin(tipA)), z: 0 },
        scale: { x: 0.88, y: 0.88, z: 0.88 },
        parent: this._bodySwirlGroup,
      });
      new Mesh3D({
        label: `bodyWristSwirlHead_${arm}`,
        geometry: unitArrowWingGeo,
        material: this._bodySwirlMat,
        castShadow: false,
        parent: tipNode,
      }).renderOrder = 12;
    }

    this._bodyShakeGroup = new Container3D({
      label: 'bodyLevelShakeCueGroup',
      visible: false,
      parent: this.root,
    });
    this._bodyShakeMat = new Material3D({
      baseColor: 0xffba42,
      roughness: 0.16,
      alphaMode: 'blend',
      alpha: 0.92,
      emissive: { color: 0xffa828, strength: 1.55 },
    });
    this._disposableMats.push(this._bodyShakeMat);
    const shakeBarGeo = createTubeAlongCurveGeometry({
      path: [
        { x: -0.14, y: 0, z: 0 },
        { x: 0.14, y: 0, z: 0 },
      ],
      radius: 0.018,
      radialSegments: 10,
    });
    this._disposableGeos.push(shakeBarGeo);
    for (const side of [-1, 1] as const) {
      const sideHolder = new Container3D({
        label: side < 0 ? 'levelShakeLeftCue' : 'levelShakeRightCue',
        position: { x: side * 1.04, y: 0, z: 0.12 },
        rotation: { x: 0, y: side < 0 ? Math.PI : 0, z: 0 },
        scale: { x: 0.88, y: 0.88, z: 0.88 },
        parent: this._bodyShakeGroup,
      });
      new Mesh3D({
        label: `levelShakeArrow_${side > 0 ? 'R' : 'L'}`,
        geometry: unitArrowWingGeo,
        material: this._bodyShakeMat,
        position: { x: 0.14, y: 0, z: 0 },
        castShadow: false,
        parent: sideHolder,
      }).renderOrder = 12;
      new Mesh3D({
        label: `levelShakeShaft_${side > 0 ? 'R' : 'L'}`,
        geometry: shakeBarGeo,
        material: this._bodyShakeMat,
        scale: { x: 0.55, y: 0.55, z: 0.55 },
        castShadow: false,
        parent: sideHolder,
      }).renderOrder = 12;
    }

    // Attach cached Meshy kettle strictly AFTER `_streamMesh`, `_rippleMesh`, & `_steamSystem`
    // are constructed so `snapToRestPose()` inside `_attachKettleSource()` never sees undefined fields!
    // If `kettle.glb` is still streaming on a cold browser profile, mount our sculpted charcoal/walnut
    // gooseneck stand-in immediately at t=0ms so the brass coaster is NEVER empty!
    if (cachedKettleSource) {
      this._attachKettleSource(cachedKettleSource);
    } else {
      this._kettleStandInGroup = this._buildKettleStandIn();
    }
  }

  /** Whether our 131 KB Meshy Gooseneck Kettle GLB is loaded and mounted. */
  get isKettleLoaded(): boolean {
    return this._kettleLoaded;
  }

  /** Interactive Front Door kettle container for `@pixi/3d` raycast picking (`S14`). */
  get kettleInteractiveNode(): Container3D {
    return this._kettleGroup;
  }

  /**
   * Synchronously snaps the kettle & coaster onto their exact resting pad for the active
   * mode & brewer (`BT-048`). Guarantees the kettle NEVER spawns inside the carafe on reload,
   * mode switch, brewer switch, or async GLB mount!
   */
  snapToRestPose(
    isBrewMode: boolean,
    usesGooseneckPour: boolean,
    rightExtentX: number,
  ): void {
    this._lastIsBrewMode = isBrewMode;
    this._lastUsesGooseneckPour = usesGooseneckPour;
    this._lastRightExtentX = rightExtentX;

    this._pourPose01 = 0;
    if (this._streamMesh) this._streamMesh.visible = false;
    if (this._welcomeStreamMesh) this._welcomeStreamMesh.visible = false;
    if (this._rippleMesh) this._rippleMesh.visible = false;
    if (this._rippleMeshOuter) this._rippleMeshOuter.visible = false;
    if (this._guideGroup) this._guideGroup.visible = false;
    if (this._swirlArcGroup) this._swirlArcGroup.visible = false;
    if (this._bloomBubbleGroup) this._bloomBubbleGroup.visible = false;
    if (this._heightDatumGroup) this._heightDatumGroup.visible = false;
    if (this._valveChevronGroup) this._valveChevronGroup.visible = false;
    if (this._stirSpoonGroup) this._stirSpoonGroup.visible = false;
    if (this._tamperGroup) this._tamperGroup.visible = false;
    if (this._bodySwirlGroup) this._bodySwirlGroup.visible = false;
    if (this._bodyShakeGroup) this._bodyShakeGroup.visible = false;

    // On `#/brew`, retract kettle cleanly out of tight `65–80%` macro framing until an active pour begins!
    const showKettle = !isBrewMode;
    if (this._kettleGroup) this._kettleGroup.visible = showKettle;
    if (this._coasterGroup) this._coasterGroup.visible = false;

    if (!isBrewMode) {
      const s = WELCOME_KETTLE_SCALE;
      const welcomeBaseY = 0.022 + (KETTLE_TARGET_HEIGHT * s) * 0.5;
      this._kettlePivot.scale.set(s, s, s);
      this._kettlePivot.position.set(
        WELCOME_KETTLE_ANCHOR.x,
        welcomeBaseY,
        WELCOME_KETTLE_ANCHOR.z,
      );
      this._kettlePivot.rotation.set(0, -0.14, 0);
      return;
    }

    const safeRestX = Math.max(3.35, computeKettleBrewRestX(rightExtentX) + 1.15);
    this._brewRestX = safeRestX;
    this._coasterGroup.position.set(safeRestX, 0.002, this._brewRestZ);
    this._kettlePivot.scale.set(1, 1, 1);
    this._kettlePivot.position.set(safeRestX, this._brewRestY, this._brewRestZ);
    this._kettlePivot.rotation.set(0, -0.22, 0);
  }

  /** Async non-blocking load of `public/models/kettle.glb` with single automatic reload retry (`BT-048`). */
  async loadKettleModel(): Promise<boolean> {
    if (this._disposed) return false;
    if (this._kettleLoaded) return true;

    await preloadKettleModel();
    if (!cachedKettleSource && !this._disposed) {
      await new Promise((r) => setTimeout(r, 220));
      await preloadKettleModel();
    }
    if (this._disposed || !cachedKettleSource) return false;

    if (!this._kettleLoaded) {
      this._attachKettleSource(cachedKettleSource);
    }
    return true;
  }

  /**
   * Advances complete kettle Front Door hero staging / Brew Studio pour choreography,
   * exact vertex-calibrated spout water ribbon, and sunlit steam wisps inside `app.ticker`.
   */
  update(params: BrewEffectsUpdateParams): PourImpactPoint {
    const dt = Math.min(0.05, Math.max(0.001, params.ticker.deltaMS / 1000));

    // Self-heal attach immediately if preload completed asynchronously between frames (`BT-048`).
    if (!this._kettleLoaded && cachedKettleSource && !this._disposed) {
      this._attachKettleSource(cachedKettleSource);
    }

    this._lastIsBrewMode = params.isBrewMode;
    this._lastUsesGooseneckPour = params.usesGooseneckPour;
    this._lastRightExtentX = params.pourClearanceWorld.rightExtentX;

    // Never leave an empty dark coaster clipped at the right edge of `#/brew` tight macro shots!
    this._coasterGroup.visible = false;
    this._syncKettleMaterialForMode(params.isBrewMode);

    let localX = 0;
    let localZ = 0;
    let welcomePour01 = 0;
    let welcomeServerFill01 = 0.56;

    if (!params.isBrewMode) {
      // Front Door (`bar-welcome`, `BT-177` / `Sprint 15`): 3D Beanjamin actively brewing a live pour-over
      // into V60 OR the user's actual open-top dripper, OR stepping cleanly back when a flagship machine is staged!
      this._trpm5SweetSpotGroup.visible = false;
      this._guideGroup.visible = false;
      this._swirlArcGroup.visible = false;
      this._bloomBubbleGroup.visible = false;
      this._heightDatumGroup.visible = false;
      this._valveChevronGroup.visible = false;
      this._stirSpoonGroup.visible = false;
      this._tamperGroup.visible = false;
      this._bodySwirlGroup.visible = false;
      this._bodyShakeGroup.visible = false;

      if (params.welcomeHideKettle) {
        this._kettleGroup.visible = false;
        this._streamMesh.visible = false;
        this._welcomeStreamMesh.visible = false;
        this._rippleMesh.visible = false;
        this._rippleMeshOuter.visible = false;
        welcomePour01 = 0;
        welcomeServerFill01 = 0.62;
      } else {
        this._kettleGroup.visible = true;

        const focusGoal = params.barIntentFocus === 'home-brew' ? 1 : 0;
        const fk = params.reducedMotion ? 1 : 1 - Math.exp(-6.5 * dt);
        this._welcomeFocus01 += (focusGoal - this._welcomeFocus01) * fk;

        const cycleLen = 8.0;
        const cycleT = params.reducedMotion ? 2.4 : params.timeSec % cycleLen;
        const isWelcomePourPhase = params.reducedMotion ? true : cycleT < 6.0;
        const targetWelcomePose = isWelcomePourPhase ? 1 : 0;
        const wk = params.reducedMotion ? 1 : 1 - Math.exp(-6.5 * dt);
        if (params.timeSec < 0.25 && isWelcomePourPhase && this._pourPose01 < 0.85) {
          this._pourPose01 = 0.92;
        }
        this._pourPose01 += (targetWelcomePose - this._pourPose01) * wk;
        welcomePour01 = this._pourPose01;
        welcomeServerFill01 = params.reducedMotion
          ? 0.62
          : 0.34 + 0.44 * (0.5 - 0.5 * Math.cos((params.timeSec / cycleLen) * Math.PI * 2));

        const s = WELCOME_KETTLE_SCALE;
        const restBaseY = 0.022 + (KETTLE_TARGET_HEIGHT * s) * 0.5;
        const restX = WELCOME_KETTLE_ANCHOR.x;
        const restZ = WELCOME_KETTLE_ANCHOR.z;

        const customTarget = params.welcomeCustomPourTarget;
        const anchorX = customTarget ? customTarget.x : WELCOME_V60_ANCHOR.x;
        const anchorY = customTarget ? customTarget.y : WELCOME_V60_ANCHOR.y + 0.53;
        const anchorZ = customTarget ? customTarget.z : WELCOME_V60_ANCHOR.z;
        const rimWorldY = customTarget ? customTarget.rimY : WELCOME_V60_ANCHOR.y + 0.63;

        // Smooth concentric spiral inside `#/` active open-top dripper mouth (`r = 0.085`)
        const spAngle = params.reducedMotion ? 0.6 : params.timeSec * 2.6;
        const spRad = params.reducedMotion
          ? 0.045
          : 0.024 + 0.056 * (0.5 + 0.5 * Math.sin(params.timeSec * 1.35));
        const hitX = anchorX + Math.cos(spAngle) * spRad;
        const hitY = anchorY;
        const hitZ = anchorZ + Math.sin(spAngle) * spRad;

        // Sleek proportional kettle (`0.48` scale, spout reach `0.394`) lifted cleanly above the active dripper rim!
        const pourX = hitX + 0.394;
        const pourY = Math.max(0.90, rimWorldY + 0.27) + this._welcomeFocus01 * 0.015;
        const pourZ = hitZ + 0.02;

        const t = this._pourPose01;
        const smoothT = t * t * (3 - 2 * t);
        const liftArch = Math.sin(smoothT * Math.PI) * 0.09;

        const subtlePop = 1 + this._welcomeFocus01 * 0.025;
        this._kettlePivot.scale.set(s * subtlePop, s * subtlePop, s * subtlePop);
        this._kettlePivot.position.set(
          restX + (pourX - restX) * smoothT,
          restBaseY + (pourY - restBaseY) * smoothT + liftArch,
          restZ + (pourZ - restZ) * smoothT,
        );
        const tiltRad = smoothT * 0.34;
        const yawRad = -0.14 * (1 - smoothT) + smoothT * (Math.sin(spAngle) * 0.14);
        this._kettlePivot.rotation.set(0, yawRad, tiltRad);

        const showWelcomeStream = isWelcomePourPhase && this._pourPose01 > 0.58;
        this._streamMesh.visible = false;
        this._welcomeStreamMesh.visible = showWelcomeStream;
        this._rippleMesh.visible = showWelcomeStream;
        this._rippleMeshOuter.visible = false;

        if (showWelcomeStream) {
          this._kettlePivot.toGlobal(this._spoutTipLocal, this._spoutTipWorld);
          const startX = this._spoutTipWorld.x;
          const startY = this._spoutTipWorld.y;
          const startZ = this._spoutTipWorld.z;
          const dx = hitX - startX;
          const dy = hitY - startY;
          const dz = hitZ - startZ;

          for (let i = 0; i < STREAM_POINT_COUNT; i++) {
            const u = i / (STREAM_POINT_COUNT - 1);
            const hCurve = 1 - Math.pow(1 - u, 1.48);
            const vCurve = Math.pow(u, 1.72);
            const shimmer = params.reducedMotion
              ? 0
              : Math.sin(u * 14 - params.timeSec * 20) * 0.0026 * u;
            this._welcomeStreamPoints[i * 3] = startX + dx * hCurve + shimmer;
            this._welcomeStreamPoints[i * 3 + 1] = startY + dy * vCurve;
            this._welcomeStreamPoints[i * 3 + 2] = startZ + dz * hCurve;
          }
          this._welcomeStreamRibbon.setPoints(this._welcomeStreamPoints);
          const sheenPulse = params.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(params.timeSec * 8.5);
          this._welcomeStreamMat.alpha = 0.92 + sheenPulse * 0.06;
          if (this._welcomeStreamMat.emissive) {
            this._welcomeStreamMat.emissive.strength = 0.86 + sheenPulse * 0.24;
          }

          const p1 = params.reducedMotion ? 0.38 : (params.timeSec * 2.0) % 1;
          const s1 = 0.18 + p1 * 0.52;
          this._rippleMesh.position.set(hitX, hitY + 0.010, hitZ);
          this._rippleMesh.scale.set(s1, 0.52, s1);
          this._rippleMat.baseColor = 0xffcf78;
          if (this._rippleMat.emissive) {
            this._rippleMat.emissive.color = 0xffbe4d;
            this._rippleMat.emissive.strength = 0.68;
          }
          this._rippleMat.alpha = Math.max(0, (1 - p1) * 0.86);
        }
      }
    } else {
      // Brew Studio (`brew`): Pure `65–80%` Macro 3D Instrument Coach (`BT-176`)!
      this._welcomeStreamMesh.visible = false;
      this._welcomeFocus01 = 0;
      this._kettlePivot.scale.set(1, 1, 1);

      const cue = params.instrumentMotionCue ?? 'none';
      const isNonPourStep =
        Boolean(params.kettleRetracted) ||
        cue === 'stir_crust' ||
        cue === 'tamp_level' ||
        cue === 'swirl_gentle' ||
        cue === 'shake_level' ||
        params.activeStepKind === 'steep_closed' ||
        params.activeStepKind === 'valve_release' ||
        params.activeStepKind === 'plunge_press' ||
        params.activeStepKind === 'lever_pull' ||
        params.activeStepKind === 'drawdown' ||
        params.activeStepKind === 'swirl' ||
        params.activeStepKind === 'machine_extract';
      const isPouring =
        params.usesGooseneckPour &&
        !isNonPourStep &&
        (params.phase === 'bloom' ||
          params.phase === 'pour' ||
          params.activeStepKind === 'pour_spiral' ||
          params.activeStepKind === 'pour_center' ||
          params.activeStepKind === 'bloom') &&
        params.pourFlow01 > 0.03;

      // `BT-186` 6 Physically True Barista Pour Trajectories Scaled to Exact Coffee Bed Radius `R_bed`!
      const trajectory = resolvePourTrajectory(params);
      const bedR = resolveCoffeeBedRadius(params.methodId, params.pourClearanceWorld.rimOuterRadius);
      const isStallCenterRescue = Boolean(params.stallRescueActive);
      const spiralT = params.reducedMotion ? 0 : params.timeSec;
      const sweepU = params.reducedMotion
        ? 0.72
        : typeof params.stepProgress01 === 'number'
          ? Math.max(0, Math.min(1, params.stepProgress01))
          : (spiralT * 0.16) % 1;

      const rawRadMax =
        typeof params.pourRadiusMax01 === 'number' &&
        Number.isFinite(params.pourRadiusMax01) &&
        params.pourRadiusMax01 > 0.05
          ? params.pourRadiusMax01
          : undefined;
      const fullMaxR01 = Math.max(0.80, Math.min(0.94, rawRadMax ?? 0.88));
      const modMaxR01 = Math.max(0.52, Math.min(0.72, rawRadMax ?? 0.58));

      let leadLocalX = 0;
      let leadLocalZ = 0;
      if (isPouring) {
        if (trajectory === 'full_spiral') {
          const r = (0.08 + sweepU * (fullMaxR01 - 0.08)) * bedR;
          const th = sweepU * 3.75 * Math.PI * 2;
          localX = Math.cos(th) * r;
          localZ = Math.sin(th) * r;
          const leadU = Math.min(1, sweepU + 0.035);
          const lR = (0.08 + leadU * (fullMaxR01 - 0.08)) * bedR;
          const lTh = leadU * 3.75 * Math.PI * 2;
          leadLocalX = Math.cos(lTh) * lR;
          leadLocalZ = Math.sin(lTh) * lR;
        } else if (trajectory === 'modified_spiral') {
          const r = (0.10 + sweepU * (modMaxR01 - 0.10)) * bedR;
          const th = sweepU * 2.25 * Math.PI * 2;
          localX = Math.cos(th) * r;
          localZ = Math.sin(th) * r;
          const leadU = Math.min(1, sweepU + 0.045);
          const lR = (0.10 + leadU * (modMaxR01 - 0.10)) * bedR;
          const lTh = leadU * 2.25 * Math.PI * 2;
          leadLocalX = Math.cos(lTh) * lR;
          leadLocalZ = Math.sin(lTh) * lR;
        } else if (trajectory === 'circle_to_center') {
          if (sweepU <= 0.45) {
            const th = (sweepU / 0.45) * Math.PI * 2;
            const r = 0.78 * bedR;
            localX = Math.cos(th) * r;
            localZ = Math.sin(th) * r;
            const lTh = th + 0.36;
            leadLocalX = Math.cos(lTh) * r;
            leadLocalZ = Math.sin(lTh) * r;
          } else if (sweepU <= 0.58) {
            const s = (sweepU - 0.45) / 0.13;
            const pt = sampleUnitHookPoint(s);
            localX = pt.x * bedR;
            localZ = pt.z * bedR;
            const lPt = sampleUnitHookPoint(Math.min(1, s + 0.15));
            leadLocalX = lPt.x * bedR;
            leadLocalZ = lPt.z * bedR;
          } else {
            const microR = 0.028 * bedR;
            localX = Math.cos(spiralT * 1.4) * microR;
            localZ = Math.sin(spiralT * 1.4) * microR;
            leadLocalX = 0;
            leadLocalZ = 0;
          }
        } else if (trajectory === 'outer_moat') {
          const r = 1.15 * bedR;
          const th = spiralT * 1.35;
          localX = Math.cos(th) * r;
          localZ = Math.sin(th) * r;
          leadLocalX = Math.cos(th + 0.45) * r;
          leadLocalZ = Math.sin(th + 0.45) * r;
        } else if (trajectory === 'dispersion_screen') {
          const r = 0.36 * bedR;
          const th = spiralT * 1.65;
          localX = Math.cos(th) * r;
          localZ = Math.sin(th) * r;
          leadLocalX = Math.cos(th + 0.48) * r;
          leadLocalZ = Math.sin(th + 0.48) * r;
        } else {
          // `center_column`: steady dead-center laminar pour (`<= 0.04 * R_bed`)!
          const r = 0.032 * bedR;
          localX = Math.cos(spiralT * 1.4) * r;
          localZ = Math.sin(spiralT * 1.4) * r;
          leadLocalX = 0;
          leadLocalZ = 0;
        }
      }

      const targetPose = isPouring ? 1 : 0;
      const k = params.reducedMotion ? 1 : 1 - Math.exp(-6.2 * dt);
      this._pourPose01 += (targetPose - this._pourPose01) * k;
      if (!isPouring && this._pourPose01 < 0.025) {
        this._pourPose01 = 0;
      }

      // Decisively retract kettle completely out of the tight `65–80%` macro frame when non-pouring!
      const safeRestX = Math.max(3.35, computeKettleBrewRestX(params.pourClearanceWorld.rightExtentX) + 1.15);
      this._brewRestX = safeRestX;
      this._kettleGroup.visible = params.usesGooseneckPour && (isPouring || this._pourPose01 >= 0.025);

      const targetAnchorX = trajectory === 'outer_moat' ? 0 : params.pourTargetWorld.x;
      const targetAnchorZ = trajectory === 'outer_moat' ? 0 : params.pourTargetWorld.z;
      const waterLvl = Math.max(0, Math.min(1, params.waterLevel01 ?? 0));
      const bloomLvl = Math.max(0, Math.min(1, params.bloom01 ?? 0));
      // BT-192.1: Keep Top-View pour trajectory guides strictly ABOVE maximum live rising slurry &
      // bloom dome height (`waterLevel01 > 0` / `slurryBloom01 > 0`) so clicking real `#/brew` step
      // pills NEVER buries the `0.88R` spiral or `0.58R` modified spiral beneath opaque tan coffee slurry!
      const liveSlurryCeilY =
        params.pourTargetWorld.y + 0.30 + waterLvl * 0.24 + bloomLvl * 0.12;
      const guideY =
        trajectory === 'outer_moat' || trajectory === 'dispersion_screen'
          ? params.pourClearanceWorld.topRimWorldY + 0.025
          : Math.min(
              params.pourClearanceWorld.topRimWorldY + 0.012,
              Math.max(liveSlurryCeilY, params.pourClearanceWorld.topRimWorldY - 0.10),
            );
      const hitX = targetAnchorX + localX;
      const hitY =
        trajectory === 'outer_moat' || trajectory === 'dispersion_screen'
          ? params.pourTargetWorld.y
          : Math.min(params.pourClearanceWorld.topRimWorldY - 0.04, Math.max(params.pourTargetWorld.y + 0.05, guideY - 0.045));
      const hitZ = targetAnchorZ + localZ;

      const effectivePourCm =
        params.pourHeightCm ??
        (trajectory === 'dispersion_screen' ? 2.5 : trajectory === 'center_column' ? 3.5 : 6);
      // Mathematical BT-040 + BT-176 pour-height physics (`3 cm` low gentle vs `11 cm` high Gagné laminar agitation)!
      const safePivot = computeKettlePourPivot(
        hitX,
        hitY,
        params.pourClearanceWorld.topRimWorldY,
        effectivePourCm,
      );
      const pourPivotX = safePivot.x;
      const pourPivotY = safePivot.y;
      const pourPivotZ = hitZ + 0.02;

      const t = this._pourPose01;
      const smoothT = t * t * (3 - 2 * t);
      const liftArch = Math.sin(smoothT * Math.PI) * 0.18;

      this._kettlePivot.position.set(
        this._brewRestX + (pourPivotX - this._brewRestX) * smoothT,
        this._brewRestY + (pourPivotY - this._brewRestY) * smoothT + liftArch,
        this._brewRestZ + (pourPivotZ - this._brewRestZ) * smoothT,
      );

      // Tilt forward (+Z rotation dips -X gooseneck spout lip) or decisively upright (`0°`) when retracted!
      const wristYaw = smoothT * (localZ * 0.42);
      const wristTilt = smoothT * (-localX * 0.16);
      const tiltRad = smoothT * (0.30 + params.pourFlow01 * 0.12) + wristTilt;
      const yawRad = -0.22 * (1 - smoothT) + wristYaw;
      this._kettlePivot.rotation.set(0, yawRad, tiltRad);

      // Compute exact world position of rotated spout lip for `< 2mm` zero-gap water ribbon + 3D Height Datum Bracket!
      const showStream = isPouring && this._pourPose01 > 0.56;
      this._streamMesh.visible = showStream;
      this._rippleMesh.visible = showStream;
      this._rippleMeshOuter.visible = showStream;
      this._heightDatumGroup.visible = showStream;

      if (showStream) {
        this._kettlePivot.toGlobal(this._spoutTipLocal, this._spoutTipWorld);
        const startX = this._spoutTipWorld.x;
        const startY = this._spoutTipWorld.y;
        const startZ = this._spoutTipWorld.z;
        const dx = hitX - startX;
        const dy = hitY - startY;
        const dz = hitZ - startZ;

        for (let i = 0; i < STREAM_POINT_COUNT; i++) {
          const u = i / (STREAM_POINT_COUNT - 1);
          const hCurve = 1 - Math.pow(1 - u, 1.48);
          const vCurve = Math.pow(u, 1.72);
          const shimmer = params.reducedMotion
            ? 0
            : Math.sin(u * 14 - params.timeSec * 22) * 0.0036 * u;

          this._streamPoints[i * 3] = startX + dx * hCurve + shimmer;
          this._streamPoints[i * 3 + 1] = startY + dy * vCurve;
          this._streamPoints[i * 3 + 2] = startZ + dz * hCurve;
        }

        this._streamRibbon.setPoints(this._streamPoints);
        this._streamMat.baseColor = 0x9cd8f4;
        if (this._streamMat.emissive) {
          this._streamMat.emissive.color = 0xe6f8ff;
          this._streamMat.emissive.strength = 0.22;
        }
        this._streamMat.alpha = Math.min(0.94, 0.56 + params.pourFlow01 * 0.38);
        this._streamMat.data.flowSpeed = params.reducedMotion ? 0 : 14.0 + params.pourFlow01 * 10.0;
        this._streamMat.data.flowIntensity = 0.65 + params.pourFlow01 * 0.55;

        // `BT-176` 3D Vertical Graduated Brass/Amber Pour-Height Datum Bracket connecting spout tip down to slurry!
        const spanY = Math.max(0.22, startY - hitY);
        this._heightDatumGroup.position.set(hitX + 0.16, hitY, hitZ + 0.06);
        this._heightDatumRodMesh.scale.set(1, spanY, 1);
        this._heightDatumTopTick.position.y = spanY;
        this._heightDatumMidTickA.position.y = spanY * 0.33;
        this._heightDatumMidTickB.position.y = spanY * 0.66;
        const cmVal = effectivePourCm;
        if (cmVal <= 5) {
          this._heightDatumMat.baseColor = 0x3ec47f;
          if (this._heightDatumMat.emissive) this._heightDatumMat.emissive.color = 0x4ef59f;
        } else if (cmVal >= 8.5) {
          this._heightDatumMat.baseColor = 0xff9436;
          if (this._heightDatumMat.emissive) this._heightDatumMat.emissive.color = 0xffa838;
        } else {
          this._heightDatumMat.baseColor = 0xf4be52;
          if (this._heightDatumMat.emissive) this._heightDatumMat.emissive.color = 0xffcc54;
        }

        // Dual staggered concentric water impact ripples radiating smoothly across the coffee bed!
        const p1 = params.reducedMotion ? 0.35 : (params.timeSec * 1.9) % 1;
        const s1 = 0.24 + p1 * 1.18;
        this._rippleMesh.position.set(hitX, hitY + 0.012, hitZ);
        this._rippleMesh.scale.set(s1, 0.6, s1);
        this._rippleMat.baseColor = 0xf5e5ce;
        if (this._rippleMat.emissive) {
          this._rippleMat.emissive.color = 0xfff5e4;
          this._rippleMat.emissive.strength = 0.24;
        }
        this._rippleMat.alpha = Math.max(0, (1 - p1) * 0.76);

        const p2 = params.reducedMotion ? 0.72 : (params.timeSec * 1.9 + 0.5) % 1;
        const s2 = 0.24 + p2 * 1.18;
        this._rippleMeshOuter.position.set(hitX, hitY + 0.010, hitZ);
        this._rippleMeshOuter.scale.set(s2, 0.55, s2);
        this._rippleMatOuter.alpha = Math.max(0, (1 - p2) * 0.64);
      }

      // `BT-176` Interactive 3D Barista Instrument Demos (`close_valve` / `open_valve` / `snap_cap` / `stir_crust` / `tamp_level` / `swirl_gentle` / `shake_level`)
      const baseY = params.vesselBaseY ?? 0.095;
      const pulse01 = params.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(params.timeSec * 5.2);

      // 1. Bold Saturated Coral-Gold Glowing 3D Directional Valve / Cap Chevron Arrow + Pulse Ring (`BT-180`)
      const showValveCue = cue === 'close_valve' || cue === 'open_valve' || cue === 'snap_cap';
      this._valveChevronGroup.visible = showValveCue;
      if (showValveCue) {
        const bob = params.reducedMotion ? 0 : Math.sin(params.timeSec * 5.4) * 0.07;
        this._valveArrowPivot.scale.set(1.25, 1.25, 1.25);
        if (cue === 'close_valve') {
          // Pointing BOLD UP right beside the Hario Switch / Pulsar toggle paddle in saturated Coral-Gold!
          this._valveChevronGroup.position.set(0.72, baseY + 1.44 + bob, 0.24);
          this._valveArrowPivot.rotation.set(0, 0, 0);
          this._valveChevronMat.baseColor = 0xe84d18;
          if (this._valveChevronMat.emissive) {
            this._valveChevronMat.emissive.color = 0xff6e24;
            this._valveChevronMat.emissive.strength = 0.92;
          }
          this._valvePulseRingMat.baseColor = 0xf5a824;
          if (this._valvePulseRingMat.emissive) {
            this._valvePulseRingMat.emissive.color = 0xffa020;
            this._valvePulseRingMat.emissive.strength = 1.05;
          }
          this._valvePulseRingMesh.position.set(0, -0.22, 0);
        } else if (cue === 'open_valve') {
          // Pointing BOLD DOWN directly at the Hario Switch toggle paddle in unmistakable saturated Coral-Gold!
          this._valveChevronGroup.position.set(0.72, baseY + 1.64 - bob, 0.24);
          this._valveArrowPivot.rotation.set(0, 0, Math.PI);
          this._valveChevronMat.baseColor = 0xe84d18;
          if (this._valveChevronMat.emissive) {
            this._valveChevronMat.emissive.color = 0xff6e24;
            this._valveChevronMat.emissive.strength = 0.96;
          }
          this._valvePulseRingMat.baseColor = 0xf5a824;
          if (this._valvePulseRingMat.emissive) {
            this._valvePulseRingMat.emissive.color = 0xffa020;
            this._valvePulseRingMat.emissive.strength = 1.08;
          }
          this._valvePulseRingMesh.position.set(0, -0.34, 0);
        } else {
          // `snap_cap`: Bold DOWN arrow centered above dispersion cap rim
          this._valveChevronGroup.position.set(0, params.pourClearanceWorld.topRimWorldY + 0.36 - bob, 0.14);
          this._valveArrowPivot.rotation.set(0, 0, Math.PI);
          this._valveChevronMat.baseColor = 0xf09220;
          if (this._valveChevronMat.emissive) {
            this._valveChevronMat.emissive.color = 0xffa828;
            this._valveChevronMat.emissive.strength = 0.95;
          }
          this._valvePulseRingMat.baseColor = 0xffcf5c;
          if (this._valvePulseRingMat.emissive) {
            this._valvePulseRingMat.emissive.color = 0xffb838;
            this._valvePulseRingMat.emissive.strength = 1.0;
          }
          this._valvePulseRingMesh.position.set(0, -0.28, 0);
        }
        const ringS = 0.96 + pulse01 * 0.40;
        this._valvePulseRingMesh.scale.set(ringS, ringS, 1);
        this._valvePulseRingMat.alpha = 0.56 + (1 - pulse01) * 0.42;
      }

      // 2. Sculpted 3D Brushed-Stainless Barista Stir Spoon (`stir_crust` — smooth barista Figure-8 stir path!)
      const showStirSpoon = cue === 'stir_crust';
      this._stirSpoonGroup.visible = showStirSpoon;
      if (showStirSpoon) {
        const stirT = params.reducedMotion ? 0.75 : params.timeSec * 2.6;
        const stirR = Math.min(0.28, Math.max(0.15, bedR * 0.56));
        // Classic barista gentle figure-8 / lemniscate stir breaking the coffee crust evenly!
        const sx = params.pourTargetWorld.x + Math.sin(stirT) * stirR;
        const sz = params.pourTargetWorld.z + Math.sin(stirT * 2.0) * (stirR * 0.54);
        const sy = Math.max(params.pourTargetWorld.y - 0.02, params.pourClearanceWorld.topRimWorldY - 0.34);
        this._stirSpoonGroup.position.set(sx, sy, sz);
        this._stirSpoonGroup.rotation.set(
          Math.cos(stirT * 2.0) * 0.14,
          -stirT * 0.22,
          -0.18 - Math.cos(stirT) * 0.12,
        );
      }

      // 3. Sculpted 3D 58mm Calibrated Barista Tamper (`tamp_level`)
      const showTamper = cue === 'tamp_level';
      this._tamperGroup.visible = showTamper;
      if (showTamper) {
        const pressWave = params.reducedMotion ? 0.72 : 0.5 - 0.5 * Math.cos(params.timeSec * 2.8);
        const topY = params.pourClearanceWorld.topRimWorldY + 0.34;
        const seatY = params.pourClearanceWorld.topRimWorldY - 0.02;
        this._tamperGroup.position.set(
          params.pourTargetWorld.x,
          topY + (seatY - topY) * pressWave,
          params.pourTargetWorld.z,
        );
      }

      // 4. Outer Dripper Body Wrist-Swirl Orbital Arcs (`swirl_gentle`) & Level-Shake Bars (`shake_level`)
      const showBodySwirl = cue === 'swirl_gentle' || params.activeStepKind === 'swirl';
      this._bodySwirlGroup.visible = showBodySwirl;
      if (showBodySwirl) {
        this._bodySwirlGroup.position.set(
          params.pourTargetWorld.x,
          params.pourClearanceWorld.topRimWorldY - 0.34,
          params.pourTargetWorld.z,
        );
        this._bodySwirlGroup.rotation.y = params.reducedMotion ? 0.3 : -params.timeSec * 2.6;
        this._bodySwirlMat.alpha = 0.76 + pulse01 * 0.22;
      }

      const showBodyShake = cue === 'shake_level';
      this._bodyShakeGroup.visible = showBodyShake;
      if (showBodyShake) {
        const jiggleX = params.reducedMotion ? 0 : Math.sin(params.timeSec * 16.0) * 0.09;
        this._bodyShakeGroup.position.set(
          params.pourTargetWorld.x + jiggleX,
          params.pourClearanceWorld.topRimWorldY - 0.22,
          params.pourTargetWorld.z,
        );
        this._bodyShakeMat.alpha = 0.78 + pulse01 * 0.20;
      }

      // Live 3D Barista Pour-Target Coaching Ring (`BT-093` / `BT-164` / `BT-176`):
      // Active during open-top pour/bloom/swirl OR `stir_crust` (showing circular stir arrows!),
      // strictly hidden at 0.0g IDLE/complete AND during mechanical plunge/lever/valve/machine phases!
      const isMechanicalPhase =
        params.activeStepKind === 'plunge_press' ||
        params.activeStepKind === 'lever_pull' ||
        params.activeStepKind === 'valve_release' ||
        params.activeStepKind === 'machine_extract' ||
        cue === 'close_valve' ||
        cue === 'open_valve' ||
        cue === 'snap_cap' ||
        cue === 'tamp_level';
      const isCoachActive =
        (params.usesGooseneckPour || showStirSpoon) &&
        !isMechanicalPhase &&
        (showStirSpoon ||
          (params.phase !== 'idle' &&
            params.phase !== 'prep' &&
            params.phase !== 'complete' &&
            params.phase !== 'cupping'));

      const hasExplicitTrajectory = Boolean(
        params.pourTrajectory && params.pourTrajectory !== 'none',
      );
      const showTrajectoryGuide =
        !showStirSpoon &&
        (isPouring ||
          (hasExplicitTrajectory &&
            (params.phase === 'bloom' ||
              params.phase === 'pour' ||
              params.activeStepKind === 'pour_spiral' ||
              params.activeStepKind === 'pour_center' ||
              params.activeStepKind === 'bloom')));

      this._guideGroup.visible = isCoachActive;
      const isBloomDegasWait =
        isCoachActive && !showStirSpoon && params.phase === 'bloom' && !isPouring && !showTrajectoryGuide;
      const isBloomPourBubbling = isCoachActive && !showStirSpoon && params.phase === 'bloom' && isPouring;
      const showBloomBubbles = isBloomDegasWait || isBloomPourBubbling;
      this._bloomBubbleGroup.visible = showBloomBubbles;

      if (showBloomBubbles) {
        const degasIntensity = isBloomDegasWait ? 1.0 : 0.48;
        const bedRadius = Math.max(0.16, params.pourSpiralRadius * 1.15);
        const swellCycle = params.reducedMotion
          ? 0.6
          : 0.5 + 0.5 * Math.sin(params.timeSec * 2.1);

        // Seat cleanly atop the swollen bloom dome (`+0.115`) so all 14 CO₂ crema micro-bubbles glisten unburied!
        this._bloomBubbleGroup.position.set(
          params.pourTargetWorld.x,
          params.pourTargetWorld.y + 0.115,
          params.pourTargetWorld.z,
        );
        const domeScaleXZ = (bedRadius / 0.24) * (0.94 + swellCycle * 0.10);
        const domeScaleY = (0.76 + swellCycle * 0.52) * degasIntensity;
        this._bloomDomeMesh.scale.set(domeScaleXZ, domeScaleY, domeScaleXZ);
        this._bloomDomeMat.alpha = (0.24 + swellCycle * 0.24) * degasIntensity;
        this._bloomBubbleMat.alpha = (0.76 + swellCycle * 0.22) * degasIntensity;

        for (let i = 0; i < this._bloomBubbles.length; i++) {
          const b = this._bloomBubbles[i];
          const life = params.reducedMotion
            ? 0.55
            : (params.timeSec * b.speed * 0.45 + b.phaseOffset) % 1;
          // Smooth swell up (`0..0.76`), bright glisten crest, crisp degas pop (`0.76..1.0`)!
          const popEnv =
            life < 0.76
              ? Math.sin((life / 0.76) * Math.PI * 0.5)
              : Math.max(0, 1 - (life - 0.76) / 0.24);
          const r = bedRadius * b.radiusFrac;
          const domeLift = (1 - b.radiusFrac * b.radiusFrac) * 0.044 * domeScaleY;
          const bx = Math.cos(b.angle) * r;
          const bz = Math.sin(b.angle) * r;
          const by = 0.012 + domeLift + life * 0.028 * degasIntensity;
          const sc = Math.max(0.01, b.baseScale * popEnv * (isBloomDegasWait ? 1.24 : 0.80));
          b.mesh.position.set(bx, by, bz);
          b.mesh.scale.set(sc, sc * 0.82, sc);
        }
      }

      if (isCoachActive) {
        // BT-192.1: `guideY` is anchored strictly above maximum live rising slurry + CO₂ bloom dome!
        this._guideGroup.position.set(targetAnchorX, guideY, targetAnchorZ);
        this._guideStartDotGroup.position.set(0, 0, 0);

        const breath = params.reducedMotion
          ? 0.5
          : 0.5 + 0.5 * Math.sin(params.timeSec * 3.1);

        // Reset all 6 trajectory sub-assemblies cleanly before activating the exact active trajectory!
        this._guideOuterRingMesh.visible = false;
        this._guideSpiralContainer.visible = false;
        this._trajNoBypassRimGroup.visible = false;
        this._trajModSpiralGroup.visible = false;
        this._trajCircleToCenterGroup.visible = false;
        this._trajCenterColumnGroup.visible = false;
        this._trajOuterMoatGroup.visible = false;
        this._trajDispersionGroup.visible = false;
        this._guideStartDotGroup.visible = false;
        this._guideMidWaveMesh.visible = false;
        this._guideInnerRingMesh.visible = false;
        this._guideCenterDimeMesh.visible = false;
        this._guideBeadMesh.visible = false;
        this._swirlArcGroup.visible = false;

        if (showTrajectoryGuide && trajectory === 'full_spiral') {
          // 1. `full_spiral` (`0.08R -> 0.88R`, 3.75 full turns + 6 `➤` arrowheads + `0.95R` 4mm No-Bypass Rim Ring!)
          const spiralScale = bedR * (fullMaxR01 / 0.88);
          this._guideSpiralContainer.visible = true;
          this._guideSpiralContainer.scale.set(spiralScale, 1.0, spiralScale);
          this._guideSpiralContainer.rotation.y = 0; // Locked cleanly to live kettle trajectory!
          this._guideSpiralCurveMat.alpha = 0.88 + breath * 0.10;
          if (this._guideSpiralCurveMat.emissive) {
            this._guideSpiralCurveMat.emissive.strength = 1.24 + breath * 0.28;
          }

          // Segmented `4 mm No-Bypass Rim Ring` anchored at exact `0.95 * R_bed`!
          this._trajNoBypassRimGroup.visible = true;
          this._trajNoBypassRimGroup.scale.set(bedR, 1.0, bedR);
          this._trajNoBypassRimMat.alpha = 0.56 + breath * 0.18;

          // High-contrast glowing `● START` origin disc & terracotta halo at center!
          this._guideStartDotGroup.visible = true;
          const startS = Math.max(0.75, bedR * 2.05) * (0.96 + breath * 0.12);
          this._guideStartDotGroup.scale.set(startS, 1.0, startS);

          // Orbiting lead target bead glides ahead of impact while pouring; hides cleanly when paused!
          if (isPouring) {
            this._guideBeadMesh.visible = true;
            this._guideBeadMesh.position.set(leadLocalX, 0.026, leadLocalZ);
            const beadScale = Math.max(0.85, bedR * 2.15) * (1.02 + breath * 0.18);
            this._guideBeadMesh.scale.set(beadScale, beadScale, beadScale);
          }
        } else if (showTrajectoryGuide && trajectory === 'modified_spiral') {
          // 2. `modified_spiral` (`0.10R -> 0.58R`, 2.25 tighter inner turns + 4 `➤` arrowheads + faint `0.88R` quiet outer wall ring!)
          this._trajModSpiralGroup.visible = true;
          this._trajModSpiralGroup.scale.set(bedR, 1.0, bedR);
          const innerScale = modMaxR01 / 0.58;
          this._trajModSpiralCurveContainer.scale.set(innerScale, 1.0, innerScale);
          this._trajModSpiralMat.alpha = 0.88 + breath * 0.10;
          this._trajModQuietRefMat.alpha = 0.36 + breath * 0.10;

          this._guideStartDotGroup.visible = true;
          const startS = Math.max(0.75, bedR * 2.0) * (0.96 + breath * 0.12);
          this._guideStartDotGroup.scale.set(startS, 1.0, startS);

          if (isPouring) {
            this._guideBeadMesh.visible = true;
            this._guideBeadMesh.position.set(leadLocalX, 0.026, leadLocalZ);
            const beadScale = Math.max(0.85, bedR * 2.1) * (1.02 + breath * 0.18);
            this._guideBeadMesh.scale.set(beadScale, beadScale, beadScale);
          }
        } else if (showTrajectoryGuide && trajectory === 'circle_to_center') {
          // 3. `circle_to_center` (Patrik Rolf / April Hybrid: bold `0.78R` outer circle -> S-hook -> `● CENTER`!)
          this._trajCircleToCenterGroup.visible = true;
          this._trajCircleToCenterGroup.scale.set(bedR, 1.0, bedR);
          this._trajCircleMat.alpha = 0.88 + breath * 0.10;

          this._guideStartDotGroup.visible = true;
          this._guideStartDotGroup.position.set(0.78 * bedR, 0.008, 0);
          const startS = Math.max(0.72, bedR * 1.95) * (0.96 + breath * 0.12);
          this._guideStartDotGroup.scale.set(startS, 1.0, startS);

          if (isPouring) {
            this._guideBeadMesh.visible = true;
            this._guideBeadMesh.position.set(leadLocalX, 0.028, leadLocalZ);
            const beadScale = Math.max(0.85, bedR * 2.15) * (1.02 + breath * 0.18);
            this._guideBeadMesh.scale.set(beadScale, beadScale, beadScale);
          }
        } else if (showTrajectoryGuide && trajectory === 'outer_moat') {
          // 4. `outer_moat` (`Ceado Hoop` `1.15R` outer annular terracotta moat + 4 orbital `➤` arrowheads, dry center tower!)
          this._trajOuterMoatGroup.visible = true;
          this._trajOuterMoatGroup.scale.set(bedR, 1.0, bedR);
          this._trajOuterMoatGroup.rotation.y = params.reducedMotion ? 0 : -spiralT * 0.45;
          this._trajOuterMoatMat.alpha = 0.88 + breath * 0.10;

          this._guideStartDotGroup.visible = true;
          this._guideStartDotGroup.position.set(1.15 * bedR, 0.008, 0);
          const startS = 0.96 + breath * 0.12;
          this._guideStartDotGroup.scale.set(startS, 1.0, startS);

          if (isPouring) {
            this._guideBeadMesh.visible = true;
            this._guideBeadMesh.position.set(leadLocalX, 0.028, leadLocalZ);
            const beadScale = 1.02 + breath * 0.18;
            this._guideBeadMesh.scale.set(beadScale, beadScale, beadScale);
          }
        } else if (showTrajectoryGuide && trajectory === 'dispersion_screen') {
          // 5. `dispersion_screen` (`NextLevel Pulsar` `0.42R` gentle dispersion cap ring + low `2.5 cm` datum!)
          this._trajDispersionGroup.visible = true;
          this._trajDispersionGroup.scale.set(bedR, 1.0, bedR);
          this._trajDispersionMat.alpha = 0.82 + breath * 0.14;

          if (isPouring) {
            this._guideBeadMesh.visible = true;
            this._guideBeadMesh.position.set(leadLocalX, 0.024, leadLocalZ);
            const beadScale = Math.max(0.76, bedR * 1.9) * (0.98 + breath * 0.16);
            this._guideBeadMesh.scale.set(beadScale, beadScale, beadScale);
          }
        } else if (showTrajectoryGuide || isStallCenterRescue) {
          // 6. `center_column` (`0.15R` stationary center bullseye + 4 inward radial hydraulic arrows N/E/S/W!)
          this._trajCenterColumnGroup.visible = true;
          this._trajCenterColumnGroup.scale.set(bedR, 1.0, bedR);
          this._trajCenterInwardMat.alpha = 0.80 + breath * 0.18;

          this._guideStartDotGroup.visible = true;
          const startS = Math.max(0.78, bedR * 2.15) * (0.94 + breath * 0.16);
          this._guideStartDotGroup.scale.set(startS, 1.0, startS);

          if (isPouring) {
            this._guideBeadMesh.visible = true;
            this._guideBeadMesh.position.set(localX * 0.5, 0.026, localZ * 0.5);
            const beadScale = Math.max(0.80, bedR * 1.95) * (0.96 + breath * 0.18);
            this._guideBeadMesh.scale.set(beadScale, beadScale, beadScale);
          }
        } else if (isBloomDegasWait) {
          // 7. Bloom Degas Wait: Calm breathing Botanical Sage-Emerald hold ring cradling live CO₂ bloom bubbles!
          this._guideOuterRingMesh.visible = true;
          const holdScale = (bedR * 0.88) / 0.26 * (0.96 + breath * 0.08);
          this._guideOuterRingMesh.scale.set(holdScale, 1.0, holdScale);
          this._guideOuterRingMat.baseColor = 0x2d7a53;
          this._guideOuterRingMat.alpha = 0.62 + breath * 0.24;
          if (this._guideOuterRingMat.emissive) {
            this._guideOuterRingMat.emissive.color = 0x3ec47f;
            this._guideOuterRingMat.emissive.strength = 0.72 + breath * 0.26;
          }
        } else {
          // 8. Stir / Swirl / Steep / Drawdown Wait: Botanical Sage-Emerald hold ring + rotating twin directional arcs!
          this._guideOuterRingMesh.visible = true;
          const holdScale = (bedR * 0.78) / 0.26 * (0.97 + breath * 0.06);
          this._guideOuterRingMesh.scale.set(holdScale, 1.0, holdScale);
          this._guideOuterRingMat.baseColor = 0x2d7a53;
          this._guideOuterRingMat.alpha = 0.44 + breath * 0.18;
          if (this._guideOuterRingMat.emissive) {
            this._guideOuterRingMat.emissive.color = 0x3ec47f;
            this._guideOuterRingMat.emissive.strength = 0.56 + breath * 0.22;
          }

          const isClosedSteepHold = params.activeStepKind === 'steep_closed';
          this._swirlArcGroup.visible = showStirSpoon || !isClosedSteepHold;
          this._swirlArcGroup.scale.set(holdScale, 1.0, holdScale);
          this._swirlArcGroup.rotation.y = params.reducedMotion ? 0 : -params.timeSec * (showStirSpoon ? 2.4 : 1.45);
          this._swirlArcMat.baseColor = 0x329263;
          if (this._swirlArcMat.emissive) this._swirlArcMat.emissive.color = 0x4de097;
          this._swirlArcMat.alpha = 0.78 + breath * 0.20;
          this._swirlHeadMat.alpha = 0.88 + breath * 0.12;
        }
      }
      // `Sprint 15` Post-Pour `TRPM5` (`130°F–145°F`) Peak Sweetness warm golden cup-rim shimmer!
      const coolingF = params.postPourCoolingTempF;
      const hasCoolingF = typeof coolingF === 'number' && Number.isFinite(coolingF);
      const inSweetWindow = hasCoolingF && coolingF >= 126 && coolingF <= 150;
      this._trpm5SweetSpotGroup.visible = inSweetWindow;
      if (inSweetWindow) {
        // Peak envelope `1.0` inside `130°F–145°F`, tapering smoothly at edges `126..130` & `145..150`
        const sweetEnv =
          coolingF >= 130 && coolingF <= 145
            ? 1.0
            : coolingF < 130
              ? (coolingF - 126) / 4
              : (150 - coolingF) / 5;
        const shimmerPulse = params.reducedMotion
          ? 0.6
          : 0.5 + 0.5 * Math.sin(params.timeSec * 2.6);
        const baseY = params.vesselBaseY ?? 0;
        const rimTopY = params.pourClearanceWorld.topRimWorldY;
        const isMachine =
          params.methodId === 'espresso' ||
          params.methodId === 'flair_58' ||
          params.methodId === 'philips5500';
        // Outer golden honey shimmer frames the brewed glass server meniscus cleanly OUTSIDE the glass;
        // inner shimmer ring floats gently just ABOVE the aromatic top rim where relaxed steam curls!
        const serverMeniscusY = isMachine ? baseY + 0.54 : baseY + 0.62;
        const upperRimY = isMachine ? baseY + 0.64 : rimTopY + 0.045;
        const serverScale = isMachine
          ? 0.68
          : Math.max(0.86, Math.min(1.22, (params.pourClearanceWorld.rimOuterRadius ?? 0.78) * 1.16));
        const rimScale = isMachine
          ? 0.56
          : Math.max(0.78, Math.min(1.42, (params.pourClearanceWorld.rimOuterRadius ?? 0.78) * 1.48));

        this._trpm5SweetSpotGroup.position.set(
          params.steamOriginWorld.x,
          0,
          params.steamOriginWorld.z,
        );
        const sOuter = serverScale * (0.98 + shimmerPulse * 0.05);
        const sInner = rimScale * (0.96 + (1 - shimmerPulse) * 0.05);
        this._trpm5OuterRingMesh.position.set(0, serverMeniscusY, 0);
        this._trpm5OuterRingMesh.scale.set(sOuter, 1, sOuter);
        this._trpm5InnerRingMesh.position.set(0, upperRimY, 0);
        this._trpm5InnerRingMesh.scale.set(sInner, 1, sInner);
        this._trpm5HaloMat.alpha = sweetEnv * (0.56 + shimmerPulse * 0.30);
        if (this._trpm5HaloMat.emissive) {
          this._trpm5HaloMat.emissive.color = 0xffb832;
          this._trpm5HaloMat.emissive.strength = sweetEnv * (0.96 + shimmerPulse * 0.36);
        }
      }
    }

    // Update GPU backlit steam particle emitter (works on BOTH Front Door & Brew Studio, with `TRPM5` cooling relaxation!)
    if (this._steamSystem) {
      this._steamSystem.position.set(
        params.steamOriginWorld.x,
        params.steamOriginWorld.y,
        params.steamOriginWorld.z,
      );

      const coolingF = params.postPourCoolingTempF;
      const hasCoolingF =
        params.isBrewMode && typeof coolingF === 'number' && Number.isFinite(coolingF);
      // Peer-reviewed `TRPM5` cooling steam curve (`195°F` vigorous -> `145–130°F` calm lazy sweet-spot wisps -> `<112°F` quiet!)
      let coolingSteamScale = 1.0;
      if (hasCoolingF) {
        if (coolingF >= 175) {
          coolingSteamScale = 1.0;
        } else if (coolingF >= 145) {
          coolingSteamScale = 0.48 + ((coolingF - 145) / 30) * 0.52;
        } else if (coolingF >= 130) {
          coolingSteamScale = 0.24 + ((coolingF - 130) / 15) * 0.24;
        } else if (coolingF >= 112) {
          coolingSteamScale = 0.04 + ((coolingF - 112) / 18) * 0.20;
        } else {
          coolingSteamScale = 0;
        }
      }

      const heatFactor = hasCoolingF
        ? coolingSteamScale
        : Math.max(0, Math.min(1, (params.tempC - 55) / 42));
      const shopBoost = !params.isBrewMode && params.barIntentFocus === 'coffee-shop' ? 1.35 : 1.0;
      const phaseBoost = !params.isBrewMode
        ? 1.15 * shopBoost
        : hasCoolingF
          ? 0.92
          : params.phase === 'bloom' || params.phase === 'pour'
            ? 1.0
            : params.phase === 'steep' || params.phase === 'drawdown'
              ? 0.72
              : params.phase === 'complete' || params.phase === 'cupping'
                ? 0.48
                : 0.14;

      const baseRate = (!params.isBrewMode ? 22 : 16) * heatFactor * phaseBoost * params.particleBudget01;
      // Under prefers-reduced-motion, stop continuous steam particle drift completely while keeping liquid/rings crisp!
      this._steamSystem.emitRate = params.reducedMotion ? 0 : baseRate;
      if (params.reducedMotion) {
        this._steamSystem.clear?.();
      } else {
        this._steamSystem.update(params.ticker);
      }
    }

    return { localX, localZ, welcomePour01, welcomeServerFill01 };
  }

  /** Clean GPU teardown of kettle Model3D, coaster, ribbon, and steam system. */
  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;

    if (this._kettleModel && !this._kettleModel.destroyed) {
      this._kettleModel.destroy({ children: true });
      this._kettleModel = null;
    }
    if (this._kettleStandInGroup && !this._kettleStandInGroup.destroyed) {
      this._kettleStandInGroup.destroy({ children: true });
      this._kettleStandInGroup = null;
    }
    for (const m of this._kettleClonedMats) {
      m.destroy();
    }
    this._kettleClonedMats.length = 0;
    this._kettleWelcomeModelMats.length = 0;
    this._kettleBrewObsidianMat = null;
    this._mobileRegistry = null;

    if (this._steamSystem && !this._steamSystem.destroyed) {
      this._steamSystem.destroy();
    }
    if (this._steamTexture) {
      this._steamTexture.destroy(true);
    }
    if (this._coasterShadowTexture) {
      this._coasterShadowTexture.destroy(true);
    }
    for (const g of this._disposableGeos) g.destroy(true);
    for (const m of this._disposableMats) m.destroy();
    this._disposableGeos.length = 0;
    this._disposableMats.length = 0;
  }

  /** Binds the PowerVR/mobile-safe material registry so kettle swaps & async GLB mounts stay 100% `FlatMaterial` (`BT-191`). */
  setMaterialRegistry(registry: MobileStudioMaterialRegistry | null): void {
    this._mobileRegistry = registry;
    if (registry && !this._disposed) {
      registry.convertSubtree(this.root, true);
      if (this._kettleModel) {
        this._applyKettleModelMaterials(this._kettleUsingBrewMat);
      }
    }
  }

  private _attachKettleSource(source: Scene3DSource): void {
    const disableShadows = Boolean(this._mobileRegistry);
    const model = new Model3D({
      source,
      label: 'meshyGooseneckKettle',
      autoUpdate: false,
      castShadow: !disableShadows,
      receiveShadow: !disableShadows,
    });

    // Measure raw bounds (`[0.948, 0.596, 0.492]`) and center around center-of-mass pivot!
    const bounds = model.getLocalBounds();
    const size = bounds.getSize();
    const center = bounds.getCenter();
    const s = KETTLE_TARGET_HEIGHT / Math.max(0.05, size.y);

    model.scale.set(s, s, s);
    model.position.set(-center.x * s, -center.y * s, -center.z * s);

    // Exact pouring-lip calibration measured from `kettle_raw.glb` spout vertices:
    // raw halfFracs = [-0.9736, +0.5558 (center) / +0.532 (bottom lip), -0.0098]
    const halfW = (size.x * s) * 0.5;
    const halfH = (size.y * s) * 0.5;
    const halfD = (size.z * s) * 0.5;
    this._spoutTipLocal.set(-halfW * 0.974, halfH * 0.532, -halfD * 0.01);

    // Authentic Fellow Stagg powder-coated matte charcoal + satin oiled walnut PBR (`S8-3D-MATTE-CLAY`):
    // Zero clearcoat lacquer or vertical neon reflection bars!
    const clones: Array<{ destroy(): void }> = [];
    const welcomeModelMats: Array<Material3D | FlatMaterial> = [];
    model.materials = (m) => {
      if (m instanceof Material3D) {
        const tuned = m.clone({
          roughness: 0.66,
          metallic: 0.08,
          ior: 1.42,
          specular: { factor: 0.34, color: 0xfff5e8 },
        });
        clones.push(tuned);
        welcomeModelMats.push(tuned);
        return tuned;
      }
      welcomeModelMats.push(m as FlatMaterial);
      return m;
    };
    this._kettleClonedMats = clones;
    this._kettleWelcomeModelMats = welcomeModelMats;

    model.traverse((node) => {
      if (node instanceof Mesh3D) {
        node.castShadow = !disableShadows;
        node.receiveShadow = !disableShadows;
      }
    });

    this._kettlePivot.addChild(model);
    this._kettleModel = model;
    this._kettleLoaded = true;
    this._kettleUsingBrewMat = this._lastIsBrewMode;
    this._applyKettleModelMaterials(this._lastIsBrewMode);

    // Immediately swap out cold-load sculpted stand-in the exact frame real `kettle.glb` mounts!
    if (this._kettleStandInGroup) {
      this._kettleStandInGroup.visible = false;
      if (!this._kettleStandInGroup.destroyed) {
        this._kettleStandInGroup.destroy({ children: true });
      }
      this._kettleStandInGroup = null;
    }

    // BT-048: Immediately lock newly mounted kettle onto its exact active-mode coaster pose!
    if (this._pourPose01 < 0.05) {
      this.snapToRestPose(
        this._lastIsBrewMode,
        this._lastUsesGooseneckPour,
        this._lastRightExtentX,
      );
    }
  }

  /**
   * Swaps `kettle.glb` cleanly between its warm walnut-handle Home texture (`bar-welcome`, where
   * Beanjamin grips it!) and sleek All-Matte-Obsidian Studio Edition hardware on `#/brew` (`BT-190 #1`),
   * updating BOTH `Mesh3D` and internal `BatchedMesh3D` slots AND honoring `mobile-studio-lit` (`BT-191`)!
   */
  private _syncKettleMaterialForMode(isBrewMode: boolean): void {
    if (!this._kettleModel || !this._kettleBrewObsidianMat || this._kettleWelcomeModelMats.length === 0) {
      return;
    }
    if (isBrewMode === this._kettleUsingBrewMat) return;
    this._kettleUsingBrewMat = isBrewMode;
    this._applyKettleModelMaterials(isBrewMode);
  }

  private _applyKettleModelMaterials(isBrewMode: boolean): void {
    if (!this._kettleModel || !this._kettleBrewObsidianMat || this._kettleWelcomeModelMats.length === 0) {
      return;
    }
    const registry = this._mobileRegistry;
    const brewMat = registry
      ? registry.toMobileMaterial(this._kettleBrewObsidianMat)
      : this._kettleBrewObsidianMat;

    if (registry) {
      (this._kettleModel as unknown as { _castShadow?: boolean })._castShadow = false;
      this._kettleModel.traverse((node) => {
        if (node instanceof Mesh3D) {
          node.castShadow = false;
          node.receiveShadow = false;
        }
      });
    }

    this._kettleModel.materials = this._kettleWelcomeModelMats.map((welcomeMat) => {
      if (isBrewMode) return brewMat;
      if (registry && welcomeMat instanceof Material3D) {
        return registry.toMobileMaterial(welcomeMat);
      }
      return welcomeMat;
    });
  }

  /**
   * Sculpted matte-charcoal, turned-walnut, & brushed-brass gooseneck stand-in mounted ONLY
   * during cold-network streaming before `kettle.glb` resolves — zero empty brass coaster at t=0ms!
   */
  private _buildKettleStandIn(): Container3D {
    const group = new Container3D({
      label: 'gooseneckKettleStandIn',
      parent: this._kettlePivot,
    });
    const bodyMat = new Material3D({
      baseColor: 0x262524,
      roughness: 0.68,
      metallic: 0.08,
      ior: 1.42,
      specular: { factor: 0.34, color: 0xfff5e8 },
    });
    const walnutMat = new Material3D({
      baseColor: SUNLIT_PALETTE.walnut,
      roughness: 0.64,
      metallic: 0,
      ior: 1.40,
      specular: { factor: 0.26, color: 0xffead4 },
    });
    const collarMat = new Material3D({
      baseColor: SUNLIT_PALETTE.ceramicCream,
      roughness: 0.72,
      metallic: 0,
      specular: { factor: 0.24, color: 0xfff5ea },
    });
    this._disposableMats.push(bodyMat, walnutMat, collarMat);

    // Tapered matte-charcoal Stagg-style kettle body (`y = -0.53 .. +0.36`, centered on pivot)
    const bodyGeo = createLatheGeometry({
      points: [
        { r: 0, y: -0.53 },
        { r: 0.37, y: -0.53 },
        { r: 0.385, y: -0.49 },
        { r: 0.36, y: -0.22 },
        { r: 0.295, y: 0.14 },
        { r: 0.255, y: 0.33 },
        { r: 0.245, y: 0.36 },
        { r: 0, y: 0.385 },
      ],
      radialSegments: 44,
    });
    // Turned walnut lid knob (`y = +0.38 .. +0.53`)
    const knobGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.38 },
        { r: 0.045, y: 0.39 },
        { r: 0.095, y: 0.45 },
        { r: 0.088, y: 0.51 },
        { r: 0, y: 0.53 },
      ],
      radialSegments: 24,
    });
    // Graceful -X swan-neck gooseneck spout curving cleanly to `(-0.82, +0.28, 0)`
    const spoutGeo = createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: -0.34, y: -0.38, z: 0 },
          { x: -0.56, y: -0.28, z: 0 },
          { x: -0.64, y: 0.04, z: 0 },
          { x: -0.74, y: 0.24, z: 0 },
          { x: -0.82, y: 0.28, z: 0 },
        ],
        7,
      ),
      radius: (t) => 0.044 - t * 0.018,
      radialSegments: 14,
    });
    // Curved ergonomic walnut counterbalance handle on +X
    const handleGeo = createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.28, y: 0.20, z: 0 },
          { x: 0.48, y: 0.20, z: 0 },
          { x: 0.62, y: 0.14, z: 0 },
          { x: 0.70, y: -0.10, z: 0 },
          { x: 0.66, y: -0.26, z: 0 },
        ],
        7,
      ),
      radius: (t) => 0.056 + Math.sin(t * Math.PI) * 0.014,
      radialSegments: 14,
    });
    const collarGeo = createTubeAlongCurveGeometry({
      path: [
        { x: 0.26, y: 0.20, z: 0 },
        { x: 0.39, y: 0.20, z: 0 },
      ],
      radius: 0.062,
      radialSegments: 14,
    });
    this._disposableGeos.push(bodyGeo, knobGeo, spoutGeo, handleGeo, collarGeo);

    new Mesh3D({ label: 'kettleStandInBody', geometry: bodyGeo, material: bodyMat, castShadow: true, receiveShadow: true, parent: group });
    new Mesh3D({ label: 'kettleStandInKnob', geometry: knobGeo, material: walnutMat, castShadow: true, parent: group });
    new Mesh3D({ label: 'kettleStandInSpout', geometry: spoutGeo, material: bodyMat, castShadow: true, parent: group });
    new Mesh3D({ label: 'kettleStandInCollar', geometry: collarGeo, material: collarMat, castShadow: true, parent: group });
    new Mesh3D({ label: 'kettleStandInHandle', geometry: handleGeo, material: walnutMat, castShadow: true, parent: group });

    return group;
  }
}
