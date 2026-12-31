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
import { WELCOME_KETTLE_ANCHOR } from '../environment/sunlitStudio.ts';
import {
  createLatheGeometry,
  createTubeAlongCurveGeometry,
  sampleCatmullRom3D,
} from '../geometry/lathe.ts';
import { SUNLIT_PALETTE } from '../sceneTypes.ts';
import type { BarIntentFocus, BrewTechniqueId, Scene3DPhase } from '../sceneTypes.ts';

export interface BrewEffectsUpdateParams {
  readonly ticker: Ticker;
  readonly timeSec: number;
  readonly phase: Scene3DPhase;
  readonly pourFlow01: number;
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
  };
  /** Safe concentric pour spiral radius inside the vessel mouth. */
  readonly pourSpiralRadius: number;
  /** Active brew technique ID (e.g. `osmotic_flow` switches open cones to a CENTER dime bullseye). */
  readonly techniqueId?: BrewTechniqueId;
  /** World-space origin where warm steam rises from (welcome cup or hot brewer). */
  readonly steamOriginWorld: { readonly x: number; readonly y: number; readonly z: number };
  /** False for Espresso/Siphon/Moka/Cold Brew where gooseneck kettle stays resting on counter. */
  readonly usesGooseneckPour: boolean;
}

export interface PourImpactPoint {
  readonly localX: number;
  readonly localZ: number;
}

const STREAM_POINT_COUNT = 22;
const KETTLE_TARGET_HEIGHT = 1.06;
const WELCOME_KETTLE_SCALE = 1.08;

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

/** Computes collision-free world-space kettle rest X for a brewer's right handle extent. */
export function computeKettleBrewRestX(rightExtentX: number): number {
  return Math.max(1.76, rightExtentX + KETTLE_IDLE_SPOUT_REACH + KETTLE_MIN_IDLE_GAP);
}

