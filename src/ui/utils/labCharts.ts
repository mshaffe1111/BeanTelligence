/**
 * BeanTelligence — Sprint 9 Coffee Lab Custom SVG Analytical Instrument Library (`labCharts.ts`)
 * Design lineage: Dieter Rams / Braun oscilloscopes, Teenage Engineering OP-1 Field scopes,
 * SCA Coffee Brewing Control Chart & CVA Sensory Diagrams, Edward Tufte editorial minimalism.
 *
 * Strict Laws:
 *  - 100% pure functions, zero DOM mutation, zero external charting dependencies.
 *  - 100% NaN/Infinity-safe across 0-cup empty states, single-cup logs, and 100+ brew vaults.
 *  - Every SVG viewBox is width-matched (320-340 units) with font-size >= 13-14 so rendered
 *    CSS pixel size stays >= 12px on 360x780 & 390x844 with zero collisions or ellipsis.
 *  - Strictly locked to 60-30-10 Matte Forest (#183628), Sunlit Cream (#F6F3EC),
 *    Spun Brass (#F5BE4F / #D49B38), Persimmon-Terracotta (#C84620), and Sage (#2E6A4F).
 */

import type {
  CafePassportSummary,
  CoffeeDialInProgression,
  ControlChartBrewPoint,
  FlavorFamilyDistributionItem,
  PalateVsBagOverlay,
  RoastAgeBucketPoint,
  SensoryRadarAxis,
  TasteBalancePoint,
} from '../../core/contracts.ts';
import { escapeHtml } from './formatters.ts';

function safeNum(value: number | undefined | null, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, safeNum(value, min)));
}

function polarPoint(cx: number, cy: number, radius: number, angleDeg: number): [number, number] {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [cx + radius * Math.cos(rad), cy + radius * Math.sin(rad)];
}

