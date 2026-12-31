/**
 * Extreme Boundary & Hostile-Input Torture Suite (`S7-M4-CORE-BOUNDARY-TORTURE-AND-SCIENCE-REFERENCE`).
 *
 * Verifies:
 *   1. Extreme physics combinations across all 14 brewers x 4 techniques x 28 grinders:
 *      - Altitudes from -420 m (Dead Sea) to 4,500 m (Andean Plateau / El Alto)
 *      - Roast ages from 0 days (same-day roast) to 365 days
 *      - Stacked compound bags (Decaf + Dark + Co-Ferment / Anaerobic + Eugenioides / Pink Bourbon + Frozen + Agtron delta)
 *      - Extreme independent targetDoseG (1 g .. 180 g) & targetWaterG (15 g .. 2,500 g)
 *      -> Asserts 0 NaN/Infinity, strict local boiling-point safety margin, monotonic contiguous step timestamps,
 *         and 0.0g step-water conservation.
 *   2. Hostile real-world file import resilience across all 6 containers
 *      (v6 JSON, History CSV, Prices CSV, Shops CSV, #PART, NB1:):
 *      - UTF-8 BOM (\uFEFF), Windows \r\n, Unix \n, and classic Mac \r-only line endings
 *      - Excel-quoted multiline notes with embedded commas & double-escaped quotes ("")
 *      - Trailing blank lines, Excel comma-only empty footer rows (,,,,,,), partial/short rows,
 *        unknown future columns, and corrupted/truncated payloads
 *      -> Asserts 0 uncaught throws and 100% lossless preservation of valid records.
 */

