/**
 * BeanTelligence — 10 Sculpted Modern Specialty Brewers (`@pixi/3d@0.2.1`)
 *
 * Authentic, zero-clone 3D product sculptures for `BT-128` (`15 -> 25` brewers):
 *  1. `orea_v4`          — Frosted matte body + 4-notch Open/Fast modular base + 185 wave paper
 *  2. `origami`          — 20 deep V-pleat Mino-yaki porcelain folds + grooved wood holder ring
 *  3. `april`            — Danish satin porcelain drum + 3 radial floor air-gap fins + inner air rings
 *  4. `fellow_stagg_x`   — Powder-coated obsidian vacuum double-wall cylinder + flared machined lip + brass dot
 *  5. `cafec_deep_27`    — Ultra-steep narrow 27° clear Tritan cone + 12 curved flower-petal ribs + tall bed
 *  6. `timemore_b75`     — 75° diamond-faceted clear PCTG crystal (`channelCount = 20`) + 10 star base ribs
 *  7. `nextlevel_pulsar` — Tall zero-bypass Tritan column + articulated side stopcock valve + 7-jet shower cap
 *  8. `ceado_hoop`       — Persimmon-Terracotta outer water-loop moat + central perforated radial tower
 *  9. `fellow_aiden`     — Matte-black superellipse architectural cube + hinged dual-shower lid + circular TFT dial
 * 10. `flair_58`         — Open-arch cast-aluminum lever press + walnut T-handle + live 0-12 bar gauge + naked 58mm crema
 */

import {
  Container3D,
  CubeGeometry,
  FlatMaterial,
  Material3D,
  Mesh3D,
  PlaneGeometry,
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
import { KILN_POP_PALETTE } from '../sceneTypes.ts';
import type { BrewMethodId, RoastLevel } from '../sceneTypes.ts';
import type { VesselRig } from './vesselFactory.ts';

export type ModernSpecialtyMethodId =
  | 'orea_v4'
  | 'origami'
  | 'april'
  | 'fellow_stagg_x'
  | 'cafec_deep_27'
  | 'timemore_b75'
  | 'nextlevel_pulsar'
  | 'ceado_hoop'
  | 'fellow_aiden'
  | 'flair_58'
  | 'philips5500';

/** Bespoke zero-clip camera AABBs for Philips 5500 LatteGo (`Pour` touchscreen + spouts / `Scale` Close-Up LatteGo + layered glass). */
export const PHILIPS_5500_CAMERA_BOUNDS = {
  pour: {
    minX: -0.92,
    maxX: 0.88,
    minY: 0.84,
    maxY: 2.34,
    minZ: -0.45,
    maxZ: 0.88,
  },
  scale: {
    minX: -0.84,
    maxX: 0.72,
    minY: 0.04,
    maxY: 2.16,
    minZ: 0.14,
    maxZ: 0.88,
  },
} as const;

/** Bespoke zero-clip camera AABBs for Fellow Aiden (`Bar` / `Pour` / `Scale` circular TFT macro). */
export const FELLOW_AIDEN_CAMERA_BOUNDS = {
  pour: {
    minX: -0.92,
    maxX: 0.92,
    minY: 1.06,
    maxY: 2.38,
    minZ: -0.78,
    maxZ: 0.86,
  },
  scale: {
    minX: -0.84,
    maxX: 0.82,
    minY: 0.04,
    maxY: 1.94,
    minZ: 0.05,
    maxZ: 0.88,
  },
} as const;

/** Bespoke zero-clip camera AABBs for Flair 58 Lever (`Bar` / `Pour` pressure gauge / `Scale` bottomless crema). */
export const FLAIR_58_CAMERA_BOUNDS = {
  pour: {
    minX: -0.92,
    maxX: 1.06,
    minY: 0.82,
    maxY: 2.62,
    minZ: -0.68,
    maxZ: 0.72,
  },
  scale: {
    minX: -0.68,
    maxX: 1.08,
    minY: -0.02,
    maxY: 1.24,
    minZ: -0.45,
    maxZ: 0.68,
  },
} as const;

class LocalResourceBag {
  readonly geometries: Array<{ destroy(destroyBuffers?: boolean): void }> = [];
  readonly materials: Array<{ destroy(): void }> = [];
  readonly textures: Array<{ destroy(destroySource?: boolean): void }> = [];
  readonly canvases: HTMLCanvasElement[] = [];

  trackGeo<T extends { destroy(destroyBuffers?: boolean): void }>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  trackMat<T extends { destroy(): void }>(m: T): T {
    this.materials.push(m);
    return m;
  }

  trackTex<T extends { destroy(destroySource?: boolean): void }>(t: T, canvas?: HTMLCanvasElement): T {
    this.textures.push(t);
    if (canvas) this.canvases.push(canvas);
    return t;
  }

  dispose(): void {
    for (const g of this.geometries) g.destroy(true);
    for (const m of this.materials) m.destroy();
    for (const t of this.textures) t.destroy(true);
    for (const c of this.canvases) {
      c.width = 0;
      c.height = 0;
    }
    this.geometries.length = 0;
    this.materials.length = 0;
    this.textures.length = 0;
    this.canvases.length = 0;
  }
}

function computeBedColor(roastLevel: RoastLevel, wetness01: number): number {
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

function computeCoffeeLiquidHex(progress01: number): number {
  const light = new Color(0x5c1f08);
  const rich = new Color(0x2d0b03);
  const t = Math.min(1, Math.max(0, progress01));
  return new Color([
    light.red + (rich.red - light.red) * t,
    light.green + (rich.green - light.green) * t,
    light.blue + (rich.blue - light.blue) * t,
  ]).toNumber();
}

function squircleRadius(theta: number, baseR: number, n = 8.5): number {
  const c = Math.abs(Math.cos(theta));
  const s = Math.abs(Math.sin(theta));
  const denom = Math.pow(Math.pow(c, n) + Math.pow(s, n), 1 / n);
  return baseR / Math.max(0.5, denom);
}

interface TastingServerHandle {
  readonly topY: number;
  readonly updateLiquid: (
    hasBrew: boolean,
    waterLevel01: number,
    progress01: number,
    isDripping: boolean,
    timeSec: number,
    reducedMotion: boolean,
  ) => void;
}

/**
 * Shared sculpted crystal-clear borosilicate tasting server (`y = 0..0.92`) with
 * translucent ruby-mahogany brewed coffee, gleaming wet amber meniscus rim ring,
 * and laminar extraction drip stream (strictly hidden at `0.0g IDLE`!).
 */
function buildCrystalTastingServer(
  parent: Container3D,
  bag: LocalResourceBag,
  dripOriginY = 0.94,
): TastingServerHandle {
  const topY = 0.92;
  const serverGlassMat = bag.trackMat(
    new Material3D({
      baseColor: 0xdff0f3,
      roughness: 0.03,
      metallic: 0.04,
      ior: 1.47,
      alphaMode: 'blend',
      alpha: 0.17,
      specular: { factor: 0.88, color: 0xffffff },
      clearcoat: { factor: 0.76, roughness: 0.04 },
    }),
  );
  const rimGlassMat = bag.trackMat(
    new Material3D({
      baseColor: 0xd7ebef,
      roughness: 0.07,
      metallic: 0.05,
      alphaMode: 'blend',
      alpha: 0.44,
      clearcoat: { factor: 0.95, roughness: 0.03 },
    }),
  );
  const liquidMat = bag.trackMat(
    new Material3D({
      baseColor: 0x3b1205,
      roughness: 0.24,
      metallic: 0,
      ior: 1.34,
      specular: { factor: 0.28, color: 0xe6a56e },
      emissive: { color: 0x3d1103, strength: 0.22 },
      clearcoat: { factor: 0.18, roughness: 0.18 },
    }),
  );
  const meniscusMat = bag.trackMat(
    new Material3D({
      baseColor: 0xc97b38,
      roughness: 0.08,
      metallic: 0.04,
      alphaMode: 'blend',
      alpha: 0.78,
      emissive: { color: 0x7c3410, strength: 0.35 },
      clearcoat: { factor: 0.90, roughness: 0.05 },
    }),
  );
  const dripMat = bag.trackMat(
    new Material3D({
      baseColor: 0x7c3310,
      roughness: 0.14,
      metallic: 0,
      alphaMode: 'blend',
      alpha: 0.88,
      emissive: { color: 0x481a06, strength: 0.32 },
      clearcoat: { factor: 0.72, roughness: 0.08 },
    }),
  );

  const serverGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.48, y: 0 },
        { r: 0.57, y: 0.08 },
        { r: 0.60, y: 0.26 },
        { r: 0.55, y: 0.54 },
        { r: 0.44, y: 0.82 },
        { r: 0.46, y: topY },
      ],
      radialSegments: 48,
      wallThickness: 0.026,
      floorThickness: 0.036,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        if (isInner || y < 0.78) return baseR;
        const spout = Math.pow(Math.max(0, -Math.cos(theta)), 6) * 0.048;
        return baseR + spout;
      },
    }),
  );
  const serverMesh = new Mesh3D({
    label: 'modernTastingServerGlass',
    geometry: serverGeo,
    material: serverGlassMat,
    castShadow: false,
    receiveShadow: false,
    parent,
  });
  serverMesh.renderOrder = 6;

  const rimGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.455, tube: 0.011, radialSegments: 10, tubularSegments: 44 }),
  );
  const rimMesh = new Mesh3D({
    label: 'modernTastingServerRim',
    geometry: rimGeo,
    material: rimGlassMat,
    position: { x: 0, y: topY - 0.008, z: 0 },
    castShadow: false,
    receiveShadow: false,
    parent,
  });
  rimMesh.renderOrder = 7;

  const handleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.44, y: 0.78, z: 0 },
          { x: 0.72, y: 0.74, z: 0 },
          { x: 0.78, y: 0.46, z: 0 },
          { x: 0.70, y: 0.18, z: 0 },
          { x: 0.56, y: 0.14, z: 0 },
        ],
        6,
      ),
      radius: 0.028,
      ovalScale: 0.65,
      radialSegments: 12,
    }),
  );
  const handleMesh = new Mesh3D({
    label: 'modernTastingServerHandle',
    geometry: handleGeo,
    material: serverGlassMat,
    castShadow: false,
    receiveShadow: false,
    parent,
  });
  handleMesh.renderOrder = 6;

  const liquidMaxH = 0.62;
  const liquidGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.036 },
        { r: 0.44, y: 0.036 },
        { r: 0.53, y: 0.14 },
        { r: 0.54, y: 0.34 },
        { r: 0.49, y: liquidMaxH },
        { r: 0, y: liquidMaxH },
      ],
      radialSegments: 36,
    }),
  );
  const liquidMesh = new Mesh3D({
    label: 'modernServerCoffeeLiquid',
    geometry: liquidGeo,
    material: liquidMat,
    visible: false,
    parent,
  });
  liquidMesh.renderOrder = 4;

  const meniscusGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.49, tube: 0.012, radialSegments: 8, tubularSegments: 36 }),
  );
  const meniscusMesh = new Mesh3D({
    label: 'modernServerCoffeeMeniscus',
    geometry: meniscusGeo,
    material: meniscusMat,
    visible: false,
    parent,
  });
  meniscusMesh.renderOrder = 5;

  const dripGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: dripOriginY, z: 0 },
        { x: 0, y: 0.14, z: 0 },
      ],
      radius: (t) => 0.012 - t * 0.003,
      radialSegments: 8,
    }),
  );
  const dripMesh = new Mesh3D({
    label: 'modernExtractionDripStream',
    geometry: dripGeo,
    material: dripMat,
    visible: false,
    parent,
  });
  dripMesh.renderOrder = 5;

  return {
    topY,
    updateLiquid(hasBrew, waterLevel01, progress01, isDripping, timeSec, reducedMotion) {
      liquidMesh.visible = hasBrew;
      meniscusMesh.visible = hasBrew;
      dripMesh.visible = hasBrew && isDripping;
      if (!hasBrew) return;
      const lvl = Math.max(0.06, Math.min(1, waterLevel01));
      const scaleY = Math.min(1, 0.10 + lvl * 0.90);
      liquidMesh.scale.set(1, scaleY, 1);
      liquidMat.baseColor = computeCoffeeLiquidHex(progress01);

      const topSurfaceY = 0.036 + (liquidMaxH - 0.036) * scaleY;
      const radiusFactor = 0.94 + Math.sin(scaleY * Math.PI * 0.72) * 0.14;
      meniscusMesh.position.y = topSurfaceY;
      meniscusMesh.scale.set(radiusFactor, 1, radiusFactor);

      if (dripMesh.visible) {
        const pulse = reducedMotion ? 1 : 0.86 + 0.22 * Math.sin(timeSec * 12);
        dripMesh.scale.set(pulse, 1, pulse);
      }
    },
  };
}

function makePaperFilterMat(bag: LocalResourceBag): Material3D {
  return bag.trackMat(
    new Material3D({
      baseColor: 0xf2e9d9,
      roughness: 0.92,
      metallic: 0,
      sheen: { color: 0xfff8ee, roughness: 0.76 },
    }),
  );
}

function makeSlurryMat(bag: LocalResourceBag): Material3D {
  return bag.trackMat(
    new Material3D({
      baseColor: KILN_POP_PALETTE.roastMedium,
      roughness: 0.58,
      metallic: 0,
      clearcoat: { factor: 0.20, roughness: 0.28 },
    }),
  );
}

function makeWalnutMat(bag: LocalResourceBag): Material3D {
  return bag.trackMat(
    new Material3D({
      baseColor: KILN_POP_PALETTE.walnut,
      roughness: 0.64,
      metallic: 0,
      ior: 1.38,
      specular: { factor: 0.24, color: 0xffead4 },
    }),
  );
}

function makeBrushedMetalMat(bag: LocalResourceBag, color: number, roughness = 0.24): Material3D {
  return bag.trackMat(
    new Material3D({
      baseColor: color,
      roughness,
      metallic: 0.92,
      anisotropy: { strength: 0.60, rotation: 0 },
    }),
  );
}

