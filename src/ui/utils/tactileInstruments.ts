/**
 * BeanTelligence — Shared Custom SVG Tactile Instrument Library (Sprint 8 — v1.2.0)
 * Design lineage: Dieter Rams / Braun, Teenage Engineering OP-1, Fellow, Glitch Coffee Tokyo.
 *
 * Pure, zero-dependency vector micro-instruments locked strictly to the 60-30-10
 * Botanical Daylight + Matte Forest (#183628) + Brass (#F5BE4F) + Terracotta (#C84620) palette:
 *  - Graduated Borosilicate Carafe & Brass Ratio Caliper (`#/gear`)
 *  - Boiling-Point Stem Thermometer & GH/KH Mineral Window Calipers (`#/gear` Lab drawer)
 *  - Mountain Elevation Barometer (`#/entry` Back of 3D DAK Bag Card)
 *  - Machined Sensory Target Optical Reticle & Semicircular 60–100 SCA Arc Meter (`#/cupping`)
 *  - Before → After Grind / Thermal / Ratio / Time Shift Micro-Instruments & Trail Sparkline (`#/dial-in`)
 *  - Dynamic Layer-Accurate SVG Café Drink Cutaway Glass & Passport Emblem (`#/shop`)
 */

import type { ElevationClass, TempUnit } from '../../core/contracts.ts';
import { escapeHtml, formatRatio } from './formatters.ts';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Number.isFinite(val) ? val : min));
}

