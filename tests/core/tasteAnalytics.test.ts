/**
 * Sprint 8 Core Unit & Real-Save Backtest Suite:
 *   - `src/core/analytics/tasteAnalytics.ts` (Workspace Filtering, Sensory Radars,
 *     9-Family Flavor Distributions, 2D Taste Balance Scatter, SCA Control Chart,
 *     Roast-Age Peak Curve, Bayesian Win-Rate Leaderboards, Café Passport)
 *   - `src/core/coffeeCatalogs.ts` & lossless `region` persistence across CSV/v6 saves.
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BAG_TASTING_NOTE_GROUPS,
  BAG_WEIGHT_PRESET_OPTIONS,
  BAG_WEIGHT_PRESETS_G,
  buildCoffeeShelf,
  buildRoastAgeAndProgressionAnalytics,
  buildSensoryRadarAndFamilies,
  buildTasteBalanceScatterAndControlDataset,
  buildWorkspaceTasteAnalytics,
  canonicalizeOriginCountry,
  COFFEE_ORIGIN_CATALOG,
  computeTastingEnjoyment0to100,
  createBlankCoffeeBagDraft,
  ELEVATION_PRESETS_M,
  exportHistoryCsv,
  exportSaveV6Json,
  filterAnalyticsWorkspace,
  findOriginCatalogEntry,
  getRegionsForOrigin,
  importSaveData,
  inferCountryFromRegion,
  matchNoteToFlavorFamilies,
  parseAiCoffeeReply,
  parseHistoryCsv,
  rankCoffeesForPicker,
  serializeHistoryCsv,
  SPECIALTY_VARIETAL_CATALOG,
  splitCombinedOriginAndRegion,
  type CoffeeBag,
  type ShopDrinkRecord,
  type TastingRecord,
} from '../../src/core';

function makeCoffee(overrides: Partial<CoffeeBag> = {}): CoffeeBag {
  return {
    id: 'bag-eth-1',
    coffeeId: 'cid-eth-1',
    roaster: 'Bright Roasters',
    name: 'Worka Sakaro',
    origin: 'Ethiopia',
    region: 'Gedeb',
    varietal: 'Heirloom',
    species: 'arabica',
    blend: false,
    roastLevel: 'light',
    process: 'washed',
    decaf: false,
    elevationClass: 'very_high',
    elevationM: 2100,
    roastDate: '2026-12-01',
    bagNotes: ['Jasmine', 'White Peach', 'Bergamot'],
    bagWeightG: 250,
    remainingG: 160,
    price: 23,
    currency: '$',
    ...overrides,
  };
}

function makeTasting(overrides: Partial<TastingRecord> = {}): TastingRecord {
  const base: TastingRecord = {
    id: 't-1',
    coffeeId: 'cid-eth-1',
    schemaVersion: '6.0',
    savedAt: '2026-12-15T09:00:00Z',
    cuppingDate: '2026-12-15',
    mode: 'single_cup',
    scoreKind: 'cva_affective',
    coffee: {
      roaster: 'Bright Roasters',
      coffeeName: 'Worka Sakaro',
      origin: 'Ethiopia',
      region: 'Gedeb',
      process: 'washed',
      processRaw: 'Washed',
      roastLevel: 'light',
      roastLevelRaw: 'Light',
      elevationClass: 'very_high',
      elevationClassRaw: 'Very high',
      elevationM: 2100,
      roastDate: '2026-12-01',
      daysSinceRoast: 14,
      varietal: 'Heirloom',
      bagNotesRaw: 'Jasmine, White Peach, Bergamot',
      decaf: false,
    },
    brew: {
      methodId: 'v60',
      methodRaw: 'Hario V60',
      techniqueId: 'standard',
      attempt: 1,
      doseG: 18,
      waterG: 300,
      ratio: 16.67,
      tempF: 203,
      grindTargetUm: 640,
      grindSetting: 'Click 22',
      tdsPct: 1.36,
      eyPct: 20.1,
    },
    quick: {
      ratingStars: 4.5,
      makeAgain: 'yes',
      smell: 'good',
      taste: 'good',
      aftertaste: 'good',
      acidity: 'good',
      sweetness: 'good',
      body: 'okay',
      flavorsLiked: ['Jasmine', 'Bergamot'],
      flavorsNotLiked: [],
      symptom: 'great',
    },
    cva: {
      fragrance: 8,
      aroma: 8,
      flavor: 8.5,
      aftertaste: 8,
      acidity: 8.5,
      sweetness: 8,
      body: 7.5,
      overall: 8.5,
      totalScore: 88.5,
      flavorWords: {
        fragranceAroma: ['Jasmine'],
        flavor: ['White Peach'],
        aftertaste: ['Black Tea'],
        acidity: ['Bergamot'],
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

describe('Specialty Coffee Geography & Choice Catalogs + Lossless Region Persistence', () => {
  it('provides 35+ coffee origins, 200+ producing regions, 38+ cultivars, and bidirectional region <-> country inference', () => {
    expect(COFFEE_ORIGIN_CATALOG.length).toBeGreaterThanOrEqual(35);
    const totalRegions = COFFEE_ORIGIN_CATALOG.reduce(
      (sum, o) => sum + o.regions.length,
      0,
    );
    expect(totalRegions).toBeGreaterThanOrEqual(200);
    expect(SPECIALTY_VARIETAL_CATALOG.length).toBeGreaterThanOrEqual(38);
    expect(BAG_WEIGHT_PRESETS_G).toEqual([
      100, 150, 200, 250, 300, 310, 340, 454, 1000, 2268,
    ]);
    expect(BAG_WEIGHT_PRESET_OPTIONS.length).toBe(10);
    expect(ELEVATION_PRESETS_M.length).toBeGreaterThanOrEqual(7);
    expect(BAG_TASTING_NOTE_GROUPS.length).toBe(9);

    expect(findOriginCatalogEntry('columbia')?.country).toBe('Colombia');
    expect(canonicalizeOriginCountry('Columbia')).toBe('Colombia');
    expect(canonicalizeOriginCountry('COSTA RICA')).toBe('Costa Rica');
    expect(
      splitCombinedOriginAndRegion('COSTA RICA SANTA ELENA ESTATE'),
    ).toEqual({
      country: 'Costa Rica',
      region: 'Santa Elena Estate',
    });
    expect(splitCombinedOriginAndRegion('El Salvador | Don Jaime')).toEqual({
      country: 'El Salvador',
      region: 'Don Jaime',
    });
    expect(getRegionsForOrigin('Ethiopia')).toContain('Yirgacheffe');
    expect(inferCountryFromRegion('Huila')).toBe('Colombia');
    expect(inferCountryFromRegion('Narino')).toBe('Colombia');
    expect(inferCountryFromRegion('Yirgacheffe')).toBe('Ethiopia');
    expect(inferCountryFromRegion('Da Lat')).toBe('Vietnam');
    expect(inferCountryFromRegion('Tarrazu')).toBe('Costa Rica');

    expect(splitCombinedOriginAndRegion('Colombia, Huila')).toEqual({
      country: 'Colombia',
      region: 'Huila',
    });
    expect(splitCombinedOriginAndRegion('Ethiopia - Yirgacheffe')).toEqual({
      country: 'Ethiopia',
      region: 'Yirgacheffe',
    });
    // Multi-country blend must NOT be mis-split as Country + Region!
    expect(splitCombinedOriginAndRegion('Ethiopia, Colombia')).toBeNull();

    const blank = createBlankCoffeeBagDraft();
    expect(blank.name).toBe('');
    expect(blank.region).toBe('');
    expect(blank.roastLevel).toBe('unknown');
  });

  it('auto-splits combined Origin + Region in parseAiCoffeeReply and persists region losslessly across History CSV & v6 JSON', () => {
    const parsed = parseAiCoffeeReply(
      [
        'Roaster: Sey Coffee',
        'Coffee Name: El Paraiso',
        'Origin: Colombia, Cauca',
        'Process: Washed',
        'Roast Level: Light',
      ].join('\n'),
    );
    expect(parsed.bag.origin).toBe('Colombia');
    expect(parsed.bag.region).toBe('Cauca');

    // Region-only input infers canonical country automatically
    const regionOnly = parseAiCoffeeReply(
      [
        'Roaster: Onyx',
        'Coffee Name: Worka',
        'Region: Yirgacheffe',
        'Process: Natural',
        'Roast Level: Light',
      ].join('\n'),
    );
    expect(regionOnly.bag.origin).toBe('Ethiopia');
    expect(regionOnly.bag.region).toBe('Yirgacheffe');

    // Round-trip new tasting with region via History CSV (stored in setup_json without altering 129 canonical headers!)
    const t = makeTasting({
      coffee: {
        ...makeTasting().coffee,
        origin: 'Colombia',
        region: 'Nariño',
      },
    });
    const csv = serializeHistoryCsv([t]);
    const reParsed = parseHistoryCsv(csv);
    expect(reParsed.headers.length).toBe(129);
    expect(reParsed.tastings[0]?.coffee.origin).toBe('Colombia');
    expect(reParsed.tastings[0]?.coffee.region).toBe('Nariño');

    const shelf = buildCoffeeShelf(reParsed.tastings, []);
    expect(shelf[0]?.region).toBe('Nariño');

    // Picker searches by region (including diacritic-stripped "narino")
    const picked = rankCoffeesForPicker(shelf, reParsed.tastings, {
      query: 'narino',
    });
    expect(picked.matchedCount).toBe(1);
  });
});

describe('Taste Analytics Engine (Sprint 9 Chart View-Models)', () => {
  it('handles 0-brew empty workspaces cleanly with zero NaN across all sub-models', () => {
    const empty = buildWorkspaceTasteAnalytics({
      coffees: [],
      tastings: [],
      shopDrinks: [],
    });
    expect(empty.filteredBagCount).toBe(0);
    expect(empty.filteredTastingCount).toBe(0);
    expect(empty.sensory.cvaAxes).toHaveLength(7);
    expect(empty.sensory.cvaAxes.every((a) => a.score0to100 === 0)).toBe(true);
    expect(empty.sensory.flavorFamilies).toHaveLength(9);
    expect(empty.sensory.currentBagOverlay).toBeNull();
    expect(empty.balanceAndControl.idealZoneSummary.hitRatePct).toBe(0);
    expect(empty.progression.empiricalPeakWindow).toBeNull();
    expect(empty.progression.cafePassport.totalDrinks).toBe(0);
  });

  it('computes sensory radars, 9-family distributions, 2D taste balance, control zones, roast-age curves, and cafe passport accurately', () => {
    const bag1 = makeCoffee();
    const bag2 = makeCoffee({
      id: 'bag-col-2',
      coffeeId: 'cid-col-2',
      roaster: 'Velvet Roasters',
      name: 'Finca Las Flores',
      origin: 'Colombia',
      region: 'Huila',
      process: 'anaerobic',
      roastLevel: 'medium_light',
      bagNotes: ['Dark Chocolate', 'Red Wine', 'Strawberry'],
    });

    const t1 = makeTasting({
      id: 't-try-1',
      cuppingDate: '2026-12-04',
      coffee: { ...makeTasting().coffee, daysSinceRoast: 3 },
      brew: {
        ...makeTasting().brew,
        attempt: 1,
        grindTargetUm: 710,
        tdsPct: undefined,
        eyPct: undefined,
      },
      quick: {
        ...makeTasting().quick,
        ratingStars: 3.0,
        symptom: 'sour',
        flavorsLiked: ['Bergamot'],
        flavorsNotLiked: ['Grassy'],
      },
      cva: { ...makeTasting().cva, totalScore: 78 },
      dialIn: { symptom: 'sour', locked: false },
    });

    const t2 = makeTasting({
      id: 't-try-2',
      cuppingDate: '2026-12-16',
      coffee: { ...makeTasting().coffee, daysSinceRoast: 15 },
      brew: { ...makeTasting().brew, attempt: 2, grindTargetUm: 640 },
    });

    const t3 = makeTasting({
      id: 't-col-1',
      coffeeId: 'cid-col-2',
      cuppingDate: '2026-12-20',
      scoreKind: 'quick',
      coffee: {
        ...makeTasting().coffee,
        roaster: 'Velvet Roasters',
        coffeeName: 'Finca Las Flores',
        origin: 'Colombia',
        region: 'Huila',
        process: 'anaerobic',
        roastLevel: 'medium_light',
        daysSinceRoast: 19,
        bagNotesRaw: 'Dark Chocolate, Red Wine, Strawberry',
      },
      brew: {
        ...makeTasting().brew,
        methodId: 'press',
        methodRaw: 'French Press',
        ratio: 15,
        tdsPct: 1.4,
        eyPct: undefined,
      },
      quick: {
        ratingStars: 4.8,
        makeAgain: 'yes',
        flavorsLiked: ['Dark Chocolate', 'Strawberry', 'Red Wine'],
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
    });

    const shopDrinks: ShopDrinkRecord[] = [
      {
        row: '1',
        date: '2026-12-18',
        shop: 'Sunlit Espresso Bar',
        city: 'Seattle',
        region: 'WA',
        country: 'USA',
        drink: 'Cortado',
        menuName: 'Gibraltar Cortado',
        hotOrIced: 'Hot',
        size: '4.5 oz',
        amount: '4.5',
        unit: 'oz',
        currency: '$',
        price: 5.25,
        overall: 'great',
        beans: 'Ethiopia Guji',
        orderAgain: 'yes',
        worthThePrice: 'yes',
        favorite: 'yes',
        notes: 'Silky',
        milk: 'Whole',
        extraShots: '',
        flavor: '',
        howOrdered: '',
        strength: '',
        sweetness: '',
        rawExtra: {},
      },
    ];

    expect(matchNoteToFlavorFamilies('Jasmine')).toContain('floral');
    expect(computeTastingEnjoyment0to100(t2)).toBeGreaterThan(
      computeTastingEnjoyment0to100(t1),
    );

    const scopedHuila = filterAnalyticsWorkspace(
      { coffees: [bag1, bag2], tastings: [t1, t2, t3], shopDrinks },
      { origin: 'Huila' },
    );
    expect(scopedHuila.coffees).toHaveLength(1);
    expect(scopedHuila.tastings).toHaveLength(1);

    const sensory = buildSensoryRadarAndFamilies([bag1, bag2], [t1, t2, t3], {
      coffeeId: 'bag-eth-1',
    });
    expect(sensory.totalTastings).toBe(2);
    expect(
      sensory.cvaAxes.every((a) => a.score0to100 >= 0 && a.score0to100 <= 100),
    ).toBe(true);
    expect(sensory.currentBagOverlay).not.toBeNull();
    expect(sensory.currentBagOverlay!.alignmentScorePct).toBeGreaterThanOrEqual(
      40,
    );

    const bc = buildTasteBalanceScatterAndControlDataset(
      [bag1, bag2],
      [t1, t2, t3],
    );
    expect(bc.balancePoints).toHaveLength(3);
    const sourPt = bc.balancePoints.find((p) => p.tastingId === 't-try-1')!;
    expect(sourPt.extractionX).toBeLessThan(-0.4);
    expect(bc.idealZoneSummary.measuredCount).toBe(2);
    expect(bc.idealZoneSummary.modeledCount).toBe(1);
    expect(bc.idealZoneSummary.inIdealCount).toBeGreaterThanOrEqual(2);

    const prog = buildRoastAgeAndProgressionAnalytics(
      [bag1, bag2],
      [t1, t2, t3],
      shopDrinks,
    );
    expect(prog.empiricalPeakWindow).not.toBeNull();
    expect(prog.empiricalPeakWindow!.bucketId).toBe('15_28d');
    const ethSeries = prog.dialInSeries.find(
      (s) => s.coffeeId === 'bag-eth-1',
    )!;
    expect(ethSeries.attemptCount).toBe(2);
    expect(ethSeries.scoreDeltaFirstToBest).toBeGreaterThan(5);
    expect(ethSeries.grindConvergenceSpanUm).toBe(70);
    expect(prog.originLeaderboard.length).toBe(2);
    expect(prog.cafePassport.totalDrinks).toBe(1);
    expect(prog.cafePassport.totalSpend).toBe(5.25);
  });

  it('runs deterministically across the real 25-coffee user save fixture when present with 0 NaN and 100% byte-identical re-export', () => {
    const fixturePath = path.resolve(
      process.cwd(),
      '.local-fixtures/user-save-v6.json',
    );
    if (
      process.env['CI_SKIP_LOCAL_FIXTURES'] === '1' ||
      !fs.existsSync(fixturePath)
    ) {
      return;
    }
    const rawJson = fs.readFileSync(fixturePath, 'utf8');
    const snapshot = importSaveData(rawJson);

    const analytics = buildWorkspaceTasteAnalytics({
      coffees: snapshot.coffees,
      tastings: snapshot.tastings,
      shopDrinks: snapshot.shopDrinks,
    });

    expect(analytics.filteredBagCount).toBe(snapshot.coffees.length);
    expect(analytics.filteredTastingCount).toBe(snapshot.tastings.length);
    for (const axis of analytics.sensory.cvaAxes) {
      expect(Number.isFinite(axis.score0to100)).toBe(true);
    }
    for (const pt of analytics.balanceAndControl.controlPoints) {
      expect(Number.isFinite(pt.tdsPct)).toBe(true);
      expect(Number.isFinite(pt.eyPct)).toBe(true);
    }

    // Verify BT-105 canonical origin grouping (zero duplicate "Columbia" or unsplit estate origins)
    const leaderboardLabels = analytics.progression.originLeaderboard.map(
      (e) => e.label.toLowerCase(),
    );
    expect(leaderboardLabels).not.toContain('columbia');

    // Re-export round-trip must stay 100% byte-identical!
    const v6Pass1 = exportSaveV6Json(snapshot);
    const reimported = importSaveData(v6Pass1);
    const v6Pass2 = exportSaveV6Json(reimported);
    expect(v6Pass2).toBe(v6Pass1);
    expect(exportHistoryCsv(reimported)).toBe(exportHistoryCsv(snapshot));
  });
});
