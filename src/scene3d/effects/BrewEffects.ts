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
  TorusGeometry,
  Vector3,
} from '@pixi/3d';
import type { Scene3DSource } from '@pixi/3d';
import {
  ConeShape,
  ParticleSystem3D,
  RibbonGeometry,
} from '@pixi/3d/extras';
import { Assets, Texture } from 'pixi.js';
import type { Ticker } from 'pixi.js';
import { WELCOME_KETTLE_ANCHOR } from '../environment/sunlitStudio.ts';
import { createLatheGeometry } from '../geometry/lathe.ts';
import { SUNLIT_PALETTE } from '../sceneTypes.ts';
import type { BarIntentFocus, Scene3DPhase } from '../sceneTypes.ts';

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

/** Soft curling sunlit steam cloud texture (crisp against luminous `#F9F7F3` cyclorama). */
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
  grad.addColorStop(0, 'rgba(218, 210, 200, 0.44)');
  grad.addColorStop(0.45, 'rgba(230, 224, 216, 0.22)');
  grad.addColorStop(0.78, 'rgba(242, 238, 232, 0.06)');
  grad.addColorStop(1, 'rgba(249, 247, 243, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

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

  /** Expanding concentric ripple ring right where the pour stream hits the coffee slurry! */
  private readonly _rippleMesh: Mesh3D;
  private readonly _rippleMat: Material3D;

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
      baseColor: 0x2b2724, // Honed dark espresso-basalt coaster contrasting crisply on travertine
      roughness: 0.62,
      metallic: 0.08,
      clearcoat: { factor: 0.24, roughness: 0.28 },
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
      baseColor: 0x8fd4f2,
      roughness: 0.02,
      metallic: 0.06,
      alphaMode: 'blend',
      alpha: 0.88,
      specular: { factor: 1.0, color: 0xffffff },
      clearcoat: { factor: 1.0, roughness: 0.015 },
      emissive: { color: 0xe6f8ff, strength: 0.26 },
    });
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

    // 3b. Expanding Concentric Surface Ripple Ring where pouring water strikes the coffee bed!
    const rippleGeo = new TorusGeometry({
      radius: 0.16,
      tube: 0.012,
      radialSegments: 10,
      tubularSegments: 32,
    });
    this._rippleMat = new Material3D({
      baseColor: 0xf4e3cc,
      roughness: 0.08,
      alphaMode: 'blend',
      alpha: 0.65,
      clearcoat: { factor: 0.9, roughness: 0.04 },
      emissive: { color: 0xfff5e4, strength: 0.22 },
    });
    this._disposableGeos.push(rippleGeo);
    this._disposableMats.push(this._rippleMat);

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
        colorEnd: 0xf9f7f3,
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
    if (cachedKettleSource) {
      this._attachKettleSource(cachedKettleSource);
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

      const spiralT = params.reducedMotion ? 0 : params.timeSec;
      const spiralR =
        params.pourSpiralRadius * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(spiralT * 0.85)));
      localX = isPouring ? Math.cos(spiralT * 2.4) * spiralR : 0;
      localZ = isPouring ? Math.sin(spiralT * 2.4) * spiralR : 0;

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

      // Tilt forward (+Z rotation dips -X gooseneck spout lip smoothly into pour!)
      const tiltRad = smoothT * (0.30 + params.pourFlow01 * 0.12);
      const yawRad = -0.22 * (1 - smoothT);
      this._kettlePivot.rotation.set(0, yawRad, tiltRad);

      // Compute exact world position of rotated spout lip for `< 2mm` zero-gap water ribbon!
      const showStream = isPouring && this._pourPose01 > 0.56 && this._kettleLoaded;
      this._streamMesh.visible = showStream;
      this._rippleMesh.visible = showStream;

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
            : Math.sin(u * 14 - params.timeSec * 22) * 0.0038 * u;

          this._streamPoints[i * 3] = startX + dx * hCurve + shimmer;
          this._streamPoints[i * 3 + 1] = startY + dy * vCurve;
          this._streamPoints[i * 3 + 2] = startZ + dz * hCurve;
        }

        this._streamRibbon.setPoints(this._streamPoints);
        this._streamMat.alpha = Math.min(0.92, 0.52 + params.pourFlow01 * 0.40);

        // Animate concentric water impact ripple expanding outward across the coffee bed!
        const ripplePhase = params.reducedMotion ? 0.45 : (params.timeSec * 2.1) % 1;
        const rippleScale = 0.28 + ripplePhase * 1.15;
        this._rippleMesh.position.set(hitX, hitY + 0.012, hitZ);
        this._rippleMesh.scale.set(rippleScale, 0.6, rippleScale);
        this._rippleMat.alpha = Math.max(0, (1 - ripplePhase) * 0.72);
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
      this._steamSystem.emitRate = params.reducedMotion ? baseRate * 0.3 : baseRate;
      this._steamSystem.update(params.ticker);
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

    // Tune matte-charcoal/walnut/brass PBR sheen to catch our 6-face Daylight Studio IBL!
    const clones: Array<{ destroy(): void }> = [];
    model.materials = (m) => {
      if (m instanceof Material3D) {
        const tuned = m.clone({
          roughness: 0.34,
          metallic: 0.24,
          clearcoat: { factor: 0.24, roughness: 0.22 },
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

    // BT-048: Immediately lock newly mounted kettle onto its exact active-mode coaster pose!
    if (this._pourPose01 < 0.05) {
      this.snapToRestPose(
        this._lastIsBrewMode,
        this._lastUsesGooseneckPour,
        this._lastRightExtentX,
      );
    }
  }
}