function polarPt(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const [x1, y1] = polarPt(cx, cy, r, startDeg);
  const [x2, y2] = polarPt(cx, cy, r, endDeg);
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

// ============================================================================
// 1. #/gear — Graduated Borosilicate Vessel + Machined Brass Ratio Caliper
// ============================================================================

export function renderCarafeVolumeGaugeSvg(params: {
  waterG: number;
  minG: number;
  maxG: number;
  doseG: number;
  ratio: number;
  isEspresso: boolean;
  iceG?: number;
}): string {
  const { waterG, minG, maxG, ratio, isEspresso, iceG = 0 } = params;
  const span = Math.max(1, maxG - minG);
  const fillFrac = clamp((waterG - minG) / span, 0.08, 0.96);

  // Vessel body coordinates inside 84x78 viewBox (with clean breathing room above bottom gram label)
  const vesselTopY = 14;
  const vesselBotY = 60;
  const vesselH = vesselBotY - vesselTopY;
  const liquidY = vesselBotY - vesselH * fillFrac;
  const clipId = isEspresso ? 'bt-shot-clip' : 'bt-carafe-clip';
  const vesselPath = isEspresso
    ? 'M 22 14 L 62 14 L 57 56 Q 56 60 51 60 L 33 60 Q 28 60 27 56 Z'
    : 'M 29 10 L 55 10 L 52 20 L 64 52 Q 66 60 57 60 L 27 60 Q 18 60 20 52 L 32 20 Z';

  // Graduated etching marks along right glass wall
  const ticks = [0.22, 0.45, 0.68, 0.88]
    .map((frac, idx) => {
      const y = (vesselBotY - vesselH * frac).toFixed(1);
      const major = idx % 2 === 1;
      const x1 = isEspresso ? (major ? 46 : 50) : major ? 44 : 49;
      const x2 = isEspresso ? 56 : 57;
      return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="rgba(246,243,236,0.68)" stroke-width="${major ? '1.4' : '1'}" stroke-linecap="round"/>`;
    })
    .join('');

  const iceOverlay =
    iceG > 0
      ? `<g opacity="0.88">
          <rect x="29" y="${Math.max(18, liquidY - 4).toFixed(1)}" width="10" height="9" rx="1.8" transform="rotate(-11 34 ${(liquidY + 1).toFixed(1)})" fill="#E6EFE9" stroke="#1E3F54" stroke-width="1"/>
          <rect x="43" y="${Math.max(20, liquidY - 2).toFixed(1)}" width="9" height="8" rx="1.6" transform="rotate(14 47 ${(liquidY + 2).toFixed(1)})" fill="#FFFFFF" stroke="#1E3F54" stroke-width="1"/>
        </g>`
      : '';

  const cremaBand = isEspresso
    ? `<rect x="18" y="${liquidY.toFixed(1)}" width="48" height="6.5" fill="#D99B26"/>`
    : `<ellipse cx="42" cy="${liquidY.toFixed(1)}" rx="20" ry="2.2" fill="#F5BE4F" opacity="0.72"/>`;

  // Machined Brass Ratio Caliper (wide 320x78 viewBox so headers NEVER collide and slide rule spans full bezel)
  const rMin = isEspresso ? 1.2 : 11;
  const rMax = isEspresso ? 3.5 : 19;
  const sweetLow = isEspresso ? 1.8 : 15;
  const sweetHigh = isEspresso ? 2.4 : 17;
  const rPos = (r: number): number => 14 + clamp((r - rMin) / (rMax - rMin), 0, 1) * 292;

  const markerX = rPos(ratio);
  const sweetX1 = rPos(sweetLow);
  const sweetX2 = rPos(sweetHigh);
  const caliperTicks: string[] = [];
  const tickCount = 24;
  for (let i = 0; i <= tickCount; i++) {
    const x = (14 + (i / tickCount) * 292).toFixed(1);
    const isMajor = i % 6 === 0;
    caliperTicks.push(
      `<line x1="${x}" y1="${isMajor ? 33 : 36}" x2="${x}" y2="45" stroke="${isMajor ? '#F6F3EC' : 'rgba(246,243,236,0.38)'}" stroke-width="${isMajor ? '1.6' : '1'}" stroke-linecap="round"/>`,
    );
  }

  const leftPole = isEspresso ? 'Ristretto' : 'Rich 1:12';
  const midPole = isEspresso ? '1:2 Sweet Spot' : 'Balanced 1:16';
  const rightPole = isEspresso ? 'Lungo' : 'Light 1:18';
  const strengthTag = isEspresso
    ? ratio < 1.8
      ? 'Ristretto'
      : ratio > 2.4
        ? 'Lungo'
        : 'Normale'
    : ratio < 14.8
      ? 'Full Body'
      : ratio > 17.2
        ? 'Tea-Like'
        : 'Balanced';

  return `
    <div class="bt-vessel-instrument" role="img" aria-label="${Math.round(waterG)} grams ${isEspresso ? 'espresso yield' : 'brew water'} at ${formatRatio(ratio)} ratio (${strengthTag})">
      <svg class="bt-vessel-instrument__glass" viewBox="0 0 84 78" width="84" height="78" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <clipPath id="${clipId}">
            <path d="${vesselPath}"/>
          </clipPath>
        </defs>
        <rect x="2" y="2" width="80" height="74" rx="6" fill="#0D2017"/>
        <path d="${vesselPath}" fill="#183628" stroke="rgba(246,243,236,0.52)" stroke-width="1.6" stroke-linejoin="round"/>
        <g clip-path="url(#${clipId})">
          <rect x="14" y="${liquidY.toFixed(1)}" width="56" height="${(vesselBotY - liquidY + 4).toFixed(1)}" fill="${iceG > 0 ? '#2F556D' : '#8E2F12'}"/>
          <rect x="14" y="${(liquidY + 3).toFixed(1)}" width="56" height="${(vesselBotY - liquidY + 2).toFixed(1)}" fill="${iceG > 0 ? '#1E3F54' : '#5C2412'}" opacity="0.72"/>
          ${cremaBand}
          ${iceOverlay}
        </g>
        <path d="${vesselPath}" fill="none" stroke="#F6F3EC" stroke-width="1.5" stroke-linejoin="round"/>
        ${ticks}
        <text x="42" y="72.5" text-anchor="middle" fill="#F5BE4F" font-size="10" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${Math.round(waterG)} g</text>
      </svg>

      <svg class="bt-vessel-instrument__caliper" viewBox="0 0 320 78" preserveAspectRatio="xMidYMid meet" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <text x="14" y="17" fill="rgba(246,243,236,0.78)" font-size="10" font-weight="700" letter-spacing="0.07em" font-family="Plus Jakarta Sans, sans-serif">RATIO CALIPER</text>
        <text x="306" y="17" text-anchor="end" fill="#F5BE4F" font-size="12" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(formatRatio(ratio))} · ${escapeHtml(strengthTag)}</text>
        <rect x="14" y="38" width="292" height="6" rx="2" fill="#0D2017"/>
        <rect x="${sweetX1.toFixed(1)}" y="37" width="${Math.max(12, sweetX2 - sweetX1).toFixed(1)}" height="8" rx="2" fill="#2D6345"/>
        ${caliperTicks.join('')}
        <line x1="${markerX.toFixed(1)}" y1="27" x2="${markerX.toFixed(1)}" y2="51" stroke="#F5BE4F" stroke-width="2.6" stroke-linecap="round"/>
        <polygon points="${markerX.toFixed(1)},22 ${(markerX - 5.5).toFixed(1)},30 ${(markerX + 5.5).toFixed(1)},30" fill="#C84620" stroke="#F6F3EC" stroke-width="1"/>
        <text x="14" y="64" fill="rgba(246,243,236,0.74)" font-size="9.5" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(leftPole)}</text>
        <text x="160" y="64" text-anchor="middle" fill="#E6EFE9" font-size="9.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(midPole)}</text>
        <text x="306" y="64" text-anchor="end" fill="rgba(246,243,236,0.74)" font-size="9.5" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(rightPole)}</text>
      </svg>
    </div>
  `;
}

// ============================================================================
// 2. #/gear Lab Physics — Boil-Point Stem Thermometer & GH/KH Mineral Windows
// ============================================================================

export function renderBoilPointGaugeSvg(params: {
  brewTempF: number;
  boilCapF: number;
  altitudeFt: number;
  unit: TempUnit;
}): string {
  const { brewTempF, boilCapF, altitudeFt, unit } = params;
  const minF = 175;
  const maxF = 214;
  const xOf = (f: number): number => 12 + clamp((f - minF) / (maxF - minF), 0, 1) * 236;
  const brewX = xOf(brewTempF);
  const capX = xOf(boilCapF);
  const fmt = (f: number): string =>
    unit === 'C' ? `${Math.round(((f - 32) * 5) / 9)}°C` : `${Math.round(f)}°F`;

  const ticks = [180, 190, 200, 210]
    .map((f) => {
      const x = xOf(f).toFixed(1);
      return `<line x1="${x}" y1="25" x2="${x}" y2="34" stroke="rgba(22,40,31,0.34)" stroke-width="1.2"/><text x="${x}" y="46" text-anchor="middle" fill="#55685E" font-size="9" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${fmt(f)}</text>`;
    })
    .join('');

  return `
    <svg class="bt-micro-gauge" viewBox="0 0 260 52" role="img" aria-label="Brew temp ${fmt(brewTempF)} against boiling cap ${fmt(boilCapF)} at ${Math.round(altitudeFt)} feet" xmlns="http://www.w3.org/2000/svg">
      <text x="12" y="13" fill="#16281F" font-size="9.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">TEMP vs BOIL (${Math.round(altitudeFt).toLocaleString()} ft)</text>
      <text x="248" y="13" text-anchor="end" fill="#A63C1E" font-size="10" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${fmt(brewTempF)} / ${fmt(boilCapF)}</text>
      <rect x="12" y="22" width="236" height="6" rx="3" fill="#E6EFE9"/>
      <rect x="${capX.toFixed(1)}" y="22" width="${Math.max(0, 248 - capX).toFixed(1)}" height="6" rx="2" fill="#FBEEEC"/>
      <rect x="12" y="22" width="${Math.max(6, brewX - 12).toFixed(1)}" height="6" rx="3" fill="#C84620"/>
      <line x1="${capX.toFixed(1)}" y1="17" x2="${capX.toFixed(1)}" y2="33" stroke="#1E3F54" stroke-width="2" stroke-dasharray="2 1.5"/>
      <circle cx="${brewX.toFixed(1)}" cy="25" r="4.8" fill="#C84620" stroke="#FFFFFF" stroke-width="1.5"/>
      ${ticks}
    </svg>
  `;
}

export function renderMineralWindowGaugeSvg(ghPpm: number, khPpm: number): string {
  const ghX = 14 + clamp(ghPpm / 200, 0, 1) * 192;
  const khX = 14 + clamp(khPpm / 140, 0, 1) * 192;
  const ghIdealX1 = 14 + (50 / 200) * 192;
  const ghIdealW = ((100 - 50) / 200) * 192;
  const khIdealX1 = 14 + (25 / 140) * 192;
  const khIdealW = ((55 - 25) / 140) * 192;

  return `
    <svg class="bt-micro-gauge" viewBox="0 0 220 50" role="img" aria-label="Water mineral balance: ${ghPpm} ppm total hardness GH and ${khPpm} ppm alkalinity KH" xmlns="http://www.w3.org/2000/svg">
      <text x="14" y="11" fill="#16281F" font-size="8.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">GH HARDNESS (SCA 50–100)</text>
      <text x="206" y="11" text-anchor="end" fill="#183628" font-size="9" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${ghPpm} ppm</text>
      <rect x="14" y="15" width="192" height="5" rx="2" fill="#E6EFE9"/>
      <rect x="${ghIdealX1.toFixed(1)}" y="14" width="${ghIdealW.toFixed(1)}" height="7" rx="2" fill="#2D6345" opacity="0.34"/>
      <circle cx="${ghX.toFixed(1)}" cy="17.5" r="4" fill="#183628" stroke="#F5BE4F" stroke-width="1.5"/>

      <text x="14" y="34" fill="#16281F" font-size="8.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">KH BUFFER (SCA 25–55)</text>
      <text x="206" y="34" text-anchor="end" fill="#1E3F54" font-size="9" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${khPpm} ppm</text>
      <rect x="14" y="38" width="192" height="5" rx="2" fill="#E6EFE9"/>
      <rect x="${khIdealX1.toFixed(1)}" y="37" width="${khIdealW.toFixed(1)}" height="7" rx="2" fill="#1E3F54" opacity="0.28"/>
      <circle cx="${khX.toFixed(1)}" cy="40.5" r="4" fill="#C84620" stroke="#FFFFFF" stroke-width="1.5"/>
    </svg>
  `;
}

// ============================================================================
// 3. #/entry — Topographic Mountain Elevation Barometer (Back of 3D DAK Bag)
// ============================================================================

export function renderElevationMeterSvg(
  elevationM: number | undefined,
  elevationClass: ElevationClass,
): string {
  const inferredM =
    typeof elevationM === 'number' && Number.isFinite(elevationM) && elevationM > 0
      ? elevationM
      : elevationClass === 'very_high'
        ? 2100
        : elevationClass === 'high'
          ? 1800
          : elevationClass === 'mid'
            ? 1400
            : elevationClass === 'low'
              ? 1000
              : 0;
  const hasVal = inferredM > 0;
  const norm = hasVal ? clamp((inferredM - 700) / 1700, 0.08, 0.96) : 0.5;
  const pinX = 16 + norm * 328;
  const pinY = 52 - norm * 24;
  const readout = hasVal
    ? typeof elevationM === 'number' && elevationM > 0
      ? `${Math.round(elevationM)} m`
      : elevationClass.replace('_', ' ').toUpperCase()
    : 'ELEVATION UNSET';

  return `
    <svg class="bt-bag-elev-svg" viewBox="0 0 360 62" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Bean growing elevation barometer: ${escapeHtml(readout)}" xmlns="http://www.w3.org/2000/svg">
      <text x="8" y="13" fill="#3D5247" font-size="9.5" font-weight="700" letter-spacing="0.06em" font-family="Plus Jakarta Sans, sans-serif">ALTITUDE DENSITY</text>
      <text x="352" y="13" text-anchor="end" fill="#183628" font-size="10.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(readout)}</text>
      <path d="M 8 54 L 84 42 L 166 46 L 254 31 L 324 25 L 352 54 Z" fill="rgba(24,54,40,0.11)"/>
      <path d="M 8 54 L 84 42 L 166 46 L 254 31 L 324 25 L 352 54" fill="none" stroke="#183628" stroke-width="1.6" stroke-linejoin="round"/>
      <line x1="8" y1="54" x2="352" y2="54" stroke="rgba(22,40,31,0.28)" stroke-width="1"/>
      <line x1="${pinX.toFixed(1)}" y1="${pinY.toFixed(1)}" x2="${pinX.toFixed(1)}" y2="54" stroke="${hasVal ? '#C84620' : '#55685E'}" stroke-width="1.5" stroke-dasharray="2.5 2"/>
      <circle cx="${pinX.toFixed(1)}" cy="${pinY.toFixed(1)}" r="4.8" fill="${hasVal ? '#C84620' : '#55685E'}" stroke="#FFF8E7" stroke-width="1.6"/>
    </svg>
  `;
}

// ============================================================================
// 4. #/cupping — Sensory Target Optical Reticle & Semicircular 60–100 SCA Meter
// ============================================================================

export function renderSensoryTargetReticleSvg(): string {
  const ticks: string[] = [];
  for (const offset of [-32, -16, 16, 32]) {
    const pos = 100 + offset;
    ticks.push(
      `<line x1="${pos}" y1="96" x2="${pos}" y2="104" stroke="rgba(24,54,40,0.42)" stroke-width="1.3"/>`,
      `<line x1="96" y1="${pos}" x2="104" y2="${pos}" stroke="rgba(24,54,40,0.42)" stroke-width="1.3"/>`,
    );
  }
  return `
    <svg class="bt-taste-pad__reticle" viewBox="0 0 200 200" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <circle cx="100" cy="100" r="88" fill="none" stroke="rgba(24,54,40,0.16)" stroke-width="1.1"/>
      <circle cx="100" cy="100" r="58" fill="none" stroke="rgba(24,54,40,0.22)" stroke-width="1.1" stroke-dasharray="3 3"/>
      <circle cx="100" cy="100" r="28" fill="rgba(45,99,69,0.14)" stroke="#2D6345" stroke-width="1.6" stroke-dasharray="4 2.5"/>
      <line x1="12" y1="100" x2="188" y2="100" stroke="rgba(24,54,40,0.28)" stroke-width="1.1"/>
      <line x1="100" y1="12" x2="100" y2="188" stroke="rgba(24,54,40,0.28)" stroke-width="1.1"/>
      ${ticks.join('')}
      <text x="100" y="95" text-anchor="middle" fill="#1F4734" font-size="7.5" font-weight="700" letter-spacing="0.06em" font-family="Plus Jakarta Sans, sans-serif">SWEET</text>
      <text x="100" y="106" text-anchor="middle" fill="#1F4734" font-size="7.5" font-weight="700" letter-spacing="0.06em" font-family="Plus Jakarta Sans, sans-serif">SPOT</text>
      <circle cx="26" cy="26" r="2" fill="rgba(200,138,27,0.45)"/>
      <circle cx="174" cy="26" r="2" fill="rgba(200,70,32,0.45)"/>
      <circle cx="26" cy="174" r="2" fill="rgba(30,63,84,0.45)"/>
      <circle cx="174" cy="174" r="2" fill="rgba(200,70,32,0.45)"/>
    </svg>
  `;
}

export function renderScaScoreArcGaugeSvg(score: number): string {
  const clamped = clamp(score, 60, 100);
  const norm = (clamped - 60) / 40;
  // Semicircle from -90 deg (left, 60) to +90 deg (right, 100)
  const cx = 104;
  const cy = 96;
  const r = 74;
  const angleOf = (val: number): number => -90 + ((clamp(val, 60, 100) - 60) / 40) * 180;
  const needleAngle = angleOf(clamped);

  const tier =
    clamped >= 90
      ? 'Presidential'
      : clamped >= 85
        ? 'Excellent'
        : clamped >= 80
          ? 'Very Good'
          : 'Commercial';

  const ticks: string[] = [];
  for (let v = 60; v <= 100; v += 2.5) {
    const a = angleOf(v);
    const major = v % 10 === 0 || v === 85 || v === 95;
    const [x1, y1] = polarPt(cx, cy, major ? r - 12 : r - 8, a);
    const [x2, y2] = polarPt(cx, cy, r - 2, a);
    ticks.push(
      `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${major ? '#F6F3EC' : 'rgba(246,243,236,0.36)'}" stroke-width="${major ? '1.8' : '1'}" stroke-linecap="round"/>`,
    );
  }

  const scaleNums = [60, 80, 85, 90, 100]
    .map((v) => {
      const [lx, ly] = polarPt(cx, cy, r + 11, angleOf(v));
      return `<text x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" text-anchor="middle" fill="${v >= 85 ? '#F5BE4F' : 'rgba(246,243,236,0.72)'}" font-size="8.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${v}</text>`;
    })
    .join('');

  const [nx1, ny1] = polarPt(cx, cy, r - 20, needleAngle);
  const [nx2, ny2] = polarPt(cx, cy, r - 1, needleAngle);
  const [tipX, tipY] = polarPt(cx, cy, r - 11, needleAngle);

  return `
    <svg class="bt-sca-arc-svg" viewBox="0 0 208 112" width="208" height="112" role="img" aria-label="SCA Affective Score gauge at ${clamped.toFixed(2)} (${tier})" xmlns="http://www.w3.org/2000/svg">
      <path d="${arcPath(cx, cy, r, -90, 90)}" fill="none" stroke="#0D2017" stroke-width="9" stroke-linecap="round"/>
      <path d="${arcPath(cx, cy, r, angleOf(60), angleOf(80))}" fill="none" stroke="rgba(246,243,236,0.22)" stroke-width="5.5"/>
      <path d="${arcPath(cx, cy, r, angleOf(80), angleOf(85))}" fill="none" stroke="#4D8B68" stroke-width="5.5"/>
      <path d="${arcPath(cx, cy, r, angleOf(85), angleOf(90))}" fill="none" stroke="#F5BE4F" stroke-width="5.5"/>
      <path d="${arcPath(cx, cy, r, angleOf(90), angleOf(100))}" fill="none" stroke="#C84620" stroke-width="5.5"/>
      ${norm > 0.01 ? `<path d="${arcPath(cx, cy, r, -90, needleAngle)}" fill="none" stroke="#F5BE4F" stroke-width="2.2" opacity="0.9"/>` : ''}
      ${ticks.join('')}
      ${scaleNums}
      <line x1="${nx1.toFixed(1)}" y1="${ny1.toFixed(1)}" x2="${nx2.toFixed(1)}" y2="${ny2.toFixed(1)}" stroke="#F5BE4F" stroke-width="3.6" stroke-linecap="round"/>
      <circle cx="${tipX.toFixed(1)}" cy="${tipY.toFixed(1)}" r="3.4" fill="#C84620" stroke="#F6F3EC" stroke-width="1.2"/>
      <text x="${cx}" y="78" text-anchor="middle" fill="#FFFFFF" font-size="25" font-weight="600" font-family="Fraunces, Georgia, serif">${clamped.toFixed(2)}</text>
      <text x="${cx}" y="94" text-anchor="middle" fill="#F5BE4F" font-size="9" font-weight="700" letter-spacing="0.09em" font-family="Plus Jakarta Sans, sans-serif">${tier.toUpperCase()}</text>
    </svg>
  `;
}

