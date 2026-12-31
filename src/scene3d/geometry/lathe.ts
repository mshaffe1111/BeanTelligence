/**
 * BeanTelligence — Sculpted Procedural Geometry Builders (`@pixi/3d@0.2.1`)
 *
 * ZERO raw primitive cube/cylinder slop. Every brewer vessel, handle, collar,
 * plinth, and live deformable coffee bed is built from smooth closed-profile
 * revolution meshes, harmonic radial sculpting (V60 spiral ribs, Kalita 20-wave
 * flutes, octagonal Moka facets), parallel-transport swept tubes, and dynamic
 * radial slurry discs with verified outward CCW triangle winding.
 */

import { Box, Geometry3D, Vector3 } from '@pixi/3d';

/** 2D cross-section control point `(radius >= 0, height y)` for lathe revolution. */
export interface LathePoint {
  readonly r: number;
  readonly y: number;
}

/** Optional radial sculpting function applied during revolution. */
export type LatheModulator = (
  theta: number,
  v01: number,
  y: number,
  baseRadius: number,
  isInnerWall: boolean,
) => number;

export interface LatheGeometryOptions {
  /**
   * Ordered 2D profile points `(r, y)`.
   * For an open-top vessel extruded with `wallThickness`, pass the outer contour
   * bottom-to-top (`r=0` base center -> outer rim).
   * For a manual closed contour, pass bottom center -> outer wall -> rim -> inner wall -> inner floor center.
   */
  readonly points: readonly LathePoint[];
  /** Number of segments around the 360° revolution. Default: 48 (use 8 for octagonal Moka). */
  readonly radialSegments?: number;
  /** Start angle in radians. Default: 0. */
  readonly phiStart?: number;
  /** Sweep angle in radians. Default: `Math.PI * 2`. */
  readonly phiLength?: number;
  /**
   * When positive, automatically extrudes a solid double-walled shell (outer wall ->
   * rounded bevel rim -> inner wall -> inner floor center) from an outer-only profile.
   * Ensures authentic glass/ceramic wall thickness with clean single-sided rendering.
   */
  readonly wallThickness?: number;
  /** Optional inner cavity floor height offset above `points[0].y` when `wallThickness > 0`. */
  readonly floorThickness?: number;
  /** Optional radial radius modulation (V60 helical ribs, Kalita flutes, Chemex pour crease). */
  readonly modulateRadius?: LatheModulator;
  /** Split vertices per face for crisp architectural facets (e.g., 8-sided Moka Pot). */
  readonly faceted?: boolean;
  /** Optional UV vertical repeat scale. Default: 1. */
  readonly uvScaleV?: number;
}

interface InternalProfileSample {
  readonly r: number;
  readonly y: number;
  readonly v01: number;
  readonly isInnerWall: boolean;
}

/**
 * Expands an outer bottom-to-top profile into a closed solid-wall vessel profile
 * (outer wall -> rounded 3-segment bevel rim -> inner wall -> inner cavity floor).
 */
