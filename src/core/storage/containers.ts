/**
 * Multi-Format Lossless Save Container Importer & Exporter.
 *
 * Supports 100% lossless round-trip for ALL BeanTelligence / NeuroBrew formats:
 *   1. `beantelligence-save-v6` JSON (and v5/v7/v8 variants)
 *   2. Standalone History CSV (111 Build-145 cols, 129 v6 cols, or 129+ unknown cols)
 *   3. Standalone Prices CSV (17 / 18+ cols)
 *   4. Standalone Shops CSV (26+ cols)
 *   5. Save Everything `#PART` multi-part text backups (with CRC-32 checksums)
 *   6. `NB1` portable backup codes (`NB1:...`, pure-TS UTF-8 Base64URL)
 */

import type {
  CoffeeBag,
  PriceBagRecord,
  SavedWorkspaceSnapshot,
  SaveFileFormat,
  ShopDrinkRecord,
  TastingRecord,
  UserPreferences,
  WorkspaceCounts,
} from '../contracts';
import {
  buildCoffeeShelf,
  countActiveCafeDrinks,
  createDefaultPreferences,
  parseHistoryCsv,
  parsePrefsMirror,
  parsePricesCsv,
  parseShopsCsv,
  serializeHistoryCsv,
  serializePrefsMirror,
  serializePricesCsv,
  serializeShopsCsv,
} from './codecs';
import { parseCsv } from './csv';
import {
  bytesToUtf8,
  crc32Hex,
  HISTORY_CANONICAL_COLUMNS,
  ORDERED_V6_KEYS,
  PRICES_CANONICAL_COLUMNS,
  SHOPS_CANONICAL_COLUMNS,
  STORAGE_KEYS,
  normalizeCoffeeIdentityKey,
  utf8ToBytes,
} from './schema';

const UNBREWED_SHELF_EXTRA_KEY = 'beantelligence-unbrewed-shelf-v2';
const BAG_OVERRIDES_EXTRA_KEY = 'beantelligence-bag-overrides-v2';

function mergeShelfWithPreservedExtras(
  baseCoffees: CoffeeBag[],
  preservedExtraKeys: Record<string, string | null>,
): CoffeeBag[] {
  const rawUnbrewed = preservedExtraKeys[UNBREWED_SHELF_EXTRA_KEY];
  const rawOverrides = preservedExtraKeys[BAG_OVERRIDES_EXTRA_KEY];
  if (!rawUnbrewed && !rawOverrides) return baseCoffees;

  let overrides: Record<string, Partial<CoffeeBag>> = {};
  if (rawOverrides) {
    try {
      const parsed = JSON.parse(rawOverrides);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        overrides = parsed as Record<string, Partial<CoffeeBag>>;
      }
    } catch {
      // ignore malformed extra override JSON
    }
  }

  const findOverride = (bag: CoffeeBag): Partial<CoffeeBag> | undefined =>
    overrides[bag.id] ??
    overrides[bag.coffeeId] ??
    (bag.legacyCoffeeIds ?? []).map((id) => overrides[id]).find(Boolean);

  const mergedBase = baseCoffees.map((bag) => {
    const ov = findOverride(bag);
    return ov ? { ...bag, ...ov, id: bag.id, coffeeId: bag.coffeeId } : bag;
  });

  if (!rawUnbrewed) return mergedBase;

  let unbrewedList: CoffeeBag[] = [];
  try {
    const parsed = JSON.parse(rawUnbrewed);
    if (Array.isArray(parsed)) {
      unbrewedList = parsed.filter(
        (item): item is CoffeeBag =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof item.id === 'string' &&
              typeof item.name === 'string',
          ),
      );
    }
  } catch {
    return mergedBase;
  }

  const existingKeys = new Set(
    mergedBase.map((b) => normalizeCoffeeIdentityKey(b.roaster, b.name)),
  );
  const existingIds = new Set<string>();
  for (const b of mergedBase) {
    existingIds.add(b.id);
    existingIds.add(b.coffeeId);
    for (const lid of b.legacyCoffeeIds ?? []) existingIds.add(lid);
  }

  const prepended: CoffeeBag[] = [];
  for (const ub of unbrewedList) {
    const k = normalizeCoffeeIdentityKey(ub.roaster, ub.name);
    if (existingIds.has(ub.id) || existingIds.has(ub.coffeeId) || (k !== '||' && existingKeys.has(k))) {
      continue;
    }
    existingIds.add(ub.id);
    existingIds.add(ub.coffeeId);
    if (k !== '||') existingKeys.add(k);
    const ov = findOverride(ub);
    prepended.push(ov ? { ...ub, ...ov, id: ub.id, coffeeId: ub.coffeeId } : ub);
  }

  return prepended.length > 0 ? [...prepended, ...mergedBase] : mergedBase;
}

