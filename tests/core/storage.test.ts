import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildCoffeeShelf,
  crc32Hex,
  detectSaveFormat,
  exportHistoryCsv,
  exportMultiPartBackup,
  exportNb1BackupCode,
  exportPricesCsv,
  exportSaveV6Json,
  exportShopsCsv,
  HISTORY_BUILD_145_COLUMNS,
  HISTORY_CANONICAL_COLUMNS,
  importFromKeyValueMap,
  importSaveData,
  parseCsv,
  parseCsvObjects,
  parseHistoryCsv,
  parsePricesCsv,
  parseShopsCsv,
  PRICES_BUILD_145_COLUMNS,
  PRICES_CANONICAL_COLUMNS,
  serializeCsv,
  serializeHistoryCsv,
  SHOPS_CANONICAL_COLUMNS,
  STORAGE_KEYS,
} from '../../src/core/storage';

// ---------------------------------------------------------------------------
// Anonymized Synthetic Fixtures (Zero Personal Data)
// ---------------------------------------------------------------------------

function makeSyntheticHistoryCsv(
  columns: readonly string[],
  rows: Record<string, string>[],
): string {
  return serializeCsv(columns, rows, { bom: true, lineEnding: '\r\n' });
}

function makeSyntheticV6Save(): string {
  const historyRows: Record<string, string>[] = [
    {
      schema_version: '6.0',
      id: 'tasting-syn-1',
      coffee_id: 'coffee-syn-1',
      saved_at: '2026-10-15T14:22:00.000Z',
      cupping_date: '2026-10-15',
      mode: 'single_cup',
      roaster: 'Apex Roasters',
      coffee_name: 'Worka Sakaro ', // intentional trailing space
      origin: 'Ethiopia ', // intentional trailing space
      process: 'Washed',
      roast_level: 'Light',
      elevation_class: 'High',
      elevation_m: '2050',
      roast_date: '2026-10-01',
      days_since_roast: '14',
      varietal: 'Heirloom',
      bag_notes: 'Jasmine\nWhite Peach\nBergamot', // multiline quoted field
      brew_method: 'Hario V60',
      brew_attempt: '1',
      brew_dose_g: '18',
      brew_water_g: '300',
      brew_ratio: '16.7',
      brew_temp_f: '205',
      brew_temp_c: '96',
      brew_grind_target_um: '620',
      brew_grind_setting: 'click 54',
      brew_time_s: '195',
      brew_actual_time_s: '198',
      brew_out_g: '264',
      brew_tds_pct: '1.38',
      brew_ey_pct: '20.24',
      brew_technique: 'pulse_4_6',
      brew_technique_detail: 'brighter taste, lighter strength, 4 pours',
      fragrance: '8',
      aroma: '8',
      flavor: '8.50', // intentional 2-decimal precision
      aftertaste: '8.25',
      acidity: '8.50',
      body: '7.75',
      sweetness: '8',
      overall: '8.50',
      total_score: '88.50',
      score_kind: 'cva_affective',
      my_rating_stars: '5',
      make_again: 'yes',
      q_smell: 'good',
      q_taste: 'good',
      q_aftertaste: 'good',
      q_acidity: 'good',
      q_sweetness: 'good',
      q_body: 'okay',
      flavors_liked: 'jasmine; peach',
      dial_locked: 'yes',
      fix_symptom: 'great',
      species: 'arabica',
      blend: 'Single origin',
      general_notes: 'Sparkling clarity as it cooled, "super clean" finish.',
      setup_json: JSON.stringify({ v: 6, level: 'new', tempUnit: 'F' }),
      recipe_adaptation_json: JSON.stringify({ v6: true, psd_d50_um: 610 }),
      cva_intensity_json: JSON.stringify({ ac: 4, sw: 4, cl: 5, pad_xy: [0.4, 0.7] }),
    },
    {
      schema_version: '2',
      id: 'tasting-syn-2',
      coffee_id: 'coffee-syn-2',
      saved_at: '2026-10-16T09:10:00.000Z',
      cupping_date: '2026-10-16',
      mode: 'quick',
      roaster: 'Summit Coffee',
      coffee_name: 'Huila Pink Bourbon',
      origin: 'Colombia',
      process: 'Honey',
      roast_level: 'Medium-light',
      elevation_class: 'High',
      elevation_m: '1750',
      varietal: 'Pink Bourbon',
      bag_notes: 'Blood orange, panela',
      brew_method: 'Philips 5500 LatteGo',
      brew_attempt: '1',
      brew_dose_g: '12',
      brew_water_g: '160',
      brew_technique: 'standard',
      score_kind: 'quick',
      my_rating_stars: '4',
      make_again: 'yes',
      fix_symptom: 'thin',
      dial_locked: '',
      general_notes: 'Nice everyday cup from super-auto.',
    },
    {
      schema_version: '6.0',
      id: 'tasting-syn-3',
      coffee_id: 'coffee-syn-3',
      saved_at: '2026-10-17T11:00:00.000Z',
      cupping_date: '2026-10-17',
      mode: 'single_cup',
      roaster: 'Peak Roastery',
      coffee_name: 'Lâm Dông Anaerobic', // Unicode diacritics test
      origin: 'Lâm Dông, Vietnam',
      process: 'Anaerobic',
      roast_level: 'Medium',
      elevation_class: 'Mid',
      elevation_m: '1480',
      bag_notes: 'Mango pulp, cocoa',
      brew_method: 'SCA cupping',
      brew_attempt: '1',
      brew_dose_g: '8.25',
      brew_water_g: '150',
      brew_ratio: '18.2',
      score_kind: 'home_1cup',
      total_score: '86.25',
      my_rating_stars: '4.5',
      dial_locked: '',
    },
  ];

  const pricesRows: Record<string, string>[] = [
    {
      coffee: 'Worka Sakaro',
      roaster: 'Apex Roasters',
      currency: '$',
      'bag price': '24',
      'bag size': '12',
      'size unit': 'oz',
      'dose (g)': '18',
      date: '2026-10-05',
      kind: 'bag',
      'roast date': '2026-10-01',
      finished: '',
      city: 'Portland',
      state: 'OR',
      'roast level': 'Light',
      rem_g: '250.5',
    },
    {
      // Uncupped bag on shelf!
      coffee: 'Uncupped Geisha Lot 9',
      roaster: 'Cloudline Coffee',
      currency: '$',
      'bag price': '38',
      'bag size': '250',
      'size unit': 'g',
      date: '2026-10-18',
      kind: 'bag',
      'roast date': '2026-10-14',
      finished: '',
      rem_g: '250',
    },
  ];

  const shopsRows: Record<string, string>[] = [
    {
      row: '1',
      city: 'Seattle',
      region: 'WA',
      country: 'US',
    },
  ];

  const prefsObj = {
    level: 'new',
    waterUnit: 'g',
    coffeeUnit: 'g',
    sound: 'voice',
    coach: 'guide',
    theme: 'light',
    tempUnit: 'F',
    elevUnit: 'ft',
    immersionBasis: 'liang',
    waterProfileKey: 'tap_hard',
    ownedBrewers: ['v60', 'kalita', 'switch', 'philips5500'],
    gear: {
      grinderKey: 'timemore-s3',
      grinderName: 'Timemore Chestnut S3',
      grinderType: 'burr',
      altitudeFt: 820,
      ownedBrewers: ['v60', 'kalita', 'switch', 'philips5500'],
      ble: { preferredBrand: 'auto', autoTare: true },
    },
    calib: { 'timemore-s3': 2 },
    customUnknownPrefFlag: 'preserve-me-123',
  };

  return JSON.stringify({
    schema: 'beantelligence-save-v6',
    version: 6,
    exportedAt: '2026-10-20T12:00:00.000Z',
    coffeeCount: 4,
    brewCount: 3,
    goldCount: 1,
    cafeCount: 0,
    hasPrefs: true,
    keys: {
      [STORAGE_KEYS.draft]: JSON.stringify({ app: 'bt', state: { step: 2 }, at: 12345 }),
      [STORAGE_KEYS.history]: makeSyntheticHistoryCsv(HISTORY_CANONICAL_COLUMNS, historyRows),
      [STORAGE_KEYS.lastBackup]: '1794906598295',
      [STORAGE_KEYS.historyRemoved]: null,
      [STORAGE_KEYS.historyEdited]: null,
      [STORAGE_KEYS.historyAdded]: '2',
      [STORAGE_KEYS.historyAddedIds]: '["tasting-syn-1"]',
      [STORAGE_KEYS.prices]: serializeCsv(PRICES_CANONICAL_COLUMNS, pricesRows, {
        bom: true,
        lineEnding: '\r\n',
      }),
      [STORAGE_KEYS.pricesChanges]: '1',
      [STORAGE_KEYS.shops]: serializeCsv(SHOPS_CANONICAL_COLUMNS, shopsRows, {
        bom: true,
        lineEnding: '\r\n',
      }),
      [STORAGE_KEYS.shopsChanges]: null,
      [STORAGE_KEYS.shopDraft]: JSON.stringify({ on: false, step: 0 }),
      [STORAGE_KEYS.every]: JSON.stringify({ at: 123, name: 'backup.txt', crcs: {} }),
      [STORAGE_KEYS.prefsMirror]: JSON.stringify(prefsObj),
      [STORAGE_KEYS.academy]: null,
      [STORAGE_KEYS.migrationMeta]: JSON.stringify({ currentSchema: '6.0' }),
      [STORAGE_KEYS.safetySnapshot]: JSON.stringify({ v: 6, keys: {} }),
      [STORAGE_KEYS.difluidAuth]: null,
    },
    extraKeys: {
      [STORAGE_KEYS.aromaKit]: JSON.stringify({ '10': true, '27': true }),
    },
  });
}

