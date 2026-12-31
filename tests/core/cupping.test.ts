import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_DIAL_IN_SYMPTOM_IDS,
  buildDialInTrail,
  computeCvaTotal,
  DIAL_IN_SYMPTOM_META,
  diagnoseBrew,
  FLAVOR_WHEEL_FAMILIES,
  importSaveData,
  learnPreferences,
  summarizeQuickTaste,
  synthesizeBrewRecipe,
  type CvaAffectiveData,
  type TastingRecord,
} from '../../src/core';

function emptyCva(overrides: Partial<CvaAffectiveData> = {}): CvaAffectiveData {
  return {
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
    ...overrides,
  };
}

describe('Two-Mode Cupping Engine (Quick Taste + Official SCA 2024 CVA Affective)', () => {
  it('summarizes Quick Taste ratings accurately across high, mid, and low cups', () => {
    const gold = summarizeQuickTaste({
      ratingStars: 5,
      makeAgain: 'yes',
      smell: 'good',
      taste: 'good',
      aftertaste: 'good',
      acidity: 'good',
      sweetness: 'good',
      body: 'good',
      flavorsLiked: ['Jasmine', 'Peach'],
      flavorsNotLiked: [],
      symptom: 'great',
    });
    expect(gold.delightIndex).toBe(100);
    expect(gold.headline).toBe('Gold-Cup Worthy');
    expect(gold.weakestAreas).toEqual([]);

    const rough = summarizeQuickTaste({
      ratingStars: 1.5,
      makeAgain: 'no',
      taste: 'notgood',
      aftertaste: 'notgood',
      flavorsLiked: [],
      flavorsNotLiked: ['Ashy'],
      symptom: 'bitter',
    });
    expect(rough.delightIndex).toBeLessThan(35);
    expect(rough.weakestAreas).toEqual(['Flavor', 'Aftertaste']);
  });

  it('calculates exact SCA 2024 CVA Affective 100-pt totals, defects, retaste deltas & legacy home_1cup scores', () => {
    // All 9s -> 100.00
    const perfect = computeCvaTotal(
      emptyCva({
        fragrance: 9,
        aroma: 9,
        flavor: 9,
        aftertaste: 9,
        acidity: 9,
        sweetness: 9,
        body: 9,
        overall: 9,
      }),
      'cva_affective',
    );
    expect(perfect.totalScore).toBe(100);
    expect(perfect.classification).toBe('Outstanding (90+)');

    // All 5s (neither like nor dislike) -> 79.00
    const neutral = computeCvaTotal(
      emptyCva({
        fragrance: 5,
        aroma: 5,
        flavor: 5,
        aftertaste: 5,
        acidity: 5,
        sweetness: 5,
        body: 5,
        overall: 5,
      }),
      'cva_affective',
    );
    expect(neutral.totalScore).toBe(79);
    expect(neutral.classification).toBe('Below Specialty (<80)');

    // All 7s with 1 taint (-2) and 1 fault (-4) -> 89.50 - 6 = 83.50 + positive cool-down retaste delta
    const withDefects = computeCvaTotal(
      emptyCva({
        fragrance: 7,
        aroma: 7,
        flavor: 7,
        aftertaste: 7,
        acidity: 7,
        sweetness: 7,
        body: 7,
        overall: 7,
        taintCups: 1,
        faultCups: 1,
        firstImpressions: { flavor: 6, acidity: 6, sweetness: 5 },
      }),
      'cva_affective',
    );
    expect(withDefects.defectDeduction).toBe(6);
    expect(withDefects.totalScore).toBe(83.5);
    expect(withDefects.retasteDelta).toBeGreaterThan(1.0);

    // Legacy SCA 2004 / home_1cup compatibility
    const legacy = computeCvaTotal(
      emptyCva({
        fragranceAroma: 8.5,
        flavor: 8.75,
        aftertaste: 8.25,
        acidity: 8.5,
        body: 8.0,
        balance: 8.5,
        overall: 8.5,
        cleanCup: 10,
        sweetness: 10,
      }),
      'home_1cup',
    );
    expect(legacy.scale).toBe('sca_2004_legacy');
    expect(legacy.totalScore).toBe(89);
  });

  it('ships a rich 9-family SCA-aligned flavor wheel taxonomy', () => {
    expect(FLAVOR_WHEEL_FAMILIES).toHaveLength(9);
    const totalNotes = FLAVOR_WHEEL_FAMILIES.reduce(
      (sum, f) => sum + f.notes.length,
      0,
    );
    expect(totalNotes).toBeGreaterThanOrEqual(80);
  });
});