// ---------------------------------------------------------------------------
// Pure-TS Base64URL Encoder / Decoder (Zero DOM `btoa`/`atob` Dependency)
// ---------------------------------------------------------------------------

const B64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const B64_LOOKUP: Int16Array = (() => {
  const arr = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64_CHARS.length; i++) {
    arr[B64_CHARS.charCodeAt(i)] = i;
  }
  arr['+'.charCodeAt(0)] = 62;
  arr['/'.charCodeAt(0)] = 63;
  return arr;
})();

function encodeBase64Url(str: string): string {
  const bytes = utf8ToBytes(str);
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out +=
      B64_CHARS[(n >> 18) & 63]! +
      B64_CHARS[(n >> 12) & 63]! +
      B64_CHARS[(n >> 6) & 63]! +
      B64_CHARS[n & 63]!;
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = bytes[i]! << 16;
    out += B64_CHARS[(n >> 18) & 63]! + B64_CHARS[(n >> 12) & 63]!;
  } else if (rem === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    out +=
      B64_CHARS[(n >> 18) & 63]! +
      B64_CHARS[(n >> 12) & 63]! +
      B64_CHARS[(n >> 6) & 63]!;
  }
  return out;
}

function decodeBase64Url(b64: string): string {
  const clean = b64.replace(/[\s=]+/g, '');
  const out: number[] = [];
  let buf = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    const val = code < 128 ? B64_LOOKUP[code]! : -1;
    if (val < 0) {
      throw new Error(`Invalid Base64 character at index ${i}`);
    }
    buf = (buf << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 0xff);
    }
  }
  return bytesToUtf8(new Uint8Array(out));
}

// ---------------------------------------------------------------------------
// Workspace Count & Snapshot Assembly
// ---------------------------------------------------------------------------

export function computeWorkspaceCounts(params: {
  coffeesCount: number;
  tastings: readonly TastingRecord[];
  priceBags: readonly PriceBagRecord[];
  shopDrinks: readonly ShopDrinkRecord[];
  historyHeaders: readonly string[];
  pricesHeaders: readonly string[];
  shopsHeaders: readonly string[];
}): WorkspaceCounts {
  return {
    coffeeCount: params.coffeesCount,
    brewCount: params.tastings.length,
    goldCount: params.tastings.filter((t) => t.dialIn.locked).length,
    cafeCount: countActiveCafeDrinks(params.shopDrinks),
    priceBagCount: params.priceBags.length,
    historyColumnCount: params.historyHeaders.length,
    pricesColumnCount: params.pricesHeaders.length,
    shopsColumnCount: params.shopsHeaders.length,
  };
}