// ---------------------------------------------------------------------------
// 1. OREA V4 — Frosted Matte Translucent Body + 4-Notch Open/Fast Base + 185 Wave Paper
// ---------------------------------------------------------------------------
function buildOreaV4(): VesselRig {
  const bag = new LocalResourceBag();
  const root = new Container3D({ label: 'vessel_orea_v4' });
  const server = buildCrystalTastingServer(root, bag, 0.92);

  const frostedBodyMat = bag.trackMat(
    new Material3D({
      baseColor: 0xe8e5de,
      roughness: 0.42,
      metallic: 0,
      ior: 1.46,
      alphaMode: 'blend',
      alpha: 0.74,
      specular: { factor: 0.36, color: 0xffffff },
    }),
  );
  const darkBaseMat = bag.trackMat(
    new Material3D({
      baseColor: 0x1e2226,
      roughness: 0.66,
      metallic: 0.12,
      specular: { factor: 0.24 },
    }),
  );

  // Interchangeable matte-black 4-notch Open/Fast modular base ring (`y = 0.89..1.00`)
  const baseGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.22, y: 0.89 },
        { r: 0.50, y: 0.89 },
        { r: 0.52, y: 0.95 },
        { r: 0.40, y: 1.00 },
        { r: 0.22, y: 1.00 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, y, baseR) => {
        if (y > 0.98) return baseR;
        const notch = Math.pow(Math.max(0, Math.cos(theta * 4)), 8);
        return baseR - notch * 0.045;
      },
    }),
  );
  new Mesh3D({ label: 'oreaV4ModularBase', geometry: baseGeo, material: darkBaseMat, castShadow: true, receiveShadow: true, parent: root });

  // Frosted matte geometric 70° body (`y = 0.97..1.70`, top diameter ~98mm -> R 0.49)
  const bodyGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.30, y: 0.97 },
        { r: 0.33, y: 1.04 },
        { r: 0.48, y: 1.66 },
        { r: 0.495, y: 1.70 },
      ],
      radialSegments: 56,
      wallThickness: 0.028,
      floorThickness: 0.018,
    }),
  );
  const bodyMesh = new Mesh3D({ label: 'oreaV4FrostedBody', geometry: bodyGeo, material: frostedBodyMat, castShadow: true, receiveShadow: true, parent: root });
  bodyMesh.renderOrder = 6;

  // Flat-bottom 185 scalloped wave paper nested cleanly inside frosted shell
  const waveCount = 20;
  const filterGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 1.01 },
        { r: 0.27, y: 1.01 },
        { r: 0.43, y: 1.64 },
        { r: 0.45, y: 1.73 },
      ],
      radialSegments: 80,
      wallThickness: 0.008,
      modulateRadius: (theta, _v, y, baseR) =>
        y > 1.06 ? baseR + Math.sin(theta * waveCount) * 0.013 : baseR,
    }),
  );
  new Mesh3D({ label: 'oreaV4WaveFilter', geometry: filterGeo, material: makePaperFilterMat(bag), parent: root });

  const slurry = createDeformableDiscGeometry({ radius: 0.32, rings: 8, radialSegments: 28 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMat(bag);
  const slurryMesh = new Mesh3D({
    label: 'oreaV4CoffeeBed',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 1.24, z: 0 },
    visible: false,
    parent: root,
  });

  return {
    methodId: 'orea_v4',
    root,
    pourTargetLocal: { x: 0, y: 1.56, z: 0 },
    pourEnvelope: { topRimY: 1.73, rimOuterRadius: 0.50, rightExtentX: 0.78 },
    pourSpiralRadius: 0.16,
    steamOriginLocal: { x: 0, y: 1.78, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.42, z: 0.34, rotY: 0.38 },
    update(p) {
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const isDripping = p.phase === 'pour' || p.phase === 'drawdown' || p.phase === 'bloom';
      server.updateLiquid(hasBrew, p.waterLevel01, p.progress01, isDripping, p.timeSec, p.reducedMotion);
      slurryMesh.visible = hasBrew;
      if (hasBrew) {
        slurryMat.baseColor = computeBedColor(p.roastLevel, 0.35 + p.progress01 * 0.65);
        slurryMesh.position.y = 1.22 + Math.min(0.24, p.bloom01 * 0.12 + p.pourFlow01 * 0.12);
        updateDeformableSlurryDisc(slurry, {
          timeSec: p.timeSec,
          bloom01: p.bloom01,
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

// ---------------------------------------------------------------------------
// 2. ORIGAMI DRIPPER (Size M) — 20 Deep V-Pleat Mino Porcelain Folds + Grooved Wood Ring
// ---------------------------------------------------------------------------
function buildOrigami(): VesselRig {
  const bag = new LocalResourceBag();
  const root = new Container3D({ label: 'vessel_origami' });
  const server = buildCrystalTastingServer(root, bag, 0.92);

  const porcelainMat = bag.trackMat(
    new Material3D({
      baseColor: 0xf7f4ee,
      roughness: 0.54,
      metallic: 0,
      ior: 1.44,
      specular: { factor: 0.28, color: 0xffffff },
    }),
  );
  const woodRingMat = makeWalnutMat(bag);

  // Grooved wooden holder ring (`Ø 120mm -> R 0.60`, `H 18mm -> y = 0.90..1.08`, inner `Ø 57mm -> R 0.29`)
  const holderGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.29, y: 0.90 },
        { r: 0.58, y: 0.90 },
        { r: 0.60, y: 0.94 },
        { r: 0.60, y: 1.04 },
        { r: 0.57, y: 1.08 },
        { r: 0.31, y: 1.08 },
        { r: 0.29, y: 1.00 },
      ],
      radialSegments: 64,
    }),
  );
  new Mesh3D({ label: 'origamiWoodenHolderRing', geometry: holderGeo, material: woodRingMat, castShadow: true, receiveShadow: true, parent: root });

  // Iconic 20 deep triangular V-pleat porcelain cone (`pleatCount = 20`, `radialSegments: 160`, Size M `138x87mm`)
  const pleatCount = 20;
  const origamiGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.14, y: 0.94 },
        { r: 0.26, y: 1.12 },
        { r: 0.44, y: 1.42 },
        { r: 0.62, y: 1.74 },
        { r: 0.67, y: 1.82 },
      ],
      radialSegments: 160,
      wallThickness: 0.026,
      modulateRadius: (theta, v, _y, baseR) => {
        const phase = ((theta * pleatCount) / (Math.PI * 2)) % 1;
        const tri = 1 - Math.abs(phase * 2 - 1) * 2; // Sharp triangular accordion fold [-1..+1]
        const amp = 0.018 + v * 0.042;
        return baseR + tri * amp;
      },
    }),
  );
  new Mesh3D({ label: 'origami20PleatPorcelain', geometry: origamiGeo, material: porcelainMat, castShadow: true, receiveShadow: true, parent: root });

  // Nestled white conical paper filter inside the 20 porcelain folds
  const filterGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.03, y: 1.02 },
        { r: 0.34, y: 1.44 },
        { r: 0.57, y: 1.78 },
        { r: 0.60, y: 1.86 },
      ],
      radialSegments: 48,
      wallThickness: 0.008,
    }),
  );
  new Mesh3D({ label: 'origamiConeFilter', geometry: filterGeo, material: makePaperFilterMat(bag), parent: root });

  const slurry = createDeformableDiscGeometry({ radius: 0.36, rings: 8, radialSegments: 28 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMat(bag);
  const slurryMesh = new Mesh3D({
    label: 'origamiCoffeeBed',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 1.42, z: 0 },
    visible: false,
    parent: root,
  });

  return {
    methodId: 'origami',
    root,
    pourTargetLocal: { x: 0, y: 1.66, z: 0 },
    pourEnvelope: { topRimY: 1.86, rimOuterRadius: 0.70, rightExtentX: 0.78 },
    pourSpiralRadius: 0.22,
    steamOriginLocal: { x: 0, y: 1.90, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.46, z: 0.34, rotY: 0.38 },
    update(p) {
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const isDripping = p.phase === 'pour' || p.phase === 'drawdown' || p.phase === 'bloom';
      server.updateLiquid(hasBrew, p.waterLevel01, p.progress01, isDripping, p.timeSec, p.reducedMotion);
      slurryMesh.visible = hasBrew;
      if (hasBrew) {
        slurryMat.baseColor = computeBedColor(p.roastLevel, 0.35 + p.progress01 * 0.65);
        slurryMesh.position.y = 1.40 + Math.min(0.22, p.bloom01 * 0.12 + p.pourFlow01 * 0.10);
        updateDeformableSlurryDisc(slurry, {
          timeSec: p.timeSec,
          bloom01: p.bloom01,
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

// ---------------------------------------------------------------------------
// 3. APRIL BREWER (Porcelain) — Soft-Shouldered Flat-Bottom + 3 Raised Floor Air-Vent Fins
// ---------------------------------------------------------------------------
function buildApril(): VesselRig {
  const bag = new LocalResourceBag();
  const root = new Container3D({ label: 'vessel_april' });
  const server = buildCrystalTastingServer(root, bag, 0.92);

  const danishPorcelainMat = bag.trackMat(
    new Material3D({
      baseColor: 0xf4f0e8,
      roughness: 0.60,
      metallic: 0,
      ior: 1.42,
      specular: { factor: 0.24, color: 0xfffaf2 },
    }),
  );
  const unglazedFootMat = bag.trackMat(
    new Material3D({
      baseColor: 0xe3dbd0,
      roughness: 0.88,
      metallic: 0,
      specular: { factor: 0.10 },
    }),
  );

  // Soft-shouldered Danish porcelain body (`110mm` top -> R 0.54, `67mm` tall -> y = 0.92..1.60)
  // with 3 subtle concentric interior air-channel rings!
  const bodyGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.30, y: 0.94 },
        { r: 0.42, y: 0.98 },
        { r: 0.49, y: 1.14 },
        { r: 0.53, y: 1.38 },
        { r: 0.54, y: 1.56 },
        { r: 0.53, y: 1.60 },
      ],
      radialSegments: 64,
      wallThickness: 0.036,
      floorThickness: 0.026,
      modulateRadius: (_theta, _v, y, baseR, isInner) => {
        if (!isInner || y < 1.08 || y > 1.52) return baseR;
        return baseR - Math.pow(Math.max(0, Math.sin((y - 1.08) * 28)), 4) * 0.014;
      },
    }),
  );
  new Mesh3D({ label: 'aprilPorcelainBody', geometry: bodyGeo, material: danishPorcelainMat, castShadow: true, receiveShadow: true, parent: root });

  // Matte unglazed bisque foot ring seated on server rim
  const footGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.28, y: 0.90 },
        { r: 0.46, y: 0.90 },
        { r: 0.46, y: 0.95 },
        { r: 0.28, y: 0.95 },
      ],
      radialSegments: 48,
    }),
  );
  new Mesh3D({ label: 'aprilUnglazedFoot', geometry: footGeo, material: unglazedFootMat, castShadow: true, parent: root });

  // Signature 3 raised radial floor air-gap support fins (`120°` apart) elevating flat filter off floor!
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.35;
    const finGeo = bag.trackGeo(
      createTubeAlongCurveGeometry({
        path: [
          { x: Math.cos(a) * 0.09, y: 0.99, z: Math.sin(a) * 0.09 },
          { x: Math.cos(a) * 0.31, y: 0.99, z: Math.sin(a) * 0.31 },
        ],
        radius: 0.018,
        ovalScale: 0.65,
        radialSegments: 8,
      }),
    );
    new Mesh3D({ label: `aprilAirVentFin_${i}`, geometry: finGeo, material: danishPorcelainMat, parent: root });
  }

  // Flat-bottom scalloped paper filter perched slightly above the 3 air-vent fins
  const waveCount = 20;
  const filterGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 1.02 },
        { r: 0.32, y: 1.02 },
        { r: 0.46, y: 1.56 },
        { r: 0.48, y: 1.64 },
      ],
      radialSegments: 72,
      wallThickness: 0.008,
      modulateRadius: (theta, _v, y, baseR) =>
        y > 1.08 ? baseR + Math.sin(theta * waveCount) * 0.014 : baseR,
    }),
  );
  new Mesh3D({ label: 'aprilWaveFilter', geometry: filterGeo, material: makePaperFilterMat(bag), parent: root });

  const slurry = createDeformableDiscGeometry({ radius: 0.35, rings: 8, radialSegments: 28 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMat(bag);
  const slurryMesh = new Mesh3D({
    label: 'aprilCoffeeBed',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 1.24, z: 0 },
    visible: false,
    parent: root,
  });

  return {
    methodId: 'april',
    root,
    pourTargetLocal: { x: 0, y: 1.48, z: 0 },
    pourEnvelope: { topRimY: 1.64, rimOuterRadius: 0.54, rightExtentX: 0.78 },
    pourSpiralRadius: 0.17,
    steamOriginLocal: { x: 0, y: 1.68, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.42, z: 0.34, rotY: 0.38 },
    update(p) {
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const isDripping = p.phase === 'pour' || p.phase === 'drawdown' || p.phase === 'bloom';
      server.updateLiquid(hasBrew, p.waterLevel01, p.progress01, isDripping, p.timeSec, p.reducedMotion);
      slurryMesh.visible = hasBrew;
      if (hasBrew) {
        slurryMat.baseColor = computeBedColor(p.roastLevel, 0.35 + p.progress01 * 0.65);
        slurryMesh.position.y = 1.22 + Math.min(0.22, p.bloom01 * 0.11 + p.pourFlow01 * 0.11);
        updateDeformableSlurryDisc(slurry, {
          timeSec: p.timeSec,
          bloom01: p.bloom01,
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

// ---------------------------------------------------------------------------
// 4. FELLOW STAGG [X] — Vacuum Double-Wall Matte-Black Steel + Flared Machined Lip + Brass Dot
// ---------------------------------------------------------------------------
function buildFellowStaggX(): VesselRig {
  const bag = new LocalResourceBag();
  const root = new Container3D({ label: 'vessel_fellow_stagg_x' });
  const server = buildCrystalTastingServer(root, bag, 0.91);

  const obsidianSteelMat = bag.trackMat(
    new Material3D({
      baseColor: 0x1b1e21,
      roughness: 0.64,
      metallic: 0.14,
      ior: 1.42,
      specular: { factor: 0.32, color: 0xf4f6f8 },
    }),
  );
  const machinedSteelMat = makeBrushedMetalMat(bag, 0xc8cfd5, 0.22);
  const brassDotMat = makeBrushedMetalMat(bag, KILN_POP_PALETTE.brushedBrass, 0.24);

  // Double-wall vacuum cylinder (`111mm` rim -> R 0.555, `83mm` tall -> y = 0.91..1.74) with flared lip!
  const bodyGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.28, y: 0.91 },
        { r: 0.46, y: 0.91 },
        { r: 0.48, y: 0.96 },
        { r: 0.50, y: 1.56 },
        { r: 0.555, y: 1.71 },
        { r: 0.545, y: 1.74 },
      ],
      radialSegments: 64,
      wallThickness: 0.068,
      floorThickness: 0.032,
    }),
  );
  new Mesh3D({ label: 'staggXVacuumCylinder', geometry: bodyGeo, material: obsidianSteelMat, castShadow: true, receiveShadow: true, parent: root });

  // Brushed stainless machined top inner rim reveal
  const rimGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.505, tube: 0.012, radialSegments: 10, tubularSegments: 52 }),
  );
  new Mesh3D({ label: 'staggXMachinedRim', geometry: rimGeo, material: machinedSteelMat, position: { x: 0, y: 1.735, z: 0 }, parent: root });

  // Signature tiny warm brushed-brass Fellow ratio-aid dot badge on lower front wall
  const dotGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.018, tube: 0.009, radialSegments: 8, tubularSegments: 16 }),
  );
  new Mesh3D({
    label: 'staggXRatioBrassDot',
    geometry: dotGeo,
    material: brassDotMat,
    position: { x: 0, y: 1.14, z: 0.495 },
    rotation: { x: Math.PI / 2, y: 0, z: 0 },
    parent: root,
  });

  // White fluted Stagg X filter peeking cleanly just above the vacuum rim
  const waveCount = 24;
  const filterGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.98 },
        { r: 0.28, y: 0.98 },
        { r: 0.41, y: 1.66 },
        { r: 0.44, y: 1.77 },
      ],
      radialSegments: 84,
      wallThickness: 0.008,
      modulateRadius: (theta, _v, y, baseR) =>
        y > 1.04 ? baseR + Math.sin(theta * waveCount) * 0.013 : baseR,
    }),
  );
  new Mesh3D({ label: 'staggXWaveFilter', geometry: filterGeo, material: makePaperFilterMat(bag), parent: root });

  const slurry = createDeformableDiscGeometry({ radius: 0.32, rings: 8, radialSegments: 28 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMat(bag);
  const slurryMesh = new Mesh3D({
    label: 'staggXCoffeeBed',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 1.28, z: 0 },
    visible: false,
    parent: root,
  });

  return {
    methodId: 'fellow_stagg_x',
    root,
    pourTargetLocal: { x: 0, y: 1.62, z: 0 },
    pourEnvelope: { topRimY: 1.77, rimOuterRadius: 0.56, rightExtentX: 0.78 },
    pourSpiralRadius: 0.15,
    steamOriginLocal: { x: 0, y: 1.82, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.42, z: 0.34, rotY: 0.38 },
    update(p) {
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const isDripping = p.phase === 'pour' || p.phase === 'drawdown' || p.phase === 'bloom';
      server.updateLiquid(hasBrew, p.waterLevel01, p.progress01, isDripping, p.timeSec, p.reducedMotion);
      slurryMesh.visible = hasBrew;
      if (hasBrew) {
        slurryMat.baseColor = computeBedColor(p.roastLevel, 0.35 + p.progress01 * 0.65);
        slurryMesh.position.y = 1.26 + Math.min(0.26, p.bloom01 * 0.13 + p.pourFlow01 * 0.13);
        updateDeformableSlurryDisc(slurry, {
          timeSec: p.timeSec,
          bloom01: p.bloom01,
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

// ---------------------------------------------------------------------------
// 5. CAFEC FLOWER DEEP 27 — Ultra-Steep 27° Narrow Clear Tritan Cone + 12 Flower Ribs
// ---------------------------------------------------------------------------
function buildCafecDeep27(): VesselRig {
  const bag = new LocalResourceBag();
  const root = new Container3D({ label: 'vessel_cafec_deep_27' });
  const server = buildCrystalTastingServer(root, bag, 0.92);

  const tritanConeMat = bag.trackMat(
    new Material3D({
      baseColor: 0xeaf4f7,
      roughness: 0.05,
      metallic: 0.04,
      ior: 1.50,
      alphaMode: 'blend',
      alpha: 0.28,
      specular: { factor: 0.92, color: 0xffffff },
      clearcoat: { factor: 0.80, roughness: 0.04 },
    }),
  );
  const tritanCollarMat = bag.trackMat(
    new Material3D({
      baseColor: 0xdcebf0,
      roughness: 0.12,
      metallic: 0.04,
      alphaMode: 'blend',
      alpha: 0.42,
      clearcoat: { factor: 0.72, roughness: 0.06 },
    }),
  );

  // Base stabilizer flange resting on server (`Ø 67mm` collar -> R 0.48)
  const collarGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.11, y: 0.91 },
        { r: 0.49, y: 0.91 },
        { r: 0.50, y: 0.95 },
        { r: 0.47, y: 0.97 },
        { r: 0.13, y: 0.97 },
      ],
      radialSegments: 48,
    }),
  );
  const collarMesh = new Mesh3D({ label: 'deep27BaseCollar', geometry: collarGeo, material: tritanCollarMat, parent: root });
  collarMesh.renderOrder = 6;

  // Dramatic tall ultra-steep 27° champagne-flute cone (`120mm` tall -> y = 0.92..2.08)
  // with 12 curved organic flower-petal inner ribs (`theta * 12 + y * 5.2`)!
  const petalCount = 12;
  const coneGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.11, y: 0.92 },
        { r: 0.18, y: 1.24 },
        { r: 0.27, y: 1.58 },
        { r: 0.37, y: 1.88 },
        { r: 0.50, y: 2.05 },
        { r: 0.52, y: 2.08 },
      ],
      radialSegments: 72,
      wallThickness: 0.022,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        if (!isInner || y < 0.98 || y > 1.98) return baseR;
        const petal = Math.pow(0.5 + 0.5 * Math.sin(theta * petalCount + y * 5.2), 2);
        return baseR - petal * 0.018;
      },
    }),
  );
  const coneMesh = new Mesh3D({ label: 'deep27CrystalCone', geometry: coneGeo, material: tritanConeMat, castShadow: false, parent: root });
  coneMesh.renderOrder = 7;

  // Tall narrow pointed single-cup cone filter
  const filterGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.02, y: 1.00 },
        { r: 0.16, y: 1.38 },
        { r: 0.31, y: 1.82 },
        { r: 0.45, y: 2.09 },
      ],
      radialSegments: 44,
      wallThickness: 0.007,
    }),
  );
  const filterMesh = new Mesh3D({ label: 'deep27PointedFilter', geometry: filterGeo, material: makePaperFilterMat(bag), parent: root });
  filterMesh.renderOrder = 5;

  // Deep tall narrow coffee column visibly rising through the 27° Tritan cone wall!
  const deepBedMat = makeSlurryMat(bag);
  const deepColumnGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 1.04 },
        { r: 0.08, y: 1.12 },
        { r: 0.22, y: 1.62 },
        { r: 0, y: 1.62 },
      ],
      radialSegments: 28,
    }),
  );
  const deepColumnMesh = new Mesh3D({
    label: 'deep27TallCoffeeColumn',
    geometry: deepColumnGeo,
    material: deepBedMat,
    visible: false,
    parent: root,
  });
  deepColumnMesh.renderOrder = 4;

  const slurry = createDeformableDiscGeometry({ radius: 0.22, rings: 7, radialSegments: 24 });
  bag.trackGeo(slurry.geometry);
  const slurryMesh = new Mesh3D({
    label: 'deep27TopSlurry',
    geometry: slurry.geometry,
    material: deepBedMat,
    position: { x: 0, y: 1.64, z: 0 },
    visible: false,
    parent: root,
  });
  slurryMesh.renderOrder = 5;

  return {
    methodId: 'cafec_deep_27',
    root,
    pourTargetLocal: { x: 0, y: 1.94, z: 0 },
    pourEnvelope: { topRimY: 2.10, rimOuterRadius: 0.52, rightExtentX: 0.78 },
    pourSpiralRadius: 0.07, // Tight center-pour micro-target for 27° narrow cone!
    steamOriginLocal: { x: 0, y: 2.14, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.44, z: 0.34, rotY: 0.38 },
    update(p) {
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const isDripping = p.phase === 'pour' || p.phase === 'drawdown' || p.phase === 'bloom';
      server.updateLiquid(hasBrew, p.waterLevel01, p.progress01, isDripping, p.timeSec, p.reducedMotion);
      deepColumnMesh.visible = hasBrew;
      slurryMesh.visible = hasBrew;
      if (hasBrew) {
        deepBedMat.baseColor = computeBedColor(p.roastLevel, 0.35 + p.progress01 * 0.65);
        const colRise = 0.72 + Math.min(0.42, p.bloom01 * 0.22 + p.pourFlow01 * 0.20);
        deepColumnMesh.scale.set(1, colRise, 1);
        slurryMesh.position.y = 1.48 + (colRise - 0.72) * 0.62;
        updateDeformableSlurryDisc(slurry, {
          timeSec: p.timeSec,
          bloom01: p.bloom01,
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

// ---------------------------------------------------------------------------
// 6. TIMEMORE CRYSTAL EYE B75 — 75° Diamond-Faceted Crystal (`channelCount = 20`) + 10 Star Ribs
// ---------------------------------------------------------------------------
function buildTimemoreB75(): VesselRig {
  const bag = new LocalResourceBag();
  const root = new Container3D({ label: 'vessel_timemore_b75' });
  const server = buildCrystalTastingServer(root, bag, 0.91);

  const crystalMat = bag.trackMat(
    new Material3D({
      baseColor: 0xe6f3f8,
      roughness: 0.04,
      metallic: 0.05,
      ior: 1.52,
      alphaMode: 'blend',
      alpha: 0.30,
      specular: { factor: 0.98, color: 0xffffff },
      clearcoat: { factor: 0.88, roughness: 0.03 },
    }),
  );

  // Wide crystal base flange (`Ø 98mm` -> R 0.50, y = 0.91..0.96)
  const baseDiscGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.24, y: 0.91 },
        { r: 0.50, y: 0.91 },
        { r: 0.50, y: 0.96 },
        { r: 0.26, y: 0.96 },
      ],
      radialSegments: 60,
    }),
  );
  const baseMesh = new Mesh3D({ label: 'b75CrystalFlange', geometry: baseDiscGeo, material: crystalMat, parent: root });
  baseMesh.renderOrder = 6;

  // Diamond-faceted 75° flat-bottom crystal wall (`72mm` tall -> y = 0.95..1.66, `channelCount = 20` sharp prisms!)
  const channelCount = 20;
  const basketGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.30, y: 0.95 },
        { r: 0.34, y: 1.06 },
        { r: 0.42, y: 1.38 },
        { r: 0.46, y: 1.63 },
        { r: 0.47, y: 1.66 },
      ],
      radialSegments: 120,
      wallThickness: 0.024,
      modulateRadius: (theta, _v, y, baseR) => {
        if (y < 0.99) return baseR;
        const facet = Math.abs((((theta * channelCount) / (Math.PI * 2)) % 1) * 2 - 1);
        return baseR + (facet - 0.5) * 0.026;
      },
    }),
  );
  const basketMesh = new Mesh3D({ label: 'b75FacetedCrystalWall', geometry: basketGeo, material: crystalMat, parent: root });
  basketMesh.renderOrder = 7;

  // 10 radial star floor support spokes inside flat base
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const spokeGeo = bag.trackGeo(
      createTubeAlongCurveGeometry({
        path: [
          { x: Math.cos(a) * 0.07, y: 0.97, z: Math.sin(a) * 0.07 },
          { x: Math.cos(a) * 0.27, y: 0.97, z: Math.sin(a) * 0.27 },
        ],
        radius: 0.010,
        radialSegments: 6,
      }),
    );
    const spokeMesh = new Mesh3D({ label: `b75StarSpoke_${i}`, geometry: spokeGeo, material: crystalMat, parent: root });
    spokeMesh.renderOrder = 6;
  }

  // Scalloped Kalita 155 wave filter seated cleanly on the 10 star ribs
  const waveCount = 20;
  const filterGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.99 },
        { r: 0.27, y: 0.99 },
        { r: 0.40, y: 1.60 },
        { r: 0.42, y: 1.69 },
      ],
      radialSegments: 80,
      wallThickness: 0.008,
      modulateRadius: (theta, _v, y, baseR) =>
        y > 1.05 ? baseR + Math.sin(theta * waveCount) * 0.012 : baseR,
    }),
  );
  const filterMesh = new Mesh3D({ label: 'b75WaveFilter', geometry: filterGeo, material: makePaperFilterMat(bag), parent: root });
  filterMesh.renderOrder = 5;

  const slurry = createDeformableDiscGeometry({ radius: 0.30, rings: 8, radialSegments: 28 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMat(bag);
  const slurryMesh = new Mesh3D({
    label: 'b75CoffeeBed',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 1.22, z: 0 },
    visible: false,
    parent: root,
  });
  slurryMesh.renderOrder = 5;

  return {
    methodId: 'timemore_b75',
    root,
    pourTargetLocal: { x: 0, y: 1.54, z: 0 },
    pourEnvelope: { topRimY: 1.69, rimOuterRadius: 0.50, rightExtentX: 0.78 },
    pourSpiralRadius: 0.15,
    steamOriginLocal: { x: 0, y: 1.74, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.42, z: 0.34, rotY: 0.38 },
    update(p) {
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const isDripping = p.phase === 'pour' || p.phase === 'drawdown' || p.phase === 'bloom';
      server.updateLiquid(hasBrew, p.waterLevel01, p.progress01, isDripping, p.timeSec, p.reducedMotion);
      slurryMesh.visible = hasBrew;
      if (hasBrew) {
        slurryMat.baseColor = computeBedColor(p.roastLevel, 0.35 + p.progress01 * 0.65);
        slurryMesh.position.y = 1.20 + Math.min(0.22, p.bloom01 * 0.11 + p.pourFlow01 * 0.11);
        updateDeformableSlurryDisc(slurry, {
          timeSec: p.timeSec,
          bloom01: p.bloom01,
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

// ---------------------------------------------------------------------------
// 7. NEXTLEVEL PULSAR — Clear Zero-Bypass Column + Side Stopcock Valve Lever + 7-Jet Shower Cap
// ---------------------------------------------------------------------------
function buildNextLevelPulsar(): VesselRig {
  const bag = new LocalResourceBag();
  const root = new Container3D({ label: 'vessel_nextlevel_pulsar' });
  const server = buildCrystalTastingServer(root, bag, 0.91);

  const matteSlateMat = bag.trackMat(
    new Material3D({
      baseColor: 0x22262a,
      roughness: 0.62,
      metallic: 0.10,
      specular: { factor: 0.26 },
    }),
  );
  const clearColumnMat = bag.trackMat(
    new Material3D({
      baseColor: 0xeaf5f8,
      roughness: 0.04,
      metallic: 0.04,
      ior: 1.49,
      alphaMode: 'blend',
      alpha: 0.22,
      specular: { factor: 0.92, color: 0xffffff },
      clearcoat: { factor: 0.80, roughness: 0.04 },
    }),
  );
  const valveAccentMat = bag.trackMat(
    new Material3D({
      baseColor: KILN_POP_PALETTE.coralTangerine,
      roughness: 0.44,
      metallic: 0.08,
      emissive: { color: 0x5c1d0a, strength: 0.22 },
    }),
  );
  const waterColMat = bag.trackMat(
    new Material3D({
      baseColor: 0x62240b,
      roughness: 0.18,
      metallic: 0,
      alphaMode: 'blend',
      alpha: 0.56,
      clearcoat: { factor: 0.55, roughness: 0.08 },
    }),
  );
  const showerJetMat = bag.trackMat(
    new Material3D({
      baseColor: 0xa8e0f8,
      roughness: 0.05,
      alphaMode: 'blend',
      alpha: 0.78,
      emissive: { color: 0xdff5ff, strength: 0.35 },
    }),
  );

  // Matte-charcoal stepped valve base plate (`Ø 100mm -> R 0.50`, y = 0.90..1.05)
  const baseGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.12, y: 0.90 },
        { r: 0.50, y: 0.90 },
        { r: 0.50, y: 0.97 },
        { r: 0.43, y: 1.05 },
        { r: 0.36, y: 1.05 },
      ],
      radialSegments: 48,
    }),
  );
  new Mesh3D({ label: 'pulsarValveBase', geometry: baseGeo, material: matteSlateMat, castShadow: true, receiveShadow: true, parent: root });

  // Articulated side stopcock valve lever (`0°` horizontal = CLOSED steep; `90°` vertical = OPEN drawdown!)
  const valvePivot = new Container3D({
    label: 'pulsarStopcockValvePivot',
    position: { x: 0.46, y: 0.96, z: 0.06 },
    parent: root,
  });
  const valveStemGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: -0.05, y: 0, z: 0 },
        { x: 0.08, y: 0, z: 0 },
      ],
      radius: 0.022,
      radialSegments: 10,
    }),
  );
  const valveBladeGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0.08, y: 0, z: -0.075 },
        { x: 0.08, y: 0, z: 0.095 },
      ],
      radius: 0.019,
      ovalScale: 0.55,
      radialSegments: 10,
    }),
  );
  new Mesh3D({ label: 'pulsarValveStem', geometry: valveStemGeo, material: matteSlateMat, parent: valvePivot });
  new Mesh3D({ label: 'pulsarValveLeverBlade', geometry: valveBladeGeo, material: valveAccentMat, castShadow: true, parent: valvePivot });

  // Tall zero-bypass straight vertical clear Tritan cylinder (`H 127mm -> y = 1.04..2.12`, R 0.39)
  const colGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.38, y: 1.04 },
        { r: 0.39, y: 1.08 },
        { r: 0.39, y: 2.10 },
        { r: 0.41, y: 2.13 },
      ],
      radialSegments: 52,
      wallThickness: 0.022,
    }),
  );
  const colMesh = new Mesh3D({ label: 'pulsarZeroBypassColumn', geometry: colGeo, material: clearColumnMat, parent: root });
  colMesh.renderOrder = 7;

  // 3 embossed ml gradation rings around clear zero-bypass tube
  const gradRingMat = bag.trackMat(
    new Material3D({ baseColor: 0xffffff, roughness: 0.5, alphaMode: 'blend', alpha: 0.36 }),
  );
  for (let i = 0; i < 3; i++) {
    const ringGeo = bag.trackGeo(
      new TorusGeometry({ radius: 0.394, tube: 0.0045, radialSegments: 6, tubularSegments: 40 }),
    );
    const ringMesh = new Mesh3D({
      label: `pulsarMlRing_${i}`,
      geometry: ringGeo,
      material: gradRingMat,
      position: { x: 0, y: 1.32 + i * 0.26, z: 0 },
      parent: root,
    });
    ringMesh.renderOrder = 8;
  }

  // Removable matte-charcoal perforated dispersion shower cap perched on top rim (`y = 2.08..2.22`)
  const capGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.35, y: 2.06 },
        { r: 0.42, y: 2.09 },
        { r: 0.43, y: 2.21 },
        { r: 0.40, y: 2.23 },
        { r: 0.33, y: 2.12 },
        { r: 0, y: 2.12 },
      ],
      radialSegments: 48,
      wallThickness: 0.020,
    }),
  );
  new Mesh3D({ label: 'pulsarDispersionShowerCap', geometry: capGeo, material: matteSlateMat, castShadow: true, receiveShadow: true, parent: root });

  // 7 fine vertical shower droplets raining cleanly from dispersion screen onto coffee bed during pour!
  const showerGroup = new Container3D({ label: 'pulsarShowerRain', visible: false, parent: root });
  const jetOffsets: ReadonlyArray<[number, number]> = [
    [0, 0],
    [0.16, 0],
    [-0.16, 0],
    [0.08, 0.14],
    [-0.08, 0.14],
    [0.08, -0.14],
    [-0.08, -0.14],
  ];
  for (let i = 0; i < jetOffsets.length; i++) {
    const [jx, jz] = jetOffsets[i];
    const jetGeo = bag.trackGeo(
      createTubeAlongCurveGeometry({
        path: [
          { x: jx, y: 2.06, z: jz },
          { x: jx, y: 1.32, z: jz },
        ],
        radius: 0.007,
        radialSegments: 6,
      }),
    );
    const jetMesh = new Mesh3D({ label: `pulsarShowerJet_${i}`, geometry: jetGeo, material: showerJetMat, parent: showerGroup });
    jetMesh.renderOrder = 6;
  }

  // Flat circular zero-bypass paper disc + flat coffee bed + sealed rising water column
  const flatFilterGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 1.055 },
        { r: 0.355, y: 1.055 },
        { r: 0.355, y: 1.07 },
        { r: 0, y: 1.07 },
      ],
      radialSegments: 36,
    }),
  );
  new Mesh3D({ label: 'pulsarFlatPaperDisc', geometry: flatFilterGeo, material: makePaperFilterMat(bag), parent: root });

  const slurry = createDeformableDiscGeometry({ radius: 0.35, rings: 8, radialSegments: 28 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMat(bag);
  const slurryMesh = new Mesh3D({
    label: 'pulsarCoffeeBed',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 1.18, z: 0 },
    visible: false,
    parent: root,
  });
  slurryMesh.renderOrder = 4;

  const waterColGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 1.18 },
        { r: 0.355, y: 1.18 },
        { r: 0.355, y: 1.88 },
        { r: 0, y: 1.88 },
      ],
      radialSegments: 36,
    }),
  );
  const waterColMesh = new Mesh3D({
    label: 'pulsarSealedWaterColumn',
    geometry: waterColGeo,
    material: waterColMat,
    visible: false,
    parent: root,
  });
  waterColMesh.renderOrder = 5;

  let valveAngle = 0;

  return {
    methodId: 'nextlevel_pulsar',
    root,
    pourTargetLocal: { x: 0, y: 2.20, z: 0 },
    pourEnvelope: { topRimY: 2.23, rimOuterRadius: 0.44, rightExtentX: 0.78 },
    pourSpiralRadius: 0.12,
    steamOriginLocal: { x: 0, y: 2.28, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.44, z: 0.34, rotY: 0.38 },
    update(p) {
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      // Authentic NextLevel Pulsar valve choreography (`BT-164`):
      // Horizontal (`0 rad` CLOSED) holds full sealed water column while server stays 0% EMPTY!
      // Vertical (`PI/2` OPEN) releases amber stream draining water column synchronously into rising server!
      const isValveOpen =
        typeof p.valveOpen === 'boolean'
          ? p.valveOpen
          : p.activeStepKind === 'valve_release' || p.activeStepKind === 'drawdown'
            ? true
            : p.activeStepKind === 'steep_closed' || p.activeStepKind === 'bloom'
              ? false
              : p.phase === 'drawdown' || p.phase === 'complete' || p.phase === 'cupping';
      const targetAngle = isValveOpen ? Math.PI * 0.5 : 0;
      valveAngle += (targetAngle - valveAngle) * (p.reducedMotion ? 1 : 0.20);
      valvePivot.rotation.x = valveAngle;

      const isPouring = (p.phase === 'bloom' || p.phase === 'pour') && p.pourFlow01 > 0.06;
      showerGroup.visible = isPouring;
      if (isPouring && !p.reducedMotion) {
        showerJetMat.alpha = 0.62 + 0.24 * Math.abs(Math.sin(p.timeSec * 12));
      }

      const drain01 = !isValveOpen
        ? 0
        : p.phase === 'complete' || p.phase === 'cupping'
          ? 1
          : typeof p.stepProgress01 === 'number'
            ? Math.max(0.06, Math.min(1, p.stepProgress01))
            : Math.max(0.14, Math.min(1, p.waterLevel01));

      const isDripping = hasBrew && isValveOpen && drain01 < 0.96;
      server.updateLiquid(hasBrew && isValveOpen && drain01 > 0.02, drain01, p.progress01, isDripping, p.timeSec, p.reducedMotion);

      slurryMesh.visible = hasBrew;
      const colFrac = !hasBrew
        ? 0
        : !isValveOpen
          ? Math.max(0.32, Math.min(0.92, p.waterLevel01 * 0.9 + p.bloom01 * 0.14))
          : Math.max(0.08, 0.88 * (1 - drain01));
      waterColMesh.visible = hasBrew && colFrac > 0.10;
      if (hasBrew) {
        slurryMat.baseColor = computeBedColor(p.roastLevel, 0.35 + p.progress01 * 0.65);
        waterColMesh.scale.set(1, colFrac, 1);
        updateDeformableSlurryDisc(slurry, {
          timeSec: p.timeSec,
          bloom01: !isValveOpen ? Math.max(0.35, p.bloom01) : 0.12,
          pourFlow01: isPouring ? 0.5 : 0,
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

// ---------------------------------------------------------------------------
// 8. CEADO HOOP — Persimmon-Terracotta Outer Water-Loop Moat + Central Perforated Radial Tower
// ---------------------------------------------------------------------------
function buildCeadoHoop(): VesselRig {
  const bag = new LocalResourceBag();
  const root = new Container3D({ label: 'vessel_ceado_hoop' });
  const server = buildCrystalTastingServer(root, bag, 0.91);

  const terracottaHoopMat = bag.trackMat(
    new Material3D({
      baseColor: KILN_POP_PALETTE.coralTangerine, // Iconic Italian Persimmon-Terracotta outer ring!
      roughness: 0.68,
      metallic: 0,
      ior: 1.38,
      specular: { factor: 0.22, color: 0xf4b698 },
    }),
  );
  const flowTowerMat = bag.trackMat(
    new Material3D({
      baseColor: 0x222529,
      roughness: 0.58,
      metallic: 0.14,
      specular: { factor: 0.28 },
    }),
  );
  const portSteelMat = makeBrushedMetalMat(bag, 0xcbd2d8, 0.26);
  const moatWaterMat = bag.trackMat(
    new Material3D({
      baseColor: 0x8cd0ec,
      roughness: 0.06,
      alphaMode: 'blend',
      alpha: 0.72,
      emissive: { color: 0x5ea8c9, strength: 0.24 },
      clearcoat: { factor: 0.92, roughness: 0.04 },
    }),
  );

  // Outer toroidal water-loop collar (`Ø 132mm -> R 0.65`, `H 84mm -> y = 0.91..1.68`)
  const outerLoopGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.28, y: 0.91 },
        { r: 0.58, y: 0.91 },
        { r: 0.64, y: 1.00 },
        { r: 0.65, y: 1.62 },
        { r: 0.63, y: 1.66 },
        { r: 0.58, y: 1.66 },
        { r: 0.57, y: 1.02 },
        { r: 0.29, y: 1.02 },
      ],
      radialSegments: 64,
    }),
  );
  new Mesh3D({ label: 'ceadoHoopOuterWaterLoop', geometry: outerLoopGeo, material: terracottaHoopMat, castShadow: true, receiveShadow: true, parent: root });

  // Central perforated radial infusion tower (`R 0.28`, `y = 0.90..1.72`)
  const towerGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.18, y: 0.90 },
        { r: 0.27, y: 0.92 },
        { r: 0.27, y: 1.70 },
        { r: 0.25, y: 1.72 },
      ],
      radialSegments: 48,
      wallThickness: 0.028,
    }),
  );
  new Mesh3D({ label: 'ceadoHoopFlowTower', geometry: towerGeo, material: flowTowerMat, castShadow: true, receiveShadow: true, parent: root });

  // 12 horizontal brushed-steel radial infusion ports around lower central tower wall
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const portGeo = bag.trackGeo(
      new TorusGeometry({ radius: 0.014, tube: 0.005, radialSegments: 6, tubularSegments: 12 }),
    );
    new Mesh3D({
      label: `ceadoRadialPort_${i}`,
      geometry: portGeo,
      material: portSteelMat,
      position: { x: Math.cos(a) * 0.272, y: 1.12, z: Math.sin(a) * 0.272 },
      rotation: { x: Math.PI / 2, y: -a, z: 0 },
      parent: root,
    });
  }

  // Glistening outer-moat water ring visibly rising inside the terracotta loop during pour!
  const moatWaterGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.29, y: 1.03 },
        { r: 0.56, y: 1.03 },
        { r: 0.56, y: 1.54 },
        { r: 0.29, y: 1.54 },
      ],
      radialSegments: 48,
    }),
  );
  const moatWaterMesh = new Mesh3D({
    label: 'ceadoOuterMoatWater',
    geometry: moatWaterGeo,
    material: moatWaterMat,
    visible: false,
    parent: root,
  });
  moatWaterMesh.renderOrder = 6;

  // Inner circular paper filter & saturated coffee bed inside the central flow tower
  const slurry = createDeformableDiscGeometry({ radius: 0.22, rings: 7, radialSegments: 24 });
  bag.trackGeo(slurry.geometry);
  const slurryMat = makeSlurryMat(bag);
  const slurryMesh = new Mesh3D({
    label: 'ceadoInnerTowerBed',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0, y: 1.30, z: 0 },
    visible: false,
    parent: root,
  });

  return {
    methodId: 'ceado_hoop',
    root,
    // Educational signature: gooseneck pours cleanly into the OUTER terracotta moat ring!
    pourTargetLocal: { x: 0.43, y: 1.62, z: 0.06 },
    pourEnvelope: { topRimY: 1.72, rimOuterRadius: 0.65, rightExtentX: 0.78 },
    pourSpiralRadius: 0.06,
    steamOriginLocal: { x: 0, y: 1.76, z: 0 },
    usesGooseneckPour: true,
    beanjaminAnchor: { x: -1.46, z: 0.34, rotY: 0.38 },
    update(p) {
      const hasBrew = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const isDripping = p.phase === 'pour' || p.phase === 'drawdown' || p.phase === 'bloom';
      server.updateLiquid(hasBrew, p.waterLevel01, p.progress01, isDripping, p.timeSec, p.reducedMotion);
      moatWaterMesh.visible = hasBrew && p.phase !== 'complete';
      slurryMesh.visible = hasBrew;
      if (hasBrew) {
        const moatLvl = Math.max(0.18, Math.min(1, 0.35 + p.pourFlow01 * 0.55 + (1 - p.progress01) * 0.25));
        moatWaterMesh.scale.set(1, moatLvl, 1);
        slurryMat.baseColor = computeBedColor(p.roastLevel, 0.35 + p.progress01 * 0.65);
        slurryMesh.position.y = 1.28 + Math.min(0.18, p.bloom01 * 0.10 + p.pourFlow01 * 0.08);
        updateDeformableSlurryDisc(slurry, {
          timeSec: p.timeSec,
          bloom01: p.bloom01,
          pourFlow01: p.pourFlow01 * 0.45,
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

// ---------------------------------------------------------------------------
// 9. FELLOW AIDEN — Matte-Black Architectural Cube + Hinged Dual-Shower Lid + Live Circular TFT Dial
// ---------------------------------------------------------------------------
function buildFellowAiden(): VesselRig {
  const bag = new LocalResourceBag();
  const root = new Container3D({ label: 'vessel_fellow_aiden' });

  const obsidianCubeMat = bag.trackMat(
    new Material3D({
      baseColor: 0x1b1e22,
      roughness: 0.64,
      metallic: 0.12,
      ior: 1.40,
      specular: { factor: 0.28, color: 0xf0f4f8 },
    }),
  );
  const recessedBayMat = bag.trackMat(
    new Material3D({
      baseColor: 0x111417,
      roughness: 0.78,
      metallic: 0.08,
    }),
  );
  const steelTrimMat = makeBrushedMetalMat(bag, 0xc4ccd2, 0.24);
  const smokedTankMat = bag.trackMat(
    new Material3D({
      baseColor: 0x62747d,
      roughness: 0.14,
      metallic: 0.04,
      ior: 1.49,
      alphaMode: 'blend',
      alpha: 0.42,
      specular: { factor: 0.70, color: 0xf0f8fa },
    }),
  );
  const greenShowerMat = bag.trackMat(
    new Material3D({ baseColor: 0x2d7a53, roughness: 0.52, metallic: 0.08 }),
  );
  const blueShowerMat = bag.trackMat(
    new Material3D({ baseColor: 0x255c82, roughness: 0.52, metallic: 0.08 }),
  );
  const amberDripMat = bag.trackMat(
    new Material3D({
      baseColor: 0x7c3310,
      roughness: 0.14,
      alphaMode: 'blend',
      alpha: 0.88,
      emissive: { color: 0x481a06, strength: 0.32 },
    }),
  );

  // Monolithic base plinth (`227x227x305mm` -> `1.54 x 1.46 x 2.06` superellipse cube)
  const basePlinthGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.76, y: 0 },
        { r: 0.78, y: 0.04 },
        { r: 0.78, y: 0.14 },
        { r: 0, y: 0.14 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 8.5),
    }),
  );
  new Mesh3D({ label: 'aidenBasePlinth', geometry: basePlinthGeo, material: obsidianCubeMat, castShadow: true, receiveShadow: true, parent: root });

  // Rear architectural tower column + left control pillar flanking the recessed thermal carafe bay
  const rearTowerGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.12 },
        { r: 0.77, y: 0.12 },
        { r: 0.77, y: 1.98 },
        { r: 0, y: 1.98 },
      ],
      radialSegments: 56,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 8.5),
    }),
  );
  new Mesh3D({
    label: 'aidenRearBodyTower',
    geometry: rearTowerGeo,
    material: obsidianCubeMat,
    position: { x: 0, y: 0, z: -0.34 },
    scale: { x: 1.0, y: 1.0, z: 0.56 },
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  // Left vertical fascia column hosting the signature circular TFT push-dial!
  const leftPillarGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.12 },
        { r: 0.30, y: 0.12 },
        { r: 0.30, y: 1.98 },
        { r: 0, y: 1.98 },
      ],
      radialSegments: 40,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 7.0),
    }),
  );
  new Mesh3D({
    label: 'aidenLeftControlPillar',
    geometry: leftPillarGeo,
    material: obsidianCubeMat,
    position: { x: -0.46, y: 0, z: 0.24 },
    scale: { x: 1.04, y: 1.0, z: 1.68 },
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  // Upper cantilevered brew head canopy bridging cleanly above the thermal carafe bay
  const upperCanopyGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 1.38 },
        { r: 0.77, y: 1.38 },
        { r: 0.77, y: 1.98 },
        { r: 0, y: 1.98 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 8.5),
    }),
  );
  new Mesh3D({ label: 'aidenUpperBrewCanopy', geometry: upperCanopyGeo, material: obsidianCubeMat, castShadow: true, receiveShadow: true, parent: root });

  // Rear removable smoked translucent water reservoir (`z = -0.68`)
  const tankGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.18 },
        { r: 0.62, y: 0.18 },
        { r: 0.62, y: 1.92 },
        { r: 0, y: 1.92 },
      ],
      radialSegments: 40,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 7.5),
    }),
  );
  const tankMesh = new Mesh3D({
    label: 'aidenRearWaterTank',
    geometry: tankGeo,
    material: smokedTankMat,
    position: { x: 0, y: 0, z: -0.66 },
    scale: { x: 1.0, y: 1.0, z: 0.24 },
    parent: root,
  });
  tankMesh.renderOrder = 6;

  // Hinged top brew-basket lid lifting `+14°` in `prep` to reveal signature dual green/blue showerhead!
  const lidPivot = new Container3D({
    label: 'aidenHingedLidPivot',
    position: { x: 0, y: 1.98, z: -0.74 },
    parent: root,
  });
  const lidGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.77, y: 0 },
        { r: 0.77, y: 0.085 },
        { r: 0.74, y: 0.105 },
        { r: 0, y: 0.105 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 8.5),
    }),
  );
  new Mesh3D({
    label: 'aidenHingedTopLid',
    geometry: lidGeo,
    material: obsidianCubeMat,
    position: { x: 0, y: 0, z: 0.74 },
    castShadow: true,
    receiveShadow: true,
    parent: lidPivot,
  });
  const showerRingGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.22, tube: 0.024, radialSegments: 10, tubularSegments: 28 }),
  );
  const innerShowerGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.10, tube: 0.022, radialSegments: 10, tubularSegments: 24 }),
  );
  new Mesh3D({ label: 'aidenBatchShowerRing', geometry: showerRingGeo, material: blueShowerMat, position: { x: 0.16, y: -0.015, z: 0.96 }, parent: lidPivot });
  new Mesh3D({ label: 'aidenSingleShowerRing', geometry: innerShowerGeo, material: greenShowerMat, position: { x: 0.16, y: -0.015, z: 0.96 }, parent: lidPivot });

  // Double-wall matte-black thermal carafe seated in right-front recessed bay (`x = +0.20, z = +0.24`)
  const carafeGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.14 },
        { r: 0.36, y: 0.14 },
        { r: 0.40, y: 0.24 },
        { r: 0.40, y: 1.06 },
        { r: 0.34, y: 1.24 },
        { r: 0.36, y: 1.29 },
      ],
      radialSegments: 48,
      wallThickness: 0.032,
    }),
  );
  new Mesh3D({ label: 'aidenThermalCarafe', geometry: carafeGeo, material: obsidianCubeMat, position: { x: 0.20, y: 0, z: 0.22 }, castShadow: true, receiveShadow: true, parent: root });
  const carafeLipGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.355, tube: 0.012, radialSegments: 8, tubularSegments: 40 }),
  );
  new Mesh3D({ label: 'aidenCarafeSteelLip', geometry: carafeLipGeo, material: steelTrimMat, position: { x: 0.20, y: 1.285, z: 0.22 }, parent: root });
  const carafeHandleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.56, y: 1.14, z: 0.22 },
          { x: 0.74, y: 1.10, z: 0.22 },
          { x: 0.76, y: 0.66, z: 0.22 },
          { x: 0.69, y: 0.32, z: 0.22 },
          { x: 0.56, y: 0.28, z: 0.22 },
        ],
        6,
      ),
      radius: 0.026,
      ovalScale: 0.62,
      radialSegments: 10,
    }),
  );
  new Mesh3D({ label: 'aidenCarafeHandle', geometry: carafeHandleGeo, material: recessedBayMat, castShadow: true, parent: root });

  // Visible amber brew drip stream from overhead basket into thermal carafe throat during `pour`/`drawdown`
  const aidenDripGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0.20, y: 1.38, z: 0.22 },
        { x: 0.20, y: 1.24, z: 0.22 },
      ],
      radius: 0.014,
      radialSegments: 8,
    }),
  );
  const aidenDripMesh = new Mesh3D({ label: 'aidenAmberDrip', geometry: aidenDripGeo, material: amberDripMat, visible: false, parent: root });

  // Signature front recessed circular TFT OLED push-rotate dial (`x = -0.44, y = 1.62, z = 0.76`)
  const dialRingGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.165, tube: 0.022, radialSegments: 12, tubularSegments: 40 }),
  );
  new Mesh3D({
    label: 'aidenCircularDialBezel',
    geometry: dialRingGeo,
    material: steelTrimMat,
    position: { x: -0.44, y: 1.62, z: 0.765 },
    rotation: { x: Math.PI / 2, y: 0, z: 0 },
    castShadow: true,
    parent: root,
  });

  // Live 256x256 string-diff cached circular Canvas2D TFT screen (`flipV: true`!)
  let tftCanvas: HTMLCanvasElement | null = null;
  let tftCtx: CanvasRenderingContext2D | null = null;
  let tftTex: Texture | null = null;
  let lastTftKey = '';
  let lastTftArgs: [string, string, number, string] = ['READY', '93°C', 0, '#45d48a'];

  const redrawTft = (label: string, tempText: string, prog01: number, ringHex: string): void => {
    if (!tftCtx || !tftTex) return;
    const key = `${label}|${tempText}|${Math.round(prog01 * 50)}|${ringHex}`;
    if (key === lastTftKey) return;
    lastTftKey = key;
    lastTftArgs = [label, tempText, prog01, ringHex];

    const S = 256;
    const cx = S * 0.5;
    const cy = S * 0.5;
    tftCtx.clearRect(0, 0, S, S);
    tftCtx.save();
    tftCtx.beginPath();
    tftCtx.arc(cx, cy, 122, 0, Math.PI * 2);
    tftCtx.fillStyle = '#090d0c';
    tftCtx.fill();
    tftCtx.clip();

    // Subtle track ring
    tftCtx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    tftCtx.lineWidth = 14;
    tftCtx.beginPath();
    tftCtx.arc(cx, cy, 102, 0, Math.PI * 2);
    tftCtx.stroke();

    // Live radial brew arc
    const sweep = Math.max(0.08, Math.min(1, prog01)) * Math.PI * 2;
    tftCtx.strokeStyle = ringHex;
    tftCtx.lineWidth = 14;
    tftCtx.lineCap = 'round';
    tftCtx.beginPath();
    tftCtx.arc(cx, cy, 102, -Math.PI * 0.5, -Math.PI * 0.5 + sweep);
    tftCtx.stroke();

    tftCtx.textAlign = 'center';
    tftCtx.textBaseline = 'middle';
    tftCtx.fillStyle = ringHex;
    tftCtx.font = '800 32px monospace';
    tftCtx.fillText(label, cx, cy - 26);

    tftCtx.fillStyle = '#ffffff';
    tftCtx.font = '800 46px monospace';
    tftCtx.fillText(tempText, cx, cy + 28);
    tftCtx.restore();
    tftTex.source.update();
  };

  if (typeof document !== 'undefined') {
    tftCanvas = document.createElement('canvas');
    tftCanvas.width = 256;
    tftCanvas.height = 256;
    tftCtx = tftCanvas.getContext('2d');
    if (tftCtx) {
      tftTex = bag.trackTex(Texture.from(tftCanvas), tftCanvas);
      redrawTft('READY', '93°C', 0, '#45d48a');
      const tftGeo = bag.trackGeo(new PlaneGeometry({ width: 0.29, height: 0.29, flipV: true }));
      const tftMat = bag.trackMat(
        new FlatMaterial({
          baseColorTexture: tftTex,
          alphaMode: 'blend',
          fog: false,
        }),
      );
      new Mesh3D({
        label: 'aidenCircularTftScreen',
        geometry: tftGeo,
        material: tftMat,
        position: { x: -0.44, y: 1.62, z: 0.78 },
        parent: root,
      });
    }
  }

  let lidLift = 0;

  return {
    methodId: 'fellow_aiden',
    root,
    pourTargetLocal: { x: 0.20, y: 1.88, z: 0.22 },
    pourEnvelope: { topRimY: 2.12, rimOuterRadius: 0.78, rightExtentX: 0.82 },
    pourSpiralRadius: 0.14,
    steamOriginLocal: { x: 0.20, y: 2.04, z: 0.22 },
    usesGooseneckPour: false,
    beanjaminAnchor: { x: -1.48, z: 0.34, rotY: 0.38 },
    update(p) {
      const targetLift = p.phase === 'prep' ? -0.26 : 0;
      lidLift += (targetLift - lidLift) * (p.reducedMotion ? 1 : 0.14);
      lidPivot.rotation.x = lidLift;

      const isActiveBrew = p.phase === 'bloom' || p.phase === 'pour' || p.phase === 'drawdown';
      aidenDripMesh.visible = isActiveBrew && p.waterLevel01 > 0.005;

      const phaseLabel =
        p.phase === 'prep'
          ? 'PREP'
          : p.phase === 'bloom'
            ? 'BLOOM'
            : p.phase === 'pour'
              ? 'PULSE'
              : p.phase === 'drawdown'
                ? 'DRAIN'
                : p.phase === 'complete' || p.phase === 'cupping'
                  ? 'DONE'
                  : 'READY';
      const ringColor =
        p.phase === 'bloom' || p.phase === 'pour'
          ? '#ff7a3d'
          : p.phase === 'prep'
            ? '#f2be6b'
            : '#45d48a';
      const tempNum = Math.max(40, Math.min(100, Math.round(p.tempC || 93)));
      redrawTft(phaseLabel, `${tempNum}°C`, p.phase === 'idle' ? 0 : p.progress01, ringColor);
    },
    onContextRestored() {
      lastTftKey = '';
      redrawTft(lastTftArgs[0], lastTftArgs[1], lastTftArgs[2], lastTftArgs[3]);
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 10. FLAIR 58 — Open-Arch Cast Aluminum Lever Press + Walnut T-Handle + 0-12 Bar Gauge + Naked Crema
// ---------------------------------------------------------------------------
function buildFlair58(cremaBit: ShaderBit): VesselRig {
  const bag = new LocalResourceBag();
  const root = new Container3D({ label: 'vessel_flair_58' });

  const castAlumMat = bag.trackMat(
    new Material3D({
      baseColor: 0x202428,
      roughness: 0.62,
      metallic: 0.28,
      ior: 1.44,
      specular: { factor: 0.34, color: 0xf4f7fa },
    }),
  );
  const brushedSteelMat = makeBrushedMetalMat(bag, 0xcbd3d9, 0.22);
  const walnutMat = makeWalnutMat(bag);
  const dripGridMat = bag.trackMat(
    new Material3D({ baseColor: 0x16191c, roughness: 0.76, metallic: 0.12 }),
  );
  const glassDemitasseMat = bag.trackMat(
    new Material3D({
      baseColor: 0xdff0f3,
      roughness: 0.03,
      metallic: 0.04,
      ior: 1.47,
      alphaMode: 'blend',
      alpha: 0.20,
      specular: { factor: 0.90, color: 0xffffff },
      clearcoat: { factor: 0.80, roughness: 0.04 },
    }),
  );
  const espressoStreamMat = bag.trackMat(
    new Material3D({
      baseColor: 0x5c2408,
      roughness: 0.12,
      metallic: 0,
      emissive: { color: 0x3b1202, strength: 0.34 },
      clearcoat: { factor: 0.88, roughness: 0.05 },
    }),
  );
  const cremaMat = bag.trackMat(
    new Material3D({
      baseColor: 0x6b3210,
      roughness: 0.24,
      metallic: 0,
      clearcoat: { factor: 0.56, roughness: 0.10 },
      extraBits: [cremaBit],
    }),
  );
  const espressoBodyMat = bag.trackMat(
    new Material3D({
      baseColor: 0x1c0702,
      roughness: 0.22,
      metallic: 0,
      emissive: { color: 0x220802, strength: 0.18 },
    }),
  );

  // Heavy cast-aluminum teardrop base plate (`y = 0..0.095`)
  const baseGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.68, y: 0 },
        { r: 0.70, y: 0.035 },
        { r: 0.66, y: 0.09 },
        { r: 0, y: 0.09 },
      ],
      radialSegments: 56,
      modulateRadius: (theta, _v, _y, baseR) => baseR * (1 + Math.sin(theta) * 0.24),
    }),
  );
  new Mesh3D({ label: 'flair58CastBase', geometry: baseGeo, material: castAlumMat, position: { x: 0, y: 0, z: -0.06 }, castShadow: true, receiveShadow: true, parent: root });

  // Matte silicone drip pad under naked portafilter
  const dripPadGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.09 },
        { r: 0.34, y: 0.09 },
        { r: 0.34, y: 0.115 },
        { r: 0, y: 0.115 },
      ],
      radialSegments: 36,
    }),
  );
  new Mesh3D({ label: 'flair58DripPad', geometry: dripPadGeo, material: dripGridMat, position: { x: 0, y: 0, z: 0.16 }, receiveShadow: true, parent: root });

  // Sculptural twin-pillar open-arch cast-aluminum frame yoke
  for (const side of [-1, 1]) {
    const pillarGeo = bag.trackGeo(
      createTubeAlongCurveGeometry({
        path: sampleCatmullRom3D(
          [
            { x: side * 0.42, y: 0.07, z: -0.44 },
            { x: side * 0.44, y: 0.74, z: -0.46 },
            { x: side * 0.36, y: 1.46, z: -0.34 },
            { x: side * 0.22, y: 1.94, z: -0.14 },
            { x: side * 0.12, y: 2.02, z: 0.04 },
          ],
          8,
        ),
        radius: 0.056,
        ovalScale: 0.74,
        radialSegments: 14,
      }),
    );
    new Mesh3D({
      label: side < 0 ? 'flair58LeftArchYoke' : 'flair58RightArchYoke',
      geometry: pillarGeo,
      material: castAlumMat,
      castShadow: true,
      receiveShadow: true,
      parent: root,
    });
  }

  // Front circular group collar cradling the electric heated 58mm brew cylinder (`z = +0.16`)
  const groupCollarGeo = bag.trackGeo(
    new TorusGeometry({ radius: 0.30, tube: 0.042, radialSegments: 12, tubularSegments: 40 }),
  );
  new Mesh3D({
    label: 'flair58GroupCollar',
    geometry: groupCollarGeo,
    material: castAlumMat,
    position: { x: 0, y: 1.08, z: 0.16 },
    castShadow: true,
    parent: root,
  });

  // Heated matte-black electric 58mm brew cylinder (`y = 1.08..1.64`)
  const brewCylGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.24, y: 1.08 },
        { r: 0.28, y: 1.12 },
        { r: 0.28, y: 1.60 },
        { r: 0.25, y: 1.64 },
        { r: 0.19, y: 1.64 },
      ],
      radialSegments: 44,
      wallThickness: 0.036,
    }),
  );
  new Mesh3D({
    label: 'flair58HeatedBrewCylinder',
    geometry: brewCylGeo,
    material: castAlumMat,
    position: { x: 0, y: 0, z: 0.16 },
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  // Stainless plunger piston shaft rising from brew cylinder up to lever hook
  const pistonShaftGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: 1.50, z: 0.16 },
        { x: 0, y: 2.04, z: 0.16 },
      ],
      radius: 0.036,
      radialSegments: 14,
    }),
  );
  const pistonShaftMesh = new Mesh3D({
    label: 'flair58PlungerShaft',
    geometry: pistonShaftGeo,
    material: brushedSteelMat,
    castShadow: true,
    parent: root,
  });

  // Articulated side-sweeping cast-aluminum lever arm + turned oiled-walnut T-handle!
  // Extends cleanly along +X so the iconic Flair 58 lever arc silhouettes boldly against
  // the dark-slate arch while leaving the front-facing 0-12 bar pressure gauge 100% unobstructed!
  const leverPivot = new Container3D({
    label: 'flair58LeverPivot',
    position: { x: 0, y: 2.02, z: -0.02 },
    parent: root,
  });
  const leverArmGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0, y: 0, z: 0 },
          { x: 0.30, y: 0.08, z: 0.02 },
          { x: 0.64, y: 0.06, z: 0.04 },
          { x: 0.94, y: -0.02, z: 0.05 },
        ],
        6,
      ),
      radius: 0.036,
      ovalScale: 0.62,
      radialSegments: 12,
    }),
  );
  new Mesh3D({ label: 'flair58LeverArm', geometry: leverArmGeo, material: castAlumMat, castShadow: true, parent: leverPivot });

  const tHandleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0.94, y: -0.02, z: -0.14 },
        { x: 0.94, y: -0.02, z: 0.24 },
      ],
      radius: (t) => 0.040 + Math.sin(t * Math.PI) * 0.012,
      radialSegments: 16,
    }),
  );
  new Mesh3D({ label: 'flair58WalnutTHandle', geometry: tHandleGeo, material: walnutMat, castShadow: true, parent: leverPivot });

  // Live 0-12 bar circular analog pressure gauge mounted atop the plunger (`z = 0.28`)
  const gaugeHousingGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.145, y: 0 },
        { r: 0.15, y: 0.055 },
        { r: 0.14, y: 0.068 },
        { r: 0, y: 0.068 },
      ],
      radialSegments: 36,
    }),
  );
  const gaugeGroup = new Container3D({
    label: 'flair58PressureGaugeGroup',
    position: { x: 0, y: 2.08, z: 0.22 },
    rotation: { x: -0.22, y: 0, z: 0 },
    parent: root,
  });
  new Mesh3D({
    label: 'flair58GaugeBezel',
    geometry: gaugeHousingGeo,
    material: brushedSteelMat,
    rotation: { x: Math.PI / 2, y: 0, z: 0 },
    castShadow: true,
    parent: gaugeGroup,
  });

  // Live 256x256 string-diff cached analog 0-12 bar Canvas2D pressure gauge (`flipV: true`!)
  let gaugeCanvas: HTMLCanvasElement | null = null;
  let gaugeCtx: CanvasRenderingContext2D | null = null;
  let gaugeTex: Texture | null = null;
  let lastGaugeKey = '';
  let lastBarVal = 0;

  const redrawGauge = (barVal: number): void => {
    if (!gaugeCtx || !gaugeTex) return;
    const rounded = Math.round(barVal * 4) / 4;
    const key = String(rounded);
    if (key === lastGaugeKey) return;
    lastGaugeKey = key;
    lastBarVal = rounded;

    const S = 256;
    const cx = S * 0.5;
    const cy = S * 0.5;
    gaugeCtx.clearRect(0, 0, S, S);
    gaugeCtx.save();
    gaugeCtx.beginPath();
    gaugeCtx.arc(cx, cy, 120, 0, Math.PI * 2);
    gaugeCtx.fillStyle = '#faf6ee';
    gaugeCtx.fill();
    gaugeCtx.clip();

    // Outer 0-12 bar dial track (`135°` to `405°`)
    const startA = Math.PI * 0.75;
    const spanA = Math.PI * 1.5;
    gaugeCtx.strokeStyle = '#d4cbc0';
    gaugeCtx.lineWidth = 14;
    gaugeCtx.beginPath();
    gaugeCtx.arc(cx, cy, 94, startA, startA + spanA);
    gaugeCtx.stroke();

    // Green 6-9 bar espresso extraction sweet-spot arc!
    gaugeCtx.strokeStyle = '#2d7a53';
    gaugeCtx.lineWidth = 16;
    gaugeCtx.beginPath();
    gaugeCtx.arc(cx, cy, 94, startA + (6 / 12) * spanA, startA + (9 / 12) * spanA);
    gaugeCtx.stroke();

    // Tick marks (0, 3, 6, 9, 12)
    gaugeCtx.strokeStyle = '#1b201e';
    gaugeCtx.lineWidth = 5;
    for (let b = 0; b <= 12; b += 3) {
      const a = startA + (b / 12) * spanA;
      gaugeCtx.beginPath();
      gaugeCtx.moveTo(cx + Math.cos(a) * 72, cy + Math.sin(a) * 72);
      gaugeCtx.lineTo(cx + Math.cos(a) * 102, cy + Math.sin(a) * 102);
      gaugeCtx.stroke();
    }

    gaugeCtx.textAlign = 'center';
    gaugeCtx.textBaseline = 'middle';
    gaugeCtx.fillStyle = '#1c2420';
    gaugeCtx.font = '800 30px monospace';
    gaugeCtx.fillText(`${rounded.toFixed(0)} BAR`, cx, cy + 56);

    // Sweeping Persimmon-Terracotta needle
    const clampedBar = Math.max(0, Math.min(12, rounded));
    const needleA = startA + (clampedBar / 12) * spanA;
    gaugeCtx.strokeStyle = '#c84b28';
    gaugeCtx.lineWidth = 9;
    gaugeCtx.lineCap = 'round';
    gaugeCtx.beginPath();
    gaugeCtx.moveTo(cx - Math.cos(needleA) * 18, cy - Math.sin(needleA) * 18);
    gaugeCtx.lineTo(cx + Math.cos(needleA) * 86, cy + Math.sin(needleA) * 86);
    gaugeCtx.stroke();

    gaugeCtx.fillStyle = '#1c2420';
    gaugeCtx.beginPath();
    gaugeCtx.arc(cx, cy, 14, 0, Math.PI * 2);
    gaugeCtx.fill();

    gaugeCtx.restore();
    gaugeTex.source.update();
  };

  if (typeof document !== 'undefined') {
    gaugeCanvas = document.createElement('canvas');
    gaugeCanvas.width = 256;
    gaugeCanvas.height = 256;
    gaugeCtx = gaugeCanvas.getContext('2d');
    if (gaugeCtx) {
      gaugeTex = bag.trackTex(Texture.from(gaugeCanvas), gaugeCanvas);
      redrawGauge(0);
      const faceGeo = bag.trackGeo(new PlaneGeometry({ width: 0.255, height: 0.255, flipV: true }));
      const faceMat = bag.trackMat(
        new FlatMaterial({ baseColorTexture: gaugeTex, alphaMode: 'blend', fog: false }),
      );
      new Mesh3D({
        label: 'flair58PressureGaugeFace',
        geometry: faceGeo,
        material: faceMat,
        position: { x: 0, y: 0, z: 0.072 },
        parent: gaugeGroup,
      });
    }
  }

  // Naked bottomless 58mm brushed-stainless portafilter + turned oiled-walnut handle!
  const basketGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.20, y: 0.89 },
        { r: 0.23, y: 0.90 },
        { r: 0.24, y: 1.07 },
        { r: 0.27, y: 1.08 },
      ],
      radialSegments: 44,
      wallThickness: 0.024,
    }),
  );
  new Mesh3D({
    label: 'flair58Naked58mmBasket',
    geometry: basketGeo,
    material: brushedSteelMat,
    position: { x: 0, y: 0, z: 0.16 },
    castShadow: true,
    parent: root,
  });

  const pfHandleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0.25, y: 0.99, z: 0.16 },
        { x: 0.42, y: 0.98, z: 0.22 },
        { x: 0.86, y: 0.95, z: 0.36 },
      ],
      radius: (t) => 0.030 + t * 0.022,
      radialSegments: 16,
    }),
  );
  new Mesh3D({ label: 'flair58WalnutPortafilterHandle', geometry: pfHandleGeo, material: walnutMat, castShadow: true, parent: root });

  // Crystal borosilicate espresso demitasse seated directly beneath naked 58mm basket (`z = 0.16`)
  const demiGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.115 },
        { r: 0.17, y: 0.115 },
        { r: 0.22, y: 0.22 },
        { r: 0.24, y: 0.50 },
        { r: 0.25, y: 0.54 },
      ],
      radialSegments: 40,
      wallThickness: 0.022,
      floorThickness: 0.030,
    }),
  );
  const demiMesh = new Mesh3D({
    label: 'flair58GlassDemitasse',
    geometry: demiGeo,
    material: glassDemitasseMat,
    position: { x: 0, y: 0, z: 0.16 },
    parent: root,
  });
  demiMesh.renderOrder = 6;

  // Single centered tiger-stripe mouse-tail espresso extraction cone dropping from naked 58mm basket!
  // Centered on local z = 0 so radial width pulsing NEVER drifts horizontally!
  const espressoConeGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: 0.90, z: 0 },
        { x: 0, y: 0.72, z: 0 },
        { x: 0, y: 0.26, z: 0 },
      ],
      radius: (t) => (t < 0.15 ? 0.045 - t * 0.22 : 0.014 - t * 0.004),
      radialSegments: 12,
    }),
  );
  const espressoStreamMesh = new Mesh3D({
    label: 'flair58TigerStripeStream',
    geometry: espressoConeGeo,
    material: espressoStreamMat,
    position: { x: 0, y: 0, z: 0.16 },
    visible: false,
    parent: root,
  });
  espressoStreamMesh.renderOrder = 5;

  // Rising espresso shot body + living swirling `espressoTigerCremaBit` crema disc inside demitasse!
  const shotBodyGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.145 },
        { r: 0.16, y: 0.145 },
        { r: 0.20, y: 0.24 },
        { r: 0.21, y: 0.42 },
        { r: 0, y: 0.42 },
      ],
      radialSegments: 32,
    }),
  );
  const shotBodyMesh = new Mesh3D({
    label: 'flair58EspressoBody',
    geometry: shotBodyGeo,
    material: espressoBodyMat,
    position: { x: 0, y: 0, z: 0.16 },
    visible: false,
    parent: root,
  });
  shotBodyMesh.renderOrder = 4;

  const cremaDiscGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.21, y: 0 },
        { r: 0.21, y: 0.036 },
        { r: 0, y: 0.036 },
      ],
      radialSegments: 32,
    }),
  );
  const cremaDiscMesh = new Mesh3D({
    label: 'flair58SwirlingCremaDisc',
    geometry: cremaDiscGeo,
    material: cremaMat,
    position: { x: 0, y: 0.42, z: 0.16 },
    visible: false,
    parent: root,
  });
  cremaDiscMesh.renderOrder = 5;

  let leverAngle = 0;

  return {
    methodId: 'flair_58',
    root,
    pourTargetLocal: { x: 0, y: 1.72, z: 0.16 },
    pourEnvelope: { topRimY: 2.68, rimOuterRadius: 0.72, rightExtentX: 0.92 },
    pourSpiralRadius: 0.08,
    steamOriginLocal: { x: 0, y: 0.62, z: 0.16 },
    usesGooseneckPour: false,
    beanjaminAnchor: { x: -1.42, z: 0.34, rotY: 0.38 },
    update(p) {
      const hasShot = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      // Articulated side-sweeping lever & live 0-12 bar pressure choreography!
      let targetLeverRad = -0.14; // Resting smoothly down at idle/complete
      let targetBar = 0;
      if (p.phase === 'prep') {
        targetLeverRad = 0.74; // Raised ~42° upright filling heated brew chamber
        targetBar = 0;
      } else if (p.phase === 'bloom') {
        targetLeverRad = 0.46; // Pre-infusion hold (~3 bar)
        targetBar = 3;
      } else if (
        p.activeStepKind === 'lever_pull' ||
        p.phase === 'pour' ||
        p.phase === 'drawdown'
      ) {
        // Smooth physical lever press down (`+0.46 -> -0.10`) synced to `stepProgress01` (`BT-164`)!
        const pressT = Math.max(0, Math.min(1, p.stepProgress01 ?? p.progress01));
        targetLeverRad = 0.46 * (1 - pressT) - 0.10 * pressT;
        targetBar = pressT < 0.2 ? 3 + (pressT / 0.2) * 6 : 9 - ((pressT - 0.2) / 0.8) * 3;
      }

      leverAngle += (targetLeverRad - leverAngle) * (p.reducedMotion ? 1 : 0.14);
      leverPivot.rotation.z = leverAngle;
      // Plunger & gauge dip slightly down as lever presses!
      const plungerDrop = Math.max(0, 0.56 - leverAngle) * 0.13;
      pistonShaftMesh.position.y = -plungerDrop;
      gaugeGroup.position.y = 2.12 - plungerDrop;
      redrawGauge(targetBar);

      const isPulling = p.phase === 'pour' || p.phase === 'drawdown' || (p.phase === 'bloom' && p.progress01 > 0.15);
      espressoStreamMesh.visible = hasShot && isPulling;
      shotBodyMesh.visible = hasShot;
      cremaDiscMesh.visible = hasShot;

      if (hasShot) {
        const lvl = Math.max(0.08, Math.min(1, p.waterLevel01));
        const bodyScaleY = Math.min(1, 0.16 + lvl * 0.84);
        shotBodyMesh.scale.set(1, bodyScaleY, 1);
        cremaDiscMesh.position.y = 0.145 + (0.42 - 0.145) * bodyScaleY;
        const cremaRaw = cremaMat as unknown as { swirlSpeed?: number };
        cremaRaw.swirlSpeed = p.reducedMotion ? 0 : isPulling ? 1.8 : 0.45;
        if (espressoStreamMesh.visible && !p.reducedMotion) {
          const pulse = 0.90 + 0.16 * Math.sin(p.timeSec * 14);
          espressoStreamMesh.scale.set(pulse, 1, pulse);
        }
      }
    },
    onContextRestored() {
      lastGaugeKey = '';
      redrawGauge(lastBarVal);
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 11. Philips 5500 LatteGo — Matte-Obsidian & Dark-Titanium Super-Auto + 5-Drink
//     Touchscreen + Crystal Cyclonic LatteGo Milk Carafe + 3-Layer Cappuccino Glass
// ---------------------------------------------------------------------------
function buildPhilips5500(espressoCremaBit: ShaderBit): VesselRig {
  const bag = new LocalResourceBag();
  const root = new Container3D({ label: 'vessel_philips5500' });

  const obsidianMat = bag.trackMat(
    new Material3D({
      baseColor: 0x1e2124,
      roughness: 0.62,
      metallic: 0.08,
      ior: 1.38,
      specular: { factor: 0.22, color: 0xe6e0d8 },
    }),
  );
  const darkTitaniumMat = bag.trackMat(
    new Material3D({
      baseColor: 0x8f887d,
      metallic: 0.74,
      roughness: 0.30,
      anisotropy: { strength: 0.50, rotation: 0 },
    }),
  );
  const champagneTrimMat = bag.trackMat(
    new Material3D({
      baseColor: 0xbbaea0,
      metallic: 0.82,
      roughness: 0.26,
      anisotropy: { strength: 0.45, rotation: 0 },
    }),
  );
  const brushedSteelMat = bag.trackMat(
    new Material3D({
      baseColor: 0xc8ccd0,
      metallic: 0.90,
      roughness: 0.22,
      anisotropy: { strength: 0.56, rotation: 0 },
    }),
  );
  const darkSlotMat = bag.trackMat(
    new Material3D({
      baseColor: 0x111315,
      roughness: 0.86,
      metallic: 0.05,
    }),
  );
  const smokedHopperMat = bag.trackMat(
    new Material3D({
      baseColor: 0x2b2927,
      roughness: 0.14,
      metallic: 0.06,
      alphaMode: 'blend',
      alpha: 0.58,
      clearcoat: { factor: 0.72, roughness: 0.10 },
    }),
  );
  const smokedTankMat = bag.trackMat(
    new Material3D({
      baseColor: 0x3b4043,
      roughness: 0.08,
      metallic: 0.06,
      alphaMode: 'blend',
      alpha: 0.34,
      clearcoat: { factor: 0.85, roughness: 0.06 },
    }),
  );
  const aquaCleanMat = bag.trackMat(
    new Material3D({
      baseColor: 0xe6ecea,
      roughness: 0.72,
      metallic: 0,
      specular: { factor: 0.18 },
    }),
  );
  const clearCarafeGlassMat = bag.trackMat(
    new Material3D({
      baseColor: 0xc8dada,
      roughness: 0.03,
      metallic: 0.08,
      ior: 1.48,
      alphaMode: 'blend',
      alpha: 0.20,
      clearcoat: { factor: 1.0, roughness: 0.02 },
      specular: { factor: 0.96, color: 0xffffff },
      doubleSided: true,
    }),
  );
  const milkMat = bag.trackMat(
    new Material3D({
      baseColor: 0xf6f1e6,
      roughness: 0.30,
      metallic: 0,
      ior: 1.35,
      specular: { factor: 0.26, color: 0xffffff },
    }),
  );
  const steamedMilkMat = bag.trackMat(
    new Material3D({
      baseColor: 0xefe4d0,
      roughness: 0.34,
      metallic: 0,
      specular: { factor: 0.22, color: 0xfff8ef },
    }),
  );
  const microfoamMat = bag.trackMat(
    new Material3D({
      baseColor: 0xfbf7ef,
      roughness: 0.42,
      metallic: 0,
      specular: { factor: 0.20, color: 0xffffff },
    }),
  );
  const espressoLayerMat = bag.trackMat(
    new Material3D({
      baseColor: 0x5c260b,
      roughness: 0.18,
      clearcoat: { factor: 0.45, roughness: 0.14 },
    }),
  );
  const espressoStreamMat = bag.trackMat(
    new Material3D({
      baseColor: 0x4b1d07,
      roughness: 0.12,
      clearcoat: { factor: 0.85, roughness: 0.06 },
      emissive: { color: 0x3b1504, strength: 0.22 },
    }),
  );
  const cremaMat = bag.trackMat(
    new Material3D({
      baseColor: 0x9b5a28,
      roughness: 0.24,
      clearcoat: { factor: 0.42, roughness: 0.14 },
      extraBits: [espressoCremaBit],
    }),
  );

  // 1. Matte-obsidian base chassis + chamfered slotted brushed-stainless drip tray (`y = 0 .. 0.16`)
  const baseChassisGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.64, y: 0 },
        { r: 0.66, y: 0.04 },
        { r: 0.66, y: 0.14 },
        { r: 0.63, y: 0.16 },
        { r: 0, y: 0.16 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 7.5),
    }),
  );
  new Mesh3D({
    label: 'philips5500BaseChassis',
    geometry: baseChassisGeo,
    material: obsidianMat,
    position: { x: 0, y: 0, z: 0.04 },
    scale: { x: 1.0, y: 1.0, z: 1.18 },
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  // Brushed stainless-steel drip tray deck & 6 recessed dark drainage slots (`z = 0.24 .. 0.78`)
  const dripDeckGeo = bag.trackGeo(new CubeGeometry({ width: 1.16, height: 0.036, depth: 0.56 }));
  new Mesh3D({
    label: 'philips5500StainlessDripTray',
    geometry: dripDeckGeo,
    material: brushedSteelMat,
    position: { x: 0, y: 0.148, z: 0.48 },
    castShadow: false,
    receiveShadow: true,
    parent: root,
  });
  const dripRimGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: -0.57, y: 0.164, z: 0.75 },
        { x: 0.57, y: 0.164, z: 0.75 },
      ],
      radius: 0.014,
      radialSegments: 10,
    }),
  );
  new Mesh3D({ label: 'philips5500DripFrontEdge', geometry: dripRimGeo, material: champagneTrimMat, parent: root });

  const slotGeo = bag.trackGeo(new CubeGeometry({ width: 0.88, height: 0.008, depth: 0.022 }));
  for (let i = 0; i < 6; i++) {
    new Mesh3D({
      label: `philips5500DripSlot_${i}`,
      geometry: slotGeo,
      material: darkSlotMat,
      position: { x: 0, y: 0.168, z: 0.28 + i * 0.075 },
      parent: root,
    });
  }

  // 2. Main Rear Matte-Obsidian Super-Auto Tower (`y = 0.12 .. 2.08`, `z = -0.64 .. +0.24`)
  const towerGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.12 },
        { r: 0.62, y: 0.12 },
        { r: 0.63, y: 0.22 },
        { r: 0.63, y: 1.98 },
        { r: 0.60, y: 2.08 },
        { r: 0, y: 2.08 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 8.0),
    }),
  );
  new Mesh3D({
    label: 'philips5500MainTower',
    geometry: towerGeo,
    material: obsidianMat,
    position: { x: 0, y: 0, z: -0.22 },
    scale: { x: 1.0, y: 1.0, z: 0.78 },
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  // Warm brushed dark-titanium recessed front splashback panel behind cup & spouts!
  const splashGeo = bag.trackGeo(new CubeGeometry({ width: 1.08, height: 1.44, depth: 0.04 }));
  new Mesh3D({
    label: 'philips5500TitaniumSplashback',
    geometry: splashGeo,
    material: darkTitaniumMat,
    position: { x: 0, y: 0.88, z: 0.265 },
    receiveShadow: true,
    parent: root,
  });

  // Flush smoked right-side 1.8L water tank + internal white AquaClean filter cartridge (`philips5500.png`!)
  const tankGeo = bag.trackGeo(new CubeGeometry({ width: 0.14, height: 1.32, depth: 0.76 }));
  const tankMesh = new Mesh3D({
    label: 'philips5500SmokedWaterTank',
    geometry: tankGeo,
    material: smokedTankMat,
    position: { x: 0.59, y: 0.84, z: -0.20 },
    parent: root,
  });
  tankMesh.renderOrder = 6;
  const aquaFilterGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.28 },
        { r: 0.045, y: 0.28 },
        { r: 0.048, y: 0.96 },
        { r: 0, y: 0.96 },
      ],
      radialSegments: 16,
    }),
  );
  new Mesh3D({
    label: 'philips5500AquaCleanFilter',
    geometry: aquaFilterGeo,
    material: aquaCleanMat,
    position: { x: 0.58, y: 0, z: -0.22 },
    parent: root,
  });

  // Smoked dark rear bean-hopper lid crowning top of tower (`y = 2.08 .. 2.24`)
  const hopperGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 2.08 },
        { r: 0.46, y: 2.08 },
        { r: 0.47, y: 2.20 },
        { r: 0.44, y: 2.24 },
        { r: 0, y: 2.24 },
      ],
      radialSegments: 48,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 6.5),
    }),
  );
  new Mesh3D({
    label: 'philips5500BeanHopperLid',
    geometry: hopperGeo,
    material: smokedHopperMat,
    position: { x: 0.04, y: 0, z: -0.28 },
    scale: { x: 1.0, y: 1.0, z: 0.72 },
    castShadow: true,
    parent: root,
  });

  // 3. Cantilevered Forehead Console + Champagne-Titanium Bezel + Live 512x184 5-Drink Touchscreen (`y = 1.62 .. 2.12`)
  const consoleGroup = new Container3D({
    label: 'philips5500TouchscreenConsole',
    position: { x: 0, y: 1.88, z: 0.44 },
    rotation: { x: -0.22, y: 0, z: 0 },
    parent: root,
  });
  const consoleHousingGeo = bag.trackGeo(new CubeGeometry({ width: 1.24, height: 0.46, depth: 0.36 }));
  new Mesh3D({
    label: 'philips5500ConsoleHousing',
    geometry: consoleHousingGeo,
    material: obsidianMat,
    position: { x: 0, y: 0, z: -0.14 },
    castShadow: true,
    receiveShadow: true,
    parent: consoleGroup,
  });
  const bezelTrimGeo = bag.trackGeo(new CubeGeometry({ width: 1.22, height: 0.44, depth: 0.04 }));
  new Mesh3D({
    label: 'philips5500ConsoleChampagneBezel',
    geometry: bezelTrimGeo,
    material: champagneTrimMat,
    position: { x: 0, y: 0, z: 0.036 },
    castShadow: false,
    receiveShadow: true,
    parent: consoleGroup,
  });

  // Live 512x184 string-diff cached 5-Drink Forehead Touchscreen (`flipV: true`, matching `philips5500.png`!)
  let uiCanvas: HTMLCanvasElement | null = null;
  let uiCtx: CanvasRenderingContext2D | null = null;
  let uiTex: Texture | null = null;
  let lastUiKey = '';
  let lastPhaseSeen: string = 'idle';

  const redrawTouchscreen = (phase: string, progress01: number): void => {
    if (!uiCtx || !uiTex) return;
    const activeIcon = phase === 'bloom' ? 1 : phase === 'pour' || phase === 'drawdown' ? 2 : 2;
    const pctStep = Math.round(progress01 * 10);
    const key = `${phase}|${activeIcon}|${pctStep}`;
    if (key === lastUiKey) return;
    lastUiKey = key;
    lastPhaseSeen = phase;

    const W = 512;
    const H = 184;
    uiCtx.clearRect(0, 0, W, H);

    // Deep glossy black touchscreen background w/ warm radial drink spotlight glow
    uiCtx.fillStyle = '#090b0c';
    uiCtx.fillRect(0, 0, W, H);
    const glow = uiCtx.createRadialGradient(W * 0.5, H * 0.44, 16, W * 0.5, H * 0.44, 220);
    glow.addColorStop(0, 'rgba(210, 152, 92, 0.24)');
    glow.addColorStop(1, 'rgba(9, 11, 12, 0)');
    uiCtx.fillStyle = glow;
    uiCtx.fillRect(0, 0, W, H);

    // Subtle glass hairline frame
    uiCtx.strokeStyle = 'rgba(206, 192, 174, 0.34)';
    uiCtx.lineWidth = 4;
    uiCtx.strokeRect(4, 4, W - 8, H - 8);

    // Draw the 5 iconic illuminated Philips 5500 drink icons (`Espresso | Cappuccino | Latte Macchiato | Flat White | Americano`)
    const xs = [72, 164, 256, 348, 440];
    const isActiveBrew = phase !== 'idle';
    for (let i = 0; i < 5; i++) {
      const cx = xs[i];
      const cy = 76;
      const selected = isActiveBrew && i === activeIcon;
      if (selected) {
        uiCtx.strokeStyle = '#f2b868';
        uiCtx.lineWidth = 3;
        uiCtx.fillStyle = 'rgba(242, 184, 104, 0.14)';
        uiCtx.beginPath();
        uiCtx.roundRect(cx - 34, 22, 68, 98, 12);
        uiCtx.fill();
        uiCtx.stroke();
      }
      if (i === 0) {
        // Espresso demitasse
        uiCtx.fillStyle = '#4a1d08';
        uiCtx.fillRect(cx - 14, cy - 4, 28, 22);
        uiCtx.fillStyle = '#c8823c';
        uiCtx.fillRect(cx - 14, cy - 10, 28, 6);
        uiCtx.strokeStyle = 'rgba(235, 240, 242, 0.8)';
        uiCtx.lineWidth = 2.5;
        uiCtx.strokeRect(cx - 15, cy - 14, 30, 34);
      } else if (i === 1) {
        // Cappuccino cup
        uiCtx.fillStyle = '#8b4e24';
        uiCtx.fillRect(cx - 18, cy - 6, 36, 24);
        uiCtx.fillStyle = '#f7f1e6';
        uiCtx.fillRect(cx - 18, cy - 18, 36, 12);
        uiCtx.strokeStyle = 'rgba(240, 240, 240, 0.85)';
        uiCtx.lineWidth = 2.5;
        uiCtx.strokeRect(cx - 19, cy - 20, 38, 40);
      } else if (i === 2) {
        // Tall 3-layer Latte Macchiato glass (center hero icon!)
        uiCtx.fillStyle = '#f1e7d5';
        uiCtx.fillRect(cx - 15, cy + 4, 30, 22);
        uiCtx.fillStyle = '#7c3d18';
        uiCtx.fillRect(cx - 15, cy - 12, 30, 16);
        uiCtx.fillStyle = '#fcf9f2';
        uiCtx.fillRect(cx - 15, cy - 28, 30, 16);
        uiCtx.strokeStyle = 'rgba(242, 246, 248, 0.9)';
        uiCtx.lineWidth = 2.5;
        uiCtx.strokeRect(cx - 16, cy - 30, 32, 58);
      } else if (i === 3) {
        // Flat White / Café au Lait layered glass
        uiCtx.fillStyle = '#d4b490';
        uiCtx.fillRect(cx - 16, cy - 4, 32, 24);
        uiCtx.fillStyle = '#f7f2e8';
        uiCtx.fillRect(cx - 16, cy - 18, 32, 14);
        uiCtx.strokeStyle = 'rgba(235, 240, 242, 0.82)';
        uiCtx.lineWidth = 2.5;
        uiCtx.strokeRect(cx - 17, cy - 20, 34, 42);
      } else {
        // Tall Black Americano mug
        uiCtx.fillStyle = '#291005';
        uiCtx.fillRect(cx - 15, cy - 16, 30, 38);
        uiCtx.fillStyle = '#9a5824';
        uiCtx.fillRect(cx - 15, cy - 22, 30, 6);
        uiCtx.strokeStyle = 'rgba(235, 240, 242, 0.82)';
        uiCtx.lineWidth = 2.5;
        uiCtx.strokeRect(cx - 16, cy - 24, 32, 48);
      }
    }

    // Bottom status bar: Aroma Strength bean dots + live brew phase telemetry
    const statusLabel =
      phase === 'idle'
        ? 'LATTEGO 5500 · READY'
        : phase === 'prep'
          ? 'PRE-WARM RINSE · SAS'
          : phase === 'bloom'
            ? 'LATTEGO CYCLONIC FROTH'
            : phase === 'pour'
              ? 'BREWING ESPRESSO · 9 BAR'
              : phase === 'drawdown'
                ? 'LAYERING SILKY CREMA'
                : 'DRINK READY · ENJOY!';

    uiCtx.fillStyle = isActiveBrew ? '#ffd898' : '#b8d6c8';
    uiCtx.font = '700 22px Plus Jakarta Sans, system-ui, sans-serif';
    uiCtx.textAlign = 'left';
    uiCtx.textBaseline = 'middle';
    uiCtx.fillText(statusLabel, 26, 152);

    // 5 Aroma Strength bean pips on right
    for (let b = 0; b < 5; b++) {
      uiCtx.fillStyle = b < 4 ? '#f2b868' : 'rgba(255,255,255,0.22)';
      uiCtx.beginPath();
      uiCtx.arc(410 + b * 18, 152, 5.5, 0, Math.PI * 2);
      uiCtx.fill();
    }

    uiTex.source.update();
  };

  if (typeof document !== 'undefined') {
    uiCanvas = document.createElement('canvas');
    uiCanvas.width = 512;
    uiCanvas.height = 184;
    uiCtx = uiCanvas.getContext('2d');
    if (uiCtx) {
      uiTex = bag.trackTex(Texture.from(uiCanvas), uiCanvas);
      redrawTouchscreen('idle', 0);
      const screenGeo = bag.trackGeo(new PlaneGeometry({ width: 1.14, height: 0.39, flipV: true }));
      const screenMat = bag.trackMat(new FlatMaterial({ baseColorTexture: uiTex, fog: false }));
      new Mesh3D({
        label: 'philips5500TouchscreenDisplay',
        geometry: screenGeo,
        material: screenMat,
        position: { x: 0, y: 0, z: 0.060 },
        parent: consoleGroup,
      });
    }
  }

  // 4. Height-Adjustable Brushed-Chrome Dual Coffee Spout Head (`x = -0.02, y = 1.06..1.58, z = 0.44`)
  const spoutBlockGeo = bag.trackGeo(new CubeGeometry({ width: 0.28, height: 0.44, depth: 0.24 }));
  new Mesh3D({
    label: 'philips5500ChromeSpoutBlock',
    geometry: spoutBlockGeo,
    material: darkTitaniumMat,
    position: { x: -0.02, y: 1.38, z: 0.40 },
    castShadow: true,
    parent: root,
  });
  const spoutCapGeo = bag.trackGeo(new CubeGeometry({ width: 0.24, height: 0.40, depth: 0.04 }));
  new Mesh3D({
    label: 'philips5500SpoutChromeFront',
    geometry: spoutCapGeo,
    material: brushedSteelMat,
    position: { x: -0.02, y: 1.38, z: 0.51 },
    parent: root,
  });
  const nozzleGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.018, y: 1.05 },
        { r: 0.022, y: 1.16 },
        { r: 0.026, y: 1.18 },
      ],
      radialSegments: 14,
    }),
  );
  new Mesh3D({ label: 'philips5500SpoutLeft', geometry: nozzleGeo, material: brushedSteelMat, position: { x: -0.075, y: 0, z: 0.45 }, parent: root });
  new Mesh3D({ label: 'philips5500SpoutRight', geometry: nozzleGeo, material: brushedSteelMat, position: { x: 0.035, y: 0, z: 0.45 }, parent: root });

  // 5. Iconic Front-Left Crystal-Clear `LatteGo` Cyclonic Milk Carafe (`x = -0.45, y = 0.44..1.38, z = 0.46`)
  const latteGoGroup = new Container3D({
    label: 'philips5500LatteGoCarafeGroup',
    position: { x: -0.46, y: 0, z: 0.46 },
    parent: root,
  });
  const latteGoBodyGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.44 },
        { r: 0.16, y: 0.44 },
        { r: 0.18, y: 0.49 },
        { r: 0.225, y: 1.18 },
        { r: 0.235, y: 1.24 },
      ],
      radialSegments: 44,
      wallThickness: 0.022,
      floorThickness: 0.032,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 4.2),
    }),
  );
  const latteGoGlassMesh = new Mesh3D({
    label: 'philips5500LatteGoClearChamber',
    geometry: latteGoBodyGeo,
    material: clearCarafeGlassMat,
    parent: latteGoGroup,
  });
  latteGoGlassMesh.renderOrder = 6;

  // Chilled creamy white milk standing cleanly inside the crystal LatteGo carafe!
  const carafeMilkGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.155, y: 0 },
        { r: 0.196, y: 0.50 },
        { r: 0, y: 0.50 },
      ],
      radialSegments: 40,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 4.2),
    }),
  );
  const carafeMilkMesh = new Mesh3D({
    label: 'philips5500LatteGoMilkFill',
    geometry: carafeMilkGeo,
    material: milkMat,
    position: { x: 0, y: 0.475, z: 0 },
    parent: latteGoGroup,
  });
  carafeMilkMesh.renderOrder = 4;

  // Matte-charcoal LatteGo snap-on cyclonic froth lid + diagonal front froth spout aiming over glass cup!
  const latteGoLidGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 1.22 },
        { r: 0.245, y: 1.22 },
        { r: 0.248, y: 1.32 },
        { r: 0.21, y: 1.37 },
        { r: 0, y: 1.38 },
      ],
      radialSegments: 40,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 4.2),
    }),
  );
  new Mesh3D({
    label: 'philips5500LatteGoLid',
    geometry: latteGoLidGeo,
    material: obsidianMat,
    castShadow: true,
    parent: latteGoGroup,
  });
  const frothNozzleGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0.16, y: 1.24, z: 0.04 },
        { x: 0.30, y: 1.15, z: 0.05 },
        { x: 0.38, y: 1.07, z: 0.04 },
      ],
      radius: (t) => 0.046 - t * 0.012,
      radialSegments: 14,
    }),
  );
  new Mesh3D({
    label: 'philips5500LatteGoFrothNozzle',
    geometry: frothNozzleGeo,
    material: obsidianMat,
    castShadow: true,
    parent: latteGoGroup,
  });

  // 6. Double-Walled Borosilicate Cappuccino Glass Cup (`x = -0.02, y = 0.16..0.86, z = 0.46`)
  const cupGroup = new Container3D({
    label: 'philips5500DoubleWallGlassGroup',
    position: { x: -0.02, y: 0.165, z: 0.46 },
    parent: root,
  });
  const outerGlassGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.165, y: 0 },
        { r: 0.215, y: 0.14 },
        { r: 0.245, y: 0.62 },
        { r: 0.255, y: 0.69 },
      ],
      radialSegments: 44,
      wallThickness: 0.024,
      floorThickness: 0.042,
    }),
  );
  const cupGlassMesh = new Mesh3D({
    label: 'philips5500DoubleWallGlass',
    geometry: outerGlassGeo,
    material: clearCarafeGlassMat,
    parent: cupGroup,
  });
  cupGlassMesh.renderOrder = 6;

  // Dynamic 3-layer cappuccino fill strictly hidden at `0.0g IDLE/PREP` (`BT-054`!)
  // Sized with authentic double-walled borosilicate air-gap clearance so zero inner-glass Z-fighting occurs!
  const milkLayerGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.144, y: 0 },
        { r: 0.172, y: 0.24 },
        { r: 0, y: 0.24 },
      ],
      radialSegments: 36,
    }),
  );
  const milkLayerMesh = new Mesh3D({
    label: 'philips5500CupSteamedMilk',
    geometry: milkLayerGeo,
    material: steamedMilkMat,
    position: { x: 0, y: 0.045, z: 0 },
    visible: false,
    parent: cupGroup,
  });
  milkLayerMesh.renderOrder = 4;

  const espressoLayerGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.172, y: 0 },
        { r: 0.188, y: 0.20 },
        { r: 0, y: 0.20 },
      ],
      radialSegments: 36,
    }),
  );
  const espressoLayerMesh = new Mesh3D({
    label: 'philips5500CupEspressoBand',
    geometry: espressoLayerGeo,
    material: espressoLayerMat,
    position: { x: 0, y: 0.28, z: 0 },
    visible: false,
    parent: cupGroup,
  });
  espressoLayerMesh.renderOrder = 4;

  const foamCapGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.188, y: 0 },
        { r: 0.194, y: 0.11 },
        { r: 0.165, y: 0.155 },
        { r: 0, y: 0.168 },
      ],
      radialSegments: 36,
    }),
  );
  const foamCapMesh = new Mesh3D({
    label: 'philips5500CupMicrofoamDome',
    geometry: foamCapGeo,
    material: microfoamMat,
    position: { x: 0, y: 0.46, z: 0 },
    visible: false,
    parent: cupGroup,
  });
  foamCapMesh.renderOrder = 5;

  const cremaKissGeo = bag.trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.094, y: 0 },
        { r: 0.094, y: 0.016 },
        { r: 0.055, y: 0.022 },
        { r: 0, y: 0.024 },
      ],
      radialSegments: 28,
    }),
  );
  const cremaKissMesh = new Mesh3D({
    label: 'philips5500CupCremaKiss',
    geometry: cremaKissGeo,
    material: cremaMat,
    position: { x: 0, y: 0.632, z: 0 },
    visible: false,
    parent: cupGroup,
  });
  cremaKissMesh.renderOrder = 5;

  // Dynamic twin chrome-spout espresso streams + silky LatteGo milk froth stream!
  const streamGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: 1.06, z: 0 },
        { x: 0, y: 0.46, z: 0 },
      ],
      radius: 0.011,
      radialSegments: 10,
    }),
  );
  const espStreamL = new Mesh3D({
    label: 'philips5500EspressoStreamL',
    geometry: streamGeo,
    material: espressoStreamMat,
    position: { x: -0.075, y: 0, z: 0.45 },
    visible: false,
    parent: root,
  });
  const espStreamR = new Mesh3D({
    label: 'philips5500EspressoStreamR',
    geometry: streamGeo,
    material: espressoStreamMat,
    position: { x: 0.035, y: 0, z: 0.45 },
    visible: false,
    parent: root,
  });
  const frothStreamGeo = bag.trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: -0.09, y: 1.07, z: 0.49 },
        { x: -0.04, y: 0.88, z: 0.47 },
        { x: -0.02, y: 0.48, z: 0.46 },
      ],
      radius: 0.018,
      radialSegments: 10,
    }),
  );
  const frothStreamMesh = new Mesh3D({
    label: 'philips5500MilkFrothStream',
    geometry: frothStreamGeo,
    material: microfoamMat,
    visible: false,
    parent: root,
  });
  espStreamL.renderOrder = 5;
  espStreamR.renderOrder = 5;
  frothStreamMesh.renderOrder = 5;

  return {
    methodId: 'philips5500',
    root,
    pourTargetLocal: { x: -0.02, y: 0.84, z: 0.46 },
    pourEnvelope: { topRimY: 2.26, rimOuterRadius: 0.68, rightExtentX: 0.72 },
    pourSpiralRadius: 0.08,
    steamOriginLocal: { x: -0.02, y: 0.88, z: 0.46 },
    usesGooseneckPour: false,
    beanjaminAnchor: { x: -1.46, z: 0.30, rotY: 0.36 },
    update(p) {
      redrawTouchscreen(p.phase, p.progress01);

      const hasDrink = p.phase !== 'idle' && p.phase !== 'prep' && p.waterLevel01 > 0.005;
      const isFrothing = p.phase === 'bloom' || (p.phase === 'pour' && p.progress01 < 0.35 && p.activeStepKind !== 'machine_extract');
      const isPullingEspresso =
        p.activeStepKind === 'machine_extract' ||
        p.phase === 'pour' ||
        (p.phase === 'drawdown' && p.progress01 < 0.85);

      frothStreamMesh.visible = hasDrink && isFrothing;
      espStreamL.visible = hasDrink && isPullingEspresso;
      espStreamR.visible = hasDrink && isPullingEspresso;

      // LatteGo milk carafe gently depletes from 100% -> 74% as milk froths into glass!
      const carafeScaleY = hasDrink ? Math.max(0.72, 1.0 - p.waterLevel01 * 0.26) : 1.0;
      carafeMilkMesh.scale.set(1, carafeScaleY, 1);

      milkLayerMesh.visible = hasDrink;
      espressoLayerMesh.visible = hasDrink && (p.phase !== 'bloom' || p.waterLevel01 > 0.22);
      foamCapMesh.visible = hasDrink;
      cremaKissMesh.visible = hasDrink && (p.phase === 'pour' || p.phase === 'drawdown' || p.phase === 'complete' || p.phase === 'cupping');

      if (hasDrink) {
        const lvl = Math.max(0.12, Math.min(1, p.waterLevel01));
        const milkH = Math.min(1, lvl * 1.15);
        milkLayerMesh.scale.set(1, milkH, 1);
        const espH = Math.max(0.12, Math.min(1, (lvl - 0.14) * 1.25));
        espressoLayerMesh.position.y = 0.045 + 0.24 * milkH + 0.002;
        espressoLayerMesh.scale.set(1, espH, 1);
        const foamBaseY = espressoLayerMesh.visible
          ? espressoLayerMesh.position.y + 0.20 * espH + 0.002
          : 0.045 + 0.24 * milkH + 0.002;
        const foamScale = 0.55 + lvl * 0.45;
        foamCapMesh.position.y = foamBaseY;
        foamCapMesh.scale.set(1, foamScale, 1);
        cremaKissMesh.position.y = foamBaseY + 0.165 * foamScale;

        const cremaRaw = cremaMat as unknown as { swirlSpeed?: number };
        cremaRaw.swirlSpeed = p.reducedMotion ? 0 : isPullingEspresso ? 1.5 : 0.35;

        if (!p.reducedMotion) {
          const pulse = 0.90 + 0.14 * Math.sin(p.timeSec * 13);
          if (espStreamL.visible) espStreamL.scale.set(pulse, 1, pulse);
          if (espStreamR.visible) espStreamR.scale.set(pulse, 1, pulse);
        }
      }
    },
    onContextRestored() {
      lastUiKey = '';
      redrawTouchscreen(lastPhaseSeen, 0);
    },
    dispose: () => {
      root.removeFromParent();
      bag.dispose();
    },
  };
}

