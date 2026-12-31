/**
 * BeanTelligence — Fellow × Apple Luminous Product Studio (`#F9F7F3`), Honed Roman
 * Travertine Plinth PBR Maps, 6-Face Side-Strip Softbox Studio IBL `CubeTexture`,
 * Live 3D OLED Barista Scale (`ContainerTexture`), & Front Door Coffee Craft Props
 *
 * ZERO wooden dowel picket fence, ZERO gray ACES wall box seam, ZERO chunky confetti!
 * - Seamless luminous `#F9F7F3` studio cyclorama: leaving `view.background` unset lets
 *   Pixi's `app.init({ backgroundColor: 0xf9f7f3 })` match `--surface-canvas: #F9F7F3`
 *   pixel-for-pixel across all 4 borders with `0px` seam!
 * - Sculpted honed Roman travertine ceramic-stone tasting plinth (`#EAE3D7`) with
 *   delicate limestone veining, recessed American walnut reveal (`#6E4226`), and slim
 *   brushed antique-brass inlay band (`#C8943E`).
 * - Screen 1 (`bar-welcome`) sculptural composition:
 *     1. Left: Lovable 3D Beanjamin 2.0 ceramic barista figurine (`beanjamin_v2.glb`)
 *     2. Center-left: Glossy Coffee-Cherry Coral-Tangerine (`#D94B22`) cup & saucer + steam
 *     3. Center-right: Honed basalt & brass coaster docking our Meshy Gooseneck Kettle
 *     4. Back-right: Porcelain & Botanical Sea-Jade (`#0B7268`) bud vase w/ 3-leaf sprig
 * - Brew Studio (`brew`) live Acaia/Fellow-inspired 3D Digital Barista Scale (`ContainerTexture`),
 *   stovetop cast-iron trivet (`moka`/`turkish`), and bare travertine plinth (`siphon`/`drip`/`espresso`).
 */

import {
  Container3D,
  ContainerTexture,
  CubeGeometry,
  FlatMaterial,
  Geometry3D,
  Material3D,
  Mesh3D,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
} from '@pixi/3d';
import {
  CompressedSource,
  Container,
  CubeTexture,
  Graphics,
  Matrix,
  Text,
  Texture,
} from 'pixi.js';
import type { Renderer } from 'pixi.js';
import {
  createLatheGeometry,
  createTubeAlongCurveGeometry,
  sampleCatmullRom3D,
} from '../geometry/lathe.ts';
import { SUNLIT_PALETTE } from '../sceneTypes.ts';

/** Height of the top surface of the honed Roman travertine tasting plinth. */
export const COUNTER_TOP_Y = 0;

/** Top deck height of the 3D Barista Scale where brew vessels sit in `'brew'` mode. */
export const SCALE_DECK_Y = 0.095;

/** Single-source-of-truth world anchor for Front Door's Beanjamin 2.0 figurine. */
export const WELCOME_BEANJAMIN_ANCHOR = { x: -1.04, y: COUNTER_TOP_Y, z: 0.14 } as const;

/** Single-source-of-truth world anchor for Screen 1's steaming Terracotta cup. */
export const WELCOME_CUP_ANCHOR = { x: -0.22, y: COUNTER_TOP_Y, z: 0.30 } as const;

/** Single-source-of-truth world anchor for Screen 1's Meshy Gooseneck Kettle coaster. */
export const WELCOME_KETTLE_ANCHOR = { x: 0.84, y: COUNTER_TOP_Y, z: 0.04 } as const;

// ---------------------------------------------------------------------------
// 1. 6-Face Procedural Botanical Daylight Studio IBL `CubeTexture`
// ---------------------------------------------------------------------------

function makeFaceCanvas(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, size);
  }
  return Texture.from(canvas);
}

const RG11B10_MAX = 64512;
const f32Scratch = new Float32Array(1);
const u32Scratch = new Uint32Array(f32Scratch.buffer);

/** IEEE-754 unsigned 11/10-bit float encoder matching `@pixi/3d`'s `equirectToCube` HDR IBL format. */
function toRg11b10Ufloat(value: number, mantissaBits: number): number {
  if (!(value > 0)) return 0;
  f32Scratch[0] = Math.min(value, RG11B10_MAX);
  const bits = u32Scratch[0];
  const exponent = ((bits >>> 23) & 255) - 112;
  if (exponent <= 0) return 0;
  const shift = 23 - mantissaBits;
  return (
    ((exponent << mantissaBits) | ((bits >>> shift) & ((1 << mantissaBits) - 1))) +
    ((bits >>> (shift - 1)) & 1)
  );
}

function packRg11b10Face(rgb: Float32Array, texels: number): Uint32Array {
  const out = new Uint32Array(texels);
  for (let i = 0; i < texels; i++) {
    out[i] =
      (toRg11b10Ufloat(rgb[i * 3], 6) |
        (toRg11b10Ufloat(rgb[i * 3 + 1], 6) << 11) |
        (toRg11b10Ufloat(rgb[i * 3 + 2], 5) << 22)) >>>
      0;
  }
  return out;
}

function halveHdrFaceInPlace(rgb: Float32Array, size: number): void {
  const half = size >> 1;
  for (let y = 0; y < half; y++) {
    for (let x = 0; x < half; x++) {
      const a = (y * 2 * size + x * 2) * 3;
      const b = a + size * 3;
      const o = (y * half + x) * 3;
      for (let c = 0; c < 3; c++) {
        rgb[o + c] = 0.25 * (rgb[a + c] + rgb[a + 3 + c] + rgb[b + c] + rgb[b + 3 + c]);
      }
    }
  }
}

/**
 * Generates a true **linear HDR `rg11b10ufloat`** 6-face Fellow/Acaia Product Studio IBL
 * `CubeTexture` in memory (zero network fetch, zero external `.hdr` download, full mip chain
 * down to `1×1` for alias-free GGX importance-sampled specular prefiltering on WebGL2 & WebGPU!):
 *
 * - `+X` / `-X` flanks: Tall vertical white studio strip softboxes (`radiance 3.8–4.6`) tightly
 *   bracketed by deep charcoal negative-fill flag cards (`0.022`) for crisp glass & metal rims!
 * - `+Y` ceiling: Overhead studio silk diffuser cloud (`radiance 2.0–2.5`)
 * - `-Y` floor: Warm honed Roman travertine stone bounce (`0.55–0.75`)
 * - `+Z` camera panel: Charcoal negative-fill center card (`0.024`) framed by twin crisp HDR
 *   vertical strip softboxes (`radiance 4.2–5.0`) + warm golden center catchlight!
 * - `-Z` cyclorama: Luminous warm-alabaster gallery sweep (`1.0–1.25`)
 */