import { describe, expect, it } from 'vitest';
import {
  ALL_BREW_METHOD_IDS,
  applyRecipeDialInDeltas,
  boilingPointAtAltitudeC,
  BREW_METHODS,
  cToF,
  exportHistoryCsv,
  exportMultiPartBackup,
  exportNb1BackupCode,
  exportPricesCsv,
  exportSaveV6Json,
  exportShopsCsv,
  GRINDER_PROFILES,
  HISTORY_CANONICAL_COLUMNS,
  importSaveData,
  PRICES_CANONICAL_COLUMNS,
  serializeCsv,
  SHOPS_CANONICAL_COLUMNS,
  STORAGE_KEYS,
  synthesizeBrewRecipe,
  WATER_PROFILES,
  type BrewRecipe,
  type BrewTechniqueId,
  type CoffeeBag,
} from '../../src/core';

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function assertRecipeInvariants(
  recipe: BrewRecipe,
  altitudeM: number,
  contextLabel: string,
): void {
  const numericFields: Array<[string, number]> = [
    ['doseG', recipe.doseG],
    ['waterG', recipe.waterG],
    ['hotWaterG', recipe.hotWaterG],
    ['iceG', recipe.iceG],
    ['ratio', recipe.ratio],
    ['tempF', recipe.tempF],
    ['tempC', recipe.tempC],
    ['predictedSlurryTempF', recipe.predictedSlurryTempF],
    ['predictedSlurryTempC', recipe.predictedSlurryTempC],
    ['altitudeBoilCapF', recipe.altitudeBoilCapF],
    ['grindUm', recipe.grindUm],
    ['grinderSetting', recipe.grinderSetting],
    ['bloomWaterG', recipe.bloomWaterG],
    ['bloomTimeS', recipe.bloomTimeS],
    ['totalTimeS', recipe.totalTimeS],
    ['expectedYieldG', recipe.expectedYieldG],
    ['predictedTdsPct', recipe.predictedTdsPct],
    ['predictedEyPct', recipe.predictedEyPct],
    ['predictedEyBeveragePct', recipe.predictedEyBeveragePct],
    ['predictedEyTotalWaterPct', recipe.predictedEyTotalWaterPct],
  ];

  for (const [name, val] of numericFields) {
    expect(Number.isFinite(val), `${contextLabel}: ${name}=${val} must be finite`).toBe(true);
  }
  expect(recipe.doseG, contextLabel).toBeGreaterThan(0);
  expect(recipe.waterG, contextLabel).toBeGreaterThan(0);
  expect(recipe.hotWaterG, contextLabel).toBeGreaterThan(0);
  expect(recipe.iceG, contextLabel).toBeGreaterThanOrEqual(0);
  expect(recipe.grinderSettingLabel.trim().length, contextLabel).toBeGreaterThan(0);
  expect((recipe.prepTip ?? '').trim().length, contextLabel).toBeGreaterThan(10);

  // Strict boiling-point safety margin on every hot brew method
  const boilC = boilingPointAtAltitudeC(altitudeM);
  const boilF = cToF(boilC);
  if (recipe.methodId !== 'cold') {
    const maxAllowedF = Math.min(210, Number((boilF - 0.5).toFixed(1)));
    expect(
      recipe.tempF,
      `${contextLabel}: tempF ${recipe.tempF} must not exceed maxAllowedF ${maxAllowedF} (boil=${boilF}°F at ${altitudeM}m)`,
    ).toBeLessThanOrEqual(maxAllowedF + 1e-6);
    expect(
      recipe.tempC,
      `${contextLabel}: tempC ${recipe.tempC} must stay below local boil ${boilC}°C at ${altitudeM}m`,
    ).toBeLessThanOrEqual(Number((boilC - 0.2).toFixed(1)) + 1e-6);
  } else {
    expect(recipe.tempF, contextLabel).toBeGreaterThanOrEqual(38);
    expect(recipe.tempF, contextLabel).toBeLessThanOrEqual(75);
  }

  // KettleFillPrediction finiteness & honesty check
  const kf = recipe.kettleFill;
  if (kf) {
    expect(Number.isFinite(kf.pourWaterG), contextLabel).toBe(true);
    expect(Number.isFinite(kf.evapLossG), contextLabel).toBe(true);
    expect(Number.isFinite(kf.pourBufferG), contextLabel).toBe(true);
    expect(Number.isFinite(kf.filterRinseG), contextLabel).toBe(true);
    if (
      recipe.methodId === 'xbloom' ||
      recipe.methodId === 'fellow_aiden' ||
      recipe.methodId === 'flair_58' ||
      recipe.methodId === 'philips5500'
    ) {
      expect(kf.applicable, contextLabel).toBe(false);
      expect(kf.evapLossG, contextLabel).toBe(0);
      expect(kf.recommendedFillG, contextLabel).toBeGreaterThanOrEqual(
        Math.round(kf.pourWaterG),
      );
    } else {
      expect(kf.applicable, contextLabel).toBe(true);
      expect(kf.recommendedFillG, contextLabel).toBeGreaterThan(kf.pourWaterG);
    }
    expect(kf.withRinseFillG, contextLabel).toBeGreaterThanOrEqual(
      kf.recommendedFillG,
    );
  }

  // Monotonic contiguous step timestamps & exact water mass conservation
  expect(recipe.steps.length, contextLabel).toBeGreaterThanOrEqual(1);
  let pourSum = 0;
  for (let i = 0; i < recipe.steps.length; i++) {
    const step = recipe.steps[i]!;
    expect(Number.isFinite(step.startTimeS), contextLabel).toBe(true);
    expect(Number.isFinite(step.endTimeS), contextLabel).toBe(true);
    expect(Number.isFinite(step.pourWaterG), contextLabel).toBe(true);
    expect(Number.isFinite(step.cumulativeWaterG), contextLabel).toBe(true);
    expect(step.startTimeS, contextLabel).toBeGreaterThanOrEqual(0);
    expect(
      step.endTimeS,
      `${contextLabel}: step ${i} (${step.label}) endTimeS ${step.endTimeS} > startTimeS ${step.startTimeS}`,
    ).toBeGreaterThan(step.startTimeS);
    if (i > 0) {
      const prev = recipe.steps[i - 1]!;
      expect(
        step.startTimeS,
        `${contextLabel}: step ${i} startTimeS ${step.startTimeS} >= prev endTimeS ${prev.endTimeS}`,
      ).toBeGreaterThanOrEqual(prev.endTimeS);
    }
    pourSum += step.pourWaterG;
  }

  if (
    recipe.methodId === 'espresso' ||
    recipe.methodId === 'flair_58' ||
    recipe.methodId === 'philips5500'
  ) {
    expect(
      pourSum,
      `${contextLabel}: espresso integer pourSum ${pourSum} must equal Math.round(expectedYieldG) ${Math.round(recipe.expectedYieldG)}`,
    ).toBe(Math.round(recipe.expectedYieldG));
    expect(
      r1(recipe.hotWaterG + recipe.iceG),
      `${contextLabel}: hotWaterG + iceG must equal waterG ${r1(recipe.waterG)}`,
    ).toBe(r1(recipe.waterG));
  } else {
    expect(
      pourSum,
      `${contextLabel}: integer pourSum ${pourSum} must equal Math.round(hotWaterG) ${Math.round(recipe.hotWaterG)}`,
    ).toBe(Math.round(recipe.hotWaterG));
    expect(
      r1(recipe.hotWaterG + recipe.iceG),
      `${contextLabel}: hotWaterG + iceG must equal total waterG ${r1(recipe.waterG)}`,
    ).toBe(r1(recipe.waterG));
  }
}

