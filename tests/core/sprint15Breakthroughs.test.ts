/**
 * Sprint 15 (`v2.2.0`) Category-Defining Signature Breakthroughs Core Test Suite:
 *   1. Post-Pour `TRPM5` (`130-145°F`) Cooling-Cup Sweet-Spot Clock (`src/core/physics/coolingCurve.ts`)
 *   2. Blind Sip & Foil Scratch-Off Palate Match + 3-Cup Salami Split-Pour Lesson (`src/core/cupping/blindPalate.ts`)
 *   3. Morning Barista Concierge, Joy-per-Dollar Hall of Fame, Origin & Café Passport Stamps,
 *      and Coin/ID-1 `1:1` Physical Grind Cluster References (`src/core/concierge/baristaConcierge.ts`)
 *   4. Universal Cross-Grinder `BTGOLD1:` Gold Recipe Share Codec across all 30 grinders (`src/core/share/goldRecipeShare.ts`)
 */

import { describe, expect, it } from 'vitest';
import {
  ALL_CONCIERGE_MOOD_IDS,
  ALL_COOLING_VESSEL_IDS,
  BTGOLD1_PREFIX,
  buildGoldRecipeSharePayloadFromRecipe,
  buildSalamiSplitPourLesson,
  buildTastingPassportStamps,
  classifyCupCoolingZone,
  computeBlindPalateMatch,
  computeCupCoolingCurve,
  computeJoyPerDollarHallOfFame,
  computePhysicalPixelsPerMm,
  COOLING_VESSEL_SPECS,
  decodeAndTranslateGoldRecipeShareCode,
  decodeGoldRecipeShareCode,
  encodeGoldRecipeShareCode,
  GRINDER_PROFILES,
  isConciergeMoodId,
  isCoolingVesselId,
  lookupKnownRoasterWebsiteUrl,
  normalizeConciergeMoodId,
  PHYSICAL_CALIBRATION_REFERENCES,
  PHYSICAL_GRIND_CLUSTER_BANDS,
  recommendMorningConciergePicks,
  resolveBaristaTimeOfDay,
  SALAMI_SPLIT_POUR_LESSON,
  sampleCupCoolingTimeline,
  synthesizeBrewRecipe,
  TRPM5_SWEET_SPOT_RANGE_C,
  TRPM5_SWEET_SPOT_RANGE_F,
  type CoffeeBag,
  type PriceBagRecord,
  type ShopDrinkRecord,
  type TastingRecord,
} from '../../src/core';

const EM_DASH_RE = /\u2014/;
const EMOJI_RE = /\p{Extended_Pictographic}/u;

function makeBag(overrides: Partial<CoffeeBag> = {}): CoffeeBag {
  return {
    id: 's15-bag-1',
    coffeeId: 's15-cid-1',
    roaster: 'Sey Coffee',
    name: 'Worka Sakaro Washed',
    origin: 'Ethiopia',
    region: 'Gedeb, Yirgacheffe',
    varietal: 'Ethiopian Heirloom',
    species: 'arabica',
    blend: false,
    roastLevel: 'light',
    process: 'washed',
    decaf: false,
    elevationClass: 'very_high',
    elevationM: 2100,
    roastDate: '2026-12-18',
    bagNotes: ['White Peach', 'Jasmine', 'Bergamot'],
    bagWeightG: 250,
    remainingG: 180,
    price: 22,
    currency: '$',
    ...overrides,
  };
}

