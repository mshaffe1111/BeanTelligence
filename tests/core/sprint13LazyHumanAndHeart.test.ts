/**
 * Sprint 13 (`v2.0.0` Commercial Gold Master) Core Unit & Physics Verification Suite:
 *   - `BT-135`: `parseQuickAddCoffeeLine(rawLine, todayIso?)` <= 5s 1-field express coffee parser
 *   - `BT-131`: `buildMidBrewStallRescuePlan(recipe, elapsedS, tempUnit?)` across all 25 brewers
 *   - `BT-133`: `buildUsualCafeOrders` & `drinkSupportsMilkAndShots` lossless <= 4-tap cafe helpers
 *   - `BT-138`: Heartfelt head-barista hospitality copy across `tasteAnalytics`, `preferences` & `dialIn`
 *   - `Scene3DState`: `activeBagAccentHex` & `stallRescueActive` shared contract verification
 */

import { describe, expect, it } from 'vitest';
import {
  ALL_BREW_METHOD_IDS,
  ALL_DIAL_IN_SYMPTOM_IDS,
  BREW_METHODS,
  buildMidBrewStallRescuePlan,
  buildUsualCafeOrders,
  buildWorkspaceTasteAnalytics,
  classifyBagFlavorPalette,
  createShopDrinkRecord,
  diagnoseBrew,
  drinkSupportsMilkAndShots,
  learnPreferences,
  parseQuickAddCoffeeLine,
  parseShopsCsv,
  serializeShopsCsv,
  synthesizeBrewRecipe,
  synthesizePalateInsights,
  validateCoffeeBag,
  type CoffeeBag,
  type Scene3DState,
  type ShopDrinkRecord,
  type TastingRecord,
} from '../../src/core';

