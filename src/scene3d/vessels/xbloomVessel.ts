/**
 * BeanTelligence — Sculpted 3D xBloom Studio All-in-One Barista Tower (`@pixi/3d@0.2.1`)
 *
 * Authentic industrial-design tribute to the commercial xBloom Studio (170 x 204 x 426 mm
 * vertical monolith):
 * - Monolithic matte-anodized Midnight CNC aluminum rear spine + brushed champagne chamfer trim
 * - Integrated left-shoulder 48mm conical burr grinder w/ 80-step knurled dial, animated sliding
 *   magnetic bean cap revealing roasted coffee beans, brushed-stainless anti-static ionizer chute,
 *   magnetic dosing cup (with live `prep` grounds stream, micro-vibration & collision-free transfer
 *   choreography — strictly hidden at `idle`!)
 * - Cantilevered overhead brewer canopy housing an articulated kinematic omni-directional water
 *   nozzle executing distinct `CENTER`, `CIRCULAR`, and `SPIRAL` pour trajectories with live
 *   laminar water stream and matching diegetic overhead bed guide rings
 * - Suspended ribbed Omni Dripper 2 (18 vertical Hyperflow ribs) + Kalita 155 wave filter +
 *   deformable coffee slurry bed + `bloom` CO2 micro-bubbles + `pour`/`drawdown` amber extraction
 *   drip stream into the crystal-clear borosilicate tasting server on the integrated scale deck
 * - Signature front control console with 3 machined knurled brushed-aluminum rotary dials rotating
 *   proportionally to `grindStep`, `tempC`, and `pourFlow01`, backlit status rings, and a
 *   string-diff cached dynamic dot-matrix OLED faceplate driven by live NFC / BLE telemetry
 */

import {
  Container3D,
  FlatMaterial,
  Material3D,
  Mesh3D,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
} from '@pixi/3d';
import { Color, Texture } from 'pixi.js';
import {
  createDeformableDiscGeometry,
  createLatheGeometry,
  createTubeAlongCurveGeometry,
  sampleCatmullRom3D,
  updateDeformableSlurryDisc,
} from '../geometry/lathe.ts';
import { KILN_POP_PALETTE } from '../sceneTypes.ts';
import type { RoastLevel } from '../sceneTypes.ts';
import type { VesselRig } from './vesselFactory.ts';

/** Bespoke zero-clip camera AABBs for xBloom Studio (`Bar`, `Pour`, `Scale` macro). */
export const XBLOOM_STUDIO_CAMERA_BOUNDS = {
  pour: {
    minX: -0.80,
    maxX: 0.90,
    minY: 1.04,
    maxY: 2.74,
    minZ: -0.45,
    maxZ: 0.64,
  },
  scale: {
    // Tight perpendicular front-console macro framing all 3 knurled dials + enlarged 512x160 OLED + lower server meniscus (`BT-142`)!
    minX: -0.52,
    maxX: 0.56,
    minY: -0.02,
    maxY: 0.46,
    minZ: 0.20,
    maxZ: 0.72,
  },
} as const;

function squircleRadius(theta: number, baseR: number, n = 5.5): number {
  const c = Math.abs(Math.cos(theta));
  const s = Math.abs(Math.sin(theta));
  const denom = Math.pow(Math.pow(c, n) + Math.pow(s, n), 1 / n);
  return baseR / Math.max(0.5, denom);
}

