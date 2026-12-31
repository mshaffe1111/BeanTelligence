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
import type { TimeOfDayMood } from '../sceneTypes.ts';

/** Height of the top surface of the honed Roman travertine tasting plinth. */
export const COUNTER_TOP_Y = 0;

/** Top deck height of the 3D Barista Scale where brew vessels sit in `'brew'` mode. */
export const SCALE_DECK_Y = 0.095;

/** Single-source-of-truth world anchor for Front Door's Beanjamin 2.0 figurine actively pouring (`BT-177`). */
export const WELCOME_BEANJAMIN_ANCHOR = { x: 1.04, y: COUNTER_TOP_Y, z: 0.06 } as const;

/** Single-source-of-truth world anchor for Front Door's center crystal V60 pour-over & glass server (`BT-177`). */
export const WELCOME_V60_ANCHOR = { x: -0.18, y: COUNTER_TOP_Y, z: 0.16 } as const;

/** Single-source-of-truth world anchor for Front Door's 3D Specialty Coffee Bag (`S14`). */
export const WELCOME_BAG_ANCHOR = { x: -1.58, y: COUNTER_TOP_Y, z: -0.14 } as const;

/** Single-source-of-truth world anchor for Screen 1's steaming stoneware espresso tasting cup. */
export const WELCOME_CUP_ANCHOR = { x: -0.94, y: COUNTER_TOP_Y, z: 0.34 } as const;

/** Single-source-of-truth world anchor for Screen 1's proportional Meshy Gooseneck Kettle coaster (`BT-177`). */
export const WELCOME_KETTLE_ANCHOR = { x: 0.38, y: COUNTER_TOP_Y, z: 0.08 } as const;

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

/** Soft warm amber Gaussian radial glow texture for `#/` `evening_edison` pendant bulbs (`Sprint 15`). */
function createRadialGlowTexture(): Texture | null {
  if (typeof document === 'undefined') return null;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 2, half, half, half);
  grad.addColorStop(0, 'rgba(255, 224, 152, 0.85)');
  grad.addColorStop(0.32, 'rgba(255, 174, 68, 0.44)');
  grad.addColorStop(0.68, 'rgba(235, 126, 28, 0.12)');
  grad.addColorStop(1, 'rgba(220, 100, 16, 0)');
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
 * Generates our full-bleed sunlit architectural specialty-roastery café wall texture (`BT-163.2`):
 * rich hand-troweled warm roasted-espresso & smoked-charcoal mineral plaster spanning 100%
 * edge-to-edge (ZERO empty `#F6F3EC` margins!), bathed in diagonal `-32°` golden morning window
 * sunbeams, subtle horizontal architectural dado shadow line, and warm atmospheric framing.
 */
function createSunlitCafeWallTexture(): Texture | null {
  if (typeof document === 'undefined') return null;
  const W = 1024;
  const H = 640;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 1. Rich warm roasted-espresso architectural Venetian plaster base spanning 100% of canvas
  const baseGrad = ctx.createLinearGradient(0, 0, 0, H);
  baseGrad.addColorStop(0, '#2a221c');
  baseGrad.addColorStop(0.42, '#241d18');
  baseGrad.addColorStop(0.76, '#1e1814');
  baseGrad.addColorStop(1, '#16110e');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Warm central sunlit morning radiance blooming outward behind the recessed slate arch
  ctx.save();
  ctx.translate(W * 0.48, H * 0.48);
  ctx.scale(1.38, 0.92);
  const centralWarmth = ctx.createRadialGradient(0, 0, W * 0.04, 0, 0, W * 0.46);
  centralWarmth.addColorStop(0, 'rgba(92, 68, 46, 0.56)');
  centralWarmth.addColorStop(0.42, 'rgba(64, 48, 34, 0.34)');
  centralWarmth.addColorStop(0.78, 'rgba(38, 29, 22, 0.14)');
  centralWarmth.addColorStop(1, 'rgba(22, 17, 14, 0)');
  ctx.fillStyle = centralWarmth;
  ctx.fillRect(-W * 0.6, -H * 0.6, W * 1.2, H * 1.2);
  ctx.restore();

  // 3. Hand-troweled subtle warm mineral plaster patina (organic horizontal strokes)
  let seed = 41927;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 420; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const rw = 48 + rand() * 140;
    const rh = 10 + rand() * 28;
    const light = rand() > 0.48;
    ctx.fillStyle = light
      ? `rgba(116, 88, 62, ${(0.018 + rand() * 0.032).toFixed(3)})`
      : `rgba(14, 10, 8, ${(0.025 + rand() * 0.040).toFixed(3)})`;
    ctx.fillRect(x - rw * 0.5, y - rh * 0.5, rw, rh);
  }

  // 4. Diagonal `-32°` golden morning café window sunbeam shafts (`morningSunbeamGobo`)
  const shafts: ReadonlyArray<{ x: number; halfW: number; peakAlpha: number }> = [
    { x: -W * 0.34, halfW: W * 0.085, peakAlpha: 0.15 },
    { x: -W * 0.15, halfW: W * 0.095, peakAlpha: 0.24 },
    { x: W * 0.04, halfW: W * 0.105, peakAlpha: 0.20 },
    { x: W * 0.24, halfW: W * 0.080, peakAlpha: 0.14 },
    { x: W * 0.40, halfW: W * 0.070, peakAlpha: 0.09 },
  ];
  ctx.save();
  ctx.translate(W * 0.46, H * 0.42);
  ctx.rotate(-0.56);
  for (const shaft of shafts) {
    const beamGrad = ctx.createLinearGradient(shaft.x - shaft.halfW, 0, shaft.x + shaft.halfW, 0);
    beamGrad.addColorStop(0, 'rgba(255, 226, 174, 0)');
    beamGrad.addColorStop(0.24, `rgba(255, 224, 168, ${(shaft.peakAlpha * 0.80).toFixed(3)})`);
    beamGrad.addColorStop(0.5, `rgba(255, 236, 194, ${shaft.peakAlpha.toFixed(3)})`);
    beamGrad.addColorStop(0.76, `rgba(255, 224, 168, ${(shaft.peakAlpha * 0.80).toFixed(3)})`);
    beamGrad.addColorStop(1, 'rgba(255, 226, 174, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(shaft.x - shaft.halfW, -H * 0.9, shaft.halfW * 2, H * 1.8);
  }
  ctx.restore();

  // 5. Warm upper-left morning window skylight glow + subtle amber bar-level bounce
  ctx.save();
  ctx.translate(W * 0.26, H * 0.24);
  ctx.scale(1.25, 0.85);
  const sunKiss = ctx.createRadialGradient(0, 0, W * 0.02, 0, 0, W * 0.36);
  sunKiss.addColorStop(0, 'rgba(255, 224, 168, 0.26)');
  sunKiss.addColorStop(0.5, 'rgba(232, 186, 122, 0.10)');
  sunKiss.addColorStop(1, 'rgba(232, 186, 122, 0)');
  ctx.fillStyle = sunKiss;
  ctx.fillRect(-W * 0.45, -H * 0.45, W * 0.9, H * 0.9);
  ctx.restore();

  // 6. Soft cinema corner vignette keeping outer edges moody and focused on the sunlit bar center
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.52, W * 0.24, W * 0.5, H * 0.52, W * 0.68);
  vig.addColorStop(0, 'rgba(14, 10, 8, 0)');
  vig.addColorStop(0.72, 'rgba(14, 10, 8, 0.22)');
  vig.addColorStop(1, 'rgba(10, 7, 5, 0.54)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  return Texture.from(canvas);
}

/**
 * Generates a high-DPI 512×512 Canvas2D **BeanTelligence Craft Coffee Studio** roastery crest medallion
 * mounted proudly on the `#/` Home café arch (`BT-177`, hidden on `#/brew`).
 */