// ============================================================================
// 5. #/dial-in — Before → After Shift Micro-Instruments on #183628 Forest Bezel
// ============================================================================

export function renderGrindShiftArcSvg(deltaUm: number): string {
  // -120..+120 um mapped across -68..+68 degrees from vertical
  const shiftAngle = clamp((deltaUm / 120) * 65, -65, 65);
  const cx = 54;
  const cy = 44;
  const r = 30;
  const [bx, by] = polarPt(cx, cy, r - 4, 0);
  const [ax, ay] = polarPt(cx, cy, r - 4, shiftAngle);
  const active = deltaUm !== 0;

  return `
    <svg class="bt-delta-gauge" viewBox="0 0 108 50" width="108" height="50" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <path d="${arcPath(cx, cy, r, -72, 72)}" fill="none" stroke="rgba(246,243,236,0.22)" stroke-width="4.2" stroke-linecap="round"/>
      ${
        active
          ? `<path d="${arcPath(cx, cy, r, Math.min(0, shiftAngle), Math.max(0, shiftAngle))}" fill="none" stroke="#F5BE4F" stroke-width="4.8" stroke-linecap="round"/>`
          : ''
      }
      <line x1="${cx}" y1="${cy}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="rgba(246,243,236,0.38)" stroke-width="1.6" stroke-dasharray="2.5 2"/>
      <line x1="${cx}" y1="${cy}" x2="${ax.toFixed(1)}" y2="${ay.toFixed(1)}" stroke="${active ? '#F5BE4F' : '#8ED1AD'}" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="${cx}" cy="${cy}" r="4" fill="#F6F3EC"/>
      <circle cx="${cx}" cy="${cy}" r="1.8" fill="${active ? '#C84620' : '#183628'}"/>
      <text x="8" y="46" fill="rgba(246,243,236,0.72)" font-size="7.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">FINER</text>
      <text x="100" y="46" text-anchor="end" fill="rgba(246,243,236,0.72)" font-size="7.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">COARSER</text>
    </svg>
  `;
}

