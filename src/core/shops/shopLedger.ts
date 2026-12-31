/**
 * Lossless Coffee Shop Ledger Pure Core (`brew-and-cup-shops-v1`, 26 canonical columns).
 *
 * Powers the "At a Coffee Shop" Café Ledger door:
 *   - Canonical café drink, milk, flavor, size, and verdict taxonomies.
 *   - Auto-prefill of the user's saved home city/region/country from `row === 'home'`.
 *   - Visited café aggregation with visit counts, last visit, favorites, and average rating.
 *   - Pure immutable CRUD (`createShopDrinkRecord`, `toggleShopDrinkFavorite`,
 *     `deleteShopDrink`, `filterShopDrinks`) that NEVER corrupts or drops the `home` row
 *     or any of the 26 legacy CSV columns on round-trip!
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import type { ShopDrinkRecord } from '../contracts';
import {
  expandCoffeeSearchField,
  normalizeCoffeeSearchText,
} from '../storage/schema';

// ---------------------------------------------------------------------------
// 1. Canonical Coffee Shop Taxonomies
// ---------------------------------------------------------------------------

export interface ShopDrinkGroup {
  id: string;
  label: string;
  drinks: readonly string[];
}

export const SHOP_DRINK_GROUPS: readonly ShopDrinkGroup[] = [
  {
    id: 'espresso_milk',
    label: 'Espresso & Milk',
    drinks: [
      'Espresso',
      'Cortado',
      'Gibraltar',
      'Macchiato',
      'Flat White',
      'Cappuccino',
      'Latte',
      'Mocha',
      'Americano',
      'Affogato',
    ],
  },
  {
    id: 'filter_brewed',
    label: 'Filter & Brewed',
    drinks: [
      'Pour-Over / Filter',
      'Drip / Batch Brew',
    ],
  },
  {
    id: 'cold_specialty',
    label: 'Cold & Signature',
    drinks: [
      'Cold Brew',
      'Nitro Cold Brew',
      'Shaken Espresso',
      'Seasonal Signature',
    ],
  },
  {
    id: 'tea_other',
    label: 'Tea & Other',
    drinks: [
      'Matcha Latte',
      'Chai Latte',
      'Tea',
      'Other',
    ],
  },
];

export const SHOP_MILKS: readonly string[] = [
  'Black / None',
  'Whole',
  '2%',
  'Skim',
  'Oat',
  'Almond',
  'Soy',
  'Coconut',
  'Breve (Half & Half)',
  'Heavy Cream',
];

export const SHOP_FLAVORS: readonly string[] = [
  'None',
  'Vanilla',
  'Caramel',
  'Hazelnut',
  'Lavender',
  'Honey',
  'Brown Sugar',
  'Cardamom',
  'Mocha / Chocolate',
  'Maple',
  'Cinnamon',
  'Pistachio',
  'Whipped Cream',
  'Cold Foam',
  'Other',
];

export interface ShopSizeSpec {
  label: string;
  amount: number | null;
  unit: 'oz';
}

export const SHOP_SIZE_SPECS: readonly ShopSizeSpec[] = [
  { label: 'Small (8 oz)', amount: 8, unit: 'oz' },
  { label: 'Medium (12 oz)', amount: 12, unit: 'oz' },
  { label: 'Large (16 oz)', amount: 16, unit: 'oz' },
  { label: 'Extra Large (20 oz)', amount: 20, unit: 'oz' },
  { label: '4 oz', amount: 4, unit: 'oz' },
  { label: '6 oz', amount: 6, unit: 'oz' },
  { label: '24 oz', amount: 24, unit: 'oz' },
  { label: 'Single', amount: 1, unit: 'oz' },
  { label: 'Double', amount: 2, unit: 'oz' },
  { label: 'Triple', amount: 3, unit: 'oz' },
  { label: 'Quad', amount: 4, unit: 'oz' },
  { label: 'Custom', amount: null, unit: 'oz' },
];

export const SHOP_SIZES: readonly string[] = SHOP_SIZE_SPECS.map((s) => s.label);

/**
 * Resolve a café size label (e.g. `'4 oz'`, `'6 oz'`, `'Small (8 oz)'`, `'Extra Large (20 oz)'`,
 * `'24 oz'`, `'Triple'`, `'Quad'`, legacy `'XL (20 oz)'`, or `'14 oz'`) into its numeric fluid-ounce amount and unit.
 */
