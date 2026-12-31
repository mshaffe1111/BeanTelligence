/**
 * Household-Proof Shelf Status (`'active' | 'low' | 'freezer' | 'finished'`)
 * & Spouse-Proof True Coffee Spend Ledger (`BT-187`).
 *
 * Key Data-Integrity Laws:
 *   1. Spouse-Proof Cost Per Cup (`computeBagCostPerCup`):
 *      ALWAYS `price * (doseG / purchasedWeightG)` (e.g. `$24 * 18g / 340g = $1.27/cup`),
 *      NEVER `price / loggedBrewCount` (which wildly overstates cost when a family member
 *      brews unlogged cups from the same bag!).
 *   2. Zero Double-Counting (`computeCoffeeSpendSummary`):
 *      Deduplicates `priceBags` (`prices_csv`) against `coffees` (`bag.price`) by normalized
 *      `(roaster, coffeeName)` identity so bags saved in both tables are never counted twice,
 *      while excluding the `'home'` location seed row from `shopDrinks`.
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import {
  ALL_SHELF_STORAGE_STATUSES,
  type CoffeeBag,
  type CoffeeSpendSummary,
  type PriceBagRecord,
  type ShelfStorageStatus,
  type ShopDrinkRecord,
} from '../contracts';
import { normalizeCoffeeIdentityKey } from '../storage/schema';

export const SHELF_STORAGE_STATUS_LABELS: Record<ShelfStorageStatus, string> = {
  active: 'On Counter',
  low: 'Running Low',
  freezer: 'In Freezer',
  finished: 'All Out',
};

const VALID_SHELF_STATUS_SET: ReadonlySet<string> = new Set<string>(
  ALL_SHELF_STORAGE_STATUSES,
);

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function isShelfStorageStatus(
  value: unknown,
): value is ShelfStorageStatus {
  return typeof value === 'string' && VALID_SHELF_STATUS_SET.has(value);
}

export function resolveCurrencySymbol(raw?: string | null): string {
  const clean = (raw ?? '').trim();
  if (!clean) return '$';
  const upper = clean.toUpperCase();
  if (upper === 'USD' || upper === 'CAD' || upper === 'AUD' || upper === '$') {
    return '$';
  }
  if (upper === 'EUR' || upper === '€') return '€';
  if (upper === 'GBP' || upper === '£') return '£';
  if (upper === 'JPY' || upper === '¥') return '¥';
  return clean;
}

/**
 * Convert a purchased bag size (`g`, `oz`, `lb`, `kg`) to exact grams.
 */
export function convertBagSizeToGrams(
  bagSize: number | undefined | null,
  sizeUnit?: string | null,
): number | null {
  if (typeof bagSize !== 'number' || !Number.isFinite(bagSize) || bagSize <= 0) {
    return null;
  }
  const unit = (sizeUnit ?? 'g').trim().toLowerCase();
  if (unit === 'oz' || unit === 'ounce' || unit === 'ounces') {
    return Number((bagSize * 28.349523125).toFixed(1));
  }
  if (unit === 'lb' || unit === 'lbs' || unit === 'pound' || unit === 'pounds') {
    return Number((bagSize * 453.59237).toFixed(1));
  }
  if (unit === 'kg' || unit === 'kilogram' || unit === 'kilograms') {
    return Number((bagSize * 1000).toFixed(1));
  }
  return Number(bagSize.toFixed(1));
}

/**
 * Household-proof bag status resolver (`'active' | 'low' | 'freezer' | 'finished'`).
 * Honors explicit user 1-tap override (`Running Low` / `All Out`) even when modeled
 * `remainingG` looks full because unlogged household cups were brewed.
 */
export function resolveHouseholdShelfStatus(
  bag: Pick<CoffeeBag, 'finished' | 'isFrozen' | 'remainingG'>,
  options: {
    readonly explicitStatus?: ShelfStorageStatus | string | null;
    readonly remainingGrams?: number | null;
    readonly lowThresholdG?: number;
  } = {},
): ShelfStorageStatus {
  if (isShelfStorageStatus(options.explicitStatus)) {
    return options.explicitStatus;
  }
  if (bag.finished) return 'finished';
  if (bag.isFrozen) return 'freezer';

  const rem =
    options.remainingGrams !== undefined
      ? options.remainingGrams
      : bag.remainingG;
  const lowThreshold =
    options.lowThresholdG !== undefined &&
    Number.isFinite(options.lowThresholdG) &&
    options.lowThresholdG > 0
      ? options.lowThresholdG
      : 45;

  if (typeof rem === 'number' && Number.isFinite(rem)) {
    if (rem <= 0) return 'finished';
    if (rem <= lowThreshold) return 'low';
  }
  return 'active';
}

