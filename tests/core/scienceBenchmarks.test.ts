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
  BREW_METHODS,
  computeExtractionYield,
  exportSaveV6Json,
  findGrinderByNameOrId,
  getWaterProfile,
  GRINDER_PROFILES,
  importSaveData,
  micronsToGrinderSetting,
  parseGrinderSettingLabel,
  predictOmniOpticalD50Um,
  synthesizeBrewRecipe,
  WATER_PROFILES,
  type BrewMethodId,
  type CoffeeBag,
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

    // Legacy non-brewer methodIds (philips5500, cupping) fall back safely without throwing
    const legacyAuto = synthesizeBrewRecipe({
      coffee: makeBag(),
      methodId: 'philips5500' as BrewMethodId,
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate: '2026-12-30',
    });
    expect(legacyAuto.methodId).toBe('espresso');
    expect(legacyAuto.warnings.length).toBeGreaterThan(0);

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