export function createSunlitCafeEnvironmentCube(): {
  readonly cube: CubeTexture;
  dispose(): void;
} | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const S = 128;

  // Build true linear HDR float cube with full mip chain (`rg11b10ufloat` — native on WebGL2 + WebGPU!)
  if (typeof CompressedSource === 'function') {
    try {
      const buildHdrFace = (
        evalPixel: (u: number, v: number) => readonly [number, number, number],
      ): CompressedSource => {
        const rgb = new Float32Array(S * S * 3);
        for (let y = 0; y < S; y++) {
          const v = (y + 0.5) / S;
          for (let x = 0; x < S; x++) {
            const u = (x + 0.5) / S;
            const [r, g, b] = evalPixel(u, v);
            const o = (y * S + x) * 3;
            rgb[o] = r;
            rgb[o + 1] = g;
            rgb[o + 2] = b;
          }
        }
        const levels: Uint32Array[] = [packRg11b10Face(rgb, S * S)];
        for (let size = S; size > 1; size >>= 1) {
          halveHdrFaceInPlace(rgb, size);
          levels.push(packRg11b10Face(rgb, (size >> 1) ** 2));
        }
        return new CompressedSource({
          resource: levels,
          format: 'rg11b10ufloat',
          width: S,
          height: S,
          label: 'fellowAppleStudioHdrIBL',
        });
      };

      const smoothstep = (e0: number, e1: number, x: number): number => {
        const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
        return t * t * (3 - 2 * t);
      };

      // +X: Warm linen-curtain sunlit morning café window (broad cosine-feathered daylight, zero harsh flag stripes!)
      const right = buildHdrFace((u, v) => {
        const horiz = 1 - smoothstep(0.18, 0.92, v);
        const du = (u - 0.50) * 1.45;
        const dv = (v - 0.36) * 1.35;
        const windowGlow = Math.exp(-(du * du + dv * dv) * 2.1);
        const baseLum = 0.46 + 0.44 * horiz;
        const lum = baseLum + 1.15 * windowGlow;
        return [lum * 1.04, lum * 0.99, lum * 0.90];
      });

      // -X: Warm sunlit plaster café wall & secondary diffused window bounce
      const left = buildHdrFace((u, v) => {
        const horiz = 1 - smoothstep(0.16, 0.94, v);
        const du = (u - 0.48) * 1.4;
        const dv = (v - 0.40) * 1.3;
        const softBounce = Math.exp(-(du * du + dv * dv) * 1.9);
        const baseLum = 0.44 + 0.36 * horiz;
        const lum = baseLum + 0.58 * softBounce;
        return [lum * 1.04, lum * 0.98, lum * 0.89];
      });

      // +Y: Overhead diffused morning skylight ceiling
      const top = buildHdrFace((u, v) => {
        const d = Math.hypot(u - 0.52, v - 0.48);
        const cloud = 1 - smoothstep(0.06, 0.68, d);
        const lum = 0.78 + 0.78 * cloud;
        return [lum * 1.03, lum * 1.0, lum * 0.94];
      });

      // -Y: Warm honey-travertine & oiled walnut tabletop bounce (fills clay & ceramic undersides warmly!)
      const bottom = buildHdrFace((u, v) => {
        const d = Math.hypot(u - 0.5, v - 0.5);
        const k = 1 - smoothstep(0.05, 0.76, d);
        return [0.38 + 0.34 * k, 0.32 + 0.28 * k, 0.25 + 0.22 * k];
      });

      // +Z: Camera-side diffused warm fill with soft far-edge daylight rims ONLY (zero front-center
      // neon mirror streaks on Beanjamin/cup/kettle, while glass carafes retain crisp grazing rim glints!)
      const front = buildHdrFace((u, v) => {
        const horiz = 1 - smoothstep(0.15, 0.95, v);
        let lum = 0.24 + 0.16 * horiz;
        const vertFade = smoothstep(0.02, 0.16, v) * smoothstep(0.86, 0.62, v);
        const rightRim = smoothstep(0.78, 0.90, u) * smoothstep(0.99, 0.93, u) * vertFade;
        const leftRim = smoothstep(0.22, 0.10, u) * smoothstep(0.01, 0.07, u) * vertFade;
        lum += 1.45 * rightRim + 1.10 * leftRim;
        return [lum * 1.03, lum * 0.99, lum * 0.93];
      });

      // -Z: Luminous warm sunlit cream studio sweep
      const back = buildHdrFace((_u, v) => {
        const lum = 1.06 - v * 0.28;
        return [lum * 1.02, lum * 0.99, lum * 0.94];
      });

      const cube = CubeTexture.from({
        faces: { right, left, top, bottom, front, back },
        label: 'fellowAppleStudioHdrCycloramaIBL',
        mipLevelCount: right.mipLevelCount,
      });

      return {
        cube,
        dispose(): void {
          cube.destroy(true);
          right.destroy();
          left.destroy();
          top.destroy();
          bottom.destroy();
          front.destroy();
          back.destroy();
        },
      };
    } catch {
      // Fall through cleanly to 8-bit canvas fallback if CompressedSource is unavailable
    }
  }

  // Fallback 8-bit canvas cube (matching warm cosine-diffused morning window daylight)
  const right = makeFaceCanvas(S, (ctx, s) => {
    const bg = ctx.createLinearGradient(0, 0, 0, s);
    bg.addColorStop(0, '#fff7ea');
    bg.addColorStop(0.55, '#e8dfd2');
    bg.addColorStop(1, '#b6a796');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, s, s);
  });
  const left = makeFaceCanvas(S, (ctx, s) => {
    const bg = ctx.createLinearGradient(0, 0, 0, s);
    bg.addColorStop(0, '#f7efe3');
    bg.addColorStop(0.58, '#dfd5c7');
    bg.addColorStop(1, '#ab9d8d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, s, s);
  });
  const top = makeFaceCanvas(S, (ctx, s) => {
    ctx.fillStyle = '#fffcf5';
    ctx.fillRect(0, 0, s, s);
  });
  const bottom = makeFaceCanvas(S, (ctx, s) => {
    ctx.fillStyle = '#b9a792';
    ctx.fillRect(0, 0, s, s);
  });
  const front = makeFaceCanvas(S, (ctx, s) => {
    const bg = ctx.createLinearGradient(0, 0, 0, s);
    bg.addColorStop(0, '#b5aba0');
    bg.addColorStop(1, '#7c7369');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = 'rgba(255, 250, 240, 0.72)';
    ctx.fillRect(s * 0.84, s * 0.08, s * 0.12, s * 0.72);
    ctx.fillRect(s * 0.04, s * 0.10, s * 0.11, s * 0.66);
  });
  const back = makeFaceCanvas(S, (ctx, s) => {
    ctx.fillStyle = '#f6f3ec';
    ctx.fillRect(0, 0, s, s);
  });

  const cube = CubeTexture.from({
    faces: { right, left, top, bottom, front, back },
    label: 'fellowAppleStudioCycloramaIBL',
  });

  return {
    cube,
    dispose(): void {
      cube.destroy(true);
      right.destroy(true);
      left.destroy(true);
      top.destroy(true);
      bottom.destroy(true);
      front.destroy(true);
      back.destroy(true);
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Hand-Rubbed 512px Oiled American Walnut Barista Tabletop PBR Maps (`BT-082`)
// ---------------------------------------------------------------------------

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates paired 512×512 museum-grade **Oiled American Walnut / Roasted Espresso-Wood**
 * barista tabletop albedo (`#5C3B24` → `#3E2616`) + fine hand-rubbed horizontal wood-grain
 * tangent normal maps (`BT-082`) so white porcelain, crystal glass, and paper filters POP!
 */
function createNordicTerrazzoTextures(): {
  albedo: Texture;
  normal: Texture;
} | null {
  if (typeof document === 'undefined') return null;

  const W = 512;
  const H = 512;

  const aCanvas = document.createElement('canvas');
  aCanvas.width = W;
  aCanvas.height = H;
  const aCtx = aCanvas.getContext('2d');

  const nCanvas = document.createElement('canvas');
  nCanvas.width = W;
  nCanvas.height = H;
  const nCtx = nCanvas.getContext('2d');

  if (!aCtx || !nCtx) return null;

  // Base rich deep oiled American walnut plank tone (`#4A2C18` -> `#321B0D` — stays lush under HDR studio IBL!)
  const baseGrad = aCtx.createLinearGradient(0, 0, 0, H);
  baseGrad.addColorStop(0, '#4a2b17');
  baseGrad.addColorStop(0.32, '#3d2312');
  baseGrad.addColorStop(0.68, '#4e2f1a');
  baseGrad.addColorStop(1, '#341d0f');
  aCtx.fillStyle = baseGrad;
  aCtx.fillRect(0, 0, W, H);

  // Neutral tangent-space normal `(128, 128, 255)`
  nCtx.fillStyle = 'rgb(128, 128, 255)';
  nCtx.fillRect(0, 0, W, H);

  const rand = seededRand(84109);

  // 1. Broad warm sapwood & deep espresso-walnut heartwood planks/strata (seamless X wrap!)
  for (let i = 0; i < 42; i++) {
    const y0 = rand() * H;
    const bandH = 10 + rand() * 34;
    const highlight = rand() > 0.56;
    const grad = aCtx.createLinearGradient(0, y0, 0, y0 + bandH);
    grad.addColorStop(0, 'rgba(62, 36, 19, 0)');
    grad.addColorStop(
      0.5,
      highlight ? 'rgba(98, 60, 34, 0.34)' : 'rgba(26, 13, 6, 0.48)',
    );
    grad.addColorStop(1, 'rgba(62, 36, 19, 0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(0, y0, W, bandH);
  }

  // 2. Flowing horizontal American walnut cathedral wood grain & satin fiber micro-relief
  for (let i = 0; i < 240; i++) {
    const yBase = rand() * H;
    const amp = 1.6 + rand() * 5.2;
    const freq = 1 + Math.floor(rand() * 2);
    const phase = rand() * Math.PI * 2;
    const dark = rand() > 0.34;
    aCtx.strokeStyle = dark
      ? `rgba(34, 18, 9, ${(0.18 + rand() * 0.24).toFixed(3)})`
      : `rgba(132, 88, 54, ${(0.12 + rand() * 0.16).toFixed(3)})`;
    aCtx.lineWidth = 0.7 + rand() * 2.1;
    aCtx.beginPath();
    for (let x = 0; x <= W; x += 12) {
      const y =
        yBase +
        Math.sin((x / W) * Math.PI * 2 * freq + phase) * amp +
        Math.sin((x / W) * Math.PI * 4 * freq + phase * 1.7) * (amp * 0.22);
      if (x === 0) aCtx.moveTo(x, y);
      else aCtx.lineTo(x, y);
    }
    aCtx.stroke();

    if (i % 3 === 0) {
      nCtx.strokeStyle = dark ? 'rgb(128, 116, 250)' : 'rgb(128, 138, 250)';
      nCtx.lineWidth = 1.0;
      nCtx.beginPath();
      for (let x = 0; x <= W; x += 12) {
        const y =
          yBase +
          Math.sin((x / W) * Math.PI * 2 * freq + phase) * amp +
          Math.sin((x / W) * Math.PI * 4 * freq + phase * 1.7) * (amp * 0.22);
        if (x === 0) nCtx.moveTo(x, y);
        else nCtx.lineTo(x, y);
      }
      nCtx.stroke();
    }
  }

  // 3. Authentic fine open-grain walnut vessel pores (short horizontal dark streaks)
  for (let i = 0; i < 1400; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const w = 3.0 + rand() * 11.0;
    const h = 0.8 + rand() * 1.1;
    aCtx.fillStyle =
      rand() > 0.22 ? 'rgba(26, 13, 6, 0.26)' : 'rgba(138, 94, 58, 0.16)';
    aCtx.fillRect(x, y, w, h);
    if (i % 5 === 0) {
      nCtx.fillStyle = 'rgb(128, 114, 248)';
      nCtx.fillRect(x, y, w, h);
    }
  }

  const albedo = Texture.from(aCanvas);
  const normal = Texture.from(nCanvas);
  albedo.source.autoGenerateMipmaps = true;
  albedo.source.style.addressMode = 'repeat';
  albedo.source.style.maxAnisotropy = 8;
  albedo.source.style.update();
  normal.source.autoGenerateMipmaps = true;
  normal.source.style.addressMode = 'repeat';
  normal.source.style.maxAnisotropy = 8;
  normal.source.style.update();

  return { albedo, normal };
}

/** Tight warm-charcoal radial AO contact shadow decal grounding every object solidly onto travertine. */
function createContactShadowTexture(): Texture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 4, half, half, half);
  grad.addColorStop(0, 'rgba(30, 24, 18, 0.50)');
  grad.addColorStop(0.42, 'rgba(38, 30, 22, 0.26)');
  grad.addColorStop(0.76, 'rgba(46, 38, 28, 0.07)');
  grad.addColorStop(1, 'rgba(46, 38, 28, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

/**
 * Generates procedural 512x512 Honed Dark Forest-Charcoal Slate albedo + normal maps
 * with subtle linear mineral veining, `-32°` warm morning window sunbeam gobo rays,
 * and gentle warm-amber espresso back-ledge bounce glow (`BT-125`).
 */
function createHonedSlateArchTextures(): { albedo: Texture; normal: Texture } | null {
  if (typeof document === 'undefined') return null;
  const W = 512;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Base deep honed forest-charcoal slate gradient (`#222C27` -> `#18201C`, > 7:1 contrast behind white porcelain & crystal glass!)
  const baseGrad = ctx.createLinearGradient(0, 0, W * 0.85, H);
  baseGrad.addColorStop(0, '#242F29');
  baseGrad.addColorStop(0.52, '#1D2621');
  baseGrad.addColorStop(1, '#171F1B');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle horizontal & diagonal slate mineral grain veins (organic hand-honed stone)
  let seed = 41729;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 90; i++) {
    const y = rand() * H;
    const thickness = 1 + rand() * 3.5;
    const light = rand() > 0.45;
    ctx.strokeStyle = light
      ? `rgba(128, 148, 138, ${(0.025 + rand() * 0.035).toFixed(3)})`
      : `rgba(10, 14, 12, ${(0.04 + rand() * 0.05).toFixed(3)})`;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      W * 0.33,
      y + (rand() - 0.5) * 18,
      W * 0.66,
      y + (rand() - 0.5) * 18,
      W,
      y + (rand() - 0.5) * 12,
    );
    ctx.stroke();
  }

  // Warm `-32°` morning café window sunbeam gobo sweeping softly across the slate arch!
  ctx.save();
  ctx.translate(W * 0.42, H * 0.42);
  ctx.rotate(-0.56);
  const goboShafts: ReadonlyArray<{ x: number; halfW: number; alpha: number }> = [
    { x: -W * 0.22, halfW: W * 0.11, alpha: 0.22 },
    { x: W * 0.04, halfW: W * 0.13, alpha: 0.17 },
    { x: W * 0.27, halfW: W * 0.08, alpha: 0.11 },
  ];
  for (const s of goboShafts) {
    const g = ctx.createLinearGradient(s.x - s.halfW, 0, s.x + s.halfW, 0);
    g.addColorStop(0, 'rgba(255, 232, 190, 0)');
    g.addColorStop(0.28, `rgba(255, 232, 190, ${(s.alpha * 0.72).toFixed(3)})`);
    g.addColorStop(0.5, `rgba(255, 238, 204, ${s.alpha.toFixed(3)})`);
    g.addColorStop(0.72, `rgba(255, 232, 190, ${(s.alpha * 0.72).toFixed(3)})`);
    g.addColorStop(1, 'rgba(255, 232, 190, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(s.x - s.halfW, -H * 0.8, s.halfW * 2, H * 1.6);
  }
  ctx.restore();

  // Subtle warm-amber espresso back-ledge bounce glow along the base of the arch (`#FFBF6B`)
  const ledgeGlow = ctx.createLinearGradient(0, H, 0, H * 0.72);
  ledgeGlow.addColorStop(0, 'rgba(255, 191, 107, 0.22)');
  ledgeGlow.addColorStop(0.45, 'rgba(255, 196, 120, 0.08)');
  ledgeGlow.addColorStop(1, 'rgba(255, 196, 120, 0)');
  ctx.fillStyle = ledgeGlow;
  ctx.fillRect(0, H * 0.70, W, H * 0.30);

  // Micro-honed stone normal map
  const nCanvas = document.createElement('canvas');
  nCanvas.width = 256;
  nCanvas.height = 256;
  const nCtx = nCanvas.getContext('2d');
  if (!nCtx) return null;
  const img = nCtx.createImageData(256, 256);
  const d = img.data;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const idx = (y * 256 + x) * 4;
      const nx = Math.sin(x * 0.14 + Math.cos(y * 0.09) * 1.7) * 5;
      const ny = Math.cos(y * 0.22 + Math.sin(x * 0.06) * 1.2) * 7;
      d[idx] = Math.max(0, Math.min(255, Math.round(128 + nx)));
      d[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + ny)));
      d[idx + 2] = 250;
      d[idx + 3] = 255;
    }
  }
  nCtx.putImageData(img, 0, 0);

  return {
    albedo: Texture.from(canvas),
    normal: Texture.from(nCanvas),
  };
}