export function resolveShopSizeSpec(sizeLabel?: string): ShopSizeSpec | null {
  const raw = (sizeLabel ?? '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const exact = SHOP_SIZE_SPECS.find((s) => s.label.toLowerCase() === lower);
  if (exact) return exact;
  if (lower === 'xl (20 oz)' || lower === 'extra large' || lower === 'xl') {
    return SHOP_SIZE_SPECS[3]!;
  }
  if (lower === 'small') return SHOP_SIZE_SPECS[0]!;
  if (lower === 'medium') return SHOP_SIZE_SPECS[1]!;
  if (lower === 'large') return SHOP_SIZE_SPECS[2]!;
  if (lower === 'single shot') return SHOP_SIZE_SPECS.find((s) => s.label === 'Single')!;
  if (lower === 'double shot') return SHOP_SIZE_SPECS.find((s) => s.label === 'Double')!;
  if (lower === 'triple shot') return SHOP_SIZE_SPECS.find((s) => s.label === 'Triple')!;
  if (lower === 'quad shot') return SHOP_SIZE_SPECS.find((s) => s.label === 'Quad')!;
  const ozMatch = raw.match(/(\d+(?:\.\d+)?)\s*oz\b/i);
  if (ozMatch) {
    const amount = Number(ozMatch[1]);
    if (Number.isFinite(amount) && amount > 0) {
      return { label: raw, amount, unit: 'oz' };
    }
  }
  return null;
}

export const SHOP_HOW_ORDERED_OPTIONS: readonly string[] = [
  'In the shop',
  'Drive-through',
  'Mobile order',
  'Delivery',
];

export const SHOP_STRENGTH_OPTIONS: readonly string[] = [
  'Too weak',
  'Just right',
  'Too strong',
];

export const SHOP_SWEETNESS_OPTIONS: readonly string[] = [
  'Not sweet enough',
  'Just right',
  'Too sweet',
];

export const SHOP_OVERALL_OPTIONS: readonly string[] = [
  'Good',
  'Okay',
  'Not good',
];

export const SHOP_ORDER_AGAIN_OPTIONS: readonly string[] = [
  'Yes',
  'Maybe',
  'No',
];

export const SHOP_WORTH_OPTIONS: readonly string[] = [
  'Yes',
  'Fair',
  'Overpriced',
];

// ---------------------------------------------------------------------------
// 2. Row Identity, Home Place Extraction & Favorite Helpers
// ---------------------------------------------------------------------------

export interface HomePlace {
  city: string;
  region: string;
  country: string;
  hasHomePlace: boolean;
}

/**
 * True when a row in `brew-and-cup-shops-v1` is the special `home` location row
 * (or an empty location-seed row without a shop or drink name).
 */
export function isShopHomeRow(record: ShopDrinkRecord): boolean {
  const r = record.row.trim().toLowerCase();
  if (r === 'home') return true;
  return record.shop.trim().length === 0 && record.drink.trim().length === 0;
}

export function isShopDrinkFavorite(record: ShopDrinkRecord): boolean {
  const fav = record.favorite.trim().toLowerCase();
  return fav === 'yes' || fav === 'true' || fav === '1' || fav === 'favorite';
}

/**
 * Deterministic stable identifier for any non-home ShopDrinkRecord.
 */
export function getShopDrinkId(
  record: ShopDrinkRecord,
  fallbackIndex = 0,
): string {
  const rawRow = record.row.trim();
  const lower = rawRow.toLowerCase();
  if (rawRow && lower !== 'home' && lower !== 'drink' && lower !== 'visit') {
    return rawRow;
  }
  const slug = [
    record.date.trim(),
    record.shop.trim().toLowerCase(),
    record.drink.trim().toLowerCase(),
    record.menuName.trim().toLowerCase(),
    String(fallbackIndex),
  ]
    .join('|')
    .replace(/[^a-z0-9|_-]+/g, '-');
  return `shop-drink-${slug}`;
}

/**
 * Read the saved home city/region/country from `row === 'home'` in `brew-and-cup-shops-v1`
 * so new café entries pre-fill automatically without retyping.
 */
export function extractHomePlace(
  shopDrinks: readonly ShopDrinkRecord[],
): HomePlace {
  const explicitHome = shopDrinks.find(
    (d) => d.row.trim().toLowerCase() === 'home',
  );
  const seed =
    explicitHome ??
    shopDrinks.find(
      (d) =>
        d.city.trim().length > 0 ||
        d.region.trim().length > 0 ||
        d.country.trim().length > 0,
    );

  if (!seed) {
    return { city: '', region: '', country: '', hasHomePlace: false };
  }

  const city = seed.city.trim();
  const region = seed.region.trim();
  const country = seed.country.trim();
  return {
    city,
    region,
    country,
    hasHomePlace: Boolean(city || region || country),
  };
}

// ---------------------------------------------------------------------------
// 3. Visited Shops Aggregation
// ---------------------------------------------------------------------------

export interface VisitedShopSummary {
  key: string;
  shop: string;
  city: string;
  region: string;
  country: string;
  locationLabel: string;
  visitCount: number;
  lastVisitDate: string;
  favoriteCount: number;
  averageBeans: number | null;
  topDrinks: string[];
}

function normalizeShopKey(
  shop: string,
  city: string,
  region: string,
  country: string,
): string {
  return [shop, city, region, country]
    .map((s) => s.trim().toLowerCase())
    .join('||');
}

/**
 * Aggregate unique `(shop, city, region, country)` cafés from logged shop drinks
 * (excluding the special `home` location row).
 */
export function listVisitedShops(
  shopDrinks: readonly ShopDrinkRecord[],
): VisitedShopSummary[] {
  const byKey = new Map<
    string,
    {
      shop: string;
      city: string;
      region: string;
      country: string;
      visitCount: number;
      lastVisitDate: string;
      favoriteCount: number;
      beansSum: number;
      beansCount: number;
      drinkCounts: Map<string, number>;
    }
  >();

  for (const d of shopDrinks) {
    if (isShopHomeRow(d)) continue;
    const shop = d.shop.trim();
    if (!shop) continue;
    const city = d.city.trim();
    const region = d.region.trim();
    const country = d.country.trim();
    const key = normalizeShopKey(shop, city, region, country);

    const beansNum = Number(d.beans.trim());
    const validBeans =
      d.beans.trim() !== '' && Number.isFinite(beansNum) && beansNum > 0
        ? beansNum
        : null;
    const drinkName = (d.menuName.trim() || d.drink.trim());

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        shop,
        city,
        region,
        country,
        visitCount: 0,
        lastVisitDate: '',
        favoriteCount: 0,
        beansSum: 0,
        beansCount: 0,
        drinkCounts: new Map<string, number>(),
      };
      byKey.set(key, entry);
    }

    entry.visitCount++;
    if (d.date.trim() > entry.lastVisitDate) {
      entry.lastVisitDate = d.date.trim();
    }
    if (isShopDrinkFavorite(d)) {
      entry.favoriteCount++;
    }
    if (validBeans !== null) {
      entry.beansSum += validBeans;
      entry.beansCount++;
    }
    if (drinkName) {
      entry.drinkCounts.set(
        drinkName,
        (entry.drinkCounts.get(drinkName) ?? 0) + 1,
      );
    }
  }

  return Array.from(byKey.entries())
    .map(([key, e]) => {
      const locParts = [e.city, e.region].filter(Boolean);
      if (locParts.length === 0 && e.country) locParts.push(e.country);

      const topDrinks = Array.from(e.drinkCounts.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([name]) => name)
        .slice(0, 3);

      return {
        key,
        shop: e.shop,
        city: e.city,
        region: e.region,
        country: e.country,
        locationLabel: locParts.join(', '),
        visitCount: e.visitCount,
        lastVisitDate: e.lastVisitDate,
        favoriteCount: e.favoriteCount,
        averageBeans:
          e.beansCount > 0
            ? Number((e.beansSum / e.beansCount).toFixed(1))
            : null,
        topDrinks,
      };
    })
    .sort((a, b) => {
      if (a.lastVisitDate !== b.lastVisitDate) {
        return b.lastVisitDate.localeCompare(a.lastVisitDate);
      }
      if (b.visitCount !== a.visitCount) return b.visitCount - a.visitCount;
      return a.shop.localeCompare(b.shop);
    });
}

