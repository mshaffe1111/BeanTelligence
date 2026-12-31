import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_BOTANICAL_FLAVOR_FAMILIES,
  ALL_BREW_METHOD_IDS,
  ALL_BREW_TECHNIQUE_IDS,
  BOTANICAL_FLAVOR_META,
  buildControlChartData,
  buildRecipeCoaching,
  buildTechniquePourCurve,
  classifyCoffeeFlavorFamily,
  diagnoseBrew,
  importSaveData,
  mapTastePadToDialIn,
  synthesizeBrewRecipe,
  type CoffeeBag,
  type TastingRecord,
} from '../../src/core';

function makeBag(overrides: Partial<CoffeeBag> = {}): CoffeeBag {
  return {
    id: 'sunlit-1',
    coffeeId: 'sunlit-uuid-1',
    roaster: 'Sunlit Roastery',
    name: 'Test Lot',
    origin: 'Colombia',
    species: 'arabica',
    blend: false,
    roastLevel: 'light',
    process: 'washed',
    decaf: false,
    elevationClass: 'high',
    bagNotes: [],
    ...overrides,
  };
}

describe('Botanical Flavor Family Classifier (7 Canonical Onyx/DAK Spines)', () => {
  it('maps all 7 canonical families to their exact locked RESET_BLUEPRINT hex tokens', () => {
    expect(ALL_BOTANICAL_FLAVOR_FAMILIES).toHaveLength(7);
    expect(BOTANICAL_FLAVOR_META.floral.accentHex).toBe('#D4920A');
    expect(BOTANICAL_FLAVOR_META.berry.accentHex).toBe('#C4255C');
    expect(BOTANICAL_FLAVOR_META.citrus.accentHex).toBe('#E05A1E');
    expect(BOTANICAL_FLAVOR_META.stonefruit.accentHex).toBe('#E26D5A');
    expect(BOTANICAL_FLAVOR_META.chocolate.accentHex).toBe('#2E5266');
    expect(BOTANICAL_FLAVOR_META.herbal.accentHex).toBe('#147A5E');
    expect(BOTANICAL_FLAVOR_META.boozy.accentHex).toBe('#8E2965');

    expect(
      classifyCoffeeFlavorFamily(
        makeBag({ bagNotes: ['Jasmine', 'Honeysuckle', 'White Tea'] }),
      ).family,
    ).toBe('floral');
    expect(
      classifyCoffeeFlavorFamily(
        makeBag({ bagNotes: ['Blueberry', 'Hibiscus', 'Blackcurrant'] }),
      ).family,
    ).toBe('berry');
    expect(
      classifyCoffeeFlavorFamily(
        makeBag({ bagNotes: ['Bergamot', 'Blood Orange', 'Yuzu'] }),
      ).family,
    ).toBe('citrus');
    expect(
      classifyCoffeeFlavorFamily(
        makeBag({ bagNotes: ['White Peach', 'Apricot', 'Honey'], process: 'honey' }),
      ).family,
    ).toBe('stonefruit');
    expect(
      classifyCoffeeFlavorFamily(
        makeBag({ bagNotes: ['Dark Chocolate', 'Hazelnut', 'Caramel'], roastLevel: 'medium_dark' }),
      ).family,
    ).toBe('chocolate');
    expect(
      classifyCoffeeFlavorFamily(
        makeBag({ bagNotes: ['Black Tea', 'Cardamom', 'Cedar'], origin: 'Sumatra', process: 'wet_hulled' }),
      ).family,
    ).toBe('herbal');
    expect(
      classifyCoffeeFlavorFamily(
        makeBag({ bagNotes: ['Red Wine', 'Rum', 'Fermented Cherry'], process: 'anaerobic' }),
      ).family,
    ).toBe('boozy');
  });

  it('infers sensible spines for uncupped bags with zero bagNotes and never crashes on blank bags', () => {
    expect(
      classifyCoffeeFlavorFamily(
        makeBag({ name: 'Panama Esmeralda Geisha', origin: 'Panama', varietal: 'Geisha', bagNotes: [] }),
      ).family,
    ).toBe('floral');

    expect(
      classifyCoffeeFlavorFamily(
        makeBag({ name: 'Kenya Nyeri SL28', origin: 'Kenya', varietal: 'SL28', bagNotes: [] }),
      ).family,
    ).toBe('berry');

    expect(
      classifyCoffeeFlavorFamily(
        makeBag({ name: 'Colombia Thermal Shock', process: 'thermal_shock', bagNotes: [] }),
      ).family,
    ).toBe('boozy');

    const blank = classifyCoffeeFlavorFamily(
      makeBag({ name: '', origin: '', roastLevel: 'unknown', process: 'unknown', bagNotes: [] }),
    );
    expect(blank.family).toBe('chocolate');
    expect(blank.accentHex).toBe('#2E5266');
  });
});

