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
  resolveShopSizeSpec,
  serializeShopsCsv,
  SHOP_DRINK_GROUPS,
  SHOP_FLAVORS,
  SHOP_MILKS,
  SHOP_ORDER_AGAIN_OPTIONS,
  SHOP_OVERALL_OPTIONS,
  SHOP_SIZE_SPECS,
  SHOP_SIZES,
  SHOP_WORTH_OPTIONS,
  toggleShopDrinkFavorite,
  updateShopDrinkModifiers,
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

  it('BT-089: supports specialty café sizes (4/6/24 oz, Triple, Quad, 14 oz), optional lossless rawExtra modifiers, search, and byte-identical 26-col legacy CSV', () => {
    // 1. Expanded SHOP_SIZE_SPECS & resolveShopSizeSpec coverage
    const labels = SHOP_SIZE_SPECS.map((s) => s.label);
    for (const required of ['4 oz', '6 oz', 'Small (8 oz)', 'Medium (12 oz)', 'Large (16 oz)', 'Extra Large (20 oz)', '24 oz', 'Single', 'Double', 'Triple', 'Quad', 'Custom']) {
      expect(labels).toContain(required);
    }
    expect(resolveShopSizeSpec('4 oz')).toEqual({ label: '4 oz', amount: 4, unit: 'oz' });
    expect(resolveShopSizeSpec('6 oz')).toEqual({ label: '6 oz', amount: 6, unit: 'oz' });
    expect(resolveShopSizeSpec('24 oz')).toEqual({ label: '24 oz', amount: 24, unit: 'oz' });
    expect(resolveShopSizeSpec('Triple')).toEqual({ label: 'Triple', amount: 3, unit: 'oz' });
    expect(resolveShopSizeSpec('Quad')).toEqual({ label: 'Quad', amount: 4, unit: 'oz' });
    expect(resolveShopSizeSpec('14 oz')).toEqual({ label: '14 oz', amount: 14, unit: 'oz' });
    expect(resolveShopSizeSpec('Small (8 oz)')).toEqual({ label: 'Small (8 oz)', amount: 8, unit: 'oz' });

    // 2. Legacy 26-column user rows stay 100% byte-identical with ZERO spurious columns when modifiers are absent
    const home = makeHomeRow('Seattle', 'Washington', 'United States');
    const legacyDrink = createShopDrinkRecord({
      id: 'legacy-1',
      date: '2026-12-28',
      shop: 'Classic Espresso Bar',
      drink: 'Cortado',
      size: '4 oz',
      price: 4.75,
    });
    expect(legacyDrink.amount).toBe('4');
    expect(legacyDrink.rawExtra).toEqual({});
    const legacyCsv1 = serializeShopsCsv([home, legacyDrink]);
    const parsedLegacy = parseShopsCsv(legacyCsv1);
    expect(parsedLegacy.headers).toHaveLength(26);
    expect(serializeShopsCsv(parsedLegacy.shopDrinks, parsedLegacy.headers)).toBe(legacyCsv1);

    // 3. Full BT-089 modifiers survive serializeShopsCsv -> parseShopsCsv 100% losslessly
    const modDrink = createShopDrinkRecord({
      id: 'mod-1',
      date: '2026-12-30',
      shop: 'Third Wave Bar',
      drink: 'Cortado',
      menuName: 'Decaf Oat Cortado',
      hotOrIced: 'Hot',
      size: '6 oz',
      price: 5.5,
      milk: 'Oat',
      caffeine: 'Ristretto Pull',
      iceLevel: 'Light Ice',
      serveTemp: 'Extra Hot',
      foam: 'Extra Dry',
      sugarFree: true,
      sweetnessLevel: 'Half-Sweet',
      sweetener: 'Stevia',
      rating: 4.4, // snaps cleanly to 4.5!
    });
    expect(modDrink.amount).toBe('6');
    expect(modDrink.rawExtra).toEqual({
      caffeine: 'Ristretto Pull',
      ice_level: 'Light Ice',
      serve_temp: 'Extra Hot',
      foam: 'Extra Dry',
      sugar_free: 'yes',
      sweetness_level: 'Half-Sweet',
      sweetener: 'Stevia',
      rating: '4.5',
    });

    // CSV round-trip preserves every modifier key & value
    const modCsv = serializeShopsCsv([home, modDrink]);
    const reParsed = parseShopsCsv(modCsv);
    expect(reParsed.shopDrinks).toHaveLength(2);
    expect(reParsed.shopDrinks[1]!.rawExtra).toEqual(modDrink.rawExtra);

    // Search haystack matches rawExtra modifiers (caffeine, sugar-free, rating, sweetener)
    expect(filterShopDrinks(reParsed.shopDrinks, 'ristretto sugar-free stevia', 'drinks')).toHaveLength(1);
    expect(filterShopDrinks(reParsed.shopDrinks, '4.5', 'drinks')).toHaveLength(1);

    // Updating modifiers preserves unknown custom extra keys and deletes cleared fields cleanly
    const withCustomExtra: ShopDrinkRecord = {
      ...reParsed.shopDrinks[1]!,
      rawExtra: { ...reParsed.shopDrinks[1]!.rawExtra, barista_initials: 'MK' },
    };
    const updated = updateShopDrinkModifiers(withCustomExtra, {
      caffeine: 'Decaf',
      sugarFree: false,
      rating: 5,
    });
    expect(updated.rawExtra['caffeine']).toBe('Decaf');
    expect(updated.rawExtra['sugar_free']).toBeUndefined();
    expect(updated.rawExtra['rating']).toBe('5');
    expect(updated.rawExtra['barista_initials']).toBe('MK');
  });

  it('S7-M4: filterShopDrinks folds diacritics and coffee synonyms (Cà Phê / caphe / cafe / sua da, Pour-Over / pourover, Gesha / Geisha, sugarfree, halfcaf)', () => {
    const home = makeHomeRow('Austin', 'Texas', 'United States');
    const vnDrink = createShopDrinkRecord({
      id: 'vn-1',
      date: '2026-12-29',
      shop: 'Cà Phê Sài Gòn',
      drink: 'Cà Phê Sữa Đá',
      menuName: 'Iced Phin Cà Phê Sữa Đá',
      hotOrIced: 'Iced',
      price: 6.0,
    });
    const pourOverDrink = createShopDrinkRecord({
      id: 'po-1',
      date: '2026-12-30',
      shop: 'Café Paraíso',
      drink: 'Pour-Over',
      menuName: 'Colombia Finca El Paraíso Gesha',
      hotOrIced: 'Hot',
      caffeine: 'Half-Caf',
      sugarFree: true,
      price: 9.5,
    });

    const ledger = [home, vnDrink, pourOverDrink];

    expect(filterShopDrinks(ledger, 'ca phe')).toHaveLength(1);
    expect(filterShopDrinks(ledger, 'caphe')).toHaveLength(1);
    expect(filterShopDrinks(ledger, 'sua da')).toHaveLength(1);
    expect(filterShopDrinks(ledger, 'sai gon cafe')).toHaveLength(1);

    expect(filterShopDrinks(ledger, 'pourover')).toHaveLength(1);
    expect(filterShopDrinks(ledger, 'pour over')).toHaveLength(1);
    expect(filterShopDrinks(ledger, 'geisha paraiso')).toHaveLength(1);
    expect(filterShopDrinks(ledger, 'columbia gesha')).toHaveLength(1);
    expect(filterShopDrinks(ledger, 'halfcaf sugarfree')).toHaveLength(1);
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