/**
 * Generates an arched architectural niche geometry (flat bottom + smooth semi-elliptical arch top)
 * with outward `+Z` normals and planar UVs (`v = 0` at bottom, `v = 1` at crest).
 */
function createArchitecturalArchGeometry(
  width: number,
  rectHeight: number,
  archRise: number,
  arcSegments = 48,
): Geometry3D {
  const halfW = width * 0.5;
  const totalH = rectHeight + archRise;
  const perimeter: Array<{ x: number; y: number }> = [
    { x: -halfW, y: 0 },
    { x: halfW, y: 0 },
  ];
  for (let i = 0; i <= arcSegments; i++) {
    const theta = (i / arcSegments) * Math.PI;
    perimeter.push({
      x: Math.cos(theta) * halfW,
      y: rectHeight + Math.sin(theta) * archRise,
    });
  }

  const count = perimeter.length;
  const pos = new Float32Array((count + 1) * 3);
  const norm = new Float32Array((count + 1) * 3);
  const uv = new Float32Array((count + 1) * 2);
  const indices = new Uint16Array(count * 3);

  const centerY = totalH * 0.45;
  pos[0] = 0;
  pos[1] = centerY;
  pos[2] = 0;
  norm[0] = 0;
  norm[1] = 0;
  norm[2] = 1;
  uv[0] = 0.5;
  uv[1] = 1 - centerY / Math.max(0.01, totalH);

  for (let i = 0; i < count; i++) {
    const p = perimeter[i];
    const vi = i + 1;
    pos[vi * 3] = p.x;
    pos[vi * 3 + 1] = p.y;
    pos[vi * 3 + 2] = 0;
    norm[vi * 3] = 0;
    norm[vi * 3 + 1] = 0;
    norm[vi * 3 + 2] = 1;
    uv[vi * 2] = (p.x + halfW) / Math.max(0.01, width);
    uv[vi * 2 + 1] = 1 - p.y / Math.max(0.01, totalH);

    const next = ((i + 1) % count) + 1;
    indices[i * 3] = 0;
    indices[i * 3 + 1] = vi;
    indices[i * 3 + 2] = next;
  }

  return new Geometry3D({
    positions: pos,
    normals: norm,
    uvs: uv,
    indices,
  });
}

/**
 * Generates our warm mineral chalk-limewash & golden `-32°` morning sunbeam outer cyclorama halo (`BT-125`),
 * strictly masked to exact `alpha === 0` inside `radius = 0.44` so ALL FOUR outer canvas borders stay
 * 100.0% pixel-exact `#F6F3EC` (`0.0px` seam)!
 */
function createSunlitCafeWallTexture(): Texture | null {
  if (typeof document === 'undefined') return null;
  const W = 640;
  const H = 480;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, W, H);

  // 1. Warm hand-troweled mineral chalk-limewash plaster glow framing the honed slate arch
  ctx.save();
  ctx.translate(W * 0.50, H * 0.52);
  ctx.scale(1, H / W);
  const limewash = ctx.createRadialGradient(0, 0, W * 0.04, 0, 0, W * 0.44);
  limewash.addColorStop(0, 'rgba(232, 224, 210, 0.72)');
  limewash.addColorStop(0.42, 'rgba(237, 231, 219, 0.50)');
  limewash.addColorStop(0.74, 'rgba(242, 238, 229, 0.22)');
  limewash.addColorStop(1, 'rgba(246, 243, 236, 0)');
  ctx.fillStyle = limewash;
  ctx.fillRect(-W * 0.5, -W * 0.5, W, W);
  ctx.restore();

  // 2. Warm golden-cream morning window-light shafts (`-32°`) spilling outward from the café niche
  const shafts: ReadonlyArray<{ x: number; halfW: number; peakAlpha: number }> = [
    { x: -W * 0.17, halfW: W * 0.095, peakAlpha: 0.56 },
    { x: W * 0.03, halfW: W * 0.105, peakAlpha: 0.46 },
    { x: W * 0.22, halfW: W * 0.075, peakAlpha: 0.34 },
  ];
  ctx.save();
  ctx.translate(W * 0.46, H * 0.46);
  ctx.rotate(-0.56);
  for (const shaft of shafts) {
    const beamGrad = ctx.createLinearGradient(shaft.x - shaft.halfW, 0, shaft.x + shaft.halfW, 0);
    beamGrad.addColorStop(0, 'rgba(255, 240, 204, 0)');
    beamGrad.addColorStop(0.22, `rgba(255, 238, 198, ${(shaft.peakAlpha * 0.84).toFixed(3)})`);
    beamGrad.addColorStop(0.5, `rgba(255, 244, 214, ${shaft.peakAlpha.toFixed(3)})`);
    beamGrad.addColorStop(0.78, `rgba(255, 238, 198, ${(shaft.peakAlpha * 0.84).toFixed(3)})`);
    beamGrad.addColorStop(1, 'rgba(255, 240, 204, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(shaft.x - shaft.halfW, -H * 0.65, shaft.halfW * 2, H * 1.3);
  }
  ctx.restore();

  // 4. Warm golden-cream upper-left morning sun bloom + gentle warm counter-bounce glow
  ctx.save();
  ctx.translate(W * 0.35, H * 0.33);
  ctx.scale(1.16, (H / W) * 0.90);
  const sunKiss = ctx.createRadialGradient(0, 0, W * 0.02, 0, 0, W * 0.31);
  sunKiss.addColorStop(0, 'rgba(255, 238, 202, 0.68)');
  sunKiss.addColorStop(0.48, 'rgba(252, 236, 204, 0.32)');
  sunKiss.addColorStop(1, 'rgba(246, 243, 236, 0)');
  ctx.fillStyle = sunKiss;
  ctx.fillRect(-W * 0.4, -W * 0.4, W * 0.8, W * 0.8);
  ctx.restore();

  ctx.save();
  ctx.translate(W * 0.52, H * 0.68);
  ctx.scale(1.32, (H / W) * 0.62);
  const counterBounce = ctx.createRadialGradient(0, 0, W * 0.02, 0, 0, W * 0.26);
  counterBounce.addColorStop(0, 'rgba(235, 214, 186, 0.28)');
  counterBounce.addColorStop(0.55, 'rgba(238, 224, 202, 0.12)');
  counterBounce.addColorStop(1, 'rgba(246, 243, 236, 0)');
  ctx.fillStyle = counterBounce;
  ctx.fillRect(-W * 0.4, -W * 0.4, W * 0.8, W * 0.8);
  ctx.restore();

  // 5. Strict elliptical outer feather mask guaranteeing exact alpha === 0 before all 4 canvas edges!
  ctx.globalCompositeOperation = 'destination-in';
  ctx.save();
  ctx.translate(W * 0.5, H * 0.5);
  ctx.scale(1, H / W);
  const mask = ctx.createRadialGradient(0, 0, W * 0.15, 0, 0, W * 0.44);
  mask.addColorStop(0, 'rgba(255, 255, 255, 1)');
  mask.addColorStop(0.54, 'rgba(255, 255, 255, 0.88)');
  mask.addColorStop(0.80, 'rgba(255, 255, 255, 0.34)');
  mask.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = mask;
  ctx.fillRect(-W * 0.5, -W * 0.5, W, W);
  ctx.restore();
  ctx.globalCompositeOperation = 'source-over';

  return Texture.from(canvas);
}

// ---------------------------------------------------------------------------
// 3. Complete Botanical Daylight Craft Bar Diorama + Live 3D OLED Scale
// ---------------------------------------------------------------------------

export class SunlitBarDiorama {
  readonly root: Container3D;
  readonly welcomePropsGroup: Container3D;
  readonly brewScaleGroup: Container3D;
  readonly brewTrivetGroup: Container3D;
  readonly brewBareContactShadow: Container3D;

  private readonly _disposableGeos: Array<{ destroy(destroyBuffers?: boolean): void }> = [];
  private readonly _disposableMats: Array<{ destroy(): void }> = [];
  private readonly _disposableTextures: Array<{ destroy(destroySource?: boolean): void }> = [];

  private _welcomePlinthGroup: Container3D | null = null;
  private _brewPlinthGroup: Container3D | null = null;
  private _soloPlinthGroup: Container3D | null = null;
  private _backdropPivot: Container3D | null = null;
  private _cafeArchGroup: Container3D | null = null;
  private _cafeLedgePropsGroup: Container3D | null = null;
  private _welcomeCupMat: Material3D | null = null;
  private _welcomeSaucerTrimMat: Material3D | null = null;
  private _cupLastAccentHex: string | null = null;
  private _cupCurR = ((SUNLIT_PALETTE.coralTangerine >> 16) & 0xff) / 255;
  private _cupCurG = ((SUNLIT_PALETTE.coralTangerine >> 8) & 0xff) / 255;
  private _cupCurB = (SUNLIT_PALETTE.coralTangerine & 0xff) / 255;
  private _cupTargetR = ((SUNLIT_PALETTE.coralTangerine >> 16) & 0xff) / 255;
  private _cupTargetG = ((SUNLIT_PALETTE.coralTangerine >> 8) & 0xff) / 255;
  private _cupTargetB = (SUNLIT_PALETTE.coralTangerine & 0xff) / 255;
  private _brewUsesKettle = true;
  private _brewPlatformMode: 'scale' | 'trivet' | 'none' = 'scale';
  private _isBrewMode = false;

  /** Live `@pixi/3d` `ContainerTexture` OLED readout mounted on the 3D barista scale. */
  private _scaleTexture: ContainerTexture | null = null;
  private _scaleTimeText: Text | null = null;
  private _scaleWeightText: Text | null = null;
  private _lastTimeLabel = '';
  private _lastWeightLabel = '';
  private _scaleLedMat: Material3D | null = null;