/** Computes collision-free world-space kettle pour pivot `(x, y)` strictly above `topRimWorldY` (`BT-040`). */
export function computeKettlePourPivot(
  hitX: number,
  hitY: number,
  topRimWorldY: number,
): { readonly x: number; readonly y: number } {
  const minSafePivotY = topRimWorldY + KETTLE_TILTED_BOTTOM_OFFSET + KETTLE_MIN_RIM_CLEARANCE;
  return {
    x: hitX + KETTLE_SPOUT_LEFT_REACH + 0.015,
    y: Math.max(hitY + 0.72, minSafePivotY),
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
  grad.addColorStop(0, 'rgba(255, 250, 242, 0.58)');
  grad.addColorStop(0.42, 'rgba(252, 246, 236, 0.30)');
  grad.addColorStop(0.76, 'rgba(248, 244, 236, 0.09)');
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
  private _kettleLoaded = false;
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
  private readonly _streamPoints = new Float32Array(STREAM_POINT_COUNT * 3);

  /** Expanding concentric dual-phase ripple rings right where the pour stream hits the coffee slurry! */
  private readonly _rippleMesh: Mesh3D;
  private readonly _rippleMat: Material3D;
  private readonly _rippleMeshOuter: Mesh3D;
  private readonly _rippleMatOuter: Material3D;

  /** Live 3D Barista Pour-Target Coaching Ring (`CENTER` dime bullseye vs `SPIRAL` concentric waves — `BT-093` / `BT-157`). */
  private readonly _guideGroup: Container3D;
  private readonly _guideOuterRingMesh: Mesh3D;
  private readonly _guideOuterRingMat: Material3D;
  private readonly _guideMidWaveMesh: Mesh3D;
  private readonly _guideMidWaveMat: Material3D;
  private readonly _guideInnerRingMesh: Mesh3D;
  private readonly _guideInnerRingMat: Material3D;
  private readonly _guideCenterDimeMesh: Mesh3D;
  private readonly _guideCenterDimeMat: Material3D;
  private readonly _guideBeadMesh: Mesh3D;
  private readonly _guideBeadMat: Material3D;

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
      guideMidWaveGeo,
      guideInnerGeo,
      centerDimeGeo,
      guideBeadGeo,
    );
    this._disposableMats.push(
      this._guideOuterRingMat,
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
    if (this._rippleMesh) this._rippleMesh.visible = false;
    if (this._rippleMeshOuter) this._rippleMeshOuter.visible = false;
    if (this._guideGroup) this._guideGroup.visible = false;
    if (this._swirlArcGroup) this._swirlArcGroup.visible = false;
    if (this._bloomBubbleGroup) this._bloomBubbleGroup.visible = false;

    const showKettle = !isBrewMode || usesGooseneckPour;
    if (this._kettleGroup) this._kettleGroup.visible = showKettle;
    if (this._coasterGroup) this._coasterGroup.visible = isBrewMode && usesGooseneckPour;

    if (!isBrewMode) {
      const s = WELCOME_KETTLE_SCALE;
      const welcomeBaseY = 0.032 + (KETTLE_TARGET_HEIGHT * s) * 0.5;
      this._kettlePivot.scale.set(s, s, s);
      this._kettlePivot.position.set(
        WELCOME_KETTLE_ANCHOR.x,
        welcomeBaseY,
        WELCOME_KETTLE_ANCHOR.z,
      );
      this._kettlePivot.rotation.set(0, -0.24, 0);
      return;
    }

    const safeRestX = computeKettleBrewRestX(rightExtentX);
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

    const showKettle = !params.isBrewMode || params.usesGooseneckPour;
    this._kettleGroup.visible = showKettle;
    this._coasterGroup.visible = params.isBrewMode && params.usesGooseneckPour;

    let localX = 0;
    let localZ = 0;

    if (!params.isBrewMode) {
      // Front Door (`bar-welcome`): Meshy Gooseneck Kettle docked center-right on brushed-brass coaster!
      this._pourPose01 = 0;
      this._streamMesh.visible = false;
      this._rippleMesh.visible = false;
      this._rippleMeshOuter.visible = false;
      this._guideGroup.visible = false;
      this._swirlArcGroup.visible = false;
      this._bloomBubbleGroup.visible = false;

      const focusGoal = params.barIntentFocus === 'home-brew' ? 1 : 0;
      const fk = params.reducedMotion ? 1 : 1 - Math.exp(-6.5 * dt);
      this._welcomeFocus01 += (focusGoal - this._welcomeFocus01) * fk;

      const s = WELCOME_KETTLE_SCALE;
      const welcomeBaseY = 0.032 + (KETTLE_TARGET_HEIGHT * s) * 0.5;
      const subtleTurn = -0.24 + this._welcomeFocus01 * 0.14;
      const subtlePop = 1 + this._welcomeFocus01 * 0.025;

      this._kettlePivot.scale.set(s * subtlePop, s * subtlePop, s * subtlePop);
      this._kettlePivot.position.set(
        WELCOME_KETTLE_ANCHOR.x,
        welcomeBaseY + this._welcomeFocus01 * 0.015,
        WELCOME_KETTLE_ANCHOR.z + this._welcomeFocus01 * 0.04,
      );
      this._kettlePivot.rotation.set(0, subtleTurn, this._welcomeFocus01 * 0.03);
    } else {
      // Brew Studio (`brew`): Complete pouring choreography around active brew vessel!
      this._welcomeFocus01 = 0;
      this._kettlePivot.scale.set(1, 1, 1);

      const isPouring =
        params.usesGooseneckPour &&
        (params.phase === 'bloom' || params.phase === 'pour') &&
        params.pourFlow01 > 0.04;

      // Living barista concentric pour spiral: tight calm nickel/dime circles on center-pour
      // brewers & techniques (Kalita, Deep 27, Stagg X, B75, Orea V4, Osmotic Flow), graceful
      // wider concentric spirals on V60 / Origami / Chemex / Switch / Clever / April (`BT-157`)!
      const spiralT = params.reducedMotion ? 0 : params.timeSec;
      const isCenterTechnique =
        params.techniqueId === 'osmotic_flow' || params.techniqueId === 'gagne_zero_bypass';
      const isTightCenterPour = isCenterTechnique || params.pourSpiralRadius <= 0.16;
      const effectiveSpiralRadius = isCenterTechnique
        ? Math.min(0.085, params.pourSpiralRadius)
        : params.pourSpiralRadius;
      const angularRate = isTightCenterPour ? 1.45 : 1.95;
      const radialCycle = params.reducedMotion
        ? 0.62
        : 0.22 + 0.78 * (0.5 - 0.5 * Math.cos(spiralT * (isTightCenterPour ? 0.58 : 0.72)));
      const spiralR = effectiveSpiralRadius * radialCycle;
      localX = isPouring ? Math.cos(spiralT * angularRate) * spiralR : 0;
      localZ = isPouring ? Math.sin(spiralT * angularRate) * spiralR : 0;

      const targetPose = isPouring ? 1 : 0;
      const k = params.reducedMotion ? 1 : 1 - Math.exp(-5.0 * dt);
      this._pourPose01 += (targetPose - this._pourPose01) * k;

      // Dynamically position resting kettle & coaster clear of active brewer's right handle!
      const safeRestX = computeKettleBrewRestX(params.pourClearanceWorld.rightExtentX);
      if (Math.abs(safeRestX - this._brewRestX) > 0.005) {
        this._brewRestX = safeRestX;
        this._coasterGroup.position.x = safeRestX;
      }

      const hitX = params.pourTargetWorld.x + localX;
      const hitY = params.pourTargetWorld.y;
      const hitZ = params.pourTargetWorld.z + localZ;

      // Mathematical BT-040 collision-free pour pivot: kettle body & neck sit strictly >= topRimY + 0.09!
      const safePivot = computeKettlePourPivot(
        hitX,
        hitY,
        params.pourClearanceWorld.topRimWorldY,
      );
      const pourPivotX = safePivot.x;
      const pourPivotY = safePivot.y;
      const pourPivotZ = hitZ + 0.02;

      const t = this._pourPose01;
      const smoothT = t * t * (3 - 2 * t);
      const liftArch = Math.sin(smoothT * Math.PI) * 0.22;

      this._kettlePivot.position.set(
        this._brewRestX + (pourPivotX - this._brewRestX) * smoothT,
        this._brewRestY + (pourPivotY - this._brewRestY) * smoothT + liftArch,
        this._brewRestZ + (pourPivotZ - this._brewRestZ) * smoothT,
      );

      // Tilt forward (+Z rotation dips -X gooseneck spout lip) with natural barista wrist follow!
      const wristYaw = smoothT * (localZ * 0.42);
      const wristTilt = smoothT * (-localX * 0.16);
      const tiltRad = smoothT * (0.30 + params.pourFlow01 * 0.12) + wristTilt;
      const yawRad = -0.22 * (1 - smoothT) + wristYaw;
      this._kettlePivot.rotation.set(0, yawRad, tiltRad);

      // Compute exact world position of rotated spout lip for `< 2mm` zero-gap water ribbon!
      const showStream = isPouring && this._pourPose01 > 0.56;
      this._streamMesh.visible = showStream;
      this._rippleMesh.visible = showStream;
      this._rippleMeshOuter.visible = showStream;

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
        this._streamMat.alpha = Math.min(0.94, 0.56 + params.pourFlow01 * 0.38);
        this._streamMat.data.flowSpeed = params.reducedMotion ? 0 : 14.0 + params.pourFlow01 * 10.0;
        this._streamMat.data.flowIntensity = 0.65 + params.pourFlow01 * 0.55;

        // Dual staggered concentric water impact ripples radiating smoothly across the coffee bed!
        const p1 = params.reducedMotion ? 0.35 : (params.timeSec * 1.9) % 1;
        const s1 = 0.24 + p1 * 1.18;
        this._rippleMesh.position.set(hitX, hitY + 0.012, hitZ);
        this._rippleMesh.scale.set(s1, 0.6, s1);
        this._rippleMat.alpha = Math.max(0, (1 - p1) * 0.76);

        const p2 = params.reducedMotion ? 0.72 : (params.timeSec * 1.9 + 0.5) % 1;
        const s2 = 0.24 + p2 * 1.18;
        this._rippleMeshOuter.position.set(hitX, hitY + 0.010, hitZ);
        this._rippleMeshOuter.scale.set(s2, 0.55, s2);
        this._rippleMatOuter.alpha = Math.max(0, (1 - p2) * 0.64);
      }

      // Live 3D Barista Pour-Target Coaching Ring (`BT-093`): strictly active ONLY during
      // live gooseneck brew steps (`bloom | pour | steep | drawdown`), NEVER at 0.0g IDLE/complete!
      const isCoachActive =
        params.usesGooseneckPour &&
        params.phase !== 'idle' &&
        params.phase !== 'prep' &&
        params.phase !== 'complete' &&
        params.phase !== 'cupping';

      this._guideGroup.visible = isCoachActive;
      const isBloomDegasWait = isCoachActive && params.phase === 'bloom' && !isPouring;
      const isBloomPourBubbling = isCoachActive && params.phase === 'bloom' && isPouring;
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
        // Float cleanly right across the open dripper rim so it stays 100% legible from BOTH Bar & Pour angles!
        const guideY = Math.max(
          params.pourTargetWorld.y + 0.08,
          params.pourClearanceWorld.topRimWorldY + 0.02,
        );
        this._guideGroup.position.set(
          params.pourTargetWorld.x,
          guideY,
          params.pourTargetWorld.z,
        );

        const breath = params.reducedMotion
          ? 0.5
          : 0.5 + 0.5 * Math.sin(params.timeSec * 3.1);

        if (isPouring && !isTightCenterPour) {
          // 1. Active SPIRAL / CIRCULAR Pour (V60 / Origami / Chemex / Switch / Clever / April):
          // Vivid warm-amber/brass outer ring + expanding concentric wave ring + inner ring + orbiting lead bead!
          const outerScale = Math.max(0.88, (effectiveSpiralRadius * 1.18) / 0.26);
          const pulseScale = outerScale * (0.98 + breath * 0.04);
          this._guideOuterRingMesh.scale.set(pulseScale, 1.0, pulseScale);
          this._guideOuterRingMat.baseColor = 0xe89a32;
          this._guideOuterRingMat.alpha = 0.88 + breath * 0.10;
          if (this._guideOuterRingMat.emissive) {
            this._guideOuterRingMat.emissive.color = 0xffb444;
            this._guideOuterRingMat.emissive.strength = 1.02 + breath * 0.24;
          }

          // Continuous expanding concentric wave sweeping center -> outer spiral perimeter!
          const waveT = params.reducedMotion ? 0.56 : (params.timeSec * 0.88) % 1;
          const waveScale = outerScale * (0.30 + waveT * 0.70);
          this._guideMidWaveMesh.visible = true;
          this._guideMidWaveMesh.scale.set(waveScale, 1.0, waveScale);
          this._guideMidWaveMat.baseColor = 0xf27d38;
          this._guideMidWaveMat.alpha = params.reducedMotion
            ? 0.72
            : Math.sin(waveT * Math.PI) * 0.88;
          if (this._guideMidWaveMat.emissive) {
            this._guideMidWaveMat.emissive.color = 0xff9244;
            this._guideMidWaveMat.emissive.strength = 1.05;
          }

          this._guideInnerRingMesh.visible = true;
          const innerScale = Math.max(0.84, (effectiveSpiralRadius * 0.52) / 0.105) * (0.96 + (1 - breath) * 0.08);
          this._guideInnerRingMesh.scale.set(innerScale, 1.0, innerScale);
          this._guideInnerRingMat.baseColor = 0xf7c566;
          this._guideInnerRingMat.alpha = 0.62 + (1 - breath) * 0.22;

          this._guideCenterDimeMesh.visible = false;

          // Lead target bead smoothly glides `+0.46 rad` ahead along the exact spiral path!
          const leadAngle = spiralT * angularRate + 0.46;
          const leadX = Math.cos(leadAngle) * Math.max(0.10, spiralR);
          const leadZ = Math.sin(leadAngle) * Math.max(0.10, spiralR);
          this._guideBeadMesh.visible = true;
          this._guideBeadMesh.position.set(leadX, 0.016, leadZ);
          const beadScale = 0.98 + breath * 0.18;
          this._guideBeadMesh.scale.set(beadScale, beadScale, beadScale);
          this._swirlArcGroup.visible = false;
        } else if (isPouring) {
          // 2. Active CENTER Dime Pour (Deep 27 / Kalita / Stagg X / B75 / Orea V4 / Ceado Hoop Moat / Osmotic Flow):
          // Pulsing solid warm-brass central dime target + tight concentric bullseye rings!
          const bullScale = Math.max(0.52, (effectiveSpiralRadius * 1.18) / 0.26) * (0.95 + breath * 0.08);
          this._guideOuterRingMesh.scale.set(bullScale, 1.0, bullScale);
          this._guideOuterRingMat.baseColor = 0xd97028;
          this._guideOuterRingMat.alpha = 0.84 + breath * 0.12;
          if (this._guideOuterRingMat.emissive) {
            this._guideOuterRingMat.emissive.color = 0xff8c38;
            this._guideOuterRingMat.emissive.strength = 0.96 + breath * 0.24;
          }

          this._guideMidWaveMesh.visible = false;

          this._guideInnerRingMesh.visible = true;
          const innerBull = Math.max(0.62, bullScale * 1.38) * (0.90 + breath * 0.18);
          this._guideInnerRingMesh.scale.set(innerBull, 1.0, innerBull);
          this._guideInnerRingMat.baseColor = 0xf7c566;
          this._guideInnerRingMat.alpha = 0.68 + breath * 0.22;

          // Distinct pulsing warm-amber dime bullseye disc right at center!
          this._guideCenterDimeMesh.visible = true;
          const dimeScale = 0.92 + breath * 0.22;
          this._guideCenterDimeMesh.scale.set(dimeScale, 1.0, dimeScale);
          this._guideCenterDimeMesh.position.set(0, 0.004, 0);
          this._guideCenterDimeMat.alpha = 0.62 + breath * 0.26;

          this._guideBeadMesh.visible = true;
          this._guideBeadMesh.position.set(localX * 0.45, 0.018, localZ * 0.45);
          const beadScale = 0.94 + breath * 0.20;
          this._guideBeadMesh.scale.set(beadScale, beadScale, beadScale);
          this._swirlArcGroup.visible = false;
        } else if (isBloomDegasWait) {
          // 3. Bloom Degas Wait: Calm breathing Botanical Sage-Emerald hold ring cradling live CO₂ bloom bubbles!
          const holdScale = Math.max(0.84, (params.pourSpiralRadius * 1.04) / 0.26) * (0.96 + breath * 0.08);
          this._guideOuterRingMesh.scale.set(holdScale, 1.0, holdScale);
          this._guideOuterRingMat.baseColor = 0x2d7a53;
          this._guideOuterRingMat.alpha = 0.62 + breath * 0.24;
          if (this._guideOuterRingMat.emissive) {
            this._guideOuterRingMat.emissive.color = 0x3ec47f;
            this._guideOuterRingMat.emissive.strength = 0.72 + breath * 0.26;
          }

          this._guideMidWaveMesh.visible = false;
          this._guideCenterDimeMesh.visible = false;
          this._guideInnerRingMesh.visible = false;
          this._guideBeadMesh.visible = false;
          this._swirlArcGroup.visible = false;
        } else {
          // 4. Swirl / Steep / Drawdown Wait: Botanical Sage-Emerald hold ring + rotating twin directional swirl arcs!
          const holdScale = Math.max(0.86, (params.pourSpiralRadius * 1.06) / 0.26) * (0.97 + breath * 0.06);
          this._guideOuterRingMesh.scale.set(holdScale, 1.0, holdScale);
          this._guideOuterRingMat.baseColor = 0x2d7a53;
          this._guideOuterRingMat.alpha = 0.44 + breath * 0.18;
          if (this._guideOuterRingMat.emissive) {
            this._guideOuterRingMat.emissive.color = 0x3ec47f;
            this._guideOuterRingMat.emissive.strength = 0.56 + breath * 0.22;
          }

          this._guideMidWaveMesh.visible = false;
          this._guideCenterDimeMesh.visible = false;
          this._guideInnerRingMesh.visible = false;
          this._guideBeadMesh.visible = false;

          this._swirlArcGroup.visible = true;
          this._swirlArcGroup.scale.set(holdScale, 1.0, holdScale);
          this._swirlArcGroup.rotation.y = params.reducedMotion ? 0 : -params.timeSec * 1.45;
          this._swirlArcMat.alpha = 0.72 + breath * 0.22;
          this._swirlHeadMat.alpha = 0.84 + breath * 0.14;
        }
      }
    }

    // Update GPU backlit steam particle emitter (works on BOTH Front Door coral cup & Brew Studio!)
    if (this._steamSystem) {
      this._steamSystem.position.set(
        params.steamOriginWorld.x,
        params.steamOriginWorld.y,
        params.steamOriginWorld.z,
      );

      const heatFactor = Math.max(0, Math.min(1, (params.tempC - 55) / 42));
      const shopBoost = !params.isBrewMode && params.barIntentFocus === 'coffee-shop' ? 1.35 : 1.0;
      const phaseBoost = !params.isBrewMode
        ? 0.52 * shopBoost
        : params.phase === 'bloom' || params.phase === 'pour'
          ? 1.0
          : params.phase === 'steep' || params.phase === 'drawdown'
            ? 0.72
            : params.phase === 'complete' || params.phase === 'cupping'
              ? 0.48
              : 0.14;

      const baseRate = 16 * heatFactor * phaseBoost * params.particleBudget01;
      // Under prefers-reduced-motion, stop continuous steam particle drift completely while keeping liquid/rings crisp!
      this._steamSystem.emitRate = params.reducedMotion ? 0 : baseRate;
      if (params.reducedMotion) {
        this._steamSystem.clear?.();
      } else {
        this._steamSystem.update(params.ticker);
      }
    }

    return { localX, localZ };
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

  private _attachKettleSource(source: Scene3DSource): void {
    const model = new Model3D({
      source,
      label: 'meshyGooseneckKettle',
      autoUpdate: false,
      castShadow: true,
      receiveShadow: true,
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
    model.materials = (m) => {
      if (m instanceof Material3D) {
        const tuned = m.clone({
          roughness: 0.66,
          metallic: 0.08,
          ior: 1.42,
          specular: { factor: 0.34, color: 0xfff5e8 },
        });
        clones.push(tuned);
        return tuned;
      }
      return m;
    };
    this._kettleClonedMats = clones;

    model.traverse((node) => {
      if (node instanceof Mesh3D) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });

    this._kettlePivot.addChild(model);
    this._kettleModel = model;
    this._kettleLoaded = true;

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