describe('S7-M4 Extreme Physics Boundary Matrix (14 Brewers x 4 Techniques x 28 Grinders)', () => {
  const brewDate = '2026-12-30';

  const compoundHostileBags: CoffeeBag[] = [
    {
      id: 'ext-eugenioides-decaf-dark',
      coffeeId: 'ext-1',
      roaster: 'Frontier Lot Lab',
      name: 'Same-Day Dark Decaf Co-Ferment Eugenioides',
      origin: 'Colombia',
      varietal: 'Coffea eugenioides',
      species: 'arabica',
      blend: false,
      roastLevel: 'dark',
      process: 'co_ferment',
      decaf: true,
      decafProcess: 'swiss_water',
      elevationM: 850,
      elevationClass: 'low',
      roastDate: '2026-12-30', // 0 days off-roast!
      isFrozen: true,
      freezeDaysOffset: 0,
      agtronWhole: 32,
      agtronGround: 52, // Δ = 20 bimodal roast spread
      bagNotes: ['Rum', 'Cardamom', 'Dark Chocolate'],
    },
    {
      id: 'ext-aged-anaerobic-pink-bourbon',
      coffeeId: 'ext-2',
      roaster: 'High Altitude Archive',
      name: '365-Day Aged Anaerobic Pink Bourbon Decaf',
      origin: 'Colombia',
      varietal: 'Pink Bourbon',
      species: 'arabica',
      blend: false,
      roastLevel: 'light',
      process: 'anaerobic',
      decaf: true,
      decafProcess: 'ea_sugarcane',
      elevationM: 2350,
      elevationClass: 'very_high',
      roastDate: '2025-12-30', // 365 days off-roast!
      agtronWhole: 84,
      agtronGround: 88,
      bagNotes: ['Jasmine', 'Hibiscus', 'Lemon'],
    },
    {
      id: 'ext-excelsa-thermal-shock',
      coffeeId: 'ext-3',
      roaster: 'Rare Species Collective',
      name: 'CO2 Decaf Thermal Shock Excelsa',
      origin: 'Vietnam',
      varietal: 'Excelsa',
      species: 'excelsa',
      blend: false,
      roastLevel: 'medium_dark',
      process: 'thermal_shock',
      decaf: true,
      decafProcess: 'co2',
      elevationM: 1500,
      elevationClass: 'mid',
      roastDate: '2026-12-29', // 1 day off-roast
      bagNotes: ['Tamarind', 'Wine', 'Cocoa'],
    },
  ];

  it('verifies all 121 compatible (method x technique) pairs across all 29 grinders (3,509 combinations) at El Alto 4,150 m and Dead Sea -420 m', () => {
    expect(boilingPointAtAltitudeC(-420)).toBeGreaterThan(101.0);
    expect(boilingPointAtAltitudeC(4150)).toBeLessThan(86.5);
    expect(boilingPointAtAltitudeC(4500)).toBeLessThan(85.0);

    let count = 0;
    for (const methodId of ALL_BREW_METHOD_IDS) {
      const spec = BREW_METHODS[methodId];
      for (const techniqueId of spec.supportsTechniques) {
        for (let gIdx = 0; gIdx < GRINDER_PROFILES.length; gIdx++) {
          const grinder = GRINDER_PROFILES[gIdx]!;
          const altitudeM = gIdx % 2 === 0 ? 4150 : -420;
          const bag = compoundHostileBags[(count + gIdx) % compoundHostileBags.length]!;
          const recipe = synthesizeBrewRecipe({
            coffee: bag,
            methodId,
            techniqueId,
            grinderId: grinder.id,
            altitudeM,
            brewDate,
            filterMedium: gIdx % 5 === 0 ? 'paper_thick' : gIdx % 5 === 1 ? 'paper_fast' : undefined,
            waterProfile:
              gIdx % 3 === 0
                ? { key: 'custom', name: 'Softened High-KH', ghPpm: 15, khPpm: 115, tdsPpm: 150, description: 'Ion-exchange' }
                : WATER_PROFILES.sca_ideal,
          });
          assertRecipeInvariants(
            recipe,
            altitudeM,
            `${methodId}/${techniqueId}/${grinder.id}@${altitudeM}m`,
          );
          count++;
        }
      }
    }
    expect(count).toBe(123 * GRINDER_PROFILES.length);
  }, 30000);

  it('survives extreme altitudes (-420 m .. 4,500 m), roast ages (0 .. 365d), and extreme independent targetDoseG (1 .. 180 g) x targetWaterG (15 .. 2,500 g)', () => {
    const altitudesM = [-420, -200, 0, 1609, 2640, 3650, 4150, 4500];
    const doseExtremes = [1, 4, 7, 18.5, 45, 180];
    const waterExtremes = [15, 36, 90, 290, 1000, 2500];

    // 1. Altitude x Roast Age sweep across all 14 brewers
    const roastDates = ['2026-12-30', '2026-12-28', '2026-12-16', '2026-09-30', '2025-12-30'];
    for (const methodId of ALL_BREW_METHOD_IDS) {
      for (const altM of altitudesM) {
        for (const roastDate of roastDates) {
          const bag: CoffeeBag = {
            ...compoundHostileBags[0]!,
            roastDate,
          };
          const rec = synthesizeBrewRecipe({
            coffee: bag,
            methodId,
            techniqueId: 'standard',
            grinderId: 'comandante-c40',
            altitudeM: altM,
            brewDate,
          });
          assertRecipeInvariants(rec, altM, `alt-age:${methodId}@${altM}m/${roastDate}`);
        }
      }
    }

    // 2. Extreme independent targetDoseG x targetWaterG pairs across all 14 brewers & compatible techniques
    for (const methodId of ALL_BREW_METHOD_IDS) {
      const techniques: readonly BrewTechniqueId[] = BREW_METHODS[methodId].supportsTechniques;
      for (const techniqueId of techniques) {
        for (const targetDoseG of doseExtremes) {
          for (const targetWaterG of waterExtremes) {
            const rec = synthesizeBrewRecipe({
              coffee: compoundHostileBags[1]!,
              methodId,
              techniqueId,
              grinderId: 'timemore-s3',
              altitudeM: 4500,
              brewDate,
              targetDoseG,
              targetWaterG,
            });
            assertRecipeInvariants(
              rec,
              4500,
              `dual:${methodId}/${techniqueId}/${targetDoseG}g/${targetWaterG}g`,
            );

            // Also verify closed-loop dial-in delta application never violates boiling cap or step water sum
            const dialed = applyRecipeDialInDeltas(
              rec,
              { tempDeltaF: 6, grindDeltaUm: -45, timeDeltaS: -30 },
              undefined,
            );
            assertRecipeInvariants(
              dialed,
              4500,
              `dialed:${methodId}/${techniqueId}/${targetDoseG}g/${targetWaterG}g`,
            );
          }
        }
      }
    }
  }, 30000);
});