describe('CSV RFC-4180 Core Engine', () => {
  it('preserves UTF-8 BOM, CRLF, multiline quoted cells, escaped quotes, and trailing spaces', () => {
    const csv =
      '\uFEFFa,b,c\r\n"hello ""world""","line1\nline2","trailing "\r\n1,2,3';
    const parsed = parseCsv(csv);
    expect(parsed.hasBom).toBe(true);
    expect(parsed.lineEnding).toBe('\r\n');
    expect(parsed.headers).toEqual(['a', 'b', 'c']);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]).toEqual(['hello "world"', 'line1\nline2', 'trailing ']);

    const reserialized = serializeCsv(parsed.headers, parsed.rows, {
      bom: true,
      lineEnding: '\r\n',
    });
    const reparsed = parseCsv(reserialized);
    expect(reparsed.rows).toEqual(parsed.rows);
  });

  it('computes deterministic pure-TS CRC-32 hex checksums', () => {
    expect(crc32Hex('123456789')).toBe('cbf43926');
    expect(crc32Hex('Lâm Dông')).toMatch(/^[0-9a-f]{1,8}$/);
  });
});

describe('Lossless Save-File Compatibility (Synthetic Suites)', () => {
  it('validates canonical column counts (111 Build-145, 129 v6, 17/18 Prices, 26 Shops)', () => {
    expect(HISTORY_BUILD_145_COLUMNS).toHaveLength(111);
    expect(HISTORY_CANONICAL_COLUMNS).toHaveLength(129);
    expect(PRICES_BUILD_145_COLUMNS).toHaveLength(17);
    expect(PRICES_CANONICAL_COLUMNS).toHaveLength(18);
    expect(SHOPS_CANONICAL_COLUMNS).toHaveLength(26);
  });

  it('round-trips beantelligence-save-v6 JSON with 0 lost coffees, rows, columns, notes, prefs, or extraKeys', () => {
    const rawJson = makeSyntheticV6Save();
    expect(detectSaveFormat(rawJson)).toBe('v6_json');

    const snap = importSaveData(rawJson);
    expect(snap.counts.coffeeCount).toBe(4); // 3 cupped + 1 uncupped price bag
    expect(snap.counts.brewCount).toBe(3);
    expect(snap.counts.goldCount).toBe(1);
    expect(snap.counts.cafeCount).toBe(0); // location-only seed row does not count as cafe drink
    expect(snap.shopDrinks).toHaveLength(1); // but seed row IS preserved!
    expect(snap.counts.priceBagCount).toBe(2);
    expect(snap.counts.historyColumnCount).toBe(129);
    expect(snap.counts.pricesColumnCount).toBe(18);
    expect(snap.counts.shopsColumnCount).toBe(26);

    // Check legacy method preservation
    expect(snap.tastings[1]!.brew.methodId).toBe('philips5500');
    expect(snap.tastings[2]!.brew.methodId).toBe('cupping');

    // Check multiline bag notes, quotes, Unicode, unknown pref key, extraKeys
    expect(snap.tastings[0]!.coffee.bagNotesRaw).toBe('Jasmine\nWhite Peach\nBergamot');
    expect(snap.tastings[0]!.generalNotes).toContain('"super clean"');
    expect(snap.tastings[2]!.coffee.origin).toBe('Lâm Dông, Vietnam');
    expect(snap.prefs.rawPrefs['customUnknownPrefFlag']).toBe('preserve-me-123');
    expect(snap.aromaKit).toEqual({ '10': true, '27': true });

    // Export back out to v6 JSON and verify cell-for-cell equality!
    const exportedJson = exportSaveV6Json(snap);
    const reimported = importSaveData(exportedJson);
    expect(reimported.counts).toEqual(snap.counts);
    expect(reimported.historyHeaders).toEqual(snap.historyHeaders);
    expect(reimported.pricesHeaders).toEqual(snap.pricesHeaders);
    expect(reimported.shopsHeaders).toEqual(snap.shopsHeaders);

    // Verify untouched cell formatting preserved verbatim ("8.50", trailing space)
    const origParsed = parseCsvObjects(JSON.parse(rawJson).keys[STORAGE_KEYS.history]);
    const expParsed = parseCsvObjects(JSON.parse(exportedJson).keys[STORAGE_KEYS.history]);
    expect(expParsed.records).toEqual(origParsed.records);
    expect(JSON.parse(exportedJson).extraKeys).toEqual(JSON.parse(rawJson).extraKeys);
    expect(JSON.parse(exportedJson).keys[STORAGE_KEYS.draft]).toBe(
      JSON.parse(rawJson).keys[STORAGE_KEYS.draft],
    );
  });

  it('preserves unknown future columns beyond 129 AND supports legacy 111-col Build-145 CSVs', () => {
    // 111-col Build-145 standalone CSV
    const b145Csv = makeSyntheticHistoryCsv(HISTORY_BUILD_145_COLUMNS, [
      {
        schema_version: '2',
        id: 'b145-1',
        coffee_id: 'c-b145-1',
        roaster: 'Classic Roaster',
        coffee_name: 'Antigua Washed',
        origin: 'Guatemala',
        process: 'Washed',
        roast_level: 'Medium',
        brew_method: 'Chemex',
        score_kind: 'home_1cup',
        total_score: '84.75',
      },
    ]);
    expect(detectSaveFormat(b145Csv)).toBe('history_csv');
    const b145Snap = importSaveData(b145Csv);
    expect(b145Snap.historyHeaders).toHaveLength(111);
    expect(b145Snap.tastings).toHaveLength(1);
    expect(b145Snap.tastings[0]!.brew.methodId).toBe('chemex');

    // 129 + 2 unknown future columns
    const futureHeaders = [...HISTORY_CANONICAL_COLUMNS, 'future_laser_psd', 'custom_lab_note'];
    const futureCsv = makeSyntheticHistoryCsv(futureHeaders, [
      {
        schema_version: '8.0',
        id: 'fut-1',
        coffee_id: 'c-fut-1',
        roaster: 'Lab Coffee',
        coffee_name: 'Gesha Experiment',
        brew_method: 'Hario V60',
        future_laser_psd: '512.4um',
        custom_lab_note: 'Keep this column untouched!',
      },
    ]);
    const futSnap = importSaveData(futureCsv);
    expect(futSnap.historyHeaders).toHaveLength(131);
    expect(futSnap.tastings[0]!.rawExtra).toEqual({
      future_laser_psd: '512.4um',
      custom_lab_note: 'Keep this column untouched!',
    });

    // Edit one field and re-serialize: edit persists AND unknown columns stay intact
    futSnap.tastings[0]!.generalNotes = 'Updated tasting note';
    const reCsv = serializeHistoryCsv(futSnap.tastings, futSnap.historyHeaders);
    const reParsed = parseHistoryCsv(reCsv);
    expect(reParsed.headers).toHaveLength(131);
    expect(reParsed.tastings[0]!.generalNotes).toBe('Updated tasting note');
    expect(reParsed.tastings[0]!.rawExtra).toEqual({
      future_laser_psd: '512.4um',
      custom_lab_note: 'Keep this column untouched!',
    });
  });

  it('round-trips Save Everything #PART multi-part backups and NB1 portable codes cleanly', () => {
    const snap = importSaveData(makeSyntheticV6Save());

    // #PART round-trip
    const multiPart = exportMultiPartBackup(snap);
    expect(detectSaveFormat(multiPart)).toBe('multipart_txt');
    expect(multiPart).toContain('#PART history');
    expect(multiPart).toContain('#PART prices');
    expect(multiPart).toContain('#PART shops');
    expect(multiPart).toContain('#PART prefs');

    const fromPart = importSaveData(multiPart);
    expect(fromPart.counts.coffeeCount).toBe(snap.counts.coffeeCount);
    expect(fromPart.counts.brewCount).toBe(snap.counts.brewCount);
    expect(fromPart.counts.priceBagCount).toBe(snap.counts.priceBagCount);
    expect(fromPart.tastings[0]!.coffee.bagNotesRaw).toBe('Jasmine\nWhite Peach\nBergamot');
    expect(fromPart.tastings[2]!.coffee.origin).toBe('Lâm Dông, Vietnam');
    expect(fromPart.aromaKit).toEqual({ '10': true, '27': true });

    // NB1 code round-trip (with Unicode + multiline notes!)
    const nb1 = exportNb1BackupCode(snap);
    expect(detectSaveFormat(nb1)).toBe('nb1_code');
    expect(nb1.startsWith('NB1:')).toBe(true);

    const fromNb1 = importSaveData(nb1);
    expect(fromNb1.counts).toEqual(snap.counts);
    expect(fromNb1.tastings[0]!.coffee.bagNotesRaw).toBe('Jasmine\nWhite Peach\nBergamot');
    expect(fromNb1.tastings[2]!.coffee.origin).toBe('Lâm Dông, Vietnam');
    expect(fromNb1.prefs.rawPrefs['customUnknownPrefFlag']).toBe('preserve-me-123');
  });

  it('imports standalone Prices CSV, Shops CSV, and localStorage key-value map', () => {
    const snap = importSaveData(makeSyntheticV6Save());
    const pricesCsv = exportPricesCsv(snap);
    expect(detectSaveFormat(pricesCsv)).toBe('prices_csv');
    const fromPrices = importSaveData(pricesCsv);
    expect(fromPrices.priceBags).toHaveLength(2);
    expect(fromPrices.coffees).toHaveLength(2);

    const shopsCsv = exportShopsCsv(snap);
    expect(detectSaveFormat(shopsCsv)).toBe('shops_csv');
    const fromShops = importSaveData(shopsCsv);
    expect(fromShops.shopDrinks).toHaveLength(1);
    expect(fromShops.counts.cafeCount).toBe(0);

    const parsedV6 = JSON.parse(makeSyntheticV6Save()) as {
      keys: Record<string, string | null>;
      extraKeys: Record<string, string | null>;
    };
    const kvSnap = importFromKeyValueMap({ ...parsedV6.keys, ...parsedV6.extraKeys });
    expect(kvSnap.counts).toEqual(snap.counts);
    expect(buildCoffeeShelf(kvSnap.tastings, kvSnap.priceBags)).toHaveLength(4);
  });
});

