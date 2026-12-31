/**
 * Sprint 14 (`v2.1.0`) Core Science, Hardware & Data Compatibility Suite:
 *   - 26th First-Class Brewer: `Philips 5500 LatteGo` (`philips5500`)
 *   - 30th Calibrated Grinder: `Philips 5500 12-Step Flat Ceramic` (`philips-5500-ceramic`, `250..580 µm`)
 *   - Full 20-Drink Philips 5500 Engine, Active-Bag Adaptation, Milk-Bean Chemistry Pairing,
 *     SAS (`3-5` shot) & AquaClean (`625`-cup) Telemetry (`applyPhilips5500BrewCompletion`)
 *   - `BT-158` Legacy `Morning Tide` History Parser (`20.3g` true multi-puck dose, `201°F`, `21.9%` EY, NEVER `36.0%`!)
 *   - Philips-Specific `Taste + Fix` Dial-In (`computeDialInAdvice` across all 16 symptoms)
 *   - Kettle Boil Mode (`KettleHeatingMode = 'electric_pid' | 'pid' | 'stovetop'`) + `Piccolo` & `Einspänner`
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_BREW_METHOD_IDS,
  ALL_DIAL_IN_SYMPTOM_IDS,
  ALL_KALITA_VARIANT_IDS,
  ALL_PHILIPS_5500_DRINK_IDS,
  applyPhilips5500BrewCompletion,
  BREW_METHODS,
  buildBeanToRecipeProof,
  buildBrewRecipeFromPhilips5500,
  buildBrewRecipeFromXBloomCard,
  buildDialInTrail,
  buildWorkspaceTasteAnalytics,
  computeBrewRecipe,
  computeDialInAdvice,
  computeKettleFill,
  computeKettleFillPrediction,
  computePhilips5500MilkPairingNote,
  DEFAULT_KALITA_VARIANT_ID,
  DEFAULT_PHILIPS_5500_STATE,
  drinkSupportsMilkAndShots,
  findGrinderByNameOrId,
  formatPhilips5500TechniqueDetail,
  getKalitaVariantSpec,
  getPhilips5500DrinkSpec,
  GRINDER_PROFILES,
  grinderSettingToMicrons,
  importSaveData,
  isKalitaVariantId,
  KALITA_VARIANT_BY_ID,
  KALITA_VARIANTS,
  micronsToGrinderSetting,
  normalizeKalitaVariantId,
  normalizeMethodId,
  normalizePhilips5500DrinkId,
  normalizePhilips5500MachineState,
  parseLegacyPhilipsTechniqueDetail,
  PHILIPS_5500_AQUACLEAN_MAX_CUPS,
  PHILIPS_5500_AROMA_DOSE_G,
  PHILIPS_5500_DRINK_BY_ID,
  PHILIPS_5500_DRINKS,
  PHILIPS_5500_EXTRASHOT_DOSE_G,
  PHILIPS_5500_EXTRASHOT_ML,
  PHILIPS_5500_HARDWARE_SAFETY_CUE,
  PHILIPS_5500_SCOOP_DOSE_G,
  PHILIPS_5500_STORAGE_KEY,
  PHILIPS_5500_TEMP_F,
  predictOmniOpticalD50Um,
  recommendBestBrewersForBag,
  recommendPhilips5500SettingsForBag,
  resolvePhilips5500Volumes,
  setPhilips5500HopperStep,
  SHOP_DRINK_GROUPS,
  synthesizeBrewRecipe,
  synthesizeXBloomCardFromRecipe,
  type CoffeeBag,
  type Scene3DState,
  type TastingRecord,
} from '../../src/core';

const LIGHT_KENYA_BAG: CoffeeBag = {
  id: 's14-kenya',
  coffeeId: 's14-kenya',
  roaster: 'Onyx Coffee Lab',
  name: 'Kenya Kirinyaga SL28',
  origin: 'Kenya',
  region: 'Kirinyaga',
  varietal: 'SL28',
  species: 'arabica',
  blend: false,
  roastLevel: 'light',
  process: 'washed',
  decaf: false,
  elevationClass: 'very_high',
  elevationM: 2050,
  roastDate: '2026-12-18',
  bagNotes: ['Blackcurrant', 'Grapefruit', 'Hibiscus'],
};

const DARK_NATURAL_BAG: CoffeeBag = {
  id: 's14-dark',
  coffeeId: 's14-dark',
  roaster: 'Heritage Espresso',
  name: 'Velvet Crema Reserve',
  origin: 'Brazil',
  region: 'Cerrado',
  species: 'arabica',
  blend: false,
  roastLevel: 'dark',
  process: 'natural',
  decaf: false,
  elevationClass: 'low',
  elevationM: 980,
  roastDate: '2026-12-20',
  bagNotes: ['Dark Chocolate', 'Hazelnut', 'Molasses'],
};

describe('Sprint 14 — 26th Brewer Philips 5500 LatteGo, 30th Ceramic Grinder, 20-Drink Engine & Milk Pairing', () => {
  it('registers philips5500 (26th brewer), philips-5500-ceramic (30th grinder), and all 20 official Philips 5500 drinks', () => {
    expect(ALL_BREW_METHOD_IDS).toHaveLength(26);
    expect(ALL_BREW_METHOD_IDS).toContain('philips5500');
    expect(BREW_METHODS.philips5500.name).toBe('Philips 5500 LatteGo');
    expect(BREW_METHODS.philips5500.usesGooseneckKettle).toBe(false);
    expect(BREW_METHODS.philips5500.vesselGeometryKey).toBe('philips5500');
    expect(normalizeMethodId('Philips 5500 LatteGo')).toBe('philips5500');
    expect(normalizeMethodId('LatteGo 5500')).toBe('philips5500');

    expect(GRINDER_PROFILES).toHaveLength(30);
    const ceramic = findGrinderByNameOrId('philips-5500-ceramic')!;
    expect(ceramic).toBeDefined();
    expect(ceramic.burrType).toBe('built_in');
    expect(ceramic.minSetting).toBe(1);
    expect(ceramic.maxSetting).toBe(12);
    expect(grinderSettingToMicrons(ceramic.id, 1)).toBe(250);
    expect(grinderSettingToMicrons(ceramic.id, 12)).toBe(580);
    expect(micronsToGrinderSetting(ceramic.id, 370).label).toBe('Hopper Step 5');

    expect(ALL_PHILIPS_5500_DRINK_IDS).toHaveLength(20);
    expect(PHILIPS_5500_DRINKS).toHaveLength(20);
    expect(Object.keys(PHILIPS_5500_DRINK_BY_ID)).toHaveLength(20);
    expect(PHILIPS_5500_STORAGE_KEY).toBe('beantelligence-philips5500-v1');
    expect(PHILIPS_5500_AROMA_DOSE_G[5]).toBe(11.5);
    expect(PHILIPS_5500_EXTRASHOT_DOSE_G).toBe(8.8);
    expect(PHILIPS_5500_EXTRASHOT_ML).toBe(30);
    expect(PHILIPS_5500_SCOOP_DOSE_G).toBe(8.5);
    expect(PHILIPS_5500_AQUACLEAN_MAX_CUPS).toBe(625);
    expect(PHILIPS_5500_TEMP_F).toEqual({ low: 190, medium: 196, high: 201 });
    expect(PHILIPS_5500_HARDWARE_SAFETY_CUE).toMatch(/ONLY while grinding/i);

    for (const id of ALL_PHILIPS_5500_DRINK_IDS) {
      const spec = getPhilips5500DrinkSpec(id);
      expect(spec.id).toBe(id);
      expect(normalizePhilips5500DrinkId(spec.name)).toBe(id);
      const rec = buildBrewRecipeFromPhilips5500(
        { ...DEFAULT_PHILIPS_5500_STATE, drink: id, extraShot: true },
        LIGHT_KENYA_BAG,
      );
      expect(rec.methodId).toBe('philips5500');
      expect(rec.doseG).toBeGreaterThanOrEqual(7);
      expect(rec.yieldOutG).toBeGreaterThanOrEqual(25);
      expect(rec.steps.length).toBeGreaterThanOrEqual(4);
      expect(rec.techniqueDetail.length).toBeGreaterThan(15);
      expect(JSON.stringify(rec)).not.toContain('—');
    }
  });

  it('adapts Hopper Step, Aroma Strength, Temp, SAS telemetry, AquaClean tracking, and Milk-Bean chemistry pairing dynamically', () => {
    const lightEspresso = recommendPhilips5500SettingsForBag(LIGHT_KENYA_BAG, {
      ...DEFAULT_PHILIPS_5500_STATE,
      drink: 'espresso',
      hopperStep: 5,
    });
    const darkEspresso = recommendPhilips5500SettingsForBag(DARK_NATURAL_BAG, {
      ...DEFAULT_PHILIPS_5500_STATE,
      drink: 'espresso',
      hopperStep: 5,
    });

    expect(lightEspresso.hopperStep).toBeLessThan(darkEspresso.hopperStep);
    expect(lightEspresso.aromaStrength).toBeGreaterThan(
      darkEspresso.aromaStrength,
    );
    expect(lightEspresso.temp).toBe('high');
    expect(darkEspresso.temp).toBe('low');
    // Hopper changed from 5 -> 2/3, so SAS self-calibration counter resets to 3 shots!
    expect(lightEspresso.sasShotsRemaining).toBe(3);
    expect(lightEspresso.milkPairingNote).toBeUndefined();

    // Milk-bean chemistry pairing warning when high-acid light Kenya SL28 meets hot almond/skim milk
    const riskyMilkState = normalizePhilips5500MachineState({
      ...DEFAULT_PHILIPS_5500_STATE,
      drink: 'cappuccino',
      milkType: 'almond',
      temp: 'high',
    });
    const milkNote = computePhilips5500MilkPairingNote(
      riskyMilkState,
      LIGHT_KENYA_BAG,
    );
    expect(milkNote).toBeDefined();
    expect(milkNote).toMatch(/feather|Oat or Whole milk|Cortado \/ Flat White/i);

    const cappuccinoRec = buildBrewRecipeFromPhilips5500(
      riskyMilkState,
      LIGHT_KENYA_BAG,
    );
    expect(cappuccinoRec.milkPairingNote).toBe(milkNote);
    // Cappuccino is milk-first on Philips 5500 LatteGo
    expect(cappuccinoRec.steps[1]!.label).toMatch(/LatteGo Cyclonic Milk/i);

    // SAS countdown & AquaClean cup counter telemetry
    const stepped = setPhilips5500HopperStep(DEFAULT_PHILIPS_5500_STATE, 3);
    expect(stepped.hopperStep).toBe(3);
    expect(stepped.sasShotsRemaining).toBe(3);

    const after1 = applyPhilips5500BrewCompletion(stepped);
    expect(after1.sasShotsRemaining).toBe(2);
    expect(after1.aquaCleanCupsUsed).toBe(stepped.aquaCleanCupsUsed + 1);

    const twinState = normalizePhilips5500MachineState({
      ...after1,
      drink: 'espresso',
      twoX: true,
    });
    const afterTwin = applyPhilips5500BrewCompletion(twinState);
    expect(afterTwin.sasShotsRemaining).toBe(1);
    expect(afterTwin.aquaCleanCupsUsed).toBe(after1.aquaCleanCupsUsed + 2);
    expect(resolvePhilips5500Volumes(twinState).totalDoseG).toBeCloseTo(
      PHILIPS_5500_AROMA_DOSE_G[twinState.aromaStrength] * 2,
      1,
    );
  });

  it('BT-158: parses legacy Morning Tide Philips 5500 Americano + ExtraShot to 20.3g coffee, 201°F, and ~21.9% EY (NEVER 36.0%)', () => {
    const legacyDetail =
      'Americano, strength 5, temperature 3, coffee 30 to 40 mL, ExtraShot, water 100 to 140 mL';
    const parsed = parseLegacyPhilipsTechniqueDetail(legacyDetail, 270, 2.4);

    expect(parsed.matched).toBe(true);
    expect(parsed.drinkId).toBe('americano');
    expect(parsed.aromaStrength).toBe(5);
    expect(parsed.extraShot).toBe(true);
    expect(parsed.puckDoseG).toBe(11.5);
    expect(parsed.extraShotDoseG).toBe(8.8);
    expect(parsed.doseG).toBe(20.3);
    expect(parsed.tempLevel).toBe('high');
    expect(parsed.tempF).toBe(201);
    expect(parsed.tempLabel).toBe('201°F (High)');
    expect(parsed.grindLabel).toBe('Hopper Step 6');
    expect(parsed.coffeeMl).toBe(35);
    expect(parsed.extraShotMl).toBe(30);
    expect(parsed.waterBypassMl).toBe(120);
    expect(parsed.machineLiquidG).toBe(185);
    expect(parsed.effectiveBeverageOutG).toBe(270);
    expect(parsed.estimatedEyPct).toBeGreaterThanOrEqual(21.0);
    expect(parsed.estimatedEyPct).toBeLessThanOrEqual(23.2);
    expect(parsed.compactTrySummary).toBe(
      'Hopper Step 6 · Americano (5 Beans + Extra Shot · ~20.3g → 270g) · 201°F (High) · 2.40% TDS',
    );

    // Round-trip formatPhilips5500TechniqueDetail -> parseLegacyPhilipsTechniqueDetail
    const formatted = formatPhilips5500TechniqueDetail({
      ...DEFAULT_PHILIPS_5500_STATE,
      drink: 'americano',
      aromaStrength: 5,
      temp: 'high',
      hopperStep: 4,
      extraShot: true,
    });
    const reparsed = parseLegacyPhilipsTechniqueDetail(formatted);
    expect(reparsed.doseG).toBe(20.3);
    expect(reparsed.hopperStep).toBe(4);
    expect(reparsed.hopperStepExplicit).toBe(true);

    // Verify #/lab WorkspaceTasteAnalytics & buildDialInTrail with blank doseG/ratio/tempF
    const morningTideBag: CoffeeBag = {
      id: 'tonys-morning-tide',
      coffeeId: 'cid-morning-tide',
      roaster: "Tony's Coffee",
      name: 'Morning Tide',
      origin: 'Colombia',
      species: 'arabica',
      blend: true,
      roastLevel: 'medium',
      process: 'washed',
      decaf: false,
      elevationClass: 'high',
      bagNotes: ['Caramel', 'Milk Chocolate', 'Citrus'],
    };
    const morningTideTasting: TastingRecord = {
      id: 't-morning-tide-1',
      coffeeId: 'cid-morning-tide',
      schemaVersion: '6.0',
      savedAt: '2026-12-10T08:15:00Z',
      cuppingDate: '2026-12-10',
      mode: 'quick',
      scoreKind: 'quick',
      coffee: {
        roaster: "Tony's Coffee",
        coffeeName: 'Morning Tide',
        origin: 'Colombia',
        process: 'washed',
        processRaw: 'Washed',
        roastLevel: 'medium',
        roastLevelRaw: 'Medium',
        elevationClass: 'high',
        elevationClassRaw: 'High',
        decaf: false,
      },
      brew: {
        methodId: 'philips5500',
        methodRaw: 'Philips 5500 LatteGo',
        techniqueId: 'standard',
        techniqueDetail: legacyDetail,
        attempt: 1,
        outG: 270,
        tdsPct: 2.4,
      },
      quick: {
        ratingStars: 4.5,
        makeAgain: 'yes',
        flavorsLiked: ['Caramel', 'Milk Chocolate'],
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

    const trail = buildDialInTrail([morningTideTasting], morningTideBag);
    expect(trail).toHaveLength(1);
    expect(trail[0]!.doseG).toBe(20.3);
    expect(trail[0]!.tempF).toBe(201);
    expect(trail[0]!.grindSetting).toBe('Hopper Step 6');
    expect(trail[0]!.ratio).toBe(13.3);

    const analytics = buildWorkspaceTasteAnalytics(
      {
        coffees: [morningTideBag],
        tastings: [morningTideTasting],
      },
      { methodId: 'philips5500' },
    );
    expect(analytics.filteredTastingCount).toBe(1);
    expect(
      analytics.progression.brewerLeaderboard.map((b) => b.key),
    ).toContain('philips5500');
    const pt = analytics.balanceAndControl.controlPoints[0]!;
    expect(pt.methodId).toBe('philips5500');
    expect(pt.tdsPct).toBe(2.4);
    expect(pt.eyPct).toBeGreaterThanOrEqual(21.0);
    expect(pt.eyPct).toBeLessThanOrEqual(23.2);
    expect(pt.zoneClass).toBe('concentrate_ideal');
  });

  it('prescribes authentic Philips 5500 LatteGo dial-in actions across all 16 symptoms with ZERO hand-grinder or gooseneck instructions', () => {
    for (const symptom of ALL_DIAL_IN_SYMPTOM_IDS) {
      const advice = computeDialInAdvice(symptom, undefined, {
        methodId: 'philips5500',
      });
      expect(advice.symptom).toBe(symptom);
      const serialized = JSON.stringify(advice);
      expect(serialized).not.toContain('—');
      expect(serialized).not.toMatch(
        /\b(?:gooseneck|wdt|portafilter|walnut lever|rinse your paper filter|paper cone)\b/i,
      );
      expect(serialized).not.toMatch(/\b\d+\s*clicks?\b/i);
    }

    const sour = computeDialInAdvice('sour', undefined, {
      methodId: 'philips5500',
    });
    expect(sour.plainSummary).toMatch(/ONLY WHILE GRINDING/i);
    expect(sour.plainSummary).toMatch(/SAS/i);
    expect(sour.nextBrewDeltas.grindDeltaUm).toBe(-30);

    const thin = computeDialInAdvice('thin', undefined, {
      methodId: 'philips5500',
    });
    expect(thin.plainSummary).toMatch(/Aroma Strength|ExtraShot/i);

    const papery = computeDialInAdvice('papery', undefined, {
      methodId: 'philips5500',
    });
    expect(papery.plainSummary).toMatch(/no paper filter|hopper/i);
  });

  it('models PID vs. Stovetop kettle boil-off physics (+14-18g rolling-boil buffer) and adds Piccolo & Einspanner to cafe drinks', () => {
    const baseParams = {
      methodId: 'v60' as const,
      hotWaterG: 300,
      tempF: 205,
      altitudeBoilCapF: 212,
      totalTimeS: 190,
      filterMedium: 'paper_cone' as const,
    };

    const pidDefault = computeKettleFillPrediction(baseParams)!;
    const pidExplicit = computeKettleFill({
      ...baseParams,
      heatingMode: 'pid',
    })!;
    const electricPid = computeKettleFill({
      ...baseParams,
      heatingMode: 'electric_pid',
    })!;
    const stovetop = computeKettleFill({
      ...baseParams,
      heatingMode: 'stovetop',
    })!;

    expect(pidDefault.evapLossG).toBe(electricPid.evapLossG);
    expect(pidExplicit.evapLossG).toBe(electricPid.evapLossG);
    expect(stovetop.evapLossG - electricPid.evapLossG).toBeGreaterThanOrEqual(14);
    expect(stovetop.evapLossG - electricPid.evapLossG).toBeLessThanOrEqual(18);
    expect(stovetop.recommendedFillG).toBe(
      electricPid.recommendedFillG + (stovetop.evapLossG - electricPid.evapLossG),
    );
    expect(stovetop.summary).toMatch(/stovetop rolling-boil/i);

    const viaRecipe = synthesizeBrewRecipe({
      coffee: LIGHT_KENYA_BAG,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      kettleHeatingMode: 'stovetop',
      brewDate: '2026-12-30',
    });
    expect(viaRecipe.kettleFill?.heatingMode).toBe('stovetop');

    // Cafe Ledger specialty additions: Piccolo & Einspanner / Cream Top
    const espressoMilkDrinks =
      SHOP_DRINK_GROUPS.find((g) => g.id === 'espresso_milk')?.drinks ?? [];
    expect(espressoMilkDrinks).toContain('Piccolo');
    expect(espressoMilkDrinks).toContain('Einspänner / Cream Top');
    expect(drinkSupportsMilkAndShots('Piccolo')).toEqual({
      showMilk: true,
      showShots: true,
    });
    expect(drinkSupportsMilkAndShots('Einspänner / Cream Top')).toEqual({
      showMilk: true,
      showShots: true,
    });
  });

  it('BT-164 & BT-165: adapts grind um, clicks, temp F, brew time, pour steps, warnings, and scienceWhy across all 9 physical Kalita variants with zero placebo', () => {
    expect(ALL_KALITA_VARIANT_IDS).toHaveLength(9);
    expect(KALITA_VARIANTS).toHaveLength(9);
    expect(Object.keys(KALITA_VARIANT_BY_ID)).toHaveLength(9);
    expect(DEFAULT_KALITA_VARIANT_ID).toBe('wave_185_steel');
    expect(isKalitaVariantId('tsubame_185_copper')).toBe(true);
    expect(isKalitaVariantId('fake_kalita')).toBe(false);
    expect(normalizeKalitaVariantId('Kalita 102 Wedge')).toBe(
      'kalita_102_trapezoid',
    );
    expect(normalizeKalitaVariantId('Hasami 155 Porcelain')).toBe(
      'wave_155_ceramic',
    );
    expect(normalizeKalitaVariantId(undefined)).toBe('wave_185_steel');

    // BT-164 Scene3DState choreography optional fields typecheck cleanly
    const sceneProbe: Scene3DState = {
      methodId: 'kalita',
      techniqueId: 'standard',
      phase: 'pour',
      progress01: 0.45,
      waterLevel01: 0.6,
      slurryBloom01: 0.2,
      pourFlowRate01: 0.8,
      tempC: 94,
      roastLevel: 'light',
      extractionEyPct: 19.8,
      tdsPct: 1.38,
      targetEyPct: 20.4,
      targetTdsPct: 1.4,
      beanjaminMood: 'pour',
      beanjaminLine: 'Steady shallow center circles!',
      reducedMotion: false,
      stepProgress01: 0.5,
      valveOpen: false,
      stepActionKind: 'center_pour',
      kalitaVariant: 'tsubame_185_copper',
    };
    expect(sceneProbe.kalitaVariant).toBe('tsubame_185_copper');
    expect(sceneProbe.stepActionKind).toBe('center_pour');

    const recipesByVariant = Object.fromEntries(
      ALL_KALITA_VARIANT_IDS.map((vid) => [
        vid,
        computeBrewRecipe({
          coffee: LIGHT_KENYA_BAG,
          methodId: 'kalita',
          techniqueId: 'standard',
          grinderId: 'comandante-c40',
          kalitaVariant: vid,
          targetWaterG: 288,
          brewDate: '2026-12-30',
        }),
      ]),
    );

    // Every single variant has honest metadata, em-dash-free copy, and distinct physical behavior
    for (const vid of ALL_KALITA_VARIANT_IDS) {
      const spec = getKalitaVariantSpec(vid);
      const rec = recipesByVariant[vid]!;
      expect(rec.kalitaVariant).toBe(vid);
      expect(rec.scienceWhy).toBeDefined();
      expect(rec.scienceWhy!.length).toBeGreaterThan(40);
      expect(JSON.stringify(spec)).not.toContain('—');
      expect(JSON.stringify(rec)).not.toContain('—');
    }

    const stamped185 = recipesByVariant.wave_185_steel!;
    const tsubame185Steel = recipesByVariant.tsubame_185_steel!;
    const tsubame185Copper = recipesByVariant.tsubame_185_copper!;
    const tsubame155Copper = recipesByVariant.tsubame_155_copper!;
    const ceramic185 = recipesByVariant.wave_185_ceramic!;
    const glass185 = recipesByVariant.wave_185_glass!;
    const trap102 = recipesByVariant.kalita_102_trapezoid!;

    // Stamped steel anti-sag coarsens (+35 um) whereas Tsubame embossed raised floor unlocks finer grinds (-30..-35 um)
    expect(stamped185.grindUm - tsubame185Steel.grindUm).toBeGreaterThanOrEqual(
      55,
    );
    expect(stamped185.grinderSetting).toBeGreaterThan(
      tsubame185Steel.grinderSetting,
    );
    const solo155CopperAtNative = computeBrewRecipe({
      coffee: LIGHT_KENYA_BAG,
      methodId: 'kalita',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      kalitaVariant: 'tsubame_155_copper',
      brewDate: '2026-12-30',
    });
    expect(solo155CopperAtNative.waterG).toBe(240);
    expect(solo155CopperAtNative.grindUm).toBeLessThan(
      tsubame185Steel.grindUm,
    );
    expect(tsubame155Copper.grindUm).toBeLessThan(stamped185.grindUm);
    expect(stamped185.totalTimeS).toBeGreaterThan(tsubame185Steel.totalTimeS);

    // Thermal mass differentials on un-capped Medium roast (202F base): Hasami porcelain (+2F) > Glass (+1F) > Tsubame steel (0F) > Tsubame copper (-1F)
    const mediumBag: CoffeeBag = {
      ...LIGHT_KENYA_BAG,
      id: 's14-med-kalita',
      roastLevel: 'medium',
      elevationClass: 'mid',
      elevationM: 1400,
    };
    const medRecipes = Object.fromEntries(
      ALL_KALITA_VARIANT_IDS.map((vid) => [
        vid,
        computeBrewRecipe({
          coffee: mediumBag,
          methodId: 'kalita',
          techniqueId: 'standard',
          grinderId: 'comandante-c40',
          kalitaVariant: vid,
          targetWaterG: 288,
          brewDate: '2026-12-30',
        }),
      ]),
    );
    expect(medRecipes.wave_185_ceramic!.tempF).toBeGreaterThan(
      medRecipes.wave_185_glass!.tempF,
    );
    expect(medRecipes.wave_185_glass!.tempF).toBeGreaterThan(
      medRecipes.tsubame_185_steel!.tempF,
    );
    expect(medRecipes.tsubame_185_steel!.tempF).toBeGreaterThan(
      medRecipes.tsubame_185_copper!.tempF,
    );
    // All 9 physical Kalita variants produce 9 distinct (grindUm | tempF | totalTimeS) signatures!
    const uniqueSignatures = new Set(
      ALL_KALITA_VARIANT_IDS.map((vid) => {
        const r = medRecipes[vid]!;
        return `${r.grindUm}|${r.tempF}|${r.totalTimeS}`;
      }),
    );
    expect(uniqueSignatures.size).toBe(9);
    expect(ceramic185.prepTip).toMatch(/boiling-water rinse/i);
    expect(glass185.prepTip).toMatch(/borosilicate glass/i);
    expect(tsubame185Steel.tempF).toBeGreaterThan(tsubame185Copper.tempF);

    // Kalita 102 Trapezoid Wedge uses folded #102 wedge paper (paper_cone) & oval ridge pours, NOT flat wave pleats!
    expect(trap102.effectiveFilterMedium).toBe('paper_cone');
    expect(trap102.prepTip).toMatch(/#102 trapezoid wedge paper/i);
    expect(trap102.steps[0]!.label).toMatch(/#102 Trapezoid Wedge Bloom/i);
    expect(trap102.steps[1]!.instruction).toMatch(/oval strokes/i);
    expect(JSON.stringify(trap102.steps)).not.toMatch(/wave pleats/i);

    // Size-specific boundary guardrails: 155 overflow warning (>19.5g) & 185 shallow-bed warning (<15g)
    const overflow155 = computeBrewRecipe({
      coffee: LIGHT_KENYA_BAG,
      methodId: 'kalita',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      kalitaVariant: 'wave_155_steel',
      targetDoseG: 23,
      targetWaterG: 368,
      brewDate: '2026-12-30',
    });
    expect(overflow155.warnings.some((w) => /11-18g|overflow/i.test(w))).toBe(
      true,
    );

    const shallow185 = computeBrewRecipe({
      coffee: LIGHT_KENYA_BAG,
      methodId: 'kalita',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      kalitaVariant: 'wave_185_steel',
      targetDoseG: 11,
      targetWaterG: 176,
      brewDate: '2026-12-30',
    });
    expect(shallow185.warnings.some((w) => /Shallow #185 bed/i.test(w))).toBe(
      true,
    );
  });

  it('BT-173 & BT-174: recommends physics-matched brewers (micro-dose, decaf, floral high-alt, anaerobic, chocolate dark) and builds non-generic Bean-to-Recipe causal proofs', () => {
    // 1. Floral high-altitude washed light Kenya (2,050m) -> V60 / Origami / Orea / xBloom lead; bestOwned respects user gear
    const kenyaMatch = recommendBestBrewersForBag(LIGHT_KENYA_BAG, {
      ownedBrewers: ['kalita', 'philips5500', 'xbloom'],
      brewDate: '2026-12-30',
    });
    expect(kenyaMatch.bagDisplayName).toBe(
      'Onyx Coffee Lab · Kenya Kirinyaga SL28',
    );
    expect(['v60', 'origami', 'orea_v4', 'xbloom', 'april']).toContain(
      kenyaMatch.bestOverall.methodId,
    );
    expect(kenyaMatch.bestOwned?.methodId).toBe('xbloom');
    expect(kenyaMatch.runnerUpOwned?.methodId).toBe('kalita');
    expect(kenyaMatch.runnerUpOwned?.recommendedKalitaVariant).toBe(
      'tsubame_185_copper',
    );

    // 2. Leftover micro-dose (9.5g remaining) -> Cafec Deep 27 / Kalita 155 / AeroPress boosted as Micro-Dose Saver
    const microMatch = recommendBestBrewersForBag(LIGHT_KENYA_BAG, {
      ownedBrewers: ['chemex', 'kalita'],
      remainingGrams: 9.5,
      brewDate: '2026-12-30',
    });
    expect(microMatch.bestOverall.methodId).toBe('cafec_deep_27');
    expect(microMatch.bestOverall.badge).toMatch(/Micro-Dose/i);
    expect(microMatch.bestOwned?.methodId).toBe('kalita');
    expect(microMatch.bestOwned?.recommendedKalitaVariant).toBe(
      'tsubame_155_copper',
    );

    // 3. Decaf bag -> Switch / Pulsar / Clever / xbloom (60 RPM) lead to avoid fines stalling
    const decafBag: CoffeeBag = {
      ...LIGHT_KENYA_BAG,
      id: 's14-decaf',
      name: 'Colombia Huila EA Decaf',
      decaf: true,
      roastLevel: 'medium',
      elevationM: 1750,
      bagNotes: ['Caramel', 'Red Apple'],
    };
    const decafMatch = recommendBestBrewersForBag(decafBag, {
      ownedBrewers: ['v60', 'switch'],
      brewDate: '2026-12-30',
    });
    expect(['switch', 'nextlevel_pulsar', 'clever', 'xbloom']).toContain(
      decafMatch.bestOverall.methodId,
    );
    expect(decafMatch.bestOwned?.methodId).toBe('switch');

    // 4. Chocolate / hazelnut dark roast -> Kalita Hasami Ceramic / Philips 5500 / Stagg [X] / French Press lead
    const darkMatch = recommendBestBrewersForBag(DARK_NATURAL_BAG, {
      ownedBrewers: ['philips5500', 'v60'],
      brewDate: '2026-12-30',
    });
    expect([
      'kalita',
      'philips5500',
      'fellow_stagg_x',
      'press',
      'switch',
    ]).toContain(darkMatch.bestOverall.methodId);
    expect(darkMatch.bestOwned?.methodId).toBe('philips5500');

    // 5. BT-173 Causal Bean-to-Recipe Proof (including Cardless xBloom Omni Step + RPM & Kalita Variant proof)
    const xbloomRec = synthesizeBrewRecipe({
      coffee: decafBag,
      methodId: 'xbloom',
      techniqueId: 'standard',
      grinderId: 'xbloom-omni',
      brewDate: '2026-12-30',
    });
    const xbloomProof = buildBeanToRecipeProof(decafBag, xbloomRec, {
      methodId: 'xbloom',
      isCardlessXbloom: true,
      xbloomRpm: 60,
      xbloomGrindStep: Math.round(xbloomRec.grinderSetting),
      brewDate: '2026-12-30',
    });
    expect(xbloomProof).toHaveLength(4);
    expect(xbloomProof.map((p) => p.id)).toEqual([
      'thermal_density',
      'process_fines',
      'age_bloom',
      'geometry_ratio',
    ]);
    expect(xbloomProof[1]!.recipeEffect).toMatch(/Cardless Omni Step \d+/);
    expect(xbloomProof[1]!.recipeEffect).toMatch(/60 RPM/);
    expect(JSON.stringify(xbloomProof)).not.toContain('—');

    const kalitaRec = synthesizeBrewRecipe({
      coffee: LIGHT_KENYA_BAG,
      methodId: 'kalita',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      kalitaVariant: 'tsubame_185_copper',
      brewDate: '2026-12-30',
    });
    const kalitaProof = buildBeanToRecipeProof(LIGHT_KENYA_BAG, kalitaRec, {
      tempUnit: 'C',
      kalitaVariant: 'tsubame_185_copper',
      brewDate: '2026-12-30',
    });
    expect(kalitaProof[0]!.factorLabel).toMatch(/2,050m Elevation/);
    expect(kalitaProof[0]!.recipeEffect).toMatch(/°C/);
    expect(kalitaProof[3]!.factorLabel).toMatch(/Tsubame 185 Copper/);
  });

  it('BT-179, BT-180, BT-182 & BT-183: enforces Turkish >=75 um Omni floor, unified effectiveGrindUm & complete sentences in buildBeanToRecipeProof, Cardless xBloom prose/temp sync, Gold-locked Kalita variant adaptation + #155 240g capacity, and Clever paper_cone default', () => {
    // 1. BT-179a: Turkish with Timemore S3 Omni calibration (Dial 6.5 = 565 um) stays >= 75 um (NEVER 5 um!)
    const s3Omni = {
      grinderId: 'timemore-s3',
      dial: '6.5',
      dialNumber: 6.5,
      d10Um: 198.4,
      d50Um: 565,
      d90Um: 862.6,
      span: 1.18,
    };
    const turkishD50AtZero = predictOmniOpticalD50Um('timemore-s3', 0, s3Omni)!;
    expect(turkishD50AtZero).toBeGreaterThanOrEqual(75);
    expect(predictOmniOpticalD50Um('timemore-s3', 55, s3Omni)).toBe(478);
    expect(predictOmniOpticalD50Um('timemore-s3', 65, s3Omni)).toBe(565);

    const turkishRec = synthesizeBrewRecipe({
      coffee: LIGHT_KENYA_BAG,
      methodId: 'turkish',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      omniCalibration: s3Omni,
      brewDate: '2026-12-30',
    });
    expect(turkishRec.predictedOpticalD50Um).toBeDefined();
    expect(turkishRec.predictedOpticalD50Um!).toBeGreaterThanOrEqual(75);

    // 2. BT-179b & BT-180: Unified Omni D50 um in buildBeanToRecipeProof + zero mid-word cuts across all 26 brewers
    const omniV60 = synthesizeBrewRecipe({
      coffee: LIGHT_KENYA_BAG,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      omniCalibration: s3Omni,
      brewDate: '2026-12-30',
    });
    expect(omniV60.predictedOpticalD50Um).not.toBe(omniV60.grindUm);
    const autoOmniProof = buildBeanToRecipeProof(LIGHT_KENYA_BAG, omniV60, {
      brewDate: '2026-12-30',
    });
    expect(autoOmniProof[1]!.recipeEffect).toContain(
      `${omniV60.predictedOpticalD50Um} µm D50`,
    );
    expect(autoOmniProof[1]!.recipeEffect).not.toContain(
      `${omniV60.grindUm} µm`,
    );

    const explicitOmniProof = buildBeanToRecipeProof(LIGHT_KENYA_BAG, omniV60, {
      effectiveGrindUm: 452,
      brewDate: '2026-12-30',
    });
    expect(explicitOmniProof[1]!.recipeEffect).toContain('452 µm');

    for (const methodId of ALL_BREW_METHOD_IDS) {
      const rec = synthesizeBrewRecipe({
        coffee: DARK_NATURAL_BAG,
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        omniCalibration: s3Omni,
        brewDate: '2026-12-30',
      });
      const proof = buildBeanToRecipeProof(DARK_NATURAL_BAG, rec, {
        methodId,
        brewDate: '2026-12-30',
      });
      expect(proof).toHaveLength(4);
      for (const item of proof) {
        // Every recipeEffect is a complete sentence ending in punctuation, never mid-word cut!
        expect(item.recipeEffect.endsWith('.')).toBe(true);
        expect(item.recipeEffect).not.toContain('—');
      }
    }

    // 3. BT-179c: Cardless xBloom prose ("Cardless AI Roastmaster recipe tuned for ...") & 0F Step-1 temp sync
    const baseDarkXbloom = synthesizeBrewRecipe({
      coffee: DARK_NATURAL_BAG,
      methodId: 'xbloom',
      techniqueId: 'standard',
      grinderId: 'xbloom-omni',
      brewDate: '2026-12-30',
    });
    const cardlessCard = synthesizeXBloomCardFromRecipe(
      baseDarkXbloom,
      DARK_NATURAL_BAG,
    );
    const cardlessBuilt = buildBrewRecipeFromXBloomCard(
      cardlessCard,
      DARK_NATURAL_BAG,
      'F',
    );
    expect(cardlessBuilt.reasons[0]!.detail).toMatch(
      /Cardless AI Roastmaster recipe tuned for Velvet Crema Reserve/i,
    );
    expect(JSON.stringify(cardlessBuilt)).not.toMatch(/Executes xBloom card/i);
    // Step 1 temperature in °F must match header cardlessBuilt.tempF with 0°F drift (never 187°F vs 189°F)
    const step1TempMatch = cardlessBuilt.steps[0]!.instruction.match(/(\d+)°F/);
    expect(step1TempMatch).not.toBeNull();
    expect(Number(step1TempMatch![1])).toBe(cardlessBuilt.tempF);

    // 4. BT-182: #155 single-cup capacity (15g : 240g) vs #185 (18g : 288g) + Gold-locked Kalita variant adaptation
    expect(getKalitaVariantSpec('wave_155_steel').defaultWaterG).toBe(240);
    expect(getKalitaVariantSpec('wave_155_steel').defaultDoseG).toBe(15);
    expect(getKalitaVariantSpec('tsubame_155_copper').defaultWaterG).toBe(240);
    expect(getKalitaVariantSpec('wave_155_ceramic').defaultWaterG).toBe(240);
    expect(getKalitaVariantSpec('wave_185_steel').defaultWaterG).toBe(288);
    expect(getKalitaVariantSpec('wave_185_steel').defaultDoseG).toBe(18);

    const solo155Default = synthesizeBrewRecipe({
      coffee: LIGHT_KENYA_BAG,
      methodId: 'kalita',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      kalitaVariant: 'wave_155_steel',
      brewDate: '2026-12-30',
    });
    expect(solo155Default.waterG).toBe(240);

    const goldLockedKalitaRow: TastingRecord = {
      id: 't-kalita-gold-1',
      coffeeId: LIGHT_KENYA_BAG.coffeeId,
      schemaVersion: '6.0',
      savedAt: '2026-12-20T09:00:00Z',
      cuppingDate: '2026-12-20',
      mode: 'quick',
      scoreKind: 'quick',
      coffee: {
        roaster: LIGHT_KENYA_BAG.roaster,
        coffeeName: LIGHT_KENYA_BAG.name,
        origin: LIGHT_KENYA_BAG.origin,
        process: 'washed',
        processRaw: 'Washed',
        roastLevel: 'light',
        roastLevelRaw: 'Light',
        elevationClass: 'very_high',
        elevationClassRaw: 'Very High',
        decaf: false,
      },
      brew: {
        methodId: 'kalita',
        methodRaw: 'Kalita Wave',
        techniqueId: 'standard',
        attempt: 1,
        tempF: 198,
        ratio: 15.5,
        grindSetting: 'Dial 5.5',
        grindTargetUm: 660,
        grinderName: 'Timemore Chestnut S3',
      },
      quick: {
        ratingStars: 4.5,
        makeAgain: 'yes',
        flavorsLiked: ['Blackcurrant'],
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

    const gold185 = synthesizeBrewRecipe({
      coffee: LIGHT_KENYA_BAG,
      methodId: 'kalita',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      kalitaVariant: 'wave_185_steel',
      history: [goldLockedKalitaRow],
      omniCalibration: s3Omni,
      brewDate: '2026-12-30',
    });
    const goldTsubame155 = synthesizeBrewRecipe({
      coffee: LIGHT_KENYA_BAG,
      methodId: 'kalita',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      kalitaVariant: 'tsubame_155_copper',
      history: [goldLockedKalitaRow],
      omniCalibration: s3Omni,
      brewDate: '2026-12-30',
    });
    const goldCeramic185 = synthesizeBrewRecipe({
      coffee: LIGHT_KENYA_BAG,
      methodId: 'kalita',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      kalitaVariant: 'wave_185_ceramic',
      history: [goldLockedKalitaRow],
      omniCalibration: s3Omni,
      brewDate: '2026-12-30',
    });
    const goldTrap102 = synthesizeBrewRecipe({
      coffee: LIGHT_KENYA_BAG,
      methodId: 'kalita',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      kalitaVariant: 'kalita_102_trapezoid',
      filterMedium: 'paper_flat', // Even with leftover paper_flat in workspace, #102 forces paper_cone!
      history: [goldLockedKalitaRow],
      omniCalibration: s3Omni,
      brewDate: '2026-12-30',
    });

    expect(gold185.grinderSetting).toBe(55);
    expect(gold185.grinderSettingLabel).toContain('Dial 5.5');
    expect(goldTsubame155.grindUm).toBeLessThan(gold185.grindUm);
    expect(goldTsubame155.grinderSetting).toBeLessThan(gold185.grinderSetting);
    expect(goldTsubame155.totalTimeS).toBeLessThan(gold185.totalTimeS);
    expect(goldCeramic185.tempF).toBeGreaterThan(gold185.tempF);
    expect(goldTrap102.effectiveFilterMedium).toBe('paper_cone');
    expect(goldTrap102.steps[0]!.label).toMatch(/#102 Trapezoid Wedge/i);

    // 5. BT-183: Clever Dripper default filterMedium === 'paper_cone' (#4 Cone Paper first in supportedFilters)
    expect(BREW_METHODS.clever.filterMedium).toBe('paper_cone');
    expect(BREW_METHODS.clever.supportedFilters?.[0]).toBe('paper_cone');
  });

  const realSavePath = resolve(
    process.cwd(),
    '.local-fixtures/user-save-v6.json',
  );
  it.runIf(
    process.env.CI_SKIP_LOCAL_FIXTURES !== '1' && existsSync(realSavePath),
  )(
    'verifies all real saved Philips 5500 rows plot physically bounded EY% (<=23.5%, zero 36% artifacts) and Gold-locked Kalita bags adapt across all 9 Kalita variants',
    () => {
      const snap = importSaveData(readFileSync(realSavePath, 'utf8'));
      const analytics = buildWorkspaceTasteAnalytics({
        coffees: snap.coffees,
        tastings: snap.tastings,
        shopDrinks: snap.shopDrinks,
      });
      const philipsPts = analytics.balanceAndControl.controlPoints.filter(
        (p) => p.methodId === 'philips5500',
      );
      for (const pt of philipsPts) {
        expect(pt.eyPct).toBeGreaterThanOrEqual(14.0);
        expect(pt.eyPct).toBeLessThanOrEqual(23.5);
      }

      // BT-182 real-save check: any bag with a locked Kalita Gold Cup must still shift across Kalita variants & use paper_cone on #102
      const lockedKalitaCids = new Set(
        snap.tastings
          .filter((t) => t.dialIn.locked && t.brew.methodId === 'kalita')
          .map((t) => t.coffeeId),
      );
      const lockedKalitaBags = snap.coffees.filter(
        (c) =>
          lockedKalitaCids.has(c.coffeeId) ||
          (c.legacyCoffeeIds ?? []).some((id) => lockedKalitaCids.has(id)),
      );
      expect(lockedKalitaBags.length).toBeGreaterThanOrEqual(1);
      for (const bag of lockedKalitaBags) {
        const sigs = new Set<string>();
        for (const vid of ALL_KALITA_VARIANT_IDS) {
          const r = synthesizeBrewRecipe({
            coffee: bag,
            methodId: 'kalita',
            techniqueId: 'standard',
            grinderId: snap.prefs.gear.grinderKey || 'timemore-s3',
            kalitaVariant: vid,
            filterMedium: 'paper_flat',
            omniCalibration: snap.prefs.gear.omniCalibration,
            history: snap.tastings,
            brewDate: '2026-12-30',
          });
          sigs.add(`${r.grindUm}|${r.tempF}|${r.totalTimeS}|${r.effectiveFilterMedium}`);
          if (vid === 'kalita_102_trapezoid') {
            expect(r.effectiveFilterMedium).toBe('paper_cone');
          }
        }
        expect(sigs.size).toBeGreaterThanOrEqual(6);
      }
    },
  );
});