/**
 * Spouse-proof Cost Per Cup (`BT-187`):
 * Strictly `price * (doseG / purchasedWeightG)` — NEVER `price / loggedBrewCount`.
 */
export function computeBagCostPerCup(
  price: number | null | undefined,
  purchasedWeightG: number | null | undefined,
  doseG = 18,
): number | null {
  if (
    typeof price !== 'number' ||
    !Number.isFinite(price) ||
    price <= 0 ||
    typeof purchasedWeightG !== 'number' ||
    !Number.isFinite(purchasedWeightG) ||
    purchasedWeightG <= 0
  ) {
    return null;
  }
  const safeDoseG =
    typeof doseG === 'number' && Number.isFinite(doseG) && doseG > 0
      ? doseG
      : 18;
  return round2(price * (safeDoseG / purchasedWeightG));
}

function extractYearMonth(rawDate?: string | null): string | null {
  if (!rawDate) return null;
  const m = rawDate.trim().match(/^(\d{4})-(\d{2})/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (year < 1990 || year > 2100 || month < 1 || month > 12) return null;
  return `${m[1]}-${m[2]}`;
}

function formatYearMonthLabel(ym: string, currentYm: string): string {
  if (ym === currentYm) return 'This Month';
  const [y, m] = ym.split('-');
  const idx = Number(m) - 1;
  const name = SHORT_MONTH_NAMES[idx];
  return name && y ? `${name} ${y}` : ym;
}

export interface ComputeCoffeeSpendInput {
  readonly coffees?: readonly CoffeeBag[];
  readonly priceBags?: readonly PriceBagRecord[];
  readonly shopDrinks?: readonly ShopDrinkRecord[];
  /** Reference ISO date (`YYYY-MM-DD`) for deterministic monthly spend rollups. */
  readonly referenceDateIso?: string;
  /** Standard home cup dose in grams used for `avgHomeCostPerCup` (default `18g`). */
  readonly standardDoseG?: number;
}

/**
 * Compute deduplicated Home Bean + Independent Café spend ledger (`BT-187`).
 */
export function computeCoffeeSpendSummary(
  input: ComputeCoffeeSpendInput = {},
): CoffeeSpendSummary {
  const coffees = input.coffees ?? [];
  const priceBags = input.priceBags ?? [];
  const shopDrinks = input.shopDrinks ?? [];
  const standardDoseG =
    typeof input.standardDoseG === 'number' &&
    Number.isFinite(input.standardDoseG) &&
    input.standardDoseG > 0
      ? input.standardDoseG
      : 18;

  const refYm =
    extractYearMonth(input.referenceDateIso) ??
    new Date().toISOString().slice(0, 7);

  interface PricedBeanEntry {
    readonly price: number;
    readonly weightG: number;
    readonly doseG: number;
    readonly ym: string | null;
    readonly currency?: string;
  }

  const beanEntries: PricedBeanEntry[] = [];
  const seenIdentityKeysFromPriceCsv = new Set<string>();
  const currencyCounts = new Map<string, number>();

  const bumpCurrency = (raw?: string) => {
    const sym = resolveCurrencySymbol(raw);
    currencyCounts.set(sym, (currencyCounts.get(sym) ?? 0) + 1);
  };

  // 1. Primary purchase ledger: `priceBags` (`prices_csv`)
  for (const pb of priceBags) {
    if (
      typeof pb.bagPrice !== 'number' ||
      !Number.isFinite(pb.bagPrice) ||
      pb.bagPrice <= 0
    ) {
      continue;
    }
    const idKey = normalizeCoffeeIdentityKey(pb.roaster, pb.coffee);
    if (idKey !== '||') {
      seenIdentityKeysFromPriceCsv.add(idKey);
    }
    const parsedWeightG = convertBagSizeToGrams(pb.bagSize, pb.sizeUnit) ?? 340;
    const entryDoseG =
      typeof pb.doseG === 'number' && Number.isFinite(pb.doseG) && pb.doseG > 0
        ? pb.doseG
        : standardDoseG;
    const ym = extractYearMonth(pb.date) ?? extractYearMonth(pb.roastDate);
    if (pb.currency) bumpCurrency(pb.currency);
    beanEntries.push({
      price: pb.bagPrice,
      weightG: parsedWeightG,
      doseG: entryDoseG,
      ym,
      currency: pb.currency,
    });
  }

  // 2. Shelf bags with `bag.price > 0` NOT already accounted for in `priceBags` (zero double-counting!)
  const seenShelfIds = new Set<string>();
  for (const bag of coffees) {
    if (
      typeof bag.price !== 'number' ||
      !Number.isFinite(bag.price) ||
      bag.price <= 0
    ) {
      continue;
    }
    const idKey = normalizeCoffeeIdentityKey(bag.roaster, bag.name);
    if (idKey !== '||' && seenIdentityKeysFromPriceCsv.has(idKey)) {
      continue;
    }
    const dedupKey = idKey !== '||' ? idKey : bag.coffeeId || bag.id;
    if (seenShelfIds.has(dedupKey)) continue;
    seenShelfIds.add(dedupKey);

    const weightG =
      typeof bag.bagWeightG === 'number' &&
      Number.isFinite(bag.bagWeightG) &&
      bag.bagWeightG > 0
        ? bag.bagWeightG
        : 340;
    const ym =
      extractYearMonth(bag.purchaseDate) ??
      extractYearMonth(bag.roastDate) ??
      extractYearMonth(bag.createdAt) ??
      extractYearMonth(bag.lastBrewedAt);
    if (bag.currency) bumpCurrency(bag.currency);
    beanEntries.push({
      price: bag.price,
      weightG,
      doseG: standardDoseG,
      ym,
      currency: bag.currency,
    });
  }

  // 3. Independent Café visits (`shopDrinks`, excluding the `row === 'home'` location seed)
  let cafeVisitCount = 0;
  let pricedCafeCount = 0;
  let allTimeCafeSpendRaw = 0;
  let thisMonthCafeSpendRaw = 0;
  const spendByYm = new Map<string, number>();

  for (const drink of shopDrinks) {
    if ((drink.row ?? '').trim().toLowerCase() === 'home') continue;
    if (!drink.shop?.trim() && !drink.drink?.trim()) continue;
    cafeVisitCount++;
    if (drink.currency) bumpCurrency(drink.currency);

    if (
      typeof drink.price === 'number' &&
      Number.isFinite(drink.price) &&
      drink.price > 0
    ) {
      pricedCafeCount++;
      allTimeCafeSpendRaw += drink.price;
      const ym = extractYearMonth(drink.date);
      if (ym === refYm) {
        thisMonthCafeSpendRaw += drink.price;
      }
      if (ym) {
        spendByYm.set(ym, (spendByYm.get(ym) ?? 0) + drink.price);
      }
    }
  }

  let allTimeBeansSpendRaw = 0;
  let thisMonthBeansSpendRaw = 0;
  let costPerCupSum = 0;
  let costPerCupCount = 0;

  for (const entry of beanEntries) {
    allTimeBeansSpendRaw += entry.price;
    if (entry.ym === refYm) {
      thisMonthBeansSpendRaw += entry.price;
    }
    if (entry.ym) {
      spendByYm.set(entry.ym, (spendByYm.get(entry.ym) ?? 0) + entry.price);
    }
    const cpc = computeBagCostPerCup(entry.price, entry.weightG, entry.doseG);
    if (cpc !== null) {
      costPerCupSum += cpc;
      costPerCupCount++;
    }
  }

  let currencySymbol = '$';
  let bestCurrCount = 0;
  for (const [sym, cnt] of currencyCounts.entries()) {
    if (cnt > bestCurrCount) {
      bestCurrCount = cnt;
      currencySymbol = sym;
    }
  }

  const thisMonthBeansSpend = round2(thisMonthBeansSpendRaw);
  const thisMonthCafeSpend = round2(thisMonthCafeSpendRaw);
  const thisMonthTotalSpend = round2(
    thisMonthBeansSpendRaw + thisMonthCafeSpendRaw,
  );
  const allTimeBeansSpend = round2(allTimeBeansSpendRaw);
  const allTimeCafeSpend = round2(allTimeCafeSpendRaw);
  const allTimeTotalSpend = round2(
    allTimeBeansSpendRaw + allTimeCafeSpendRaw,
  );

  const sortedActiveYms = [...spendByYm.keys()].sort();
  const latestNonZeroYm =
    thisMonthTotalSpend > 0
      ? refYm
      : (sortedActiveYms[sortedActiveYms.length - 1] ?? refYm);

  return {
    currencySymbol,
    thisMonthBeansSpend,
    thisMonthCafeSpend,
    thisMonthTotalSpend,
    activeMonthKey: latestNonZeroYm,
    activeMonthLabel: formatYearMonthLabel(latestNonZeroYm, refYm),
    allTimeBeansSpend,
    allTimeCafeSpend,
    allTimeTotalSpend,
    pricedBagCount: beanEntries.length,
    cafeVisitCount,
    avgHomeCostPerCup:
      costPerCupCount > 0 ? round2(costPerCupSum / costPerCupCount) : null,
    avgCafeDrinkCost:
      pricedCafeCount > 0 ? round2(allTimeCafeSpendRaw / pricedCafeCount) : null,
  };
}
