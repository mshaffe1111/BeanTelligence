/**
 * BeanTelligence — "Botanical Daylight Craft" 3D Environment, Refined Scandinavian
 * Micro-Terrazzo PBR Maps, 6-Face Daylight Studio IBL `CubeTexture`, Barista Scale
 * (`ContainerTexture`), & Sleek 3-Piece Front Door Coffee Craft Props
 *
 * ZERO creepy mascot, ZERO gray ACES wall box seam, ZERO chunky pastel confetti!
 * - No opaque backdrop wall plane: leaving `view.background` unset lets Pixi's
 *   `app.init({ backgroundColor: 0xf4f8f8 })` match `--surface-canvas: #F4F8F8`
 *   pixel-for-pixel with 0px seam!
 * - Pale Scandinavian honed micro-terrazzo counter (`#E6EEF0`) with refined fine
 *   quartz, fjord slate, misty sea-glass, and whisper brass flecks + micro-relief
 *   normal map + slim brushed-brass front bevel (`#C8943E`).
 * - Screen 1 (`bar-welcome`) 3-piece sculptural composition:
 *     1. Center-left: Glossy Coffee-Cherry Coral-Tangerine (`#D94B22`) cup & saucer + steam
 *     2. Center-right: Sleek brushed-brass coaster docking our Meshy Gooseneck Kettle
 *     3. Back-right: Porcelain & Botanical Sea-Jade (`#0B7268`) bud vase w/ 3-leaf coffee sprig
 * - Brew Studio (`brew`) live Acaia/Fellow-inspired 3D Digital Barista Scale (`ContainerTexture`).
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

/** Height of the top surface of the pale Nordic honed micro-terrazzo studio counter. */
export const COUNTER_TOP_Y = 0;

/** Top deck height of the 3D Barista Scale where brew vessels sit in `'brew'` mode. */
export const SCALE_DECK_Y = 0.095;

/** Single-source-of-truth world anchor for Front Door's Beanjamin 2.0 figurine. */
export const WELCOME_BEANJAMIN_ANCHOR = { x: -1.16, y: COUNTER_TOP_Y, z: 0.14 } as const;

/** Single-source-of-truth world anchor for Screen 1's steaming Terracotta cup. */
export const WELCOME_CUP_ANCHOR = { x: -0.26, y: COUNTER_TOP_Y, z: 0.34 } as const;

/** Single-source-of-truth world anchor for Screen 1's Meshy Gooseneck Kettle coaster. */
export const WELCOME_KETTLE_ANCHOR = { x: 0.92, y: COUNTER_TOP_Y, z: 0.04 } as const;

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

/**
 * Generates a 6-face Botanical Daylight Studio IBL `CubeTexture` in memory
 * (zero network fetch, zero external HDR bloat).
 *
 * - `+X` (`right`): Crisp bright sunlit sky-white window softbox with slim slate mullions
 * - `-X` (`left`): Airy sky-mint studio wall + soft warm gold studio accent lamp
 * - `+Y` (`top`): Bright open daylight skylight ceiling
 * - `-Y` (`bottom`): Pale Nordic honed micro-terrazzo stone bounce (`#DCE6E8`)
 * - `+Z` (`front`): Deep midnight-teal contrast panel (`#17353C`) giving clear borosilicate
 *   glass V60 ribs, glass carafe, matte-charcoal Meshy `kettle.glb`, and brushed brass
 *   razor-sharp editorial Fresnel edge contrast against `#F4F8F8`!
 * - `-Z` (`back`): Airy morning sky-mint fading cleanly into `#F4F8F8`
 */
