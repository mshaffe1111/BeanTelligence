/**
 * BeanTelligence — All 15 Sculpted 3D Brew Vessels (`@pixi/3d@0.2.1`)
 *
 * Zero primitive cube/cylinder slop. Every canonical `BrewMethodId` (all 14
 * classic brewers + live `'xbloom'` Studio tower) gets an authentic, instantly
 * recognizable sculpted silhouette built via solid-wall lathe revolution,
 * harmonic ribs/flutes/facets, Parallel-Transport swept handles/spouts, and
 * calibrated Kiln Pop PBR materials.
 */

import {
  Container3D,
  Material3D,
  Mesh3D,
  SphereGeometry,
  TorusGeometry,
} from '@pixi/3d';
import type { ShaderBit } from '@pixi/3d';
import { Color, Texture } from 'pixi.js';
import {
  createDeformableDiscGeometry,
  createLatheGeometry,
  createTubeAlongCurveGeometry,
  sampleCatmullRom3D,
  updateDeformableSlurryDisc,
} from '../geometry/lathe.ts';
import type { DeformableDiscHandle } from '../geometry/lathe.ts';
import { KILN_POP_PALETTE } from '../sceneTypes.ts';
import type {
  ActiveBrewStepKind,
  BrewMethodId,
  BrewTechniqueId,
  InstrumentMotionCue,
  KalitaVariantId,
  RoastLevel,
  Scene3DPhase,
  XBloomReadoutTelemetry,
} from '../sceneTypes.ts';
import { createXBloomStudioVessel } from './xbloomVessel.ts';
import {
  createModernSpecialtyVessel,
  isModernSpecialtyMethod,
} from './modernSpecialtyVessels.ts';

export interface VesselUpdateParams {
  readonly timeSec: number;
  readonly phase: Scene3DPhase;
  readonly progress01: number;
  readonly waterLevel01: number;
  readonly bloom01: number;
  readonly pourFlow01: number;
  readonly roastLevel: RoastLevel;
  readonly tempC: number;
  readonly reducedMotion: boolean;
  /** Local pour target `(x, z)` inside the slurry bed for impact ripples. */
  readonly pourLocalX: number;
  readonly pourLocalZ: number;
  /** Optional live scale weight in grams for integrated-scale rigs (e.g. xBloom Studio). */
  readonly scaleWeightG?: number;
  /** Optional live NFC/BLE telemetry mirrored onto the 3D xBloom Studio OLED & rotary dials. */
  readonly xbloomReadout?: XBloomReadoutTelemetry;
  /** Explicit step choreography kind (`BT-164`). */
  readonly activeStepKind?: ActiveBrewStepKind;
  /** Human-readable step label for nuance cues (e.g. swirl, flip, press). */
  readonly stepActionLabel?: string;
  /** Explicit valve state for immersion switch drippers (`switch`, `clever`, `nextlevel_pulsar`). */
  readonly valveOpen?: boolean;
  /** Current step progress `[0..1]` driving plunger descent, lever pull, and switch drain. */
  readonly stepProgress01?: number;
  /** Active brew technique ID (e.g. `aeropress_inverted`, `aeropress_prismo`). */
  readonly techniqueId?: BrewTechniqueId;
  /** Active physical Kalita dripper material & silhouette variant (`BT-165`). */
  readonly kalitaVariant?: KalitaVariantId;
  /** Active 3D barista instrument motion cue (`BT-176`: e.g. `stir_crust` lifts French Press lid cleanly!). */
  readonly instrumentMotionCue?: InstrumentMotionCue;
}

export interface VesselPourEnvelope {
  /** Highest solid rim/filter Y in vessel-local space (`SCALE_DECK_Y` = 0). */
  readonly topRimY: number;
  /** Outer radius of the vessel rim in vessel-local space. */
  readonly rimOuterRadius: number;
  /** Furthest +X extent of vessel/handle in vessel-local space (for idle kettle clearance). */
  readonly rightExtentX: number;
}

export interface VesselRig {
  readonly methodId: BrewMethodId;
  readonly root: Container3D;
  /** Local point inside vessel root where gooseneck stream aims (before spiral offset). */
  readonly pourTargetLocal: { readonly x: number; readonly y: number; readonly z: number };
  /** Exact geometric collision envelope for zero-interpenetration kettle staging (`BT-040`). */
  readonly pourEnvelope: VesselPourEnvelope;
  /** Safe concentric pour spiral radius inside the vessel mouth. */
  readonly pourSpiralRadius: number;
  /** Local point where warm steam wisps rise from. */
  readonly steamOriginLocal: { readonly x: number; readonly y: number; readonly z: number };
  /** Whether a hand-pour gooseneck stream applies during bloom/pour phases. */
  readonly usesGooseneckPour: boolean;
  /** Verified collision-free standing spot on the Kiln Pop plinth for 3D Beanjamin. */
  readonly beanjaminAnchor: { readonly x: number; readonly z: number; readonly rotY: number };
  /** Per-frame update driven by smoothed coffee physics. */
  update(params: VesselUpdateParams): void;
  /** Optional dynamic Canvas2D/OLED texture re-upload hook after `webglcontextrestored`. */
  onContextRestored?: () => void;
  /** Clean GPU geometry, texture, & material disposal. */
  dispose(): void;
}

/** Shared tracker inside each vessel builder so every GPU resource disposes cleanly. */
class VesselResourceBag {
  readonly geometries: Array<{ destroy(destroyBuffers?: boolean): void }> = [];
  readonly materials: Array<{ destroy(): void }> = [];

  trackGeo<T extends { destroy(destroyBuffers?: boolean): void }>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  trackMat<T extends { destroy(): void }>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  dispose(): void {
    for (const g of this.geometries) g.destroy(true);
    for (const m of this.materials) m.destroy();
    this.geometries.length = 0;
    this.materials.length = 0;
  }
}

/** Computes realistic roasted dry-to-wet coffee bed RGB tint. */
function computeCoffeeBedColor(
  roastLevel: RoastLevel,
  wetness01: number,
): number {
  let dryHex: number = KILN_POP_PALETTE.roastMedium;
  if (roastLevel === 'light' || roastLevel === 'medium_light') {
    dryHex = KILN_POP_PALETTE.roastLight;
  } else if (roastLevel === 'medium_dark' || roastLevel === 'dark') {
    dryHex = KILN_POP_PALETTE.roastDark;
  }
  const c = new Color(dryHex);
  const w = 1 - Math.min(1, Math.max(0, wetness01)) * 0.44;
  return new Color([c.red * w, c.green * w, c.blue * w]).toNumber();
}

/**
 * Dual WGSL + GLSL `@pixi/3d` `ShaderBit` generating living swirling tiger-stripe hazelnut
 * & dark-mahogany espresso crema marbling inside the rising demitasse meniscus!
 */
export const espressoTigerCremaBit: ShaderBit = {
  name: 'beantelligenceEspressoTigerCrema',
  bindings: {
    material: {
      swirlSpeed: 'f32',
    },
  },
  gpu: {
    fragment: {
      material: /* wgsl */ `{
        let cp = (input.vUV - vec2<f32>(0.5)) * 2.0;
        let cr = length(cp);
        let cang = atan2(cp.y, cp.x);
        let cswirl = cang + cr * 5.2 - global.uTime * material.swirlSpeed;
        let cstripe = 0.5 + 0.5 * sin(cswirl * 3.0 + sin(cr * 11.0 - global.uTime * material.swirlSpeed * 1.4) * 1.6);
        let cfine = 0.5 + 0.5 * sin(cr * 22.0 + cswirl * 5.0 - global.uTime * material.swirlSpeed);
        let cremaGold = vec3<f32>(0.64, 0.33, 0.10);
        let tigerDark = vec3<f32>(0.13, 0.042, 0.011);
        let microFoam = vec3<f32>(0.78, 0.50, 0.23);
        let marbled = mix(tigerDark, cremaGold, smoothstep(0.18, 0.82, cstripe));
        albedo = mix(marbled, microFoam, cfine * 0.26 + smoothstep(0.72, 0.98, cr) * 0.24);
        roughness = clamp(0.22 + cfine * 0.16, 0.18, 0.46);
      }`,
    },
  },
  gl: {
    fragment: {
      material: /* glsl */ `{
        vec2 cp = (vUV - vec2(0.5)) * 2.0;
        float cr = length(cp);
        float cang = atan(cp.y, cp.x);
        float cswirl = cang + cr * 5.2 - uTime * material.swirlSpeed;
        float cstripe = 0.5 + 0.5 * sin(cswirl * 3.0 + sin(cr * 11.0 - uTime * material.swirlSpeed * 1.4) * 1.6);
        float cfine = 0.5 + 0.5 * sin(cr * 22.0 + cswirl * 5.0 - uTime * material.swirlSpeed);
        vec3 cremaGold = vec3(0.64, 0.33, 0.10);
        vec3 tigerDark = vec3(0.13, 0.042, 0.011);
        vec3 microFoam = vec3(0.78, 0.50, 0.23);
        vec3 marbled = mix(tigerDark, cremaGold, smoothstep(0.18, 0.82, cstripe));
        albedo = mix(marbled, microFoam, cfine * 0.26 + smoothstep(0.72, 0.98, cr) * 0.24);
        roughness = clamp(0.22 + cfine * 0.16, 0.18, 0.46);
      }`,
    },
  },
};

/** Computes liquid color from rich warm translucent amber-mahogany to deep espresso inside clear glass. */
function computeLiquidColor(progress01: number, darkConcentrate = false): number {
  const lightAmber = new Color(darkConcentrate ? 0x1c0702 : 0x421404);
  const richCoffee = new Color(darkConcentrate ? 0x0a0201 : 0x120401);
  const t = Math.min(1, Math.max(0, progress01));
  return new Color([
    lightAmber.red + (richCoffee.red - lightAmber.red) * t,
    lightAmber.green + (richCoffee.green - lightAmber.green) * t,
    lightAmber.blue + (richCoffee.blue - lightAmber.blue) * t,
  ]).toNumber();
}

/**
 * Crystal-clear lab-grade borosilicate glass (`BT-005`):
 * Uses clean alpha-blended Fresnel glass (`alpha ~0.18`) with crisp studio specular &
 * clearcoat highlights instead of opaque-backbuffer refraction of the dark scale pad below —
 * so empty `0.0g` V60, Chemex, and Kalita carafes look unmistakably bright, sparkling EMPTY glass!
 */
let sharedBrushedMetalNormal: Texture | null = null;

/** Cached 256×256 procedural horizontal brushed-metal tangent-space normal map (`BT-080`). */
function getBrushedMetalNormalTexture(): Texture | null {
  if (sharedBrushedMetalNormal) return sharedBrushedMetalNormal;
  if (typeof document === 'undefined') return null;
  const W = 256;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = 'rgb(128, 128, 255)';
  ctx.fillRect(0, 0, W, H);
  let seed = 41923;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 0; y < H; y++) {
    const shade = 120 + Math.floor(rand() * 16);
    ctx.fillStyle = `rgb(128, ${shade}, 252)`;
    ctx.fillRect(0, y, W, 1);
  }
  const tex = Texture.from(canvas);
  tex.source.autoGenerateMipmaps = true;
  tex.source.style.addressMode = 'repeat';
  tex.source.style.maxAnisotropy = 8;
  tex.source.style.update();
  sharedBrushedMetalNormal = tex;
  return tex;
}

function makeBorosilicateGlass(bag: VesselResourceBag, tint = 0x9ab8ba, factor = 0.94): Material3D {
  // Optical laboratory borosilicate glass calibrated for Fellow/Acaia studio lighting (`BT-080`):
  // IOR 1.47, mirror-polish roughness 0.025, full clearcoat + crisp optical quartz wall density
  // catching both white side-strip softboxes and dark negative-fill edges cleanly on `#F9F7F3`!
  const base = new Color(tint);
  const isPaleWhite = base.red > 0.80 && base.green > 0.82 && base.blue > 0.82;
  const resolvedTint = isPaleWhite
    ? new Color([
        base.red * 0.62 + 0.16,
        base.green * 0.70 + 0.15,
        base.blue * 0.72 + 0.15,
      ]).toNumber()
    : tint;
  const alpha = Math.max(0.30, Math.min(0.58, 1.0 - factor * 0.67));
  return bag.trackMat(
    new Material3D({
      baseColor: resolvedTint,
      roughness: 0.025,
      metallic: 0.10,
      ior: 1.47,
      alphaMode: 'blend',
      alpha,
      specular: { factor: 1.0, color: 0xffffff },
      clearcoat: { factor: 1.0, roughness: 0.015 },
    }),
  );
}

/** Hasami-style warm matte stoneware ceramic (`S8-3D-14-VESSEL-MATTE-PARITY` — zero plastic clearcoat!). */
function makeGlazedCeramic(bag: VesselResourceBag, color: number): Material3D {
  return bag.trackMat(
    new Material3D({
      baseColor: color,
      roughness: 0.72,
      metallic: 0,
      ior: 1.38,
      specular: { factor: 0.22, color: 0xfff3e6 },
    }),
  );
}

function makeBrushedMetal(
  bag: VesselResourceBag,
  color: number,
  roughness = 0.28,
  metallic = 0.95,
  flatShading = false,
): Material3D {
  const normalTex = flatShading ? undefined : (getBrushedMetalNormalTexture() ?? undefined);
  return bag.trackMat(
    new Material3D({
      baseColor: color,
      roughness,
      metallic,
      flatShading,
      normalTexture: normalTex,
      normalScale: normalTex ? 0.22 : undefined,
      anisotropy: flatShading ? undefined : { strength: 0.68, rotation: 0 },
    }),
  );
}

/** Hand-rubbed Danish-oil satin American walnut (`S8-3D-14-VESSEL-MATTE-PARITY` — zero lacquer clearcoat!). */
function makeWalnut(bag: VesselResourceBag): Material3D {
  return bag.trackMat(
    new Material3D({
      baseColor: KILN_POP_PALETTE.walnut,
      roughness: 0.66,
      metallic: 0,
      ior: 1.38,
      specular: { factor: 0.24, color: 0xffead4 },
    }),
  );
}

function makeMattePolymer(bag: VesselResourceBag, color: number, roughness = 0.78): Material3D {
  return bag.trackMat(
    new Material3D({
      baseColor: color,
      roughness,
      metallic: 0,
      ior: 1.38,
      specular: { factor: 0.24, color: 0xfff5ea },
    }),
  );
}

/** Tactile unbleached-ivory Japanese coffee filter paper with soft cellulose grazing `sheen` (`BT-082`). */
function makePaperFilter(bag: VesselResourceBag): Material3D {
  return bag.trackMat(
    new Material3D({
      baseColor: 0xf1e7d6,
      roughness: 0.92,
      metallic: 0,
      sheen: { color: 0xfff8ee, roughness: 0.78 },
    }),
  );
}

function makeLiquidMaterial(bag: VesselResourceBag, color: number): Material3D {
  return bag.trackMat(
    new Material3D({
      baseColor: color,
      roughness: 0.24,
      metallic: 0,
      emissive: { color: 0x300d02, strength: 0.16 },
      clearcoat: { factor: 0.28, roughness: 0.14 },
      iridescence: { factor: 0.08, ior: 1.38, thicknessMinimum: 180, thicknessMaximum: 340 },
    }),
  );
}

function makeSlurryMaterial(bag: VesselResourceBag): Material3D {
  return bag.trackMat(
    new Material3D({
      baseColor: KILN_POP_PALETTE.roastMedium,
      roughness: 0.58,
      metallic: 0,
      clearcoat: { factor: 0.20, roughness: 0.28 },
    }),
  );
}

/**
 * Shared sculpted borosilicate glass range server (solid-wall rippled carafe +
 * swept curved handle + rising internal coffee pool) used under pour-over drippers.
 */
function addRangeServer(
  parent: Container3D,
  bag: VesselResourceBag,
  heightScale = 1,
): { liquidMesh: Mesh3D; liquidMat: Material3D; topY: number } {
  const s = heightScale;
  const serverGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.62, y: 0 },
        { r: 0.72, y: 0.08 * s },
        { r: 0.76, y: 0.28 * s },
        { r: 0.72, y: 0.54 * s },
        { r: 0.58, y: 0.86 * s },
        { r: 0.5, y: 1.06 * s },
        { r: 0.54, y: 1.14 * s },
      ],
      radialSegments: 52,
      wallThickness: 0.032,
      floorThickness: 0.044,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        if (isInner || y < 0.18 * s || y > 0.92 * s) return baseR;
        const rib = Math.sin((y - 0.18 * s) * 26) * 0.011;
        const spout = y > 0.95 * s ? Math.pow(Math.max(0, -Math.cos(theta)), 6) * 0.055 : 0;
        return baseR + rib + spout;
      },
    }),
  );
  const glassMat = makeBorosilicateGlass(bag, 0xf0f9fb, 0.98);
  const serverMesh = new Mesh3D({
    label: 'rangeServerGlass',
    geometry: serverGeo,
    material: glassMat,
    castShadow: false,
    receiveShadow: false,
    parent,
  });
  serverMesh.renderOrder = 6;

  // Delicate bright glass rim accent so crystal-clear empty carafe edges read crisply against `#F9F7F3`
  const serverRimGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.53, tube: 0.012, radialSegments: 10, tubularSegments: 48 }),
  );
  const rimGlassMat = bag.trackMat(
    new Material3D({
      baseColor: 0xcbe2e6,
      roughness: 0.08,
      metallic: 0.06,
      alphaMode: 'blend',
      alpha: 0.42,
      clearcoat: { factor: 0.95, roughness: 0.03 },
    }),
  );
  const rimMesh = new Mesh3D({
    label: 'rangeServerLipHighlight',
    geometry: serverRimGeo,
    material: rimGlassMat,
    position: { x: 0, y: 1.13 * s, z: 0 },
    castShadow: false,
    receiveShadow: false,
    parent,
  });
  rimMesh.renderOrder = 7;

  const handleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.53, y: 0.96 * s, z: 0 },
          { x: 0.94, y: 0.92 * s, z: 0 },
          { x: 1.04, y: 0.56 * s, z: 0 },
          { x: 0.92, y: 0.24 * s, z: 0 },
          { x: 0.72, y: 0.22 * s, z: 0 },
        ],
        7,
      ),
      radius: 0.044,
      ovalScale: 0.65,
      radialSegments: 14,
    }),
  );
  new Mesh3D({
    label: 'rangeServerHandle',
    geometry: handleGeo,
    material: glassMat,
    rotation: { x: 0, y: -0.52, z: 0 },
    castShadow: false,
    receiveShadow: false,
    parent,
  });

  const liquidGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.58, y: 0 },
        { r: 0.68, y: 0.09 * s },
        { r: 0.7, y: 0.3 * s },
        { r: 0.65, y: 0.56 * s },
        { r: 0.58, y: 0.74 * s },
        { r: 0, y: 0.74 * s },
      ],
      radialSegments: 44,
    }),
  );
  const liquidMat = makeLiquidMaterial(bag, KILN_POP_PALETTE.brewAmber);
  const liquidMesh = new Mesh3D({
    label: 'serverLiquid',
    geometry: liquidGeo,
    material: liquidMat,
    position: { x: 0, y: 0.05, z: 0 },
    scale: { x: 1, y: 0.02, z: 1 },
    visible: false,
    castShadow: false,
    receiveShadow: true,
    parent,
  });

  return { liquidMesh, liquidMat, topY: 1.12 * s };
}