function assembleSnapshot(input: {
  schema?: string;
  version?: number;
  exportedAt?: string;
  sourceFormat: SaveFileFormat;
  tastings: TastingRecord[];
  priceBags: PriceBagRecord[];
  shopDrinks: ShopDrinkRecord[];
  prefs: UserPreferences;
  aromaKit?: Record<string, unknown>;
  historyHeaders: string[];
  pricesHeaders: string[];
  shopsHeaders: string[];
  preservedKeys: Record<string, string | null>;
  preservedExtraKeys: Record<string, string | null>;
}): SavedWorkspaceSnapshot {
  const coffees = mergeShelfWithPreservedExtras(
    buildCoffeeShelf(input.tastings, input.priceBags),
    input.preservedExtraKeys,
  );
  const counts = computeWorkspaceCounts({
    coffeesCount: coffees.length,
    tastings: input.tastings,
    priceBags: input.priceBags,
    shopDrinks: input.shopDrinks,
    historyHeaders: input.historyHeaders,
    pricesHeaders: input.pricesHeaders,
    shopsHeaders: input.shopsHeaders,
  });

  return {
    schema: input.schema ?? 'beantelligence-save-v6',
    version: input.version ?? 6,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    sourceFormat: input.sourceFormat,
    coffees,
    tastings: input.tastings,
    priceBags: input.priceBags,
    shopDrinks: input.shopDrinks,
    prefs: input.prefs,
    aromaKit: input.aromaKit,
    historyHeaders: input.historyHeaders,
    pricesHeaders: input.pricesHeaders,
    shopsHeaders: input.shopsHeaders,
    preservedKeys: input.preservedKeys,
    preservedExtraKeys: input.preservedExtraKeys,
    counts,
  };
}

// ---------------------------------------------------------------------------
// Format Detection & Importers
// ---------------------------------------------------------------------------

export function detectSaveFormat(rawText: string): SaveFileFormat {
  const trimmed = rawText.replace(/^\uFEFF/, '').trim();
  if (/^NB1[:.]/i.test(trimmed)) return 'nb1_code';
  if (
    /^#PART\b/m.test(trimmed) ||
    /^===\s*#PART\b/m.test(trimmed)
  ) {
    return 'multipart_txt';
  }
  if (trimmed.startsWith('{')) {
    return 'v6_json';
  }
  const table = parseCsv(rawText);
  const hdrSet = new Set(table.headers.map((h) => h.trim().toLowerCase()));
  if (hdrSet.has('schema_version') || hdrSet.has('coffee_name') || hdrSet.has('brew_method')) {
    return 'history_csv';
  }
  if (hdrSet.has('bag price') || hdrSet.has('cost per cup') || hdrSet.has('rem_g')) {
    return 'prices_csv';
  }
  if (hdrSet.has('shop') && hdrSet.has('drink') && hdrSet.has('order again')) {
    return 'shops_csv';
  }
  return 'history_csv';
}

function parseV6JsonObject(
  obj: Record<string, unknown>,
  sourceFormat: SaveFileFormat = 'v6_json',
): SavedWorkspaceSnapshot {
  const rawKeysObj =
    obj['keys'] && typeof obj['keys'] === 'object'
      ? (obj['keys'] as Record<string, unknown>)
      : {};
  const rawExtraObj =
    obj['extraKeys'] && typeof obj['extraKeys'] === 'object'
      ? (obj['extraKeys'] as Record<string, unknown>)
      : {};

  const preservedKeys: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(rawKeysObj)) {
    preservedKeys[k] = v === null || v === undefined ? null : String(v);
  }
  const preservedExtraKeys: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(rawExtraObj)) {
    preservedExtraKeys[k] = v === null || v === undefined ? null : String(v);
  }

  const historyCsv = preservedKeys[STORAGE_KEYS.history] ?? '';
  const pricesCsv = preservedKeys[STORAGE_KEYS.prices] ?? '';
  const shopsCsv = preservedKeys[STORAGE_KEYS.shops] ?? '';
  const prefsRaw = preservedKeys[STORAGE_KEYS.prefsMirror] ?? null;
  const aromaRaw =
    preservedExtraKeys[STORAGE_KEYS.aromaKit] ??
    preservedKeys[STORAGE_KEYS.aromaKit] ??
    null;

  const parsedHistory = historyCsv
    ? parseHistoryCsv(historyCsv)
    : { headers: [...HISTORY_CANONICAL_COLUMNS], tastings: [] };
  const parsedPrices = pricesCsv
    ? parsePricesCsv(pricesCsv)
    : { headers: [...PRICES_CANONICAL_COLUMNS], priceBags: [] };
  const parsedShops = shopsCsv
    ? parseShopsCsv(shopsCsv)
    : { headers: [...SHOPS_CANONICAL_COLUMNS], shopDrinks: [] };

  let aromaKit: Record<string, unknown> | undefined;
  if (aromaRaw) {
    try {
      const parsed = JSON.parse(aromaRaw);
      if (parsed && typeof parsed === 'object') {
        aromaKit = parsed as Record<string, unknown>;
      }
    } catch {
      // Preserve untouched in preservedExtraKeys
    }
  }

  return assembleSnapshot({
    schema:
      typeof obj['schema'] === 'string'
        ? obj['schema']
        : 'beantelligence-save-v6',
    version: typeof obj['version'] === 'number' ? obj['version'] : 6,
    exportedAt:
      typeof obj['exportedAt'] === 'string'
        ? obj['exportedAt']
        : new Date().toISOString(),
    sourceFormat,
    tastings: parsedHistory.tastings,
    priceBags: parsedPrices.priceBags,
    shopDrinks: parsedShops.shopDrinks,
    prefs: parsePrefsMirror(prefsRaw),
    aromaKit,
    historyHeaders: parsedHistory.headers,
    pricesHeaders: parsedPrices.headers,
    shopsHeaders: parsedShops.headers,
    preservedKeys,
    preservedExtraKeys,
  });
}