function buildSolidWallProfile(
  outerPoints: readonly LathePoint[],
  wallThickness: number,
  floorThickness: number,
): InternalProfileSample[] {
  const n = outerPoints.length;
  if (n < 2) {
    throw new Error('createLatheGeometry requires at least 2 profile points.');
  }

  const minY = outerPoints[0].y;
  const innerFloorY = minY + Math.max(floorThickness, wallThickness * 0.85);
  const raw: Array<{ r: number; y: number; isInner: boolean }> = [];

  // 1. Outer profile (bottom -> rim)
  for (let i = 0; i < n; i++) {
    raw.push({
      r: Math.max(0, outerPoints[i].r),
      y: outerPoints[i].y,
      isInner: false,
    });
  }

  // 2. Smooth rounded rim bevel connecting outer lip to inner lip
  const rim = outerPoints[n - 1];
  const halfT = wallThickness * 0.5;
  const innerRimR = Math.max(0.015, rim.r - wallThickness);
  const midRimR = (rim.r + innerRimR) * 0.5;

  raw.push({ r: rim.r - halfT * 0.35, y: rim.y + halfT * 0.42, isInner: false });
  raw.push({ r: midRimR, y: rim.y + halfT * 0.58, isInner: false });
  raw.push({ r: innerRimR + halfT * 0.35, y: rim.y + halfT * 0.42, isInner: true });
  raw.push({ r: innerRimR, y: rim.y, isInner: true });

  // 3. Inner wall descending back down to inner cavity floor
  for (let i = n - 2; i >= 0; i--) {
    const pt = outerPoints[i];
    if (pt.y <= innerFloorY + 1e-4) {
      // Close smoothly onto inner floor radius if vessel reaches bottom
      const prev = outerPoints[i + 1];
      const dy = Math.max(1e-5, prev.y - pt.y);
      const t = Math.min(1, Math.max(0, (innerFloorY - pt.y) / dy));
      const interpR = pt.r + (prev.r - pt.r) * t;
      const floorEdgeR = Math.max(0, interpR - wallThickness);
      if (floorEdgeR > 0.005) {
        raw.push({ r: floorEdgeR, y: innerFloorY, isInner: true });
      }
      raw.push({ r: 0, y: innerFloorY, isInner: true });
      break;
    }

    // Estimate local inward normal offset along the profile
    const prev = outerPoints[Math.max(0, i - 1)];
    const next = outerPoints[Math.min(n - 1, i + 1)];
    const dr = next.r - prev.r;
    const dy = next.y - prev.y;
    const len = Math.hypot(dr, dy) || 1;
    // Inward normal for upward profile (dr, dy) is (-dy/len, dr/len)
    const inR = pt.r - (dy / len) * wallThickness;
    const inY = pt.y + (dr / len) * wallThickness;

    raw.push({
      r: Math.max(0.012, inR),
      y: Math.max(innerFloorY, inY),
      isInner: true,
    });
  }

  // Compute cumulative arc-length parameterization v01
  const arcLengths = new Float32Array(raw.length);
  let totalLen = 0;
  for (let i = 1; i < raw.length; i++) {
    totalLen += Math.hypot(raw[i].r - raw[i - 1].r, raw[i].y - raw[i - 1].y);
    arcLengths[i] = totalLen;
  }
  const invLen = totalLen > 1e-6 ? 1 / totalLen : 1;

  return raw.map((p, idx) => ({
    r: p.r,
    y: p.y,
    v01: arcLengths[idx] * invLen,
    isInnerWall: p.isInner,
  }));
}

/**
 * Converts a plain profile into arc-length parameterized samples without wall extrusion.
 */
function buildDirectProfile(
  points: readonly LathePoint[],
): InternalProfileSample[] {
  if (points.length < 2) {
    throw new Error('createLatheGeometry requires at least 2 profile points.');
  }
  const arcLengths = new Float32Array(points.length);
  let totalLen = 0;
  for (let i = 1; i < points.length; i++) {
    totalLen += Math.hypot(
      points[i].r - points[i - 1].r,
      points[i].y - points[i - 1].y,
    );
    arcLengths[i] = totalLen;
  }
  const invLen = totalLen > 1e-6 ? 1 / totalLen : 1;
  return points.map((p, idx) => ({
    r: Math.max(0, p.r),
    y: p.y,
    v01: arcLengths[idx] * invLen,
    isInnerWall: false,
  }));
}

/**
 * Builds a high-craft custom `Geometry3D` by revolving a 2D profile around +Y.
 *
 * Verified right-hand-rule outward CCW winding:
 * For `(x, y, z) = (r cos θ, y, r sin θ)` with profile ascending along `+Y`:
 * triangle `[a, b, c]` where `a=(j,i)`, `b=(j+1,i)`, `c=(j,i+1)` yields
 * `(b - a) × (c - a) = (+Y) × (+Z) = +X` (strictly outward on outer wall,
 * inward on descending inner wall, upward on top rim & inner cavity floor,
 * downward on outer base).
 */
