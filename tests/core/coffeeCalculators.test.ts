/**
 * Sprint 8 Core Unit Suite — 6 Barista Calculators (`src/core/calculators/coffeeCalculators.ts`):
 *   1. Water-Poured vs. Beverage-Yield Ratio (`1:14.6` immersion vs `1:16.7` V60), Bypass & Flash-Iced
 *   2. Refractometer `TDS% <-> EY%` Bidirectional Solver (`0.85 * Brix`, Liang Eq. 4)
 *   3. Pharmacokinetic Caffeine & Bedtime Half-Life Solver (Bateman + Exponential + Build-145 After-Midnight Rule)
 *   4. 2-Bag Value, Cost-Per-Cup, Burn-Down (`cupsLeft`), Bulk-Trap & Exact `12 * monthlySavings` / Zero `"0% more"`
 *   5. IUPAC Water Chemistry Mineral Concentrate Dosing & Tap+RO Blend Solver
 *   6. Cross-Grinder 29-Profile Translator (with `xbloom-omni` 1-80 & RPM) + CO2 Roast-Rest & Freezer Split Planner
 */

import { describe, expect, it } from 'vitest';
import {
  ALL_BREW_METHOD_IDS,
  bagEconomicsInputFromSavedRecord,
  calculateCustomWaterMinerals,
  classifyOpticalMicronBand,
  compareTwoBagsValue,
  estimateDrinkCaffeineMg,
  evaluateBagEconomics,
  evaluateOmniParticleDistribution,
  evaluatePourTapPacer,
  formatMinutesAsClock12h,
  GRINDER_PROFILES,
  planRoastRestingWindow,
  solveBrewRatioAndYield,
  solveCaffeineBedtimeTimeline,
  solveConcentrateBypassDilution,
  solveFlashIcedSplit,
  solveRefractometerExtraction,
  solveTapRoWaterBlend,
  translateGrinderSettingAcrossCatalog,
  WATER_SALT_MG_PER_L_PER_PPM_CACO3,
  type CoffeeBag,
} from '../../src/core';

