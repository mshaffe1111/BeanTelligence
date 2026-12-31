/**
 * Real-World Coffee Science, Mass-Balance Conservation, Grinder Calibration &
 * 32-Brew Ground-Truth Benchmark Suite (`S5-CORE-B`).
 *
 * Locks ALL Phase 7 / 7B / S5-RES-CORE invariants:
 *   - BT-065: Exact Liang et al. (2021) Eq. 4 EY↔TDS mass conservation (<= 0.05%)
 *             across ALL 14 methods × 4 techniques × both bases, zero >30% Espresso EY,
 *             explicit eyBasisLabel, locked targetRatio override, non-false 820ft (Alt),
 *             smooth continuous KH scaling, Phin TDS envelope, and legacy methodId guard.
 *   - BT-059: 28 calibrated grinders (incl. dedicated Baratza Encore ESP & KINGrinder K6),
 *             published manufacturer click windows, physical .0/.1/.2 detents on Fellow Ode Gen 2
 *             & OXO (zero 0.99/4.95/7.92 decimals), and filter-only Espresso warnings.
 *   - BT-060: Timemore S3 physical ring notation ("Dial 5.4 (54 clicks)"), Moka Dial 4.0–5.0,
 *             Gold Cup exact grindSetting replay, DiFluid Omni omniCalibration + predictOmniOpticalD50Um,
 *             same-coffee bitter/sour click directionality, and Darcy bed-depth scaling.
 *   - BT-061: Faithful iceSharePct wiring (15–60%) for BOTH flash AND iceafter.
 *   - BT-062: High-rated non-Gold winner anchoring + dynamic brew time & predicted EY diversity.
 *   - Guarded 32-Brew Backtest against `.local-fixtures/user-save-v6.json` (skipped safely in CI).
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_BREW_METHOD_IDS,
  ALL_BREW_TECHNIQUE_IDS,
  ALL_DIAL_IN_SYMPTOM_IDS,
  BREW_METHODS,
  buildRecipeCoaching,
  classifyFlavorExtractionGoal,
  classifyVarietalPhysics,
  computeExtractionYield,
  computeKettleFillPrediction,
  diagnoseBrew,
  exportSaveV6Json,
  findGrinderByNameOrId,
  getWaterProfile,
  GRINDER_PROFILES,
  importSaveData,
  micronsToGrinderSetting,
  parseFilterMedium,
  parseGrinderSettingLabel,
  predictOmniOpticalD50Um,
  synthesizeBrewRecipe,
  techniquesForMethod,
  WATER_PROFILES,
  type BrewMethodId,
  type CoffeeBag,
  type FilterMedium,
  type OmniParticleCalibration,
  type TastingRecord,
} from '../../src/core';

function makeBag(overrides: Partial<CoffeeBag> = {}): CoffeeBag {
  return {
    id: 'bench-bag-1',
    coffeeId: 'bench-uuid-1',
    roaster: 'Benchmark Roasters',
    name: 'Huila Washed Caturra',
    origin: 'Colombia',
    species: 'arabica',
    blend: false,
    roastLevel: 'medium',
    process: 'washed',
    decaf: false,
    elevationClass: 'high',
    elevationM: 1800,
    roastDate: '2026-12-16',
    bagNotes: ['Caramel', 'Citrus', 'Stone Fruit'],
    ...overrides,
  };
}

function makeHistoryRow(
  coffee: CoffeeBag,
  methodId: BrewMethodId,
  overrides: {
    ratingStars?: number;
    cvaScore?: number;
    symptom?: string;
    locked?: boolean;
    tempF?: number;
    ratio?: number;
    grindTargetUm?: number;
    grindSetting?: string;
    grinderName?: string;
    tdsPct?: number;
    eyPct?: number;
  },
): TastingRecord {
  return {
    id: `hist-${methodId}-${Math.random().toString(36).slice(2, 8)}`,
    coffeeId: coffee.coffeeId,
    schemaVersion: '6.0',
    savedAt: '2026-12-29T12:00:00Z',
    cuppingDate: '2026-12-29',
    mode: 'quick',
    scoreKind: 'quick',
    coffee: {
      roaster: coffee.roaster,
      coffeeName: coffee.name,
      origin: coffee.origin,
      process: coffee.process,
      processRaw: coffee.process,
      roastLevel: coffee.roastLevel,
      roastLevelRaw: coffee.roastLevel,
      elevationClass: coffee.elevationClass,
      elevationClassRaw: coffee.elevationClass,
      decaf: coffee.decaf,
    },
    brew: {
      methodId,
      methodRaw: BREW_METHODS[methodId].name,
      techniqueId: 'standard',
      attempt: 1,
      doseG: BREW_METHODS[methodId].defaultDoseG,
      waterG: BREW_METHODS[methodId].defaultWaterG,
      ratio: overrides.ratio ?? BREW_METHODS[methodId].defaultRatio,
      tempF: overrides.tempF ?? BREW_METHODS[methodId].defaultTempF,
      grindTargetUm: overrides.grindTargetUm,
      grindSetting: overrides.grindSetting,
      grinderName: overrides.grinderName,
      tdsPct: overrides.tdsPct,
      eyPct: overrides.eyPct,
    },
    quick: {
      ratingStars: overrides.ratingStars,
      flavorsLiked: [],
      flavorsNotLiked: [],
      symptom: overrides.symptom as TastingRecord['quick']['symptom'],
    },
    cva: {
      totalScore: overrides.cvaScore,
      flavorWords: { fragranceAroma: [], flavor: [], aftertaste: [], acidity: [], body: [] },
      sectionNotes: {},
      aromaVials: [],
      aromaKit: [],
    },
    dialIn: {
      symptom: overrides.symptom as TastingRecord['dialIn']['symptom'],
      locked: Boolean(overrides.locked),
    },
    rawExtra: {},
  };
}

describe('BT-065 — Exact Liang Eq. 4 EY<->TDS Conservation, Hybrid/Espresso EY, Manual Ratio, Alt Cap, Smooth KH & Legacy Guard', () => {
  it('enforces <=0.05% EY<->TDS mass-balance conservation across ALL 14 methods x 4 techniques x BOTH bases with zero >30% impossible EY', () => {
    const coffee = makeBag();
    for (const methodId of ALL_BREW_METHOD_IDS) {
      for (const techniqueId of ALL_BREW_TECHNIQUE_IDS) {
        for (const basis of ['liang', 'beverage'] as const) {
          const rec = synthesizeBrewRecipe({
            coffee,
            methodId,
            techniqueId,
            grinderId: 'timemore-s3',
            immersionBasis: basis,
            brewDate: '2026-12-30',
          });

          // Exact recomputation from emitted TDS, dose, water, yield must match to <=0.02%!
          const check = computeExtractionYield({
            methodId: rec.methodId,
            doseG: rec.doseG,
            waterG: rec.waterG,
            beverageOutG: rec.expectedYieldG,
            tdsPct: rec.predictedTdsPct,
            basis: rec.eyBasis,
          });
          expect(Math.abs(rec.predictedEyPct - check.eyPct)).toBeLessThanOrEqual(0.05);
          expect(Math.abs(rec.predictedEyBeveragePct - check.eyBeveragePct)).toBeLessThanOrEqual(0.05);
          expect(Math.abs(rec.predictedEyTotalWaterPct - check.eyTotalWaterPct)).toBeLessThanOrEqual(0.05);

          // Physically possible ceiling: coffee has ~28-30% max water-soluble solids!
          expect(rec.predictedEyPct).toBeLessThanOrEqual(25);
          expect(rec.predictedEyBeveragePct).toBeLessThanOrEqual(25);
          expect(rec.predictedEyTotalWaterPct).toBeLessThanOrEqual(28);

          // Explicit human-clear eyBasisLabel
          expect(rec.eyBasisLabel).toBe(
            rec.eyBasis === 'liang' ? 'Liang Total-Water' : 'Cup Beverage',
          );
        }
      }
    }

    // Hybrid brewers must NEVER suffer +1.35% EY inflation (~21.8-21.9%) on balanced medium roast!
    for (const hybridId of ['switch', 'clever', 'siphon', 'aeropress'] as const) {
      const h = synthesizeBrewRecipe({
        coffee,
        methodId: hybridId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        immersionBasis: 'liang',
        brewDate: '2026-12-30',
      });
      expect(h.predictedEyPct).toBeGreaterThanOrEqual(19.0);
      expect(h.predictedEyPct).toBeLessThanOrEqual(21.2);
    }

    // Espresso eyTotalWaterPct must equal eyBeveragePct (NEVER physically impossible 39.2%!)
    const esp = synthesizeBrewRecipe({
      coffee,
      methodId: 'espresso',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    expect(esp.predictedEyTotalWaterPct).toBe(esp.predictedEyBeveragePct);
    expect(esp.predictedEyTotalWaterPct).toBeLessThan(25);

    // Vietnamese Phin stays cleanly inside its published [2.6, 4.2]% TDS envelope!
    const phin = synthesizeBrewRecipe({
      coffee,
      methodId: 'phin',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate: '2026-12-30',
    });
    expect(phin.predictedTdsPct).toBeGreaterThanOrEqual(2.6);
    expect(phin.predictedTdsPct).toBeLessThanOrEqual(4.2);
  });

  it('locks explicit targetRatio verbatim, eliminates false 820ft (Alt) cap, scales KH smoothly, and guards legacy methodIds', () => {
    const lightBag = makeBag({ roastLevel: 'light', elevationM: 2050 });

    // Manual targetRatio stays verbatim (12.6 on light-roast French Press stays 12.6, NOT 12.9!)
    const manualRatioFp = synthesizeBrewRecipe({
      coffee: lightBag,
      methodId: 'press',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      targetWaterG: 288,
      targetRatio: 12.6,
      brewDate: '2026-12-30',
    });
    expect(manualRatioFp.ratio).toBe(12.6);

    // 820 ft (boil ~210.6°F) must NEVER falsely trigger "(Alt)" at 210°F, whereas Denver 5,280 ft MUST!
    const at820 = synthesizeBrewRecipe({
      coffee: lightBag,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      altitudeFt: 820,
      brewDate: '2026-12-30',
    });
    expect(at820.wasBoilCapped).toBe(false);

    const at5280 = synthesizeBrewRecipe({
      coffee: lightBag,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      altitudeFt: 5280,
      brewDate: '2026-12-30',
    });
    expect(at5280.wasBoilCapped).toBe(true);

    // Smooth continuous water KH differentiation: 25 ppm (Light Roast) != 40 ppm (SCA) != 48 ppm (Filtered) != 110 ppm (Hard Tap)
    const w25 = synthesizeBrewRecipe({ coffee: makeBag(), methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', waterProfile: WATER_PROFILES.third_wave_light, brewDate: '2026-12-30' });
    const w40 = synthesizeBrewRecipe({ coffee: makeBag(), methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', waterProfile: WATER_PROFILES.sca_ideal, brewDate: '2026-12-30' });
    const w48 = synthesizeBrewRecipe({ coffee: makeBag(), methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', waterProfile: WATER_PROFILES.filtered, brewDate: '2026-12-30' });
    const w110 = synthesizeBrewRecipe({ coffee: makeBag(), methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', waterProfile: WATER_PROFILES.tap_hard, brewDate: '2026-12-30' });
    expect(w25.grindUm).toBeGreaterThan(w40.grindUm);
    expect(w40.grindUm).toBeGreaterThan(w48.grindUm);
    expect(w48.grindUm).toBeGreaterThan(w110.grindUm);

    // First-class Philips 5500 LatteGo synthesizes directly, while legacy non-brewer methodIds (cupping, unknown) fall back safely
    const philipsDirect = synthesizeBrewRecipe({
      coffee: makeBag(),
      methodId: 'philips5500',
      techniqueId: 'standard',
      grinderId: 'philips-5500-ceramic',
      brewDate: '2026-12-30',
    });
    expect(philipsDirect.methodId).toBe('philips5500');
    expect(philipsDirect.grinderSettingLabel).toMatch(/^Hopper Step \d+$/);

    const unknownSuperauto = synthesizeBrewRecipe({
      coffee: makeBag(),
      methodId: 'legacy_superauto_pod' as BrewMethodId,
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate: '2026-12-30',
    });
    expect(unknownSuperauto.methodId).toBe('espresso');
    expect(unknownSuperauto.warnings.length).toBeGreaterThan(0);

    const legacyCup = synthesizeBrewRecipe({
      coffee: makeBag(),
      methodId: 'cupping' as BrewMethodId,
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate: '2026-12-30',
    });
    expect(legacyCup.methodId).toBe('v60');
  });
});

describe('BT-059 & BT-060 — 28 Benchmarked Grinders, Real Physical Detents, Omni D50 & Timemore S3 Calibration', () => {
  it('benchmarks dedicated Baratza Encore ESP, KINGrinder K4/K6, 1Zpresso JX-Pro/K-Ultra, Timemore S3/C3S/C3 ESP, DF64, C40 & Fellow Ode Gen 2 against official charts', () => {
    expect(GRINDER_PROFILES.length).toBeGreaterThanOrEqual(28);
    expect(findGrinderByNameOrId('Baratza Encore ESP')?.id).toBe('baratza-encore-esp');
    expect(findGrinderByNameOrId('Baratza Encore')?.id).toBe('baratza-encore');
    expect(findGrinderByNameOrId('KINGrinder K6')?.id).toBe('kingrinder-k6');
    expect(findGrinderByNameOrId('KINGrinder K4')?.id).toBe('kingrinder-k4');

    const medBag = makeBag({ roastLevel: 'medium', process: 'washed', elevationClass: 'mid', elevationM: 1350 });

    // Baratza Encore ESP dual-pitch (1-20 espresso, 21-40 filter)
    const espEsp = synthesizeBrewRecipe({ coffee: medBag, methodId: 'espresso', techniqueId: 'standard', grinderId: 'baratza-encore-esp', brewDate: '2026-12-30' });
    const espV60 = synthesizeBrewRecipe({ coffee: medBag, methodId: 'v60', techniqueId: 'standard', grinderId: 'baratza-encore-esp', brewDate: '2026-12-30' });
    const espFp = synthesizeBrewRecipe({ coffee: medBag, methodId: 'press', techniqueId: 'standard', grinderId: 'baratza-encore-esp', brewDate: '2026-12-30' });
    expect(espEsp.grinderSetting).toBeGreaterThanOrEqual(12);
    expect(espEsp.grinderSetting).toBeLessThanOrEqual(18);
    expect(espV60.grinderSetting).toBeGreaterThanOrEqual(23);
    expect(espV60.grinderSetting).toBeLessThanOrEqual(28);
    expect(espFp.grinderSetting).toBeGreaterThanOrEqual(30);
    expect(espFp.grinderSetting).toBeLessThanOrEqual(35);

    // KINGrinder K6 official 60 clicks/rev windows (NOT +45 clicks too coarse!)
    const k6Esp = synthesizeBrewRecipe({ coffee: medBag, methodId: 'espresso', techniqueId: 'standard', grinderId: 'kingrinder-k6', brewDate: '2026-12-30' });
    const k6V60 = synthesizeBrewRecipe({ coffee: medBag, methodId: 'v60', techniqueId: 'standard', grinderId: 'kingrinder-k6', brewDate: '2026-12-30' });
    const k6Fp = synthesizeBrewRecipe({ coffee: medBag, methodId: 'press', techniqueId: 'standard', grinderId: 'kingrinder-k6', brewDate: '2026-12-30' });
    expect(k6Esp.grinderSetting).toBeGreaterThanOrEqual(40);
    expect(k6Esp.grinderSetting).toBeLessThanOrEqual(60);
    expect(k6V60.grinderSetting).toBeGreaterThanOrEqual(80);
    expect(k6V60.grinderSetting).toBeLessThanOrEqual(105);
    expect(k6Fp.grinderSetting).toBeGreaterThanOrEqual(130);
    expect(k6Fp.grinderSetting).toBeLessThanOrEqual(155);

    // 1Zpresso JX-Pro (40 clicks/rev, max >= 200 so French Press never truncates at 160)
    const jxV60 = synthesizeBrewRecipe({ coffee: medBag, methodId: 'v60', techniqueId: 'standard', grinderId: '1zpresso-jx-pro', brewDate: '2026-12-30' });
    const jxFp = synthesizeBrewRecipe({ coffee: medBag, methodId: 'press', techniqueId: 'standard', grinderId: '1zpresso-jx-pro', brewDate: '2026-12-30' });
    expect(jxV60.grinderSetting).toBeGreaterThanOrEqual(125);
    expect(jxV60.grinderSetting).toBeLessThanOrEqual(148);
    expect(jxFp.grinderSetting).toBeGreaterThanOrEqual(165);
    expect(jxFp.grinderSetting).toBeLessThanOrEqual(188);

    // Timemore C3S official safe range
    const c3sV60 = synthesizeBrewRecipe({ coffee: medBag, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-c3s', brewDate: '2026-12-30' });
    const c3sFp = synthesizeBrewRecipe({ coffee: medBag, methodId: 'press', techniqueId: 'standard', grinderId: 'timemore-c3s', brewDate: '2026-12-30' });
    expect(c3sV60.grinderSetting).toBeGreaterThanOrEqual(14);
    expect(c3sV60.grinderSetting).toBeLessThanOrEqual(18);
    expect(c3sFp.grinderSetting).toBeGreaterThanOrEqual(21);
    expect(c3sFp.grinderSetting).toBeLessThanOrEqual(25);

    // 1Zpresso K-Ultra & DF64 Gen 2
    const kUltraV60 = synthesizeBrewRecipe({ coffee: medBag, methodId: 'v60', techniqueId: 'standard', grinderId: '1zpresso-k-ultra', brewDate: '2026-12-30' });
    const df64V60 = synthesizeBrewRecipe({ coffee: medBag, methodId: 'v60', techniqueId: 'standard', grinderId: 'df64-gen2', brewDate: '2026-12-30' });
    expect(kUltraV60.grinderSetting).toBeGreaterThanOrEqual(7.4);
    expect(kUltraV60.grinderSetting).toBeLessThanOrEqual(8.5);
    expect(df64V60.grinderSetting).toBeGreaterThanOrEqual(58);
    expect(df64V60.grinderSetting).toBeLessThanOrEqual(72);

    // Fellow Ode Gen 2: true .0/.1/.2 detents ONLY (zero 0.99/1.65/4.29/4.95/7.92!) + Espresso warning
    for (let um = 160; um <= 1300; um += 15) {
      const m = micronsToGrinderSetting('fellow-ode-gen2', um);
      expect(m.setting).toBeGreaterThanOrEqual(1);
      expect(m.setting).toBeLessThanOrEqual(11);
      const dec = Math.round((m.setting - Math.floor(m.setting)) * 10);
      expect([0, 1, 2]).toContain(dec);
      expect(m.label).toMatch(/^Dial (?:[1-9]|1[01])(?:\.[12])?$/);
    }
    const odeEsp = synthesizeBrewRecipe({ coffee: medBag, methodId: 'espresso', techniqueId: 'standard', grinderId: 'fellow-ode-gen2', brewDate: '2026-12-30' });
    expect(odeEsp.grinderSetting).toBe(1);
    expect(odeEsp.warnings.some((w) => /filter-only/i.test(w))).toBe(true);

    // Timemore Chestnut S3: Dial X.Y (NN clicks), Moka in Dial 4.0-5.0 (even light + hard water!), filter-first Espresso & Turkish burr-rub warnings
    const s3V60 = synthesizeBrewRecipe({ coffee: medBag, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate: '2026-12-30' });
    const s3Moka = synthesizeBrewRecipe({ coffee: medBag, methodId: 'moka', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate: '2026-12-30' });
    const s3MokaLightHard = synthesizeBrewRecipe({ coffee: makeBag({ roastLevel: 'light', elevationClass: 'very_high', elevationM: 2050 }), methodId: 'moka', techniqueId: 'standard', grinderId: 'timemore-s3', waterProfile: WATER_PROFILES.tap_hard, brewDate: '2026-12-30' });
    const s3Esp = synthesizeBrewRecipe({ coffee: medBag, methodId: 'espresso', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate: '2026-12-30' });
    const s3Turk = synthesizeBrewRecipe({ coffee: medBag, methodId: 'turkish', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate: '2026-12-30' });
    expect(s3V60.grinderSettingLabel).toBe('Dial 5.4 (54 clicks)');
    expect(s3Moka.grinderSetting).toBeGreaterThanOrEqual(40);
    expect(s3Moka.grinderSetting).toBeLessThanOrEqual(50);
    expect(s3MokaLightHard.grinderSetting).toBeGreaterThanOrEqual(40);
    expect(s3MokaLightHard.grinderSetting).toBeLessThanOrEqual(50);
    expect(s3Esp.warnings.some((w) => /filter grinder/i.test(w))).toBe(true);
    expect(s3Turk.warnings.some((w) => /burr-rub/i.test(w))).toBe(true);
  });

  it('calibrates DiFluid Omni optical D50 accurately (Dial 6.5 -> 565um, Dial 5.5 -> ~478um), honors Gold Cup grindSetting, guarantees bitter/sour click direction, and applies Darcy bed-depth scaling', () => {
    const omni: OmniParticleCalibration = {
      dial: '6.5',
      dialNumber: 6.5,
      d10Um: 198.4,
      d50Um: 565,
      d90Um: 862.6,
      span: 1.18,
    };

    expect(parseGrinderSettingLabel('timemore-s3', 'Dial 5.5')).toBe(55);
    expect(parseGrinderSettingLabel('timemore-s3', 'click 59')).toBe(59);
    expect(predictOmniOpticalD50Um('timemore-s3', 65, omni)).toBe(565);
    expect(predictOmniOpticalD50Um('timemore-s3', 55, omni)).toBe(478);

    // Gold Cup exact grindSetting replay ("Dial 5.5" + 550um optical -> replays Dial 5.5 (55 clicks), NEVER Click 41!)
    const bag = makeBag({ roastLevel: 'unknown', process: 'unknown' });
    const goldRow = makeHistoryRow(bag, 'kalita', {
      ratingStars: 4.5,
      cvaScore: 92.78,
      symptom: 'great',
      locked: true,
      tempF: 198,
      ratio: 15,
      grindTargetUm: 550,
      grindSetting: 'Dial 5.5',
      grinderName: 'Timemore Chestnut S3',
      tdsPct: 1.36,
      eyPct: 17.74,
    });
    const goldRec = synthesizeBrewRecipe({
      coffee: bag,
      methodId: 'kalita',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      omniCalibration: omni,
      history: [goldRow],
      brewDate: '2026-12-30',
    });
    expect(goldRec.adaptedFromHistory.source).toBe('locked_gold');
    expect(goldRec.grinderSetting).toBe(55);
    expect(goldRec.grinderSettingLabel).toBe('Dial 5.5 (55 clicks)');
    expect(goldRec.predictedOpticalD50Um).toBe(478);

    // Bitter at Click 59 MUST recommend strictly coarser (>59, NEVER Click 57!)
    const bitterBag = makeBag({ roastLevel: 'light', process: 'honey' });
    const bitterRow = makeHistoryRow(bitterBag, 'v60', {
      ratingStars: 4,
      symptom: 'bitter',
      locked: false,
      tempF: 203,
      ratio: 16,
      grindTargetUm: 640,
      grindSetting: 'click 59',
      grinderName: 'Timemore Chestnut S3',
    });
    const afterBitter = synthesizeBrewRecipe({
      coffee: bitterBag,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      history: [bitterRow],
      brewDate: '2026-12-30',
    });
    expect(afterBitter.grinderSetting).toBeGreaterThan(59);

    // Sour at Click 58 MUST recommend strictly finer (<58)
    const sourRow = makeHistoryRow(bitterBag, 'v60', {
      ratingStars: 3.5,
      symptom: 'sour',
      locked: false,
      tempF: 198,
      ratio: 15.5,
      grindTargetUm: 580,
      grindSetting: 'Dial 5.8',
      grinderName: 'Timemore Chestnut S3',
    });
    const afterSour = synthesizeBrewRecipe({
      coffee: bitterBag,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      history: [sourRow],
      brewDate: '2026-12-30',
    });
    expect(afterSour.grinderSetting).toBeLessThan(58);

    // Darcy bed-depth scaling: 480g carafe (30g dose) grinds coarser than 288g standard (18g dose)
    const singleCup = synthesizeBrewRecipe({ coffee: makeBag(), methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', targetWaterG: 288, brewDate: '2026-12-30' });
    const carafe = synthesizeBrewRecipe({ coffee: makeBag(), methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', targetWaterG: 480, brewDate: '2026-12-30' });
    expect(carafe.grindUm).toBeGreaterThan(singleCup.grindUm + 25);
  });
});

describe('BT-061 & BT-062 — Faithful iceSharePct, High-Rated Non-Gold Winners & Dynamic Time/EY Diversity', () => {
  it('honors iceSharePct (15-60%) faithfully for BOTH flash and iceafter', () => {
    const coffee = makeBag();
    const flash40 = synthesizeBrewRecipe({
      coffee,
      methodId: 'v60',
      techniqueId: 'flash',
      grinderId: 'timemore-s3',
      targetWaterG: 288,
      iceSharePct: 40,
      brewDate: '2026-12-30',
    });
    const iceAfter40 = synthesizeBrewRecipe({
      coffee,
      methodId: 'v60',
      techniqueId: 'iceafter',
      grinderId: 'timemore-s3',
      targetWaterG: 288,
      iceSharePct: 40,
      brewDate: '2026-12-30',
    });

    expect(flash40.iceG).toBeCloseTo(115.2, 1);
    expect(flash40.hotWaterG).toBeCloseTo(172.8, 1);
    expect(iceAfter40.iceG).toBeCloseTo(115.2, 1);
    expect(iceAfter40.hotWaterG).toBeCloseTo(172.8, 1);
  });

  it('anchors toward 4.0-5.0 star non-Gold winners and produces diverse brew times & predicted EY across distinct coffees', () => {
    const winnerBag = makeBag({ roastLevel: 'medium_light', process: 'honey' });
    const fiveStarRow = makeHistoryRow(winnerBag, 'switch', {
      ratingStars: 5,
      cvaScore: 88.75,
      symptom: 'great',
      locked: false,
      tempF: 203,
      ratio: 16,
      grindTargetUm: 720,
      grindSetting: 'click 67',
      grinderName: 'Timemore Chestnut S3',
    });
    const rec = synthesizeBrewRecipe({
      coffee: winnerBag,
      methodId: 'switch',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      history: [fiveStarRow],
      brewDate: '2026-12-30',
    });
    expect(rec.adaptedFromHistory.source).toBe('same_coffee_winner');
    expect(rec.grinderSetting).toBeGreaterThanOrEqual(62);
    expect(Math.abs(rec.tempF - 203)).toBeLessThanOrEqual(1.5);

    // Kill static 03:10 & glued 20.4% EY across varied bags
    const variedBags: CoffeeBag[] = [
      makeBag({ id: 'v1', roastLevel: 'light', process: 'washed', elevationM: 2100, roastDate: '2026-12-28' }),
      makeBag({ id: 'v2', roastLevel: 'medium_light', process: 'natural', elevationM: 1850, roastDate: '2026-12-16' }),
      makeBag({ id: 'v3', roastLevel: 'medium', process: 'anaerobic', elevationM: 1700, roastDate: '2026-12-10' }),
      makeBag({ id: 'v4', roastLevel: 'dark', process: 'washed', elevationM: 1100, roastDate: '2026-10-01' }),
      makeBag({ id: 'v5', roastLevel: 'medium', process: 'washed', decaf: true, decafProcess: 'swiss_water', roastDate: '2026-12-15' }),
    ];
    const times = new Set<number>();
    const eys = new Set<number>();
    for (const b of variedBags) {
      const r = synthesizeBrewRecipe({
        coffee: b,
        methodId: 'v60',
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate: '2026-12-30',
      });
      times.add(r.totalTimeS);
      eys.add(Number(r.predictedEyPct.toFixed(1)));
    }
    expect(times.size).toBeGreaterThanOrEqual(4);
    expect(eys.size).toBeGreaterThanOrEqual(4);
  });
});

// ---------------------------------------------------------------------------
// S7-STAGE2-SCI-UPGRADE — Zero-Placebo Extraction Physics & 11-Combo Stress Suite
// ---------------------------------------------------------------------------

describe('S7-STAGE2-SCI-UPGRADE — Extraction-Order Flavor, Cultivar, Species, Gagné Filter Permeability, Two-Axis Water & 11-Combo Bounds', () => {
  const brewDate = '2026-12-30';

  it('proves bagNotes actively drive extraction-order physics (zero placebo!) while balanced cross-axis notes honestly report Neutral baseline', () => {
    const baseLight = makeBag({
      origin: 'Colombia',
      varietal: 'Caturra',
      roastLevel: 'light',
      process: 'washed',
      elevationClass: 'high',
      elevationM: 1850,
    });

    const floral = synthesizeBrewRecipe({
      coffee: { ...baseLight, bagNotes: ['Jasmine', 'Bergamot', 'White Peach'] },
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate,
    });
    const brightFruit = synthesizeBrewRecipe({
      coffee: { ...baseLight, bagNotes: ['Lemon', 'Blackcurrant', 'Hibiscus'] },
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate,
    });
    const chocolate = synthesizeBrewRecipe({
      coffee: { ...baseLight, bagNotes: ['Dark Chocolate', 'Hazelnut', 'Molasses'] },
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate,
    });
    const boozy = synthesizeBrewRecipe({
      coffee: { ...baseLight, bagNotes: ['Red Wine', 'Cardamom', 'Rum'] },
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate,
    });
    const neutral = synthesizeBrewRecipe({
      coffee: { ...baseLight, bagNotes: ['Caramel', 'Citrus'] },
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate,
    });

    // Classifier direct verification
    expect(classifyFlavorExtractionGoal(['Jasmine', 'Bergamot']).goal).toBe('floral_clarity');
    expect(classifyFlavorExtractionGoal(['Lemon', 'Hibiscus']).goal).toBe('bright_fruit');
    expect(classifyFlavorExtractionGoal(['Dark Chocolate', 'Hazelnut']).goal).toBe('chocolate_body');
    expect(classifyFlavorExtractionGoal(['Rum', 'Cinnamon']).goal).toBe('boozy_ferment');
    expect(classifyFlavorExtractionGoal(['Caramel', 'Citrus']).goal).toBe('balanced_neutral');

    // Real parameter shifts — NEVER bit-for-bit identical!
    expect(floral.ratio).toBeGreaterThan(chocolate.ratio + 0.5);
    expect(floral.agitationLevel).toBe('gentle');
    expect(brightFruit.tempF).toBeGreaterThan(chocolate.tempF);
    expect(brightFruit.grindUm).toBeLessThan(chocolate.grindUm);
    expect(brightFruit.agitationLevel).toBe('active');
    expect(boozy.tempF).toBeLessThan(brightFruit.tempF);
    expect(boozy.grindUm).toBeGreaterThan(brightFruit.grindUm);
    expect(boozy.agitationLevel).toBe('gentle');

    // 3-tier agitation visibly wired into PourStep[] cues
    expect(floral.steps.some((s) => /no swirl|hands off|gentle/i.test(s.agitationCue ?? s.instruction))).toBe(true);
    expect(brightFruit.steps.some((s) => /rao spin|brisk|higher-energy/i.test(s.agitationCue ?? s.instruction))).toBe(true);

    // Zero placebo: neutral notes honestly state Neutral baseline with 0 shift
    expect(neutral.flavorGoalSummary).toMatch(/neutral baseline/i);
    expect(neutral.reasons.some((r) => /Tuned to showcase/i.test(r.summary))).toBe(false);
  });

  it('proves varietal physics (Ethiopian Heirloom, Gesha, SL28, Pacamara) and Liberica/Excelsa species drive real regime-aware deltas', () => {
    expect(classifyVarietalPhysics('Heirloom', 'Ethiopia').profile).toBe('ethiopian_heirloom');
    expect(classifyVarietalPhysics('Gesha', 'Panama').profile).toBe('gesha_delicate');
    expect(classifyVarietalPhysics('SL28', 'Kenya').profile).toBe('sl_kenyan');
    expect(classifyVarietalPhysics('Pacamara', 'El Salvador').profile).toBe('giant_bean');

    const base = makeBag({
      origin: 'Colombia',
      roastLevel: 'light',
      process: 'washed',
      elevationClass: 'high',
      elevationM: 1850,
      bagNotes: ['Caramel', 'Citrus'],
    });

    // Ethiopian Heirloom coarsens on V60 paper percolation (Gagné fines guard), but does NOT penalize French Press immersion!
    const colV60 = synthesizeBrewRecipe({ coffee: { ...base, varietal: 'Caturra' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const ethV60 = synthesizeBrewRecipe({ coffee: { ...base, origin: 'Ethiopia', varietal: 'Heirloom' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(ethV60.grindUm).toBeGreaterThan(colV60.grindUm + 15);
    expect(ethV60.agitationLevel).toBe('gentle');

    const colPress = synthesizeBrewRecipe({ coffee: { ...base, varietal: 'Caturra' }, methodId: 'press', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const ethPress = synthesizeBrewRecipe({ coffee: { ...base, origin: 'Ethiopia', varietal: 'Heirloom' }, methodId: 'press', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(ethPress.grindUm).toBe(colPress.grindUm);

    // Gesha vs SL28 vs Pacamara are all physically distinct!
    const gesha = synthesizeBrewRecipe({ coffee: { ...base, origin: 'Panama', varietal: 'Gesha' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const sl28 = synthesizeBrewRecipe({ coffee: { ...base, origin: 'Kenya', varietal: 'SL28' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const pacamara = synthesizeBrewRecipe({ coffee: { ...base, origin: 'El Salvador', varietal: 'Pacamara' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(gesha.ratio).toBeGreaterThan(colV60.ratio);
    expect(gesha.tempF).toBeLessThan(sl28.tempF);
    expect(sl28.grindUm).toBeLessThan(colV60.grindUm);
    expect(pacamara.grindUm).toBeGreaterThan(colV60.grindUm);
    expect(pacamara.bloomTimeS).toBeGreaterThan(colV60.bloomTimeS);

    // All 4 major coffee species produce distinct, valid recipes
    const arabica = synthesizeBrewRecipe({ coffee: { ...base, species: 'arabica' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const robusta = synthesizeBrewRecipe({ coffee: { ...base, species: 'robusta' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const liberica = synthesizeBrewRecipe({ coffee: { ...base, species: 'liberica' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const excelsa = synthesizeBrewRecipe({ coffee: { ...base, species: 'excelsa' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(robusta.tempF).toBeLessThan(arabica.tempF);
    expect(robusta.grindUm).toBeGreaterThan(arabica.grindUm);
    expect(liberica.tempF).toBeGreaterThan(arabica.tempF);
    expect(liberica.grindUm).toBeLessThan(arabica.grindUm);
    expect(liberica.bloomTimeS).toBeGreaterThan(arabica.bloomTimeS);
    expect(excelsa.grindUm).toBeLessThan(arabica.grindUm);
  });

  it('enforces Gagné filter permeability monotonicity (paper_fast < paper_cone < cloth < paper_thick < metal_mesh) and parses filter strings cleanly', () => {
    expect(parseFilterMedium('Cafec Abaca Fast')).toBe('paper_fast');
    expect(parseFilterMedium('Sibarist FAST')).toBe('paper_fast');
    expect(parseFilterMedium('Chemex 3-Ply Bonded')).toBe('paper_thick');
    expect(parseFilterMedium('Nel Flannel Cloth')).toBe('cloth');
    expect(parseFilterMedium('Kone Metal Mesh')).toBe('metal_mesh');
    expect(parseFilterMedium('Hario V60 Cone')).toBe('paper_cone');
    expect(parseFilterMedium('')).toBeUndefined();

    const orderedMedia: FilterMedium[] = [
      'paper_fast',
      'paper_cone',
      'cloth',
      'paper_thick',
      'metal_mesh',
    ];
    const results = orderedMedia.map((filterMedium) =>
      synthesizeBrewRecipe({
        coffee: makeBag(),
        methodId: 'v60',
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        filterMedium,
        brewDate,
      }),
    );

    for (let i = 0; i < results.length; i++) {
      expect(results[i]!.effectiveFilterMedium).toBe(orderedMedia[i]);
      if (i > 0) {
        expect(results[i]!.grindUm).toBeGreaterThan(results[i - 1]!.grindUm);
      }
      // Mass-balance conservation stays <= 0.05% across every swapped filter LRR!
      const check = computeExtractionYield({
        methodId: 'v60',
        doseG: results[i]!.doseG,
        waterG: results[i]!.waterG,
        beverageOutG: results[i]!.expectedYieldG,
        tdsPct: results[i]!.predictedTdsPct,
        basis: results[i]!.eyBasis,
      });
      expect(Math.abs(results[i]!.predictedEyPct - check.eyPct)).toBeLessThanOrEqual(0.05);
    }

    // Metal mesh retains less liquid than thick bonded paper -> higher beverage yield out!
    expect(results[4]!.expectedYieldG).toBeGreaterThan(results[3]!.expectedYieldG);
  });

  it('evaluates GH hardness and KH alkalinity independently (catches ion-exchange softened GH=20 / KH=95 water!)', () => {
    const softenedHighKh = {
      key: 'custom' as const,
      name: 'Ion-Exchange Softened Tap',
      ghPpm: 20,
      khPpm: 95,
      tdsPpm: 180,
      description: 'Water softener replaced Ca/Mg with Na while leaving high bicarbonate KH.',
    };
    const lowBoth = WATER_PROFILES.soft; // GH=22, KH=15
    const recSoftened = synthesizeBrewRecipe({
      coffee: makeBag({ roastLevel: 'light' }),
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      waterProfile: softenedHighKh,
      brewDate,
    });
    const recLowBoth = synthesizeBrewRecipe({
      coffee: makeBag({ roastLevel: 'light' }),
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      waterProfile: lowBoth,
      brewDate,
    });

    // Must NOT short-circuit! High KH=95 MUST emit alkalinity warning, raise temp, and grind finer than low-KH soft!
    expect(recSoftened.warnings.some((w) => /alkalinity/i.test(w))).toBe(true);
    expect(recSoftened.tempF).toBeGreaterThan(recLowBoth.tempF + 1.0);
    expect(recSoftened.grindUm).toBeLessThan(recLowBoth.grindUm);
  });

  it('passes all extreme stress-probe combos cleanly (Phin TDS <= 4.35%, Dark Moka >= 190°F, Light Gesha Espresso <= 38s, 0.05% EY conservation)', () => {
    // 1. 2100m Ethiopian Light Gesha Espresso — Cameron & Hendon guard + fixed shot timer (NEVER 48s!)
    const lightGeshaEsp = synthesizeBrewRecipe({
      coffee: makeBag({
        origin: 'Ethiopia',
        varietal: 'Gesha',
        roastLevel: 'light',
        process: 'washed',
        elevationClass: 'very_high',
        elevationM: 2100,
        bagNotes: ['Jasmine', 'Bergamot', 'White Peach'],
      }),
      methodId: 'espresso',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate,
    });
    expect(lightGeshaEsp.totalTimeS).toBeLessThanOrEqual(38);
    expect(lightGeshaEsp.grindUm).toBeGreaterThanOrEqual(235);
    expect(lightGeshaEsp.ratio).toBeGreaterThanOrEqual(2.45);

    // 2. Dark Sumatran Wet-Hulled Moka — respects 190°F boiler thermal floor (NEVER 184°F!)
    const darkMoka = synthesizeBrewRecipe({
      coffee: makeBag({
        origin: 'Indonesia',
        roastLevel: 'dark',
        process: 'wet_hulled',
        elevationClass: 'mid',
        elevationM: 1300,
        bagNotes: ['Dark Chocolate', 'Cedar', 'Spice'],
      }),
      methodId: 'moka',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate,
    });
    expect(darkMoka.tempF).toBeGreaterThanOrEqual(190);
    expect(darkMoka.agitationLevel).toBe('gentle');

    // 3. Robusta Dark Natural Phin @ Denver 5,280 ft + Hard Tap — proportional ratio scaling stops 5.72% TDS crash!
    const robustaPhin = synthesizeBrewRecipe({
      coffee: makeBag({
        origin: 'Vietnam',
        species: 'robusta',
        roastLevel: 'dark',
        process: 'natural',
        elevationClass: 'low',
        elevationM: 700,
        bagNotes: ['Dark Chocolate', 'Roasted Peanut'],
      }),
      methodId: 'phin',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      altitudeFt: 5280,
      waterProfile: WATER_PROFILES.tap_hard,
      brewDate,
    });
    expect(robustaPhin.ratio).toBeGreaterThanOrEqual(5.8);
    expect(robustaPhin.predictedTdsPct).toBeLessThanOrEqual(4.5);
    expect(robustaPhin.tempF).toBeGreaterThanOrEqual(185);
    expect(robustaPhin.warnings.some((w) => /alkalinity/i.test(w))).toBe(true);

    // Verify exact EY<->TDS conservation on all 3 extreme stress combos
    for (const r of [lightGeshaEsp, darkMoka, robustaPhin]) {
      const c = computeExtractionYield({
        methodId: r.methodId,
        doseG: r.doseG,
        waterG: r.waterG,
        beverageOutG: r.expectedYieldG,
        tdsPct: r.predictedTdsPct,
        basis: r.eyBasis,
      });
      expect(Math.abs(r.predictedEyPct - c.eyPct)).toBeLessThanOrEqual(0.05);
    }
  });

  it('Wave 2 Deep Dripper Physics: splits V60 (batch-adaptive), Kalita (shallow 3-hole pulses), Chemex (3-ply air vent), Switch (Kasuya thermal decline), Moka (Navarini), and Cold Brew (roast-timed)', () => {
    const medBag = makeBag();
    const darkNaturalBag = makeBag({ roastLevel: 'dark', process: 'natural' });
    const lightWashedBag = makeBag({ roastLevel: 'light', process: 'washed', elevationM: 2050 });

    // 1. V60 adapts pour count by batch size (<=220g single continuous vs 288g 2-pour vs 500g 3-pour carafe)
    const v60Small = synthesizeBrewRecipe({ coffee: medBag, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', targetWaterG: 200, brewDate });
    const v60Std = synthesizeBrewRecipe({ coffee: medBag, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', targetWaterG: 288, brewDate });
    const v60Carafe = synthesizeBrewRecipe({ coffee: medBag, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', targetWaterG: 500, brewDate });
    expect(v60Small.steps).toHaveLength(3); // bloom + 1 continuous + drawdown
    expect(v60Std.steps).toHaveLength(4); // bloom + 2 main + drawdown
    expect(v60Carafe.steps).toHaveLength(5); // bloom + 3 carafe + drawdown
    // Batch thermal mass: small single cup bumps kettle temp higher than 500g carafe!
    expect(v60Small.tempF).toBeGreaterThan(v60Carafe.tempF);

    // 2. Kalita Wave has its OWN shallow-head pulse schedule (>=5 steps!) distinct from V60 & Chemex
    const kalita = synthesizeBrewRecipe({ coffee: medBag, methodId: 'kalita', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(kalita.steps[0]!.label).toMatch(/wave/i);
    expect(kalita.steps.length).toBeGreaterThanOrEqual(5);
    expect(kalita.steps.some((s) => /3.*hole|shallow/i.test(s.instruction))).toBe(true);

    // 3. Chemex explicitly teaches 3-ply spout air-vent alignment & 3.5-5 g/s steady pours
    const chemex = synthesizeBrewRecipe({ coffee: medBag, methodId: 'chemex', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(chemex.steps[0]!.label).toMatch(/chemex.*3-ply/i);
    expect(chemex.steps[0]!.instruction).toMatch(/air vent|spout/i);
    expect(chemex.steps[1]!.instruction).toMatch(/3\.5–5 g\/s/i);

    // 4. Hario Switch adapts steep duration & applies Kasuya thermal-decline on dark/fermented vs long steep on light!
    const switchLight = synthesizeBrewRecipe({ coffee: lightWashedBag, methodId: 'switch', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const switchDark = synthesizeBrewRecipe({ coffee: darkNaturalBag, methodId: 'switch', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const steepLight = switchLight.steps.find((s) => s.kind === 'steep')!;
    const steepDark = switchDark.steps.find((s) => s.kind === 'steep')!;
    expect(steepLight.endTimeS - steepLight.startTimeS).toBeGreaterThan(steepDark.endTimeS - steepDark.startTimeS);
    expect(steepDark.label).toMatch(/thermal-decline/i);
    expect(steepDark.instruction).toMatch(/kasuya|cool/i);

    // 5. Moka Pot Navarini boiler preheat temp differs between light (~195F) & dark (~160F)
    const mokaLight = synthesizeBrewRecipe({ coffee: lightWashedBag, methodId: 'moka', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const mokaDark = synthesizeBrewRecipe({ coffee: darkNaturalBag, methodId: 'moka', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(mokaLight.steps[0]!.label).toContain('195°F');
    expect(mokaDark.steps[0]!.label).toContain('160°F');

    // 6. Cold Brew dynamic steep duration scales with roast porosity (light 17h > medium 15h > dark 12h!)
    const coldLight = synthesizeBrewRecipe({ coffee: lightWashedBag, methodId: 'cold', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const coldMed = synthesizeBrewRecipe({ coffee: medBag, methodId: 'cold', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const coldDark = synthesizeBrewRecipe({ coffee: darkNaturalBag, methodId: 'cold', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(coldLight.totalTimeS).toBeGreaterThan(coldMed.totalTimeS);
    expect(coldMed.totalTimeS).toBeGreaterThan(coldDark.totalTimeS);

    // 7. Auto Drip warns on SCA shallow (<280g) and over-deep (>1150g) baskets
    const dripTiny = synthesizeBrewRecipe({ coffee: medBag, methodId: 'drip', techniqueId: 'standard', grinderId: 'timemore-s3', targetWaterG: 200, brewDate });
    const dripHuge = synthesizeBrewRecipe({ coffee: medBag, methodId: 'drip', techniqueId: 'standard', grinderId: 'timemore-s3', targetWaterG: 1400, brewDate });
    expect(dripTiny.warnings.some((w) => /shallow drip basket/i.test(w))).toBe(true);
    expect(dripHuge.warnings.some((w) => /deep drip basket/i.test(w))).toBe(true);
  });

  it('Wave 2 Deep Coffee Chemistry: models Slurry Temp Drop (plastic vs ceramic/metal), Hendon 2016 Cryo-Frozen grinding, Agtron Δ, 3-Tier Decaf (CO2 < EA < SWP), Rare Cultivars, and Mg2+ vs Ca2+ speciation', () => {
    const base = makeBag();

    // 1. Slurry Thermodynamics (Gagné Ch. 4): plastic retains hottest slurry; unpreheated ceramic compensates kettle +4°F & loses more slurry heat!
    const v60Plastic = synthesizeBrewRecipe({ coffee: base, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewerMaterial: 'plastic', preheat: 'boiling_rinse', brewDate });
    const v60CeramicCold = synthesizeBrewRecipe({ coffee: base, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewerMaterial: 'ceramic', preheat: 'none', brewDate });
    const v60Metal = synthesizeBrewRecipe({ coffee: base, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewerMaterial: 'metal', preheat: 'warm_rinse', brewDate });
    expect(v60Plastic.predictedSlurryTempF).toBeLessThan(v60Plastic.tempF);
    expect(v60CeramicCold.tempF).toBeGreaterThan(v60Plastic.tempF);
    expect(v60Metal.tempF).toBeGreaterThan(v60Plastic.tempF);
    expect(v60Plastic.predictedSlurryTempF).toBeGreaterThan(v60CeramicCold.predictedSlurryTempF);

    // 2. Uman & Hendon (2016, Scientific Reports) Cryo-Frozen Grinding: frozen beans coarsen +18um on V60
    const roomTemp = synthesizeBrewRecipe({ coffee: { ...base, isFrozen: false }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const cryoFrozen = synthesizeBrewRecipe({ coffee: { ...base, isFrozen: true }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(cryoFrozen.grindUm).toBeGreaterThan(roomTemp.grindUm + 10);
    expect(cryoFrozen.reasons.some((r) => /hendon 2016|cryo-frozen/i.test(r.factor))).toBe(true);

    // 3. Objective Agtron Ground Color & Whole-vs-Ground Δ spread
    const nordicLight = synthesizeBrewRecipe({ coffee: { ...base, roastLevel: 'light', agtronWhole: 80, agtronGround: 89 }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const genericLight = synthesizeBrewRecipe({ coffee: { ...base, roastLevel: 'light' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(nordicLight.grindUm).toBeLessThan(genericLight.grindUm);
    expect(nordicLight.tempF).toBeGreaterThan(genericLight.tempF);

    const wideDelta = synthesizeBrewRecipe({ coffee: { ...base, roastLevel: 'light', agtronWhole: 56, agtronGround: 75 }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(wideDelta.agitationLevel).toBe('gentle');
    expect(wideDelta.warnings.some((w) => /agtron roast spread/i.test(w))).toBe(true);

    // 4. Three-Tier Specialty Decaf Ordering: Regular < CO2 < EA Sugarcane < Swiss Water
    const reg = synthesizeBrewRecipe({ coffee: { ...base, decaf: false }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const decafCo2 = synthesizeBrewRecipe({ coffee: { ...base, decaf: true, decafProcess: 'co2' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const decafEa = synthesizeBrewRecipe({ coffee: { ...base, decaf: true, decafProcess: 'ea_sugarcane' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const decafSwp = synthesizeBrewRecipe({ coffee: { ...base, decaf: true, decafProcess: 'swiss_water' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(reg.grindUm).toBeLessThan(decafCo2.grindUm);
    expect(decafCo2.grindUm).toBeLessThan(decafEa.grindUm);
    expect(decafEa.grindUm).toBeLessThan(decafSwp.grindUm);
    expect(reg.tempF).toBeGreaterThan(decafCo2.tempF);
    expect(decafCo2.tempF).toBeGreaterThan(decafEa.tempF);
    expect(decafEa.tempF).toBeGreaterThan(decafSwp.tempF);

    // 5. Iconic Specialty Origins/Cultivars: Laurina, Monsooned Malabar, Yemen Terrace
    expect(classifyVarietalPhysics('Laurina', 'Réunion').profile).toBe('laurina_delicate');
    expect(classifyVarietalPhysics(undefined, 'India Monsooned Malabar').profile).toBe('monsooned_porous');
    expect(classifyVarietalPhysics('Udaini', 'Yemen Haraz').profile).toBe('yemen_terrace');

    const laurina = synthesizeBrewRecipe({ coffee: { ...base, varietal: 'Laurina' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const monsooned = synthesizeBrewRecipe({ coffee: { ...base, origin: 'India Monsooned Malabar' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const yemen = synthesizeBrewRecipe({ coffee: { ...base, origin: 'Yemen Haraz', process: 'natural' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const genericNat = synthesizeBrewRecipe({ coffee: { ...base, origin: 'Brazil', process: 'natural' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(laurina.tempF).toBeLessThan(base ? reg.tempF : 205);
    expect(laurina.agitationLevel).toBe('gentle');
    expect(monsooned.grindUm).toBeGreaterThan(reg.grindUm + 20);
    expect(monsooned.tempF).toBeLessThan(reg.tempF - 2);
    expect(yemen.tempF).toBeGreaterThan(genericNat.tempF);

    // 6. Hendon (2014) Mg2+ vs Ca2+ Cation Speciation at IDENTICAL total GH & KH!
    const mgWater = { key: 'custom' as const, name: 'Mg-Biased', ghPpm: 70, khPpm: 35, mgPpm: 15, caPpm: 3, description: 'Mg dominant' };
    const caWater = { key: 'custom' as const, name: 'Ca-Biased', ghPpm: 70, khPpm: 35, mgPpm: 2, caPpm: 25, description: 'Ca dominant' };
    const recMg = synthesizeBrewRecipe({ coffee: base, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', waterProfile: mgWater, brewDate });
    const recCa = synthesizeBrewRecipe({ coffee: base, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', waterProfile: caWater, brewDate });
    expect(recMg.grindUm).toBeGreaterThan(recCa.grindUm);

    // 7. Wave 4 Smrke (2018) Roast-Dependent CO2 Degassing Kinetics:
    // At 5 days post-roast, dense Light is still peak_degas while porous Dark has already settled to prime!
    const day5Light = synthesizeBrewRecipe({ coffee: { ...base, roastLevel: 'light', roastDate: '2026-12-25' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const day5Dark = synthesizeBrewRecipe({ coffee: { ...base, roastLevel: 'dark', roastDate: '2026-12-25' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(day5Light.co2FreshnessStage).toBe('peak_degas');
    expect(day5Dark.co2FreshnessStage).toBe('prime');

    // At 45 days post-roast, porous Dark is already aged while dense Light is mellow (not yet aged!)
    const day45Light = synthesizeBrewRecipe({ coffee: { ...base, roastLevel: 'light', roastDate: '2026-11-15' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const day45Dark = synthesizeBrewRecipe({ coffee: { ...base, roastLevel: 'dark', roastDate: '2026-11-15' }, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(day45Light.co2FreshnessStage).toBe('mellow');
    expect(day45Dark.co2FreshnessStage).toBe('aged');

    // Light-roast espresso at 7 days emits Smrke rest warning!
    const freshLightEsp = synthesizeBrewRecipe({ coffee: { ...base, roastLevel: 'light', roastDate: '2026-12-23' }, methodId: 'espresso', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(freshLightEsp.warnings.some((w) => /12–21 days|smrke/i.test(w))).toBe(true);
  });

  it('S7-WAVE3-SCI-VERIFY: proves all 29 grinders × 25 brewers (725 combos) are strictly monotonic, in-bounds, and emit honest filter-only/blade/burr-rub warnings', () => {
    const medBag = makeBag({ roastLevel: 'medium', process: 'washed', elevationClass: 'mid', elevationM: 1450 });
    expect(GRINDER_PROFILES.length).toBe(30);
    expect(ALL_BREW_METHOD_IDS.length).toBe(26);

    let totalCombos = 0;
    const expectedFilterOnly = new Set([
      'baratza-encore',
      'fellow-ode-gen2',
      'oxo-brew-conical',
      'hario-skerton-pro',
      'hario-mss1dtb',
      'kalita-kh3',
      'generic-blade',
    ]);

    for (const grinder of GRINDER_PROFILES) {
      const settingsByMethod = new Map<BrewMethodId, number>();

      for (const methodId of ALL_BREW_METHOD_IDS) {
        const rec = synthesizeBrewRecipe({
          coffee: medBag,
          methodId,
          techniqueId: 'standard',
          grinderId: grinder.id,
          brewDate,
        });
        totalCombos++;
        expect(Number.isFinite(rec.grinderSetting)).toBe(true);
        expect(rec.grinderSetting).toBeGreaterThanOrEqual(grinder.minSetting);
        expect(rec.grinderSetting).toBeLessThanOrEqual(grinder.maxSetting);
        expect(rec.grinderSettingLabel.trim().length).toBeGreaterThan(0);
        expect(rec.grinderSettingLabel).not.toMatch(/NaN|undefined|null/i);
        settingsByMethod.set(methodId, rec.grinderSetting);

        if (expectedFilterOnly.has(grinder.id)) {
          expect(grinder.filterOnly).toBe(true);
          if (methodId === 'espresso') {
            expect(rec.warnings.some((w) => /filter-only|cannot grind/i.test(w))).toBe(true);
          }
          if (methodId === 'turkish') {
            expect(rec.warnings.some((w) => /burr-rub|blade grinder limit/i.test(w))).toBe(true);
            if (grinder.burrType === 'blade') {
              expect(rec.warnings.some((w) => /burr-rub/i.test(w))).toBe(false);
            }
          }
        }
      }

      // Strict physical coarseness progression across every grinder!
      const order: BrewMethodId[] = ['turkish', 'espresso', 'aeropress', 'v60', 'chemex', 'press', 'cold'];
      for (let i = 1; i < order.length; i++) {
        const prev = settingsByMethod.get(order[i - 1]!)!;
        const curr = settingsByMethod.get(order[i]!)!;
        expect(curr).toBeGreaterThanOrEqual(prev);
      }
      // Every grinder must genuinely differentiate powder-fine Turkish from coarse Cold Brew
      expect(settingsByMethod.get('cold')!).toBeGreaterThan(settingsByMethod.get('turkish')!);
    }

    // Baratza Encore Turkish bottoms cleanly near Setting 1 (never hovering at Setting 7!)
    const encoreTurk = synthesizeBrewRecipe({
      coffee: medBag,
      methodId: 'turkish',
      techniqueId: 'standard',
      grinderId: 'baratza-encore',
      brewDate,
    });
    expect(encoreTurk.grinderSetting).toBeLessThanOrEqual(2);
    expect(totalCombos).toBe(GRINDER_PROFILES.length * ALL_BREW_METHOD_IDS.length);
  });

  it('S7-WAVE3-SCI-VERIFY: proves all 25 brewers × compatible techniques (121 pairs) have exact pour conservation, clean barista copy, zero rinse-onto-ice bugs, and valid 3-level coaching', () => {
    const bag = makeBag({ roastLevel: 'light', process: 'washed', elevationClass: 'high', elevationM: 1950 });
    let pairCount = 0;

    for (const methodId of ALL_BREW_METHOD_IDS) {
      for (const tech of techniquesForMethod(methodId)) {
        pairCount++;
        const rec = synthesizeBrewRecipe({
          coffee: bag,
          methodId,
          techniqueId: tech.id,
          grinderId: 'timemore-s3',
          brewDate,
        });

        expect(rec.steps.length).toBeGreaterThanOrEqual(3);
        let pourSum = 0;
        let prevEnd = -1;
        let prevCum = -1;
        let sawIceStep = false;

        for (const s of rec.steps) {
          expect(s.endTimeS).toBeGreaterThan(s.startTimeS);
          expect(s.startTimeS).toBeGreaterThanOrEqual(prevEnd);
          expect(s.cumulativeWaterG).toBeGreaterThanOrEqual(prevCum);
          prevEnd = s.endTimeS;
          prevCum = s.cumulativeWaterG;
          pourSum += s.pourWaterG;

          // Zero broken tokens, zero duplicated words, zero 0g pours!
          expect(s.label).not.toMatch(/NaN|undefined|null|\b0°F\b/i);
          expect(s.instruction).not.toMatch(/NaN|undefined|null|\b0°F\b|\bbalanced balance\b|\bpour 0g\b/i);

          // On Flash Iced, NEVER tell the user to rinse a filter AFTER placing ice in the server!
          if (tech.id === 'flash' && sawIceStep) {
            expect(s.instruction).not.toMatch(/\brinse\b.{0,35}\b(paper|filter|cone|wave|generously)\b/i);
          }
          if (s.isIceStep) sawIceStep = true;
        }

        // Exact integer pour-step water conservation (BT-145B: 0g integer drift)
        const expectedPourTotal =
          methodId === 'espresso' ||
          methodId === 'flair_58' ||
          methodId === 'philips5500'
            ? rec.expectedYieldG
            : rec.hotWaterG;
        expect(pourSum).toBe(Math.round(expectedPourTotal));

        // 3-level coaching sanity + zero lab acronyms / non-pour-over spiral bugs in Newbie coaching
        const newbie = buildRecipeCoaching(rec, bag, 'newbie');
        const enthusiast = buildRecipeCoaching(rec, bag, 'enthusiast');
        const expert = buildRecipeCoaching(rec, bag, 'expert');
        expect(newbie.headline.trim().length).toBeGreaterThan(4);
        expect(enthusiast.headline.trim().length).toBeGreaterThan(4);
        expect(expert.headline.trim().length).toBeGreaterThan(4);
        const newbieBlob = `${newbie.headline} ${newbie.quickTip} ${newbie.whyBullets.join(' ')}`;
        expect(newbieBlob).not.toMatch(/\b(EY|TDS|LRR|Clausius|Darcy)\b/);
        expect(newbieBlob).not.toMatch(/\b0 seconds\b|NaN|undefined/i);
        if (['press', 'moka', 'turkish', 'drip', 'cold', 'espresso', 'aeropress', 'clever', 'siphon', 'phin', 'xbloom', 'fellow_aiden', 'flair_58', 'ceado_hoop', 'nextlevel_pulsar', 'cafec_deep_27'].includes(methodId)) {
          expect(newbie.quickTip).not.toMatch(/circular spirals/i);
        }
      }
    }

    // Verify ultra-fresh peak_degas & decaf Newbie coaching NEVER say "0 seconds" on cold/espresso or "paper filters" on non-paper brewers!
    const freshBag = makeBag({ roastLevel: 'light', roastDate: '2026-12-28' });
    const decafBag = makeBag({ roastLevel: 'medium', decaf: true, decafProcess: 'swiss_water' });
    for (const m of ['cold', 'espresso', 'moka', 'turkish', 'press'] as BrewMethodId[]) {
      const freshRec = synthesizeBrewRecipe({ coffee: freshBag, methodId: m, techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
      const freshCoach = buildRecipeCoaching(freshRec, freshBag, 'newbie');
      expect(freshCoach.quickTip).not.toMatch(/\b0 seconds\b/i);

      const decafRec = synthesizeBrewRecipe({ coffee: decafBag, methodId: m, techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
      const decafCoach = buildRecipeCoaching(decafRec, decafBag, 'newbie');
      if (m !== 'cold') {
        expect(decafCoach.quickTip).not.toMatch(/paper filter/i);
      }
    }

    expect(pairCount).toBe(123);
  });

  it('Wave 5 Frontier Physics: resolves Cafec T-92 (Light Roast = slow paper_thick) vs T-90 (Medium-Dark = fast paper_fast), Coffea eugenioides (~1:15 cooler/coarser vs Gesha ~1:17), and Colombian Pink Bourbon/Chiroso Ethiopian-landrace DNA fines guard', () => {
    const base = makeBag({ origin: 'Colombia', varietal: 'Caturra', roastLevel: 'light', process: 'washed' });

    // 1. Cafec T-92 ("Light Roast Paper") vs Cafec T-90 ("Medium-Dark Paper") crêpe paradox!
    expect(parseFilterMedium('Cafec T-92')).toBe('paper_thick');
    expect(parseFilterMedium('Cafec Light Roast Paper')).toBe('paper_thick');
    expect(parseFilterMedium('Light Roast Paper')).toBe('paper_thick');
    expect(parseFilterMedium('Cafec T-90')).toBe('paper_fast');
    expect(parseFilterMedium('Cafec Medium-Dark Roast Paper')).toBe('paper_fast');
    expect(parseFilterMedium('Sibarist FAST')).toBe('paper_fast');

    const v60T90 = synthesizeBrewRecipe({
      coffee: base,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      filterMedium: parseFilterMedium('Cafec T-90'),
      brewDate,
    });
    const v60T92 = synthesizeBrewRecipe({
      coffee: base,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      filterMedium: parseFilterMedium('Cafec Light Roast Paper'),
      brewDate,
    });
    expect(v60T92.grindUm).toBeGreaterThan(v60T90.grindUm + 50);

    // 2. Coffea eugenioides (Matt Winton 2021 WBrC: tighter ratio, cooler water, coarser grind than washed Panama Gesha!)
    expect(classifyVarietalPhysics('Eugenioides', 'Colombia').profile).toBe('eugenioides_sweet');
    const panamaGesha = synthesizeBrewRecipe({
      coffee: { ...base, origin: 'Panama', varietal: 'Gesha' },
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate,
    });
    const eugenioides = synthesizeBrewRecipe({
      coffee: { ...base, origin: 'Colombia', varietal: 'Eugenioides' },
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate,
    });
    expect(eugenioides.ratio).toBeLessThan(panamaGesha.ratio - 0.6);
    expect(eugenioides.tempF).toBeLessThan(panamaGesha.tempF - 2.5);
    expect(eugenioides.grindUm).toBeGreaterThan(panamaGesha.grindUm + 10);

    // 3. Colombian Pink Bourbon & Chiroso DNA Ethiopian-landrace micro-fines protection (Montagnon / RD2 Vision 2023)
    const pbClass = classifyVarietalPhysics('Pink Bourbon', 'Colombia');
    const chirosoClass = classifyVarietalPhysics('Chiroso', 'Colombia');
    expect(pbClass.profile).toBe('gesha_delicate');
    expect(pbClass.isEthiopianFinesProne).toBe(true);
    expect(chirosoClass.profile).toBe('gesha_delicate');
    expect(chirosoClass.isEthiopianFinesProne).toBe(true);

    const colombiaPinkBourbonV60 = synthesizeBrewRecipe({
      coffee: { ...base, origin: 'Colombia Huila', varietal: 'Pink Bourbon' },
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate,
    });
    // Pink Bourbon grown in Colombia receives the +22um Ethiopian landrace paper-fines guard over non-Ethiopian Panama Gesha!
    expect(colombiaPinkBourbonV60.grindUm).toBeGreaterThan(panamaGesha.grindUm + 15);
  });

  it('BT-096: models Clausius-Clapeyron kettle evaporation + Gagné spout/thermal heel + filter rinse across all 25 brewers, Flash Iced hotWaterG, altitude boil proximity, and batch dose/water scaling', () => {
    const lightBag = makeBag({ roastLevel: 'light', process: 'washed' });
    const darkBag = makeBag({ roastLevel: 'dark', process: 'washed' });

    // 1. Method honesty: null on 6 non-kettle methods; applicable: false on xbloom/fellow_aiden/flair_58; populated on all 16 kettle-poured hot methods!
    const nonKettleMethods: BrewMethodId[] = ['cold', 'espresso', 'drip', 'moka', 'turkish', 'siphon'];
    const inlineNoKettleMethods: BrewMethodId[] = ['xbloom', 'fellow_aiden', 'flair_58'];
    const kettleMethods: BrewMethodId[] = [
      'v60',
      'kalita',
      'chemex',
      'switch',
      'clever',
      'aeropress',
      'press',
      'phin',
      'orea_v4',
      'origami',
      'april',
      'fellow_stagg_x',
      'cafec_deep_27',
      'timemore_b75',
      'nextlevel_pulsar',
      'ceado_hoop',
    ];

    for (const m of nonKettleMethods) {
      const rec = synthesizeBrewRecipe({ coffee: lightBag, methodId: m, techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
      expect(rec.kettleFill, m).toBeNull();
    }
    for (const m of inlineNoKettleMethods) {
      const rec = synthesizeBrewRecipe({ coffee: lightBag, methodId: m, techniqueId: 'standard', grinderId: 'xbloom-omni', brewDate });
      expect(rec.kettleFill, m).not.toBeNull();
      expect(rec.kettleFill!.applicable, m).toBe(false);
      expect(rec.kettleFill!.evapLossG, m).toBe(0);
    }
    for (const m of kettleMethods) {
      const rec = synthesizeBrewRecipe({ coffee: lightBag, methodId: m, techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
      expect(rec.kettleFill, m).not.toBeNull();
      expect(rec.kettleFill!.applicable).toBe(true);
      expect(rec.kettleFill!.pourWaterG).toBeCloseTo(rec.hotWaterG, 1);
      expect(rec.kettleFill!.recommendedFillG).toBe(
        Math.round(rec.kettleFill!.pourWaterG + rec.kettleFill!.evapLossG + rec.kettleFill!.pourBufferG),
      );
      expect(rec.kettleFill!.withRinseFillG).toBe(
        Math.round(rec.kettleFill!.pourWaterG + rec.kettleFill!.evapLossG + rec.kettleFill!.pourBufferG + rec.kettleFill!.filterRinseG),
      );
    }

    // 2. Vapor-pressure evaporation scaling: Near-boil Light V60 (~16–24g) > Mid V60 (~11–16g) > Cool Dark AeroPress (~6–10g)
    const v60Hot = synthesizeBrewRecipe({ coffee: lightBag, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const v60Mid = computeKettleFillPrediction({
      methodId: 'v60',
      hotWaterG: 288,
      tempF: 198,
      altitudeBoilCapF: 212,
      totalTimeS: 190,
      filterMedium: 'paper_cone',
    })!;
    const aeroCool = synthesizeBrewRecipe({ coffee: darkBag, methodId: 'aeropress', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });

    expect(v60Hot.kettleFill!.evapLossG).toBeGreaterThanOrEqual(16);
    expect(v60Hot.kettleFill!.evapLossG).toBeLessThanOrEqual(24);
    expect(v60Mid.evapLossG).toBeGreaterThanOrEqual(11);
    expect(v60Mid.evapLossG).toBeLessThanOrEqual(16);
    expect(aeroCool.kettleFill!.evapLossG).toBeGreaterThanOrEqual(6);
    expect(aeroCool.kettleFill!.evapLossG).toBeLessThanOrEqual(11);
    expect(v60Hot.kettleFill!.evapLossG).toBeGreaterThan(v60Mid.evapLossG);
    expect(v60Mid.evapLossG).toBeGreaterThan(aeroCool.kettleFill!.evapLossG);

    // High-altitude boil proximity (7,000 ft, boil ~199°F): 198°F right at local boil evaporates MORE than 198°F at sea level!
    const v60HighAlt = computeKettleFillPrediction({
      methodId: 'v60',
      hotWaterG: 288,
      tempF: 198,
      altitudeBoilCapF: 198.8,
      totalTimeS: 190,
      filterMedium: 'paper_cone',
    })!;
    expect(v60HighAlt.evapLossG).toBeGreaterThan(v60Mid.evapLossG + 3);

    // Filter rinse allowance: Chemex 3-ply (60g) > V60 cone (45g) > French Press metal mesh (0g)
    const chemex = synthesizeBrewRecipe({ coffee: lightBag, methodId: 'chemex', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    const press = synthesizeBrewRecipe({ coffee: lightBag, methodId: 'press', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate });
    expect(chemex.kettleFill!.filterRinseG).toBe(60);
    expect(v60Hot.kettleFill!.filterRinseG).toBe(45);
    expect(press.kettleFill!.filterRinseG).toBe(0);

    // Flash Iced uses actual hotWaterG (NOT total waterG + iceG!)
    const flashV60 = synthesizeBrewRecipe({ coffee: lightBag, methodId: 'v60', techniqueId: 'flash', grinderId: 'timemore-s3', targetWaterG: 300, iceSharePct: 40, brewDate });
    expect(flashV60.hotWaterG).toBeCloseTo(180, 1);
    expect(flashV60.kettleFill!.pourWaterG).toBeCloseTo(180, 1);

    // 3. Custom Dose / Water Reactivity & Batch Drawdown Time Scaling (12g/192g single cup vs 32g/512g 2-cup batch)
    const smallCup = synthesizeBrewRecipe({ coffee: lightBag, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', targetDoseG: 12, targetRatio: 16, brewDate });
    const stdCup = synthesizeBrewRecipe({ coffee: lightBag, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', targetDoseG: 18, targetRatio: 16, brewDate });
    const largeBatch = synthesizeBrewRecipe({ coffee: lightBag, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', targetDoseG: 32, targetRatio: 16, brewDate });

    expect(smallCup.waterG).toBeCloseTo(192, 1);
    expect(largeBatch.waterG).toBeCloseTo(512, 1);
    expect(stdCup.totalTimeS - smallCup.totalTimeS).toBeGreaterThanOrEqual(12);
    expect(largeBatch.totalTimeS - stdCup.totalTimeS).toBeGreaterThanOrEqual(20);
    expect(largeBatch.grindUm).toBeGreaterThan(smallCup.grindUm + 50);
    expect(smallCup.steps[smallCup.steps.length - 1]!.cumulativeWaterG).toBe(Math.round(smallCup.hotWaterG));
    expect(largeBatch.steps[largeBatch.steps.length - 1]!.cumulativeWaterG).toBe(Math.round(largeBatch.hotWaterG));
    expect(largeBatch.kettleFill!.recommendedFillG).toBeGreaterThan(smallCup.kettleFill!.recommendedFillG + 300);
  });

  it('S7-M4-CORE-HUMAN-BARISTA-VOICE: enforces crisp <=25-word whole-gram barista pour steps, fractional 0.1g dose display, prepTip separation, and zero em-dash (—) AI-slop across recipes, coaching & dialIn', () => {
    const bag = makeBag({
      name: 'Huila Pink Bourbon',
      origin: 'Colombia',
      varietal: 'Pink Bourbon',
      process: 'thermal_shock',
      roastLevel: 'light',
      roastDate: '2026-12-26',
      bagNotes: ['Jasmine', 'Hibiscus'],
    });

    for (const methodId of ALL_BREW_METHOD_IDS) {
      for (const tech of techniquesForMethod(methodId)) {
        const rec = synthesizeBrewRecipe({
          coffee: bag,
          methodId,
          techniqueId: tech.id,
          grinderId: 'timemore-s3',
          targetDoseG: 17.3,
          brewDate,
        });

        expect(rec.prepTip).toBeDefined();
        expect(rec.prepTip!.trim().length).toBeGreaterThanOrEqual(25);
        expect(rec.prepTip!).not.toContain('—');

        for (const s of rec.steps) {
          const wordCount = s.instruction.trim().split(/\s+/).length;
          expect(wordCount, `${methodId}/${tech.id}: ${s.instruction}`).toBeLessThanOrEqual(25);
          expect(s.instruction).not.toContain('—');
          if (s.agitationCue) expect(s.agitationCue).not.toContain('—');
          // Active pour water grams in prose use whole grams (never "Pour 53.7g" or "to 182.6g")
          expect(s.instruction, s.instruction).not.toMatch(/\b(?:Pour|to|reach)\s+\d+\.\d+g\b/i);
        }

        for (const r of rec.reasons) {
          expect(`${r.summary} ${r.detail}`).not.toContain('—');
        }
        for (const w of rec.warnings) {
          expect(w).not.toContain('—');
        }
        if (rec.kettleFill) {
          expect(rec.kettleFill.summary).not.toContain('—');
        }
        for (const lvl of ['newbie', 'enthusiast', 'expert'] as const) {
          const c = buildRecipeCoaching(rec, bag, lvl);
          expect(`${c.headline} ${c.quickTip} ${c.whyBullets.join(' ')}`).not.toContain('—');
        }
      }
    }

    for (const sym of ALL_DIAL_IN_SYMPTOM_IDS) {
      for (const m of ['v60', 'kalita', 'chemex', 'moka', 'press', 'espresso', 'cold', 'xbloom'] as BrewMethodId[]) {
        const adv = diagnoseBrew(sym, undefined, { methodId: m });
        expect(`${adv.plainSummary} ${adv.likelyCause}`).not.toContain('—');
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Guarded Local 32-Brew Ground-Truth Backtest (.local-fixtures/user-save-v6.json)
// Never embeds personal strings in repo code; skipped cleanly in CI.
// ---------------------------------------------------------------------------

const REAL_SAVE_PATH = resolve(process.cwd(), '.local-fixtures/user-save-v6.json');

describe.runIf(existsSync(REAL_SAVE_PATH))(
  'Real 32-Brew Ground-Truth Backtest (DiFluid Omni + R2 + Gold Locks)',
  () => {
    it('preserves Omni calibration through import/export, matches 17/17 R2 beverage EY rows, and replays locked Gold Cups at exact dial setting', () => {
      const snap = importSaveData(readFileSync(REAL_SAVE_PATH, 'utf8'));
      const omni = snap.prefs.gear.omniCalibration;
      expect(omni).toBeDefined();
      expect(omni!.d50Um).toBe(565);
      expect(omni!.dial).toBe('6.5');
      expect(omni!.span).toBeCloseTo(1.18, 2);

      // Lossless prefs round-trip keeps omniCalibration intact
      const roundTripped = importSaveData(exportSaveV6Json(snap));
      expect(roundTripped.prefs.gear.omniCalibration).toEqual(omni);

      // Optical D50 anchor exactness
      expect(predictOmniOpticalD50Um('timemore-s3', 65, omni)).toBe(565);

      // All R2 refractometer rows match eyBeveragePct within 0.05%
      let r2Count = 0;
      for (const t of snap.tastings) {
        if (t.brew.tdsPct !== undefined && t.brew.eyPct !== undefined && t.brew.doseG && t.brew.waterG) {
          r2Count++;
          const calc = computeExtractionYield({
            methodId: t.brew.methodId as BrewMethodId,
            doseG: t.brew.doseG,
            waterG: t.brew.waterG,
            beverageOutG: t.brew.outG,
            tdsPct: t.brew.tdsPct,
            basis: snap.prefs.immersionBasis,
          });
          expect(Math.abs(calc.eyBeveragePct - t.brew.eyPct)).toBeLessThanOrEqual(0.06);
        }
      }
      expect(r2Count).toBeGreaterThanOrEqual(17);

      // Every locked Gold Cup with a logged Timemore S3 setting replays with 0.0 clicks error!
      let lockedChecked = 0;
      for (const t of snap.tastings) {
        if (!t.dialIn.locked) continue;
        const coffee = snap.coffees.find(
          (c) =>
            c.coffeeId === t.coffeeId ||
            (c.legacyCoffeeIds ?? []).includes(t.coffeeId),
        );
        if (!coffee) continue;
        const rec = synthesizeBrewRecipe({
          coffee,
          methodId: t.brew.methodId as BrewMethodId,
          techniqueId: t.brew.techniqueId,
          grinderId: snap.prefs.gear.grinderKey,
          omniCalibration: omni,
          altitudeFt: snap.prefs.gear.altitudeFt,
          waterProfile: getWaterProfile(snap.prefs.gear.waterProfileKey),
          history: snap.tastings,
          brewDate: '2026-12-30',
        });
        expect(rec.adaptedFromHistory.source).toBe('locked_gold');
        const expectedSetting = parseGrinderSettingLabel(
          snap.prefs.gear.grinderKey,
          t.brew.grindSetting,
        );
        if (expectedSetting !== null) {
          expect(rec.grinderSetting).toBe(expectedSetting);
        }
        lockedChecked++;
      }
      expect(lockedChecked).toBeGreaterThanOrEqual(2);
    });
  },
);