function makeTasting(overrides: Partial<TastingRecord> = {}): TastingRecord {
  const base: TastingRecord = {
    id: 's15-t-1',
    coffeeId: 's15-cid-1',
    schemaVersion: '6.0',
    savedAt: '2026-12-30T09:00:00Z',
    cuppingDate: '2026-12-30',
    mode: 'single_cup',
    scoreKind: 'cva_affective',
    coffee: {
      roaster: 'Sey Coffee',
      coffeeName: 'Worka Sakaro Washed',
      origin: 'Ethiopia',
      region: 'Gedeb, Yirgacheffe',
      process: 'washed',
      processRaw: 'Washed',
      roastLevel: 'light',
      roastLevelRaw: 'Light',
      elevationClass: 'very_high',
      elevationClassRaw: 'Very high',
      elevationM: 2100,
      roastDate: '2026-12-18',
      daysSinceRoast: 12,
      varietal: 'Ethiopian Heirloom',
      bagNotesRaw: 'White Peach, Jasmine, Bergamot',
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
      tempF: 203,
      grindTargetUm: 630,
      grindSetting: '22 clicks',
      tdsPct: 1.38,
      eyPct: 20.3,
    },
    quick: {
      ratingStars: 4.8,
      makeAgain: 'yes',
      smell: 'good',
      taste: 'good',
      aftertaste: 'good',
      acidity: 'good',
      sweetness: 'good',
      body: 'good',
      flavorsLiked: ['White Peach', 'Jasmine'],
      flavorsNotLiked: [],
      symptom: 'great',
    },
    cva: {
      fragrance: 8.5,
      aroma: 8.5,
      flavor: 8.5,
      aftertaste: 8.5,
      acidity: 8.5,
      sweetness: 8.5,
      body: 8,
      overall: 9,
      totalScore: 91.5,
      flavorWords: {
        fragranceAroma: ['Jasmine'],
        flavor: ['White Peach'],
        aftertaste: ['Bergamot'],
        acidity: [],
        body: [],
      },
      sectionNotes: {},
      aromaVials: [],
      aromaKit: [],
    },
    dialIn: {
      symptom: 'great',
      locked: true,
    },
    rawExtra: {},
  };

  return {
    ...base,
    ...overrides,
    coffee: { ...base.coffee, ...overrides.coffee },
    brew: { ...base.brew, ...overrides.brew },
    quick: { ...base.quick, ...overrides.quick },
    cva: { ...base.cva, ...overrides.cva },
    dialIn: { ...base.dialIn, ...overrides.dialIn },
  };
}

describe('Sprint 15.1 — Post-Pour TRPM5 (130-145°F) Cooling-Cup Sweet-Spot Clock', () => {
  it('models vessel thermal drops and Newtonian cooling curves across Ceramic Mug, Glass Carafe, and Insulated Tumbler', () => {
    expect(ALL_COOLING_VESSEL_IDS).toEqual([
      'ceramic_mug',
      'glass_server',
      'double_wall_tumbler',
    ]);
    expect(TRPM5_SWEET_SPOT_RANGE_F).toEqual([130, 145]);
    expect(TRPM5_SWEET_SPOT_RANGE_C).toEqual([54.4, 62.8]);
    expect(isCoolingVesselId('ceramic_mug')).toBe(true);
    expect(isCoolingVesselId('styrofoam')).toBe(false);
    expect(Object.keys(COOLING_VESSEL_SPECS)).toHaveLength(3);

    // At t = 0s from a 195°F brew slurry in 70°F room air:
    const mug0 = computeCupCoolingCurve({
      initialBrewTempF: 195,
      vesselType: 'ceramic_mug',
      elapsedPostPourS: 0,
      ambientF: 70,
    });
    const glass0 = computeCupCoolingCurve(195, 'glass_server', 0, 70);
    const tumbler0 = computeCupCoolingCurve(195, 'double_wall_tumbler', 0, 70);

    expect(mug0.initialPourCupTempF).toBe(179); // 195 - 16°F stoneware absorption
    expect(mug0.zone).toBe('too_hot');
    expect(mug0.inPeakSweetSpot).toBe(false);
    expect(mug0.progressToSweetSpot01).toBe(0);

    // Insulated tumbler cools much slower than ceramic mug, which cools slower than thin borosilicate glass
    expect(glass0.secondsToSweetSpot).toBeLessThan(mug0.secondsToSweetSpot);
    expect(mug0.secondsToSweetSpot).toBeGreaterThanOrEqual(105);
    expect(mug0.secondsToSweetSpot).toBeLessThanOrEqual(150);
    expect(tumbler0.secondsToSweetSpot).toBeGreaterThan(280);

    // Ceramic mug at ~135s should sit directly inside the 130-145°F TRPM5 sweet spot
    const mugSweet = computeCupCoolingCurve({
      initialBrewTempF: 195,
      vesselType: 'ceramic_mug',
      elapsedPostPourS: 135,
      ambientF: 70,
    });
    expect(mugSweet.estimatedCupTempF).toBeGreaterThanOrEqual(130);
    expect(mugSweet.estimatedCupTempF).toBeLessThanOrEqual(145);
    expect(mugSweet.zone).toBe('trpm5_sweet_spot');
    expect(mugSweet.inPeakSweetSpot).toBe(true);
    expect(mugSweet.secondsToSweetSpot).toBe(0);
    expect(mugSweet.progressToSweetSpot01).toBe(1);

    // Ceramic mug at 320s enters juicy cool clarity (< 130°F)
    const mugCool = computeCupCoolingCurve(195, 'ceramic_mug', 320, 70);
    expect(mugCool.estimatedCupTempF).toBeLessThan(130);
    expect(mugCool.zone).toBe('juicy_cool');

    // Aroma-open zone check (146-160°F) & clean prose invariants
    for (const sampleF of [172, 152, 138, 118]) {
      const z = classifyCupCoolingZone(sampleF);
      expect(z.zoneHeadline).not.toMatch(EM_DASH_RE);
      expect(z.sensoryWhatToNotice).not.toMatch(EM_DASH_RE);
      expect(z.zoneHeadline).not.toMatch(EMOJI_RE);
      expect(z.sensoryWhatToNotice).not.toMatch(EMOJI_RE);
    }

    // Cold/iced brew & NaN resilience
    const iced = computeCupCoolingCurve(48, 'glass_server', 30, 70);
    expect(iced.initialPourCupTempF).toBe(48);
    expect(iced.zone).toBe('juicy_cool');
    expect(iced.secondsToSweetSpot).toBe(0);

    const nanSafe = computeCupCoolingCurve(
      Number.NaN,
      'unknown' as never,
      Number.NaN,
      Number.NaN,
    );
    expect(Number.isFinite(nanSafe.estimatedCupTempF)).toBe(true);
    expect(Number.isFinite(nanSafe.estimatedCupTempC)).toBe(true);

    const timeline = sampleCupCoolingTimeline(196, 'ceramic_mug', 70, 300, 30);
    expect(timeline).toHaveLength(11);
    expect(timeline[0]!.tempF).toBeGreaterThan(timeline[10]!.tempF);
  });
});

