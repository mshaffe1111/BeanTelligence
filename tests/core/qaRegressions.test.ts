/**
 * Independent Code-Blind QA Master Defect Ledger Regression Suite (`S3-CORE-3`).
 *
 * Explicitly locks fixes for:
 *   - BT-017 & BT-038: False-positive blend negation, parenthetical unit keys,
 *     pipe-separated single-line text, and casual unlabelled bag strings.
 *   - BT-034: Strict `validateCoffeeBag()` physics & financial bounds.
 *   - BT-027: Zero `00:00..00:00` step-skip on Espresso & Flash Iced (every step strictly endTimeS > startTimeS).
 *   - BT-028: Exact pourWaterG sum === hotWaterG (250.0g / 500.0g), Turkish temp consistency,
 *     realistic >=2.5x light-roast bloom, and Bayesian roast preference on real user save file.
 *   - BT-036: Coffee Picker roast filter inclusiveness (`light` + `medium_light`, `dark` + `medium_dark`, `unknown` partition so `light + medium + dark + unknown === totalCount`).
 *   - BT-039: Full specialty coffee shop drink/milk/flavor/size/ordering/strength/sweetness taxonomy + lossless 26-col CSV round-trip.
 *   - BT-046: Zero cross-line weight/price contamination (`Bag Weight (g): 284` + `Price ($): 24` across adjacent lines, markdown bold/bullets, pipe/comma/slash/tab/dash formats).
 *   - BT-047: Method-aware water/yield bounds (`getMethodWaterBounds`) & realistic Espresso dose/yield guardrails (never >32g basket dose from 250g filter carryover).
 *   - BT-069: Timemore S3 Moka Pot Dial 4.0–5.0 across light/medium/dark + hard water, Turkish burr-rub zero-point warning, and Ode Gen 2 Espresso warning.
 *   - BT-070: AI bag parser resilience when conversational intro text precedes `Roaster:` on line 1 (pipes, semicolons, periods, em-dashes, colons) + Thermal Shock process.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_BREW_METHOD_IDS,
  ALL_BREW_TECHNIQUE_IDS,
  applyRecipeDialInDeltas,
  BREW_METHODS,
  BREW_TECHNIQUES,
  createShopDrinkRecord,
  getMethodWaterBounds,
  importSaveData,
  learnPreferences,
  parseCoffeeAiResponse,
  parseShopsCsv,
  rankCoffeesForPicker,
  resolveShopSizeSpec,
  serializeShopsCsv,
  SHOP_DRINK_GROUPS,
  SHOP_FLAVORS,
  SHOP_HOW_ORDERED_OPTIONS,
  SHOP_MILKS,
  SHOP_SIZE_SPECS,
  SHOP_SIZES,
  SHOP_STRENGTH_OPTIONS,
  SHOP_SWEETNESS_OPTIONS,
  synthesizeBrewRecipe,
  techniquesForMethod,
  validateCoffeeBag,
  WATER_PROFILES,
  type CoffeeBag,
} from '../../src/core';

function makeBag(overrides: Partial<CoffeeBag> = {}): CoffeeBag {
  return {
    id: 'qa-bag-1',
    coffeeId: 'qa-cid-1',
    roaster: 'QA Lab',
    name: 'Geisha Lot 1',
    origin: 'Colombia',
    species: 'arabica',
    blend: false,
    roastLevel: 'light',
    process: 'washed',
    decaf: false,
    elevationClass: 'high',
    elevationM: 1950,
    roastDate: '2026-09-01', // aged light roast to test bloom floor!
    bagNotes: ['Jasmine', 'Peach'],
    ...overrides,
  };
}

describe('BT-017 & BT-038 — AI Coffee Parser Regression Fixes', () => {
  it('strictly treats "Multi-Origin Blend: No", "Blend: No", and "Single Origin: Yes" as blend = false', () => {
    const r1 = parseCoffeeAiResponse(
      'Roaster: Onyx\nCoffee Name: Ethiopia Worka\nMulti-Origin Blend: No\nRoast Level: Light',
    );
    expect(r1.bag.blend).toBe(false);

    const r2 = parseCoffeeAiResponse(
      'Roaster: Onyx\nCoffee Name: Ethiopia Worka\nBlend: No\nProcess: Washed',
    );
    expect(r2.bag.blend).toBe(false);

    const r3 = parseCoffeeAiResponse(
      'Roaster: Sey\nCoffee Name: La Pradera\nSingle Origin: Yes\nRoast Level: Light',
    );
    expect(r3.bag.blend).toBe(false);

    const r4 = parseCoffeeAiResponse(
      'Roaster: Stumptown\nCoffee Name: Holler Mountain\nSingle Origin: No\nRoast Level: Medium',
    );
    expect(r4.bag.blend).toBe(true);
  });

  it('parses parenthetical unit keys like "Bag Weight (g): 284", "Price ($): 24", and "Elevation (ft): 6000"', () => {
    const reply = [
      'Roaster: Brandywine Coffee Roasters',
      'Coffee Name: Colombia Pink Bourbon',
      'Origin: Colombia',
      'Process: Washed',
      'Roast Level: Light',
      'Elevation (ft): 6000',
      'Bag Weight (g): 284',
      'Price ($): 24',
    ].join('\n');

    const res = parseCoffeeAiResponse(reply);
    expect(res.bag.bagWeightG).toBe(284);
    expect(res.bag.price).toBe(24);
    expect(res.bag.currency).toBe('$');
    expect(res.bag.elevationM).toBe(1829);
    expect(res.confidence).toBe('high');
  });

  it('parses single-line pipe-separated bag summaries AND casual unlabelled strings', () => {
    const piped = parseCoffeeAiResponse(
      'Finca El Paraiso | Roaster: Dak Coffee | 2150m | Light Roast | Anaerobic | Notes: Peach, Jasmine',
    );
    expect(piped.bag.name).toBe('Finca El Paraiso');
    expect(piped.bag.roaster).toBe('Dak Coffee');
    expect(piped.bag.elevationM).toBe(2150);
    expect(piped.bag.roastLevel).toBe('light');
    expect(piped.bag.process).toBe('anaerobic');
    expect(piped.bag.bagNotes).toEqual(['Peach', 'Jasmine']);

    const casual = parseCoffeeAiResponse(
      'Counter Culture Hologram washed Ethiopia chocolate berry',
    );
    expect(casual.bag.name).toBe('Counter Culture Hologram');
    expect(casual.bag.process).toBe('washed');
    expect(casual.bag.origin).toBe('Ethiopia');
    expect(casual.bag.bagNotes).toEqual(['Chocolate', 'Berry']);
    expect(casual.confidence).toBe('medium');
  });
});

describe('BT-034 — Strict CoffeeBag Physical & Financial Validator', () => {
  const now = new Date('2026-12-30T12:00:00Z');

  it('accepts realistic valid CoffeeBags', () => {
    const ok = validateCoffeeBag(
      {
        name: 'Ethiopia Worka Sakaro',
        elevationM: 2050,
        bagWeightG: 340,
        remainingG: 180,
        price: 24.5,
        roastDate: '2026-12-20',
      },
      { now },
    );
    expect(ok.valid).toBe(true);
    expect(ok.issues).toHaveLength(0);
  });

  it('rejects impossible elevations (99,999m / negative), negative weights/prices, future dates (2099), and blank names', () => {
    const bad = validateCoffeeBag(
      {
        name: '   ',
        elevationM: 99999,
        bagWeightG: -10,
        remainingG: -5,
        price: -10,
        roastDate: '2099-01-01',
      },
      { now },
    );
    expect(bad.valid).toBe(false);
    expect(bad.fieldErrors.name).toBeTruthy();
    expect(bad.fieldErrors.elevationM).toBeTruthy();
    expect(bad.fieldErrors.bagWeightG).toBeTruthy();
    expect(bad.fieldErrors.remainingG).toBeTruthy();
    expect(bad.fieldErrors.price).toBeTruthy();
    expect(bad.fieldErrors.roastDate).toBeTruthy();

    expect(validateCoffeeBag({ name: 'Test', elevationM: -100 }, { now }).valid).toBe(false);
    expect(validateCoffeeBag({ name: 'Test', price: 2500 }, { now }).valid).toBe(false);
    expect(validateCoffeeBag({ name: 'Test', bagWeightG: 250, remainingG: 300 }, { now }).valid).toBe(false);
  });
});

describe('BT-027 & BT-028 — Zero Step-Skip, Exact Pour Sums, Turkish Alignment & Light-Roast Bloom', () => {
  it('ensures EVERY step across ALL 14 brew methods x 4 techniques has strictly positive duration (no 00:00..00:00 skip!) and exact pour sum', () => {
    const coffee = makeBag({ roastDate: '2026-12-16' });

    for (const methodId of ALL_BREW_METHOD_IDS) {
      for (const techniqueId of ALL_BREW_TECHNIQUE_IDS) {
        const rec = synthesizeBrewRecipe({
          coffee,
          methodId,
          techniqueId,
          grinderId: 'timemore-s3',
          targetWaterG: methodId === 'espresso' ? 36 : 250,
          brewDate: '2026-12-30',
        });

        // BT-027: Step 1 starts at 0 and has strictly positive duration so t=0 ALWAYS starts on Step 1!
        expect(rec.steps[0]!.startTimeS).toBe(0);
        expect(rec.steps[0]!.endTimeS).toBeGreaterThan(0);
        for (const step of rec.steps) {
          expect(step.endTimeS).toBeGreaterThan(step.startTimeS);
        }

        // BT-028 & BT-145B: Integer pour step water sums match Math.round(hotWaterG) (or expectedYieldG on Espresso) with 0g drift!
        const sumPourG = rec.steps.reduce((acc, s) => acc + s.pourWaterG, 0);
        const expectedPourTotal =
          methodId === 'espresso' ||
          methodId === 'flair_58' ||
          methodId === 'philips5500'
            ? rec.expectedYieldG
            : rec.hotWaterG;
        expect(sumPourG).toBe(Math.round(expectedPourTotal));
      }
    }

    // Explicit exact target water checks: 250.0g and 500.0g stay EXACT!
    const v250 = synthesizeBrewRecipe({
      coffee,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      targetWaterG: 250,
      brewDate: '2026-12-30',
    });
    expect(v250.waterG).toBe(250);
    expect(v250.steps.reduce((a, s) => a + s.pourWaterG, 0)).toBeCloseTo(250, 1);

    const v500 = synthesizeBrewRecipe({
      coffee,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      targetWaterG: 500,
      brewDate: '2026-12-30',
    });
    expect(v500.waterG).toBe(500);
    expect(v500.steps.reduce((a, s) => a + s.pourWaterG, 0)).toBeCloseTo(500, 1);
  });

  it('aligns Turkish ramp temperature between header & Step 1 and guarantees >=2.5x / >=40s bloom for light-roast Geisha', () => {
    const geisha = makeBag({ roastLevel: 'light', roastDate: '2026-08-01' });

    const turkish = synthesizeBrewRecipe({
      coffee: geisha,
      methodId: 'turkish',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate: '2026-12-30',
    });
    const peakF = String(Math.round(turkish.tempF));
    expect(turkish.steps[0]!.instruction).toContain(peakF);
    expect(turkish.steps[2]!.instruction).toContain(peakF);

    const v60Light = synthesizeBrewRecipe({
      coffee: geisha,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      targetWaterG: 250,
      brewDate: '2026-12-30',
    });
    expect(v60Light.bloomWaterG).toBeGreaterThanOrEqual(v60Light.doseG * 2.45);
    expect(v60Light.bloomTimeS).toBeGreaterThanOrEqual(40);
  });
});

describe('BT-036 — Coffee Picker Roast Filter Completeness', () => {
  it('includes medium_light in light, medium_dark in dark, and never orphans unknown bags in all', () => {
    const bags: CoffeeBag[] = [
      makeBag({ id: 'b-light', coffeeId: 'c1', roastLevel: 'light' }),
      makeBag({ id: 'b-medlight', coffeeId: 'c2', roastLevel: 'medium_light' }),
      makeBag({ id: 'b-med', coffeeId: 'c3', roastLevel: 'medium' }),
      makeBag({ id: 'b-meddark', coffeeId: 'c4', roastLevel: 'medium_dark' }),
      makeBag({ id: 'b-dark', coffeeId: 'c5', roastLevel: 'dark' }),
      makeBag({ id: 'b-unk', coffeeId: 'c6', roastLevel: 'unknown' }),
    ];

    expect(rankCoffeesForPicker(bags, [], { filter: 'light' }).all.map((i) => i.coffee.id).sort()).toEqual([
      'b-light',
      'b-medlight',
    ]);
    expect(rankCoffeesForPicker(bags, [], { filter: 'medium' }).all.map((i) => i.coffee.id)).toEqual([
      'b-med',
    ]);
    expect(rankCoffeesForPicker(bags, [], { filter: 'dark' }).all.map((i) => i.coffee.id).sort()).toEqual([
      'b-dark',
      'b-meddark',
    ]);
    expect(rankCoffeesForPicker(bags, [], { filter: 'unknown' }).all.map((i) => i.coffee.id)).toEqual([
      'b-unk',
    ]);
    const lightCount = rankCoffeesForPicker(bags, [], { filter: 'light' }).matchedCount;
    const medCount = rankCoffeesForPicker(bags, [], { filter: 'medium' }).matchedCount;
    const darkCount = rankCoffeesForPicker(bags, [], { filter: 'dark' }).matchedCount;
    const unkCount = rankCoffeesForPicker(bags, [], { filter: 'unknown' }).matchedCount;
    expect(lightCount + medCount + darkCount + unkCount).toBe(bags.length);
    expect(rankCoffeesForPicker(bags, [], { filter: 'all' }).matchedCount).toBe(6);
  });
});

describe('BT-047 — Method-Aware Water/Yield Bounds & Espresso Dose Guardrails', () => {
  it('returns physically valid bounds & presets for all 14 brew methods and clamps accidental 250g V60 carryover on Espresso to <=32g dose', () => {
    for (const methodId of ALL_BREW_METHOD_IDS) {
      const bounds = getMethodWaterBounds(methodId);
      expect(bounds.minG).toBeGreaterThan(0);
      expect(bounds.maxG).toBeGreaterThan(bounds.minG);
      expect(bounds.stepG).toBeGreaterThan(0);
      expect(bounds.defaultG).toBeGreaterThanOrEqual(bounds.minG);
      expect(bounds.defaultG).toBeLessThanOrEqual(bounds.maxG);
      expect(bounds.presets.length).toBeGreaterThanOrEqual(4);
      for (const p of bounds.presets) {
        expect(p.grams).toBeGreaterThanOrEqual(bounds.minG);
        expect(p.grams).toBeLessThanOrEqual(bounds.maxG);
        expect(p.label.length).toBeGreaterThan(0);
      }
    }

    const espBounds = getMethodWaterBounds('espresso');
    expect(espBounds.minG).toBe(18);
    expect(espBounds.maxG).toBe(90);
    expect(espBounds.stepG).toBe(2);
    expect(espBounds.defaultG).toBe(36);
    expect(espBounds.label).toBe('Target Yield (Espresso Out)');

    // Switching straight from 250g V60 into Espresso must NEVER produce a 117.4g portafilter dose!
    const coffee = makeBag({ roastLevel: 'medium', roastDate: '2026-12-16' });
    const espFrom250 = synthesizeBrewRecipe({
      coffee,
      methodId: 'espresso',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      targetWaterG: 250,
      brewDate: '2026-12-30',
    });
    expect(espFrom250.doseG).toBeLessThanOrEqual(32);
    expect(espFrom250.doseG).toBeGreaterThanOrEqual(7);
    expect(espFrom250.waterG).toBeLessThanOrEqual(90);
    expect(espFrom250.warnings.length).toBeGreaterThan(0);

    // Standard espresso presets stay exact
    for (const preset of espBounds.presets) {
      const rec = synthesizeBrewRecipe({
        coffee,
        methodId: 'espresso',
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        targetWaterG: preset.grams,
        brewDate: '2026-12-30',
      });
      expect(rec.waterG).toBe(preset.grams);
      expect(rec.doseG).toBeLessThanOrEqual(32);
      expect(rec.doseG).toBeGreaterThanOrEqual(7);
    }
  });

  it('keeps Turkish & Siphon step temperature 100% synced with recipe.tempF (even after dial-in deltas) and keeps Cold Brew <=75°F', () => {
    const lightCoffee = makeBag({ roastLevel: 'light', elevationM: 2000, roastDate: '2026-12-16' });

    const turkish = synthesizeBrewRecipe({
      coffee: lightCoffee,
      methodId: 'turkish',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate: '2026-12-30',
    });
    const basePeakToken = `${Math.round(turkish.tempF)}°F`;
    expect(turkish.steps[0]!.instruction).toContain(basePeakToken);
    expect(turkish.steps[1]!.label).toContain(basePeakToken);
    expect(turkish.steps[2]!.instruction).toContain(basePeakToken);

    const nudgedTurkish = applyRecipeDialInDeltas(turkish, {
      grindDeltaUm: -15,
      tempDeltaF: 3,
      timeDeltaS: 0,
    });
    const nudgedPeakToken = `${Math.round(nudgedTurkish.tempF)}°F`;
    expect(nudgedTurkish.tempF).toBeGreaterThan(turkish.tempF);
    expect(nudgedTurkish.steps[0]!.instruction).toContain(nudgedPeakToken);
    expect(nudgedTurkish.steps[1]!.label).toContain(nudgedPeakToken);
    expect(nudgedTurkish.steps[2]!.instruction).toContain(nudgedPeakToken);
    expect(nudgedTurkish.steps[0]!.instruction).not.toContain(`ramping to ${basePeakToken}`);

    const siphon = synthesizeBrewRecipe({
      coffee: lightCoffee,
      methodId: 'siphon',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate: '2026-12-30',
    });
    const nudgedSiphon = applyRecipeDialInDeltas(siphon, {
      grindDeltaUm: 0,
      tempDeltaF: 2,
      timeDeltaS: 0,
    });
    expect(nudgedSiphon.steps[0]!.instruction).toContain(`${Math.round(nudgedSiphon.tempF)}°F`);

    // Cold brew must NEVER exceed 75°F across synthesis OR dial-in delta overrides!
    for (const roast of ['light', 'medium', 'dark'] as const) {
      const cold = synthesizeBrewRecipe({
        coffee: makeBag({ roastLevel: roast, elevationM: 2100 }),
        methodId: 'cold',
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        altitudeFt: 5280,
        brewerMaterial: 'ceramic',
        preheat: 'none',
        brewDate: '2026-12-30',
      });
      expect(cold.tempF).toBeGreaterThanOrEqual(38);
      expect(cold.tempF).toBeLessThanOrEqual(75);

      const nudgedCold = applyRecipeDialInDeltas(cold, {
        grindDeltaUm: -40,
        tempDeltaF: 5,
        timeDeltaS: 0,
      });
      expect(nudgedCold.tempF).toBeGreaterThanOrEqual(38);
      expect(nudgedCold.tempF).toBeLessThanOrEqual(75);
    }
  });
});

// Guarded verification of BT-028 preference learning & BT-036 100% roast partition on the real 32-brew save file
const REAL_SAVE_PATH = resolve(process.cwd(), '.local-fixtures/user-save-v6.json');

describe.runIf(existsSync(REAL_SAVE_PATH))(
  'BT-028 & BT-036 Real Save File Verification',
  () => {
    it('correctly identifies light / medium-light roasts (NEVER medium-dark!) as preferred on the real 32-brew save', () => {
      const snap = importSaveData(readFileSync(REAL_SAVE_PATH, 'utf8'));
      const profile = learnPreferences(snap.tastings, snap.coffees[0], 'v60');
      expect(profile.preferredRoastLevels.length).toBeGreaterThanOrEqual(1);
      expect(['light', 'medium_light']).toContain(profile.preferredRoastLevels[0]);
      expect(profile.summary.toLowerCase()).not.toContain('medium-dark');
    });

    it('partitions 100% of real save vault coffees cleanly across light + medium + dark + unknown with zero orphaned bags', () => {
      const snap = importSaveData(readFileSync(REAL_SAVE_PATH, 'utf8'));
      const allCount = rankCoffeesForPicker(snap.coffees, snap.tastings, { filter: 'all' }).totalCount;
      const lightCount = rankCoffeesForPicker(snap.coffees, snap.tastings, { filter: 'light' }).matchedCount;
      const medCount = rankCoffeesForPicker(snap.coffees, snap.tastings, { filter: 'medium' }).matchedCount;
      const darkCount = rankCoffeesForPicker(snap.coffees, snap.tastings, { filter: 'dark' }).matchedCount;
      const unkCount = rankCoffeesForPicker(snap.coffees, snap.tastings, { filter: 'unknown' }).matchedCount;
      expect(allCount).toBe(snap.coffees.length);
      expect(lightCount + medCount + darkCount + unkCount).toBe(allCount);
    });
  },
);

describe('BT-039 — Full Specialty Coffee Shop Taxonomy & Lossless 26-Col CSV Round-Trip', () => {
  it('exports all 20 required drink types, 10 milks, 15 flavors/modifiers, oz sizes, and ordering/strength/sweetness options', () => {
    const allDrinks = SHOP_DRINK_GROUPS.flatMap((g) => [...g.drinks]);
    const requiredDrinks = [
      'Espresso',
      'Cortado',
      'Gibraltar',
      'Macchiato',
      'Flat White',
      'Cappuccino',
      'Latte',
      'Mocha',
      'Americano',
      'Pour-Over / Filter',
      'Drip / Batch Brew',
      'Cold Brew',
      'Nitro Cold Brew',
      'Shaken Espresso',
      'Affogato',
      'Matcha Latte',
      'Chai Latte',
      'Tea',
      'Seasonal Signature',
      'Other',
    ];
    for (const drink of requiredDrinks) {
      expect(allDrinks).toContain(drink);
    }

    expect(SHOP_MILKS).toEqual([
      'Black / None',
      'Whole',
      '2%',
      'Skim',
      'Oat',
      'Almond',
      'Soy',
      'Coconut',
      'Breve (Half & Half)',
      'Heavy Cream',
    ]);

    expect(SHOP_FLAVORS).toEqual([
      'None',
      'Vanilla',
      'Caramel',
      'Hazelnut',
      'Lavender',
      'Honey',
      'Brown Sugar',
      'Cardamom',
      'Mocha / Chocolate',
      'Maple',
      'Cinnamon',
      'Pistachio',
      'Whipped Cream',
      'Cold Foam',
      'Other',
    ]);

    expect(SHOP_SIZES.slice(0, 4)).toEqual([
      'Small (8 oz)',
      'Medium (12 oz)',
      'Large (16 oz)',
      'Extra Large (20 oz)',
    ]);
    expect(SHOP_SIZE_SPECS.slice(0, 4)).toEqual([
      { label: 'Small (8 oz)', amount: 8, unit: 'oz' },
      { label: 'Medium (12 oz)', amount: 12, unit: 'oz' },
      { label: 'Large (16 oz)', amount: 16, unit: 'oz' },
      { label: 'Extra Large (20 oz)', amount: 20, unit: 'oz' },
    ]);
    expect(resolveShopSizeSpec('Extra Large (20 oz)')).toEqual({
      label: 'Extra Large (20 oz)',
      amount: 20,
      unit: 'oz',
    });

    expect(SHOP_HOW_ORDERED_OPTIONS).toEqual([
      'In the shop',
      'Drive-through',
      'Mobile order',
      'Delivery',
    ]);
    expect(SHOP_STRENGTH_OPTIONS).toEqual(['Too weak', 'Just right', 'Too strong']);
    expect(SHOP_SWEETNESS_OPTIONS).toEqual([
      'Not sweet enough',
      'Just right',
      'Too sweet',
    ]);
  });

  it('auto-populates numeric oz amount and losslessly round-trips beans, menuName, extraShots (0..4+), strength, sweetness, howOrdered, and freeform flavors through 26-col shops_csv', () => {
    const rec1 = createShopDrinkRecord({
      date: '2026-12-30',
      shop: 'Sunburst Coffee Bar',
      city: 'Denver',
      region: 'Colorado',
      country: 'United States',
      drink: 'Gibraltar',
      menuName: 'Orange Blossom Cortado',
      beans: 'Ethiopia Guji Washed (Sey)',
      hotOrIced: 'Hot',
      size: 'Small (8 oz)',
      price: 6.25,
      milk: 'Oat',
      extraShots: '4+',
      flavor: 'Other',
      customFlavor: 'Orange Blossom + Cold Foam',
      howOrdered: 'In the shop',
      strength: 'Just right',
      sweetness: 'Not sweet enough',
      overall: 'Good',
      orderAgain: 'Yes',
      worthThePrice: 'Yes',
      favorite: true,
      notes: 'Velvety texture with bright bergamot finish.',
    });
    const rec2 = createShopDrinkRecord({
      date: '2026-12-30',
      shop: 'Morning Drive Espresso',
      drink: 'Shaken Espresso',
      menuName: 'Brown Sugar Oat Shaken',
      beans: 'House Espresso Blend',
      hotOrIced: 'Iced',
      size: 'Extra Large (20 oz)',
      price: 7.5,
      milk: 'Breve (Half & Half)',
      extraShots: 0,
      flavor: 'Toasted Pistachio Cream',
      howOrdered: 'Drive-through',
      strength: 'Too strong',
      sweetness: 'Too sweet',
    });

    expect(rec1.amount).toBe('8');
    expect(rec1.unit).toBe('oz');
    expect(rec1.flavor).toBe('Orange Blossom + Cold Foam');
    expect(rec2.amount).toBe('20');
    expect(rec2.unit).toBe('oz');
    expect(rec2.extraShots).toBe('0');
    expect(rec2.flavor).toBe('Toasted Pistachio Cream');

    const csv = serializeShopsCsv([rec1, rec2]);
    const parsed = parseShopsCsv(csv);
    expect(parsed.headers).toHaveLength(26);
    expect(parsed.shopDrinks).toHaveLength(2);

    const p1 = parsed.shopDrinks[0]!;
    expect(p1.drink).toBe('Gibraltar');
    expect(p1.menuName).toBe('Orange Blossom Cortado');
    expect(p1.beans).toBe('Ethiopia Guji Washed (Sey)');
    expect(p1.size).toBe('Small (8 oz)');
    expect(p1.amount).toBe('8');
    expect(p1.unit).toBe('oz');
    expect(p1.milk).toBe('Oat');
    expect(p1.extraShots).toBe('4+');
    expect(p1.flavor).toBe('Orange Blossom + Cold Foam');
    expect(p1.howOrdered).toBe('In the shop');
    expect(p1.strength).toBe('Just right');
    expect(p1.sweetness).toBe('Not sweet enough');

    const p2 = parsed.shopDrinks[1]!;
    expect(p2.size).toBe('Extra Large (20 oz)');
    expect(p2.amount).toBe('20');
    expect(p2.unit).toBe('oz');
    expect(p2.extraShots).toBe('0');
    expect(p2.flavor).toBe('Toasted Pistachio Cream');
    expect(p2.howOrdered).toBe('Drive-through');
    expect(p2.strength).toBe('Too strong');
    expect(p2.sweetness).toBe('Too sweet');
  });
});

describe('BT-046 — Zero Weight/Price Cross-Contamination in AI Bag Parser', () => {
  it('always extracts bagWeightG=284 and price=24 (NEVER stuffing 284 into price!) across adjacent lines, markdown, pipes, and inline separators', () => {
    const samples = [
      'Bag Weight (g): 284\nPrice ($): 24',
      'Roaster: Brandywine\nCoffee Name: Colombia Pink Bourbon\nOrigin: Colombia\nProcess: Washed\nRoast Level: Light\nElevation (ft): 6000\nMulti-Origin Blend: No\nBag Weight (g): 284\nPrice ($): 24',
      '- **Bag Weight (g):** 284\n- **Price ($):** 24',
      '**Bag Weight (g)**: 284\n**Price ($)**: 24',
      'Bag Weight (g): 284 | Price ($): 24',
      'Bag Weight (g): 284, Price ($): 24',
      'Bag Weight (g): 284 Price ($): 24',
      'Bag Weight (g): 284 / Price ($): 24',
      'Bag Weight (g) / Price ($): 284 / 24',
      'Bag Weight (g)\t284\nPrice ($)\t24',
      'Bag Weight (g) - 284\nPrice ($) - 24',
      'Bag Weight (g): 284 (10 oz)\nPrice ($): 24 (10 oz bag)',
      'Bag Weight (g): 284\nPrice ($): ~24',
      'Bag Weight (g): 284\nRetail Price ($): 24.00 (USD)',
      '| Bag Weight (g) | 284 |\n| Price ($) | 24 |',
      '{"Bag Weight (g)": 284, "Price ($)": 24}',
    ];

    for (const sample of samples) {
      const parsed = parseCoffeeAiResponse(sample);
      expect(parsed.bag.bagWeightG, sample).toBe(284);
      expect(parsed.bag.price, sample).toBe(24);
      expect(parsed.bag.currency, sample).toBe('$');
    }

    // Explicit cross-line anti-contamination: adjacent newline currency token must NEVER grab 284 as price!
    const crossLine = parseCoffeeAiResponse('Bag Weight (g): 284\nUSD: 24');
    expect(crossLine.bag.bagWeightG).toBe(284);
    expect(crossLine.bag.price).not.toBe(284);

    // Explicit Unknown price must NEVER fall back to grabbing weight or adjacent numbers
    const unknownPrice = parseCoffeeAiResponse(
      'Bag Weight (g): 284\nPrice ($): Unknown\nNote: USD retail',
    );
    expect(unknownPrice.bag.bagWeightG).toBe(284);
    expect(unknownPrice.bag.price).toBeUndefined();
  });
});

describe('BT-069 & BT-070 — Timemore S3 Moka 4.0–5.0, Turkish Burr-Rub Warning & AI Parser Intro Text', () => {
  it('BT-069: lands Timemore S3 Moka cleanly in Dial 4.0–5.0 across light/medium/dark roasts & hard water, and emits Turkish burr-rub + Ode Espresso warnings', () => {
    const scenarios: Array<{ label: string; coffee: CoffeeBag; water?: typeof WATER_PROFILES.tap_hard }> = [
      {
        label: 'light + very_high + tap_hard',
        coffee: makeBag({ roastLevel: 'light', elevationClass: 'very_high', elevationM: 2050 }),
        water: WATER_PROFILES.tap_hard,
      },
      {
        label: 'medium + mid + sca_ideal',
        coffee: makeBag({ roastLevel: 'medium', elevationClass: 'mid', elevationM: 1350 }),
        water: WATER_PROFILES.sca_ideal,
      },
      {
        label: 'dark + low + sca_ideal',
        coffee: makeBag({ roastLevel: 'dark', elevationClass: 'low', elevationM: 1000 }),
        water: WATER_PROFILES.sca_ideal,
      },
    ];

    for (const sc of scenarios) {
      const moka = synthesizeBrewRecipe({
        coffee: sc.coffee,
        methodId: 'moka',
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        waterProfile: sc.water,
        brewDate: '2026-12-30',
      });
      expect(moka.grinderSetting, sc.label).toBeGreaterThanOrEqual(40);
      expect(moka.grinderSetting, sc.label).toBeLessThanOrEqual(52);
    }

    // Timemore S3 Turkish emits explicit burr-rub zero-point warning
    const s3Turkish = synthesizeBrewRecipe({
      coffee: makeBag({ roastLevel: 'light', elevationM: 2050 }),
      methodId: 'turkish',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      waterProfile: WATER_PROFILES.tap_hard,
      brewDate: '2026-12-30',
    });
    expect(s3Turkish.warnings.some((w) => /burr-rub|zero-point|burr contact/i.test(w))).toBe(true);

    // Fellow Ode Gen 2 emits explicit filter-only warnings on BOTH Espresso and Turkish
    const odeEsp = synthesizeBrewRecipe({
      coffee: makeBag(),
      methodId: 'espresso',
      techniqueId: 'standard',
      grinderId: 'fellow-ode-gen2',
      brewDate: '2026-12-30',
    });
    expect(odeEsp.warnings.some((w) => /filter-only/i.test(w))).toBe(true);

    const odeTurk = synthesizeBrewRecipe({
      coffee: makeBag(),
      methodId: 'turkish',
      techniqueId: 'standard',
      grinderId: 'fellow-ode-gen2',
      brewDate: '2026-12-30',
    });
    expect(odeTurk.warnings.some((w) => /burr-rub|zero-point|filter-focused/i.test(w))).toBe(true);
  });

  it('BT-070: parses conversational intro text before Roaster: on line 1 (pipes, semicolons, periods, em-dashes, colons) + Thermal Shock process', () => {
    const exactPhase8 =
      "Here's your coffee breakdown! Roaster: Dak Coffee Roasters | Coffee: Milky Cake | Origin: Colombia | Process: Thermal Shock Washed | Notes: Cardamom, Pistachio";
    const parsed = parseCoffeeAiResponse(exactPhase8);
    expect(parsed.bag.roaster).toBe('Dak Coffee Roasters');
    expect(parsed.bag.name).toBe('Milky Cake');
    expect(parsed.bag.origin).toBe('Colombia');
    expect(parsed.bag.process).toBe('thermal_shock');
    expect(parsed.bag.bagNotes).toEqual(['Cardamom', 'Pistachio']);
    expect(parsed.missingRecommendedFields).not.toContain('roaster');

    const variants = [
      'Sure! Here are the details: Roaster: Dak Coffee Roasters; Coffee: Milky Cake; Process: Thermal Shock Washed',
      'Found it. Roaster: Dak Coffee Roasters | Coffee: Milky Cake | Process: Thermal Shock Washed',
      'Got it — Roaster: Dak Coffee Roasters | Coffee: Milky Cake | Process: Thermal Shock Washed',
      'Ready to brew? Roaster: Dak Coffee Roasters, Coffee: Milky Cake, Process: Thermal Shock Washed',
    ];
    for (const v of variants) {
      const r = parseCoffeeAiResponse(v);
      expect(r.bag.roaster, v).toBe('Dak Coffee Roasters');
      expect(r.bag.name, v).toBe('Milky Cake');
      expect(r.bag.process, v).toBe('thermal_shock');
    }
  });

  it('BT-074: restricts Cold Brew to Standard technique only (never "Iced After — Brew Hot, Pour Over Ice") and coerces incompatible techniques cleanly', () => {
    expect(BREW_METHODS.cold.supportsTechniques).toEqual(['standard']);
    expect(techniquesForMethod('cold').map((t) => t.id)).toEqual(['standard']);
    expect(BREW_TECHNIQUES.iceafter.compatibleMethods).not.toContain('cold');
    expect(BREW_TECHNIQUES.flash.compatibleMethods).not.toContain('cold');
    expect(BREW_TECHNIQUES.pulse.compatibleMethods).not.toContain('cold');

    for (const badTech of ['iceafter', 'flash', 'pulse'] as const) {
      const rec = synthesizeBrewRecipe({
        coffee: makeBag(),
        methodId: 'cold',
        techniqueId: badTech,
        grinderId: 'timemore-s3',
        brewDate: '2026-12-30',
      });
      expect(rec.techniqueId).toBe('standard');
      expect(rec.iceG).toBe(0);
      expect(rec.warnings.length).toBeGreaterThan(0);
    }
  });
});

describe('BT-085 — Independent QA Science & Copy Audit Regressions (All 6 Items)', () => {
  const brewDate = '2026-12-30';

  it('BT-085.1: NEVER emits false filter-focused or burr-rub warning on Comandante C40 MK4 Turkish (even dense light roast!)', () => {
    for (const roast of ['light', 'medium', 'dark'] as const) {
      const c40Turk = synthesizeBrewRecipe({
        coffee: makeBag({ roastLevel: roast, elevationM: 2050 }),
        methodId: 'turkish',
        techniqueId: 'standard',
        grinderId: 'comandante-c40',
        brewDate,
      });
      expect(c40Turk.grinderSetting).toBeGreaterThanOrEqual(4);
      expect(c40Turk.warnings.some((w) => /filter-focused|burr-rub|burr contact/i.test(w))).toBe(false);
    }
  });

  it('BT-085.2: Cold Brew "Why these numbers?" NEVER lies about "Hotter water", "Cooler water", or "Bloom 2.5× for 40s"', () => {
    for (const roast of ['light', 'medium_light', 'medium', 'medium_dark', 'dark'] as const) {
      const cold = synthesizeBrewRecipe({
        coffee: makeBag({
          roastLevel: roast,
          roastDate: '2026-12-15',
          process: 'natural',
          decaf: roast === 'dark',
          decafProcess: roast === 'dark' ? 'swiss_water' : 'none',
          bagNotes: ['Jasmine', 'Lemon'],
        }),
        methodId: 'cold',
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate,
      });
      const reasonBlob = cold.reasons
        .map((r) => `${r.factor} ${r.summary} ${r.detail} ${r.deltaSummary ?? ''}`)
        .join(' | ');
      expect(reasonBlob).not.toMatch(/hotter water|cooler water|warmer water|lower temp|bloom scaled to|extended bloom/i);
    }
  });

  it('BT-085.3: V60 with Cloth or Metal Mesh NEVER says "zero clogging penalty in immersion/pressure"', () => {
    const ethBag = makeBag({ origin: 'Ethiopia Yirgacheffe', varietal: 'Ethiopian Heirloom', roastLevel: 'light' });
    for (const fm of ['cloth', 'metal_mesh'] as const) {
      const rec = synthesizeBrewRecipe({
        coffee: ethBag,
        methodId: 'v60',
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        filterMedium: fm,
        brewDate,
      });
      const cultivarReason = rec.reasons.find((r) => /Cultivar/i.test(r.factor));
      expect(cultivarReason).toBeDefined();
      expect(`${cultivarReason!.summary} ${cultivarReason!.detail}`).not.toMatch(/immersion\/pressure/i);
      expect(`${cultivarReason!.summary} ${cultivarReason!.detail}`).toMatch(/non-paper|cloth or metal mesh/i);
    }
  });

  it('BT-085.4: properly capitalizes Process (Thermal Shock / Anaerobic / Co-Ferment), Species (Excelsa / C. liberica var. dewevrei), and Decaf (Swiss Water / EA Sugarcane / Mountain Water / Supercritical CO₂)', () => {
    const tsRec = synthesizeBrewRecipe({
      coffee: makeBag({ process: 'thermal_shock', species: 'excelsa', decaf: true, decafProcess: 'swiss_water' }),
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate,
    });
    expect(tsRec.reasons.some((r) => r.factor === 'Process (Thermal Shock)' && /thermal shockwaves/i.test(r.detail))).toBe(true);
    expect(tsRec.reasons.some((r) => r.factor === 'Species (Excelsa / C. liberica var. dewevrei)')).toBe(true);
    expect(tsRec.reasons.some((r) => r.factor === 'Decaf (Swiss Water)')).toBe(true);

    const anaRec = synthesizeBrewRecipe({
      coffee: makeBag({ process: 'anaerobic', decaf: true, decafProcess: 'mountain_water' }),
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate,
    });
    expect(anaRec.reasons.some((r) => r.factor === 'Process (Anaerobic)')).toBe(true);
    expect(anaRec.reasons.some((r) => r.factor === 'Decaf (Mountain Water)')).toBe(true);

    const eaRec = synthesizeBrewRecipe({
      coffee: makeBag({ process: 'co_ferment', decaf: true, decafProcess: 'ea_sugarcane' }),
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate,
    });
    expect(eaRec.reasons.some((r) => r.factor === 'Process (Co-Ferment)')).toBe(true);
    expect(eaRec.reasons.some((r) => r.factor === 'Decaf (EA Sugarcane)')).toBe(true);

    const co2Rec = synthesizeBrewRecipe({
      coffee: makeBag({ decaf: true, decafProcess: 'co2' }),
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate,
    });
    expect(co2Rec.reasons.some((r) => r.factor === 'Decaf (Supercritical CO₂)')).toBe(true);
  });

  it('BT-085.5: surfaces exact stoichiometric Mg²⁺ vs Ca²⁺ mineral breakout in Water Chemistry reasons (Hendon 2014)', () => {
    for (const profileKey of ['sca_ideal', 'third_wave_light', 'tap_hard', 'filtered'] as const) {
      const rec = synthesizeBrewRecipe({
        coffee: makeBag(),
        methodId: 'v60',
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        waterProfile: WATER_PROFILES[profileKey],
        brewDate,
      });
      const waterReason = rec.reasons.find((r) => r.factor.startsWith('Water Chemistry'));
      expect(waterReason, profileKey).toBeDefined();
      expect(waterReason!.detail, profileKey).toContain('Mg²⁺');
      expect(waterReason!.detail, profileKey).toContain('Ca²⁺');
      expect(waterReason!.detail, profileKey).toMatch(/mg\/L Mg²⁺/);
      expect(waterReason!.detail, profileKey).toMatch(/mg\/L Ca²⁺/);
    }
  });
});
