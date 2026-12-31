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
  invertOmniOpticalD50ToGrinderSetting,
  micronsToGrinderSetting,
  normalizeCurrencySymbol,
  parseGrinderSettingLabel,
  planRoastRestingWindow,
  solveBrewRatioAndYield,
  solveCaffeineBedtimeTimeline,
  solveConcentrateBypassDilution,
  solveFlashIcedSplit,
  solveRefractometerExtraction,
  solveTapRoWaterBlend,
  translateGrinderSettingAcrossCatalog,
  WATER_IUPAC_MOLAR_MASS_G_PER_MOL,
  WATER_MINERAL_TARGET_PRESETS,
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

    // Date.now() epoch millisecond timestamps (~1.8e12) work identically to performance.now()
    const epochBase = 1_798_700_000_000;
    const epochPaced = evaluatePourTapPacer({
      startWaterG: 40,
      targetWaterG: 140,
      targetDurationS: 22,
      gramsPerTap: 10,
      tapTimestampsMs: [epochBase, epochBase + 2200, epochBase + 4400],
    });
    expect(epochPaced.elapsedS).toBe(4.4);
    expect(epochPaced.liveFlowRateGps).toBeCloseTo(20 / 4.4, 2);
    expect(epochPaced.paceStatus).toBe('on_pace');
  });
});