describe('Sprint 15.2 — Blind Sip & Foil Scratch-Off Palate Match + 3-Cup Salami Lesson', () => {
  it('awards 100% credit on exact/sub-descriptor hits, 80% credit on SCA 9-family siblings, and handles empty cases cleanly', () => {
    // 1. Exact + sub-descriptor match ("Peach" <-> "White Peach") + 9-family match ("Lemon" <-> "Bergamot" in Fruity)
    const strong = computeBlindPalateMatch(
      ['Peach', 'Jasmine', 'Lemon'],
      ['White Peach', 'Jasmine', 'Bergamot'],
    );
    expect(strong.exactMatches).toEqual(['White Peach', 'Jasmine']);
    expect(strong.familyMatches).toHaveLength(1);
    expect(strong.familyMatches[0]!.pickedNote).toBe('Lemon');
    expect(strong.familyMatches[0]!.matchedRoasterNote).toBe('Bergamot');
    expect(strong.familyMatches[0]!.familyId).toBe('fruity');
    expect(strong.missedRoasterNotes).toEqual([]);
    expect(strong.matchScore0to100).toBeGreaterThanOrEqual(90);
    expect(strong.headline).not.toMatch(EM_DASH_RE);
    expect(strong.celebrationCopy).not.toMatch(EM_DASH_RE);
    expect(strong.celebrationCopy).not.toMatch(EMOJI_RE);

    // 2. Pure flavor-wheel sibling matches ("Cocoa" <-> "Dark Chocolate", "Toffee" <-> "Caramel")
    const familyOnly = computeBlindPalateMatch(
      ['Cocoa', 'Toffee'],
      ['Dark Chocolate', 'Caramel', 'Hazelnut'],
    );
    expect(familyOnly.exactMatches).toEqual([]);
    expect(familyOnly.familyMatches).toHaveLength(2);
    expect(familyOnly.missedRoasterNotes).toEqual(['Hazelnut']);
    expect(familyOnly.matchScore0to100).toBeGreaterThanOrEqual(65);

    // 3. Divergent notes still receive encouraging curiosity copy (zero shaming!)
    const divergent = computeBlindPalateMatch(
      ['Cedar', 'Clove'],
      ['Blueberry', 'Honey'],
    );
    expect(divergent.exactMatches).toEqual([]);
    expect(divergent.familyMatches).toEqual([]);
    expect(divergent.bonusNotesTasted).toEqual(['Cedar', 'Clove']);
    expect(divergent.matchScore0to100).toBeGreaterThanOrEqual(20);
    expect(divergent.celebrationCopy).toMatch(/valid/i);

    // 4. Empty blind picks & unprinted roaster bag notes
    const nonePicked = computeBlindPalateMatch([], ['Peach', 'Honey']);
    expect(nonePicked.matchScore0to100).toBe(0);
    expect(nonePicked.missedRoasterNotes).toEqual(['Peach', 'Honey']);

    const noRoasterNotes = computeBlindPalateMatch(['Apricot', 'Honey'], []);
    expect(noRoasterNotes.matchScore0to100).toBe(88);
    expect(noRoasterNotes.bonusNotesTasted).toEqual(['Apricot', 'Honey']);
  });

  it('provides the 3-Cup Salami Split-Pour Extraction Lesson tailored to active recipe duration', () => {
    expect(SALAMI_SPLIT_POUR_LESSON.cups).toHaveLength(3);
    expect(SALAMI_SPLIT_POUR_LESSON.cups.map((c) => c.phaseId)).toEqual([
      'early_acids',
      'mid_sugars',
      'late_tannins',
    ]);
    const tailored = buildSalamiSplitPourLesson({
      totalTimeS: 180,
      expectedYieldG: 250,
    });
    expect(tailored.cups[0]!.timeShareLabel).toBe('0:00 to 1:00');
    expect(tailored.cups[1]!.timeShareLabel).toBe('1:00 to 2:00');
    expect(tailored.cups[2]!.timeShareLabel).toBe('2:00 to 3:00');
    expect(buildSalamiSplitPourLesson(null)).toBe(SALAMI_SPLIT_POUR_LESSON);
  });
});

