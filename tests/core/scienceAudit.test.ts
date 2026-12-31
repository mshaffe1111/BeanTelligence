/**
 * Zero-Placebo Coffee Science Proof Suite (`S3-CORE-2`).
 *
 * Mathematically proves User Acceptance Pillars #3 & #4 across ALL 14 brew methods:
 *   1. Every essential coffee & environment field (`roastLevel`, `process`, `elevation`,
 *      `roastDate`, `decaf`, `altitudeFt`, `waterProfile`, and closed-loop `history`
 *      adaptation) actively and directionally drives `synthesizeBrewRecipe()` on EVERY
 *      single brewer (ZERO placebo controls!).
 *   2. Every one of the 26 calibrated grinders maps cleanly within `[minSetting, maxSetting]`
 *      across all 14 brew methods with zero `NaN` or out-of-bounds clicks.
 */

import { describe, expect, it } from 'vitest';
import {
  ALL_BREW_METHOD_IDS,
  BREW_METHODS,
  GRINDER_PROFILES,
  synthesizeBrewRecipe,
  WATER_PROFILES,
  type BrewMethodId,
  type CoffeeBag,
  type TastingRecord,
} from '../../src/core';

function baseCoffee(overrides: Partial<CoffeeBag> = {}): CoffeeBag {
  return {
    id: 'audit-bag-1',
    coffeeId: 'audit-uuid-1',
    roaster: 'Science Audit Roasters',
    name: 'Baseline Washed Lot',
    origin: 'Colombia',
    species: 'arabica',
    blend: false,
    roastLevel: 'medium',
    process: 'washed',
    decaf: false,
    elevationClass: 'mid',
    elevationM: 1350,
    roastDate: '2026-12-12', // 18 days old -> prime
    bagNotes: ['Caramel', 'Citrus'],
    ...overrides,
  };
}

function makePriorTasting(
  coffee: CoffeeBag,
  methodId: BrewMethodId,
  params: {
    symptom: 'sour' | 'bitter' | 'great';
    locked: boolean;
    tempF: number;
    grindUm: number;
    ratio: number;
  },
): TastingRecord {
  return {
    id: `audit-t-${methodId}-${params.symptom}`,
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
      ratio: params.ratio,
      tempF: params.tempF,
      grindTargetUm: params.grindUm,
    },
    quick: {
      ratingStars: params.locked ? 5 : 2.5,
      flavorsLiked: [],
      flavorsNotLiked: [],
      symptom: params.symptom,
    },
    cva: {
      flavorWords: { fragranceAroma: [], flavor: [], aftertaste: [], acidity: [], body: [] },
      sectionNotes: {},
      aromaVials: [],
      aromaKit: [],
    },
    dialIn: { symptom: params.symptom, locked: params.locked },
    rawExtra: {},
  };
}

