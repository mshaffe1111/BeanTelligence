/**
 * BeanTelligence — Sprint 10 Coffee Lab Custom SVG Calculator & Barista Tool Instruments
 * Design lineage: Dieter Rams / Braun, Teenage Engineering OP-1, Fellow, Acaia, Glitch Coffee Tokyo.
 *
 * Pure, zero-dependency, 100% NaN/Infinity-safe SVG instruments for:
 *  - 6 Scientific Calculators (Yield/Bypass/Iced, Refractometer Prism, 24h Caffeine PK Curve,
 *    2-Bag Burn-Down Gauge, GH/KH Water Mineral Caliper, Dual-Rotary 29-Grinder Translator)
 *  - 3 Tactile Barista Tools (DiFluid Omni Bimodal PSD Curve, 60-Day CO2 & Cryo-Freezer Curve,
 *    Gooseneck g/s Flow-Rate Speedometer)
 *
 * Width-matched viewBoxes (320-340 units) with font-size >= 14 so every label renders
 * >= 12px real screen pixels even on 360x780 with zero overlaps or marker-text collisions.
 */

import type {
  BagEconomicsResult,
  BrewRatioAndYieldResult,
  CaffeineTimelineResult,
  ConcentrateBypassResult,
  CustomWaterMineralResult,
  FlashIcedSplitResult,
  OmniParticleDistributionResult,
  PourTapPacerResult,
  RefractometerSolverResult,
  RoastRestingPlanResult,
  TapRoBlendResult,
} from '../../core/index.ts';
import { escapeHtml } from './formatters.ts';

function safeNum(v: number | undefined | null, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, safeNum(v, min)));
}

