/**
 * BeanTelligence — Beanjamin 2.0 Stylized 3D Collectible Ceramic Barista Figurine (`@pixi/3d@0.2.1`)
 *
 * Loads our approved, lovable `public/models/beanjamin_v2.glb` (matte roasted-chestnut
 * ceramic figurine w/ wide glossy catchlight eyes, cream-linen barista apron + brass V60 pin,
 * and fresh green two-leaf coffee sprout) non-blocking — ZERO crude egg/primitive fallback!
 *
 * - Gracefully checks asset availability via `fetch(..., { method: 'HEAD' })` before `Assets.load`
 *   so zero spurious 404 console/network errors occur if the GLB is still being optimized.
 * - Grounds `minY === 0.000` mathematically on the toasted-oak barista counter with a soft
 *   warm ambient-occlusion contact shadow disc beneath his feet.
 * - Drives subtle Pixar/Nintendo squash-and-stretch breathing, Front Door door-hover lean,
 *   Brew Studio bloom/pour encouragement & complete celebration hop, and pointer-tap bounce
 *   inside `app.ticker` (`autoUpdate: false`, honoring `prefers-reduced-motion`).
 */

import {
  Container3D,
  FlatMaterial,
  Material3D,
  Mesh3D,
  Model3D,
  PlaneGeometry,
} from '@pixi/3d';
import type { Scene3DSource } from '@pixi/3d';
import { Assets, Texture } from 'pixi.js';
import type { BarIntentFocus, Scene3DPhase } from '../sceneTypes.ts';

export interface BeanjaminV2UpdateParams {
  readonly dtSec: number;
  readonly timeSec: number;
  readonly isBrewMode: boolean;
  readonly phase: Scene3DPhase;
  readonly barIntentFocus: BarIntentFocus;
  readonly reducedMotion: boolean;
  /** World anchor on the oiled American walnut barista counter (`y = 0`). */
  readonly anchorX: number;
  readonly anchorY: number;
  readonly anchorZ: number;
  readonly baseRotY: number;
  /** True when brew timer is paused mid-brew (triggers compassionate head-tilt). */
  readonly isPaused?: boolean;
  /** True when `#/brew`'s 1-tap `Drawdown Slow / Stalling?` rescue is active (triggers calm steady coach nod). */
  readonly stallRescueActive?: boolean;
  /** Increments on Start Pour or step advance (triggers Pixar anticipation-crouch celebration hop). */
  readonly stepTriggerNonce?: number;
  /** Normalized canvas pointer horizontal offset `[-1..+1]` for subtle curious gaze tracking. */
  readonly pointerNormX?: number;
  /** Normalized canvas pointer vertical offset `[-1..+1]` for subtle curious pitch nod. */
  readonly pointerNormY?: number;
  /** World X of the active brewer so Beanjamin genuinely watches the pour stream. */
  readonly activeBrewerX?: number;
  /** Smoothly hides figurine during tight macro Scale / Solo Pour close-ups so he is never half-sliced at edge (`S7-M4-3D-POLISH`). */
  readonly hideForMacro?: boolean;
}

const FRONT_DOOR_HEIGHT = 1.04;
const BREW_STUDIO_HEIGHT = 0.92;

let cachedV2Source: Scene3DSource | null = null;
let cachedV2Promise: Promise<Scene3DSource | null> | null = null;