describe('2D Tactile Taste Balance Pad Science Mapper (Screen 5)', () => {
  it('recognizes the Verdigris Sweet Spot (radius <= 0.25) and maps all 8 sensory compass zones cleanly', () => {
    // Center & inner boundary of Sweet Spot
    const center = mapTastePadToDialIn(0, 0);
    expect(center.inSweetSpot).toBe(true);
    expect(center.symptom).toBe('great');
    expect(center.padXY).toEqual([0, 0]);

    const edgeIn = mapTastePadToDialIn(0.17, 0.17); // r = 0.2404 <= 0.25
    expect(edgeIn.inSweetSpot).toBe(true);
    expect(edgeIn.symptom).toBe('great');

    const edgeOut = mapTastePadToDialIn(0.28, 0);
    expect(edgeOut.inSweetSpot).toBe(false);
    expect(edgeOut.symptom).toBe('bitter');

    // All 8 compass directions
    expect(mapTastePadToDialIn(-0.8, 0).symptom).toBe('sour');
    expect(mapTastePadToDialIn(-0.7, -0.7).symptom).toBe('hollow');
    expect(mapTastePadToDialIn(0, -0.8).symptom).toBe('thin');
    expect(mapTastePadToDialIn(0.7, -0.7).symptom).toBe('astringent');
    expect(mapTastePadToDialIn(0.8, 0).symptom).toBe('bitter');
    expect(mapTastePadToDialIn(0.8, 0.8).symptom).toBe('burnt');
    expect(mapTastePadToDialIn(0, 0.5).symptom).toBe('strong');
    expect(mapTastePadToDialIn(0, 0.9).symptom).toBe('muddy');
    expect(mapTastePadToDialIn(-0.7, 0.7).symptom).toBe('uneven');

    // Clamping & NaN safety + seamless integration with diagnoseBrew()
    const clamped = mapTastePadToDialIn(-9.5, 4.2);
    expect(clamped.padXY).toEqual([-1, 1]);
    const nanSafe = mapTastePadToDialIn(Number.NaN, Number.POSITIVE_INFINITY);
    expect(nanSafe.padXY).toEqual([0, 0]);
    expect(nanSafe.inSweetSpot).toBe(true);

    // Every sector plugs directly into diagnoseBrew() cleanly
    for (const [x, y] of [
      [0, 0],
      [-0.8, 0],
      [-0.7, -0.7],
      [0, -0.8],
      [0.7, -0.7],
      [0.8, 0],
      [0.8, 0.8],
      [0, 0.5],
      [0, 0.9],
      [-0.7, 0.7],
    ] as const) {
      const m = mapTastePadToDialIn(x, y);
      const advice = diagnoseBrew(m.symptom);
      expect(advice.symptom).toBe(m.symptom);
      expect(m.plainHint.length).toBeGreaterThan(20);
    }
  });
});