export function renderThermalShiftBarSvg(tempBeforeF: number, tempAfterF: number, deltaF: number): string {
  const xOf = (f: number): number => 12 + clamp((f - 184) / 28, 0, 1) * 84;
  const x1 = xOf(tempBeforeF);
  const x2 = xOf(tempAfterF);
  const active = deltaF !== 0;

  return `
    <svg class="bt-delta-gauge" viewBox="0 0 108 50" width="108" height="50" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <rect x="12" y="21" width="84" height="6" rx="3" fill="#0D2017"/>
      ${
        active
          ? `<rect x="${Math.min(x1, x2).toFixed(1)}" y="21" width="${Math.max(5, Math.abs(x2 - x1)).toFixed(1)}" height="6" rx="3" fill="#F5BE4F"/>`
          : ''
      }
      <circle cx="${x1.toFixed(1)}" cy="24" r="4" fill="#183628" stroke="rgba(246,243,236,0.58)" stroke-width="1.6"/>
      <circle cx="${x2.toFixed(1)}" cy="24" r="5" fill="${active ? '#C84620' : '#8ED1AD'}" stroke="#F6F3EC" stroke-width="1.5"/>
      <text x="8" y="44" fill="rgba(246,243,236,0.72)" font-size="7.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">COOLER</text>
      <text x="100" y="44" text-anchor="end" fill="rgba(246,243,236,0.72)" font-size="7.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">HOTTER</text>
    </svg>
  `;
}