/** Shared sculpted glazed Kiln Pop stoneware mug used under Clever / AeroPress. */
function addStonewareMug(
  parent: Container3D,
  bag: VesselResourceBag,
  glazeColor: number,
): { liquidMesh: Mesh3D; liquidMat: Material3D; topY: number } {
  const mugGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.44, y: 0 },
        { r: 0.5, y: 0.06 },
        { r: 0.54, y: 0.24 },
        { r: 0.56, y: 0.66 },
        { r: 0.57, y: 0.94 },
        { r: 0.59, y: 1.02 },
      ],
      radialSegments: 48,
      wallThickness: 0.055,
      floorThickness: 0.07,
    }),
  );
  const mugMat = makeGlazedCeramic(bag, glazeColor);
  new Mesh3D({
    label: 'stonewareMug',
    geometry: mugGeo,
    material: mugMat,
    castShadow: true,
    receiveShadow: true,
    parent,
  });

  const mugHandleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.55, y: 0.84, z: 0 },
          { x: 0.86, y: 0.82, z: 0 },
          { x: 0.9, y: 0.54, z: 0 },
          { x: 0.82, y: 0.26, z: 0 },
          { x: 0.53, y: 0.22, z: 0 },
        ],
        7,
      ),
      radius: 0.052,
      ovalScale: 0.62,
      radialSegments: 14,
    }),
  );
  new Mesh3D({
    label: 'stonewareMugHandle',
    geometry: mugHandleGeo,
    material: mugMat,
    rotation: { x: 0, y: -0.52, z: 0 },
    castShadow: true,
    receiveShadow: true,
    parent,
  });

  const liquidGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.48, y: 0 },
        { r: 0.5, y: 0.78 },
        { r: 0, y: 0.78 },
      ],
      radialSegments: 36,
    }),
  );
  const liquidMat = makeLiquidMaterial(bag, KILN_POP_PALETTE.brewAmber);
  const liquidMesh = new Mesh3D({
    label: 'mugLiquid',
    geometry: liquidGeo,
    material: liquidMat,
    position: { x: 0, y: 0.08, z: 0 },
    scale: { x: 1, y: 0.02, z: 1 },
    visible: false,
    castShadow: false,
    receiveShadow: true,
    parent,
  });

  return { liquidMesh, liquidMat, topY: 1.02 };
}

/** Resolves immersion valve state (`switch` / `clever`) deterministically from explicit state or phase (`BT-164`). */
function resolveImmersionValveOpen(p: VesselUpdateParams): boolean {
  if (typeof p.valveOpen === 'boolean') return p.valveOpen;
  if (p.activeStepKind === 'valve_release' || p.activeStepKind === 'drawdown') return true;
  if (
    p.activeStepKind === 'steep_closed' ||
    p.activeStepKind === 'bloom' ||
    p.activeStepKind === 'pour_spiral' ||
    p.activeStepKind === 'pour_center'
  ) {
    return false;
  }
  return p.phase === 'drawdown' || p.phase === 'complete' || p.phase === 'cupping';
}

/** Shared translucent amber percolation/drain stream helper for glass servers & mugs (`BT-164`). */
function makeAmberDrainStreamMat(bag: VesselResourceBag): Material3D {
  return bag.trackMat(
    new Material3D({
      baseColor: 0x6b2809,
      roughness: 0.14,
      metallic: 0,
      alphaMode: 'blend',
      alpha: 0.88,
      clearcoat: { factor: 0.72, roughness: 0.08 },
      emissive: { color: 0x4a1a05, strength: 0.34 },
    }),
  );
}

/** Helper to update a standard slurry disc & rising brewed liquid smoothly (`BT-164` visible drawdown drain!). */
function updateStandardSlurryAndLiquid(
  slurryDisc: DeformableDiscHandle,
  slurryMesh: Mesh3D,
  slurryMat: Material3D,
  baseSlurryY: number,
  maxRiseY: number,
  baseRadiusScale: number,
  radiusGrowthPerY: number,
  liquidMesh: Mesh3D | null,
  liquidMat: Material3D | null,
  p: VesselUpdateParams,
  darkConcentrate = false,
): void {
  const hasBrew =
    p.phase !== 'idle' &&
    p.phase !== 'prep' &&
    p.waterLevel01 > 0.005;

  slurryMesh.visible = hasBrew;
  if (hasBrew) {
    const isBlooming = p.phase === 'bloom' || p.activeStepKind === 'bloom' || p.bloom01 > 0.25;
    const isDraining = p.phase === 'drawdown' || p.activeStepKind === 'drawdown';
    const isDone = p.phase === 'complete' || p.phase === 'cupping';
    const drainT = isDone
      ? 1
      : isDraining
        ? Math.max(0, Math.min(1, p.stepProgress01 ?? p.progress01))
        : 0;
    const bloomLift = isBlooming ? maxRiseY * 0.54 * Math.max(0.4, p.bloom01) : 0;
    const pourRise = Math.min(maxRiseY * 1.15, p.pourFlow01 * maxRiseY * 0.72 + bloomLift);
    const drawdownDrop = drainT * maxRiseY * 0.68;
    const y = Math.max(baseSlurryY - maxRiseY * 0.58, baseSlurryY + pourRise - drawdownDrop);
    const rScale = Math.max(0.46, baseRadiusScale + (y - baseSlurryY) * radiusGrowthPerY);
    slurryMesh.position.y = y;
    slurryMesh.scale.set(rScale, 1, rScale);

    const wetness = Math.min(1, 0.25 + p.progress01 * 0.68 + p.pourFlow01 * 0.35);
    const bedHex = computeCoffeeBedColor(p.roastLevel, wetness);
    // Warm golden-hazelnut CO₂ bloom micro-foam tint swelling on top during bloom/pour (`BT-080`)!
    const frothMix = isBlooming ? Math.min(0.58, p.bloom01 * 0.55 + p.pourFlow01 * 0.22) : 0.12 * p.pourFlow01;
    const bedC = new Color(bedHex);
    const cremaC = new Color(0x9a5d2e);
    slurryMat.baseColor = new Color([
      bedC.red + (cremaC.red - bedC.red) * frothMix,
      bedC.green + (cremaC.green - bedC.green) * frothMix,
      bedC.blue + (cremaC.blue - bedC.blue) * frothMix,
    ]).toNumber();
    slurryMat.roughness = Math.max(0.20, 0.72 - wetness * 0.44 - frothMix * 0.14);

    updateDeformableSlurryDisc(slurryDisc, {
      timeSec: p.timeSec,
      bloom01: Math.max(p.bloom01, isBlooming ? 0.62 : 0),
      pourFlow01: p.pourFlow01,
      pourX: p.pourLocalX,
      pourZ: p.pourLocalZ,
      reducedMotion: p.reducedMotion,
    });
  }

  if (liquidMesh && liquidMat) {
    const lvl = Math.max(0.03, Math.min(1, p.waterLevel01));
    liquidMesh.visible = hasBrew;
    // Perceptual fill curve so early pour visibly builds rich dark-amber coffee in the glass server, climbing to 100%!
    const visualHeight = hasBrew ? Math.min(1, 0.16 + Math.pow(lvl, 0.72) * 0.84) : 0.02;
    liquidMesh.scale.set(1, visualHeight, 1);
    liquidMat.baseColor = computeLiquidColor(p.progress01, darkConcentrate);
    if (liquidMat.emissive) {
      liquidMat.emissive.strength =
        (darkConcentrate ? 0.08 : 0.20) * (1 - Math.min(1, p.progress01) * 0.55);
    }
  }
}

