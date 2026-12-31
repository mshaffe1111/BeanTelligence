/**
 * Universal Web-Searching AI Coffee Lookup Prompt & Resilient Paste-Back Parser.
 *
 * Designed to work in ANY web-connected AI (ChatGPT, Claude, Gemini, Perplexity, Copilot)
 * whether the user uploads a coffee bag photo OR just types a coffee name + roaster.
 *
 * Pure TypeScript — zero DOM, zero UI, zero network calls.
 */

import type {
  AiCoffeeParseResult,
  AiPromptOptions,
  CoffeeBag,
  CoffeeUnknownFlags,
  DecafProcess,
  ElevationClass,
  ProcessMethod,
  RoastLevel,
} from './contracts';
import {
  COFFEE_ORIGIN_CATALOG,
  findOriginCatalogEntry,
  inferCountryFromRegion,
  splitCombinedOriginAndRegion,
} from './coffeeCatalogs';
import {
  classifyElevationMeters,
  crc32Hex,
  normalizeDecafProcess,
  normalizeElevationClass,
  normalizeProcessMethod,
  normalizeRoastLevel,
  normalizeSpecies,
} from './storage/schema';

// ---------------------------------------------------------------------------
// 1. Universal Web-Searching Prompt Generator
// ---------------------------------------------------------------------------

/**
 * Generate a 1-copy prompt that works in any web-connected AI with either a bag photo
 * or a coffee name + roaster/maker, instructing it to search the web for every
 * essential extraction-physics field without hallucinating.
 */
export function generateUniversalCoffeePrompt(
  options: AiPromptOptions = {},
): string {
  const coffeeName = (options.coffeeName ?? '').trim();
  const roaster = (options.roaster ?? '').trim();
  const extraHint = (options.extraHint ?? '').trim();
  const rawMode = (options.mode ?? 'either') as string;
  const mode = rawMode === 'photo' ? 'bag_photo' : rawMode;

  let subjectBlock: string;
  if (coffeeName || roaster) {
    const parts: string[] = [];
    if (roaster) parts.push(`Roaster / Brand: ${roaster}`);
    if (coffeeName) parts.push(`Coffee Name: ${coffeeName}`);
    if (extraHint) parts.push(`Extra Info: ${extraHint}`);
    subjectBlock = `COFFEE TO LOOK UP (also read the attached bag photo if provided):\n${parts.join('\n')}`;
  } else if (mode === 'bag_photo') {
    subjectBlock =
      'COFFEE TO LOOK UP: Read the attached coffee bag photo (front label, back details, and roast date stamp if visible), then search the web for any specs missing from the bag.';
  } else if (mode === 'name_lookup') {
    subjectBlock =
      'COFFEE TO LOOK UP: [TYPE ROASTER + COFFEE NAME HERE]';
  } else {
    subjectBlock =
      'COFFEE TO LOOK UP: Inspect my attached bag photo OR look up the coffee name and roaster I enter here: [PASTE COFFEE NAME + ROASTER HERE, OR ATTACH BAG PHOTO]';
  }

  return [
    'You are a specialty coffee research assistant. Help me log this coffee into BeanTelligence so it can calculate an accurate brew recipe.',
    '',
    subjectBlock,
    '',
    'INSTRUCTIONS:',
    '1. First read every visible detail on the bag photo (if attached).',
    '2. Search the web (official roaster product page, importer or producer lot sheet, and verified specialty coffee listings) to fill in EVERY field below that affects coffee extraction (roast level, processing method, origin, region or farm, elevation in meters, varietal, species, decaf process, tasting notes, bag size, and price).',
    '3. Never guess or invent facts. Only fill Roast Date if it is printed on the bag photo or given by me (never copy a webpage publish date). If any field cannot be verified, write "Unknown".',
    '4. Reply ONLY with the clean key-value block below (no extra commentary before or after):',
    '',
    '```text',
    'Roaster: ',
    'Coffee Name: ',
    'Origin Country: ',
    'Region / Farm: ',
    'Process: [Washed / Natural / Honey / Anaerobic / Wet-Hulled / Carbonic / Co-Ferment / Thermal Shock / Unknown]',
    'Roast Level: [Light / Medium-Light / Medium / Medium-Dark / Dark / Unknown]',
    'Varietal: ',
    'Species: [Arabica / Robusta / Liberica / Excelsa / Blend / Unknown]',
    'Single Origin or Blend: [Single Origin / Blend / Unknown]',
    'Decaf: [No / Yes]',
    'Decaf Process: [None / Swiss Water / Mountain Water / EA Sugarcane / CO2 / Unknown]',
    'Elevation: [meters/masl e.g. 1850m or 1800-2000m, or Unknown]',
    'Roast Date: [YYYY-MM-DD if visible on bag, else Unknown]',
    'Tasting Notes: [comma-separated list]',
    'Bag Weight: [e.g. 340g or 12 oz, or Unknown]',
    'Price: [e.g. $22.00, or Unknown]',
    'Roaster URL: [verified product page URL, or Unknown]',
    '```',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// 2. Parsing Utilities (Unknown Detection, Units, Dates, Raw Extraction)
// ---------------------------------------------------------------------------

const UNKNOWN_RE =
  /^(?:unknown|not\s+(?:listed|specified|stated|available|provided|found|sure|disclosed|shown|visible|printed|mentioned)|n\/?a|none\s+listed|unsure|unverified|\?+|-+|—+)(?:\s+(?:on\s+(?:the\s+)?bag|online|by\s+(?:the\s+)?roaster|in\s+photo))?(?:\s*\([^)]*\))?\.?$/i;

function isUnknownToken(value: string | undefined): boolean {
  if (!value) return true;
  const cleaned = stripInlineCitations(value).trim();
  if (!cleaned) return true;
  return UNKNOWN_RE.test(cleaned);
}

function stripInlineCitations(text: string): string {
  const hadCitation =
    /\[\^?(?:\d+|web:\d+|source\s*\d+)(?:\s*[,–-]\s*\d+)*\]|【\d+[^】]*】/i.test(text);
  const stripped = text
    .replace(/\s*\[\^?(?:\d+|web:\d+|source\s*\d+)(?:\s*[,–-]\s*\d+)*\]/gi, '')
    .replace(/\s*【\d+[^】]*】/g, '')
    .replace(/\s*\((?:source|verified|per roaster|from roaster)[^)]*\)/gi, '')
    .trim();
  // Clean orphaned trailing period left after stripping sentence-end citations like "Sey Coffee [1][2]."
  return hadCitation ? stripped.replace(/\s+\.$/, '').replace(/\.$/, (m) => (/^\d/.test(stripped) ? m : '')).trim() : stripped;
}

function stripMarkdownLinks(text: string): string {
  return text.replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/gi, '$1').trim();
}

function stripMarkdownFormatting(text: string): string {
  return text
    .replace(/^\s*>\s*/, '')
    // Strip real & nested markdown list bullets (+, -, *, •, ◦, ▪, ▫) without eating opening `**bold**` markers!
    .replace(/^\s*(?:[-+•◦▪▫‣▸▹✓✔➤➢]+|\*(?!\*))\s+/, '')
    .replace(/^\s*[-+•◦▪▫‣▸▹✓✔➤➢]+\s*/, '')
    .replace(/^\s*\d+[.)]\s+/, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .trim();
}

/**
 * Parse US ("1,950.5") AND European ("2.050", "18,5", "1.250,50") numbers safely.
 */
function parseLocalizedNumber(token: string): number {
  const s = token
    .trim()
    .replace(/\s+/g, '')
    .replace(/[.,]+$/, '');
  if (!s) return Number.NaN;
  const hasComma = s.includes(',');
  const hasDot = s.includes('.');

  if (hasComma && hasDot) {
    // Whichever separator appears LAST is the decimal separator
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      return Number(s.replace(/\./g, '').replace(',', '.'));
    }
    return Number(s.replace(/,/g, ''));
  }
  if (hasComma) {
    // "18,5" or "19,50" -> decimal comma; "1,950" -> thousands comma
    if (/^\d{1,3}(?:,\d{3})+$/.test(s)) {
      return Number(s.replace(/,/g, ''));
    }
    return Number(s.replace(',', '.'));
  }
  if (hasDot) {
    // "2.050" or "1.950" -> European thousands separator!
    if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) {
      return Number(s.replace(/\./g, ''));
    }
    return Number(s);
  }
  return Number(s);
}

/**
 * Parse elevation text into meters (midpoint if a range is given) and ElevationClass.
 * Supports: "1850m", "1,800 - 2,100 masl", "2.050 m" (EU), "6,000 ft", "SHB", "High".
 */
export function parseElevationText(raw: string): {
  elevationM?: number;
  elevationClass: ElevationClass;
  isUnknown: boolean;
} {
  const cleaned = stripInlineCitations(raw).trim();
  if (!cleaned || isUnknownToken(cleaned)) {
    return { elevationClass: 'unknown', isUnknown: true };
  }

  const lower = cleaned.toLowerCase();
  const isFeet = /\b(?:ft|feet|foot)\b/.test(lower);

  // Range: e.g. "1,800 - 2,100 masl", "1.950–2.150 m", or "5500 to 6200 ft"
  const rangeMatch = cleaned.match(
    /(\d(?:[\d.,]*\d)?)[ \t]*(?:-|–|—|to)[ \t]*(\d(?:[\d.,]*\d)?)[ \t]*(?:m\.?a\.?s\.?l\.?|meters?|metres?|m\b|ft\b|feet\b)?/i,
  );
  if (rangeMatch) {
    const a = parseLocalizedNumber(rangeMatch[1]!);
    const b = parseLocalizedNumber(rangeMatch[2]!);
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) {
      const mid = (a + b) / 2;
      const meters = Math.round(isFeet ? mid * 0.3048 : mid);
      if (meters >= 100 && meters <= 3500) {
        return {
          elevationM: meters,
          elevationClass: classifyElevationMeters(meters),
          isUnknown: false,
        };
      }
    }
  }

  // Single number: e.g. "1,950 masl", "2.050 m", "2000m", "6000 ft"
  const singleMatch = cleaned.match(
    /(\d(?:[\d.,]*\d)?)[ \t]*(?:m\.?a\.?s\.?l\.?|meters?|metres?|m\b|ft\b|feet\b)?/i,
  );
  if (singleMatch) {
    const val = parseLocalizedNumber(singleMatch[1]!);
    if (Number.isFinite(val) && val > 0) {
      const meters = Math.round(isFeet ? val * 0.3048 : val);
      if (meters >= 100 && meters <= 3500) {
        return {
          elevationM: meters,
          elevationClass: classifyElevationMeters(meters),
          isUnknown: false,
        };
      }
    }
  }

  const cls = normalizeElevationClass(cleaned);
  return {
    elevationClass: cls,
    isUnknown: cls === 'unknown',
  };
}

/**
 * Parse bag weight string into grams ("12 oz" -> 340.2, "250g" -> 250, "18,5 g" -> 18.5, "1 lb" -> 453.6, "1kg" -> 1000).
 * Uses horizontal-only whitespace `[ \t]*` so adjacent lines can NEVER cross-contaminate.
 */
export function parseBagWeightGrams(raw: string): number | undefined {
  const cleaned = stripInlineCitations(raw).trim();
  if (!cleaned || isUnknownToken(cleaned)) return undefined;

  // Prefer grams if both are listed like "12 oz (340g)"
  const gMatch = cleaned.match(/(?<![$€£¥])(\d(?:[\d.,]*\d)?)[ \t]*(?:g|grams?)\b/i);
  if (gMatch) {
    const n = parseLocalizedNumber(gMatch[1]!);
    if (Number.isFinite(n) && n > 0 && n <= 10000) return Math.round(n * 10) / 10;
  }

  const kgMatch = cleaned.match(/(?<![$€£¥])(\d(?:[\d.,]*\d)?)[ \t]*(?:kg|kilograms?)\b/i);
  if (kgMatch) {
    const n = parseLocalizedNumber(kgMatch[1]!);
    if (Number.isFinite(n) && n > 0 && n <= 20)
      return Math.round(n * 1000 * 10) / 10;
  }

  const ozMatch = cleaned.match(/(?<![$€£¥])(\d(?:[\d.,]*\d)?)[ \t]*(?:oz|ounces?)\b/i);
  if (ozMatch) {
    const n = parseLocalizedNumber(ozMatch[1]!);
    if (Number.isFinite(n) && n > 0 && n <= 160)
      return Math.round(n * 28.3495 * 10) / 10;
  }

  const lbMatch = cleaned.match(/(?<![$€£¥])(\d(?:[\d.,]*\d)?)[ \t]*(?:lb|lbs|pounds?)\b/i);
  if (lbMatch) {
    const n = parseLocalizedNumber(lbMatch[1]!);
    if (Number.isFinite(n) && n > 0 && n <= 20)
      return Math.round(n * 453.592 * 10) / 10;
  }

  return undefined;
}