  constructor(parent: Container3D, renderer: Renderer) {
    this.root = new Container3D({ label: 'botanicalStudioDiorama', parent });
    this.welcomePropsGroup = new Container3D({
      label: 'welcomePropsGroup',
      parent: this.root,
    });
    this.brewScaleGroup = new Container3D({
      label: 'brewScaleGroup',
      parent: this.root,
    });
    this.brewTrivetGroup = new Container3D({
      label: 'brewStovetopTrivetGroup',
      visible: false,
      parent: this.root,
    });
    this.brewBareContactShadow = new Container3D({
      label: 'brewBareContactShadow',
      visible: false,
      parent: this.root,
    });

    const shadowTex = createContactShadowTexture();
    if (shadowTex) this._disposableTextures.push(shadowTex);

    this._buildMediterraneanCafeBackdrop();
    this._buildTerrazzoCounter(shadowTex);
    this._buildWelcomeBarProps(shadowTex);
    this._buildDigitalBaristaScale(renderer, shadowTex);
    this._buildStovetopTrivet(shadowTex);
    this._buildBareApplianceContactShadow(shadowTex);
  }

  /** Toggle diorama props cleanly between Front Door (`bar-welcome`) and Brew Studio (`brew`). */
  setMode(mode: 'bar-welcome' | 'brew' | 'mascot'): void {
    const isWelcome = mode === 'bar-welcome' || mode === 'mascot';
    this._isBrewMode = !isWelcome;
    this.welcomePropsGroup.visible = isWelcome;
    this._syncBrewPlatforms();
    if (this._welcomePlinthGroup) this._welcomePlinthGroup.visible = isWelcome;
    if (this._brewPlinthGroup) this._brewPlinthGroup.visible = !isWelcome && this._brewUsesKettle;
    if (this._soloPlinthGroup) this._soloPlinthGroup.visible = !isWelcome && !this._brewUsesKettle;
    if (this._cafeArchGroup) {
      if (isWelcome) {
        // Keep the full graceful semicircular brass-trimmed slate arch crown cleanly unclipped
        // inside the compact Front Door hero card with sunlit `#F6F3EC` breathing room above it.
        this._cafeArchGroup.scale.set(0.76, 0.70, 1);
      } else {
        this._cafeArchGroup.scale.set(1.04, 1.06, 1);
      }
    }
    if (this._backdropPivot) {
      if (isWelcome) {
        this._backdropPivot.scale.set(0.78, 0.74, 1);
      } else {
        this._backdropPivot.scale.set(1.0, 1.0, 1);
      }
    }
  }

  /**
   * Switches Brew Studio base between:
   * - `'scale'`: Digital OLED barista scale (`v60`, `kalita`, `chemex`, `switch`, `clever`, `aeropress`, `press`, `phin`, `cold`)
   * - `'trivet'`: Matte cast-iron & brass stovetop trivet (`moka`, `turkish`)
   * - `'none'`: Bare Roman travertine plinth w/ grounded AO shadow (`siphon`, `drip`, `espresso`) (`BT-055`)
   */
  setBrewPlatformMode(platform: 'scale' | 'trivet' | 'none'): void {
    this._brewPlatformMode = platform;
    this._syncBrewPlatforms();
  }

  /** Symmetrically switches Brew Studio's floating honed travertine plinth between kettle-paired & solo brewers! */
  setBrewPlinthUsesKettle(usesKettle: boolean): void {
    this._brewUsesKettle = usesKettle;
    if (this._brewPlinthGroup) this._brewPlinthGroup.visible = this._isBrewMode && usesKettle;
    if (this._soloPlinthGroup) this._soloPlinthGroup.visible = this._isBrewMode && !usesKettle;
  }

  private _syncBrewPlatforms(): void {
    this.brewScaleGroup.visible = this._isBrewMode && this._brewPlatformMode === 'scale';
    this.brewTrivetGroup.visible = this._isBrewMode && this._brewPlatformMode === 'trivet';
    this.brewBareContactShadow.visible = this._isBrewMode && this._brewPlatformMode === 'none';
  }

  /**
   * Updates the real-time glowing OLED timer & gram weight right on the 3D coffee scale
   * via `@pixi/3d`'s `ContainerTexture` (re-renders only when formatted text changes).
   */
  setScaleReadout(weightG: number, elapsedS: number, extractionEyPct = 20): void {
    const safeSec = Math.max(0, Math.floor(elapsedS));
    const mins = Math.floor(safeSec / 60);
    const secs = safeSec % 60;
    const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    const clampedG = Math.max(0, Math.min(999.9, weightG));
    const weightStr = `${clampedG.toFixed(1)} g`;

    if (
      this._scaleTexture &&
      this._scaleTimeText &&
      this._scaleWeightText &&
      (timeStr !== this._lastTimeLabel || weightStr !== this._lastWeightLabel)
    ) {
      this._lastTimeLabel = timeStr;
      this._lastWeightLabel = weightStr;
      this._scaleTimeText.text = timeStr;
      this._scaleWeightText.text = weightStr;
      this._scaleTexture.render();
    }

    if (this._scaleLedMat?.emissive) {
      const inSweetSpot = extractionEyPct >= 18 && extractionEyPct <= 22;
      const ledColor = inSweetSpot
        ? SUNLIT_PALETTE.verdigris
        : extractionEyPct < 18
          ? SUNLIT_PALETTE.brushedBrass
          : SUNLIT_PALETTE.coralTangerine;
      this._scaleLedMat.baseColor = ledColor;
      this._scaleLedMat.emissive.color = ledColor;
    }
  }

  /** Forces immediate GPU re-upload of the 3D OLED scale readout after WebGL context restore. */
  forceRedrawScaleOled(): void {
    this._scaleTexture?.render();
  }

  /** Hides peripheral back-ledge café accents during tight Pour/Scale macros so they never crowd close-ups. */
  setHideBackdropProps(hide: boolean): void {
    if (this._cafeLedgePropsGroup) {
      this._cafeLedgePropsGroup.visible = !hide;
    }
  }

  /**
   * Sets the target Front Door (`#/`) Hasami matte stoneware cup & saucer-rim glaze harmony
   * from the active coffee bag's `BagFlavorPalette.spineAccentHex` (`S13`), preserving warm
   * matte clay PBR (`roughness: 0.80`, `clearcoat: 0`) and a minimum kiln-clay luminance floor
   * (`>= 0.24`) so darker cacao tones read as warm toasted cinnamon-stoneware against walnut.
   */
  setWelcomeCupAccentHex(hex?: string | null): void {
    const normalized = typeof hex === 'string' ? hex.trim().toLowerCase() : null;
    if (normalized === this._cupLastAccentHex) return;
    this._cupLastAccentHex = normalized;

    const fallbackHex: number = SUNLIT_PALETTE.coralTangerine;
    let baseNum: number = fallbackHex;
    let hasCustomAccent = false;
    if (normalized && /^#[0-9a-f]{6}$/.test(normalized)) {
      baseNum = Number.parseInt(normalized.slice(1), 16);
      hasCustomAccent = true;
    }

    let r = ((baseNum >> 16) & 0xff) / 255;
    let g = ((baseNum >> 8) & 0xff) / 255;
    let b = (baseNum & 0xff) / 255;

    if (hasCustomAccent) {
      // Blend 82% bag flavor accent + 18% warm sunlit kiln terracotta so glaze stays authentic Hasami stoneware
      const kilnR = 0xe6 / 255;
      const kilnG = 0xb6 / 255;
      const kilnB = 0x95 / 255;
      r = r * 0.82 + kilnR * 0.18;
      g = g * 0.82 + kilnG * 0.18;
      b = b * 0.82 + kilnB * 0.18;

      // Enforce perceived kiln-clay luminance floor (`>= 0.24`) so dark cacao/roast hues pop cleanly off `#4A2C18` walnut
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (lum < 0.24) {
        const liftT = Math.min(0.65, (0.24 - lum) / Math.max(0.08, 0.56 - lum));
        r = r + (0.78 - r) * liftT;
        g = g + (0.48 - g) * liftT;
        b = b + (0.31 - b) * liftT;
      }
    }

    this._cupTargetR = Math.max(0, Math.min(1, r));
    this._cupTargetG = Math.max(0, Math.min(1, g));
    this._cupTargetB = Math.max(0, Math.min(1, b));
  }

  /** Smoothly eases the Front Door Hasami stoneware cup glaze & porcelain saucer rim band (`S13`). */
  updateCupGlazeHarmony(dtSec: number, reducedMotion: boolean): void {
    if (!this._welcomeCupMat && !this._welcomeSaucerTrimMat) return;
    const dr = this._cupTargetR - this._cupCurR;
    const dg = this._cupTargetG - this._cupCurG;
    const db = this._cupTargetB - this._cupCurB;
    if (Math.abs(dr) + Math.abs(dg) + Math.abs(db) < 0.0005) return;

    const k = reducedMotion ? 1 : 1 - Math.exp(-6.0 * dtSec);
    this._cupCurR += dr * k;
    this._cupCurG += dg * k;
    this._cupCurB += db * k;

    const toHex = (cr: number, cg: number, cb: number): number =>
      ((Math.round(Math.max(0, Math.min(1, cr)) * 255) & 0xff) << 16) |
      ((Math.round(Math.max(0, Math.min(1, cg)) * 255) & 0xff) << 8) |
      (Math.round(Math.max(0, Math.min(1, cb)) * 255) & 0xff);

    const cupHex = toHex(this._cupCurR, this._cupCurG, this._cupCurB);
    const specHex = toHex(
      this._cupCurR * 0.65 + 0.35,
      this._cupCurG * 0.65 + 0.32,
      this._cupCurB * 0.65 + 0.28,
    );

    if (this._welcomeCupMat) {
      this._welcomeCupMat.baseColor = cupHex;
      if (this._welcomeCupMat.specular) {
        this._welcomeCupMat.specular.color = specHex;
      }
    }
    if (this._welcomeSaucerTrimMat) {
      this._welcomeSaucerTrimMat.baseColor = cupHex;
    }
  }

  /**
   * Smoothly yaws the outer feathered sunlit halo around bar center `(0.08, 0, 0)` so orbiting
   * never exposes a hard edge (`BT-092`), while keeping the grounded 3D slate arch & oak back-ledge
   * physically anchored in world space behind the walnut counter (`BT-125`).
   */
  orientBackdropToCamera(camX: number, camZ: number): void {
    if (!this._backdropPivot) return;
    const dx = camX - 0.08;
    const dz = camZ;
    if (dx * dx + dz * dz < 1e-6) return;
    this._backdropPivot.rotation.y = Math.atan2(dx, dz);
  }

  /** Clean GPU disposal of all countertop, scale, prop, and texture resources. */
  dispose(): void {
    if (this._scaleTexture) {
      this._scaleTexture.destroy(true);
      this._scaleTexture = null;
    }
    this._scaleTimeText = null;
    this._scaleWeightText = null;
    this._scaleLedMat = null;
    this._welcomePlinthGroup = null;
    this._brewPlinthGroup = null;
    this._soloPlinthGroup = null;
    this._backdropPivot = null;
    this._cafeArchGroup = null;
    this._cafeLedgePropsGroup = null;
    this._welcomeCupMat = null;
    this._welcomeSaucerTrimMat = null;
    this._cafeLedgePropsGroup = null;

    for (const g of this._disposableGeos) g.destroy(true);
    for (const m of this._disposableMats) m.destroy();
    for (const t of this._disposableTextures) t.destroy(true);
    this._disposableGeos.length = 0;
    this._disposableMats.length = 0;
    this._disposableTextures.length = 0;
  }