function computeBedHex(roastLevel: RoastLevel, wetness01: number): number {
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

function computeBrewLiquidHex(progress01: number): number {
  const light = new Color(0x5c1f08);
  const rich = new Color(0x2d0b03);
  const t = Math.min(1, Math.max(0, progress01));
  return new Color([
    light.red + (rich.red - light.red) * t,
    light.green + (rich.green - light.green) * t,
    light.blue + (rich.blue - light.blue) * t,
  ]).toNumber();
}

function smoothstep01(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

interface XBloomDotMatrixDisplay {
  readonly texture: Texture;
  update(topLeft: string, topRight: string, bottomLine: string, accentHex: string): void;
  forceRedraw(): void;
  dispose(): void;
}

/**
 * String-diff cached miniature high-DPI dot-matrix OLED faceplate (`GRIND 58 · SPIRAL / 93°C · 15g`).
 * Uploads to GPU ONLY when formatted readout text or accent state actually changes (zero per-frame uploads!).
 */
function createXBloomDotMatrixDisplay(): XBloomDotMatrixDisplay | null {
  if (typeof document === 'undefined') return null;
  const W = 512;
  const H = 160;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const texture = Texture.from(canvas);
  let lastKey = '';

  let lastArgs: [string, string, string, string] = [
    'GRIND 58 · 90R',
    'IDLE',
    '93°C · 15g',
    '#8ef0c8',
  ];

  const redraw = (
    topLeft: string,
    topRight: string,
    bottomLine: string,
    accentHex: string,
  ): void => {
    const key = `${topLeft}|${topRight}|${bottomLine}|${accentHex}`;
    if (key === lastKey) return;
    lastKey = key;
    lastArgs = [topLeft, topRight, bottomLine, accentHex];

    ctx.fillStyle = '#090d0c';
    ctx.fillRect(0, 0, W, H);

    // Subtle recessed brushed hairline bezel
    ctx.strokeStyle = 'rgba(204, 184, 150, 0.44)';
    ctx.lineWidth = 5;
    ctx.strokeRect(3, 3, W - 6, H - 6);

    // Micro LED matrix grid dots
    ctx.fillStyle = 'rgba(255, 245, 228, 0.055)';
    for (let y = 14; y < H - 12; y += 10) {
      for (let x = 14; x < W - 12; x += 10) {
        ctx.fillRect(x, y, 3, 3);
      }
    }

    // Subtle hairline separator between telemetry meta row & hero readout
    ctx.fillStyle = 'rgba(255, 245, 228, 0.16)';
    ctx.fillRect(16, 68, W - 32, 2);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9ef6d2';
    ctx.font = '800 32px monospace';
    ctx.fillText(topLeft, 18, 52);

    ctx.textAlign = 'right';
    ctx.fillStyle = accentHex;
    ctx.font = '800 32px monospace';
    ctx.fillText(topRight, W - 18, 52);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 52px monospace';
    ctx.fillText(bottomLine, 18, 134);

    texture.source.update();
  };

  redraw('GRIND 58 · 90R', 'IDLE', '93°C · 15g', '#8ef0c8');

  return {
    texture,
    update: redraw,
    forceRedraw(): void {
      lastKey = '';
      redraw(lastArgs[0], lastArgs[1], lastArgs[2], lastArgs[3]);
    },
    dispose(): void {
      texture.destroy(true);
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}

/**
 * Builds our custom sculpted 3D **xBloom Studio** machine rig (`usesGooseneckPour: false`)
 * with animated overhead kinematic pour nozzle (`CENTER` / `CIRCULAR` / `SPIRAL`),
 * `prep` sliding bean cap + grinder grounds stream + dosing-cup choreography,
 * ribbed Omni Dripper 2 + CO2 bloom bubbles + Hyperflow extraction drip stream,
 * crystal-clear borosilicate tasting server, proportionally rotating triple knurled rotary dials,
 * and live string-diff cached dot-matrix OLED display.
 */
export function createXBloomStudioVessel(): VesselRig {
  const geometries: Array<{ destroy(destroyBuffers?: boolean): void }> = [];
  const materials: Array<{ destroy(): void }> = [];

  const trackGeo = <T extends { destroy(destroyBuffers?: boolean): void }>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends { destroy(): void }>(m: T): T => {
    materials.push(m);
    return m;
  };

  const root = new Container3D({ label: 'vessel_xbloom_studio' });

  // Calibrated matte-anodized CNC aluminum, brushed titanium/champagne, smoked Tritan & glass PBR
  const midnightCncMat = trackMat(
    new Material3D({
      baseColor: 0x23262a,
      roughness: 0.62,
      metallic: 0.22,
      ior: 1.42,
      specular: { factor: 0.36, color: 0xfff5e8 },
    }),
  );
  const slateTrimMat = trackMat(
    new Material3D({
      baseColor: 0x31363c,
      roughness: 0.54,
      metallic: 0.34,
      specular: { factor: 0.42, color: 0xf4f6f8 },
    }),
  );
  const brushedAluminumMat = trackMat(
    new Material3D({
      baseColor: 0xc2c9cf,
      roughness: 0.24,
      metallic: 0.92,
      anisotropy: { strength: 0.62, rotation: 0 },
    }),
  );
  const dialNotchMat = trackMat(
    new Material3D({
      baseColor: 0x0f1215,
      roughness: 0.78,
      metallic: 0,
      specular: { factor: 0.12 },
    }),
  );
  const champagneBrassMat = trackMat(
    new Material3D({
      baseColor: KILN_POP_PALETTE.brushedBrass,
      roughness: 0.24,
      metallic: 0.92,
      anisotropy: { strength: 0.58, rotation: 0 },
    }),
  );
  const matteSiliconeMat = trackMat(
    new Material3D({
      baseColor: 0x171a1d,
      roughness: 0.84,
      metallic: 0,
      ior: 1.36,
      specular: { factor: 0.18 },
    }),
  );
  const omniDripperMat = trackMat(
    new Material3D({
      baseColor: 0x282d33,
      roughness: 0.48,
      metallic: 0.08,
      ior: 1.44,
      specular: { factor: 0.34, color: 0xeef3f6 },
    }),
  );
  const paperFilterMat = trackMat(
    new Material3D({
      baseColor: 0xf1e7d6,
      roughness: 0.92,
      metallic: 0,
      sheen: { color: 0xfff8ee, roughness: 0.78 },
    }),
  );
  const serverGlassMat = trackMat(
    new Material3D({
      baseColor: 0xdff0f3,
      roughness: 0.03,
      metallic: 0.04,
      ior: 1.47,
      alphaMode: 'blend',
      alpha: 0.17,
      specular: { factor: 0.85, color: 0xffffff },
      clearcoat: { factor: 0.72, roughness: 0.04 },
    }),
  );
  const glassRimMat = trackMat(
    new Material3D({
      baseColor: 0xcbe2e6,
      roughness: 0.08,
      metallic: 0.06,
      alphaMode: 'blend',
      alpha: 0.44,
      clearcoat: { factor: 0.95, roughness: 0.03 },
    }),
  );
  const waterTankMat = trackMat(
    new Material3D({
      baseColor: 0x74858d,
      roughness: 0.14,
      metallic: 0.04,
      ior: 1.49,
      alphaMode: 'blend',
      alpha: 0.44,
      specular: { factor: 0.75, color: 0xf0f8fa },
    }),
  );
  const dialGlowMat = trackMat(
    new Material3D({
      baseColor: 0x2d7a53,
      roughness: 0.30,
      emissive: { color: 0x45d48a, strength: 0.95 },
    }),
  );
  const streamMat = trackMat(
    new Material3D({
      baseColor: 0xa4ddf6,
      roughness: 0.04,
      metallic: 0.05,
      alphaMode: 'blend',
      alpha: 0.86,
      emissive: { color: 0xdff5ff, strength: 0.42 },
      clearcoat: { factor: 0.92, roughness: 0.04 },
    }),
  );
  const extractionDripMat = trackMat(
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
  const groundsStreamMat = trackMat(
    new Material3D({
      baseColor: KILN_POP_PALETTE.roastMedium,
      roughness: 0.88,
      metallic: 0,
      ior: 1.34,
      specular: { factor: 0.14 },
    }),
  );
  const wholeBeanMat = trackMat(
    new Material3D({
      baseColor: KILN_POP_PALETTE.espressoBean,
      roughness: 0.74,
      metallic: 0,
      ior: 1.36,
      specular: { factor: 0.20 },
    }),
  );
  const patternOuterMat = trackMat(
    new Material3D({
      baseColor: 0xc84b28,
      roughness: 0.28,
      alphaMode: 'blend',
      alpha: 0.80,
      emissive: { color: 0xff6b35, strength: 0.92 },
    }),
  );
  const patternInnerMat = trackMat(
    new Material3D({
      baseColor: 0xe66f3e,
      roughness: 0.28,
      alphaMode: 'blend',
      alpha: 0.74,
      emissive: { color: 0xff824c, strength: 0.86 },
    }),
  );
  const bloomBubbleMat = trackMat(
    new Material3D({
      baseColor: 0xf4cf8e,
      roughness: 0.12,
      metallic: 0.02,
      alphaMode: 'blend',
      alpha: 0.90,
      clearcoat: { factor: 0.88, roughness: 0.05 },
      emissive: { color: 0xc97b28, strength: 0.48 },
    }),
  );
  const slurryMat = trackMat(
    new Material3D({
      baseColor: KILN_POP_PALETTE.roastMedium,
      roughness: 0.58,
      metallic: 0,
      clearcoat: { factor: 0.20, roughness: 0.28 },
    }),
  );
  const liquidMat = trackMat(
    new Material3D({
      baseColor: 0x3b1205,
      roughness: 0.24,
      metallic: 0,
      ior: 1.34,
      specular: { factor: 0.26, color: 0xe6a56e },
      emissive: { color: 0x3d1103, strength: 0.24 },
      clearcoat: { factor: 0.16, roughness: 0.20 },
    }),
  );

  // -------------------------------------------------------------------------
  // 1. Machined Base Plinth + Integrated 0.1g Precision Scale Deck (`y = 0..0.145`)
  // -------------------------------------------------------------------------
  const basePlinthGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.98, y: 0 },
        { r: 1.0, y: 0.025 },
        { r: 1.0, y: 0.125 },
        { r: 0.97, y: 0.145 },
        { r: 0, y: 0.145 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 5.5),
    }),
  );
  new Mesh3D({
    label: 'xbloomBasePlinth',
    geometry: basePlinthGeo,
    material: midnightCncMat,
    position: { x: 0, y: 0, z: 0.04 },
    scale: { x: 0.66, y: 1, z: 0.58 },
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  const baseBrassGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.996, y: 0.020 },
        { r: 1.006, y: 0.024 },
        { r: 1.006, y: 0.036 },
        { r: 0.996, y: 0.040 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 5.5),
    }),
  );
  new Mesh3D({
    label: 'xbloomBaseBrassReveal',
    geometry: baseBrassGeo,
    material: champagneBrassMat,
    position: { x: 0, y: 0, z: 0.04 },
    scale: { x: 0.66, y: 1, z: 0.58 },
    parent: root,
  });

  const scalePadGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.40, y: 0 },
        { r: 0.41, y: 0.014 },
        { r: 0.39, y: 0.020 },
        { r: 0, y: 0.020 },
      ],
      radialSegments: 48,
    }),
  );
  new Mesh3D({
    label: 'xbloomIntegratedScalePad',
    geometry: scalePadGeo,
    material: matteSiliconeMat,
    position: { x: 0.18, y: 0.145, z: 0.18 },
    receiveShadow: true,
    parent: root,
  });
  const scaleRingGeo = trackGeo(
    new TorusGeometry({ radius: 0.408, tube: 0.008, radialSegments: 10, tubularSegments: 48 }),
  );
  new Mesh3D({
    label: 'xbloomScaleStatusRing',
    geometry: scaleRingGeo,
    material: dialGlowMat,
    position: { x: 0.18, y: 0.156, z: 0.18 },
    parent: root,
  });

  // Flush magnetic dock ring under left dosing cup (`x = -0.36, y = 0.147, z = 0.18`)
  const dockRingGeo = trackGeo(
    new TorusGeometry({ radius: 0.175, tube: 0.006, radialSegments: 8, tubularSegments: 36 }),
  );
  new Mesh3D({
    label: 'xbloomMagneticDockRing',
    geometry: dockRingGeo,
    material: champagneBrassMat,
    position: { x: -0.36, y: 0.149, z: 0.18 },
    parent: root,
  });

  // -------------------------------------------------------------------------
  // 2. Monolithic Vertical Rear Tower Spine + Smoked 946ml Rear Water Tank
  // -------------------------------------------------------------------------
  const spineGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.10 },
        { r: 0.98, y: 0.10 },
        { r: 1.0, y: 0.14 },
        { r: 1.0, y: 2.28 },
        { r: 0.96, y: 2.35 },
        { r: 0, y: 2.35 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 6.0),
    }),
  );
  new Mesh3D({
    label: 'xbloomVerticalSpine',
    geometry: spineGeo,
    material: midnightCncMat,
    position: { x: 0, y: 0, z: -0.42 },
    scale: { x: 0.62, y: 1, z: 0.20 },
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  const backplateGeo = trackGeo(new PlaneGeometry({ width: 1.06, height: 1.88 }));
  new Mesh3D({
    label: 'xbloomFrontSplashPlate',
    geometry: backplateGeo,
    material: slateTrimMat,
    position: { x: 0, y: 1.12, z: -0.218 },
    receiveShadow: true,
    parent: root,
  });
  const seamStripGeo = trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: -0.14, y: 0.16, z: -0.214 },
        { x: -0.14, y: 2.04, z: -0.214 },
      ],
      radius: 0.008,
      radialSegments: 10,
    }),
  );
  new Mesh3D({
    label: 'xbloomBayDividerTrim',
    geometry: seamStripGeo,
    material: brushedAluminumMat,
    parent: root,
  });

  const tankGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.14 },
        { r: 0.96, y: 0.14 },
        { r: 0.98, y: 0.20 },
        { r: 0.98, y: 2.16 },
        { r: 0.94, y: 2.22 },
        { r: 0, y: 2.22 },
      ],
      radialSegments: 48,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 5.0),
    }),
  );
  const tankMesh = new Mesh3D({
    label: 'xbloomRearWaterTank',
    geometry: tankGeo,
    material: waterTankMat,
    position: { x: 0.08, y: 0, z: -0.62 },
    scale: { x: 0.48, y: 1, z: 0.11 },
    castShadow: false,
    receiveShadow: false,
    parent: root,
  });
  tankMesh.renderOrder = 5;

  // -------------------------------------------------------------------------
  // 3. Cantilevered Overhead Canopy + Left 48mm Conical Grinder + Bean Charge & Dosing Cup
  // -------------------------------------------------------------------------
  const canopyGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 2.04 },
        { r: 0.98, y: 2.04 },
        { r: 1.0, y: 2.08 },
        { r: 1.0, y: 2.31 },
        { r: 0.95, y: 2.36 },
        { r: 0, y: 2.36 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 5.5),
    }),
  );
  new Mesh3D({
    label: 'xbloomOverheadCanopy',
    geometry: canopyGeo,
    material: midnightCncMat,
    position: { x: 0, y: 0, z: 0.02 },
    scale: { x: 0.62, y: 1, z: 0.46 },
    castShadow: true,
    receiveShadow: true,
    parent: root,
  });

  const crownTrimGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.996, y: 2.30 },
        { r: 1.008, y: 2.312 },
        { r: 1.008, y: 2.326 },
        { r: 0.996, y: 2.334 },
      ],
      radialSegments: 64,
      modulateRadius: (theta, _v, _y, baseR) => squircleRadius(theta, baseR, 5.5),
    }),
  );
  new Mesh3D({
    label: 'xbloomCanopyCrownTrim',
    geometry: crownTrimGeo,
    material: champagneBrassMat,
    position: { x: 0, y: 0, z: 0.02 },
    scale: { x: 0.62, y: 1, z: 0.46 },
    parent: root,
  });

  const hopperGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.17, y: 2.35 },
        { r: 0.21, y: 2.40 },
        { r: 0.23, y: 2.47 },
        { r: 0.21, y: 2.49 },
      ],
      radialSegments: 40,
      wallThickness: 0.024,
      floorThickness: 0.02,
    }),
  );
  new Mesh3D({
    label: 'xbloomBeanHopper',
    geometry: hopperGeo,
    material: brushedAluminumMat,
    position: { x: -0.34, y: 0, z: 0.08 },
    castShadow: true,
    parent: root,
  });

  // Whole roasted beans nestled inside the intake hopper (revealed when magnetic sliding cap opens during `prep`!)
  const hopperBeansGroup = new Container3D({
    label: 'xbloomHopperBeanCharge',
    position: { x: -0.34, y: 2.435, z: 0.08 },
    visible: false,
    parent: root,
  });
  const beanGeo = trackGeo(new SphereGeometry({ radius: 0.036, widthSegments: 10, heightSegments: 8 }));
  const beanOffsets: ReadonlyArray<readonly [number, number, number, number]> = [
    [-0.06, 0.01, -0.04, 0.3],
    [0.05, 0.015, -0.05, 1.1],
    [0.0, 0.022, 0.01, 2.2],
    [-0.05, 0.012, 0.06, 0.8],
    [0.06, 0.01, 0.05, 1.7],
    [0.0, 0.008, -0.08, 2.6],
  ];
  for (let i = 0; i < beanOffsets.length; i++) {
    const [bx, by, bz, rot] = beanOffsets[i];
    new Mesh3D({
      label: `xbloomHopperBean_${i}`,
      geometry: beanGeo,
      material: wholeBeanMat,
      position: { x: bx, y: by, z: bz },
      scale: { x: 1.25, y: 0.72, z: 0.88 },
      rotation: { x: 0.18, y: rot, z: 0.12 },
      parent: hopperBeansGroup,
    });
  }

  const slidingCapGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 2.485 },
        { r: 0.22, y: 2.485 },
        { r: 0.215, y: 2.515 },
        { r: 0, y: 2.52 },
      ],
      radialSegments: 36,
    }),
  );
  const slidingCapMesh = new Mesh3D({
    label: 'xbloomBeanSlidingCap',
    geometry: slidingCapGeo,
    material: midnightCncMat,
    position: { x: -0.34, y: 0, z: 0.08 },
    castShadow: true,
    parent: root,
  });

  // Dedicated grinder chute group so `phase === 'prep'` drives tactile micro-vibration cleanly!
  const grinderChuteGroup = new Container3D({
    label: 'xbloomGrinderChuteGroup',
    parent: root,
  });
  const grindRingGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.15, y: 1.92 },
        { r: 0.17, y: 1.94 },
        { r: 0.17, y: 2.04 },
        { r: 0.15, y: 2.05 },
      ],
      radialSegments: 48,
      modulateRadius: (theta, _v, _y, baseR) => baseR + Math.sin(theta * 32) * 0.005,
    }),
  );
  const grindCollarMesh = new Mesh3D({
    label: 'xbloomGrindDialCollar',
    geometry: grindRingGeo,
    material: brushedAluminumMat,
    position: { x: -0.34, y: 0, z: 0.12 },
    castShadow: true,
    parent: grinderChuteGroup,
  });
  const chuteGeo = trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: -0.34, y: 1.94, z: 0.12 },
        { x: -0.34, y: 1.76, z: 0.16 },
        { x: -0.34, y: 1.64, z: 0.19 },
      ],
      radius: (t) => 0.072 - t * 0.016,
      radialSegments: 20,
    }),
  );
  new Mesh3D({
    label: 'xbloomAntiStaticChute',
    geometry: chuteGeo,
    material: brushedAluminumMat,
    castShadow: true,
    parent: grinderChuteGroup,
  });

  // Roasted coffee-grounds stream strictly visible ONLY during `prep` / `GRINDING`!
  // Centered around local `(0, y, 0)` so radial width pulsing NEVER drifts horizontally out of the chute!
  const groundsStreamGeo = trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0.005, y: 1.63, z: 0.005 },
        { x: 0, y: 1.04, z: 0 },
        { x: -0.015, y: 0.44, z: -0.005 },
      ],
      radius: (t) => 0.022 + t * 0.010,
      radialSegments: 12,
    }),
  );
  const groundsStreamMesh = new Mesh3D({
    label: 'xbloomGrindGroundsStream',
    geometry: groundsStreamGeo,
    material: groundsStreamMat,
    position: { x: -0.345, y: 0, z: 0.185 },
    visible: false,
    parent: grinderChuteGroup,
  });

  // Docked magnetic matte-charcoal dosing cup + internal mound grouped for clean transfer choreography!
  const dosingCupGroup = new Container3D({
    label: 'xbloomMagneticDosingCupGroup',
    position: { x: -0.36, y: 0.145, z: 0.18 },
    parent: root,
  });
  const dosingCupGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.15, y: 0 },
        { r: 0.17, y: 0.06 },
        { r: 0.19, y: 0.34 },
        { r: 0.21, y: 0.38 },
      ],
      radialSegments: 36,
      wallThickness: 0.02,
      floorThickness: 0.025,
    }),
  );
  new Mesh3D({
    label: 'xbloomMagneticDosingCup',
    geometry: dosingCupGeo,
    material: slateTrimMat,
    castShadow: true,
    receiveShadow: true,
    parent: dosingCupGroup,
  });

  const dosingMoundGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.28 },
        { r: 0.155, y: 0.28 },
        { r: 0.12, y: 0.34 },
        { r: 0.05, y: 0.38 },
        { r: 0, y: 0.395 },
      ],
      radialSegments: 24,
    }),
  );
  const dosingMoundMesh = new Mesh3D({
    label: 'xbloomDosingCupGroundsMound',
    geometry: dosingMoundGeo,
    material: groundsStreamMat,
    visible: false,
    parent: dosingCupGroup,
  });

  // -------------------------------------------------------------------------
  // 4. Articulated Kinematic Omni-Directional Water Dispenser Nozzle (`x = +0.18`)
  // -------------------------------------------------------------------------
  const nozzleGimbalPlateGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 2.02 },
        { r: 0.24, y: 2.02 },
        { r: 0.25, y: 2.04 },
        { r: 0, y: 2.04 },
      ],
      radialSegments: 36,
    }),
  );
  new Mesh3D({
    label: 'xbloomNozzlePlate',
    geometry: nozzleGimbalPlateGeo,
    material: brushedAluminumMat,
    position: { x: 0.18, y: 0, z: 0.18 },
    parent: root,
  });

  const nozzleArmPivot = new Container3D({
    label: 'xbloomKinematicNozzlePivot',
    position: { x: 0.18, y: 2.02, z: 0.18 },
    parent: root,
  });
  const nozzleStemGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.055, y: 0.0 },
        { r: 0.048, y: -0.06 },
        { r: 0.032, y: -0.14 },
        { r: 0.024, y: -0.17 },
        { r: 0, y: -0.17 },
      ],
      radialSegments: 24,
    }),
  );
  const nozzleRingGeo = trackGeo(
    new TorusGeometry({ radius: 0.046, tube: 0.008, radialSegments: 10, tubularSegments: 28 }),
  );
  new Mesh3D({
    label: 'xbloomKinematicNozzleTip',
    geometry: nozzleStemGeo,
    material: brushedAluminumMat,
    castShadow: false,
    parent: nozzleArmPivot,
  });
  new Mesh3D({
    label: 'xbloomNozzleBrassCollar',
    geometry: nozzleRingGeo,
    material: champagneBrassMat,
    position: { x: 0, y: -0.055, z: 0 },
    parent: nozzleArmPivot,
  });

  const streamGeo = trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: -0.17, z: 0 },
        { x: 0, y: -0.44, z: 0 },
        { x: 0, y: -0.71, z: 0 },
      ],
      radius: (t) => 0.017 - t * 0.004,
      radialSegments: 12,
    }),
  );
  const streamMesh = new Mesh3D({
    label: 'xbloomKinematicWaterStream',
    geometry: streamGeo,
    material: streamMat,
    visible: false,
    parent: nozzleArmPivot,
  });
  streamMesh.renderOrder = 8;

  // -------------------------------------------------------------------------
  // 5. Cantilevered Docking Cradle + Ribbed Omni Dripper 2 + Kalita 155 Filter + Slurry + CO2 Bubbles
  // -------------------------------------------------------------------------
  const omniDripperGroup = new Container3D({
    label: 'xbloomOmniDripperGroup',
    parent: root,
  });
  const cradleArmGeo = trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.18, y: 1.24, z: -0.23 },
          { x: 0.18, y: 1.24, z: -0.04 },
          { x: 0.18, y: 1.24, z: 0.12 },
        ],
        4,
      ),
      radius: 0.032,
      ovalScale: 0.55,
      radialSegments: 12,
    }),
  );
  new Mesh3D({
    label: 'xbloomDripperCradleArm',
    geometry: cradleArmGeo,
    material: slateTrimMat,
    castShadow: true,
    parent: omniDripperGroup,
  });
  const cradleRingGeo = trackGeo(
    new TorusGeometry({ radius: 0.34, tube: 0.024, radialSegments: 12, tubularSegments: 44 }),
  );
  new Mesh3D({
    label: 'xbloomDripperCradleRing',
    geometry: cradleRingGeo,
    material: slateTrimMat,
    position: { x: 0.18, y: 1.24, z: 0.18 },
    castShadow: true,
    parent: omniDripperGroup,
  });

  const omniDripperGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0.10, y: 1.17 },
        { r: 0.30, y: 1.20 },
        { r: 0.34, y: 1.26 },
        { r: 0.37, y: 1.56 },
        { r: 0.39, y: 1.62 },
      ],
      radialSegments: 64,
      wallThickness: 0.028,
      floorThickness: 0.026,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        if (isInner || y < 1.24 || y > 1.59) return baseR;
        const rib = Math.pow(0.5 + 0.5 * Math.sin(theta * 18), 2);
        return baseR + rib * 0.014;
      },
    }),
  );
  new Mesh3D({
    label: 'xbloomOmniDripper2',
    geometry: omniDripperGeo,
    material: omniDripperMat,
    position: { x: 0.18, y: 0, z: 0.18 },
    castShadow: true,
    receiveShadow: true,
    parent: omniDripperGroup,
  });

  // Kalita 155 fluted paper filter nested cleanly inside Omni Dripper 2 inner wall (zero rim poke-through!)
  const waveFilterGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 1.24 },
        { r: 0.23, y: 1.24 },
        { r: 0.305, y: 1.54 },
        { r: 0.334, y: 1.68 },
      ],
      radialSegments: 80,
      wallThickness: 0.014,
      floorThickness: 0.014,
      modulateRadius: (theta, _v, y, baseR) => {
        if (y < 1.28) return baseR;
        const t = Math.min(1, (y - 1.28) / 0.40);
        return baseR + Math.sin(theta * 20) * (0.007 * t);
      },
    }),
  );
  new Mesh3D({
    label: 'xbloomWaveFilter155',
    geometry: waveFilterGeo,
    material: paperFilterMat,
    position: { x: 0.18, y: 0, z: 0.18 },
    parent: omniDripperGroup,
  });

  const slurry = createDeformableDiscGeometry({ radius: 0.28, rings: 10, radialSegments: 32 });
  trackGeo(slurry.geometry);
  const slurryMesh = new Mesh3D({
    label: 'xbloomSlurryBed',
    geometry: slurry.geometry,
    material: slurryMat,
    position: { x: 0.18, y: 1.32, z: 0.18 },
    visible: false,
    parent: omniDripperGroup,
  });

  // Diegetic overhead pour-pattern guide rings inside Omni Dripper 2 (`CENTER` / `CIRCULAR` / `SPIRAL`)!
  const patternOuterGeo = trackGeo(
    new TorusGeometry({ radius: 0.165, tube: 0.008, radialSegments: 8, tubularSegments: 40 }),
  );
  const patternInnerGeo = trackGeo(
    new TorusGeometry({ radius: 0.068, tube: 0.008, radialSegments: 8, tubularSegments: 32 }),
  );
  const patternOuterMesh = new Mesh3D({
    label: 'xbloomPatternOuterRing',
    geometry: patternOuterGeo,
    material: patternOuterMat,
    position: { x: 0.18, y: 1.54, z: 0.18 },
    visible: false,
    castShadow: false,
    receiveShadow: false,
    parent: omniDripperGroup,
  });
  patternOuterMesh.renderOrder = 9;
  const patternInnerMesh = new Mesh3D({
    label: 'xbloomPatternInnerRing',
    geometry: patternInnerGeo,
    material: patternInnerMat,
    position: { x: 0.18, y: 1.54, z: 0.18 },
    visible: false,
    castShadow: false,
    receiveShadow: false,
    parent: omniDripperGroup,
  });
  patternInnerMesh.renderOrder = 9;

  // 10 glistening CO2 bloom micro-bubbles cresting atop the Omni Dripper 2 coffee bed during `bloom`!
  const bloomBubbleGroup = new Container3D({
    label: 'xbloomCo2BloomBubbles',
    position: { x: 0.18, y: 1.48, z: 0.18 },
    visible: false,
    parent: omniDripperGroup,
  });
  const bubbleGeo = trackGeo(new SphereGeometry({ radius: 0.021, widthSegments: 12, heightSegments: 8 }));
  const bloomBubbles: Array<{
    readonly mesh: Mesh3D;
    readonly angle: number;
    readonly r: number;
    readonly phase: number;
  }> = [];
  const goldenAngle = 2.39996323;
  for (let i = 0; i < 10; i++) {
    const angle = i * goldenAngle;
    const r = 0.03 + Math.sqrt((i + 0.5) / 10) * 0.16;
    const bMesh = new Mesh3D({
      label: `xbloomBloomBubble_${i}`,
      geometry: bubbleGeo,
      material: bloomBubbleMat,
      position: { x: Math.cos(angle) * r, y: 0.015, z: Math.sin(angle) * r },
      castShadow: false,
      receiveShadow: false,
      parent: bloomBubbleGroup,
    });
    bMesh.renderOrder = 10;
    bloomBubbles.push({ mesh: bMesh, angle, r, phase: i * 0.77 });
  }

  // Live amber Hyperflow extraction drip stream descending from Omni Dripper 2 into the borosilicate server!
  const extractionDripGeo = trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0.18, y: 1.18, z: 0.18 },
        { x: 0.18, y: 0.72, z: 0.18 },
        { x: 0.18, y: 0.30, z: 0.18 },
      ],
      radius: (t) => 0.012 - t * 0.003,
      radialSegments: 10,
    }),
  );
  const extractionDripMesh = new Mesh3D({
    label: 'xbloomExtractionDripStream',
    geometry: extractionDripGeo,
    material: extractionDripMat,
    visible: false,
    castShadow: false,
    receiveShadow: false,
    parent: root,
  });
  extractionDripMesh.renderOrder = 5;

  // -------------------------------------------------------------------------
  // 6. Crystal-Clear Borosilicate Tasting Server on the Integrated Scale Deck (`y = 0.165..1.02`)
  // -------------------------------------------------------------------------
  const serverBaseY = 0.165;
  const serverGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.31, y: 0 },
        { r: 0.37, y: 0.08 },
        { r: 0.39, y: 0.30 },
        { r: 0.36, y: 0.58 },
        { r: 0.29, y: 0.80 },
        { r: 0.31, y: 0.86 },
      ],
      radialSegments: 48,
      wallThickness: 0.022,
      floorThickness: 0.032,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        if (isInner || y < 0.72) return baseR;
        const spout = Math.pow(Math.max(0, -Math.cos(theta)), 6) * 0.038;
        return baseR + spout;
      },
    }),
  );
  const serverMesh = new Mesh3D({
    label: 'xbloomBorosilicateServer',
    geometry: serverGeo,
    material: serverGlassMat,
    position: { x: 0.18, y: serverBaseY, z: 0.18 },
    castShadow: false,
    receiveShadow: false,
    parent: root,
  });
  serverMesh.renderOrder = 6;

  const serverRimGeo = trackGeo(
    new TorusGeometry({ radius: 0.308, tube: 0.009, radialSegments: 10, tubularSegments: 44 }),
  );
  const serverRimMesh = new Mesh3D({
    label: 'xbloomServerLipHighlight',
    geometry: serverRimGeo,
    material: glassRimMat,
    position: { x: 0.18, y: serverBaseY + 0.855, z: 0.18 },
    castShadow: false,
    receiveShadow: false,
    parent: root,
  });
  serverRimMesh.renderOrder = 7;

  const serverHandleGeo = trackGeo(
    createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0.49, y: serverBaseY + 0.72, z: 0.18 },
          { x: 0.74, y: serverBaseY + 0.68, z: 0.18 },
          { x: 0.79, y: serverBaseY + 0.42, z: 0.18 },
          { x: 0.72, y: serverBaseY + 0.18, z: 0.18 },
          { x: 0.56, y: serverBaseY + 0.16, z: 0.18 },
        ],
        6,
      ),
      radius: 0.028,
      ovalScale: 0.65,
      radialSegments: 12,
    }),
  );
  const serverHandleMesh = new Mesh3D({
    label: 'xbloomServerHandle',
    geometry: serverHandleGeo,
    material: serverGlassMat,
    castShadow: false,
    receiveShadow: false,
    parent: root,
  });
  serverHandleMesh.renderOrder = 6;

  const liquidGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0.036 },
        { r: 0.29, y: 0.036 },
        { r: 0.35, y: 0.12 },
        { r: 0.36, y: 0.34 },
        { r: 0.33, y: 0.56 },
        { r: 0, y: 0.56 },
      ],
      radialSegments: 36,
    }),
  );
  const liquidMesh = new Mesh3D({
    label: 'xbloomServerLiquid',
    geometry: liquidGeo,
    material: liquidMat,
    position: { x: 0.18, y: serverBaseY, z: 0.18 },
    visible: false,
    parent: root,
  });
  liquidMesh.renderOrder = 4;

  // -------------------------------------------------------------------------
  // 7. Signature Front Control Console: 3 Proportionally Rotating Knurled Dials + Live Dot-Matrix OLED
  // -------------------------------------------------------------------------
  const consoleGroup = new Container3D({
    label: 'xbloomFrontControlConsole',
    position: { x: 0, y: 0.088, z: 0.625 },
    rotation: { x: -0.42, y: 0, z: 0 },
    parent: root,
  });

  const fasciaGeo = trackGeo(new PlaneGeometry({ width: 1.16, height: 0.162 }));
  new Mesh3D({
    label: 'xbloomControlFasciaPlate',
    geometry: fasciaGeo,
    material: midnightCncMat,
    parent: consoleGroup,
  });

  const dialGeo = trackGeo(
    createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.052, y: 0 },
        { r: 0.054, y: 0.012 },
        { r: 0.054, y: 0.036 },
        { r: 0.048, y: 0.042 },
        { r: 0, y: 0.042 },
      ],
      radialSegments: 36,
      modulateRadius: (theta, _v, y, baseR) =>
        y > 0.008 && y < 0.038 ? baseR + Math.sin(theta * 24) * 0.0022 : baseR,
    }),
  );
  const dialNotchGeo = trackGeo(
    createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: 0.0445, z: -0.008 },
        { x: 0, y: 0.0445, z: -0.044 },
      ],
      radius: 0.0062,
      radialSegments: 8,
    }),
  );
  const dialHaloGeo = trackGeo(
    new TorusGeometry({ radius: 0.059, tube: 0.0045, radialSegments: 8, tubularSegments: 32 }),
  );
  const dialXs = [-0.41, -0.24, -0.07];
  const dialRotors: Container3D[] = [];
  for (let i = 0; i < dialXs.length; i++) {
    const dialMount = new Container3D({
      label: `xbloomRotaryDialMount_${i}`,
      position: { x: dialXs[i], y: 0, z: 0.004 },
      rotation: { x: Math.PI / 2, y: 0, z: 0 },
      parent: consoleGroup,
    });
    const rotor = new Container3D({
      label: `xbloomRotaryDialRotor_${i}`,
      parent: dialMount,
    });
    new Mesh3D({
      label: `xbloomRotaryDial_${i}`,
      geometry: dialGeo,
      material: brushedAluminumMat,
      castShadow: true,
      parent: rotor,
    });
    new Mesh3D({
      label: `xbloomRotaryDialNotch_${i}`,
      geometry: dialNotchGeo,
      material: dialNotchMat,
      parent: rotor,
    });
    dialRotors.push(rotor);

    new Mesh3D({
      label: `xbloomRotaryDialHalo_${i}`,
      geometry: dialHaloGeo,
      material: dialGlowMat,
      position: { x: dialXs[i], y: 0, z: 0.006 },
      rotation: { x: Math.PI / 2, y: 0, z: 0 },
      parent: consoleGroup,
    });
  }

  // Dynamic string-diff cached 512x160 dot-matrix OLED readout (`flipV: true` for right-side-up text!)
  const oledDisplay = createXBloomDotMatrixDisplay();
  if (oledDisplay) {
    const oledGeo = trackGeo(new PlaneGeometry({ width: 0.50, height: 0.146, flipV: true }));
    const oledMat = trackMat(
      new FlatMaterial({
        baseColorTexture: oledDisplay.texture,
        fog: false,
      }),
    );
    new Mesh3D({
      label: 'xbloomDotMatrixOled',
      geometry: oledGeo,
      material: oledMat,
      position: { x: 0.275, y: 0, z: 0.016 },
      parent: consoleGroup,
    });
  }

  const dialAngles = [0, 0, 0];

  return {
    methodId: 'xbloom',
    root,
    pourTargetLocal: { x: 0.18, y: 1.56, z: 0.18 },
    pourEnvelope: { topRimY: 2.54, rimOuterRadius: 0.66, rightExtentX: 0.82 },
    pourSpiralRadius: 0.16,
    steamOriginLocal: { x: 0.18, y: 1.70, z: 0.18 },
    usesGooseneckPour: false,
    beanjaminAnchor: { x: -1.48, z: 0.34, rotY: 0.38 },
    update(p) {
      const ro = p.xbloomReadout;
      const explicitState = ro?.machineState;
      const isIdle = explicitState === 'IDLE';
      const isPaused = explicitState === 'PAUSED';
      const isHeating = explicitState === 'HEATING';
      const isPrepGrind = explicitState === 'GRINDING' || (!explicitState && p.phase === 'prep');
      const isDone =
        explicitState === 'DONE' ||
        (!explicitState && (p.phase === 'complete' || p.phase === 'cupping'));
      const isDrawdown = !explicitState && (p.phase === 'drawdown' || p.phase === 'steep');
      const isLocalBloom = !explicitState && p.phase === 'bloom';
      const isLocalPourPhase = !explicitState && p.phase === 'pour';
      const liveFlow01 =
        ro?.flowRateMlPerS !== undefined && Number.isFinite(ro.flowRateMlPerS)
          ? Math.max(0, Math.min(1, ro.flowRateMlPerS / 3.5))
          : p.pourFlow01;
      const activePour =
        !isIdle &&
        !isPrepGrind &&
        !isPaused &&
        !isHeating &&
        !isDone &&
        (explicitState === 'POUR' ||
          isLocalBloom ||
          isLocalPourPhase);
      const hasBrew =
        !isIdle &&
        !isPrepGrind &&
        !isHeating &&
        (explicitState === 'POUR' ||
          explicitState === 'PAUSED' ||
          explicitState === 'DONE' ||
          (p.phase !== 'idle' &&
            p.phase !== 'prep' &&
            (p.waterLevel01 > 0.005 || isLocalBloom || isLocalPourPhase || isDrawdown || isDone)));

      // 1. Resolve canonical xBloom BLE (`FFE2`) / Bench Simulator / NFC telemetry
      const rawGrindInput =
        ro?.grindSize !== undefined
          ? ro.grindSize
          : ro?.grindSetting !== undefined
            ? ro.grindSetting
            : ro?.grindStep;
      const rawGrind =
        rawGrindInput === null
          ? 0
          : (rawGrindInput ?? 58);
      const grindStep = Math.max(0, Math.min(80, Math.round(rawGrind)));
      const rpm = Math.max(60, Math.min(120, Math.round(ro?.rpm ?? 90)));

      const rawTemp = ro?.tempC ?? p.tempC ?? 93;
      const isRoomTemp = rawTemp === 'RT';
      const isBoilTemp = rawTemp === 'BP';
      const numericTempC = isRoomTemp
        ? 22
        : isBoilTemp
          ? 100
          : Math.max(40, Math.min(100, Math.round(rawTemp)));
      const tempLabel = isRoomTemp ? 'RT' : isBoilTemp ? 'BP' : `${numericTempC}°C`;

      const doseG = Math.max(5, Math.min(30, ro?.doseG ?? 15));
      const liveWeightG = ro?.weightG ?? p.scaleWeightG ?? 0;
      const totalWaterMl = ro?.totalWaterMl && ro.totalWaterMl > 0 ? Math.round(ro.totalWaterMl) : 0;

      const rawPat = (
        ro?.pattern ??
        ro?.pourPattern ??
        ro?.patternLabel ??
        (p.phase === 'bloom' ? 'CENTER' : 'SPIRAL')
      ).toUpperCase();
      const normPattern: 'CENTER' | 'CIRCULAR' | 'SPIRAL' =
        rawPat === 'CENTER' || rawPat === 'CENTERED'
          ? 'CENTER'
          : rawPat === 'CIRCULAR' || rawPat === 'CIRCLE' || rawPat === 'RIVER'
            ? 'CIRCULAR'
            : 'SPIRAL';

      // Machine state badge (`IDLE / GRINDING / HEATING / BLOOM / POUR k/N / DRAIN / PAUSED / DONE` — BT-143B!)
      const resolvedTotalSteps = ro?.pourTotal ?? ro?.totalSteps;
      const resolvedPourNum =
        ro?.pourNumber && ro.pourNumber > 0
          ? Math.round(ro.pourNumber)
          : ro?.stepIndex !== undefined && Number.isFinite(ro.stepIndex)
            ? Math.max(
                1,
                Math.min(
                  resolvedTotalSteps && resolvedTotalSteps > 0 ? Math.round(resolvedTotalSteps) : 99,
                  Math.round(ro.stepIndex) + 1,
                ),
              )
            : undefined;
      const localStepNum = Math.max(1, Math.min(4, Math.ceil(Math.max(0.01, p.progress01) * 4)));
      const pourBadge =
        resolvedPourNum && resolvedTotalSteps && resolvedTotalSteps > 0
          ? `POUR ${resolvedPourNum}/${Math.round(resolvedTotalSteps)}`
          : isLocalBloom
            ? 'BLOOM'
            : isLocalPourPhase
              ? `POUR ${localStepNum}/4`
              : normPattern;
      const statusBadge = isPrepGrind
        ? 'GRINDING'
        : isHeating
          ? 'HEATING'
          : isPaused
            ? 'PAUSED'
            : isDone
              ? 'DONE'
              : activePour
                ? pourBadge
                : isDrawdown
                  ? 'DRAIN'
                  : 'IDLE';

      const topLeft = grindStep === 0 ? 'PRE-GRND' : `GRIND ${grindStep} · ${rpm}R`;
      const effectiveLiveG =
        liveWeightG > 0.1
          ? liveWeightG
          : hasBrew && !ro
            ? Math.round(Math.max(p.waterLevel01, p.progress01) * 240)
            : 0;
      const effectiveWaterMl = totalWaterMl > 0 ? totalWaterMl : !ro && hasBrew ? 240 : 0;
      const weightText =
        hasBrew && (effectiveLiveG > 0.1 || effectiveWaterMl > 0)
          ? effectiveWaterMl > 0
            ? `${Math.round(effectiveLiveG)}/${effectiveWaterMl}mL`
            : `${effectiveLiveG.toFixed(1)}g`
          : `${doseG.toFixed(0)}g`;
      const accentHex = isPrepGrind
        ? '#f2be6b'
        : isHeating
          ? '#ffaa55'
          : isPaused
            ? '#d9cba6'
            : activePour
              ? '#ff8447'
              : isRoomTemp
                ? '#7be8d8'
                : '#8ef0c8';
      oledDisplay?.update(topLeft, statusBadge, `${tempLabel} · ${weightText}`, accentHex);

      // 2. Proportionally rotate the 3 brushed-aluminum knurled rotary dials:
      //    Left = `grindSize` (1..80), Center = `tempC` ('RT'..95..'BP'), Right = `rpm` (60..120) / `pattern`!
      const grindNorm = grindStep / 80;
      const tempNorm = isRoomTemp
        ? 0.0
        : isBoilTemp
          ? 1.0
          : Math.max(0.08, Math.min(0.94, (numericTempC - 40) / 60));
      const patternNorm =
        normPattern === 'CENTER' ? 0.18 : normPattern === 'CIRCULAR' ? 0.5 : 0.84;
      const rightDialNorm = isPrepGrind
        ? (rpm - 60) / 60
        : activePour
          ? Math.max(0.05, Math.min(0.98, patternNorm * 0.72 + liveFlow01 * 0.28))
          : patternNorm;
      const dialTargets = [
        (grindNorm - 0.5) * 3.8,
        (tempNorm - 0.5) * 3.8,
        (rightDialNorm - 0.5) * 3.8,
      ];
      const dialK = p.reducedMotion ? 1 : 0.14;
      for (let i = 0; i < dialRotors.length; i++) {
        dialAngles[i] += (dialTargets[i] - dialAngles[i]) * dialK;
        dialRotors[i].rotation.y = dialAngles[i];
      }
      grindCollarMesh.rotation.y = dialAngles[0] * 0.45;

      // 3. `GRINDING` / `prep` sliding bean cap + roasted grounds stream + magnetic dosing-cup transfer
      //    (strictly hidden & cleanly docked at `IDLE`!)
      const activeGrindWindow = isPrepGrind && grindStep > 0 && p.progress01 < 0.72;
      const activeTransferWindow =
        isPrepGrind && grindStep > 0 && p.progress01 >= 0.72 && !p.reducedMotion;

      hopperBeansGroup.visible = isPrepGrind && grindStep > 0;
      const capOpenT = isPrepGrind && grindStep > 0 ? 1 : 0;
      const targetCapZ = 0.08 - capOpenT * 0.14;
      slidingCapMesh.position.z +=
        (targetCapZ - slidingCapMesh.position.z) * (p.reducedMotion ? 1 : 0.16);

      groundsStreamMesh.visible = activeGrindWindow;
      dosingMoundMesh.visible = isPrepGrind && grindStep > 0;

      if (activeGrindWindow) {
        groundsStreamMat.baseColor = computeBedHex(p.roastLevel, 0.1);
        const moundScale = 0.45 + 0.55 * Math.min(1, Math.max(0.15, p.progress01 / 0.72));
        dosingMoundMesh.scale.set(1, moundScale, 1);
        dosingCupGroup.position.set(-0.36, 0.145, 0.18);
        dosingCupGroup.rotation.set(0, 0, 0);
        if (!p.reducedMotion) {
          const vibX = Math.sin(p.timeSec * 48) * 0.0024;
          const vibZ = Math.cos(p.timeSec * 54) * 0.0018;
          grinderChuteGroup.position.set(vibX, 0, vibZ);
          omniDripperGroup.position.set(-vibX * 0.65, 0, vibZ * 0.65);
          const streamPulse = 0.92 + 0.14 * Math.sin(p.timeSec * 24);
          groundsStreamMesh.scale.set(streamPulse, 1, streamPulse);
        } else {
          grinderChuteGroup.position.set(0, 0, 0);
          omniDripperGroup.position.set(0, 0, 0);
          groundsStreamMesh.scale.set(1, 1, 1);
        }
      } else if (activeTransferWindow) {
        grinderChuteGroup.position.set(0, 0, 0);
        omniDripperGroup.position.set(0, 0, 0);
        const u = Math.max(0, Math.min(1, (p.progress01 - 0.72) / 0.28));
        const arcOut = u < 0.6 ? smoothstep01(u / 0.6) : 1 - smoothstep01((u - 0.6) / 0.4);
        const tilt = u > 0.35 && u < 0.78 ? Math.sin(((u - 0.35) / 0.43) * Math.PI) : 0;
        dosingCupGroup.position.set(
          -0.36 + arcOut * 0.22,
          0.145 + arcOut * 1.56,
          0.18 + Math.sin(arcOut * Math.PI) * 0.30 + arcOut * 0.14,
        );
        dosingCupGroup.rotation.set(0, 0, -tilt * 0.82);
        dosingMoundMesh.scale.set(1, Math.max(0.15, 1 - Math.max(0, (u - 0.45) * 1.9)), 1);
      } else {
        grinderChuteGroup.position.set(0, 0, 0);
        dosingCupGroup.position.set(-0.36, 0.145, 0.18);
        dosingCupGroup.rotation.set(0, 0, 0);
        // Optional Omni Dripper 2 mechanical cradle agitation swirl when enabled on xBloom recipe!
        if (activePour && ro?.agitation && ro.agitation !== 'none' && !p.reducedMotion) {
          omniDripperGroup.position.set(
            Math.sin(p.timeSec * 14) * 0.004,
            0,
            Math.cos(p.timeSec * 14) * 0.003,
          );
        } else {
          omniDripperGroup.position.set(0, 0, 0);
        }
      }

      // 4. Animate kinematic omni-directional water nozzle along `CENTER`, `CIRCULAR`, or `SPIRAL`!
      const isCenterPattern = normPattern === 'CENTER';
      const isCircularPattern = normPattern === 'CIRCULAR';
      if (activePour) {
        const ang = p.reducedMotion ? 0.65 : p.timeSec * (isCenterPattern ? 2.4 : isCircularPattern ? 2.8 : 3.2);
        const radialOffset = isCenterPattern
          ? p.reducedMotion
            ? 0.0
            : 0.022 * Math.sin(p.timeSec * 2.1)
          : isCircularPattern
            ? 0.145
            : p.reducedMotion
              ? 0.105
              : 0.028 + 0.128 * (0.5 + 0.5 * Math.sin(p.timeSec * 1.05));
        nozzleArmPivot.position.set(
          0.18 + Math.cos(ang) * radialOffset,
          2.02,
          0.18 + Math.sin(ang) * radialOffset,
        );
      } else {
        nozzleArmPivot.position.set(0.18, 2.02, 0.18);
      }

      streamMesh.visible = activePour;
      if (activePour) {
        const flowScale = 0.76 + 0.36 * Math.max(0.25, liveFlow01);
        const pulse = p.reducedMotion ? flowScale : flowScale * (1 + 0.08 * Math.sin(p.timeSec * 16));
        streamMesh.scale.set(pulse, 1, pulse);
      }

      // Diegetic overhead pour pattern rings matching `CENTER` / `CIRCULAR` / `SPIRAL`
      const breath = p.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(p.timeSec * 3.4);
      patternOuterMesh.visible = activePour && !isCenterPattern;
      patternInnerMesh.visible = activePour && !isCircularPattern;
      if (patternOuterMesh.visible) {
        const sOut = 0.96 + breath * 0.06;
        patternOuterMesh.scale.set(sOut, 1, sOut);
        patternOuterMat.alpha = 0.66 + breath * 0.24;
      }
      if (patternInnerMesh.visible) {
        const sIn = isCenterPattern ? 0.84 + breath * 0.18 : 0.92 + (1 - breath) * 0.12;
        patternInnerMesh.scale.set(sIn, 1, sIn);
        patternInnerMat.alpha = isCenterPattern ? 0.78 + breath * 0.18 : 0.52 + (1 - breath) * 0.20;
      }

      // 5. Status LED rings: Golden-Amber grinding, Warm Orange heating, Sand paused, Persimmon pouring, Emerald idle/done
      if (dialGlowMat.emissive) {
        if (isPrepGrind) {
          dialGlowMat.baseColor = 0xc9933b;
          dialGlowMat.emissive.color = 0xf2be6b;
          dialGlowMat.emissive.strength = p.reducedMotion
            ? 1.0
            : 0.95 + 0.30 * Math.sin(p.timeSec * 6.0);
        } else if (isHeating) {
          dialGlowMat.baseColor = 0xd97a26;
          dialGlowMat.emissive.color = 0xffa64d;
          dialGlowMat.emissive.strength = p.reducedMotion
            ? 1.0
            : 0.85 + 0.40 * Math.sin(p.timeSec * 3.2);
        } else if (isPaused) {
          dialGlowMat.baseColor = 0xb8a57a;
          dialGlowMat.emissive.color = 0xd9cba6;
          dialGlowMat.emissive.strength = 0.65;
        } else if (activePour) {
          dialGlowMat.baseColor = 0xd95826;
          dialGlowMat.emissive.color = 0xff7a3d;
          dialGlowMat.emissive.strength = p.reducedMotion
            ? 1.1
            : 1.0 + 0.35 * Math.sin(p.timeSec * 4.0);
        } else {
          dialGlowMat.baseColor = 0x2d7a53;
          dialGlowMat.emissive.color = 0x45d48a;
          dialGlowMat.emissive.strength = 0.85;
        }
      }

      // 6. Slurry bed, bloom CO2 micro-bubbles, Hyperflow amber drip stream, & rising server coffee
      slurryMesh.visible = hasBrew;
      liquidMesh.visible = hasBrew;
      bloomBubbleGroup.visible = hasBrew && p.phase === 'bloom' && !isPaused;
      extractionDripMesh.visible =
        hasBrew && !isPaused && !isDone && (activePour || isDrawdown);

      if (hasBrew) {
        const wetness = Math.min(1, 0.35 + p.progress01 * 0.65);
        slurryMat.baseColor = computeBedHex(p.roastLevel, wetness);
        const bedRise = 1.31 + Math.min(0.16, p.bloom01 * 0.12 + liveFlow01 * 0.05);
        slurryMesh.position.y = bedRise;
        updateDeformableSlurryDisc(slurry, {
          timeSec: p.timeSec,
          bloom01: p.bloom01,
          pourFlow01: activePour ? Math.max(0.55, liveFlow01) : 0,
          pourX: nozzleArmPivot.position.x - 0.18,
          pourZ: nozzleArmPivot.position.z - 0.18,
          reducedMotion: p.reducedMotion,
        });

        if (bloomBubbleGroup.visible) {
          bloomBubbleGroup.position.y = bedRise + 0.025;
          for (let i = 0; i < bloomBubbles.length; i++) {
            const b = bloomBubbles[i];
            const pop = p.reducedMotion
              ? 0.85
              : 0.45 + 0.65 * (0.5 + 0.5 * Math.sin(p.timeSec * 2.2 + b.phase));
            b.mesh.scale.set(pop, pop * 0.72, pop);
            b.mesh.position.y = 0.008 + pop * 0.014;
          }
        }

        if (extractionDripMesh.visible) {
          const dripPulse = p.reducedMotion ? 1 : 0.86 + 0.22 * Math.sin(p.timeSec * 12);
          extractionDripMesh.scale.set(dripPulse, 1, dripPulse);
        }

        const weightFrac =
          totalWaterMl > 0 && liveWeightG > 0
            ? Math.min(1, liveWeightG / totalWaterMl)
            : p.waterLevel01;
        const lvl = Math.max(0.05, Math.min(1, weightFrac));
        liquidMesh.scale.set(1, Math.min(1, 0.08 + lvl * 0.92), 1);
        liquidMat.baseColor = computeBrewLiquidHex(p.progress01);
      }
    },
    onContextRestored() {
      oledDisplay?.forceRedraw();
    },
    dispose() {
      root.removeFromParent();
      oledDisplay?.dispose();
      for (const g of geometries) g.destroy(true);
      for (const m of materials) m.destroy();
      geometries.length = 0;
      materials.length = 0;
    },
  };
}