describe('Zero-Placebo Physics Audit — Every Essential Field Actively Drives ALL 14 Brew Methods', () => {
  const brewDate = '2026-12-30';

  it('proves roastLevel (light vs dark) directionally shifts EVERY ONE of the 14 brewers', () => {
    for (const methodId of ALL_BREW_METHOD_IDS) {
      const light = synthesizeBrewRecipe({
        coffee: baseCoffee({ roastLevel: 'light' }),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
      });
      const dark = synthesizeBrewRecipe({
        coffee: baseCoffee({ roastLevel: 'dark' }),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
      });

      expect(light.grindUm).toBeLessThan(dark.grindUm);
      expect(light.ratio).toBeGreaterThan(dark.ratio);
      if (methodId !== 'cold') {
        expect(light.tempF).toBeGreaterThan(dark.tempF);
      }
    }
  });

  it('proves process (washed vs natural vs anaerobic) directionally shifts EVERY ONE of the 14 brewers', () => {
    for (const methodId of ALL_BREW_METHOD_IDS) {
      const washed = synthesizeBrewRecipe({
        coffee: baseCoffee({ process: 'washed' }),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
      });
      const natural = synthesizeBrewRecipe({
        coffee: baseCoffee({ process: 'natural' }),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
      });
      const anaerobic = synthesizeBrewRecipe({
        coffee: baseCoffee({ process: 'anaerobic' }),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
      });

      expect(washed.grindUm).toBeLessThan(natural.grindUm);
      expect(natural.grindUm).toBeLessThan(anaerobic.grindUm);
      if (methodId !== 'cold') {
        expect(washed.tempF).toBeGreaterThan(natural.tempF);
        expect(natural.tempF).toBeGreaterThan(anaerobic.tempF);
      }
    }
  });

  it('proves elevation / bean density (2100m very_high vs 850m low) directionally shifts EVERY ONE of the 14 brewers', () => {
    for (const methodId of ALL_BREW_METHOD_IDS) {
      const highDensity = synthesizeBrewRecipe({
        coffee: baseCoffee({ elevationClass: 'very_high', elevationM: 2100 }),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
      });
      const lowDensity = synthesizeBrewRecipe({
        coffee: baseCoffee({ elevationClass: 'low', elevationM: 850 }),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
      });

      expect(highDensity.grindUm).toBeLessThan(lowDensity.grindUm);
      if (methodId !== 'cold') {
        expect(highDensity.tempF).toBeGreaterThan(lowDensity.tempF);
      }
    }
  });

  it('proves roastDate CO2 degassing (2d peak_degas vs 18d prime vs 60d+ aged) shifts EVERY ONE of the 14 brewers', () => {
    for (const methodId of ALL_BREW_METHOD_IDS) {
      const degas2d = synthesizeBrewRecipe({
        coffee: baseCoffee({ roastDate: '2026-12-28' }), // 2d
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
      });
      const prime18d = synthesizeBrewRecipe({
        coffee: baseCoffee({ roastDate: '2026-12-12' }), // 18d
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
      });
      const aged75d = synthesizeBrewRecipe({
        coffee: baseCoffee({ roastDate: '2026-10-16' }), // 75d
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
      });

      expect(degas2d.co2FreshnessStage).toBe('peak_degas');
      expect(prime18d.co2FreshnessStage).toBe('prime');
      expect(aged75d.co2FreshnessStage).toBe('aged');

      // Coarser at peak degas -> prime -> finer when aged
      expect(degas2d.grindUm).toBeGreaterThan(prime18d.grindUm);
      expect(prime18d.grindUm).toBeGreaterThan(aged75d.grindUm);

      if (
        methodId !== 'cold' &&
        methodId !== 'espresso' &&
        methodId !== 'flair_58' &&
        methodId !== 'philips5500'
      ) {
        expect(degas2d.bloomTimeS).toBeGreaterThan(prime18d.bloomTimeS);
        expect(prime18d.bloomTimeS).toBeGreaterThan(aged75d.bloomTimeS);
        expect(degas2d.bloomWaterG).toBeGreaterThan(aged75d.bloomWaterG);
      }
    }
  });

  it('proves decaf chemistry shifts EVERY ONE of the 14 brewers (coarser gravity vs finer espresso puck)', () => {
    for (const methodId of ALL_BREW_METHOD_IDS) {
      const regular = synthesizeBrewRecipe({
        coffee: baseCoffee({ decaf: false }),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
      });
      const decaf = synthesizeBrewRecipe({
        coffee: baseCoffee({ decaf: true, decafProcess: 'swiss_water' }),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
      });

      expect(decaf.ratio).toBeLessThan(regular.ratio);
      if (
        methodId === 'espresso' ||
        methodId === 'flair_58' ||
        methodId === 'philips5500'
      ) {
        expect(decaf.grindUm).toBeLessThan(regular.grindUm);
      } else {
        expect(decaf.grindUm).toBeGreaterThan(regular.grindUm);
      }
      if (methodId !== 'cold') {
        expect(decaf.tempF).toBeLessThan(regular.tempF);
      }
    }
  });

  it('proves brewing altitudeFt (0 ft vs 5,280 ft vs 9,500 ft) enforces Clausius-Clapeyron boil cap across ALL 14 brewers', () => {
    for (const methodId of ALL_BREW_METHOD_IDS) {
      const seaLevel = synthesizeBrewRecipe({
        coffee: baseCoffee({ roastLevel: 'light' }),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        altitudeFt: 0,
        brewDate,
      });
      const denver = synthesizeBrewRecipe({
        coffee: baseCoffee({ roastLevel: 'light' }),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        altitudeFt: 5280,
        brewDate,
      });
      const highMtn = synthesizeBrewRecipe({
        coffee: baseCoffee({ roastLevel: 'light' }),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        altitudeFt: 9500,
        brewDate,
      });

      expect(denver.altitudeBoilCapF).toBeLessThan(seaLevel.altitudeBoilCapF);
      expect(highMtn.altitudeBoilCapF).toBeLessThan(denver.altitudeBoilCapF);

      if (methodId === 'cold') {
        expect(denver.wasBoilCapped).toBe(false);
      } else {
        // Every hot brewer is capped by 9,500 ft (and 12/13 already at Denver 5,280 ft!)
        expect(highMtn.wasBoilCapped).toBe(true);
        expect(highMtn.tempF).toBeLessThan(seaLevel.tempF);
        if (methodId !== 'turkish') {
          expect(denver.wasBoilCapped).toBe(true);
          expect(denver.tempF).toBeLessThan(seaLevel.tempF);
        }
      }
    }
  });

  it('proves waterProfile (soft vs sca_ideal vs tap_hard) actively shifts EVERY ONE of the 14 brewers', () => {
    for (const methodId of ALL_BREW_METHOD_IDS) {
      const ideal = synthesizeBrewRecipe({
        coffee: baseCoffee(),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        waterProfile: WATER_PROFILES.sca_ideal,
        brewDate,
      });
      const soft = synthesizeBrewRecipe({
        coffee: baseCoffee(),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        waterProfile: WATER_PROFILES.soft,
        brewDate,
      });
      const hard = synthesizeBrewRecipe({
        coffee: baseCoffee(),
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        waterProfile: WATER_PROFILES.tap_hard,
        brewDate,
      });

      // Soft water grinds finer than SCA ideal; Hard tap grinds finer + emits alkalinity warning (+2°F on hot brews)
      expect(soft.grindUm).toBeLessThan(ideal.grindUm);
      expect(hard.grindUm).toBeLessThan(ideal.grindUm);
      expect(hard.warnings.some((w) => w.includes('alkalinity'))).toBe(true);
      if (methodId !== 'cold') {
        expect(hard.tempF).toBeGreaterThan(soft.tempF);
      }
    }
  });

  it('proves closed-loop history adaptation (sour, bitter, and Gold Lock) actively works on EVERY ONE of the 14 brewers', () => {
    const coffee = baseCoffee();

    for (const methodId of ALL_BREW_METHOD_IDS) {
      const m = BREW_METHODS[methodId];
      const baseTemp = m.defaultTempF;
      const baseGrind = m.defaultGrindUm;
      const baseRatio = m.defaultRatio;

      // 1. Prior sour cup -> finer grind (and hotter on hot brews / longer steep on cold)
      const afterSour = synthesizeBrewRecipe({
        coffee,
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
        history: [
          makePriorTasting(coffee, methodId, {
            symptom: 'sour',
            locked: false,
            tempF: baseTemp,
            grindUm: baseGrind,
            ratio: baseRatio,
          }),
        ],
      });
      expect(afterSour.adaptedFromHistory.source).toBe('same_coffee_dial');
      expect(afterSour.grindUm).toBeLessThan(baseGrind);
      if (methodId === 'cold') {
        expect(afterSour.totalTimeS).toBeGreaterThan(m.defaultBrewTimeS);
      } else {
        expect(afterSour.tempF).toBeGreaterThan(baseTemp);
      }

      // 2. Prior bitter cup -> coarser grind (and cooler on hot brews)
      const afterBitter = synthesizeBrewRecipe({
        coffee,
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
        history: [
          makePriorTasting(coffee, methodId, {
            symptom: 'bitter',
            locked: false,
            tempF: baseTemp,
            grindUm: baseGrind,
            ratio: baseRatio,
          }),
        ],
      });
      expect(afterBitter.adaptedFromHistory.source).toBe('same_coffee_dial');
      expect(afterBitter.grindUm).toBeGreaterThan(baseGrind);
      if (methodId !== 'cold') {
        expect(afterBitter.tempF).toBeLessThan(baseTemp);
      }

      // 3. Locked Gold Cup -> honors exact locked grind, ratio & temp!
      const goldGrind = Math.round((m.grindRangeUm[0] + m.grindRangeUm[1]) / 2) + 10;
      const goldTemp = methodId === 'cold' ? 68 : Math.min(205, baseTemp + 1);
      const goldRatio = Number(
        Math.min(m.maxRatio - 0.1, Math.max(m.minRatio + 0.1, baseRatio + 0.2)).toFixed(2),
      );
      const goldReplay = synthesizeBrewRecipe({
        coffee,
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
        history: [
          makePriorTasting(coffee, methodId, {
            symptom: 'great',
            locked: true,
            tempF: goldTemp,
            grindUm: goldGrind,
            ratio: goldRatio,
          }),
        ],
      });
      expect(goldReplay.adaptedFromHistory.source).toBe('locked_gold');
      expect(goldReplay.grindUm).toBe(goldGrind);
      expect(goldReplay.ratio).toBe(goldRatio);
      if (methodId !== 'cold') {
        expect(goldReplay.tempF).toBe(goldTemp);
      }
    }
  });

  it('proves all 26 calibrated grinders produce strictly valid, in-range, NaN-free settings across ALL 14 brewers', () => {
    expect(GRINDER_PROFILES.length).toBeGreaterThanOrEqual(26);
    let checked = 0;

    for (const grinder of GRINDER_PROFILES) {
      for (const methodId of ALL_BREW_METHOD_IDS) {
        const rec = synthesizeBrewRecipe({
          coffee: baseCoffee(),
          methodId,
          techniqueId: 'standard',
          grinderId: grinder.id,
          brewDate,
        });
        expect(Number.isFinite(rec.grinderSetting)).toBe(true);
        expect(rec.grinderSetting).toBeGreaterThanOrEqual(grinder.minSetting);
        expect(rec.grinderSetting).toBeLessThanOrEqual(grinder.maxSetting);
        expect(rec.grinderSettingLabel.trim().length).toBeGreaterThan(0);
        checked++;
      }
    }

    expect(checked).toBe(GRINDER_PROFILES.length * ALL_BREW_METHOD_IDS.length);
  });
});