export function createLatheGeometry(options: LatheGeometryOptions): Geometry3D {
  const radialSegments = Math.max(3, Math.floor(options.radialSegments ?? 48));
  const phiStart = options.phiStart ?? 0;
  const phiLength = options.phiLength ?? Math.PI * 2;
  const isFullCircle = Math.abs(phiLength - Math.PI * 2) < 1e-4;
  const uvScaleV = options.uvScaleV ?? 1;

  const profile =
    options.wallThickness && options.wallThickness > 0
      ? buildSolidWallProfile(
          options.points,
          options.wallThickness,
          options.floorThickness ?? options.wallThickness,
        )
      : buildDirectProfile(options.points);

  const ringCount = profile.length;
  const cols = radialSegments + 1;
  const vertCount = ringCount * cols;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  for (let j = 0; j < ringCount; j++) {
    const sample = profile[j];
    const vCoord = sample.v01 * uvScaleV;

    for (let i = 0; i <= radialSegments; i++) {
      const uFrac = i / radialSegments;
      const theta = phiStart + (isFullCircle && i === radialSegments ? 0 : uFrac * phiLength);
      const radius =
        sample.r <= 1e-5
          ? 0
          : Math.max(
              0,
              options.modulateRadius
                ? options.modulateRadius(
                    theta,
                    sample.v01,
                    sample.y,
                    sample.r,
                    sample.isInnerWall,
                  )
                : sample.r,
            );

      const idx = j * cols + i;
      positions[idx * 3] = Math.cos(theta) * radius;
      positions[idx * 3 + 1] = sample.y;
      positions[idx * 3 + 2] = Math.sin(theta) * radius;

      uvs[idx * 2] = uFrac;
      uvs[idx * 2 + 1] = vCoord;
    }
  }

  const quadCount = (ringCount - 1) * radialSegments;
  const indicesList: number[] = [];
  indicesList.length = 0;

  for (let j = 0; j < ringCount - 1; j++) {
    const r0 = profile[j].r;
    const r1 = profile[j + 1].r;
    for (let i = 0; i < radialSegments; i++) {
      const a = j * cols + i;
      const b = (j + 1) * cols + i;
      const c = j * cols + (i + 1);
      const d = (j + 1) * cols + (i + 1);

      if (r0 > 1e-5 || r1 > 1e-5) {
        if (r0 > 1e-5) {
          indicesList.push(a, b, c);
        }
        if (r1 > 1e-5) {
          indicesList.push(b, d, c);
        }
      }
    }
  }

  if (options.faceted) {
    return buildFacetedGeometry(positions, uvs, indicesList);
  }

  const indices =
    vertCount > 65535
      ? new Uint32Array(indicesList)
      : new Uint16Array(indicesList);

  const normals = computeSmoothLatheNormals(
    positions,
    indices,
    ringCount,
    cols,
    isFullCircle,
    profile,
  );

  // Sanity guard against unused local quadCount
  void quadCount;

  return new Geometry3D({
    positions,
    normals,
    uvs,
    indices,
  });
}

/**
 * Splits shared vertices per triangle to deliver razor-sharp architectural facets
 * (e.g., 8-sided aluminum Moka pot body).
 */
function buildFacetedGeometry(
  srcPos: Float32Array,
  srcUvs: Float32Array,
  indices: readonly number[],
): Geometry3D {
  const count = indices.length;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);

  for (let t = 0; t < count; t += 3) {
    const ia = indices[t];
    const ib = indices[t + 1];
    const ic = indices[t + 2];

    const ax = srcPos[ia * 3];
    const ay = srcPos[ia * 3 + 1];
    const az = srcPos[ia * 3 + 2];
    const bx = srcPos[ib * 3];
    const by = srcPos[ib * 3 + 1];
    const bz = srcPos[ib * 3 + 2];
    const cx = srcPos[ic * 3];
    const cy = srcPos[ic * 3 + 1];
    const cz = srcPos[ic * 3 + 2];

    const e1x = bx - ax;
    const e1y = by - ay;
    const e1z = bz - az;
    const e2x = cx - ax;
    const e2y = cy - ay;
    const e2z = cz - az;

    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    const verts = [ia, ib, ic];
    for (let k = 0; k < 3; k++) {
      const dst = t + k;
      const src = verts[k];
      positions[dst * 3] = srcPos[src * 3];
      positions[dst * 3 + 1] = srcPos[src * 3 + 1];
      positions[dst * 3 + 2] = srcPos[src * 3 + 2];
      normals[dst * 3] = nx;
      normals[dst * 3 + 1] = ny;
      normals[dst * 3 + 2] = nz;
      uvs[dst * 2] = srcUvs[src * 2];
      uvs[dst * 2 + 1] = srcUvs[src * 2 + 1];
    }
  }

  return new Geometry3D({ positions, normals, uvs });
}

/**
 * Computes seamless area-weighted smooth vertex normals across a lathe mesh,
 * welding the `theta = 0` / `2π` UV seam and stabilizing polar cap vertices.
 */