  /**
   * Builds sculpted floating honed Roman travertine, recessed American walnut, & brushed-brass
   * tasting plinths (squircle silhouette with slim beveled edge + soft drop shadow)
   * — ZERO abrupt vertical canvas-edge chop on Desktop and ZERO heavy apron bar on Mobile!
   */
  private _buildTerrazzoCounter(shadowTex: Texture | null): void {
    const terrazzoMaps = createNordicTerrazzoTextures();
    if (terrazzoMaps) {
      this._disposableTextures.push(terrazzoMaps.albedo, terrazzoMaps.normal);
    }

    const terrazzoMat = new Material3D({
      baseColor: terrazzoMaps ? 0xffffff : 0x4a2c18,
      baseColorTexture: terrazzoMaps?.albedo,
      normalTexture: terrazzoMaps?.normal,
      normalScale: 0.32,
      uvTransform: new Matrix().scale(1.55, 1.35),
      roughness: 0.62,
      metallic: 0,
      ior: 1.40,
      specular: { factor: 0.28, color: 0xffebd6 },
    });
    const walnutRevealMat = new Material3D({
      baseColor: 0x2b190d,
      roughness: 0.68,
      metallic: 0,
      specular: { factor: 0.22, color: 0xffe4c8 },
    });
    const brassMat = new Material3D({
      baseColor: SUNLIT_PALETTE.brushedBrass,
      metallic: 0.90,
      roughness: 0.26,
      anisotropy: { strength: 0.56, rotation: 0 },
    });
    this._disposableMats.push(terrazzoMat, walnutRevealMat, brassMat);

    const buildFloatingPlinth = (
      label: string,
      halfX: number,
      halfZ: number,
      centerX: number,
      centerZ: number,
    ): Container3D => {
      const group = new Container3D({
        label,
        position: { x: centerX, y: COUNTER_TOP_Y, z: centerZ },
        parent: this.root,
      });

      // Squircle superellipse radial factor (n = 4.2) — architectural gallery tabletop!
      const squircle = (theta: number, baseR: number): number => {
        const c = Math.abs(Math.cos(theta));
        const s = Math.abs(Math.sin(theta));
        const denom = Math.pow(Math.pow(c, 4.2) + Math.pow(s, 4.2), 1 / 4.2);
        return baseR / Math.max(0.5, denom);
      };

      // Sculpted beveled stone side skirt (lathe) + planar-UV top surface (ZERO polar UV pinch!)
      const skirtGeo = createLatheGeometry({
        points: [
          { r: 0, y: -0.068 },
          { r: 0.95, y: -0.068 },
          { r: 1.0, y: -0.044 },
          { r: 1.0, y: -0.014 },
          { r: 0.985, y: -0.001 },
        ],
        radialSegments: 80,
        modulateRadius: (theta, _v, _y, baseR) => squircle(theta, baseR),
      });

      const segs = 80;
      const topPos = new Float32Array((segs + 1) * 3);
      const topNorm = new Float32Array((segs + 1) * 3);
      const topUv = new Float32Array((segs + 1) * 2);
      const topIdx = new Uint16Array(segs * 3);
      topPos[0] = 0;
      topPos[1] = 0;
      topPos[2] = 0;
      topNorm[0] = 0;
      topNorm[1] = 1;
      topNorm[2] = 0;
      topUv[0] = 0.5;
      topUv[1] = 0.5;
      for (let i = 0; i < segs; i++) {
        const theta = (i / segs) * Math.PI * 2;
        const r = squircle(theta, 0.986);
        const x = Math.cos(theta) * r;
        const z = Math.sin(theta) * r;
        const vi = i + 1;
        topPos[vi * 3] = x;
        topPos[vi * 3 + 1] = 0;
        topPos[vi * 3 + 2] = z;
        topNorm[vi * 3] = 0;
        topNorm[vi * 3 + 1] = 1;
        topNorm[vi * 3 + 2] = 0;
        topUv[vi * 2] = (x + 1) * 0.5;
        topUv[vi * 2 + 1] = (z + 1) * 0.5;

        const next = ((i + 1) % segs) + 1;
        // Outward +Y CCW winding in right-handed Y-up space: (0, next, vi)
        topIdx[i * 3] = 0;
        topIdx[i * 3 + 1] = next;
        topIdx[i * 3 + 2] = vi;
      }
      const topCapGeo = new Geometry3D({
        positions: topPos,
        normals: topNorm,
        uvs: topUv,
        indices: topIdx,
      });

      const brassRimGeo = createLatheGeometry({
        points: [
          { r: 0.996, y: -0.044 },
          { r: 1.006, y: -0.042 },
          { r: 1.006, y: -0.028 },
          { r: 0.996, y: -0.026 },
        ],
        radialSegments: 80,
        modulateRadius: (theta, _v, _y, baseR) => squircle(theta, baseR),
      });
      // Recessed warm American Walnut shadow-gap sub-base grounding the honed travertine slab!
      const walnutBaseGeo = createLatheGeometry({
        points: [
          { r: 0, y: -0.094 },
          { r: 0.93, y: -0.094 },
          { r: 0.95, y: -0.068 },
          { r: 0, y: -0.068 },
        ],
        radialSegments: 80,
        modulateRadius: (theta, _v, _y, baseR) => squircle(theta, baseR),
      });
      this._disposableGeos.push(skirtGeo, topCapGeo, brassRimGeo, walnutBaseGeo);

      new Mesh3D({
        label: `${label}_walnutReveal`,
        geometry: walnutBaseGeo,
        material: walnutRevealMat,
        scale: { x: halfX, y: 1, z: halfZ },
        castShadow: true,
        receiveShadow: true,
        parent: group,
      });
      new Mesh3D({
        label: `${label}_skirt`,
        geometry: skirtGeo,
        material: terrazzoMat,
        scale: { x: halfX, y: 1, z: halfZ },
        castShadow: true,
        receiveShadow: true,
        parent: group,
      });
      new Mesh3D({
        label: `${label}_topCap`,
        geometry: topCapGeo,
        material: terrazzoMat,
        scale: { x: halfX, y: 1, z: halfZ },
        castShadow: false,
        receiveShadow: true,
        parent: group,
      });
      new Mesh3D({
        label: `${label}_brassBand`,
        geometry: brassRimGeo,
        material: brassMat,
        scale: { x: halfX, y: 1, z: halfZ },
        castShadow: false,
        receiveShadow: true,
        parent: group,
      });

      if (shadowTex) {
        const dropGeo = new PlaneGeometry({ width: halfX * 2.26, height: halfZ * 2.26 });
        const dropMat = new FlatMaterial({
          baseColorTexture: shadowTex,
          alphaMode: 'blend',
          alpha: 0.44,
          fog: false,
        });
        this._disposableGeos.push(dropGeo);
        this._disposableMats.push(dropMat);
        new Mesh3D({
          label: `${label}_ambientDrop`,
          geometry: dropGeo,
          material: dropMat,
          rotation: { x: -Math.PI / 2, y: 0, z: 0 },
          position: { x: 0, y: -0.098, z: 0.05 },
          castShadow: false,
          receiveShadow: false,
          parent: group,
        });
      }

      return group;
    };

    // Front Door (`bar-welcome`): sculpted honed travertine & walnut tasting slab (compact & heroic!)
    this._welcomePlinthGroup = buildFloatingPlinth('welcomeTerrazzoPlinth', 1.92, 0.92, 0.08, 0.04);
    // Brew Studio (`brew` + kettle): tailored travertine tasting slab cradling Beanjamin 2.0 + Brewer + Kettle
    this._brewPlinthGroup = buildFloatingPlinth('brewTerrazzoPlinth', 2.44, 1.18, 0.34, 0.02);
    // Brew Studio (`brew` solo): centered travertine plinth cradling Beanjamin 2.0 + Solo Brewer
    this._soloPlinthGroup = buildFloatingPlinth('soloTerrazzoPlinth', 1.82, 1.16, -0.14, 0.02);
    this._soloPlinthGroup.visible = false;
  }

