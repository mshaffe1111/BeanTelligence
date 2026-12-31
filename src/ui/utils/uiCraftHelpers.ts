/**
 * BeanTelligence — Pure UI Craft Helpers
 *  - Human-readable brew duration formatting (900 min -> 15h, never 900:00!)
 *  - Bespoke SVG Pour-Flow Sparklines for the 4 canonical techniques
 *  - 1-sentence recipe coaching cue builder
 *  - 2D SVG SCA Brewing Control Chart (EY% vs TDS%)
 *  - 2D Tactile Taste Balance Pad coordinate -> Dial-In symptom mapper
 */

import type {
  BrewRecipe,
  BrewTechniqueId,
  DialInSymptomId,
} from '../../core/contracts.ts';

export function formatBrewDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe >= 3600) {
    const hrs = Math.floor(safe / 3600);
    const remMin = Math.round((safe % 3600) / 60);
    return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
  }
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Plain-English kitchen grind analogy so first-time brewers instantly know
 * what any micron target feels like between their fingertips.
 */
export function formatGrindTextureAnalogy(grindUm: number, serverAnalogy?: string): string {
  if (serverAnalogy && serverAnalogy.trim()) return serverAnalogy.trim();
  const um = Number.isFinite(grindUm) ? grindUm : 600;
  if (um <= 260) return 'Super-fine, like powdered sugar';
  if (um <= 380) return 'Fine, like espresso powder';
  if (um <= 520) return 'Medium-fine, like table salt';
  if (um <= 680) return 'Medium, like kosher salt';
  if (um <= 860) return 'Medium-coarse, like raw sugar';
  return 'Coarse, like cracked sea salt';
}

/**
 * Renders a bespoke 120x34 SVG Pour-Flow Wave Sparkline visualizing how each
 * of the 14 canonical & world-champion brew architectures adds water or pressure over time.
 */