describe('Suite 1 & 2: Conservation-of-Mass Ratio/Yield, Bypass, Flash-Iced & Refractometer Solvers', () => {
  it('reproduces Build-145 exact percolation 1:16.7 vs Liang immersion 1:14.6 ratios at 1.35% TDS / 20% EY', () => {
    const v60 = solveBrewRatioAndYield({
      methodId: 'v60',
      mode: 'target_strength_to_ratio',
      tdsPct: 1.35,
      targetEyPct: 20.0,
    });
    expect(v60.ok).toBe(true);
    expect(v60.waterToCoffeeRatio).toBe(16.7);

    for (const immMethod of ['press', 'clever', 'switch'] as const) {
      const imm = solveBrewRatioAndYield({
        methodId: immMethod,
        mode: 'target_strength_to_ratio',
        tdsPct: 1.35,
        targetEyPct: 20.0,
      });
      expect(imm.ok).toBe(true);
      expect(imm.accountingBasis).toBe('liang_full_immersion');
      expect(imm.waterToCoffeeRatio).toBe(14.6);
    }

    // AeroPress and Siphon expose the hybrid dual range [14.6, percolation]
    const aero = solveBrewRatioAndYield({
      methodId: 'aeropress',
      mode: 'target_strength_to_ratio',
      tdsPct: 1.35,
      targetEyPct: 20.0,
    });
    expect(aero.hybridRatioRange).toEqual([14.6, 16.3]);
  });

  it('round-trips water_to_cup <-> cup_to_water across all 14 brew methods including Moka and Turkish', () => {
    for (const methodId of ALL_BREW_METHOD_IDS) {
      const forward = solveBrewRatioAndYield({
        methodId,
        mode: 'water_to_cup',
        doseG: 18,
        waterPouredG: methodId === 'espresso' ? 58 : 288,
      });
      expect(forward.ok).toBe(true);
      expect(forward.expectedBeverageG).toBeGreaterThan(0);

      const inverse = solveBrewRatioAndYield({
        methodId,
        mode: 'cup_to_water',
        desiredBeverageG: forward.expectedBeverageG,
        ratio:
          methodId === 'espresso'
            ? forward.beverageToCoffeeRatio
            : forward.waterToCoffeeRatio,
      });
      expect(inverse.ok).toBe(true);
      expect(inverse.waterPouredG).toBeCloseTo(forward.waterPouredG, 0);
    }
  });

  it('solves concentrate bypass dilution and Flash-Iced enthalpy split accurately', () => {
    const invBypass = solveConcentrateBypassDilution({
      concentrateBeverageG: 160,
      concentrateTdsPct: 2.7,
      targetTdsPct: 1.35,
      doseG: 20,
    });
    expect(invBypass.ok).toBe(true);
    expect(invBypass.bypassWaterG).toBe(160);
    expect(invBypass.finalBeverageG).toBe(320);

    const fwdBypass = solveConcentrateBypassDilution({
      concentrateBeverageG: 160,
      concentrateTdsPct: 2.7,
      bypassWaterG: 160,
    });
    expect(fwdBypass.finalTdsPct).toBe(1.35);

    // Rejects impossible "dilution" to a stronger TDS
    const impossible = solveConcentrateBypassDilution({
      concentrateBeverageG: 160,
      concentrateTdsPct: 1.3,
      targetTdsPct: 1.5,
    });
    expect(impossible.ok).toBe(false);

    const flash = solveFlashIcedSplit({
      doseG: 20,
      totalRatio: 15.5,
      iceSharePct: 40,
    });
    expect(flash.hotWaterPouredG + flash.carafeIceG).toBeCloseTo(310, 1);
    expect(flash.fullyMeltsAndChills).toBe(true);
    expect(flash.estimatedEquilibriumTempC).toBeLessThanOrEqual(10);
  });

  it('solves refractometer TDS% <-> EY% bidirectionally for both percolation and Liang immersion (plus 0.85 * Brix)', () => {
    const brixFwd = solveRefractometerExtraction({
      methodId: 'v60',
      doseG: 18,
      waterPouredG: 300,
      beverageWeightG: 264,
      brix: 1.6, // 0.85 * 1.6 = 1.36% TDS
    });
    expect(brixFwd.tdsPct).toBe(1.36);
    expect(brixFwd.primaryBasisLabel).toBe('Cup Beverage');
    expect(brixFwd.primaryEyPct).toBeCloseTo(19.95, 1);

    const fpInv = solveRefractometerExtraction({
      methodId: 'press',
      doseG: 20,
      waterPouredG: 292,
      targetEyPct: 20.0,
    });
    expect(fpInv.primaryBasisLabel).toBe('Liang Total-Water');
    expect(fpInv.tdsPct).toBeCloseTo(1.35, 1);
  });
});

describe('Suite 3: Pharmacokinetic Caffeine & Build-145 After-Midnight Bedtime Solver', () => {
  it('differentiates all species (Robusta > Arabica > Laurina > Eugenioides > Decaf) and formats 12h clocks', () => {
    expect(formatMinutesAsClock12h(0)).toBe('12:00 AM');
    expect(formatMinutesAsClock12h(750)).toBe('12:30 PM');

    const rob = estimateDrinkCaffeineMg({ methodId: 'v60', doseG: 18, species: 'robusta' });
    const ara = estimateDrinkCaffeineMg({ methodId: 'v60', doseG: 18, species: 'arabica' });
    const lau = estimateDrinkCaffeineMg({ methodId: 'v60', doseG: 18, species: 'laurina' });
    const eug = estimateDrinkCaffeineMg({ methodId: 'v60', doseG: 18, species: 'eugenioides' });
    const swp = estimateDrinkCaffeineMg({
      methodId: 'v60',
      doseG: 18,
      decaf: true,
      decafProcess: 'swiss_water',
    });

    expect(rob.caffeineMg.mid).toBeGreaterThan(ara.caffeineMg.mid);
    expect(ara.caffeineMg.mid).toBeGreaterThan(lau.caffeineMg.mid);
    expect(lau.caffeineMg.mid).toBeGreaterThan(eug.caffeineMg.mid);
    expect(eug.caffeineMg.mid).toBeGreaterThan(swp.caffeineMg.mid);
    expect(swp.caffeineMg.mid).toBeGreaterThan(0.5);
    expect(swp.caffeineMg.mid).toBeLessThan(5);
  });

  it('enforces the Build-145 after-midnight rule: a 12:30 AM drink counts toward the upcoming 2:00 AM bedtime, not 23 hours earlier', () => {
    // Wake at 8:00 AM (480), bedtime at 2:00 AM after midnight (120)
    // Late espresso drunk at 12:30 AM (30 minutes after midnight => < wakeMinutes!)
    const timeline = solveCaffeineBedtimeTimeline({
      wakeMinutes: 480,
      bedMinutes: 120,
      halfLifeHours: 5.0,
      bedtimeThresholdMg: 35,
      drinks: [
        {
          kind: 'custom',
          customMg: 140,
          timeMinutes: 30, // 12:30 AM (1.5h before 2:00 AM bedtime!)
          label: 'Midnight Espresso',
        },
      ],
    });

    expect(timeline.bedTimelineHour).toBe(26);
    expect(timeline.scheduledDrinks[0]?.countedAfterMidnight).toBe(true);
    expect(timeline.scheduledDrinks[0]?.effectiveTimelineHour).toBe(24.5);
    // Only 1.5 hours elapsed before 2:00 AM bedtime -> > 100 mg still active (NEVER decayed by 25.5 hours to ~4 mg!)
    expect(timeline.remainingAtBedtimeMg.mid).toBeGreaterThan(100);
    expect(timeline.overBedtimeThreshold).toBe(true);
    expect(timeline.sleepDisruptionRisk).toBe('high');
  });
});