function createRoasteryCrestMedallionTexture(): Texture | null {
  if (typeof document === 'undefined') return null;
  const S = 512;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const c = S * 0.5;
  ctx.clearRect(0, 0, S, S);

  // Deep botanical forest-espresso medallion plate
  const plateGrad = ctx.createRadialGradient(c, c * 0.78, 24, c, c, c * 0.94);
  plateGrad.addColorStop(0, '#274335');
  plateGrad.addColorStop(0.66, '#182b22');
  plateGrad.addColorStop(1, '#101d17');
  ctx.beginPath();
  ctx.arc(c, c, c * 0.93, 0, Math.PI * 2);
  ctx.fillStyle = plateGrad;
  ctx.fill();

  // Outer antique-brass double filigree rings
  ctx.strokeStyle = '#dfb25b';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(c, c, c * 0.86, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(230, 188, 108, 0.52)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(c, c, c * 0.67, 0, Math.PI * 2);
  ctx.stroke();

  // Helper drawing circular arch typography cleanly
  const drawArcText = (
    text: string,
    radius: number,
    centerAngle: number,
    stepAngle: number,
    bottomArc: boolean,
    font: string,
    fill: string,
  ): void => {
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = fill;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const totalSpan = stepAngle * (text.length - 1);
    const startAngle = bottomArc
      ? centerAngle + totalSpan * 0.5
      : centerAngle - totalSpan * 0.5;
    for (let i = 0; i < text.length; i++) {
      const a = bottomArc ? startAngle - i * stepAngle : startAngle + i * stepAngle;
      ctx.save();
      ctx.translate(c + Math.cos(a) * radius, c + Math.sin(a) * radius);
      ctx.rotate(bottomArc ? a - Math.PI * 0.5 : a + Math.PI * 0.5);
      ctx.fillText(text[i], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  };

  drawArcText(
    'BEANTELLIGENCE',
    c * 0.765,
    -Math.PI * 0.5,
    0.155,
    false,
    '800 32px Georgia, "Times New Roman", serif',
    '#fff4db',
  );
  drawArcText(
    'CRAFT COFFEE STUDIO',
    c * 0.765,
    Math.PI * 0.5,
    0.115,
    true,
    '700 22px system-ui, sans-serif',
    '#e4bc72',
  );

  // Flank terracotta stars
  for (const sx of [c - c * 0.76, c + c * 0.76]) {
    ctx.fillStyle = '#d95b2e';
    ctx.beginPath();
    ctx.arc(sx, c, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Central sculpted gold pour-over V60 dripper + falling amber stream + roasted coffee bean
  // Rising steam wisps
  ctx.strokeStyle = 'rgba(255, 240, 206, 0.78)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const dx of [-22, 0, 22]) {
    ctx.beginPath();
    ctx.moveTo(c + dx, c - 64);
    ctx.quadraticCurveTo(c + dx - 8, c - 84, c + dx + 4, c - 102);
    ctx.stroke();
  }

  // V60 cone body
  ctx.fillStyle = '#e7b85f';
  ctx.beginPath();
  ctx.moveTo(c - 72, c - 46);
  ctx.lineTo(c + 72, c - 46);
  ctx.lineTo(c + 24, c + 36);
  ctx.lineTo(c - 24, c + 36);
  ctx.closePath();
  ctx.fill();

  // Spiral rib lines etched across the gold V60 cone
  ctx.strokeStyle = '#182b22';
  ctx.lineWidth = 5;
  for (const rx of [-36, -12, 12, 36]) {
    ctx.beginPath();
    ctx.moveTo(c + rx, c - 40);
    ctx.quadraticCurveTo(c + rx * 0.55, c - 2, c + rx * 0.35, c + 30);
    ctx.stroke();
  }

  // V60 base collar & carafe droplet
  ctx.fillStyle = '#d95b2e';
  ctx.fillRect(c - 44, c + 36, 88, 12);

  // Roasted coffee bean emblem beneath collar
  ctx.fillStyle = '#f6d692';
  ctx.beginPath();
  ctx.ellipse(c, c + 84, 30, 22, -0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#182b22';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(c - 22, c + 78);
  ctx.bezierCurveTo(c - 6, c + 70, c + 6, c + 96, c + 22, c + 88);
  ctx.stroke();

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

  private _cafeArchGroup: Container3D | null = null;
  private _cafeLedgeGroup: Container3D | null = null;
  private _cafeLedgePropsGroup: Container3D | null = null;
  private _eveningEdisonPendantGroup: Container3D | null = null;
  private _ledgeGlowMat: Material3D | null = null;
  private _backWallMat: FlatMaterial | null = null;
  private _welcomeCupGroup: Container3D | null = null;
  private _welcomeBagGroup: Container3D | null = null;
  private _welcomeKettleCoasterGroup: Container3D | null = null;
  private _welcomeV60Group: Container3D | null = null;
  private _welcomeV60GlassGroup: Container3D | null = null;
  private _welcomeMachineShadowMesh: Mesh3D | null = null;
  private _welcomeV60LiquidMesh: Mesh3D | null = null;
  private _welcomeV60BedMesh: Mesh3D | null = null;
  private _welcomeV60DrainMesh: Mesh3D | null = null;
  private _welcomeCupMat: Material3D | null = null;
  private _welcomeSaucerTrimMat: Material3D | null = null;
  private _welcomeBagBandMat: Material3D | null = null;
  private _cupLastAccentHex: string | null = null;
  private _cupCurR = ((SUNLIT_PALETTE.coralTangerine >> 16) & 0xff) / 255;
  private _cupCurG = ((SUNLIT_PALETTE.coralTangerine >> 8) & 0xff) / 255;
  private _cupCurB = (SUNLIT_PALETTE.coralTangerine & 0xff) / 255;
  private _cupTargetR = ((SUNLIT_PALETTE.coralTangerine >> 16) & 0xff) / 255;
  private _cupTargetG = ((SUNLIT_PALETTE.coralTangerine >> 8) & 0xff) / 255;
  private _cupTargetB = (SUNLIT_PALETTE.coralTangerine & 0xff) / 255;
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
    if (this._welcomeCupGroup) {
      this._welcomeCupGroup.eventMode = isWelcome ? 'static' : 'passive';
      this._welcomeCupGroup.cursor = isWelcome ? 'pointer' : 'auto';
    }
    if (this._welcomeBagGroup) {
      this._welcomeBagGroup.eventMode = isWelcome ? 'static' : 'passive';
      this._welcomeBagGroup.cursor = isWelcome ? 'pointer' : 'auto';
    }
    if (this._welcomeV60Group) {
      this._welcomeV60Group.eventMode = isWelcome ? 'static' : 'passive';
      this._welcomeV60Group.cursor = isWelcome ? 'pointer' : 'auto';
    }
    this._syncBrewPlatforms();
    // BT-176: Keep sunlit arched café window, oak back-ledge, canisters, plant, & coffee bag strictly
    // on `#/` Home (`bar-welcome`), while `#/brew` is a pure quiet dark-espresso Apple/Fellow macro instrument studio!
    if (this._cafeArchGroup) {
      this._cafeArchGroup.visible = isWelcome;
      if (isWelcome) {
        this._cafeArchGroup.scale.set(0.86, 0.80, 1);
      }
    }
    if (this._cafeLedgeGroup) {
      this._cafeLedgeGroup.visible = isWelcome;
    }
    if (this._cafeLedgePropsGroup) {
      this._cafeLedgePropsGroup.visible = isWelcome;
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

  /** Preserved API hook; the full-bleed walnut café bar spans edge-to-edge for both kettle & solo brewers (`BT-163.2`). */
  setBrewPlinthUsesKettle(_usesKettle: boolean): void {
    // Edge-to-edge walnut bar requires no plinth width swap.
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

  /** Hides peripheral back-ledge café accents during tight Pour/Scale macros (always hidden on `#/brew` per `BT-176`). */
  setHideBackdropProps(hide: boolean): void {
    if (this._cafeLedgePropsGroup) {
      this._cafeLedgePropsGroup.visible = !this._isBrewMode && !hide;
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

  /** Interactive Front Door Hasami stoneware cup group for `@pixi/3d` raycast picking (`S14`). */
  get welcomeCupInteractiveNode(): Container3D | null {
    return this._welcomeCupGroup;
  }

  /** Interactive Front Door 3D Specialty Coffee Bag group for `@pixi/3d` raycast picking (`S14`). */
  get welcomeBagInteractiveNode(): Container3D | null {
    return this._welcomeBagGroup;
  }

  /** Interactive Front Door 3D Crystal V60 Pour-Over station for `@pixi/3d` raycast picking (`BT-177`). */
  get welcomePourOverInteractiveNode(): Container3D | null {
    return this._welcomeV60Group;
  }

  /**
   * Configures `#/` Front Door bar staging to harmoniously display the user's actual active brewer (`Sprint 15`):
   * - `'default-v60'`: Full miniature crystal V60 + mini brass scale + kettle coaster.
   * - `'custom-pourover'`: Keeps mini brass scale + kettle coaster while hiding mini V60 glass so the real active dripper (`Chemex`, `Kalita`, `Switch`, `Origami`, `Ceado Hoop`, etc.) mounts cleanly atop the scale!
   * - `'custom-machine'`: Hides mini V60, mini scale & kettle coaster and shows a wide walnut contact shadow for flagship countertop machines (`Philips 5500`, `xBloom`, `Fellow Aiden`, `Flair 58`, `Espresso`, `Moka`, `Siphon`, etc.)!
   */
  setWelcomeBrewerStaging(mode: 'default-v60' | 'custom-pourover' | 'custom-machine'): void {
    if (this._welcomeV60Group) {
      this._welcomeV60Group.visible = mode !== 'custom-machine';
    }
    if (this._welcomeV60GlassGroup) {
      this._welcomeV60GlassGroup.visible = mode === 'default-v60';
    }
    if (this._welcomeKettleCoasterGroup) {
      this._welcomeKettleCoasterGroup.visible = mode !== 'custom-machine';
    }
    if (this._welcomeMachineShadowMesh) {
      this._welcomeMachineShadowMesh.visible = mode === 'custom-machine';
    }
  }

  /** Animates Beanjamin's live `#/` crystal V60 pour-over server coffee fill, drip stream, & bloom crust (`BT-177`). */
  updateWelcomePourOver(
    fill01: number,
    isPouring: boolean,
    timeSec: number,
    reducedMotion: boolean,
  ): void {
    const clampedFill = Math.max(0.18, Math.min(0.86, fill01));
    if (this._welcomeV60LiquidMesh) {
      this._welcomeV60LiquidMesh.scale.set(1, clampedFill, 1);
    }
    if (this._welcomeV60BedMesh) {
      const bloomPulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(timeSec * 2.6);
      const lift = isPouring ? 0.016 + bloomPulse * 0.012 : 0.006 + bloomPulse * 0.012;
      this._welcomeV60BedMesh.position.y = 0.55 + lift;
      const sx = 1.0 + (isPouring ? 0.04 : 0.025) * bloomPulse;
      this._welcomeV60BedMesh.scale.set(sx, 1, sx);
    }
    if (this._welcomeV60DrainMesh) {
      this._welcomeV60DrainMesh.visible = true;
      const wPulse = reducedMotion ? 1 : 0.88 + 0.22 * Math.sin(timeSec * 9.5);
      this._welcomeV60DrainMesh.scale.set(wPulse, 1, wPulse);
    }
  }

  /** Applies Time-of-Day atmospheric specialty café warmth to the `#/` back wall, cove glow & evening Edison pendant (`BT-177` / `Sprint 15`). */
  applyTimeOfDayMood(mood: TimeOfDayMood, isBrewMode: boolean): void {
    if (this._eveningEdisonPendantGroup) {
      this._eveningEdisonPendantGroup.visible = !isBrewMode && mood === 'evening_edison';
    }
    if (isBrewMode) {
      // Pure neutral dark-espresso high-contrast macro studio on `#/brew`
      if (this._backWallMat) this._backWallMat.baseColor = 0xd8d2cb;
      if (this._ledgeGlowMat?.emissive) this._ledgeGlowMat.emissive.strength = 0.9;
      return;
    }
    if (mood === 'morning_sunrise') {
      if (this._backWallMat) this._backWallMat.baseColor = 0xffe4b8;
      if (this._ledgeGlowMat) {
        this._ledgeGlowMat.baseColor = 0xffc668;
        if (this._ledgeGlowMat.emissive) {
          this._ledgeGlowMat.emissive.color = 0xffaa38;
          this._ledgeGlowMat.emissive.strength = 1.65;
        }
      }
    } else if (mood === 'evening_edison') {
      if (this._backWallMat) this._backWallMat.baseColor = 0x8f6b4e;
      if (this._ledgeGlowMat) {
        this._ledgeGlowMat.baseColor = 0xff9f30;
        if (this._ledgeGlowMat.emissive) {
          this._ledgeGlowMat.emissive.color = 0xff8218;
          this._ledgeGlowMat.emissive.strength = 2.35;
        }
      }
    } else {
      // midday_cafe
      if (this._backWallMat) this._backWallMat.baseColor = 0xffffff;
      if (this._ledgeGlowMat) {
        this._ledgeGlowMat.baseColor = 0xffcf88;
        if (this._ledgeGlowMat.emissive) {
          this._ledgeGlowMat.emissive.color = 0xffc470;
          this._ledgeGlowMat.emissive.strength = 1.05;
        }
      }
    }
  }

  /** Smoothly eases the Front Door Hasami stoneware cup glaze, saucer rim band, & 3D coffee bag band (`S13` / `S14`). */
  updateCupGlazeHarmony(dtSec: number, reducedMotion: boolean): void {
    if (!this._welcomeCupMat && !this._welcomeSaucerTrimMat && !this._welcomeBagBandMat) return;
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
    if (this._welcomeSaucerTrimMat) {
      this._welcomeSaucerTrimMat.baseColor = cupHex;
    }
    if (this._welcomeBagBandMat) {
      this._welcomeBagBandMat.baseColor = cupHex;
    }
  }

  /**
   * Keeps the full-bleed architectural specialty café wall & oak back-ledge physically anchored
   * in world space behind the edge-to-edge walnut bar (`BT-163.2`) for genuine 3D parallax.
   */
  orientBackdropToCamera(_camX: number, _camZ: number): void {
    // Full-bleed architectural café wall + flanking wings are physically anchored in world space (`BT-163.2`).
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
    this._cafeArchGroup = null;
    this._cafeLedgeGroup = null;
    this._cafeLedgePropsGroup = null;
    this._ledgeGlowMat = null;
    this._backWallMat = null;
    this._welcomeCupGroup = null;
    this._welcomeBagGroup = null;
    this._welcomeV60Group = null;
    this._welcomeV60LiquidMesh = null;
    this._welcomeV60BedMesh = null;
    this._welcomeV60DrainMesh = null;
    this._welcomeCupMat = null;
    this._welcomeSaucerTrimMat = null;
    this._welcomeBagBandMat = null;

    for (const g of this._disposableGeos) g.destroy(true);
    for (const m of this._disposableMats) m.destroy();
    for (const t of this._disposableTextures) t.destroy(true);
    this._disposableGeos.length = 0;
    this._disposableMats.length = 0;
    this._disposableTextures.length = 0;
  }

  /**
   * Builds a **Full-Width, Edge-to-Edge Grounded Oiled American Walnut Specialty Café Bar** (`BT-163.2`)
   * spanning `18.0` world units wide × `4.1` deep (`z = -2.05 .. +2.05`) with a brushed antique-brass
   * architectural inlay stripe along the front bullnose and a deep dark-espresso front cabinetry apron
   * descending to `y = -4.8` so NEVER, at ANY camera preset (`Bar` / `Pour` / `Scale`), viewport aspect,
   * or orbit angle, can the bar look like a floating wooden plank island!
   */
  private _buildTerrazzoCounter(_shadowTex: Texture | null): void {
    const walnutMaps = createNordicTerrazzoTextures();
    if (walnutMaps) {
      this._disposableTextures.push(walnutMaps.albedo, walnutMaps.normal);
    }

    const walnutTopMat = new Material3D({
      baseColor: walnutMaps ? 0xffffff : 0x52311b,
      baseColorTexture: walnutMaps?.albedo,
      normalTexture: walnutMaps?.normal,
      normalScale: 0.34,
      uvTransform: new Matrix().scale(6.4, 2.1),
      roughness: 0.56,
      metallic: 0,
      ior: 1.40,
      specular: { factor: 0.32, color: 0xffebd6 },
    });
    const walnutEdgeMat = new Material3D({
      baseColor: 0x3b2213,
      roughness: 0.62,
      metallic: 0,
      ior: 1.38,
      specular: { factor: 0.24, color: 0xffe4c8 },
    });
    const barApronMat = new Material3D({
      baseColor: 0x1a130f,
      roughness: 0.80,
      metallic: 0.04,
      specular: { factor: 0.14, color: 0xe6d2bc },
    });
    const brassMat = new Material3D({
      baseColor: SUNLIT_PALETTE.brushedBrass,
      metallic: 0.90,
      roughness: 0.25,
      anisotropy: { strength: 0.56, rotation: 0 },
    });
    this._disposableMats.push(walnutTopMat, walnutEdgeMat, barApronMat, brassMat);

    const barGroup = new Container3D({
      label: 'walnutBarCountertopGroup',
      position: { x: 0.08, y: COUNTER_TOP_Y, z: 0 },
      parent: this.root,
    });

    // 1. Wide planar-UV hand-rubbed Oiled American Walnut top deck (`y = 0.000`, `width = 18.0`, `z = -2.05 .. +2.05`)
    const topSlabGeo = new PlaneGeometry({ width: 18.0, height: 4.10 });
    // 2. Solid beveled walnut countertop fascia slab (`y = -0.14 .. -0.002`)
    const counterBodyGeo = new CubeGeometry({ width: 18.0, height: 0.14, depth: 4.10 });
    // 3. Brushed antique-brass architectural reveal inlay along the front countertop bullnose
    const brassInlayGeo = new CubeGeometry({ width: 18.0, height: 0.022, depth: 0.028 });
    // 4. Deep dark roasted-espresso architectural café bar front cabinetry apron (`y = -0.14 .. -4.94`)
    const frontApronGeo = new CubeGeometry({ width: 18.0, height: 4.80, depth: 3.92 });
    // 5. Recessed shadow reveal directly beneath the walnut lip (`y = -0.14 .. -0.22`)
    const shadowRevealGeo = new CubeGeometry({ width: 18.0, height: 0.08, depth: 3.98 });

    this._disposableGeos.push(
      topSlabGeo,
      counterBodyGeo,
      brassInlayGeo,
      frontApronGeo,
      shadowRevealGeo,
    );

    new Mesh3D({
      label: 'walnutBarTopSurface',
      geometry: topSlabGeo,
      material: walnutTopMat,
      rotation: { x: -Math.PI / 2, y: 0, z: 0 },
      position: { x: 0, y: 0.0, z: 0.0 },
      castShadow: false,
      receiveShadow: true,
      parent: barGroup,
    });
    new Mesh3D({
      label: 'walnutBarCounterSlab',
      geometry: counterBodyGeo,
      material: walnutEdgeMat,
      position: { x: 0, y: -0.072, z: 0.0 },
      castShadow: true,
      receiveShadow: true,
      parent: barGroup,
    });
    new Mesh3D({
      label: 'walnutBarBrassTrim',
      geometry: brassInlayGeo,
      material: brassMat,
      position: { x: 0, y: -0.068, z: 2.056 },
      castShadow: false,
      receiveShadow: true,
      parent: barGroup,
    });
    new Mesh3D({
      label: 'walnutBarShadowReveal',
      geometry: shadowRevealGeo,
      material: barApronMat,
      position: { x: 0, y: -0.18, z: -0.02 },
      castShadow: false,
      receiveShadow: true,
      parent: barGroup,
    });
    new Mesh3D({
      label: 'walnutBarFrontApron',
      geometry: frontApronGeo,
      material: barApronMat,
      position: { x: 0, y: -2.54, z: -0.04 },
      castShadow: false,
      receiveShadow: true,
      parent: barGroup,
    });
  }

  /**
   * Sleek, joyful Front Door (`bar-welcome`) 3-piece sculptural coffee craft props:
   * 1. Center-left: Glossy Coffee-Cherry Coral-Tangerine (`#D94B22`) cup & saucer + steam
   * 2. Center-right: Brushed-brass & matte-slate coaster docking Meshy Gooseneck Kettle
   * 3. Back-right: Porcelain & Botanical Sea-Jade (`#0B7268`) bud vase w/ 3-leaf coffee sprig
   * 4. Foreground: 3 sculpted dark roasted Arabica beans
   */
  private _buildWelcomeBarProps(shadowTex: Texture | null): void {
    // Authentic Specialty Coffee Roastery matte stoneware, obsidian hardware, amber glass, & brushed brass (`BT-177`, ZERO catering pink/houseplants!)
    const stonewareCupGlaze = new Material3D({
      baseColor: 0x3b261c, // Rich kiln-fired roasted-espresso stoneware mug (zero pastel catering pink!)
      roughness: 0.78,
      metallic: 0,
      ior: 1.36,
      specular: { factor: 0.18, color: 0xe8c4a6 },
    });
    const saucerTrimGlaze = new Material3D({
      baseColor: SUNLIT_PALETTE.coralTangerine,
      roughness: 0.80,
      metallic: 0,
      ior: 1.35,
      specular: { factor: 0.16, color: 0xf4c8b2 },
    });
    this._welcomeCupMat = stonewareCupGlaze;
    this._welcomeSaucerTrimMat = saucerTrimGlaze;
    const saucerStonewareMat = new Material3D({
      baseColor: 0x26211e, // Matte smoked-basalt saucer matching dark roastery aesthetic
      roughness: 0.82,
      metallic: 0,
      ior: 1.36,
      specular: { factor: 0.16, color: 0xffe8d2 },
    });
    const jadeGlaze = new Material3D({
      baseColor: SUNLIT_PALETTE.verdigris,
      roughness: 0.76,
      metallic: 0,
      ior: 1.38,
      specular: { factor: 0.22, color: 0xdff2ec },
    });
    // Dark glossy brewed espresso + gleaming golden-caramel crema ring inside the tasting cup!
    const darkCoffeeMat = new Material3D({
      baseColor: 0x220c04,
      roughness: 0.12,
      clearcoat: { factor: 0.82, roughness: 0.08 },
    });
    const goldenCremaRingMat = new Material3D({
      baseColor: 0xc97d34,
      roughness: 0.28,
      metallic: 0.02,
      emissive: { color: 0xb86a22, strength: 0.26 },
    });
    const beanMat = new Material3D({
      baseColor: 0x351c0e, // Rich oily dark-roasted Arabica bean
      roughness: 0.62,
      metallic: 0.02,
      specular: { factor: 0.30, color: 0xd69a62 },
    });
    const coasterSlateMat = new Material3D({
      baseColor: 0x221f1d, // Honed matte dark obsidian hardware
      roughness: 0.68,
      metallic: 0.12,
      ior: 1.38,
      specular: { factor: 0.24, color: 0xfff2e4 },
    });
    const brassMat = new Material3D({
      baseColor: SUNLIT_PALETTE.brushedBrass,
      metallic: 0.92,
      roughness: 0.24,
    });
    const scaleGlowLedMat = new Material3D({
      baseColor: 0x7ef5be,
      roughness: 0.20,
      emissive: { color: 0x52e8a4, strength: 1.65 },
    });
    this._disposableMats.push(
      stonewareCupGlaze,
      saucerTrimGlaze,
      saucerStonewareMat,
      jadeGlaze,
      darkCoffeeMat,
      goldenCremaRingMat,
      beanMat,
      coasterSlateMat,
      brassMat,
      scaleGlowLedMat,
    );

    // 1. Warm Matte Kiln-Stoneware Barista Tasting Cup filled w/ Dark Espresso & Golden Crema Ring (`BT-177`)
    const cupGroup = new Container3D({
      label: 'welcomeCoralCup',
      position: {
        x: WELCOME_CUP_ANCHOR.x,
        y: WELCOME_CUP_ANCHOR.y,
        z: WELCOME_CUP_ANCHOR.z,
      },
      eventMode: 'static',
      cursor: 'pointer',
      parent: this.welcomePropsGroup,
    });
    this._welcomeCupGroup = cupGroup;

    if (shadowTex) {
      const cupShadowGeo = new PlaneGeometry({ width: 0.86, height: 0.86 });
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
        { r: 0.22, y: 0.004 },
        { r: 0.34, y: 0.028 },
        { r: 0.35, y: 0.044 },
        { r: 0.22, y: 0.026 },
        { r: 0, y: 0.026 },
      ],
      radialSegments: 48,
    });
    // Heavy-walled straight-sided Fellow/Origami-style sensory coffee tasting tumbler cup
    const cupGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.026 },
        { r: 0.175, y: 0.026 },
        { r: 0.225, y: 0.11 },
        { r: 0.245, y: 0.32 },
        { r: 0.252, y: 0.41 },
      ],
      radialSegments: 48,
      wallThickness: 0.032,
      floorThickness: 0.042,
    });
    const cupHandleGeo = createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: -0.24, y: 0.34, z: 0 },
          { x: -0.38, y: 0.32, z: 0 },
          { x: -0.39, y: 0.20, z: 0 },
          { x: -0.31, y: 0.11, z: 0 },
          { x: -0.20, y: 0.10, z: 0 },
        ],
        6,
      ),
      radius: 0.025,
      ovalScale: 0.62,
      radialSegments: 12,
    });
    const coffeeTopGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.372 },
        { r: 0.214, y: 0.372 },
        { r: 0.214, y: 0.352 },
        { r: 0, y: 0.352 },
      ],
      radialSegments: 36,
    });
    const cremaRingGeo = new TorusGeometry({
      radius: 0.175,
      tube: 0.032,
      radialSegments: 10,
      tubularSegments: 36,
    });
    const cupBrassLipGeo = new TorusGeometry({
      radius: 0.248,
      tube: 0.007,
      radialSegments: 8,
      tubularSegments: 44,
    });
    const saucerTrimGeo = new TorusGeometry({
      radius: 0.346,
      tube: 0.0085,
      radialSegments: 10,
      tubularSegments: 48,
    });
    this._disposableGeos.push(
      saucerGeo,
      saucerTrimGeo,
      cupGeo,
      cupHandleGeo,
      coffeeTopGeo,
      cremaRingGeo,
      cupBrassLipGeo,
    );

    new Mesh3D({ label: 'welcomeSaucer', geometry: saucerGeo, material: saucerStonewareMat, castShadow: true, receiveShadow: true, parent: cupGroup });
    new Mesh3D({
      label: 'welcomeSaucerAccentRim',
      geometry: saucerTrimGeo,
      material: saucerTrimGlaze,
      position: { x: 0, y: 0.044, z: 0 },
      castShadow: false,
      receiveShadow: true,
      parent: cupGroup,
    });
    new Mesh3D({ label: 'welcomeCup', geometry: cupGeo, material: stonewareCupGlaze, castShadow: true, receiveShadow: true, parent: cupGroup });
    new Mesh3D({ label: 'welcomeCupHandle', geometry: cupHandleGeo, material: stonewareCupGlaze, castShadow: true, parent: cupGroup });
    new Mesh3D({
      label: 'welcomeCupBrassRim',
      geometry: cupBrassLipGeo,
      material: brassMat,
      position: { x: 0, y: 0.41, z: 0 },
      parent: cupGroup,
    });
    new Mesh3D({ label: 'welcomeCoffeeDarkBody', geometry: coffeeTopGeo, material: darkCoffeeMat, parent: cupGroup });
    new Mesh3D({
      label: 'welcomeCoffeeGoldenCremaRing',
      geometry: cremaRingGeo,
      material: goldenCremaRingMat,
      position: { x: 0, y: 0.372, z: 0 },
      scale: { x: 1, y: 0.28, z: 1 },
      parent: cupGroup,
    });

    // 2. Center-Right Sculpted Brushed-Brass & Slate Coaster Docking Beanjamin's Proportional Gooseneck Kettle (`BT-177`)
    const kettleDock = new Container3D({
      label: 'welcomeKettleCoaster',
      position: {
        x: WELCOME_KETTLE_ANCHOR.x,
        y: WELCOME_KETTLE_ANCHOR.y,
        z: WELCOME_KETTLE_ANCHOR.z,
      },
      scale: { x: 0.48, y: 0.48, z: 0.48 },
      parent: this.welcomePropsGroup,
    });
    this._welcomeKettleCoasterGroup = kettleDock;

    if (shadowTex) {
      const mShadowGeo = new PlaneGeometry({ width: 1.08, height: 0.92 });
      const mShadowMat = new FlatMaterial({
        baseColorTexture: shadowTex,
        alphaMode: 'blend',
        alpha: 0.90,
        fog: false,
      });
      this._disposableGeos.push(mShadowGeo);
      this._disposableMats.push(mShadowMat);
      this._welcomeMachineShadowMesh = new Mesh3D({
        label: 'welcomeActiveMachineContactShadow',
        geometry: mShadowGeo,
        material: mShadowMat,
        rotation: { x: -Math.PI / 2, y: 0, z: 0 },
        position: { x: 0.02, y: 0.003, z: 0.08 },
        visible: false,
        parent: this.welcomePropsGroup,
      });
    }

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

    // 2b. DEAD-CENTER HERO: Sparkling Crystal Borosilicate V60 Pour-Over & Glass Server for Beanjamin's Live Pour (`BT-177`)!
    const v60Group = new Container3D({
      label: 'welcomeBeanjaminPourOverV60',
      position: {
        x: WELCOME_V60_ANCHOR.x,
        y: WELCOME_V60_ANCHOR.y,
        z: WELCOME_V60_ANCHOR.z,
      },
      scale: { x: 0.92, y: 0.92, z: 0.92 },
      eventMode: 'static',
      cursor: 'pointer',
      parent: this.welcomePropsGroup,
    });
    this._welcomeV60Group = v60Group;

    const welcomeGlassMat = new Material3D({
      baseColor: 0xecf7fa,
      roughness: 0.04,
      metallic: 0.04,
      ior: 1.50,
      alphaMode: 'blend',
      alpha: 0.17,
      specular: { factor: 0.94, color: 0xffffff },
      clearcoat: { factor: 0.92, roughness: 0.03 },
    });
    const welcomeCoffeeLiquidMat = new Material3D({
      baseColor: 0x260901,
      roughness: 0.08,
      metallic: 0.04,
      alphaMode: 'blend',
      alpha: 0.96,
      clearcoat: { factor: 0.88, roughness: 0.06 },
      emissive: { color: 0x6e2306, strength: 0.46 },
    });
    const welcomePaperMat = new Material3D({
      baseColor: SUNLIT_PALETTE.paperFilter,
      roughness: 0.92,
      metallic: 0,
      specular: { factor: 0.08 },
    });
    const welcomeBedMat = new Material3D({
      baseColor: 0x4b2611,
      roughness: 0.72,
      metallic: 0,
      emissive: { color: 0x703915, strength: 0.16 },
    });
    const welcomeDrainMat = new Material3D({
      baseColor: 0x6b2c0c,
      roughness: 0.08,
      alphaMode: 'blend',
      alpha: 0.86,
      emissive: { color: 0xb8521a, strength: 0.45 },
    });
    this._disposableMats.push(
      welcomeGlassMat,
      welcomeCoffeeLiquidMat,
      welcomePaperMat,
      welcomeBedMat,
      welcomeDrainMat,
    );

    if (shadowTex) {
      const v60ShadowGeo = new PlaneGeometry({ width: 0.78, height: 0.78 });
      const v60ShadowMat = new FlatMaterial({
        baseColorTexture: shadowTex,
        alphaMode: 'blend',
        alpha: 0.86,
        fog: false,
      });
      this._disposableGeos.push(v60ShadowGeo);
      this._disposableMats.push(v60ShadowMat);
      new Mesh3D({
        label: 'welcomeV60ContactShadow',
        geometry: v60ShadowGeo,
        material: v60ShadowMat,
        rotation: { x: -Math.PI / 2, y: 0, z: 0 },
        position: { x: 0, y: 0.003, z: 0 },
        parent: v60Group,
      });
    }

    // Miniature Brushed-Brass & Obsidian Digital Barista Scale under the `#/` V60 Pour-Over (`BT-177`)!
    const wScaleDeckGeo = new CubeGeometry({ width: 0.64, height: 0.048, depth: 0.68 });
    const wScaleBrassStripGeo = new CubeGeometry({ width: 0.648, height: 0.012, depth: 0.016 });
    const wScaleLedBarGeo = new CubeGeometry({ width: 0.22, height: 0.012, depth: 0.010 });
    this._disposableGeos.push(wScaleDeckGeo, wScaleBrassStripGeo, wScaleLedBarGeo);
    new Mesh3D({
      label: 'welcomeV60MiniScaleBody',
      geometry: wScaleDeckGeo,
      material: coasterSlateMat,
      position: { x: 0, y: 0.024, z: 0.02 },
      castShadow: true,
      receiveShadow: true,
      parent: v60Group,
    });
    new Mesh3D({
      label: 'welcomeV60MiniScaleBrassTrim',
      geometry: wScaleBrassStripGeo,
      material: brassMat,
      position: { x: 0, y: 0.044, z: 0.362 },
      parent: v60Group,
    });
    new Mesh3D({
      label: 'welcomeV60MiniScaleLedReadout',
      geometry: wScaleLedBarGeo,
      material: scaleGlowLedMat,
      position: { x: 0, y: 0.026, z: 0.364 },
      parent: v60Group,
    });

    // Crystal range server seated cleanly on the mini barista scale deck (`y = 0.048..0.36`)
    const wServerGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.048 },
        { r: 0.21, y: 0.048 },
        { r: 0.245, y: 0.12 },
        { r: 0.225, y: 0.255 },
        { r: 0.175, y: 0.34 },
        { r: 0.185, y: 0.36 },
      ],
      radialSegments: 44,
      wallThickness: 0.018,
      floorThickness: 0.02,
    });
    const wServerHandleGeo = createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: -0.18, y: 0.32, z: 0 },
          { x: -0.31, y: 0.30, z: 0 },
          { x: -0.32, y: 0.19, z: 0 },
          { x: -0.23, y: 0.12, z: 0 },
        ],
        6,
      ),
      radius: 0.017,
      radialSegments: 10,
    });
    const wLiquidGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.068 },
        { r: 0.195, y: 0.068 },
        { r: 0.22, y: 0.14 },
        { r: 0.20, y: 0.26 },
        { r: 0, y: 0.26 },
      ],
      radialSegments: 36,
    });
    // Sea-Jade V60 base collar + brushed-brass join ring (`y = 0.358..0.402`)
    const wCollarGeo = createLatheGeometry({
      points: [
        { r: 0.13, y: 0.358 },
        { r: 0.225, y: 0.358 },
        { r: 0.225, y: 0.39 },
        { r: 0.14, y: 0.406 },
      ],
      radialSegments: 44,
    });
    const wBrassJoinGeo = new TorusGeometry({
      radius: 0.224,
      tube: 0.008,
      radialSegments: 10,
      tubularSegments: 40,
    });
    // Ribbed crystal borosilicate V60 cone (`y = 0.39..0.685`)
    const wConeGeo = createLatheGeometry({
      points: [
        { r: 0.095, y: 0.39 },
        { r: 0.185, y: 0.535 },
        { r: 0.268, y: 0.67 },
        { r: 0.278, y: 0.686 },
      ],
      radialSegments: 52,
      wallThickness: 0.018,
      modulateRadius: (theta, _v, y, baseR, isInner) => {
        if (y < 0.425 || y > 0.665) return baseR;
        const rib = Math.pow(0.5 + 0.5 * Math.sin(theta * 12 + y * 10.5), 2);
        return isInner ? Math.max(0.06, baseR - rib * 0.011) : baseR + rib * 0.005;
      },
    });
    const wFilterGeo = createLatheGeometry({
      points: [
        { r: 0.075, y: 0.41 },
        { r: 0.17, y: 0.545 },
        { r: 0.252, y: 0.696 },
      ],
      radialSegments: 40,
      wallThickness: 0.008,
    });
    const wBedGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.022 },
        { r: 0.10, y: 0.018 },
        { r: 0.165, y: 0.0 },
        { r: 0, y: -0.02 },
      ],
      radialSegments: 28,
    });
    const wDrainGeo = createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: 0.385, z: 0 },
        { x: 0, y: 0.12, z: 0 },
      ],
      radius: 0.010,
      radialSegments: 8,
    });
    const wRimAccentGeo = new TorusGeometry({
      radius: 0.274,
      tube: 0.008,
      radialSegments: 8,
      tubularSegments: 44,
    });
    this._disposableGeos.push(
      wServerGeo,
      wServerHandleGeo,
      wLiquidGeo,
      wCollarGeo,
      wBrassJoinGeo,
      wConeGeo,
      wFilterGeo,
      wBedGeo,
      wDrainGeo,
      wRimAccentGeo,
    );

    const v60GlassGroup = new Container3D({
      label: 'welcomeBeanjaminV60GlassAssembly',
      parent: v60Group,
    });
    this._welcomeV60GlassGroup = v60GlassGroup;

    const wLiquidMesh = new Mesh3D({
      label: 'welcomeV60ServerLiquid',
      geometry: wLiquidGeo,
      material: welcomeCoffeeLiquidMat,
      scale: { x: 1, y: 0.62, z: 1 },
      parent: v60GlassGroup,
    });
    wLiquidMesh.renderOrder = 4;
    this._welcomeV60LiquidMesh = wLiquidMesh;

    const wDrainMesh = new Mesh3D({
      label: 'welcomeV60DrainStream',
      geometry: wDrainGeo,
      material: welcomeDrainMat,
      parent: v60GlassGroup,
    });
    wDrainMesh.renderOrder = 4;
    this._welcomeV60DrainMesh = wDrainMesh;

    const wServerMesh = new Mesh3D({
      label: 'welcomeV60GlassServer',
      geometry: wServerGeo,
      material: welcomeGlassMat,
      castShadow: false,
      receiveShadow: false,
      parent: v60GlassGroup,
    });
    wServerMesh.renderOrder = 6;

    new Mesh3D({
      label: 'welcomeV60ServerHandle',
      geometry: wServerHandleGeo,
      material: welcomeGlassMat,
      parent: v60GlassGroup,
    }).renderOrder = 6;

    new Mesh3D({
      label: 'welcomeV60JadeCollar',
      geometry: wCollarGeo,
      material: jadeGlaze,
      castShadow: true,
      receiveShadow: true,
      parent: v60GlassGroup,
    });
    new Mesh3D({
      label: 'welcomeV60BrassJoin',
      geometry: wBrassJoinGeo,
      material: brassMat,
      position: { x: 0, y: 0.375, z: 0 },
      parent: v60GlassGroup,
    });
    new Mesh3D({
      label: 'welcomeV60PaperFilter',
      geometry: wFilterGeo,
      material: welcomePaperMat,
      parent: v60GlassGroup,
    });
    const wBedMesh = new Mesh3D({
      label: 'welcomeV60CoffeeBed',
      geometry: wBedGeo,
      material: welcomeBedMat,
      position: { x: 0, y: 0.56, z: 0 },
      parent: v60GlassGroup,
    });
    this._welcomeV60BedMesh = wBedMesh;

    const wConeMesh = new Mesh3D({
      label: 'welcomeV60GlassCone',
      geometry: wConeGeo,
      material: welcomeGlassMat,
      castShadow: false,
      receiveShadow: false,
      parent: v60GlassGroup,
    });
    wConeMesh.renderOrder = 6;
    new Mesh3D({
      label: 'welcomeV60BrassRim',
      geometry: wRimAccentGeo,
      material: brassMat,
      position: { x: 0, y: 0.686, z: 0 },
      parent: v60GlassGroup,
    });

    // 5. Left-Rear Sculpted Matte-Cardstock 3D Specialty Roastery Coffee Bag (`S14`, dynamic flavor band!)
    const bagGroup = new Container3D({
      label: 'welcomeSpecialtyCoffeeBag',
      position: {
        x: WELCOME_BAG_ANCHOR.x,
        y: WELCOME_BAG_ANCHOR.y,
        z: WELCOME_BAG_ANCHOR.z,
      },
      rotation: { x: 0, y: 0.32, z: 0 },
      eventMode: 'static',
      cursor: 'pointer',
      parent: this.welcomePropsGroup,
    });
    this._welcomeBagGroup = bagGroup;

    const bagPaperMat = new Material3D({
      baseColor: 0xf4ede1,
      roughness: 0.90,
      metallic: 0,
      ior: 1.32,
      specular: { factor: 0.08, color: 0xfff6e8 },
    });
    const bagBandMat = new Material3D({
      baseColor: SUNLIT_PALETTE.coralTangerine,
      roughness: 0.86,
      metallic: 0,
      ior: 1.34,
      specular: { factor: 0.12, color: 0xfff0dc },
    });
    const bagCrestMat = new Material3D({
      baseColor: SUNLIT_PALETTE.brushedBrass,
      metallic: 0.84,
      roughness: 0.32,
    });
    this._welcomeBagBandMat = bagBandMat;
    this._disposableMats.push(bagPaperMat, bagBandMat, bagCrestMat);

    if (shadowTex) {
      const bagShadowGeo = new PlaneGeometry({ width: 0.72, height: 0.56 });
      const bagShadowMat = new FlatMaterial({
        baseColorTexture: shadowTex,
        alphaMode: 'blend',
        alpha: 0.82,
        fog: false,
      });
      this._disposableGeos.push(bagShadowGeo);
      this._disposableMats.push(bagShadowMat);
      new Mesh3D({
        label: 'coffeeBagContactShadow',
        geometry: bagShadowGeo,
        material: bagShadowMat,
        rotation: { x: -Math.PI / 2, y: 0, z: 0 },
        position: { x: 0, y: 0.003, z: 0 },
        parent: bagGroup,
      });
    }

    // Tapered gusseted specialty coffee pouch (`width ~0.42, depth ~0.24, height 0.68`)
    const squircleBag = (theta: number, baseR: number): number => {
      const c = Math.abs(Math.cos(theta));
      const s = Math.abs(Math.sin(theta));
      const n = 5.5;
      return baseR / Math.max(0.5, Math.pow(Math.pow(c, n) + Math.pow(s, n), 1 / n));
    };
    const bagBodyGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.004 },
        { r: 0.195, y: 0.004 },
        { r: 0.215, y: 0.08 },
        { r: 0.210, y: 0.42 },
        { r: 0.188, y: 0.62 },
        { r: 0.165, y: 0.67 },
        { r: 0, y: 0.67 },
      ],
      radialSegments: 44,
      modulateRadius: (theta, _v, _y, baseR) => squircleBag(theta, baseR),
    });
    const bagBandGeo = createLatheGeometry({
      points: [
        { r: 0.214, y: 0.16 },
        { r: 0.214, y: 0.42 },
        { r: 0.205, y: 0.44 },
      ],
      radialSegments: 44,
      modulateRadius: (theta, _v, _y, baseR) => squircleBag(theta, baseR),
    });
    const bagTopFoldGeo = new CubeGeometry({ width: 0.37, height: 0.085, depth: 0.085 });
    const bagTinTieGeo = createTubeAlongCurveGeometry({
      path: [
        { x: -0.175, y: 0.675, z: 0.048 },
        { x: 0.175, y: 0.675, z: 0.048 },
      ],
      radius: 0.011,
      radialSegments: 8,
    });
    const bagValveGeo = new TorusGeometry({
      radius: 0.022,
      tube: 0.006,
      radialSegments: 8,
      tubularSegments: 20,
    });
    const bagCrestGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.052, y: 0 },
        { r: 0.052, y: 0.012 },
        { r: 0, y: 0.012 },
      ],
      radialSegments: 24,
    });
    this._disposableGeos.push(
      bagBodyGeo,
      bagBandGeo,
      bagTopFoldGeo,
      bagTinTieGeo,
      bagValveGeo,
      bagCrestGeo,
    );

    new Mesh3D({
      label: 'welcomeCoffeeBagBody',
      geometry: bagBodyGeo,
      material: bagPaperMat,
      scale: { x: 1.0, y: 1.0, z: 0.58 },
      castShadow: true,
      receiveShadow: true,
      parent: bagGroup,
    });
    new Mesh3D({
      label: 'welcomeCoffeeBagFlavorBand',
      geometry: bagBandGeo,
      material: bagBandMat,
      scale: { x: 1.012, y: 1.0, z: 0.592 },
      castShadow: false,
      receiveShadow: true,
      parent: bagGroup,
    });
    new Mesh3D({
      label: 'welcomeCoffeeBagCrimpFold',
      geometry: bagTopFoldGeo,
      material: bagPaperMat,
      position: { x: 0, y: 0.685, z: 0 },
      castShadow: true,
      receiveShadow: true,
      parent: bagGroup,
    });
    new Mesh3D({
      label: 'welcomeCoffeeBagTinTie',
      geometry: bagTinTieGeo,
      material: bagCrestMat,
      parent: bagGroup,
    });
    new Mesh3D({
      label: 'welcomeCoffeeBagDegassingValve',
      geometry: bagValveGeo,
      material: coasterSlateMat,
      position: { x: 0, y: 0.535, z: 0.118 },
      rotation: { x: Math.PI / 2, y: 0, z: 0 },
      parent: bagGroup,
    });
    new Mesh3D({
      label: 'welcomeCoffeeBagFoilSeal',
      geometry: bagCrestGeo,
      material: bagCrestMat,
      position: { x: 0, y: 0.30, z: 0.128 },
      rotation: { x: Math.PI / 2, y: 0, z: 0 },
      parent: bagGroup,
    });

    // 4. Tactile Cluster of 9 Sculpted Dark-Roasted Whole Arabica Coffee Beans w/ Real Center-Cut Clefts (`BT-177`)!
    const beanGeo = createLatheGeometry({
      points: [
        { r: 0, y: -0.056 },
        { r: 0.040, y: -0.030 },
        { r: 0.046, y: 0 },
        { r: 0.040, y: 0.030 },
        { r: 0, y: 0.056 },
      ],
      radialSegments: 16,
      modulateRadius: (theta, _v, _y, baseR) => {
        const oval = baseR * (1 - 0.25 * Math.cos(theta * 2));
        const cleft = Math.pow(Math.max(0, Math.sin(theta)), 10) * 0.015;
        return Math.max(0.006, oval - cleft);
      },
    });
    this._disposableGeos.push(beanGeo);

    const beanSpots = [
      { x: -1.16, z: 0.56, ry: 0.52 },
      { x: -1.30, z: 0.46, ry: 1.85 },
      { x: -1.42, z: 0.58, ry: -0.64 },
      { x: -0.52, z: 0.60, ry: 0.92 },
      { x: -0.38, z: 0.68, ry: 2.15 },
      { x: -0.22, z: 0.62, ry: -0.78 },
      { x: 0.24, z: 0.64, ry: 1.32 },
      { x: 0.40, z: 0.58, ry: -1.15 },
      { x: 0.52, z: 0.66, ry: 0.36 },
    ];
    for (let i = 0; i < beanSpots.length; i++) {
      const b = beanSpots[i];
      new Mesh3D({
        label: `counterBean_${i}`,
        geometry: beanGeo,
        material: beanMat,
        position: { x: b.x, y: COUNTER_TOP_Y + 0.028, z: b.z },
        rotation: { x: Math.PI / 2, y: b.ry, z: 0.18 },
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
   * Builds our **Full-Bleed Atmospheric Sunlit Specialty Café Bar Backdrop** (`BT-163.2`):
   * - Edge-to-edge hand-troweled warm roasted-espresso Venetian plaster back wall (`cafeFullBleedWall`,
   *   `26 x 15` units at `z = -2.42`) + flanking warm architectural return walls (`±9.8`) bathed in
   *   diagonal `-32°` golden morning window sunbeams (ZERO empty `#F6F3EC` margins!)
   * - Full-width solid-oak espresso back-ledge (`espressoBackLedge`, `width = 18.0`) with continuous
   *   warm amber cove lighting running seamlessly across the rear of the walnut bar
   * - Grand recessed honed dark forest-charcoal slate contrast arch (`slateContrastArch`) framed by
   *   warm sculpted espresso-mineral molding and a gleaming brushed antique-brass architectural inlay
   * - Zero vertical wood slats / dowels / bamboo (`BT-080` compliant)
   */
  private _buildMediterraneanCafeBackdrop(): void {
    // 1. Full-Bleed Architectural Sunlit Specialty Café Back Wall & Flanking Return Wings (ZERO beige air!)
    const wallGroup = new Container3D({
      label: 'studioCycloramaBackdrop',
      position: { x: 0.08, y: 0, z: 0 },
      parent: this.root,
    });

    const wallTex = createSunlitCafeWallTexture();
    const wingWallMat = new Material3D({
      baseColor: 0x1e1814,
      roughness: 0.92,
      metallic: 0,
      specular: { factor: 0.06, color: 0xffdfba },
    });
    this._disposableMats.push(wingWallMat);

    if (wallTex) {
      this._disposableTextures.push(wallTex);
      const backWallGeo = new PlaneGeometry({ width: 26.0, height: 15.0, flipV: true });
      const backWallMat = new FlatMaterial({
        baseColorTexture: wallTex,
        fog: false,
      });
      this._backWallMat = backWallMat;
      this._disposableGeos.push(backWallGeo);
      this._disposableMats.push(backWallMat);
      const backWallMesh = new Mesh3D({
        label: 'cafeFullBleedWall',
        geometry: backWallGeo,
        material: backWallMat,
        position: { x: 0, y: 2.9, z: -2.42 },
        castShadow: false,
        receiveShadow: false,
        parent: wallGroup,
      });
      backWallMesh.renderOrder = -12;
    }

    // Flanking subtle architectural café return walls enclosing extreme orbit azimuths cleanly
    const sideWingGeo = new PlaneGeometry({ width: 12.0, height: 15.0 });
    this._disposableGeos.push(sideWingGeo);
    const leftWing = new Mesh3D({
      label: 'cafeLeftReturnWall',
      geometry: sideWingGeo,
      material: wingWallMat,
      position: { x: -9.8, y: 2.9, z: 0.6 },
      rotation: { x: 0, y: Math.PI * 0.42, z: 0 },
      castShadow: false,
      receiveShadow: false,
      parent: wallGroup,
    });
    leftWing.renderOrder = -11;
    const rightWing = new Mesh3D({
      label: 'cafeRightReturnWall',
      geometry: sideWingGeo,
      material: wingWallMat,
      position: { x: 9.8, y: 2.9, z: 0.6 },
      rotation: { x: 0, y: -Math.PI * 0.42, z: 0 },
      castShadow: false,
      receiveShadow: false,
      parent: wallGroup,
    });
    rightWing.renderOrder = -11;

    // 2. Grounded 3D Architectural Specialty Café Niche & Full-Width Back-Bar Ledge (`z = -1.94 .. -2.26`)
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
      baseColor: slateMaps ? 0xffffff : 0x223029,
      baseColorTexture: slateMaps?.albedo,
      normalTexture: slateMaps?.normal,
      normalScale: 0.28,
      roughness: 0.76,
      metallic: 0.04,
      ior: 1.38,
      specular: { factor: 0.20, color: 0xffe8c8 },
    });
    const archMoldingMat = new Material3D({
      baseColor: 0x3b3129,
      roughness: 0.88,
      metallic: 0.04,
      ior: 1.34,
      specular: { factor: 0.12, color: 0xffe9cc },
    });
    const oakLedgeMat = new Material3D({
      baseColor: 0x764c2a,
      roughness: 0.60,
      metallic: 0,
      ior: 1.38,
      specular: { factor: 0.26, color: 0xffe8cc },
    });
    const bronzeRevealMat = new Material3D({
      baseColor: 0x20150e,
      roughness: 0.74,
      metallic: 0.12,
    });
    const brassArchMat = new Material3D({
      baseColor: SUNLIT_PALETTE.brushedBrass,
      metallic: 0.90,
      roughness: 0.24,
      anisotropy: { strength: 0.56, rotation: 0 },
    });
    const ledgeGlowMat = new Material3D({
      baseColor: 0xffc675,
      roughness: 0.25,
      emissive: { color: 0xffb85c, strength: 1.05 },
    });
    this._ledgeGlowMat = ledgeGlowMat;
    this._disposableMats.push(
      slateArchMat,
      archMoldingMat,
      oakLedgeMat,
      bronzeRevealMat,
      brassArchMat,
      ledgeGlowMat,
    );

    // Sculpted warm mineral plaster arch surround framing the recessed forest-slate niche (`z = -2.26`)
    const limewashWingGeo = createArchitecturalArchGeometry(4.06, 1.48, 1.36, 52);
    this._disposableGeos.push(limewashWingGeo);
    const limewashWingMesh = new Mesh3D({
      label: 'limewashPlasterWing',
      geometry: limewashWingGeo,
      material: archMoldingMat,
      position: { x: 0, y: 0.10, z: -2.26 },
      castShadow: false,
      receiveShadow: true,
      parent: archGroup,
    });
    limewashWingMesh.renderOrder = -8;

    // Grand honed dark forest-charcoal slate contrast arch (`z = -2.18`, sunlit `-32°` shafts inside!)
    const slateArchGeo = createArchitecturalArchGeometry(3.84, 1.44, 1.28, 52);
    this._disposableGeos.push(slateArchGeo);
    const slateArchMesh = new Mesh3D({
      label: 'slateContrastArch',
      geometry: slateArchGeo,
      material: slateArchMat,
      position: { x: 0, y: 0.13, z: -2.18 },
      castShadow: false,
      receiveShadow: true,
      parent: archGroup,
    });
    slateArchMesh.renderOrder = -6;

    // Gleaming brushed antique-brass architectural arch inlay tracing the slate niche perimeter
    const archTrimPath: Array<{ x: number; y: number; z: number }> = [
      { x: -1.92, y: 0.13, z: -2.15 },
      { x: -1.92, y: 1.57, z: -2.15 },
    ];
    for (let i = 1; i <= 36; i++) {
      const a = Math.PI - (i / 36) * Math.PI;
      archTrimPath.push({
        x: Math.cos(a) * 1.92,
        y: 1.57 + Math.sin(a) * 1.28,
        z: -2.15,
      });
    }
    archTrimPath.push({ x: 1.92, y: 0.13, z: -2.15 });
    const brassArchGeo = createTubeAlongCurveGeometry({
      path: archTrimPath,
      radius: 0.024,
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

    // Warm vintage brass-socket Edison pendant lamps flanking the upper arch strictly in `evening_edison` mode (`Sprint 15`)!
    const edisonGroup = new Container3D({
      label: 'eveningEdisonPendantGroup',
      visible: false,
      parent: archGroup,
    });
    this._eveningEdisonPendantGroup = edisonGroup;
    const cordGeo = createLatheGeometry({
      points: [
        { r: 0.008, y: 0.0 },
        { r: 0.008, y: 0.92 },
      ],
      radialSegments: 8,
    });
    const socketGeo = createLatheGeometry({
      points: [
        { r: 0.028, y: -0.06 },
        { r: 0.036, y: 0.0 },
        { r: 0.022, y: 0.05 },
        { r: 0.012, y: 0.06 },
      ],
      radialSegments: 16,
    });
    const bulbGeo = createLatheGeometry({
      points: [
        { r: 0.0, y: -0.19 },
        { r: 0.048, y: -0.17 },
        { r: 0.058, y: -0.12 },
        { r: 0.034, y: -0.06 },
      ],
      radialSegments: 20,
    });
    const haloGeo = new PlaneGeometry({ width: 0.66, height: 0.66 });
    const cordMat = new Material3D({ baseColor: 0x1c1714, roughness: 0.85, metallic: 0.1 });
    const bulbMat = new Material3D({
      baseColor: 0xffc864,
      roughness: 0.16,
      alphaMode: 'blend',
      alpha: 0.94,
      emissive: { color: 0xff9b28, strength: 1.95 },
    });
    const haloTex = createRadialGlowTexture();
    this._disposableGeos.push(cordGeo, socketGeo, bulbGeo, haloGeo);
    this._disposableMats.push(cordMat, bulbMat);
    if (haloTex) this._disposableTextures.push(haloTex);
    const haloMat = haloTex
      ? new FlatMaterial({
          baseColor: 0xffaa38,
          baseColorTexture: haloTex,
          alphaMode: 'blend',
          alpha: 0.42,
          fog: false,
        })
      : null;
    if (haloMat) this._disposableMats.push(haloMat);

    const pendants = [
      { x: -1.16, y: 1.72, z: -1.82 },
      { x: 1.12, y: 1.80, z: -1.82 },
    ];
    for (let i = 0; i < pendants.length; i++) {
      const p = pendants[i];
      const lamp = new Container3D({
        label: `eveningEdisonLamp_${i}`,
        position: { x: p.x, y: p.y, z: p.z },
        parent: edisonGroup,
      });
      new Mesh3D({ label: `edisonCord_${i}`, geometry: cordGeo, material: cordMat, parent: lamp });
      new Mesh3D({ label: `edisonSocket_${i}`, geometry: socketGeo, material: brassArchMat, parent: lamp });
      new Mesh3D({ label: `edisonBulb_${i}`, geometry: bulbGeo, material: bulbMat, parent: lamp });
      if (haloMat) {
        const hMesh = new Mesh3D({
          label: `edisonHalo_${i}`,
          geometry: haloGeo,
          material: haloMat,
          position: { x: 0, y: -0.12, z: -0.02 },
          castShadow: false,
          receiveShadow: false,
          parent: lamp,
        });
        hMesh.renderOrder = 2;
      }
    }

    // Sculpted Brushed-Brass BeanTelligence Roastery Crest Medallion proudly crowning the `#/` café arch (`BT-177`)!
    const crestTex = createRoasteryCrestMedallionTexture();
    if (crestTex) {
      this._disposableTextures.push(crestTex);
      const crestGroup = new Container3D({
        label: 'cafeArchBrandMedallion',
        position: { x: 0, y: 1.66, z: -2.12 },
        parent: archGroup,
      });
      const crestRimGeo = new TorusGeometry({
        radius: 0.42,
        tube: 0.022,
        radialSegments: 12,
        tubularSegments: 48,
      });
      const crestFaceGeo = new PlaneGeometry({ width: 0.80, height: 0.80, flipV: true });
      const crestFaceMat = new FlatMaterial({
        baseColorTexture: crestTex,
        alphaMode: 'blend',
        fog: false,
      });
      this._disposableGeos.push(crestRimGeo, crestFaceGeo);
      this._disposableMats.push(crestFaceMat);

      new Mesh3D({
        label: 'cafeArchCrestBrassRing',
        geometry: crestRimGeo,
        material: brassArchMat,
        rotation: { x: Math.PI / 2, y: 0, z: 0 },
        castShadow: false,
        parent: crestGroup,
      });
      new Mesh3D({
        label: 'cafeArchCrestFace',
        geometry: crestFaceGeo,
        material: crestFaceMat,
        position: { x: 0, y: 0, z: 0.014 },
        castShadow: false,
        receiveShadow: false,
        parent: crestGroup,
      });
    }

    // Full-Width Grounded Solid-Oak Espresso Back-Bar Ledge (visible ONLY on `#/` Home café bar — hidden on `#/brew` pure instrument coach!)
    const ledgeGroup = new Container3D({
      label: 'cafeBackLedgeGroup',
      parent: wallGroup,
    });
    this._cafeLedgeGroup = ledgeGroup;

    const oakLedgeGeo = new CubeGeometry({ width: 18.0, height: 0.15, depth: 0.64 });
    const oakShadowFootGeo = new CubeGeometry({ width: 18.0, height: 0.22, depth: 0.54 });
    const warmLedgeStripGeo = createTubeAlongCurveGeometry({
      path: [
        { x: -8.6, y: 0.152, z: -2.14 },
        { x: 8.6, y: 0.152, z: -2.14 },
      ],
      radius: 0.014,
      radialSegments: 8,
    });
    this._disposableGeos.push(oakLedgeGeo, oakShadowFootGeo, warmLedgeStripGeo);

    new Mesh3D({
      label: 'espressoBackLedge',
      geometry: oakLedgeGeo,
      material: oakLedgeMat,
      position: { x: 0, y: 0.075, z: -1.94 },
      castShadow: true,
      receiveShadow: true,
      parent: ledgeGroup,
    });
    new Mesh3D({
      label: 'espressoBackLedgeFoot',
      geometry: oakShadowFootGeo,
      material: bronzeRevealMat,
      position: { x: 0, y: -0.06, z: -1.96 },
      castShadow: false,
      receiveShadow: true,
      parent: ledgeGroup,
    });
    new Mesh3D({
      label: 'morningSunbeamGoboStrip',
      geometry: warmLedgeStripGeo,
      material: ledgeGlowMat,
      castShadow: false,
      receiveShadow: false,
      parent: ledgeGroup,
    });

    // Authentic Specialty Coffee Roastery Back-Bar Silhouettes on the Solid-Oak Ledge (`BT-177`, hidden on `#/brew`!):
    // Single-Dose Café Burr Grinder (left) + Amber Apothecary Bean Jars + Brushed-Brass Roastery Sample Kettle (right)!
    const ledgeProps = new Container3D({
      label: 'cafeBackLedgeProps',
      parent: archGroup,
    });
    this._cafeLedgePropsGroup = ledgeProps;

    const grinderObsidianMat = new Material3D({
      baseColor: 0x1d1f21,
      roughness: 0.54,
      metallic: 0.22,
      specular: { factor: 0.36, color: 0xfff0dc },
    });
    const amberGlassMat = new Material3D({
      baseColor: 0x8f4c16,
      roughness: 0.08,
      metallic: 0.04,
      alphaMode: 'blend',
      alpha: 0.42,
      clearcoat: { factor: 0.90, roughness: 0.06 },
    });
    const darkBeanFillMat = new Material3D({
      baseColor: 0x2a1509,
      roughness: 0.78,
      metallic: 0,
    });
    const chromeSteelMat = new Material3D({
      baseColor: 0xd8dfe6,
      metallic: 0.92,
      roughness: 0.20,
    });
    this._disposableMats.push(grinderObsidianMat, amberGlassMat, darkBeanFillMat, chromeSteelMat);

    // 1. Matte-Black Single-Dose Specialty Café Burr Grinder (`x = -2.18, y = 0.15, z = -1.86`)
    const grinderGroup = new Container3D({
      label: 'cafeLedgeSingleDoseGrinder',
      position: { x: -2.18, y: 0.15, z: -1.86 },
      rotation: { x: 0, y: 0.28, z: 0 },
      parent: ledgeProps,
    });
    const grinderBaseGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.24, y: 0 },
        { r: 0.25, y: 0.04 },
        { r: 0.23, y: 0.08 },
        { r: 0, y: 0.08 },
      ],
      radialSegments: 32,
    });
    const grinderTowerGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.06 },
        { r: 0.15, y: 0.06 },
        { r: 0.16, y: 0.56 },
        { r: 0.145, y: 0.62 },
        { r: 0, y: 0.62 },
      ],
      radialSegments: 32,
    });
    const grinderDialGeo = new TorusGeometry({
      radius: 0.162,
      tube: 0.020,
      radialSegments: 10,
      tubularSegments: 32,
    });
    const grinderHopperGeo = createLatheGeometry({
      points: [
        { r: 0.08, y: 0.62 },
        { r: 0.18, y: 0.92 },
        { r: 0.19, y: 0.98 },
        { r: 0.175, y: 0.98 },
      ],
      radialSegments: 32,
      wallThickness: 0.015,
    });
    const grinderBeanFillGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.64 },
        { r: 0.08, y: 0.64 },
        { r: 0.145, y: 0.84 },
        { r: 0, y: 0.86 },
      ],
      radialSegments: 24,
    });
    const grinderChuteGeo = createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: 0.46, z: 0.12 },
        { x: 0, y: 0.36, z: 0.24 },
      ],
      radius: 0.028,
      radialSegments: 10,
    });
    const grinderCatchCupGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.075 },
        { r: 0.09, y: 0.075 },
        { r: 0.105, y: 0.25 },
        { r: 0, y: 0.25 },
      ],
      radialSegments: 24,
    });
    this._disposableGeos.push(
      grinderBaseGeo,
      grinderTowerGeo,
      grinderDialGeo,
      grinderHopperGeo,
      grinderBeanFillGeo,
      grinderChuteGeo,
      grinderCatchCupGeo,
    );
    new Mesh3D({ label: 'grinderBase', geometry: grinderBaseGeo, material: grinderObsidianMat, castShadow: true, parent: grinderGroup });
    new Mesh3D({ label: 'grinderTower', geometry: grinderTowerGeo, material: grinderObsidianMat, position: { x: 0, y: 0, z: -0.04 }, castShadow: true, parent: grinderGroup });
    new Mesh3D({ label: 'grinderBrassCollar', geometry: grinderDialGeo, material: brassArchMat, position: { x: 0, y: 0.56, z: -0.04 }, parent: grinderGroup });
    new Mesh3D({ label: 'grinderBeanFill', geometry: grinderBeanFillGeo, material: darkBeanFillMat, position: { x: 0, y: 0, z: -0.04 }, parent: grinderGroup });
    new Mesh3D({ label: 'grinderHopper', geometry: grinderHopperGeo, material: amberGlassMat, position: { x: 0, y: 0, z: -0.04 }, parent: grinderGroup }).renderOrder = 5;
    new Mesh3D({ label: 'grinderChute', geometry: grinderChuteGeo, material: chromeSteelMat, parent: grinderGroup });
    new Mesh3D({ label: 'grinderCatchCup', geometry: grinderCatchCupGeo, material: chromeSteelMat, position: { x: 0, y: 0, z: 0.14 }, castShadow: true, parent: grinderGroup });

    // 2. Pair of Amber Apothecary Whole-Bean Glass Jars w/ Oiled-Walnut Lids (`x = -1.48` & `x = +1.46`)
    const jarGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.135, y: 0 },
        { r: 0.142, y: 0.04 },
        { r: 0.142, y: 0.36 },
        { r: 0.11, y: 0.42 },
        { r: 0.11, y: 0.46 },
      ],
      radialSegments: 28,
      wallThickness: 0.014,
    });
    const jarBeansGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.02 },
        { r: 0.122, y: 0.02 },
        { r: 0.122, y: 0.28 },
        { r: 0, y: 0.30 },
      ],
      radialSegments: 24,
    });
    const jarLidGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.45 },
        { r: 0.118, y: 0.45 },
        { r: 0.118, y: 0.51 },
        { r: 0, y: 0.52 },
      ],
      radialSegments: 24,
    });
    this._disposableGeos.push(jarGeo, jarBeansGeo, jarLidGeo);
    for (const jSpec of [
      { x: -1.48, z: -1.88, s: 1.05, label: 'L' },
      { x: 1.56, z: -1.88, s: 0.92, label: 'R' },
    ]) {
      const jarHolder = new Container3D({
        label: `cafeLedgeApothecaryBeanJar_${jSpec.label}`,
        position: { x: jSpec.x, y: 0.15, z: jSpec.z },
        scale: { x: jSpec.s, y: jSpec.s, z: jSpec.s },
        parent: ledgeProps,
      });
      new Mesh3D({ label: `jarBeans_${jSpec.label}`, geometry: jarBeansGeo, material: darkBeanFillMat, parent: jarHolder });
      new Mesh3D({ label: `jarGlass_${jSpec.label}`, geometry: jarGeo, material: amberGlassMat, parent: jarHolder }).renderOrder = 5;
      new Mesh3D({ label: `jarLid_${jSpec.label}`, geometry: jarLidGeo, material: oakLedgeMat, castShadow: true, parent: jarHolder });
    }

    // 3. Right-Back Brushed-Brass Roastery Sample Kettle & Matte-Black Vacuum Bean Canister (`x = +2.14`)
    const brassKettleGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.21, y: 0 },
        { r: 0.22, y: 0.04 },
        { r: 0.175, y: 0.36 },
        { r: 0.145, y: 0.42 },
        { r: 0, y: 0.44 },
      ],
      radialSegments: 32,
    });
    const brassSpoutGeo = createTubeAlongCurveGeometry({
      path: sampleCatmullRom3D(
        [
          { x: -0.18, y: 0.08, z: 0 },
          { x: -0.32, y: 0.16, z: 0 },
          { x: -0.36, y: 0.36, z: 0 },
          { x: -0.44, y: 0.44, z: 0 },
        ],
        6,
      ),
      radius: (t) => 0.022 - t * 0.009,
      radialSegments: 10,
    });
    this._disposableGeos.push(brassKettleGeo, brassSpoutGeo);
    const sampleKettleGroup = new Container3D({
      label: 'cafeLedgeBrassSampleKettle',
      position: { x: 2.18, y: 0.15, z: -1.86 },
      rotation: { x: 0, y: -0.25, z: 0 },
      parent: ledgeProps,
    });
    new Mesh3D({ label: 'ledgeBrassKettleBody', geometry: brassKettleGeo, material: brassArchMat, castShadow: true, parent: sampleKettleGroup });
    new Mesh3D({ label: 'ledgeBrassKettleSpout', geometry: brassSpoutGeo, material: brassArchMat, castShadow: true, parent: sampleKettleGroup });
  }
}