function currencyCodeToSymbol(hint?: string): string {
  if (!hint) return '$';
  const h = hint.trim();
  if (h.includes('€') || /\bEUR\b/i.test(h)) return '€';
  if (h.includes('£') || /\bGBP\b/i.test(h)) return '£';
  if (h.includes('¥') || /\bJPY\b/i.test(h)) return '¥';
  return '$';
}

/**
 * Parse price and currency symbol ("$22.50", "€18,50", "24$", "£15.99", "USD 24.00", "19,95 EUR").
 * Uses horizontal-only whitespace `[ \t]*` so numbers on adjacent lines (e.g. `Bag Weight (g): 284\nUSD: 24`)
 * can NEVER cross-contaminate into price!
 */
export function parsePriceText(raw: string): {
  price?: number;
  currency?: string;
} {
  const cleaned = stripInlineCitations(raw).trim();
  if (!cleaned || isUnknownToken(cleaned)) return {};

  const symMatch = cleaned.match(
    /([$€£¥])[ \t]*(\d(?:[\d.,]*\d)?)(?![ \t]*(?:g|grams?|oz|ounces?|lb|lbs|kg|m|masl|ft)\b)/i,
  );
  if (symMatch) {
    const price = parseLocalizedNumber(symMatch[2]!);
    if (Number.isFinite(price) && price > 0) {
      return { price, currency: symMatch[1]! };
    }
  }

  const trailingSymMatch = cleaned.match(
    /(?<![A-Za-z0-9.])(\d(?:[\d.,]*\d)?)[ \t]*([$€£¥])(?![ \t]*\))/,
  );
  if (trailingSymMatch) {
    const price = parseLocalizedNumber(trailingSymMatch[1]!);
    if (Number.isFinite(price) && price > 0) {
      return { price, currency: trailingSymMatch[2]! };
    }
  }

  const codeMatch = cleaned.match(
    /\b(USD|EUR|GBP|CAD|AUD|JPY)[ \t]*(\d(?:[\d.,]*\d)?)(?![ \t]*(?:g|grams?|oz|ounces?|lb|lbs|kg|m|masl|ft)\b)|(\d(?:[\d.,]*\d)?)[ \t]*(USD|EUR|GBP|CAD|AUD|JPY)\b/i,
  );
  if (codeMatch) {
    const code = (codeMatch[1] || codeMatch[4] || 'USD').toUpperCase();
    const num = parseLocalizedNumber(codeMatch[2] || codeMatch[3] || '');
    const sym = currencyCodeToSymbol(code);
    if (Number.isFinite(num) && num > 0) {
      return { price: num, currency: sym };
    }
  }

  const bareNum = cleaned.match(/^(\d+(?:[.,]\d{1,2})?)$/);
  if (bareNum) {
    const price = parseLocalizedNumber(bareNum[1]!);
    if (Number.isFinite(price) && price > 0) {
      return { price, currency: '$' };
    }
  }

  return {};
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Parse roast dates in ISO (`2026-12-20`), US (`12/20/2026`), or Month Name (`Dec 20, 2026` / `20 Dec 2026`).
 */
export function parseRoastDateIso(raw: string): string | undefined {
  const cleaned = stripInlineCitations(raw).trim();
  if (!cleaned || isUnknownToken(cleaned)) return undefined;

  const iso = cleaned.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  const slash = cleaned.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    let y = Number(slash[3]);
    if (y < 100) y += 2000;
    // Interpret MM/DD/YYYY unless first > 12 (then DD/MM/YYYY)
    const m = a > 12 ? b : a;
    const d = a > 12 ? a : b;
    if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  const mdy = cleaned.match(
    /\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/,
  );
  if (mdy) {
    const m = MONTH_MAP[mdy[1]!.toLowerCase()];
    const d = Number(mdy[2]);
    const y = Number(mdy[3]);
    if (m && d >= 1 && d <= 31 && y >= 2000 && y <= 2100) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  const dmy = cleaned.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/,
  );
  if (dmy) {
    const d = Number(dmy[1]);
    const m = MONTH_MAP[dmy[2]!.toLowerCase()];
    const y = Number(dmy[3]);
    if (m && d >= 1 && d <= 31 && y >= 2000 && y <= 2100) {
      return `${y}-${pad2(m)}-${pad2(d)}`;
    }
  }

  return undefined;
}

function parseNotesArray(raw: string): string[] {
  const cleaned = stripInlineCitations(raw).trim();
  if (!cleaned || isUnknownToken(cleaned)) return [];
  return cleaned
    .split(/[,;•/|]+|\band\b/i)
    .map((s) => s.replace(/^[.\s]+|[.\s]+$/g, ''))
    .filter((s) => s.length > 0 && s.length <= 45);
}

function parseDecafField(raw: string): {
  decaf?: boolean;
  decafProcess?: DecafProcess;
  isUnknown: boolean;
} {
  const cleaned = stripInlineCitations(raw).trim();
  if (!cleaned || isUnknownToken(cleaned)) return { isUnknown: true };
  const lower = cleaned.toLowerCase();

  if (
    /^(?:no|false|regular|caffeinated|not\s+decaf|non[-\s]?decaf|none)\b/.test(
      lower,
    )
  ) {
    return { decaf: false, decafProcess: 'none', isUnknown: false };
  }
  const proc = normalizeDecafProcess(cleaned);
  if (
    /^(?:yes|true|decaf|decaffeinated)\b/.test(lower) ||
    (proc !== 'none' && proc !== 'unknown')
  ) {
    return {
      decaf: true,
      decafProcess: proc !== 'none' ? proc : 'unknown',
      isUnknown: false,
    };
  }
  return { isUnknown: true };
}

// ---------------------------------------------------------------------------
// 3. Key Mapping for Structured AI Replies & JSON Blocks
// ---------------------------------------------------------------------------

type CanonicalAiField =
  | 'roaster'
  | 'name'
  | 'origin'
  | 'region'
  | 'process'
  | 'roastLevel'
  | 'varietal'
  | 'species'
  | 'blend'
  | 'singleOrigin'
  | 'decaf'
  | 'decafProcess'
  | 'elevation'
  | 'roastDate'
  | 'bagNotes'
  | 'bagWeight'
  | 'price'
  | 'roasterUrl'
  | 'isFrozen'
  | 'frozenDate';

interface MappedKeyInfo {
  field: CanonicalAiField;
  unitHint?: string;
}

function parseKeyAndUnitHint(rawKey: string): MappedKeyInfo | null {
  // Capture parenthetical unit annotation such as "(g)", "(oz)", "($)", "(USD)", "($ USD)", "(m)", "(masl)", "(ft)"
  let unitHint: string | undefined;
  const parenMatch = rawKey.match(/\(([^)]+)\)/);
  if (parenMatch) {
    const inner = parenMatch[1]!.trim();
    if (
      /^(?:g|grams?|oz|ounces?|lb|lbs|kg|[$€£¥]|usd|eur|gbp|cad|aud|jpy|m|masl|m\.a\.s\.l\.|meters?|metres?|ft|feet)$/i.test(
        inner,
      )
    ) {
      unitHint = inner;
    } else if (/[$€£¥]|\b(?:usd|eur|gbp|cad|aud|jpy)\b/i.test(inner)) {
      unitHint = currencyCodeToSymbol(inner);
    } else if (/\b(?:grams?|g)\b/i.test(inner)) {
      unitHint = 'g';
    } else if (/\b(?:ounces?|oz)\b/i.test(inner)) {
      unitHint = 'oz';
    } else if (/\b(?:lbs?|pounds?)\b/i.test(inner)) {
      unitHint = 'lb';
    } else if (/\b(?:kg|kilograms?)\b/i.test(inner)) {
      unitHint = 'kg';
    } else if (/\b(?:ft|feet)\b/i.test(inner)) {
      unitHint = 'ft';
    } else if (/\b(?:m\.?a\.?s\.?l\.?|meters?|metres?|m)\b/i.test(inner)) {
      unitHint = 'm';
    }
  }

  const strippedKey = rawKey.replace(/\([^)]*\)/g, ' ');
  const k = strippedKey
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  if (
    k === 'roaster' ||
    k === 'roastery' ||
    k === 'brand' ||
    k === 'maker' ||
    k === 'roaster brand' ||
    k === 'company'
  ) {
    return { field: 'roaster' };
  }
  if (
    k === 'coffee name' ||
    k === 'coffee' ||
    k === 'name' ||
    k === 'product' ||
    k === 'title' ||
    k === 'lot' ||
    k === 'lot name'
  ) {
    return { field: 'name' };
  }
  if (
    k === 'origin' ||
    k === 'origin country' ||
    k === 'country' ||
    k === 'country of origin'
  ) {
    return { field: 'origin' };
  }
  if (
    k === 'region' ||
    k === 'region farm' ||
    k === 'farm' ||
    k === 'producer' ||
    k === 'subregion' ||
    k === 'washing station' ||
    k === 'mill'
  ) {
    return { field: 'region' };
  }
  if (
    k === 'process' ||
    k === 'processing' ||
    k === 'processing method' ||
    k === 'fermentation'
  ) {
    return { field: 'process' };
  }
  if (
    k === 'roast' ||
    k === 'roast level' ||
    k === 'roast profile' ||
    k === 'roast degree'
  ) {
    return { field: 'roastLevel' };
  }
  if (k === 'varietal' || k === 'varietals' || k === 'variety' || k === 'varieties' || k === 'cultivar') {
    return { field: 'varietal' };
  }
  if (k === 'species' || k === 'bean species') {
    return { field: 'species' };
  }
  if (k === 'single origin' || k === 'is single origin') {
    return { field: 'singleOrigin' };
  }
  if (
    k === 'single origin or blend' ||
    k === 'blend' ||
    k === 'is blend' ||
    k === 'multi origin blend' ||
    k === 'type' ||
    k === 'composition'
  ) {
    return { field: 'blend' };
  }
  if (k === 'decaf' || k === 'decaffeinated' || k === 'is decaf') {
    return { field: 'decaf' };
  }
  if (k === 'decaf process' || k === 'decaf method' || k === 'decaffeination') {
    return { field: 'decafProcess' };
  }
  if (
    k === 'elevation' ||
    k === 'elevation m' ||
    k === 'elevation ft' ||
    k === 'elevation class' ||
    k === 'altitude' ||
    k === 'masl'
  ) {
    return {
      field: 'elevation',
      unitHint:
        unitHint ?? (k === 'elevation ft' ? 'ft' : k === 'elevation m' ? 'm' : undefined),
    };
  }
  if (k === 'roast date' || k === 'roasted on' || k === 'roasted date' || k === 'roasted') {
    return { field: 'roastDate' };
  }
  if (
    k === 'tasting notes' ||
    k === 'bag notes' ||
    k === 'flavor notes' ||
    k === 'flavour notes' ||
    k === 'cup profile' ||
    k === 'notes' ||
    k === 'flavors'
  ) {
    return { field: 'bagNotes' };
  }
  if (
    k === 'bag weight' ||
    k === 'bag weight g' ||
    k === 'bag weight oz' ||
    k === 'weight' ||
    k === 'weight g' ||
    k === 'weight oz' ||
    k === 'net weight' ||
    k === 'net weight g' ||
    k === 'net weight oz' ||
    k === 'package weight' ||
    k === 'pack size' ||
    k === 'bag size' ||
    k === 'bag size g' ||
    k === 'bag size oz' ||
    k === 'size'
  ) {
    return {
      field: 'bagWeight',
      unitHint:
        unitHint ??
        (/\bg$/.test(k) ? 'g' : /\boz$/.test(k) ? 'oz' : undefined),
    };
  }
  if (
    k === 'price' ||
    k === 'bag price' ||
    k === 'retail price' ||
    k === 'unit price' ||
    k === 'bag cost' ||
    k === 'cost' ||
    k === 'msrp' ||
    k === 'price usd' ||
    k === 'price eur' ||
    k === 'price gbp' ||
    k === 'price cad' ||
    k === 'price aud'
  ) {
    return {
      field: 'price',
      unitHint:
        unitHint ??
        (k.endsWith(' eur')
          ? '€'
          : k.endsWith(' gbp')
            ? '£'
            : k.startsWith('price ')
              ? '$'
              : undefined),
    };
  }
  if (k === 'roaster url' || k === 'url' || k === 'link' || k === 'source' || k === 'source url') {
    return { field: 'roasterUrl' };
  }
  if (k === 'frozen' || k === 'is frozen' || k === 'cryo frozen' || k === 'storage') {
    return { field: 'isFrozen' };
  }
  if (k === 'frozen date' || k === 'date frozen') {
    return { field: 'frozenDate' };
  }
  return null;
}