// ---------------------------------------------------------------------------
// 4. Lossless CRUD & Filtering
// ---------------------------------------------------------------------------

export interface ShopDrinkModifierFields {
  caffeine?: string;
  iceLevel?: string;
  serveTemp?: string;
  foam?: string;
  sugarFree?: boolean;
  sweetnessLevel?: string;
  sweetener?: string;
  /** Optional 0.5–5.0 star rating snapped to 0.5 steps (`rawExtra.rating`). */
  rating?: number | string;
}

export interface CreateShopDrinkInput extends ShopDrinkModifierFields {
  id?: string;
  date?: string;
  shop: string;
  city?: string;
  region?: string;
  country?: string;
  drink: string;
  menuName?: string;
  hotOrIced?: 'Hot' | 'Iced' | string;
  size?: string;
  amount?: string | number;
  unit?: string;
  currency?: string;
  price?: number;
  overall?: string;
  beans?: number | string;
  orderAgain?: string;
  worthThePrice?: string;
  favorite?: boolean;
  notes?: string;
  milk?: string;
  extraShots?: number | string;
  flavor?: string;
  customFlavor?: string;
  howOrdered?: string;
  strength?: string;
  sweetness?: string;
  /** Optional existing extra columns preserved losslessly during edits. */
  rawExtra?: Record<string, string>;
}