/** Factory creating any of the 11 sculpted modern specialty & super-auto brewer rigs (`BT-128` / `S14`). */
export function createModernSpecialtyVessel(
  methodId: ModernSpecialtyMethodId,
  espressoCremaBit: ShaderBit,
): VesselRig {
  switch (methodId) {
    case 'orea_v4':
      return buildOreaV4();
    case 'origami':
      return buildOrigami();
    case 'april':
      return buildApril();
    case 'fellow_stagg_x':
      return buildFellowStaggX();
    case 'cafec_deep_27':
      return buildCafecDeep27();
    case 'timemore_b75':
      return buildTimemoreB75();
    case 'nextlevel_pulsar':
      return buildNextLevelPulsar();
    case 'ceado_hoop':
      return buildCeadoHoop();
    case 'fellow_aiden':
      return buildFellowAiden();
    case 'flair_58':
      return buildFlair58(espressoCremaBit);
    case 'philips5500':
      return buildPhilips5500(espressoCremaBit);
  }
}

/** Type guard identifying our 11 modern specialty & Philips 5500 super-auto rigs cleanly. */
export function isModernSpecialtyMethod(id: BrewMethodId): id is ModernSpecialtyMethodId {
  return (
    id === 'orea_v4' ||
    id === 'origami' ||
    id === 'april' ||
    id === 'fellow_stagg_x' ||
    id === 'cafec_deep_27' ||
    id === 'timemore_b75' ||
    id === 'nextlevel_pulsar' ||
    id === 'ceado_hoop' ||
    id === 'fellow_aiden' ||
    id === 'flair_58' ||
    id === 'philips5500'
  );
}