describe('Sprint 10 QA Physics Kill-Criteria (#1-#5) & Hostile Input Torture Matrix', () => {
  it('Kill-Criterion #1: separates Percolation vs Immersion and Weighed Beverage Yield vs Pour Water (with editable L_ret default 2.0 g/g)', () => {
    // 1A. Percolation with pourWaterG + default L_ret = 2.0 g/g: m_bev = 250 - 2.0 * 15 = 220g -> EY = 220 * 1.45 / 15 = 21.27%
    const percFromPour = solveRefractometerExtraction({
      methodStyle: 'percolation',
      doseG: 15,
      pourWaterG: 250,
      tdsPct: 1.45,
    });
    expect(percFromPour.ok).toBe(true);
    expect(percFromPour.methodStyle).toBe('percolation');
    expect(percFromPour.liquidRetainedRatio).toBe(2.0);
    expect(percFromPour.estimatedBeverageG).toBe(220);
    expect(percFromPour.beverageWeightG).toBe(220);
    expect(percFromPour.beverageWeightSource).toBe('estimated_from_pour');
    expect(percFromPour.primaryBasisLabel).toBe('Cup Beverage');
    expect(percFromPour.primaryEyPct).toBeCloseTo((220 * 1.45) / 15, 2);

    // 1B. Editable L_ret via absorptionMlPerG / liquidRetainedRatio shifts estimatedBeverageG & EY% monotonically
    const percHigherRetention = solveRefractometerExtraction({
      methodStyle: 'percolation',
      doseG: 15,
      pourWaterG: 250,
      absorptionMlPerG: 2.4, // m_bev = 250 - 36 = 214g
      tdsPct: 1.45,
    });
    expect(percHigherRetention.liquidRetainedRatio).toBe(2.4);
    expect(percHigherRetention.estimatedBeverageG).toBe(214);
    expect(percHigherRetention.primaryEyPct).toBeCloseTo((214 * 1.45) / 15, 2);
    expect(percHigherRetention.primaryEyPct).toBeLessThan(percFromPour.primaryEyPct);

    // 1C. Explicit weighed beverageWeightG overrides pour-water estimate (EY% = m_bev * TDS% / doseG)
    const percMeasuredBev = solveRefractometerExtraction({
      methodStyle: 'percolation',
      doseG: 15,
      beverageWeightG: 225,
      tdsPct: 1.45,
    });
    expect(percMeasuredBev.beverageWeightSource).toBe('measured');
    expect(percMeasuredBev.beverageWeightG).toBe(225);
    expect(percMeasuredBev.primaryEyPct).toBeCloseTo((225 * 1.45) / 15, 2);

    // 1D. Immersion total-water physics (Liang Eq. 4 vs Standard Total-Water) at same 15g / 250g / 1.45% TDS
    const immLiang = solveRefractometerExtraction({
      methodStyle: 'immersion',
      doseG: 15,
      pourWaterG: 250,
      tdsPct: 1.45,
    });
    expect(immLiang.methodStyle).toBe('immersion');
    expect(immLiang.primaryBasisLabel).toBe('Liang Total-Water');
    expect(immLiang.primaryEyPct).toBeCloseTo(
      ((0.0145 / (1 - 0.0145)) * (250 / 15)) * 100,
      2,
    );
    expect(immLiang.primaryEyPct).toBeGreaterThan(percFromPour.primaryEyPct);

    const immStd = solveRefractometerExtraction({
      methodStyle: 'immersion',
      basis: 'standard_total_water',
      doseG: 15,
      pourWaterG: 250,
      tdsPct: 1.45,
    });
    expect(immStd.primaryBasisLabel).toBe('Standard Total-Water');
    expect(immStd.primaryEyPct).toBeCloseTo((250 * 1.45) / 15, 2);
  });

  it('Kill-Criterion #2: guarantees initialEyPct === finalEyPct to exact IEEE-754 floating-point equality across 24 bypass dilution combinations', () => {
    const combos: Array<{
      concG: number;
      initTds: number;
      targetTds?: number;
      bypassG?: number;
      doseG?: number;
    }> = [
      { concG: 160, initTds: 2.7, targetTds: 1.35, doseG: 20 },
      { concG: 150, initTds: 2.5, targetTds: 1.25, doseG: 18 },
      { concG: 180, initTds: 2.2, targetTds: 1.4, doseG: 22 },
      { concG: 120, initTds: 3.1, targetTds: 1.38, doseG: 18.5 },
      { concG: 200, initTds: 2.15, targetTds: 1.3, doseG: 21 },
      { concG: 90, initTds: 4.5, targetTds: 1.5, doseG: 20 },
      { concG: 36, initTds: 9.8, targetTds: 1.35, doseG: 18 }, // Americano dilution
      { concG: 42, initTds: 8.6, targetTds: 1.45, doseG: 18 },
      { concG: 210, initTds: 1.85, targetTds: 1.28, doseG: 19 },
      { concG: 240, initTds: 1.72, targetTds: 1.32 }, // omitted doseG
      { concG: 175.5, initTds: 2.43, targetTds: 1.37, doseG: 19.3 },
      { concG: 133.3, initTds: 2.89, targetTds: 1.41, doseG: 17.7 },
      { concG: 160, initTds: 2.7, bypassG: 160, doseG: 20 },
      { concG: 160, initTds: 2.7, bypassG: 85, doseG: 20 },
      { concG: 145, initTds: 2.35, bypassG: 110, doseG: 18 },
      { concG: 36, initTds: 10.2, bypassG: 180, doseG: 18 },
      { concG: 50, initTds: 7.4, bypassG: 150, doseG: 19 },
      { concG: 195, initTds: 1.92, bypassG: 65, doseG: 20 },
      { concG: 220, initTds: 1.68, bypassG: 45 }, // omitted doseG
      { concG: 112.4, initTds: 3.14, bypassG: 127.6, doseG: 17.2 },
      { concG: 280, initTds: 1.95, bypassG: 95, doseG: 26 },
      { concG: 75, initTds: 5.2, bypassG: 215, doseG: 20 },
      { concG: 188, initTds: 2.08, bypassG: 72, doseG: 18.8 },
      { concG: 310, initTds: 1.82, bypassG: 105, doseG: 28 },
    ];

    expect(combos.length).toBeGreaterThanOrEqual(20);
    for (const c of combos) {
      const res = solveConcentrateBypassDilution({
        concentrateBeverageG: c.concG,
        concentrateTdsPct: c.initTds,
        targetTdsPct: c.targetTds,
        bypassWaterG: c.bypassG,
        doseG: c.doseG,
      });
      expect(res.ok).toBe(true);
      expect(res.finalTdsPct).toBeLessThan(res.initialTdsPct);
      expect(res.initialEyPct).toBeGreaterThan(0);
      expect(Object.is(res.initialEyPct, res.finalEyPct)).toBe(true);
      expect(res.initialEyPct === res.finalEyPct).toBe(true);
      if (c.targetTds !== undefined) {
        const expectedBypass = c.concG * (c.initTds / c.targetTds - 1);
        expect(res.bypassWaterG).toBeCloseTo(expectedBypass, 1);
      }
    }
  });

  it('Kill-Criterion #3: verifies exact IUPAC 2021 molar masses and all 6 WATER_MINERAL_TARGET_PRESETS', () => {
    expect(WATER_IUPAC_MOLAR_MASS_G_PER_MOL.caCo3).toBe(100.0869);
    expect(WATER_IUPAC_MOLAR_MASS_G_PER_MOL.mgSo4Heptahydrate).toBe(246.4746);
    expect(WATER_IUPAC_MOLAR_MASS_G_PER_MOL.caCl2Dihydrate).toBe(147.0146);
    expect(WATER_IUPAC_MOLAR_MASS_G_PER_MOL.naHco3).toBe(84.0066);
    expect(WATER_IUPAC_MOLAR_MASS_G_PER_MOL.kHco3).toBe(100.1151);

    expect(WATER_SALT_MG_PER_L_PER_PPM_CACO3.epsomHeptahydrate).toBeCloseTo(2.4626, 4);
    expect(WATER_SALT_MG_PER_L_PER_PPM_CACO3.calciumChlorideDihydrate).toBeCloseTo(1.4689, 4);
    expect(WATER_SALT_MG_PER_L_PER_PPM_CACO3.sodiumBicarbonate).toBeCloseTo(1.6787, 4);
    expect(WATER_SALT_MG_PER_L_PER_PPM_CACO3.potassiumBicarbonate).toBeCloseTo(2.0006, 4);

    expect(WATER_MINERAL_TARGET_PRESETS.map((p) => [p.id, p.targetGhPpm, p.targetKhPpm])).toEqual([
      ['sca_target', 68, 40],
      ['hendon', 95, 42],
      ['barista_hustle_4', 80, 40],
      ['rao_perger', 77, 45],
      ['light_roast_clarity', 55, 25],
      ['espresso_boiler_safe', 60, 45],
    ]);

    for (const preset of WATER_MINERAL_TARGET_PRESETS) {
      const solved = calculateCustomWaterMinerals({ presetId: preset.id });
      expect(solved.targetGhPpm).toBe(preset.targetGhPpm);
      expect(solved.targetKhPpm).toBe(preset.targetKhPpm);
      if (preset.id === 'espresso_boiler_safe') {
        expect(solved.chlorideCorrosionWarning).toBeNull();
        expect(solved.boilerScaleRisk).not.toBe('high');
      }
    }
  });

  it('Kill-Criteria #4 & #5: survives hostile [0, -5, -0.001, 99999, NaN, Infinity, -Infinity] fuzzing across ALL 14 calculator functions with ZERO NaN or Infinity', () => {
    const HOSTILE = [
      0,
      -5,
      -0.001,
      99999,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ] as const;

    const assertZeroNaNOrInfinity = (node: unknown, ctx: string): void => {
      if (node === null || node === undefined || typeof node === 'boolean') {
        return;
      }
      if (typeof node === 'number') {
        expect(Number.isFinite(node), `${ctx} produced non-finite ${node}`).toBe(true);
        return;
      }
      if (typeof node === 'string') {
        expect(node, `${ctx} leaked NaN/Infinity/undefined string`).not.toMatch(
          /\bNaN\b|Infinity|\bundefined\b/,
        );
        expect(node, `${ctx} leaked em-dash`).not.toContain('—');
        return;
      }
      if (Array.isArray(node)) {
        node.forEach((child, idx) =>
          assertZeroNaNOrInfinity(child, `${ctx}[${idx}]`),
        );
        return;
      }
      if (typeof node === 'object') {
        for (const [k, val] of Object.entries(node as Record<string, unknown>)) {
          assertZeroNaNOrInfinity(val, `${ctx}.${k}`);
        }
      }
    };

    for (const h of HOSTILE) {
      assertZeroNaNOrInfinity(formatMinutesAsClock12h(h), `clock(${h})`);
      assertZeroNaNOrInfinity(classifyOpticalMicronBand(h), `micronBand(${h})`);

      for (const methodId of ['v60', 'press', 'aeropress', 'espresso', 'moka', 'turkish'] as const) {
        for (const mode of ['water_to_cup', 'cup_to_water', 'target_strength_to_ratio'] as const) {
          assertZeroNaNOrInfinity(
            solveBrewRatioAndYield({
              methodId,
              mode,
              doseG: h,
              waterPouredG: h,
              desiredBeverageG: h,
              ratio: h,
              tdsPct: h,
              targetEyPct: h,
              customRetentionGPerG: h,
              mokaDeliveryFraction: h,
              turkishBoilOffPct: h,
              turkishSludgeG: h,
            }),
            `ratioYield(${methodId},${mode},${h})`,
          );
        }
      }

      assertZeroNaNOrInfinity(
        solveConcentrateBypassDilution({
          concentrateBeverageG: h,
          concentrateTdsPct: h,
          bypassWaterG: h,
          doseG: h,
        }),
        `bypassFwd(${h})`,
      );
      assertZeroNaNOrInfinity(
        solveConcentrateBypassDilution({
          concentrateBeverageG: 160,
          concentrateTdsPct: 2.7,
          targetTdsPct: h,
          doseG: h,
        }),
        `bypassInv(${h})`,
      );
      assertZeroNaNOrInfinity(
        solveConcentrateBypassDilution({
          concentrateBeverageG: h,
          concentrateTdsPct: 2.7,
          bypassWaterG: 100,
          doseG: h,
        }),
        `bypassHostileConc(${h})`,
      );

      assertZeroNaNOrInfinity(
        solveFlashIcedSplit({
          doseG: h,
          totalRatio: h,
          iceSharePct: h,
          retentionGPerG: h,
          hotDripTempC: h,
        }),
        `flashIced(${h})`,
      );

      for (const methodStyle of ['percolation', 'immersion', 'hybrid'] as const) {
        assertZeroNaNOrInfinity(
          solveRefractometerExtraction({
            methodStyle,
            doseG: h,
            pourWaterG: h,
            beverageWeightG: h,
            tdsPct: h,
            liquidRetainedRatio: h,
          }),
          `refracFwd(${methodStyle},${h})`,
        );
        assertZeroNaNOrInfinity(
          solveRefractometerExtraction({
            methodStyle,
            doseG: h,
            pourWaterG: h,
            targetEyPct: h,
            liquidRetainedRatio: h,
          }),
          `refracInv(${methodStyle},${h})`,
        );
      }

      for (const kind of ['home', 'shop', 'pod', 'custom'] as const) {
        assertZeroNaNOrInfinity(
          estimateDrinkCaffeineMg({
            kind,
            timeMinutes: h,
            servings: h,
            methodId: 'v60',
            doseG: h,
            cupVolumeMl: h,
            espressoShots: h,
            species: 'blend',
            robustaSharePct: h,
            customMg: h,
          }),
          `caffeineEst(${kind},${h})`,
        );
      }
      assertZeroNaNOrInfinity(
        estimateDrinkCaffeineMg({
          kind: 'home',
          methodId: 'instant',
          doseG: h,
          servings: h,
        }),
        `caffeineInstant(${h})`,
      );

      assertZeroNaNOrInfinity(
        solveCaffeineBedtimeTimeline({
          wakeMinutes: h,
          bedMinutes: h,
          halfLifeHours: h,
          bedtimeThresholdMg: h,
          referenceCupMg: h,
          drinks: [
            { kind: 'home', doseG: h, timeMinutes: h, servings: h },
            { kind: 'custom', customMg: h, timeMinutes: h },
          ],
        }),
        `caffeineTimeline(${h})`,
      );

      // Bag economics (including shippingCost > 0 regression guard against infinite recursion!)
      assertZeroNaNOrInfinity(
        evaluateBagEconomics({
          price: h,
          shippingCost: 8,
          bagWeightG: h,
          size: h,
          remainingG: h,
          doseG: h,
          cupsPerDay: h,
          cafeCupPrice: h,
        }),
        `bagEcon(${h})`,
      );
      assertZeroNaNOrInfinity(
        evaluateBagEconomics({
          price: 22,
          shippingCost: 6,
          kind: 'pods',
          size: h,
          remainingG: h,
          cupsPerDay: h,
          cafeCupPrice: h,
        }),
        `podEcon(${h})`,
      );
      assertZeroNaNOrInfinity(
        evaluateBagEconomics({
          price: 22,
          shippingCost: 6,
          bagWeightG: h,
          doseG: 18,
          cupsPerDay: h,
        }),
        `bagEconValidPriceInvalidWeight(${h})`,
      );
      assertZeroNaNOrInfinity(
        compareTwoBagsValue(
          { price: h, bagWeightG: h, doseG: h, cupsPerDay: h },
          { price: 20, bagWeightG: 340, doseG: h, cupsPerDay: h },
          { doseG: h, cupsPerDay: h },
        ),
        `compareBags(${h})`,
      );

      assertZeroNaNOrInfinity(
        calculateCustomWaterMinerals({
          batchVolumeL: h,
          targetGhPpm: h,
          targetKhPpm: h,
          mgFractionOfGh01: h,
          dropVolumeMl: h,
        }),
        `waterMinerals(${h})`,
      );
      assertZeroNaNOrInfinity(
        solveTapRoWaterBlend({
          tapGhPpm: h,
          tapKhPpm: h,
          targetKhPpm: h,
          targetGhPpm: h,
          batchVolumeL: h,
        }),
        `tapRoBlend(${h})`,
      );

      assertZeroNaNOrInfinity(
        translateGrinderSettingAcrossCatalog({
          sourceGrinderId: 'comandante-c40',
          sourceSettingNumber: h,
          targetMicrons: h,
        }),
        `grinderTrans(${h})`,
      );

      assertZeroNaNOrInfinity(
        planRoastRestingWindow({
          roastDate: 'invalid-date',
          roastLevel: 'light',
          bagWeightG: h,
          doseG: h,
          cupsPerDay: h,
        }),
        `roastRest(${h})`,
      );

      assertZeroNaNOrInfinity(
        evaluateOmniParticleDistribution({
          d10Um: h,
          d50Um: h,
          d90Um: h,
          finesUnder100UmPct: h,
          bouldersOver900UmPct: h,
          settingValue: h,
        }),
        `omniPsd(${h})`,
      );

      assertZeroNaNOrInfinity(
        evaluatePourTapPacer({
          targetWaterG: h,
          startWaterG: h,
          targetDurationS: h,
          gramsPerTap: h,
          currentScaleWeightG: h,
          tapTimestampsMs: [0, h, 2500, h],
          tapWeightReadingsG: [0, h, 25, h],
        }),
        `tapPacer(${h})`,
      );
    }
  });

  it('BT-119 & BT-120a: enforces unified Omni-calibrated sourceMicrons, Fellow Ode 1/3-detent parity, 29x29 Swap A<->B bijection, and proper "µm" typography', () => {
    const s3Omni = {
      dial: '6.5',
      dialNumber: 65,
      d10Um: 198.4,
      d50Um: 565,
      d90Um: 862.6,
      span: 1.18,
    };

    // 1. Direct inverse check on Timemore S3 Omni anchor & neighbor clicks
    expect(
      invertOmniOpticalD50ToGrinderSetting('timemore-s3', 565, s3Omni)?.setting,
    ).toBe(65);

    // 2. Unified sourceMicrons (565 µm, NEVER split-brain 746 um) + exact Swap A <-> B (Timemore S3 <-> Fellow Ode Gen 2)
    const s3ToOde = translateGrinderSettingAcrossCatalog({
      sourceGrinderId: 'timemore-s3',
      targetGrinderId: 'fellow-ode-gen2',
      sourceSettingNumber: 65,
      omniCalibration: s3Omni,
      calibratedGrinderId: 'timemore-s3',
    });
    expect(s3ToOde.resolvedMicrons).toBe(565);
    expect(s3ToOde.sourceMicrons).toBe(565);
    expect(s3ToOde.predictedOmniOpticalD50Um).toBe(565);
    expect(s3ToOde.sourceSummary).toContain('565 µm D50');
    expect(s3ToOde.sourceSummary).not.toContain('746');
    expect(s3ToOde.sourceSummary).not.toMatch(/\d\s*um\b/i);

    const odeTarget = s3ToOde.translations.find(
      (t) => t.grinderId === 'fellow-ode-gen2',
    )!;
    const odeBackToS3 = translateGrinderSettingAcrossCatalog({
      sourceGrinderId: 'fellow-ode-gen2',
      targetGrinderId: 'timemore-s3',
      sourceSettingNumber: odeTarget.setting,
      omniCalibration: s3Omni,
      calibratedGrinderId: 'timemore-s3',
    });
    // Source is now Fellow Ode (NOT calibratedGrinderId), so Timemore's Omni is NOT misapplied to Ode!
    expect(odeBackToS3.predictedOmniOpticalD50Um).toBeUndefined();
    const s3RoundTrip = odeBackToS3.translations.find(
      (t) => t.grinderId === 'timemore-s3',
    )!;
    expect(Math.abs(s3RoundTrip.setting - 65)).toBeLessThanOrEqual(1);

    // 3. Fellow Ode 1/3-detent parity: "6.1", "Dial 6.1", and continuous 6.33 all resolve to 6.1 (6 + 1/3), and 6.2 / 6.67 -> 6.2
    expect(parseGrinderSettingLabel('fellow-ode-gen2', 'Dial 6.1')).toBe(6.1);
    expect(parseGrinderSettingLabel('fellow-ode-gen2', '6.33')).toBe(6.1);
    expect(parseGrinderSettingLabel('fellow-ode-gen2', 'Dial 6.2')).toBe(6.2);
    expect(parseGrinderSettingLabel('fellow-ode-gen2', '6.67')).toBe(6.2);
    const ode61 = translateGrinderSettingAcrossCatalog({
      sourceGrinderId: 'fellow-ode-gen2',
      sourceSettingLabel: 'Dial 6.1',
    });
    const ode633 = translateGrinderSettingAcrossCatalog({
      sourceGrinderId: 'fellow-ode-gen2',
      sourceSettingNumber: 6.33,
    });
    expect(ode61.resolvedMicrons).toBe(ode633.resolvedMicrons);

    // 4. Exhaustive 29 x 29 = 841 Grinder Swap Matrix (BOTH without Omni AND with Timemore S3 Omni)
    const toPhysicalStepIndex = (grinderId: string, setting: number): number => {
      const g = GRINDER_PROFILES.find((p) => p.id === grinderId)!;
      if (g.dialNotation === 'third_detent') {
        const whole = Math.floor(setting + 1e-6);
        const sub = Math.round((setting - whole) * 10);
        return whole * 3 + Math.min(2, Math.max(0, sub));
      }
      return Math.round(setting / g.stepSize);
    };

    for (const withOmni of [false, true] as const) {
      for (const gA of GRINDER_PROFILES) {
        // Start from each grinder's 660 µm pour-over anchor (or 65 clicks = 565 µm on Timemore S3 when withOmni)
        const startA =
          withOmni && gA.id === 'timemore-s3'
            ? 65
            : micronsToGrinderSetting(gA.id, 660).setting;

        const swap1 = translateGrinderSettingAcrossCatalog({
          sourceGrinderId: gA.id,
          sourceSettingNumber: startA,
          omniCalibration: withOmni ? s3Omni : null,
          calibratedGrinderId: withOmni ? 'timemore-s3' : null,
        });
        expect(swap1.sourceSummary).not.toMatch(/\d\s*um\b/i);

        for (const gB of GRINDER_PROFILES) {
          const b1 = swap1.translations.find((t) => t.grinderId === gB.id)!;
          const swap2 = translateGrinderSettingAcrossCatalog({
            sourceGrinderId: gB.id,
            sourceSettingNumber: b1.setting,
            omniCalibration: withOmni ? s3Omni : null,
            calibratedGrinderId: withOmni ? 'timemore-s3' : null,
          });
          const a2 = swap2.translations.find((t) => t.grinderId === gA.id)!;

          // Self-swap A -> A -> A must always be <= 1 step (0 drift)
          if (gA.id === gB.id) {
            expect(
              Math.abs(
                toPhysicalStepIndex(gA.id, a2.setting) -
                  toPhysicalStepIndex(gA.id, startA),
              ),
            ).toBeLessThanOrEqual(1);
          }

          // When B has comparable or finer resolution than A, 1st round-trip is <= 1 step of A;
          // when B is a coarse-stepped mill, micron shift is bounded by <= 1 coarse step of B,
          // AND swapping a 2nd time (a2 -> b3 -> a4) stabilizes within <= 1 step across ALL 841 pairs!
          if (!b1.clamped && gB.umPerStep <= gA.umPerStep * 1.35) {
            expect(
              Math.abs(
                toPhysicalStepIndex(gA.id, a2.setting) -
                  toPhysicalStepIndex(gA.id, startA),
              ),
              `pair ${gA.id} -> ${gB.id} (omni=${withOmni})`,
            ).toBeLessThanOrEqual(1);
          }
          const swap3 = translateGrinderSettingAcrossCatalog({
            sourceGrinderId: gA.id,
            sourceSettingNumber: a2.setting,
            omniCalibration: withOmni ? s3Omni : null,
            calibratedGrinderId: withOmni ? 'timemore-s3' : null,
          });
          const b3 = swap3.translations.find((t) => t.grinderId === gB.id)!;
          expect(
            Math.abs(
              toPhysicalStepIndex(gB.id, b3.setting) -
                toPhysicalStepIndex(gB.id, b1.setting),
            ),
            `stabilized B ${gA.id} <-> ${gB.id} (omni=${withOmni})`,
          ).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('BT-120b, BT-121 & BT-122: emits burrLimitWarning on filter-only grinders at 250/130 µm, normalizes "USD" -> "$", and uses past-window freeze tense on aged bags', () => {
    // BT-120b: Fellow Ode Gen 2 warns at 250 µm Espresso & 130 µm Turkish and clamps clampedTargetMicrons >= 300 µm
    for (const fineTargetUm of [250, 130] as const) {
      const fineRes = translateGrinderSettingAcrossCatalog({
        targetMicrons: fineTargetUm,
        targetGrinderId: 'fellow-ode-gen2',
      });
      const odeEntry = fineRes.translations.find(
        (t) => t.grinderId === 'fellow-ode-gen2',
      )!;
      expect(odeEntry.clamped).toBe(true);
      expect(odeEntry.clampedTargetMicrons).toBeGreaterThanOrEqual(300);
      expect(odeEntry.burrLimitWarning).not.toBeNull();
      expect(odeEntry.burrLimitWarning).toContain('Burr limit: Fellow Ode Gen 2');
      expect(odeEntry.burrLimitWarning).toContain(`${fineTargetUm} µm`);
      expect(fineRes.targetBurrWarning).toBe(odeEntry.burrLimitWarning);
    }

    // Standard 660 µm filter target has null burrLimitWarning on Fellow Ode Gen 2
    const filterRes = translateGrinderSettingAcrossCatalog({
      targetMicrons: 660,
      targetGrinderId: 'fellow-ode-gen2',
    });
    expect(filterRes.targetBurrWarning).toBeNull();

    // BT-121: ISO currency normalization ("USD" -> "$", "EUR" -> "€", "GBP" -> "£", "CAD" -> "CA$")
    expect(normalizeCurrencySymbol('USD')).toBe('$');
    expect(normalizeCurrencySymbol('usd')).toBe('$');
    expect(normalizeCurrencySymbol('CAD')).toBe('CA$');
    expect(normalizeCurrencySymbol('EUR')).toBe('€');
    expect(normalizeCurrencySymbol('GBP')).toBe('£');
    expect(normalizeCurrencySymbol('JPY')).toBe('¥');

    const usdComparison = compareTwoBagsValue(
      { name: 'Bag Alpha', price: 24, bagWeightG: 250, currency: 'USD' },
      { name: 'Bag Beta', price: 18, bagWeightG: 340, currency: 'USD' },
      { doseG: 18, cupsPerDay: 2 },
    );
    expect(usdComparison.bagA.currency).toBe('$');
    expect(usdComparison.bagB.currency).toBe('$');
    expect(usdComparison.headline).toContain('saves $');
    expect(usdComparison.headline).not.toContain('USD');

    // BT-122: Day 226 off roast unfrozen bag uses past-window freeze tense (NEVER future "seal ~205g ... around 2026-06-...")
    const agedPlan = planRoastRestingWindow({
      roastDate: '2026-05-18',
      roastLevel: 'light',
      process: 'washed',
      brewStyle: 'filter',
      bagWeightG: 340,
      doseG: 18,
      cupsPerDay: 1.5,
      now: '2026-12-30', // Day 226 off roast!
    });
    expect(agedPlan.currentAgeDays).toBe(226);
    expect(agedPlan.freezerSplitAdvice.message).toContain('has passed');
    expect(agedPlan.freezerSplitAdvice.message).toContain('Day 226 off roast');
    expect(agedPlan.freezerSplitAdvice.message).not.toContain('around 2026-');

    // Verify Omni PSD summary also uses proper "µm" (zero ASCII " um")
    const omniSummary = evaluateOmniParticleDistribution({
      d10Um: 95,
      d50Um: 540,
      d90Um: 910,
      finesUnder100UmPct: 28,
    });
    expect(omniSummary.summary).toContain('µm');
    expect(omniSummary.summary).not.toMatch(/\d\s*um\b/i);
  });
});