describe('Sprint 15.3 — Morning Barista Concierge, Joy-per-Dollar Hall of Fame, Passport & 1:1 Grind Calibration', () => {
  const ethiopiaPeak = makeBag({
    id: 'bag-eth-peak',
    coffeeId: 'cid-eth-peak',
    roaster: 'Sey Coffee',
    name: 'Worka Sakaro Washed',
    origin: 'Ethiopia',
    region: 'Gedeb',
    roastLevel: 'light',
    process: 'washed',
    roastDate: '2026-12-18', // Day 12 on 2026-12-30 -> peak degas!
    bagNotes: ['Jasmine', 'White Peach', 'Lemon'],
    remainingG: 160,
    price: 23,
    bagWeightG: 250,
  });

  const brazilChocoLow = makeBag({
    id: 'bag-bra-low',
    coffeeId: 'cid-bra-low',
    roaster: 'Onyx Coffee Lab',
    name: 'Monarch Espresso Blend',
    origin: 'Brazil',
    region: 'Sul de Minas',
    roastLevel: 'medium_dark',
    process: 'natural',
    roastDate: '2026-12-19', // Day 11
    bagNotes: ['Dark Chocolate', 'Caramel', 'Hazelnut'],
    remainingG: 16, // Single-cup remnant -> Finish-the-bag alert!
    price: 19,
    bagWeightG: 340,
  });

  const colombiaDecaf = makeBag({
    id: 'bag-col-decaf',
    coffeeId: 'cid-col-decaf',
    roaster: 'Counter Culture',
    name: 'Slow Motion Sugarcane Decaf',
    origin: 'Colombia',
    region: 'Huila',
    roastLevel: 'medium',
    process: 'washed',
    decaf: true,
    decafProcess: 'ea_sugarcane',
    roastDate: '2026-12-20', // Day 10
    bagNotes: ['Milk Chocolate', 'Brown Sugar'],
    remainingG: 210,
    price: 18,
    bagWeightG: 340,
  });

  const finishedBag = makeBag({
    id: 'bag-fin',
    coffeeId: 'cid-fin',
    name: 'Finished Lot',
    finished: true,
    remainingG: 0,
  });

  it('adapts Morning Concierge picks across 8 AM Bright/Juicy, Sweet/Chocolatey, Fast Espresso, and 6 PM Sleep-Safe Decaf', () => {
    expect(ALL_CONCIERGE_MOOD_IDS).toEqual([
      'bright_juicy',
      'sweet_chocolatey',
      'fast_espresso',
      'surprise_me',
    ]);
    expect(isConciergeMoodId('bright_juicy')).toBe(true);
    expect(isConciergeMoodId('sleepy')).toBe(false);
    expect(normalizeConciergeMoodId('fast_machine')).toBe('fast_espresso');
    expect(normalizeConciergeMoodId('surprise')).toBe('surprise_me');

    expect(resolveBaristaTimeOfDay(7)).toBe('morning_sunrise');
    expect(resolveBaristaTimeOfDay(13)).toBe('midday_cafe');
    expect(resolveBaristaTimeOfDay(19)).toBe('evening_edison');

    const morningBright = recommendMorningConciergePicks({
      coffees: [ethiopiaPeak, brazilChocoLow, colombiaDecaf, finishedBag],
      tastings: [makeTasting({ coffeeId: 'cid-eth-peak' })],
      localHour: 8,
      mood: 'bright_juicy',
      ownedBrewers: ['v60', 'philips5500', 'kalita'],
      todayIso: '2026-12-30',
    });

    expect(morningBright.timeOfDayMood).toBe('morning_sunrise');
    expect(morningBright.isLateDayCaffeineWindow).toBe(false);
    expect(morningBright.picks.every((p) => p.coffeeId !== 'cid-fin')).toBe(
      true,
    );
    expect(morningBright.topPick?.coffeeId).toBe('cid-eth-peak');
    expect(morningBright.topPick?.roastAgeDays).toBe(12);

    // Sweet & Chocolatey + Fast Espresso moods spotlight the Onyx chocolate/caramel lot (+ Finish-the-bag 16g alert)
    const fastMorning = recommendMorningConciergePicks({
      coffees: [ethiopiaPeak, brazilChocoLow, colombiaDecaf],
      localHour: 9,
      mood: 'fast_espresso',
      ownedBrewers: ['v60', 'philips5500'],
      todayIso: '2026-12-30',
    });
    expect(fastMorning.topPick?.coffeeId).toBe('cid-bra-low');
    expect(fastMorning.topPick?.isFinishTheBagAlert).toBe(true);
    expect(fastMorning.topPick?.suggestedMethodId).toBe('philips5500');

    // Evening 18:00 (6 PM): Sleep-Safe Sugarcane Decaf automatically rises to #1!
    const eveningReport = recommendMorningConciergePicks(
      [ethiopiaPeak, brazilChocoLow, colombiaDecaf],
      [],
      18,
      'sweet_chocolatey',
      '2026-12-30',
    );
    expect(eveningReport.timeOfDayMood).toBe('evening_edison');
    expect(eveningReport.isLateDayCaffeineWindow).toBe(true);
    expect(eveningReport.topPick?.coffeeId).toBe('cid-col-decaf');
    expect(eveningReport.topPick?.isSleepSafeChoice).toBe(true);
    expect(eveningReport.topPick?.badge).toBe('Sleep-Safe Evening Pick');

    // If ONLY regular caffeinated bags are open after 15:00, attaches a gentle halfCafTip without em-dashes
    const eveningNoOpenDecaf = recommendMorningConciergePicks({
      coffees: [
        ethiopiaPeak,
        { ...colombiaDecaf, isFrozen: true },
      ],
      localHour: 17,
      mood: 'bright_juicy',
      todayIso: '2026-12-30',
    });
    expect(eveningNoOpenDecaf.topPick?.coffeeId).toBe('cid-eth-peak');
    expect(eveningNoOpenDecaf.topPick?.halfCafTip).toMatch(/50\/50 half-caf/i);
    expect(eveningNoOpenDecaf.topPick?.halfCafTip).not.toMatch(EM_DASH_RE);
  });

  it('computes spouse-proof Joy-per-Dollar Hall of Fame rankings & verified https:// roaster URLs', () => {
    expect(lookupKnownRoasterWebsiteUrl('Onyx Coffee Lab')).toBe(
      'https://onyxcoffeelab.com',
    );
    expect(lookupKnownRoasterWebsiteUrl('DAK Coffee Roasters')).toBe(
      'https://www.dakcoffeeroasters.com',
    );
    // Rejects unsafe schemes & refuses to fabricate URLs for unknown roasters
    expect(
      lookupKnownRoasterWebsiteUrl('Unknown Neighborhood Micro-Lot', 'javascript:alert(1)'),
    ).toBeNull();
    expect(
      lookupKnownRoasterWebsiteUrl('Custom Roaster', 'https://example-roaster.coffee/shop'),
    ).toBe('https://example-roaster.coffee/shop');

    const luxuryGesha = makeBag({
      id: 'bag-gesha',
      coffeeId: 'cid-gesha',
      roaster: 'DAK',
      name: 'Milky Cake',
      origin: 'Colombia',
      price: 52,
      bagWeightG: 250,
    });
    const mediocreExpensive = makeBag({
      id: 'bag-meh',
      coffeeId: 'cid-meh',
      roaster: 'Generic Mart',
      name: 'Stale Tin',
      origin: 'Brazil',
      price: 16,
      bagWeightG: 340,
    });

    const priceBags: PriceBagRecord[] = [
      {
        coffee: 'Monarch Espresso Blend',
        roaster: 'Onyx Coffee Lab',
        currency: '$',
        bagPrice: 19,
        bagSize: 340,
        sizeUnit: 'g',
        doseG: 18,
        date: '2026-12-19',
        kind: 'bag',
        roastDate: '2026-12-19',
        finished: false,
        finishedRaw: 'no',
        city: 'Rogers',
        state: 'AR',
        roastLevel: 'Medium-dark',
        rawExtra: {},
      },
    ];

    const tastings: TastingRecord[] = [
      makeTasting({
        id: 't-onyx',
        coffeeId: 'cid-bra-low',
        coffee: {
          ...makeTasting().coffee,
          roaster: 'Onyx Coffee Lab',
          coffeeName: 'Monarch Espresso Blend',
        },
        cva: { ...makeTasting().cva, totalScore: 90 },
      }),
      makeTasting({
        id: 't-dak',
        coffeeId: 'cid-gesha',
        coffee: {
          ...makeTasting().coffee,
          roaster: 'DAK',
          coffeeName: 'Milky Cake',
        },
        cva: { ...makeTasting().cva, totalScore: 93 },
      }),
      makeTasting({
        id: 't-meh',
        coffeeId: 'cid-meh',
        coffee: {
          ...makeTasting().coffee,
          roaster: 'Generic Mart',
          coffeeName: 'Stale Tin',
        },
        quick: {
          ...makeTasting().quick,
          ratingStars: 2.0,
          makeAgain: 'no',
          taste: 'notgood',
          symptom: 'stale',
        },
        cva: { ...makeTasting().cva, totalScore: 54 },
        dialIn: { symptom: 'stale', locked: false },
      }),
    ];

    const hall = computeJoyPerDollarHallOfFame({
      coffees: [brazilChocoLow, luxuryGesha, mediocreExpensive],
      priceBags,
      tastings,
      standardDoseG: 18,
    });

    expect(hall).toHaveLength(3);
    // Onyx ($19 / 340g * 18g = $1.01/cup, ~90 enjoyment) wins #1 Daily Steal Re-Buy!
    expect(hall[0]!.coffeeId).toBe('cid-bra-low');
    expect(hall[0]!.trueCostPerCup).toBeCloseTo(1.01, 2);
    expect(hall[0]!.verdictBadge).toBe('Daily Steal Re-Buy');
    expect(hall[0]!.roasterUrl).toBe('https://onyxcoffeelab.com');

    // DAK ($52 / 250g * 18g = $3.74/cup, ~93 enjoyment) ranks #2 Special-Occasion Splurge
    expect(hall[1]!.coffeeId).toBe('cid-gesha');
    expect(hall[1]!.trueCostPerCup).toBeCloseTo(3.74, 2);
    expect(hall[1]!.verdictBadge).toBe('Special-Occasion Splurge');
    expect(hall[1]!.roasterUrl).toBe('https://www.dakcoffeeroasters.com');

    // Disliked 54/100 bag NEVER outranks loved coffees despite cheaper cost-per-cup!
    expect(hall[2]!.coffeeId).toBe('cid-meh');
    expect(hall[2]!.verdictBadge).toBe('Skip Re-Order');
  });

  it('builds deduplicated Origin Country & Independent Café Passport stamps (excluding row==="home") and 1:1 physical mm calibration constants', () => {
    const baseShop: ShopDrinkRecord = {
      row: 'visit',
      date: '2026-12-10',
      shop: 'La Cabra Bakery',
      city: 'New York',
      region: 'NY',
      country: 'USA',
      drink: 'Hand Brew',
      menuName: 'Cardamom Bun & Hand Brew',
      hotOrIced: 'Hot',
      size: '10 oz',
      amount: '10',
      unit: 'oz',
      currency: '$',
      price: 7.5,
      overall: 'love',
      beans: 'Ethiopia Washed',
      orderAgain: 'yes',
      worthThePrice: 'yes',
      favorite: 'yes',
      notes: '',
      milk: 'none',
      extraShots: '0',
      flavor: '',
      howOrdered: 'in-person',
      strength: 'balanced',
      sweetness: 'balanced',
      rawExtra: {},
    };
    const shops: ShopDrinkRecord[] = [
      {
        ...baseShop,
        row: 'home',
        date: '2026-12-01',
        shop: 'Home Kitchen Seed',
        city: 'Anywhere',
        drink: 'Pour Over',
        menuName: 'Pour Over',
      },
      baseShop,
      {
        ...baseShop,
        date: '2026-12-24',
        drink: 'Flat White',
        menuName: 'Flat White',
      },
    ];

    const stamps = buildTastingPassportStamps({
      coffees: [ethiopiaPeak, brazilChocoLow, colombiaDecaf],
      tastings: [makeTasting({ coffeeId: 'cid-eth-peak' })],
      shopDrinks: shops,
    });

    const originCountries = stamps
      .filter((s) => s.kind === 'origin_country')
      .map((s) => s.country);
    expect(originCountries).toEqual(
      expect.arrayContaining(['Ethiopia', 'Brazil', 'Colombia']),
    );

    const cafeStamps = stamps.filter((s) => s.kind === 'independent_cafe');
    expect(cafeStamps).toHaveLength(1);
    expect(cafeStamps[0]!.title).toBe('La Cabra Bakery');
    expect(cafeStamps[0]!.count).toBe(2);
    expect(cafeStamps[0]!.firstDateIso).toBe('2026-12-10');
    expect(cafeStamps[0]!.latestDateIso).toBe('2026-12-24');

    // Physical 1:1 millimeter calibration standards
    expect(PHYSICAL_CALIBRATION_REFERENCES).toHaveLength(3);
    expect(PHYSICAL_CALIBRATION_REFERENCES[0]!.widthMm).toBe(24.26); // US Quarter
    expect(PHYSICAL_CALIBRATION_REFERENCES[1]!.widthMm).toBe(23.25); // 1 Euro
    expect(PHYSICAL_CALIBRATION_REFERENCES[2]!.widthMm).toBe(85.6); // ISO/IEC 7810 ID-1
    expect(PHYSICAL_GRIND_CLUSTER_BANDS.map((b) => b.targetD50Um)).toEqual([
      200, 450, 650, 950,
    ]);
    expect(computePhysicalPixelsPerMm(242.6, 'us_quarter')).toBeCloseTo(10.0, 3);
    expect(computePhysicalPixelsPerMm(856, 'id1_credit_card')).toBeCloseTo(
      10.0,
      3,
    );
  });
});