describe('Sprint 13 (`v2.0.0`) — Lazy-Human Express Quick-Add, Kettle-In-Hand Stall Rescue, Usual Cafe Orders & Barista Heart', () => {
  it('BT-135: parses 1-line express coffee phrases in <1ms with smart roaster/origin/region/process/roast/note inference and zero mandatory fields', () => {
    const today = '2026-12-30';
    const now = new Date('2026-12-30T12:00:00Z');

    // 1. "Onyx Geometry Ethiopia Washed" -> isolates "Geometry" & infers Onyx, Ethiopia, Washed, high/very_high elevation class
    const onyx = parseQuickAddCoffeeLine('Onyx Geometry Ethiopia Washed', today);
    expect(onyx.roaster).toBe('Onyx Coffee Lab');
    expect(onyx.name).toBe('Geometry');
    expect(onyx.origin).toBe('Ethiopia');
    expect(onyx.process).toBe('washed');
    expect(onyx.elevationClass).toBe('very_high');
    expect(onyx.elevationM).toBeUndefined(); // never fabricates exact farm meters!
    expect(onyx.bagWeightG).toBe(340);
    expect(onyx.remainingG).toBe(340);
    expect(validateCoffeeBag(onyx, { now }).valid).toBe(true);

    // 2. "Counter Culture Hologram" -> famous blend with safe medium/washed beginner defaults & honest unknownFlags
    const hologram = parseQuickAddCoffeeLine('Counter Culture Hologram', today);
    expect(hologram.roaster).toBe('Counter Culture');
    expect(hologram.name).toBe('Hologram');
    expect(hologram.roastLevel).toBe('medium');
    expect(hologram.process).toBe('washed');
    expect(hologram.detailsGuessed).toBe(true);
    expect(hologram.unknownFlags?.roastLevel).toBe(true);
    expect(hologram.unknownFlags?.process).toBe(true);
    expect(validateCoffeeBag(hologram, { now }).valid).toBe(true);

    // 3. "Sey Worka Sakaro Gedeb Light" -> infers Ethiopia from Gedeb region + standalone 1-line "Light" roast!
    const sey = parseQuickAddCoffeeLine('Sey Worka Sakaro Gedeb Light', today);
    expect(sey.roaster).toBe('Sey Coffee');
    expect(sey.name).toBe('Worka Sakaro');
    expect(sey.origin).toBe('Ethiopia');
    expect(sey.region).toBe('Gedeb');
    expect(sey.roastLevel).toBe('light');
    expect(validateCoffeeBag(sey, { now }).valid).toBe(true);

    // 4. "DAK Milky Cake Colombia Thermal Shock Cardamom Pistachio" -> modern specialty ferment + notes + flavor palette
    const dak = parseQuickAddCoffeeLine(
      'DAK Milky Cake Colombia Thermal Shock Cardamom Pistachio',
      today,
    );
    expect(dak.roaster).toBe('DAK Coffee Roasters');
    expect(dak.name).toBe('Milky Cake');
    expect(dak.origin).toBe('Colombia');
    expect(dak.process).toBe('thermal_shock');
    expect(dak.roastLevel).toBe('medium_light'); // Nordic/light-focused roaster default when roast omitted
    expect(dak.bagNotes).toContain('Cardamom');
    expect(dak.bagNotes).toContain('Pistachio');
    expect(classifyBagFlavorPalette(dak).familyId).toBe('spiced_terracotta');

    // 5. Guard: "Onyx Ethiopia Washed" (only roaster + origin + process) NEVER leaves bag.name blank!
    const lotOnly = parseQuickAddCoffeeLine('Onyx Ethiopia Washed', today);
    expect(lotOnly.roaster).toBe('Onyx Coffee Lab');
    expect(lotOnly.name.length).toBeGreaterThanOrEqual(4);
    expect(lotOnly.origin).toBe('Ethiopia');
    expect(lotOnly.process).toBe('washed');
    expect(validateCoffeeBag(lotOnly, { now }).valid).toBe(true);

    // 6. Guard: "Dark Chocolate" note must NOT falsely force roastLevel = 'dark'!
    const decafHuila = parseQuickAddCoffeeLine(
      'Decaf Colombia Huila EA Sugarcane Dark Chocolate 12oz $22',
      today,
    );
    expect(decafHuila.decaf).toBe(true);
    expect(decafHuila.decafProcess).toBe('ea_sugarcane');
    expect(decafHuila.origin).toBe('Colombia');
    expect(decafHuila.region).toBe('Huila');
    expect(decafHuila.roastLevel).toBe('medium');
    expect(decafHuila.bagNotes).toContain('Dark Chocolate');
    expect(decafHuila.price).toBe(22);
    expect(decafHuila.bagWeightG).toBeCloseTo(340.2, 1);
    expect(validateCoffeeBag(decafHuila, { now }).valid).toBe(true);

    // 7. "El Paraiso Pink Bourbon by Manhattan" + "Morning Blend" + completely empty input ""
    const byRoaster = parseQuickAddCoffeeLine(
      'El Paraiso Pink Bourbon by Manhattan',
      today,
    );
    expect(byRoaster.roaster).toBe('Manhattan Coffee Roasters');
    expect(byRoaster.varietal).toBe('Pink Bourbon');
    expect(byRoaster.name).toContain('El Paraiso');

    const morningBlend = parseQuickAddCoffeeLine('Morning Blend', today);
    expect(morningBlend.name).toBe('Morning Blend');
    expect(morningBlend.blend).toBe(true);
    expect(validateCoffeeBag(morningBlend, { now }).valid).toBe(true);

    const blankBag = parseQuickAddCoffeeLine('   ', today);
    expect(blankBag.name).toBe('Morning Coffee');
    expect(blankBag.roastLevel).toBe('medium');
    expect(blankBag.process).toBe('washed');
    expect(validateCoffeeBag(blankBag, { now }).valid).toBe(true);

    // Every quick-added bag synthesizes a clean, valid recipe immediately on Frame 1
    const instantRecipe = synthesizeBrewRecipe({
      coffee: onyx,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate: today,
    });
    expect(instantRecipe.doseG).toBeGreaterThan(10);
    expect(instantRecipe.steps.length).toBeGreaterThanOrEqual(3);
  });

  it('BT-131: computes brewer-aware Darcy mid-brew stall rescue plans across all 25 brewers with swirl stripping, cutoff timestamps, bypass top-up, and queued choked delta', () => {
    const ethBag = parseQuickAddCoffeeLine(
      'Sey Worka Sakaro Ethiopia Washed Jasmine Peach Light',
      '2026-12-16',
    );

    for (const methodId of ALL_BREW_METHOD_IDS) {
      const rec = synthesizeBrewRecipe({
        coffee: ethBag,
        methodId,
        techniqueId: 'standard',
        grinderId: 'comandante-c40',
        brewDate: '2026-12-30',
      });

      const midElapsed = Math.round(rec.totalTimeS * 0.45);
      const planF = buildMidBrewStallRescuePlan(rec, midElapsed, 'F');
      const planC = buildMidBrewStallRescuePlan(rec, midElapsed, 'C');

      expect(planF.methodId).toBe(methodId);
      expect(planF.queuedSymptom).toBe('choked');
      expect(planF.nextBrewGrindDeltaUm).toBeGreaterThanOrEqual(15);
      expect(planF.cutoffTimeS).toBeGreaterThanOrEqual(midElapsed);
      expect(planF.headline.length).toBeGreaterThan(12);
      expect(planF.immediateAction.length).toBeGreaterThan(25);
      expect(planF.immediateActions.length).toBeGreaterThanOrEqual(3);
      expect(planF.bypassTempLabel).toMatch(/°F$/);
      expect(planC.bypassTempLabel).toMatch(/°C$/);
      expect(JSON.stringify(planF)).not.toContain('—');

      // Rescued steps preserve exact integer pour sums while stripping swirls from unfinished steps
      const origSum = rec.steps.reduce((a, s) => a + s.pourWaterG, 0);
      const rescuedSum = planF.rescuedSteps.reduce(
        (a, s) => a + s.pourWaterG,
        0,
      );
      expect(rescuedSum).toBe(origSum);

      for (const step of planF.rescuedSteps) {
        if (step.endTimeS > midElapsed && step.agitationCue) {
          expect(step.agitationCue.toLowerCase()).toContain('zero swirl');
        }
      }
    }

    // Specific brewer hydrodynamic rescue cues:
    const chemexRec = synthesizeBrewRecipe({
      coffee: ethBag,
      methodId: 'chemex',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    const chemexRescue = buildMidBrewStallRescuePlan(chemexRec, 95, 'F');
    expect(chemexRescue.immediateAction).toMatch(/3-ply.*spout/i);
    expect(chemexRescue.hotBypassTopUpG).toBeGreaterThanOrEqual(12);
    expect(chemexRescue.cutoffTimeS).toBe(chemexRec.totalTimeS + 30);

    const kalitaRec = synthesizeBrewRecipe({
      coffee: ethBag,
      methodId: 'kalita',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    const kalitaRescue = buildMidBrewStallRescuePlan(kalitaRec, 75, 'F');
    expect(kalitaRescue.immediateAction).toMatch(/shallow.*1\.5 cm/i);
    expect(kalitaRescue.cutoffTimeS).toBe(kalitaRec.totalTimeS + 25);

    const pulsarRec = synthesizeBrewRecipe({
      coffee: ethBag,
      methodId: 'nextlevel_pulsar',
      techniqueId: 'gagne_zero_bypass',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    const pulsarRescue = buildMidBrewStallRescuePlan(pulsarRec, 90, 'F');
    expect(pulsarRescue.immediateAction).toMatch(/valve 100%/i);

    const flairRec = synthesizeBrewRecipe({
      coffee: ethBag,
      methodId: 'flair_58',
      techniqueId: 'standard',
      grinderId: '1zpresso-jx-pro',
      brewDate: '2026-12-30',
    });
    const flairRescue = buildMidBrewStallRescuePlan(flairRec, 18, 'C');
    expect(flairRescue.immediateAction).toMatch(/walnut lever.*4-5 bar/i);
    expect(flairRescue.hotBypassTopUpG).toBe(0);

    // Hostile overtime / NaN elapsed timestamps never put cutoffTimeS in the past
    const overtimeRescue = buildMidBrewStallRescuePlan(kalitaRec, 420, 'F');
    expect(overtimeRescue.cutoffTimeS).toBeGreaterThan(420);
    const nanRescue = buildMidBrewStallRescuePlan(
      kalitaRec,
      Number.NaN,
      'F',
    );
    expect(Number.isFinite(nanRescue.cutoffTimeS)).toBe(true);
  });

  it('BT-133: ranks deduplicated top-4 usual cafe orders with lossless 26-col + rawExtra replay and exposes Frame-1 milk visibility on all milk drinks', () => {
    const mustShowMilk = [
      'Latte',
      'Cortado',
      'Cappuccino',
      'Flat White',
      'Macchiato',
      'Mocha',
      'Cold Brew',
      'Nitro Cold Brew',
      'Iced Coffee',
      'Matcha Latte',
      'Chai Latte',
      'Dirty Chai',
      'Gibraltar',
      'Breve',
      'Café au Lait',
    ];
    for (const d of mustShowMilk) {
      expect(drinkSupportsMilkAndShots(d).showMilk, d).toBe(true);
    }
    expect(drinkSupportsMilkAndShots('Espresso')).toEqual({
      showMilk: false,
      showShots: true,
    });
    expect(drinkSupportsMilkAndShots('Pour-Over / Filter')).toEqual({
      showMilk: false,
      showShots: false,
    });
    expect(drinkSupportsMilkAndShots('Green Tea')).toEqual({
      showMilk: false,
      showShots: false,
    });

    const homeRow: ShopDrinkRecord = {
      row: 'home',
      date: '',
      shop: '',
      city: 'Seattle',
      region: 'WA',
      country: 'USA',
      drink: '',
      menuName: '',
      hotOrIced: '',
      size: '',
      amount: '',
      unit: '',
      currency: '$',
      overall: '',
      beans: '',
      orderAgain: '',
      worthThePrice: '',
      favorite: '',
      notes: '',
      milk: '',
      extraShots: '',
      flavor: '',
      howOrdered: '',
      strength: '',
      sweetness: '',
      rawExtra: {},
    };

    const cortado1 = createShopDrinkRecord({
      id: 'd-1',
      date: '2026-12-10',
      shop: 'Sunlit Espresso Bar',
      city: 'Seattle',
      region: 'WA',
      country: 'USA',
      drink: 'Cortado',
      hotOrIced: 'Iced',
      size: '4.5 oz',
      milk: 'Oat',
      extraShots: 1,
      flavor: 'Cardamom',
      price: 5.5,
      favorite: true,
      orderAgain: 'Yes',
      sweetnessLevel: 'Half sweet',
      rating: 5,
    });
    const cortado2 = createShopDrinkRecord({
      ...cortado1,
      id: 'd-2',
      date: '2026-12-18',
      price: 5.75,
    });
    const cortado3 = createShopDrinkRecord({
      ...cortado1,
      id: 'd-3',
      date: '2026-12-28',
      price: 5.75,
    });
    const matcha1 = createShopDrinkRecord({
      id: 'd-4',
      date: '2026-12-22',
      shop: 'Kissa Corner',
      city: 'Seattle',
      drink: 'Matcha Latte',
      hotOrIced: 'Hot',
      milk: 'Oat',
      size: '12 oz',
      price: 6.25,
      orderAgain: 'Yes',
    });
    const latte1 = createShopDrinkRecord({
      id: 'd-5',
      date: '2026-12-20',
      shop: 'Roastery Cafe',
      drink: 'Latte',
      hotOrIced: 'Hot',
      milk: 'Whole',
      size: '12 oz',
      price: 5.25,
    });
    const coldBrew1 = createShopDrinkRecord({
      id: 'd-6',
      date: '2026-12-19',
      shop: 'Harbor Pour',
      drink: 'Cold Brew',
      hotOrIced: 'Iced',
      milk: 'Almond',
      size: '16 oz',
      price: 5.0,
    });
    const drip1 = createShopDrinkRecord({
      id: 'd-7',
      date: '2026-12-01',
      shop: 'Early Bird',
      drink: 'Drip / Batch Brew',
      hotOrIced: 'Hot',
      milk: 'Black / None',
      size: '12 oz',
      price: 3.5,
    });

    const usuals = buildUsualCafeOrders([
      homeRow,
      cortado1,
      cortado2,
      cortado3,
      matcha1,
      latte1,
      coldBrew1,
      drip1,
    ]);
    expect(usuals).toHaveLength(4); // default top-4 cap, homeRow excluded
    expect(usuals[0]!.count).toBe(3);
    expect(usuals[0]!.favorite).toBe(true);
    expect(usuals[0]!.label).toBe('Iced Oat Cortado');
    expect(usuals[0]!.price).toBe(5.75);
    expect(usuals[0]!.sublabel).toContain('Sunlit Espresso Bar');
    expect(usuals[0]!.sublabel).toContain('3x');

    // 1-tap replay preserves all 26 columns + rawExtra modifiers losslessly across CSV round-trip
    const replayed = createShopDrinkRecord({
      ...usuals[0]!.template,
      shop: usuals[0]!.shop,
      drink: usuals[0]!.drink,
      date: '2026-12-31',
      favorite: usuals[0]!.favorite,
    });
    const csv = serializeShopsCsv([homeRow, replayed]);
    const parsed = parseShopsCsv(csv);
    expect(parsed.shopDrinks).toHaveLength(2);
    const savedDrink = parsed.shopDrinks[1]!;
    expect(savedDrink.milk).toBe('Oat');
    expect(savedDrink.extraShots).toBe('1');
    expect(savedDrink.flavor).toBe('Cardamom');
    expect(savedDrink.rawExtra['sweetness_level']).toBe('Half sweet');
    expect(savedDrink.rawExtra['rating']).toBe('5');
  });

  it('BT-138 & Scene3DState: speaks with warm head-barista hospitality (zero cold SQL telemetry, zero em-dashes) and wires Sprint 13 Scene3DState fields', () => {
    const bag: CoffeeBag = parseQuickAddCoffeeLine(
      'April Finca Hartmann Panama Gesha Washed Jasmine Bergamot Light',
      '2026-12-30',
    );
    const tasting: TastingRecord = {
      id: 's13-t1',
      coffeeId: bag.coffeeId,
      schemaVersion: '6.0',
      savedAt: '2026-12-30T08:00:00Z',
      cuppingDate: '2026-12-30',
      mode: 'single_cup',
      scoreKind: 'quick',
      coffee: {
        roaster: bag.roaster,
        coffeeName: bag.name,
        origin: bag.origin,
        process: bag.process,
        processRaw: 'Washed',
        roastLevel: bag.roastLevel,
        roastLevelRaw: 'Light',
        elevationClass: bag.elevationClass,
        elevationClassRaw: 'High',
        roastDate: '2026-12-14',
        daysSinceRoast: 16,
        decaf: false,
      },
      brew: {
        methodId: 'v60',
        methodRaw: 'Hario V60',
        techniqueId: 'standard',
        attempt: 1,
        doseG: 15,
        waterG: 250,
        ratio: 16.67,
        tempF: 204,
        grindTargetUm: 620,
      },
      quick: {
        ratingStars: 4.8,
        makeAgain: 'yes',
        flavorsLiked: ['Jasmine', 'Bergamot'],
        flavorsNotLiked: [],
        symptom: 'great',
      },
      cva: {
        flavorWords: {
          fragranceAroma: [],
          flavor: [],
          aftertaste: [],
          acidity: [],
          body: [],
        },
        sectionNotes: {},
        aromaVials: [],
        aromaKit: [],
      },
      dialIn: { symptom: 'great', locked: true },
      rawExtra: {},
    };

    const pref = learnPreferences([tasting, { ...tasting, id: 's13-t2' }], bag, 'v60');
    expect(pref.summary).not.toMatch(/Learned from \d+ brews: favors/i);
    expect(pref.summary).toMatch(/Tuned to your palate/i);
    expect(pref.summary).not.toContain('—');

    const analytics = buildWorkspaceTasteAnalytics({
      coffees: [bag],
      tastings: [tasting, { ...tasting, id: 's13-t2' }],
      activeCoffeeId: bag.id,
    });
    const insights = synthesizePalateInsights(analytics);
    expect(insights.length).toBeGreaterThanOrEqual(3);
    for (const item of insights) {
      expect(item.headline).not.toMatch(/^Ideal extraction hit rate:/i);
      expect(`${item.headline} ${item.detail}`).not.toContain('—');
    }

    const sourAdvice = diagnoseBrew('sour', undefined, { methodId: 'v60' });
    expect(sourAdvice.plainSummary).toMatch(/Every new bag takes a cup to meet/i);
    for (const sym of ALL_DIAL_IN_SYMPTOM_IDS) {
      for (const mid of ['v60', 'kalita', 'chemex', 'clever', 'moka', 'press', 'espresso', 'cold', 'flair_58'] as const) {
        const adv = diagnoseBrew(sym, undefined, { methodId: mid });
        expect(`${adv.plainSummary} ${adv.likelyCause}`).not.toContain('—');
      }
    }

    const palette = classifyBagFlavorPalette(bag);
    const sceneState: Scene3DState = {
      methodId: 'v60',
      techniqueId: 'standard',
      phase: 'pour',
      progress01: 0.45,
      waterLevel01: 0.5,
      slurryBloom01: 0.3,
      pourFlowRate01: 0.6,
      tempC: 95,
      roastLevel: 'light',
      extractionEyPct: 20.1,
      tdsPct: 1.36,
      targetEyPct: 20.3,
      targetTdsPct: 1.38,
      beanjaminMood: 'fix',
      beanjaminLine: 'Pour gently dead-center and skip remaining swirls.',
      reducedMotion: false,
      isPaused: false,
      stepTriggerNonce: 2,
      activeBagAccentHex: palette.spineAccentHex,
      stallRescueActive: true,
    };
    expect(sceneState.activeBagAccentHex).toBe(palette.spineAccentHex);
    expect(sceneState.stallRescueActive).toBe(true);
    expect(BREW_METHODS.v60.maxDoseG).toBeGreaterThan(20);
  });
});