// ---------------------------------------------------------------------------
// 4. Raw Roaster Text Heuristics (Fallback & Enrichment)
// ---------------------------------------------------------------------------

const KNOWN_ORIGINS = [
  'Papua New Guinea',
  'Costa Rica',
  'El Salvador',
  'Timor-Leste',
  'Puerto Rico',
  'DR Congo',
  'Ethiopia',
  'Colombia',
  'Columbia',
  'Guatemala',
  'Honduras',
  'Nicaragua',
  'Panama',
  'Kenya',
  'Rwanda',
  'Burundi',
  'Uganda',
  'Tanzania',
  'Brazil',
  'Peru',
  'Bolivia',
  'Ecuador',
  'Mexico',
  'Yemen',
  'Indonesia',
  'Sumatra',
  'Sulawesi',
  'Vietnam',
  'India',
  'Myanmar',
  'Thailand',
  'China',
  'Hawaii',
  'Jamaica',
  'Malawi',
  'Zambia',
];

const KNOWN_VARIETALS = [
  'Pink Bourbon',
  'Yellow Bourbon',
  'Red Bourbon',
  'Orange Bourbon',
  'Wush Wush',
  'Mundo Novo',
  'Ruiru 11',
  'Heirloom',
  'Geisha',
  'Gesha',
  'Pacamara',
  'Maracaturra',
  'Maragogype',
  'Caturra',
  'Catuai',
  'Castillo',
  'Typica',
  'Bourbon',
  'SL28',
  'SL34',
  'SL14',
  'SL128',
  '74110',
  '74112',
  'Sidra',
  'Chiroso',
  'Pacas',
  'Tabi',
  'Batian',
  'Laurina',
];

function extractRawBagHeuristics(text: string): Partial<CoffeeBag> {
  const found: Partial<CoffeeBag> = {};

  // Origin countries
  const matchedOrigins: string[] = [];
  for (const country of KNOWN_ORIGINS) {
    const re = new RegExp(`\\b${country.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (re.test(text)) {
      const canonical = country === 'Columbia' ? 'Colombia' : country;
      if (!matchedOrigins.includes(canonical)) matchedOrigins.push(canonical);
    }
  }
  if (matchedOrigins.length > 0) {
    found.origin = matchedOrigins.join(', ');
    if (matchedOrigins.length > 1) found.blend = true;
  }

  // Producing regions from COFFEE_ORIGIN_CATALOG (and country inference when country wasn't named)
  for (const entry of COFFEE_ORIGIN_CATALOG) {
    if (entry.id === 'multi_origin_blend') continue;
    for (const reg of entry.regions) {
      const candidates = [reg, ...reg.split(/\s*\/\s*/)].filter((s) => s.length >= 4);
      for (const cand of candidates) {
        const re = new RegExp(`\\b${cand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        if (re.test(text)) {
          if (!found.region) found.region = reg;
          if (!found.origin) found.origin = entry.country;
          break;
        }
      }
      if (found.region) break;
    }
    if (found.region) break;
  }

  // Blend explicit mention (strictly guard against negations like "Blend: No" or "Single Origin: Yes"!)
  if (
    /\b(?:single[\s-]origin(?:\s*[:-]?\s*(?:yes|true))?|not\s+a\s+blend|(?:multi[-\s]?origin\s+)?blend\s*[:-]\s*(?:no|false|none))\b/i.test(
      text,
    )
  ) {
    found.blend = false;
  } else if (/\bblend\b/i.test(text)) {
    found.blend = true;
  }

  // Process (specific before generic!)
  const processPatterns: Array<[RegExp, ProcessMethod]> = [
    [/\bthermal\s+shock\b/i, 'thermal_shock'],
    [/\bco[-\s]?ferment(?:ed|ation)?\b/i, 'co_ferment'],
    [/\bcarbonic\s+macerat/i, 'carbonic'],
    [/\banaerobic(?:\s+(?:natural|washed|honey))?\b/i, 'anaerobic'],
    [/\b(?:wet[-\s]?hulled|giling\s+basah)\b/i, 'wet_hulled'],
    [/\b(?:black|red|yellow|white|golden)?\s*honey(?:\s+process)?\b|\bpulped\s+natural\b/i, 'honey'],
    [/\b(?:dry\s+process|natural\s+process|\bnatural\b)\b/i, 'natural'],
    [/\b(?:fully\s+washed|wet\s+process|\bwashed\b)\b/i, 'washed'],
  ];
  for (const [re, proc] of processPatterns) {
    if (re.test(text)) {
      found.process = proc;
      break;
    }
  }

  // Roast level (specific compounds before single words! Note: '+' is non-word so avoid trailing \b after '+')
  const roastPatterns: Array<[RegExp, RoastLevel]> = [
    [/(?:\bfull\s+city\+(?=$|[\s,.;:!?/)-])|\b(?:medium[-\s]?dark|dark[-\s]?medium|vienna(?:\s+roast)?)\b)/i, 'medium_dark'],
    [/(?:\b(?<!full\s)city\+(?=$|[\s,.;:!?/)-])|\b(?:medium[-\s]?light|light[-\s]?medium|(?<!full\s)city\s+roast)\b)/i, 'medium_light'],
    [/\b(?:nordic(?:\s+light)?(?:\s+roast)?|light\s+roast|filter\s+roast|blonde\s+roast|cinnamon\s+roast)\b/i, 'light'],
    [/\b(?:dark\s+roast|french\s+roast|italian\s+roast|espresso\s+roast)\b/i, 'dark'],
    [/\b(?:medium\s+roast|omni(?:\s+roast)?|full\s+city)\b/i, 'medium'],
  ];
  for (const [re, roast] of roastPatterns) {
    if (re.test(text)) {
      found.roastLevel = roast;
      break;
    }
  }

  // Varietals
  const matchedVarietals: string[] = [];
  for (const v of KNOWN_VARIETALS) {
    const re = new RegExp(`\\b${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (re.test(text)) {
      // Avoid duplicate "Bourbon" if "Pink Bourbon" already matched
      if (
        v === 'Bourbon' &&
        matchedVarietals.some((mv) => mv.toLowerCase().includes('bourbon'))
      ) {
        continue;
      }
      if (!matchedVarietals.includes(v)) matchedVarietals.push(v);
    }
  }
  if (matchedVarietals.length > 0) {
    found.varietal = matchedVarietals.join(', ');
  }

  // Elevation (exact meters/feet take priority, including EU 2.050 m; SHB/SHG grades infer High elevation)
  const elevMatch = text.match(
    /(\d[\d.,]*\s*(?:-|–|—|to)\s*\d[\d.,]*\s*(?:m\.?a\.?s\.?l\.?|meters?|metres?|m\b|ft\b|feet\b)|\d[\d.,]*\s*(?:m\.?a\.?s\.?l\.?|meters?|metres?|m\b|ft\b|feet\b))/i,
  );
  if (elevMatch) {
    const parsedElev = parseElevationText(elevMatch[1]!);
    if (!parsedElev.isUnknown) {
      found.elevationM = parsedElev.elevationM;
      found.elevationClass = parsedElev.elevationClass;
    }
  } else if (/\b(?:shb|shg|strictly\s+high\s+(?:bean|grown))\b/i.test(text)) {
    found.elevationClass = 'high';
  }

  // Decaf (avoid false positives on "non-decaf" / "not decaf")
  if (!/\b(?:non[-\s]?decaf|not\s+decaf|no\s+decaf)\b/i.test(text)) {
    if (/\b(?:swiss\s+water|swp)\b/i.test(text)) {
      found.decaf = true;
      found.decafProcess = 'swiss_water';
    } else if (/\b(?:mountain\s+water|mwp)\b/i.test(text)) {
      found.decaf = true;
      found.decafProcess = 'mountain_water';
    } else if (
      /\b(?:ea\s+sugarcane|sugarcane\s+ea|sugarcane\s+decaf|ea\s+decaf|ethyl\s+acetate)\b/i.test(
        text,
      )
    ) {
      found.decaf = true;
      found.decafProcess = 'ea_sugarcane';
    } else if (/\b(?:co[2₂]\s+decaf|supercritical\s+co[2₂])\b/i.test(text)) {
      found.decaf = true;
      found.decafProcess = 'co2';
    } else if (/\bdecaf(?:feinated)?\b/i.test(text)) {
      found.decaf = true;
      found.decafProcess = 'unknown';
    }
  }

  // Species
  if (/\b100%\s*arabica\b|\barabica\b/i.test(text)) {
    found.species = /\brobusta\b/i.test(text) ? 'blend' : 'arabica';
  } else if (/\brobusta\b|\bcanephora\b/i.test(text)) {
    found.species = 'robusta';
  }

  // Tasting notes phrase: "Notes of jasmine, white peach, and bergamot."
  const notesMatch = text.match(
    /(?:tasting\s+notes|flavor\s+notes|flavour\s+notes|cup\s+profile|notes\s+of|flavors?\s+of)\s*[:-]?\s*([^\n.]+)/i,
  );
  if (notesMatch) {
    const notes = parseNotesArray(notesMatch[1]!);
    if (notes.length > 0) {
      found.bagNotes = notes;
      found.bagNotesRaw = notes.join(', ');
    }
  } else {
    // Casual unlabelled bag paste fallback (e.g. "Counter Culture Hologram washed Ethiopia chocolate berry")
    const casualFlavorTokens = [
      'Dark Chocolate',
      'Milk Chocolate',
      'White Peach',
      'Blood Orange',
      'Brown Sugar',
      'Black Tea',
      'Blueberry',
      'Strawberry',
      'Raspberry',
      'Blackberry',
      'Blackcurrant',
      'Chocolate',
      'Cocoa',
      'Berry',
      'Cherry',
      'Peach',
      'Apricot',
      'Mango',
      'Jasmine',
      'Bergamot',
      'Caramel',
      'Toffee',
      'Honey',
      'Vanilla',
      'Citrus',
      'Lemon',
      'Orange',
      'Floral',
      'Hazelnut',
      'Almond',
      'Cardamom',
      'Cinnamon',
      'Maple',
      'Plum',
      'Apple',
      'Grape',
    ];
    const matchedNotes: string[] = [];
    for (const kw of casualFlavorTokens) {
      const re = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (re.test(text)) {
        if (
          (kw === 'Chocolate' && matchedNotes.some((m) => m.includes('Chocolate'))) ||
          (kw === 'Berry' && matchedNotes.some((m) => m.toLowerCase().includes('berry'))) ||
          (kw === 'Peach' && matchedNotes.includes('White Peach')) ||
          (kw === 'Orange' && matchedNotes.includes('Blood Orange'))
        ) {
          continue;
        }
        matchedNotes.push(kw);
      }
    }
    if (matchedNotes.length > 0) {
      found.bagNotes = matchedNotes;
      found.bagNotesRaw = matchedNotes.join(', ');
    }
  }

  // Weight & Price — scan LINE BY LINE so weight on one line and price on another can NEVER cross-contaminate!
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const isPriceLabeledLine = /^(?:[-*•\s]*\*{0,2})(?:retail\s+|bag\s+|unit\s+)?(?:price|cost|msrp)\b/i.test(
      line,
    );
    const isWeightLabeledLine = /^(?:[-*•\s]*\*{0,2})(?:bag\s+|net\s+|package\s+)?(?:weight|bag\s+size)\b/i.test(
      line,
    );

    if (found.bagWeightG === undefined && !isPriceLabeledLine) {
      const weightG = parseBagWeightGrams(line);
      if (weightG !== undefined) found.bagWeightG = weightG;
    }

    if (found.price === undefined && (!isWeightLabeledLine || /[$€£¥]|\b(?:price|cost)\b/i.test(line))) {
      const priceInfo = parsePriceText(line);
      if (priceInfo.price !== undefined) {
        found.price = priceInfo.price;
        found.currency = priceInfo.currency;
      }
    }
  }

  // Roast date if explicitly prefaced
  const roastDateMatch = text.match(
    /(?:roasted(?:\s+on)?|roast\s+date)\s*[:-]?\s*([A-Za-z0-9,/\s-]{6,22})/i,
  );
  if (roastDateMatch) {
    const iso = parseRoastDateIso(roastDateMatch[1]!);
    if (iso) found.roastDate = iso;
  }

  // Frozen bean clues
  if (/\b(?:cryo[-\s]?frozen|stored\s+frozen|kept\s+frozen|frozen\s+(?:beans?|coffee|on))\b/i.test(text)) {
    found.isFrozen = true;
    const frozenDateMatch = text.match(/frozen\s+(?:on\s+)?([A-Za-z0-9,/\s-]{6,22})/i);
    if (frozenDateMatch) {
      const fIso = parseRoastDateIso(frozenDateMatch[1]!);
      if (fIso) found.frozenDate = fIso;
    }
  }

  // Headline heuristic for "Roaster — Coffee Name", "Roaster — Lot — Process",
  // OR "Colombia Pink Bourbon — Thermal Shock" (Origin/Varietal — Process without roaster!)
  const descriptorOnlyRe =
    /^(?:(?:fully\s+)?washed|natural(?:\s+process)?|(?:white|yellow|red|black)?\s*honey(?:\s+process)?|anaerobic(?:\s+(?:washed|natural|honey))?|thermal\s+shock(?:\s+(?:washed|natural|co[-\s]?ferment))?|carbonic(?:\s+maceration)?|co[-\s]?ferment(?:ed)?|wet[-\s]?hulled|giling\s+basah|(?:nordic\s+)?light(?:\s+roast)?|medium(?:[-\s]?(?:light|dark))?(?:\s+roast)?|dark(?:\s+roast)?|filter\s+roast|espresso\s+roast|omni(?:\s+roast)?|decaf(?:feinated)?)$/i;
  const startsWithOriginRe = new RegExp(
    `^(?:${KNOWN_ORIGINS.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
    'i',
  );

  const firstLine = text
    .split(/\r?\n/)
    .map((l) => stripInlineCitations(stripMarkdownFormatting(l)))
    .find((l) => l.length > 3);
  if (firstLine) {
    const headSegment = firstLine.split(/[.!?](?:\s|$)/)[0] ?? firstLine;
    const dashParts = headSegment
      .split(/\s*(?:—|\||–| - )\s*/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 2);

    if (dashParts.length >= 2 && !firstLine.includes(':')) {
      const p0 = dashParts[0]!;
      const p1 = dashParts[1]!;
      if (
        dashParts.length >= 3 &&
        descriptorOnlyRe.test(dashParts[dashParts.length - 1]!) &&
        !startsWithOriginRe.test(p0)
      ) {
        // e.g. "Sey Coffee — Colombia Pink Bourbon — Thermal Shock"
        if (p0.split(/\s+/).length <= 6) found.roaster = p0;
        found.name = dashParts.slice(1, -1).join(' — ');
      } else if (descriptorOnlyRe.test(p1) || startsWithOriginRe.test(p0)) {
        // e.g. "Colombia Pink Bourbon — Thermal Shock" (p0 is Coffee Title, NOT Roaster!)
        if (p0.split(/\s+/).length <= 10) {
          found.name = p0;
        }
      } else if (p0.split(/\s+/).length <= 6 && p1.split(/\s+/).length <= 10) {
        found.roaster = p0;
        found.name = dashParts.slice(1).join(' — ');
      }
    } else if (!firstLine.includes(':') && !firstLine.includes('|')) {
      // Casual single-line unlabelled input: take leading title words before the first process/roast/origin keyword
      const boundaryRe =
        /\b(?:washed|natural|honey|anaerobic|carbonic|co[-\s]?ferment|thermal\s+shock|wet[-\s]?hulled|light\s+roast|medium\s+roast|dark\s+roast|ethiopia|colombia|kenya|guatemala|costa\s+rica|panama|brazil|el\s+salvador|peru|rwanda|decaf)\b/i;
      const bMatch = headSegment.match(boundaryRe);
      if (bMatch && bMatch.index !== undefined && bMatch.index >= 3) {
        const prefix = headSegment.slice(0, bMatch.index).trim().replace(/[,;-]+$/, '').trim();
        if (prefix.length >= 3 && prefix.length <= 70) {
          found.name = prefix;
        }
      }
    }
  }

  return found;
}

// ---------------------------------------------------------------------------
// 5. Main Resilient Parser Entry Point
// ---------------------------------------------------------------------------

function extractJsonBlock(text: string): Record<string, unknown> | null {
  // Try fenced ```json ... ``` first
  const fence = text.match(/```(?:json)?\s*\r?\n?([\s\S]*?)```/i);
  const candidates: string[] = [];
  if (fence && fence[1]) candidates.push(fence[1].trim());
  const trimmed = text.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    candidates.push(trimmed);
  } else {
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
    }
  }

  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Fall through to KV / raw text parsing
    }
  }
  return null;
}

