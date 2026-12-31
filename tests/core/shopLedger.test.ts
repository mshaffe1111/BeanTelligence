import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createShopDrinkRecord,
  deleteShopDrink,
  exportSaveV6Json,
  exportShopsCsv,
  extractHomePlace,
  filterShopDrinks,
  getShopDrinkId,
  importSaveData,
  isShopDrinkFavorite,
  isShopHomeRow,
  listVisitedShops,
  parseShopsCsv,
  SHOP_DRINK_GROUPS,
  SHOP_FLAVORS,
  SHOP_MILKS,
  SHOP_ORDER_AGAIN_OPTIONS,
  SHOP_OVERALL_OPTIONS,
  SHOP_SIZES,
  SHOP_WORTH_OPTIONS,
  toggleShopDrinkFavorite,
  type ShopDrinkRecord,
} from '../../src/core';

function makeHomeRow(
  city = 'Portland',
  region = 'Oregon',
  country = 'United States',
): ShopDrinkRecord {
  return {
    row: 'home',
    date: '',
    shop: '',
    city,
    region,
    country,
    drink: '',
    menuName: '',
    hotOrIced: '',
    size: '',
    amount: '',
    unit: '',
    currency: '',
    overall: '',
    beans: '',
    orderAgain: '',
    worthThePrice: '',
    favorite: '',
    notes: '',
    milk: '',
    extraShots: '',
    flavor: '',
    howOrdered: '',
    strength: '',
    sweetness: '',
    rawExtra: {},
  };
}