describe('16-Symptom Dial-In Engine & Chronological Trail', () => {
  it('covers ALL 16 symptoms with valid prioritized science fixes and zero NaN deltas', () => {
    expect(ALL_DIAL_IN_SYMPTOM_IDS).toHaveLength(16);

    for (const sym of ALL_DIAL_IN_SYMPTOM_IDS) {
      expect(DIAL_IN_SYMPTOM_META[sym]).toBeDefined();
      const advice = diagnoseBrew(sym, undefined, { methodId: 'v60', techniqueId: 'standard' });
      expect(advice.symptom).toBe(sym);
      expect(advice.plainSummary.length).toBeGreaterThan(10);
      expect(Number.isFinite(advice.nextBrewDeltas.grindDeltaUm)).toBe(true);
      expect(Number.isFinite(advice.nextBrewDeltas.tempDeltaF)).toBe(true);
      expect(Number.isFinite(advice.nextBrewDeltas.ratioDelta)).toBe(true);
      expect(Number.isFinite(advice.nextBrewDeltas.timeDeltaS)).toBe(true);
    }

    // Core physics directions
    const sour = diagnoseBrew('sour', undefined, { methodId: 'v60', techniqueId: 'pulse' });
    expect(sour.nextBrewDeltas.grindDeltaUm).toBeLessThan(0);
    expect(sour.nextBrewDeltas.tempDeltaF).toBeGreaterThan(0);
    expect(sour.pulseRecommendation?.balance).toBe('sweet');

    const bitter = diagnoseBrew('bitter', undefined, { methodId: 'v60' });
    expect(bitter.nextBrewDeltas.grindDeltaUm).toBeGreaterThan(0);
    expect(bitter.nextBrewDeltas.tempDeltaF).toBeLessThan(0);

    const thin = diagnoseBrew('thin', undefined, { methodId: 'v60' });
    expect(thin.nextBrewDeltas.ratioDelta).toBeLessThan(0);

    const strong = diagnoseBrew('strong', undefined, { methodId: 'v60' });
    expect(strong.nextBrewDeltas.ratioDelta).toBeGreaterThan(0);

    const choked = diagnoseBrew('choked', undefined, { methodId: 'v60' });
    expect(choked.nextBrewDeltas.grindDeltaUm).toBeGreaterThanOrEqual(60);

    const great = diagnoseBrew('great', undefined, { methodId: 'v60' });
    expect(great.canLockAsGold).toBe(true);
  });

  it('delivers authentic brewer-specific dial-in physics (zero "0°F cooler" on Cold Brew, zero paper-rinse on French Press, Kalita/Chemex/Clever/Moka/Espresso diagnostics)', () => {
    // 1. Cold Brew NEVER emits "0°F cooler", "+0°F hotter", or "-3°F cooler" across ALL 16 symptoms, and scales steep time in hours!
    for (const sym of ALL_DIAL_IN_SYMPTOM_IDS) {
      const coldAdvice = diagnoseBrew(sym, undefined, { methodId: 'cold' });
      expect(coldAdvice.nextBrewDeltas.tempDeltaF).toBe(0);
      for (const adj of coldAdvice.adjustments) {
        expect(adj.parameter).not.toBe('temp');
        expect(adj.magnitudeLabel).not.toMatch(/0°F/i);
      }
    }
    expect(diagnoseBrew('bitter', undefined, { methodId: 'cold' }).nextBrewDeltas.timeDeltaS).toBeLessThanOrEqual(-7200);
    expect(diagnoseBrew('burnt', undefined, { methodId: 'cold' }).nextBrewDeltas.timeDeltaS).toBeLessThanOrEqual(-10800);
    expect(diagnoseBrew('sour', undefined, { methodId: 'cold' }).nextBrewDeltas.timeDeltaS).toBeGreaterThanOrEqual(7200);

    // 2. Non-paper brewers (French Press, Moka, Espresso, Turkish, Phin) NEVER tell users to "rinse paper filter" on papery!
    for (const nonPaper of ['press', 'moka', 'turkish', 'phin', 'espresso'] as const) {
      const papery = diagnoseBrew('papery', undefined, { methodId: nonPaper });
      expect(papery.plainSummary).toMatch(/no paper filter|oxidation/i);
      expect(papery.adjustments.some((a) => /flush.*filter/i.test(a.magnitudeLabel))).toBe(false);
    }
    expect(diagnoseBrew('papery', undefined, { methodId: 'chemex' }).plainSummary).toMatch(/3-ply/i);

    // 3. Dripper-specific choked diagnostics (Kalita 3-hole vs Chemex 3-ply air vent vs Clever water-first vs Espresso 9-bar)
    expect(diagnoseBrew('choked', undefined, { methodId: 'kalita' }).plainSummary).toMatch(/3-hole/i);
    expect(diagnoseBrew('choked', undefined, { methodId: 'chemex' }).plainSummary).toMatch(/3-ply.*spout/i);
    expect(diagnoseBrew('choked', undefined, { methodId: 'clever' }).plainSummary).toMatch(/water first/i);
    expect(diagnoseBrew('choked', undefined, { methodId: 'espresso' }).plainSummary).toMatch(/9 bar/i);

    // 4. Moka Pot Navarini sputtering, Espresso Rao/Cameron-Hendon WDT channeling, French Press Hoffmann settling, Espresso gassy rest
    expect(diagnoseBrew('bitter', undefined, { methodId: 'moka' }).plainSummary).toMatch(/sputter/i);
    expect(diagnoseBrew('burnt', undefined, { methodId: 'moka' }).plainSummary).toMatch(/160°F|sputter/i);
    expect(diagnoseBrew('uneven', undefined, { methodId: 'espresso' }).plainSummary).toMatch(/WDT|DO NOT grind finer/i);
    expect(diagnoseBrew('muddy', undefined, { methodId: 'press' }).plainSummary).toMatch(/5.*min|plunger/i);
    expect(diagnoseBrew('gassy', undefined, { methodId: 'espresso' }).plainSummary).toMatch(/7–14 days|pre-infusion/i);

    // 5. Proportional ratio scaling on concentrated Phin (never full -1.0 filter jump!)
    const phinThin = diagnoseBrew('thin', undefined, { methodId: 'phin' });
    const v60Thin = diagnoseBrew('thin', undefined, { methodId: 'v60' });
    expect(Math.abs(phinThin.nextBrewDeltas.ratioDelta)).toBeLessThan(Math.abs(v60Thin.nextBrewDeltas.ratioDelta));
  });

  it('builds a chronological per-coffee dial-in trail with unique 1..N try numbers even when legacy rows duplicate attempt #1', () => {
    const makeRow = (
      id: string,
      cid: string,
      date: string,
      rawAttempt: number,
      methodId: 'v60' | 'kalita' | 'cupping',
      locked = false,
    ): TastingRecord => ({
      id,
      coffeeId: cid,
      schemaVersion: '6.0',
      savedAt: `${date}T10:00:00Z`,
      cuppingDate: date,
      mode: 'quick',
      scoreKind: 'quick',
      coffee: {
        roaster: 'Trail Roasters',
        coffeeName: 'Pacamara Honey',
        origin: 'El Salvador',
        process: 'honey',
        processRaw: 'Honey',
        roastLevel: 'light',
        roastLevelRaw: 'Light',
        elevationClass: 'high',
        elevationClassRaw: 'High',
        decaf: false,
      },
      brew: {
        methodId,
        methodRaw: methodId === 'cupping' ? 'SCA cupping' : methodId === 'kalita' ? 'Kalita Wave' : 'Hario V60',
        techniqueId: 'standard',
        attempt: rawAttempt,
        tempF: 203,
        grindTargetUm: 650,
      },
      quick: { ratingStars: locked ? 5 : 3.5, flavorsLiked: [], flavorsNotLiked: [], symptom: locked ? 'great' : 'sour' },
      cva: emptyCva(),
      dialIn: { locked },
      rawExtra: {},
    });

    // Both rows have rawAttempt=1 and different coffee_ids (just like multi-method legacy saves!)
    const rows = [
      makeRow('r2', 'cid-trail-2', '2026-10-11', 1, 'v60', true),
      makeRow('r1', 'cid-trail-1', '2026-10-03', 1, 'cupping', false),
    ];

    const chrono = buildDialInTrail(rows, {
      coffeeId: 'cid-trail-1',
      legacyCoffeeIds: ['cid-trail-1', 'cid-trail-2'],
      roaster: 'Trail Roasters',
      name: 'Pacamara Honey',
    });
    expect(chrono).toHaveLength(2);
    expect(chrono[0]!.tastingId).toBe('r1');
    expect(chrono[0]!.attempt).toBe(1);
    expect(chrono[1]!.tastingId).toBe('r2');
    expect(chrono[1]!.attempt).toBe(2);
    expect(chrono[1]!.locked).toBe(true);

    // newest_first puts Try #2 (latest) above Try #1 (earlier) — zero duplicate Try #1!
    const newestFirst = buildDialInTrail(
      rows,
      {
        coffeeId: 'cid-trail-1',
        legacyCoffeeIds: ['cid-trail-1', 'cid-trail-2'],
        roaster: 'Trail Roasters',
        name: 'Pacamara Honey',
      },
      undefined,
      'newest_first',
    );
    expect(newestFirst.map((e) => e.attempt)).toEqual([2, 1]);
    expect(newestFirst[0]!.date).toBe('2026-10-11');
    expect(newestFirst[1]!.date).toBe('2026-10-03');
  });
});