// =============================================================================
// 1. HARIO V60 (VDG-02) — Clear Ribbed Borosilicate Glass 60° Cone + Botanical
//    Sea-Jade Collar & Handle + Ivory Cone Filter + Crystal Range Server
// =============================================================================
function buildV60(): VesselRig {
  const bag = new VesselResourceBag();
  const root = new Container3D({ label: 'vessel_v60' });
  const { liquidMesh, liquidMat, topY } = addRangeServer(root, bag);

  const dripper = new Container3D({
    label: 'v60Dripper',
    position: { x: 0, y: topY, z: 0 },
    parent: root,
  });

  // Sculpted Botanical Sea-Jade (`#0B7268`) architectural base collar anchoring the V60 to server!
  const jadeCollarMat = makeGlazedCeramic(bag, KILN_POP_PALETTE.verdigris);
  const collarBaseGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.24, y: 0 },
        { r: 0.65, y: 0 },
        { r: 0.66, y: 0.065 },
        { r: 0.44, y: 0.085 },
        { r: 0.42, y: 0.19 },
        { r: 0.34, y: 0.19 },
        { r: 0.24, y: 0.04 },
      ],
      radialSegments: 64,
    }),
  );
  new Mesh3D({
    label: 'v60JadeBaseCollar',
    geometry: collarBaseGeo,
    material: jadeCollarMat,
    castShadow: true,
    receiveShadow: true,
    parent: dripper,
  });

  // Crisp Brushed-Brass gallery trim ring between Sea-Jade base & ribbed borosilicate glass cone
  const ringGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.43, tube: 0.014, radialSegments: 12, tubularSegments: 56 }),
  );
  new Mesh3D({
    label: 'v60BrassJoinRing',
    geometry: ringGeo,
    material: makeBrushedMetal(bag, KILN_POP_PALETTE.brushedBrass, 0.22, 0.92),
    position: { x: 0, y: 0.185, z: 0 },
    parent: dripper,
  });

  // Clear Ribbed Borosilicate Glass 60° Cone w/ 12 Helical Spiral Ribs (crisp glass highlights!)
  const coneGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.35, y: 0.14 },
        { r: 0.43, y: 0.22 },
        { r: 0.56, y: 0.46 },
        { r: 0.75, y: 0.80 },
        { r: 0.91, y: 1.05 },
      ],
      radialSegments: 72,
      wallThickness: 0.048,
      floorThickness: 0.04,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        if (y < 0.20 || y > 1.01) return baseR;
        const spiral = Math.pow(0.5 + 0.5 * Math.sin(theta * 12 + y * 5.6), 2.0);
        if (isInner) {
          return Math.max(0.16, baseR - spiral * 0.032);
        }
        // Subtle outer flute echo so daylight IBL catches sculptural spiral ribs on the clear glass!
        return baseR + spiral * 0.012;
      },
    }),
  );
  const v60GlassMat = makeBorosilicateGlass(bag, 0xeef8fa, 0.92);
  const v60ConeMesh = new Mesh3D({
    label: 'v60GlassCone',
    geometry: coneGeo,
    material: v60GlassMat,
    castShadow: false,
    receiveShadow: false,
    parent: dripper,
  });
  v60ConeMesh.renderOrder = 6;

  // Crisp subtle sea-jade tinted rim ring along upper glass lip for silhouette definition against `#F9F7F3`
  const lipRingGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.89, tube: 0.014, radialSegments: 10, tubularSegments: 64 }),
  );
  new Mesh3D({
    label: 'v60GlassLipAccent',
    geometry: lipRingGeo,
    material: jadeCollarMat,
    position: { x: 0, y: 1.045, z: 0 },
    parent: dripper,
  });

  // Signature Botanical Sea-Jade sculpted ergonomic V60 handle
  const handleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.84, y: 0.92, z: 0 },
          { x: 1.18, y: 0.88, z: 0 },
          { x: 1.24, y: 0.56, z: 0 },
          { x: 1.02, y: 0.24, z: 0 },
          { x: 0.44, y: 0.14, z: 0 },
        ],
        7,
      ),
      radius: 0.052,
      ovalScale: 0.58,
      radialSegments: 14,
    }),
  );
  new Mesh3D({
    label: 'v60Handle',
    geometry: handleGeo,
    material: jadeCollarMat,
    rotation: { x: 0, y: -0.62, z: 0 },
    castShadow: true,
    receiveShadow: true,
    parent: dripper,
  });

  // Natural Unbleached Ivory Cone Paper Filter visible through the clear ribbed glass!
  const filterGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.24, y: 0.16 },
        { r: 0.47, y: 0.49 },
        { r: 0.70, y: 0.85 },
        { r: 0.84, y: 1.10 },
      ],
      radialSegments: 52,
      wallThickness: 0.012,
      floorThickness: 0.012,
    }),
  );
  new Mesh3D({
    label: 'v60Filter',
    geometry: filterGeo,
    material: makePaperFilter(bag),
    castShadow: false,
    receiveShadow: true,
    parent: dripper,
  });

  const slurry = createDeformableDiscGeometry({ radius: 0.62, rings: 12, radialSegments: 36 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMaterial(bag);
  const slurryMesh = new Mesh3D({
    label: 'v60Slurry',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 0.64, z: 0 },
    visible: false,
    parent: dripper,
  });

  // Live amber coffee percolation drip stream falling into the crystal glass server (`BT-164`)!
  const v60DripGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: topY + 0.02, z: 0 },
        { x: 0, y: 0.14, z: 0 },
      ],
      radius: 0.014,
      radialSegments: 8,
    }),
  );
  const v60DripMesh = new Mesh3D({
    label: 'v60PercolationStream',
    geometry: v60DripGeo,
    material: makeAmberDrainStreamMat(bag),
    visible: false,
    parent: root,
  });
  v60DripMesh.renderOrder = 5;

  return {
    methodId: 'v60',
    root,
    pourTargetLocal: { x: 0, y: topY + 0.72, z: 0 },
    pourEnvelope: { topRimY: topY + 1.11, rimOuterRadius: 0.91, rightExtentX: 1.07 },
    pourSpiralRadius: 0.26,
    steamOriginLocal: { x: 0, y: topY + 0.95, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.64, z: 0.42, rotY: 0.36 },
    update(p) {
      updateStandardSlurryAndLiquid(slurry, slurryMesh, slurryMat, 0.62, 0.24, 0.8, 0.65, liquidMesh, liquidMat, p);
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const isDripping = hasBrew && (p.phase === 'pour' || p.phase === 'drawdown' || (p.phase === 'bloom' && p.progress01 > 0.15));
      v60DripMesh.visible = isDripping;
      if (isDripping && !p.reducedMotion) {
        const pulse = 0.84 + 0.24 * Math.sin(p.timeSec * 14);
        v60DripMesh.scale.set(pulse, 1, pulse);
      }
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// =============================================================================
// 2. KALITA — ALL 9 PHYSICAL KALITA VARIANTS (`BT-165`):
//    Wave 185/155 Steel | Tsubame 185 Steel | Tsubame 185/155 Copper |
//    Wave 185/155 Hasami Ceramic w/ Interior Ribs | Wave 185 Clear Glass |
//    Kalita 102 Sloped Trapezoid Wedge Ceramic Dripper + #102 Paper Cone!
// =============================================================================
function buildKalita(): VesselRig {
  const bag = new VesselResourceBag();
  const root = new Container3D({ label: 'vessel_kalita' });
  const { liquidMesh, liquidMat, topY } = addRangeServer(root, bag);

  const dripper = new Container3D({
    label: 'kalitaDripper',
    position: { x: 0, y: topY, z: 0 },
    parent: root,
  });

  // Authentic PBR finish library for all 9 real Kalita variants (`BT-165`)
  const satinSteelMat = makeBrushedMetal(bag, 0xc4ccd2, 0.34, 0.82);
  const tsubameChromeMat = makeBrushedMetal(bag, 0xeef3f7, 0.12, 0.96);
  const tsubameCopperMat = makeBrushedMetal(bag, 0xc86d44, 0.18, 0.92);
  const hasamiCeramicMat = bag.trackMat(
    new Material3D({
      baseColor: 0xf7f3eb,
      roughness: 0.22,
      metallic: 0.02,
      ior: 1.48,
      specular: { factor: 0.48, color: 0xfffaf0 },
    }),
  );
  const clearWaveGlassMat = bag.trackMat(
    new Material3D({
      baseColor: 0xeaf6f9,
      roughness: 0.05,
      metallic: 0.04,
      ior: 1.50,
      alphaMode: 'blend',
      alpha: 0.24,
      specular: { factor: 0.94, color: 0xffffff },
      clearcoat: { factor: 0.88, roughness: 0.04 },
    }),
  );
  const brassMat = makeBrushedMetal(bag, KILN_POP_PALETTE.brushedBrass, 0.22, 0.94);
  const paperMat = makePaperFilter(bag);

  // --- ASSEMBLY A: Circular Flat-Bottom Kalita Wave (185 & 155) ---
  const waveGroup = new Container3D({ label: 'kalitaWaveGroup', parent: dripper });

  const bodyGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.36, y: 0 },
        { r: 0.66, y: 0 },
        { r: 0.66, y: 0.045 },
        { r: 0.44, y: 0.06 },
        { r: 0.48, y: 0.14 },
        { r: 0.6, y: 0.44 },
        { r: 0.76, y: 0.82 },
        { r: 0.82, y: 0.88 },
      ],
      radialSegments: 64,
      wallThickness: 0.03,
      floorThickness: 0.035,
    }),
  );
  const kalitaBodyMesh = new Mesh3D({
    label: 'kalitaBody',
    geometry: bodyGeo,
    material: satinSteelMat,
    castShadow: true,
    receiveShadow: true,
    parent: waveGroup,
  });

  // Interior vertical ceramic rib ridges (shown on Hasami `wave_185_ceramic` / `wave_155_ceramic`)
  const ceramicRibsGroup = new Container3D({
    label: 'kalitaHasamiCeramicRibs',
    visible: false,
    parent: waveGroup,
  });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const ribGeo = bag.trackGeo(
      createTubeAlongCurveGeometry({
        path: [
          { x: Math.cos(a) * 0.455, y: 0.15, z: Math.sin(a) * 0.455 },
          { x: Math.cos(a) * 0.735, y: 0.82, z: Math.sin(a) * 0.735 },
        ],
        radius: 0.013,
        radialSegments: 6,
      }),
    );
    new Mesh3D({
      label: `kalitaCeramicRib_${i}`,
      geometry: ribGeo,
      material: hasamiCeramicMat,
      parent: ceramicRibsGroup,
    });
  }

  const kalitaBrassRingGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.66, tube: 0.015, radialSegments: 10, tubularSegments: 52 }),
  );
  const kalitaCollarMesh = new Mesh3D({
    label: 'kalitaBrassCollar',
    geometry: kalitaBrassRingGeo,
    material: brassMat,
    position: { x: 0, y: 0.028, z: 0 },
    parent: waveGroup,
  });

  // Signature 20-flute sinusoidal wave paper filter seated cleanly inside dripper walls (zero metal bleed!)
  const waveFilterGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.09 },
        { r: 0.41, y: 0.09 },
        { r: 0.53, y: 0.42 },
        { r: 0.695, y: 0.84 },
        { r: 0.755, y: 0.97 },
      ],
      radialSegments: 100,
      wallThickness: 0.012,
      floorThickness: 0.015,
      modulateRadius: (theta, _v, y, baseR) => {
        if (y < 0.12) return baseR;
        const t = Math.min(1, (y - 0.12) / 0.85);
        return baseR + Math.sin(theta * 20) * (0.012 + 0.014 * t);
      },
    }),
  );
  const waveFilterMesh = new Mesh3D({
    label: 'kalitaWaveFilter',
    geometry: waveFilterGeo,
    material: paperMat,
    castShadow: false,
    receiveShadow: true,
    parent: waveGroup,
  });
  waveFilterMesh.renderOrder = 4;

  // Sleek tubular handle adapting PBR finish cleanly to steel/chrome/copper/ceramic/glass
  const handleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.76, y: 0.76, z: 0 },
          { x: 1.08, y: 0.74, z: 0 },
          { x: 1.12, y: 0.46, z: 0 },
          { x: 0.96, y: 0.2, z: 0 },
          { x: 0.56, y: 0.18, z: 0 },
        ],
        7,
      ),
      radius: 0.032,
      radialSegments: 12,
    }),
  );
  const kalitaHandleMesh = new Mesh3D({
    label: 'kalitaHandle',
    geometry: handleGeo,
    material: satinSteelMat,
    rotation: { x: 0, y: -0.5, z: 0 },
    castShadow: true,
    parent: waveGroup,
  });

  // --- ASSEMBLY B: Kalita 102 Sloped Trapezoid Wedge Ceramic Dripper (`kalita_102_trapezoid`) ---
  const trapezoidGroup = new Container3D({
    label: 'kalita102TrapezoidGroup',
    visible: false,
    parent: dripper,
  });
  // Base flange resting on server rim
  const trapBaseGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.22, y: 0 },
        { r: 0.65, y: 0 },
        { r: 0.65, y: 0.055 },
        { r: 0.50, y: 0.075 },
        { r: 0.22, y: 0.075 },
      ],
      radialSegments: 52,
    }),
  );
  new Mesh3D({
    label: 'kalita102BaseFlange',
    geometry: trapBaseGeo,
    material: hasamiCeramicMat,
    castShadow: true,
    receiveShadow: true,
    parent: trapezoidGroup,
  });
  // Sculpted sloped trapezoid wedge body: narrow linear trough along Z at bottom (`y = 0.07`, x wide / z pinched)
  // flaring steeply up into a wide stadium-oval top rim (`y = 0.96`) with interior ribs!
  const trapBodyGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.42, y: 0.07 },
        { r: 0.52, y: 0.26 },
        { r: 0.66, y: 0.58 },
        { r: 0.80, y: 0.90 },
        { r: 0.84, y: 0.96 },
      ],
      radialSegments: 72,
      wallThickness: 0.044,
      floorThickness: 0.04,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        const t = Math.max(0, Math.min(1, (y - 0.07) / 0.89));
        // Pinch Z (`sin²`) tightly at bottom -> unmistakable flat-bottomed linear wedge trapezoid!
        const zPinch = 0.26 + 0.62 * t;
        const xStretch = 1.12 - 0.04 * t;
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        const rx = baseR * xStretch;
        const rz = baseR * zPinch;
        const ellipR = (rx * rz) / Math.max(0.05, Math.hypot(rz * c, rx * s));
        const rib = isInner && t > 0.12 && t < 0.92 ? Math.pow(0.5 + 0.5 * Math.sin(theta * 24), 2) * 0.014 : 0;
        return Math.max(0.08, ellipR - rib);
      },
    }),
  );
  new Mesh3D({
    label: 'kalita102TrapezoidBody',
    geometry: trapBodyGeo,
    material: hasamiCeramicMat,
    castShadow: true,
    receiveShadow: true,
    parent: trapezoidGroup,
  });
  // Folded #102 white trapezoid wedge paper filter rising neatly above the ceramic lip!
  const trapPaperGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.38, y: 0.10 },
        { r: 0.50, y: 0.34 },
        { r: 0.66, y: 0.68 },
        { r: 0.82, y: 1.05 },
      ],
      radialSegments: 64,
      wallThickness: 0.012,
      floorThickness: 0.014,
      modulateRadius: (theta, _v, y, baseR) => {
        const t = Math.max(0, Math.min(1, (y - 0.10) / 0.95));
        const zPinch = 0.24 + 0.64 * t;
        const xStretch = 1.10 - 0.04 * t;
        const c = Math.cos(theta);
        const s = Math.sin(theta);
        const rx = baseR * xStretch;
        const rz = baseR * zPinch;
        return (rx * rz) / Math.max(0.05, Math.hypot(rz * c, rx * s));
      },
    }),
  );
  new Mesh3D({
    label: 'kalita102PaperCone',
    geometry: trapPaperGeo,
    material: paperMat,
    castShadow: false,
    receiveShadow: true,
    parent: trapezoidGroup,
  });
  // Sculpted ceramic ear handle on the right end of the 102 wedge
  const trapHandleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.86, y: 0.80, z: 0 },
          { x: 1.14, y: 0.74, z: 0 },
          { x: 1.16, y: 0.44, z: 0 },
          { x: 0.96, y: 0.20, z: 0 },
          { x: 0.58, y: 0.18, z: 0 },
        ],
        7,
      ),
      radius: 0.048,
      ovalScale: 0.55,
      radialSegments: 12,
    }),
  );
  new Mesh3D({
    label: 'kalita102CeramicHandle',
    geometry: trapHandleGeo,
    material: hasamiCeramicMat,
    castShadow: true,
    parent: trapezoidGroup,
  });

  // Live amber drip stream inside the glass range server!
  const kalitaDripGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: topY + 0.02, z: 0 },
        { x: 0, y: 0.14, z: 0 },
      ],
      radius: 0.013,
      radialSegments: 8,
    }),
  );
  const kalitaDripMesh = new Mesh3D({
    label: 'kalitaPercolationStream',
    geometry: kalitaDripGeo,
    material: makeAmberDrainStreamMat(bag),
    visible: false,
    parent: root,
  });
  kalitaDripMesh.renderOrder = 5;

  const slurry = createDeformableDiscGeometry({ radius: 0.62, rings: 12, radialSegments: 36 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMaterial(bag);
  const slurryMesh = new Mesh3D({
    label: 'kalitaSlurry',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 0.52, z: 0 },
    visible: false,
    parent: dripper,
  });

  let activeVariant: KalitaVariantId | null = null;
  const applyVariant = (variant: KalitaVariantId): void => {
    if (variant === activeVariant) return;
    activeVariant = variant;

    const isTrapezoid = variant === 'kalita_102_trapezoid';
    waveGroup.visible = !isTrapezoid;
    trapezoidGroup.visible = isTrapezoid;

    if (!isTrapezoid) {
      const is155 =
        variant === 'wave_155_steel' ||
        variant === 'tsubame_155_copper' ||
        variant === 'wave_155_ceramic';
      const radialScale = is155 ? 0.82 : 1.0;
      const heightScale = is155 ? 0.88 : 1.0;
      waveGroup.scale.set(radialScale, heightScale, radialScale);

      const isGlass = variant === 'wave_185_glass';
      const isCeramic = variant === 'wave_185_ceramic' || variant === 'wave_155_ceramic';
      const isCopper = variant === 'tsubame_185_copper' || variant === 'tsubame_155_copper';
      const isTsubameSteel = variant === 'tsubame_185_steel';

      const bodyMat = isGlass
        ? clearWaveGlassMat
        : isCeramic
          ? hasamiCeramicMat
          : isCopper
            ? tsubameCopperMat
            : isTsubameSteel
              ? tsubameChromeMat
              : satinSteelMat;

      kalitaBodyMesh.material = bodyMat;
      kalitaBodyMesh.castShadow = !isGlass;
      kalitaBodyMesh.receiveShadow = !isGlass;
      kalitaBodyMesh.renderOrder = isGlass ? 7 : 0;
      kalitaHandleMesh.material = isGlass ? satinSteelMat : bodyMat;
      kalitaCollarMesh.visible = !isCeramic && !isGlass;
      ceramicRibsGroup.visible = isCeramic;
    }
  };
  applyVariant('wave_185_steel');

  return {
    methodId: 'kalita',
    root,
    pourTargetLocal: { x: 0, y: topY + 0.56, z: 0 },
    pourEnvelope: { topRimY: topY + 1.02, rimOuterRadius: 0.84, rightExtentX: 1.04 },
    pourSpiralRadius: 0.14,
    steamOriginLocal: { x: 0, y: topY + 0.88, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.58, z: 0.42, rotY: 0.36 },
    update(p) {
      const variant: KalitaVariantId = p.kalitaVariant ?? 'wave_185_steel';
      applyVariant(variant);
      const is155 =
        variant === 'wave_155_steel' ||
        variant === 'tsubame_155_copper' ||
        variant === 'wave_155_ceramic';
      const isTrapezoid = variant === 'kalita_102_trapezoid';
      updateStandardSlurryAndLiquid(
        slurry,
        slurryMesh,
        slurryMat,
        is155 ? 0.42 : 0.48,
        0.22,
        is155 ? 0.66 : 0.82,
        0.38,
        liquidMesh,
        liquidMat,
        p,
      );
      if (slurryMesh.visible && isTrapezoid) {
        slurryMesh.scale.z *= 0.68;
      }
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const isDripping = hasBrew && (p.phase === 'pour' || p.phase === 'drawdown' || (p.phase === 'bloom' && p.progress01 > 0.15));
      kalitaDripMesh.visible = isDripping;
      if (isDripping && !p.reducedMotion) {
        const pulse = 0.85 + 0.22 * Math.sin(p.timeSec * 14);
        kalitaDripMesh.scale.set(pulse, 1, pulse);
      }
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// =============================================================================
// 3. CHEMEX — Continuous Hourglass Borosilicate Carafe + Walnut Collar + Rawhide
// =============================================================================
function buildChemex(): VesselRig {
  const bag = new VesselResourceBag();
  const root = new Container3D({ label: 'vessel_chemex' });

  const hourglassGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.68, y: 0 },
        { r: 0.78, y: 0.14 },
        { r: 0.8, y: 0.42 },
        { r: 0.64, y: 0.82 },
        { r: 0.42, y: 1.18 },
        { r: 0.4, y: 1.32 },
        { r: 0.56, y: 1.62 },
        { r: 0.78, y: 1.98 },
        { r: 0.92, y: 2.22 },
      ],
      radialSegments: 64,
      wallThickness: 0.036,
      floorThickness: 0.05,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        if (isInner || y < 1.25) return baseR;
        // Iconic Chemex vertical front pouring spout channel along -X
        const channel = Math.pow(Math.max(0, -Math.cos(theta)), 10) * 0.068 * ((y - 1.25) / 1.0);
        return baseR + channel;
      },
    }),
  );
  const glassMat = makeBorosilicateGlass(bag, 0xf0f9fb, 0.98);
  const chemexGlassMesh = new Mesh3D({
    label: 'chemexGlass',
    geometry: hourglassGeo,
    material: glassMat,
    castShadow: false,
    receiveShadow: false,
    parent: root,
  });
  chemexGlassMesh.renderOrder = 6;

  // Crisp subtle crystal rim ring around Chemex upper mouth & base edge for clean glass definition on `#F9F7F3`
  const chemexRimMat = bag.trackMat(
    new Material3D({
      baseColor: 0xcbe2e6,
      roughness: 0.08,
      metallic: 0.06,
      alphaMode: 'blend',
      alpha: 0.42,
      clearcoat: { factor: 0.95, roughness: 0.03 },
    }),
  );
  const chemexTopRim = new Mesh3D({
    label: 'chemexTopLipHighlight',
    geometry: bag.trackGeo(new TorusGeometry({ radius: 0.915, tube: 0.013, radialSegments: 10, tubularSegments: 56 })),
    material: chemexRimMat,
    position: { x: 0, y: 2.21, z: 0 },
    parent: root,
  });
  chemexTopRim.renderOrder = 7;

  // Sculpted hourglass satin walnut wood collar around the waist
  const collarGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.58, y: 0.96 },
        { r: 0.47, y: 1.18 },
        { r: 0.46, y: 1.32 },
        { r: 0.57, y: 1.54 },
      ],
      radialSegments: 48,
      wallThickness: 0.055,
      floorThickness: 0.02,
    }),
  );
  new Mesh3D({
    label: 'chemexWalnutCollar',
    geometry: collarGeo,
    material: makeWalnut(bag),
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  // Braided rawhide tie cord + turned wooden bead
  const tieGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.49, tube: 0.024, radialSegments: 12, tubularSegments: 48 }),
  );
  const leatherMat = makeMattePolymer(bag, 0xa87645, 0.82);
  new Mesh3D({
    label: 'chemexRawhideTie',
    geometry: tieGeo,
    material: leatherMat,
    position: { x: 0, y: 1.25, z: 0 },
    castShadow: true,
    parent: root,
  });

  const beadGeo = bag.trackGeo(new SphereGeometry({ radius: 0.06, widthSegments: 20, heightSegments: 14 }));
  new Mesh3D({
    label: 'chemexWoodBead',
    geometry: beadGeo,
    material: makeBrushedMetal(bag, KILN_POP_PALETTE.brushedBrass, 0.22, 0.92),
    position: { x: 0, y: 1.24, z: 0.53 },
    castShadow: true,
    parent: root,
  });

  // Crisp folded natural ivory Chemex bonded paper filter peeking above rim
  const filterGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.16, y: 1.24 },
        { r: 0.48, y: 1.66 },
        { r: 0.78, y: 2.08 },
        { r: 0.88, y: 2.34 },
      ],
      radialSegments: 52,
      wallThickness: 0.014,
      floorThickness: 0.014,
    }),
  );
  new Mesh3D({
    label: 'chemexFilter',
    geometry: filterGeo,
    material: makePaperFilter(bag),
    parent: root,
  });

  // Lower chamber rising amber brew (empty at 0.0g idle!)
  const liquidGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.64, y: 0 },
        { r: 0.74, y: 0.14 },
        { r: 0.75, y: 0.42 },
        { r: 0.62, y: 0.78 },
        { r: 0, y: 0.78 },
      ],
      radialSegments: 44,
    }),
  );
  const liquidMat = makeLiquidMaterial(bag, KILN_POP_PALETTE.brewAmber);
  const liquidMesh = new Mesh3D({
    label: 'chemexLiquid',
    geometry: liquidGeo,
    material: liquidMat,
    position: { x: 0, y: 0.055, z: 0 },
    scale: { x: 1, y: 0.02, z: 1 },
    visible: false,
    parent: root,
  });

  // Upper cone deformable coffee bed
  const slurry = createDeformableDiscGeometry({ radius: 0.62, rings: 12, radialSegments: 36 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMaterial(bag);
  const slurryMesh = new Mesh3D({
    label: 'chemexSlurry',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 1.82, z: 0 },
    visible: false,
    parent: root,
  });

  return {
    methodId: 'chemex',
    root,
    pourTargetLocal: { x: 0, y: 1.9, z: 0 },
    pourEnvelope: { topRimY: 2.35, rimOuterRadius: 0.92, rightExtentX: 0.92 },
    pourSpiralRadius: 0.25,
    steamOriginLocal: { x: 0, y: 2.26, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.72, z: 0.44, rotY: 0.38 },
    update(p) {
      updateStandardSlurryAndLiquid(slurry, slurryMesh, slurryMat, 1.8, 0.22, 0.8, 0.65, liquidMesh, liquidMat, p);
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// =============================================================================
// 4. HARIO SWITCH — Ribbed Glass Cone + Silicone Valve Base + Articulated Lever
// =============================================================================
function buildSwitch(): VesselRig {
  const bag = new VesselResourceBag();
  const root = new Container3D({ label: 'vessel_switch' });
  const { liquidMesh, liquidMat, topY } = addRangeServer(root, bag);

  const dripper = new Container3D({
    label: 'switchDripper',
    position: { x: 0, y: topY, z: 0 },
    parent: root,
  });

  // Charcoal matte silicone immersion base pedestal
  const baseGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.24, y: 0 },
        { r: 0.66, y: 0 },
        { r: 0.66, y: 0.08 },
        { r: 0.44, y: 0.1 },
        { r: 0.42, y: 0.28 },
        { r: 0.36, y: 0.3 },
      ],
      radialSegments: 48,
      wallThickness: 0.05,
      floorThickness: 0.04,
    }),
  );
  const siliconeMat = makeMattePolymer(bag, 0x2a2d32, 0.86);
  new Mesh3D({
    label: 'switchSiliconeBase',
    geometry: baseGeo,
    material: siliconeMat,
    castShadow: true,
    receiveShadow: true,
    parent: dripper,
  });

  // Clear ribbed borosilicate V60 immersion cone seated in charcoal silicone collar
  const glassConeGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.34, y: 0.2 },
        { r: 0.56, y: 0.55 },
        { r: 0.78, y: 0.92 },
        { r: 0.92, y: 1.16 },
      ],
      radialSegments: 64,
      wallThickness: 0.044,
      floorThickness: 0.04,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        if (y < 0.28 || y > 1.12) return baseR;
        const rib = Math.pow(0.5 + 0.5 * Math.sin(theta * 12 + y * 5.2), 2);
        return isInner ? Math.max(0.18, baseR - rib * 0.028) : baseR + rib * 0.011;
      },
    }),
  );
  const switchGlassMesh = new Mesh3D({
    label: 'switchGlassCone',
    geometry: glassConeGeo,
    material: makeBorosilicateGlass(bag, 0xeef8fa, 0.92),
    castShadow: false,
    receiveShadow: false,
    parent: dripper,
  });
  switchGlassMesh.renderOrder = 6;

  // Botanical Sea-Jade rim accent on Switch glass lip for crisp contrast against `#F9F7F3`
  const switchRimGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.9, tube: 0.014, radialSegments: 10, tubularSegments: 56 }),
  );
  new Mesh3D({
    label: 'switchRimAccent',
    geometry: switchRimGeo,
    material: makeGlazedCeramic(bag, KILN_POP_PALETTE.verdigris),
    position: { x: 0, y: 1.155, z: 0 },
    parent: dripper,
  });

  // Polished steel ball-bearing valve inside throat
  const ballGeo = bag.trackGeo(new SphereGeometry({ radius: 0.12, widthSegments: 24, heightSegments: 16 }));
  const ballMesh = new Mesh3D({
    label: 'switchSteelBall',
    geometry: ballGeo,
    material: makeBrushedMetal(bag, 0xe8edf2, 0.08, 0.98),
    position: { x: 0, y: 0.26, z: 0 },
    parent: dripper,
  });

  // Articulated Coral-Tangerine Switch valve lever (unmistakable OPEN/CLOSED focal highlight!)
  const leverPivot = new Container3D({
    label: 'switchLeverPivot',
    position: { x: 0.42, y: 0.16, z: 0 },
    parent: dripper,
  });
  const leverGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: 0, z: 0 },
        { x: 0.22, y: 0.02, z: 0 },
        { x: 0.44, y: 0.04, z: 0 },
      ],
      radius: (t) => 0.036 + t * 0.026,
      ovalScale: 0.45,
      radialSegments: 12,
    }),
  );
  const leverMat = makeGlazedCeramic(bag, KILN_POP_PALETTE.coralTangerine);
  new Mesh3D({
    label: 'switchLeverBlade',
    geometry: leverGeo,
    material: leverMat,
    castShadow: true,
    parent: leverPivot,
  });

  // Paper filter + immersion slurry bed
  const filterGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.3, y: 0.26 },
        { r: 0.54, y: 0.62 },
        { r: 0.78, y: 0.98 },
        { r: 0.88, y: 1.2 },
      ],
      radialSegments: 48,
      wallThickness: 0.012,
      floorThickness: 0.012,
    }),
  );
  new Mesh3D({
    label: 'switchFilter',
    geometry: filterGeo,
    material: makePaperFilter(bag),
    parent: dripper,
  });

  // Upper cone immersion coffee volume strictly inside the paper filter taper (`BT-164`, zero outer-bevel peek!)
  const upperImmersionGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.23, y: 0 },
        { r: 0.43, y: 0.38 },
        { r: 0.61, y: 0.74 },
        { r: 0, y: 0.74 },
      ],
      radialSegments: 40,
    }),
  );
  const upperImmersionMat = makeLiquidMaterial(bag, 0x3b1707);
  const upperImmersionMesh = new Mesh3D({
    label: 'switchUpperImmersionSlurry',
    geometry: upperImmersionGeo,
    material: upperImmersionMat,
    position: { x: 0, y: 0.27, z: 0 },
    scale: { x: 1, y: 0.05, z: 1 },
    visible: false,
    parent: dripper,
  });
  upperImmersionMesh.renderOrder = 4;

  // Vivid dark-amber drain stream dropping straight from the opened Switch valve into the glass carafe!
  const switchDrainGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: topY + 0.04, z: 0 },
        { x: 0, y: 0.12, z: 0 },
      ],
      radius: 0.022,
      radialSegments: 10,
    }),
  );
  const switchDrainMesh = new Mesh3D({
    label: 'switchValveDrainStream',
    geometry: switchDrainGeo,
    material: makeAmberDrainStreamMat(bag),
    visible: false,
    parent: root,
  });
  switchDrainMesh.renderOrder = 5;

  const slurry = createDeformableDiscGeometry({ radius: 0.66, rings: 12, radialSegments: 36 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMaterial(bag);
  const slurryMesh = new Mesh3D({
    label: 'switchSlurry',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 0.72, z: 0 },
    visible: false,
    parent: dripper,
  });

  return {
    methodId: 'switch',
    root,
    pourTargetLocal: { x: 0, y: topY + 0.82, z: 0 },
    pourEnvelope: { topRimY: topY + 1.21, rimOuterRadius: 0.92, rightExtentX: 0.96 },
    pourSpiralRadius: 0.25,
    steamOriginLocal: { x: 0, y: topY + 1.1, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.66, z: 0.42, rotY: 0.36 },
    update(p) {
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      // True physical Switch valve mechanics (`BT-164`):
      // - CLOSED (`!isValveOpen`): Paddle UP (`+0.44 rad`), steel ball seated DOWN, upper cone FILLS
      //   visibly (`0.24 -> 0.88`), lower glass carafe stays STRICTLY 0% EMPTY, ZERO drain stream!
      // - OPEN (`isValveOpen`): Paddle snaps DOWN (`-0.42 rad`), ball lifts UP, rich amber drain
      //   stream pours into carafe, upper cone DRAINS DOWN (`0.88 -> 0.08`) while carafe RISES (`0 -> 1`)!
      const isValveOpen = resolveImmersionValveOpen(p);
      const targetAngle = isValveOpen ? -0.42 : 0.44;
      const leverK = p.reducedMotion ? 1 : 0.22;
      leverPivot.rotation.z += (targetAngle - leverPivot.rotation.z) * leverK;
      ballMesh.position.y = isValveOpen ? 0.34 : 0.235;

      const drain01 = !isValveOpen
        ? 0
        : p.phase === 'complete' || p.phase === 'cupping'
          ? 1
          : typeof p.stepProgress01 === 'number'
            ? Math.max(0.06, Math.min(1, p.stepProgress01))
            : Math.max(0.14, Math.min(1, (p.progress01 - 0.5) / 0.5));

      const upperFill = hasBrew
        ? isValveOpen
          ? Math.max(0.08, 0.88 * (1 - drain01))
          : Math.max(0.28, Math.min(0.90, p.waterLevel01 * 0.92 + p.bloom01 * 0.12))
        : 0;

      upperImmersionMesh.visible = hasBrew && upperFill > 0.11;
      if (upperImmersionMesh.visible) {
        upperImmersionMesh.scale.set(0.76 + upperFill * 0.24, upperFill, 0.76 + upperFill * 0.24);
      }

      const isDraining = hasBrew && isValveOpen && drain01 < 0.96;
      switchDrainMesh.visible = isDraining;
      if (isDraining && !p.reducedMotion) {
        const pulse = 0.88 + 0.18 * Math.sin(p.timeSec * 16);
        switchDrainMesh.scale.set(pulse, 1, pulse);
      }

      // Lower glass carafe stays STRICTLY 0% EMPTY while valve is closed; fills synchronously on open!
      const showCarafe = hasBrew && isValveOpen && drain01 > 0.02;
      liquidMesh.visible = showCarafe;
      if (showCarafe) {
        const visualH = Math.min(1, 0.12 + Math.pow(drain01, 0.78) * 0.88);
        liquidMesh.scale.set(1, visualH, 1);
        liquidMat.baseColor = computeLiquidColor(p.progress01);
        if (liquidMat.emissive) {
          liquidMat.emissive.strength = 0.22 * (1 - Math.min(1, p.progress01) * 0.5);
        }
      }

      // Top slurry surface rides cleanly atop the upper cone liquid (`0.27 + upperFill * 0.74`)!
      slurryMesh.visible = hasBrew;
      if (hasBrew) {
        const surfY = 0.34 + upperFill * 0.68;
        const surfR = 0.52 + upperFill * 0.50;
        slurryMesh.position.y = surfY;
        slurryMesh.scale.set(surfR, 1, surfR);
        slurryMat.baseColor = computeCoffeeBedColor(p.roastLevel, Math.min(1, 0.35 + p.progress01 * 0.65));
        slurryMat.roughness = 0.26;
        updateDeformableSlurryDisc(slurry, {
          timeSec: p.timeSec,
          bloom01: !isValveOpen ? Math.max(0.4, p.bloom01) : 0.12,
          pourFlow01: p.pourFlow01,
          pourX: p.pourLocalX,
          pourZ: p.pourLocalZ,
          reducedMotion: p.reducedMotion,
        });
      }
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// =============================================================================
// 5. CLEVER DRIPPER — Translucent Smoke Tritan Cone + Hinged Lid + Stoneware Mug
// =============================================================================
function buildClever(): VesselRig {
  const bag = new VesselResourceBag();
  const root = new Container3D({ label: 'vessel_clever' });
  const { liquidMesh, liquidMat, topY } = addStonewareMug(root, bag, KILN_POP_PALETTE.verdigris);

  const dripper = new Container3D({
    label: 'cleverDripper',
    position: { x: 0, y: topY - 0.02, z: 0 },
    parent: root,
  });

  // Warm smoky-amber satin translucent Eastman Tritan cone, handle & lid (`S8-3D-14-VESSEL-MATTE-PARITY`)
  const tritanMat = bag.trackMat(
    new Material3D({
      baseColor: 0xd9a874,
      roughness: 0.20,
      metallic: 0.02,
      ior: 1.49,
      alphaMode: 'blend',
      alpha: 0.50,
      specular: { factor: 0.55, color: 0xfff5e4 },
    }),
  );
  const tritanHandleMat = bag.trackMat(
    new Material3D({
      baseColor: 0xc68e56,
      roughness: 0.24,
      metallic: 0.02,
      ior: 1.49,
      alphaMode: 'blend',
      alpha: 0.64,
      specular: { factor: 0.50, color: 0xfff2dc },
    }),
  );
  const valveBaseMat = makeMattePolymer(bag, KILN_POP_PALETTE.baristaObsidian, 0.76);
  const jadeTrimMat = makeGlazedCeramic(bag, KILN_POP_PALETTE.verdigris);
  const brassTrimMat = makeBrushedMetal(bag, KILN_POP_PALETTE.brushedBrass, 0.22, 0.92);

  // Distinct Clever mechanical shut-off valve skirt seated squarely on the stoneware mug rim
  const valveSkirtGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.34, y: 0 },
        { r: 0.62, y: 0 },
        { r: 0.63, y: 0.095 },
        { r: 0.45, y: 0.135 },
        { r: 0.38, y: 0.135 },
        { r: 0.34, y: 0.03 },
      ],
      radialSegments: 52,
    }),
  );
  new Mesh3D({
    label: 'cleverValveBase',
    geometry: valveSkirtGeo,
    material: valveBaseMat,
    castShadow: true,
    receiveShadow: true,
    parent: dripper,
  });

  // Sculpted warm smoky-amber Tritan cone w/ 18 crisp vertical interior dripper ribs
  const bodyGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.41, y: 0.11 },
        { r: 0.44, y: 0.16 },
        { r: 0.55, y: 0.48 },
        { r: 0.72, y: 0.9 },
        { r: 0.84, y: 1.14 },
      ],
      radialSegments: 64,
      wallThickness: 0.046,
      floorThickness: 0.045,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        if (y < 0.19 || y > 1.09) return baseR;
        const rib = Math.pow(0.5 + 0.5 * Math.sin(theta * 18), 2.2);
        return isInner ? Math.max(0.2, baseR - rib * 0.024) : baseR + rib * 0.009;
      },
    }),
  );
  const cleverBodyMesh = new Mesh3D({
    label: 'cleverBody',
    geometry: bodyGeo,
    material: tritanMat,
    castShadow: false,
    receiveShadow: false,
    parent: dripper,
  });
  cleverBodyMesh.renderOrder = 6;

  // Crisp Sea-Jade valve collar ring & antique-brass rim accent framing the smoky-amber cone
  const cleverCollarGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.62, tube: 0.018, radialSegments: 10, tubularSegments: 52 }),
  );
  const cleverRimGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.825, tube: 0.014, radialSegments: 10, tubularSegments: 56 }),
  );
  new Mesh3D({
    label: 'cleverValveCollar',
    geometry: cleverCollarGeo,
    material: jadeTrimMat,
    position: { x: 0, y: 0.095, z: 0 },
    parent: dripper,
  });
  new Mesh3D({
    label: 'cleverRimAccent',
    geometry: cleverRimGeo,
    material: brassTrimMat,
    position: { x: 0, y: 1.138, z: 0 },
    parent: dripper,
  });

  const handleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.78, y: 0.98, z: 0 },
          { x: 1.12, y: 0.92, z: 0 },
          { x: 1.14, y: 0.56, z: 0 },
          { x: 0.94, y: 0.24, z: 0 },
          { x: 0.56, y: 0.18, z: 0 },
        ],
        7,
      ),
      radius: 0.05,
      ovalScale: 0.58,
      radialSegments: 14,
    }),
  );
  const cleverHandleMesh = new Mesh3D({
    label: 'cleverHandle',
    geometry: handleGeo,
    material: tritanHandleMat,
    rotation: { x: 0, y: -0.5, z: 0 },
    castShadow: false,
    receiveShadow: false,
    parent: dripper,
  });
  cleverHandleMesh.renderOrder = 6;

  // Matching smoky-amber immersion lid resting cleanly tilted ajar at idle/pour & closed on steep!
  const lidPivot = new Container3D({
    label: 'cleverLidPivot',
    position: { x: -0.82, y: 1.15, z: 0 },
    rotation: { x: 0, y: 0, z: 0.44 },
    parent: dripper,
  });
  const lidGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.06 },
        { r: 0.14, y: 0.08 },
        { r: 0.12, y: 0.04 },
        { r: 0.84, y: 0.02 },
        { r: 0.85, y: -0.02 },
        { r: 0, y: -0.01 },
      ],
      radialSegments: 44,
    }),
  );
  const lidKnobRingGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.135, tube: 0.012, radialSegments: 8, tubularSegments: 28 }),
  );
  const cleverLidMesh = new Mesh3D({
    label: 'cleverLid',
    geometry: lidGeo,
    material: tritanHandleMat,
    position: { x: 0.82, y: 0, z: 0 },
    castShadow: false,
    receiveShadow: false,
    parent: lidPivot,
  });
  cleverLidMesh.renderOrder = 6;
  new Mesh3D({
    label: 'cleverLidBrassAccent',
    geometry: lidKnobRingGeo,
    material: brassTrimMat,
    position: { x: 0.82, y: 0.065, z: 0 },
    parent: lidPivot,
  });

  // Translucent smoky-Tritan upper immersion liquid + mug drain stream (`BT-164`)!
  const cleverImmersionGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.38, y: 0 },
        { r: 0.56, y: 0.42 },
        { r: 0.72, y: 0.76 },
        { r: 0, y: 0.76 },
      ],
      radialSegments: 40,
    }),
  );
  const cleverImmersionMesh = new Mesh3D({
    label: 'cleverUpperImmersionLiquid',
    geometry: cleverImmersionGeo,
    material: makeLiquidMaterial(bag, 0x3b1707),
    position: { x: 0, y: 0.16, z: 0 },
    scale: { x: 1, y: 0.05, z: 1 },
    visible: false,
    parent: dripper,
  });
  cleverImmersionMesh.renderOrder = 4;

  const cleverDrainGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: topY + 0.02, z: 0 },
        { x: 0, y: 0.14, z: 0 },
      ],
      radius: 0.020,
      radialSegments: 8,
    }),
  );
  const cleverDrainMesh = new Mesh3D({
    label: 'cleverValveDrainStream',
    geometry: cleverDrainGeo,
    material: makeAmberDrainStreamMat(bag),
    visible: false,
    parent: root,
  });
  cleverDrainMesh.renderOrder = 5;

  const slurry = createDeformableDiscGeometry({ radius: 0.65, rings: 12, radialSegments: 36 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMaterial(bag);
  const slurryMesh = new Mesh3D({
    label: 'cleverSlurry',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 0.72, z: 0 },
    visible: false,
    parent: dripper,
  });

  return {
    methodId: 'clever',
    root,
    pourTargetLocal: { x: 0, y: topY + 0.78, z: 0 },
    pourEnvelope: { topRimY: topY + 1.26, rimOuterRadius: 0.85, rightExtentX: 1.02 },
    pourSpiralRadius: 0.22,
    steamOriginLocal: { x: 0, y: topY + 1.16, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.6, z: 0.42, rotY: 0.36 },
    update(p) {
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const isValveOpen = resolveImmersionValveOpen(p);
      // Clever Dripper physically lifts/steeps off-valve while closed -> sets cleanly down onto mug rim to open bottom shutoff valve (`BT-164`)!
      const targetDripperY = isValveOpen ? topY - 0.03 : topY + 0.09;
      dripper.position.y += (targetDripperY - dripper.position.y) * (p.reducedMotion ? 1 : 0.16);

      const lidAjar = p.phase === 'idle' || p.phase === 'prep';
      const lidWideOpen = (p.phase === 'pour' || p.phase === 'bloom') && p.pourFlow01 > 0.04;
      const targetAngle = lidWideOpen ? 1.12 : lidAjar ? 0.44 : 0.02;
      lidPivot.rotation.z += (targetAngle - lidPivot.rotation.z) * (p.reducedMotion ? 1 : 0.14);

      const drain01 = !isValveOpen
        ? 0
        : p.phase === 'complete' || p.phase === 'cupping'
          ? 1
          : typeof p.stepProgress01 === 'number'
            ? Math.max(0.06, Math.min(1, p.stepProgress01))
            : Math.max(0.14, Math.min(1, (p.progress01 - 0.5) / 0.5));

      const upperFill = hasBrew
        ? isValveOpen
          ? Math.max(0.08, 0.86 * (1 - drain01))
          : Math.max(0.28, Math.min(0.88, p.waterLevel01 * 0.9 + p.bloom01 * 0.12))
        : 0;

      cleverImmersionMesh.visible = hasBrew && upperFill > 0.11;
      if (cleverImmersionMesh.visible) {
        cleverImmersionMesh.scale.set(0.80 + upperFill * 0.20, upperFill, 0.80 + upperFill * 0.20);
      }

      const isDraining = hasBrew && isValveOpen && drain01 < 0.96;
      cleverDrainMesh.visible = isDraining;
      if (isDraining && !p.reducedMotion) {
        const pulse = 0.88 + 0.18 * Math.sin(p.timeSec * 15);
        cleverDrainMesh.scale.set(pulse, 1, pulse);
      }

      const showMugLiquid = hasBrew && isValveOpen && drain01 > 0.02;
      liquidMesh.visible = showMugLiquid;
      if (showMugLiquid) {
        liquidMesh.scale.set(1, Math.min(1, 0.14 + Math.pow(drain01, 0.8) * 0.86), 1);
        liquidMat.baseColor = computeLiquidColor(p.progress01);
      }

      slurryMesh.visible = hasBrew;
      if (hasBrew) {
        const surfY = 0.26 + upperFill * 0.70;
        const surfR = 0.62 + upperFill * 0.36;
        slurryMesh.position.y = surfY;
        slurryMesh.scale.set(surfR, 1, surfR);
        slurryMat.baseColor = computeCoffeeBedColor(p.roastLevel, Math.min(1, 0.35 + p.progress01 * 0.65));
        updateDeformableSlurryDisc(slurry, {
          timeSec: p.timeSec,
          bloom01: !isValveOpen ? Math.max(0.35, p.bloom01) : 0.1,
          pourFlow01: p.pourFlow01,
          pourX: p.pourLocalX,
          pourZ: p.pourLocalZ,
          reducedMotion: p.reducedMotion,
        });
      }
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// =============================================================================
// 6. SIPHON / VACUUM POT — Twin Borosilicate Globes + Brass Stand + Glow Burner
// =============================================================================
function buildSiphon(): VesselRig {
  const bag = new VesselResourceBag();
  const root = new Container3D({ label: 'vessel_siphon' });

  // BT-073: Clearly visible lab-grade cool-smoky borosilicate glass chambers + antique-brass
  // silhouette rings so the iconic twin-globe hourglass pops unmistakably against `#F9F7F3`!
  const glassMat = bag.trackMat(
    new Material3D({
      baseColor: 0x8fb5b0,
      roughness: 0.04,
      metallic: 0.08,
      ior: 1.52,
      alphaMode: 'blend',
      alpha: 0.44,
      specular: { factor: 1.0, color: 0xffffff },
      clearcoat: { factor: 1.0, roughness: 0.02 },
    }),
  );
  const tubeGlassMat = bag.trackMat(
    new Material3D({
      baseColor: 0x6f9691,
      roughness: 0.06,
      metallic: 0.08,
      ior: 1.52,
      alphaMode: 'blend',
      alpha: 0.62,
      specular: { factor: 1.0, color: 0xffffff },
      clearcoat: { factor: 0.96, roughness: 0.03 },
    }),
  );
  const brassMat = makeBrushedMetal(bag, KILN_POP_PALETTE.brushedBrass, 0.24, 0.92);
  const gasketMat = makeMattePolymer(bag, 0x26292e, 0.84);

  // Brass stand base + vertical support spine + collar clamp
  const standBaseGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.64, y: 0 },
        { r: 0.68, y: 0.04 },
        { r: 0.62, y: 0.09 },
        { r: 0.36, y: 0.11 },
        { r: 0, y: 0.11 },
      ],
      radialSegments: 48,
    }),
  );
  new Mesh3D({
    label: 'siphonStandBase',
    geometry: standBaseGeo,
    material: brassMat,
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  const standArmGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.58, y: 0.06, z: 0 },
          { x: 0.78, y: 0.48, z: 0 },
          { x: 0.76, y: 1.05, z: 0 },
          { x: 0.34, y: 1.24, z: 0 },
        ],
        8,
      ),
      radius: 0.036,
      radialSegments: 14,
    }),
  );
  new Mesh3D({
    label: 'siphonStandSpine',
    geometry: standArmGeo,
    material: brassMat,
    castShadow: true,
    parent: root,
  });

  // Glowing Vermilion/Amber halogen heat burner disc
  const burnerGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.11 },
        { r: 0.28, y: 0.11 },
        { r: 0.26, y: 0.22 },
        { r: 0, y: 0.22 },
      ],
      radialSegments: 32,
    }),
  );
  const burnerMat = bag.trackMat(
    new Material3D({
      baseColor: KILN_POP_PALETTE.vermilion,
      roughness: 0.35,
      emissive: { color: 0xff6224, strength: 1.8 },
    }),
  );
  new Mesh3D({
    label: 'siphonBurner',
    geometry: burnerGeo,
    material: burnerMat,
    parent: root,
  });

  // Lower spherical borosilicate bulb
  const lowerBulbGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.34 },
        { r: 0.36, y: 0.38 },
        { r: 0.56, y: 0.58 },
        { r: 0.58, y: 0.82 },
        { r: 0.42, y: 1.06 },
        { r: 0.22, y: 1.2 },
        { r: 0.25, y: 1.28 },
      ],
      radialSegments: 48,
      wallThickness: 0.028,
      floorThickness: 0.032,
    }),
  );
  const lowerBulbMesh = new Mesh3D({
    label: 'siphonLowerBulb',
    geometry: lowerBulbGeo,
    material: glassMat,
    castShadow: false,
    receiveShadow: false,
    parent: root,
  });
  lowerBulbMesh.renderOrder = 6;

  // Brushed-brass equatorial band framing the lower spherical bulb cleanly against `#F9F7F3`
  const lowerBandGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.582, tube: 0.013, radialSegments: 10, tubularSegments: 48 }),
  );
  new Mesh3D({
    label: 'siphonLowerBrassBand',
    geometry: lowerBandGeo,
    material: brassMat,
    position: { x: 0, y: 0.78, z: 0 },
    parent: root,
  });

  // Silicone seal gasket + brushed-brass stand clamp + narrow vacuum siphon draw tube
  const gasketGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.16, y: 1.2 },
        { r: 0.28, y: 1.2 },
        { r: 0.29, y: 1.38 },
        { r: 0.16, y: 1.38 },
      ],
      radialSegments: 36,
    }),
  );
  new Mesh3D({
    label: 'siphonGasket',
    geometry: gasketGeo,
    material: gasketMat,
    parent: root,
  });

  const neckClampGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.298, tube: 0.018, radialSegments: 10, tubularSegments: 36 }),
  );
  new Mesh3D({
    label: 'siphonBrassNeckClamp',
    geometry: neckClampGeo,
    material: brassMat,
    position: { x: 0, y: 1.24, z: 0 },
    parent: root,
  });

  const stemGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: 0.42, z: 0 },
        { x: 0, y: 1.44, z: 0 },
      ],
      radius: 0.044,
      radialSegments: 16,
      capped: false,
    }),
  );
  const siphonTubeMesh = new Mesh3D({
    label: 'siphonTube',
    geometry: stemGeo,
    material: tubeGlassMat,
    castShadow: false,
    receiveShadow: false,
    parent: root,
  });
  siphonTubeMesh.renderOrder = 6;

  // Upper tulip borosilicate hopper chamber + brass pouring rim & graduated hairline marks
  const upperGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.12, y: 1.36 },
        { r: 0.22, y: 1.44 },
        { r: 0.5, y: 1.66 },
        { r: 0.54, y: 2.02 },
        { r: 0.58, y: 2.26 },
      ],
      radialSegments: 48,
      wallThickness: 0.028,
      floorThickness: 0.03,
    }),
  );
  const siphonUpperMesh = new Mesh3D({
    label: 'siphonUpperChamber',
    geometry: upperGeo,
    material: glassMat,
    castShadow: false,
    receiveShadow: false,
    parent: root,
  });
  siphonUpperMesh.renderOrder = 6;

  const upperRimGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.575, tube: 0.015, radialSegments: 10, tubularSegments: 48 }),
  );
  const gradMark1Geo = bag.trackGeo(
    new TorusGeometry({ radius: 0.522, tube: 0.008, radialSegments: 8, tubularSegments: 44 }),
  );
  const gradMark2Geo = bag.trackGeo(
    new TorusGeometry({ radius: 0.546, tube: 0.008, radialSegments: 8, tubularSegments: 44 }),
  );
  new Mesh3D({
    label: 'siphonUpperRimRing',
    geometry: upperRimGeo,
    material: brassMat,
    position: { x: 0, y: 2.255, z: 0 },
    parent: root,
  });
  new Mesh3D({
    label: 'siphonGradRing1',
    geometry: gradMark1Geo,
    material: brassMat,
    position: { x: 0, y: 1.78, z: 0 },
    parent: root,
  });
  new Mesh3D({
    label: 'siphonGradRing2',
    geometry: gradMark2Geo,
    material: brassMat,
    position: { x: 0, y: 2.02, z: 0 },
    parent: root,
  });

  // Lower liquid (rises into upper chamber during steep, returns dark on drawdown!)
  const lowerLiqGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.34, y: 0.04 },
        { r: 0.52, y: 0.24 },
        { r: 0.52, y: 0.46 },
        { r: 0, y: 0.46 },
      ],
      radialSegments: 36,
    }),
  );
  const lowerLiqMat = makeLiquidMaterial(bag, KILN_POP_PALETTE.brewAmber);
  const lowerLiqMesh = new Mesh3D({
    label: 'siphonLowerLiquid',
    geometry: lowerLiqGeo,
    material: lowerLiqMat,
    position: { x: 0, y: 0.37, z: 0 },
    scale: { x: 1, y: 0.02, z: 1 },
    visible: false,
    parent: root,
  });

  // Botanical Sea-Jade accent collar ring on the siphon gasket
  const siphonJadeRingGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.295, tube: 0.016, radialSegments: 10, tubularSegments: 36 }),
  );
  new Mesh3D({
    label: 'siphonJadeCollar',
    geometry: siphonJadeRingGeo,
    material: makeGlazedCeramic(bag, KILN_POP_PALETTE.verdigris),
    position: { x: 0, y: 1.29, z: 0 },
    parent: root,
  });

  // Upper tulip chamber vacuum-lifted coffee volume + central glass tube transfer stream (`BT-164`)!
  const upperLiqGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.20, y: 0.04 },
        { r: 0.46, y: 0.24 },
        { r: 0.50, y: 0.58 },
        { r: 0, y: 0.58 },
      ],
      radialSegments: 36,
    }),
  );
  const upperLiqMat = makeLiquidMaterial(bag, 0x3c1808);
  const upperLiqMesh = new Mesh3D({
    label: 'siphonUpperBrewVolume',
    geometry: upperLiqGeo,
    material: upperLiqMat,
    position: { x: 0, y: 1.44, z: 0 },
    scale: { x: 1, y: 0.04, z: 1 },
    visible: false,
    parent: root,
  });
  upperLiqMesh.renderOrder = 4;

  const tubeFluidGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: 0.44, z: 0 },
        { x: 0, y: 1.46, z: 0 },
      ],
      radius: 0.026,
      radialSegments: 12,
    }),
  );
  const tubeFluidMat = makeAmberDrainStreamMat(bag);
  const tubeFluidMesh = new Mesh3D({
    label: 'siphonVacuumTubeFluid',
    geometry: tubeFluidGeo,
    material: tubeFluidMat,
    visible: false,
    parent: root,
  });
  tubeFluidMesh.renderOrder = 5;

  // Domed spent coffee grounds left neatly inside upper globe after vacuum drawdown!
  const domeGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.34, y: 0 },
        { r: 0.30, y: 0.09 },
        { r: 0.16, y: 0.15 },
        { r: 0, y: 0.17 },
      ],
      radialSegments: 28,
    }),
  );
  const domeMesh = new Mesh3D({
    label: 'siphonSpentGroundsDome',
    geometry: domeGeo,
    material: makeSlurryMaterial(bag),
    position: { x: 0, y: 1.46, z: 0 },
    visible: false,
    parent: root,
  });

  const slurry = createDeformableDiscGeometry({ radius: 0.48, rings: 12, radialSegments: 36 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMaterial(bag);
  const slurryMesh = new Mesh3D({
    label: 'siphonUpperSlurry',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 1.72, z: 0 },
    visible: false,
    parent: root,
  });

  return {
    methodId: 'siphon',
    root,
    pourTargetLocal: { x: 0, y: 1.9, z: 0 },
    pourEnvelope: { topRimY: 2.27, rimOuterRadius: 0.58, rightExtentX: 0.84 },
    pourSpiralRadius: 0.16,
    steamOriginLocal: { x: 0, y: 2.24, z: 0 },
    usesGooseneckPour: false,
    beanjaminAnchor: { x: -1.46, z: 0.44, rotY: 0.34 },
    update(p) {
      // True Vacuum Siphon physics (`BT-164`):
      // - Heating / Vacuum Rise (`bloom` / `pour` / `steep`): halogen burner glows bright amber,
      //   lower bulb VISIBLY EMPTIES (`0.94 -> 0.12`) as water vacuums UP into upper tulip globe (`0.12 -> 0.92`)!
      // - Drawdown / Complete: burner dims, upper globe DRAWS BACK DOWN (`0.92 -> 0.08`) leaving a neat
      //   domed grounds bed while lower spherical bulb fills with rich ruby-mahogany coffee (`0.12 -> 1.0`)!
      const isHeating =
        p.phase === 'prep' ||
        p.phase === 'bloom' ||
        p.phase === 'pour' ||
        p.phase === 'steep' ||
        p.activeStepKind === 'steep_closed';
      const isDrawdown = p.phase === 'drawdown' || p.activeStepKind === 'drawdown';
      const isDone = p.phase === 'complete' || p.phase === 'cupping';

      if (burnerMat.emissive) {
        burnerMat.emissive.strength = isHeating
          ? 2.4 + (p.reducedMotion ? 0 : 0.45 * Math.sin(p.timeSec * 6))
          : 0.16;
      }

      const hasWater = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const transferT = isDone
        ? 1
        : isDrawdown
          ? Math.max(0.08, Math.min(1, p.stepProgress01 ?? Math.max(0, (p.progress01 - 0.55) / 0.45)))
          : Math.max(0.15, Math.min(1, p.stepProgress01 ?? p.progress01 * 1.45));

      const lowerLevel = !hasWater
        ? 0
        : isHeating
          ? Math.max(0.12, 0.94 - transferT * 0.82)
          : Math.min(1.0, 0.14 + transferT * 0.86);
      const upperLevel = !hasWater
        ? 0
        : isHeating
          ? Math.min(0.94, 0.14 + transferT * 0.80)
          : Math.max(0.04, 0.92 * (1 - transferT));

      lowerLiqMesh.visible = hasWater && lowerLevel > 0.05;
      if (lowerLiqMesh.visible) {
        lowerLiqMesh.scale.set(1, lowerLevel, 1);
        lowerLiqMat.baseColor = isHeating ? 0xcce0e8 : computeLiquidColor(p.progress01);
        if (lowerLiqMat.emissive) {
          lowerLiqMat.emissive.strength = isHeating ? 0.05 : 0.30 * (1 - Math.min(1, p.progress01) * 0.45);
        }
      }

      upperLiqMesh.visible = hasWater && upperLevel > 0.09;
      if (upperLiqMesh.visible) {
        upperLiqMesh.scale.set(0.84 + upperLevel * 0.16, upperLevel, 0.84 + upperLevel * 0.16);
        upperLiqMat.baseColor = computeLiquidColor(Math.min(1, 0.28 + p.progress01 * 0.72));
      }

      tubeFluidMesh.visible = hasWater && !isDone;
      if (tubeFluidMesh.visible) {
        tubeFluidMat.baseColor = isHeating ? 0x9ec6d8 : 0x6b2809;
      }

      domeMesh.visible = hasWater && (isDone || (isDrawdown && transferT > 0.65));

      slurryMesh.visible = hasWater && upperLevel > 0.12;
      if (slurryMesh.visible) {
        slurryMesh.position.y = 1.48 + upperLevel * 0.56;
        slurryMesh.scale.set(0.82 + upperLevel * 0.16, 1, 0.82 + upperLevel * 0.16);
        slurryMat.baseColor = computeCoffeeBedColor(p.roastLevel, 0.45 + p.progress01 * 0.55);
        updateDeformableSlurryDisc(slurry, {
          timeSec: p.timeSec,
          bloom01: isHeating ? Math.max(0.45, p.bloom01) : 0.15,
          pourFlow01: isHeating ? 0.45 : 0.15,
          pourX: 0,
          pourZ: 0,
          reducedMotion: p.reducedMotion,
        });
      }
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// =============================================================================
// 7. AEROPRESS — Translucent Smoke Chamber + Hex Flange + Animated Plunger
// =============================================================================
function buildAeroPress(): VesselRig {
  const bag = new VesselResourceBag();
  const root = new Container3D({ label: 'vessel_aeropress' });
  const { liquidMesh, liquidMat, topY } = addStonewareMug(root, bag, KILN_POP_PALETTE.coralTangerine);

  // Flip-pivot supporting authentic `aeropress_inverted` steep -> upright flip onto mug before plunge (`BT-164`)!
  const aeroFlipPivot = new Container3D({
    label: 'aeroFlipPivot',
    position: { x: 0, y: topY + 0.56, z: 0 },
    parent: root,
  });
  const aero = new Container3D({
    label: 'aeroAssembly',
    position: { x: 0, y: -0.56, z: 0 },
    parent: aeroFlipPivot,
  });

  // Authentic satin smoked-Tritan AeroPress chamber + matte silicone rubber seal (zero mirror glass!)
  const smokeMat = bag.trackMat(
    new Material3D({
      baseColor: 0x424d56,
      roughness: 0.24,
      metallic: 0.02,
      ior: 1.49,
      alphaMode: 'blend',
      alpha: 0.54,
      specular: { factor: 0.46, color: 0xedf2f5 },
    }),
  );
  const rubberMat = makeMattePolymer(bag, 0x1c2024, 0.80);
  const goldAccentMat = makeBrushedMetal(bag, KILN_POP_PALETTE.brushedBrass, 0.22, 0.92);

  // Threaded black filter cap + flared hexagonal base flange
  const capGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: -0.04 },
        { r: 0.38, y: -0.04 },
        { r: 0.4, y: 0.04 },
        { r: 0.64, y: 0.05 },
        { r: 0.64, y: 0.12 },
        { r: 0.38, y: 0.14 },
      ],
      radialSegments: 6,
      faceted: true,
    }),
  );
  new Mesh3D({
    label: 'aeroFilterCap',
    geometry: capGeo,
    material: rubberMat,
    castShadow: true,
    parent: aero,
  });

  // Main translucent smoke brew cylinder with flared upper rim
  const chamberGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.36, y: 0.1 },
        { r: 0.36, y: 1.02 },
        { r: 0.45, y: 1.06 },
        { r: 0.45, y: 1.12 },
      ],
      radialSegments: 48,
      wallThickness: 0.032,
      floorThickness: 0.02,
    }),
  );
  new Mesh3D({
    label: 'aeroChamber',
    geometry: chamberGeo,
    material: smokeMat,
    castShadow: true,
    parent: aero,
  });

  // Subtle gold measurement calibration rings around chamber
  for (let n = 1; n <= 3; n++) {
    const tickGeo = bag.trackGeo(
      new TorusGeometry({ radius: 0.364, tube: 0.006, radialSegments: 8, tubularSegments: 36 }),
    );
    new Mesh3D({
      label: `aeroTick_${n}`,
      geometry: tickGeo,
      material: goldAccentMat,
      position: { x: 0, y: 0.25 + n * 0.22, z: 0 },
      parent: aero,
    });
  }

  // Animated Plunger Assembly (rubber seal + smoke shaft + ergonomic top flange)
  const plungerGroup = new Container3D({
    label: 'aeroPlunger',
    position: { x: 0, y: 0.72, z: 0 },
    parent: aero,
  });
  const sealGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.32, y: 0 },
        { r: 0.325, y: 0.14 },
        { r: 0.28, y: 0.18 },
        { r: 0, y: 0.18 },
      ],
      radialSegments: 40,
    }),
  );
  new Mesh3D({
    label: 'aeroRubberSeal',
    geometry: sealGeo,
    material: rubberMat,
    parent: plungerGroup,
  });

  const shaftGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.27, y: 0.16 },
        { r: 0.27, y: 0.92 },
        { r: 0.5, y: 0.96 },
        { r: 0.5, y: 1.04 },
        { r: 0, y: 1.04 },
      ],
      radialSegments: 40,
      wallThickness: 0.03,
      floorThickness: 0.03,
    }),
  );
  new Mesh3D({
    label: 'aeroPlungerShaft',
    geometry: shaftGeo,
    material: smokeMat,
    castShadow: true,
    parent: plungerGroup,
  });

  // Translucent chamber steeping coffee volume + pressed amber stream into mug (`BT-164`)!
  const chamberCoffeeGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.32, y: 0 },
        { r: 0.32, y: 0.72 },
        { r: 0, y: 0.72 },
      ],
      radialSegments: 32,
    }),
  );
  const chamberCoffeeMesh = new Mesh3D({
    label: 'aeroChamberSteepingCoffee',
    geometry: chamberCoffeeGeo,
    material: makeLiquidMaterial(bag, 0x260d04),
    position: { x: 0, y: 0.14, z: 0 },
    scale: { x: 1, y: 0.05, z: 1 },
    visible: false,
    parent: aero,
  });
  chamberCoffeeMesh.renderOrder = 4;

  const aeroPressStreamGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: topY + 0.02, z: 0 },
        { x: 0, y: 0.14, z: 0 },
      ],
      radius: 0.022,
      radialSegments: 10,
    }),
  );
  const aeroPressStreamMesh = new Mesh3D({
    label: 'aeroPressedCoffeeStream',
    geometry: aeroPressStreamGeo,
    material: makeAmberDrainStreamMat(bag),
    visible: false,
    parent: root,
  });
  aeroPressStreamMesh.renderOrder = 5;

  const slurry = createDeformableDiscGeometry({ radius: 0.31, rings: 10, radialSegments: 32 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMaterial(bag);
  const slurryMesh = new Mesh3D({
    label: 'aeroSlurry',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 0.52, z: 0 },
    visible: false,
    parent: aero,
  });

  return {
    methodId: 'aeropress',
    root,
    pourTargetLocal: { x: 0, y: topY + 0.95, z: 0 },
    pourEnvelope: { topRimY: topY + 1.14, rimOuterRadius: 0.46, rightExtentX: 0.82 },
    pourSpiralRadius: 0.12,
    steamOriginLocal: { x: 0, y: topY + 1.15, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.42, z: 0.42, rotY: 0.34 },
    update(p) {
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const isPlunging =
        p.activeStepKind === 'plunge_press' ||
        p.phase === 'drawdown' ||
        p.phase === 'complete' ||
        p.phase === 'cupping';
      const isInvertedSteep = p.techniqueId === 'aeropress_inverted' && !isPlunging && p.phase !== 'idle';
      // Smooth 180° flip when switching from inverted steep onto upright mug plunge!
      const targetFlipZ = isInvertedSteep ? Math.PI : 0;
      const flipK = p.reducedMotion ? 1 : 0.16;
      aeroFlipPivot.rotation.z += (targetFlipZ - aeroFlipPivot.rotation.z) * flipK;
      const targetPivotY = isInvertedSteep ? topY + 0.72 : topY + 0.56;
      aeroFlipPivot.position.y += (targetPivotY - aeroFlipPivot.position.y) * flipK;

      const isPouring = (p.phase === 'pour' || p.phase === 'bloom') && p.pourFlow01 > 0.04;
      plungerGroup.visible = isInvertedSteep || !isPouring;

      const plunge01 = !isPlunging
        ? 0
        : p.phase === 'complete' || p.phase === 'cupping'
          ? 1
          : typeof p.stepProgress01 === 'number'
            ? Math.max(0, Math.min(1, p.stepProgress01))
            : Math.max(0, Math.min(1, p.progress01));

      // Smoothly descend plunger from TOP (`0.88`) down to BOTTOM (`0.15`) across `stepProgress01`!
      const plungeTargetY = isPlunging ? 0.15 + (1 - plunge01) * 0.73 : 0.88;
      const plungeK = p.reducedMotion ? 1 : 0.22;
      plungerGroup.position.y += (plungeTargetY - plungerGroup.position.y) * plungeK;

      // Dark steeping coffee compresses cleanly underneath the descending rubber seal!
      const chamberFill = hasBrew
        ? isPlunging
          ? Math.max(0.06, 0.92 * (1 - plunge01))
          : Math.max(0.32, Math.min(0.92, p.waterLevel01))
        : 0;
      chamberCoffeeMesh.visible = hasBrew && chamberFill > 0.08;
      if (chamberCoffeeMesh.visible) {
        chamberCoffeeMesh.scale.set(1, chamberFill, 1);
      }

      const activelyPressing = hasBrew && isPlunging && plunge01 < 0.96 && Math.abs(aeroFlipPivot.rotation.z) < 0.3;
      aeroPressStreamMesh.visible = activelyPressing;
      if (activelyPressing && !p.reducedMotion) {
        const pulse = 0.86 + 0.18 * Math.sin(p.timeSec * 18);
        aeroPressStreamMesh.scale.set(pulse, 1, pulse);
      }

      // Stoneware mug stays empty until plunging begins, then rises synchronously with plunge01!
      const showMug = hasBrew && isPlunging && plunge01 > 0.02;
      liquidMesh.visible = showMug;
      if (showMug) {
        liquidMesh.scale.set(1, Math.min(1, 0.14 + plunge01 * 0.86), 1);
        liquidMat.baseColor = computeLiquidColor(p.progress01, true);
      }

      slurryMesh.visible = hasBrew;
      if (hasBrew) {
        slurryMesh.position.y = 0.16 + chamberFill * 0.70;
        slurryMat.baseColor = computeCoffeeBedColor(p.roastLevel, 0.4 + p.progress01 * 0.6);
        updateDeformableSlurryDisc(slurry, {
          timeSec: p.timeSec,
          bloom01: !isPlunging ? Math.max(0.3, p.bloom01) : 0.1,
          pourFlow01: p.pourFlow01,
          pourX: 0,
          pourZ: 0,
          reducedMotion: p.reducedMotion,
        });
      }
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// =============================================================================
// 8. FRENCH PRESS — Borosilicate Beaker + Brushed Brass Cradle + Animated Plunger
// =============================================================================
function buildFrenchPress(): VesselRig {
  const bag = new VesselResourceBag();
  const root = new Container3D({ label: 'vessel_press' });

  const glassMat = makeBorosilicateGlass(bag, 0xf2fafa, 0.88);
  const brassMat = makeBrushedMetal(bag, KILN_POP_PALETTE.brushedBrass, 0.22, 0.94);
  const darkMat = makeWalnut(bag);

  // Cylindrical solid-wall borosilicate beaker with flared spout lip
  const beakerGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.06 },
        { r: 0.58, y: 0.06 },
        { r: 0.62, y: 0.12 },
        { r: 0.62, y: 1.56 },
        { r: 0.65, y: 1.64 },
      ],
      radialSegments: 52,
      wallThickness: 0.035,
      floorThickness: 0.045,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        if (isInner || y < 1.48) return baseR;
        return baseR + Math.pow(Math.max(0, -Math.cos(theta)), 8) * 0.075 * ((y - 1.48) / 0.16);
      },
    }),
  );
  const pressBeakerMesh = new Mesh3D({
    label: 'pressBeaker',
    geometry: beakerGeo,
    material: glassMat,
    castShadow: false,
    receiveShadow: false,
    parent: root,
  });
  pressBeakerMesh.renderOrder = 6;

  // Brushed brass protective foot cup + upper collar band + 4 vertical ribs
  const baseGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.66, y: 0 },
        { r: 0.68, y: 0.08 },
        { r: 0.66, y: 0.24 },
      ],
      radialSegments: 48,
      wallThickness: 0.032,
      floorThickness: 0.05,
    }),
  );
  new Mesh3D({
    label: 'pressBrassBase',
    geometry: baseGeo,
    material: brassMat,
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  const topBandGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.64, tube: 0.028, radialSegments: 12, tubularSegments: 48 }),
  );
  new Mesh3D({
    label: 'pressTopBand',
    geometry: topBandGeo,
    material: brassMat,
    position: { x: 0, y: 1.42, z: 0 },
    castShadow: true,
    parent: root,
  });

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const ribGeo = bag.trackGeo(
      createTubeAlongCurveGeometry({
        path: [
          { x: Math.cos(a) * 0.65, y: 0.2, z: Math.sin(a) * 0.65 },
          { x: Math.cos(a) * 0.65, y: 1.44, z: Math.sin(a) * 0.65 },
        ],
        radius: 0.022,
        radialSegments: 10,
      }),
    );
    new Mesh3D({
      label: `pressRib_${i}`,
      geometry: ribGeo,
      material: brassMat,
      castShadow: true,
      parent: root,
    });
  }

  // Ergonomic matte dark curved handle
  const handleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.64, y: 1.42, z: 0 },
          { x: 1.04, y: 1.38, z: 0 },
          { x: 1.08, y: 0.84, z: 0 },
          { x: 1.0, y: 0.34, z: 0 },
          { x: 0.65, y: 0.24, z: 0 },
        ],
        8,
      ),
      radius: 0.056,
      ovalScale: 0.52,
      radialSegments: 14,
    }),
  );
  new Mesh3D({
    label: 'pressHandle',
    geometry: handleGeo,
    material: darkMat,
    castShadow: true,
    parent: root,
  });

  // Domed brushed-brass lid
  const lidGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.65, y: 1.62 },
        { r: 0.64, y: 1.7 },
        { r: 0.44, y: 1.82 },
        { r: 0.14, y: 1.86 },
        { r: 0, y: 1.86 },
      ],
      radialSegments: 48,
    }),
  );
  const lidMesh = new Mesh3D({
    label: 'pressLid',
    geometry: lidGeo,
    material: brassMat,
    castShadow: true,
    parent: root,
  });

  // Animated Plunger Rod + Fine Mesh Screen + Top Knob
  const plungerGroup = new Container3D({
    label: 'pressPlungerGroup',
    position: { x: 0, y: 1.25, z: 0 },
    parent: root,
  });
  const rodGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 1.05, z: 0 },
      ],
      radius: 0.022,
      radialSegments: 12,
    }),
  );
  new Mesh3D({ label: 'pressRod', geometry: rodGeo, material: brassMat, parent: plungerGroup });

  const knobGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 1.02 },
        { r: 0.11, y: 1.04 },
        { r: 0.13, y: 1.12 },
        { r: 0.09, y: 1.18 },
        { r: 0, y: 1.19 },
      ],
      radialSegments: 28,
    }),
  );
  new Mesh3D({
    label: 'pressKnob',
    geometry: knobGeo,
    material: darkMat,
    castShadow: true,
    parent: plungerGroup,
  });

  const screenGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: -0.02 },
        { r: 0.56, y: -0.02 },
        { r: 0.56, y: 0.03 },
        { r: 0, y: 0.03 },
      ],
      radialSegments: 40,
    }),
  );
  new Mesh3D({
    label: 'pressMeshScreen',
    geometry: screenGeo,
    material: makeBrushedMetal(bag, 0xc9cfd6, 0.35, 0.9),
    parent: plungerGroup,
  });

  // Brewed liquid inside beaker + floating bloom crust
  const liquidGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.56, y: 0 },
        { r: 0.56, y: 1.24 },
        { r: 0, y: 1.24 },
      ],
      radialSegments: 40,
    }),
  );
  const liquidMat = makeLiquidMaterial(bag, KILN_POP_PALETTE.brewAmber);
  const liquidMesh = new Mesh3D({
    label: 'pressLiquid',
    geometry: liquidGeo,
    material: liquidMat,
    position: { x: 0, y: 0.11, z: 0 },
    scale: { x: 1, y: 0.02, z: 1 },
    visible: false,
    parent: root,
  });

  const slurry = createDeformableDiscGeometry({ radius: 0.55, rings: 10, radialSegments: 32 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMaterial(bag);
  const slurryMesh = new Mesh3D({
    label: 'pressCrust',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 1.2, z: 0 },
    visible: false,
    parent: root,
  });

  return {
    methodId: 'press',
    root,
    pourTargetLocal: { x: 0, y: 1.48, z: 0 },
    pourEnvelope: { topRimY: 1.88, rimOuterRadius: 0.66, rightExtentX: 1.12 },
    pourSpiralRadius: 0.2,
    steamOriginLocal: { x: 0, y: 1.88, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.48, z: 0.42, rotY: 0.35 },
    update(p) {
      // Remove brass lid & plunger during active hot-water pour OR `stir_crust` so spoon stirs cleanly into open beaker!
      const isLidOff =
        ((p.phase === 'pour' || p.phase === 'bloom') && p.pourFlow01 > 0.04) ||
        p.instrumentMotionCue === 'stir_crust';
      lidMesh.visible = !isLidOff;
      plungerGroup.visible = !isLidOff;
      const isPressing =
        p.activeStepKind === 'plunge_press' ||
        p.phase === 'drawdown' ||
        p.phase === 'complete' ||
        p.phase === 'cupping';
      const press01 = !isPressing
        ? 0
        : p.phase === 'complete' || p.phase === 'cupping'
          ? 1
          : typeof p.stepProgress01 === 'number'
            ? Math.max(0, Math.min(1, p.stepProgress01))
            : Math.max(0, Math.min(1, p.progress01));
      const targetY = isPressing ? 0.22 + (1 - press01) * 1.12 : 1.34;
      const pressK = p.reducedMotion ? 1 : 0.22;
      plungerGroup.position.y += (targetY - plungerGroup.position.y) * pressK;
      const crustY = Math.min(1.22, plungerGroup.position.y - 0.04);
      updateStandardSlurryAndLiquid(slurry, slurryMesh, slurryMat, crustY, 0.08, 0.96, 0, liquidMesh, liquidMat, p);
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// =============================================================================
// 9. MOKA POT — Studio Brushed-Aluminum Smooth-Beveled Octagonal Bialetti Express
//    (Satin Anodized Boiler + Gleaming Brushed-Aluminum Collector + Triangular
//     Spout Beak + Curved Italian Handle + Hinged Lid + Brass Safety Valve)
// =============================================================================
function buildMoka(): VesselRig {
  const bag = new VesselResourceBag();
  const root = new Container3D({ label: 'vessel_moka' });

  // Authentic satin anodized lower boiler, brushed cast aluminum collector & matte Bakelite handle!
  const boilerMat = makeBrushedMetal(bag, 0x262d34, 0.34, 0.74);
  const collectorMat = makeBrushedMetal(bag, 0xc6d0d8, 0.22, 0.94);
  const handleMat = makeMattePolymer(bag, 0x1c2024, 0.72);
  const walnutMat = makeWalnut(bag);
  const brassMat = makeBrushedMetal(bag, KILN_POP_PALETTE.brushedBrass, 0.2, 0.95);

  // Smoothly beveled 8-sided Bialetti octagon profile (crisp flats + polished specular bevel ribs!)
  const beveledOctagon = (theta: number, baseR: number): number => {
    const sector = Math.PI / 4; // 45° per facet (8 facets)
    const offset = ((theta % sector) + sector) % sector - sector * 0.5;
    // Softly blend true octagon secant toward smooth circular bevel near facet corners
    const sharp = 1 / Math.cos(offset);
    const smooth = 1 + (sharp - 1) * 0.76;
    return baseR * (0.945 * smooth);
  };

  // Lower smooth-beveled 8-sided anodized boiler chamber (`y = 0 .. 0.88`)
  const boilerGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.70, y: 0 },
        { r: 0.72, y: 0.05 },
        { r: 0.53, y: 0.83 },
        { r: 0.54, y: 0.88 },
        { r: 0, y: 0.88 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => beveledOctagon(theta, baseR),
    }),
  );
  new Mesh3D({
    label: 'mokaOctagonalBoiler',
    geometry: boilerGeo,
    material: boilerMat,
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  // Gleaming brushed-brass threaded waist seal collar
  const waistRingGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.525, tube: 0.032, radialSegments: 14, tubularSegments: 52 }),
  );
  new Mesh3D({
    label: 'mokaBrassWaist',
    geometry: waistRingGeo,
    material: brassMat,
    position: { x: 0, y: 0.91, z: 0 },
    castShadow: true,
    parent: root,
  });

  // Upper smooth-beveled 8-sided brushed-aluminum collector with integrated triangular pouring beak (`-X`)!
  const collectorGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.93 },
        { r: 0.50, y: 0.93 },
        { r: 0.54, y: 1.02 },
        { r: 0.62, y: 1.42 },
        { r: 0.69, y: 1.78 },
        { r: 0.72, y: 1.82 },
        { r: 0.61, y: 1.82 },
        { r: 0.48, y: 1.08 },
        { r: 0, y: 1.08 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        const oct = beveledOctagon(theta, baseR);
        if (isInner || y < 1.32) return oct;
        const spoutAlign = Math.pow(Math.max(0, -Math.cos(theta)), 12);
        const rise = Math.min(1, (y - 1.32) / 0.48);
        return oct + spoutAlign * 0.24 * rise;
      },
    }),
  );
  new Mesh3D({
    label: 'mokaOctagonalCollector',
    geometry: collectorGeo,
    material: collectorMat,
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  // Sculpted smooth brushed-aluminum triangular pouring spout crest on `-X`
  const spoutBeakGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: -0.56, y: 1.44, z: 0 },
        { x: -0.77, y: 1.66, z: 0 },
        { x: -0.92, y: 1.82, z: 0 },
      ],
      radius: (t) => 0.125 * (1 - 0.58 * t),
      ovalScale: 0.56,
      radialSegments: 14,
    }),
  );
  new Mesh3D({
    label: 'mokaTriangularSpout',
    geometry: spoutBeakGeo,
    material: collectorMat,
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  // Smooth-beveled domed octagonal hinged lid + turned walnut & brass finial knob
  const lidPivot = new Container3D({
    label: 'mokaLidPivot',
    position: { x: 0.62, y: 1.82, z: 0 },
    parent: root,
  });
  const lidGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.69, y: 0 },
        { r: 0.50, y: 0.14 },
        { r: 0.20, y: 0.24 },
        { r: 0, y: 0.26 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => beveledOctagon(theta, baseR),
    }),
  );
  new Mesh3D({
    label: 'mokaLid',
    geometry: lidGeo,
    material: collectorMat,
    position: { x: -0.62, y: 0, z: 0 },
    castShadow: true,
    parent: lidPivot,
  });

  const knobNeckGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.068, tube: 0.015, radialSegments: 12, tubularSegments: 28 }),
  );
  new Mesh3D({
    label: 'mokaKnobBrassRing',
    geometry: knobNeckGeo,
    material: brassMat,
    position: { x: -0.62, y: 0.25, z: 0 },
    parent: lidPivot,
  });

  const knobGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.24 },
        { r: 0.06, y: 0.26 },
        { r: 0.125, y: 0.38 },
        { r: 0.095, y: 0.46 },
        { r: 0, y: 0.47 },
      ],
      radialSegments: 24,
    }),
  );
  new Mesh3D({
    label: 'mokaKnob',
    geometry: knobGeo,
    material: walnutMat,
    position: { x: -0.62, y: 0, z: 0 },
    castShadow: true,
    parent: lidPivot,
  });

  // Iconic ergonomic curved Italian Bialetti handle (`+X`)
  const handleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.62, y: 1.72, z: 0 },
          { x: 1.06, y: 1.7, z: 0 },
          { x: 1.18, y: 1.48, z: 0 },
          { x: 1.06, y: 1.14, z: 0 },
          { x: 0.88, y: 0.94, z: 0 },
          { x: 0.56, y: 0.98, z: 0 },
        ],
        7,
      ),
      radius: (t) => 0.056 + Math.sin(t * Math.PI) * 0.018,
      ovalScale: 0.5,
      radialSegments: 16,
    }),
  );
  new Mesh3D({
    label: 'mokaHandle',
    geometry: handleGeo,
    material: handleMat,
    castShadow: true,
    parent: root,
  });

  // Prominent machined brushed-brass safety pressure release valve angled cleanly toward viewer!
  const valveGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: -0.44, y: 0.56, z: 0.36 },
        { x: -0.58, y: 0.58, z: 0.48 },
      ],
      radius: (t) => (t < 0.6 ? 0.058 : 0.042),
      radialSegments: 12,
    }),
  );
  new Mesh3D({
    label: 'mokaSafetyValve',
    geometry: valveGeo,
    material: brassMat,
    castShadow: true,
    parent: root,
  });

  // Central rising brew chimney & dual dark espresso welling jets arching into upper crema pool (`BT-164`)!
  const chimneyGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 1.08 },
        { r: 0.12, y: 1.08 },
        { r: 0.085, y: 1.72 },
        { r: 0.072, y: 1.84 },
        { r: 0, y: 1.86 },
      ],
      radialSegments: 8,
      faceted: true,
    }),
  );
  new Mesh3D({
    label: 'mokaBrewChimney',
    geometry: chimneyGeo,
    material: collectorMat,
    parent: root,
  });

  const mokaJetMat = makeAmberDrainStreamMat(bag);
  const jetLGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: -0.05, y: 1.80, z: 0 },
          { x: -0.18, y: 1.85, z: 0.04 },
          { x: -0.28, y: 1.54, z: 0.06 },
        ],
        6,
      ),
      radius: 0.018,
      radialSegments: 8,
    }),
  );
  const jetRGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.05, y: 1.80, z: 0 },
          { x: 0.18, y: 1.85, z: -0.04 },
          { x: 0.28, y: 1.54, z: -0.06 },
        ],
        6,
      ),
      radius: 0.018,
      radialSegments: 8,
    }),
  );
  const mokaJetL = new Mesh3D({ label: 'mokaEspressoWellL', geometry: jetLGeo, material: mokaJetMat, visible: false, parent: root });
  const mokaJetR = new Mesh3D({ label: 'mokaEspressoWellR', geometry: jetRGeo, material: mokaJetMat, visible: false, parent: root });

  const brewPoolGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.5, y: 0 },
        { r: 0.56, y: 0.48 },
        { r: 0, y: 0.48 },
      ],
      radialSegments: 24,
    }),
  );
  const brewMat = makeLiquidMaterial(bag, 0x220c04);
  const brewMesh = new Mesh3D({
    label: 'mokaUpperBrew',
    geometry: brewPoolGeo,
    material: brewMat,
    position: { x: 0, y: 1.12, z: 0 },
    scale: { x: 1, y: 0.02, z: 1 },
    visible: false,
    parent: root,
  });

  return {
    methodId: 'moka',
    root,
    pourTargetLocal: { x: 0, y: 1.85, z: 0 },
    pourEnvelope: { topRimY: 2.29, rimOuterRadius: 0.72, rightExtentX: 1.22 },
    pourSpiralRadius: 0.1,
    steamOriginLocal: { x: 0, y: 2.04, z: 0 },
    usesGooseneckPour: false,
    beanjaminAnchor: { x: -1.48, z: 0.42, rotY: 0.35 },
    update(p) {
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const isPercolating = hasBrew && (p.phase === 'pour' || p.phase === 'bloom' || p.phase === 'drawdown');
      const targetAngle = isPercolating ? -0.78 : 0;
      const lidK = p.reducedMotion ? 1 : 0.14;
      lidPivot.rotation.z += (targetAngle - lidPivot.rotation.z) * lidK;
      mokaJetL.visible = isPercolating;
      mokaJetR.visible = isPercolating;
      if (isPercolating && !p.reducedMotion) {
        const surge = 0.85 + 0.25 * Math.sin(p.timeSec * 12);
        mokaJetL.scale.set(1, surge, 1);
        mokaJetR.scale.set(1, 0.85 + 0.25 * Math.cos(p.timeSec * 12), 1);
      }
      brewMesh.visible = hasBrew;
      brewMesh.scale.set(1, Math.max(0.05, Math.min(1, p.waterLevel01)), 1);
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// =============================================================================
// 10. TURKISH IBRIK / CEZVE — Hand-Formed Hammered Copper + Rising Foam Crest
// =============================================================================
function buildTurkish(): VesselRig {
  const bag = new VesselResourceBag();
  const root = new Container3D({ label: 'vessel_turkish' });

  const copperMat = makeBrushedMetal(bag, KILN_POP_PALETTE.copper, 0.22, 0.92);
  const brassMat = makeBrushedMetal(bag, KILN_POP_PALETTE.brushedBrass, 0.22, 0.94);
  const walnutMat = makeWalnut(bag);
  const trivetMat = makeMattePolymer(bag, KILN_POP_PALETTE.baristaObsidian, 0.52);

  // Sleek low obsidian & brushed-brass trivet ring grounding the copper cezve cleanly
  const trivetGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.42, y: 0.0 },
        { r: 0.62, y: 0.0 },
        { r: 0.64, y: 0.032 },
        { r: 0.58, y: 0.044 },
        { r: 0.42, y: 0.044 },
      ],
      radialSegments: 48,
    }),
  );
  new Mesh3D({ label: 'turkishTrivet', geometry: trivetGeo, material: trivetMat, castShadow: true, receiveShadow: true, parent: root });

  // Sculpted hourglass waisted copper cezve with flared pouring lip & hammered dimple modulation
  const cezveGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.54, y: 0 },
        { r: 0.62, y: 0.12 },
        { r: 0.56, y: 0.44 },
        { r: 0.44, y: 0.84 },
        { r: 0.46, y: 1.04 },
        { r: 0.56, y: 1.24 },
      ],
      radialSegments: 60,
      wallThickness: 0.036,
      floorThickness: 0.045,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        if (isInner) return baseR;
        // Subtle hand-hammered artisanal copper dimples + front pouring beak
        const hammer =
          y > 0.1 && y < 1.15 ? Math.sin(theta * 18) * Math.cos(y * 24) * 0.006 : 0;
        const spout = y > 1.05 ? Math.pow(Math.max(0, -Math.cos(theta)), 7) * 0.08 * ((y - 1.05) / 0.2) : 0;
        return baseR + hammer + spout;
      },
    }),
  );
  new Mesh3D({
    label: 'turkishCopperBody',
    geometry: cezveGeo,
    material: copperMat,
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  // Long angled riveted brass + turned walnut handle
  const brassNeckGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0.45, y: 0.98, z: 0 },
        { x: 0.86, y: 1.22, z: 0 },
      ],
      radius: 0.032,
      radialSegments: 12,
    }),
  );
  new Mesh3D({ label: 'turkishHandleNeck', geometry: brassNeckGeo, material: brassMat, castShadow: true, parent: root });

  const woodGripGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0.84, y: 1.21, z: 0 },
        { x: 1.44, y: 1.54, z: 0 },
      ],
      radius: (t) => 0.044 + Math.sin(t * Math.PI) * 0.022,
      radialSegments: 16,
    }),
  );
  new Mesh3D({ label: 'turkishHandleGrip', geometry: woodGripGeo, material: walnutMat, castShadow: true, parent: root });

  // Velvety rising golden-hazelnut Turkish foam crest!
  const foam = createDeformableDiscGeometry({ radius: 0.44, rings: 12, radialSegments: 36 });
  bag.trackGeo(foam.geometry);
  const foamMat = bag.trackMat(
    new Material3D({
      baseColor: 0x8f562a,
      roughness: 0.48,
      clearcoat: { factor: 0.35, roughness: 0.24 },
    }),
  );
  const foamMesh = new Mesh3D({
    label: 'turkishFoamCrest',
    geometry: foam.geometry,
    material: foamMat,
    position: { x: 0, y: 0.88, z: 0 },
    visible: false,
    parent: root,
  });

  return {
    methodId: 'turkish',
    root,
    pourTargetLocal: { x: 0, y: 1.05, z: 0 },
    pourEnvelope: { topRimY: 1.28, rimOuterRadius: 0.56, rightExtentX: 1.46 },
    pourSpiralRadius: 0.14,
    steamOriginLocal: { x: 0, y: 1.26, z: 0 },
    usesGooseneckPour: false,
    beanjaminAnchor: { x: -1.42, z: 0.42, rotY: 0.34 },
    update(p) {
      const hasBrew =
        p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      foamMesh.visible = hasBrew;
      if (hasBrew) {
        // Foam swells dramatically up toward the flared cezve mouth during steep/bloom!
        const foamRise = 0.82 + Math.min(0.38, p.progress01 * 0.24 + p.bloom01 * 0.22);
        foamMesh.position.y = foamRise;
        const scaleR = 0.88 + (foamRise - 0.82) * 0.45;
        foamMesh.scale.set(scaleR, 1, scaleR);
        updateDeformableSlurryDisc(foam, {
          timeSec: p.timeSec,
          bloom01: Math.max(0.35, p.bloom01 + p.progress01 * 0.5),
          pourFlow01: 0.25,
          pourX: 0,
          pourZ: 0,
          reducedMotion: p.reducedMotion,
        });
      }
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// =============================================================================
// 11. VIETNAMESE PHIN — Brushed Stainless Chamber + Press + Condensed-Milk Glass
// =============================================================================
function buildPhin(): VesselRig {
  const bag = new VesselResourceBag();
  const root = new Container3D({ label: 'vessel_phin' });

  const glassMat = makeBorosilicateGlass(bag, 0xf2fafa, 0.9);
  const steelMat = makeBrushedMetal(bag, 0x74848d, 0.24, 0.9);
  const jadeMat = makeGlazedCeramic(bag, KILN_POP_PALETTE.verdigris);
  const brassMat = makeBrushedMetal(bag, KILN_POP_PALETTE.brushedBrass, 0.22, 0.94);

  // Flared clear cafe glass below
  const glassGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.44, y: 0 },
        { r: 0.48, y: 0.16 },
        { r: 0.54, y: 0.72 },
        { r: 0.58, y: 1.04 },
      ],
      radialSegments: 48,
      wallThickness: 0.032,
      floorThickness: 0.06,
    }),
  );
  const phinGlassMesh = new Mesh3D({ label: 'phinGlass', geometry: glassGeo, material: glassMat, castShadow: false, receiveShadow: false, parent: root });
  phinGlassMesh.renderOrder = 6;

  // Thick ivory sweetened condensed-milk base layer at bottom of glass!
  const milkGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.065 },
        { r: 0.42, y: 0.065 },
        { r: 0.45, y: 0.28 },
        { r: 0, y: 0.28 },
      ],
      radialSegments: 36,
    }),
  );
  new Mesh3D({
    label: 'phinCondensedMilk',
    geometry: milkGeo,
    material: makeGlazedCeramic(bag, 0xf6ebd4),
    parent: root,
  });

  // Rising dark Vietnamese robusta drip layer floating dramatically over condensed milk
  const coffeeLayerGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.45, y: 0 },
        { r: 0.5, y: 0.52 },
        { r: 0, y: 0.52 },
      ],
      radialSegments: 36,
    }),
  );
  const liquidMat = makeLiquidMaterial(bag, 0x220c04);
  const liquidMesh = new Mesh3D({
    label: 'phinCoffeeLayer',
    geometry: coffeeLayerGeo,
    material: liquidMat,
    position: { x: 0, y: 0.285, z: 0 },
    scale: { x: 1, y: 0.02, z: 1 },
    visible: false,
    parent: root,
  });

  // Phin stainless brewer assembly perched on glass rim
  const phin = new Container3D({
    label: 'phinFilterBody',
    position: { x: 0, y: 1.04, z: 0 },
    parent: root,
  });

  // Wide perforated saucer flange + cylindrical brew chamber
  const chamberGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.36, y: 0 },
        { r: 0.72, y: 0 },
        { r: 0.72, y: 0.032 },
        { r: 0.48, y: 0.045 },
        { r: 0.48, y: 0.78 },
        { r: 0.52, y: 0.82 },
      ],
      radialSegments: 48,
      wallThickness: 0.025,
      floorThickness: 0.025,
    }),
  );
  new Mesh3D({ label: 'phinChamber', geometry: chamberGeo, material: steelMat, castShadow: true, parent: phin });

  // Botanical Sea-Jade silicone heat-grip collar + brushed-brass lid accent
  const phinCollarGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.49, tube: 0.022, radialSegments: 10, tubularSegments: 44 }),
  );
  new Mesh3D({
    label: 'phinJadeGrip',
    geometry: phinCollarGeo,
    material: jadeMat,
    position: { x: 0, y: 0.42, z: 0 },
    parent: phin,
  });

  // Gravity press inner handle pin + removable domed satin gunmetal lid
  const lidGroup = new Container3D({
    label: 'phinLidGroup',
    position: { x: 0, y: 0.82, z: 0 },
    parent: phin,
  });
  const lidGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.54, y: 0 },
        { r: 0.52, y: 0.08 },
        { r: 0.26, y: 0.14 },
        { r: 0.08, y: 0.16 },
        { r: 0, y: 0.17 },
      ],
      radialSegments: 40,
    }),
  );
  new Mesh3D({ label: 'phinLid', geometry: lidGeo, material: steelMat, castShadow: true, parent: lidGroup });
  const phinKnobGeo = bag.trackGeo(new SphereGeometry({ radius: 0.056, widthSegments: 18, heightSegments: 12 }));
  new Mesh3D({
    label: 'phinLidBrassKnob',
    geometry: phinKnobGeo,
    material: brassMat,
    position: { x: 0, y: 0.21, z: 0 },
    castShadow: true,
    parent: lidGroup,
  });

  // Slow intermittent Vietnamese Phin gravity espresso droplet falling onto condensed milk (`BT-164`)!
  const dropGeo = bag.trackGeo(new SphereGeometry({ radius: 0.024, widthSegments: 12, heightSegments: 10 }));
  const phinDropMesh = new Mesh3D({
    label: 'phinGravityDrop',
    geometry: dropGeo,
    material: makeAmberDrainStreamMat(bag),
    position: { x: 0, y: 0.92, z: 0 },
    visible: false,
    parent: root,
  });
  phinDropMesh.renderOrder = 5;

  const slurry = createDeformableDiscGeometry({ radius: 0.44, rings: 10, radialSegments: 32 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMaterial(bag);
  const slurryMesh = new Mesh3D({
    label: 'phinSlurry',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 0.52, z: 0 },
    visible: false,
    parent: phin,
  });

  return {
    methodId: 'phin',
    root,
    pourTargetLocal: { x: 0, y: 1.72, z: 0 },
    pourEnvelope: { topRimY: 1.88, rimOuterRadius: 0.54, rightExtentX: 0.74 },
    pourSpiralRadius: 0.14,
    steamOriginLocal: { x: 0, y: 1.98, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.48, z: 0.42, rotY: 0.35 },
    update(p) {
      const lidOff = (p.phase === 'pour' || p.phase === 'bloom') && p.pourFlow01 > 0.04;
      const targetLidX = lidOff ? 0.65 : 0;
      const targetLidY = lidOff ? 0.02 : 0.82;
      lidGroup.position.x += (targetLidX - lidGroup.position.x) * (p.reducedMotion ? 1 : 0.14);
      lidGroup.position.y += (targetLidY - lidGroup.position.y) * (p.reducedMotion ? 1 : 0.14);
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const isSlowDrip = hasBrew && (p.phase === 'steep' || p.phase === 'drawdown' || p.phase === 'pour');
      phinDropMesh.visible = isSlowDrip;
      if (isSlowDrip) {
        const dropCycle = p.reducedMotion ? 0.45 : (p.timeSec * 0.95) % 1;
        phinDropMesh.position.y = 1.00 - dropCycle * dropCycle * 0.56;
        phinDropMesh.scale.set(0.85, 1.35, 0.85);
      }
      updateStandardSlurryAndLiquid(
        slurry,
        slurryMesh,
        slurryMat,
        0.48,
        0.18,
        0.95,
        0,
        liquidMesh,
        liquidMat,
        p,
        true,
      );
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// =============================================================================
// 12. ESPRESSO — Compact Matte-Charcoal, Walnut & Brass Espresso Machine +
//     Physically Locked 58mm Portafilter + Stainless Drip Tray + Coral Demitasse
// =============================================================================
function buildEspresso(): VesselRig {
  const bag = new VesselResourceBag();
  const root = new Container3D({ label: 'vessel_espresso' });

  const chassisMat = makeMattePolymer(bag, KILN_POP_PALETTE.baristaObsidian, 0.66);
  const steelMat = makeBrushedMetal(bag, 0xbec7ce, 0.16, 0.94);
  const chromeMat = makeBrushedMetal(bag, 0xe4eaef, 0.08, 0.98);
  const brassMat = makeBrushedMetal(bag, KILN_POP_PALETTE.brushedBrass, 0.22, 0.94);
  const walnutMat = makeWalnut(bag);
  const jadeMat = makeGlazedCeramic(bag, KILN_POP_PALETTE.verdigris);
  const coralGlaze = makeGlazedCeramic(bag, KILN_POP_PALETTE.coralTangerine);
  const porcelainMat = makeGlazedCeramic(bag, KILN_POP_PALETTE.ceramicCream);

  // Squircle radial helper for sleek machined architectural espresso chassis (zero boxy primitives!)
  const squircle = (theta: number, baseR: number, n = 5.5): number => {
    const c = Math.abs(Math.cos(theta));
    const s = Math.abs(Math.sin(theta));
    const denom = Math.pow(Math.pow(c, n) + Math.pow(s, n), 1 / n);
    return baseR / Math.max(0.5, denom);
  };

  // 1. Matte-Charcoal Espresso Machine Boiler Tower (`z = -0.62`, front face at `z = -0.30`, grounded at y = 0.000!)
  const towerGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.0 },
        { r: 0.98, y: 0.0 },
        { r: 1.0, y: 0.04 },
        { r: 1.0, y: 2.04 },
        { r: 0.96, y: 2.12 },
        { r: 0, y: 2.12 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => squircle(theta, baseR, 6),
    }),
  );
  new Mesh3D({
    label: 'espressoMachineTower',
    geometry: towerGeo,
    material: chassisMat,
    position: { x: 0, y: 0, z: -0.62 },
    scale: { x: 0.72, y: 1, z: 0.32 },
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  // Sculpted Botanical Sea-Jade (`#0B7268`) architectural crown collar + brushed-brass cup-warmer rail
  const crownGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 1.01, y: 1.88 },
        { r: 1.02, y: 1.9 },
        { r: 1.02, y: 2.02 },
        { r: 1.01, y: 2.04 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => squircle(theta, baseR, 6),
    }),
  );
  new Mesh3D({
    label: 'espressoJadeCrown',
    geometry: crownGeo,
    material: jadeMat,
    position: { x: 0, y: 0, z: -0.62 },
    scale: { x: 0.72, y: 1, z: 0.32 },
    parent: root,
  });

  const railGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.88, y: 2.16 },
        { r: 0.92, y: 2.18 },
        { r: 0.92, y: 2.22 },
        { r: 0.88, y: 2.24 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => squircle(theta, baseR, 6),
    }),
  );
  new Mesh3D({
    label: 'espressoBrassWarmerRail',
    geometry: railGeo,
    material: brassMat,
    position: { x: 0, y: 0, z: -0.62 },
    scale: { x: 0.72, y: 1, z: 0.32 },
    parent: root,
  });

  // 2. Overhanging Grouphead Canopy physically connecting the boiler tower to the 58mm portafilter (`z = -0.34 -> +0.46`)!
  const canopyGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 1.56 },
        { r: 0.96, y: 1.56 },
        { r: 1.0, y: 1.62 },
        { r: 1.0, y: 2.0 },
        { r: 0.96, y: 2.06 },
        { r: 0, y: 2.06 },
      ],
      radialSegments: 56,
      modulateRadius: (theta, _v, _y, baseR) => squircle(theta, baseR, 5),
    }),
  );
  new Mesh3D({
    label: 'espressoGroupheadCanopy',
    geometry: canopyGeo,
    material: chassisMat,
    position: { x: 0, y: 0, z: 0.06 },
    scale: { x: 0.62, y: 1, z: 0.40 },
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  // Brushed-stainless front mirror splashback panel (`z = -0.28`, 18cm clear behind cup!)
  const splashGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.1 },
        { r: 0.95, y: 0.1 },
        { r: 0.95, y: 1.56 },
        { r: 0, y: 1.56 },
      ],
      radialSegments: 48,
      modulateRadius: (theta, _v, _y, baseR) => squircle(theta, baseR, 8),
    }),
  );
  new Mesh3D({
    label: 'espressoStainlessSplashback',
    geometry: splashGeo,
    material: steelMat,
    position: { x: 0, y: 0, z: -0.28 },
    scale: { x: 0.58, y: 1, z: 0.03 },
    receiveShadow: true,
    parent: root,
  });

  // 3. Gleaming Brushed-Brass Front Pressure Gauge + Ivory Dial (`z = +0.46, y = 1.82`)
  const gaugeBezelGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.13, tube: 0.022, radialSegments: 12, tubularSegments: 32 }),
  );
  new Mesh3D({
    label: 'espressoGaugeBezel',
    geometry: gaugeBezelGeo,
    material: brassMat,
    position: { x: -0.24, y: 1.82, z: 0.46 },
    rotation: { x: Math.PI / 2, y: 0, z: 0 },
    parent: root,
  });
  const gaugeFaceGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.115, y: 0 },
        { r: 0.115, y: 0.02 },
        { r: 0, y: 0.02 },
      ],
      radialSegments: 24,
    }),
  );
  new Mesh3D({
    label: 'espressoGaugeFace',
    geometry: gaugeFaceGeo,
    material: porcelainMat,
    position: { x: -0.24, y: 1.82, z: 0.445 },
    rotation: { x: Math.PI / 2, y: 0, z: 0 },
    parent: root,
  });

  // Articulated Walnut-Tipped Manual Brew Paddle (`y = 2.06`, swings smoothly during extraction!)
  const paddlePivot = new Container3D({
    label: 'espressoBrewPaddlePivot',
    position: { x: 0.24, y: 2.06, z: 0.20 },
    parent: root,
  });
  const paddleArmGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0.08, z: 0.22 },
      ],
      radius: 0.022,
      radialSegments: 10,
    }),
  );
  new Mesh3D({ label: 'espressoPaddleStem', geometry: paddleArmGeo, material: chromeMat, parent: paddlePivot });
  const paddleKnobGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.048, y: 0.02 },
        { r: 0.056, y: 0.1 },
        { r: 0.04, y: 0.16 },
        { r: 0, y: 0.17 },
      ],
      radialSegments: 16,
    }),
  );
  new Mesh3D({
    label: 'espressoPaddleWalnutTip',
    geometry: paddleKnobGeo,
    material: walnutMat,
    position: { x: 0, y: 0.08, z: 0.22 },
    rotation: { x: Math.PI / 2, y: 0, z: 0 },
    castShadow: true,
    parent: paddlePivot,
  });

  // Articulated Chrome Steam Wand + Matte Silicone Grip (`x = -0.54`)
  const wandGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: -0.54, y: 1.62, z: -0.10 },
          { x: -0.64, y: 1.32, z: 0.06 },
          { x: -0.68, y: 0.92, z: 0.20 },
          { x: -0.64, y: 0.56, z: 0.26 },
        ],
        6,
      ),
      radius: 0.022,
      radialSegments: 12,
    }),
  );
  new Mesh3D({ label: 'espressoSteamWand', geometry: wandGeo, material: chromeMat, castShadow: true, parent: root });
  const wandGripGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: -0.65, y: 1.24, z: 0.09 },
        { x: -0.68, y: 1.0, z: 0.17 },
      ],
      radius: 0.036,
      radialSegments: 12,
    }),
  );
  new Mesh3D({ label: 'espressoWandGrip', geometry: wandGripGeo, material: chassisMat, parent: root });

  // 4. Integrated Brushed-Stainless Drip Tray & Grille (`y = 0.000 .. 0.105`, extending cleanly forward to z = +0.68!)
  const dripTrayGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.0 },
        { r: 0.98, y: 0.0 },
        { r: 1.0, y: 0.02 },
        { r: 1.0, y: 0.095 },
        { r: 0.96, y: 0.105 },
        { r: 0, y: 0.105 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => squircle(theta, baseR, 5.5),
    }),
  );
  new Mesh3D({
    label: 'espressoDripTray',
    geometry: dripTrayGeo,
    material: steelMat,
    position: { x: 0, y: 0, z: 0.16 },
    scale: { x: 0.72, y: 1, z: 0.56 },
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  // 5. Physically Locked Chrome 58mm Grouphead Collar + Dual-Spout Portafilter + Walnut Handle (`z = +0.18`)!
  // NOTE: Lathe points ordered strictly BOTTOM-TO-TOP so outward normals & front-face culling render 100% solid chrome!
  const groupHead = new Container3D({
    label: 'espressoGroupHead',
    position: { x: 0, y: 1.38, z: 0.18 },
    parent: root,
  });

  const collarGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: -0.26 },
        { r: 0.14, y: -0.26 },
        { r: 0.34, y: -0.20 },
        { r: 0.42, y: -0.08 },
        { r: 0.40, y: 0.04 },
        { r: 0.46, y: 0.08 },
        { r: 0.44, y: 0.22 },
        { r: 0, y: 0.22 },
      ],
      radialSegments: 48,
    }),
  );
  new Mesh3D({ label: 'espressoPortafilterHead', geometry: collarGeo, material: chromeMat, castShadow: true, parent: groupHead });

  for (const side of [-1, 1]) {
    const spoutGeo = bag.trackGeo(
      createTubeAlongCurveGeometry({
        path: [
          { x: 0, y: -0.25, z: 0 },
          { x: side * 0.10, y: -0.29, z: 0 },
          { x: side * 0.13, y: -0.37, z: 0 },
        ],
        radius: 0.032,
        radialSegments: 12,
      }),
    );
    new Mesh3D({ label: `espressoSpout_${side}`, geometry: spoutGeo, material: chromeMat, parent: groupHead });
  }

  // Turned walnut portafilter handle extending cleanly forward-right
  const pfNeckGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0.36, y: -0.06, z: 0.08 },
        { x: 0.62, y: -0.08, z: 0.18 },
      ],
      radius: 0.044,
      radialSegments: 14,
    }),
  );
  new Mesh3D({ label: 'portafilterChromeNeck', geometry: pfNeckGeo, material: chromeMat, castShadow: true, parent: groupHead });

  const pfHandleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0.58, y: -0.08, z: 0.17 },
        { x: 0.94, y: -0.12, z: 0.30 },
        { x: 1.32, y: -0.16, z: 0.44 },
      ],
      radius: (t) => 0.052 + Math.sin(t * Math.PI * 0.85) * 0.038,
      radialSegments: 18,
    }),
  );
  new Mesh3D({ label: 'portafilterHandle', geometry: pfHandleGeo, material: walnutMat, castShadow: true, parent: groupHead });

  // 6. Glazed Coral-Tangerine Demitasse Cup on Porcelain Saucer (`z = +0.18`, 12cm clear in front of splashback!)
  const cupGroup = new Container3D({
    label: 'espressoDemitasseGroup',
    position: { x: 0, y: 0.105, z: 0.18 },
    parent: root,
  });

  const saucerGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.002 },
        { r: 0.28, y: 0.002 },
        { r: 0.44, y: 0.036 },
        { r: 0.47, y: 0.056 },
        { r: 0.28, y: 0.032 },
        { r: 0, y: 0.032 },
      ],
      radialSegments: 48,
    }),
  );
  new Mesh3D({ label: 'espressoSaucer', geometry: saucerGeo, material: porcelainMat, castShadow: true, receiveShadow: true, parent: cupGroup });

  const cupGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.03 },
        { r: 0.21, y: 0.03 },
        { r: 0.29, y: 0.14 },
        { r: 0.33, y: 0.38 },
        { r: 0.35, y: 0.56 },
      ],
      radialSegments: 48,
      wallThickness: 0.048,
      floorThickness: 0.058,
    }),
  );
  new Mesh3D({ label: 'espressoCup', geometry: cupGeo, material: coralGlaze, castShadow: true, receiveShadow: true, parent: cupGroup });

  const cupHandleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.33, y: 0.46, z: 0 },
          { x: 0.53, y: 0.44, z: 0 },
          { x: 0.55, y: 0.28, z: 0 },
          { x: 0.46, y: 0.15, z: 0 },
          { x: 0.28, y: 0.14, z: 0 },
        ],
        6,
      ),
      radius: 0.032,
      ovalScale: 0.6,
      radialSegments: 12,
    }),
  );
  new Mesh3D({ label: 'espressoCupHandle', geometry: cupHandleGeo, material: coralGlaze, castShadow: true, parent: cupGroup });

  // Twin live golden-tiger-stripe espresso extraction streams (`y = 1.02 -> 0.42`, `z = +0.18`)!
  const streamMat = bag.trackMat(
    new Material3D({
      baseColor: 0xb36420,
      roughness: 0.12,
      emissive: { color: 0x6b3208, strength: 0.48 },
      clearcoat: { factor: 0.88, roughness: 0.05 },
    }),
  );
  const streams: Mesh3D[] = [];
  for (const side of [-1, 1]) {
    const sGeo = bag.trackGeo(
      createTubeAlongCurveGeometry({
        path: [
          { x: side * 0.13, y: 1.02, z: 0.18 },
          { x: side * 0.11, y: 0.72, z: 0.18 },
          { x: side * 0.09, y: 0.42, z: 0.18 },
        ],
        radius: (t) => 0.024 - t * 0.008,
        radialSegments: 10,
      }),
    );
    const sm = new Mesh3D({
      label: `espressoStream_${side}`,
      geometry: sGeo,
      material: streamMat,
      visible: false,
      parent: root,
    });
    streams.push(sm);
  }

  // Rising velvety tiger-stripe hazelnut crema dome inside demitasse (hidden at 0.0g idle!)
  const crema = createDeformableDiscGeometry({ radius: 0.28, rings: 10, radialSegments: 32 });
  bag.trackGeo(crema.geometry);
  const cremaMat = bag.trackMat(
    new Material3D({
      baseColor: 0xb87032,
      roughness: 0.26,
      clearcoat: { factor: 0.72, roughness: 0.12 },
      iridescence: { factor: 0.20, ior: 1.40, thicknessMinimum: 180, thicknessMaximum: 360 },
      emissive: { color: 0x4a1f08, strength: 0.16 },
      extraBits: [espressoTigerCremaBit],
    }),
  );
  cremaMat.data.swirlSpeed = 1.25;
  const cremaMesh = new Mesh3D({
    label: 'espressoCrema',
    geometry: crema.geometry,
    material: cremaMat,
    position: { x: 0, y: 0.22, z: 0 },
    visible: false,
    parent: cupGroup,
  });

  return {
    methodId: 'espresso',
    root,
    pourTargetLocal: { x: 0, y: 0.65, z: 0.18 },
    pourEnvelope: { topRimY: 2.24, rimOuterRadius: 0.72, rightExtentX: 1.34 },
    pourSpiralRadius: 0.06,
    steamOriginLocal: { x: 0, y: 0.72, z: 0.18 },
    usesGooseneckPour: false,
    beanjaminAnchor: { x: -1.56, z: 0.42, rotY: 0.36 },
    update(p) {
      const pulling =
        p.phase === 'pour' ||
        p.phase === 'bloom' ||
        p.phase === 'steep' ||
        p.phase === 'drawdown';
      const paddleTargetY = pulling ? -0.52 : 0.28;
      const paddleK = p.reducedMotion ? 1 : 0.14;
      paddlePivot.rotation.y += (paddleTargetY - paddlePivot.rotation.y) * paddleK;

      for (let i = 0; i < streams.length; i++) {
        streams[i].visible = pulling;
        const pulse = pulling && !p.reducedMotion ? 1 + 0.12 * Math.sin(p.timeSec * 14 + i) : 1;
        streams[i].scale.set(pulse, 1, pulse);
      }

      const hasShot =
        p.phase !== 'idle' &&
        p.phase !== 'prep' &&
        p.waterLevel01 > 0.005;
      cremaMesh.visible = hasShot;
      if (hasShot) {
        const levelY = 0.34 + Math.min(0.18, Math.pow(p.waterLevel01, 0.65) * 0.18);
        cremaMesh.position.y = levelY;
        const rScale = 0.88 + (levelY - 0.34) * 0.54;
        cremaMesh.scale.set(rScale, 1, rScale);
        cremaMat.data.swirlSpeed = p.reducedMotion ? 0 : pulling ? 1.55 : 0.32;
        updateDeformableSlurryDisc(crema, {
          timeSec: p.timeSec,
          bloom01: pulling ? 0.5 : 0.2,
          pourFlow01: pulling ? 0.7 : 0,
          pourX: 0.09,
          pourZ: 0,
          reducedMotion: p.reducedMotion,
        });
      }
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// =============================================================================
// 13. AUTO DRIP / BATCH BREWER — Wide Fluted Basket + Thermal Carafe + Plate
// =============================================================================
function buildDrip(): VesselRig {
  const bag = new VesselResourceBag();
  const root = new Container3D({ label: 'vessel_drip' });

  const slateMat = makeMattePolymer(bag, KILN_POP_PALETTE.baristaObsidian, 0.68);
  const steelMat = makeBrushedMetal(bag, 0xa8b4bc, 0.24, 0.9);
  const brassMat = makeBrushedMetal(bag, KILN_POP_PALETTE.brushedBrass, 0.22, 0.94);
  const glassMat = makeBorosilicateGlass(bag, 0xf2fafa, 0.9);
  const cobaltMat = makeGlazedCeramic(bag, KILN_POP_PALETTE.verdigris);

  // Warming base plate + rear sculptural brewer tower spine
  const plateGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.84, y: 0 },
        { r: 0.86, y: 0.08 },
        { r: 0.72, y: 0.1 },
        { r: 0, y: 0.1 },
      ],
      radialSegments: 48,
    }),
  );
  new Mesh3D({ label: 'dripWarmingPlate', geometry: plateGeo, material: slateMat, castShadow: true, receiveShadow: true, parent: root });
  const plateBrassGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.85, tube: 0.014, radialSegments: 10, tubularSegments: 52 }),
  );
  new Mesh3D({
    label: 'dripWarmingBrassTrim',
    geometry: plateBrassGeo,
    material: brassMat,
    position: { x: 0, y: 0.045, z: 0 },
    parent: root,
  });

  const spineGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: -0.78, y: 0.06, z: -0.35 },
          { x: -0.82, y: 0.95, z: -0.35 },
          { x: -0.68, y: 1.98, z: -0.25 },
          { x: 0, y: 2.1, z: 0 },
        ],
        8,
      ),
      radius: 0.11,
      ovalScale: 0.65,
      radialSegments: 16,
    }),
  );
  new Mesh3D({ label: 'dripTowerArm', geometry: spineGeo, material: slateMat, castShadow: true, parent: root });

  // Overhanging precision brew basket head + Kiln Pop Cobalt status trim
  const basketGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 1.44 },
        { r: 0.34, y: 1.48 },
        { r: 0.64, y: 1.66 },
        { r: 0.68, y: 2.02 },
        { r: 0.62, y: 2.12 },
        { r: 0, y: 2.12 },
      ],
      radialSegments: 48,
    }),
  );
  new Mesh3D({ label: 'dripBasketHead', geometry: basketGeo, material: slateMat, castShadow: true, parent: root });

  const trimGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.665, tube: 0.018, radialSegments: 10, tubularSegments: 48 }),
  );
  new Mesh3D({
    label: 'dripCobaltBand',
    geometry: trimGeo,
    material: cobaltMat,
    position: { x: 0, y: 1.94, z: 0 },
    parent: root,
  });

  // Wide-bellied borosilicate batch carafe with matte collar & grip handle
  const carafeGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.1 },
        { r: 0.64, y: 0.1 },
        { r: 0.78, y: 0.34 },
        { r: 0.76, y: 0.68 },
        { r: 0.56, y: 1.1 },
        { r: 0.58, y: 1.32 },
      ],
      radialSegments: 52,
      wallThickness: 0.032,
      floorThickness: 0.044,
    }),
  );
  const dripGlassMesh = new Mesh3D({ label: 'dripCarafeGlass', geometry: carafeGeo, material: glassMat, castShadow: false, receiveShadow: false, parent: root });
  dripGlassMesh.renderOrder = 6;

  const carafeCollarGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.57, y: 1.08 },
        { r: 0.61, y: 1.1 },
        { r: 0.62, y: 1.36 },
        { r: 0.54, y: 1.38 },
      ],
      radialSegments: 44,
      wallThickness: 0.03,
      floorThickness: 0.02,
    }),
  );
  new Mesh3D({ label: 'dripCarafeCollar', geometry: carafeCollarGeo, material: steelMat, castShadow: true, parent: root });

  const carafeHandleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.6, y: 1.24, z: 0 },
          { x: 1.02, y: 1.18, z: 0 },
          { x: 1.06, y: 0.72, z: 0 },
          { x: 0.94, y: 0.32, z: 0 },
          { x: 0.72, y: 0.28, z: 0 },
        ],
        7,
      ),
      radius: 0.056,
      ovalScale: 0.5,
      radialSegments: 14,
    }),
  );
  new Mesh3D({ label: 'dripCarafeHandle', geometry: carafeHandleGeo, material: slateMat, castShadow: true, parent: root });

  // Active center drip stream from basket into carafe
  const streamGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: 1.44, z: 0 },
        { x: 0, y: 0.4, z: 0 },
      ],
      radius: 0.018,
      radialSegments: 8,
    }),
  );
  const streamMesh = new Mesh3D({
    label: 'dripStream',
    geometry: streamGeo,
    material: makeLiquidMaterial(bag, 0x3b1708),
    visible: false,
    parent: root,
  });

  const liquidGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.6, y: 0 },
        { r: 0.73, y: 0.24 },
        { r: 0.72, y: 0.56 },
        { r: 0.62, y: 0.82 },
        { r: 0, y: 0.82 },
      ],
      radialSegments: 44,
    }),
  );
  const liquidMat = makeLiquidMaterial(bag, KILN_POP_PALETTE.brewAmber);
  const liquidMesh = new Mesh3D({
    label: 'dripCarafeLiquid',
    geometry: liquidGeo,
    material: liquidMat,
    position: { x: 0, y: 0.145, z: 0 },
    scale: { x: 1, y: 0.02, z: 1 },
    visible: false,
    parent: root,
  });

  return {
    methodId: 'drip',
    root,
    pourTargetLocal: { x: 0, y: 1.8, z: 0 },
    pourEnvelope: { topRimY: 2.18, rimOuterRadius: 0.86, rightExtentX: 1.1 },
    pourSpiralRadius: 0.12,
    steamOriginLocal: { x: 0, y: 1.42, z: 0 },
    usesGooseneckPour: false,
    beanjaminAnchor: { x: -1.64, z: 0.48, rotY: 0.38 },
    update(p) {
      const active = p.phase === 'pour' || p.phase === 'bloom' || p.phase === 'drawdown';
      streamMesh.visible = active;
      const hasBrew =
        p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      liquidMesh.visible = hasBrew;
      const lvl = Math.max(0.04, Math.min(1, p.waterLevel01));
      liquidMesh.scale.set(1, hasBrew ? Math.min(1, 0.09 + lvl * 0.91) : 0.02, 1);
      liquidMat.baseColor = computeLiquidColor(p.progress01);
      if (liquidMat.emissive) {
        liquidMat.emissive.strength = 0.32 * (1 - Math.min(1, p.progress01) * 0.5);
      }
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// =============================================================================
// 14. COLD BREW — Crystal Borosilicate Immersion Carafe + Stainless-Mesh Core +
//     Botanical Sea-Jade Collar & Lid + Steeping Dark Cold-Brew Liquid
// =============================================================================
function buildColdBrew(): VesselRig {
  const bag = new VesselResourceBag();
  const root = new Container3D({ label: 'vessel_cold' });

  const glassMat = makeBorosilicateGlass(bag, 0xf2fbfc, 0.92);
  const jadeMat = makeGlazedCeramic(bag, KILN_POP_PALETTE.verdigris);
  const meshSteelMat = makeBrushedMetal(bag, 0x89979e, 0.32, 0.88);
  const darkHandleMat = makeMattePolymer(bag, KILN_POP_PALETTE.baristaObsidian, 0.48);
  const brassMat = makeBrushedMetal(bag, KILN_POP_PALETTE.brushedBrass, 0.22, 0.94);

  // 1. Crystal-Clear Sculpted Borosilicate Immersion Carafe (grounded cleanly at y = 0.000!)
  const carafeGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.0 },
        { r: 0.62, y: 0.0 },
        { r: 0.74, y: 0.14 },
        { r: 0.76, y: 0.54 },
        { r: 0.68, y: 1.12 },
        { r: 0.54, y: 1.56 },
        { r: 0.54, y: 1.88 },
        { r: 0.60, y: 2.02 },
      ],
      radialSegments: 60,
      wallThickness: 0.034,
      floorThickness: 0.05,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        if (isInner || y < 1.82) return baseR;
        const spout = Math.pow(Math.max(0, -Math.cos(theta)), 10) * 0.07 * ((y - 1.82) / 0.2);
        return baseR + spout;
      },
    }),
  );
  const coldCarafeMesh = new Mesh3D({
    label: 'coldImmersionCarafe',
    geometry: carafeGeo,
    material: glassMat,
    castShadow: false,
    receiveShadow: false,
    parent: root,
  });
  coldCarafeMesh.renderOrder = 6;

  // 2. Botanical Sea-Jade (`#0B7268`) Silicone Grip Collar + Sculpted Obsidian Handle
  const collarGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.555, y: 1.52 },
        { r: 0.575, y: 1.56 },
        { r: 0.575, y: 1.86 },
        { r: 0.555, y: 1.90 },
      ],
      radialSegments: 52,
      wallThickness: 0.025,
      floorThickness: 0.02,
    }),
  );
  new Mesh3D({
    label: 'coldJadeCollar',
    geometry: collarGeo,
    material: jadeMat,
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  const handleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.56, y: 1.76, z: 0 },
          { x: 0.96, y: 1.72, z: 0 },
          { x: 1.04, y: 1.18, z: 0 },
          { x: 0.98, y: 0.58, z: 0 },
          { x: 0.72, y: 0.48, z: 0 },
        ],
        8,
      ),
      radius: 0.052,
      ovalScale: 0.52,
      radialSegments: 14,
    }),
  );
  new Mesh3D({
    label: 'coldCarafeHandle',
    geometry: handleGeo,
    material: darkHandleMat,
    castShadow: true,
    parent: root,
  });

  // 3. Domed Sea-Jade Seal Lid + Brushed-Brass Perimeter Ring
  const lidGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.60, y: 1.98 },
        { r: 0.62, y: 2.04 },
        { r: 0.44, y: 2.14 },
        { r: 0.14, y: 2.18 },
        { r: 0, y: 2.18 },
      ],
      radialSegments: 48,
    }),
  );
  new Mesh3D({
    label: 'coldSealLid',
    geometry: lidGeo,
    material: jadeMat,
    castShadow: true,
    parent: root,
  });

  const lidBrassGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.605, tube: 0.015, radialSegments: 10, tubularSegments: 48 }),
  );
  new Mesh3D({
    label: 'coldLidBrassRing',
    geometry: lidBrassGeo,
    material: brassMat,
    position: { x: 0, y: 2.01, z: 0 },
    parent: root,
  });

  // 4. Suspended Fine Stainless-Mesh Immersion Filter Basket Core + Horizontal Mesh Ribs!
  const coreGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.30 },
        { r: 0.25, y: 0.30 },
        { r: 0.28, y: 0.40 },
        { r: 0.30, y: 1.88 },
        { r: 0.34, y: 1.94 },
      ],
      radialSegments: 40,
      wallThickness: 0.016,
      floorThickness: 0.02,
    }),
  );
  new Mesh3D({
    label: 'coldMeshFilterCore',
    geometry: coreGeo,
    material: meshSteelMat,
    parent: root,
  });

  for (const ry of [0.58, 0.92, 1.26, 1.60]) {
    const ribGeo = bag.trackGeo(
      new TorusGeometry({ radius: 0.302, tube: 0.01, radialSegments: 8, tubularSegments: 36 }),
    );
    new Mesh3D({
      label: `coldMeshRib_${ry}`,
      geometry: ribGeo,
      material: jadeMat,
      position: { x: 0, y: ry, z: 0 },
      parent: root,
    });
  }

  // Visible coarse dark-roast steeped coffee grounds packed inside stainless mesh basket!
  const groundsGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.33 },
        { r: 0.24, y: 0.33 },
        { r: 0.26, y: 1.18 },
        { r: 0, y: 1.18 },
      ],
      radialSegments: 32,
    }),
  );
  const groundsMat = makeSlurryMaterial(bag);
  const groundsMesh = new Mesh3D({
    label: 'coldCoarseGrounds',
    geometry: groundsGeo,
    material: groundsMat,
    visible: false,
    parent: root,
  });

  // 5. Steeped Cold-Brew Immersion Liquid filling the clear carafe (empty at 0.0g idle!)
  const liquidGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.58, y: 0 },
        { r: 0.70, y: 0.14 },
        { r: 0.71, y: 0.52 },
        { r: 0.64, y: 1.06 },
        { r: 0.54, y: 1.44 },
        { r: 0, y: 1.44 },
      ],
      radialSegments: 48,
    }),
  );
  const liquidMat = makeLiquidMaterial(bag, 0x1a0802);
  const liquidMesh = new Mesh3D({
    label: 'coldBrewLiquid',
    geometry: liquidGeo,
    material: liquidMat,
    position: { x: 0, y: 0.055, z: 0 },
    scale: { x: 1, y: 0.02, z: 1 },
    visible: false,
    parent: root,
  });

  return {
    methodId: 'cold',
    root,
    pourTargetLocal: { x: 0, y: 1.78, z: 0 },
    pourEnvelope: { topRimY: 2.18, rimOuterRadius: 0.76, rightExtentX: 1.07 },
    pourSpiralRadius: 0.12,
    steamOriginLocal: { x: 0, y: 2.2, z: 0 }, // Cold brew has zero steam (gated by tempC)
    usesGooseneckPour: false,
    beanjaminAnchor: { x: -1.52, z: 0.44, rotY: 0.36 },
    update(p) {
      const hasBrew =
        p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      groundsMesh.visible = hasBrew;
      liquidMesh.visible = hasBrew;
      if (hasBrew) {
        const wetness = Math.min(1, 0.35 + p.progress01 * 0.65);
        groundsMat.baseColor = computeCoffeeBedColor(p.roastLevel, wetness);
        const lvl = Math.max(0.04, Math.min(1, p.waterLevel01));
        liquidMesh.scale.set(1, Math.min(1, 0.10 + lvl * 0.90), 1);
        liquidMat.baseColor = computeLiquidColor(Math.min(1, 0.25 + p.progress01 * 0.75), true);
        if (liquidMat.emissive) {
          liquidMat.emissive.strength = 0.16 * (1 - Math.min(1, p.progress01) * 0.45);
        }
      }
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

/**
 * Factory creating the sculpted custom 3D vessel rig for any of the 25 canonical
 * `BrewMethodId` values (14 classic + live `'xbloom'` + 10 modern specialty brewers).
 */
export function createVesselRig(methodId: BrewMethodId): VesselRig {
  if (isModernSpecialtyMethod(methodId)) {
    return createModernSpecialtyVessel(methodId, espressoTigerCremaBit);
  }
  switch (methodId) {
    case 'xbloom':
      return createXBloomStudioVessel();
    case 'v60':
      return buildV60();
    case 'kalita':
      return buildKalita();
    case 'chemex':
      return buildChemex();
    case 'switch':
      return buildSwitch();
    case 'clever':
      return buildClever();
    case 'siphon':
      return buildSiphon();
    case 'aeropress':
      return buildAeroPress();
    case 'press':
      return buildFrenchPress();
    case 'moka':
      return buildMoka();
    case 'turkish':
      return buildTurkish();
    case 'phin':
      return buildPhin();
    case 'espresso':
      return buildEspresso();
    case 'drip':
      return buildDrip();
    case 'cold':
      return buildColdBrew();
  }
}
