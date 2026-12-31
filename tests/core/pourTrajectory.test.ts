/**
 * `BT-186` Research-Backed `Dripper x Bean x Pulse-Stage` Pour Trajectory Matrix
 * & `BT-187` Household-Proof Shelf Status (`'low'`) + True Coffee Spend Ledger Tests.
 */

import { describe, expect, it } from 'vitest';
import {
  ALL_BREW_METHOD_IDS,
  ALL_POUR_TRAJECTORY_KINDS,
  ALL_SHELF_STORAGE_STATUSES,
  applyCustomPourPulses,
  attachRecipePourTrajectories,
  buildBeanToRecipeProof,
  buildMidBrewStallRescuePlan,
  computeBagCostPerCup,
  computeCoffeeSpendSummary,
  convertBagSizeToGrams,
  isManualPouringStep,
  isPourTrajectoryKind,
  isShelfStorageStatus,
  recommendBestBrewersForBag,
  resolveCurrencySymbol,
  resolveHouseholdShelfStatus,
  resolveStepPourTrajectory,
  SHELF_STORAGE_STATUS_LABELS,
  synthesizeBrewRecipe,
  type CoffeeBag,
  type PriceBagRecord,
  type Scene3DState,
  type ShopDrinkRecord,
} from '../../src/core';

const WASHED_COLOMBIA_BAG: CoffeeBag = {
  id: 'pt-washed-col',
  coffeeId: 'pt-washed-col',
  roaster: 'Sey Coffee',
  name: 'astrid medina washed caturra',
  origin: 'Colombia',
  region: 'Tolima',
  varietal: 'Caturra',
  species: 'arabica',
  blend: false,
  roastLevel: 'light',
  process: 'washed',
  decaf: false,
  elevationClass: 'very_high',
  elevationM: 1950,
  roastDate: '2026-12-16',
  bagNotes: ['White Peach', 'Honey', 'Lemon'],
};

const ETHIOPIA_NATURAL_BAG: CoffeeBag = {
  ...WASHED_COLOMBIA_BAG,
  id: 'pt-eth-nat',
  coffeeId: 'pt-eth-nat',
  name: 'Worka Sakaro Natural',
  origin: 'Ethiopia',
  region: 'Gedeb, Yirgacheffe',
  varietal: 'Ethiopian Heirloom',
  process: 'natural',
  bagNotes: ['Blueberry', 'Jasmine', 'Bergamot'],
};

const DARK_ROAST_BAG: CoffeeBag = {
  ...WASHED_COLOMBIA_BAG,
  id: 'pt-dark',
  coffeeId: 'pt-dark',
  name: 'Midnight French Roast',
  origin: 'Brazil',
  region: 'Sul de Minas',
  varietal: 'Mundo Novo',
  roastLevel: 'dark',
  process: 'washed',
  elevationClass: 'mid',
  elevationM: 1100,
  bagNotes: ['Dark Chocolate', 'Walnut'],
};

const DECAF_BAG: CoffeeBag = {
  ...WASHED_COLOMBIA_BAG,
  id: 'pt-decaf',
  coffeeId: 'pt-decaf',
  name: 'Huila Sugarcane EA Decaf',
  roastLevel: 'medium',
  process: 'washed',
  decaf: true,
  decafProcess: 'ea_sugarcane',
  bagNotes: ['Caramel', 'Red Apple'],
};