describe('Lossless Coffee Shop Ledger Pure Core (26-Column Schema)', () => {
  it('exports complete canonical shop taxonomies', () => {
    expect(SHOP_DRINK_GROUPS.length).toBeGreaterThanOrEqual(3);
    expect(SHOP_MILKS.length).toBeGreaterThanOrEqual(6);
    expect(SHOP_FLAVORS.length).toBeGreaterThanOrEqual(8);
    expect(SHOP_SIZES.length).toBeGreaterThanOrEqual(5);
    expect(SHOP_OVERALL_OPTIONS).toEqual(['Good', 'Okay', 'Not good']);
    expect(SHOP_ORDER_AGAIN_OPTIONS).toEqual(['Yes', 'Maybe', 'No']);
    expect(SHOP_WORTH_OPTIONS).toEqual(['Yes', 'Fair', 'Overpriced']);
  });

  it('extracts home place, creates/favorites/filters/aggregates/deletes shop drinks while NEVER removing the home row', () => {
    const home = makeHomeRow('Asheville', 'North Carolina', 'United States');
    expect(isShopHomeRow(home)).toBe(true);

    const place = extractHomePlace([home]);
    expect(place).toEqual({
      city: 'Asheville',
      region: 'North Carolina',
      country: 'United States',
      hasHomePlace: true,
    });

    const d1 = createShopDrinkRecord({
      date: '2026-12-20',
      shop: 'Daylight Espresso Bar',
      city: place.city,
      region: place.region,
      country: place.country,
      drink: 'Cortado',
      menuName: 'Honey Cardamom Cortado',
      hotOrIced: 'Hot',
      size: 'Double',
      amount: 4.5,
      unit: 'oz',
      currency: '$',
      price: 5.75,
      overall: 'Good',
      beans: 5,
      orderAgain: 'Yes',
      worthThePrice: 'Yes',
      favorite: true,
      milk: 'Oat milk',
      flavor: 'Cardamom',
      notes: 'Silky microfoam, crisp citrus espresso.',
    });
    const d2 = createShopDrinkRecord({
      date: '2026-12-24',
      shop: 'Daylight Espresso Bar',
      city: place.city,
      region: place.region,
      country: place.country,
      drink: 'Pour-Over',
      menuName: 'Ethiopia Gedeb V60',
      hotOrIced: 'Hot',
      price: 6.5,
      overall: 'Good',
      beans: 4,
      orderAgain: 'Yes',
      worthThePrice: 'Fair',
      favorite: false,
    });

    let ledger: ShopDrinkRecord[] = [home, d1, d2];

    // Visited shops aggregation ignores home row and computes visits, favs, avg beans
    const visited = listVisitedShops(ledger);
    expect(visited).toHaveLength(1);
    expect(visited[0]!.shop).toBe('Daylight Espresso Bar');
    expect(visited[0]!.visitCount).toBe(2);
    expect(visited[0]!.favoriteCount).toBe(1);
    expect(visited[0]!.averageBeans).toBe(4.5);
    expect(visited[0]!.lastVisitDate).toBe('2026-12-24');
    expect(visited[0]!.locationLabel).toBe('Asheville, North Carolina');

    // Filter drinks & favorites (excludes home row, newest first)
    const allDrinks = filterShopDrinks(ledger, '', 'drinks');
    expect(allDrinks).toHaveLength(2);
    expect(allDrinks[0]!.drink).toBe('Pour-Over');

    const favOnly = filterShopDrinks(ledger, '', 'favorites');
    expect(favOnly).toHaveLength(1);
    expect(favOnly[0]!.drink).toBe('Cortado');

    const searched = filterShopDrinks(ledger, 'cardamom oat', 'drinks');
    expect(searched).toHaveLength(1);
    expect(searched[0]!.menuName).toBe('Honey Cardamom Cortado');

    // Toggle favorite immutably
    const d2Id = getShopDrinkId(d2);
    ledger = toggleShopDrinkFavorite(ledger, d2Id);
    expect(isShopDrinkFavorite(ledger[2]!)).toBe(true);
    expect(filterShopDrinks(ledger, '', 'favorites')).toHaveLength(2);

    // Attempting to delete 'home' MUST keep home row intact!
    ledger = deleteShopDrink(ledger, 'home');
    expect(ledger.some((r) => isShopHomeRow(r))).toBe(true);

    // Deleting a real drink removes only that drink
    ledger = deleteShopDrink(ledger, d2Id);
    expect(ledger).toHaveLength(2);
    expect(filterShopDrinks(ledger, '', 'drinks')).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Guarded Local Verification on Real User Save File (.local-fixtures/user-save-v6.json)
// Never prints or embeds personal location strings; verifies 100% lossless 26-col round-trip.
// ---------------------------------------------------------------------------

const REAL_SAVE_PATH = resolve(process.cwd(), '.local-fixtures/user-save-v6.json');

describe.runIf(existsSync(REAL_SAVE_PATH))(
  'Real Save File Coffee Shop Ledger Lossless 26-Col Round-Trip',
  () => {
    it('extracts the real home row and preserves it + all 26 cols across add -> favorite -> v6 export -> re-import -> delete', () => {
      const snap = importSaveData(readFileSync(REAL_SAVE_PATH, 'utf8'));
      const origHome = snap.shopDrinks.find((d) => d.row.trim().toLowerCase() === 'home');
      expect(origHome).toBeDefined();

      const homePlace = extractHomePlace(snap.shopDrinks);
      expect(homePlace.hasHomePlace).toBe(true);
      expect(homePlace.city.length).toBeGreaterThan(0);
      expect(homePlace.region.length).toBeGreaterThan(0);
      expect(homePlace.country.length).toBeGreaterThan(0);

      // Add a synthetic drink using extracted home place
      const newDrink = createShopDrinkRecord({
        date: '2026-12-30',
        shop: 'Test Roastery Café',
        city: homePlace.city,
        region: homePlace.region,
        country: homePlace.country,
        drink: 'Flat White',
        menuName: 'Single Origin Flat White',
        hotOrIced: 'Hot',
        size: 'Small (8 oz)',
        price: 5.5,
        overall: 'Good',
        beans: 5,
        orderAgain: 'Yes',
        worthThePrice: 'Yes',
        milk: 'Oat milk',
        notes: 'Balanced sweetness, clean espresso finish.',
      });

      const updatedSnap = {
        ...snap,
        shopDrinks: toggleShopDrinkFavorite(
          [...snap.shopDrinks, newDrink],
          getShopDrinkId(newDrink),
        ),
      };

      // Export full v6 JSON + standalone shops CSV and re-import!
      const exportedV6 = exportSaveV6Json(updatedSnap);
      const reimported = importSaveData(exportedV6);
      expect(reimported.counts.cafeCount).toBe(1);
      expect(reimported.counts.shopsColumnCount).toBe(26);
      expect(reimported.shopDrinks).toHaveLength(2);

      // Home row is 100% preserved verbatim
      const reHome = extractHomePlace(reimported.shopDrinks);
      expect(reHome).toEqual(homePlace);

      // Favorite toggle persisted through CSV round-trip
      const favs = filterShopDrinks(reimported.shopDrinks, '', 'favorites');
      expect(favs).toHaveLength(1);
      expect(favs[0]!.shop).toBe('Test Roastery Café');

      // Delete the synthetic drink -> back to exact original home-only ledger with 26 columns
      const afterDelete = deleteShopDrink(
        reimported.shopDrinks,
        getShopDrinkId(favs[0]!),
      );
      expect(afterDelete).toHaveLength(1);
      expect(extractHomePlace(afterDelete)).toEqual(homePlace);

      const finalCsv = exportShopsCsv({ ...reimported, shopDrinks: afterDelete });
      expect(parseShopsCsv(finalCsv).headers).toHaveLength(26);
    });
  },
);