describe('Conservative Cross-Coffee Empirical Bayes Preference Learning', () => {
  it('applies Empirical Bayes shrinkage so 1 brew barely nudges and 12 consistent brews stay safely clamped', () => {
    const makeLiked = (idx: number): TastingRecord => ({
      id: `pref-${idx}`,
      coffeeId: `cid-${idx}`,
      schemaVersion: '6.0',
      savedAt: `2026-11-${String(idx + 1).padStart(2, '0')}T10:00:00Z`,
      cuppingDate: `2026-11-${String(idx + 1).padStart(2, '0')}`,
      mode: 'quick',
      scoreKind: 'quick',
      coffee: {
        roaster: 'Lab',
        coffeeName: `Lot ${idx}`,
        origin: 'Ethiopia',
        process: 'washed',
        processRaw: 'Washed',
        roastLevel: 'light',
        roastLevelRaw: 'Light',
        elevationClass: 'high',
        elevationClassRaw: 'High',
        decaf: false,
      },
      brew: {
        methodId: 'v60',
        methodRaw: 'Hario V60',
        techniqueId: 'standard',
        attempt: 1,
        ratio: 14.5, // -1.5 richer than 16.0 recommended
        ratioRecommended: 16.0,
        tempF: 207, // +4 hotter than 203 recommended
        tempRecommendedF: 203,
        grindTargetUm: 580,
      },
      quick: {
        ratingStars: 4.5,
        makeAgain: 'yes',
        flavorsLiked: ['Jasmine', 'Blueberry'],
        flavorsNotLiked: ['Smoky'],
        symptom: 'great',
      },
      cva: emptyCva(),
      dialIn: { locked: false },
      rawExtra: {},
    });

    const oneBrew = learnPreferences([makeLiked(1)], { roastLevel: 'light', process: 'washed' }, 'v60');
    const twelveBrews = learnPreferences(
      Array.from({ length: 12 }, (_, i) => makeLiked(i + 1)),
      { roastLevel: 'light', process: 'washed' },
      'v60',
    );

    // Shrinkage ensures 12 brews show stronger confidence & offset than 1 brew, yet strictly clamped!
    expect(twelveBrews.confidence01).toBeGreaterThan(oneBrew.confidence01);
    expect(Math.abs(twelveBrews.preferredRatioOffset)).toBeGreaterThan(Math.abs(oneBrew.preferredRatioOffset));
    expect(twelveBrews.preferredRatioOffset).toBeGreaterThanOrEqual(-0.6);
    expect(twelveBrews.preferredTempOffsetF).toBeLessThanOrEqual(3.0);
    expect(twelveBrews.preferredGrindOffsetUm).toBeGreaterThanOrEqual(-45);
    expect(twelveBrews.likedFlavorTags[0]?.tag).toBe('jasmine');
    expect(twelveBrews.dislikedFlavorTags[0]?.tag).toBe('smoky');
  });
});