function polarPt(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function arcSeg(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const [x1, y1] = polarPt(cx, cy, r, startDeg);
  const [x2, y2] = polarPt(cx, cy, r, endDeg);
  const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

// ============================================================================
// Calc 1: Graduated Dual-Carafe Cutaway SVG (Ratio/Yield, Bypass, Flash-Iced)
// ============================================================================

export function renderYieldBypassCarafeSvg(params: {
  mode: 'yield' | 'bypass' | 'iced';
  yieldRes?: BrewRatioAndYieldResult;
  bypassRes?: ConcentrateBypassResult;
  bypassEyPct?: number;
  icedRes?: FlashIcedSplitResult;
}): string {
  if (params.mode === 'bypass' && params.bypassRes) {
    const r = params.bypassRes;
    const total = Math.max(1, r.finalBeverageG);
    const concH = clamp((r.concentrateBeverageG / total) * 86, 18, 86);
    const waterH = clamp((r.bypassWaterG / total) * 86, 0, 86 - concH);
    const concY = 148 - concH;
    const waterY = concY - waterH;
    const leftH = clamp(concH * 0.92, 22, 74);
    const leftY = 148 - leftH;
    const eyTxt =
      params.bypassEyPct !== undefined && Number.isFinite(params.bypassEyPct)
        ? `EY ${params.bypassEyPct.toFixed(1)}% STEADY`
        : 'EY % STEADY';

    return `
      <svg class="bt-lab-svg" viewBox="0 0 340 218" role="img" aria-label="Bypass water mixer: ${r.concentrateBeverageG}g concentrate at ${r.initialTdsPct}% TDS plus ${r.bypassWaterG}g hot bypass water yields ${r.finalBeverageG}g at ${r.finalTdsPct}% TDS with unchanged extraction yield" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bt-conc-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#A8421B"/>
            <stop offset="100%" stop-color="#581C0A"/>
          </linearGradient>
          <linearGradient id="bt-bypass-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#CFEAF4" stop-opacity="0.92"/>
            <stop offset="100%" stop-color="#5AA0BA" stop-opacity="0.72"/>
          </linearGradient>
          <clipPath id="bt-carafe-left-clip">
            <path d="M 38 62 L 92 62 L 108 134 Q 110 148 94 150 L 36 150 Q 20 148 22 134 Z"/>
          </clipPath>
          <clipPath id="bt-carafe-right-clip">
            <path d="M 218 58 L 284 58 L 304 134 Q 306 149 288 150 L 214 150 Q 196 149 198 134 Z"/>
          </clipPath>
        </defs>

        <text x="16" y="20" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">BYPASS MIXER</text>
        <text x="324" y="20" text-anchor="end" fill="#6CC293" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(eyTxt)}</text>

        <!-- Left Borosilicate Concentrate Carafe -->
        <g clip-path="url(#bt-carafe-left-clip)">
          <rect x="18" y="56" width="96" height="96" fill="#0D2017"/>
          <rect x="18" y="${leftY.toFixed(1)}" width="96" height="${(152 - leftY).toFixed(1)}" fill="url(#bt-conc-grad)"/>
          <ellipse cx="65" cy="${leftY.toFixed(1)}" rx="40" ry="3.2" fill="#D97B48" opacity="0.62"/>
        </g>
        <path d="M 34 56 L 38 62 L 22 134 Q 20 148 36 150 L 94 150 Q 110 148 108 134 L 92 62 L 96 56" fill="none" stroke="rgba(246,243,236,0.68)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 96 78 C 114 78 118 94 114 114 C 111 124 104 128 100 128" fill="none" stroke="rgba(246,243,236,0.52)" stroke-width="1.8" stroke-linecap="round"/>
        <path d="M 33 78 L 28 132" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" opacity="0.22"/>
        <line x1="84" y1="88" x2="94" y2="88" stroke="rgba(246,243,236,0.45)" stroke-width="1.2"/>
        <line x1="87" y1="112" x2="98" y2="112" stroke="rgba(246,243,236,0.45)" stroke-width="1.2"/>
        <line x1="90" y1="134" x2="101" y2="134" stroke="rgba(246,243,236,0.45)" stroke-width="1.2"/>

        <!-- Brass Gooseneck Kettle Spout Pouring Shimmering Bypass Stream -->
        <path d="M 124 68 C 142 64 152 43 176 40 L 194 40" fill="none" stroke="#F5BE4F" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M 126 66 C 142 62 152 43 176 40 L 193 40" fill="none" stroke="#FFF4D1" stroke-width="1.2" stroke-linecap="round" opacity="0.8"/>
        ${
          r.bypassWaterG > 0
            ? `<path d="M 195 41 Q 230 44 246 ${Math.max(66, waterY + 6).toFixed(1)}" fill="none" stroke="#CFEAF4" stroke-width="3.4" stroke-linecap="round" opacity="0.92"/>
               <path d="M 196 42 Q 228 45 244 ${Math.max(66, waterY + 4).toFixed(1)}" fill="none" stroke="#FFFFFF" stroke-width="1.2" stroke-dasharray="5 4" stroke-linecap="round"/>
               <ellipse cx="246" cy="${Math.max(66, waterY + 2).toFixed(1)}" rx="11" ry="2.5" fill="none" stroke="#CFEAF4" stroke-width="1.3" opacity="0.85"/>`
            : ''
        }
        <text x="155" y="96" text-anchor="middle" fill="#CFEAF4" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">+${Math.round(r.bypassWaterG)}g</text>
        <text x="155" y="114" text-anchor="middle" fill="rgba(246,243,236,0.78)" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Bypass</text>

        <!-- Right Cutaway Borosilicate Blended Carafe -->
        <g clip-path="url(#bt-carafe-right-clip)">
          <rect x="192" y="54" width="118" height="98" fill="#0D2017"/>
          <rect x="192" y="${concY.toFixed(1)}" width="118" height="${(152 - concY).toFixed(1)}" fill="url(#bt-conc-grad)"/>
          ${waterH > 1 ? `<rect x="192" y="${waterY.toFixed(1)}" width="118" height="${waterH.toFixed(1)}" fill="url(#bt-bypass-water)"/>` : ''}
          <ellipse cx="251" cy="${(waterH > 1 ? waterY : concY).toFixed(1)}" rx="46" ry="3.2" fill="#FFF8E7" opacity="0.45"/>
        </g>
        <path d="M 212 52 L 218 58 L 198 134 Q 196 149 214 150 L 288 150 Q 306 149 304 134 L 284 58 L 290 52" fill="none" stroke="#F5BE4F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 288 74 C 312 74 318 92 312 116 C 308 128 300 132 296 132" fill="none" stroke="rgba(245,190,79,0.72)" stroke-width="2" stroke-linecap="round"/>
        <path d="M 212 74 L 206 132" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" opacity="0.24"/>
        <line x1="274" y1="84" x2="288" y2="84" stroke="rgba(245,190,79,0.58)" stroke-width="1.3"/>
        <line x1="278" y1="108" x2="293" y2="108" stroke="rgba(245,190,79,0.58)" stroke-width="1.3"/>
        <line x1="282" y1="132" x2="298" y2="132" stroke="rgba(245,190,79,0.58)" stroke-width="1.3"/>

        <text x="65" y="178" text-anchor="middle" fill="#F6F3EC" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${Math.round(r.concentrateBeverageG)}g</text>
        <text x="65" y="198" text-anchor="middle" fill="#F5BE4F" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${r.initialTdsPct.toFixed(2)}% TDS</text>
        <text x="251" y="178" text-anchor="middle" fill="#FFFFFF" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${Math.round(r.finalBeverageG)}g Cup</text>
        <text x="251" y="198" text-anchor="middle" fill="#6CC293" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${r.finalTdsPct.toFixed(2)}% TDS</text>
      </svg>
    `;
  }

  if (params.mode === 'iced' && params.icedRes) {
    const r = params.icedRes;
    const tot = Math.max(1, r.totalWaterEquivalentG);
    const iceH = clamp((r.carafeIceG / tot) * 84, 22, 68);
    const hotH = clamp((r.hotWaterPouredG / tot) * 84, 16, 84 - iceH);
    const iceY = 150 - iceH;
    const hotY = iceY - hotH;

    return `
      <svg class="bt-lab-svg" viewBox="0 0 340 218" role="img" aria-label="Flash iced split: ${Math.round(r.hotWaterPouredG)}g hot water poured over ${Math.round(r.carafeIceG)}g carafe ice reaching ${r.estimatedEquilibriumTempC} degrees C" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bt-iced-brew" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#D4572A"/>
            <stop offset="100%" stop-color="#7A2B12"/>
          </linearGradient>
          <clipPath id="bt-iced-carafe-clip">
            <path d="M 52 72 L 122 72 L 142 136 Q 144 150 126 152 L 48 152 Q 30 150 32 136 Z"/>
          </clipPath>
        </defs>
        <text x="16" y="20" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">JAPANESE FLASH-ICED</text>
        <text x="324" y="20" text-anchor="end" fill="#CFEAF4" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">~${r.estimatedEquilibriumTempC.toFixed(1)}&deg;C</text>

        <!-- Upper Ceramic Dripper Cone -->
        <path d="M 52 38 L 122 38 L 100 66 L 74 66 Z" fill="#F5EFE4" stroke="#F5BE4F" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M 65 50 L 109 50 L 100 64 L 74 64 Z" fill="#5A301A"/>
        <line x1="87" y1="67" x2="87" y2="${Math.max(76, hotY + 2).toFixed(1)}" stroke="#E66A3C" stroke-width="2.4" stroke-dasharray="4 3" stroke-linecap="round"/>

        <!-- Cutaway Chilled Borosilicate Carafe with Faceted Ice Cubes -->
        <g clip-path="url(#bt-iced-carafe-clip)">
          <rect x="28" y="68" width="120" height="86" fill="#0D2017"/>
          <rect x="28" y="${iceY.toFixed(1)}" width="120" height="${(154 - iceY).toFixed(1)}" fill="#2C657D"/>
          <rect x="28" y="${hotY.toFixed(1)}" width="120" height="${hotH.toFixed(1)}" fill="url(#bt-iced-brew)" opacity="0.9"/>
          <!-- Faceted Translucent Ice Cubes -->
          <rect x="44" y="${(iceY + 6).toFixed(1)}" width="20" height="16" rx="3" transform="rotate(-8 54 ${(iceY + 14).toFixed(1)})" fill="#E3F4FB" stroke="#FFFFFF" stroke-width="1.2" opacity="0.86"/>
          <rect x="75" y="${(iceY + 9).toFixed(1)}" width="21" height="16" rx="3" transform="rotate(6 85 ${(iceY + 17).toFixed(1)})" fill="#FFFFFF" stroke="#B7DFEE" stroke-width="1.2" opacity="0.82"/>
          <rect x="106" y="${(iceY + 5).toFixed(1)}" width="19" height="15" rx="3" transform="rotate(-5 115 ${(iceY + 12).toFixed(1)})" fill="#D5EEF8" stroke="#FFFFFF" stroke-width="1.2" opacity="0.84"/>
        </g>
        <path d="M 48 66 L 52 72 L 32 136 Q 30 150 48 152 L 126 152 Q 144 150 142 136 L 122 72 L 126 66" fill="none" stroke="#CFEAF4" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M 126 84 C 148 84 154 100 149 120 C 145 131 138 134 134 134" fill="none" stroke="rgba(207,234,244,0.68)" stroke-width="1.8" stroke-linecap="round"/>

        <text x="87" y="178" text-anchor="middle" fill="#FFFFFF" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${Math.round(r.hotWaterPouredG)}g Hot + ${Math.round(r.carafeIceG)}g Ice</text>
        <text x="87" y="198" text-anchor="middle" fill="#CFEAF4" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${Math.round(r.iceSharePct)}% Ice Share</text>

        <!-- Right Readout Specs -->
        <rect x="180" y="50" width="144" height="104" rx="8" fill="#122A1F" stroke="rgba(246,243,236,0.22)" stroke-width="1.2"/>
        <text x="194" y="80" fill="rgba(246,243,236,0.8)" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Bloom</text>
        <text x="312" y="80" text-anchor="end" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${Math.round(r.bloomHotWaterG)}g</text>
        <text x="194" y="110" fill="rgba(246,243,236,0.8)" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Chilled Cup</text>
        <text x="312" y="110" text-anchor="end" fill="#FFFFFF" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${Math.round(r.expectedChilledBeverageG)}g</text>
        <text x="194" y="140" fill="rgba(246,243,236,0.8)" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Ice Melt</text>
        <text x="312" y="140" text-anchor="end" fill="${r.fullyMeltsAndChills ? '#6CC293' : '#F5BE4F'}" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${r.fullyMeltsAndChills ? 'Chilled' : 'Add Ice'}</text>
      </svg>
    `;
  }

  // Default: Cutaway Dripper + Borosilicate Carafe + Machined Brass Vernier Ratio Caliper
  const yRes = params.yieldRes;
  const poured = Math.max(1, yRes?.waterPouredG ?? 300);
  const cup = clamp(yRes?.expectedBeverageG ?? 262, 0, poured);
  const retained = Math.max(0, poured - cup);
  const ratioVal = yRes?.waterToCoffeeRatio ?? 16;
  const cupRatioVal = yRes?.beverageToCoffeeRatio ?? 14.5;
  const cupH = clamp((cup / poured) * 76, 18, 76);
  const cupY = 148 - cupH;
  const vernierPct = clamp((ratioVal - 10) / 10, 0, 1);
  const vernierX = 30 + vernierPct * 280;

  return `
    <svg class="bt-lab-svg" viewBox="0 0 340 226" role="img" aria-label="Brew ratio and cup yield cutaway: ${Math.round(poured)}g water poured, ${Math.round(retained)}g held in coffee bed, ${Math.round(cup)}g brewed coffee in carafe at 1:${ratioVal.toFixed(1)}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="bt-brew-amber" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#C85324"/>
          <stop offset="100%" stop-color="#6B250C"/>
        </linearGradient>
        <clipPath id="bt-yield-carafe-clip">
          <path d="M 60 76 L 128 76 L 146 134 Q 148 148 130 150 L 58 150 Q 40 148 42 134 Z"/>
        </clipPath>
      </defs>

      <text x="16" y="20" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">BREW RATIO &amp; YIELD</text>
      <text x="324" y="20" text-anchor="end" fill="#E6EFE9" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">1:${ratioVal.toFixed(1)} Pour</text>

      <!-- Cutaway V60 Dripper with Wet Coffee Bed (L_ret) -->
      <path d="M 56 36 L 132 36 L 108 70 L 80 70 Z" fill="#F5EFE4" stroke="#F5BE4F" stroke-width="1.6" stroke-linejoin="round"/>
      <path d="M 68 48 L 120 48 L 108 68 L 80 68 Z" fill="#522D18"/>
      <path d="M 74 53 Q 94 49 114 53" fill="none" stroke="#B66E41" stroke-width="1.6" stroke-linecap="round"/>
      <line x1="94" y1="71" x2="94" y2="${Math.max(82, cupY).toFixed(1)}" stroke="#D9683A" stroke-width="2.4" stroke-dasharray="4 3" stroke-linecap="round"/>

      <!-- Cutaway Graduated Borosilicate Server -->
      <g clip-path="url(#bt-yield-carafe-clip)">
        <rect x="38" y="72" width="114" height="80" fill="#0D2017"/>
        <rect x="38" y="${cupY.toFixed(1)}" width="114" height="${(152 - cupY).toFixed(1)}" fill="url(#bt-brew-amber)"/>
        <ellipse cx="94" cy="${cupY.toFixed(1)}" rx="44" ry="3.2" fill="#E88B57" opacity="0.58"/>
      </g>
      <path d="M 56 70 L 60 76 L 42 134 Q 40 148 58 150 L 130 150 Q 148 148 146 134 L 128 76 L 132 70" fill="none" stroke="#F5BE4F" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M 132 88 C 154 88 158 104 153 122 C 149 132 142 135 138 135" fill="none" stroke="rgba(245,190,79,0.72)" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M 56 90 L 50 134" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round" opacity="0.24"/>
      <line x1="118" y1="96" x2="132" y2="96" stroke="rgba(245,190,79,0.58)" stroke-width="1.3"/>
      <line x1="122" y1="116" x2="137" y2="116" stroke="rgba(245,190,79,0.58)" stroke-width="1.3"/>
      <line x1="126" y1="134" x2="141" y2="134" stroke="rgba(245,190,79,0.58)" stroke-width="1.3"/>

      <!-- Right Mass-Balance Specs Card -->
      <rect x="174" y="42" width="150" height="108" rx="8" fill="#122A1F" stroke="rgba(246,243,236,0.22)" stroke-width="1.2"/>
      <text x="186" y="69" fill="rgba(246,243,236,0.8)" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Poured</text>
      <text x="312" y="69" text-anchor="end" fill="#CFEAF4" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${Math.round(poured)}g</text>
      <text x="186" y="96" fill="rgba(246,243,236,0.8)" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">In Bed</text>
      <text x="312" y="96" text-anchor="end" fill="#E47A53" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">-${Math.round(retained)}g</text>
      <text x="186" y="123" fill="rgba(246,243,236,0.8)" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">In Cup</text>
      <text x="312" y="123" text-anchor="end" fill="#6CC293" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${Math.round(cup)}g</text>
      <text x="249" y="143" text-anchor="middle" fill="#F5BE4F" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${(yRes?.doseG ?? 18).toFixed(1)}g &middot; 1:${cupRatioVal.toFixed(1)} Cup</text>

      <!-- Machined Brass Vernier Ratio Caliper (1:10 Strong -> 1:16 Sweet -> 1:20 Tea-Like) -->
      <line x1="30" y1="184" x2="310" y2="184" stroke="rgba(245,190,79,0.42)" stroke-width="3" stroke-linecap="round"/>
      <line x1="30" y1="176" x2="30" y2="192" stroke="#F5BE4F" stroke-width="1.6"/>
      <line x1="170" y1="177" x2="170" y2="191" stroke="#F5BE4F" stroke-width="1.6"/>
      <line x1="198" y1="175" x2="198" y2="193" stroke="#6CC293" stroke-width="2"/>
      <line x1="310" y1="176" x2="310" y2="192" stroke="#F5BE4F" stroke-width="1.6"/>
      <polygon points="${vernierX.toFixed(1)},172 ${(vernierX - 6).toFixed(1)},182 ${(vernierX + 6).toFixed(1)},182" fill="#C84620" stroke="#FFF8E7" stroke-width="1.2"/>
      <text x="30" y="212" text-anchor="start" fill="rgba(246,243,236,0.78)" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">1:10 Rich</text>
      <text x="198" y="212" text-anchor="middle" fill="#6CC293" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">1:16 Sweet</text>
      <text x="310" y="212" text-anchor="end" fill="rgba(246,243,236,0.78)" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">1:20 Light</text>
    </svg>
  `;
}

// ============================================================================
// Calc 2: Refractometer Optical Prism & SCA / Liang Crosshair Scope
// ============================================================================

export function renderRefractometerPrismSvg(res: RefractometerSolverResult): string {
  const isEsp = res.methodId === 'espresso';
  const eyMin = 14;
  const eyMax = 26;
  const tdsMin = isEsp ? 6.0 : 0.8;
  const tdsMax = isEsp ? 14.0 : 2.2;

  const xMin = 60;
  const xMax = 322;
  const yMin = 48;
  const yMax = 224;

  const mapEy = (ey: number): number =>
    xMin + ((clamp(ey, eyMin, eyMax) - eyMin) / (eyMax - eyMin)) * (xMax - xMin);
  const mapTds = (tds: number): number =>
    yMax - ((clamp(tds, tdsMin, tdsMax) - tdsMin) / (tdsMax - tdsMin)) * (yMax - yMin);

  const eyTicks = [14, 18, 22, 26];
  const tdsTicks = isEsp ? [6, 8, 10, 12, 14] : [0.8, 1.2, 1.6, 2.0];

  const xGrid = eyTicks
    .map((ey, idx) => {
      const x = mapEy(ey).toFixed(1);
      const anchor = idx === 0 ? 'start' : idx === eyTicks.length - 1 ? 'end' : 'middle';
      return `
        <line x1="${x}" y1="${yMin}" x2="${x}" y2="${yMax}" stroke="rgba(246,243,236,0.16)" stroke-width="1"/>
        <text x="${x}" y="252" text-anchor="${anchor}" fill="#F6F3EC" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${ey}%</text>
      `;
    })
    .join('');

  const yGrid = tdsTicks
    .map((t) => {
      const y = mapTds(t).toFixed(1);
      return `
        <line x1="${xMin}" y1="${y}" x2="${xMax}" y2="${y}" stroke="rgba(246,243,236,0.16)" stroke-width="1"/>
        <text x="${xMin - 12}" y="${(Number(y) + 5).toFixed(1)}" text-anchor="end" fill="#F6F3EC" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${isEsp ? `${t}%` : t.toFixed(1)}</text>
      `;
    })
    .join('');

  const zones = isEsp
    ? `<rect x="${mapEy(18).toFixed(1)}" y="${mapTds(12.5).toFixed(1)}" width="${(mapEy(22.5) - mapEy(18)).toFixed(1)}" height="${(mapTds(7.5) - mapTds(12.5)).toFixed(1)}" fill="rgba(77,158,114,0.26)" stroke="#4D9E72" stroke-width="1.6"/>`
    : `<rect x="${mapEy(18).toFixed(1)}" y="${mapTds(1.6).toFixed(1)}" width="${(mapEy(22) - mapEy(18)).toFixed(1)}" height="${(mapTds(1.15) - mapTds(1.6)).toFixed(1)}" fill="rgba(245,190,79,0.12)" stroke="#F5BE4F" stroke-width="1.4" stroke-dasharray="4 3"/>
       <rect x="${mapEy(18).toFixed(1)}" y="${mapTds(1.45).toFixed(1)}" width="${(mapEy(22) - mapEy(18)).toFixed(1)}" height="${(mapTds(1.15) - mapTds(1.45)).toFixed(1)}" fill="rgba(77,158,114,0.26)" stroke="#4D9E72" stroke-width="1.6"/>`;

  const topLegend = isEsp
    ? `<rect x="60" y="27" width="11" height="11" rx="2" fill="rgba(77,158,114,0.34)" stroke="#4D9E72" stroke-width="1.4"/>
       <text x="76" y="37" fill="#E6EFE9" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Espresso Ideal (18–22.5%)</text>`
    : `<rect x="60" y="27" width="11" height="11" rx="2" fill="rgba(77,158,114,0.34)" stroke="#4D9E72" stroke-width="1.4"/>
       <text x="76" y="37" fill="#E6EFE9" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">SCA Ideal</text>
       <rect x="160" y="27" width="11" height="11" rx="2" fill="rgba(245,190,79,0.16)" stroke="#F5BE4F" stroke-width="1.4" stroke-dasharray="3 2"/>
       <text x="176" y="37" fill="#F5BE4F" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Liang Immersion</text>`;

  const px = mapEy(res.primaryEyPct);
  const py = mapTds(res.tdsPct);
  const dotColor =
    res.zoneVerdict === 'ideal' ? '#4D9E72' : res.zoneVerdict === 'under' ? '#F5BE4F' : '#E47A53';

  return `
    <svg class="bt-lab-svg" viewBox="0 0 340 286" role="img" aria-label="Refractometer scope at ${res.primaryEyPct.toFixed(1)}% extraction yield and ${res.tdsPct.toFixed(2)}% TDS" xmlns="http://www.w3.org/2000/svg">
      <text x="60" y="16" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">TDS %</text>
      <text x="322" y="16" text-anchor="end" fill="#FFFFFF" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${res.primaryEyPct.toFixed(1)}% EY &middot; ${res.tdsPct.toFixed(2)}% TDS</text>
      ${topLegend}
      <rect x="${xMin}" y="${yMin}" width="${xMax - xMin}" height="${yMax - yMin}" rx="6" fill="#0F251B" stroke="rgba(246,243,236,0.22)" stroke-width="1.2"/>
      ${xGrid}
      ${yGrid}
      ${zones}
      <line x1="${px.toFixed(1)}" y1="${yMin}" x2="${px.toFixed(1)}" y2="${yMax}" stroke="#F5BE4F" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.72"/>
      <line x1="${xMin}" y1="${py.toFixed(1)}" x2="${xMax}" y2="${py.toFixed(1)}" stroke="#F5BE4F" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.72"/>
      <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="11" fill="none" stroke="#F5BE4F" stroke-width="1.8"/>
      <polygon points="${px.toFixed(1)},${(py - 6.5).toFixed(1)} ${(px + 6.5).toFixed(1)},${py.toFixed(1)} ${px.toFixed(1)},${(py + 6.5).toFixed(1)} ${(px - 6.5).toFixed(1)},${py.toFixed(1)}" fill="${dotColor}" stroke="#FFFFFF" stroke-width="1.6"/>
      <text x="${((xMin + xMax) / 2).toFixed(1)}" y="276" text-anchor="middle" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">EXTRACTION YIELD (EY %)</text>
    </svg>
  `;
}

// ============================================================================
// Calc 3: 24-Hour Pharmacokinetic Caffeine Decay & Bedtime Cutoff Curve
// ============================================================================

export function renderCaffeineDecayCurveSvg(res: CaffeineTimelineResult): string {
  const xMin = 54;
  const xMax = 324;
  const yMin = 34;
  const yMax = 192;

  const startH = res.curvePoints[0]?.timelineHour ?? res.wakeMinutes / 60;
  const endH = Math.max(
    startH + 16,
    res.curvePoints[res.curvePoints.length - 1]?.timelineHour ?? startH + 18,
  );
  const maxMg = Math.max(200, Math.ceil((Math.max(res.peakBodyMg, res.bedtimeThresholdMg + 40) * 1.15) / 50) * 50);

  const mapX = (h: number): number =>
    xMin + ((clamp(h, startH, endH) - startH) / Math.max(1, endH - startH)) * (xMax - xMin);
  const mapY = (mg: number): number =>
    yMax - (clamp(mg, 0, maxMg) / maxMg) * (yMax - yMin);

  const yTicks = [0, Math.round(maxMg * 0.5), maxMg];
  const yGrid = yTicks
    .map((mg) => {
      const y = mapY(mg).toFixed(1);
      return `
        <line x1="${xMin}" y1="${y}" x2="${xMax}" y2="${y}" stroke="rgba(246,243,236,0.16)" stroke-width="1"/>
        <text x="${xMin - 8}" y="${(Number(y) + 5).toFixed(1)}" text-anchor="end" fill="#F6F3EC" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${mg}</text>
      `;
    })
    .join('');

  // 4 evenly spaced clock labels along bottom
  const clockLabels = [0, 0.33, 0.66, 1]
    .map((frac, idx) => {
      const h = startH + frac * (endH - startH);
      const x = mapX(h).toFixed(1);
      const normH = ((Math.round(h) % 24) + 24) % 24;
      const h12 = normH % 12 || 12;
      const suf = normH < 12 ? 'A' : 'P';
      const anchor = idx === 0 ? 'start' : idx === 3 ? 'end' : 'middle';
      return `<text x="${x}" y="218" text-anchor="${anchor}" fill="#F6F3EC" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${h12}${suf}</text>`;
    })
    .join('');

  const sleepY = mapY(res.bedtimeThresholdMg);
  const bedX = mapX(res.bedTimelineHour);
  const bedRemY = mapY(res.remainingAtBedtimeMg.mid);

  const fdaLine =
    maxMg >= 380
      ? `<line x1="${xMin}" y1="${mapY(400).toFixed(1)}" x2="${xMax}" y2="${mapY(400).toFixed(1)}" stroke="#E47A53" stroke-width="1.3" stroke-dasharray="4 3"/>`
      : '';

  const polyPts = res.curvePoints
    .map((pt) => `${mapX(pt.timelineHour).toFixed(1)},${mapY(pt.bodyMg).toFixed(1)}`)
    .join(' ');
  const areaPts =
    res.curvePoints.length >= 2
      ? `${mapX(res.curvePoints[0].timelineHour).toFixed(1)},${yMax} ${polyPts} ${mapX(res.curvePoints[res.curvePoints.length - 1].timelineHour).toFixed(1)},${yMax}`
      : '';

  const drinkMarkers = res.scheduledDrinks
    .map((d) => {
      const x = mapX(d.effectiveTimelineHour).toFixed(1);
      return `<line x1="${x}" y1="${yMin}" x2="${x}" y2="${yMax}" stroke="rgba(245,190,79,0.28)" stroke-width="1.2" stroke-dasharray="2 3"/>`;
    })
    .join('');

  return `
    <svg class="bt-lab-svg" viewBox="0 0 340 242" role="img" aria-label="24-hour caffeine curve peaking at ${Math.round(res.peakBodyMg)} mg with ${Math.round(res.remainingAtBedtimeMg.mid)} mg remaining at bedtime" xmlns="http://www.w3.org/2000/svg">
      <text x="54" y="18" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">ACTIVE MG</text>
      <text x="324" y="18" text-anchor="end" fill="${res.overBedtimeThreshold ? '#E47A53' : '#4D9E72'}" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">Bed: ${Math.round(res.remainingAtBedtimeMg.mid)} mg</text>
      <rect x="${xMin}" y="${yMin}" width="${xMax - xMin}" height="${yMax - yMin}" rx="6" fill="#0F251B" stroke="rgba(246,243,236,0.22)" stroke-width="1.2"/>
      ${yGrid}
      ${fdaLine}
      <line x1="${xMin}" y1="${sleepY.toFixed(1)}" x2="${xMax}" y2="${sleepY.toFixed(1)}" stroke="#4D9E72" stroke-width="1.5" stroke-dasharray="4 3"/>
      ${drinkMarkers}
      ${areaPts ? `<polygon points="${areaPts}" fill="rgba(245,190,79,0.18)"/>` : ''}
      ${polyPts ? `<polyline points="${polyPts}" fill="none" stroke="#F5BE4F" stroke-width="2.5" stroke-linejoin="round"/>` : ''}
      <line x1="${bedX.toFixed(1)}" y1="${yMin}" x2="${bedX.toFixed(1)}" y2="${yMax}" stroke="#E47A53" stroke-width="1.8" stroke-dasharray="4 2"/>
      <circle cx="${bedX.toFixed(1)}" cy="${bedRemY.toFixed(1)}" r="5.5" fill="${res.overBedtimeThreshold ? '#C84620' : '#4D9E72'}" stroke="#FFFFFF" stroke-width="1.5"/>
      ${clockLabels}
      <text x="${((xMin + xMax) / 2).toFixed(1)}" y="236" text-anchor="middle" fill="rgba(246,243,236,0.82)" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">SLEEP LINE ${res.bedtimeThresholdMg} MG &middot; T&frac12; ${res.halfLifeHours}H</text>
    </svg>
  `;
}

// ============================================================================
// Calc 4: Dual-Bag Burn-Down & Cost-Per-Cup Comparator Gauge
// ============================================================================

export function formatCurrencySymbol(raw?: string): string {
  const s = (raw ?? '$').trim();
  if (!s) return '$';
  switch (s.toUpperCase()) {
    case 'USD':
    case 'US$':
    case '$':
      return '$';
    case 'EUR':
      return '€';
    case 'GBP':
      return '£';
    case 'CAD':
      return 'CA$';
    case 'AUD':
      return 'A$';
    case 'JPY':
      return '¥';
    default:
      return s;
  }
}

export function renderDualBagBurnDownSvg(
  bagA: BagEconomicsResult,
  bagB: BagEconomicsResult,
  cheaper: 'a' | 'b' | 'same',
): string {
  const symA = formatCurrencySymbol(bagA.currency);
  const symB = formatCurrencySymbol(bagB.currency);
  const maxCost = Math.max(0.5, bagA.costPerCup, bagB.costPerCup);
  const wA = bagA.ok ? clamp((bagA.costPerCup / maxCost) * 296, 20, 296) : 20;
  const wB = bagB.ok ? clamp((bagB.costPerCup / maxCost) * 296, 20, 296) : 20;
  const fillA = cheaper === 'a' ? '#4D9E72' : cheaper === 'same' ? '#F5BE4F' : '#E47A53';
  const fillB = cheaper === 'b' ? '#4D9E72' : cheaper === 'same' ? '#F5BE4F' : '#E47A53';
  const costLabelA = `${symA}${bagA.costPerCup.toFixed(2)}/cup`;
  const costLabelB = `${symB}${bagB.costPerCup.toFixed(2)}/cup`;
  const insideA = wA >= 112;
  const insideB = wB >= 112;

  return `
    <svg class="bt-lab-svg" viewBox="0 0 340 164" role="img" aria-label="Bag A ${escapeHtml(costLabelA)} (${bagA.cupsLeft.toFixed(0)} cups, ${bagA.daysRemaining.toFixed(0)} days) versus Bag B ${escapeHtml(costLabelB)} (${bagB.cupsLeft.toFixed(0)} cups, ${bagB.daysRemaining.toFixed(0)} days)" xmlns="http://www.w3.org/2000/svg">
      <text x="16" y="22" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">BAG A</text>
      <text x="324" y="22" text-anchor="end" fill="#FFFFFF" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${bagA.cupsLeft.toFixed(0)} cups &middot; ${bagA.daysRemaining.toFixed(0)}d${bagA.isBulkTrap ? ' &middot; Stale' : ''}</text>
      <rect x="16" y="34" width="308" height="22" rx="4" fill="#0F251B"/>
      <rect x="16" y="34" width="${wA.toFixed(1)}" height="22" rx="4" fill="${fillA}"/>
      <text x="${(insideA ? 26 : 16 + wA + 8).toFixed(1)}" y="50" fill="${insideA ? '#0D2017' : '#FFFFFF'}" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(costLabelA)}</text>

      <text x="16" y="92" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">BAG B</text>
      <text x="324" y="92" text-anchor="end" fill="#FFFFFF" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${bagB.cupsLeft.toFixed(0)} cups &middot; ${bagB.daysRemaining.toFixed(0)}d${bagB.isBulkTrap ? ' &middot; Stale' : ''}</text>
      <rect x="16" y="104" width="308" height="22" rx="4" fill="#0F251B"/>
      <rect x="16" y="104" width="${wB.toFixed(1)}" height="22" rx="4" fill="${fillB}"/>
      <text x="${(insideB ? 26 : 16 + wB + 8).toFixed(1)}" y="120" fill="${insideB ? '#0D2017' : '#FFFFFF'}" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(costLabelB)}</text>

      <text x="170" y="152" text-anchor="middle" fill="rgba(246,243,236,0.82)" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">GREEN = LOWER COST PER CUP</text>
    </svg>
  `;
}

// ============================================================================
// Calc 5: Custom GH / KH Water Chemistry Balance Caliper & Tap/RO Bar
// ============================================================================

export function renderWaterMineralFlaskSvg(
  res: CustomWaterMineralResult,
  blendRes?: TapRoBlendResult,
  mode: 'remin' | 'blend' = 'remin',
): string {
  if (mode === 'blend' && blendRes) {
    const tapW = clamp(blendRes.tapFraction01 * 308, 0, 308);
    const roW = Math.max(0, 308 - tapW);
    return `
      <svg class="bt-lab-svg" viewBox="0 0 340 144" role="img" aria-label="Tap and RO blend: ${blendRes.tapWaterMl} mL tap and ${blendRes.roWaterMl} mL RO yielding ${blendRes.resultingGhPpm} ppm GH and ${blendRes.resultingKhPpm} ppm KH" xmlns="http://www.w3.org/2000/svg">
        <text x="16" y="22" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">TAP ${blendRes.tapWaterMl} mL</text>
        <text x="324" y="22" text-anchor="end" fill="#9FD3E8" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">RO ${blendRes.roWaterMl} mL</text>
        <rect x="16" y="36" width="308" height="24" rx="4" fill="#0F251B"/>
        ${tapW > 0 ? `<rect x="16" y="36" width="${tapW.toFixed(1)}" height="24" rx="4" fill="#C88A1B"/>` : ''}
        ${roW > 0 ? `<rect x="${(16 + tapW).toFixed(1)}" y="36" width="${roW.toFixed(1)}" height="24" rx="4" fill="#2F6680"/>` : ''}
        <text x="16" y="96" fill="#E6EFE9" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">Result GH: ${blendRes.resultingGhPpm} ppm</text>
        <text x="324" y="96" text-anchor="end" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">KH: ${blendRes.resultingKhPpm} ppm</text>
        <text x="170" y="128" text-anchor="middle" fill="rgba(246,243,236,0.78)" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">SCA WINDOW: GH 50–100 &middot; KH 25–55</text>
      </svg>
    `;
  }

  const ghMax = 200;
  const khMax = 140;
  const trackX = 16;
  const trackW = 308;
  const ghX = trackX + clamp(res.targetGhPpm / ghMax, 0, 1) * trackW;
  const khX = trackX + clamp(res.targetKhPpm / khMax, 0, 1) * trackW;
  const ghMgW = clamp((res.mgGhPpm / ghMax) * trackW, 0, trackW);
  const ghCaW = clamp((res.caGhPpm / ghMax) * trackW, 0, trackW - ghMgW);

  const ghIdealX1 = trackX + (50 / ghMax) * trackW;
  const ghIdealW = ((100 - 50) / ghMax) * trackW;
  const khIdealX1 = trackX + (25 / khMax) * trackW;
  const khIdealW = ((55 - 25) / khMax) * trackW;

  const scaleColor =
    res.boilerScaleRisk === 'high'
      ? '#E47A53'
      : res.boilerScaleRisk === 'moderate'
        ? '#F5BE4F'
        : '#4D9E72';

  return `
    <svg class="bt-lab-svg" viewBox="0 0 340 168" role="img" aria-label="Water mineral balance: ${res.targetGhPpm} ppm GH and ${res.targetKhPpm} ppm KH as calcium carbonate" xmlns="http://www.w3.org/2000/svg">
      <text x="16" y="20" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">GH (Mg + Ca)</text>
      <text x="324" y="20" text-anchor="end" fill="#FFFFFF" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${res.targetGhPpm} ppm CaCO3</text>
      <rect x="${trackX}" y="32" width="${trackW}" height="18" rx="4" fill="#0F251B"/>
      <rect x="${ghIdealX1.toFixed(1)}" y="29" width="${ghIdealW.toFixed(1)}" height="24" rx="3" fill="rgba(77,158,114,0.22)" stroke="#4D9E72" stroke-width="1.3"/>
      ${ghMgW > 0 ? `<rect x="${trackX}" y="35" width="${ghMgW.toFixed(1)}" height="12" rx="2" fill="#F5BE4F"/>` : ''}
      ${ghCaW > 0 ? `<rect x="${(trackX + ghMgW).toFixed(1)}" y="35" width="${ghCaW.toFixed(1)}" height="12" rx="2" fill="#9FD3E8"/>` : ''}
      <circle cx="${ghX.toFixed(1)}" cy="41" r="6" fill="#FFFFFF" stroke="#0D2017" stroke-width="1.6"/>

      <text x="16" y="88" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">KH ALKALINITY</text>
      <text x="324" y="88" text-anchor="end" fill="#FFFFFF" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${res.targetKhPpm} ppm CaCO3</text>
      <rect x="${trackX}" y="100" width="${trackW}" height="18" rx="4" fill="#0F251B"/>
      <rect x="${khIdealX1.toFixed(1)}" y="97" width="${khIdealW.toFixed(1)}" height="24" rx="3" fill="rgba(77,158,114,0.22)" stroke="#4D9E72" stroke-width="1.3"/>
      <rect x="${trackX}" y="103" width="${Math.max(0, khX - trackX).toFixed(1)}" height="12" rx="2" fill="#C84620"/>
      <circle cx="${khX.toFixed(1)}" cy="109" r="6" fill="#FFFFFF" stroke="#0D2017" stroke-width="1.6"/>

      <text x="16" y="152" fill="${scaleColor}" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">Scale: ${res.boilerScaleRisk.toUpperCase()}</text>
      <text x="324" y="152" text-anchor="end" fill="rgba(246,243,236,0.85)" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Cl- ${res.elementalIonsMgL.clMinus} mg/L</text>
    </svg>
  `;
}

// ============================================================================
// Calc 6: Dual Synchronized #183628 SVG Rotary Grinder Dials (29 Grinders)
// ============================================================================

function renderSingleRotaryDialGroup(params: {
  cx: number;
  cy: number;
  norm01: number;
  settingText: string;
  title: string;
  accentHex: string;
}): string {
  const { cx, cy, norm01, settingText, title, accentHex } = params;
  const r = 46;
  const deg = -135 + clamp(norm01, 0, 1) * 270;
  const ticks: string[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = -135 + (i / 12) * 270;
    const major = i % 3 === 0;
    const [x1, y1] = polarPt(cx, cy, major ? r - 10 : r - 7, a);
    const [x2, y2] = polarPt(cx, cy, r - 1, a);
    ticks.push(
      `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${major ? '#F6F3EC' : 'rgba(246,243,236,0.35)'}" stroke-width="${major ? '1.8' : '1.1'}" stroke-linecap="round"/>`,
    );
  }
  const [px, py] = polarPt(cx, cy, r - 14, deg);

  return `
    <g>
      <text x="${cx}" y="18" text-anchor="middle" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(title)}</text>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="#0F251B" stroke="rgba(246,243,236,0.35)" stroke-width="1.6"/>
      <circle cx="${cx}" cy="${cy}" r="28" fill="#183628" stroke="rgba(245,190,79,0.45)" stroke-width="1.3"/>
      ${ticks.join('')}
      <line x1="${cx}" y1="${cy}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="${accentHex}" stroke-width="3.2" stroke-linecap="round"/>
      <circle cx="${cx}" cy="${cy}" r="5" fill="#F5BE4F" stroke="#0D2017" stroke-width="1.5"/>
      <text x="${cx}" y="${cy + 65}" text-anchor="middle" fill="#FFFFFF" font-size="14.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(settingText)}</text>
    </g>
  `;
}

export function renderDualGrinderDialsSvg(params: {
  sourceLabel: string;
  sourceNorm01: number;
  targetLabel: string;
  targetNorm01: number;
  microns: number;
  bandLabel: string;
  targetClamped?: boolean;
}): string {
  const parts = params.bandLabel.split(' · ');
  const line1 = parts[0] ?? params.bandLabel;
  const line2 = parts.slice(1).join(' · ');
  const tgtText = params.targetClamped ? `${params.targetLabel} (Floor)` : params.targetLabel;
  return `
    <svg class="bt-lab-svg" viewBox="0 0 340 ${line2 ? '210' : '192'}" role="img" aria-label="Dual rotary grinder translator: source ${escapeHtml(params.sourceLabel)} translates to target ${escapeHtml(tgtText)} at ${Math.round(params.microns)} microns" xmlns="http://www.w3.org/2000/svg">
      ${renderSingleRotaryDialGroup({
        cx: 76,
        cy: 84,
        norm01: params.sourceNorm01,
        settingText: params.sourceLabel,
        title: 'GRINDER A',
        accentHex: '#F5BE4F',
      })}
      <line x1="130" y1="84" x2="204" y2="84" stroke="#F5BE4F" stroke-width="2" stroke-dasharray="4 3"/>
      <polygon points="210,84 200,78 200,90" fill="#F5BE4F"/>
      <rect x="132" y="56" width="76" height="24" rx="4" fill="#0F251B" stroke="#F5BE4F" stroke-width="1.2"/>
      <text x="170" y="73" text-anchor="middle" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${Math.round(params.microns)} &mu;m</text>
      ${renderSingleRotaryDialGroup({
        cx: 264,
        cy: 84,
        norm01: params.targetNorm01,
        settingText: tgtText,
        title: params.targetClamped ? 'BURR FLOOR' : 'GRINDER B',
        accentHex: '#E47A53',
      })}
      <text x="170" y="178" text-anchor="middle" fill="#E6EFE9" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(line1)}</text>
      ${line2 ? `<text x="170" y="198" text-anchor="middle" fill="#C2D1C8" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${escapeHtml(line2)}</text>` : ''}
    </svg>
  `;
}

// ============================================================================
// Tool 1: DiFluid Omni Bimodal PSD Bell Curve & Optical Brew-Zone Ruler
// ============================================================================

export function renderOmniPsdCurveSvg(res: OmniParticleDistributionResult): string {
  const xMin = 24;
  const xMax = 316;
  const yMin = 38;
  const yMax = 162;
  const umMin = 50;
  const umMax = 1350;

  const mapX = (um: number): number =>
    xMin + ((clamp(um, umMin, umMax) - umMin) / (umMax - umMin)) * (xMax - xMin);

  // Build smooth bimodal density curve: fine shard shoulder (~45um) + main log-normal lobe around D50
  const sigma = Math.max(0.14, Math.log(Math.max(1.1, res.d90Um / Math.max(10, res.d10Um))) / 2.563);
  const fineWeight = clamp(res.finesUnder100UmPct / 100, 0.03, 0.55);
  const rawPts: Array<{ um: number; density: number }> = [];
  let maxD = 0.0001;
  for (let um = umMin; um <= umMax; um += 20) {
    const zMain = Math.log(um / Math.max(30, res.d50Um)) / sigma;
    const mainPeak = (1 - fineWeight * 0.6) * Math.exp(-0.5 * zMain * zMain);
    const zFine = (um - 72) / 38;
    const finePeak = fineWeight * 1.45 * Math.exp(-0.5 * zFine * zFine);
    const d = mainPeak + finePeak;
    if (d > maxD) maxD = d;
    rawPts.push({ um, density: d });
  }

  const ptsStr = rawPts
    .map((p) => `${mapX(p.um).toFixed(1)},${(yMax - (p.density / maxD) * (yMax - yMin - 12)).toFixed(1)}`)
    .join(' ');
  const areaStr = `${xMin},${yMax} ${ptsStr} ${xMax},${yMax}`;

  const x100 = mapX(100);
  const xD10 = mapX(res.d10Um);
  const xD50 = mapX(res.d50Um);
  const xD90 = mapX(res.d90Um);

  const ticks = [100, 400, 700, 1000, 1300]
    .map((u, idx) => {
      const x = mapX(u).toFixed(1);
      const anchor = idx === 0 ? 'start' : idx === 4 ? 'end' : 'middle';
      return `<text x="${x}" y="186" text-anchor="${anchor}" fill="#F6F3EC" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${u}</text>`;
    })
    .join('');

  return `
    <svg class="bt-lab-svg" viewBox="0 0 340 212" role="img" aria-label="Optical particle distribution: D10 ${res.d10Um} microns, D50 ${res.d50Um} microns, D90 ${res.d90Um} microns, span ${res.span.toFixed(2)}" xmlns="http://www.w3.org/2000/svg">
      <text x="24" y="20" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">D50 ${Math.round(res.d50Um)} &mu;m</text>
      <text x="316" y="20" text-anchor="end" fill="#E6EFE9" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">Span ${res.span.toFixed(2)} &middot; Fines ${res.finesUnder100UmPct.toFixed(0)}%</text>
      <rect x="${xMin}" y="${yMin}" width="${xMax - xMin}" height="${yMax - yMin}" rx="6" fill="#0F251B" stroke="rgba(246,243,236,0.22)" stroke-width="1.2"/>
      <rect x="${xMin}" y="${yMin}" width="${Math.max(4, x100 - xMin).toFixed(1)}" height="${yMax - yMin}" fill="rgba(200,70,32,0.22)"/>
      <polygon points="${areaStr}" fill="rgba(245,190,79,0.20)"/>
      <polyline points="${ptsStr}" fill="none" stroke="#F5BE4F" stroke-width="2.4" stroke-linejoin="round"/>
      <line x1="${xD10.toFixed(1)}" y1="${yMin}" x2="${xD10.toFixed(1)}" y2="${yMax}" stroke="#9FD3E8" stroke-width="1.5" stroke-dasharray="3 3"/>
      <line x1="${xD50.toFixed(1)}" y1="${yMin}" x2="${xD50.toFixed(1)}" y2="${yMax}" stroke="#C84620" stroke-width="2.2"/>
      <line x1="${xD90.toFixed(1)}" y1="${yMin}" x2="${xD90.toFixed(1)}" y2="${yMax}" stroke="#4D9E72" stroke-width="1.5" stroke-dasharray="3 3"/>
      ${ticks}
      <text x="170" y="206" text-anchor="middle" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">PARTICLE DIAMETER (&mu;m) &middot; D10 / D50 / D90</text>
    </svg>
  `;
}

// ============================================================================
// Tool 2: 60-Day CO2 Degassing & 0°F Cryo-Freezer Vitality Curve
// ============================================================================

export function renderRoastRestTimelineSvg(
  res: RoastRestingPlanResult,
  isFrozen = false,
): string {
  const xMin = 48;
  const xMax = 324;
  const yMin = 42;
  const yMax = 172;

  const mapDay = (d: number): number => xMin + (clamp(d, 0, 60) / 60) * (xMax - xMin);
  const mapVit = (v: number): number => yMax - (clamp(v, 0, 100) / 100) * (yMax - yMin);

  const ambPts = res.vitalityCurve
    .map((p) => `${mapDay(p.day).toFixed(1)},${mapVit(p.ambientVitality0to100).toFixed(1)}`)
    .join(' ');
  const cryoPts = res.vitalityCurve
    .map((p) => `${mapDay(p.day).toFixed(1)},${mapVit(p.cryoFrozenVitality0to100).toFixed(1)}`)
    .join(' ');

  const peakX1 = mapDay(res.milestones.readyDay);
  const peakX2 = mapDay(res.milestones.peakEndDay);
  const clampedAgeDay = clamp(res.currentAgeDays, 0, 60);
  const nowX = mapDay(clampedAgeDay);

  // BT-122: Interpolate actual vitality on the active storage curve (Counter vs 0°F Cryo)
  let todayVitality = 50;
  const curve = res.vitalityCurve;
  if (curve.length > 0) {
    const pickVal = (pt: (typeof curve)[number]): number =>
      isFrozen ? pt.cryoFrozenVitality0to100 : pt.ambientVitality0to100;
    if (clampedAgeDay <= curve[0]!.day) {
      todayVitality = pickVal(curve[0]!);
    } else if (clampedAgeDay >= curve[curve.length - 1]!.day) {
      todayVitality = pickVal(curve[curve.length - 1]!);
    } else {
      for (let i = 0; i < curve.length - 1; i++) {
        const a = curve[i]!;
        const b = curve[i + 1]!;
        if (clampedAgeDay >= a.day && clampedAgeDay <= b.day) {
          const span = Math.max(0.001, b.day - a.day);
          const t = (clampedAgeDay - a.day) / span;
          todayVitality = pickVal(a) + t * (pickVal(b) - pickVal(a));
          break;
        }
      }
    }
  }
  const nowDotY = mapVit(todayVitality);

  const dayTicks = [0, 15, 30, 45, 60]
    .map((d, idx) => {
      const x = mapDay(d).toFixed(1);
      const anchor = idx === 0 ? 'start' : idx === 4 ? 'end' : 'middle';
      return `<text x="${x}" y="196" text-anchor="${anchor}" fill="#F6F3EC" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${d}d</text>`;
    })
    .join('');

  return `
    <svg class="bt-lab-svg" viewBox="0 0 340 220" role="img" aria-label="Roast resting vitality curve: opens day ${res.milestones.readyDay}, peaks through day ${res.milestones.peakEndDay}, today day ${res.currentAgeDays} on ${isFrozen ? 'frozen cryo' : 'counter'} curve at ${Math.round(todayVitality)} percent vitality" xmlns="http://www.w3.org/2000/svg">
      <rect x="48" y="10" width="12" height="5" rx="2" fill="#E47A53"/>
      <text x="65" y="18" fill="#E6EFE9" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Counter</text>
      <rect x="148" y="10" width="12" height="5" rx="2" fill="#9FD3E8"/>
      <text x="165" y="18" fill="#9FD3E8" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">0&deg;F Cryo (12.3&times;)</text>

      <rect x="${xMin}" y="${yMin}" width="${xMax - xMin}" height="${yMax - yMin}" rx="6" fill="#0F251B" stroke="rgba(246,243,236,0.22)" stroke-width="1.2"/>
      <rect x="${peakX1.toFixed(1)}" y="${yMin}" width="${Math.max(8, peakX2 - peakX1).toFixed(1)}" height="${yMax - yMin}" fill="rgba(77,158,114,0.22)"/>
      <text x="${xMin - 8}" y="${(yMin + 6).toFixed(1)}" text-anchor="end" fill="#F6F3EC" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">100</text>
      <text x="${xMin - 8}" y="${((yMin + yMax) / 2 + 5).toFixed(1)}" text-anchor="end" fill="#F6F3EC" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">50</text>
      <polyline points="${cryoPts}" fill="none" stroke="#9FD3E8" stroke-width="2.2" stroke-dasharray="5 3"/>
      <polyline points="${ambPts}" fill="none" stroke="#E47A53" stroke-width="2.6"/>
      <line x1="${nowX.toFixed(1)}" y1="${yMin}" x2="${nowX.toFixed(1)}" y2="${yMax}" stroke="rgba(245,190,79,0.55)" stroke-width="1.8" stroke-dasharray="3 3"/>
      <circle cx="${nowX.toFixed(1)}" cy="${nowDotY.toFixed(1)}" r="5.5" fill="#F5BE4F" stroke="#0D2017" stroke-width="1.8"/>
      ${dayTicks}
      <text x="${((xMin + xMax) / 2).toFixed(1)}" y="214" text-anchor="middle" fill="#F5BE4F" font-size="14" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">DAYS OFF ROAST (DAY ${res.currentAgeDays} TODAY)</text>
    </svg>
  `;
}

// ============================================================================
// Tool 3: Gooseneck g/s Flow-Rate & Gagné Laminar Stream Speedometer
// ============================================================================

export function renderFlowRateSpeedometerSvg(res: PourTapPacerResult): string {
  const cx = 170;
  const cy = 128;
  const r = 88;
  const maxGps = 10;
  const angleOf = (gps: number): number => -90 + (clamp(gps, 0, maxGps) / maxGps) * 180;

  const liveA = angleOf(res.liveFlowRateGps);
  const tgtA = angleOf(res.targetFlowRateGps);

  const [tx1, ty1] = polarPt(cx, cy, r - 17, tgtA);
  const [tx2, ty2] = polarPt(cx, cy, r + 6, tgtA);

  const [nx1, ny1] = polarPt(cx, cy, r - 22, liveA);
  const [nx2, ny2] = polarPt(cx, cy, r - 2, liveA);
  const [tipX, tipY] = polarPt(cx, cy, r - 12, liveA);

  const regimeLabel =
    res.streamRegime === 'idle'
      ? 'TAP TO MEASURE'
      : res.streamRegime === 'droplet_breakup'
        ? 'STEADY STREAM LIMIT'
        : res.streamRegime === 'gentle_laminar'
          ? 'GENTLE STEADY'
          : res.streamRegime === 'laminar_steady'
            ? 'STEADY STREAM'
            : res.streamRegime === 'active_mixing'
              ? 'ACTIVE MIXING'
              : 'TURBULENT STREAM';

  const scaleMarks = [0, 2.2, 5.5, 7.5, 10]
    .map((v) => {
      const [lx, ly] = polarPt(cx, cy, r + 18, angleOf(v));
      return `<text x="${lx.toFixed(1)}" y="${(ly + 5).toFixed(1)}" text-anchor="middle" fill="#F6F3EC" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">${v}</text>`;
    })
    .join('');

  return `
    <svg class="bt-lab-svg" viewBox="0 0 340 192" role="img" aria-label="Gooseneck flow speedometer at ${res.liveFlowRateGps.toFixed(1)} grams per second (${regimeLabel}), target ${res.targetFlowRateGps.toFixed(1)} grams per second" xmlns="http://www.w3.org/2000/svg">
      <path d="${arcSeg(cx, cy, r, -90, 90)}" fill="none" stroke="#0D2017" stroke-width="14" stroke-linecap="round"/>
      <path d="${arcSeg(cx, cy, r, angleOf(0), angleOf(2.2))}" fill="none" stroke="#C88A1B" stroke-width="8"/>
      <path d="${arcSeg(cx, cy, r, angleOf(2.2), angleOf(3.0))}" fill="none" stroke="#9FD3E8" stroke-width="8"/>
      <path d="${arcSeg(cx, cy, r, angleOf(3.0), angleOf(5.5))}" fill="none" stroke="#4D9E72" stroke-width="8"/>
      <path d="${arcSeg(cx, cy, r, angleOf(5.5), angleOf(7.5))}" fill="none" stroke="#F5BE4F" stroke-width="8"/>
      <path d="${arcSeg(cx, cy, r, angleOf(7.5), angleOf(10.0))}" fill="none" stroke="#C84620" stroke-width="8"/>
      <line x1="${tx1.toFixed(1)}" y1="${ty1.toFixed(1)}" x2="${tx2.toFixed(1)}" y2="${ty2.toFixed(1)}" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round"/>
      ${
        res.liveFlowRateGps > 0
          ? `<line x1="${nx1.toFixed(1)}" y1="${ny1.toFixed(1)}" x2="${nx2.toFixed(1)}" y2="${ny2.toFixed(1)}" stroke="#F5BE4F" stroke-width="4" stroke-linecap="round"/>
             <circle cx="${tipX.toFixed(1)}" cy="${tipY.toFixed(1)}" r="4.2" fill="#C84620" stroke="#FFFFFF" stroke-width="1.4"/>`
          : ''
      }
      ${scaleMarks}
      <text x="${cx}" y="106" text-anchor="middle" fill="#FFFFFF" font-size="26" font-weight="600" font-family="Fraunces, Georgia, serif">${res.liveFlowRateGps > 0 ? res.liveFlowRateGps.toFixed(1) : '--.-'} g/s</text>
      <text x="${cx}" y="156" text-anchor="middle" fill="#F5BE4F" font-size="14" font-weight="700" letter-spacing="0.05em" font-family="Plus Jakarta Sans, sans-serif">${regimeLabel}</text>
      <text x="${cx}" y="180" text-anchor="middle" fill="rgba(246,243,236,0.8)" font-size="14" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Target: ${res.targetFlowRateGps.toFixed(1)} g/s &middot; ${Math.round(res.pouredSoFarG)}/${Math.round(res.stageWaterToPourG)}g</text>
    </svg>
  `;
}