describe('Suite 4: 2-Bag Value, Burn-Down, Bulk-Trap & Build-145 Exact 12x Monthly / Zero "0% more" Laws', () => {
  it('enforces yearlySavings === 12 * monthlySavings to the penny and NEVER outputs "0% more" or "0% less" on near-ties', () => {
    const bagA: CoffeeBag = {
      id: 'b1',
      coffeeId: 'b1',
      roaster: 'Sey',
      name: 'Bag A',
      origin: 'Colombia',
      species: 'arabica',
      blend: false,
      roastLevel: 'light',
      process: 'washed',
      decaf: false,
      elevationClass: 'high',
      bagNotes: [],
      bagWeightG: 250,
      remainingG: 90,
      price: 22,
      currency: '$',
    };
    const econA = evaluateBagEconomics(
      bagEconomicsInputFromSavedRecord(bagA, {
        doseG: 18,
        cupsPerDay: 2,
        cafeCupPrice: 5.5,
      }),
    );
    expect(econA.cupsLeft).toBe(5);
    expect(econA.yearlyCost).toBe(Number((12 * econA.monthlyCost).toFixed(2)));
    expect(econA.yearlyCafeSavings).toBe(
      Number((12 * econA.monthlyCafeSavings!).toFixed(2)),
    );

    // Distinct bag comparison: 250g @ $24 vs 340g @ $19
    const cmp = compareTwoBagsValue(
      { name: 'Micro-Lot 250g', price: 24, bagWeightG: 250 },
      { name: 'Daily 12oz', price: 19, size: 12, sizeUnit: 'oz' },
      { doseG: 18, cupsPerDay: 2 },
    );
    expect(cmp.ok).toBe(true);
    expect(cmp.cheaper).toBe('b');
    expect(cmp.yearlySavings).toBe(
      Number((12 * cmp.monthlySavings).toFixed(2)),
    );

    // Near-tie (< 1% apart: $20.00 / 340g vs $20.12 / 340g -> 0.6% gap) MUST be 'same' and NEVER contain "0%"
    const nearTie = compareTwoBagsValue(
      { name: 'Bag One', price: 20.0, bagWeightG: 340, doseG: 18, cupsPerDay: 1.5 },
      { name: 'Bag Two', price: 20.12, bagWeightG: 340, doseG: 18, cupsPerDay: 1.5 },
    );
    expect(nearTie.cheaper).toBe('same');
    expect(nearTie.headline).not.toMatch(/0%\s*(?:more|less|cheaper)/i);

    // Bulk-trap detection: 5 lb (2,268g) dark roast unfrozen at 1 cup/day (18g) takes 126 days -> bulk trap!
    const bulk = evaluateBagEconomics({
      name: '5lb Dark Bulk',
      price: 68,
      size: 5,
      sizeUnit: 'lb',
      doseG: 18,
      cupsPerDay: 1,
      roastLevel: 'dark',
      isFrozen: false,
    });
    expect(bulk.isBulkTrap).toBe(true);
    expect(bulk.staleCupsAtRisk).toBeGreaterThan(50);
  });
});