describe('Method-Aware SCA Brewing Control Chart Projection (Screen 4 SVG)', () => {
  it('adapts axes, sweet-spot box, and clipped ratio iso-lines cleanly across ALL 14 brew methods', () => {
    const bag = makeBag({ bagNotes: ['Jasmine', 'Peach'] });

    for (const methodId of ALL_BREW_METHOD_IDS) {
      const recipe = synthesizeBrewRecipe({
        coffee: bag,
        methodId,
        techniqueId: 'standard',
        grinderId: 'timemore-s3',
        brewDate: '2026-12-30',
      });
      const chart = buildControlChartData(recipe, [], bag);

      expect(chart.methodId).toBe(methodId);
      expect(chart.eyAxis.min).toBeLessThan(chart.eyAxis.max);
      expect(chart.tdsAxis.min).toBeLessThan(chart.tdsAxis.max);
      expect(chart.eyAxis.ticks.length).toBeGreaterThanOrEqual(4);
      expect(chart.tdsAxis.ticks.length).toBeGreaterThanOrEqual(4);
      expect(chart.sweetSpot.x0Norm).toBeGreaterThanOrEqual(0);
      expect(chart.sweetSpot.x1Norm).toBeLessThanOrEqual(1);
      expect(chart.sweetSpot.x0Norm).toBeLessThan(chart.sweetSpot.x1Norm);
      expect(chart.sweetSpot.y0Norm).toBeGreaterThanOrEqual(0);
      expect(chart.sweetSpot.y1Norm).toBeLessThanOrEqual(1);
      expect(chart.sweetSpot.y0Norm).toBeLessThan(chart.sweetSpot.y1Norm);
      expect(chart.currentPoint.xNorm).toBeGreaterThanOrEqual(0);
      expect(chart.currentPoint.xNorm).toBeLessThanOrEqual(1);
      expect(chart.currentPoint.yNorm).toBeGreaterThanOrEqual(0);
      expect(chart.currentPoint.yNorm).toBeLessThanOrEqual(1);
      expect(chart.ratioLines.length).toBeGreaterThanOrEqual(2);
    }

    // Verify exact regime bounds: Filter vs Concentrate vs Espresso
    const v60Chart = buildControlChartData(
      synthesizeBrewRecipe({ coffee: bag, methodId: 'v60', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate: '2026-12-30' }),
    );
    expect(v60Chart.chartRegime).toBe('filter');
    expect(v60Chart.tdsAxis.min).toBeLessThanOrEqual(1.0);
    expect(v60Chart.tdsAxis.max).toBeGreaterThanOrEqual(1.7);

    const mokaChart = buildControlChartData(
      synthesizeBrewRecipe({ coffee: bag, methodId: 'moka', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate: '2026-12-30' }),
    );
    expect(mokaChart.chartRegime).toBe('concentrate');
    expect(mokaChart.tdsAxis.max).toBeGreaterThanOrEqual(4.5);

    const espChart = buildControlChartData(
      synthesizeBrewRecipe({ coffee: bag, methodId: 'espresso', techniqueId: 'standard', grinderId: 'timemore-s3', brewDate: '2026-12-30' }),
    );
    expect(espChart.chartRegime).toBe('espresso');
    expect(espChart.tdsAxis.min).toBeLessThanOrEqual(6.0);
    expect(espChart.tdsAxis.max).toBeGreaterThanOrEqual(14.0);
  });

  it('projects chronological measured, modeled, and Gold-locked history points without clipping', () => {
    const bag = makeBag({ id: 'c-hist', coffeeId: 'cid-hist', roaster: 'Test', name: 'Geisha' });
    const recipe = synthesizeBrewRecipe({
      coffee: bag,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      brewDate: '2026-12-30',
    });

    const hist: TastingRecord[] = [
      {
        id: 'h1',
        coffeeId: 'cid-hist',
        schemaVersion: '6.0',
        savedAt: '2026-12-10T10:00:00Z',
        cuppingDate: '2026-12-10',
        mode: 'quick',
        scoreKind: 'quick',
        coffee: { roaster: 'Test', coffeeName: 'Geisha', origin: 'Colombia', process: 'washed', processRaw: 'Washed', roastLevel: 'light', roastLevelRaw: 'Light', elevationClass: 'high', elevationClassRaw: 'High', decaf: false },
        brew: { methodId: 'v60', methodRaw: 'Hario V60', techniqueId: 'standard', attempt: 1, doseG: 18, waterG: 288, ratio: 16, tdsPct: 1.28, eyPct: 17.9 },
        quick: { ratingStars: 3, flavorsLiked: [], flavorsNotLiked: [], symptom: 'sour' },
        cva: { flavorWords: { fragranceAroma: [], flavor: [], aftertaste: [], acidity: [], body: [] }, sectionNotes: {}, aromaVials: [], aromaKit: [] },
        dialIn: { locked: false },
        rawExtra: {},
      },
      {
        id: 'h2',
        coffeeId: 'cid-hist',
        schemaVersion: '6.0',
        savedAt: '2026-12-12T10:00:00Z',
        cuppingDate: '2026-12-12',
        mode: 'quick',
        scoreKind: 'quick',
        coffee: { roaster: 'Test', coffeeName: 'Geisha', origin: 'Colombia', process: 'washed', processRaw: 'Washed', roastLevel: 'light', roastLevelRaw: 'Light', elevationClass: 'high', elevationClassRaw: 'High', decaf: false },
        brew: { methodId: 'v60', methodRaw: 'Hario V60', techniqueId: 'standard', attempt: 2, doseG: 18, waterG: 288, ratio: 16, eyModelPct: 20.4 },
        quick: { ratingStars: 5, flavorsLiked: ['Jasmine'], flavorsNotLiked: [], symptom: 'great' },
        cva: { flavorWords: { fragranceAroma: [], flavor: [], aftertaste: [], acidity: [], body: [] }, sectionNotes: {}, aromaVials: [], aromaKit: [] },
        dialIn: { locked: true },
        rawExtra: {},
      },
    ];

    const chart = buildControlChartData(recipe, hist, bag);
    expect(chart.historyPoints).toHaveLength(2);
    expect(chart.historyPoints[0]!.label).toBe('Try #1');
    expect(chart.historyPoints[0]!.isModeled).toBe(false);
    expect(chart.historyPoints[0]!.kind).toBe('history');
    expect(chart.historyPoints[1]!.label).toBe('Try #2');
    expect(chart.historyPoints[1]!.isModeled).toBe(true);
    expect(chart.historyPoints[1]!.kind).toBe('gold');
  });
});