  /**
   * Sleek, joyful Front Door (`bar-welcome`) 3-piece sculptural coffee craft props:
   * 1. Center-left: Glossy Coffee-Cherry Coral-Tangerine (`#D94B22`) cup & saucer + steam
   * 2. Center-right: Brushed-brass & matte-slate coaster docking Meshy Gooseneck Kettle
   * 3. Back-right: Porcelain & Botanical Sea-Jade (`#0B7268`) bud vase w/ 3-leaf coffee sprig
   * 4. Foreground: 3 sculpted dark roasted Arabica beans
   */
  private _buildWelcomeBarProps(shadowTex: Texture | null): void {
    // Hasami-style warm matte stoneware & bisque ceramic props (`S8-3D-MATTE-CLAY` — zero glass lacquer or white sheen halo!)
    const coralGlaze = new Material3D({
      baseColor: SUNLIT_PALETTE.coralTangerine,
      roughness: 0.80,
      metallic: 0,
      ior: 1.36,
      specular: { factor: 0.16, color: 0xf0b191 },
    });
    const saucerTrimGlaze = new Material3D({
      baseColor: SUNLIT_PALETTE.coralTangerine,
      roughness: 0.82,
      metallic: 0,
      ior: 1.35,
      specular: { factor: 0.14, color: 0xf4c8b2 },
    });
    this._welcomeCupMat = coralGlaze;
    this._welcomeSaucerTrimMat = saucerTrimGlaze;
    const porcelainGlaze = new Material3D({
      baseColor: SUNLIT_PALETTE.ceramicCream,
      roughness: 0.82,
      metallic: 0,
      ior: 1.36,
      specular: { factor: 0.18, color: 0xfff4e8 },
    });
    const jadeGlaze = new Material3D({
      baseColor: SUNLIT_PALETTE.verdigris,
      roughness: 0.76,
      metallic: 0,
      ior: 1.38,
      specular: { factor: 0.22, color: 0xdff2ec },
    });
    const leafMat = new Material3D({
      baseColor: SUNLIT_PALETTE.botanicalLeaf,
      roughness: 0.74,
      metallic: 0,
      ior: 1.36,
      specular: { factor: 0.18, color: 0x9ecfa8 },
      doubleSided: true,
    });
    const stemMat = new Material3D({
      baseColor: 0x1b5e40,
      roughness: 0.76,
      metallic: 0,
      specular: { factor: 0.18 },
    });
    // Keep only the brewed coffee liquid meniscus subtly glossy inside the warm matte stoneware cup!
    const cremaMat = new Material3D({
      baseColor: 0x5c2b0e,
      roughness: 0.18,
      clearcoat: { factor: 0.42, roughness: 0.14 },
    });
    const beanMat = new Material3D({
      baseColor: SUNLIT_PALETTE.espressoBean,
      roughness: 0.74,
      metallic: 0,
      specular: { factor: 0.22 },
    });
    const coasterSlateMat = new Material3D({
      baseColor: 0x2b2724, // Honed matte dark espresso-basalt coaster
      roughness: 0.80,
      metallic: 0,
      ior: 1.38,
      specular: { factor: 0.20, color: 0xfff2e4 },
    });
    const brassMat = new Material3D({
      baseColor: SUNLIT_PALETTE.brushedBrass,
      metallic: 0.90,
      roughness: 0.26,
    });
    this._disposableMats.push(
      coralGlaze,
      saucerTrimGlaze,
      porcelainGlaze,
      jadeGlaze,
      leafMat,
      stemMat,
      cremaMat,
      beanMat,
      coasterSlateMat,
      brassMat,
    );

    // 1. Glossy Coffee-Cherry Coral-Tangerine Tasting Cup & Porcelain Saucer (Center-Left)
    const cupGroup = new Container3D({
      label: 'welcomeCoralCup',
      position: {
        x: WELCOME_CUP_ANCHOR.x,
        y: WELCOME_CUP_ANCHOR.y,
        z: WELCOME_CUP_ANCHOR.z,
      },
      parent: this.welcomePropsGroup,
    });

    if (shadowTex) {
      const cupShadowGeo = new PlaneGeometry({ width: 0.92, height: 0.92 });
      const cupShadowMat = new FlatMaterial({
        baseColorTexture: shadowTex,
        alphaMode: 'blend',
        alpha: 0.86,
        fog: false,
      });
      this._disposableGeos.push(cupShadowGeo);
      this._disposableMats.push(cupShadowMat);
      new Mesh3D({
        label: 'cupContactShadow',
        geometry: cupShadowGeo,
        material: cupShadowMat,
        rotation: { x: -Math.PI / 2, y: 0, z: 0 },
        position: { x: 0, y: 0.003, z: 0 },
        parent: cupGroup,
      });
    }

    const saucerGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.004 },
        { r: 0.25, y: 0.004 },
        { r: 0.39, y: 0.036 },
        { r: 0.41, y: 0.056 },
        { r: 0.25, y: 0.032 },
        { r: 0, y: 0.032 },
      ],
      radialSegments: 48,
    });
    const cupGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.032 },
        { r: 0.19, y: 0.032 },
        { r: 0.26, y: 0.14 },
        { r: 0.29, y: 0.36 },
        { r: 0.3, y: 0.47 },
      ],
      radialSegments: 48,
      wallThickness: 0.036,
      floorThickness: 0.045,
    });
    const cupHandleGeo = createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: -0.28, y: 0.39, z: 0 },
          { x: -0.45, y: 0.37, z: 0 },
          { x: -0.46, y: 0.23, z: 0 },
          { x: -0.37, y: 0.13, z: 0 },
          { x: -0.24, y: 0.12, z: 0 },
        ],
        6,
      ),
      radius: 0.028,
      ovalScale: 0.62,
      radialSegments: 12,
    });
    const coffeeTopGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.42 },
        { r: 0.255, y: 0.42 },
        { r: 0.255, y: 0.4 },
        { r: 0, y: 0.4 },
      ],
      radialSegments: 36,
    });
    const saucerTrimGeo = new TorusGeometry({
      radius: 0.404,
      tube: 0.0085,
      radialSegments: 10,
      tubularSegments: 48,
    });
    this._disposableGeos.push(saucerGeo, saucerTrimGeo, cupGeo, cupHandleGeo, coffeeTopGeo);

    new Mesh3D({ label: 'welcomeSaucer', geometry: saucerGeo, material: porcelainGlaze, castShadow: true, receiveShadow: true, parent: cupGroup });
    new Mesh3D({
      label: 'welcomeSaucerAccentRim',
      geometry: saucerTrimGeo,
      material: saucerTrimGlaze,
      position: { x: 0, y: 0.056, z: 0 },
      castShadow: false,
      receiveShadow: true,
      parent: cupGroup,
    });
    new Mesh3D({ label: 'welcomeCup', geometry: cupGeo, material: coralGlaze, castShadow: true, receiveShadow: true, parent: cupGroup });
    new Mesh3D({ label: 'welcomeCupHandle', geometry: cupHandleGeo, material: coralGlaze, castShadow: true, parent: cupGroup });
    new Mesh3D({ label: 'welcomeCoffeeCrema', geometry: coffeeTopGeo, material: cremaMat, parent: cupGroup });

    // 2. Center-Right Sculpted Brushed-Brass & Slate Coaster Docking the Meshy Gooseneck Kettle
    const kettleDock = new Container3D({
      label: 'welcomeKettleCoaster',
      position: {
        x: WELCOME_KETTLE_ANCHOR.x,
        y: WELCOME_KETTLE_ANCHOR.y,
        z: WELCOME_KETTLE_ANCHOR.z,
      },
      parent: this.welcomePropsGroup,
    });

    if (shadowTex) {
      const kShadowGeo = new PlaneGeometry({ width: 1.38, height: 1.12 });
      const kShadowMat = new FlatMaterial({
        baseColorTexture: shadowTex,
        alphaMode: 'blend',
        alpha: 0.88,
        fog: false,
      });
      this._disposableGeos.push(kShadowGeo);
      this._disposableMats.push(kShadowMat);
      new Mesh3D({
        label: 'welcomeKettleShadow',
        geometry: kShadowGeo,
        material: kShadowMat,
        rotation: { x: -Math.PI / 2, y: 0, z: 0 },
        position: { x: 0, y: 0.003, z: 0 },
        parent: kettleDock,
      });
    }

    const dockGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.004 },
        { r: 0.48, y: 0.004 },
        { r: 0.5, y: 0.022 },
        { r: 0.47, y: 0.032 },
        { r: 0, y: 0.032 },
      ],
      radialSegments: 48,
    });
    const dockBrassGeo = new TorusGeometry({
      radius: 0.485,
      tube: 0.011,
      radialSegments: 10,
      tubularSegments: 48,
    });
    this._disposableGeos.push(dockGeo, dockBrassGeo);
    new Mesh3D({ label: 'welcomeKettleDock', geometry: dockGeo, material: coasterSlateMat, castShadow: true, receiveShadow: true, parent: kettleDock });
    new Mesh3D({
      label: 'welcomeKettleDockBrass',
      geometry: dockBrassGeo,
      material: brassMat,
      position: { x: 0, y: 0.025, z: 0 },
      parent: kettleDock,
    });

    // 3. Back-Right Glazed Stoneware & Botanical-Pine Bud Vase + Sculpted 3-Leaf Coffee Sprig
    const vaseGroup = new Container3D({
      label: 'botanicalBudVase',
      position: { x: 1.56, y: COUNTER_TOP_Y, z: -0.44 },
      parent: this.welcomePropsGroup,
    });

    if (shadowTex) {
      const vaseShadowGeo = new PlaneGeometry({ width: 0.62, height: 0.62 });
      const vaseShadowMat = new FlatMaterial({
        baseColorTexture: shadowTex,
        alphaMode: 'blend',
        alpha: 0.78,
        fog: false,
      });
      this._disposableGeos.push(vaseShadowGeo);
      this._disposableMats.push(vaseShadowMat);
      new Mesh3D({
        label: 'vaseContactShadow',
        geometry: vaseShadowGeo,
        material: vaseShadowMat,
        rotation: { x: -Math.PI / 2, y: 0, z: 0 },
        position: { x: 0, y: 0.003, z: 0 },
        parent: vaseGroup,
      });
    }

    const vaseGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.004 },
        { r: 0.14, y: 0.004 },
        { r: 0.21, y: 0.14 },
        { r: 0.2, y: 0.34 },
        { r: 0.1, y: 0.5 },
        { r: 0.085, y: 0.6 },
        { r: 0.1, y: 0.64 },
      ],
      radialSegments: 36,
      wallThickness: 0.022,
      floorThickness: 0.03,
    });
    const vaseBandGeo = new TorusGeometry({
      radius: 0.145,
      tube: 0.013,
      radialSegments: 10,
      tubularSegments: 32,
    });
    const stemGeo = createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0, y: 0.48, z: 0 },
          { x: 0.01, y: 0.74, z: 0.01 },
          { x: -0.06, y: 0.98, z: 0.04 },
          { x: -0.15, y: 1.18, z: 0.08 },
        ],
        6,
      ),
      radius: (t) => 0.016 - t * 0.006,
      radialSegments: 10,
    });
    const leafGeo = createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: 0, y: 0, z: 0 },
          { x: 0.09, y: 0.04, z: 0.01 },
          { x: 0.21, y: 0.05, z: 0.02 },
          { x: 0.31, y: 0.01, z: 0.03 },
        ],
        6,
      ),
      radius: (t) => Math.max(0.004, Math.sin(t * Math.PI) * 0.078),
      ovalScale: 0.14,
      radialSegments: 12,
    });
    this._disposableGeos.push(vaseGeo, vaseBandGeo, stemGeo, leafGeo);

    new Mesh3D({ label: 'budVaseBody', geometry: vaseGeo, material: porcelainGlaze, castShadow: true, receiveShadow: true, parent: vaseGroup });
    new Mesh3D({
      label: 'budVaseJadeBand',
      geometry: vaseBandGeo,
      material: jadeGlaze,
      position: { x: 0, y: 0.44, z: 0 },
      parent: vaseGroup,
    });
    new Mesh3D({ label: 'botanicalStem', geometry: stemGeo, material: stemMat, castShadow: true, parent: vaseGroup });

    const leafMounts = [
      { pos: { x: 0.01, y: 0.78, z: 0.02 }, rot: { x: 0.2, y: -0.35, z: 0.35 }, scale: 0.96 },
      { pos: { x: -0.05, y: 0.96, z: 0.04 }, rot: { x: -0.18, y: 2.65, z: -0.25 }, scale: 1.08 },
      { pos: { x: -0.13, y: 1.14, z: 0.07 }, rot: { x: 0.24, y: 0.42, z: 0.65 }, scale: 0.86 },
    ];
    for (let i = 0; i < leafMounts.length; i++) {
      const lm = leafMounts[i];
      new Mesh3D({
        label: `botanicalLeaf_${i}`,
        geometry: leafGeo,
        material: leafMat,
        position: lm.pos,
        rotation: lm.rot,
        scale: lm.scale,
        castShadow: true,
        parent: vaseGroup,
      });
    }

    // 4. Trio of crisp dark roasted Arabica beans contrasting cleanly on honed travertine
    const beanGeo = createLatheGeometry({
      points: [
        { r: 0, y: -0.048 },
        { r: 0.034, y: -0.026 },
        { r: 0.04, y: 0 },
        { r: 0.034, y: 0.026 },
        { r: 0, y: 0.048 },
      ],
      radialSegments: 16,
      modulateRadius: (theta, _v, _y, baseR) => {
        const oval = baseR * (1 - 0.25 * Math.cos(theta * 2));
        const cleft = Math.pow(Math.max(0, Math.sin(theta)), 10) * 0.012;
        return Math.max(0.005, oval - cleft);
      },
    });
    this._disposableGeos.push(beanGeo);

    const beanSpots = [
      { x: -0.24, z: 0.56, ry: 0.52 },
      { x: -0.36, z: 0.66, ry: 1.85 },
      { x: 0.04, z: 0.62, ry: -0.82 },
    ];
    for (let i = 0; i < beanSpots.length; i++) {
      const b = beanSpots[i];
      new Mesh3D({
        label: `counterBean_${i}`,
        geometry: beanGeo,
        material: beanMat,
        position: { x: b.x, y: COUNTER_TOP_Y + 0.026, z: b.z },
        rotation: { x: Math.PI / 2, y: b.ry, z: 0.2 },
        castShadow: true,
        parent: this.welcomePropsGroup,
      });
    }
  }

  /**
   * Builds the sleek Acaia/Fellow-inspired 3D Digital Barista Scale for `'brew'` mode
   * with a live glowing `@pixi/3d` `ContainerTexture` OLED display strip!
   */
  private _buildDigitalBaristaScale(
    renderer: Renderer,
    shadowTex: Texture | null,
  ): void {
    const obsidianMat = new Material3D({
      baseColor: SUNLIT_PALETTE.baristaObsidian,
      roughness: 0.38,
      metallic: 0.18,
      clearcoat: { factor: 0.36, roughness: 0.2 },
    });
    const rubberPadMat = new Material3D({
      baseColor: 0x24292e,
      roughness: 0.86,
      metallic: 0,
    });
    const brassMat = new Material3D({
      baseColor: SUNLIT_PALETTE.brushedBrass,
      metallic: 0.92,
      roughness: 0.22,
    });
    this._disposableMats.push(obsidianMat, rubberPadMat, brassMat);

    if (shadowTex) {
      const scShadowGeo = new PlaneGeometry({ width: 2.32, height: 2.32 });
      const scShadowMat = new FlatMaterial({
        baseColorTexture: shadowTex,
        alphaMode: 'blend',
        alpha: 0.86,
        fog: false,
      });
      this._disposableGeos.push(scShadowGeo);
      this._disposableMats.push(scShadowMat);
      new Mesh3D({
        label: 'scaleContactShadow',
        geometry: scShadowGeo,
        material: scShadowMat,
        rotation: { x: -Math.PI / 2, y: 0, z: 0 },
        position: { x: 0, y: COUNTER_TOP_Y + 0.003, z: 0.06 },
        parent: this.brewScaleGroup,
      });
    }

    const bodyGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.004 },
        { r: 0.98, y: 0.004 },
        { r: 1.03, y: 0.025 },
        { r: 1.04, y: 0.068 },
        { r: 1.0, y: 0.088 },
        { r: 0.92, y: 0.092 },
        { r: 0, y: 0.092 },
      ],
      radialSegments: 64,
    });
    const padGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.092 },
        { r: 0.86, y: 0.092 },
        { r: 0.87, y: SCALE_DECK_Y + 0.002 },
        { r: 0, y: SCALE_DECK_Y + 0.002 },
      ],
      radialSegments: 56,
    });
    const brassRingGeo = new TorusGeometry({
      radius: 0.9,
      tube: 0.012,
      radialSegments: 12,
      tubularSegments: 64,
    });
    this._disposableGeos.push(bodyGeo, padGeo, brassRingGeo);

    new Mesh3D({ label: 'scaleBody', geometry: bodyGeo, material: obsidianMat, castShadow: true, receiveShadow: true, parent: this.brewScaleGroup });
    new Mesh3D({ label: 'scaleThermalPad', geometry: padGeo, material: rubberPadMat, receiveShadow: true, parent: this.brewScaleGroup });
    new Mesh3D({
      label: 'scaleBrassBezel',
      geometry: brassRingGeo,
      material: brassMat,
      position: { x: 0, y: 0.092, z: 0 },
      parent: this.brewScaleGroup,
    });

    // Widened CNC-anodized display pod supporting our arm's-length high-contrast OLED faceplate (`BT-093` / `BT-157`)
    const bezelGeo = createTubeAlongCurveGeometry({
      path: [
        { x: -0.65, y: 0.068, z: 1.03 },
        { x: 0.65, y: 0.068, z: 1.03 },
      ],
      radius: 0.068,
      ovalScale: 0.85,
      radialSegments: 16,
    });
    const backingPlateGeo = new CubeGeometry({
      width: 1.36,
      height: 0.46,
      depth: 0.036,
    });
    this._disposableGeos.push(bezelGeo, backingPlateGeo);
    new Mesh3D({
      label: 'scaleDisplayHousing',
      geometry: bezelGeo,
      material: obsidianMat,
      castShadow: true,
      receiveShadow: true,
      parent: this.brewScaleGroup,
    });
    new Mesh3D({
      label: 'scaleDisplayBackingPlate',
      geometry: backingPlateGeo,
      material: obsidianMat,
      position: { x: 0, y: 0.160, z: 1.076 },
      rotation: { x: -Math.PI * 0.21, y: 0, z: 0 },
      castShadow: true,
      receiveShadow: true,
      parent: this.brewScaleGroup,
    });

    // Arm's-length high-contrast 560x172 (`resolution: 2`, exact 3.25:1 faceplate aspect!) OLED Display (`BT-157`)
    const oledContainer = new Container();
    const bg = new Graphics()
      .roundRect(2, 2, 556, 168, 20)
      .fill(0x060b09)
      .stroke({ width: 6, color: 0x4b876d });

    const timeLabel = new Text({
      text: 'TIME',
      style: {
        fill: 0x9ce2c4,
        fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif',
        fontWeight: '700',
        fontSize: 20,
        letterSpacing: 3,
      },
    });
    timeLabel.position.set(24, 14);

    const weightLabel = new Text({
      text: 'WEIGHT',
      style: {
        fill: 0xe6d4b5,
        fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif',
        fontWeight: '700',
        fontSize: 20,
        letterSpacing: 3,
      },
    });
    weightLabel.anchor.set(1, 0);
    weightLabel.position.set(534, 14);

    const timeText = new Text({
      text: '00:00',
      style: {
        fill: 0x98ffd6,
        fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif',
        fontWeight: '800',
        fontSize: 64,
        letterSpacing: 0.5,
      },
    });
    timeText.position.set(22, 54);

    const divider = new Graphics().rect(240, 20, 3, 132).fill(0x2f5a47);

    const weightText = new Text({
      text: '0.0 g',
      style: {
        fill: 0xffffff,
        fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif',
        fontWeight: '800',
        fontSize: 66,
        letterSpacing: 0,
      },
    });
    weightText.anchor.set(1, 0);
    weightText.position.set(536, 52);

    oledContainer.addChild(bg, timeLabel, weightLabel, timeText, divider, weightText);

    const oledTex = new ContainerTexture({
      container: oledContainer,
      width: 560,
      height: 172,
      resolution: 2,
      renderer,
      clearColor: 0x060b09,
    });
    this._scaleTexture = oledTex;
    this._scaleTimeText = timeText;
    this._scaleWeightText = weightText;
    this._lastTimeLabel = '00:00';
    this._lastWeightLabel = '0.0 g';

    const screenGeo = new PlaneGeometry({ width: 1.30, height: 0.40 });
    const screenMat = new FlatMaterial({
      baseColorTexture: oledTex,
      fog: false,
    });
    this._disposableGeos.push(screenGeo);
    this._disposableMats.push(screenMat);

    new Mesh3D({
      label: 'scaleOledScreen',
      geometry: screenGeo,
      material: screenMat,
      position: { x: 0, y: 0.176, z: 1.094 },
      rotation: { x: -Math.PI * 0.21, y: 0, z: 0 },
      castShadow: false,
      receiveShadow: false,
      parent: this.brewScaleGroup,
    });

    const ledGeo = new SphereGeometry({ radius: 0.018, widthSegments: 12, heightSegments: 10 });
    const ledMat = new Material3D({
      baseColor: SUNLIT_PALETTE.verdigris,
      roughness: 0.25,
      emissive: { color: SUNLIT_PALETTE.verdigris, strength: 1.6 },
    });
    this._disposableGeos.push(ledGeo);
    this._disposableMats.push(ledMat);
    this._scaleLedMat = ledMat;

    new Mesh3D({
      label: 'scaleStatusLed',
      geometry: ledGeo,
      material: ledMat,
      position: { x: 0.56, y: 0.278, z: 0.968 },
      parent: this.brewScaleGroup,
    });
  }

  /**
   * Builds a sleek matte cast-iron & brushed-brass stovetop trivetcoaster (`y = 0 .. SCALE_DECK_Y`)
   * used under stovetop Moka Pot instead of a digital pour-over scale (`BT-019`)!
   */
  private _buildStovetopTrivet(shadowTex: Texture | null): void {
    const ironMat = new Material3D({
      baseColor: 0x22262b,
      roughness: 0.72,
      metallic: 0.28,
    });
    const brassMat = new Material3D({
      baseColor: SUNLIT_PALETTE.brushedBrass,
      metallic: 0.94,
      roughness: 0.2,
    });
    this._disposableMats.push(ironMat, brassMat);

    if (shadowTex) {
      const tShadowGeo = new PlaneGeometry({ width: 2.05, height: 2.05 });
      const tShadowMat = new FlatMaterial({
        baseColorTexture: shadowTex,
        alphaMode: 'blend',
        alpha: 0.84,
        fog: false,
      });
      this._disposableGeos.push(tShadowGeo);
      this._disposableMats.push(tShadowMat);
      new Mesh3D({
        label: 'trivetContactShadow',
        geometry: tShadowGeo,
        material: tShadowMat,
        rotation: { x: -Math.PI / 2, y: 0, z: 0 },
        position: { x: 0, y: COUNTER_TOP_Y + 0.003, z: 0.02 },
        parent: this.brewTrivetGroup,
      });
    }

    // Cast-iron outer burner ring + inner support hub (`top = SCALE_DECK_Y` so Moka Pot sits flush!)
    const baseRingGeo = createLatheGeometry({
      points: [
        { r: 0.68, y: 0.004 },
        { r: 0.90, y: 0.004 },
        { r: 0.92, y: 0.036 },
        { r: 0.88, y: SCALE_DECK_Y },
        { r: 0.72, y: SCALE_DECK_Y },
        { r: 0.68, y: 0.024 },
      ],
      radialSegments: 56,
    });
    const innerDiscGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.004 },
        { r: 0.42, y: 0.004 },
        { r: 0.44, y: 0.056 },
        { r: 0.36, y: 0.064 },
        { r: 0, y: 0.064 },
      ],
      radialSegments: 44,
    });
    const brassTrimGeo = new TorusGeometry({
      radius: 0.905,
      tube: 0.013,
      radialSegments: 12,
      tubularSegments: 56,
    });
    this._disposableGeos.push(baseRingGeo, innerDiscGeo, brassTrimGeo);

    new Mesh3D({ label: 'trivetOuterRing', geometry: baseRingGeo, material: ironMat, castShadow: true, receiveShadow: true, parent: this.brewTrivetGroup });
    new Mesh3D({ label: 'trivetBurnerHub', geometry: innerDiscGeo, material: ironMat, castShadow: true, receiveShadow: true, parent: this.brewTrivetGroup });
    new Mesh3D({
      label: 'trivetBrassAccent',
      geometry: brassTrimGeo,
      material: brassMat,
      position: { x: 0, y: 0.044, z: 0 },
      parent: this.brewTrivetGroup,
    });

    // 6 radial cast-iron stovetop grate fingers supporting the Moka boiler
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const finGeo = createTubeAlongCurveGeometry({
        path: [
          { x: Math.cos(a) * 0.28, y: SCALE_DECK_Y - 0.012, z: Math.sin(a) * 0.28 },
          { x: Math.cos(a) * 0.84, y: SCALE_DECK_Y - 0.012, z: Math.sin(a) * 0.84 },
        ],
        radius: 0.022,
        ovalScale: 0.65,
        radialSegments: 10,
      });
      this._disposableGeos.push(finGeo);
      new Mesh3D({
        label: `trivetGrateFin_${i}`,
        geometry: finGeo,
        material: ironMat,
        castShadow: true,
        receiveShadow: true,
        parent: this.brewTrivetGroup,
      });
    }
  }

  /** Grounded contact shadow decal for bare-countertop appliances (`siphon`, `drip`, `espresso`) (`BT-055`). */
  private _buildBareApplianceContactShadow(shadowTex: Texture | null): void {
    if (!shadowTex) return;
    const shadowGeo = new PlaneGeometry({ width: 2.38, height: 2.18 });
    const shadowMat = new FlatMaterial({
      baseColorTexture: shadowTex,
      alphaMode: 'blend',
      alpha: 0.78,
      fog: false,
    });
    this._disposableGeos.push(shadowGeo);
    this._disposableMats.push(shadowMat);
    new Mesh3D({
      label: 'bareApplianceContactShadow',
      geometry: shadowGeo,
      material: shadowMat,
      rotation: { x: -Math.PI / 2, y: 0, z: 0 },
      position: { x: 0, y: COUNTER_TOP_Y + 0.003, z: -0.02 },
      parent: this.brewBareContactShadow,
    });
  }

  /**
   * Builds our Fuglen x Onyx x Fellow **Sunlit Specialty Café Countertop 3D Backdrop** (`BT-125`):
   * - Grounded solid-oak espresso back-ledge (`espressoBackLedge`) anchoring the walnut bar
   * - Curved honed dark forest-charcoal slate contrast arch (`slateContrastArch`, `> 7:1` contrast
   *   behind translucent glass carafes, white porcelain Origami/April/V60 cones, and curling steam!)
   * - Warm mineral limewash plaster surround (`limewashPlasterWing`) + brushed antique-brass arch inlay
   * - Soft `-32°` golden morning window sunbeam gobo + subtle warm-amber under-ledge glow
   * - Outer feathered cyclorama wash (`z = -3.30`, strict `alpha === 0` at `radius = 0.44`) keeping
   *   ALL FOUR outer canvas borders pixel-exact `#F6F3EC` (`0px` seam)!
   */
  private _buildMediterraneanCafeBackdrop(): void {
    // 1. Camera-facing feathered mineral limewash & morning sunbeam outer aura (0px `#F6F3EC` outer seam!)
    const wallGroup = new Container3D({
      label: 'studioCycloramaBackdrop',
      position: { x: 0.08, y: 0, z: 0 },
      parent: this.root,
    });
    this._backdropPivot = wallGroup;

    const wallTex = createSunlitCafeWallTexture();
    if (wallTex) {
      this._disposableTextures.push(wallTex);
      const muralGeo = new PlaneGeometry({ width: 6.4, height: 3.9, flipV: true });
      const muralMat = new FlatMaterial({
        baseColorTexture: wallTex,
        alphaMode: 'blend',
        alpha: 0.90,
        fog: false,
      });
      this._disposableGeos.push(muralGeo);
      this._disposableMats.push(muralMat);
      const muralMesh = new Mesh3D({
        label: 'studioCycloramaSweep',
        geometry: muralGeo,
        material: muralMat,
        position: { x: 0, y: 1.22, z: -3.35 },
        castShadow: false,
        receiveShadow: false,
        parent: wallGroup,
      });
      muralMesh.renderOrder = -10;
    }

    // 2. Grounded 3D Architectural Specialty Café Niche (`z = -1.78 .. -2.14`, > 1.0m clear of foreground vessels!)
    const archGroup = new Container3D({
      label: 'sunlitCafeArchitecture',
      position: { x: 0.08, y: COUNTER_TOP_Y, z: 0 },
      parent: this.root,
    });
    this._cafeArchGroup = archGroup;

    const slateMaps = createHonedSlateArchTextures();
    if (slateMaps) {
      this._disposableTextures.push(slateMaps.albedo, slateMaps.normal);
    }

    const slateArchMat = new Material3D({
      baseColor: slateMaps ? 0xffffff : 0x1e2722,
      baseColorTexture: slateMaps?.albedo,
      normalTexture: slateMaps?.normal,
      normalScale: 0.28,
      roughness: 0.78,
      metallic: 0.04,
      ior: 1.38,
      specular: { factor: 0.18, color: 0xffe8c8 },
    });
    const limewashFrameMat = new Material3D({
      baseColor: 0xe4ddd0,
      roughness: 0.95,
      metallic: 0,
      ior: 1.32,
      specular: { factor: 0.04, color: 0xfff5e4 },
    });
    const oakLedgeMat = new Material3D({
      baseColor: 0x764c2a,
      roughness: 0.64,
      metallic: 0,
      ior: 1.38,
      specular: { factor: 0.24, color: 0xffe8cc },
    });
    const bronzeRevealMat = new Material3D({
      baseColor: 0x24170f,
      roughness: 0.74,
      metallic: 0.12,
    });
    const brassArchMat = new Material3D({
      baseColor: SUNLIT_PALETTE.brushedBrass,
      metallic: 0.90,
      roughness: 0.26,
      anisotropy: { strength: 0.54, rotation: 0 },
    });
    const ledgeGlowMat = new Material3D({
      baseColor: 0xffbf6b,
      roughness: 0.3,
      emissive: { color: 0xffb85c, strength: 0.72 },
    });
    this._disposableMats.push(
      slateArchMat,
      limewashFrameMat,
      oakLedgeMat,
      bronzeRevealMat,
      brassArchMat,
      ledgeGlowMat,
    );

    // Slim recessed warm-mineral limewash plaster reveal framing the slate arch (`z = -2.14`)
    const limewashWingGeo = createArchitecturalArchGeometry(3.22, 1.32, 1.18, 48);
    this._disposableGeos.push(limewashWingGeo);
    const limewashWingMesh = new Mesh3D({
      label: 'limewashPlasterWing',
      geometry: limewashWingGeo,
      material: limewashFrameMat,
      position: { x: 0, y: 0.08, z: -2.14 },
      castShadow: false,
      receiveShadow: true,
      parent: archGroup,
    });
    limewashWingMesh.renderOrder = -8;

    // Recessed honed dark forest-charcoal slate contrast arch (`z = -2.06`, `> 7:1` contrast behind glass & white porcelain!)
    const slateArchGeo = createArchitecturalArchGeometry(3.04, 1.28, 1.12, 48);
    this._disposableGeos.push(slateArchGeo);
    const slateArchMesh = new Mesh3D({
      label: 'slateContrastArch',
      geometry: slateArchGeo,
      material: slateArchMat,
      position: { x: 0, y: 0.11, z: -2.06 },
      castShadow: false,
      receiveShadow: true,
      parent: archGroup,
    });
    slateArchMesh.renderOrder = -6;

    // Slim brushed antique-brass architectural arch reveal tracing the slate niche perimeter
    const archTrimPath: Array<{ x: number; y: number; z: number }> = [
      { x: -1.52, y: 0.11, z: -2.04 },
      { x: -1.52, y: 1.39, z: -2.04 },
    ];
    for (let i = 1; i <= 32; i++) {
      const a = Math.PI - (i / 32) * Math.PI;
      archTrimPath.push({
        x: Math.cos(a) * 1.52,
        y: 1.39 + Math.sin(a) * 1.12,
        z: -2.04,
      });
    }
    archTrimPath.push({ x: 1.52, y: 0.11, z: -2.04 });
    const brassArchGeo = createTubeAlongCurveGeometry({
      path: archTrimPath,
      radius: 0.020,
      radialSegments: 10,
    });
    this._disposableGeos.push(brassArchGeo);
    new Mesh3D({
      label: 'slateArchBrassReveal',
      geometry: brassArchGeo,
      material: brassArchMat,
      castShadow: false,
      receiveShadow: true,
      parent: archGroup,
    });

    // Grounded solid-oak espresso back-ledge (`espressoBackLedge`, `y = -0.06..+0.12`, `z = -1.82`)
    const oakLedgeGeo = new CubeGeometry({ width: 3.76, height: 0.13, depth: 0.56 });
    const oakShadowFootGeo = new CubeGeometry({ width: 3.64, height: 0.08, depth: 0.46 });
    const warmLedgeStripGeo = createTubeAlongCurveGeometry({
      path: [
        { x: -1.48, y: 0.125, z: -2.03 },
        { x: 1.48, y: 0.125, z: -2.03 },
      ],
      radius: 0.011,
      radialSegments: 8,
    });
    this._disposableGeos.push(oakLedgeGeo, oakShadowFootGeo, warmLedgeStripGeo);

    new Mesh3D({
      label: 'espressoBackLedge',
      geometry: oakLedgeGeo,
      material: oakLedgeMat,
      position: { x: 0, y: 0.055, z: -1.82 },
      castShadow: true,
      receiveShadow: true,
      parent: archGroup,
    });
    new Mesh3D({
      label: 'espressoBackLedgeFoot',
      geometry: oakShadowFootGeo,
      material: bronzeRevealMat,
      position: { x: 0, y: -0.045, z: -1.82 },
      castShadow: false,
      receiveShadow: true,
      parent: archGroup,
    });
    new Mesh3D({
      label: 'morningSunbeamGoboStrip',
      geometry: warmLedgeStripGeo,
      material: ledgeGlowMat,
      castShadow: false,
      receiveShadow: false,
      parent: archGroup,
    });

    // Subtle off-center specialty café bar accents on the oak back-ledge (hidden cleanly on tight macros!)
    const ledgeProps = new Container3D({
      label: 'cafeBackLedgeProps',
      parent: archGroup,
    });
    this._cafeLedgePropsGroup = ledgeProps;

    const canisterMat = new Material3D({
      baseColor: 0x2d3531,
      roughness: 0.80,
      metallic: 0,
      specular: { factor: 0.16, color: 0xe6eee9 },
    });
    const bowlMat = new Material3D({
      baseColor: SUNLIT_PALETTE.ceramicCream,
      roughness: 0.82,
      metallic: 0,
      specular: { factor: 0.18, color: 0xfff4e8 },
    });
    this._disposableMats.push(canisterMat, bowlMat);

    const canisterBodyGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.15, y: 0 },
        { r: 0.155, y: 0.03 },
        { r: 0.155, y: 0.34 },
        { r: 0.145, y: 0.36 },
        { r: 0, y: 0.36 },
      ],
      radialSegments: 32,
    });
    const canisterLidGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.36 },
        { r: 0.152, y: 0.36 },
        { r: 0.152, y: 0.405 },
        { r: 0.135, y: 0.42 },
        { r: 0, y: 0.42 },
      ],
      radialSegments: 32,
    });
    const tastingBowlGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.10, y: 0 },
        { r: 0.16, y: 0.08 },
        { r: 0.185, y: 0.20 },
      ],
      radialSegments: 32,
      wallThickness: 0.022,
      floorThickness: 0.024,
    });
    this._disposableGeos.push(canisterBodyGeo, canisterLidGeo, tastingBowlGeo);

    new Mesh3D({
      label: 'cafeLedgeBeanCanister',
      geometry: canisterBodyGeo,
      material: canisterMat,
      position: { x: -1.50, y: 0.12, z: -1.78 },
      castShadow: true,
      receiveShadow: true,
      parent: ledgeProps,
    });
    new Mesh3D({
      label: 'cafeLedgeCanisterLid',
      geometry: canisterLidGeo,
      material: oakLedgeMat,
      position: { x: -1.50, y: 0.12, z: -1.78 },
      castShadow: true,
      receiveShadow: true,
      parent: ledgeProps,
    });
    new Mesh3D({
      label: 'cafeLedgeCuppingBowl',
      geometry: tastingBowlGeo,
      material: bowlMat,
      position: { x: 1.54, y: 0.12, z: -1.78 },
      castShadow: true,
      receiveShadow: true,
      parent: ledgeProps,
    });
  }
}
