import { describe, expect, it } from 'vitest';
import {
  ALL_BREW_METHOD_IDS,
  ALL_BREW_TECHNIQUE_IDS,
  boilingPointAtAltitudeC,
  boilingPointAtAltitudeF,
  BREW_METHOD_LIST,
  BREW_METHODS,
  BREW_TECHNIQUE_LIST,
  brixToTds,
  computeCo2Freshness,
  computeExtractionYield,
  findGrinderByNameOrId,
  formatBrewDuration,
  getWaterProfile,
  GRINDER_PROFILES,
  grinderSettingToMicrons,
  micronsToGrinderSetting,
  synthesizeBrewRecipe,
  techniquesForMethod,
  WATER_PROFILES,
  type CoffeeBag,
  type TastingRecord,
} from '../../src/core';

function makeCoffee(overrides: Partial<CoffeeBag> = {}): CoffeeBag {
  return {
    id: 'coffee-test-1',
    coffeeId: 'coffee-uuid-1',
    roaster: 'Test Lab Roasters',
    name: 'Gedeb Washed Lot 4',
    origin: 'Ethiopia',
    varietal: 'Heirloom',
    species: 'arabica',
    blend: false,
    roastLevel: 'medium',
    process: 'washed',
    decaf: false,
    elevationClass: 'high',
    elevationM: 1850,
    roastDate: '2026-12-16',
    bagNotes: ['Jasmine', 'Peach', 'Honey'],
    ...overrides,
  };
}

