/**
 * BeanTelligence — Interactive 60-FPS HiDPI 3D Extraction & Palate Observatory (`S16-3D-EXTRACTION-OBSERVATORY`)
 *
 * Custom 3D perspective/orbit matrix-projected HiDPI 2D `<canvas>` visualizer rendering
 * Extraction Yield (`X`) × Strength TDS% (`Z`) × Cup Enjoyment/Rating (`Y`) without opening
 * a second WebGL2 context (protecting mobile PowerVR/Pixel 11 Pro XL from `BT-066` context eviction!).
 *
 * Core Craft Invariants:
 * 1. 60-30-10 Deep Matte Forest (`#10261C` -> `#183628`) + Brushed Brass (`#F5BE4F` / `#C29240`)
 *    + Warm Cream (`#F6F3EC`) oscilloscope studio harmony — zero neon purple / AI slop.
 * 2. 3D Sculpted Translucent Sweet-Spot Mesa Prisms (SCA/Filter `18–22% EY × 1.15–1.45% TDS`,
 *    Liang Immersion ceiling `1.15–1.60%`, and optional Personal Sweet-Spot gold prism).
 * 3. Lit 3D Hexagonal Coffee Pillars crowned by solid Spun-Brass Diamonds (`◆`) for real
 *    DiFluid R2 TDS readings vs Open Ring Caps (`○`) for modeled physics, with collision-avoided
 *    readable Coffee Name callout flags (zero anonymous mystery dots!).
 * 4. Multi-Cup Overlapping Cluster Detection (`<= 18px`) + Interactive Radial Spiderfy Fan-Out
 *    with brass leader rays, satellite badges, hub-cycling, and persistent camera/zoom/cluster state
 *    that NEVER resets when `setData(...)` updates!
 */

export interface Lab3DBrewBeacon {
  readonly tastingId: string;
  readonly coffeeId: string;
  readonly coffeeName: string;
  readonly roaster: string;
  readonly tryNumber: number;
  readonly methodLabel: string;
  readonly dateLabel: string;
  readonly tdsPct: number;
  readonly eyPct: number;
  readonly isMeasured: boolean;
  readonly enjoyment0to100: number;
  readonly ratingStars: number | null;
  readonly cvaScore: number | null;
  readonly isGold: boolean;
  readonly accentHex: string;
  readonly zoneLabel: string;
}

export type LabExtractionDomainMode = 'filter_focus' | 'full_range';
export type LabExtractionDomainRequest = 'auto' | LabExtractionDomainMode;

export interface LabExtraction3DController {
  readonly canvas: HTMLCanvasElement;
  setData(params: {
    readonly beacons: readonly Lab3DBrewBeacon[];
    readonly selectedTastingId: string | null;
    readonly isEspressoDomain?: boolean;
    readonly domainMode?: LabExtractionDomainRequest;
    readonly personalSweetSpot?: {
      readonly minTdsPct: number;
      readonly maxTdsPct: number;
      readonly minEyPct: number;
      readonly maxEyPct: number;
    } | null;
  }): void;
  setZoom(zoom: number): void;
  getZoom(): number;
  setDomainMode?(mode: LabExtractionDomainRequest): void;
  getDomainMode?(): LabExtractionDomainMode;
  orbitBy(deltaYawDeg: number, deltaPitchDeg: number): void;
  resetCamera(): void;
  focusTasting(tastingId: string): void;
  dispose(): void;
}

interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface ProjectedPoint {
  readonly sx: number;
  readonly sy: number;
  readonly depth: number;
  readonly scale: number;
}

interface PersonalSweetSpotBounds {
  readonly minTdsPct: number;
  readonly maxTdsPct: number;
  readonly minEyPct: number;
  readonly maxEyPct: number;
}

interface ProjectedBeacon {
  readonly beacon: Lab3DBrewBeacon;
  readonly wx: number;
  readonly wy: number;
  readonly wz: number;
  readonly base: ProjectedPoint;
  readonly head: ProjectedPoint;
  readonly radiusPx: number;
  readonly isClampedHighTds: boolean;
  readonly isClampedLowTds: boolean;
}

interface ScreenCluster {
  readonly key: string;
  readonly members: ProjectedBeacon[];
  readonly hubX: number;
  readonly hubY: number;
  readonly depth: number;
}

interface SpiderfySatellite {
  readonly beacon: Lab3DBrewBeacon;
  readonly clusterIds: readonly string[];
  readonly sx: number;
  readonly sy: number;
  readonly hubX: number;
  readonly hubY: number;
  readonly pillX: number;
  readonly pillY: number;
  readonly pillW: number;
  readonly pillH: number;
  readonly label: string;
}

interface ScreenRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const DEFAULT_YAW = -0.58;
const DEFAULT_PITCH = 0.54;
const DEFAULT_ZOOM = 1.0;
const MIN_PITCH = 0.20;
const MAX_PITCH = 1.32;
const MIN_ZOOM = 1.0;
const MAX_ZOOM = 4.5;
const CLUSTER_RADIUS_PX = 18;

const FILTER_EY_MIN = 14;
const FILTER_EY_MAX = 26;
const FILTER_FOCUS_EY_MIN = 14;
const FILTER_FOCUS_EY_MAX = 25;
const FILTER_FOCUS_TDS_MIN = 1.0;
const FILTER_FOCUS_TDS_MAX = 1.85;
const FILTER_TDS_MIN = 0.8;
const FILTER_TDS_MAX = 2.2;
const ESPRESSO_TDS_MIN = 6.0;
const ESPRESSO_TDS_MAX = 14.0;

const STAGE_HALF_W = 1.28;
const STAGE_HALF_D = 1.18;
const MAX_PILLAR_Y = 1.12;
const MIN_PILLAR_Y = 0.14;

const FONT_UI = '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function parseHexColor(hex: string | undefined, fallback: readonly [number, number, number]): [number, number, number] {
  if (!hex) return [fallback[0], fallback[1], fallback[2]];
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const n = Number.parseInt(clean, 16);
    return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = Number.parseInt(clean[0] + clean[0], 16);
    const g = Number.parseInt(clean[1] + clean[1], 16);
    const b = Number.parseInt(clean[2] + clean[2], 16);
    return [r, g, b];
  }
  return [fallback[0], fallback[1], fallback[2]];
}

function rgbStr(r: number, g: number, b: number, a = 1): string {
  const cr = clamp(Math.round(r), 0, 255);
  const cg = clamp(Math.round(g), 0, 255);
  const cb = clamp(Math.round(b), 0, 255);
  return a >= 0.999 ? `rgb(${cr},${cg},${cb})` : `rgba(${cr},${cg},${cb},${a.toFixed(3)})`;
}

function shadeRgb(rgb: readonly [number, number, number], factor: number, lift = 0): [number, number, number] {
  return [
    clamp(rgb[0] * factor + lift, 0, 255),
    clamp(rgb[1] * factor + lift, 0, 255),
    clamp(rgb[2] * factor + lift, 0, 255),
  ];
}

function truncateName(name: string, maxLen: number): string {
  const trimmed = name.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, Math.max(4, maxLen - 1)).trimEnd()}…`;
}

function rectsOverlap(a: ScreenRect, b: ScreenRect, pad = 3): boolean {
  return !(
    a.x + a.w + pad < b.x ||
    b.x + b.w + pad < a.x ||
    a.y + a.h + pad < b.y ||
    b.y + b.h + pad < a.y
  );
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function distToSegmentSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-4) return (px - x1) ** 2 + (py - y1) ** 2;
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return (px - cx) ** 2 + (py - cy) ** 2;
}

function formatBeaconFlag(beacon: Lab3DBrewBeacon, compact: boolean, isClampedHighTds = false): string {
  const shortName = truncateName(beacon.coffeeName || 'Coffee', compact ? 13 : 17);
  const trySuffix = beacon.tryNumber > 0 ? ` #${beacon.tryNumber}` : '';
  if (isClampedHighTds && Number.isFinite(beacon.tdsPct)) {
    return `${shortName}${trySuffix} · ▲ ${beacon.tdsPct.toFixed(2)}%`;
  }
  if (beacon.isMeasured && Number.isFinite(beacon.tdsPct)) {
    return `${shortName}${trySuffix} · ${beacon.tdsPct.toFixed(2)}%`;
  }
  if (typeof beacon.ratingStars === 'number' && beacon.ratingStars > 0) {
    return `${shortName}${trySuffix} · ${beacon.ratingStars.toFixed(1)}★`;
  }
  return `${shortName}${trySuffix}`;
}

function formatSatelliteLabel(beacon: Lab3DBrewBeacon): string {
  const shortName = truncateName(beacon.coffeeName || 'Cup', 12);
  const tryTag = beacon.tryNumber > 0 ? `#${beacon.tryNumber}` : '';
  const scorePart =
    typeof beacon.ratingStars === 'number' && beacon.ratingStars > 0
      ? `${beacon.ratingStars.toFixed(1)}★`
      : typeof beacon.cvaScore === 'number' && beacon.cvaScore > 0
        ? `${Math.round(beacon.cvaScore)}`
        : `${Math.round(beacon.enjoyment0to100)}%`;
  const tdsPart = beacon.isMeasured ? ` · ${beacon.tdsPct.toFixed(2)}%` : '';
  const parts = [shortName, tryTag].filter(Boolean).join(' ');
  return `${parts} · ${scorePart}${tdsPart}`;
}

