/**
 * BeanTelligence — Real-World Messy Coffee Data Formatters & Ledger Helpers
 * Handles 45+ char titles, ALL-CAPS notes, embedded newlines, unknown/blank dates,
 * Onyx/DAK Origin Flavor Spines, and inline 5-segment Roast Tone Bars.
 */

import type {
  CoffeeBag,
  EvidenceTier,
  ProcessMethod,
  RoastLevel,
  TempUnit,
} from '../../core/contracts.ts';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Splits messy bag tasting notes containing newlines, bullet dots, commas,
 * or semicolons into clean, deduplicated, human-readable note strings.
 */
export function normalizeBagNotes(
  bagNotes?: readonly string[],
  rawFallback?: string,
  maxItems = 5,
): string[] {
  const source =
    bagNotes && bagNotes.length > 0
      ? bagNotes.join('\n')
      : rawFallback ?? '';
  if (!source.trim()) return [];

  const seen = new Set<string>();
  const out: string[] = [];

  for (const part of source.split(/[\n,;•|/]+/)) {
    const cleaned = part.replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const isAllCaps =
      cleaned.length > 3 && cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned);
    const formatted = isAllCaps
      ? cleaned.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase())
      : cleaned;
    out.push(formatted);
    if (out.length >= maxItems) break;
  }
  return out;
}

export type BotanicalFlavorFamily =
  | 'floral'
  | 'berry'
  | 'citrus'
  | 'stonefruit'
  | 'winey'
  | 'herbal'
  | 'cacao';

/**
 * Classifies a coffee bag's tasting notes and process into one of 7 vibrant
 * Botanical Daylight Studio flavor families (zero muddy tan/brown).
 */
export function classifyBotanicalFlavor(coffee: CoffeeBag): BotanicalFlavorFamily {
  const text = [
    ...(coffee.bagNotes ?? []),
    coffee.bagNotesRaw ?? '',
    coffee.name,
    coffee.process,
  ]
    .join(' ')
    .toLowerCase();

  if (/\b(jasmine|floral|blossom|rose|lilac|lavender|chamomile|honeysuckle)\b/.test(text)) {
    return 'floral';
  }
  if (/\b(berry|blueberry|raspberry|strawberry|blackberry|cherry|hibiscus|currant)\b/.test(text)) {
    return 'berry';
  }
  if (/\b(citrus|lemon|lime|yuzu|tangerine|orange|bergamot|grapefruit)\b/.test(text)) {
    return 'citrus';
  }
  if (/\b(peach|apricot|mango|pineapple|papaya|melon|honey|nectarine|tropical|stone fruit)\b/.test(text)) {
    return 'stonefruit';
  }
  if (/\b(wine|boozy|anaerobic|carbonic|ferment|rum|grape|brandy)\b/.test(text)) {
    return 'winey';
  }
  if (/\b(tea|herbal|cinnamon|cardamom|spice|pear|apple|fig|cedar)\b/.test(text)) {
    return 'herbal';
  }
  if (/\b(chocolate|cocoa|cacao|caramel|toffee|maple|almond|hazelnut|nut|brown sugar|vanilla|molasses)\b/.test(text)) {
    return 'cacao';
  }

  if (coffee.process === 'honey') return 'stonefruit';
  if (coffee.process === 'natural') return 'berry';
  if (coffee.process === 'anaerobic' || coffee.process === 'carbonic') return 'winey';
  if (coffee.roastLevel === 'dark' || coffee.roastLevel === 'medium_dark') return 'cacao';
  return 'herbal';
}