describe('Universal Gear Catalog (25 Brewers, 14 Techniques, 29 Calibrated Grinders)', () => {
  it('defines all 26 canonical brew methods with physically valid bounds', () => {
    expect(BREW_METHOD_LIST).toHaveLength(26);
    for (const id of ALL_BREW_METHOD_IDS) {
      const m = BREW_METHODS[id];
      expect(m).toBeDefined();
      expect(m.defaultRatio).toBeGreaterThanOrEqual(m.minRatio);
      expect(m.defaultRatio).toBeLessThanOrEqual(m.maxRatio);
      expect(m.defaultGrindUm).toBeGreaterThanOrEqual(m.grindRangeUm[0]);
      expect(m.defaultGrindUm).toBeLessThanOrEqual(m.grindRangeUm[1]);
      expect(m.retentionRatio).toBeGreaterThanOrEqual(1.4);
      expect(m.retentionRatio).toBeLessThanOrEqual(2.3);
      expect(m.cupPresets.length).toBeGreaterThanOrEqual(2);
    }

    // Physical sanity checks against classic trivia/recipe bugs
    expect(BREW_METHODS.press.defaultRatio).toBeLessThanOrEqual(15.0); // NEVER a 1:17 French Press!
    expect(BREW_METHODS.espresso.defaultRatio).toBeCloseTo(2.0, 1);
    expect(BREW_METHODS.turkish.defaultGrindUm).toBeLessThan(200);
    expect(BREW_METHODS.cold.defaultTempF).toBeLessThan(75);
  });

  it('formats brew durations cleanly for humans (Cold Brew 15h instead of 900:00)', () => {
    expect(formatBrewDuration(54000)).toBe('15h');
    expect(formatBrewDuration(55800)).toBe('15h 30m');
    expect(formatBrewDuration(3600)).toBe('1h');
    expect(formatBrewDuration(190)).toBe('3:10');
    expect(formatBrewDuration(29)).toBe('0:29');
    expect(formatBrewDuration(420)).toBe('7:00');
    expect(formatBrewDuration(0)).toBe('0:00');
    expect(formatBrewDuration(-5)).toBe('0:00');
    expect(formatBrewDuration(Number.NaN)).toBe('0:00');

    // Never output absurd >=60-minute clock strings like "900:00" on any of the 14 methods!
    for (const id of ALL_BREW_METHOD_IDS) {
      const formatted = formatBrewDuration(BREW_METHODS[id].defaultBrewTimeS);
      expect(formatted).not.toMatch(/^\d{2,3}:\d{2}$/);
    }
    expect(formatBrewDuration(BREW_METHODS.cold.defaultBrewTimeS)).toBe('15h');
  });

  it('defines all 14 techniques and valid method compatibility matrices', () => {
    expect(BREW_TECHNIQUE_LIST).toHaveLength(14);
    expect(techniquesForMethod('v60').map((t) => t.id)).toEqual([
      'standard',
      'hoffmann',
      'pulse',
      'hedrick_121',
      'rao_two_pour',
      'osmotic_flow',
      'flash',
      'iceafter',
    ]);
    expect(techniquesForMethod('turkish').map((t) => t.id)).toEqual(['standard']);
    expect(techniquesForMethod('press').map((t) => t.id)).toEqual([
      'standard',
      'iceafter',
    ]);
  });

  it('defines 26 calibrated grinders (>=24 named) with monotonic anchors and accurate Timemore S3 / Comandante C40 bounds', () => {
    expect(GRINDER_PROFILES.length).toBeGreaterThanOrEqual(26);

    for (const g of GRINDER_PROFILES) {
      expect(g.anchors.length).toBeGreaterThanOrEqual(5);
      for (let i = 1; i < g.anchors.length; i++) {
        expect(g.anchors[i]!.setting).toBeGreaterThan(g.anchors[i - 1]!.setting);
        expect(g.anchors[i]!.microns).toBeGreaterThan(g.anchors[i - 1]!.microns);
      }
      // Mid-range round-trip sanity (clamped within each grinder's calibrated micron range)
      const probeUm = Math.min(g.maxUm, Math.max(g.minUm, 660));
      const mapped = micronsToGrinderSetting(g.id, probeUm);
      expect(Number.isFinite(mapped.setting)).toBe(true);
      const backUm = grinderSettingToMicrons(g.id, mapped.setting);
      expect(Math.abs(backUm - probeUm)).toBeLessThanOrEqual(75);
    }

    // Alias lookup
    expect(findGrinderByNameOrId('Timemore S3')?.id).toBe('timemore-s3');
    expect(findGrinderByNameOrId('Timemore Chestnut S3')?.id).toBe('timemore-s3');
    expect(findGrinderByNameOrId('Comandante C40')?.id).toBe('comandante-c40');

    // Exact Timemore S3 real-world method click windows!
    const coffee = makeCoffee({ roastLevel: 'medium', process: 'washed', elevationClass: 'mid', elevationM: 1350 });
    const s3Aero = synthesizeBrewRecipe({ coffee, methodId: 'aeropress', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate: '2026-12-30' });
    const s3Clever = synthesizeBrewRecipe({ coffee, methodId: 'clever', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate: '2026-12-30' });
    const s3V60 = synthesizeBrewRecipe({ coffee, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate: '2026-12-30' });
    const s3Press = synthesizeBrewRecipe({ coffee, methodId: 'press', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate: '2026-12-30' });

    expect(s3Aero.grinderSetting).toBeGreaterThanOrEqual(32);
    expect(s3Aero.grinderSetting).toBeLessThanOrEqual(40);
    expect(s3Clever.grinderSetting).toBeGreaterThanOrEqual(44);
    expect(s3Clever.grinderSetting).toBeLessThanOrEqual(52);
    expect(s3V60.grinderSetting).toBeGreaterThanOrEqual(50);
    expect(s3V60.grinderSetting).toBeLessThanOrEqual(80);
    expect(s3Press.grinderSetting).toBeGreaterThanOrEqual(80);
    expect(s3Press.grinderSetting).toBeLessThanOrEqual(90);

    // Exact Comandante C40 real-world click windows!
    const c40Esp = synthesizeBrewRecipe({ coffee, methodId: 'espresso', techniqueId: 'standard', grinderId: 'comandante-c40', brewDate: '2026-12-30' });
    const c40V60 = synthesizeBrewRecipe({ coffee, methodId: 'v60', techniqueId: 'standard', grinderId: 'comandante-c40', brewDate: '2026-12-30' });
    const c40Press = synthesizeBrewRecipe({ coffee, methodId: 'press', techniqueId: 'standard', grinderId: 'comandante-c40', brewDate: '2026-12-30' });
    expect(c40Esp.grinderSetting).toBeGreaterThanOrEqual(7);
    expect(c40Esp.grinderSetting).toBeLessThanOrEqual(12);
    expect(c40V60.grinderSetting).toBeGreaterThanOrEqual(19);
    expect(c40V60.grinderSetting).toBeLessThanOrEqual(26);
    expect(c40Press.grinderSetting).toBeGreaterThanOrEqual(28);
    expect(c40Press.grinderSetting).toBeLessThanOrEqual(35);

    // Per-user calibration offset shifts setting cleanly
    const baseSet = micronsToGrinderSetting('timemore-s3', 660).setting;
    const offsetSet = micronsToGrinderSetting('timemore-s3', 660, {
      grinderId: 'timemore-s3',
      offsetSteps: 4,
    }).setting;
    expect(offsetSet).toBe(baseSet + 4);
  });
});