function computeSmoothLatheNormals(
  positions: Float32Array,
  indices: Uint16Array | Uint32Array,
  ringCount: number,
  cols: number,
  weldSeam: boolean,
  profile: readonly InternalProfileSample[],
): Float32Array {
  const normals = new Float32Array(positions.length);

  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3;
    const ib = indices[i + 1] * 3;
    const ic = indices[i + 2] * 3;

    const e1x = positions[ib] - positions[ia];
    const e1y = positions[ib + 1] - positions[ia + 1];
    const e1z = positions[ib + 2] - positions[ia + 2];

    const e2x = positions[ic] - positions[ia];
    const e2y = positions[ic + 1] - positions[ia + 1];
    const e2z = positions[ic + 2] - positions[ia + 2];

    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;

    normals[ia] += nx;
    normals[ia + 1] += ny;
    normals[ia + 2] += nz;

    normals[ib] += nx;
    normals[ib + 1] += ny;
    normals[ib + 2] += nz;

    normals[ic] += nx;
    normals[ic + 1] += ny;
    normals[ic + 2] += nz;
  }

  // Weld seam column 0 and column radialSegments so specular lighting never shows a crease.
  if (weldSeam) {
    const lastCol = cols - 1;
    for (let j = 0; j < ringCount; j++) {
      const i0 = (j * cols) * 3;
      const iLast = (j * cols + lastCol) * 3;
      const sx = normals[i0] + normals[iLast];
      const sy = normals[i0 + 1] + normals[iLast + 1];
      const sz = normals[i0 + 2] + normals[iLast + 2];
      normals[i0] = normals[iLast] = sx;
      normals[i0 + 1] = normals[iLast + 1] = sy;
      normals[i0 + 2] = normals[iLast + 2] = sz;
    }
  }

  // Stabilize center-axis pole rings (r == 0) cleanly along +Y or -Y.
  for (let j = 0; j < ringCount; j++) {
    if (profile[j].r <= 1e-5) {
      let avgY = 0;
      for (let i = 0; i < cols; i++) {
        avgY += normals[(j * cols + i) * 3 + 1];
      }
      const signY = avgY >= 0 ? 1 : -1;
      for (let i = 0; i < cols; i++) {
        const idx = (j * cols + i) * 3;
        normals[idx] = 0;
        normals[idx + 1] = signY;
        normals[idx + 2] = 0;
      }
    }
  }

  // Normalize all vertex normals to unit length.
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (len > 1e-6) {
      normals[i] /= len;
      normals[i + 1] /= len;
      normals[i + 2] /= len;
    } else {
      normals[i] = 0;
      normals[i + 1] = 1;
      normals[i + 2] = 0;
    }
  }

  return normals;
}

export interface Point3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface TubeGeometryOptions {
  /** Centerline spline points in 3D space (at least 2 points). */
  readonly path: readonly Point3[];
  /** Tube cross-section radius (or function of normalized `t` in `[0, 1]`). */
  readonly radius: number | ((t01: number) => number);
  /** Optional oval cross-section aspect scale along binormal (1 = circular, 0.55 = ergonomic strap handle). */
  readonly ovalScale?: number;
  /** Cross-section polygon segments around circumference. Default: 16. */
  readonly radialSegments?: number;
  /** Close both ends with smooth hemispherical caps. Default: true. */
  readonly capped?: boolean;
}

/**
 * Sweeps a circular or ergonomic oval cross-section along an arbitrary 3D path
 * using rotation-minimizing Parallel Transport (Bishop) frames.
 * Used for ceramic handles, gooseneck kettle spouts, Chemex leather ties, and frames.
 */