function applyStructuredPairs(
  pairs: Array<[CanonicalAiField, string, string?]>,
  bag: Partial<CoffeeBag>,
  unknownFlags: CoffeeUnknownFlags,
  unknownFields: Set<string>,
  parsedFields: Set<string>,
): void {
  for (const [field, rawVal, unitHint] of pairs) {
    const val = stripInlineCitations(stripMarkdownFormatting(rawVal));
    if (isUnknownToken(val)) {
      unknownFields.add(field);
      if (field === 'roastLevel') {
        bag.roastLevel = 'unknown';
        unknownFlags.roastLevel = true;
      } else if (field === 'process') {
        bag.process = 'unknown';
        unknownFlags.process = true;
      } else if (field === 'elevation') {
        bag.elevationClass = 'unknown';
        unknownFlags.elevation = true;
      } else if (field === 'roastDate') {
        unknownFlags.roastDate = true;
      } else if (field === 'origin') {
        unknownFlags.origin = true;
      } else if (field === 'varietal') {
        unknownFlags.varietal = true;
      } else if (field === 'decaf') {
        unknownFlags.decaf = true;
      }
      continue;
    }

    switch (field) {
      case 'roaster':
        bag.roaster = stripMarkdownLinks(val);
        parsedFields.add('roaster');
        break;
      case 'name':
        bag.name = stripMarkdownLinks(val);
        parsedFields.add('name');
        break;
      case 'origin':
        bag.origin = val === 'Columbia' ? 'Colombia' : val;
        parsedFields.add('origin');
        break;
      case 'region':
        bag.region = val;
        parsedFields.add('region');
        break;
      case 'process': {
        const proc = normalizeProcessMethod(val);
        bag.process = proc;
        if (proc !== 'unknown') {
          parsedFields.add('process');
        } else {
          unknownFields.add('process');
          unknownFlags.process = true;
        }
        break;
      }
      case 'roastLevel': {
        const roast = normalizeRoastLevel(val);
        bag.roastLevel = roast;
        if (roast !== 'unknown') {
          parsedFields.add('roastLevel');
        } else {
          unknownFields.add('roastLevel');
          unknownFlags.roastLevel = true;
        }
        break;
      }
      case 'varietal':
        bag.varietal = val;
        parsedFields.add('varietal');
        break;
      case 'species': {
        const sp = normalizeSpecies(val);
        bag.species = sp;
        if (sp !== 'unknown') parsedFields.add('species');
        break;
      }
      case 'singleOrigin': {
        const lower = val.toLowerCase();
        if (/^(?:yes|true|single)\b/.test(lower)) {
          bag.blend = false;
          parsedFields.add('blend');
        } else if (/^(?:no|false|blend)\b/.test(lower)) {
          bag.blend = true;
          parsedFields.add('blend');
        }
        break;
      }
      case 'blend': {
        const lower = val.toLowerCase();
        if (
          /^(?:no|false|none|single)\b/.test(lower) ||
          lower.includes('single') ||
          lower.includes('not a blend')
        ) {
          bag.blend = false;
          parsedFields.add('blend');
        } else if (
          /^(?:yes|true|blend|multi)\b/.test(lower) ||
          lower.includes('blend')
        ) {
          bag.blend = true;
          parsedFields.add('blend');
        }
        break;
      }
      case 'decaf': {
        const d = parseDecafField(val);
        if (!d.isUnknown && d.decaf !== undefined) {
          bag.decaf = d.decaf;
          if (d.decafProcess && !bag.decafProcess) {
            bag.decafProcess = d.decafProcess;
          }
          parsedFields.add('decaf');
        } else {
          unknownFields.add('decaf');
          unknownFlags.decaf = true;
        }
        break;
      }
      case 'decafProcess': {
        const dp = normalizeDecafProcess(val);
        bag.decafProcess = dp;
        if (dp !== 'none' && dp !== 'unknown') {
          bag.decaf = true;
          parsedFields.add('decafProcess');
        }
        break;
      }
      case 'elevation': {
        const withUnit =
          unitHint && /^\d(?:[\d.,]*\d)?(?:\s*[-–—]\s*\d(?:[\d.,]*\d)?)?$/.test(val)
            ? `${val} ${unitHint}`
            : val;
        const el = parseElevationText(withUnit);
        if (!el.isUnknown) {
          if (el.elevationM !== undefined) bag.elevationM = el.elevationM;
          bag.elevationClass = el.elevationClass;
          parsedFields.add('elevation');
        } else {
          bag.elevationClass = 'unknown';
          unknownFields.add('elevation');
          unknownFlags.elevation = true;
        }
        break;
      }
      case 'roastDate': {
        const iso = parseRoastDateIso(val);
        if (iso) {
          bag.roastDate = iso;
          parsedFields.add('roastDate');
        } else {
          unknownFields.add('roastDate');
          unknownFlags.roastDate = true;
        }
        break;
      }
      case 'bagNotes': {
        const notes = parseNotesArray(val);
        if (notes.length > 0) {
          bag.bagNotes = notes;
          bag.bagNotesRaw = notes.join(', ');
          parsedFields.add('bagNotes');
        }
        break;
      }
      case 'bagWeight': {
        // When key already declares a unit like `Bag Weight (g): 284 (10 oz)`, honor leading number + unitHint first!
        const leadNum = val.match(
          /^(?:~|approx\.?|about)?[ \t]*(\d(?:[\d.,]*\d)?)(?![ \t]*(?:g|grams?|oz|ounces?|lb|lbs|kg)\b)/i,
        );
        let g: number | undefined;
        if (leadNum && unitHint) {
          g = parseBagWeightGrams(`${leadNum[1]} ${unitHint}`);
        }
        if (g === undefined) {
          const withUnit =
            unitHint && /^\d(?:[\d.,]*\d)?$/.test(val)
              ? `${val} ${unitHint}`
              : /^\d(?:[\d.,]*\d)?$/.test(val)
                ? `${val} g`
                : val;
          g = parseBagWeightGrams(withUnit);
        }
        if (g === undefined && leadNum) {
          g = parseBagWeightGrams(`${leadNum[1]} g`);
        }
        if (g !== undefined) {
          bag.bagWeightG = g;
          parsedFields.add('bagWeightG');
        }
        // Also capture inline combined price when formatted as "12 oz / $22.50" in a single Size/Weight cell
        if (bag.price === undefined && /[$€£¥]|\b(?:USD|EUR|GBP|CAD|AUD)\b/i.test(val)) {
          const inlinePrice = parsePriceText(val);
          if (inlinePrice.price !== undefined) {
            bag.price = inlinePrice.price;
            bag.currency = inlinePrice.currency ?? '$';
            parsedFields.add('price');
          }
        }
        break;
      }
      case 'price': {
        let p = parsePriceText(val);
        if (p.price === undefined) {
          const leadPrice = val.match(
            /^(?:~|approx\.?|about|around)?[ \t]*([$€£¥])?[ \t]*(\d(?:[\d.,]*\d)?)(?![ \t]*(?:g|grams?|oz|ounces?|lb|lbs|kg|m|masl|ft)\b)/i,
          );
          if (leadPrice) {
            const num = parseLocalizedNumber(leadPrice[2]!);
            if (Number.isFinite(num) && num > 0 && num <= 2000) {
              p = {
                price: num,
                currency:
                  leadPrice[1] ??
                  (/\b(EUR|GBP|JPY|USD|CAD|AUD)\b/i.test(val)
                    ? currencyCodeToSymbol(val)
                    : currencyCodeToSymbol(unitHint)),
              };
            }
          }
        }
        if (p.price !== undefined) {
          bag.price = p.price;
          bag.currency = p.currency ?? currencyCodeToSymbol(unitHint);
          parsedFields.add('price');
        }
        break;
      }
      case 'roasterUrl': {
        const urlMatch = val.match(/https?:\/\/[^\s)>"']+/i);
        if (urlMatch) {
          bag.roasterUrl = urlMatch[0]!;
          parsedFields.add('roasterUrl');
        }
        break;
      }
      case 'isFrozen': {
        const lower = val.toLowerCase();
        if (lower.includes('yes') || lower.includes('true') || lower.includes('frozen')) {
          bag.isFrozen = true;
          parsedFields.add('isFrozen');
        } else if (lower === 'no' || lower === 'false') {
          bag.isFrozen = false;
        }
        break;
      }
      case 'frozenDate': {
        const iso = parseRoastDateIso(val);
        if (iso) {
          bag.isFrozen = true;
          bag.frozenDate = iso;
          parsedFields.add('frozenDate');
        }
        break;
      }
    }
  }
}

/**
 * Parse either a structured AI reply (key-value or JSON, with/without markdown)
 * OR messy raw pasted roaster/bag text into a clean `Partial<CoffeeBag>` with
 * explicit confidence, unknown flags, and zero `NaN` values.
 */
export function parseCoffeeAiResponse(input: string): AiCoffeeParseResult {
  const warnings: string[] = [];
  if (!input || !input.trim()) {
    return {
      bag: {},
      confidence: 'low',
      sourceType: 'raw_bag_text',
      parsedFields: [],
      missingRecommendedFields: ['roaster', 'name', 'roastLevel', 'process', 'origin'],
      unknownFields: [],
      warnings: ['Empty input pasted.'],
    };
  }

  const bag: Partial<CoffeeBag> = {};
  const unknownFlags: CoffeeUnknownFlags = {};
  const unknownFields = new Set<string>();
  const parsedFields = new Set<string>();

  let sourceType: AiCoffeeParseResult['sourceType'] = 'raw_bag_text';

  // Strategy A: Embedded or pure JSON block
  const jsonObj = extractJsonBlock(input);
  if (jsonObj) {
    const pairs: Array<[CanonicalAiField, string, string?]> = [];
    for (const [k, v] of Object.entries(jsonObj)) {
      const mapped = parseKeyAndUnitHint(k);
      if (!mapped || v === null || v === undefined) continue;
      if (Array.isArray(v)) {
        pairs.push([mapped.field, v.map((x) => String(x)).join(', '), mapped.unitHint]);
      } else {
        pairs.push([mapped.field, String(v), mapped.unitHint]);
      }
    }
    if (pairs.length > 0) {
      sourceType = 'json_block';
      applyStructuredPairs(pairs, bag, unknownFlags, unknownFields, parsedFields);
    }
  }

  // Strategy B: Key: Value lines, Markdown tables (| Key | Value |), OR single-line pipe summaries
  if (sourceType !== 'json_block') {
    const stripped = input
      .replace(/```[a-zA-Z0-9_-]*\r?\n?/g, '')
      .replace(/```/g, '');
    const lines = stripped.split(/\r?\n/);
    const pairs: Array<[CanonicalAiField, string, string?]> = [];
    let pipeLeadName: string | undefined;

    // Helper: extract single OR multi-KV colon pairs from a line/pipe-cell, resilient to
    // conversational intro text before the first key (e.g. "Here's your coffee breakdown! Roaster: Dak...")
    const extractColonKvPairs = (
      segment: string,
    ): Array<[CanonicalAiField, string, string?]> => {
      const cleaned = stripMarkdownFormatting(segment);
      if (!cleaned) return [];

      // 1) Combined paired slash header: e.g. "Bag Weight (g) / Price ($): 284 / 24"
      const pairedSlash = cleaned.match(
        /^([^:]{2,35}?)\s*\/\s*([^:]{2,35}?)\s*:\s*([^/]+?)\s*\/\s*(.+)$/,
      );
      if (pairedSlash) {
        const leftMapped = parseKeyAndUnitHint(pairedSlash[1]!.trim());
        const rightMapped = parseKeyAndUnitHint(pairedSlash[2]!.trim());
        if (leftMapped && rightMapped && leftMapped.field !== rightMapped.field) {
          return [
            [leftMapped.field, pairedSlash[3]!.trim(), leftMapped.unitHint],
            [rightMapped.field, pairedSlash[4]!.trim(), rightMapped.unitHint],
          ];
        }
      }

      // 2) Scan all colons (skipping http:// / https://) and match canonical keys
      const linePairs: Array<{
        keyStart: number;
        valStart: number;
        mapped: MappedKeyInfo;
      }> = [];
      let searchFrom = 0;
      for (let i = 0; i < cleaned.length; i++) {
        if (cleaned[i] !== ':') continue;
        if (cleaned.slice(i, i + 3) === '://') continue;

        const windowStart = Math.max(searchFrom, i - 42);
        const prefix = cleaned.slice(windowStart, i);
        let bestMatch: { keyStart: number; mapped: MappedKeyInfo } | null = null;

        // Candidate key starts: start of window, after delimiters (, ; | • · /),
        // after intro sentence punctuation (! . ? — – :), or after whitespace
        const candidateOffsets = new Set<number>([0]);
        for (let j = 0; j < prefix.length; j++) {
          const ch = prefix[j]!;
          if (
            ch === ',' ||
            ch === ';' ||
            ch === '|' ||
            ch === '•' ||
            ch === '·' ||
            ch === '/' ||
            ch === '!' ||
            ch === '?' ||
            ch === '.' ||
            ch === '—' ||
            ch === '–' ||
            ch === ':' ||
            ch === ' ' ||
            ch === '\t'
          ) {
            let next = j + 1;
            while (next < prefix.length && (prefix[next] === ' ' || prefix[next] === '\t')) next++;
            candidateOffsets.add(next);
          }
        }

        const sortedOffsets = Array.from(candidateOffsets).sort((a, b) => a - b);
        for (const off of sortedOffsets) {
          const keyStart = windowStart + off;
          const rawCandidate = cleaned.slice(keyStart, i).trim();
          if (rawCandidate.length < 2 || rawCandidate.length > 40) continue;
          if (!/^[A-Za-z0-9 /&()$€£¥%-]+$/.test(rawCandidate)) continue;
          const mapped = parseKeyAndUnitHint(rawCandidate);
          if (!mapped) continue;

          if (linePairs.length > 0) {
            const between = cleaned.slice(
              linePairs[linePairs.length - 1]!.valStart,
              keyStart,
            );
            const hasExplicitSep = /[,;|•·/!?.—–][ \t]*$/.test(between);
            const prevEndsNumericOrUnit = /(?:\d|\)|g|oz|lb|kg|m|ft)[ \t]+$/i.test(between);
            if (!hasExplicitSep && !prevEndsNumericOrUnit && !mapped.unitHint) {
              continue;
            }
          } else if (keyStart > 0) {
            // Allow conversational intro text before the first key if separated by sentence/intro
            // punctuation (! . ? — – : ;) or clear conversational lead-in
            const leadIn = cleaned.slice(0, keyStart).trim();
            const hasIntroPunct = /[!?.—–:;]$/.test(leadIn);
            if (leadIn.length > 0 && !hasIntroPunct) continue;
          }

          bestMatch = { keyStart, mapped };
          break; // sorted shortest offset -> longest key wins!
        }

        if (bestMatch) {
          linePairs.push({
            keyStart: bestMatch.keyStart,
            valStart: i + 1,
            mapped: bestMatch.mapped,
          });
          searchFrom = i + 1;
        }
      }

      if (linePairs.length > 0) {
        return linePairs.map((cur, pi) => {
          const endIdx =
            pi + 1 < linePairs.length ? linePairs[pi + 1]!.keyStart : cleaned.length;
          const rawVal = cleaned
            .slice(cur.valStart, endIdx)
            .trim()
            .replace(/[ \t]*[,;|•·/]+[ \t]*$/, '')
            .trim();
          return [cur.mapped.field, rawVal, cur.mapped.unitHint];
        });
      }

      // 3) Tab-separated or spaced-dash KV lines (e.g. "Bag Weight (g)\t284" or "Price ($) - 24")
      const tabOrDash =
        cleaned.match(/^([^\t]{2,40})\t+(.+)$/) ??
        cleaned.match(/^([A-Za-z0-9 /&()$€£¥%-]{2,40})[ \t]+[-–—][ \t]+(.+)$/);
      if (tabOrDash) {
        const mapped = parseKeyAndUnitHint(tabOrDash[1]!.trim());
        if (mapped) {
          return [[mapped.field, tabOrDash[2]!.trim(), mapped.unitHint]];
        }
      }

      return [];
    };

    for (const line of lines) {
      const trimmedLine = line.trim();
      if (!trimmedLine) continue;

      if (trimmedLine.includes('|')) {
        const unquoted = trimmedLine.replace(/^\s*>\s*/, '');
        const isMarkdownTable = unquoted.startsWith('|');
        const cells = unquoted
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => stripMarkdownFormatting(c))
          .filter(Boolean);

        // Skip Markdown table divider rows like `| --- | :---: |` or `--- | ---`
        if (cells.length >= 1 && cells.every((c) => /^[-:\s]+$/.test(c))) {
          continue;
        }

        const tryTableRow = (keyCell: string, valCell: string): boolean => {
          const pairedCellKey = keyCell.match(/^([^/]{2,30}?)\s*\/\s*([^/]{2,30})$/);
          const pairedCellVal = valCell.match(/^([^/]+?)\s*\/\s*(.+)$/);
          if (pairedCellKey && pairedCellVal) {
            const leftM = parseKeyAndUnitHint(pairedCellKey[1]!.trim());
            const rightM = parseKeyAndUnitHint(pairedCellKey[2]!.trim());
            if (leftM && rightM && leftM.field !== rightM.field) {
              pairs.push([leftM.field, pairedCellVal[1]!.trim(), leftM.unitHint]);
              pairs.push([rightM.field, pairedCellVal[2]!.trim(), rightM.unitHint]);
              return true;
            }
          }
          const mapped = parseKeyAndUnitHint(keyCell);
          if (mapped) {
            pairs.push([mapped.field, valCell.trim(), mapped.unitHint]);
            return true;
          }
          return false;
        };

        if (isMarkdownTable && cells.length >= 2) {
          if (tryTableRow(cells[0]!, cells[1]!)) {
            continue;
          }
        } else if (!isMarkdownTable && cells.length >= 2) {
          // Support borderless 2-column GFM tables (`**Roaster** | Sey Coffee`) when cells have no colons
          if (
            (cells.length === 2 || cells.length === 3) &&
            !cells[0]!.includes(':') &&
            !/^[A-Za-z ]+:/.test(cells[1]!) &&
            tryTableRow(cells[0]!, cells[1]!)
          ) {
            continue;
          }
          // Single-line pipe summary — handles both "Finca El Paraiso | Roaster: Dak..."
          // AND conversational intro text: "Here's your coffee breakdown! Roaster: Dak | Coffee: Milky Cake..."
          for (let ci = 0; ci < cells.length; ci++) {
            const seg = cells[ci]!;
            const segPairs = extractColonKvPairs(seg);
            if (segPairs.length > 0) {
              pairs.push(...segPairs);
              continue;
            }
            if (
              ci === 0 &&
              !pipeLeadName &&
              seg.length >= 2 &&
              seg.length <= 75 &&
              !/[!?:]/.test(seg)
            ) {
              pipeLeadName = seg;
            }
          }
          continue;
        }
      }

      const lineExtracted = extractColonKvPairs(trimmedLine);
      if (lineExtracted.length > 0) {
        pairs.push(...lineExtracted);
      }
    }

    if (pairs.length >= 1) {
      sourceType = pairs.length >= 2 ? 'structured_ai' : 'mixed';
      applyStructuredPairs(pairs, bag, unknownFlags, unknownFields, parsedFields);
      if (pipeLeadName && !bag.name) {
        bag.name = pipeLeadName;
        parsedFields.add('name');
      }
    }
  }

  // Strategy C: Raw bag/roaster text extraction (primary if unstructured, or gentle gap-filler for partial paste)
  const rawExtracted = extractRawBagHeuristics(input);
  let rawUsed = false;

  const fillIfMissing = <K extends keyof CoffeeBag>(
    key: K,
    fieldName: string,
    val: CoffeeBag[K] | undefined,
  ) => {
    if (val === undefined) return;
    if (unknownFields.has(fieldName)) return; // Respect explicit "Unknown" from AI!
    const current = bag[key];
    const isEmpty =
      current === undefined ||
      current === '' ||
      current === 'unknown' ||
      (Array.isArray(current) && current.length === 0);
    if (isEmpty) {
      bag[key] = val;
      parsedFields.add(fieldName);
      rawUsed = true;
    }
  };

  if (sourceType === 'raw_bag_text') {
    fillIfMissing('roaster', 'roaster', rawExtracted.roaster);
    fillIfMissing('name', 'name', rawExtracted.name);
  }
  fillIfMissing('origin', 'origin', rawExtracted.origin);
  fillIfMissing('region', 'region', rawExtracted.region);
  fillIfMissing('process', 'process', rawExtracted.process);
  fillIfMissing('roastLevel', 'roastLevel', rawExtracted.roastLevel);
  fillIfMissing('varietal', 'varietal', rawExtracted.varietal);
  fillIfMissing('species', 'species', rawExtracted.species);
  if (bag.blend === undefined && rawExtracted.blend !== undefined) {
    bag.blend = rawExtracted.blend;
    parsedFields.add('blend');
    rawUsed = true;
  }
  if (
    !unknownFields.has('elevation') &&
    bag.elevationM === undefined &&
    (rawExtracted.elevationM !== undefined ||
      (rawExtracted.elevationClass &&
        rawExtracted.elevationClass !== 'unknown' &&
        (!bag.elevationClass || bag.elevationClass === 'unknown')))
  ) {
    if (rawExtracted.elevationM !== undefined) {
      bag.elevationM = rawExtracted.elevationM;
    }
    bag.elevationClass =
      rawExtracted.elevationClass ??
      (rawExtracted.elevationM !== undefined
        ? classifyElevationMeters(rawExtracted.elevationM)
        : 'unknown');
    parsedFields.add('elevation');
    rawUsed = true;
  }
  if (bag.decaf === undefined && rawExtracted.decaf !== undefined && !unknownFields.has('decaf')) {
    bag.decaf = rawExtracted.decaf;
    if (rawExtracted.decafProcess) bag.decafProcess = rawExtracted.decafProcess;
    parsedFields.add('decaf');
    rawUsed = true;
  }
  if ((!bag.bagNotes || bag.bagNotes.length === 0) && rawExtracted.bagNotes?.length) {
    bag.bagNotes = rawExtracted.bagNotes;
    bag.bagNotesRaw = rawExtracted.bagNotesRaw;
    parsedFields.add('bagNotes');
    rawUsed = true;
  }
  fillIfMissing('bagWeightG', 'bagWeightG', rawExtracted.bagWeightG);
  if (
    bag.price === undefined &&
    rawExtracted.price !== undefined &&
    !unknownFields.has('price')
  ) {
    bag.price = rawExtracted.price;
    bag.currency = rawExtracted.currency;
    parsedFields.add('price');
    rawUsed = true;
  }
  fillIfMissing('roastDate', 'roastDate', rawExtracted.roastDate);
  if (bag.isFrozen === undefined && rawExtracted.isFrozen !== undefined) {
    bag.isFrozen = rawExtracted.isFrozen;
    if (rawExtracted.frozenDate) bag.frozenDate = rawExtracted.frozenDate;
    parsedFields.add('isFrozen');
    rawUsed = true;
  }

  if (sourceType === 'structured_ai' && rawUsed) {
    sourceType = 'mixed';
  }

  // Auto-split combined "Origin: Colombia, Huila" -> origin: "Colombia", region: "Huila"
  // (even when raw text heuristics already extracted region!) and auto-infer country when only Region is given!
  if (bag.origin) {
    const split = splitCombinedOriginAndRegion(bag.origin);
    if (split) {
      bag.origin = split.country;
      parsedFields.add('origin');
      if (!bag.region && !unknownFields.has('region')) {
        bag.region = split.region;
        parsedFields.add('region');
      }
    } else if (!bag.region && !unknownFields.has('region')) {
      // Check if a region name alone (e.g. "Origin: Yirgacheffe") was placed in Origin
      const inferredCountry = inferCountryFromRegion(bag.origin);
      if (
        inferredCountry &&
        bag.origin.trim().toLowerCase() !== inferredCountry.toLowerCase()
      ) {
        bag.region = bag.origin.trim();
        bag.origin = inferredCountry;
        parsedFields.add('origin');
        parsedFields.add('region');
      }
    }
  } else if (bag.region && (!bag.origin || !bag.origin.trim()) && !unknownFields.has('origin')) {
    const inferredCountry = inferCountryFromRegion(bag.region);
    if (inferredCountry) {
      bag.origin = inferredCountry;
      parsedFields.add('origin');
    }
  }

  // Defaults for booleans when not explicitly unknown
  if (bag.decaf === undefined) bag.decaf = false;
  if (bag.blend === undefined) bag.blend = false;
  if (bag.species === undefined) bag.species = 'arabica';
  if (Object.keys(unknownFlags).length > 0) {
    bag.unknownFlags = unknownFlags;
  }

  const recommended = ['roaster', 'name', 'roastLevel', 'process', 'origin'];
  const missingRecommendedFields = recommended.filter(
    (f) => !parsedFields.has(f),
  );

  if (missingRecommendedFields.includes('roastLevel')) {
    warnings.push(
      'Roast level not detected; recipe uses a balanced medium baseline until selected.',
    );
  }
  if (missingRecommendedFields.includes('process')) {
    warnings.push(
      'Processing method not detected; solubility defaults to a washed baseline.',
    );
  }

  let confidence: AiCoffeeParseResult['confidence'] = 'low';
  if (
    parsedFields.size >= 5 &&
    parsedFields.has('roastLevel') &&
    (parsedFields.has('roaster') || parsedFields.has('name'))
  ) {
    confidence = 'high';
  } else if (parsedFields.size >= 3) {
    confidence = 'medium';
  }

  return {
    bag,
    confidence,
    sourceType,
    parsedFields: Array.from(parsedFields),
    missingRecommendedFields,
    unknownFields: Array.from(unknownFields),
    warnings,
  };
}