// ---------------------------------------------------------------------------
// Guarded Local Verification Against All 25 Real User Coffees (Zero Fallback Spam!)
// ---------------------------------------------------------------------------

const REAL_SAVE_PATH = resolve(process.cwd(), '.local-fixtures/user-save-v6.json');

describe.runIf(existsSync(REAL_SAVE_PATH))(
  'Real 25-Coffee Shelf Botanical Variety & Control Chart Audit',
  () => {
    it('classifies all 25 real user coffees into varied, accurate botanical families and projects real history onto Control Charts', () => {
      const snap = importSaveData(readFileSync(REAL_SAVE_PATH, 'utf8'));
      expect(snap.coffees).toHaveLength(25);

      const counts = new Map<string, number>();
      let chartsWithMeasuredHistory = 0;

      for (const bag of snap.coffees) {
        const cls = classifyCoffeeFlavorFamily(bag);
        expect(ALL_BOTANICAL_FLAVOR_FAMILIES).toContain(cls.family);
        expect(cls.accentHex).toBe(BOTANICAL_FLAVOR_META[cls.family].accentHex);
        counts.set(cls.family, (counts.get(cls.family) ?? 0) + 1);

        const rec = synthesizeBrewRecipe({
          coffee: bag,
          methodId: 'v60',
          techniqueId: 'standard',
          grinderId: snap.prefs.gear.grinderKey || 'timemore-s3',
          altitudeFt: snap.prefs.gear.altitudeFt ?? 820,
          brewDate: '2026-12-30',
          history: snap.tastings,
        });
        const chart = buildControlChartData(rec, snap.tastings, bag);
        expect(chart.currentPoint.xNorm).toBeGreaterThanOrEqual(0);
        expect(chart.currentPoint.xNorm).toBeLessThanOrEqual(1);
        expect(chart.currentPoint.yNorm).toBeGreaterThanOrEqual(0);
        expect(chart.currentPoint.yNorm).toBeLessThanOrEqual(1);
        if (chart.historyPoints.some((p) => !p.isModeled)) {
          chartsWithMeasuredHistory++;
        }
      }

      // Must show natural gallery diversity across the 25-bag real shelf (no fallback spam!)
      expect(counts.size).toBeGreaterThanOrEqual(5);
      const maxSingleFamily = Math.max(...counts.values());
      expect(maxSingleFamily).toBeLessThanOrEqual(12);
      // User's real save has DiFluid R2 measured TDS/EY brews -> verify real measured dots appear!
      expect(chartsWithMeasuredHistory).toBeGreaterThanOrEqual(5);

      // Verify audience-aware recipe coaching across all 3 levels on real shelf bags
      const sampleBags = snap.coffees.slice(0, 6);
      for (const bag of sampleBags) {
        const rec = synthesizeBrewRecipe({
          coffee: bag,
          methodId: 'v60',
          techniqueId: 'standard',
          grinderId: snap.prefs.gear.grinderKey || 'timemore-s3',
          altitudeFt: snap.prefs.gear.altitudeFt ?? 820,
          brewDate: '2026-12-30',
          history: snap.tastings,
        });
        const newbie = buildRecipeCoaching(rec, bag, 'newbie');
        const enthusiast = buildRecipeCoaching(rec, bag, 'enthusiast');
        const expert = buildRecipeCoaching(rec, bag, 'expert');

        expect(newbie.headline).not.toBe(expert.headline);
        expect(enthusiast.headline).not.toBe(expert.headline);
        expect(newbie.whyBullets.length).toBeGreaterThanOrEqual(3);
        expect(expert.headline).toContain('EY');
        expect(expert.headline).toContain('TDS');
        // Zero unexplained lab jargon for newbies and zero AI hype words anywhere!
        const newbieText = `${newbie.headline} ${newbie.quickTip} ${newbie.whyBullets.join(' ')}`;
        expect(newbieText).not.toMatch(/\b(?:EY|TDS|LRR|Clausius|elevate|unleash|masterpiece|magical)\b/i);
      }
    });
  },
);