export function renderTechniquePourSparkline(techId: BrewTechniqueId): string {
  switch (techId) {
    case 'standard':
      return `<svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 30 L18 19 L34 19 L54 7 L96 7 L116 30" fill="var(--accent-jade-wash)" stroke="var(--accent-jade)" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="18" cy="19" r="2.5" fill="var(--accent-tangerine)"/>
        <circle cx="54" cy="7" r="2.5" fill="var(--accent-jade)"/>
      </svg>`;
    case 'hoffmann':
      return `<svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 30 L16 22 L28 22 L38 17 L50 17 L60 13 L72 13 L82 9 L94 9 L104 6 L116 30" fill="var(--accent-jade-wash)" stroke="var(--accent-jade)" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="22" cy="22" r="2.2" fill="var(--accent-tangerine)"/>
        <circle cx="66" cy="13" r="2.2" fill="var(--accent-gold)"/>
        <circle cx="104" cy="6" r="2.2" fill="var(--accent-tangerine)"/>
      </svg>`;
    case 'pulse':
      return `<svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 30 L16 20 L26 26 L38 15 L48 22 L62 11 L74 18 L88 8 L100 15 L116 30" fill="var(--accent-cerulean-wash)" stroke="var(--accent-cerulean)" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="16" cy="20" r="2.2" fill="var(--accent-tangerine)"/>
        <circle cx="38" cy="15" r="2.2" fill="var(--accent-tangerine)"/>
        <circle cx="62" cy="11" r="2.2" fill="var(--accent-cerulean)"/>
        <circle cx="88" cy="8" r="2.2" fill="var(--accent-cerulean)"/>
      </svg>`;
    case 'hedrick_121':
      return `<svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 30 L16 20 L56 20 L74 6 L104 6 L116 30" fill="var(--accent-jade-wash)" stroke="var(--accent-jade)" stroke-width="2" stroke-linejoin="round"/>
        <line x1="18" y1="24" x2="54" y2="24" stroke="var(--accent-gold)" stroke-width="1.8" stroke-dasharray="3 2"/>
        <circle cx="74" cy="6" r="2.6" fill="var(--accent-tangerine)"/>
      </svg>`;
    case 'rao_two_pour':
      return `<svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 30 L16 20 L30 22 L48 11 L66 15 L84 6 L102 9 L116 30" fill="var(--accent-tangerine-wash)" stroke="var(--accent-tangerine)" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="30" cy="22" r="2.3" fill="var(--accent-jade)"/>
        <circle cx="66" cy="15" r="2.3" fill="var(--accent-jade)"/>
        <circle cx="102" cy="9" r="2.3" fill="var(--accent-jade)"/>
      </svg>`;
    case 'osmotic_flow':
      return `<svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 30 Q 24 22 44 17 Q 68 8 92 14 Q 106 18 116 30" fill="var(--accent-tangerine-wash)" stroke="var(--accent-tangerine)" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="62" cy="12" r="2.5" fill="var(--accent-gold)"/>
        <circle cx="78" cy="12" r="2.5" fill="var(--accent-gold)"/>
      </svg>`;
    case 'april_50_50':
      return `<svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 30 L14 14 L52 14 L60 22 L68 7 L106 7 L116 30" fill="var(--accent-jade-wash)" stroke="var(--accent-jade)" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="33" cy="14" r="2.3" fill="var(--accent-tangerine)"/>
        <circle cx="87" cy="7" r="2.3" fill="var(--accent-tangerine)"/>
      </svg>`;
    case 'gagne_zero_bypass':
      return `<svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 30 L14 18 L48 18 L56 12 L78 12 L86 7 L106 7 L116 30" fill="var(--accent-cerulean-wash)" stroke="var(--accent-cerulean)" stroke-width="2" stroke-linejoin="round"/>
        <rect x="18" y="22" width="24" height="4" rx="1" fill="var(--accent-gold)"/>
        <circle cx="56" cy="12" r="2.2" fill="var(--accent-tangerine)"/>
        <circle cx="86" cy="7" r="2.2" fill="var(--accent-tangerine)"/>
      </svg>`;
    case 'aeropress_inverted':
      return `<svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <path d="M6 30 L14 10 L82 10 L100 28 L114 28" fill="var(--accent-tangerine-wash)" stroke="var(--accent-tangerine)" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="82" cy="10" r="2.6" fill="var(--accent-jade)"/>
      </svg>`;
    case 'aeropress_prismo':
      return `<svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <path d="M6 30 L18 14 L56 14 L68 6 L96 6 L112 30" fill="var(--accent-tangerine-wash)" stroke="var(--accent-tangerine)" stroke-width="2" stroke-linejoin="round"/>
        <line x1="68" y1="12" x2="96" y2="12" stroke="var(--accent-gold)" stroke-width="2"/>
      </svg>`;
    case 'espresso_turbo':
      return `<svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <path d="M8 30 L20 11 L78 11 L96 30" fill="var(--accent-tangerine-wash)" stroke="var(--accent-tangerine)" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="22" y1="18" x2="76" y2="18" stroke="var(--accent-gold)" stroke-width="1.8" stroke-dasharray="4 2"/>
      </svg>`;
    case 'espresso_blooming':
      return `<svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <path d="M6 30 L16 21 L52 21 L66 7 L106 16 L114 30" fill="var(--accent-jade-wash)" stroke="var(--accent-jade)" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="16" cy="21" r="2.2" fill="var(--accent-gold)"/>
        <circle cx="66" cy="7" r="2.5" fill="var(--accent-tangerine)"/>
      </svg>`;
    case 'flash':
      return `<svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <rect x="6" y="21" width="108" height="9" rx="2" fill="var(--accent-cerulean-wash)"/>
        <path d="M4 21 L20 13 L38 13 L64 6 L96 6 L116 21" fill="none" stroke="var(--accent-tangerine)" stroke-width="2" stroke-linejoin="round"/>
        <rect x="24" y="23" width="6" height="5" rx="1" fill="var(--accent-cerulean)"/>
        <rect x="46" y="23" width="6" height="5" rx="1" fill="var(--accent-cerulean)"/>
        <rect x="68" y="23" width="6" height="5" rx="1" fill="var(--accent-cerulean)"/>
      </svg>`;
    case 'iceafter':
      return `<svg viewBox="0 0 120 34" width="120" height="34" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
        <path d="M4 30 L18 14 L68 14 L82 28" fill="var(--accent-tangerine-wash)" stroke="var(--accent-tangerine)" stroke-width="2" stroke-linejoin="round"/>
        <path d="M84 18 L112 18" stroke="var(--accent-cerulean)" stroke-width="2" stroke-dasharray="3 2"/>
        <rect x="92" y="22" width="7" height="7" rx="1.5" fill="var(--accent-cerulean-wash)" stroke="var(--accent-cerulean)" stroke-width="1.5"/>
        <rect x="103" y="22" width="7" height="7" rx="1.5" fill="var(--accent-cerulean-wash)" stroke="var(--accent-cerulean)" stroke-width="1.5"/>
      </svg>`;
  }
}

/**
 * Generates a concise 1-sentence human coaching cue from a computed BrewRecipe.
 */
export function buildRecipeCoaching(recipe: BrewRecipe): string {
  if (recipe.adaptedFromHistory.applied && recipe.adaptedFromHistory.summary) {
    return recipe.adaptedFromHistory.summary.replace(/\s*\u2014\s*/g, ': ');
  }
  const top = recipe.reasons[0];
  if (top) {
    const cleanSummary = top.summary.trim().replace(/[.:;\s]+$/, '');
    const cleanDetail = top.detail.trim().replace(/\s*\u2014\s*/g, ', ');
    return cleanDetail ? `${cleanSummary}. ${cleanDetail}` : `${cleanSummary}.`;
  }
  return `Target ${recipe.predictedEyPct.toFixed(1)}% extraction yield at ${recipe.predictedTdsPct.toFixed(2)}% strength for a clean, sweet balance.`;
}

/**
 * Crisp 2D SVG SCA Brewing Control Chart (EY% 14-26% on X vs TDS% 0.9-1.8% on Y).
 */