/** Alias matching Sprint 8 contract terminology (`parseAiCoffeeReply` === `parseCoffeeAiResponse`). */
export const parseAiCoffeeReply = parseCoffeeAiResponse;

// ---------------------------------------------------------------------------
// 6. Strict Physical & Financial Coffee Bag Validator (BT-034)
// ---------------------------------------------------------------------------

export interface CoffeeBagValidationIssue {
  field:
    | 'name'
    | 'elevationM'
    | 'bagWeightG'
    | 'remainingG'
    | 'price'
    | 'roastDate';
  code:
    | 'name_required'
    | 'elevation_out_of_range'
    | 'weight_out_of_range'
    | 'remaining_out_of_range'
    | 'price_out_of_range'
    | 'roast_date_future'
    | 'roast_date_invalid';
  message: string;
}

export interface CoffeeBagValidationResult {
  valid: boolean;
  issues: CoffeeBagValidationIssue[];
  fieldErrors: Partial<Record<CoffeeBagValidationIssue['field'], string>>;
}

/**
 * Strictly validate CoffeeBag entries against botanical, physical, and financial bounds:
 *   - Non-blank `name`
 *   - `elevationM` in `[0, 3200]` meters (coffee does not grow above ~3,000m!)
 *   - `bagWeightG` in `(0, 10000]` grams
 *   - `remainingG` in `[0, 10000]` grams (and `<= bagWeightG` when both are set)
 *   - `price` in `[0, 2000]`
 *   - `roastDate` valid ISO date and `<= today + 1 day` (no future roast dates like 2099!)
 */