export function createLabExtraction3DCanvas(options: {
  readonly onSelectCluster: (tastingIds: readonly string[], primaryTastingId: string) => void;
}): LabExtraction3DController {
  const canvas = document.createElement('canvas');
  canvas.className = 'bt-lab-3d-observatory-canvas';
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.touchAction = 'none';
  canvas.style.cursor = 'grab';
  canvas.style.userSelect = 'none';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute(
    'aria-label',
    'Interactive 3D Extraction Yield, TDS Strength, and Enjoyment Coffee Observatory. Drag to orbit, pinch or scroll to zoom, tap any coffee pillar or cluster badge to inspect.',
  );

  const ctx = canvas.getContext('2d');

  // Persistent data & selection state (setData NEVER resets camera or zoom!)
  let beacons: readonly Lab3DBrewBeacon[] = [];
  let selectedTastingId: string | null = null;
  let isEspressoDomain = false;
  let requestedDomainMode: LabExtractionDomainRequest = 'auto';
  let personalSweetSpot: PersonalSweetSpotBounds | null = null;

  // Persistent 3D camera state (animated + target for silky critically damped motion)
  let yaw = DEFAULT_YAW;
  let targetYaw = DEFAULT_YAW;
  let pitch = DEFAULT_PITCH;
  let targetPitch = DEFAULT_PITCH;
  let zoom = DEFAULT_ZOOM;
  let targetZoom = DEFAULT_ZOOM;
  let focusX = 0;
  let targetFocusX = 0;
  let focusZ = 0;
  let targetFocusZ = 0;

  // Persistent Spiderfy cluster expansion state (keyed by sorted tastingId set so data updates preserve fan-out!)
  let expandedClusterIds: readonly string[] | null = null;
  let hoveredTastingId: string | null = null;
  let hoveredClusterKey: string | null = null;

  // Viewport & sizing state
  let cssWidth = 640;
  let cssHeight = 380;
  let dpr = 1;
  let disposed = false;
  let rafId: number | null = null;
  let lastFrameMs = 0;
  let pulsePhase = 0;

  // Cached hit-test primitives from the most recent frame
  let lastProjectedBeacons: ProjectedBeacon[] = [];
  let lastClusters: ScreenCluster[] = [];
  let lastSatellites: SpiderfySatellite[] = [];

  // Multi-touch / mouse gesture state
  const activePointers = new Map<number, { x: number; y: number }>();
  let dragStartPointerId: number | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragLastX = 0;
  let dragLastY = 0;
  let dragStartMs = 0;
  let dragMovedPx = 0;
  let pinchStartDist = 0;
  let pinchStartZoom = 1;

  const prefersReducedMotion = (): boolean =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const resolveDomainMode = (): LabExtractionDomainMode => {
    if (isEspressoDomain) return 'full_range';
    if (requestedDomainMode === 'filter_focus' || requestedDomainMode === 'full_range') {
      return requestedDomainMode;
    }
    let validCount = 0;
    let focusCount = 0;
    for (let i = 0; i < beacons.length; i++) {
      const tds = beacons[i].tdsPct;
      if (!Number.isFinite(tds)) continue;
      validCount += 1;
      if (tds <= FILTER_FOCUS_TDS_MAX) focusCount += 1;
    }
    if (validCount === 0) return 'filter_focus';
    return focusCount / validCount >= 0.65 ? 'filter_focus' : 'full_range';
  };

  const getEyDomain = (): { readonly min: number; readonly max: number } => {
    if (!isEspressoDomain && resolveDomainMode() === 'filter_focus') {
      return { min: FILTER_FOCUS_EY_MIN, max: FILTER_FOCUS_EY_MAX };
    }
    return { min: FILTER_EY_MIN, max: FILTER_EY_MAX };
  };

  const getTdsDomain = (): { readonly min: number; readonly max: number } => {
    if (isEspressoDomain) {
      return { min: ESPRESSO_TDS_MIN, max: ESPRESSO_TDS_MAX };
    }
    if (resolveDomainMode() === 'filter_focus') {
      return { min: FILTER_FOCUS_TDS_MIN, max: FILTER_FOCUS_TDS_MAX };
    }
    let maxBeaconTds = FILTER_TDS_MIN;
    for (let i = 0; i < beacons.length; i++) {
      const tds = beacons[i].tdsPct;
      if (Number.isFinite(tds) && tds <= 5.5 && tds > maxBeaconTds) {
        maxBeaconTds = tds;
      }
    }
    const dynamicMax = Math.max(
      FILTER_TDS_MAX,
      Math.min(5.5, Math.ceil(maxBeaconTds * 1.12 * 5) / 5),
    );
    return { min: FILTER_TDS_MIN, max: dynamicMax };
  };

  const buildFilterTdsTicks = (minTds: number, maxTds: number): number[] => {
    if (Math.abs(minTds - FILTER_FOCUS_TDS_MIN) < 1e-4 && Math.abs(maxTds - FILTER_FOCUS_TDS_MAX) < 1e-4) {
      return [1.0, 1.2, 1.4, 1.6, 1.85];
    }
    const step = maxTds <= 2.25 ? 0.2 : maxTds <= 3.65 ? 0.4 : 0.8;
    const ticks: number[] = [];
    for (let v = minTds; v <= maxTds + 1e-6; v += step) {
      ticks.push(Math.round(v * 10) / 10);
    }
    const last = ticks[ticks.length - 1] ?? minTds;
    if (maxTds - last >= step * 0.45) {
      ticks.push(Math.round(maxTds * 10) / 10);
    }
    return ticks;
  };

  const eyToWorldX = (eyPct: number): number => {
    const dom = getEyDomain();
    const t = clamp((eyPct - dom.min) / Math.max(0.01, dom.max - dom.min), 0, 1);
    return (t * 2 - 1) * STAGE_HALF_W;
  };

  const tdsToWorldZ = (tdsPct: number): number => {
    const dom = getTdsDomain();
    const t = clamp((tdsPct - dom.min) / Math.max(0.01, dom.max - dom.min), 0, 1);
    // Low TDS (Light/Tea) toward rear (-Z), High TDS (Heavy/Syrupy) toward front (+Z)
    return (t * 2 - 1) * STAGE_HALF_D;
  };

  const enjoymentToWorldY = (enjoyment0to100: number): number => {
    const t = clamp(enjoyment0to100 / 100, 0, 1);
    return MIN_PILLAR_Y + Math.pow(t, 1.08) * (MAX_PILLAR_Y - MIN_PILLAR_Y);
  };

  const projectPoint = (wx: number, wy: number, wz: number): ProjectedPoint => {
    const rx0 = wx - focusX;
    const ry0 = wy - 0.34;
    const rz0 = wz - focusZ;

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const x1 = rx0 * cosY - rz0 * sinY;
    const z1 = rx0 * sinY + rz0 * cosY;

    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const y2 = ry0 * cosP - z1 * sinP;
    const z2 = ry0 * sinP + z1 * cosP;

    const camDist = 5.35;
    const zCam = Math.max(1.25, camDist - z2);
    const minDim = Math.min(cssWidth * 0.90, cssHeight * 1.06);
    const focal = minDim * 1.18 * zoom;
    const persp = focal / zCam;

    return {
      sx: cssWidth * 0.5 + x1 * persp,
      sy: cssHeight * 0.52 - y2 * persp,
      depth: zCam,
      scale: persp,
    };
  };

  const syncCanvasSize = (): boolean => {
    const rect = canvas.getBoundingClientRect();
    const nextW = Math.max(240, Math.round(rect.width || canvas.clientWidth || 640));
    const nextH = Math.max(240, Math.round(rect.height || canvas.clientHeight || 380));
    const nextDpr = Math.min(
      typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio)
        ? Math.max(1, window.devicePixelRatio)
        : 1,
      2.5,
    );
    const targetPixW = Math.round(nextW * nextDpr);
    const targetPixH = Math.round(nextH * nextDpr);
    if (
      nextW === cssWidth &&
      nextH === cssHeight &&
      nextDpr === dpr &&
      canvas.width === targetPixW &&
      canvas.height === targetPixH
    ) {
      return false;
    }
    cssWidth = nextW;
    cssHeight = nextH;
    dpr = nextDpr;
    canvas.width = targetPixW;
    canvas.height = targetPixH;
    return true;
  };

  const isCameraAnimating = (): boolean => {
    if (prefersReducedMotion()) return false;
    return (
      Math.abs(targetYaw - yaw) > 0.0008 ||
      Math.abs(targetPitch - pitch) > 0.0008 ||
      Math.abs(targetZoom - zoom) > 0.002 ||
      Math.abs(targetFocusX - focusX) > 0.001 ||
      Math.abs(targetFocusZ - focusZ) > 0.001
    );
  };

  const scheduleRender = (): void => {
    if (disposed || rafId !== null) return;
    if (typeof requestAnimationFrame !== 'function') {
      renderFrame(0);
      return;
    }
    rafId = requestAnimationFrame((nowMs) => {
      rafId = null;
      if (disposed) return;
      const dtSec = lastFrameMs > 0 ? clamp((nowMs - lastFrameMs) / 1000, 0.001, 0.05) : 0.016;
      lastFrameMs = nowMs;
      renderFrame(dtSec);
      if (isCameraAnimating()) {
        scheduleRender();
      } else {
        lastFrameMs = 0;
      }
    });
  };

  const drawPolygon = (
    c: CanvasRenderingContext2D,
    pts: readonly ProjectedPoint[],
    fill?: string,
    stroke?: string,
    lineWidth = 1,
    dashed = false,
  ): void => {
    if (pts.length < 3) return;
    c.beginPath();
    c.moveTo(pts[0].sx, pts[0].sy);
    for (let i = 1; i < pts.length; i++) {
      c.lineTo(pts[i].sx, pts[i].sy);
    }
    c.closePath();
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.save();
      if (dashed) c.setLineDash([5, 4]);
      c.strokeStyle = stroke;
      c.lineWidth = lineWidth;
      c.lineJoin = 'round';
      c.stroke();
      c.restore();
    }
  };

  const draw3DPrism = (
    c: CanvasRenderingContext2D,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    yBottom: number,
    yTop: number,
    styles: {
      readonly topFill: string;
      readonly sideFillA: string;
      readonly sideFillB: string;
      readonly edgeStroke: string;
      readonly edgeWidth?: number;
      readonly dashed?: boolean;
      readonly label?: string;
      readonly labelColor?: string;
      readonly labelAnchor?: 'center' | 'front-left' | 'front-right';
    },
  ): void => {
    const b0 = projectPoint(minX, yBottom, minZ);
    const b1 = projectPoint(maxX, yBottom, minZ);
    const b2 = projectPoint(maxX, yBottom, maxZ);
    const b3 = projectPoint(minX, yBottom, maxZ);
    const t0 = projectPoint(minX, yTop, minZ);
    const t1 = projectPoint(maxX, yTop, minZ);
    const t2 = projectPoint(maxX, yTop, maxZ);
    const t3 = projectPoint(minX, yTop, maxZ);

    const sides: Array<{
      readonly pts: readonly ProjectedPoint[];
      readonly depth: number;
      readonly fill: string;
    }> = [
      { pts: [b0, b1, t1, t0], depth: (b0.depth + b1.depth + t1.depth + t0.depth) * 0.25, fill: styles.sideFillA },
      { pts: [b1, b2, t2, t1], depth: (b1.depth + b2.depth + t2.depth + t1.depth) * 0.25, fill: styles.sideFillB },
      { pts: [b2, b3, t3, t2], depth: (b2.depth + b3.depth + t3.depth + t2.depth) * 0.25, fill: styles.sideFillA },
      { pts: [b3, b0, t0, t3], depth: (b3.depth + b0.depth + t0.depth + t3.depth) * 0.25, fill: styles.sideFillB },
    ];
    sides.sort((a, b) => b.depth - a.depth);

    const ew = styles.edgeWidth ?? 1.2;
    for (let i = 0; i < sides.length; i++) {
      drawPolygon(c, sides[i].pts, sides[i].fill, styles.edgeStroke, ew * 0.72, styles.dashed);
    }
    drawPolygon(c, [t0, t1, t2, t3], styles.topFill, styles.edgeStroke, ew, styles.dashed);

    if (styles.label) {
      const lx =
        styles.labelAnchor === 'front-left'
          ? minX + (maxX - minX) * 0.26
          : styles.labelAnchor === 'front-right'
            ? minX + (maxX - minX) * 0.76
            : (minX + maxX) * 0.5;
      const lz =
        styles.labelAnchor === 'front-left'
          ? minZ + (maxZ - minZ) * 0.84
          : styles.labelAnchor === 'front-right'
            ? minZ + (maxZ - minZ) * 0.18
            : (minZ + maxZ) * 0.5;
      const center = projectPoint(lx, yTop + 0.015, lz);
      c.save();
      c.font = `700 ${cssWidth < 460 ? 9.5 : 10.5}px ${FONT_UI}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = styles.labelColor ?? '#86E2B0';
      c.shadowColor = 'rgba(7, 18, 13, 0.92)';
      c.shadowBlur = 6;
      c.fillText(styles.label, center.sx, center.sy);
      c.restore();
    }
  };

  const drawHexPillar = (
    c: CanvasRenderingContext2D,
    pb: ProjectedBeacon,
    isSelected: boolean,
    isHovered: boolean,
  ): void => {
    const { beacon, wx, wy, wz, base, head } = pb;
    const baseRgb = beacon.isGold
      ? ([245, 190, 79] as const)
      : parseHexColor(beacon.accentHex, [200, 75, 40]);

    const hexR = isSelected ? 0.068 : beacon.isGold ? 0.058 : 0.050;
    const sides = 6;
    const bottomPts: ProjectedPoint[] = [];
    const topPts: ProjectedPoint[] = [];
    const faceNormals: Vec3[] = [];

    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + Math.PI / 6;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      bottomPts.push(projectPoint(wx + ca * hexR, 0.004, wz + sa * hexR));
      topPts.push(projectPoint(wx + ca * hexR, wy, wz + sa * hexR));
      const midA = a + Math.PI / sides;
      faceNormals.push({ x: Math.cos(midA), y: 0.15, z: Math.sin(midA) });
    }

    // Soft grounded base halo + selection floor pulse ring
    const shadowRx = Math.max(5.5, hexR * base.scale * 1.48);
    const shadowRy = Math.max(3.2, shadowRx * Math.sin(pitch) * 0.88);
    c.save();
    c.beginPath();
    c.ellipse(base.sx, base.sy, shadowRx, shadowRy, 0, 0, Math.PI * 2);
    c.fillStyle = 'rgba(5, 14, 10, 0.48)';
    c.fill();
    if (isSelected || isHovered || beacon.isGold) {
      c.beginPath();
      c.ellipse(
        base.sx,
        base.sy,
        shadowRx * (isSelected ? 1.55 : 1.25),
        shadowRy * (isSelected ? 1.55 : 1.25),
        0,
        0,
        Math.PI * 2,
      );
      c.strokeStyle = isSelected
        ? '#F5BE4F'
        : beacon.isGold
          ? 'rgba(245, 190, 79, 0.65)'
          : 'rgba(246, 243, 236, 0.55)';
      c.lineWidth = isSelected ? 2.0 : 1.25;
      c.stroke();
    }
    c.restore();

    // Directional studio key lighting on 6 hexagonal faces (warm key from upper-right-front)
    const keyDir = { x: 0.58, y: 0.65, z: 0.49 };
    const faces: Array<{ readonly idx: number; readonly depth: number }> = [];
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      const d = (bottomPts[i].depth + bottomPts[next].depth + topPts[i].depth + topPts[next].depth) * 0.25;
      faces.push({ idx: i, depth: d });
    }
    faces.sort((a, b) => b.depth - a.depth);

    for (let f = 0; f < faces.length; f++) {
      const i = faces[f].idx;
      const next = (i + 1) % sides;
      const n = faceNormals[i];
      const ndl = clamp(n.x * keyDir.x + n.y * keyDir.y + n.z * keyDir.z, -1, 1);
      const shade = 0.54 + (ndl * 0.5 + 0.5) * 0.58;
      const lit = shadeRgb(baseRgb, shade, isSelected ? 26 : isHovered ? 16 : 4);
      const grad = c.createLinearGradient(topPts[i].sx, topPts[i].sy, bottomPts[i].sx, bottomPts[i].sy);
      grad.addColorStop(0, rgbStr(lit[0], lit[1], lit[2], 0.96));
      grad.addColorStop(1, rgbStr(lit[0] * 0.56, lit[1] * 0.58, lit[2] * 0.56, 0.92));

      c.beginPath();
      c.moveTo(bottomPts[i].sx, bottomPts[i].sy);
      c.lineTo(bottomPts[next].sx, bottomPts[next].sy);
      c.lineTo(topPts[next].sx, topPts[next].sy);
      c.lineTo(topPts[i].sx, topPts[i].sy);
      c.closePath();
      c.fillStyle = grad;
      c.fill();
      c.strokeStyle = isSelected
        ? 'rgba(245, 190, 79, 0.72)'
        : 'rgba(16, 38, 28, 0.36)';
      c.lineWidth = isSelected ? 1.15 : 0.75;
      c.stroke();
    }

    // Hexagonal cap top face
    const capLit = shadeRgb(baseRgb, 1.14, 24);
    drawPolygon(
      c,
      topPts,
      rgbStr(capLit[0], capLit[1], capLit[2], 0.98),
      isSelected ? '#FFF4D2' : 'rgba(255, 246, 224, 0.55)',
      isSelected ? 1.6 : 0.9,
    );

    // Crown: Solid Spun-Brass Diamond Prism (`◆`) for DiFluid Measured TDS vs Open Ring Cap (`○`) for Modeled
    const crownR = Math.max(5.2, Math.min(11.5, pb.radiusPx * (isSelected ? 1.24 : 1.0)));
    c.save();
    if (beacon.isMeasured) {
      // Solid 3D faceted spun-brass diamond prism perched cleanly atop the column
      const cy = head.sy - crownR * 0.65;
      c.beginPath();
      c.moveTo(head.sx, cy - crownR * 1.12);
      c.lineTo(head.sx + crownR * 0.92, cy);
      c.lineTo(head.sx, cy + crownR * 0.85);
      c.lineTo(head.sx - crownR * 0.92, cy);
      c.closePath();
      const dGrad = c.createLinearGradient(head.sx - crownR, cy - crownR, head.sx + crownR, cy + crownR);
      dGrad.addColorStop(0, '#FFF2C2');
      dGrad.addColorStop(0.45, '#F5BE4F');
      dGrad.addColorStop(1, '#B37B22');
      c.fillStyle = dGrad;
      c.fill();
      c.strokeStyle = isSelected ? '#FFFFFF' : '#2C1B09';
      c.lineWidth = isSelected ? 1.7 : 1.15;
      c.stroke();

      // Facet glint crease
      c.beginPath();
      c.moveTo(head.sx, cy - crownR * 1.12);
      c.lineTo(head.sx + crownR * 0.12, cy + crownR * 0.85);
      c.strokeStyle = 'rgba(255, 250, 232, 0.65)';
      c.lineWidth = 0.9;
      c.stroke();
    } else {
      // Crisp Open Ring Cap (`○`) for physics-modeled brews
      const cy = head.sy - crownR * 0.45;
      c.beginPath();
      c.arc(head.sx, cy, crownR * 0.72, 0, Math.PI * 2);
      c.fillStyle = '#10261C';
      c.fill();
      c.strokeStyle = isSelected ? '#FFF4D2' : beacon.isGold ? '#F5BE4F' : '#F6F3EC';
      c.lineWidth = isSelected ? 2.5 : 2.0;
      c.stroke();
    }
    c.restore();
  };

  const drawSelectedCrosshairLines = (c: CanvasRenderingContext2D, pb: ProjectedBeacon): void => {
    const xBack = projectPoint(pb.wx, 0.006, -STAGE_HALF_D);
    const xFront = projectPoint(pb.wx, 0.006, STAGE_HALF_D);
    const zLeft = projectPoint(-STAGE_HALF_W, 0.006, pb.wz);
    const zRight = projectPoint(STAGE_HALF_W, 0.006, pb.wz);

    c.save();
    c.setLineDash([4, 4]);
    c.strokeStyle = 'rgba(245, 190, 79, 0.65)';
    c.lineWidth = 1.25;
    c.beginPath();
    c.moveTo(xBack.sx, xBack.sy);
    c.lineTo(xFront.sx, xFront.sy);
    c.moveTo(zLeft.sx, zLeft.sy);
    c.lineTo(zRight.sx, zRight.sy);
    c.stroke();
    c.setLineDash([]);
    c.restore();
  };

  const drawSelectedCrosshairChips = (
    c: CanvasRenderingContext2D,
    pb: ProjectedBeacon,
    occupiedRects: ScreenRect[],
  ): void => {
    const xFront = projectPoint(pb.wx, 0.006, STAGE_HALF_D);
    const zLeft = projectPoint(-STAGE_HALF_W, 0.006, pb.wz);

    const eyBadge = `${pb.beacon.eyPct.toFixed(1)}% EY`;
    const tdsBadge = pb.isClampedHighTds
      ? `▲ ${pb.beacon.tdsPct.toFixed(2)}% TDS`
      : pb.isClampedLowTds
        ? `▼ ${pb.beacon.tdsPct.toFixed(2)}% TDS`
        : `${pb.beacon.tdsPct.toFixed(2)}% TDS`;

    c.save();
    c.font = `700 10px ${FONT_MONO}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';

    const drawMiniChip = (x: number, y: number, text: string): void => {
      const tw = c.measureText(text).width + 10;
      const th = 16;
      const cx = clamp(x, tw * 0.5 + 8, cssWidth - tw * 0.5 - 8);
      // Stay cleanly below the 30px top legend AND clearly above the clamped bottom EY axis title!
      const cy = clamp(y, th * 0.5 + 32, cssHeight - th * 0.5 - 30);
      drawRoundedRectPath(c, cx - tw * 0.5, cy - th * 0.5, tw, th, 4);
      c.fillStyle = 'rgba(16, 38, 28, 0.96)';
      c.fill();
      c.strokeStyle = '#F5BE4F';
      c.lineWidth = 1.1;
      c.stroke();
      c.fillStyle = '#F5BE4F';
      c.fillText(text, cx, cy + 0.5);
      occupiedRects.push({ x: cx - tw * 0.5, y: cy - th * 0.5, w: tw, h: th });
    };

    // Place EY chip inboard along front edge and TDS chip on the wide-open left rim (opposite right-hand TDS ticks!)
    drawMiniChip(xFront.sx, xFront.sy - 12, eyBadge);
    drawMiniChip(zLeft.sx - 22, zLeft.sy - 2, tdsBadge);
    c.restore();
  };

  const buildClusters = (projected: readonly ProjectedBeacon[]): ScreenCluster[] => {
    const used = new Uint8Array(projected.length);
    const clusters: ScreenCluster[] = [];

    for (let i = 0; i < projected.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const seed = projected[i];
      const members: ProjectedBeacon[] = [seed];

      for (let j = i + 1; j < projected.length; j++) {
        if (used[j]) continue;
        const cand = projected[j];
        const headDx = cand.head.sx - seed.head.sx;
        const headDy = cand.head.sy - seed.head.sy;
        const baseDx = cand.base.sx - seed.base.sx;
        const baseDy = cand.base.sy - seed.base.sy;
        const headClose = headDx * headDx + headDy * headDy <= CLUSTER_RADIUS_PX * CLUSTER_RADIUS_PX;
        const baseStacked = baseDx * baseDx + baseDy * baseDy <= 14 * 14;
        if (headClose || baseStacked) {
          used[j] = 1;
          members.push(cand);
        }
      }

      // Deterministic ordering inside clusters: measured/gold/highest-enjoyment first, then tryNumber asc
      members.sort((a, b) => {
        if (a.beacon.isGold !== b.beacon.isGold) return a.beacon.isGold ? -1 : 1;
        if (a.beacon.isMeasured !== b.beacon.isMeasured) return a.beacon.isMeasured ? -1 : 1;
        if (b.beacon.enjoyment0to100 !== a.beacon.enjoyment0to100) {
          return b.beacon.enjoyment0to100 - a.beacon.enjoyment0to100;
        }
        return a.beacon.tryNumber - b.beacon.tryNumber;
      });

      let sumX = 0;
      let sumY = 0;
      let minDepth = Infinity;
      for (const m of members) {
        sumX += m.head.sx;
        sumY += m.head.sy;
        if (m.head.depth < minDepth) minDepth = m.head.depth;
      }
      const key = members
        .map((m) => m.beacon.tastingId)
        .slice()
        .sort()
        .join('|');
      clusters.push({
        key,
        members,
        hubX: sumX / members.length,
        hubY: sumY / members.length,
        depth: minDepth,
      });
    }
    return clusters;
  };

  const findExpandedCluster = (clusters: readonly ScreenCluster[]): ScreenCluster | null => {
    if (!expandedClusterIds || expandedClusterIds.length < 2) return null;
    const expandedSet = new Set(expandedClusterIds);
    let best: ScreenCluster | null = null;
    let bestOverlap = 0;
    for (const cl of clusters) {
      if (cl.members.length < 2) continue;
      let overlap = 0;
      for (const m of cl.members) {
        if (expandedSet.has(m.beacon.tastingId)) overlap += 1;
      }
      if (overlap >= 2 && overlap > bestOverlap) {
        bestOverlap = overlap;
        best = cl;
      }
    }
    return best;
  };

  const renderFrame = (dtSec: number): void => {
    if (!ctx || disposed) return;
    syncCanvasSize();

    // Critically damped spring camera integration
    if (prefersReducedMotion() || dtSec <= 0) {
      yaw = targetYaw;
      pitch = targetPitch;
      zoom = targetZoom;
      focusX = targetFocusX;
      focusZ = targetFocusZ;
    } else {
      const k = 1 - Math.exp(-11.5 * dtSec);
      yaw += (targetYaw - yaw) * k;
      pitch += (targetPitch - pitch) * k;
      zoom += (targetZoom - zoom) * k;
      focusX += (targetFocusX - focusX) * k;
      focusZ += (targetFocusZ - focusZ) * k;
      pulsePhase += dtSec * 2.4;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Deep Matte Forest Oscilloscope Stage Backdrop (60-30-10 warm studio spotlight, zero neon!)
    const bgGrad = ctx.createRadialGradient(
      cssWidth * 0.5,
      cssHeight * 0.44,
      Math.min(cssWidth, cssHeight) * 0.08,
      cssWidth * 0.5,
      cssHeight * 0.5,
      Math.max(cssWidth, cssHeight) * 0.78,
    );
    bgGrad.addColorStop(0, '#1B3C2D');
    bgGrad.addColorStop(0.56, '#12291E');
    bgGrad.addColorStop(1, '#0B1A13');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cssWidth, cssHeight);

    // Subtle machined brass corner reticle hairlines framing the instrument viewport
    ctx.strokeStyle = 'rgba(245, 190, 79, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(6.5, 6.5, cssWidth - 13, cssHeight - 13);

    // 2. Sculpted 3D Oscilloscope Deck Plinth (`y = -0.075 .. 0`)
    draw3DPrism(ctx, -STAGE_HALF_W, STAGE_HALF_W, -STAGE_HALF_D, STAGE_HALF_D, -0.075, 0, {
      topFill: 'rgba(20, 46, 35, 0.94)',
      sideFillA: 'rgba(13, 30, 22, 0.98)',
      sideFillB: 'rgba(28, 55, 42, 0.96)',
      edgeStroke: 'rgba(245, 190, 79, 0.34)',
      edgeWidth: 1.15,
    });

    // 3. Calibrated Machined-Brass Floor Grid (EY × TDS)
    const activeDomainMode = resolveDomainMode();
    const isFilterFocus = !isEspressoDomain && activeDomainMode === 'filter_focus';
    const eyDom = getEyDomain();
    const dom = getTdsDomain();
    const eyTicks = isFilterFocus
      ? [14, 16, 18, 20, 22, 24, 25]
      : [14, 16, 18, 20, 22, 24, 26];
    const tdsTicks = isEspressoDomain
      ? [6, 8, 10, 12, 14]
      : buildFilterTdsTicks(dom.min, dom.max);

    ctx.save();
    for (const ey of eyTicks) {
      const x = eyToWorldX(ey);
      const isSweetEdge = ey === 18 || ey === 22;
      const p0 = projectPoint(x, 0.002, -STAGE_HALF_D);
      const p1 = projectPoint(x, 0.002, STAGE_HALF_D);
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.strokeStyle = isSweetEdge ? 'rgba(245, 190, 79, 0.34)' : 'rgba(245, 190, 79, 0.16)';
      ctx.lineWidth = isSweetEdge ? 1.2 : 0.85;
      ctx.stroke();
    }
    for (const tds of tdsTicks) {
      const z = tdsToWorldZ(tds);
      const p0 = projectPoint(-STAGE_HALF_W, 0.002, z);
      const p1 = projectPoint(STAGE_HALF_W, 0.002, z);
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.strokeStyle = 'rgba(245, 190, 79, 0.16)';
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }
    ctx.restore();

    // 4. Sculpted 3D Raised Glass/Jade Sweet-Spot Mesa Prisms
    const scaMinX = eyToWorldX(18);
    const scaMaxX = eyToWorldX(22);
    const scaMinZ = tdsToWorldZ(isEspressoDomain ? 8.0 : 1.15);
    const scaMaxZ = tdsToWorldZ(isEspressoDomain ? 12.0 : 1.45);

    if (!isEspressoDomain) {
      // Subtle Liang Immersion Mesa ceiling (`18–22% EY × 1.15–1.60% TDS`)
      const liangMaxZ = tdsToWorldZ(1.60);
      draw3DPrism(ctx, scaMinX, scaMaxX, scaMinZ, liangMaxZ, 0.002, 0.048, {
        topFill: 'rgba(245, 190, 79, 0.08)',
        sideFillA: 'rgba(245, 190, 79, 0.06)',
        sideFillB: 'rgba(245, 190, 79, 0.09)',
        edgeStroke: 'rgba(245, 190, 79, 0.44)',
        edgeWidth: 1.0,
        dashed: true,
      });
    }

    // Pre-project beacons so we know whether floor mesa centers / corners are clear of pillar occlusion
    const projected: ProjectedBeacon[] = beacons.map((beacon) => {
      const isClampedHighTds = isFilterFocus && beacon.tdsPct > dom.max + 1e-4;
      const isClampedLowTds = isFilterFocus && beacon.tdsPct < dom.min - 1e-4;
      const wx = eyToWorldX(beacon.eyPct);
      const wy = enjoymentToWorldY(beacon.enjoyment0to100);
      const wz = tdsToWorldZ(beacon.tdsPct);
      const base = projectPoint(wx, 0.004, wz);
      const head = projectPoint(wx, wy, wz);
      const radiusPx = clamp(0.055 * head.scale, 5.5, 14);
      return {
        beacon,
        wx,
        wy,
        wz,
        base,
        head,
        radiusPx,
        isClampedHighTds,
        isClampedLowTds,
      };
    });

    // Highlight the front concentrate rail subtly when Filter Focus clamps >1.85% concentrate brews
    if (isFilterFocus && projected.some((p) => p.isClampedHighTds)) {
      const r0 = projectPoint(-STAGE_HALF_W, 0.005, STAGE_HALF_D);
      const r1 = projectPoint(STAGE_HALF_W, 0.005, STAGE_HALF_D);
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(r0.sx, r0.sy);
      ctx.lineTo(r1.sx, r1.sy);
      ctx.strokeStyle = 'rgba(245, 190, 79, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }

    const isMesaLabelOccluded = (lx: number, ly: number, lz: number): boolean => {
      const lp = projectPoint(lx, ly, lz);
      return projected.some(
        (pb) => distToSegmentSq(lp.sx, lp.sy, pb.base.sx, pb.base.sy, pb.head.sx, pb.head.sy) < 34 * 34,
      );
    };

    const scaCenterOccluded = isMesaLabelOccluded(
      (scaMinX + scaMaxX) * 0.5,
      0.10,
      (scaMinZ + scaMaxZ) * 0.5,
    );

    // Core SCA / Filter Sweet-Spot Translucent Jade Mesa Prism (floor text only when open & unoccluded; always shown in legend!)
    draw3DPrism(ctx, scaMinX, scaMaxX, scaMinZ, scaMaxZ, 0.002, 0.088, {
      topFill: 'rgba(77, 158, 114, 0.28)',
      sideFillA: 'rgba(54, 128, 89, 0.24)',
      sideFillB: 'rgba(77, 158, 114, 0.32)',
      edgeStroke: '#4D9E72',
      edgeWidth: 1.45,
      label: scaCenterOccluded ? undefined : 'SWEET SPOT',
      labelColor: '#9BE9BE',
      labelAnchor: 'center',
    });

    // Optional User Personal Sweet-Spot Gold Prism
    let hasPersonalSweetSpot = false;
    if (
      personalSweetSpot &&
      Number.isFinite(personalSweetSpot.minEyPct) &&
      Number.isFinite(personalSweetSpot.maxEyPct) &&
      Number.isFinite(personalSweetSpot.minTdsPct) &&
      Number.isFinite(personalSweetSpot.maxTdsPct)
    ) {
      const pMinX = eyToWorldX(Math.min(personalSweetSpot.minEyPct, personalSweetSpot.maxEyPct));
      const pMaxX = eyToWorldX(Math.max(personalSweetSpot.minEyPct, personalSweetSpot.maxEyPct));
      const pMinZ = tdsToWorldZ(Math.min(personalSweetSpot.minTdsPct, personalSweetSpot.maxTdsPct));
      const pMaxZ = tdsToWorldZ(Math.max(personalSweetSpot.minTdsPct, personalSweetSpot.maxTdsPct));
      if (Math.abs(pMaxX - pMinX) > 0.02 && Math.abs(pMaxZ - pMinZ) > 0.02) {
        hasPersonalSweetSpot = true;
        const palateOccluded = isMesaLabelOccluded(
          (pMinX + pMaxX) * 0.5,
          0.13,
          (pMinZ + pMaxZ) * 0.5,
        );
        draw3DPrism(ctx, pMinX, pMaxX, pMinZ, pMaxZ, 0.006, 0.122, {
          topFill: 'rgba(245, 190, 79, 0.18)',
          sideFillA: 'rgba(245, 190, 79, 0.14)',
          sideFillB: 'rgba(245, 190, 79, 0.22)',
          edgeStroke: '#F5BE4F',
          edgeWidth: 1.65,
          label: palateOccluded ? undefined : 'YOUR PALATE',
          labelColor: '#FFE099',
          labelAnchor: 'center',
        });
      }
    }

    // 5 & 6. Axis Tick Readouts, Outer-Perimeter Floor Quadrant Labels & Zoom-Safe Clamped Axis Titles
    const compactViewport = cssWidth < 460;
    const deckCenterPt = projectPoint(0, 0, 0);
    const axisTitleRects: ScreenRect[] = [];
    const tickLabelRects: ScreenRect[] = [];
    const deferredAxisTitles: Array<() => void> = [];
    const queueClampedAxisTitle = (
      rawX: number,
      rawY: number,
      text: string,
      align: 'center' | 'left',
      padX = 12,
      padTop = 36,
      padBottom = 12,
    ): ScreenRect => {
      ctx.font = `700 ${compactViewport ? 10 : 11}px ${FONT_UI}`;
      const tw = ctx.measureText(text).width;
      const th = 16;
      const clampedY = clamp(rawY, padTop, cssHeight - padBottom);
      const clampedX =
        align === 'center'
          ? clamp(rawX, padX + tw * 0.5, cssWidth - padX - tw * 0.5)
          : clamp(rawX, padX, cssWidth - padX - tw);
      const boxLeft = align === 'center' ? clampedX - tw * 0.5 - 5 : clampedX - 5;
      const boxTop = clampedY - th * 0.5;
      const boxW = tw + 10;
      const wasClamped = Math.abs(clampedX - rawX) > 2 || Math.abs(clampedY - rawY) > 2;
      const rect: ScreenRect = { x: boxLeft, y: boxTop, w: boxW, h: th };
      axisTitleRects.push(rect);
      deferredAxisTitles.push(() => {
        ctx.save();
        ctx.font = `700 ${compactViewport ? 10 : 11}px ${FONT_UI}`;
        if (wasClamped || zoom >= 1.35) {
          drawRoundedRectPath(ctx, boxLeft, boxTop, boxW, th, 4);
          ctx.fillStyle = 'rgba(11, 26, 19, 0.90)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(245, 190, 79, 0.36)';
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }
        ctx.textAlign = align;
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#F5BE4F';
        ctx.fillText(text, clampedX, clampedY + 0.5);
        ctx.restore();
      });
      return rect;
    };

    ctx.save();
    ctx.font = `600 ${compactViewport ? 10 : 11}px ${FONT_MONO}`;
    ctx.fillStyle = 'rgba(246, 243, 236, 0.82)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ey of eyTicks) {
      if (compactViewport) {
        const keepOnMobile =
          ey === eyDom.min || ey === 18 || ey === 22 || ey === eyDom.max;
        if (!keepOnMobile) continue;
      }
      const p = projectPoint(eyToWorldX(ey), 0.0, STAGE_HALF_D + 0.13);
      if (p.sx < 18 || p.sx > cssWidth - 18 || p.sy < 34 || p.sy > cssHeight - 24) continue;
      const label = `${ey}%`;
      const tw = ctx.measureText(label).width;
      ctx.fillText(label, p.sx, p.sy);
      tickLabelRects.push({ x: p.sx - tw * 0.5 - 3, y: p.sy - 8, w: tw + 6, h: 16 });
    }

    // EY Axis Title — clamped strictly inside viewport bounds at ALL zoom levels (1.0× / 2.0× / 3.5×)
    const eyTitlePt = projectPoint(0.14, -0.05, STAGE_HALF_D + (compactViewport ? 0.40 : 0.44));
    const eyTitleText = compactViewport ? 'EXTRACTION (EY%) →' : 'EXTRACTION YIELD (EY%) →';
    const eyTitleRect = queueClampedAxisTitle(
      eyTitlePt.sx,
      eyTitlePt.sy + (compactViewport ? 14 : 18),
      eyTitleText,
      'center',
      12,
      36,
      12,
    );

    // TDS Axis Ticks along right rail
    ctx.font = `600 ${compactViewport ? 10 : 11}px ${FONT_MONO}`;
    ctx.fillStyle = 'rgba(246, 243, 236, 0.82)';
    ctx.textAlign = 'left';
    for (let i = 0; i < tdsTicks.length; i++) {
      if (compactViewport && tdsTicks.length > 5 && i % 2 === 1 && i !== tdsTicks.length - 1) continue;
      const tds = tdsTicks[i];
      const label = isEspressoDomain
        ? `${tds.toFixed(0)}%`
        : isFilterFocus
          ? `${tds.toFixed(2)}%`
          : `${tds.toFixed(1)}%`;
      const p = projectPoint(STAGE_HALF_W + 0.10, 0.0, tdsToWorldZ(tds));
      const tw = ctx.measureText(label).width;
      if (p.sx < 8 || p.sx + tw > cssWidth - 8 || p.sy < 34 || p.sy > cssHeight - 26) continue;
      ctx.fillText(label, p.sx, p.sy);
      tickLabelRects.push({ x: p.sx - 3, y: p.sy - 8, w: tw + 6, h: 16 });
    }
    const tdsTitlePt = projectPoint(STAGE_HALF_W + 0.30, 0.04, -0.08);
    const tdsTitleText = compactViewport ? 'TDS %' : 'STRENGTH (TDS%)';
    queueClampedAxisTitle(
      tdsTitlePt.sx + (compactViewport ? 12 : 18),
      Math.min(tdsTitlePt.sy - 18, eyTitleRect.y - 16),
      tdsTitleText,
      'left',
      12,
      36,
      28,
    );

    // Outer-Perimeter Floor Quadrant Watermarks (nudged clear of 14% edge pillars & skipped if colliding with 25%/1.85% ticks or shafts!)
    ctx.font = `700 ${compactViewport ? 8.5 : 9.5}px ${FONT_UI}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cornerCallouts: ReadonlyArray<{
      readonly wx: number;
      readonly wz: number;
      readonly text: string;
      readonly nudgeX?: number;
      readonly nudgeY?: number;
    }> = [
      { wx: -STAGE_HALF_W * 0.90, wz: -STAGE_HALF_D * 0.78, text: 'SOUR & LIGHT', nudgeX: -12, nudgeY: -8 },
      { wx: -STAGE_HALF_W * 0.66, wz: STAGE_HALF_D * 0.80, text: 'SOUR & HEAVY', nudgeX: -8, nudgeY: 6 },
      { wx: STAGE_HALF_W * 0.64, wz: -STAGE_HALF_D * 0.82, text: 'BITTER & LIGHT', nudgeX: 8, nudgeY: -6 },
      { wx: STAGE_HALF_W * 0.44, wz: STAGE_HALF_D * 0.60, text: 'BITTER & HEAVY', nudgeX: -12, nudgeY: -6 },
    ];
    for (const cItem of cornerCallouts) {
      const pt = projectPoint(cItem.wx, 0.01, cItem.wz);
      const tw = ctx.measureText(cItem.text).width;
      const th = 12;
      const testCollision = (x: number, y: number): { readonly tickHit: boolean; readonly pillarHit: boolean } => {
        const r: ScreenRect = { x: x - tw * 0.5, y: y - th * 0.5, w: tw, h: th };
        const tickHit =
          tickLabelRects.some((tr) => rectsOverlap(r, tr, 4)) ||
          axisTitleRects.some((ar) => rectsOverlap(r, ar, 4));
        const pillarHit = projected.some((pb) => {
          const dCenter = distToSegmentSq(x, y, pb.base.sx, pb.base.sy, pb.head.sx, pb.head.sy);
          const dLeft = distToSegmentSq(x - tw * 0.5, y, pb.base.sx, pb.base.sy, pb.head.sx, pb.head.sy);
          const dRight = distToSegmentSq(x + tw * 0.5, y, pb.base.sx, pb.base.sy, pb.head.sx, pb.head.sy);
          return Math.min(dCenter, dLeft, dRight) < 16 * 16;
        });
        return { tickHit, pillarHit };
      };

      let lx = pt.sx;
      let ly = pt.sy;
      let check = testCollision(lx, ly);
      if (check.tickHit || check.pillarHit) {
        const dx = pt.sx - deckCenterPt.sx;
        const dy = pt.sy - deckCenterPt.sy;
        const mag = Math.max(1, Math.hypot(dx, dy));
        const candidates: ReadonlyArray<readonly [number, number]> = [
          [pt.sx + (cItem.nudgeX ?? 0), pt.sy + (cItem.nudgeY ?? 0)],
          [pt.sx + (dx / mag) * 16, pt.sy + (dy / mag) * 10],
          [pt.sx - (dx / mag) * 14, pt.sy - (dy / mag) * 10],
        ];
        for (const [cx, cy] of candidates) {
          const candCheck = testCollision(cx, cy);
          if (!candCheck.tickHit && !candCheck.pillarHit) {
            lx = cx;
            ly = cy;
            check = candCheck;
            break;
          }
        }
      }
      // Guarantee zero overlap with 25%/1.85% corner ticks, 14% edge pillars, or viewport borders
      if (
        check.tickHit ||
        check.pillarHit ||
        lx < tw * 0.5 + 8 ||
        lx > cssWidth - tw * 0.5 - 8 ||
        ly < 34 ||
        ly > cssHeight - 26
      ) {
        continue;
      }
      ctx.fillStyle = 'rgba(246, 243, 236, 0.36)';
      ctx.fillText(cItem.text, lx, ly);
    }

    // Vertical Y-Axis Rating Pole on back-left corner (`0..5★` enjoyment height legend!)
    const poleBase = projectPoint(-STAGE_HALF_W, 0, -STAGE_HALF_D);
    const poleTop = projectPoint(-STAGE_HALF_W, MAX_PILLAR_Y + 0.06, -STAGE_HALF_D);
    const poleOnScreen = poleBase.sx >= -12 && poleBase.sx <= cssWidth + 12;
    if (poleOnScreen) {
      ctx.beginPath();
      ctx.moveTo(poleBase.sx, poleBase.sy);
      ctx.lineTo(poleTop.sx, Math.max(32, poleTop.sy));
      ctx.strokeStyle = 'rgba(245, 190, 79, 0.44)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const yMarks: ReadonlyArray<{ readonly score: number; readonly label: string }> = [
        { score: 50, label: '3★' },
        { score: 78, label: '4★' },
        { score: 96, label: '5★' },
      ];
      ctx.font = `600 10px ${FONT_MONO}`;
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(246, 243, 236, 0.72)';
      for (const mark of yMarks) {
        const mp = projectPoint(-STAGE_HALF_W, enjoymentToWorldY(mark.score), -STAGE_HALF_D);
        if (mp.sy < 36 || mp.sy > cssHeight - 16 || mp.sx < 26) continue;
        ctx.beginPath();
        ctx.moveTo(mp.sx - 4, mp.sy);
        ctx.lineTo(mp.sx + 3, mp.sy);
        ctx.strokeStyle = 'rgba(245, 190, 79, 0.55)';
        ctx.stroke();
        ctx.fillText(mark.label, mp.sx - 7, mp.sy);
      }
      if (poleTop.sy >= 36 && poleTop.sx >= 10 && poleTop.sx <= cssWidth - 10) {
        queueClampedAxisTitle(poleTop.sx, poleTop.sy - 10, 'RATING', 'center', 12, 36, 16);
      }
    }
    ctx.restore();

    // 7. Sort Projected Coffee Beacons Back-to-Front (Analytical Painter's Algorithm)
    const sortedBackToFront = projected.slice().sort((a, b) => b.base.depth - a.base.depth);
    lastProjectedBeacons = sortedBackToFront;

    // Draw selected beacon floor crosshair lines BEFORE pillars so pillars rise cleanly in front
    const selectedPb = selectedTastingId
      ? sortedBackToFront.find((p) => p.beacon.tastingId === selectedTastingId) ?? null
      : null;
    if (selectedPb) {
      drawSelectedCrosshairLines(ctx, selectedPb);
    }

    // Draw all 3D lit hexagonal coffee pillars + diamond/ring crowns
    for (let i = 0; i < sortedBackToFront.length; i++) {
      const pb = sortedBackToFront[i];
      const isSel = pb.beacon.tastingId === selectedTastingId;
      const isHov = pb.beacon.tastingId === hoveredTastingId;
      drawHexPillar(ctx, pb, isSel, isHov);
    }

    // Draw zoom-clamped axis titles AFTER pillars so zoomed pillars NEVER slice through `TDS %` or `EXTRACTION (EY%) →`!
    for (let i = 0; i < deferredAxisTitles.length; i++) {
      deferredAxisTitles[i]();
    }

    // Reserve RATING axis pole, top legend strip, and clamped axis titles so floating labels never collide with chrome
    const occupiedRects: ScreenRect[] = [
      { x: 0, y: 0, w: cssWidth, h: 30 },
      ...axisTitleRects,
    ];
    if (poleOnScreen) {
      occupiedRects.push({
        x: Math.max(0, poleTop.sx - 34),
        y: Math.max(0, poleTop.sy - 20),
        w: 52,
        h: Math.max(40, poleBase.sy - poleTop.sy + 18),
      });
    }

    // Draw selected beacon numeric crosshair chips AFTER pillars so pillars never slice through readouts!
    if (selectedPb) {
      drawSelectedCrosshairChips(ctx, selectedPb, occupiedRects);
    }

    // 8. Build Projected Screen Clusters (`<= 18px`) & Resolve Expanded Spiderfy Fan-Out
    const clusters = buildClusters(projected);
    lastClusters = clusters;
    const expandedCluster = findExpandedCluster(clusters);
    if (!expandedCluster && expandedClusterIds) {
      // Cleanly clear stale expanded cluster only if zoomed so far apart that members are no longer clustered
      expandedClusterIds = null;
    }

    // Draw brass `"×2"` / `"×3"` cluster count badges for collapsed multi-cup clusters
    for (const cl of clusters) {
      if (cl.members.length < 2) continue;
      if (expandedCluster && cl.key === expandedCluster.key) continue;

      const badgeText = `×${cl.members.length}`;
      ctx.save();
      ctx.font = `800 11px ${FONT_MONO}`;
      const bw = Math.max(24, ctx.measureText(badgeText).width + 10);
      const bh = 18;
      const bx = clamp(cl.hubX + 9, 8, cssWidth - bw - 8);
      const by = clamp(cl.hubY - 22, 32, cssHeight - bh - 8);
      const isClHov = cl.key === hoveredClusterKey;
      const hasSelMember = cl.members.some((m) => m.beacon.tastingId === selectedTastingId);

      drawRoundedRectPath(ctx, bx, by, bw, bh, 9);
      ctx.fillStyle = hasSelMember || isClHov ? '#F5BE4F' : '#254C3A';
      ctx.fill();
      ctx.strokeStyle = hasSelMember || isClHov ? '#FFF7DE' : '#F5BE4F';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = hasSelMember || isClHov ? '#10261C' : '#F5BE4F';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, bx + bw * 0.5, by + bh * 0.5 + 0.5);
      ctx.restore();

      occupiedRects.push({ x: bx, y: by, w: bw, h: bh });
    }

    // 9. Pre-compute Active Spiderfy Satellite Geometry & Reserve Space BEFORE Floating Coffee Flags
    const satellites: SpiderfySatellite[] = [];
    if (expandedCluster) {
      const count = expandedCluster.members.length;
      const clusterIds = expandedCluster.members.map((m) => m.beacon.tastingId);
      const fanRadius = clamp(36 + count * 4.5, 38, 60);
      const hubX = expandedCluster.hubX;
      const hubY = expandedCluster.hubY;

      // Reserve the hub + inner spoke zone so no neighbor flag can EVER sit on top of the Spiderfy wheel!
      occupiedRects.push({ x: hubX - 28, y: hubY - 28, w: 56, h: 56 });

      const startAngle = -Math.PI * 0.5;
      ctx.save();
      ctx.font = `700 ${compactViewport ? 10 : 11}px ${FONT_UI}`;
      for (let i = 0; i < count; i++) {
        const m = expandedCluster.members[i];
        const ang = startAngle + (i / count) * Math.PI * 2;
        const sx = clamp(hubX + Math.cos(ang) * fanRadius, 24, cssWidth - 24);
        const sy = clamp(hubY + Math.sin(ang) * fanRadius, 36, cssHeight - 26);

        const label = formatSatelliteLabel(m.beacon);
        const pillW = Math.min(cssWidth * 0.44, ctx.measureText(label).width + 16);
        const pillH = 22;
        const alignRight = Math.cos(ang) < -0.15;
        const rawPillX = alignRight ? sx - pillW - 10 : sx + 10;
        const pillX = clamp(rawPillX, 8, cssWidth - pillW - 8);
        const pillY = clamp(sy - pillH * 0.5, 32, cssHeight - pillH - 8);

        occupiedRects.push({ x: sx - 12, y: sy - 12, w: 24, h: 24 });
        occupiedRects.push({ x: pillX - 4, y: pillY - 3, w: pillW + 8, h: pillH + 6 });
        satellites.push({
          beacon: m.beacon,
          clusterIds,
          sx,
          sy,
          hubX,
          hubY,
          pillX,
          pillY,
          pillW,
          pillH,
          label,
        });
      }
      ctx.restore();
    }
    lastSatellites = satellites;

    // 10. Readable Floating Coffee Name Callout Flags (Collision-Avoided, Drawn UNDER Active Spiderfy!)
    const expandedMemberSet = new Set(expandedCluster ? expandedCluster.members.map((m) => m.beacon.tastingId) : []);
    const labeledTastingIds = new Set<string>();
    const labelCandidates = clusters
      .filter((cl) => !expandedCluster || cl.key !== expandedCluster.key)
      .map((cl) => {
        const chosen =
          cl.members.find((m) => m.beacon.tastingId === selectedTastingId) ?? cl.members[0];
        const isSel = chosen.beacon.tastingId === selectedTastingId;
        const priority =
          (isSel ? 1000 : 0) +
          (chosen.isClampedHighTds ? 240 : 0) +
          (chosen.beacon.isGold ? 200 : 0) +
          (chosen.beacon.isMeasured ? 120 : 0) +
          chosen.beacon.enjoyment0to100 * 0.5;
        return { cluster: cl, chosen, isSel, priority };
      })
      .sort((a, b) => b.priority - a.priority);

    const maxLabels = zoom >= 1.8 ? 16 : compactViewport ? 3 : 8;
    let drawnLabels = 0;

    for (const item of labelCandidates) {
      if (expandedMemberSet.has(item.chosen.beacon.tastingId)) continue;
      const forceShow =
        item.isSel ||
        (!compactViewport && (item.chosen.beacon.isGold || item.chosen.beacon.isMeasured || item.chosen.isClampedHighTds)) ||
        zoom >= 1.8;
      if (!forceShow && drawnLabels >= maxLabels) continue;

      const text = formatBeaconFlag(
        item.chosen.beacon,
        compactViewport,
        item.chosen.isClampedHighTds,
      );
      ctx.save();
      ctx.font = `${item.isSel ? '700' : '600'} ${compactViewport ? 10 : 11.5}px ${FONT_UI}`;
      const padX = 8;
      const measuredW = ctx.measureText(text).width;
      const flagW = Math.min(
        cssWidth * (compactViewport ? 0.43 : 0.46),
        measuredW + padX * 2 + (item.chosen.beacon.isMeasured ? 12 : 0),
      );
      const flagH = item.isSel ? 23 : 20;

      const anchorX = item.chosen.head.sx;
      const anchorY = item.chosen.head.sy - 14;
      const offsets: ReadonlyArray<{ readonly dx: number; readonly dy: number }> = [
        { dx: -flagW * 0.5, dy: -flagH - 8 },
        { dx: 12, dy: -flagH * 0.5 - 4 },
        { dx: -flagW - 12, dy: -flagH * 0.5 - 4 },
        { dx: -flagW * 0.5, dy: 14 },
      ];

      let placed: ScreenRect | null = null;
      for (const off of offsets) {
        const rect: ScreenRect = {
          x: clamp(anchorX + off.dx, 8, cssWidth - flagW - 8),
          y: clamp(anchorY + off.dy, 32, cssHeight - flagH - 12),
          w: flagW,
          h: flagH,
        };
        const collides = occupiedRects.some((r) => rectsOverlap(rect, r, 4));
        if (!collides || (item.isSel && !expandedCluster)) {
          placed = rect;
          break;
        }
      }

      if (!placed) {
        ctx.restore();
        continue;
      }

      if (expandedCluster && !item.isSel) {
        ctx.globalAlpha = 0.72;
      }

      // Thin brass stem connecting pillar crown to floating name plaque
      const stemTargetX = clamp(anchorX, placed.x + 6, placed.x + placed.w - 6);
      const stemTargetY =
        placed.y + placed.h < anchorY ? placed.y + placed.h : placed.y;
      ctx.beginPath();
      ctx.moveTo(anchorX, item.chosen.head.sy - 6);
      ctx.lineTo(stemTargetX, stemTargetY);
      ctx.strokeStyle = item.isSel
        ? 'rgba(245, 190, 79, 0.92)'
        : 'rgba(245, 190, 79, 0.45)';
      ctx.lineWidth = item.isSel ? 1.4 : 1.0;
      ctx.stroke();

      drawRoundedRectPath(ctx, placed.x, placed.y, placed.w, placed.h, 6);
      ctx.fillStyle = item.isSel
        ? 'rgba(245, 190, 79, 0.97)'
        : 'rgba(13, 32, 24, 0.88)';
      ctx.fill();
      ctx.strokeStyle = item.isSel
        ? '#FFF7DE'
        : item.chosen.beacon.isGold
          ? 'rgba(245, 190, 79, 0.78)'
          : 'rgba(246, 243, 236, 0.28)';
      ctx.lineWidth = item.isSel ? 1.5 : 1.0;
      ctx.stroke();

      let textStartX = placed.x + padX;
      if (item.chosen.beacon.isMeasured) {
        // Tiny solid brass diamond glyph marking real refractometer reading
        const gx = placed.x + padX + 3.5;
        const gy = placed.y + placed.h * 0.5;
        ctx.beginPath();
        ctx.moveTo(gx, gy - 4);
        ctx.lineTo(gx + 3.8, gy);
        ctx.lineTo(gx, gy + 4);
        ctx.lineTo(gx - 3.8, gy);
        ctx.closePath();
        ctx.fillStyle = item.isSel ? '#10261C' : '#F5BE4F';
        ctx.fill();
        textStartX += 11;
      }

      ctx.fillStyle = item.isSel ? '#10261C' : '#F6F3EC';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        text,
        textStartX,
        placed.y + placed.h * 0.5 + 0.5,
        placed.w - (textStartX - placed.x) - 6,
      );
      ctx.restore();

      occupiedRects.push(placed);
      labeledTastingIds.add(item.chosen.beacon.tastingId);
      drawnLabels += 1;
    }

    // 10a. Guarantee every clamped concentrate outlier (`> 1.85%` on the Filter Focus rail) displays an unmistakable `"▲ 2.40%"` badge!
    if (isFilterFocus) {
      for (const pb of sortedBackToFront) {
        if (!pb.isClampedHighTds) continue;
        if (expandedMemberSet.has(pb.beacon.tastingId)) continue;
        if (labeledTastingIds.has(pb.beacon.tastingId)) continue;
        const badgeText = `▲ ${pb.beacon.tdsPct.toFixed(2)}%`;
        ctx.save();
        ctx.font = `800 10px ${FONT_MONO}`;
        const bw = ctx.measureText(badgeText).width + 12;
        const bh = 18;
        const bx = clamp(pb.head.sx - bw * 0.5, 10, cssWidth - bw - 10);
        const by = clamp(pb.head.sy - bh - 12, 32, cssHeight - bh - 18);
        drawRoundedRectPath(ctx, bx, by, bw, bh, 5);
        ctx.fillStyle = 'rgba(34, 24, 12, 0.94)';
        ctx.fill();
        ctx.strokeStyle = '#F5BE4F';
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.fillStyle = '#F5BE4F';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, bx + bw * 0.5, by + bh * 0.5 + 0.5);
        ctx.restore();
        occupiedRects.push({ x: bx, y: by, w: bw, h: bh });
      }
    }

    // 10b. Render Active Spiderfy Fan-Out ON TOP of all neighbor flags (razor-sharp foreground focus!)
    if (expandedCluster && satellites.length > 0) {
      const count = expandedCluster.members.length;
      const hubX = expandedCluster.hubX;
      const hubY = expandedCluster.hubY;

      // Brass leader rays first
      for (const sat of satellites) {
        const isSatSel = sat.beacon.tastingId === selectedTastingId;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(hubX, hubY);
        ctx.lineTo(sat.sx, sat.sy);
        ctx.strokeStyle = isSatSel ? '#FFF2C2' : 'rgba(245, 190, 79, 0.88)';
        ctx.lineWidth = isSatSel ? 2.1 : 1.45;
        ctx.stroke();
        ctx.restore();
      }

      // Subtle spun-gold hub ring anchoring the cluster origin
      ctx.save();
      ctx.beginPath();
      ctx.arc(hubX, hubY, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(16, 38, 28, 0.96)';
      ctx.fill();
      ctx.strokeStyle = '#F5BE4F';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = `800 9px ${FONT_MONO}`;
      ctx.fillStyle = '#F5BE4F';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`×${count}`, hubX, hubY + 0.5);
      ctx.restore();

      // Satellite gems + crisp readable pills
      for (const sat of satellites) {
        const isSatSel = sat.beacon.tastingId === selectedTastingId;
        const isSatHov = sat.beacon.tastingId === hoveredTastingId;
        const satRgb = sat.beacon.isGold
          ? ([245, 190, 79] as const)
          : parseHexColor(sat.beacon.accentHex, [200, 75, 40]);

        ctx.save();
        ctx.beginPath();
        ctx.arc(sat.sx, sat.sy, isSatSel ? 7.5 : 6.2, 0, Math.PI * 2);
        ctx.fillStyle = rgbStr(satRgb[0], satRgb[1], satRgb[2], 1);
        ctx.fill();
        ctx.strokeStyle = isSatSel || isSatHov ? '#FFF7DE' : '#10261C';
        ctx.lineWidth = isSatSel ? 2.2 : 1.4;
        ctx.stroke();

        ctx.font = `700 ${compactViewport ? 10 : 11}px ${FONT_UI}`;
        drawRoundedRectPath(ctx, sat.pillX, sat.pillY, sat.pillW, sat.pillH, 6);
        ctx.fillStyle = isSatSel
          ? '#F5BE4F'
          : isSatHov
            ? 'rgba(34, 72, 54, 0.98)'
            : 'rgba(13, 31, 23, 0.96)';
        ctx.fill();
        ctx.strokeStyle = isSatSel ? '#FFF7DE' : 'rgba(245, 190, 79, 0.78)';
        ctx.lineWidth = isSatSel ? 1.6 : 1.1;
        ctx.stroke();

        ctx.fillStyle = isSatSel ? '#10261C' : '#F6F3EC';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(sat.label, sat.pillX + 8, sat.pillY + sat.pillH * 0.5 + 0.5, sat.pillW - 14);
        ctx.restore();
      }
    }

    // 11. Subtle Top-Left Legend & Empty-State Guidance (zero blocking chrome!)
    ctx.save();
    ctx.font = `600 ${compactViewport ? 9.5 : 10.5}px ${FONT_UI}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const legendY = 18;
    // Solid Brass Diamond legend
    ctx.beginPath();
    ctx.moveTo(16, legendY - 4.5);
    ctx.lineTo(20.5, legendY);
    ctx.lineTo(16, legendY + 4.5);
    ctx.lineTo(11.5, legendY);
    ctx.closePath();
    ctx.fillStyle = '#F5BE4F';
    ctx.fill();
    ctx.fillStyle = 'rgba(246, 243, 236, 0.86)';
    ctx.fillText(compactViewport ? 'DiFluid' : 'DiFluid TDS', 24, legendY + 0.5);

    const ringX = compactViewport ? 72 : 104;
    ctx.beginPath();
    ctx.arc(ringX, legendY, 3.6, 0, Math.PI * 2);
    ctx.strokeStyle = '#F6F3EC';
    ctx.lineWidth = 1.55;
    ctx.stroke();
    ctx.fillStyle = 'rgba(246, 243, 236, 0.74)';
    ctx.fillText('Modeled', ringX + 8, legendY + 0.5);

    // Sweet Spot jade swatch
    const jadeX = compactViewport ? 128 : 168;
    ctx.fillStyle = 'rgba(77, 158, 114, 0.42)';
    ctx.strokeStyle = '#4D9E72';
    ctx.lineWidth = 1.1;
    ctx.fillRect(jadeX, legendY - 4, 8, 8);
    ctx.strokeRect(jadeX, legendY - 4, 8, 8);
    ctx.fillStyle = '#9BE9BE';
    ctx.fillText('Sweet Spot', jadeX + 12, legendY + 0.5);

    if (hasPersonalSweetSpot) {
      const palX = compactViewport ? 200 : 246;
      ctx.fillStyle = 'rgba(245, 190, 79, 0.24)';
      ctx.strokeStyle = '#F5BE4F';
      ctx.lineWidth = 1.1;
      ctx.fillRect(palX, legendY - 4, 8, 8);
      ctx.strokeRect(palX, legendY - 4, 8, 8);
      ctx.fillStyle = '#FFE099';
      ctx.fillText('Your Palate', palX + 12, legendY + 0.5);
    }

    // Subtle Zoom Readout Top-Right (synced immediately to targetZoom so toolbar `2.0×` matches canvas `2.0×` on Frame 1!)
    ctx.font = `700 10.5px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(245, 190, 79, 0.85)';
    ctx.fillText(`${targetZoom.toFixed(1)}×`, cssWidth - 14, legendY + 0.5);

    if (beacons.length === 0) {
      const fontSize = compactViewport ? 12 : 13;
      const maxTextW = Math.max(180, cssWidth - 36);
      const singleLine = 'Log a tasting or DiFluid TDS reading to light up your 3D Observatory';
      ctx.font = `600 ${fontSize}px ${FONT_UI}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const lines =
        compactViewport || ctx.measureText(singleLine).width > maxTextW
          ? ['Log a tasting or DiFluid TDS reading', 'to light up your 3D Observatory']
          : [singleLine];

      const lineHeight = fontSize + 5;
      const longestW = Math.min(
        maxTextW,
        Math.max(...lines.map((line) => ctx.measureText(line).width)),
      );
      const boxW = Math.min(cssWidth - 20, longestW + 24);
      const boxH = lines.length * lineHeight + 14;
      const centerX = cssWidth * 0.5;
      const centerY = Math.max(boxH * 0.5 + 32, cssHeight * 0.19);

      drawRoundedRectPath(ctx, centerX - boxW * 0.5, centerY - boxH * 0.5, boxW, boxH, 8);
      ctx.fillStyle = 'rgba(11, 26, 19, 0.78)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 190, 79, 0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = 'rgba(246, 243, 236, 0.90)';
      const firstLineY = centerY - ((lines.length - 1) * lineHeight) * 0.5;
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], centerX, firstLineY + i * lineHeight, maxTextW);
      }
    }
    ctx.restore();

    ctx.restore();
    void pulsePhase;
  };

  const hitTest = (
    lx: number,
    ly: number,
  ):
    | { readonly kind: 'satellite'; readonly sat: SpiderfySatellite }
    | { readonly kind: 'cluster'; readonly cluster: ScreenCluster }
    | { readonly kind: 'beacon'; readonly pb: ProjectedBeacon }
    | null => {
    // 1. Expanded Spiderfy satellites get top priority so every fanned cup is 1-tap reachable!
    for (let i = lastSatellites.length - 1; i >= 0; i--) {
      const sat = lastSatellites[i];
      const inPill =
        lx >= sat.pillX - 4 &&
        lx <= sat.pillX + sat.pillW + 4 &&
        ly >= sat.pillY - 4 &&
        ly <= sat.pillY + sat.pillH + 4;
      const inNode = (lx - sat.sx) ** 2 + (ly - sat.sy) ** 2 <= 16 * 16;
      if (inPill || inNode) {
        return { kind: 'satellite', sat };
      }
    }

    // 2. Cluster hubs & multi-cup count badges
    let bestCluster: ScreenCluster | null = null;
    let bestClusterDistSq = 24 * 24;
    for (const cl of lastClusters) {
      if (cl.members.length < 2) continue;
      const dHub = (lx - cl.hubX) ** 2 + (ly - cl.hubY) ** 2;
      const dBadge = (lx - (cl.hubX + 20)) ** 2 + (ly - (cl.hubY - 13)) ** 2;
      const dMin = Math.min(dHub, dBadge);
      if (dMin < bestClusterDistSq) {
        bestClusterDistSq = dMin;
        bestCluster = cl;
      }
    }
    if (bestCluster) {
      return { kind: 'cluster', cluster: bestCluster };
    }

    // 3. Individual beacon heads & 3D pillar shafts (front-to-back order)
    for (let i = lastProjectedBeacons.length - 1; i >= 0; i--) {
      const pb = lastProjectedBeacons[i];
      const headHitR = Math.max(15, pb.radiusPx + 8);
      if ((lx - pb.head.sx) ** 2 + (ly - pb.head.sy) ** 2 <= headHitR * headHitR) {
        return { kind: 'beacon', pb };
      }
      const shaftHitR = Math.max(11, pb.radiusPx + 4);
      if (
        distToSegmentSq(lx, ly, pb.base.sx, pb.base.sy, pb.head.sx, pb.head.sy) <=
        shaftHitR * shaftHitR
      ) {
        return { kind: 'beacon', pb };
      }
    }
    return null;
  };

  const handleTap = (lx: number, ly: number): void => {
    const hit = hitTest(lx, ly);
    if (!hit) {
      if (expandedClusterIds) {
        expandedClusterIds = null;
        scheduleRender();
      }
      return;
    }

    if (hit.kind === 'satellite') {
      selectedTastingId = hit.sat.beacon.tastingId;
      expandedClusterIds = hit.sat.clusterIds;
      options.onSelectCluster(hit.sat.clusterIds, hit.sat.beacon.tastingId);
      scheduleRender();
      return;
    }

    if (hit.kind === 'cluster') {
      const ids = hit.cluster.members.map((m) => m.beacon.tastingId);
      const alreadyExpanded =
        expandedClusterIds !== null &&
        expandedClusterIds.length >= 2 &&
        ids.some((id) => expandedClusterIds?.includes(id));

      let nextPrimary = ids[0];
      if (alreadyExpanded && selectedTastingId) {
        const curIdx = ids.indexOf(selectedTastingId);
        nextPrimary = curIdx >= 0 ? ids[(curIdx + 1) % ids.length] : ids[0];
      } else if (selectedTastingId && ids.includes(selectedTastingId)) {
        nextPrimary = selectedTastingId;
      }

      expandedClusterIds = ids;
      selectedTastingId = nextPrimary;
      options.onSelectCluster(ids, nextPrimary);
      scheduleRender();
      return;
    }

    // Single beacon hit — check if it belongs to a multi-cup cluster first
    const owningCluster = lastClusters.find((cl) =>
      cl.members.some((m) => m.beacon.tastingId === hit.pb.beacon.tastingId),
    );
    if (owningCluster && owningCluster.members.length >= 2) {
      const ids = owningCluster.members.map((m) => m.beacon.tastingId);
      expandedClusterIds = ids;
      selectedTastingId = hit.pb.beacon.tastingId;
      options.onSelectCluster(ids, hit.pb.beacon.tastingId);
      scheduleRender();
      return;
    }

    expandedClusterIds = null;
    selectedTastingId = hit.pb.beacon.tastingId;
    options.onSelectCluster([hit.pb.beacon.tastingId], hit.pb.beacon.tastingId);
    scheduleRender();
  };

  const getLocalCoords = (clientX: number, clientY: number): { readonly x: number; readonly y: number } => {
    const rect = canvas.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  const onPointerDown = (ev: PointerEvent): void => {
    if (disposed || ev.button === 2) return;
    const pt = getLocalCoords(ev.clientX, ev.clientY);
    activePointers.set(ev.pointerId, { x: pt.x, y: pt.y });
    try {
      canvas.setPointerCapture(ev.pointerId);
    } catch {
      // Ignore synthetic PointerEvents without capture target
    }

    if (activePointers.size === 1) {
      dragStartPointerId = ev.pointerId;
      dragStartX = pt.x;
      dragStartY = pt.y;
      dragLastX = pt.x;
      dragLastY = pt.y;
      dragStartMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      dragMovedPx = 0;
      canvas.style.cursor = 'grabbing';
    } else if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      pinchStartDist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      pinchStartZoom = targetZoom;
      dragMovedPx = 999; // Cancel single-finger tap on 2-finger pinch!
    }
  };

  const onPointerMove = (ev: PointerEvent): void => {
    if (disposed) return;
    const pt = getLocalCoords(ev.clientX, ev.clientY);

    if (activePointers.has(ev.pointerId)) {
      activePointers.set(ev.pointerId, { x: pt.x, y: pt.y });

      if (activePointers.size >= 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        targetZoom = clamp(pinchStartZoom * (dist / Math.max(12, pinchStartDist)), MIN_ZOOM, MAX_ZOOM);
        scheduleRender();
        return;
      }

      if (dragStartPointerId === ev.pointerId) {
        const dx = pt.x - dragLastX;
        const dy = pt.y - dragLastY;
        dragLastX = pt.x;
        dragLastY = pt.y;
        dragMovedPx = Math.max(dragMovedPx, Math.hypot(pt.x - dragStartX, pt.y - dragStartY));

        if (dragMovedPx > 4) {
          if (ev.shiftKey) {
            const panScale = 0.0045 / Math.max(0.6, zoom);
            const cosY = Math.cos(yaw);
            const sinY = Math.sin(yaw);
            targetFocusX = clamp(targetFocusX - (dx * cosY + dy * sinY) * panScale, -STAGE_HALF_W, STAGE_HALF_W);
            targetFocusZ = clamp(targetFocusZ - (-dx * sinY + dy * cosY) * panScale, -STAGE_HALF_D, STAGE_HALF_D);
          } else {
            targetYaw += dx * 0.0085;
            targetPitch = clamp(targetPitch + dy * 0.0075, MIN_PITCH, MAX_PITCH);
          }
          scheduleRender();
        }
      }
      return;
    }

    // Desktop hover affordance
    const hit = hitTest(pt.x, pt.y);
    const nextHovTasting =
      hit?.kind === 'satellite'
        ? hit.sat.beacon.tastingId
        : hit?.kind === 'beacon'
          ? hit.pb.beacon.tastingId
          : null;
    const nextHovCluster = hit?.kind === 'cluster' ? hit.cluster.key : null;
    canvas.style.cursor = hit ? 'pointer' : 'grab';
    if (nextHovTasting !== hoveredTastingId || nextHovCluster !== hoveredClusterKey) {
      hoveredTastingId = nextHovTasting;
      hoveredClusterKey = nextHovCluster;
      scheduleRender();
    }
  };

  const onPointerUpOrCancel = (ev: PointerEvent): void => {
    if (disposed) return;
    const pt = getLocalCoords(ev.clientX, ev.clientY);
    const wasPrimary = dragStartPointerId === ev.pointerId;
    activePointers.delete(ev.pointerId);
    try {
      if (canvas.hasPointerCapture(ev.pointerId)) {
        canvas.releasePointerCapture(ev.pointerId);
      }
    } catch {
      // Ignore release failure
    }

    if (activePointers.size === 0) {
      canvas.style.cursor = 'grab';
      const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - dragStartMs;
      if (ev.type === 'pointerup' && wasPrimary && dragMovedPx <= 6 && elapsedMs < 480) {
        handleTap(pt.x, pt.y);
      }
      dragStartPointerId = null;
    }
  };

  const onPointerLeave = (): void => {
    if (hoveredTastingId !== null || hoveredClusterKey !== null) {
      hoveredTastingId = null;
      hoveredClusterKey = null;
      scheduleRender();
    }
  };

  const onWheel = (ev: WheelEvent): void => {
    if (disposed) return;
    ev.preventDefault();
    const factor = ev.deltaY < 0 ? 1.14 : 1 / 1.14;
    targetZoom = clamp(targetZoom * factor, MIN_ZOOM, MAX_ZOOM);
    scheduleRender();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUpOrCancel);
  canvas.addEventListener('pointercancel', onPointerUpOrCancel);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (syncCanvasSize()) {
        scheduleRender();
      }
    });
    resizeObserver.observe(canvas);
  }

  scheduleRender();

  return {
    canvas,
    setData(params): void {
      if (disposed) return;
      beacons = params.beacons;
      selectedTastingId = params.selectedTastingId;
      isEspressoDomain =
        params.isEspressoDomain !== undefined
          ? Boolean(params.isEspressoDomain)
          : params.beacons.length > 0 && params.beacons.every((b) => b.tdsPct >= 4.0);
      if (params.domainMode !== undefined) {
        requestedDomainMode = params.domainMode;
      }
      personalSweetSpot = params.personalSweetSpot ?? null;
      // NEVER reset yaw, pitch, zoom, focusX, focusZ, or expandedClusterIds on setData()!
      scheduleRender();
    },
    setZoom(nextZoom: number): void {
      if (disposed || !Number.isFinite(nextZoom)) return;
      targetZoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
      scheduleRender();
    },
    getZoom(): number {
      return Math.round(targetZoom * 100) / 100;
    },
    setDomainMode(mode: LabExtractionDomainRequest): void {
      if (disposed) return;
      requestedDomainMode = mode;
      scheduleRender();
    },
    getDomainMode(): LabExtractionDomainMode {
      return resolveDomainMode();
    },
    orbitBy(deltaYawDeg: number, deltaPitchDeg: number): void {
      if (disposed) return;
      if (Number.isFinite(deltaYawDeg)) {
        targetYaw += (deltaYawDeg * Math.PI) / 180;
      }
      if (Number.isFinite(deltaPitchDeg)) {
        targetPitch = clamp(targetPitch + (deltaPitchDeg * Math.PI) / 180, MIN_PITCH, MAX_PITCH);
      }
      scheduleRender();
    },
    resetCamera(): void {
      if (disposed) return;
      targetYaw = DEFAULT_YAW;
      targetPitch = DEFAULT_PITCH;
      targetZoom = DEFAULT_ZOOM;
      targetFocusX = 0;
      targetFocusZ = 0;
      expandedClusterIds = null;
      scheduleRender();
    },
    focusTasting(tastingId: string): void {
      if (disposed) return;
      const match = beacons.find((b) => b.tastingId === tastingId);
      if (!match) return;
      selectedTastingId = tastingId;
      targetFocusX = clamp(eyToWorldX(match.eyPct) * 0.62, -STAGE_HALF_W * 0.72, STAGE_HALF_W * 0.72);
      targetFocusZ = clamp(tdsToWorldZ(match.tdsPct) * 0.62, -STAGE_HALF_D * 0.72, STAGE_HALF_D * 0.72);
      targetZoom = Math.max(targetZoom, 1.85);
      scheduleRender();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      resizeObserver?.disconnect();
      resizeObserver = null;
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUpOrCancel);
      canvas.removeEventListener('pointercancel', onPointerUpOrCancel);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      canvas.removeEventListener('wheel', onWheel);
      activePointers.clear();
      lastProjectedBeacons = [];
      lastClusters = [];
      lastSatellites = [];
    },
  };
}