export function createSunlitCafeEnvironmentCube(): {
  readonly cube: CubeTexture;
  dispose(): void;
} | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const S = 128;

  // +X: Bright golden-hour sunlit café window (`3000K`) with warm walnut architectural mullions
  const right = makeFaceCanvas(S, (ctx, s) => {
    const bg = ctx.createLinearGradient(0, 0, 0, s);
    bg.addColorStop(0, '#f6efe2');
    bg.addColorStop(0.62, '#e4d6be');
    bg.addColorStop(1, '#a9845c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, s, s);

    // Sun-drenched morning café window softbox pane (casts crisp specular strip on glass & kettle!)
    const winGrad = ctx.createLinearGradient(s * 0.16, s * 0.06, s * 0.86, s * 0.78);
    winGrad.addColorStop(0, '#ffffff');
    winGrad.addColorStop(0.55, '#fff6df');
    winGrad.addColorStop(1, '#ffe2ad');
    ctx.fillStyle = winGrad;
    ctx.fillRect(s * 0.18, s * 0.06, s * 0.64, s * 0.68);

    // Warm toasted-walnut architectural window mullions
    ctx.fillStyle = '#4e311d';
    ctx.fillRect(s * 0.485, s * 0.06, s * 0.038, s * 0.68);
    ctx.fillRect(s * 0.18, s * 0.38, s * 0.64, s * 0.038);
  });

  // -X: Warm sun-baked travertine plaster wall + soft amber café pendant & subtle terracotta bounce
  const left = makeFaceCanvas(S, (ctx, s) => {
    const bg = ctx.createLinearGradient(0, 0, 0, s);
    bg.addColorStop(0, '#f2e8d8');
    bg.addColorStop(0.64, '#dfd0b8');
    bg.addColorStop(1, '#9d7650');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, s, s);

    const lamp = ctx.createRadialGradient(s * 0.52, s * 0.28, 3, s * 0.52, s * 0.28, s * 0.42);
    lamp.addColorStop(0, '#fffdf5');
    lamp.addColorStop(0.4, '#ffe1a4');
    lamp.addColorStop(0.75, 'rgba(194, 78, 45, 0.18)');
    lamp.addColorStop(1, 'rgba(223, 208, 184, 0)');
    ctx.fillStyle = lamp;
    ctx.fillRect(0, 0, s, s);
  });

  // +Y: Bright warm sunlit linen ceiling skylight
  const top = makeFaceCanvas(S, (ctx, s) => {
    ctx.fillStyle = '#f5ecdc';
    ctx.fillRect(0, 0, s, s);
    const sky = ctx.createRadialGradient(s * 0.58, s * 0.44, 6, s * 0.5, s * 0.5, s * 0.68);
    sky.addColorStop(0, '#ffffff');
    sky.addColorStop(0.55, '#fbf4e6');
    sky.addColorStop(1, '#e6d8c0');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, s, s);
  });

  // -Y: Warm toasted American Oak barista countertop bounce
  const bottom = makeFaceCanvas(S, (ctx, s) => {
    const grad = ctx.createRadialGradient(s * 0.5, s * 0.5, 4, s * 0.5, s * 0.5, s * 0.72);
    grad.addColorStop(0, '#b58052');
    grad.addColorStop(0.65, '#8c5a36');
    grad.addColorStop(1, '#5d391f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);
  });

  // +Z: Rich warm walnut & botanical-pine studio reflection panel w/ TWO bright daylight softbox strips
  // (studio glassware photography trick: dark-warm contrast + bright white window strips makes clear
  // empty borosilicate glass & brushed steel POP crisply against warm `#EDE4D5` travertine!)
  const front = makeFaceCanvas(S, (ctx, s) => {
    const grad = ctx.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, '#5a4a3c');
    grad.addColorStop(0.5, '#3b4a42');
    grad.addColorStop(1, '#2b241e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    // Crisp bright daylight window reflection strips for sparkling glass & kettle highlights
    ctx.fillStyle = 'rgba(255, 253, 245, 0.94)';
    ctx.fillRect(s * 0.70, s * 0.05, s * 0.18, s * 0.66);
    ctx.fillStyle = 'rgba(255, 248, 232, 0.72)';
    ctx.fillRect(s * 0.12, s * 0.08, s * 0.14, s * 0.56);
    ctx.fillStyle = 'rgba(244, 210, 146, 0.44)';
    ctx.fillRect(s * 0.42, s * 0.12, s * 0.12, s * 0.40);
  });

  // -Z: Warm sunlit travertine linen café back wall fading cleanly into `#EDE4D5`
  const back = makeFaceCanvas(S, (ctx, s) => {
    const grad = ctx.createLinearGradient(0, 0, 0, s);
    grad.addColorStop(0, '#f4ebd9');
    grad.addColorStop(0.55, '#ede4d5');
    grad.addColorStop(1, '#dfd1ba');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    const beam = ctx.createRadialGradient(s * 0.72, s * 0.28, 4, s * 0.62, s * 0.36, s * 0.56);
    beam.addColorStop(0, 'rgba(255, 246, 218, 0.85)');
    beam.addColorStop(0.5, 'rgba(242, 206, 138, 0.32)');
    beam.addColorStop(1, 'rgba(237, 228, 213, 0)');
    ctx.fillStyle = beam;
    ctx.fillRect(0, 0, s, s);
  });

  const cube = CubeTexture.from({
    faces: { right, left, top, bottom, front, back },
    label: 'terracottaLinenRoasteryIBL',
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
// 2. Refined 512px Scandinavian Architectural Micro-Terrazzo PBR Maps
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
 * Generates paired 512×512 tactile **Toasted American Oak / Warm Walnut** butcher-block
 * wood-grain albedo + micro-relief tangent-space normal maps for our sunlit café bar counter!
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

  // Base warm honey-toasted American Oak `#9C6A42`
  aCtx.fillStyle = '#9c6a42';
  aCtx.fillRect(0, 0, W, H);

  // Neutral tangent-space normal `(128, 128, 255)`
  nCtx.fillStyle = 'rgb(128, 128, 255)';
  nCtx.fillRect(0, 0, W, H);

  const rand = seededRand(84109);

  // 1. Subtle architectural butcher-block oak stave bands (8 staves per tile)
  const staves = 8;
  const staveH = H / staves;
  for (let s = 0; s < staves; s++) {
    const y0 = s * staveH;
    const toneShift = (rand() - 0.5) * 18;
    const r = Math.round(156 + toneShift);
    const g = Math.round(106 + toneShift * 0.72);
    const b = Math.round(66 + toneShift * 0.48);
    aCtx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    aCtx.fillRect(0, y0, W, staveH);

    // Delicate stave seam bevel
    aCtx.fillStyle = 'rgba(72, 42, 22, 0.22)';
    aCtx.fillRect(0, y0, W, 1.5);
    nCtx.fillStyle = 'rgb(128, 108, 246)';
    nCtx.fillRect(0, y0, W, 1.5);
  }

  // 2. Smooth organic wood-grain fibers & gentle golden-oak medullary sheen
  for (let i = 0; i < 420; i++) {
    const yBase = rand() * H;
    const amp = 1.4 + rand() * 3.8;
    const freq = 1 + Math.floor(rand() * 2);
    const phase = rand() * Math.PI * 2;
    const dark = rand() > 0.36;
    aCtx.strokeStyle = dark
      ? `rgba(88, 52, 26, ${(0.08 + rand() * 0.14).toFixed(3)})`
      : `rgba(218, 168, 118, ${(0.08 + rand() * 0.12).toFixed(3)})`;
    aCtx.lineWidth = 0.8 + rand() * 1.9;
    aCtx.beginPath();
    for (let x = 0; x <= W; x += 16) {
      const y = yBase + Math.sin((x / W) * Math.PI * 2 * freq + phase) * amp;
      if (x === 0) aCtx.moveTo(x, y);
      else aCtx.lineTo(x, y);
    }
    aCtx.stroke();

    if (i % 3 === 0) {
      nCtx.strokeStyle = dark ? 'rgb(128, 118, 250)' : 'rgb(128, 138, 250)';
      nCtx.lineWidth = 1.0;
      nCtx.beginPath();
      for (let x = 0; x <= W; x += 16) {
        const y = yBase + Math.sin((x / W) * Math.PI * 2 * freq + phase) * amp;
        if (x === 0) nCtx.moveTo(x, y);
        else nCtx.lineTo(x, y);
      }
      nCtx.stroke();
    }
  }

  // 3. Fine natural open-pore oak flecks for tactile craft close-up realism
  for (let i = 0; i < 900; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const len = 4 + rand() * 14;
    aCtx.fillStyle = 'rgba(72, 40, 20, 0.16)';
    aCtx.fillRect(x, y, len, 1);
  }

  const albedo = Texture.from(aCanvas);
  const normal = Texture.from(nCanvas);
  albedo.source.style.addressMode = 'repeat';
  albedo.source.style.update();
  normal.source.style.addressMode = 'repeat';
  normal.source.style.update();

  return { albedo, normal };
}

/** Warm espresso-umber radial AO contact shadow decal grounding vessels onto toasted oak. */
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
  grad.addColorStop(0, 'rgba(42, 24, 12, 0.44)');
  grad.addColorStop(0.46, 'rgba(54, 32, 16, 0.22)');
  grad.addColorStop(0.78, 'rgba(64, 40, 22, 0.06)');
  grad.addColorStop(1, 'rgba(64, 40, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

/**
 * Generates a warm **Sunlit Travertine & Terracotta-Kissed Plaster Café Wall** texture
 * with diagonal `3000K` morning window sun-dapples, feathered cleanly with a true elliptical
 * alpha mask (`radius = 0.485 < 0.50` -> `alpha === 0` on ALL 4 edges!) directly into `#EDE4D5`!
 */
function createSunlitCafeWallTexture(): Texture | null {
  if (typeof document === 'undefined') return null;
  const W = 512;
  const H = 384;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 1. Warm Sun-Baked Travertine Linen Plaster base (soft tonal warmth behind oak slats)
  const baseGrad = ctx.createLinearGradient(0, 0, 0, H);
  baseGrad.addColorStop(0, '#eadfcb');
  baseGrad.addColorStop(0.55, '#e2d3bc');
  baseGrad.addColorStop(1, '#d8c5aa');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Soft terracotta-apricot Mediterranean plaster warmth glow on upper-right wall
  const warmGlow = ctx.createRadialGradient(W * 0.72, H * 0.24, 12, W * 0.64, H * 0.34, W * 0.52);
  warmGlow.addColorStop(0, 'rgba(255, 249, 234, 0.62)');
  warmGlow.addColorStop(0.38, 'rgba(242, 206, 146, 0.32)');
  warmGlow.addColorStop(0.72, 'rgba(206, 128, 86, 0.12)');
  warmGlow.addColorStop(1, 'rgba(226, 211, 188, 0)');
  ctx.fillStyle = warmGlow;
  ctx.fillRect(0, 0, W, H);

  // 3. Soft diagonal `3000K` morning window sunbeams streaming across the travertine plaster
  ctx.save();
  ctx.translate(W * 0.64, H * 0.28);
  ctx.rotate(-0.46);
  const beam1 = ctx.createLinearGradient(-W * 0.44, 0, W * 0.44, 0);
  beam1.addColorStop(0, 'rgba(255, 252, 242, 0)');
  beam1.addColorStop(0.34, 'rgba(255, 248, 228, 0.24)');
  beam1.addColorStop(0.52, 'rgba(255, 252, 240, 0.52)');
  beam1.addColorStop(0.68, 'rgba(248, 222, 168, 0.22)');
  beam1.addColorStop(1, 'rgba(248, 222, 168, 0)');
  ctx.fillStyle = beam1;
  ctx.fillRect(-W * 0.44, -H * 0.55, W * 0.88, H * 1.15);

  const beam2 = ctx.createLinearGradient(-W * 0.20, 0, W * 0.20, 0);
  beam2.addColorStop(0, 'rgba(255, 252, 242, 0)');
  beam2.addColorStop(0.5, 'rgba(255, 250, 236, 0.36)');
  beam2.addColorStop(1, 'rgba(255, 252, 242, 0)');
  ctx.fillStyle = beam2;
  ctx.fillRect(-W * 0.20 + 96, -H * 0.55, W * 0.40, H * 1.15);
  ctx.restore();

  // 4. True elliptical alpha mask (`scale(1, H/W)`, outer radius `0.485 < 0.50`) so ALL FOUR
  //    canvas edges (top, bottom, left, right) hit exact `alpha === 0` — ZERO hard rectangle seam!
  ctx.globalCompositeOperation = 'destination-in';
  ctx.save();
  ctx.translate(W * 0.5, H * 0.5);
  ctx.scale(1, H / W);
  const mask = ctx.createRadialGradient(0, 0, W * 0.16, 0, 0, W * 0.485);
  mask.addColorStop(0, 'rgba(255, 255, 255, 1)');
  mask.addColorStop(0.58, 'rgba(255, 255, 255, 0.86)');
  mask.addColorStop(0.82, 'rgba(255, 255, 255, 0.32)');
  mask.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = mask;
  ctx.fillRect(-W * 0.55, -W * 0.55, W * 1.1, W * 1.1);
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
  }

  /**
   * Switches Brew Studio base between:
   * - `'scale'`: Digital OLED barista scale (`v60`, `kalita`, `chemex`, `switch`, `clever`, `aeropress`, `press`, `phin`, `cold`)
   * - `'trivet'`: Matte cast-iron & brass stovetop trivet (`moka`, `turkish`)
   * - `'none'`: Bare micro-terrazzo plinth w/ grounded AO shadow (`siphon`, `drip`, `espresso`) (`BT-055`)
   */
  setBrewPlatformMode(platform: 'scale' | 'trivet' | 'none'): void {
    this._brewPlatformMode = platform;
    this._syncBrewPlatforms();
  }

  /** Symmetrically switches Brew Studio's floating micro-terrazzo tray between kettle-paired & solo brewers! */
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
    const weightStr = `${clampedG.toFixed(1)}g`;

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

    for (const g of this._disposableGeos) g.destroy(true);
    for (const m of this._disposableMats) m.destroy();
    for (const t of this._disposableTextures) t.destroy(true);
    this._disposableGeos.length = 0;
    this._disposableMats.length = 0;
    this._disposableTextures.length = 0;
  }

  /**
   * Builds sculpted floating Scandinavian honed micro-terrazzo & brushed-brass gallery
   * tasting plinths (squircle silhouette with slim 0.068 beveled edge + soft drop shadow)
   * — ZERO abrupt vertical canvas-edge chop on Desktop and ZERO heavy gray apron bar on Mobile!
   */
  private _buildTerrazzoCounter(shadowTex: Texture | null): void {
    const terrazzoMaps = createNordicTerrazzoTextures();
    if (terrazzoMaps) {
      this._disposableTextures.push(terrazzoMaps.albedo, terrazzoMaps.normal);
    }

    const terrazzoMat = new Material3D({
      baseColor: terrazzoMaps ? 0xffffff : SUNLIT_PALETTE.terrazzoCounter,
      baseColorTexture: terrazzoMaps?.albedo,
      normalTexture: terrazzoMaps?.normal,
      normalScale: 0.34,
      uvTransform: new Matrix().scale(2.1, 1.4),
      roughness: 0.44,
      metallic: 0,
      clearcoat: { factor: 0.24, roughness: 0.28 },
    });
    const brassMat = new Material3D({
      baseColor: SUNLIT_PALETTE.brushedBrass,
      metallic: 0.92,
      roughness: 0.22,
    });
    this._disposableMats.push(terrazzoMat, brassMat);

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
          { r: 0.996, y: -0.036 },
          { r: 1.008, y: -0.034 },
          { r: 1.008, y: -0.018 },
          { r: 0.996, y: -0.016 },
        ],
        radialSegments: 80,
        modulateRadius: (theta, _v, _y, baseR) => squircle(theta, baseR),
      });
      this._disposableGeos.push(skirtGeo, topCapGeo, brassRimGeo);

      new Mesh3D({
        label: `${label}_skirt`,
        geometry: skirtGeo,
        material: terrazzoMat,
        scale: { x: halfX, y: 1, z: halfZ },
        castShadow: false,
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
        const dropGeo = new PlaneGeometry({ width: halfX * 2.28, height: halfZ * 2.28 });
        const dropMat = new FlatMaterial({
          baseColorTexture: shadowTex,
          alphaMode: 'blend',
          alpha: 0.42,
          fog: false,
        });
        this._disposableGeos.push(dropGeo);
        this._disposableMats.push(dropMat);
        new Mesh3D({
          label: `${label}_ambientDrop`,
          geometry: dropGeo,
          material: dropMat,
          rotation: { x: -Math.PI / 2, y: 0, z: 0 },
          position: { x: 0, y: -0.072, z: 0.04 },
          castShadow: false,
          receiveShadow: false,
          parent: group,
        });
      }

      return group;
    };

    // Front Door (`bar-welcome`): warm toasted-oak tasting bar cradling Beanjamin 2.0 + Cup + Kettle + Bud Vase
    this._welcomePlinthGroup = buildFloatingPlinth('welcomeTerrazzoPlinth', 2.08, 0.98, 0.16, 0.04);
    // Brew Studio (`brew` + kettle): wide toasted-oak workstation cradling Beanjamin 2.0 + Scale + Brewer + Kettle
    this._brewPlinthGroup = buildFloatingPlinth('brewTerrazzoPlinth', 2.66, 1.24, 0.42, 0.02);
    // Brew Studio (`brew` solo): warm oak plinth cradling Beanjamin 2.0 + Espresso / Moka / Turkish / Cold / Siphon / Drip
    this._soloPlinthGroup = buildFloatingPlinth('soloTerrazzoPlinth', 1.98, 1.24, -0.18, 0.02);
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
    const coralGlaze = new Material3D({
      baseColor: SUNLIT_PALETTE.coralTangerine,
      roughness: 0.16,
      clearcoat: { factor: 0.9, roughness: 0.05 },
    });
    const porcelainGlaze = new Material3D({
      baseColor: SUNLIT_PALETTE.ceramicCream,
      roughness: 0.19,
      clearcoat: { factor: 0.86, roughness: 0.06 },
    });
    const jadeGlaze = new Material3D({
      baseColor: SUNLIT_PALETTE.verdigris,
      roughness: 0.2,
      clearcoat: { factor: 0.84, roughness: 0.07 },
    });
    const leafMat = new Material3D({
      baseColor: SUNLIT_PALETTE.botanicalLeaf,
      roughness: 0.36,
      clearcoat: { factor: 0.3, roughness: 0.24 },
      doubleSided: true,
    });
    const stemMat = new Material3D({
      baseColor: 0x1b5e40,
      roughness: 0.54,
    });
    const cremaMat = new Material3D({
      baseColor: 0x5c2b0e,
      roughness: 0.18,
      clearcoat: { factor: 0.84, roughness: 0.07 },
    });
    const beanMat = new Material3D({
      baseColor: SUNLIT_PALETTE.espressoBean,
      roughness: 0.4,
      clearcoat: { factor: 0.26, roughness: 0.3 },
    });
    const coasterSlateMat = new Material3D({
      baseColor: SUNLIT_PALETTE.ceramicCream,
      roughness: 0.44,
      metallic: 0,
      clearcoat: { factor: 0.42, roughness: 0.24 },
    });
    const brassMat = new Material3D({
      baseColor: SUNLIT_PALETTE.brushedBrass,
      metallic: 0.92,
      roughness: 0.22,
    });
    this._disposableMats.push(
      coralGlaze,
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
    this._disposableGeos.push(saucerGeo, cupGeo, cupHandleGeo, coffeeTopGeo);

    new Mesh3D({ label: 'welcomeSaucer', geometry: saucerGeo, material: porcelainGlaze, castShadow: true, receiveShadow: true, parent: cupGroup });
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
      position: { x: 1.72, y: COUNTER_TOP_Y, z: -0.46 },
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

    // 4. Trio of crisp dark roasted Arabica beans contrasting cleanly on pale micro-terrazzo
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

    const bezelGeo = createTubeAlongCurveGeometry({
      path: [
        { x: -0.46, y: 0.048, z: 0.98 },
        { x: 0.46, y: 0.048, z: 0.98 },
      ],
      radius: 0.052,
      ovalScale: 0.8,
      radialSegments: 14,
    });
    this._disposableGeos.push(bezelGeo);
    new Mesh3D({
      label: 'scaleDisplayHousing',
      geometry: bezelGeo,
      material: obsidianMat,
      castShadow: true,
      parent: this.brewScaleGroup,
    });

    // Live `@pixi/3d` `ContainerTexture` OLED Display showing Timer + Grams right on the 3D scale!
    const oledContainer = new Container();
    const bg = new Graphics()
      .roundRect(0, 0, 512, 128, 18)
      .fill(0x13171b)
      .stroke({ width: 3, color: 0x2c363e });

    const timeText = new Text({
      text: '00:00',
      style: {
        fill: 0x6ce5d6,
        fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif',
        fontWeight: '700',
        fontSize: 54,
        letterSpacing: 2,
      },
    });
    timeText.position.set(34, 32);

    const divider = new Graphics().rect(236, 26, 2, 76).fill(0x313c45);

    const weightText = new Text({
      text: '0.0g',
      style: {
        fill: 0xffffff,
        fontFamily: 'Plus Jakarta Sans, system-ui, sans-serif',
        fontWeight: '700',
        fontSize: 56,
        letterSpacing: 1,
      },
    });
    weightText.anchor.set(1, 0);
    weightText.position.set(480, 31);

    oledContainer.addChild(bg, timeText, divider, weightText);

    const oledTex = new ContainerTexture({
      container: oledContainer,
      width: 512,
      height: 128,
      resolution: 2,
      renderer,
      clearColor: 0x13171b,
    });
    this._scaleTexture = oledTex;
    this._scaleTimeText = timeText;
    this._scaleWeightText = weightText;
    this._lastTimeLabel = '00:00';
    this._lastWeightLabel = '0.0g';

    const screenGeo = new PlaneGeometry({ width: 0.84, height: 0.21 });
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
      position: { x: 0, y: 0.104, z: 1.01 },
      rotation: { x: -Math.PI * 0.34, y: 0, z: 0 },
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
      position: { x: 0.48, y: 0.095, z: 0.98 },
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
   * Builds the atmospheric Sunlit Mediterranean Emerald Café Bar architectural backdrop (`BT-032`):
   * - Feathered sunlit emerald plaster mural w/ diagonal golden-hour morning sunbeams (melts into `#0D272B`)
   * - Sculpted vertical fluted emerald-teal ceramic architectural wainscot ribs catching raking gold sun
   * - Slim brushed-brass gallery inlay rail + warm turned-walnut floating café back shelf
   * - 2 colorful matte-ceramic café shelf vessels (Terracotta-Coral tumbler + Saffron-Gold canister)
   *   tucked cleanly outside the center pour corridor so our hero brewers stay 100% center stage!
   */
  private _buildMediterraneanCafeBackdrop(): void {
    const wallGroup = new Container3D({
      label: 'mediterraneanCafeBackdrop',
      parent: this.root,
    });

    // 1. Feathered Sunlit Emerald Plaster & Golden-Hour Sunbeam Mural (zero rectangular border!)
    const wallTex = createSunlitCafeWallTexture();
    if (wallTex) {
      this._disposableTextures.push(wallTex);
      const muralGeo = new PlaneGeometry({ width: 15.2, height: 9.4, flipV: true });
      const muralMat = new FlatMaterial({
        baseColorTexture: wallTex,
        alphaMode: 'blend',
        alpha: 0.96,
        fog: false,
      });
      this._disposableGeos.push(muralGeo);
      this._disposableMats.push(muralMat);
      const muralMesh = new Mesh3D({
        label: 'cafeSunbeamBackdrop',
        geometry: muralGeo,
        material: muralMat,
        position: { x: 0.25, y: 1.85, z: -2.18 },
        castShadow: false,
        receiveShadow: false,
        parent: wallGroup,
      });
      muralMesh.renderOrder = -10;
    }

    // 2. Sculpted Vertical Warm-Oak Architectural Café Wall Slats (z = -1.94)
    const fluteMat = new Material3D({
      baseColor: 0xb6865c,
      roughness: 0.52,
      metallic: 0.0,
      clearcoat: { factor: 0.16, roughness: 0.36 },
    });
    const brassMat = new Material3D({
      baseColor: SUNLIT_PALETTE.brushedBrass,
      metallic: 0.92,
      roughness: 0.24,
    });
    const walnutMat = new Material3D({
      baseColor: SUNLIT_PALETTE.walnut,
      roughness: 0.54,
      metallic: 0,
      clearcoat: { factor: 0.24, roughness: 0.34 },
    });
    const coralTumblerMat = new Material3D({
      baseColor: SUNLIT_PALETTE.coralTangerine,
      roughness: 0.38,
      metallic: 0,
      clearcoat: { factor: 0.36, roughness: 0.24 },
    });
    const saffronCanisterMat = new Material3D({
      baseColor: 0x2a4a3a, // Botanical Canopy Pine specialty coffee tin
      roughness: 0.34,
      metallic: 0.12,
      clearcoat: { factor: 0.38, roughness: 0.22 },
    });
    const creamCupMat = new Material3D({
      baseColor: SUNLIT_PALETTE.ceramicCream,
      roughness: 0.28,
      clearcoat: { factor: 0.58, roughness: 0.16 },
    });
    this._disposableMats.push(
      fluteMat,
      brassMat,
      walnutMat,
      coralTumblerMat,
      saffronCanisterMat,
      creamCupMat,
    );

    const fluteGeo = createTubeAlongCurveGeometry({
      path: [
        { x: 0, y: 0.0, z: 0 },
        { x: 0, y: 1.0, z: 0 },
      ],
      radius: 0.068,
      ovalScale: 0.48,
      radialSegments: 14,
    });
    this._disposableGeos.push(fluteGeo);

    const ribCount = 19;
    for (let i = 0; i < ribCount; i++) {
      const t = i / (ribCount - 1); // 0..1
      const x = -2.45 + t * 5.2;
      // Gentle arched gallery height tapering slightly at outer wings
      const arch = 1 - Math.pow((t - 0.5) * 2, 2) * 0.24;
      const ribH = 2.82 * arch;
      new Mesh3D({
        label: `cafeWallFlute_${i}`,
        geometry: fluteGeo,
        material: fluteMat,
        position: { x, y: -0.22, z: -1.94 },
        scale: { x: 1, y: ribH, z: 1 },
        castShadow: false,
        receiveShadow: true,
        parent: wallGroup,
      });
    }

    // 3. Slim Brushed-Brass Architectural Inlay Rail + Floating Walnut Back Shelf (z = -1.78)
    const railGeo = createTubeAlongCurveGeometry({
      path: [
        { x: -2.6, y: 1.54, z: -1.86 },
        { x: 2.85, y: 1.54, z: -1.86 },
      ],
      radius: 0.016,
      radialSegments: 12,
    });
    const shelfGeo = new CubeGeometry({ width: 5.15, height: 0.068, depth: 0.30 });
    const shelfBrassFrontGeo = new CubeGeometry({ width: 5.16, height: 0.018, depth: 0.016 });
    this._disposableGeos.push(railGeo, shelfGeo, shelfBrassFrontGeo);

    new Mesh3D({
      label: 'cafeBrassWallRail',
      geometry: railGeo,
      material: brassMat,
      castShadow: false,
      receiveShadow: false,
      parent: wallGroup,
    });
    new Mesh3D({
      label: 'cafeWalnutBackShelf',
      geometry: shelfGeo,
      material: walnutMat,
      position: { x: 0.14, y: 1.46, z: -1.76 },
      castShadow: false,
      receiveShadow: true,
      parent: wallGroup,
    });
    new Mesh3D({
      label: 'cafeShelfBrassEdge',
      geometry: shelfBrassFrontGeo,
      material: brassMat,
      position: { x: 0.14, y: 1.46, z: -1.608 },
      castShadow: false,
      receiveShadow: false,
      parent: wallGroup,
    });

    // 4. Far-Left Shelf Vessel: Matte Terracotta-Coral Ribbed Café Tumbler + Cream Demitasse
    const tumblerGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.13, y: 0 },
        { r: 0.16, y: 0.06 },
        { r: 0.185, y: 0.36 },
        { r: 0.19, y: 0.44 },
        { r: 0.165, y: 0.44 },
        { r: 0.15, y: 0.06 },
        { r: 0, y: 0.06 },
      ],
      radialSegments: 36,
      modulateRadius: (theta, _v, y, baseR) =>
        y > 0.07 && y < 0.39 ? baseR + Math.sin(theta * 14) * 0.006 : baseR,
    });
    const tumblerRimGeo = new TorusGeometry({
      radius: 0.152,
      tube: 0.008,
      radialSegments: 8,
      tubularSegments: 32,
    });
    const miniCupGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.095, y: 0 },
        { r: 0.125, y: 0.09 },
        { r: 0.135, y: 0.24 },
        { r: 0.115, y: 0.24 },
        { r: 0.105, y: 0.05 },
        { r: 0, y: 0.05 },
      ],
      radialSegments: 28,
    });
    this._disposableGeos.push(tumblerGeo, tumblerRimGeo, miniCupGeo);

    new Mesh3D({
      label: 'shelfCoralTumbler',
      geometry: tumblerGeo,
      material: coralTumblerMat,
      position: { x: -1.98, y: 1.494, z: -1.73 },
      castShadow: false,
      receiveShadow: true,
      parent: wallGroup,
    });
    new Mesh3D({
      label: 'shelfCoralTumblerBrassRing',
      geometry: tumblerRimGeo,
      material: brassMat,
      position: { x: -1.98, y: 1.54, z: -1.73 },
      parent: wallGroup,
    });
    new Mesh3D({
      label: 'shelfCreamDemitasse',
      geometry: miniCupGeo,
      material: creamCupMat,
      position: { x: -1.58, y: 1.494, z: -1.72 },
      castShadow: false,
      receiveShadow: true,
      parent: wallGroup,
    });

    // 5. Far-Right Shelf Vessel: Saffron-Gold Specialty Bean Canister w/ Turned Walnut Lid & Brass Knob
    const canisterGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0 },
        { r: 0.15, y: 0 },
        { r: 0.185, y: 0.08 },
        { r: 0.195, y: 0.42 },
        { r: 0.17, y: 0.50 },
        { r: 0, y: 0.50 },
      ],
      radialSegments: 36,
    });
    const canisterLidGeo = createLatheGeometry({
      points: [
        { r: 0, y: 0.50 },
        { r: 0.178, y: 0.50 },
        { r: 0.182, y: 0.55 },
        { r: 0.165, y: 0.57 },
        { r: 0, y: 0.57 },
      ],
      radialSegments: 32,
    });
    const canisterKnobGeo = new SphereGeometry({ radius: 0.032, widthSegments: 14, heightSegments: 10 });
    this._disposableGeos.push(canisterGeo, canisterLidGeo, canisterKnobGeo);

    new Mesh3D({
      label: 'shelfSaffronCanister',
      geometry: canisterGeo,
      material: saffronCanisterMat,
      position: { x: 2.18, y: 1.494, z: -1.73 },
      castShadow: false,
      receiveShadow: true,
      parent: wallGroup,
    });
    new Mesh3D({
      label: 'shelfCanisterWalnutLid',
      geometry: canisterLidGeo,
      material: walnutMat,
      position: { x: 2.18, y: 1.494, z: -1.73 },
      castShadow: false,
      receiveShadow: true,
      parent: wallGroup,
    });
    new Mesh3D({
      label: 'shelfCanisterBrassKnob',
      geometry: canisterKnobGeo,
      material: brassMat,
      position: { x: 2.18, y: 2.09, z: -1.73 },
      castShadow: false,
      receiveShadow: false,
      parent: wallGroup,
    });
  }
}