describe('Suite 5 & 6: IUPAC Water Chemistry, 29-Grinder Translator & Roast-Resting Window Planner', () => {
  it('computes exact IUPAC salt masses, 1,000x stock mL, chloride boiler warnings, and Tap+RO blends', () => {
    expect(WATER_SALT_MG_PER_L_PER_PPM_CACO3.epsomHeptahydrate).toBeCloseTo(
      2.4626,
      3,
    );
    expect(WATER_SALT_MG_PER_L_PER_PPM_CACO3.sodiumBicarbonate).toBeCloseTo(
      1.6787,
      3,
    );

    const scaWater = calculateCustomWaterMinerals({
      batchVolumeL: 1.0,
      targetGhPpm: 68,
      targetKhPpm: 40,
      mgFractionOfGh01: 1.0, // 100% Epsom + Baking Soda
      bufferSalt: 'nahco3',
    });
    // 68 * 2.4626 mg = 167.46 mg = 0.167 g Epsom; 40 * 1.6787 mg = 67.15 mg = 0.067 g NaHCO3
    expect(scaWater.directDrySaltsG.epsomSaltG).toBeCloseTo(0.167, 3);
    expect(scaWater.directDrySaltsG.bufferSaltG).toBeCloseTo(0.067, 3);
    // 1,000x stock: 1 mL = 1 ppm in 1.0 L!
    expect(scaWater.stock1000x.doseIntoBatchMl.epsomStockMl).toBe(68);
    expect(scaWater.stock1000x.doseIntoBatchMl.bufferStockMl).toBe(40);
    expect(scaWater.chlorideCorrosionWarning).toBeNull();

    // High CaCl2 triggers >35 mg/L stainless boiler chloride corrosion warning
    const highChloride = calculateCustomWaterMinerals({
      batchVolumeL: 1.0,
      targetGhPpm: 120,
      targetKhPpm: 40,
      mgFractionOfGh01: 0.0,
      calciumForm: 'cacl2_dihydrate',
    });
    expect(highChloride.elementalIonsMgL.clMinus).toBeGreaterThan(35);
    expect(highChloride.chlorideCorrosionWarning).not.toBeNull();

    const blend = solveTapRoWaterBlend({
      tapGhPpm: 200,
      tapKhPpm: 120,
      targetKhPpm: 40,
      batchVolumeL: 1.0,
    });
    expect(blend.tapWaterMl).toBe(333);
    expect(blend.roWaterMl).toBe(667);
    expect(blend.resultingKhPpm).toBe(40);
  });

  it('translates grind settings across all 29 calibrated grinders (including xbloom-omni Step + RPM) and plans roast resting + cryo split', () => {
    expect(classifyOpticalMicronBand(170).id).toBe('turkish_powder');
    expect(classifyOpticalMicronBand(650).id).toBe('pourover_medium_fine');

    const translated = translateGrinderSettingAcrossCatalog({
      sourceGrinderId: 'comandante-c40',
      sourceSettingLabel: 'Click 22',
      coffeeForRpm: { roastLevel: 'light', process: 'washed', decaf: false },
    });
    expect(translated.resolvedMicrons).toBe(660);
    expect(translated.translations).toHaveLength(GRINDER_PROFILES.length);
    const xb = translated.translations.find(
      (g) => g.grinderId === 'xbloom-omni',
    )!;
    expect(xb.setting).toBe(46);
    expect(xb.recommendedXBloomRpm).toBe(80);
    expect(xb.settingLabel).toBe('Step 46 (80 RPM)');

    const restPlan = planRoastRestingWindow({
      roastDate: '2026-12-01',
      roastLevel: 'light',
      process: 'anaerobic',
      brewStyle: 'espresso',
      bagWeightG: 1000,
      doseG: 18,
      cupsPerDay: 1,
      now: '2026-12-05',
    });
    expect(restPlan.currentState).toBe('too_gassy');
    expect(restPlan.milestones.readyDay).toBeGreaterThanOrEqual(12);
    expect(restPlan.freezerSplitAdvice.shouldFreezePortion).toBe(true);
    expect(restPlan.freezerSplitAdvice.freezeNowG).toBeGreaterThan(200);
  });
});