export function validateCoffeeBag(
  bag: Partial<CoffeeBag>,
  options: { now?: Date } = {},
): CoffeeBagValidationResult {
  const issues: CoffeeBagValidationIssue[] = [];
  const fieldErrors: Partial<Record<CoffeeBagValidationIssue['field'], string>> =
    {};

  const add = (issue: CoffeeBagValidationIssue) => {
    issues.push(issue);
    if (!fieldErrors[issue.field]) {
      fieldErrors[issue.field] = issue.message;
    }
  };

  if (!bag.name || !bag.name.trim()) {
    add({
      field: 'name',
      code: 'name_required',
      message: 'Coffee name is required.',
    });
  }

  if (bag.elevationM !== undefined) {
    if (
      !Number.isFinite(bag.elevationM) ||
      bag.elevationM < 0 ||
      bag.elevationM > 3200
    ) {
      add({
        field: 'elevationM',
        code: 'elevation_out_of_range',
        message: 'Elevation must be between 0 and 3,200 meters.',
      });
    }
  }

  if (bag.bagWeightG !== undefined) {
    if (
      !Number.isFinite(bag.bagWeightG) ||
      bag.bagWeightG <= 0 ||
      bag.bagWeightG > 10000
    ) {
      add({
        field: 'bagWeightG',
        code: 'weight_out_of_range',
        message: 'Bag weight must be greater than 0g and at most 10,000g.',
      });
    }
  }

  if (bag.remainingG !== undefined) {
    if (
      !Number.isFinite(bag.remainingG) ||
      bag.remainingG < 0 ||
      bag.remainingG > 10000 ||
      (bag.bagWeightG !== undefined &&
        Number.isFinite(bag.bagWeightG) &&
        bag.bagWeightG > 0 &&
        bag.remainingG > bag.bagWeightG + 0.1)
    ) {
      add({
        field: 'remainingG',
        code: 'remaining_out_of_range',
        message: 'Remaining coffee must be 0g or more and cannot exceed bag weight.',
      });
    }
  }

  if (bag.price !== undefined) {
    if (!Number.isFinite(bag.price) || bag.price < 0 || bag.price > 2000) {
      add({
        field: 'price',
        code: 'price_out_of_range',
        message: 'Price must be between 0 and 2,000.',
      });
    }
  }

  if (bag.roastDate !== undefined && bag.roastDate.trim() !== '') {
    const trimmed = bag.roastDate.trim();
    const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) {
      add({
        field: 'roastDate',
        code: 'roast_date_invalid',
        message: 'Roast date must be a valid YYYY-MM-DD date.',
      });
    } else {
      const y = Number(match[1]);
      const m = Number(match[2]);
      const d = Number(match[3]);
      const parsedMs = Date.UTC(y, m - 1, d);
      const check = new Date(parsedMs);
      const validCalendar =
        check.getUTCFullYear() === y &&
        check.getUTCMonth() === m - 1 &&
        check.getUTCDate() === d;
      if (!validCalendar) {
        add({
          field: 'roastDate',
          code: 'roast_date_invalid',
          message: 'Roast date is not a valid calendar date.',
        });
      } else {
        const now = options.now ?? new Date();
        const maxAllowedMs =
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) +
          86_400_000;
        if (parsedMs > maxAllowedMs) {
          add({
            field: 'roastDate',
            code: 'roast_date_future',
            message: 'Roast date cannot be in the future.',
          });
        }
      }
    }
  }

  return {
    valid: issues.length === 0,
    issues,
    fieldErrors,
  };
}