export function renderRatioShiftCaliperSvg(ratioBefore: number, ratioAfter: number, deltaRatio: number): string {
  const xOf = (r: number): number => 12 + clamp((r - 12) / 7, 0, 1) * 84;
  const x1 = xOf(ratioBefore);
  const x2 = xOf(ratioAfter);
  const active = Math.abs(deltaRatio) > 0.01;

  return `
    <svg class="bt-delta-gauge" viewBox="0 0 108 50" width="108" height="50" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <line x1="12" y1="24" x2="96" y2="24" stroke="rgba(246,243,236,0.28)" stroke-width="2.4" stroke-linecap="round"/>
      ${
        active
          ? `<line x1="${x1.toFixed(1)}" y1="24" x2="${x2.toFixed(1)}" y2="24" stroke="#F5BE4F" stroke-width="4.2" stroke-linecap="round"/>`
          : ''
      }
      <rect x="${(x1 - 2.5).toFixed(1)}" y="18" width="5" height="12" rx="1" fill="#183628" stroke="rgba(246,243,236,0.58)" stroke-width="1.4"/>
      <polygon points="${x2.toFixed(1)},14 ${(x2 - 5).toFixed(1)},22 ${(x2 + 5).toFixed(1)},22" fill="${active ? '#C84620' : '#8ED1AD'}" stroke="#F6F3EC" stroke-width="1"/>
      <text x="8" y="44" fill="rgba(246,243,236,0.72)" font-size="7.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">STRONGER</text>
      <text x="100" y="44" text-anchor="end" fill="rgba(246,243,236,0.72)" font-size="7.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">LIGHTER</text>
    </svg>
  `;
}

export function renderTimeShiftMeterSvg(deltaS: number): string {
  const cx = 54;
  const x2 = clamp(54 + (deltaS / 45) * 38, 16, 92);
  const active = deltaS !== 0;

  return `
    <svg class="bt-delta-gauge" viewBox="0 0 108 50" width="108" height="50" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <line x1="14" y1="24" x2="94" y2="24" stroke="rgba(246,243,236,0.26)" stroke-width="2.4" stroke-linecap="round"/>
      <line x1="${cx}" y1="17" x2="${cx}" y2="31" stroke="rgba(246,243,236,0.48)" stroke-width="1.6"/>
      ${
        active
          ? `<line x1="${cx}" y1="24" x2="${x2.toFixed(1)}" y2="24" stroke="#F5BE4F" stroke-width="4.2" stroke-linecap="round"/>`
          : ''
      }
      <circle cx="${x2.toFixed(1)}" cy="24" r="4.8" fill="${active ? '#C84620' : '#8ED1AD'}" stroke="#F6F3EC" stroke-width="1.5"/>
      <text x="8" y="44" fill="rgba(246,243,236,0.72)" font-size="7.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">FASTER</text>
      <text x="100" y="44" text-anchor="end" fill="rgba(246,243,236,0.72)" font-size="7.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">LONGER</text>
    </svg>
  `;
}