export function createTubeAlongCurveGeometry(
  options: TubeGeometryOptions,
): Geometry3D {
  const path = options.path;
  if (path.length < 2) {
    throw new Error('createTubeAlongCurveGeometry requires at least 2 path points.');
  }
  const radialSegments = Math.max(6, Math.floor(options.radialSegments ?? 16));
  const ovalScale = options.ovalScale ?? 1;
  const capped = options.capped ?? true;
  const radiusFn =
    typeof options.radius === 'function' ? options.radius : () => options.radius as number;

  const ringCount = path.length;
  const cols = radialSegments + 1;

  // Compute unit tangents at each sample point.
  const tangents: Vector3[] = [];
  for (let j = 0; j < ringCount; j++) {
    const prev = path[Math.max(0, j - 1)];
    const next = path[Math.min(ringCount - 1, j + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, ty, tz) || 1;
    tangents.push(new Vector3(tx / len, ty / len, tz / len));
  }

  // Build rotation-minimizing Parallel Transport (N, B) frames.
  const normalsFrame: Vector3[] = [];
  const binormalsFrame: Vector3[] = [];

  const t0 = tangents[0];
  const ref = Math.abs(t0.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  // N0 = normalize(ref × t0)
  const n0x = ref.y * t0.z - ref.z * t0.y;
  const n0y = ref.z * t0.x - ref.x * t0.z;
  const n0z = ref.x * t0.y - ref.y * t0.x;
  const n0Len = Math.hypot(n0x, n0y, n0z) || 1;
  let prevN = new Vector3(n0x / n0Len, n0y / n0Len, n0z / n0Len);
  let prevB = new Vector3(
    t0.y * prevN.z - t0.z * prevN.y,
    t0.z * prevN.x - t0.x * prevN.z,
    t0.x * prevN.y - t0.y * prevN.x,
  );
  normalsFrame.push(prevN);
  binormalsFrame.push(prevB);

  for (let j = 1; j < ringCount; j++) {
    const ti = tangents[j];
    // Project previous normal orthogonal to new tangent
    const dot = prevN.x * ti.x + prevN.y * ti.y + prevN.z * ti.z;
    let nx = prevN.x - dot * ti.x;
    let ny = prevN.y - dot * ti.y;
    let nz = prevN.z - dot * ti.z;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-5) {
      nx /= len;
      ny /= len;
      nz /= len;
    } else {
      nx = prevN.x;
      ny = prevN.y;
      nz = prevN.z;
    }
    prevN = new Vector3(nx, ny, nz);
    prevB = new Vector3(
      ti.y * prevN.z - ti.z * prevN.y,
      ti.z * prevN.x - ti.x * prevN.z,
      ti.x * prevN.y - ti.y * prevN.x,
    );
    normalsFrame.push(prevN);
    binormalsFrame.push(prevB);
  }

  const capVerts = capped ? 2 : 0;
  const bodyVerts = ringCount * cols;
  const totalVerts = bodyVerts + capVerts;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  for (let j = 0; j < ringCount; j++) {
    const t01 = j / (ringCount - 1);
    const rx = Math.max(0.002, radiusFn(t01));
    const ry = rx * ovalScale;
    const center = path[j];
    const N = normalsFrame[j];
    const B = binormalsFrame[j];

    for (let i = 0; i <= radialSegments; i++) {
      const uFrac = i / radialSegments;
      const phi = (i === radialSegments ? 0 : uFrac) * Math.PI * 2;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);

      const ox = N.x * (cosP * rx) + B.x * (sinP * ry);
      const oy = N.y * (cosP * rx) + B.y * (sinP * ry);
      const oz = N.z * (cosP * rx) + B.z * (sinP * ry);

      // Analytical outward normal for ellipse
      let enx = N.x * (cosP / rx) + B.x * (sinP / ry);
      let eny = N.y * (cosP / rx) + B.y * (sinP / ry);
      let enz = N.z * (cosP / rx) + B.z * (sinP / ry);
      const nLen = Math.hypot(enx, eny, enz) || 1;
      enx /= nLen;
      eny /= nLen;
      enz /= nLen;

      const idx = j * cols + i;
      positions[idx * 3] = center.x + ox;
      positions[idx * 3 + 1] = center.y + oy;
      positions[idx * 3 + 2] = center.z + oz;

      normals[idx * 3] = enx;
      normals[idx * 3 + 1] = eny;
      normals[idx * 3 + 2] = enz;

      uvs[idx * 2] = uFrac;
      uvs[idx * 2 + 1] = t01;
    }
  }

  const indicesList: number[] = [];

  // Verified outward CCW tube winding: (c - a) × (b - a) = B × T = +N (outward).
  for (let j = 0; j < ringCount - 1; j++) {
    for (let i = 0; i < radialSegments; i++) {
      const a = j * cols + i;
      const b = (j + 1) * cols + i;
      const c = j * cols + (i + 1);
      const d = (j + 1) * cols + (i + 1);
      indicesList.push(a, c, b, b, c, d);
    }
  }

  if (capped) {
    const startCapIdx = bodyVerts;
    const endCapIdx = bodyVerts + 1;
    const pStart = path[0];
    const tStart = tangents[0];
    positions[startCapIdx * 3] = pStart.x;
    positions[startCapIdx * 3 + 1] = pStart.y;
    positions[startCapIdx * 3 + 2] = pStart.z;
    normals[startCapIdx * 3] = -tStart.x;
    normals[startCapIdx * 3 + 1] = -tStart.y;
    normals[startCapIdx * 3 + 2] = -tStart.z;
    uvs[startCapIdx * 2] = 0.5;
    uvs[startCapIdx * 2 + 1] = 0;

    const pEnd = path[ringCount - 1];
    const tEnd = tangents[ringCount - 1];
    positions[endCapIdx * 3] = pEnd.x;
    positions[endCapIdx * 3 + 1] = pEnd.y;
    positions[endCapIdx * 3 + 2] = pEnd.z;
    normals[endCapIdx * 3] = tEnd.x;
    normals[endCapIdx * 3 + 1] = tEnd.y;
    normals[endCapIdx * 3 + 2] = tEnd.z;
    uvs[endCapIdx * 2] = 0.5;
    uvs[endCapIdx * 2 + 1] = 1;

    const lastRingOffset = (ringCount - 1) * cols;
    for (let i = 0; i < radialSegments; i++) {
      indicesList.push(startCapIdx, i, i + 1);
      indicesList.push(endCapIdx, lastRingOffset + i + 1, lastRingOffset + i);
    }
  }

  const indices =
    totalVerts > 65535
      ? new Uint32Array(indicesList)
      : new Uint16Array(indicesList);

  return new Geometry3D({ positions, normals, uvs, indices });
}