const BOTANICAL_MARK_SVGS: Record<BotanicalFlavorFamily, { color: string; inner: string }> = {
  // 4-petal sunlit jasmine blossom
  floral: {
    color: 'var(--flavor-floral)',
    inner:
      '<path d="M16 5c2.2 3.2 2.2 6.8 0 9-2.2-2.2-2.2-5.8 0-9zm0 22c-2.2-3.2-2.2-6.8 0-9 2.2 2.2 2.2 5.8 0 9zM5 16c3.2-2.2 6.8-2.2 9 0-2.2 2.2-5.8 2.2-9 0zm22 0c-3.2 2.2-6.8 2.2-9 0 2.2-2.2 5.8-2.2 9 0z" fill="currentColor" opacity="0.22"/><path d="M16 6c2 3 2 6.2 0 8.5-2-2.3-2-5.5 0-8.5zm0 20c-2-3-2-6.2 0-8.5 2 2.3 2 5.5 0 8.5zM6 16c3-2 6.2-2 8.5 0-2.3 2-5.5 2-8.5 0zm20 0c-3 2-6.2 2-8.5 0 2.3-2 5.5-2 8.5 0z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="16" cy="16" r="2.4" fill="currentColor"/>',
  },
  // Twin wild berry botanical cluster with tiny calyx leaf
  berry: {
    color: 'var(--flavor-berry)',
    inner:
      '<circle cx="12.5" cy="19.5" r="5.5" fill="currentColor" opacity="0.22"/><circle cx="19.5" cy="17.5" r="5.5" fill="currentColor" opacity="0.34"/><circle cx="12.5" cy="19.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="19.5" cy="17.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M16 12c0-2.6 2-4.8 4.8-5.2-.4 2.8-2.2 4.8-4.8 5.2zm0 0c-1.5-2-3.4-2.8-5.2-2.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  // Sunlit citrus slice wedge with radiant segments
  citrus: {
    color: 'var(--flavor-citrus)',
    inner:
      '<path d="M7 19.5A10 10 0 0 1 25 19.5Z" fill="currentColor" opacity="0.24"/><path d="M6.5 20A10.2 10.2 0 0 1 25.5 20Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M16 19.8V10.5M16 19.8l-5.5-6.2M16 19.8l5.5-6.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  },
  // Warm peach / stonefruit nectar teardrop with delicate leaf
  stonefruit: {
    color: 'var(--flavor-stonefruit)',
    inner:
      '<path d="M16 6.5C16 6.5 8.5 14 8.5 19.2a7.5 7.5 0 0 0 15 0C23.5 14 16 6.5 16 6.5z" fill="currentColor" opacity="0.24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12.5 19.5a3.5 3.5 0 0 0 3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M18.5 10.5c2.2-1.8 4.4-2 5.8-1.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  },
  // Sculpted botanical tea-leaf sprig
  herbal: {
    color: 'var(--flavor-herbal)',
    inner:
      '<path d="M8.5 23.5C8.5 14.5 14 8 24 7.5c-.5 10-7 15.5-15.5 16z" fill="currentColor" opacity="0.22" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7.5 24.5L21 11M13 19l-1-4.2M17 15l4.2 1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  // Swirling cellar / anaerobic winey droplet
  winey: {
    color: 'var(--flavor-winey)',
    inner:
      '<path d="M10 8h12l-1.2 6.8a5 5 0 0 1-9.6 0L10 8z" fill="currentColor" opacity="0.22" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M16 18.8V25M12 25h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M11 12.5c2 .9 3.5-.9 5 0s3.5-.9 5 0" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  },
  // Faceted deep slate-indigo cacao diamond pod (zero muddy tan!)
  cacao: {
    color: 'var(--flavor-cacao)',
    inner:
      '<path d="M16 5.5l8 10.5-8 10.5L8 16 16 5.5z" fill="currentColor" opacity="0.2" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M16 5.5v21M11.2 12.2L20.8 19.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  },
};

/**
 * Renders a bespoke 32x32 organic botanical SVG flavor mark directly on the
 * open canvas (no square container box behind it).
 */
export function renderBotanicalFlavorMark(coffee: CoffeeBag): string {
  const family = classifyBotanicalFlavor(coffee);
  const spec = BOTANICAL_MARK_SVGS[family];
  return `<span class="bt-flavor-mark" style="color:${spec.color};" aria-hidden="true"><svg viewBox="0 0 32 32" width="32" height="32" fill="none" xmlns="http://www.w3.org/2000/svg">${spec.inner}</svg></span>`;
}

function roastLevelToStep(level: RoastLevel): number {
  switch (level) {
    case 'light':
      return 1;
    case 'medium_light':
      return 2;
    case 'medium':
      return 3;
    case 'medium_dark':
      return 4;
    case 'dark':
      return 5;
    default:
      return 0;
  }
}

/**
 * Inline 5-segment Roast Tone Bar (28px x 4px warm roast ramp).
 * Zero badges, zero pills — pure precision hardware cue on Roaster Ledger rows.
 */
export function renderRoastToneBar(level: RoastLevel): string {
  const activeCount = roastLevelToStep(level);
  const segs: string[] = [];
  for (let i = 1; i <= 5; i += 1) {
    const cls = i <= activeCount ? `bt-roast-bar__seg bt-roast-bar__seg--${i}` : 'bt-roast-bar__seg';
    segs.push(`<span class="${cls}"></span>`);
  }
  return `<span class="bt-roast-bar" aria-hidden="true">${segs.join('')}</span>`;
}

export function formatRoastLabel(level: RoastLevel): string {
  switch (level) {
    case 'light':
      return 'Light';
    case 'medium_light':
      return 'Med-Light';
    case 'medium':
      return 'Medium';
    case 'medium_dark':
      return 'Med-Dark';
    case 'dark':
      return 'Dark';
    default:
      return 'Roast N/A';
  }
}

export function formatProcessLabel(process: ProcessMethod): string {
  switch (process) {
    case 'washed':
      return 'Washed';
    case 'natural':
      return 'Natural';
    case 'honey':
      return 'Honey';
    case 'anaerobic':
      return 'Anaerobic';
    case 'wet_hulled':
      return 'Wet-hulled';
    case 'carbonic':
      return 'Carbonic';
    case 'co_ferment':
      return 'Co-ferment';
    case 'thermal_shock':
      return 'Thermal shock';
    default:
      return '';
  }
}

/**
 * BT-150: Rich disambiguating saved-coffee subtitle (`Roaster · Origin · Roast · Process · Weight · $Price`).
 * Cleanly omits `'unknown'`/`'Roast N/A'`/blank tokens while ALWAYS surfacing Weight & $Price when known.
 */
export function formatCoffeeSubtitleMeta(coffee: CoffeeBag): string {
  const parts: string[] = [];
  const cleanText = (val?: string): string => {
    const trimmed = (val ?? '').replace(/\s+/g, ' ').trim();
    if (!trimmed) return '';
    const low = trimmed.toLowerCase();
    if (low === 'unknown' || low === 'n/a' || low === 'none') return '';
    return trimmed;
  };

  const roaster = cleanText(coffee.roaster);
  if (roaster) parts.push(roaster);

  const origin = cleanText(coffee.origin);
  if (origin) parts.push(origin);

  if (coffee.roastLevel && coffee.roastLevel !== 'unknown') {
    const roast = formatRoastLabel(coffee.roastLevel);
    if (roast && roast !== 'Roast N/A') parts.push(roast);
  }

  if (coffee.process && coffee.process !== 'unknown') {
    const proc = formatProcessLabel(coffee.process);
    if (proc) parts.push(proc);
  }

  if (typeof coffee.bagWeightG === 'number' && Number.isFinite(coffee.bagWeightG) && coffee.bagWeightG > 0) {
    parts.push(`${Math.round(coffee.bagWeightG)}g`);
  }

  if (typeof coffee.price === 'number' && Number.isFinite(coffee.price) && coffee.price > 0) {
    const sym = coffee.currency && coffee.currency !== 'USD' ? `${coffee.currency} ` : '$';
    parts.push(`${sym}${coffee.price % 1 === 0 ? coffee.price.toFixed(0) : coffee.price.toFixed(2)}`);
  }

  return parts.join(' · ');
}

export function formatTemp(tempF: number, tempC: number, unit: TempUnit): string {
  if (unit === 'C') {
    return `${Math.round(tempC)}°C`;
  }
  return `${Math.round(tempF)}°F`;
}

export function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe >= 3600) {
    const hrs = Math.round(safe / 3600);
    return `${hrs}h`;
  }
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatRatio(ratio: number): string {
  const rounded = Math.round(ratio * 10) / 10;
  return `1:${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)}`;
}

export function evidenceBadgeMeta(tier: EvidenceTier): {
  code: 'A' | 'B' | 'C';
  label: string;
  ticketClass: string;
} {
  switch (tier) {
    case 'peer_reviewed':
      return { code: 'A', label: 'A · Peer-reviewed', ticketClass: 'kp-ticket--matcha' };
    case 'physics_model':
      return { code: 'B', label: 'B · Physics model', ticketClass: 'kp-ticket--cobalt' };
    case 'empirical_personal':
      return { code: 'B', label: 'B · Your history', ticketClass: 'kp-ticket--yuzu' };
    default:
      return { code: 'C', label: 'C · Craft convention', ticketClass: 'kp-ticket--yuzu' };
  }
}

export function computeCvaTotalScore(scores: {
  fragrance: number;
  aroma: number;
  flavor: number;
  aftertaste: number;
  acidity: number;
  sweetness: number;
  body: number;
  overall: number;
  defectDeduction?: number;
}): number {
  const vals = [
    scores.fragrance,
    scores.aroma,
    scores.flavor,
    scores.aftertaste,
    scores.acidity,
    scores.sweetness,
    scores.body,
    scores.overall,
  ];
  const sum = vals.reduce((acc, v) => acc + v, 0);
  const raw = 0.65625 * sum + 52.75 - (scores.defectDeduction ?? 0);
  return Math.max(50, Math.min(100, Math.round(raw * 100) / 100));
}

export function createCoffeeId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `coffee-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