/**
 * Parse a Save Everything `#PART` multi-part backup file without altering line endings
 * inside embedded multiline CSV fields (preserves LF vs CRLF byte-for-byte).
 * Supports both `#PART history` / `#PART <name> crc=<hex>` and `=== #PART <name> ===` headers.
 */
export function importMultiPartBackup(rawText: string): SavedWorkspaceSnapshot {
  const clean = rawText.replace(/^\uFEFF/, '');
  const exportedAtMatch = clean.match(/^#\s*Exported:\s*([^\r\n]+)/im);
  const exportedAt = exportedAtMatch?.[1]?.trim() || undefined;
  const sections = new Map<string, string>();

  const markerRe =
    /^(?:===\s*)?(#PART(?::|\s+)([A-Za-z0-9_.:-]+)(?:[^\r\n]*)?|#END(?:[^\r\n]*))(?:\r\n|\r|\n|$)/gim;

  let currentName: string | null = null;
  let contentStart = 0;

  let match: RegExpExecArray | null;
  while ((match = markerRe.exec(clean)) !== null) {
    const token = match[1]!;
    const isStart = /^#PART/i.test(token);
    if (currentName !== null) {
      let body = clean.slice(contentStart, match.index);
      // Strip single trailing line break immediately preceding #END / next #PART marker
      if (body.endsWith('\r\n')) body = body.slice(0, -2);
      else if (body.endsWith('\n') || body.endsWith('\r')) body = body.slice(0, -1);
      sections.set(currentName, body);
      currentName = null;
    }
    if (isStart) {
      currentName = match[2]!.trim().toLowerCase();
      contentStart = markerRe.lastIndex;
    }
  }
  if (currentName !== null) {
    sections.set(currentName, clean.slice(contentStart));
  }

  const getSection = (aliases: string[]): string => {
    for (const a of aliases) {
      const hit = sections.get(a);
      if (hit !== undefined) return hit;
    }
    return '';
  };

  const historyCsv = getSection(['history', STORAGE_KEYS.history]);
  const pricesCsv = getSection(['prices', STORAGE_KEYS.prices]);
  const shopsCsv = getSection(['shops', STORAGE_KEYS.shops]);
  const prefsRaw = getSection(['prefs', 'prefs_mirror', STORAGE_KEYS.prefsMirror]);
  const aromaRaw = getSection([
    'aroma_kit',
    'aromakit',
    STORAGE_KEYS.aromaKit,
    `extra:${STORAGE_KEYS.aromaKit}`,
  ]);

  const preservedKeys: Record<string, string | null> = {};
  const preservedExtraKeys: Record<string, string | null> = {};
  for (const [secName, body] of sections.entries()) {
    if (secName.startsWith('extra:')) {
      preservedExtraKeys[secName.slice('extra:'.length)] = body;
    } else if (secName.startsWith('key:')) {
      preservedKeys[secName.slice('key:'.length)] = body;
    }
  }
  if (historyCsv) preservedKeys[STORAGE_KEYS.history] = historyCsv;
  if (pricesCsv) preservedKeys[STORAGE_KEYS.prices] = pricesCsv;
  if (shopsCsv) preservedKeys[STORAGE_KEYS.shops] = shopsCsv;
  if (prefsRaw) preservedKeys[STORAGE_KEYS.prefsMirror] = prefsRaw;
  if (aromaRaw) preservedExtraKeys[STORAGE_KEYS.aromaKit] = aromaRaw;

  const parsedHistory = historyCsv
    ? parseHistoryCsv(historyCsv)
    : { headers: [...HISTORY_CANONICAL_COLUMNS], tastings: [] };
  const parsedPrices = pricesCsv
    ? parsePricesCsv(pricesCsv)
    : { headers: [...PRICES_CANONICAL_COLUMNS], priceBags: [] };
  const parsedShops = shopsCsv
    ? parseShopsCsv(shopsCsv)
    : { headers: [...SHOPS_CANONICAL_COLUMNS], shopDrinks: [] };

  let aromaKit: Record<string, unknown> | undefined;
  if (aromaRaw) {
    try {
      aromaKit = JSON.parse(aromaRaw) as Record<string, unknown>;
    } catch {
      // keep raw
    }
  }

  return assembleSnapshot({
    exportedAt,
    sourceFormat: 'multipart_txt',
    tastings: parsedHistory.tastings,
    priceBags: parsedPrices.priceBags,
    shopDrinks: parsedShops.shopDrinks,
    prefs: parsePrefsMirror(prefsRaw || null),
    aromaKit,
    historyHeaders: parsedHistory.headers,
    pricesHeaders: parsedPrices.headers,
    shopsHeaders: parsedShops.headers,
    preservedKeys,
    preservedExtraKeys,
  });
}

/**
 * Import an `NB1:` portable backup code.
 */
export function importNb1BackupCode(code: string): SavedWorkspaceSnapshot {
  const trimmed = code.replace(/^\uFEFF/, '').trim();
  const match = trimmed.match(/^NB1[:.](.+)$/s);
  if (!match) {
    throw new Error('Invalid NB1 backup code: missing NB1 prefix');
  }
  const jsonText = decodeBase64Url(match[1]!);
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  return parseV6JsonObject(parsed, 'nb1_code');
}

/**
 * Universal auto-detecting save file importer.
 * Accepts v6 JSON, standalone History/Prices/Shops CSV, `#PART` text backups, or `NB1:` codes.
 * Resilient to BOMs, `\r\n` / `\n` / classic `\r` line endings, Excel empty footer rows,
 * unclosed CSV quotes, and malformed partial rows; throws clean descriptive Errors on
 * corrupted top-level JSON or invalid `NB1:` Base64 so callers never silently overwrite user saves.
 */
export function importSaveData(rawText: string): SavedWorkspaceSnapshot {
  const safeRaw = typeof rawText === 'string' ? rawText : '';
  const format = detectSaveFormat(safeRaw);

  if (format === 'nb1_code') {
    return importNb1BackupCode(safeRaw);
  }
  if (format === 'multipart_txt') {
    return importMultiPartBackup(safeRaw);
  }
  if (format === 'v6_json') {
    const parsed = JSON.parse(safeRaw.replace(/^\uFEFF/, ''));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Invalid save JSON: root value must be an object');
    }
    return parseV6JsonObject(parsed as Record<string, unknown>, 'v6_json');
  }
  if (format === 'prices_csv') {
    const parsedPrices = parsePricesCsv(safeRaw);
    return assembleSnapshot({
      sourceFormat: 'prices_csv',
      tastings: [],
      priceBags: parsedPrices.priceBags,
      shopDrinks: [],
      prefs: createDefaultPreferences(),
      historyHeaders: [...HISTORY_CANONICAL_COLUMNS],
      pricesHeaders:
        parsedPrices.headers.length > 0
          ? parsedPrices.headers
          : [...PRICES_CANONICAL_COLUMNS],
      shopsHeaders: [...SHOPS_CANONICAL_COLUMNS],
      preservedKeys: { [STORAGE_KEYS.prices]: safeRaw },
      preservedExtraKeys: {},
    });
  }
  if (format === 'shops_csv') {
    const parsedShops = parseShopsCsv(safeRaw);
    return assembleSnapshot({
      sourceFormat: 'shops_csv',
      tastings: [],
      priceBags: [],
      shopDrinks: parsedShops.shopDrinks,
      prefs: createDefaultPreferences(),
      historyHeaders: [...HISTORY_CANONICAL_COLUMNS],
      pricesHeaders: [...PRICES_CANONICAL_COLUMNS],
      shopsHeaders:
        parsedShops.headers.length > 0
          ? parsedShops.headers
          : [...SHOPS_CANONICAL_COLUMNS],
      preservedKeys: { [STORAGE_KEYS.shops]: safeRaw },
      preservedExtraKeys: {},
    });
  }

  // Default: standalone History CSV (111 Build-145 cols, 129 v6 cols, or 129+ cols)
  const parsedHistory = parseHistoryCsv(safeRaw);
  return assembleSnapshot({
    sourceFormat: 'history_csv',
    tastings: parsedHistory.tastings,
    priceBags: [],
    shopDrinks: [],
    prefs: createDefaultPreferences(),
    historyHeaders:
      parsedHistory.headers.length > 0
        ? parsedHistory.headers
        : [...HISTORY_CANONICAL_COLUMNS],
    pricesHeaders: [...PRICES_CANONICAL_COLUMNS],
    shopsHeaders: [...SHOPS_CANONICAL_COLUMNS],
    preservedKeys: safeRaw ? { [STORAGE_KEYS.history]: safeRaw } : {},
    preservedExtraKeys: {},
  });
}

// ---------------------------------------------------------------------------
// Lossless Exporters
// ---------------------------------------------------------------------------

export function exportHistoryCsv(snapshot: SavedWorkspaceSnapshot): string {
  return serializeHistoryCsv(snapshot.tastings, snapshot.historyHeaders, {
    bom: true,
    lineEnding: '\r\n',
  });
}

export function exportPricesCsv(snapshot: SavedWorkspaceSnapshot): string {
  return serializePricesCsv(snapshot.priceBags, snapshot.pricesHeaders, {
    bom: true,
    lineEnding: '\r\n',
  });
}

export function exportShopsCsv(snapshot: SavedWorkspaceSnapshot): string {
  return serializeShopsCsv(snapshot.shopDrinks, snapshot.shopsHeaders, {
    bom: true,
    lineEnding: '\r\n',
  });
}

/**
 * Export 100% lossless `beantelligence-save-v6` JSON container, preserving all
 * original storage keys, extraKeys, headers, untouched raw cells, and accurate counts.
 */
export function exportSaveV6Json(
  snapshot: SavedWorkspaceSnapshot,
  options: { exportedAt?: string; pretty?: boolean } = {},
): string {
  const historyCsv = exportHistoryCsv(snapshot);
  const pricesCsv = exportPricesCsv(snapshot);
  const shopsCsv = exportShopsCsv(snapshot);
  const prefsJson = serializePrefsMirror(snapshot.prefs);

  const keys: Record<string, string | null> = {};
  for (const k of ORDERED_V6_KEYS) {
    if (Object.prototype.hasOwnProperty.call(snapshot.preservedKeys, k)) {
      keys[k] = snapshot.preservedKeys[k] ?? null;
    } else {
      keys[k] = null;
    }
  }
  // Preserve any extra keys that were in original `keys`
  for (const [k, v] of Object.entries(snapshot.preservedKeys)) {
    if (!Object.prototype.hasOwnProperty.call(keys, k)) {
      keys[k] = v;
    }
  }

  keys[STORAGE_KEYS.history] = historyCsv;
  keys[STORAGE_KEYS.prices] = pricesCsv;
  keys[STORAGE_KEYS.shops] = shopsCsv;
  keys[STORAGE_KEYS.prefsMirror] = prefsJson;

  const extraKeys: Record<string, string | null> = {
    ...snapshot.preservedExtraKeys,
  };
  if (
    snapshot.aromaKit &&
    !Object.prototype.hasOwnProperty.call(extraKeys, STORAGE_KEYS.aromaKit)
  ) {
    extraKeys[STORAGE_KEYS.aromaKit] = JSON.stringify(snapshot.aromaKit);
  }

  const coffees = mergeShelfWithPreservedExtras(
    buildCoffeeShelf(snapshot.tastings, snapshot.priceBags),
    extraKeys,
  );
  const counts = computeWorkspaceCounts({
    coffeesCount: coffees.length,
    tastings: snapshot.tastings,
    priceBags: snapshot.priceBags,
    shopDrinks: snapshot.shopDrinks,
    historyHeaders: snapshot.historyHeaders,
    pricesHeaders: snapshot.pricesHeaders,
    shopsHeaders: snapshot.shopsHeaders,
  });

  const payload = {
    schema: snapshot.schema || 'beantelligence-save-v6',
    version: snapshot.version || 6,
    exportedAt: options.exportedAt ?? snapshot.exportedAt,
    coffeeCount: counts.coffeeCount,
    brewCount: counts.brewCount,
    goldCount: counts.goldCount,
    cafeCount: counts.cafeCount,
    hasPrefs: true,
    keys,
    extraKeys,
  };

  return options.pretty ? JSON.stringify(payload, null, 2) : JSON.stringify(payload);
}

/**
 * Export Save Everything `#PART` multi-part backup file with CRC-32 checksums.
 */
export function exportMultiPartBackup(
  snapshot: SavedWorkspaceSnapshot,
): string {
  const historyCsv = exportHistoryCsv(snapshot);
  const pricesCsv = exportPricesCsv(snapshot);
  const shopsCsv = exportShopsCsv(snapshot);
  const prefsJson = serializePrefsMirror(snapshot.prefs);

  const parts: string[] = [
    '# BeanTelligence Save Everything Backup',
    `# Exported: ${snapshot.exportedAt}`,
    '',
    `#PART history crc=${crc32Hex(historyCsv)}`,
    historyCsv,
    '#END',
    '',
    `#PART prices crc=${crc32Hex(pricesCsv)}`,
    pricesCsv,
    '#END',
    '',
    `#PART shops crc=${crc32Hex(shopsCsv)}`,
    shopsCsv,
    '#END',
    '',
    `#PART prefs crc=${crc32Hex(prefsJson)}`,
    prefsJson,
    '#END',
  ];

  for (const [extraName, extraVal] of Object.entries(
    snapshot.preservedExtraKeys,
  )) {
    if (extraVal !== null) {
      parts.push(
        '',
        `#PART extra:${extraName} crc=${crc32Hex(extraVal)}`,
        extraVal,
        '#END',
      );
    }
  }

  return parts.join('\r\n');
}

/**
 * Export compact `NB1:` portable backup code (losslessly wraps v6 JSON in UTF-8 Base64URL).
 */
export function exportNb1BackupCode(snapshot: SavedWorkspaceSnapshot): string {
  const json = exportSaveV6Json(snapshot, { pretty: false });
  return `NB1:${encodeBase64Url(json)}`;
}

/**
 * Build a SavedWorkspaceSnapshot directly from browser `localStorage` key/value pairs.
 */
export function importFromKeyValueMap(
  storageMap: Record<string, string | null>,
): SavedWorkspaceSnapshot {
  const keys: Record<string, string | null> = {};
  const extraKeys: Record<string, string | null> = {};

  for (const [k, v] of Object.entries(storageMap)) {
    if (k === STORAGE_KEYS.aromaKit) {
      extraKeys[k] = v;
    } else if (
      k.startsWith('brew-and-cup-') ||
      k === 'beantelligence-xbloom-cards-v1'
    ) {
      keys[k] = v;
    }
  }

  return parseV6JsonObject(
    {
      schema: 'beantelligence-save-v6',
      version: 6,
      exportedAt: new Date().toISOString(),
      keys,
      extraKeys,
    },
    'v6_json',
  );
}