function buildShopDrinkRawExtra(
  baseExtra: Record<string, string> | undefined,
  modifiers: ShopDrinkModifierFields,
): Record<string, string> {
  const next: Record<string, string> = {};
  if (baseExtra) {
    for (const [k, v] of Object.entries(baseExtra)) {
      const trimmed = String(v ?? '').trim();
      if (trimmed) next[k] = trimmed;
    }
  }

  const applyStringExtra = (key: string, val: string | undefined) => {
    if (val === undefined) return;
    const trimmed = val.trim();
    if (trimmed) {
      next[key] = trimmed;
    } else {
      delete next[key];
    }
  };

  applyStringExtra('caffeine', modifiers.caffeine);
  applyStringExtra('ice_level', modifiers.iceLevel);
  applyStringExtra('serve_temp', modifiers.serveTemp);
  applyStringExtra('foam', modifiers.foam);
  applyStringExtra('sweetness_level', modifiers.sweetnessLevel);
  applyStringExtra('sweetener', modifiers.sweetener);

  if (modifiers.sugarFree !== undefined) {
    if (modifiers.sugarFree) {
      next['sugar_free'] = 'yes';
    } else {
      delete next['sugar_free'];
    }
  }

  if (modifiers.rating !== undefined) {
    const rawStr = String(modifiers.rating).trim();
    const parsed = rawStr === '' ? Number.NaN : Number(rawStr);
    if (Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 5) {
      const snapped = Math.round(parsed * 2) / 2;
      next['rating'] = Number.isInteger(snapped)
        ? String(snapped)
        : snapped.toFixed(1);
    } else {
      delete next['rating'];
    }
  }

  return next;
}

/**
 * Immutably update optional café modifier fields stored in `ShopDrinkRecord.rawExtra`
 * while preserving all 26 legacy columns and any unknown extra columns untouched.
 */
export function updateShopDrinkModifiers(
  record: ShopDrinkRecord,
  patch: ShopDrinkModifierFields,
): ShopDrinkRecord {
  return {
    ...record,
    rawExtra: buildShopDrinkRawExtra(record.rawExtra, patch),
  };
}

let shopRecordSeq = 0;

/**
 * Create a clean, schema-complete 26-column `ShopDrinkRecord` ready to append
 * to `SavedWorkspaceSnapshot.shopDrinks` and round-trip losslessly through CSV/v6 JSON.
 */
export function createShopDrinkRecord(
  input: CreateShopDrinkInput,
): ShopDrinkRecord {
  shopRecordSeq++;
  const date =
    input.date && input.date.trim()
      ? input.date.trim()
      : new Date().toISOString().slice(0, 10);
  const compactDate = date.replace(/[^0-9]/g, '').slice(0, 8) || '00000000';
  const rowId =
    input.id && input.id.trim()
      ? input.id.trim()
      : `drink-${compactDate}-${shopRecordSeq}`;

  const price =
    input.price !== undefined && Number.isFinite(input.price) && input.price >= 0
      ? Number(input.price.toFixed(2))
      : undefined;

  const beansStr =
    input.beans !== undefined && String(input.beans).trim() !== ''
      ? String(input.beans).trim()
      : '';

  const extraShotsStr =
    input.extraShots !== undefined && String(input.extraShots).trim() !== ''
      ? String(input.extraShots).trim()
      : '';

  const sizeStr = (input.size ?? '').trim();
  const explicitAmount =
    input.amount !== undefined && String(input.amount).trim() !== ''
      ? String(input.amount).trim()
      : '';
  const resolvedSize = resolveShopSizeSpec(sizeStr);
  const amountStr =
    explicitAmount ||
    (resolvedSize && resolvedSize.amount !== null
      ? String(resolvedSize.amount)
      : '');
  const unitStr = (input.unit ?? resolvedSize?.unit ?? 'oz').trim() || 'oz';

  // Accept canonical flavors AND freeform custom flavor/modifier strings cleanly
  const baseFlavor = (input.flavor ?? '').trim();
  const customFlavor = (input.customFlavor ?? '').trim();
  let flavorStr = baseFlavor;
  if (customFlavor) {
    if (
      !baseFlavor ||
      baseFlavor.toLowerCase() === 'other' ||
      baseFlavor.toLowerCase() === 'none'
    ) {
      flavorStr = customFlavor;
    } else if (!baseFlavor.toLowerCase().includes(customFlavor.toLowerCase())) {
      flavorStr = `${baseFlavor}, ${customFlavor}`;
    }
  }

  return {
    row: rowId,
    date,
    shop: input.shop.trim(),
    city: (input.city ?? '').trim(),
    region: (input.region ?? '').trim(),
    country: (input.country ?? '').trim(),
    drink: input.drink.trim(),
    menuName: (input.menuName ?? '').trim(),
    hotOrIced: (input.hotOrIced ?? 'Hot').trim() || 'Hot',
    size: sizeStr,
    amount: amountStr,
    unit: unitStr,
    currency: (input.currency ?? '$').trim() || '$',
    price,
    overall: (input.overall ?? '').trim(),
    beans: beansStr,
    orderAgain: (input.orderAgain ?? '').trim(),
    worthThePrice: (input.worthThePrice ?? '').trim(),
    favorite: input.favorite ? 'yes' : '',
    notes: (input.notes ?? '').trim(),
    milk: (input.milk ?? '').trim(),
    extraShots: extraShotsStr,
    flavor: flavorStr,
    howOrdered: (input.howOrdered ?? '').trim(),
    strength: (input.strength ?? '').trim(),
    sweetness: (input.sweetness ?? '').trim(),
    rawExtra: buildShopDrinkRawExtra(input.rawExtra, input),
  };
}