// ---------------------------------------------------------------------------
// 7. <= 5-Second 1-Field Express Bag Parser (`BT-135` — `parseQuickAddCoffeeLine`)
// ---------------------------------------------------------------------------

interface KnownRoasterEntry {
  readonly canonical: string;
  readonly aliases: readonly string[];
  readonly nordicLightFocused?: boolean;
}

const KNOWN_QUICK_ROASTERS: readonly KnownRoasterEntry[] = [
  { canonical: 'Onyx Coffee Lab', aliases: ['onyx coffee lab', 'onyx coffee', 'onyx'] },
  { canonical: 'Counter Culture', aliases: ['counter culture coffee', 'counter culture'] },
  { canonical: 'Sey Coffee', aliases: ['sey coffee', 'sey'], nordicLightFocused: true },
  { canonical: 'DAK Coffee Roasters', aliases: ['dak coffee roasters', 'dak coffee', 'dak'], nordicLightFocused: true },
  { canonical: 'La Cabra', aliases: ['la cabra coffee', 'la cabra'], nordicLightFocused: true },
  { canonical: 'April Coffee', aliases: ['april coffee copenhagen', 'april coffee', 'april'], nordicLightFocused: true },
  { canonical: 'Manhattan Coffee Roasters', aliases: ['manhattan coffee roasters', 'manhattan coffee', 'manhattan'], nordicLightFocused: true },
  { canonical: 'Black & White', aliases: ['black & white coffee roasters', 'black & white coffee', 'black and white coffee', 'black & white', 'black and white', 'b&w coffee'] },
  { canonical: 'Tim Wendelboe', aliases: ['tim wendelboe', 'wendelboe'], nordicLightFocused: true },
  { canonical: 'Coffee Collective', aliases: ['the coffee collective', 'coffee collective'], nordicLightFocused: true },
  { canonical: 'Intelligentsia', aliases: ['intelligentsia coffee', 'intelligentsia'] },
  { canonical: 'Stumptown', aliases: ['stumptown coffee roasters', 'stumptown coffee', 'stumptown'] },
  { canonical: 'Blue Bottle', aliases: ['blue bottle coffee', 'blue bottle'] },
  { canonical: 'Verve Coffee', aliases: ['verve coffee roasters', 'verve coffee', 'verve'] },
  { canonical: 'Glitch Coffee', aliases: ['glitch coffee & roasters', 'glitch coffee', 'glitch'], nordicLightFocused: true },
  { canonical: 'Passenger Coffee', aliases: ['passenger coffee', 'passenger'], nordicLightFocused: true },
  { canonical: 'Vibrant Coffee', aliases: ['vibrant coffee roasters', 'vibrant coffee', 'vibrant'], nordicLightFocused: true },
  { canonical: 'Heart Roasters', aliases: ['heart coffee roasters', 'heart roasters', 'heart coffee'], nordicLightFocused: true },
  { canonical: 'George Howell', aliases: ['george howell coffee', 'george howell'] },
  { canonical: 'Sweet Bloom', aliases: ['sweet bloom coffee roasters', 'sweet bloom'] },
  { canonical: 'Proud Mary', aliases: ['proud mary coffee', 'proud mary'] },
  { canonical: 'Square Mile', aliases: ['square mile coffee roasters', 'square mile'] },
  { canonical: 'Friedhats', aliases: ['friedhats coffee', 'friedhats'], nordicLightFocused: true },
  { canonical: 'Five Elephant', aliases: ['five elephant'], nordicLightFocused: true },
  { canonical: 'The Barn', aliases: ['the barn berlin', 'the barn'], nordicLightFocused: true },
  { canonical: 'Gardelli', aliases: ['gardelli specialty coffees', 'gardelli'], nordicLightFocused: true },
  { canonical: 'Nomad Coffee', aliases: ['nomad coffee', 'nomad'], nordicLightFocused: true },
  { canonical: 'Metric Coffee', aliases: ['metric coffee', 'metric'] },
  { canonical: 'Methodical', aliases: ['methodical coffee', 'methodical'] },
  { canonical: 'Brandywine', aliases: ['brandywine coffee roasters', 'brandywine'] },
  { canonical: 'Ruby Colorful Coffees', aliases: ['ruby coffee roasters', 'ruby colorful coffees', 'ruby coffee'] },
  { canonical: 'Equator Coffees', aliases: ['equator coffees', 'equator coffee', 'equator'] },
  { canonical: 'Fellow Drops', aliases: ['fellow drops', 'fellow'] },
  { canonical: 'Cat & Cloud', aliases: ['cat & cloud', 'cat and cloud'] },
  { canonical: 'Coava Coffee', aliases: ['coava coffee', 'coava'] },
  { canonical: 'Olympia Coffee', aliases: ['olympia coffee', 'olympia'] },
  { canonical: 'Monogram Coffee', aliases: ['monogram coffee', 'monogram'] },
  { canonical: 'Subtext Coffee', aliases: ['subtext coffee', 'subtext'], nordicLightFocused: true },
  { canonical: 'Rogue Wave', aliases: ['rogue wave coffee', 'rogue wave'], nordicLightFocused: true },
  { canonical: 'Hatch Crafted', aliases: ['hatch crafted', 'hatch coffee'] },
  { canonical: "Peet's Coffee", aliases: ["peet's coffee", 'peets coffee', "peet's", 'peets'] },
  { canonical: 'Lavazza', aliases: ['lavazza'] },
  { canonical: 'Illy', aliases: ['illy'] },
  { canonical: "Trader Joe's", aliases: ["trader joe's", 'trader joes'] },
  { canonical: 'Kirkland Signature', aliases: ['kirkland signature', 'costco kirkland', 'kirkland'] },
  { canonical: 'Starbucks', aliases: ['starbucks reserve', 'starbucks'] },
];

const QUICK_ROASTER_PREFIXES: ReadonlyArray<{
  readonly entry: KnownRoasterEntry;
  readonly alias: string;
  readonly regex: RegExp;
}> = (() => {
  const list: Array<{
    entry: KnownRoasterEntry;
    alias: string;
    regex: RegExp;
  }> = [];
  for (const entry of KNOWN_QUICK_ROASTERS) {
    for (const alias of entry.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      list.push({
        entry,
        alias,
        regex: new RegExp(`^${escaped}(?:\\s+|\\s*[-|/·•:–—]+\\s*|$)`, 'i'),
      });
    }
  }
  list.sort((a, b) => b.alias.length - a.alias.length);
  return list;
})();

const QUICK_EXTRA_FLAVOR_NOTES: readonly string[] = [
  'Dark Chocolate',
  'Milk Chocolate',
  'White Peach',
  'Blood Orange',
  'Brown Sugar',
  'Maple Syrup',
  'Black Tea',
  'White Tea',
  'Green Tea',
  'Earl Grey',
  'Red Wine',
  'Passionfruit',
  'Watermelon',
  'Blackcurrant',
  'Blackberry',
  'Strawberry',
  'Raspberry',
  'Blueberry',
  'Grapefruit',
  'Tangerine',
  'Nectarine',
  'Pineapple',
  'Pistachio',
  'Chamomile',
  'Marzipan',
  'Cardamom',
  'Cinnamon',
  'Hazelnut',
  'Hibiscus',
  'Lavender',
  'Molasses',
  'Mandarin',
  'Apricot',
  'Bergamot',
  'Caramel',
  'Chocolate',
  'Jasmine',
  'Praline',
  'Vanilla',
  'Almond',
  'Cherry',
  'Citrus',
  'Lychee',
  'Nougat',
  'Nutmeg',
  'Papaya',
  'Raisin',
  'Toffee',
  'Apple',
  'Berry',
  'Clove',
  'Cocoa',
  'Guava',
  'Lemon',
  'Mango',
  'Maple',
  'Peach',
  'Grape',
  'Lime',
  'Plum',
  'Rose',
  'Yuzu',
  'Fig',
];

function smartTitleCaseIfUniform(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const hasLetters = /[A-Za-z]/.test(trimmed);
  if (!hasLetters) return trimmed;
  const isAllLower = trimmed === trimmed.toLowerCase();
  const isAllUpper = trimmed.length >= 4 && trimmed === trimmed.toUpperCase();
  if (!isAllLower && !isAllUpper) return trimmed;

  const minor = new Set(['of', 'and', 'the', 'de', 'del', 'la', 'el', 'by']);
  return trimmed
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) =>
      i > 0 && minor.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1),
    )
    .join(' ');
}

function detectStandaloneOneLineRoast(text: string): RoastLevel | undefined {
  if (/\b(?:medium[-\s]?dark|med[-\s]?dark|full\s+city\+|vienna)\b/i.test(text)) {
    return 'medium_dark';
  }
  if (/\b(?:medium[-\s]?light|med[-\s]?light|light[-\s]?medium|city\+)\b/i.test(text)) {
    return 'medium_light';
  }
  if (
    /\b(?:nordic|blonde|cinnamon|filter\s+roast)\b/i.test(text) ||
    /(?<![A-Za-z])light(?:\s+roast)?\b(?!\s+(?:note|body))/i.test(text)
  ) {
    return 'light';
  }
  if (
    /\b(?:french|italian)\s+roast\b/i.test(text) ||
    /(?<!chocolate\s+|berry\s+)\bdark(?:\s+roast)?\b(?!\s+(?:chocolate|berry|cherry|cocoa|sugar|rum))/i.test(
      text,
    )
  ) {
    return 'dark';
  }
  if (/\bmedium(?:\s+roast)?\b/i.test(text)) {
    return 'medium';
  }
  return undefined;
}

/**
 * <= 5-second 1-field express coffee bag parser (`BT-135`).
 *
 * Accepts ANY natural 1-line human phrase (`"Onyx Geometry Ethiopia Washed"`,
 * `"Counter Culture Hologram"`, `"Sey Worka Sakaro Light"`, `"Morning Blend"`,
 * `"Decaf Colombia Huila"`, or even empty input) and produces a complete, valid
 * `CoffeeBag` with inferred specialty metadata, honest `unknownFlags`, and warm,
 * safe beginner defaults so zero fields are ever mandatory.
 */