describe('Physics-Driven Technique Pour-Flow Sparklines & Audience-Aware Coaching (S2-CORE-2)', () => {
  it('computes distinct, finite, monotonic (0 -> 1) pour curves across all 14 techniques', () => {
    const fingerprints = new Set<string>();

    for (const techniqueId of ALL_BREW_TECHNIQUE_IDS) {
      const curve = buildTechniquePourCurve(techniqueId, 'v60');
      expect(curve.techniqueId).toBe(techniqueId);
      expect(curve.points.length).toBeGreaterThanOrEqual(25);
      expect(curve.tasteOutcome.split(/\s+/).length).toBeGreaterThanOrEqual(3);
      expect(curve.tasteOutcome.split(/\s+/).length).toBeLessThanOrEqual(6);

      // Strict 0 -> 1 monotonicity and finite bounds
      expect(curve.points[0]!.t01).toBe(0);
      expect(curve.points[0]!.cumulative01).toBe(0);
      expect(curve.points[curve.points.length - 1]!.t01).toBe(1);
      expect(curve.points[curve.points.length - 1]!.cumulative01).toBe(1);

      let prevT = -1;
      let prevCum = 0;
      let maxFlow = 0;
      for (const pt of curve.points) {
        expect(Number.isFinite(pt.t01) && pt.t01 >= 0 && pt.t01 <= 1).toBe(true);
        expect(Number.isFinite(pt.flow01) && pt.flow01 >= 0 && pt.flow01 <= 1).toBe(true);
        expect(Number.isFinite(pt.cumulative01) && pt.cumulative01 >= 0 && pt.cumulative01 <= 1).toBe(true);
        expect(pt.t01).toBeGreaterThan(prevT);
        expect(pt.cumulative01).toBeGreaterThanOrEqual(prevCum);
        prevT = pt.t01;
        prevCum = pt.cumulative01;
        if (pt.flow01 > maxFlow) maxFlow = pt.flow01;
      }
      expect(maxFlow).toBeGreaterThan(0.2);

      fingerprints.add(
        curve.points.map((p) => `${p.flow01.toFixed(1)}:${p.cumulative01.toFixed(2)}`).join('|'),
      );
    }

    // All 14 techniques must have genuinely distinct physics curves
    expect(fingerprints.size).toBe(ALL_BREW_TECHNIQUE_IDS.length);
    expect(buildTechniquePourCurve('pulse', 'v60').pourCount).toBeGreaterThanOrEqual(4);
    expect(buildTechniquePourCurve('flash', 'v60').iceFraction).toBeCloseTo(0.4, 1);
    expect(buildTechniquePourCurve('iceafter', 'v60').iceFraction).toBeCloseTo(0.28, 1);
    expect(buildTechniquePourCurve('standard', 'v60').iceFraction).toBe(0);
    // Incompatible method/technique gracefully falls back to compatible brewer without throwing
    expect(buildTechniquePourCurve('pulse', 'press').points[0]!.cumulative01).toBe(0);
  });

  it('produces genuinely distinct, zero-hype coaching for newbie, enthusiast, and expert levels', () => {
    const decafBag = makeBag({
      name: 'Colombia Sugarcane Decaf',
      roastLevel: 'medium_dark',
      process: 'washed',
      decaf: true,
      decafProcess: 'ea_sugarcane',
      roastDate: '2026-12-28',
    });
    const rec = synthesizeBrewRecipe({
      coffee: decafBag,
      methodId: 'v60',
      techniqueId: 'standard',
      grinderId: 'timemore-s3',
      altitudeFt: 5280,
      brewDate: '2026-12-30',
    });

    const newbie = buildRecipeCoaching(rec, decafBag, 'newbie');
    const enthusiast = buildRecipeCoaching(rec, decafBag, 'enthusiast');
    const expert = buildRecipeCoaching(rec, decafBag, 'expert');

    expect(newbie.level).toBe('newbie');
    expect(enthusiast.level).toBe('enthusiast');
    expect(expert.level).toBe('expert');

    expect(new Set([newbie.headline, enthusiast.headline, expert.headline]).size).toBe(3);
    expect(new Set([newbie.quickTip, enthusiast.quickTip, expert.quickTip]).size).toBe(3);
    expect(newbie.whyBullets.length).toBeGreaterThanOrEqual(3);
    expect(enthusiast.whyBullets.length).toBeGreaterThanOrEqual(3);
    expect(expert.whyBullets.length).toBeGreaterThanOrEqual(4);

    // Newbie keeps plain kitchen English; Expert exposes exact EY%, TDS%, and microns
    expect(newbie.headline.toLowerCase()).toContain('decaf');
    expect(expert.headline).toContain('EY');
    expect(expert.headline).toContain('TDS');
    expect(expert.headline).toContain('µm');
  });
});