describe('Sprint 15.4 — Universal Cross-Grinder BTGOLD1: Gold Recipe Share Codec (All 30 Grinders)', () => {
  it('encodes compact CRC-verified BTGOLD1: share strings and translates targetGrindUm (D50 µm) across all 30 calibrated grinders', () => {
    expect(GRINDER_PROFILES.length).toBeGreaterThanOrEqual(30);

    const bag = makeBag({
      name: 'Milky Cake',
      roaster: 'DAK Coffee Roasters',
      origin: 'Colombia',
      roastLevel: 'light',
      process: 'thermal_shock',
      bagNotes: ['Cardamom', 'Pistachio', 'Vanilla Cake'],
    });
    const sourceRecipe = synthesizeBrewRecipe({
      coffee: bag,
      methodId: 'kalita',
      techniqueId: 'hoffmann',
      kalitaVariant: 'tsubame_185_copper',
      grinderId: 'timemore-s3',
      brewDate: '2026-12-30',
    });

    const payload = buildGoldRecipeSharePayloadFromRecipe(bag, sourceRecipe, {
      kalitaVariant: 'tsubame_185_copper',
    });
    const code = encodeGoldRecipeShareCode(payload);

    expect(code.startsWith(BTGOLD1_PREFIX)).toBe(true);
    expect(code).toMatch(/^BTGOLD1:[A-Za-z0-9_-]+$/);
    expect(code.length).toBeLessThan(850);

    // Round-trip translation across EVERY ONE of the 30 calibrated grinders!
    for (const grinder of GRINDER_PROFILES) {
      const decoded = decodeGoldRecipeShareCode(code, grinder.id);
      expect(decoded.valid).toBe(true);
      expect(decoded.payload?.coffeeName).toBe('Milky Cake');
      expect(decoded.payload?.roaster).toBe('DAK Coffee Roasters');
      expect(decoded.payload?.process).toBe('thermal_shock');
      expect(decoded.payload?.methodId).toBe('kalita');
      expect(decoded.payload?.techniqueId).toBe('hoffmann');
      expect(decoded.payload?.kalitaVariant).toBe('tsubame_185_copper');
      expect(decoded.payload?.targetGrindUm).toBe(payload.targetGrindUm);
      expect(decoded.payload?.pulses?.length).toBeGreaterThanOrEqual(5);
      expect(decoded.targetGrinderId).toBe(grinder.id);
      expect(decoded.targetGrinderName).toBe(grinder.name);
      expect(decoded.translatedSettingLabel).toBeTruthy();
      expect(
        Number.isFinite(decoded.translatedSettingNumber ?? Number.NaN),
      ).toBe(true);
      expect(decoded.translatedSettingNumber!).toBeGreaterThanOrEqual(
        grinder.minSetting,
      );
      expect(decoded.translatedSettingNumber!).toBeLessThanOrEqual(
        grinder.maxSetting,
      );
      expect(decoded.translatedMicrons!).toBeGreaterThanOrEqual(75);
      expect(decoded.translationNote).not.toMatch(EM_DASH_RE);
    }

    // Supports DiFluid Omni scoped optical D50 translation AND chat-wrapped paste strings
    const wrappedInChat = `Try my Gold recipe on your S3: \`${code}\``;
    const omniTranslated = decodeAndTranslateGoldRecipeShareCode(
      wrappedInChat,
      'timemore-s3',
      undefined,
      {
        grinderId: 'timemore-s3',
        dial: 'Dial 6.5',
        d50Um: 565,
      },
    );
    expect(omniTranslated.valid).toBe(true);
    expect(omniTranslated.targetGrinderId).toBe('timemore-s3');
    expect(omniTranslated.translatedSettingLabel).toMatch(/Dial \d+\.\d/);

    // Clamping test: fine 200 µm Espresso recipe translated onto filter-only Fellow Ode Gen 2
    const espCode = encodeGoldRecipeShareCode({
      coffeeName: 'Sweet Shop',
      roaster: 'Square Mile',
      methodId: 'espresso',
      doseG: 18,
      waterG: 38,
      tempF: 200,
      totalTimeS: 28,
      targetGrindUm: 200,
      sourceGrinderId: 'niche-zero',
      sourceGrinderName: 'Niche Zero',
      sourceSettingLabel: 'Setting 14',
    });
    const odeClamped = decodeGoldRecipeShareCode(espCode, 'fellow-ode-gen2');
    expect(odeClamped.valid).toBe(true);
    expect(odeClamped.clampedToGrinderRange).toBe(true);
    expect(odeClamped.translatedSettingLabel).toBe('Dial 1');
  });

  it('rejects tampered, truncated, or non-BTGOLD1 strings gracefully without throwing', () => {
    const goodCode = encodeGoldRecipeShareCode({
      coffeeName: 'Geometry',
      roaster: 'Onyx Coffee Lab',
      methodId: 'v60',
      doseG: 18,
      waterG: 288,
      tempF: 202,
      totalTimeS: 175,
      targetGrindUm: 640,
    });

    // Flip one payload character -> CRC-32 catches tamper!
    const lastChar = goodCode.slice(-1);
    const flipped =
      goodCode.slice(0, -1) + (lastChar === 'A' ? 'B' : 'A');
    const tampered = decodeGoldRecipeShareCode(flipped, 'comandante-c40');
    expect(tampered.valid).toBe(false);
    expect(tampered.error).toMatch(/checksum|Corrupted/i);

    expect(decodeGoldRecipeShareCode('').valid).toBe(false);
    expect(decodeGoldRecipeShareCode('NB1:wrong_prefix').valid).toBe(false);
    expect(decodeGoldRecipeShareCode('BTGOLD1:noperiod').valid).toBe(false);
    expect(decodeGoldRecipeShareCode('BTGOLD1:deadbeef.%%%').valid).toBe(false);
  });
});