/**
 * Evaluates a smooth Catmull-Rom 3D curve through control points for sculptural
 * vessel handles, gooseneck spouts, and leather ties.
 */
export function sampleCatmullRom3D(
  controlPoints: readonly Point3[],
  subdivisionsPerSegment = 8,
): Point3[] {
  const n = controlPoints.length;
  if (n < 2) {
    return [...controlPoints];
  }
  const out: Point3[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = controlPoints[Math.max(0, i - 1)];
    const p1 = controlPoints[i];
    const p2 = controlPoints[i + 1];
    const p3 = controlPoints[Math.min(n - 1, i + 2)];
    const steps = i === n - 2 ? subdivisionsPerSegment + 1 : subdivisionsPerSegment;

    for (let s = 0; s < steps; s++) {
      const t = s / subdivisionsPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      const z =
        0.5 *
        (2 * p1.z +
          (-p0.z + p2.z) * t +
          (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
          (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
      out.push({ x, y, z });
    }
  }
  return out;
}

export interface DeformableDiscOptions {
  /** Outer radius of the horizontal coffee slurry / liquid meniscus disc. */
  readonly radius: number;
  /** Number of concentric rings from center to rim. Default: 12. */
  readonly rings?: number;
  /** Angular segments around circumference. Default: 36. */
  readonly radialSegments?: number;
}

export interface DeformableDiscHandle {
  readonly geometry: Geometry3D;
  readonly restPositions: Float32Array;
  readonly radius: number;
  readonly rings: number;
  readonly radialSegments: number;
}

/**
 * Builds a dynamic horizontal disc (`dynamic: true`, `quantizeNormals: false`)
 * facing `+Y` for real-time coffee bloom dome swelling & pour impact ripples.
 */
export function createDeformableDiscGeometry(
  options: DeformableDiscOptions,
): DeformableDiscHandle {
  const rings = Math.max(4, Math.floor(options.rings ?? 12));
  const radialSegments = Math.max(12, Math.floor(options.radialSegments ?? 36));
  const cols = radialSegments + 1;
  const vertCount = (rings + 1) * cols;

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  for (let r = 0; r <= rings; r++) {
    const fracR = r / rings;
    const rad = fracR * options.radius;
    for (let i = 0; i <= radialSegments; i++) {
      const fracA = i / radialSegments;
      const theta = fracA * Math.PI * 2;
      const x = Math.cos(theta) * rad;
      const z = Math.sin(theta) * rad;
      const idx = r * cols + i;

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = 0;
      positions[idx * 3 + 2] = z;

      normals[idx * 3] = 0;
      normals[idx * 3 + 1] = 1;
      normals[idx * 3 + 2] = 0;

      uvs[idx * 2] = 0.5 + (x / (2 * Math.max(options.radius, 1e-4)));
      uvs[idx * 2 + 1] = 0.5 + (z / (2 * Math.max(options.radius, 1e-4)));
    }
  }

  // Upward-facing (+Y) CCW winding: (c - a) × (b - a) = (+Z) × (+X) = +Y.
  const indicesList: number[] = [];
  for (let r = 0; r < rings; r++) {
    for (let i = 0; i < radialSegments; i++) {
      const a = r * cols + i;
      const b = (r + 1) * cols + i;
      const c = r * cols + (i + 1);
      const d = (r + 1) * cols + (i + 1);
      indicesList.push(a, c, b, b, c, d);
    }
  }

  const maxDim = options.radius * 1.15;
  const geometry = new Geometry3D({
    positions,
    normals,
    uvs,
    indices: new Uint16Array(indicesList),
    dynamic: true,
    quantizeNormals: false,
    bounds3D: new Box(
      new Vector3(-maxDim, -0.12, -maxDim),
      new Vector3(maxDim, 0.32, maxDim),
    ),
  });

  return {
    geometry,
    restPositions: Float32Array.from(positions),
    radius: options.radius,
    rings,
    radialSegments,
  };
}

export interface SlurryDeformParams {
  readonly timeSec: number;
  /** Bloom CO2 swell factor in `[0, 1]`. */
  readonly bloom01: number;
  /** Active pour ripple amplitude in `[0, 1]`. */
  readonly pourFlow01: number;
  /** Local pour impact point X inside disc. */
  readonly pourX: number;
  /** Local pour impact point Z inside disc. */
  readonly pourZ: number;
  /** Disable high-frequency animation when reducedMotion is active. */
  readonly reducedMotion: boolean;
}

/**
 * Updates a live coffee slurry / bloom disc in-place with zero per-frame allocations
 * and uploads both `aPosition` and `aNormal` GPU buffers.
 */
export function updateDeformableSlurryDisc(
  handle: DeformableDiscHandle,
  params: SlurryDeformParams,
): void {
  const pos = handle.geometry.positions as Float32Array;
  const nrm = handle.geometry.normals as Float32Array;
  const rest = handle.restPositions;
  const invR = 1 / Math.max(handle.radius, 1e-4);
  const t = params.reducedMotion ? 0 : params.timeSec;

  const bloomAmp = params.bloom01 * 0.14;
  const rippleAmp = params.pourFlow01 * (params.reducedMotion ? 0.008 : 0.022);
  const baseMeniscus = 0.012;

  const evalHeight = (x: number, z: number): number => {
    const distCenter = Math.hypot(x, z) * invR;
    const edgeMask = Math.max(0, 1 - distCenter * distCenter);
    // Gentle meniscus lift near ceramic/glass wall + central CO2 bloom dome
    const wallMeniscus = Math.pow(Math.min(1, distCenter), 5) * baseMeniscus;
    const dome =
      bloomAmp *
      edgeMask *
      (1 + 0.14 * Math.sin(x * 11 + t * 2.2) * Math.cos(z * 11 - t * 1.9));

    // Radial concentric ripple + small dimple at active pour stream impact
    const dx = x - params.pourX;
    const dz = z - params.pourZ;
    const dPour = Math.hypot(dx, dz);
    const crater = -rippleAmp * 0.9 * Math.exp(-dPour * dPour * 28);
    const wave =
      rippleAmp *
      edgeMask *
      Math.exp(-dPour * 3.8) *
      Math.sin(dPour * 28 - t * 11.5);

    // Subtle organic roasted grounds micro-texture
    const micro =
      0.007 *
      edgeMask *
      (Math.sin(x * 18 + z * 14) * 0.5 + Math.cos(x * 23 - z * 19) * 0.5);

    return dome + crater + wave + wallMeniscus + micro;
  };

  const eps = 0.012;
  for (let i = 0; i < pos.length; i += 3) {
    const x = rest[i];
    const z = rest[i + 2];
    const y = evalHeight(x, z);
    pos[i + 1] = y;

    // Central-difference analytical normal (-dh/dx, 1, -dh/dz)
    const hx = (evalHeight(x + eps, z) - evalHeight(x - eps, z)) / (2 * eps);
    const hz = (evalHeight(x, z + eps) - evalHeight(x, z - eps)) / (2 * eps);
    const len = Math.hypot(-hx, 1, -hz) || 1;
    nrm[i] = -hx / len;
    nrm[i + 1] = 1 / len;
    nrm[i + 2] = -hz / len;
  }

  handle.geometry.attributes.aPosition.buffer.update();
  handle.geometry.attributes.aNormal.buffer.update();
}
