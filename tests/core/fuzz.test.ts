/**
 * Adversarial Torture & Fuzz Test Suite for `src/core/**`.
 *
 * Proves ZERO NaN, ZERO Infinity, ZERO negative timers, ZERO out-of-range ratios,
 * and ZERO uncaught runtime panics across:
 *   - All 26 grinders x 14 brew methods = 364 combinations
 *   - Extreme altitudes (0 ft -> 14,000 ft + NaN / negative / extreme)
 *   - Extreme doses & water volumes (30 g -> 2,500 g + 0 / negative / NaN)
 *   - Future, invalid, and 2,000-day-old roast dates + extreme freeze offsets
 *   - Blank / all-"unknown" bags + extreme grinder calibrations
 *   - Malformed / adversarial CSV, JSON, #PART, NB1, and AI paste inputs
 *   - 15-try iterative closed-loop dial-in convergence loops (sour, bitter, oscillating)
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_BREW_METHOD_IDS,
  ALL_BREW_TECHNIQUE_IDS,
  ALL_DIAL_IN_SYMPTOM_IDS,
  boilingPointAtAltitudeC,
  boilingPointAtAltitudeF,
  BREW_METHODS,
  brixToTds,
  computeCo2Freshness,
  computeCvaTotal,
  computeExtractionYield,
  diagnoseBrew,
  GRINDER_PROFILES,
  grinderSettingToMicrons,
  importSaveData,
  learnPreferences,
  micronsToGrinderSetting,
  parseCoffeeAiResponse,
  parseCsv,
  summarizeQuickTaste,
  synthesizeBrewRecipe,
  type BrewMethodId,
  type BrewRecipe,
  type CoffeeBag,
  type DialInSymptomId,
  type FilterMedium,
  type TastingRecord,
} from '../../src/core';

function assertRecipePhysicallyValid(recipe: BrewRecipe): void {
  const m = BREW_METHODS[recipe.methodId];
  expect(Number.isFinite(recipe.doseG) && recipe.doseG >= 4 && recipe.doseG <= 250).toBe(true);
  expect(Number.isFinite(recipe.waterG) && recipe.waterG > 0).toBe(true);
  expect(Number.isFinite(recipe.hotWaterG) && recipe.hotWaterG > 0).toBe(true);
  expect(Number.isFinite(recipe.iceG) && recipe.iceG >= 0).toBe(true);
  expect(Math.abs(recipe.hotWaterG + recipe.iceG - recipe.waterG)).toBeLessThanOrEqual(0.5);
  expect(Number.isFinite(recipe.ratio)).toBe(true);
  expect(recipe.ratio).toBeGreaterThanOrEqual(m.minRatio);
  expect(recipe.ratio).toBeLessThanOrEqual(m.maxRatio);
  expect(Number.isFinite(recipe.expectedYieldG) && recipe.expectedYieldG > 0).toBe(true);
  expect(Number.isFinite(recipe.tempF) && recipe.tempF >= 38 && recipe.tempF <= 212).toBe(true);
  expect(Number.isFinite(recipe.tempC) && recipe.tempC >= 3 && recipe.tempC <= 100).toBe(true);
  expect(Number.isFinite(recipe.grindUm)).toBe(true);
  expect(recipe.grindUm).toBeGreaterThanOrEqual(m.grindRangeUm[0]);
  expect(recipe.grindUm).toBeLessThanOrEqual(m.grindRangeUm[1]);
  expect(Number.isFinite(recipe.grinderSetting)).toBe(true);
  expect(recipe.grinderSettingLabel.length).toBeGreaterThan(0);
  expect(Number.isFinite(recipe.bloomWaterG) && recipe.bloomWaterG >= 0).toBe(true);
  expect(Number.isFinite(recipe.bloomTimeS) && recipe.bloomTimeS >= 0).toBe(true);
  expect(Number.isFinite(recipe.totalTimeS) && recipe.totalTimeS > 0).toBe(true);
  expect(Number.isFinite(recipe.predictedTdsPct) && recipe.predictedTdsPct > 0).toBe(true);
  expect(Number.isFinite(recipe.predictedEyPct) && recipe.predictedEyPct > 0).toBe(true);
  expect(Number.isFinite(recipe.predictedEyBeveragePct) && recipe.predictedEyBeveragePct > 0).toBe(true);
  expect(Number.isFinite(recipe.predictedEyTotalWaterPct) && recipe.predictedEyTotalWaterPct > 0).toBe(true);
  expect(recipe.steps.length).toBeGreaterThanOrEqual(3);

  const nonKettle = new Set<BrewMethodId>(['cold', 'espresso', 'drip', 'moka', 'turkish', 'siphon']);
  const inlineNoKettle = new Set<BrewMethodId>([
    'xbloom',
    'fellow_aiden',
    'flair_58',
    'philips5500',
  ]);
  if (nonKettle.has(recipe.methodId)) {
    expect(recipe.kettleFill).toBeNull();
  } else if (inlineNoKettle.has(recipe.methodId)) {
    expect(recipe.kettleFill).not.toBeNull();
    expect(recipe.kettleFill!.applicable).toBe(false);
    expect(Math.abs(recipe.kettleFill!.pourWaterG - recipe.hotWaterG)).toBeLessThanOrEqual(0.15);
    expect(recipe.kettleFill!.evapLossG).toBe(0);
    expect(recipe.kettleFill!.pourBufferG).toBe(0);
    expect(recipe.kettleFill!.filterRinseG).toBe(0);
    expect(recipe.kettleFill!.recommendedFillG).toBeGreaterThanOrEqual(Math.round(recipe.hotWaterG));
    expect(recipe.kettleFill!.summary).not.toMatch(/NaN|undefined|null/i);
  } else {
    expect(recipe.kettleFill).not.toBeNull();
    expect(recipe.kettleFill!.applicable).toBe(true);
    expect(Math.abs(recipe.kettleFill!.pourWaterG - recipe.hotWaterG)).toBeLessThanOrEqual(0.15);
    expect(recipe.kettleFill!.evapLossG).toBeGreaterThanOrEqual(5);
    expect(recipe.kettleFill!.evapLossG).toBeLessThanOrEqual(32);
    expect(recipe.kettleFill!.recommendedFillG).toBe(
      Math.round(recipe.kettleFill!.pourWaterG + recipe.kettleFill!.evapLossG + recipe.kettleFill!.pourBufferG),
    );
    expect(recipe.kettleFill!.withRinseFillG).toBe(
      Math.round(recipe.kettleFill!.pourWaterG + recipe.kettleFill!.evapLossG + recipe.kettleFill!.pourBufferG + recipe.kettleFill!.filterRinseG),
    );
    expect(recipe.kettleFill!.summary).not.toMatch(/NaN|undefined|null/i);
  }

  let prevEnd = 0;
  let prevWater = 0;
  for (const s of recipe.steps) {
    expect(Number.isFinite(s.startTimeS) && s.startTimeS >= 0).toBe(true);
    expect(Number.isFinite(s.endTimeS) && s.endTimeS >= s.startTimeS).toBe(true);
    expect(s.startTimeS).toBeGreaterThanOrEqual(prevEnd);
    expect(Number.isFinite(s.pourWaterG) && s.pourWaterG >= 0).toBe(true);
    expect(Number.isFinite(s.cumulativeWaterG) && s.cumulativeWaterG >= prevWater).toBe(true);
    prevEnd = s.endTimeS;
    prevWater = s.cumulativeWaterG;
  }
}

const BASE_BAG: CoffeeBag = {
  id: 'fuzz-1',
  coffeeId: 'fuzz-uuid-1',
  roaster: 'Fuzz Lab',
  name: 'Stress Test Lot',
  origin: 'Colombia',
  species: 'arabica',
  blend: false,
  roastLevel: 'medium_light',
  process: 'washed',
  decaf: false,
  elevationClass: 'high',
  elevationM: 1800,
  roastDate: '2026-12-15',
  bagNotes: ['Caramel', 'Citrus'],
};

describe('Fuzz & Torture Suite — Exhaustive 725-Combo Gear Matrix', () => {
  it('verifies ALL 29 grinders x 25 brew methods = 725 combinations produce strictly valid, NaN-free recipes', () => {
    let comboCount = 0;
    for (const grinder of GRINDER_PROFILES) {
      for (const methodId of ALL_BREW_METHOD_IDS) {
        const recipe = synthesizeBrewRecipe({
          coffee: BASE_BAG,
          methodId,
          techniqueId: 'standard',
          grinderId: grinder.id,
          brewDate: '2026-12-30',
        });
        assertRecipePhysicallyValid(recipe);
        expect(recipe.grinderSetting).toBeGreaterThanOrEqual(grinder.minSetting);
        expect(recipe.grinderSetting).toBeLessThanOrEqual(grinder.maxSetting);
        comboCount++;
      }
    }
    expect(comboCount).toBe(GRINDER_PROFILES.length * ALL_BREW_METHOD_IDS.length);
    expect(comboCount).toBeGreaterThanOrEqual(725);
  });
});

describe('Fuzz & Torture Suite — Extreme Physical & Input Bounds', () => {
  it('handles extreme altitudes from -400 ft to 14,000 ft (+ NaN / Infinity) without NaN or boil-cap violations', () => {
    const altitudesFt = [-400, 0, 820, 5280, 9500, 14000, Number.NaN, Number.POSITIVE_INFINITY, -99999];
    for (const altFt of altitudesFt) {
      const boilC = boilingPointAtAltitudeC(altFt * 0.3048);
      const boilF = boilingPointAtAltitudeF(altFt);
      expect(Number.isFinite(boilC) && boilC >= 78 && boilC <= 102).toBe(true);
      expect(Number.isFinite(boilF) && boilF >= 172 && boilF <= 216).toBe(true);

      const recipe = synthesizeBrewRecipe({
        coffee: { ...BASE_BAG, roastLevel: 'light' },
        methodId: 'v60',
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        altitudeFt: altFt,
        brewDate: '2026-12-30',
      });
      assertRecipePhysicallyValid(recipe);
      expect(recipe.tempF).toBeLessThanOrEqual(recipe.altitudeBoilCapF);
    }

    // 14,000 ft (~4,267 m) must dramatically cap boiling point (~85.5°C / 186°F) and warn!
    const highAndes = synthesizeBrewRecipe({
      coffee: { ...BASE_BAG, roastLevel: 'light' },
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      altitudeFt: 14000,
      brewDate: '2026-12-30',
    });
    expect(highAndes.wasBoilCapped).toBe(true);
    expect(highAndes.tempF).toBeLessThan(190);
    expect(highAndes.warnings.length).toBeGreaterThan(0);
  });

  it('handles extreme water doses (30g -> 2,500g), extreme coffee doses, and NaN/negative overrides across brewers', () => {
    const waterVolumes = [30, 80, 250, 1000, 2500, 0, -50, Number.NaN, Number.POSITIVE_INFINITY];
    for (const w of waterVolumes) {
      for (const methodId of ['v60', 'press', 'espresso', 'cold', 'turkish', 'switch'] as const) {
        const rec = synthesizeBrewRecipe({
          coffee: BASE_BAG,
          methodId,
          techniqueId: 'standard',
          grinderId: 'comandante-c40',
          targetWaterG: w,
          targetRatio: w <= 0 ? Number.NaN : undefined,
          brewDate: '2026-12-30',
        });
        assertRecipePhysicallyValid(rec);
      }
    }

    // Extraction yield & Brix edge cases
    const edgeEy = computeExtractionYield({
      methodId: 'v60',
      doseG: 0,
      waterG: -10,
      tdsPct: Number.NaN,
    });
    expect(Number.isFinite(edgeEy.eyPct)).toBe(true);
    expect(brixToTds(Number.NaN)).toBe(0);
    expect(brixToTds(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it(
    'BT-096 Torture Matrix: fuzzes odd leftover doses (6.0g..65.0g), dual dose+water overrides, 0..9,500 ft altitudes, all 6 filter media, and all 14 techniques',
    () => {
    // 1. Exact independent (targetDoseG + targetWaterG) reconciliation without targetRatio!
    const exactPairs: Array<{ methodId: BrewMethodId; doseG: number; waterG: number }> = [
      { methodId: 'v60', doseG: 18.5, waterG: 290 },
      { methodId: 'kalita', doseG: 11.7, waterG: 187.2 },
      { methodId: 'chemex', doseG: 32.5, waterG: 520 },
      { methodId: 'press', doseG: 24.3, waterG: 364.5 },
      { methodId: 'espresso', doseG: 18.5, waterG: 42 },
    ];
    for (const pair of exactPairs) {
      const rec = synthesizeBrewRecipe({
        coffee: BASE_BAG,
        methodId: pair.methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        targetDoseG: pair.doseG,
        targetWaterG: pair.waterG,
        brewDate: '2026-12-30',
      });
      assertRecipePhysicallyValid(rec);
      expect(rec.doseG).toBeCloseTo(pair.doseG, 1);
      expect(rec.waterG).toBeCloseTo(pair.waterG, 1);
      expect(rec.ratio).toBeCloseTo(Number((pair.waterG / pair.doseG).toFixed(2)), 2);
      const pourSum = rec.steps.reduce((acc, s) => acc + s.pourWaterG, 0);
      const expectedPour = pair.methodId === 'espresso' ? rec.expectedYieldG : rec.hotWaterG;
      expect(pourSum).toBe(Math.round(expectedPour));
    }

    // Out-of-bounds dual (dose + water) pairs clamp cleanly to [minRatio, maxRatio] and emit clear warnings!
    const outOfBounds = synthesizeBrewRecipe({
      coffee: BASE_BAG,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      targetDoseG: 65.0,
      targetWaterG: 45.0,
      brewDate: '2026-12-30',
    });
    assertRecipePhysicallyValid(outOfBounds);
    expect(outOfBounds.doseG).toBe(65);
    expect(outOfBounds.ratio).toBe(BREW_METHODS.v60.minRatio);
    expect(outOfBounds.waterG).toBeCloseTo(65 * BREW_METHODS.v60.minRatio, 1);
    expect(outOfBounds.warnings.some((w) => /clamped to safe/i.test(w))).toBe(true);

    // 2. Multi-axis torture sweep: leftover doses × altitudes × 6 filter media × 4 techniques
    const doses = [6.0, 11.7, 17.3, 32.5, 65.0];
    const altitudes = [0, 2500, 5280, 7500, 9500];
    const filterMedia: FilterMedium[] = [
      'paper_fast',
      'paper_cone',
      'paper_flat',
      'paper_thick',
      'cloth',
      'metal_mesh',
    ];
    const methods: BrewMethodId[] = ['v60', 'kalita', 'chemex', 'switch', 'aeropress', 'press', 'espresso', 'cold'];

    let fuzzedCount = 0;
    for (let di = 0; di < doses.length; di++) {
      const doseG = doses[di]!;
      const altitudeFt = altitudes[di % altitudes.length]!;
      for (const methodId of methods) {
        for (const filterMedium of filterMedia) {
          for (const techniqueId of ALL_BREW_TECHNIQUE_IDS) {
            const rec = synthesizeBrewRecipe({
              coffee: BASE_BAG,
              methodId,
              techniqueId,
              grinderId: 'timemore-s3',
              targetDoseG: doseG,
              altitudeFt,
              filterMedium,
              brewDate: '2026-12-30',
            });
            assertRecipePhysicallyValid(rec);
            expect(rec.tempF).toBeLessThanOrEqual(rec.altitudeBoilCapF);

            const pourSum = rec.steps.reduce((acc, s) => acc + s.pourWaterG, 0);
            const expectedPour =
              methodId === 'espresso' ||
              methodId === 'flair_58' ||
              methodId === 'philips5500'
                ? rec.expectedYieldG
                : rec.hotWaterG;
            expect(pourSum).toBe(Math.round(expectedPour));

            for (const step of rec.steps) {
              expect(step.label).not.toMatch(/NaN|undefined|null|\b0°F\b/i);
              expect(step.instruction).not.toMatch(/NaN|undefined|null|\b0°F\b|\bpour 0g\b/i);
            }
            fuzzedCount++;
          }
        }
      }
    }
    expect(fuzzedCount).toBe(doses.length * methods.length * filterMedia.length * ALL_BREW_TECHNIQUE_IDS.length);
  },
  25000);

  it('handles future roast dates, 2,000-day-old beans, corrupt dates, and extreme cryo-freeze offsets', () => {
    const dates = [
      '2027-06-15', // future date
      '2026-12-30', // roasted today (0d)
      '2021-01-01', // >2,000 days old
      'not-a-date',
      '',
      undefined,
    ];
    for (const roastDate of dates) {
      const co2 = computeCo2Freshness(roastDate, '2026-12-30', true, 50000);
      expect(Number.isFinite(co2.bloomMultiplier) && co2.bloomMultiplier > 0).toBe(true);
      expect(Number.isFinite(co2.bloomTimeS) && co2.bloomTimeS > 0).toBe(true);
      if (co2.days !== null) {
        expect(co2.days).toBeGreaterThanOrEqual(0);
      }

      const rec = synthesizeBrewRecipe({
        coffee: { ...BASE_BAG, roastDate, isFrozen: true, freezeDaysOffset: -999 },
        methodId: 'v60',
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate: '2026-12-30',
      });
      assertRecipePhysicallyValid(rec);
    }

    const ancient = computeCo2Freshness('2021-01-01', '2026-12-30');
    expect(ancient.stage).toBe('aged');
    expect(ancient.days).toBeGreaterThan(2000);
  });

  it('handles completely blank / all-"unknown" bags and extreme grinder calibrations cleanly', () => {
    const blankBag: CoffeeBag = {
      id: '',
      coffeeId: '',
      roaster: '',
      name: '',
      origin: '',
      species: 'unknown',
      blend: false,
      roastLevel: 'unknown',
      process: 'unknown',
      decaf: false,
      elevationClass: 'unknown',
      elevationM: Number.NaN,
      bagNotes: [],
    };

    const extremeCalibs = [
      { grinderId: 'timemore-s3', offsetSteps: -999 },
      { grinderId: 'timemore-s3', offsetSteps: 999 },
      { grinderId: 'timemore-s3', offsetSteps: Number.NaN, offsetUm: Number.POSITIVE_INFINITY, scaleFactor: -3 },
      { grinderId: 'unknown-grinder-xyz', offsetSteps: 5, scaleFactor: 0 },
    ];

    for (const cal of extremeCalibs) {
      const mapped = micronsToGrinderSetting(cal.grinderId, Number.NaN, cal);
      expect(Number.isFinite(mapped.setting)).toBe(true);
      const inv = grinderSettingToMicrons(cal.grinderId, Number.NaN, cal);
      expect(Number.isFinite(inv) && inv > 0).toBe(true);

      const rec = synthesizeBrewRecipe({
        coffee: blankBag,
        methodId: 'v60',
        techniqueId: 'flash',
        grinderId: cal.grinderId,
        grinderCalibration: cal,
        brewDate: '2026-12-30',
      });
      assertRecipePhysicallyValid(rec);
    }

    // Cupping scoring with NaN / Infinity defects
    const safeCva = computeCvaTotal(
      {
        fragrance: Number.NaN,
        flavor: 8,
        taintCups: Number.POSITIVE_INFINITY,
        faultCups: Number.NaN,
        flavorWords: { fragranceAroma: [], flavor: [], aftertaste: [], acidity: [], body: [] },
        sectionNotes: {},
        aromaVials: [],
        aromaKit: [],
      },
      'cva_affective',
    );
    expect(Number.isFinite(safeCva.totalScore)).toBe(true);

    const safeQuick = summarizeQuickTaste({
      ratingStars: Number.NaN,
      flavorsLiked: [],
      flavorsNotLiked: [],
    });
    expect(Number.isFinite(safeQuick.delightIndex)).toBe(true);
  });
});

describe('Fuzz & Torture Suite — Malformed Save Files & AI Paste Chaos', () => {
  it('handles empty, truncated, unclosed-quote, and mismatched-column CSVs without hanging or crashing', () => {
    const weirdCsvs = [
      '',
      '\uFEFF',
      'a,b,c\r\n"unclosed quote,with,commas\nsecond line',
      'schema_version,id,coffee_name,roaster\n6.0,1', // short row
      'schema_version,id\n6.0,1,extra1,extra2,extra3', // wide row
      '\n\n\r\n',
    ];
    for (const s of weirdCsvs) {
      const table = parseCsv(s);
      expect(Array.isArray(table.headers)).toBe(true);
      expect(Array.isArray(table.rows)).toBe(true);
      const snap = importSaveData(s);
      expect(Array.isArray(snap.tastings)).toBe(true);
      expect(Array.isArray(snap.coffees)).toBe(true);
    }

    // Malformed JSON and invalid NB1 throw clean Errors (never hang or TypeError)
    expect(() => importSaveData('{not valid json')).toThrow();
    expect(() => importSaveData('NB1:@@@not-base64@@@')).toThrow();

    // Empty JSON object or null keys degrade gracefully into empty workspace
    const emptyObjSnap = importSaveData('{}');
    expect(emptyObjSnap.counts.coffeeCount).toBe(0);
    expect(emptyObjSnap.counts.brewCount).toBe(0);
  });

  it('survives hostile / noisy / emoji / huge AI coffee paste strings with zero NaN or crashes', () => {
    const chaoticInputs = [
      '',
      '!!!???---===',
      '```json\n{ broken json }\n```',
      'Roast Level: ???\nElevation: -999999999m\nPrice: $NaN\nBag Weight: 0g\nRoast Date: 99/99/9999',
      '☕✨🔥 Coffee from Mars — 5000000 masl, -12 oz, $0.00, Decaf: ???',
      'A'.repeat(20_000),
    ];
    for (const raw of chaoticInputs) {
      const parsed = parseCoffeeAiResponse(raw);
      expect(parsed.confidence).toMatch(/^(high|medium|low)$/);
      if (parsed.bag.elevationM !== undefined) {
        expect(Number.isFinite(parsed.bag.elevationM)).toBe(true);
      }
      if (parsed.bag.bagWeightG !== undefined) {
        expect(Number.isFinite(parsed.bag.bagWeightG)).toBe(true);
      }
      if (parsed.bag.price !== undefined) {
        expect(Number.isFinite(parsed.bag.price)).toBe(true);
      }
    }
  });
});

describe('Fuzz & Torture Suite — 15-Try Closed-Loop Dial-In Convergence', () => {
  function runDialInSequence(symptoms: DialInSymptomId[]): BrewRecipe[] {
    const history: TastingRecord[] = [];
    const recipes: BrewRecipe[] = [];

    for (let i = 0; i < symptoms.length; i++) {
      const recipe = synthesizeBrewRecipe({
        coffee: BASE_BAG,
        methodId: 'v60',
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate: '2026-12-30',
        history,
      });
      assertRecipePhysicallyValid(recipe);
      recipes.push(recipe);

      const sym = symptoms[i]!;
      const advice = diagnoseBrew(sym, recipe, { methodId: 'v60' });
      history.push({
        id: `iter-${i + 1}`,
        coffeeId: BASE_BAG.coffeeId,
        schemaVersion: '6.0',
        savedAt: `2026-12-${String(10 + i).padStart(2, '0')}T10:00:00Z`,
        cuppingDate: `2026-12-${String(10 + i).padStart(2, '0')}`,
        mode: 'quick',
        scoreKind: 'quick',
        coffee: {
          roaster: BASE_BAG.roaster,
          coffeeName: BASE_BAG.name,
          origin: BASE_BAG.origin,
          process: BASE_BAG.process,
          processRaw: 'Washed',
          roastLevel: BASE_BAG.roastLevel,
          roastLevelRaw: 'Medium-light',
          elevationClass: 'high',
          elevationClassRaw: 'High',
          decaf: false,
        },
        brew: {
          methodId: 'v60',
          methodRaw: 'Hario V60',
          techniqueId: 'standard',
          attempt: i + 1,
          doseG: recipe.doseG,
          waterG: recipe.waterG,
          ratio: recipe.ratio,
          tempF: recipe.tempF,
          grindTargetUm: recipe.grindUm,
          grindSetting: recipe.grinderSettingLabel,
        },
        quick: {
          ratingStars: sym === 'great' ? 5 : 2.5,
          flavorsLiked: sym === 'great' ? ['Citrus'] : [],
          flavorsNotLiked: [],
          symptom: sym,
        },
        cva: {
          flavorWords: { fragranceAroma: [], flavor: [], aftertaste: [], acidity: [], body: [] },
          sectionNotes: {},
          aromaVials: [],
          aromaKit: [],
        },
        dialIn: {
          symptom: sym,
          change: advice.plainSummary,
          locked: sym === 'great',
        },
        rawExtra: {},
      });
    }

    // Verify preference learner also stays finite after all 15 attempts
    const learned = learnPreferences(history, BASE_BAG, 'v60');
    expect(Number.isFinite(learned.preferredRatioOffset)).toBe(true);
    expect(Number.isFinite(learned.preferredTempOffsetF)).toBe(true);
    expect(Number.isFinite(learned.preferredGrindOffsetUm)).toBe(true);

    return recipes;
  }

  it('converges safely over 15 consecutive sour attempts down to V60 grind floor and locks cleanly on great', () => {
    const seq: DialInSymptomId[] = [
      ...Array<DialInSymptomId>(13).fill('sour'),
      'great',
      'great',
    ];
    const recipes = runDialInSequence(seq);
    // Grind trends monotonically finer until hitting V60 safe floor (480 µm), never going negative!
    expect(recipes[2]!.grindUm).toBeLessThan(recipes[0]!.grindUm);
    expect(recipes[13]!.grindUm).toBe(BREW_METHODS.v60.grindRangeUm[0]);
    // Once locked on try 14 ('great'), try 15 replays exact locked Gold Cup!
    expect(recipes[14]!.adaptedFromHistory.source).toBe('locked_gold');
    expect(recipes[14]!.grindUm).toBe(recipes[13]!.grindUm);
    expect(recipes[14]!.tempF).toBe(recipes[13]!.tempF);
  });

  it('converges safely over 15 consecutive bitter attempts up to V60 grind ceiling and locks cleanly on great', () => {
    const seq: DialInSymptomId[] = [
      ...Array<DialInSymptomId>(13).fill('bitter'),
      'great',
      'great',
    ];
    const recipes = runDialInSequence(seq);
    expect(recipes[2]!.grindUm).toBeGreaterThan(recipes[0]!.grindUm);
    expect(recipes[13]!.grindUm).toBe(BREW_METHODS.v60.grindRangeUm[1]);
    expect(recipes[13]!.tempF).toBeGreaterThanOrEqual(175);
    expect(recipes[14]!.adaptedFromHistory.source).toBe('locked_gold');
  });

  it('stays strictly bounded across all 16 cycling symptoms in one continuous 16-try loop', () => {
    const recipes = runDialInSequence([...ALL_DIAL_IN_SYMPTOM_IDS]);
    expect(recipes).toHaveLength(16);
  });
});

// ---------------------------------------------------------------------------
// Guarded Local Quality Audit: ALL 25 Real User Coffees x 14 Brew Methods = 350 Recipes
// ---------------------------------------------------------------------------

const REAL_SAVE_PATH = resolve(process.cwd(), '.local-fixtures/user-save-v6.json');

describe.runIf(existsSync(REAL_SAVE_PATH))(
  'Real Local User Shelf Audit — 25 Real Coffees x 25 Brewers (625 Recipes)',
  () => {
    it('synthesizes 625 physically sound, altitude-capped, barista-clear recipes across all 25 real coffees and 25 methods', () => {
      const snap = importSaveData(readFileSync(REAL_SAVE_PATH, 'utf8'));
      expect(snap.coffees).toHaveLength(25);

      const grinderId = snap.prefs.gear.grinderKey || 'timemore-s3';
      const altitudeFt = snap.prefs.gear.altitudeFt ?? 820;
      const boilCapAtAltF = boilingPointAtAltitudeF(altitudeFt);

      let totalRecipes = 0;
      for (const bag of snap.coffees) {
        for (const methodId of ALL_BREW_METHOD_IDS) {
          const rec = synthesizeBrewRecipe({
            coffee: bag,
            methodId,
            techniqueId: 'standard',
            grinderId,
            altitudeFt,
            brewDate: '2026-12-30',
            history: snap.tastings,
          });

          assertRecipePhysicallyValid(rec);

          // Never exceed local boiling cap at user's 820ft altitude (never 212°F!)
          expect(rec.tempF).toBeLessThan(211);
          expect(rec.tempF).toBeLessThanOrEqual(boilCapAtAltF);

          // Verify realistic Timemore S3 click bands per brewer (never espresso-fine on Press/V60!)
          if (grinderId === 'timemore-s3') {
            if (methodId === 'press') {
              expect(rec.grinderSetting).toBeGreaterThanOrEqual(65);
            } else if (methodId === 'v60') {
              expect(rec.grinderSetting).toBeGreaterThanOrEqual(36);
            } else if (methodId === 'espresso') {
              expect(rec.grinderSetting).toBeLessThanOrEqual(28);
            } else if (methodId === 'turkish') {
              expect(rec.grinderSetting).toBeLessThanOrEqual(14);
            }
          }

          // Every coaching step must be substantive and clear
          for (const step of rec.steps) {
            expect(step.instruction.trim().length).toBeGreaterThanOrEqual(25);
          }
          expect(rec.reasons.length).toBeGreaterThanOrEqual(2);
          totalRecipes++;
        }
      }

      expect(totalRecipes).toBe(
        snap.coffees.length * ALL_BREW_METHOD_IDS.length,
      );
    });
  },
);