// ---------------------------------------------------------------------------
// Guarded Local Verification Against Real User Save File (Gitignored Fixture)
// Never copies or prints personal data into repo; asserts structural & lossless parity.
// ---------------------------------------------------------------------------

const REAL_SAVE_PATH = resolve(process.cwd(), '.local-fixtures/user-save-v6.json');

describe.runIf(existsSync(REAL_SAVE_PATH))(
  'Real Local User Save File (user-save-v6.json) 100% Lossless Round-Trip',
  () => {
    it('imports exact counts and round-trips all 129 history cols, 18 price cols, 26 shop cols, prefs, and extraKeys with ZERO cell loss', () => {
      const rawText = readFileSync(REAL_SAVE_PATH, 'utf8');
      const origJson = JSON.parse(rawText) as {
        coffeeCount: number;
        brewCount: number;
        goldCount: number;
        cafeCount: number;
        keys: Record<string, string | null>;
        extraKeys: Record<string, string | null>;
      };

      const snap = importSaveData(rawText);

      // Exact top-level count verification
      expect(snap.counts.coffeeCount).toBe(25);
      expect(snap.counts.coffeeCount).toBe(origJson.coffeeCount);
      expect(snap.counts.brewCount).toBe(32);
      expect(snap.counts.brewCount).toBe(origJson.brewCount);
      expect(snap.counts.goldCount).toBe(2);
      expect(snap.counts.goldCount).toBe(origJson.goldCount);
      expect(snap.counts.cafeCount).toBe(0);
      expect(snap.counts.cafeCount).toBe(origJson.cafeCount);
      expect(snap.counts.priceBagCount).toBe(8);
      expect(snap.shopDrinks).toHaveLength(1);
      expect(snap.counts.historyColumnCount).toBe(129);
      expect(snap.counts.pricesColumnCount).toBe(18);
      expect(snap.counts.shopsColumnCount).toBe(26);

      // Export back to v6 JSON and verify 100% cell-for-cell lossless equality on ALL 3 CSVs
      const exportedText = exportSaveV6Json(snap);
      const exportedObj = JSON.parse(exportedText) as {
        coffeeCount: number;
        brewCount: number;
        goldCount: number;
        cafeCount: number;
        keys: Record<string, string | null>;
        extraKeys: Record<string, string | null>;
      };

      expect(exportedObj.coffeeCount).toBe(25);
      expect(exportedObj.brewCount).toBe(32);
      expect(exportedObj.goldCount).toBe(2);
      expect(exportedObj.cafeCount).toBe(0);

      // Every single cell across all 32 x 129 = 4,128 history cells must match verbatim!
      const origHist = parseCsvObjects(origJson.keys[STORAGE_KEYS.history] ?? '');
      const expHist = parseCsvObjects(exportedObj.keys[STORAGE_KEYS.history] ?? '');
      expect(expHist.headers).toEqual(origHist.headers);
      expect(expHist.records).toEqual(origHist.records);

      // Every single cell across all 8 x 18 = 144 price cells must match verbatim!
      const origPrices = parseCsvObjects(origJson.keys[STORAGE_KEYS.prices] ?? '');
      const expPrices = parseCsvObjects(exportedObj.keys[STORAGE_KEYS.prices] ?? '');
      expect(expPrices.headers).toEqual(origPrices.headers);
      expect(expPrices.records).toEqual(origPrices.records);

      // Every single cell across all 1 x 26 shops cells must match verbatim!
      const origShops = parseCsvObjects(origJson.keys[STORAGE_KEYS.shops] ?? '');
      const expShops = parseCsvObjects(exportedObj.keys[STORAGE_KEYS.shops] ?? '');
      expect(expShops.headers).toEqual(origShops.headers);
      expect(expShops.records).toEqual(origShops.records);

      // Every single key in prefs-mirror-v1 must survive intact!
      const origPrefs = JSON.parse(origJson.keys[STORAGE_KEYS.prefsMirror] ?? '{}') as Record<string, unknown>;
      const expPrefs = JSON.parse(exportedObj.keys[STORAGE_KEYS.prefsMirror] ?? '{}') as Record<string, unknown>;
      expect(Object.keys(expPrefs).sort()).toEqual(Object.keys(origPrefs).sort());

      // Every auxiliary key and extraKey must survive intact!
      expect(Object.keys(exportedObj.keys).sort()).toEqual(Object.keys(origJson.keys).sort());
      expect(exportedObj.extraKeys).toEqual(origJson.extraKeys);

      // Standalone CSV export + re-import preserves all 32 rows & 129 cols
      const standaloneHistCsv = exportHistoryCsv(snap);
      const reparsedHist = parseHistoryCsv(standaloneHistCsv);
      expect(reparsedHist.headers).toHaveLength(129);
      expect(reparsedHist.tastings).toHaveLength(32);

      // #PART and NB1 round-trip on the real user save file!
      const partSnap = importSaveData(exportMultiPartBackup(snap));
      expect(partSnap.counts).toEqual(snap.counts);
      const nb1Snap = importSaveData(exportNb1BackupCode(snap));
      expect(nb1Snap.counts).toEqual(snap.counts);
      expect(parsePricesCsv(exportPricesCsv(nb1Snap)).priceBags).toHaveLength(8);
      expect(parseShopsCsv(exportShopsCsv(nb1Snap)).shopDrinks).toHaveLength(1);
    });
  },
);