describe('Peer-Reviewed Coffee Physics Engine Invariants', () => {
  it('synthesizes distinct, valid, zero-NaN recipes across ALL 25 brew methods x 14 techniques', () => {
    const coffee = makeCoffee();
    const seenFirstStepLabels = new Set<string>();

    for (const methodId of ALL_BREW_METHOD_IDS) {
      for (const techniqueId of ALL_BREW_TECHNIQUE_IDS) {
        const recipe = synthesizeBrewRecipe({
          coffee,
          methodId,
          techniqueId,
          grinderId: 'timemore-s3',
          brewDate: '2026-12-30',
        });

        expect(Number.isFinite(recipe.doseG) && recipe.doseG > 0).toBe(true);
        expect(Number.isFinite(recipe.waterG) && recipe.waterG > 0).toBe(true);
        expect(Number.isFinite(recipe.ratio) && recipe.ratio > 0).toBe(true);
        expect(Number.isFinite(recipe.tempF) && recipe.tempF > 35).toBe(true);
        expect(Number.isFinite(recipe.tempC) && recipe.tempC > 2).toBe(true);
        expect(Number.isFinite(recipe.grindUm) && recipe.grindUm >= 110).toBe(true);
        expect(Number.isFinite(recipe.predictedTdsPct) && recipe.predictedTdsPct > 0.5).toBe(true);
        expect(Number.isFinite(recipe.predictedEyPct) && recipe.predictedEyPct >= 14 && recipe.predictedEyPct <= 25).toBe(true);
        expect(recipe.steps.length).toBeGreaterThanOrEqual(3);
        expect(recipe.reasons.length).toBeGreaterThanOrEqual(2);

        // Step timing & cumulative water monotonicity
        let prevEnd = 0;
        let prevWater = 0;
        for (const step of recipe.steps) {
          expect(step.startTimeS).toBeGreaterThanOrEqual(0);
          expect(step.endTimeS).toBeGreaterThanOrEqual(step.startTimeS);
          expect(step.startTimeS).toBeGreaterThanOrEqual(prevEnd);
          expect(step.cumulativeWaterG).toBeGreaterThanOrEqual(prevWater);
          prevEnd = step.endTimeS;
          prevWater = step.cumulativeWaterG;
        }

        if (techniqueId === 'standard') {
          seenFirstStepLabels.add(`${methodId}:${recipe.steps[0]!.label}`);
        }
      }
    }

    expect(seenFirstStepLabels.size).toBe(26);
  });

  it('strictly separates Liang (2021) immersion total-water EY from Gagné percolation beverage-weight EY + brixToTds', () => {
    // Percolation (V60): strictly beverage-weight EY regardless of basis flag
    const v60Ey = computeExtractionYield({
      methodId: 'v60',
      doseG: 18,
      waterG: 288,
      beverageOutG: 252,
      tdsPct: 1.43,
      basis: 'liang',
    });
    expect(v60Ey.basis).toBe('beverage');
    expect(v60Ey.eyPct).toBeCloseTo((1.43 * 252) / 18, 2);
    expect(v60Ey.eyPct).toBeCloseTo(20.02, 2);

    // Full Immersion (French Press): Liang total-water EY > beverage-weight EY!
    const pressLiang = computeExtractionYield({
      methodId: 'press',
      doseG: 24,
      waterG: 336,
      beverageOutG: 285.6,
      tdsPct: 1.45,
      basis: 'liang',
    });
    expect(pressLiang.basis).toBe('liang');
    // Exact Liang et al. (2021) Eq. 4: E = [TDS / (1 - TDS)] * (M_water / M_dose)
    expect(pressLiang.eyTotalWaterPct).toBeCloseTo(
      ((1.45 / (1 - 0.0145)) * 336) / 24,
      2,
    );
    expect(pressLiang.eyBeveragePct).toBeCloseTo((1.45 * 285.6) / 24, 2);
    expect(pressLiang.eyPct).toBe(pressLiang.eyTotalWaterPct);
    expect(pressLiang.eyTotalWaterPct).toBeGreaterThan(pressLiang.eyBeveragePct + 2.5);

    const pressBev = computeExtractionYield({
      methodId: 'press',
      doseG: 24,
      waterG: 336,
      beverageOutG: 285.6,
      tdsPct: 1.45,
      basis: 'beverage',
    });
    expect(pressBev.eyPct).toBe(pressBev.eyBeveragePct);

    // Brix -> TDS conversion
    expect(brixToTds(1.6)).toBeCloseTo(1.36, 3);
    expect(brixToTds(0)).toBe(0);
    expect(brixToTds(-2)).toBe(0);
  });

  it('proves EVERY essential coffee field measurably shifts the synthesized recipe', () => {
    const baseReq = {
      methodId: 'v60' as const,
      techniqueId: 'standard' as const,
      grinderId: 'timemore-s3',
      brewDate: '2026-12-30',
    };

    // 1. Roast Level: Light hotter & finer than Medium, which is hotter & finer than Dark
    const rLight = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ roastLevel: 'light' }) });
    const rMed = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ roastLevel: 'medium' }) });
    const rDark = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ roastLevel: 'dark' }) });
    expect(rLight.tempF).toBeGreaterThan(rMed.tempF);
    expect(rMed.tempF).toBeGreaterThan(rDark.tempF);
    expect(rLight.grindUm).toBeLessThan(rMed.grindUm);
    expect(rMed.grindUm).toBeLessThan(rDark.grindUm);

    // 2. Roast Date / CO2 Degassing + Freeze Offset
    const fresh2d = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ roastDate: '2026-12-28' }) });
    const aged90d = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ roastDate: '2026-10-01' }) });
    expect(fresh2d.co2FreshnessStage).toBe('peak_degas');
    expect(aged90d.co2FreshnessStage).toBe('aged');
    expect(fresh2d.bloomTimeS).toBeGreaterThan(aged90d.bloomTimeS);
    expect(fresh2d.bloomWaterG).toBeGreaterThan(aged90d.bloomWaterG);
    expect(aged90d.grindUm).toBeLessThan(fresh2d.grindUm);

    const frozen = computeCo2Freshness('2026-10-01', '2026-12-30', true, 75);
    expect(frozen.days).toBe(15);
    expect(frozen.stage).toBe('prime');

    // 3. Process: Washed hotter & finer than Natural & Anaerobic
    const pWashed = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ process: 'washed' }) });
    const pNatural = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ process: 'natural' }) });
    const pAnaer = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ process: 'anaerobic' }) });
    expect(pWashed.tempF).toBeGreaterThan(pNatural.tempF);
    expect(pNatural.tempF).toBeGreaterThan(pAnaer.tempF);
    expect(pAnaer.grindUm).toBeGreaterThan(pWashed.grindUm);

    // 4. Elevation / Density: Very High hotter & finer than Low
    const eHigh = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ elevationM: 2100, elevationClass: 'very_high' }) });
    const eLow = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ elevationM: 850, elevationClass: 'low' }) });
    expect(eHigh.tempF).toBeGreaterThan(eLow.tempF);
    expect(eHigh.grindUm).toBeLessThan(eLow.grindUm);

    // 5. Decaf: Coarser + cooler + tighter ratio on gravity V60, finer puck on Espresso
    const dV60 = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ decaf: true, decafProcess: 'swiss_water' }) });
    expect(dV60.grindUm).toBeGreaterThan(rMed.grindUm);
    expect(dV60.tempF).toBeLessThan(rMed.tempF);
    expect(dV60.ratio).toBeLessThan(rMed.ratio);

    const regEsp = synthesizeBrewRecipe({ ...baseReq, methodId: 'espresso', coffee: makeCoffee({ decaf: false }) });
    const decafEsp = synthesizeBrewRecipe({ ...baseReq, methodId: 'espresso', coffee: makeCoffee({ decaf: true, decafProcess: 'ea_sugarcane' }) });
    expect(decafEsp.grindUm).toBeLessThan(regEsp.grindUm);

    // 6. Species (Robusta cooler & coarser than Arabica)
    const robusta = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ species: 'robusta' }) });
    expect(robusta.tempF).toBeLessThan(rMed.tempF);
    expect(robusta.grindUm).toBeGreaterThan(rMed.grindUm);

    // 7. Water Profile (Hard Tap raises temp & adds warning vs SCA Ideal)
    expect(getWaterProfile('tap_hard').khPpm).toBeGreaterThanOrEqual(80);
    expect(getWaterProfile('unknown-fallback').key).toBe('sca_ideal');
    const hardWater = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee(), waterProfile: WATER_PROFILES.tap_hard });
    expect(hardWater.tempF).toBeGreaterThan(rMed.tempF);
    expect(hardWater.warnings.some((w) => w.includes('alkalinity'))).toBe(true);

    // 8. Brewing Altitude Boiling Cap (ISA + Clausius-Clapeyron)
    expect(boilingPointAtAltitudeC(0)).toBeCloseTo(100.0, 1);
    expect(boilingPointAtAltitudeF(0)).toBeCloseTo(212.0, 1);
    expect(boilingPointAtAltitudeC(1609)).toBeCloseTo(94.6, 0); // Denver ~5280 ft
    expect(boilingPointAtAltitudeC(3094)).toBeLessThan(91.0); // Leadville CO

    const seaLight = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ roastLevel: 'light' }), altitudeFt: 0 });
    const denverLight = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ roastLevel: 'light' }), altitudeFt: 5280 });
    const highMountainLight = synthesizeBrewRecipe({ ...baseReq, coffee: makeCoffee({ roastLevel: 'light' }), altitudeFt: 9500 });
    expect(denverLight.wasBoilCapped).toBe(true);
    expect(denverLight.tempF).toBeLessThan(seaLight.tempF);
    expect(highMountainLight.tempF).toBeLessThan(denverLight.tempF);
    expect(highMountainLight.grindUm).toBeLessThan(seaLight.grindUm); // Automatic grind compensation!
  });

  it('correctly builds 4:6 Pulse (bright vs sweet split + pulse count) and Flash Iced (40% ice + finer grind)', () => {
    const coffee = makeCoffee();
    const std = synthesizeBrewRecipe({ coffee, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate: '2026-12-30' });
    const pulseBright = synthesizeBrewRecipe({
      coffee,
      methodId: 'v60',
      techniqueId: 'pulse',
      grinderId: 'timemore-s3',
      brewDate: '2026-12-30',
      pulse46: { balance: 'bright', strength: 'light' },
    });
    const pulseSweet = synthesizeBrewRecipe({
      coffee,
      methodId: 'v60',
      techniqueId: 'pulse',
      grinderId: 'timemore-s3',
      brewDate: '2026-12-30',
      pulse46: { balance: 'sweet', strength: 'strong' },
    });

    // 4:6 pulse uses coarser grind than standard V60
    expect(pulseBright.grindUm).toBeGreaterThan(std.grindUm);
    // Bright split has larger Pour 1 than Sweet split; strong has 4+2=6 pours vs light 2+2=4 pours
    expect(pulseBright.steps[0]!.pourWaterG).toBeGreaterThan(pulseSweet.steps[0]!.pourWaterG);
    expect(pulseBright.steps).toHaveLength(4);
    expect(pulseSweet.steps).toHaveLength(6);

    // Flash Iced uses 40% ice + finer grind
    const flash = synthesizeBrewRecipe({ coffee, methodId: 'v60', techniqueId: 'flash', grinderId: 'timemore-s3', brewDate: '2026-12-30' });
    expect(flash.iceG).toBeCloseTo(flash.waterG * 0.4, 0);
    expect(flash.hotWaterG + flash.iceG).toBeCloseTo(flash.waterG, 0);
    expect(flash.grindUm).toBeLessThan(std.grindUm);
    expect(flash.steps[0]!.isIceStep).toBe(true);
  });

  it('closes the loop: replays Locked Gold Cup and adapts automatically from prior sour/bitter tastings', () => {
    const coffee = makeCoffee();
    const sourHistory: TastingRecord = {
      id: 't-1',
      coffeeId: coffee.coffeeId,
      schemaVersion: '6.0',
      savedAt: '2026-12-29T10:00:00Z',
      cuppingDate: '2026-12-29',
      mode: 'quick',
      scoreKind: 'quick',
      coffee: {
        roaster: coffee.roaster,
        coffeeName: coffee.name,
        origin: coffee.origin,
        process: coffee.process,
        processRaw: 'Washed',
        roastLevel: coffee.roastLevel,
        roastLevelRaw: 'Medium',
        elevationClass: 'high',
        elevationClassRaw: 'High',
        decaf: false,
      },
      brew: {
        methodId: 'v60',
        methodRaw: 'Hario V60',
        techniqueId: 'standard',
        attempt: 1,
        doseG: 18,
        waterG: 288,
        ratio: 16.0,
        tempF: 200,
        grindTargetUm: 680,
      },
      quick: { ratingStars: 2.5, flavorsLiked: [], flavorsNotLiked: [], symptom: 'sour' },
      cva: {
        flavorWords: { fragranceAroma: [], flavor: [], aftertaste: [], acidity: [], body: [] },
        sectionNotes: {},
        aromaVials: [],
        aromaKit: [],
      },
      dialIn: { symptom: 'sour', locked: false },
      rawExtra: {},
    };

    const dialed = synthesizeBrewRecipe({
      coffee,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate: '2026-12-30',
      history: [sourHistory],
    });
    expect(dialed.adaptedFromHistory.applied).toBe(true);
    expect(dialed.adaptedFromHistory.source).toBe('same_coffee_dial');
    expect(dialed.grindUm).toBeLessThan(680);
    expect(dialed.tempF).toBeGreaterThan(200);

    // Now lock a Gold Cup — recipe MUST replay the exact locked settings!
    const goldHistory: TastingRecord = {
      ...sourHistory,
      id: 't-2',
      savedAt: '2026-12-29T12:00:00Z',
      brew: { ...sourHistory.brew, tempF: 204, grindTargetUm: 615, ratio: 16.4 },
      quick: { ...sourHistory.quick, ratingStars: 5, symptom: 'great' },
      dialIn: { symptom: 'great', locked: true },
    };
    const replayed = synthesizeBrewRecipe({
      coffee,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate: '2026-12-30',
      history: [sourHistory, goldHistory],
    });
    expect(replayed.adaptedFromHistory.source).toBe('locked_gold');
    expect(replayed.tempF).toBe(204);
    expect(replayed.grindUm).toBe(615);
    expect(replayed.ratio).toBe(16.4);
  });
});