/**
 * Immutably toggle a shop drink's `favorite` flag while preserving the `home` row
 * and every untouched drink record's exact raw CSV cells.
 */
export function toggleShopDrinkFavorite(
  shopDrinks: readonly ShopDrinkRecord[],
  drinkId: string,
): ShopDrinkRecord[] {
  const target = drinkId.trim();
  if (!target) return [...shopDrinks];

  return shopDrinks.map((d, idx) => {
    if (isShopHomeRow(d)) return d;
    if (getShopDrinkId(d, idx) !== target && d.row.trim() !== target) {
      return d;
    }
    const nextFav = isShopDrinkFavorite(d) ? '' : 'yes';
    return {
      ...d,
      favorite: nextFav,
    };
  });
}

/**
 * Immutably delete a shop drink by ID. NEVER removes the special `home` location row.
 */
export function deleteShopDrink(
  shopDrinks: readonly ShopDrinkRecord[],
  drinkId: string,
): ShopDrinkRecord[] {
  const target = drinkId.trim();
  if (!target || target.toLowerCase() === 'home') return [...shopDrinks];

  return shopDrinks.filter((d, idx) => {
    if (isShopHomeRow(d)) return true;
    return getShopDrinkId(d, idx) !== target && d.row.trim() !== target;
  });
}

/**
 * Filter & search logged café drinks (automatically excluding the `home` location row),
 * sorted newest-first.
 */
export function filterShopDrinks(
  shopDrinks: readonly ShopDrinkRecord[],
  query = '',
  tab: 'drinks' | 'favorites' = 'drinks',
): ShopDrinkRecord[] {
  const normQuery = normalizeCoffeeSearchText(query);
  const tokens = normQuery ? normQuery.split(/\s+/).filter(Boolean) : [];

  return shopDrinks
    .filter((d) => {
      if (isShopHomeRow(d)) return false;
      if (tab === 'favorites' && !isShopDrinkFavorite(d)) return false;
      if (tokens.length === 0) return true;

      const extraTokens = Object.values(d.rawExtra);
      if (d.rawExtra['sugar_free']?.toLowerCase() === 'yes') {
        extraTokens.push('sugar-free', 'sugar free', 'sugarfree');
      }

      const haystack = expandCoffeeSearchField(
        [
          d.shop,
          d.drink,
          d.menuName,
          d.beans,
          d.city,
          d.region,
          d.country,
          d.hotOrIced,
          d.size,
          d.milk,
          d.flavor,
          d.howOrdered,
          d.strength,
          d.sweetness,
          d.overall,
          d.notes,
          ...extraTokens,
        ].join(' '),
      );

      return tokens.every((tok) => haystack.includes(tok));
    })
    .sort((a, b) => {
      const da = a.date.trim();
      const db = b.date.trim();
      if (da !== db) return db.localeCompare(da);
      return b.row.localeCompare(a.row);
    });
}