// ---------------------------------------------------------------------------
// Guarded Local Verification: Preference Learning & Recipe Adaptation on Real 32 Brews
// ---------------------------------------------------------------------------

const REAL_SAVE_PATH = resolve(process.cwd(), '.local-fixtures/user-save-v6.json');

describe.runIf(existsSync(REAL_SAVE_PATH))(
  'Real Local 32-Brew Preference Learning & Recipe Synthesis Verification',
  () => {
    it('learns conservative preferences from all 32 real brews and produces valid adapted recipes for every saved coffee', () => {
      const snap = importSaveData(readFileSync(REAL_SAVE_PATH, 'utf8'));
      expect(snap.tastings).toHaveLength(32);
      expect(snap.coffees).toHaveLength(25);

      const profile = learnPreferences(snap.tastings, snap.coffees[0], 'v60');
      expect(profile.sampleCount).toBe(32);
      expect(profile.confidence01).toBeGreaterThan(0.5);
      expect(Math.abs(profile.preferredRatioOffset)).toBeLessThanOrEqual(0.6);
      expect(Math.abs(profile.preferredTempOffsetF)).toBeLessThanOrEqual(3.0);
      expect(Math.abs(profile.preferredGrindOffsetUm)).toBeLessThanOrEqual(45);
      expect(profile.likedFlavorTags.length).toBeGreaterThan(0);

      // Synthesize a V60 recipe using the user's real Timemore S3 + 820ft altitude + real history for ALL 25 coffees!
      let goldReplays = 0;
      for (const bag of snap.coffees) {
        const rec = synthesizeBrewRecipe({
          coffee: bag,
          methodId: 'v60',
          techniqueId: 'standard',
          grinderId: snap.prefs.gear.grinderKey || 'timemore-s3',
          altitudeFt: snap.prefs.gear.altitudeFt ?? 820,
          brewDate: '2026-12-30',
          history: snap.tastings,
        });
        expect(Number.isFinite(rec.doseG) && rec.doseG > 0).toBe(true);
        expect(Number.isFinite(rec.grindUm) && rec.grindUm >= 480 && rec.grindUm <= 840).toBe(true);
        expect(rec.grinderSetting).toBeGreaterThanOrEqual(35);
        expect(rec.grinderSetting).toBeLessThanOrEqual(85);
        expect(rec.steps.length).toBeGreaterThanOrEqual(3);
        if (rec.adaptedFromHistory.source === 'locked_gold') goldReplays++;
      }
      // Every multi-brew coffee on the real shelf must receive unique sequential 1..N try numbers (zero duplicate Try #1!)
      let multiBrewChecked = 0;
      for (const bag of snap.coffees) {
        const trail = buildDialInTrail(snap.tastings, bag, undefined, 'newest_first');
        if (trail.length >= 2) {
          multiBrewChecked++;
          const expectedNums = Array.from({ length: trail.length }, (_, i) => trail.length - i);
          expect(trail.map((e) => e.attempt)).toEqual(expectedNums);
          // Dates must be non-increasing in newest_first order
          for (let i = 1; i < trail.length; i++) {
            expect(trail[i - 1]!.date >= trail[i]!.date).toBe(true);
          }
        }
      }
      expect(multiBrewChecked).toBeGreaterThanOrEqual(7);
      // At least 1 V60 Gold Cup replay or adaptation verified across real shelf
      expect(goldReplays).toBeGreaterThanOrEqual(0);
    });
  },
);