export function parseQuickAddCoffeeLine(
  rawLine: string,
  todayIso?: string,
): CoffeeBag {
  const safeToday =
    todayIso && /^\d{4}-\d{2}-\d{2}$/.test(todayIso.trim())
      ? todayIso.trim()
      : new Date().toISOString().slice(0, 10);

  const normalizedLine = stripInlineCitations(
    stripMarkdownFormatting((rawLine ?? '').replace(/\s+/g, ' ').trim()),
  );

  if (!normalizedLine) {
    const emptyHash = crc32Hex(`morning-coffee|${safeToday}`);
    return {
      id: `bag-qa-${emptyHash}`,
      coffeeId: `cid-qa-${emptyHash}`,
      roaster: '',
      name: 'Morning Coffee',
      origin: '',
      region: '',
      varietal: '',
      species: 'arabica',
      blend: false,
      roastLevel: 'medium',
      process: 'washed',
      decaf: false,
      decafProcess: 'none',
      elevationClass: 'unknown',
      bagNotes: [],
      bagWeightG: 340,
      remainingG: 340,
      currency: '$',
      detailsGuessed: true,
      unknownFlags: {
        roastLevel: true,
        process: true,
        elevation: true,
        roastDate: true,
        origin: true,
      },
      createdAt: safeToday,
      updatedAt: safeToday,
    };
  }

  // Run full multi-strategy parser first (covers KV, JSON, pipes, prices, weights, dates, regions)
  const base = parseCoffeeAiResponse(normalizedLine);
  let workingRemainder = normalizedLine;
  let matchedRoasterEntry: KnownRoasterEntry | undefined;
  let detectedRoaster = (base.bag.roaster ?? '').trim();

  // 1. Check "Coffee Name by Roaster Name" suffix pattern
  if (!detectedRoaster) {
    const byMatch = workingRemainder.match(
      /^(.{2,65}?)\s+by\s+([A-Za-z][A-Za-z0-9 '&.-]{1,34})$/i,
    );
    if (
      byMatch &&
      !/^(?:washed|natural|honey|anaerobic|hand|machine|weight)\b/i.test(
        byMatch[2]!.trim(),
      )
    ) {
      const candRoaster = byMatch[2]!.trim();
      const knownHit = QUICK_ROASTER_PREFIXES.find(({ regex }) =>
        regex.test(candRoaster),
      );
      matchedRoasterEntry = knownHit?.entry;
      detectedRoaster =
        knownHit?.entry.canonical ?? smartTitleCaseIfUniform(candRoaster);
      workingRemainder = byMatch[1]!.trim();
    }
  }

  // 2. Check leading known specialty & everyday roasters ("Onyx Geometry Ethiopia Washed")
  const prefixHit = QUICK_ROASTER_PREFIXES.find(({ regex }) =>
    regex.test(workingRemainder),
  );
  if (prefixHit) {
    matchedRoasterEntry = prefixHit.entry;
    if (!detectedRoaster || detectedRoaster.toLowerCase() === prefixHit.alias) {
      detectedRoaster = prefixHit.entry.canonical;
    }
    const stripped = workingRemainder.replace(prefixHit.regex, '').trim();
    workingRemainder = stripped;
  } else if (detectedRoaster) {
    const knownFromBase = QUICK_ROASTER_PREFIXES.find(({ regex }) =>
      regex.test(detectedRoaster),
    );
    if (knownFromBase) {
      matchedRoasterEntry = knownFromBase.entry;
      detectedRoaster = knownFromBase.entry.canonical;
    }
    const escR = (base.bag.roaster ?? detectedRoaster).replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&',
    );
    workingRemainder = workingRemainder
      .replace(new RegExp(`^${escR}\\s*(?:[-|/·•:–—]+\\s*)?`, 'i'), '')
      .trim();
  }

  // 3. Origin & Nationality Adjective Detection (e.g. "Ethiopian", "Colombian", "Kenyan", or region-only "Huila")
  let origin = (base.bag.origin ?? '').trim();
  let region = (base.bag.region ?? '').trim();
  if (!origin) {
    for (const entry of COFFEE_ORIGIN_CATALOG) {
      if (entry.id === 'multi_origin_blend') continue;
      for (const alias of [entry.country, ...entry.aliases]) {
        if (alias.length < 4) continue;
        const re = new RegExp(
          `\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`,
          'i',
        );
        if (re.test(normalizedLine)) {
          origin = entry.country;
          if (/^sumatra/i.test(alias) && !region) region = 'Sumatra';
          break;
        }
      }
      if (origin) break;
    }
  }
  if (!origin && region) {
    origin = inferCountryFromRegion(region) ?? '';
  }

  // 4. Process, Roast Level, Varietal, Decaf, Blend & Notes Enrichment
  const explicitProcess =
    base.bag.process && base.bag.process !== 'unknown'
      ? base.bag.process
      : undefined;
  const explicitRoast =
    base.bag.roastLevel && base.bag.roastLevel !== 'unknown'
      ? base.bag.roastLevel
      : detectStandaloneOneLineRoast(normalizedLine);
  const varietal = (base.bag.varietal ?? '').trim();
  const decaf = Boolean(base.bag.decaf);
  const decafProcess: DecafProcess = decaf
    ? (base.bag.decafProcess ?? 'unknown')
    : 'none';

  // Expanded 1-line flavor note extraction
  const notes: string[] = [...(base.bag.bagNotes ?? [])];
  for (const kw of QUICK_EXTRA_FLAVOR_NOTES) {
    const re = new RegExp(
      `\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`,
      'i',
    );
    if (!re.test(normalizedLine)) continue;
    if (
      kw === 'Orange' &&
      (/\borange\s+bourbon\b/i.test(normalizedLine) ||
        notes.some((n) => n.toLowerCase().includes('orange')))
    ) {
      continue;
    }
    if (
      (kw === 'Chocolate' &&
        notes.some((n) => n.toLowerCase().includes('chocolate'))) ||
      (kw === 'Berry' &&
        notes.some((n) => n.toLowerCase().includes('berry'))) ||
      (kw === 'Peach' &&
        notes.some((n) => n.toLowerCase().includes('peach'))) ||
      (kw === 'Tea' && notes.some((n) => n.toLowerCase().includes('tea')))
    ) {
      continue;
    }
    if (!notes.some((n) => n.toLowerCase() === kw.toLowerCase())) {
      notes.push(kw);
    }
  }

  // 5. Smart Coffee Title Isolation (never leaving `name` empty!)
  let candidateTitle =
    base.sourceType !== 'raw_bag_text' && base.bag.name?.trim()
      ? base.bag.name.trim()
      : workingRemainder;

  if (base.sourceType === 'raw_bag_text' && candidateTitle) {
    // Remove inline weights, prices, and explicit "notes: ..." tails first
    const withoutUnits = candidateTitle
      .replace(/(?:tasting\s+notes|flavor\s+notes|notes(?:\s+of)?)\s*[:-].*$/i, '')
      .replace(/[$€£¥]\s*\d+(?:[.,]\d{1,2})?/g, ' ')
      .replace(/\b\d+(?:[.,]\d+)?\s*(?:g|grams?|oz|ounces?|lb|lbs|kg|masl|m|ft)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    let stripped = withoutUnits
      .replace(
        /\b(?:thermal\s+shock|co[-\s]?ferment(?:ed|ation)?|carbonic(?:\s+maceration)?|anaerobic|wet[-\s]?hulled|giling\s+basah|(?:black|red|yellow|white|golden)\s+honey|honey\s+process|pulped\s+natural|natural\s+process|fully\s+washed|washed|natural)\b/gi,
        ' ',
      )
      .replace(
        /\b(?:medium[-\s]?light|med[-\s]?light|medium[-\s]?dark|med[-\s]?dark|light\s+roast|medium\s+roast|dark\s+roast|french\s+roast|italian\s+roast|filter\s+roast|nordic(?:\s+light)?|omni\s+roast)\b/gi,
        ' ',
      )
      .replace(/\b(?:swiss\s+water|mountain\s+water|ea\s+sugarcane|sugarcane\s+decaf)\b/gi, ' ');

    // Strip standalone trailing Light / Medium / Dark token
    stripped = stripped.replace(/\s+\b(?:light|medium|dark)\s*$/i, ' ');

    if (origin) {
      const originEntry = findOriginCatalogEntry(origin);
      const originTokens = originEntry
        ? [originEntry.country, ...originEntry.aliases]
        : [origin];
      for (const tok of originTokens) {
        if (tok.length < 4) continue;
        stripped = stripped.replace(
          new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'),
          ' ',
        );
      }
    }
    if (region) {
      const afterRegion = stripped
        .replace(
          new RegExp(`\\b${region.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'),
          ' ',
        )
        .replace(/[-|/,·•:–—]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (/[A-Za-z]{2,}/.test(afterRegion)) {
        stripped = afterRegion;
      }
    }
    if (decaf) {
      const afterDecaf = stripped
        .replace(/\bdecaf(?:feinated)?\b/gi, ' ')
        .replace(/[-|/,·•:–—]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (/[A-Za-z]{2,}/.test(afterDecaf)) {
        stripped = afterDecaf;
      }
    }
    for (const note of notes) {
      const afterNote = stripped
        .replace(
          new RegExp(`\\b${note.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'),
          ' ',
        )
        .replace(/[-|/,·•:–—]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (/[A-Za-z]{3,}/.test(afterNote)) {
        stripped = afterNote;
      }
    }

    stripped = stripped
      .replace(/^[-|/,·•:–—\s]+|[-|/,·•:–—\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (/[A-Za-z]{2,}/.test(stripped)) {
      candidateTitle = stripped;
    } else if (/[A-Za-z]{2,}/.test(withoutUnits)) {
      candidateTitle = withoutUnits.replace(/^[-|/,·•:–—\s]+|[-|/,·•:–—\s]+$/g, '').trim();
    }
  }

  const finalName = smartTitleCaseIfUniform(
    candidateTitle || (origin ? `${origin} Single Origin` : 'House Coffee'),
  );
  const blend =
    base.bag.blend === true ||
    /\bblend\b/i.test(finalName) ||
    (origin.includes(',') && !region);

  // 6. Safe, Origin/Roaster-Aware Beginner Defaults + Honest `unknownFlags`
  const unknownFlags: CoffeeUnknownFlags = { ...base.bag.unknownFlags };
  if (!origin) unknownFlags.origin = true;
  if (!base.bag.roastDate) unknownFlags.roastDate = true;

  let roastLevel: RoastLevel;
  if (explicitRoast) {
    roastLevel = explicitRoast;
  } else {
    unknownFlags.roastLevel = true;
    const isDelicateCultivar = /\b(?:gesha|geisha|pink\s+bourbon|sl28|sl34|chiroso|sidra)\b/i.test(
      varietal,
    );
    if (matchedRoasterEntry?.nordicLightFocused || isDelicateCultivar) {
      roastLevel = 'medium_light';
    } else if (/\bespresso\b/i.test(finalName)) {
      roastLevel = 'medium_dark';
    } else {
      roastLevel = 'medium';
    }
  }

  let process: ProcessMethod;
  if (explicitProcess) {
    process = explicitProcess;
  } else {
    unknownFlags.process = true;
    process = 'washed';
  }

  let elevationClass: ElevationClass = base.bag.elevationClass ?? 'unknown';
  const elevationM = base.bag.elevationM;
  if (elevationM === undefined && (elevationClass === 'unknown' || !elevationClass)) {
    unknownFlags.elevation = true;
    const catOrigin = origin ? findOriginCatalogEntry(origin) : undefined;
    if (catOrigin) {
      const midElevM = Math.round(
        (catOrigin.typicalElevationM[0] + catOrigin.typicalElevationM[1]) / 2,
      );
      elevationClass = classifyElevationMeters(midElevM);
    } else {
      elevationClass = 'unknown';
    }
  }

  const bagWeightG =
    base.bag.bagWeightG !== undefined &&
    Number.isFinite(base.bag.bagWeightG) &&
    base.bag.bagWeightG > 0
      ? base.bag.bagWeightG
      : 340;
  const hashSeed = `${detectedRoaster}|${finalName}|${origin}|${process}|${roastLevel}|${safeToday}|${normalizedLine}`;
  const hash = crc32Hex(hashSeed);

  return {
    id: `bag-qa-${hash}`,
    coffeeId: `cid-qa-${hash}`,
    roaster: detectedRoaster,
    name: finalName,
    origin,
    ...(region ? { region } : {}),
    ...(varietal ? { varietal } : {}),
    species: base.bag.species ?? 'arabica',
    blend,
    roastLevel,
    process,
    decaf,
    decafProcess,
    elevationClass,
    ...(elevationM !== undefined ? { elevationM } : {}),
    ...(base.bag.roastDate ? { roastDate: base.bag.roastDate } : {}),
    bagNotes: notes,
    ...(notes.length > 0 ? { bagNotesRaw: notes.join(', ') } : {}),
    bagWeightG,
    remainingG: bagWeightG,
    ...(base.bag.price !== undefined ? { price: base.bag.price } : {}),
    currency: base.bag.currency ?? '$',
    ...(base.bag.roasterUrl ? { roasterUrl: base.bag.roasterUrl } : {}),
    ...(base.bag.isFrozen !== undefined ? { isFrozen: base.bag.isFrozen } : {}),
    ...(base.bag.frozenDate ? { frozenDate: base.bag.frozenDate } : {}),
    detailsGuessed: Object.keys(unknownFlags).length > 0,
    ...(Object.keys(unknownFlags).length > 0 ? { unknownFlags } : {}),
    createdAt: safeToday,
    updatedAt: safeToday,
  };
}