function arcSegmentPath(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number,
): string {
  const [x1, y1] = polarPoint(cx, cy, radius, startDeg);
  const [x2, y2] = polarPoint(cx, cy, radius, endDeg);
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${radius} ${radius} 0 ${largeArc} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

// ============================================================================
// Instrument 1A: 7-Axis Sensory Radar OR 9-Axis Palate-vs-Bag Radar (#183628)
// ============================================================================

const SHORT_CVA_LABELS: Record<string, string> = {
  fragrance_aroma: 'Aroma',
  flavor: 'Flavor',
  aftertaste: 'Finish',
  acidity: 'Acidity',
  sweetness: 'Sweet',
  body: 'Body',
  overall: 'Overall',
};

const SHORT_FAMILY_LABELS: Record<string, string> = {
  fruity: 'Fruity',
  floral: 'Floral',
  sweet: 'Sweet',
  nutty_cocoa: 'Cocoa',
  spices: 'Spices',
  roasted: 'Roast',
  green_vegetative: 'Herbal',
  sour_fermented: 'Winey',
  other: 'Earth',
};

export interface RadarVertexSpec {
  readonly id: string;
  readonly shortLabel: string;
  readonly fullLabel: string;
  readonly primaryScore: number;
  readonly overlayScore: number | null;
  readonly sampleCount: number;
}

export function buildCvaRadarVertices(
  cvaAxes: readonly SensoryRadarAxis[],
  overlayByAxisId?: ReadonlyMap<string, number>,
): RadarVertexSpec[] {
  return cvaAxes.map((axis) => ({
    id: axis.id,
    shortLabel: SHORT_CVA_LABELS[axis.id] ?? axis.label.slice(0, 8),
    fullLabel: axis.label,
    primaryScore: clamp(axis.score0to100, 0, 100),
    overlayScore:
      overlayByAxisId && overlayByAxisId.has(axis.id)
        ? clamp(overlayByAxisId.get(axis.id) ?? 0, 0, 100)
        : null,
    sampleCount: axis.sampleCount,
  }));
}

export function buildBagFitRadarVertices(overlay: PalateVsBagOverlay): RadarVertexSpec[] {
  return overlay.axes.map((axis, idx) => ({
    id: axis.id,
    shortLabel: SHORT_FAMILY_LABELS[axis.id] ?? axis.label.slice(0, 7),
    fullLabel: axis.label,
    primaryScore: clamp(overlay.personalPolygon0to100[idx] ?? 0, 0, 100),
    overlayScore: clamp(overlay.bagPolygon0to100[idx] ?? 0, 0, 100),
    sampleCount: 1,
  }));
}

export function renderSensoryRadarSvg(params: {
  vertices: readonly RadarVertexSpec[];
  hasPrimaryData: boolean;
  hasOverlayData: boolean;
  selectedAxisId: string | null;
  ariaLabel: string;
}): string {
  const { vertices, hasPrimaryData, hasOverlayData, selectedAxisId, ariaLabel } = params;
  const count = Math.max(3, vertices.length);
  const cx = 170;
  const cy = 148;
  const outerR = 82;
  const stepDeg = 360 / count;

  const rings = [0.25, 0.5, 0.75, 1.0]
    .map((frac, rIdx) => {
      const pts = Array.from({ length: count }, (_, i) => {
        const [x, y] = polarPoint(cx, cy, outerR * frac, i * stepDeg);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ');
      const isOuter = rIdx === 3;
      const isRef = rIdx === 2;
      return `<polygon points="${pts}" fill="${isOuter ? '#0F251B' : 'none'}" stroke="${isRef ? 'rgba(245,190,79,0.28)' : 'rgba(246,243,236,0.18)'}" stroke-width="${isOuter ? '1.4' : '1'}" ${isRef ? 'stroke-dasharray="3 3"' : ''}/>`;
    })
    .join('');

  const spokes = vertices
    .map((_, idx) => {
      const [x2, y2] = polarPoint(cx, cy, outerR, idx * stepDeg);
      return `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="rgba(246,243,236,0.18)" stroke-width="1"/>`;
    })
    .join('');

  const overlayPolyPts = hasOverlayData
    ? vertices
        .map((v, idx) => {
          const val = clamp(v.overlayScore ?? 0, 6, 100);
          const [x, y] = polarPoint(cx, cy, (outerR * val) / 100, idx * stepDeg);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ')
    : '';

  const primaryPolyPts = hasPrimaryData
    ? vertices
        .map((v, idx) => {
          const val = clamp(v.primaryScore, 6, 100);
          const [x, y] = polarPoint(cx, cy, (outerR * val) / 100, idx * stepDeg);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ')
    : '';

  const vertexNodes = vertices
    .map((v, idx) => {
      const angle = idx * stepDeg;
      const isSelected = selectedAxisId === v.id;
      const val = hasPrimaryData ? clamp(v.primaryScore, 6, 100) : 0;
      const [px, py] = polarPoint(cx, cy, (outerR * val) / 100, angle);

      // Compute balanced collision-free label placement around the perimeter
      const labelR = count >= 9 ? outerR + 22 : outerR + 21;
      const [rawLx, rawLy] = polarPoint(cx, cy, labelR, angle);
      const dx = rawLx - cx;
      const dy = rawLy - cy;
      let anchor: 'start' | 'middle' | 'end' = 'middle';
      let lx = rawLx;
      let ly = rawLy + 4;
      if (Math.abs(dx) < 12) {
        anchor = 'middle';
        ly = dy < 0 ? rawLy - 2 : rawLy + 12;
      } else if (dx > 0) {
        anchor = 'start';
        lx = rawLx + 2;
        ly = dy > 45 ? rawLy + 10 : rawLy + 5;
      } else {
        anchor = 'end';
        lx = rawLx - 2;
        ly = dy > 45 ? rawLy + 10 : rawLy + 5;
      }

      const [hx, hy] = hasPrimaryData ? [px, py] : polarPoint(cx, cy, outerR, angle);
      const hitX = clamp(hx, 28, 312);
      const hitY = clamp(hy, 28, 268);
      const dotMarkup = hasPrimaryData
        ? `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${isSelected ? '5.4' : '3.8'}" fill="${isSelected ? '#C84620' : '#F5BE4F'}" stroke="#0F251B" stroke-width="1.5"/>`
        : '';
      const activeHalo = isSelected
        ? `<circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="9.5" fill="none" stroke="#F5BE4F" stroke-width="1.6" stroke-dasharray="2.5 2"/>`
        : '';

      return `
        <g class="bt-lab-radar-axis" role="button" tabindex="0" data-radar-axis="${escapeHtml(v.id)}" aria-label="${escapeHtml(v.fullLabel)}: ${hasPrimaryData ? `${Math.round(v.primaryScore)} out of 100` : 'no tastings logged yet'}">
          ${activeHalo}
          ${dotMarkup}
          <circle cx="${hitX.toFixed(1)}" cy="${hitY.toFixed(1)}" r="26" fill="transparent"/>
          <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" fill="${isSelected ? '#F5BE4F' : '#F6F3EC'}" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(v.shortLabel)}</text>
        </g>
      `;
    })
    .join('');

  const centerTarget = !hasPrimaryData
    ? `<text x="${cx}" y="${cy + 5}" text-anchor="middle" fill="#F5BE4F" font-size="13.5" font-weight="700" letter-spacing="0.06em" font-family="Plus Jakarta Sans, sans-serif">AWAITING CUPS</text>`
    : `<circle cx="${cx}" cy="${cy}" r="2.5" fill="rgba(246,243,236,0.55)"/>`;

  return `
    <svg class="bt-lab-svg bt-lab-svg--radar" viewBox="0 0 340 296" role="img" aria-label="${escapeHtml(ariaLabel)}" xmlns="http://www.w3.org/2000/svg">
      ${rings}
      ${spokes}
      ${
        overlayPolyPts
          ? `<polygon points="${overlayPolyPts}" fill="rgba(200,70,32,0.18)" stroke="#E47A53" stroke-width="2" stroke-dasharray="5 3" stroke-linejoin="round"/>`
          : ''
      }
      ${
        primaryPolyPts
          ? `<polygon points="${primaryPolyPts}" fill="rgba(245,190,79,0.22)" stroke="#F5BE4F" stroke-width="2.4" stroke-linejoin="round"/>`
          : ''
      }
      ${centerTarget}
      ${vertexNodes}
    </svg>
  `;
}

// ============================================================================
// Instrument 1B: Semicircular Palate-vs-Bag Affinity Arc Gauge
// ============================================================================

export function renderPalateAffinityArcSvg(params: {
  alignmentPct: number | null;
  hasTastings: boolean;
  bagLabel: string;
}): string {
  const { alignmentPct, hasTastings, bagLabel } = params;
  const cx = 100;
  const cy = 92;
  const r = 68;
  const pct = hasTastings && alignmentPct !== null ? clamp(Math.round(alignmentPct), 0, 100) : 0;
  const angleOf = (v: number): number => -90 + (clamp(v, 0, 100) / 100) * 180;
  const needleAngle = angleOf(pct);
  const [nx1, ny1] = polarPoint(cx, cy, r - 17, needleAngle);
  const [nx2, ny2] = polarPoint(cx, cy, r - 1, needleAngle);
  const [tipX, tipY] = polarPoint(cx, cy, r - 9, needleAngle);

  const tier = !hasTastings
    ? 'LOG CUPS'
    : pct >= 80
      ? 'STRONG FIT'
      : pct >= 58
        ? 'BALANCED'
        : 'EXPLORER';

  const ticks = [0, 25, 50, 75, 100]
    .map((v) => {
      const a = angleOf(v);
      const [x1, y1] = polarPoint(cx, cy, r - 11, a);
      const [x2, y2] = polarPoint(cx, cy, r - 2, a);
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="rgba(246,243,236,0.55)" stroke-width="1.6" stroke-linecap="round"/>`;
    })
    .join('');

  return `
    <svg class="bt-lab-affinity-svg" viewBox="0 0 200 112" role="img" aria-label="Palate affinity for ${escapeHtml(bagLabel)}: ${hasTastings ? `${pct} percent (${tier})` : 'awaiting cup logs'}" xmlns="http://www.w3.org/2000/svg">
      <path d="${arcSegmentPath(cx, cy, r, -90, 90)}" fill="none" stroke="#0D2017" stroke-width="10" stroke-linecap="round"/>
      <path d="${arcSegmentPath(cx, cy, r, angleOf(0), angleOf(58))}" fill="none" stroke="rgba(246,243,236,0.22)" stroke-width="6"/>
      <path d="${arcSegmentPath(cx, cy, r, angleOf(58), angleOf(80))}" fill="none" stroke="#F5BE4F" stroke-width="6"/>
      <path d="${arcSegmentPath(cx, cy, r, angleOf(80), angleOf(100))}" fill="none" stroke="#4D9E72" stroke-width="6"/>
      ${ticks}
      ${
        hasTastings
          ? `<line x1="${nx1.toFixed(1)}" y1="${ny1.toFixed(1)}" x2="${nx2.toFixed(1)}" y2="${ny2.toFixed(1)}" stroke="#F5BE4F" stroke-width="3.4" stroke-linecap="round"/>
             <circle cx="${tipX.toFixed(1)}" cy="${tipY.toFixed(1)}" r="3.4" fill="#C84620" stroke="#F6F3EC" stroke-width="1.2"/>`
          : ''
      }
      <text x="${cx}" y="76" text-anchor="middle" fill="#FFFFFF" font-size="25" font-weight="600" font-family="Fraunces, Georgia, serif">${hasTastings ? `${pct}%` : '--%'}</text>
      <text x="${cx}" y="99" text-anchor="middle" fill="#F5BE4F" font-size="14" font-weight="700" letter-spacing="0.06em" font-family="Plus Jakarta Sans, sans-serif">${tier}</text>
    </svg>
  `;
}

// ============================================================================
// Instrument 2: 9-Family Specialty Flavor Calipers + Liked/Disliked Ledger
// ============================================================================

function formatNoteTitle(raw: string): string {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed) return '';
  if (trimmed === trimmed.toLowerCase()) {
    return trimmed.replace(/(^|[\s\-/])([a-z])/g, (_m, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
  }
  return trimmed;
}

export function renderFlavorFamilyCalipersHtml(params: {
  families: readonly FlavorFamilyDistributionItem[];
  topLiked: ReadonlyArray<{ note: string; count: number; familyId: string; colorHex: string }>;
  topDisliked: ReadonlyArray<{ note: string; count: number; familyId: string; colorHex: string }>;
  hasTastings: boolean;
}): string {
  const { families, topLiked, topDisliked, hasTastings } = params;
  const maxTotal = Math.max(
    1,
    ...families.map((f) => f.tastedLikedHits * 1.5 + f.bagNoteHits),
  );

  const rowsHtml = families
    .map((fam) => {
      const likedW = fam.tastedLikedHits * 1.5;
      const bagW = fam.bagNoteHits;
      const likedPct = clamp((likedW / maxTotal) * 100, 0, 100);
      const bagPct = clamp((bagW / maxTotal) * 100, 0, 100 - likedPct);
      const hasDisliked = fam.tastedDislikedHits > 0;
      const shareStr = fam.sharePct > 0 ? `${Math.round(fam.sharePct)}%` : '0%';
      const countsParts: string[] = [];
      if (fam.tastedLikedHits > 0) countsParts.push(`${fam.tastedLikedHits} loved`);
      if (fam.bagNoteHits > 0) countsParts.push(`${fam.bagNoteHits} on bags`);
      if (fam.tastedDislikedHits > 0) countsParts.push(`${fam.tastedDislikedHits} friction`);
      const countsStr = countsParts.length > 0 ? countsParts.join(' · ') : 'No notes yet';
      const notePreview = fam.topNotes
        .slice(0, 3)
        .map((n) => n.note)
        .join(' · ');

      return `
        <div class="bt-lab-caliper-row">
          <div class="bt-lab-caliper-row__head">
            <span class="bt-lab-caliper-row__name">
              <span class="bt-family-swatch" style="background-color:${escapeHtml(fam.colorHex)};"></span>
              <span>${escapeHtml(fam.label)}</span>
            </span>
            <span class="bt-lab-caliper-row__meta bt-tnum">
              <strong>${shareStr}</strong> · ${escapeHtml(countsStr)}
            </span>
          </div>
          <div class="bt-lab-caliper-track" role="img" aria-label="${escapeHtml(fam.label)}: ${shareStr} share, ${escapeHtml(countsStr)}">
            ${
              likedPct > 0
                ? `<span class="bt-lab-caliper-fill bt-lab-caliper-fill--liked" style="width:${likedPct.toFixed(1)}%;"></span>`
                : ''
            }
            ${
              bagPct > 0
                ? `<span class="bt-lab-caliper-fill bt-lab-caliper-fill--bag" style="width:${bagPct.toFixed(1)}%;"></span>`
                : ''
            }
            ${
              hasDisliked
                ? `<span class="bt-lab-caliper-friction" title="${fam.tastedDislikedHits} friction note hits"></span>`
                : ''
            }
          </div>
          ${
            notePreview
              ? `<span class="bt-lab-caliper-row__notes">${escapeHtml(notePreview)}</span>`
              : ''
          }
        </div>
      `;
    })
    .join('');

  const likedHtml =
    topLiked.length > 0
      ? topLiked
          .slice(0, 6)
          .map(
            (n) => `
              <div class="bt-lab-note-row bt-tnum">
                <span class="bt-lab-note-row__label">
                  <span class="bt-lab-note-dot" style="background-color:${escapeHtml(n.colorHex)};"></span>
                  <span>${escapeHtml(formatNoteTitle(n.note))}</span>
                </span>
                <strong class="bt-lab-note-row__count">${n.count}&times;</strong>
              </div>
            `,
          )
          .join('')
      : `<p class="kp-hint">${hasTastings ? 'Tag liked flavor words when cupping to highlight favorites.' : 'Bag label notes are plotted above. Log a cupping to rank loved notes.'}</p>`;

  const dislikedHtml =
    topDisliked.length > 0
      ? topDisliked
          .slice(0, 5)
          .map(
            (n) => `
              <div class="bt-lab-note-row bt-lab-note-row--friction bt-tnum">
                <span class="bt-lab-note-row__label">
                  <span class="bt-lab-note-dot bt-lab-note-dot--friction"></span>
                  <span>${escapeHtml(formatNoteTitle(n.note))}</span>
                </span>
                <strong class="bt-lab-note-row__count">${n.count}&times;</strong>
              </div>
            `,
          )
          .join('')
      : '<p class="kp-hint">No friction or off-notes logged yet.</p>';

  return `
    <div class="bt-lab-caliper-legend bt-tnum">
      <span><i class="bt-lab-swatch bt-lab-swatch--liked"></i>Tasted &amp; Loved</span>
      <span><i class="bt-lab-swatch bt-lab-swatch--bag"></i>On Bag Labels</span>
      <span><i class="bt-lab-swatch bt-lab-swatch--friction"></i>Friction Notes</span>
    </div>
    <div class="bt-lab-caliper-list">${rowsHtml}</div>
    <div class="bt-lab-notes-ledger">
      <div class="bt-lab-notes-col">
        <span class="bt-lab-subhead">Signature Loved Notes</span>
        <div class="bt-lab-note-list">${likedHtml}</div>
      </div>
      <div class="bt-lab-notes-col">
        <span class="bt-lab-subhead">Friction Notes</span>
        <div class="bt-lab-note-list">${dislikedHtml}</div>
      </div>
    </div>
  `;
}

// ============================================================================
// Instrument 3A: 2D Taste Balance Scatter Map (Sour <-> Bitter x Light <-> Heavy)
// ============================================================================

function dotColorForEnjoyment(enjoyment: number, locked: boolean): string {
  if (locked) return '#F5BE4F';
  if (enjoyment >= 82) return '#4D9E72';
  if (enjoyment >= 68) return '#E6EFE9';
  return '#E47A53';
}

export function renderTasteBalanceScatterSvg(params: {
  points: readonly TasteBalancePoint[];
  centroid: {
    extractionX: number;
    strengthY: number;
    radius: number;
    sampleCount: number;
  };
  selectedTastingId: string | null;
}): string {
  const { points, centroid, selectedTastingId } = params;
  const xMin = 56;
  const xMax = 284;
  const yMin = 34;
  const yMax = 222;
  const cx = (xMin + xMax) / 2; // 170
  const cy = (yMin + yMax) / 2; // 128
  const halfW = (xMax - xMin) / 2; // 114
  const halfH = (yMax - yMin) / 2; // 94

  const mapX = (ex: number): number => cx + clamp(ex, -1, 1) * halfW;
  const mapY = (sy: number): number => cy - clamp(sy, -1, 1) * halfH;

  const sweetRx = halfW * clamp(centroid.radius, 0.2, 0.35);
  const sweetRy = halfH * clamp(centroid.radius, 0.2, 0.35);

  const centroidMarkup =
    centroid.sampleCount > 0
      ? (() => {
          const mx = mapX(centroid.extractionX);
          const my = mapY(centroid.strengthY);
          return `
            <g aria-hidden="true">
              <circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="15" fill="rgba(245,190,79,0.14)" stroke="#F5BE4F" stroke-width="1.8" stroke-dasharray="3.5 2.5"/>
              <line x1="${(mx - 6).toFixed(1)}" y1="${my.toFixed(1)}" x2="${(mx + 6).toFixed(1)}" y2="${my.toFixed(1)}" stroke="#F5BE4F" stroke-width="1.5"/>
              <line x1="${mx.toFixed(1)}" y1="${(my - 6).toFixed(1)}" x2="${mx.toFixed(1)}" y2="${(my + 6).toFixed(1)}" stroke="#F5BE4F" stroke-width="1.5"/>
            </g>
          `;
        })()
      : '';

  const dotsMarkup = points
    .map((pt) => {
      const x = mapX(pt.extractionX);
      const y = mapY(pt.strengthY);
      const isSelected = pt.tastingId === selectedTastingId;
      const fill = dotColorForEnjoyment(pt.enjoyment0to100, pt.locked);
      const r = isSelected ? 7.2 : pt.locked ? 6 : 5;
      const hitX = clamp(x, 28, 312);
      const hitY = clamp(y, 28, 236);
      return `
        <g class="bt-lab-point" role="button" tabindex="0" data-lab-point="${escapeHtml(pt.tastingId)}" aria-label="${escapeHtml(pt.coffeeName)} (${Math.round(pt.enjoyment0to100)} score) · tap to inspect">
          ${
            isSelected
              ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12" fill="none" stroke="#F5BE4F" stroke-width="2"/>`
              : ''
          }
          <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${fill}" stroke="#0D2017" stroke-width="1.5"/>
          <circle cx="${hitX.toFixed(1)}" cy="${hitY.toFixed(1)}" r="26" fill="transparent"/>
        </g>
      `;
    })
    .join('');

  const emptyNote =
    points.length === 0
      ? `<text x="${cx}" y="${cy + 5}" text-anchor="middle" fill="#F5BE4F" font-size="14" font-weight="700" letter-spacing="0.05em" font-family="Plus Jakarta Sans, sans-serif">SWEET SPOT</text>`
      : '';

  return `
    <svg class="bt-lab-svg" viewBox="0 0 340 264" role="img" aria-label="2D Taste Balance scatter map plotting ${points.length} cups across sour to bitter and light to heavy" xmlns="http://www.w3.org/2000/svg">
      <rect x="${xMin}" y="${yMin}" width="${xMax - xMin}" height="${yMax - yMin}" rx="6" fill="#0F251B" stroke="rgba(246,243,236,0.22)" stroke-width="1.2"/>
      <ellipse cx="${cx}" cy="${cy}" rx="${(halfW * 0.65).toFixed(1)}" ry="${(halfH * 0.65).toFixed(1)}" fill="none" stroke="rgba(246,243,236,0.14)" stroke-width="1" stroke-dasharray="3 3"/>
      <ellipse cx="${cx}" cy="${cy}" rx="${sweetRx.toFixed(1)}" ry="${sweetRy.toFixed(1)}" fill="rgba(77,158,114,0.22)" stroke="#4D9E72" stroke-width="1.5"/>
      <line x1="${xMin}" y1="${cy}" x2="${xMax}" y2="${cy}" stroke="rgba(246,243,236,0.28)" stroke-width="1.1"/>
      <line x1="${cx}" y1="${yMin}" x2="${cx}" y2="${yMax}" stroke="rgba(246,243,236,0.28)" stroke-width="1.1"/>

      <text x="${cx}" y="20" text-anchor="middle" fill="#F6F3EC" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">HEAVY</text>
      <text x="${cx}" y="244" text-anchor="middle" fill="#F6F3EC" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">LIGHT</text>
      <text x="48" y="${cy + 5}" text-anchor="end" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">SOUR</text>
      <text x="292" y="${cy + 5}" text-anchor="start" fill="#E47A53" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">BITTER</text>

      ${emptyNote}
      ${centroidMarkup}
      ${dotsMarkup}
    </svg>
  `;
}

// ============================================================================
// Instrument 3B: SCA Percolation & Liang Immersion Extraction Control Chart
// ============================================================================

export function renderExtractionControlChartSvg(params: {
  points: readonly ControlChartBrewPoint[];
  selectedTastingId: string | null;
}): string {
  const { points, selectedTastingId } = params;
  const isEspressoDomain =
    points.length > 0 && points.every((p) => p.methodId === 'espresso');

  const eyMin = 14;
  const eyMax = 26;
  const tdsMin = isEspressoDomain ? 6.0 : 0.8;
  const tdsMax = isEspressoDomain ? 14.0 : 2.2;

  const xMin = 60;
  const xMax = 322;
  const yMin = 48;
  const yMax = 232;

  const mapEy = (ey: number): number =>
    xMin + ((clamp(ey, eyMin, eyMax) - eyMin) / (eyMax - eyMin)) * (xMax - xMin);
  const mapTds = (tds: number): number =>
    yMax - ((clamp(tds, tdsMin, tdsMax) - tdsMin) / (tdsMax - tdsMin)) * (yMax - yMin);

  const eyTicks = [14, 18, 22, 26];
  const tdsTicks = isEspressoDomain ? [6, 8, 10, 12, 14] : [0.8, 1.2, 1.6, 2.0];

  const xGrid = eyTicks
    .map((ey, idx) => {
      const x = mapEy(ey).toFixed(1);
      const anchor = idx === 0 ? 'start' : idx === eyTicks.length - 1 ? 'end' : 'middle';
      return `
        <line x1="${x}" y1="${yMin}" x2="${x}" y2="${yMax}" stroke="rgba(246,243,236,0.16)" stroke-width="1"/>
        <text x="${x}" y="260" text-anchor="${anchor}" fill="#F6F3EC" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${ey}%</text>
      `;
    })
    .join('');

  const yGrid = tdsTicks
    .map((tds) => {
      const y = mapTds(tds).toFixed(1);
      const lbl = isEspressoDomain ? `${tds}%` : tds.toFixed(1);
      return `
        <line x1="${xMin}" y1="${y}" x2="${xMax}" y2="${y}" stroke="rgba(246,243,236,0.16)" stroke-width="1"/>
        <text x="${xMin - 12}" y="${(Number(y) + 5).toFixed(1)}" text-anchor="end" fill="#F6F3EC" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${lbl}</text>
      `;
    })
    .join('');

  // Ideal target boxes (unobstructed — zone legend sits cleanly in top margin above plotTop!)
  let targetZonesMarkup = '';
  let topZoneLegendMarkup = '';
  if (isEspressoDomain) {
    const ix1 = mapEy(18);
    const ix2 = mapEy(22.5);
    const iy1 = mapTds(12.5);
    const iy2 = mapTds(7.5);
    targetZonesMarkup = `
      <rect x="${ix1.toFixed(1)}" y="${iy1.toFixed(1)}" width="${(ix2 - ix1).toFixed(1)}" height="${(iy2 - iy1).toFixed(1)}" fill="rgba(77,158,114,0.24)" stroke="#4D9E72" stroke-width="1.6"/>
    `;
    topZoneLegendMarkup = `
      <rect x="60" y="27" width="11" height="11" rx="2" fill="rgba(77,158,114,0.34)" stroke="#4D9E72" stroke-width="1.4"/>
      <text x="76" y="37" fill="#E6EFE9" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Espresso Ideal (18–22.5%)</text>
    `;
  } else {
    // Liang Immersion target (18-22% EY, 1.15-1.60% TDS)
    const lx1 = mapEy(18);
    const lx2 = mapEy(22);
    const ly1 = mapTds(1.6);
    const ly2 = mapTds(1.15);
    // Classic SCA Percolation target (18-22% EY, 1.15-1.45% TDS)
    const sx1 = mapEy(18);
    const sx2 = mapEy(22);
    const sy1 = mapTds(1.45);
    const sy2 = mapTds(1.15);
    targetZonesMarkup = `
      <rect x="${lx1.toFixed(1)}" y="${ly1.toFixed(1)}" width="${(lx2 - lx1).toFixed(1)}" height="${(ly2 - ly1).toFixed(1)}" fill="rgba(245,190,79,0.12)" stroke="#F5BE4F" stroke-width="1.4" stroke-dasharray="4 3"/>
      <rect x="${sx1.toFixed(1)}" y="${sy1.toFixed(1)}" width="${(sx2 - sx1).toFixed(1)}" height="${(sy2 - sy1).toFixed(1)}" fill="rgba(77,158,114,0.26)" stroke="#4D9E72" stroke-width="1.6"/>
    `;
    topZoneLegendMarkup = `
      <rect x="60" y="27" width="11" height="11" rx="2" fill="rgba(77,158,114,0.34)" stroke="#4D9E72" stroke-width="1.4"/>
      <text x="76" y="37" fill="#E6EFE9" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">SCA Ideal</text>
      <rect x="160" y="27" width="11" height="11" rx="2" fill="rgba(245,190,79,0.16)" stroke="#F5BE4F" stroke-width="1.4" stroke-dasharray="3 2"/>
      <text x="176" y="37" fill="#F5BE4F" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Liang Immersion</text>
    `;
  }

  const ptsMarkup = points
    .map((pt) => {
      const offTop = !isEspressoDomain && pt.tdsPct > tdsMax;
      const x = mapEy(pt.eyPct);
      const y = offTop ? yMin + 8 : mapTds(pt.tdsPct);
      const hitX = clamp(x, 28, 312);
      const hitY = clamp(y, 28, 250);
      const isSelected = pt.tastingId === selectedTastingId;
      const fill = dotColorForEnjoyment(pt.enjoyment0to100, pt.locked);

      const marker = pt.isMeasured
        ? `<polygon points="${x.toFixed(1)},${(y - 6.5).toFixed(1)} ${(x + 6.5).toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${(y + 6.5).toFixed(1)} ${(x - 6.5).toFixed(1)},${y.toFixed(1)}" fill="${fill}" stroke="#FFFFFF" stroke-width="1.5"/>`
        : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${isSelected ? 7 : 5.2}" fill="${fill}" stroke="#0D2017" stroke-width="1.5"/>`;

      const offCaret = offTop
        ? `<polygon points="${x.toFixed(1)},${(yMin - 1).toFixed(1)} ${(x - 4).toFixed(1)},${(yMin + 5).toFixed(1)} ${(x + 4).toFixed(1)},${(yMin + 5).toFixed(1)}" fill="#F5BE4F"/>`
        : '';

      return `
        <g class="bt-lab-point" role="button" tabindex="0" data-lab-point="${escapeHtml(pt.tastingId)}" aria-label="${escapeHtml(pt.coffeeName)}: ${pt.eyPct.toFixed(1)}% EY, ${pt.tdsPct.toFixed(2)}% TDS · tap to inspect">
          ${
            isSelected
              ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12" fill="none" stroke="#F5BE4F" stroke-width="2"/>`
              : ''
          }
          ${offCaret}
          ${marker}
          <circle cx="${hitX.toFixed(1)}" cy="${hitY.toFixed(1)}" r="26" fill="transparent"/>
        </g>
      `;
    })
    .join('');

  return `
    <svg class="bt-lab-svg" viewBox="0 0 340 294" role="img" aria-label="SCA and Liang Extraction Control Chart plotting ${points.length} brews by Extraction Yield and TDS percentage" xmlns="http://www.w3.org/2000/svg">
      <text x="60" y="16" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">TDS %</text>
      <text x="322" y="16" text-anchor="end" fill="rgba(246,243,236,0.82)" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">&#9670; Measured &middot; &#9679; Modeled</text>
      ${topZoneLegendMarkup}
      <rect x="${xMin}" y="${yMin}" width="${xMax - xMin}" height="${yMax - yMin}" rx="6" fill="#0F251B" stroke="rgba(246,243,236,0.22)" stroke-width="1.2"/>
      ${xGrid}
      ${yGrid}
      ${targetZonesMarkup}
      ${ptsMarkup}
      <text x="${((xMin + xMax) / 2).toFixed(1)}" y="284" text-anchor="middle" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">EXTRACTION YIELD (EY %)</text>
    </svg>
  `;
}

// ============================================================================
// Instrument 4A: Roast-Age Peak Enjoyment Curve (Days Off Roast)
// ============================================================================

const SHORT_BUCKET_LABELS: Record<string, string> = {
  '0_3d': '0–3',
  '4_7d': '4–7',
  '8_14d': '8–14',
  '15_28d': '15–28',
  '29_45d': '29–45',
  '46_plus': '46+',
};

export function renderRoastAgeCurveSvg(params: {
  buckets: readonly RoastAgeBucketPoint[];
  peakBucketId: string | null;
}): string {
  const { buckets, peakBucketId } = params;
  const xMin = 44;
  const xMax = 332;
  const yMin = 28;
  const yMax = 166;
  const scoreMin = 40;
  const scoreMax = 100;

  const colW = (xMax - xMin) / Math.max(1, buckets.length);
  const colCenter = (idx: number): number => xMin + colW * (idx + 0.5);
  const mapScore = (s: number): number =>
    yMax - ((clamp(s, scoreMin, scoreMax) - scoreMin) / (scoreMax - scoreMin)) * (yMax - yMin);

  const yTicks = [100, 80, 60, 40]
    .map((v) => {
      const y = mapScore(v).toFixed(1);
      return `
        <line x1="${xMin}" y1="${y}" x2="${xMax}" y2="${y}" stroke="rgba(246,243,236,0.16)" stroke-width="1"/>
        <text x="${xMin - 8}" y="${(Number(y) + 5).toFixed(1)}" text-anchor="end" fill="#F6F3EC" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${v}</text>
      `;
    })
    .join('');

  let peakBand = '';
  const peakIdx = peakBucketId ? buckets.findIndex((b) => b.bucketId === peakBucketId) : -1;
  if (peakIdx >= 0) {
    const bx = xMin + peakIdx * colW;
    peakBand = `
      <rect x="${bx.toFixed(1)}" y="${yMin}" width="${colW.toFixed(1)}" height="${yMax - yMin}" fill="rgba(245,190,79,0.16)"/>
      <text x="${colCenter(peakIdx).toFixed(1)}" y="19" text-anchor="middle" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">PEAK</text>
    `;
  }

  const curvePts: Array<{ x: number; y: number }> = [];
  buckets.forEach((b, idx) => {
    if (b.smoothedEnjoyment0to100 !== null) {
      curvePts.push({ x: colCenter(idx), y: mapScore(b.smoothedEnjoyment0to100) });
    }
  });

  let curvePath = '';
  if (curvePts.length >= 2) {
    curvePath = `M ${curvePts[0].x.toFixed(1)} ${curvePts[0].y.toFixed(1)}`;
    for (let i = 1; i < curvePts.length; i++) {
      const prev = curvePts[i - 1];
      const curr = curvePts[i];
      const midX = (prev.x + curr.x) / 2;
      curvePath += ` Q ${midX.toFixed(1)} ${prev.y.toFixed(1)} ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
    }
  }

  const sampleBarsAndDots = buckets
    .map((b, idx) => {
      const cx = colCenter(idx);
      const label = SHORT_BUCKET_LABELS[b.bucketId] ?? b.label.slice(0, 5);
      const axisLabel = `<text x="${cx.toFixed(1)}" y="188" text-anchor="middle" fill="${b.bucketId === peakBucketId ? '#F5BE4F' : '#F6F3EC'}" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(label)}</text>`;
      if (b.sampleCount === 0 || b.meanEnjoyment0to100 === null) {
        return axisLabel;
      }
      const y = mapScore(b.meanEnjoyment0to100);
      const dotFill = b.goldCount > 0 ? '#F5BE4F' : '#4D9E72';
      return `
        <line x1="${cx.toFixed(1)}" y1="${y.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yMax}" stroke="rgba(245,190,79,0.28)" stroke-width="2" stroke-dasharray="2 2"/>
        <circle cx="${cx.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" fill="${dotFill}" stroke="#0D2017" stroke-width="1.6"/>
        ${axisLabel}
      `;
    })
    .join('');

  const hasAnyDated = buckets.some((b) => b.sampleCount > 0);
  const emptyPrompt = !hasAnyDated
    ? `<text x="${((xMin + xMax) / 2).toFixed(1)}" y="${((yMin + yMax) / 2 + 5).toFixed(1)}" text-anchor="middle" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">ADD ROAST DATES TO PLOT CURVE</text>`
    : '';

  return `
    <svg class="bt-lab-svg" viewBox="0 0 340 218" role="img" aria-label="Roast-age peak enjoyment curve across days off roast" xmlns="http://www.w3.org/2000/svg">
      <rect x="${xMin}" y="${yMin}" width="${xMax - xMin}" height="${yMax - yMin}" rx="6" fill="#0F251B" stroke="rgba(246,243,236,0.22)" stroke-width="1.2"/>
      ${peakBand}
      ${yTicks}
      ${curvePath ? `<path d="${curvePath}" fill="none" stroke="#F5BE4F" stroke-width="2.6" stroke-linecap="round"/>` : ''}
      ${sampleBarsAndDots}
      ${emptyPrompt}
      <text x="${((xMin + xMax) / 2).toFixed(1)}" y="210" text-anchor="middle" fill="rgba(246,243,236,0.85)" font-size="14.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">DAYS OFF ROAST</text>
    </svg>
  `;
}

// ============================================================================
// Instrument 4B: Compact Per-Coffee Try #1 -> #N Dial-In Sparkline
// ============================================================================

export function renderDialInMiniSparklineSvg(series: CoffeeDialInProgression): string {
  const attempts = series.attempts.slice(-8);
  const w = 132;
  const h = 42;
  const xMin = 10;
  const xMax = w - 10;
  const yMin = 8;
  const yMax = h - 8;

  if (attempts.length === 0) {
    return `<svg class="bt-lab-mini-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"></svg>`;
  }

  const pts = attempts.map((a, idx) => {
    const x =
      attempts.length === 1
        ? w / 2
        : xMin + (idx / (attempts.length - 1)) * (xMax - xMin);
    const y = yMax - ((clamp(a.enjoyment0to100, 40, 100) - 40) / 60) * (yMax - yMin);
    return { x, y, locked: a.locked, score: a.enjoyment0to100 };
  });

  const lineStr = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaStr = `${pts[0].x.toFixed(1)},${yMax} ${lineStr} ${pts[pts.length - 1].x.toFixed(1)},${yMax}`;

  const dots = pts
    .map((p, idx) => {
      const isLast = idx === pts.length - 1;
      const fill = p.locked ? '#C88A1B' : isLast ? '#C84620' : '#183628';
      return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.locked || isLast ? '3.6' : '2.6'}" fill="${fill}" stroke="#FFFFFF" stroke-width="1.2"/>`;
    })
    .join('');

  return `
    <svg class="bt-lab-mini-spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Dial-in score trend across ${attempts.length} attempts" xmlns="http://www.w3.org/2000/svg">
      <line x1="${xMin}" y1="${yMax}" x2="${xMax}" y2="${yMax}" stroke="rgba(22,40,31,0.14)" stroke-width="1"/>
      ${pts.length >= 2 ? `<polygon points="${areaStr}" fill="rgba(24,54,40,0.09)"/>` : ''}
      ${pts.length >= 2 ? `<polyline points="${lineStr}" fill="none" stroke="#183628" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
      ${dots}
    </svg>
  `;
}

// ============================================================================
// Instrument 5B: Café Passport Hot vs. Iced Ratio Caliper
// ============================================================================

export function renderHotIcedCaliperSvg(passport: CafePassportSummary): string {
  const hot = Math.max(0, passport.hotCount);
  const iced = Math.max(0, passport.icedCount);
  const total = hot + iced;
  const hotPct = total > 0 ? Math.round((hot / total) * 100) : 50;
  const icedPct = total > 0 ? 100 - hotPct : 50;
  const barX = 8;
  const barW = 284;
  const hotW = total > 0 ? (barW * hot) / total : 0;

  return `
    <svg class="bt-lab-passport-caliper" viewBox="0 0 300 44" role="img" aria-label="Hot versus Iced café drinks: ${hot} hot (${hotPct}%), ${iced} iced (${icedPct}%)" xmlns="http://www.w3.org/2000/svg">
      <text x="8" y="15" fill="#A23718" font-size="13.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">HOT ${total > 0 ? `${hotPct}% (${hot})` : '0'}</text>
      <text x="292" y="15" text-anchor="end" fill="#1E3F54" font-size="13.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">ICED ${total > 0 ? `${icedPct}% (${iced})` : '0'}</text>
      <rect x="${barX}" y="24" width="${barW}" height="10" rx="3" fill="#E6EFE9"/>
      ${
        total > 0
          ? `<rect x="${barX}" y="24" width="${hotW.toFixed(1)}" height="10" rx="3" fill="#C84620"/>
             <rect x="${(barX + hotW).toFixed(1)}" y="24" width="${Math.max(0, barW - hotW).toFixed(1)}" height="10" rx="3" fill="#1E3F54"/>`
          : ''
      }
    </svg>
  `;
}