describe('Suite 7 & 8: DiFluid Omni Particle Distribution Bench & Tap-Tempo Flow-Rate Pacer', () => {
  it('evaluates DiFluid Omni D10/D50/D90 span, Kozeny-Carman permeability, and ready-to-save OmniParticleCalibration', () => {
    // Real user Timemore S3 calibration benchmark: D10 = 198.4, D50 = 565, D90 = 862.6 -> span = 1.18
    const s3Omni = evaluateOmniParticleDistribution({
      d10Um: 198.4,
      d50Um: 565,
      d90Um: 862.6,
      grinderId: 'timemore-s3',
      settingValue: '6.5',
    });
    expect(s3Omni.span).toBe(1.18);
    expect(s3Omni.uniformityGrade).toBe('balanced_specialty');
    expect(s3Omni.calibration.d50Um).toBe(565);
    expect(s3Omni.calibration.span).toBe(1.18);
    expect(s3Omni.calibration.dial).toBe('6.5');
    expect(s3Omni.calibration.dialNumber).toBe(65);
    expect(s3Omni.wasReordered).toBe(false);

    // Tight unimodal flat burr distribution
    const flatUnimodal = evaluateOmniParticleDistribution({
      d10Um: 360,
      d50Um: 580,
      d90Um: 810,
      finesUnder100UmPct: 6.5,
      grinderId: 'fellow-ode-gen2',
      settingValue: '5.1',
    });
    expect(flatUnimodal.span).toBeLessThanOrEqual(1.05);
    expect(flatUnimodal.uniformityGrade).toBe('tight_unimodal');
    expect(flatUnimodal.kozenyCarmanPermeabilityFactor).toBeGreaterThan(1.0);

    // Excess fines choke + out-of-order auto-sort resilience
    const choked = evaluateOmniParticleDistribution({
      d10Um: 910,
      d50Um: 95,
      d90Um: 540,
      finesUnder100UmPct: 28,
    });
    expect(choked.wasReordered).toBe(true);
    expect(choked.d10Um).toBe(95);
    expect(choked.d50Um).toBe(540);
    expect(choked.d90Um).toBe(910);
    expect(choked.uniformityGrade).toBe('excess_fines_choke');
    expect(choked.predictedDrawdownShiftPct).toBeGreaterThan(15);
  });

  it('evaluates gooseneck Pour Tap-Pacer flow rate, Gagné stream regimes, and projected finish time', () => {
    // 0/1 tap -> awaiting_taps
    const waiting = evaluatePourTapPacer({
      startWaterG: 50,
      targetWaterG: 170,
      targetDurationS: 30, // target 4.0 g/s
      tapTimestampsMs: [1000],
    });
    expect(waiting.paceStatus).toBe('awaiting_taps');
    expect(waiting.targetFlowRateGps).toBe(4.0);

    // Tapping every 10g at 2,500ms intervals => 10g / 2.5s = 4.0 g/s -> on_pace & laminar_steady
    const onPace = evaluatePourTapPacer({
      startWaterG: 50,
      targetWaterG: 170,
      targetDurationS: 30,
      gramsPerTap: 10,
      tapTimestampsMs: [0, 2500, 5000, 7500, 10000],
    });
    expect(onPace.liveFlowRateGps).toBe(4.0);
    expect(onPace.paceStatus).toBe('on_pace');
    expect(onPace.streamRegime).toBe('laminar_steady');
    expect(onPace.pouredSoFarG).toBe(40);
    expect(onPace.remainingWaterG).toBe(80);
    expect(onPace.projectedDurationS).toBe(30);

    // Droplet breakup (< 2.2 g/s) when tapping 10g every 6.0s (= 1.67 g/s)
    const droplet = evaluatePourTapPacer({
      startWaterG: 0,
      targetWaterG: 120,
      targetDurationS: 30,
      gramsPerTap: 10,
      tapTimestampsMs: [0, 6000, 12000],
    });
    expect(droplet.streamRegime).toBe('droplet_breakup');
    expect(droplet.paceStatus).toBe('slow');
    expect(droplet.projectedDeltaS).toBeGreaterThan(20);

    // Live BLE paired scale weights exceeding 7.5 g/s -> turbulent_high_agitation & fast
    const fastBle = evaluatePourTapPacer({
      startWaterG: 50,
      targetWaterG: 200,
      targetDurationS: 35,
      tapTimestampsMs: [0, 2000, 4000, 6000],
      tapWeightReadingsG: [50, 68, 86, 104], // 54g in 6s = 9.0 g/s
    });
    expect(fastBle.liveFlowRateGps).toBe(9.0);
    expect(fastBle.streamRegime).toBe('turbulent_high_agitation');
    expect(fastBle.paceStatus).toBe('fast');
  });
});