export function renderScaControlChartSvg(recipe: BrewRecipe): string {
  const W = 340;
  const H = 200;
  const padL = 42;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const minEy = 14;
  const maxEy = 26;
  const minTds = 0.9;
  const maxTds = 1.8;

  const xOf = (ey: number): number =>
    padL + ((Math.max(minEy, Math.min(maxEy, ey)) - minEy) / (maxEy - minEy)) * plotW;
  const yOf = (tds: number): number =>
    padT + (1 - (Math.max(minTds, Math.min(maxTds, tds)) - minTds) / (maxTds - minTds)) * plotH;

  const ix1 = xOf(18);
  const ix2 = xOf(22);
  const iy1 = yOf(1.45);
  const iy2 = yOf(1.15);

  const px = xOf(recipe.predictedEyPct);
  const py = yOf(recipe.predictedTdsPct);

  return `
    <svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="SCA Brewing Control Chart showing ${recipe.predictedEyPct.toFixed(1)}% extraction yield and ${recipe.predictedTdsPct.toFixed(2)}% TDS" xmlns="http://www.w3.org/2000/svg">
      <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="8" fill="#FFFFFF" stroke="rgba(42,31,24,0.12)" stroke-width="1"/>
      <rect x="${ix1.toFixed(1)}" y="${iy1.toFixed(1)}" width="${(ix2 - ix1).toFixed(1)}" height="${(iy2 - iy1).toFixed(1)}" fill="#ECF4EF" stroke="#2D6345" stroke-width="1.5" stroke-dasharray="4 3"/>
      <text x="${((ix1 + ix2) / 2).toFixed(1)}" y="${(iy1 + 14).toFixed(1)}" text-anchor="middle" fill="#245238" font-size="11" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">Sweet Spot</text>
      <text x="${(padL + 8).toFixed(1)}" y="${(padT + 14).toFixed(1)}" fill="#554A43" font-size="10.5" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Strong / Sour</text>
      <text x="${(W - padR - 6).toFixed(1)}" y="${(padT + 14).toFixed(1)}" text-anchor="end" fill="#554A43" font-size="10.5" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Strong / Bitter</text>
      <text x="${(padL + 8).toFixed(1)}" y="${(H - padB - 8).toFixed(1)}" fill="#554A43" font-size="10.5" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Weak / Sour</text>
      <text x="${(W - padR - 6).toFixed(1)}" y="${(H - padB - 8).toFixed(1)}" text-anchor="end" fill="#554A43" font-size="10.5" font-weight="600" font-family="Plus Jakarta Sans, sans-serif">Weak / Bitter</text>
      <text x="${xOf(16).toFixed(1)}" y="${H - 12}" text-anchor="middle" fill="#766B64" font-size="11" font-family="Plus Jakarta Sans, sans-serif">16%</text>
      <text x="${xOf(20).toFixed(1)}" y="${H - 12}" text-anchor="middle" fill="#1D1612" font-size="11" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">20% EY</text>
      <text x="${xOf(24).toFixed(1)}" y="${H - 12}" text-anchor="middle" fill="#766B64" font-size="11" font-family="Plus Jakarta Sans, sans-serif">24%</text>
      <text x="${padL - 6}" y="${(yOf(1.15) + 4).toFixed(1)}" text-anchor="end" fill="#766B64" font-size="11" font-family="Plus Jakarta Sans, sans-serif">1.15</text>
      <text x="${padL - 6}" y="${(yOf(1.45) + 4).toFixed(1)}" text-anchor="end" fill="#766B64" font-size="11" font-family="Plus Jakarta Sans, sans-serif">1.45</text>
      <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="10" fill="#C24D2C" opacity="0.2"/>
      <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5.5" fill="#C24D2C" stroke="#FFFFFF" stroke-width="2"/>
    </svg>
  `;
}

/**
 * Maps a normalized 2D Tactile Taste Balance Pad coordinate (x, y in [-1, 1])
 * where x: -1 = Sour -> +1 = Bitter, y: -1 = Thin/Light -> +1 = Heavy/Strong
 * to the closest canonical DialInSymptomId and friendly label.
 */
export function mapTastePadToDialIn(
  x: number,
  y: number,
): { symptom: DialInSymptomId; label: string; hint: string } {
  const dist = Math.hypot(x, y);
  if (dist < 0.28) {
    return {
      symptom: 'great',
      label: 'Balanced & Sweet',
      hint: 'Right in the center. Ready to lock as a Gold recipe.',
    };
  }
  if (Math.abs(x) >= Math.abs(y)) {
    if (x < 0) {
      return {
        symptom: 'sour',
        label: 'Sour / Under-Extracted',
        hint: 'Needs slightly finer grind or hotter water next cup.',
      };
    }
    return {
      symptom: y < -0.25 ? 'astringent' : 'bitter',
      label: y < -0.25 ? 'Dry / Astringent' : 'Bitter / Over-Extracted',
      hint: 'Needs slightly coarser grind or gentler pour next cup.',
    };
  }
  if (y < 0) {
    return {
      symptom: 'thin',
      label: 'Light / Watery',
      hint: 'Tighten ratio (more coffee per water) for fuller body.',
    };
  }
  return {
    symptom: 'strong',
    label: 'Heavy / Too Strong',
    hint: 'Lengthen ratio slightly for cleaner clarity.',
  };
}