describe('BT-186 — Research-Backed Dripper x Bean x Pulse-Stage Pour Trajectory Engine', () => {
  it('progresses Washed V60 4-pour and 5-pour schedules through Full Spiral (0.88R) -> Modified Spiral (0.58R) -> Center Column Finish (0.15R)', () => {
    expect(ALL_POUR_TRAJECTORY_KINDS).toEqual([
      'full_spiral',
      'modified_spiral',
      'circle_to_center',
      'center_column',
      'outer_moat',
      'dispersion_screen',
      'none',
    ]);
    expect(isPourTrajectoryKind('full_spiral')).toBe(true);
    expect(isPourTrajectoryKind('micro_spiral')).toBe(false);

    // 4-pour Washed V60 (Carafe >= 400g produces Bloom + 3 pours + Drawdown)
    const v60FourPour = synthesizeBrewRecipe({
      coffee: WASHED_COLOMBIA_BAG,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      targetWaterG: 480,
      brewDate: '2026-12-30',
    });
    const pourSteps4 = v60FourPour.steps.filter((s) =>
      isManualPouringStep('v60', s),
    );
    expect(pourSteps4).toHaveLength(4);
    expect(pourSteps4.map((s) => s.pourTrajectory)).toEqual([
      'full_spiral',
      'full_spiral',
      'modified_spiral',
      'center_column',
    ]);
    expect(pourSteps4.map((s) => s.pourRadiusMax01)).toEqual([
      0.88, 0.88, 0.58, 0.15,
    ]);
    const drawdown4 = v60FourPour.steps[v60FourPour.steps.length - 1]!;
    expect(drawdown4.pourTrajectory).toBe('none');
    expect(drawdown4.pourRadiusMax01).toBe(0);

    // 5-pour Washed V60 (Kasuya 4:6 medium strength = 2 + 3 = 5 pours, AND Hoffmann 5-Pulse!)
    const v60FivePour46 = synthesizeBrewRecipe({
      coffee: WASHED_COLOMBIA_BAG,
      methodId: 'v60',
      techniqueId: 'pulse',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    const pourSteps5 = v60FivePour46.steps.filter((s) =>
      isManualPouringStep('v60', s),
    );
    expect(pourSteps5).toHaveLength(5);
    expect(pourSteps5.map((s) => s.pourTrajectory)).toEqual([
      'full_spiral',
      'full_spiral',
      'modified_spiral',
      'center_column',
      'center_column',
    ]);
    expect(pourSteps5.map((s) => s.pourRadiusMax01)).toEqual([
      0.88, 0.88, 0.58, 0.15, 0.15,
    ]);

    const v60Hoffmann = synthesizeBrewRecipe({
      coffee: WASHED_COLOMBIA_BAG,
      methodId: 'v60',
      techniqueId: 'hoffmann',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    const hoffmannPours = v60Hoffmann.steps.filter((s) =>
      isManualPouringStep('v60', s),
    );
    expect(hoffmannPours).toHaveLength(5);
    expect(hoffmannPours.map((s) => s.pourTrajectory)).toEqual([
      'full_spiral',
      'full_spiral',
      'modified_spiral',
      'center_column',
      'center_column',
    ]);

    // Scene3DState accepts pourTrajectory & pourRadiusMax01 cleanly
    const sceneProbe: Scene3DState = {
      methodId: 'v60',
      techniqueId: 'pulse',
      phase: 'pour',
      progress01: 0.4,
      waterLevel01: 0.5,
      slurryBloom01: 0.1,
      pourFlowRate01: 0.8,
      tempC: 95,
      roastLevel: 'light',
      extractionEyPct: 19.5,
      tdsPct: 1.35,
      targetEyPct: 20.5,
      targetTdsPct: 1.4,
      beanjaminMood: 'pour',
      beanjaminLine: 'Full spiral out to 88%!',
      reducedMotion: false,
      pourTrajectory: 'full_spiral',
      pourRadiusMax01: 0.88,
    };
    expect(sceneProbe.pourTrajectory).toBe('full_spiral');
    expect(sceneProbe.pourRadiusMax01).toBe(0.88);
  });

  it('adapts trajectories automatically across High-Fines Ethiopian Natural, Dark Roast, and Decaf on the exact same V60 dripper', () => {
    // 1. High-Fines Ethiopian Natural (5-pour 4:6): Full Spiral (0.85) -> Modified Spiral (0.52) -> 3x Center Column (0.15)
    const eth5 = synthesizeBrewRecipe({
      coffee: ETHIOPIA_NATURAL_BAG,
      methodId: 'v60',
      techniqueId: 'pulse',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    const ethPours = eth5.steps.filter((s) => isManualPouringStep('v60', s));
    expect(ethPours.map((s) => s.pourTrajectory)).toEqual([
      'full_spiral',
      'modified_spiral',
      'center_column',
      'center_column',
      'center_column',
    ]);
    expect(ethPours[0]!.pourRadiusMax01).toBe(0.85);
    expect(ethPours[1]!.pourRadiusMax01).toBe(0.52);
    expect(ethPours[2]!.pourRadiusMax01).toBe(0.15);

    // 2. Dark Roast (5-pour 4:6): Gentle Spiral (0.72, 3 cm) -> 4x Low Center Column (0.15, 3 cm)
    const dark5 = synthesizeBrewRecipe({
      coffee: DARK_ROAST_BAG,
      methodId: 'v60',
      techniqueId: 'pulse',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    const darkPours = dark5.steps.filter((s) => isManualPouringStep('v60', s));
    expect(darkPours.map((s) => s.pourTrajectory)).toEqual([
      'modified_spiral',
      'center_column',
      'center_column',
      'center_column',
      'center_column',
    ]);
    expect(darkPours[0]!.pourRadiusMax01).toBe(0.72);
    expect(darkPours[0]!.pourHeightCm).toBe(3);
    expect(darkPours[1]!.pourHeightCm).toBe(3);

    // 3. Decaf (4-pour Kalita Tsubame): Gentle Full Spiral (0.82, 3.5 cm) -> 2x Low Modified Spiral (0.54, 3.5 cm) -> Gentle Center Finish (0.15, 3.5 cm)
    const decaf4 = synthesizeBrewRecipe({
      coffee: DECAF_BAG,
      methodId: 'kalita',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      kalitaVariant: 'tsubame_185_steel',
      brewDate: '2026-12-30',
    });
    const decafPours = decaf4.steps.filter((s) =>
      isManualPouringStep('kalita', s),
    );
    expect(decafPours).toHaveLength(4);
    expect(decafPours.map((s) => s.pourTrajectory)).toEqual([
      'full_spiral',
      'modified_spiral',
      'modified_spiral',
      'center_column',
    ]);
    expect(decafPours.every((s) => s.pourHeightCm === 3.5)).toBe(true);
    expect(decafPours[0]!.pourRadiusMax01).toBe(0.82);
    expect(decafPours[1]!.pourRadiusMax01).toBe(0.54);
    expect(decafPours[3]!.pourRadiusMax01).toBe(0.15);
  });

  it('enforces brewer-specific hydrodynamics on April (circle_to_center), CAFEC Deep 27 (0.48 -> 0.14 center), Ceado Hoop (1.16 outer_moat), NextLevel Pulsar (dispersion_screen), custom pulses, and Stall Rescue', () => {
    const aprilRec = synthesizeBrewRecipe({
      coffee: WASHED_COLOMBIA_BAG,
      methodId: 'april',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    const aprilPours = aprilRec.steps.filter((s) =>
      isManualPouringStep('april', s),
    );
    expect(aprilPours.length).toBeGreaterThanOrEqual(2);
    for (const s of aprilPours) {
      expect(s.pourTrajectory).toBe('circle_to_center');
      expect(s.pourRadiusMax01).toBe(0.78);
      expect(s.pourHeightCm).toBe(5);
    }

    const deep27Rec = synthesizeBrewRecipe({
      coffee: WASHED_COLOMBIA_BAG,
      methodId: 'cafec_deep_27',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    const deep27Pours = deep27Rec.steps.filter((s) =>
      isManualPouringStep('cafec_deep_27', s),
    );
    expect(deep27Pours[0]!.pourTrajectory).toBe('modified_spiral');
    expect(deep27Pours[0]!.pourRadiusMax01).toBe(0.48);
    for (const s of deep27Pours.slice(1)) {
      expect(s.pourTrajectory).toBe('center_column');
      expect(s.pourRadiusMax01).toBe(0.14);
      expect(s.pourHeightCm).toBe(3.5);
    }

    const hoopRec = synthesizeBrewRecipe({
      coffee: WASHED_COLOMBIA_BAG,
      methodId: 'ceado_hoop',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    const hoopPours = hoopRec.steps.filter((s) =>
      isManualPouringStep('ceado_hoop', s),
    );
    expect(hoopPours.length).toBeGreaterThanOrEqual(1);
    for (const s of hoopPours) {
      expect(s.pourTrajectory).toBe('outer_moat');
      expect(s.pourRadiusMax01).toBe(1.16);
      expect(s.pourTrajectoryWhy).toMatch(/never onto grounds/i);
    }

    const pulsarRec = synthesizeBrewRecipe({
      coffee: WASHED_COLOMBIA_BAG,
      methodId: 'nextlevel_pulsar',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    const pulsarPours = pulsarRec.steps.filter((s) =>
      isManualPouringStep('nextlevel_pulsar', s),
    );
    expect(pulsarPours.length).toBeGreaterThanOrEqual(2);
    for (const s of pulsarPours) {
      expect(s.pourTrajectory).toBe('dispersion_screen');
      expect(s.pourRadiusMax01).toBe(0.68);
      expect(s.pourHeightCm).toBe(2.5);
    }

    // Automated/pressure machines always resolve 'none'
    for (const autoId of ['xbloom', 'espresso', 'flair_58', 'philips5500', 'fellow_aiden'] as const) {
      const autoRec = synthesizeBrewRecipe({
        coffee: WASHED_COLOMBIA_BAG,
        methodId: autoId,
        techniqueId: 'standard',
        grinderId: 'comandante-c40',
        brewDate: '2026-12-30',
      });
      for (const s of autoRec.steps) {
        expect(s.pourTrajectory).toBe('none');
      }
    }

    // Zero em-dashes and complete trajectory fields across all 26 brewers
    for (const mid of ALL_BREW_METHOD_IDS) {
      const rec = synthesizeBrewRecipe({
        coffee: WASHED_COLOMBIA_BAG,
        methodId: mid,
        techniqueId: 'standard',
        grinderId: 'comandante-c40',
        brewDate: '2026-12-30',
      });
      for (const step of rec.steps) {
        expect(step.pourTrajectory).toBeDefined();
        expect(step.pourTrajectoryLabel).toBeDefined();
        expect(step.pourTrajectoryWhy).toBeDefined();
        expect(step.pourTrajectoryWhy).not.toContain('—');
      }
    }

    // Custom 4-pulse override & Mid-Brew Stall Rescue keep trajectory fields synchronized
    const v60Base = synthesizeBrewRecipe({
      coffee: WASHED_COLOMBIA_BAG,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    const custom4 = applyCustomPourPulses(v60Base, [
      { label: 'Bloom', waterDeltaG: 50, startS: 0, durationS: 40 },
      { label: 'Pour 2', waterDeltaG: 80, startS: 40, durationS: 30 },
      { label: 'Pour 3', waterDeltaG: 80, startS: 70, durationS: 30 },
      { label: 'Pour 4', waterDeltaG: 80, startS: 100, durationS: 30 },
    ]);
    expect(custom4.steps.map((s) => s.pourTrajectory)).toEqual([
      'full_spiral',
      'full_spiral',
      'modified_spiral',
      'center_column',
    ]);

    const rescue = buildMidBrewStallRescuePlan(custom4, 45, 'F');
    expect(rescue.rescuedSteps[1]!.pourTrajectory).toBe('center_column');
    expect(rescue.rescuedSteps[1]!.pourHeightCm).toBe(2.5);

    // Direct unit check on resolveStepPourTrajectory & attachRecipePourTrajectories
    const singleResolved = resolveStepPourTrajectory({
      methodId: 'v60',
      step: custom4.steps[0]!,
      pourPulseIndex: 0,
      totalPourPulses: 1,
      coffee: WASHED_COLOMBIA_BAG,
    });
    expect(singleResolved.pourTrajectory).toBe('full_spiral');
    expect(
      attachRecipePourTrajectories(custom4.steps, {
        methodId: 'v60',
        coffee: DARK_ROAST_BAG,
      })[1]!.pourTrajectory,
    ).toBe('center_column');
  });
});

describe('BT-187 — Household-Proof Shelf Status ("low") & Spouse-Proof Coffee Spend Ledger', () => {
  it('supports Running Low ("low") household status, computes spouse-proof cost-per-cup strictly from purchased weight, and deduplicates bean + cafe spend without double-counting', () => {
    expect(ALL_SHELF_STORAGE_STATUSES).toEqual([
      'active',
      'low',
      'freezer',
      'finished',
    ]);
    expect(SHELF_STORAGE_STATUS_LABELS.low).toBe('Running Low');
    expect(SHELF_STORAGE_STATUS_LABELS.finished).toBe('All Out');
    expect(isShelfStorageStatus('low')).toBe(true);
    expect(isShelfStorageStatus('bogus')).toBe(false);
    expect(resolveCurrencySymbol('USD')).toBe('$');
    expect(resolveCurrencySymbol('EUR')).toBe('€');
    expect(convertBagSizeToGrams(12, 'oz')).toBe(340.2);
    expect(convertBagSizeToGrams(1, 'lb')).toBe(453.6);
    expect(convertBagSizeToGrams(0.25, 'kg')).toBe(250);

    // Household status honors explicit "low" even if modeled remainingG is 280g because spouse brewed unlogged cups!
    expect(
      resolveHouseholdShelfStatus(
        { finished: false, isFrozen: false, remainingG: 280 },
        { explicitStatus: 'low' },
      ),
    ).toBe('low');
    expect(
      resolveHouseholdShelfStatus({
        finished: false,
        isFrozen: false,
        remainingG: 22,
      }),
    ).toBe('low');
    expect(
      resolveHouseholdShelfStatus({
        finished: false,
        isFrozen: true,
        remainingG: 200,
      }),
    ).toBe('freezer');

    // Spouse-proof cost per cup: $24 * (18g / 340g) = $1.27/cup regardless of logged brew count (even 1 logged brew!)
    expect(computeBagCostPerCup(24, 340, 18)).toBe(1.27);
    expect(computeBagCostPerCup(0, 340, 18)).toBeNull();
    expect(computeBagCostPerCup(24, 0, 18)).toBeNull();

    // Spend ledger deduplication: same bag in BOTH priceBags & coffees is counted ONCE, not twice!
    const sharedBag: CoffeeBag = {
      ...WASHED_COLOMBIA_BAG,
      roaster: 'Onyx Coffee Lab',
      name: 'Geometry',
      price: 24,
      bagWeightG: 340,
      purchaseDate: '2026-12-05',
      brewCount: 1, // Spouse drank the other 17 cups unlogged!
    };
    const shelfOnlyBag: CoffeeBag = {
      ...ETHIOPIA_NATURAL_BAG,
      roaster: 'DAK Coffee Roasters',
      name: 'Milky Cake',
      price: 25,
      bagWeightG: 250,
      purchaseDate: '2026-11-18',
    };
    const priceBags: PriceBagRecord[] = [
      {
        coffee: 'Geometry',
        roaster: 'Onyx Coffee Lab',
        currency: 'USD',
        bagPrice: 24,
        bagSize: 340,
        sizeUnit: 'g',
        doseG: 18,
        date: '2026-12-05',
        kind: 'bag',
        roastDate: '2026-12-02',
        finished: false,
        finishedRaw: 'false',
        city: '',
        state: '',
        roastLevel: 'Light',
        rawExtra: {},
      },
    ];
    const shopDrinks: ShopDrinkRecord[] = [
      {
        row: 'home',
        date: '2026-12-01',
        shop: 'Home',
        city: 'Austin',
        region: 'TX',
        country: 'US',
        drink: '',
        menuName: '',
        hotOrIced: '',
        size: '',
        amount: '',
        unit: '',
        currency: 'USD',
        price: 999, // Home seed row must NEVER be counted as cafe spend!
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
      },
      {
        row: '1',
        date: '2026-12-12',
        shop: 'Figure 8 Coffee Purveyors',
        city: 'Austin',
        region: 'TX',
        country: 'US',
        drink: 'Cortado',
        menuName: 'Cortado',
        hotOrIced: 'Hot',
        size: 'Small',
        amount: '4.5',
        unit: 'oz',
        currency: 'USD',
        price: 5.25,
        overall: '5',
        beans: '',
        orderAgain: 'Yes',
        worthThePrice: 'Yes',
        favorite: 'true',
        notes: '',
        milk: 'Whole',
        extraShots: '',
        flavor: '',
        howOrdered: '',
        strength: '',
        sweetness: '',
        rawExtra: {},
      },
      {
        row: '2',
        date: '2026-11-22',
        shop: 'Proud Mary',
        city: 'Austin',
        region: 'TX',
        country: 'US',
        drink: 'Pour-Over',
        menuName: 'Gesha Pour-Over',
        hotOrIced: 'Hot',
        size: 'Medium',
        amount: '10',
        unit: 'oz',
        currency: 'USD',
        price: 8.75,
        overall: '5',
        beans: '',
        orderAgain: 'Yes',
        worthThePrice: 'Yes',
        favorite: 'false',
        notes: '',
        milk: 'None',
        extraShots: '',
        flavor: '',
        howOrdered: '',
        strength: '',
        sweetness: '',
        rawExtra: {},
      },
    ];

    const summary = computeCoffeeSpendSummary({
      coffees: [sharedBag, shelfOnlyBag],
      priceBags,
      shopDrinks,
      referenceDateIso: '2026-12-30',
      standardDoseG: 18,
    });

    expect(summary.currencySymbol).toBe('$');
    expect(summary.pricedBagCount).toBe(2); // Geometry counted ONCE ($24) + Milky Cake ($25)
    expect(summary.thisMonthBeansSpend).toBe(24);
    expect(summary.thisMonthCafeSpend).toBe(5.25);
    expect(summary.thisMonthTotalSpend).toBe(29.25);
    expect(summary.allTimeBeansSpend).toBe(49);
    expect(summary.allTimeCafeSpend).toBe(14);
    expect(summary.allTimeTotalSpend).toBe(63);
    expect(summary.cafeVisitCount).toBe(2);
    // Geometry = $1.27/cup (24 * 18 / 340), Milky Cake = $1.80/cup (25 * 18 / 250) -> mean = $1.54/cup
    expect(summary.avgHomeCostPerCup).toBe(1.54);
    expect(summary.avgCafeDrinkCost).toBe(7);
  });

  it('BT-190: enforces 100% method-family-true Bean-to-Recipe proof prose (zero "stall drawdown" or "40s bloom" on Immersion/Pressure/Turkish) and self-consistent Hario Switch step labels', () => {
    const nonPercolationMethods = [
      'turkish',
      'espresso',
      'flair_58',
      'philips5500',
      'moka',
      'aeropress',
      'press',
      'cold',
      'siphon',
      'clever',
    ] as const;

    for (const methodId of nonPercolationMethods) {
      const rec = synthesizeBrewRecipe({
        coffee: ETHIOPIA_NATURAL_BAG,
        methodId,
        techniqueId: 'standard',
        grinderId: 'comandante-c40',
        brewDate: '2026-12-30',
      });
      const proof = buildBeanToRecipeProof(ETHIOPIA_NATURAL_BAG, rec, {
        methodId,
        brewDate: '2026-12-30',
      });
      const blob = JSON.stringify(proof);
      expect(blob, `method=${methodId}`).not.toMatch(/stall drawdown/i);
      expect(blob, `method=${methodId}`).not.toMatch(/\b\d+s bloom\b/i);
    }

    // Hario Switch Step 3/4 label & instruction self-consistency (no hidden "stir" cue hijacking Closed-Valve Steep!)
    const switchRec = synthesizeBrewRecipe({
      coffee: WASHED_COLOMBIA_BAG,
      methodId: 'switch',
      techniqueId: 'standard',
      grinderId: 'comandante-c40',
      brewDate: '2026-12-30',
    });
    const closedSteep = switchRec.steps.find((s) => s.valveState === 'closed')!;
    const clickDrain = switchRec.steps.find((s) => s.kind === 'drawdown')!;
    expect(closedSteep.label).toMatch(
      /Close Switch & (?:Immersion|Thermal-Decline) Steep/i,
    );
    expect(closedSteep.instruction).toMatch(/steep closed/i);
    expect(closedSteep.agitationCue ?? '').not.toMatch(/\bstir\b/i);
    expect(clickDrain.label).toBe('Click Switch & Drain');
    expect(clickDrain.instruction).toMatch(/Click switch DOWN/i);

    // Zero duplicated adjacent words (e.g. "aromatics aromatics" or "body body") when bagNotes is empty
    for (const noNotesBag of [
      { ...WASHED_COLOMBIA_BAG, bagNotes: [], bagNotesRaw: '' },
      { ...DARK_ROAST_BAG, bagNotes: [], bagNotesRaw: '' },
    ]) {
      const report = recommendBestBrewersForBag(noNotesBag, {
        brewDate: '2026-12-30',
      });
      for (const cand of report.topCandidates) {
        expect(cand.headlineReason).not.toMatch(/\b([a-z]{3,})\s+\1\b/i);
      }
    }
  });
});