export function renderDialInSparklineSvg(
  points: ReadonlyArray<{ attempt: number; stars: number }>,
): string {
  if (points.length < 2) return '';
  const W = 280;
  const H = 48;
  const padX = 16;
  const padY = 10;
  const stepX = (W - padX * 2) / Math.max(1, points.length - 1);
  const coords = points.map((p, i) => ({
    x: padX + i * stepX,
    y: H - padY - (clamp(p.stars, 1, 5) - 1) * ((H - padY * 2) / 4),
    stars: p.stars,
    attempt: p.attempt,
  }));
  const poly = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const last = coords[coords.length - 1];

  return `
    <svg class="bt-trail-sparkline" viewBox="0 0 ${W} ${H}" role="img" aria-label="Rating progression across ${points.length} tries, latest ${last.stars.toFixed(1)} out of 5" xmlns="http://www.w3.org/2000/svg">
      <line x1="${padX}" y1="${padY}" x2="${W - padX}" y2="${padY}" stroke="rgba(45,99,69,0.22)" stroke-width="1" stroke-dasharray="3 3"/>
      <line x1="${padX}" y1="${H - padY}" x2="${W - padX}" y2="${H - padY}" stroke="rgba(22,40,31,0.14)" stroke-width="1"/>
      <polyline points="${poly}" fill="none" stroke="#183628" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      ${coords
        .map(
          (c, idx) =>
            `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${idx === coords.length - 1 ? 4.2 : 3}" fill="${c.stars >= 4.5 ? '#C88A1B' : idx === coords.length - 1 ? '#C84620' : '#183628'}" stroke="#FFFFFF" stroke-width="1.4"/>`,
        )
        .join('')}
    </svg>
  `;
}

// ============================================================================
// 6. #/shop — Dynamic Custom SVG Café Drink Cutaway Glass & Passport Emblem
// ============================================================================

export function renderCafeDrinkCutawaySvg(params: {
  drink: string;
  milk: string;
  hotOrIced: 'Hot' | 'Iced';
  foam: string;
  extraShots: number;
  size?: number;
  clipIdSuffix?: string;
}): string {
  const { drink, milk, hotOrIced, foam, extraShots, size = 82, clipIdSuffix } = params;
  const suffix = clipIdSuffix
    ? `-${clipIdSuffix.replace(/[^a-z0-9_-]/gi, '')}`
    : '';
  const isIced = hotOrIced === 'Iced';
  const isBlack = !milk || milk === 'Black / None' || milk === 'None / Black';
  const isEspressoShot = /^(Espresso|Ristretto|Lungo|Turkish|Macchiato|Affogato)/i.test(drink);
  const isCortado = /^(Cortado|Piccolo|Gibraltar)/i.test(drink);
  const isFilter = /^(Pour-Over|Iced Pour-Over|Drip|Batch Brew|Cold Brew|Nitro)/i.test(
    drink,
  );
  const isAmericano = /^(Americano|Long Black)/i.test(drink);
  const isMatcha = /matcha/i.test(drink);
  const isChai = /chai|hojicha/i.test(drink);
  const isMocha = /mocha|chocolate/i.test(drink);
  const isShaken = /shaken/i.test(drink);
  const isDirtyChai = /dirty chai/i.test(drink);

  const baseFill = isMatcha
    ? '#2D6345'
    : isDirtyChai
      ? '#4A2512'
      : isChai
        ? '#C88A1B'
        : isMocha
          ? '#4B2818'
          : isFilter
            ? '#6E2B14'
            : '#381B10';
  const milkFill = isDirtyChai
    ? '#D99E4E'
    : /oat|almond|soy|condensed/i.test(milk)
      ? '#F6ECD8'
      : '#FCFBF7';
  const foamH =
    isIced || isBlack || foam === 'No Foam'
      ? 0
      : foam === 'Extra Dry' || /cappuccino/i.test(drink)
        ? 11
        : foam === 'Light Foam'
          ? 4
          : 7;

  // 1. Tall Iced Tumbler (any iced drink)
  if (isIced) {
    const clipId = `bt-iced-clip${suffix}`;
    const milkLayer = !isBlack
      ? `<rect x="24" y="34" width="38" height="24" fill="${milkFill}" opacity="0.92"/>`
      : '';
    const shakenCrema = isShaken
      ? `<rect x="22" y="25" width="42" height="10" fill="#D99B26" opacity="0.9"/>`
      : '';
    const espY = isBlack ? 26 : 52 - Math.min(8, extraShots * 2);
    return `
      <svg class="bt-cafe-cutaway-svg" viewBox="0 0 86 86" width="${size}" height="${size}" role="img" aria-label="Iced ${escapeHtml(drink)} cutaway illustration" xmlns="http://www.w3.org/2000/svg">
        <defs><clipPath id="${clipId}"><path d="M 24 22 L 62 22 L 56 76 L 30 76 Z"/></clipPath></defs>
        <line x1="50" y1="8" x2="45" y2="24" stroke="#1E3F54" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M 24 22 L 62 22 L 56 76 L 30 76 Z" fill="#FFFFFF" stroke="#1E3F54" stroke-width="1.8" stroke-linejoin="round"/>
        <g clip-path="url(#${clipId})">
          <rect x="22" y="${espY}" width="42" height="54" fill="${baseFill}"/>
          ${milkLayer}
          ${shakenCrema}
          <rect x="29" y="27" width="11" height="10" rx="2" transform="rotate(-12 34 32)" fill="#E6EFE9" stroke="#1E3F54" stroke-width="1.2"/>
          <rect x="44" y="29" width="11" height="10" rx="2" transform="rotate(14 49 34)" fill="#FFFFFF" stroke="#1E3F54" stroke-width="1.2"/>
          <rect x="35" y="40" width="10" height="9" rx="1.8" transform="rotate(7 40 44)" fill="#E6EFE9" stroke="#1E3F54" stroke-width="1.1" opacity="0.88"/>
        </g>
        <path d="M 24 22 L 62 22 L 56 76 L 30 76 Z" fill="none" stroke="#1E3F54" stroke-width="1.8" stroke-linejoin="round"/>
        <line x1="22" y1="22" x2="64" y2="22" stroke="#1E3F54" stroke-width="2" stroke-linecap="round"/>
      </svg>
    `;
  }

  // 2. Espresso Demitasse + Crema
  if (isEspressoShot) {
    const clipId = `bt-demi-clip${suffix}`;
    return `
      <svg class="bt-cafe-cutaway-svg" viewBox="0 0 86 86" width="${size}" height="${size}" role="img" aria-label="Hot ${escapeHtml(drink)} demitasse cutaway" xmlns="http://www.w3.org/2000/svg">
        <defs><clipPath id="${clipId}"><path d="M 20 34 L 58 34 L 54 62 Q 53 68 46 68 L 32 68 Q 25 68 24 62 Z"/></clipPath></defs>
        <path d="M 32 24 Q 34 18 32 14 M 44 25 Q 46 19 44 14" fill="none" stroke="rgba(38,22,12,0.34)" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M 57 40 L 66 40 Q 72 40 72 48 Q 72 56 64 56 L 55 56" fill="none" stroke="#183628" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M 20 34 L 58 34 L 54 62 Q 53 68 46 68 L 32 68 Q 25 68 24 62 Z" fill="#FFFFFF" stroke="#183628" stroke-width="1.8"/>
        <g clip-path="url(#${clipId})">
          <rect x="18" y="45" width="44" height="26" fill="${baseFill}"/>
          <rect x="18" y="40" width="44" height="6" fill="#D99B26"/>
          ${!isBlack ? `<rect x="18" y="36" width="44" height="5" fill="${milkFill}"/>` : ''}
        </g>
        <path d="M 20 34 L 58 34 L 54 62 Q 53 68 46 68 L 32 68 Q 25 68 24 62 Z" fill="none" stroke="#183628" stroke-width="1.8"/>
        <line x1="16" y1="72" x2="64" y2="72" stroke="#183628" stroke-width="2.2" stroke-linecap="round"/>
      </svg>
    `;
  }

  // 3. Faceted Cortado / Gibraltar Glass
  if (isCortado) {
    const clipId = `bt-cort-clip${suffix}`;
    return `
      <svg class="bt-cafe-cutaway-svg" viewBox="0 0 86 86" width="${size}" height="${size}" role="img" aria-label="Hot ${escapeHtml(drink)} faceted glass cutaway" xmlns="http://www.w3.org/2000/svg">
        <defs><clipPath id="${clipId}"><path d="M 23 26 L 63 26 L 57 72 L 29 72 Z"/></clipPath></defs>
        <path d="M 36 19 Q 38 13 36 9 M 48 19 Q 50 13 48 9" fill="none" stroke="rgba(38,22,12,0.34)" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M 23 26 L 63 26 L 57 72 L 29 72 Z" fill="#FFFFFF" stroke="#183628" stroke-width="1.8" stroke-linejoin="round"/>
        <g clip-path="url(#${clipId})">
          <rect x="21" y="50" width="44" height="24" fill="${baseFill}"/>
          <rect x="21" y="34" width="44" height="17" fill="${milkFill}"/>
          <rect x="21" y="31" width="44" height="4" fill="#FFF8E7"/>
        </g>
        <line x1="35" y1="26" x2="37" y2="72" stroke="rgba(38,22,12,0.18)" stroke-width="1.2"/>
        <line x1="51" y1="26" x2="49" y2="72" stroke="rgba(38,22,12,0.18)" stroke-width="1.2"/>
        <path d="M 23 26 L 63 26 L 57 72 L 29 72 Z" fill="none" stroke="#183628" stroke-width="1.8" stroke-linejoin="round"/>
      </svg>
    `;
  }

  // 4. Pour-Over / Filter Glass Server
  if (isFilter) {
    const clipId = `bt-filt-clip${suffix}`;
    return `
      <svg class="bt-cafe-cutaway-svg" viewBox="0 0 86 86" width="${size}" height="${size}" role="img" aria-label="Hot ${escapeHtml(drink)} carafe cutaway" xmlns="http://www.w3.org/2000/svg">
        <defs><clipPath id="${clipId}"><path d="M 29 22 L 57 22 L 54 34 L 65 65 Q 67 73 58 73 L 28 73 Q 19 73 21 65 L 32 34 Z"/></clipPath></defs>
        <path d="M 38 15 Q 40 10 38 6 M 48 16 Q 50 11 48 7" fill="none" stroke="rgba(38,22,12,0.34)" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M 29 22 L 57 22 L 54 34 L 65 65 Q 67 73 58 73 L 28 73 Q 19 73 21 65 L 32 34 Z" fill="#FFFFFF" stroke="#183628" stroke-width="1.8" stroke-linejoin="round"/>
        <g clip-path="url(#${clipId})">
          <rect x="16" y="42" width="54" height="34" fill="${baseFill}"/>
          <ellipse cx="43" cy="42" rx="18" ry="2.2" fill="#C84620" opacity="0.65"/>
        </g>
        <path d="M 29 22 L 57 22 L 54 34 L 65 65 Q 67 73 58 73 L 28 73 Q 19 73 21 65 L 32 34 Z" fill="none" stroke="#183628" stroke-width="1.8" stroke-linejoin="round"/>
      </svg>
    `;
  }

  // 5a. Tall Tapered Latte Glass (distinct silhouette for Latte)
  if (/^Latte$/i.test(drink) || (/\blatte\b/i.test(drink) && !isMatcha && !isChai && !isMocha)) {
    const clipId = `bt-latte-clip${suffix}`;
    const espTopY = 58 - Math.min(7, extraShots * 2);
    const thinFoamH = isBlack || foam === 'No Foam' ? 0 : foam === 'Extra Dry' ? 8 : 5;
    const milkTopY = 25 + thinFoamH;
    return `
      <svg class="bt-cafe-cutaway-svg" viewBox="0 0 86 86" width="${size}" height="${size}" role="img" aria-label="Hot ${escapeHtml(drink)} tall latte glass cutaway" xmlns="http://www.w3.org/2000/svg">
        <defs><clipPath id="${clipId}"><path d="M 24 20 L 62 20 L 55 75 L 31 75 Z"/></clipPath></defs>
        <path d="M 36 14 Q 38 9 36 5 M 48 15 Q 50 10 48 6" fill="none" stroke="rgba(38,22,12,0.34)" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M 24 20 L 62 20 L 55 75 L 31 75 Z" fill="#FFFFFF" stroke="#183628" stroke-width="1.8" stroke-linejoin="round"/>
        <g clip-path="url(#${clipId})">
          <rect x="22" y="${isBlack ? 32 : espTopY}" width="42" height="46" fill="${baseFill}"/>
          ${!isBlack ? `<rect x="22" y="${milkTopY}" width="42" height="${Math.max(6, espTopY - milkTopY + 1)}" fill="${milkFill}"/>` : ''}
          ${!isBlack ? `<path d="M 24 ${espTopY} Q 43 ${espTopY - 4} 62 ${espTopY + 1}" fill="none" stroke="#B67B48" stroke-width="2.2" opacity="0.65"/>` : ''}
          ${thinFoamH > 0 ? `<rect x="22" y="23" width="42" height="${thinFoamH + 2}" fill="#FFF8E7"/>` : ''}
        </g>
        <line x1="30" y1="26" x2="34" y2="70" stroke="rgba(255,255,255,0.68)" stroke-width="2" stroke-linecap="round"/>
        <path d="M 24 20 L 62 20 L 55 75 L 31 75 Z" fill="none" stroke="#183628" stroke-width="1.8" stroke-linejoin="round"/>
        <line x1="27" y1="78" x2="59" y2="78" stroke="#183628" stroke-width="2" stroke-linecap="round"/>
      </svg>
    `;
  }

  // 5b. Wide Cappuccino Cup with High Domed Foam Cloud + Cocoa Dusting
  if (/cappuccino/i.test(drink)) {
    const clipId = `bt-cap-clip${suffix}`;
    const espTopY = 55 - Math.min(6, extraShots * 2);
    return `
      <svg class="bt-cafe-cutaway-svg" viewBox="0 0 86 86" width="${size}" height="${size}" role="img" aria-label="Hot ${escapeHtml(drink)} wide ceramic cup with foam dome" xmlns="http://www.w3.org/2000/svg">
        <defs><clipPath id="${clipId}"><path d="M 14 35 L 62 35 L 58 63 Q 56 71 46 71 L 30 71 Q 20 71 18 63 Z"/></clipPath></defs>
        <path d="M 28 16 Q 30 11 28 7 M 46 15 Q 48 10 46 6" fill="none" stroke="rgba(38,22,12,0.34)" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M 15 35 Q 24 19 38 19 Q 52 19 61 35 Z" fill="#FFF8E7" stroke="#183628" stroke-width="1.7" stroke-linejoin="round"/>
        <circle cx="31" cy="27" r="1.2" fill="#8C4E27" opacity="0.72"/>
        <circle cx="38" cy="24.5" r="1.3" fill="#8C4E27" opacity="0.78"/>
        <circle cx="45" cy="27.5" r="1.1" fill="#8C4E27" opacity="0.72"/>
        <circle cx="35" cy="30" r="1.0" fill="#8C4E27" opacity="0.62"/>
        <circle cx="42" cy="30" r="1.0" fill="#8C4E27" opacity="0.62"/>
        <path d="M 61 41 L 69 41 Q 76 41 76 50 Q 76 59 67 59 L 59 59" fill="none" stroke="#183628" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M 14 35 L 62 35 L 58 63 Q 56 71 46 71 L 30 71 Q 20 71 18 63 Z" fill="#FFFFFF" stroke="#183628" stroke-width="1.8"/>
        <g clip-path="url(#${clipId})">
          <rect x="12" y="${isBlack ? 40 : espTopY}" width="52" height="34" fill="${baseFill}"/>
          ${!isBlack ? `<rect x="12" y="42" width="52" height="${Math.max(5, espTopY - 42 + 1)}" fill="${milkFill}"/>` : ''}
          ${!isBlack ? `<rect x="12" y="34" width="52" height="9" fill="#FFF8E7"/>` : ''}
        </g>
        <path d="M 14 35 L 62 35 L 58 63 Q 56 71 46 71 L 30 71 Q 20 71 18 63 Z" fill="none" stroke="#183628" stroke-width="1.8"/>
        <line x1="12" y1="75" x2="66" y2="75" stroke="#183628" stroke-width="2.2" stroke-linecap="round"/>
      </svg>
    `;
  }

  // 5c. Compact Ceramic Flat White Tulip Cup with Glossy Microfoam Rosette
  if (/flat\s*white/i.test(drink)) {
    const clipId = `bt-fw-clip${suffix}`;
    const espTopY = 50 - Math.min(6, extraShots * 2);
    return `
      <svg class="bt-cafe-cutaway-svg" viewBox="0 0 86 86" width="${size}" height="${size}" role="img" aria-label="Hot ${escapeHtml(drink)} compact tulip cup cutaway" xmlns="http://www.w3.org/2000/svg">
        <defs><clipPath id="${clipId}"><path d="M 19 32 L 59 32 C 59 58 51 70 39 70 C 27 70 19 58 19 32 Z"/></clipPath></defs>
        <path d="M 33 22 Q 35 16 33 12 M 45 22 Q 47 16 45 12" fill="none" stroke="rgba(38,22,12,0.34)" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M 58 38 L 66 38 Q 72 38 72 47 Q 72 56 64 56 L 56 56" fill="none" stroke="#183628" stroke-width="2.4" stroke-linecap="round"/>
        <path d="M 19 32 L 59 32 C 59 58 51 70 39 70 C 27 70 19 58 19 32 Z" fill="#FFFFFF" stroke="#183628" stroke-width="1.8"/>
        <g clip-path="url(#${clipId})">
          <rect x="17" y="${isBlack ? 37 : espTopY}" width="44" height="36" fill="${baseFill}"/>
          ${!isBlack ? `<rect x="17" y="37" width="44" height="${Math.max(5, espTopY - 37 + 1)}" fill="${milkFill}"/>` : ''}
          <rect x="17" y="31" width="44" height="7" fill="#D59A5A"/>
          <path d="M 39 36 C 35 33 31 35 34 38 L 39 42 L 44 38 C 47 35 43 33 39 36 Z" fill="#FFFDF8"/>
        </g>
        <path d="M 19 32 L 59 32 C 59 58 51 70 39 70 C 27 70 19 58 19 32 Z" fill="none" stroke="#183628" stroke-width="1.8"/>
        <line x1="20" y1="74" x2="58" y2="74" stroke="#183628" stroke-width="2.2" stroke-linecap="round"/>
      </svg>
    `;
  }

  // 5d. Classic Hot Ceramic Café Mug (Americano, Mocha, Matcha, Chai, Other)
  const clipId = `bt-mug-clip${suffix}`;
  const espTopY = 55 - Math.min(8, extraShots * 2.5);
  const milkTopY = 30 + foamH;
  return `
    <svg class="bt-cafe-cutaway-svg" viewBox="0 0 86 86" width="${size}" height="${size}" role="img" aria-label="Hot ${escapeHtml(drink)} ceramic mug cutaway" xmlns="http://www.w3.org/2000/svg">
      <defs><clipPath id="${clipId}"><path d="M 18 26 L 60 26 L 58 64 Q 57 72 48 72 L 30 72 Q 21 72 20 64 Z"/></clipPath></defs>
      <path d="M 32 18 Q 34 12 32 8 M 44 19 Q 46 13 44 8" fill="none" stroke="rgba(38,22,12,0.34)" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M 59 34 L 68 34 Q 75 34 75 45 Q 75 56 66 56 L 58 56" fill="none" stroke="#183628" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M 18 26 L 60 26 L 58 64 Q 57 72 48 72 L 30 72 Q 21 72 20 64 Z" fill="#FFFFFF" stroke="#183628" stroke-width="1.8"/>
      <g clip-path="url(#${clipId})">
        <rect x="16" y="${isBlack ? 36 : espTopY}" width="46" height="40" fill="${baseFill}"/>
        ${isAmericano ? `<rect x="16" y="34" width="46" height="5" fill="#D99B26" opacity="0.92"/>` : ''}
        ${!isBlack ? `<rect x="16" y="${milkTopY}" width="46" height="${Math.max(4, espTopY - milkTopY + 1)}" fill="${milkFill}"/>` : ''}
        ${foamH > 0 ? `<rect x="16" y="29" width="46" height="${foamH + 1}" fill="#FFF8E7"/>` : ''}
        ${foamH > 0 ? `<path d="M 31 32 Q 39 28 47 32" fill="none" stroke="#C88A1B" stroke-width="1.6" stroke-linecap="round"/>` : ''}
      </g>
      <path d="M 18 26 L 60 26 L 58 64 Q 57 72 48 72 L 30 72 Q 21 72 20 64 Z" fill="none" stroke="#183628" stroke-width="1.8"/>
    </svg>
  `;
}

export function renderPassportEmblemSvg(): string {
  return `
    <svg class="bt-passport-emblem" viewBox="0 0 88 88" width="76" height="76" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <circle cx="44" cy="44" r="39" fill="#FFF8E7" stroke="#183628" stroke-width="2" stroke-dasharray="5 3"/>
      <circle cx="44" cy="44" r="32" fill="none" stroke="#C88A1B" stroke-width="1.4"/>
      <path d="M 32 34 L 54 34 L 52 50 Q 51 56 44 56 Q 37 56 36 50 Z" fill="#183628"/>
      <path d="M 53 38 L 59 38 Q 63 38 63 43 Q 63 48 58 48 L 52 48" fill="none" stroke="#183628" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M 40 28 Q 42 23 40 19 M 47 28 Q 49 23 47 19" fill="none" stroke="#C84620" stroke-width="1.8" stroke-linecap="round"/>
      <text x="44" y="68" text-anchor="middle" fill="#183628" font-size="7.5" font-weight="700" letter-spacing="0.1em" font-family="Plus Jakarta Sans, sans-serif">PASSPORT</text>
    </svg>
  `;
}