describe('S7-M4 Hostile Real-World File Import Resilience Across All 6 Save Containers', () => {
  function buildHostileReferenceSnapshot() {
    const historyCsv = serializeCsv(
      [...HISTORY_CANONICAL_COLUMNS, 'excel_extra_col'],
      [
        {
          schema_version: '6.0',
          id: 'hostile-t1',
          coffee_id: 'hostile-c1',
          saved_at: '2026-12-28T09:15:00Z',
          cupping_date: '2026-12-28',
          mode: 'single_cup',
          roaster: 'Finca "El Paraíso" Roasters, LLC',
          coffee_name: 'Cà Phê Gesha, Lot #9',
          origin: 'Cauca, Colombia',
          process: 'Thermal Shock',
          roast_level: 'Light',
          bag_notes: 'Line 1: Jasmine, "bergamot"\r\nLine 2: White peach, honey',
          brew_method: 'Hario V60',
          brew_dose_g: '18.5',
          brew_water_g: '296',
          score_kind: 'cva_affective',
          total_score: '91.25',
          my_rating_stars: '5',
          dial_locked: 'yes',
          general_notes: 'Quoted "double-escaped" comma, note\nwith embedded LF and CRLF\r\nlines!',
          excel_extra_col: 'keep-me,"verbatim"',
        },
        {
          schema_version: '6.0',
          id: 'hostile-t2',
          coffee_id: 'hostile-c2',
          cupping_date: '2026-12-29',
          roaster: 'Saigon Phin Lab',
          coffee_name: 'Đắk Lắk Heritage',
          origin: 'Vietnam',
          brew_method: 'Vietnamese Phin',
          score_kind: 'quick',
          my_rating_stars: '4.5',
        },
      ],
      { bom: true, lineEnding: '\r\n' },
    );

    const pricesCsv = serializeCsv(
      PRICES_CANONICAL_COLUMNS,
      [
        {
          coffee: 'Cà Phê Gesha, Lot #9',
          roaster: 'Finca "El Paraíso" Roasters, LLC',
          currency: '$',
          'bag price': '26.50',
          'bag size': '12',
          'size unit': 'oz',
          'roast date': '2026-12-18',
          rem_g: '184.5',
        },
      ],
      { bom: true, lineEnding: '\r\n' },
    );

    const shopsCsv = serializeCsv(
      SHOPS_CANONICAL_COLUMNS,
      [
        {
          row: 'home',
          city: 'Denver',
          region: 'CO',
          country: 'United States',
        },
        {
          row: '2',
          date: '2026-12-29',
          shop: 'Café "La Cabra", Downtown',
          city: 'Denver',
          region: 'CO',
          country: 'United States',
          drink: 'Pour-Over',
          menuName: 'Gesha Micro-Lot #4',
          hotOrIced: 'Hot',
          size: 'Medium (12 oz)',
          amount: '12',
          unit: 'oz',
          currency: '$',
          overall: 'Good',
          beans: '5',
          orderAgain: 'Yes',
          worthThePrice: 'Yes',
          favorite: 'yes',
          notes: 'Floral, "tea-like" body,\r\nzero astringency.',
        },
      ],
      { bom: true, lineEnding: '\r\n' },
    );

    const v6Payload = JSON.stringify({
      schema: 'beantelligence-save-v6',
      version: 6,
      exportedAt: '2026-12-30T18:00:00.000Z',
      keys: {
        [STORAGE_KEYS.history]: historyCsv,
        [STORAGE_KEYS.prices]: pricesCsv,
        [STORAGE_KEYS.shops]: shopsCsv,
        [STORAGE_KEYS.prefsMirror]: JSON.stringify({
          level: 'enthusiast',
          tempUnit: 'F',
          gear: { grinderKey: 'comandante-c40', altitudeFt: 5280 },
        }),
      },
      extraKeys: {
        [STORAGE_KEYS.aromaKit]: JSON.stringify({ '12': true }),
      },
    });

    return importSaveData(v6Payload);
  }

  it('round-trips BOM, CRLF, LF, and classic Mac CR-only line endings, multiline quotes, and Excel empty footer rows across all 6 containers', () => {
    const baseSnap = buildHostileReferenceSnapshot();
    expect(baseSnap.tastings).toHaveLength(2);
    expect(baseSnap.priceBags).toHaveLength(1);
    expect(baseSnap.shopDrinks).toHaveLength(2);
    expect(baseSnap.counts.goldCount).toBe(1);
    expect(baseSnap.counts.cafeCount).toBe(1);

    // Verify serialized CSV actually emitted RFC-4180 doubled quotes `""` and multiline quotes
    expect(exportHistoryCsv(baseSnap)).toContain('""double-escaped""');

    // 1. v6 JSON with leading UTF-8 BOM + trailing whitespace
    const v6WithBom = `\uFEFF  ${exportSaveV6Json(baseSnap, { pretty: true })}\r\n\r\n`;
    const fromV6 = importSaveData(v6WithBom);
    expect(fromV6.tastings).toHaveLength(2);
    expect(fromV6.tastings[0]!.generalNotes).toBe(
      'Quoted "double-escaped" comma, note\nwith embedded LF and CRLF\r\nlines!',
    );
    expect(fromV6.tastings[0]!.rawExtra['excel_extra_col']).toBe('keep-me,"verbatim"');

    // 2. Standalone History CSV with classic Mac `\r`-only line endings, Excel `,,,,` empty footer rows, and partial trailing column row
    const rawHistCr =
      '\uFEFF' +
      exportHistoryCsv(baseSnap)
        .replace(/^\uFEFF/, '')
        .replace(/\r\n/g, '\r') +
      '\r' +
      ','.repeat(129) +
      '\r\r' +
      '6.0,partial-row-3,partial-cid-3,2026-12-30T00:00:00Z,2026-12-30,quick,Partial Roaster,Short Row Coffee\r' +
      ','.repeat(129) +
      '\r';
    const fromHistCr = importSaveData(rawHistCr);
    expect(fromHistCr.sourceFormat).toBe('history_csv');
    // 2 full rows + 1 valid partial row preserved; both empty `,,,,` Excel footer rows ignored!
    expect(fromHistCr.tastings).toHaveLength(3);
    expect(fromHistCr.tastings[0]!.coffee.roaster).toBe('Finca "El Paraíso" Roasters, LLC');
    expect(fromHistCr.tastings[2]!.id).toBe('partial-row-3');
    expect(fromHistCr.tastings[2]!.coffee.coffeeName).toBe('Short Row Coffee');

    // 3. Standalone Prices CSV with Unix `\n`, BOM, trailing blank lines & Excel comma-only footer row
    const rawPricesLf =
      '\uFEFF' +
      exportPricesCsv(baseSnap).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n') +
      '\n' +
      ','.repeat(17) +
      '\n\n';
    const fromPricesLf = importSaveData(rawPricesLf);
    expect(fromPricesLf.sourceFormat).toBe('prices_csv');
    expect(fromPricesLf.priceBags).toHaveLength(1);
    expect(fromPricesLf.priceBags[0]!.remainingG).toBe(184.5);

    // 4. Standalone Shops CSV with classic `\r` line endings + multiline quoted notes + Excel empty footer row
    const rawShopsCr =
      exportShopsCsv(baseSnap).replace(/\r\n/g, '\r') + '\r' + ','.repeat(25) + '\r\r';
    const fromShopsCr = importSaveData(rawShopsCr);
    expect(fromShopsCr.sourceFormat).toBe('shops_csv');
    expect(fromShopsCr.shopDrinks).toHaveLength(2);
    expect(fromShopsCr.counts.cafeCount).toBe(1);
    expect(fromShopsCr.shopDrinks[1]!.shop).toBe('Café "La Cabra", Downtown');

    // 5. Save Everything `#PART` container converted to classic Mac `\r`-only line endings + BOM!
    const partCr =
      '\uFEFF' +
      exportMultiPartBackup(baseSnap)
        .replace(/\r\n/g, '\r') +
      '\r\r';
    const fromPartCr = importSaveData(partCr);
    expect(fromPartCr.sourceFormat).toBe('multipart_txt');
    expect(fromPartCr.tastings).toHaveLength(2);
    expect(fromPartCr.priceBags).toHaveLength(1);
    expect(fromPartCr.shopDrinks).toHaveLength(2);
    expect(fromPartCr.aromaKit).toEqual({ '12': true });

    // 6. `NB1:` portable code with BOM + line-wrapped email whitespace
    const rawNb1 = exportNb1BackupCode(baseSnap);
    const wrappedNb1 = `\uFEFF${rawNb1.slice(0, 40)}\r\n  ${rawNb1.slice(40, 120)}\n${rawNb1.slice(120)}  `;
    const fromNb1 = importSaveData(wrappedNb1);
    expect(fromNb1.sourceFormat).toBe('nb1_code');
    expect(fromNb1.counts).toEqual(baseSnap.counts);
  });

  it('handles degraded/partial CSV, #PART, and weird-field JSON without crashing while throwing clean Errors on corrupted JSON/NB1 (preventing silent data overwrite)', () => {
    const gracefulHostilePayloads: string[] = [
      '',
      '\uFEFF',
      '   \r\n\t  ',
      '\uFEFF{"keys": null, "extraKeys": 42, "version": "broken"}',
      '#PART history\r#END\r#PART prefs\r{broken-prefs-json\r#END',
      'schema_version,id,coffee_id,roaster,coffee_name\r\n6.0,row-1,cid-1,"Unclosed Quote Roaster,Still Recoverable',
      ',,,,,,,,,\r\n,,,,,,,,,\r\n',
    ];

    for (const payload of gracefulHostilePayloads) {
      expect(() => {
        const snap = importSaveData(payload);
        expect(snap.historyHeaders.length).toBeGreaterThanOrEqual(1);
        expect(snap.pricesHeaders.length).toBeGreaterThanOrEqual(17);
        expect(snap.shopsHeaders.length).toBeGreaterThanOrEqual(26);
        expect(Array.isArray(snap.coffees)).toBe(true);
        expect(Array.isArray(snap.tastings)).toBe(true);
      }).not.toThrow();
    }

    // Corrupted JSON or invalid NB1 throws a clean Error instead of silently wiping a user's shelf
    const corruptedContainers: string[] = [
      '{ "schema": "beantelligence-save-v6", "keys": { "truncated": ',
      'NB1:%%%NOT_BASE64_AT_ALL%%%',
      'NB1:eyJzY2hlbWEiOiJiZWFudGVsbGlnZW5jZS1zYXZlLXY2Iiwia2V5cyI6',
    ];
    for (const bad of corruptedContainers) {
      expect(() => importSaveData(bad)).toThrow();
    }

    // Verify unclosed quote row still recovers partial cells without crashing
    const unclosedSnap = importSaveData(
      'schema_version,id,coffee_id,roaster,coffee_name\r\n6.0,row-1,cid-1,Apex,"Unclosed Gesha Lot',
    );
    expect(unclosedSnap.tastings).toHaveLength(1);
    expect(unclosedSnap.tastings[0]!.coffee.roaster).toBe('Apex');
    expect(unclosedSnap.tastings[0]!.coffee.coffeeName).toBe('Unclosed Gesha Lot');
  });
});