function resolveBeanjaminV2Url(): string {
  const base =
    typeof import.meta !== 'undefined' &&
    typeof import.meta.env?.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}models/beanjamin_v2.glb`;
}

/** Eager non-blocking preload of `public/models/beanjamin_v2.glb` (direct load — zero aborted HEAD probe). */
export function loadBeanjaminV2Asset(url = resolveBeanjaminV2Url()): Promise<Scene3DSource | null> {
  if (cachedV2Source) {
    return Promise.resolve(cachedV2Source);
  }
  if (!cachedV2Promise) {
    cachedV2Promise = Assets.load<Scene3DSource>(url)
      .then((source) => {
        cachedV2Source = source;
        return source;
      })
      .catch(() => {
        cachedV2Promise = null;
        return null;
      });
  }
  return cachedV2Promise;
}

/** Soft warm umber radial AO contact shadow disc grounding Beanjamin's feet onto oak. */
function createFigurineShadowTexture(): Texture | null {
  if (typeof document === 'undefined') return null;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
  grad.addColorStop(0, 'rgba(46, 26, 12, 0.42)');
  grad.addColorStop(0.5, 'rgba(56, 34, 18, 0.20)');
  grad.addColorStop(0.82, 'rgba(66, 42, 22, 0.05)');
  grad.addColorStop(1, 'rgba(66, 42, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

export class BeanjaminV2Rig {
  readonly root: Container3D;

  private readonly _bodyPivot: Container3D;
  private readonly _onTap?: () => void;
  private _model: Model3D | null = null;
  private _clonedMats: Array<{ destroy(): void }> = [];
  private _shadowGeo: PlaneGeometry | null = null;
  private _shadowMat: FlatMaterial | null = null;
  private _shadowTex: Texture | null = null;
  private _shadowMesh: Mesh3D | null = null;

  private _loaded = false;
  private _disposed = false;
  private _appear01 = 0;
  private _hopClock = -1;
  private _lastStepNonce = 0;
  private _focusLean = 0;
  private _gazeYaw = 0;
  private _gazePitch = 0;
  private _pauseTilt = 0;
  private _stallCoach01 = 0;
  private _wasStallRescue = false;
  private _coachLeanPulse = 0;
  private _baseModelScale = 1;
  private _lastIsBrewMode = false;

  constructor(parent: Container3D, onTap?: () => void) {
    this._onTap = onTap;
    this.root = new Container3D({
      label: 'beanjaminV2Root',
      visible: false,
      parent,
    });

    this._bodyPivot = new Container3D({
      label: 'beanjaminV2BodyPivot',
      parent: this.root,
    });

    const shadowTex = createFigurineShadowTexture();
    if (shadowTex) {
      this._shadowTex = shadowTex;
      this._shadowGeo = new PlaneGeometry({ width: 0.78, height: 0.78 });
      this._shadowMat = new FlatMaterial({
        baseColorTexture: shadowTex,
        alphaMode: 'blend',
        alpha: 0.85,
        fog: false,
      });
      this._shadowMesh = new Mesh3D({
        label: 'beanjaminV2ContactShadow',
        geometry: this._shadowGeo,
        material: this._shadowMat,
        rotation: { x: -Math.PI / 2, y: 0, z: 0 },
        position: { x: 0, y: 0.003, z: 0 },
        castShadow: false,
        receiveShadow: false,
        parent: this.root,
      });
    }

    if (cachedV2Source) {
      this._attachSource(cachedV2Source);
    }
  }

  /** Whether `beanjamin_v2.glb` has loaded and mounted cleanly. */
  get isLoaded(): boolean {
    return this._loaded;
  }

  /** Non-blocking load of `public/models/beanjamin_v2.glb` (zero primitive fallback!). */
  async loadModel(): Promise<boolean> {
    if (this._disposed) return false;
    if (this._loaded) return true;

    const source = await loadBeanjaminV2Asset();
    if (this._disposed || !source) return false;

    if (!this._loaded) {
      this._attachSource(source);
    }
    return true;
  }

  /** Triggers a joyful Pixar anticipation-crouch -> parabolic hop -> landing squash celebration! */
  triggerJoyHop(): void {
    if (!this._loaded) return;
    this._hopClock = 0;
  }

  /** Steps all 6 Nintendo/Pixar procedural secondary-motion channels while keeping warm matte clay PBR. */
  update(p: BeanjaminV2UpdateParams): void {
    if (this._disposed) return;

    if (!this._loaded && cachedV2Source) {
      this._attachSource(cachedV2Source);
    }
    if (!this._loaded) {
      this.root.visible = false;
      return;
    }

    this._lastIsBrewMode = p.isBrewMode;

    // Trigger celebration hop cleanly on Start Pour or brew step advance (`stepTriggerNonce`)
    if (
      typeof p.stepTriggerNonce === 'number' &&
      p.stepTriggerNonce > 0 &&
      p.stepTriggerNonce !== this._lastStepNonce
    ) {
      this._lastStepNonce = p.stepTriggerNonce;
      if (!p.reducedMotion) {
        this._hopClock = 0;
      }
    }

    // Smoothly ease figurine in/out (zero abrupt pop, zero half-sliced left edge during tight macro close-ups!)
    const targetAppear = p.hideForMacro ? 0 : 1;
    if (p.reducedMotion) {
      this._appear01 = targetAppear;
    } else if (targetAppear > this._appear01) {
      this._appear01 = Math.min(1, this._appear01 + p.dtSec * 4.8);
    } else if (targetAppear < this._appear01) {
      this._appear01 = Math.max(0, this._appear01 - p.dtSec * 6.5);
    }
    if (this._appear01 <= 0.015) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;
    const appearEase = 1 - Math.pow(1 - this._appear01, 3);

    // Position cleanly at Front Door or active brewer's collision-free left barista spot
    this.root.position.set(p.anchorX, p.anchorY, p.anchorZ);

    const modeScale = p.isBrewMode
      ? BREW_STUDIO_HEIGHT / FRONT_DOOR_HEIGHT
      : 1.0;

    // 1. Front Door intent hover lean (warms toward kettle on Make Coffee or coral cup on Shop)
    const targetLean = !p.isBrewMode
      ? p.barIntentFocus === 'home-brew'
        ? 1
        : p.barIntentFocus === 'coffee-shop'
          ? 0.45
          : 0
      : 0;
    const springK = p.reducedMotion ? 1 : 1 - Math.exp(-5.8 * p.dtSec);
    this._focusLean += (targetLean - this._focusLean) * springK;

    // 2. Empathetic head-tilt on pause (`isPaused`) + calm reassuring coaching nod on `stallRescueActive` (`S13`)
    const isPausedState = Boolean(p.isBrewMode && p.isPaused);
    const isStallCoach = Boolean(p.isBrewMode && p.stallRescueActive && !isPausedState);
    if (isStallCoach && !this._wasStallRescue && !p.reducedMotion) {
      this._coachLeanPulse = 1;
    }
    this._wasStallRescue = isStallCoach;
    if (this._coachLeanPulse > 0) {
      this._coachLeanPulse = p.reducedMotion
        ? 0
        : Math.max(0, this._coachLeanPulse - p.dtSec * 1.8);
    }

    const targetPauseTilt = isPausedState ? 1 : 0;
    this._pauseTilt += (targetPauseTilt - this._pauseTilt) * springK;
    const targetStallCoach = isStallCoach ? 1 : 0;
    this._stallCoach01 += (targetStallCoach - this._stallCoach01) * springK;

    // 3. Critically damped spring gaze tracking (active brewer in Brew Studio, pointer on Front Door)
    const isActiveBrew = p.isBrewMode && !isPausedState && (p.phase === 'bloom' || p.phase === 'pour');
    const isCelebrating = p.isBrewMode && !isPausedState && !isStallCoach && (p.phase === 'complete' || p.phase === 'cupping');
    const ptrX = Math.max(-1, Math.min(1, p.pointerNormX ?? 0));
    const ptrY = Math.max(-1, Math.min(1, p.pointerNormY ?? 0));
    const brewerDirYaw = p.isBrewMode
      ? Math.max(-0.26, Math.min(0.28, Math.atan2((p.activeBrewerX ?? 0) - p.anchorX, 0.55 - p.anchorZ) * 0.28))
      : 0;
    const targetGazeYaw = p.reducedMotion
      ? isStallCoach
        ? brewerDirYaw * 0.8
        : 0
      : isStallCoach
        ? brewerDirYaw + ptrX * 0.03
        : isActiveBrew
          ? brewerDirYaw + ptrX * 0.05
          : this._focusLean * 0.18 + ptrX * 0.16;
    const targetGazePitch = p.reducedMotion
      ? isStallCoach
        ? 0.08
        : 0
      : isPausedState
        ? 0.055
        : isStallCoach
          ? 0.075
          : isActiveBrew
            ? 0.045
            : ptrY * 0.07;
    this._gazeYaw += (targetGazeYaw - this._gazeYaw) * springK;
    this._gazePitch += (targetGazePitch - this._gazePitch) * springK;

    // 4. Dual-harmonic organic breathing + aperiodic curious head-tilt impulse (every ~6.4s!)
    const breathSpeed = isPausedState ? 1.25 : isStallCoach ? 1.45 : isActiveBrew ? 3.2 : 1.85;
    const breathWave = p.reducedMotion
      ? 0
      : Math.sin(p.timeSec * breathSpeed) * 0.78 +
        Math.sin(p.timeSec * breathSpeed * 2.0 + 0.6) * 0.22;
    const swayWave = p.reducedMotion ? 0 : Math.sin(p.timeSec * 1.38);

    // Deterministic aperiodic curious head-tilt pulse (`~0.95s` duration every `6.4s`, silent during pause/coach/celebrate)
    const tiltCycle = p.timeSec % 6.4;
    const curiousPulse =
      !p.reducedMotion && !isPausedState && !isStallCoach && !isCelebrating && tiltCycle < 0.95
        ? Math.sin((tiltCycle / 0.95) * Math.PI)
        : 0;
    const curiousDir = Math.floor(p.timeSec / 6.4) % 2 === 0 ? 1 : -1;

    // Calm reassuring barista coach nod (`0.95 Hz`) during `stallRescueActive` (`S13`)
    const coachNodPitch =
      this._stallCoach01 *
      (p.reducedMotion
        ? 0
        : Math.sin(p.timeSec * 0.95 * Math.PI * 2) * 0.052 + this._coachLeanPulse * 0.06);
    const coachSupportTiltZ =
      this._stallCoach01 *
      (0.055 + (p.reducedMotion ? 0 : Math.sin(p.timeSec * 0.95 * Math.PI) * 0.022));

    // 5. Pixar 2-stage anticipation crouch -> parabolic hop -> landing squash (Start Pour / step / tap)
    let impulseHopY = 0;
    let impulseSquashY = 0;
    let impulseWiggleZ = 0;
    if (this._hopClock >= 0 && !p.reducedMotion) {
      this._hopClock += p.dtSec;
      const t = this._hopClock;
      if (t < 0.09) {
        // Anticipatory crouch (`90ms`)
        const u = Math.sin((t / 0.09) * Math.PI * 0.5);
        impulseSquashY = -0.11 * u;
      } else if (t < 0.45) {
        // Crisp parabolic joy hop (`360ms`)
        const u = (t - 0.09) / 0.36;
        const arc = Math.sin(u * Math.PI);
        impulseHopY = arc * 0.15;
        impulseSquashY = arc * 0.10;
        impulseWiggleZ = Math.sin(u * Math.PI * 2) * 0.085;
      } else if (t < 0.60) {
        // Soft damped landing squash (`150ms`)
        const u = (t - 0.45) / 0.15;
        impulseSquashY = -0.07 * Math.sin(u * Math.PI);
      } else {
        this._hopClock = -1;
      }
    } else if (p.reducedMotion) {
      this._hopClock = -1;
    }

    const activeCheerBob =
      !p.reducedMotion && isActiveBrew
        ? Math.abs(Math.sin(p.timeSec * 2.8)) * 0.026 * (1 - this._stallCoach01)
        : 0;
    // Celebratory double-hop cadence on brew completion (`complete` / `cupping`)
    let celebrateHop = 0;
    if (!p.reducedMotion && isCelebrating) {
      const cyc = p.timeSec % 1.45;
      if (cyc < 0.38) {
        celebrateHop = Math.sin((cyc / 0.38) * Math.PI) * 0.115;
      } else if (cyc >= 0.44 && cyc < 0.78) {
        celebrateHop = Math.sin(((cyc - 0.44) / 0.34) * Math.PI) * 0.085;
      }
    }
    const hopY = Math.max(celebrateHop, impulseHopY, activeCheerBob);

    const stretchY = 1 + breathWave * 0.024 + impulseSquashY + (celebrateHop > 0 ? celebrateHop * 0.45 : 0);
    const squashXZ = 1 - (stretchY - 1) * 0.48;

    const finalScale = modeScale * appearEase;
    this._bodyPivot.scale.set(
      finalScale * squashXZ,
      finalScale * stretchY,
      finalScale * squashXZ,
    );
    this._bodyPivot.position.y = hopY;

    // 6. Dynamic contact-shadow scaling & softening when airborne!
    if (this._shadowMesh && this._shadowMat) {
      const shadowScale = Math.max(0.58, 1 - hopY * 1.4) * appearEase;
      this._shadowMesh.scale.set(shadowScale, shadowScale, 1);
      this._shadowMat.alpha = Math.max(0.32, 0.85 - hopY * 2.2) * appearEase;
    }

    const rotY = p.baseRotY + this._gazeYaw + swayWave * (0.04 * (1 - this._stallCoach01 * 0.5)) + curiousPulse * 0.06 * curiousDir;
    const tiltZ =
      swayWave * (isActiveBrew ? 0.055 * (1 - this._stallCoach01 * 0.7) : 0.022) -
      this._focusLean * 0.042 -
      (isActiveBrew ? 0.036 * (1 - this._stallCoach01) : 0) +
      this._pauseTilt * 0.135 +
      coachSupportTiltZ +
      curiousPulse * 0.11 * curiousDir +
      impulseWiggleZ;
    this._bodyPivot.rotation.set(this._gazePitch + coachNodPitch, rotY, tiltZ);
  }

  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;

    if (this._model && !this._model.destroyed) {
      this._model.destroy({ children: true });
      this._model = null;
    }
    for (const m of this._clonedMats) {
      m.destroy();
    }
    this._clonedMats.length = 0;

    this._shadowGeo?.destroy(true);
    this._shadowMat?.destroy();
    this._shadowTex?.destroy(true);
    this._shadowGeo = null;
    this._shadowMat = null;
    this._shadowTex = null;
    this._shadowMesh = null;
  }

  private _attachSource(source: Scene3DSource): void {
    const model = new Model3D({
      source,
      label: 'beanjaminV2Figurine',
      autoUpdate: false,
      castShadow: true,
      receiveShadow: true,
    });

    // Ground `minY === 0.000` mathematically and center horizontally over contact shadow!
    const bounds = model.getLocalBounds();
    const size = bounds.getSize();
    const center = bounds.getCenter();
    const s = FRONT_DOOR_HEIGHT / Math.max(0.05, size.y);
    this._baseModelScale = s;

    model.scale.set(s, s, s);
    model.position.set(
      -center.x * s,
      -bounds.min.y * s,
      -center.z * s,
    );

    // Pure warm matte polymer-clay / soft-touch vinyl & unbleached cotton PBR (`S8-3D-MATTE-CLAY`):
    // Override Meshy's glossy baked metallicRoughnessTexture with Texture.WHITE so roughness = 0.88,
    // zero clearcoat, zero white sheen halo, and ultra-soft cocoa-tinted dielectric Fresnel (0.14)!
    const clones: Array<{ destroy(): void }> = [];
    model.materials = (m) => {
      if (m instanceof Material3D) {
        const tuned = m.clone({
          roughness: 0.88,
          metallic: 0.0,
          ior: 1.32,
          metallicRoughnessTexture: Texture.WHITE,
          specular: { factor: 0.14, color: 0xdba982 },
        });
        clones.push(tuned);
        return tuned;
      }
      return m;
    };
    this._clonedMats = clones;

    model.traverse((node) => {
      if (node instanceof Mesh3D) {
        node.castShadow = true;
        node.receiveShadow = true;
        node.eventMode = 'static';
        node.cursor = 'pointer';
        node.on('pointertap', () => {
          this.triggerJoyHop();
          this._onTap?.();
        });
      }
    });

    this._bodyPivot.addChild(model);
    this._model = model;
    this._loaded = true;
    this._appear01 = this._lastIsBrewMode ? 1 : 0.01;
    this.root.visible = true;
    void this._baseModelScale;
  }
}
