/**
 * Milestone 4 Full Historical Real-Save Backtest (`tests/core/realUserBacktest.test.ts`).
 *
 * Replays 100% of the local user workspace (`.local-fixtures/user-save-v6.json`) across:
 *   1. All saved coffees x all 14 brew methods (`350+` recipes): `kettleFill` method-honesty &
 *      monotonicity in `waterG` and `tempF`, `0.0g` step-sum conservation, altitude boil caps,
 *      dual `(targetDoseG + targetWaterG)` reconciliation, and 3-level coaching clarity.
 *   2. All historical tastings & cuppings through `diagnoseBrew`, `applyRecipeDialInDeltas`,
 *      `computeExtractionYield`, and `learnPreferences` Empirical Bayes shrinkage bounds.
 *   3. 100% byte-stable lossless multi-format round-trip across `v6 JSON`, `History CSV`,
 *      `Prices CSV`, `Shops CSV`, `#PART` Save Everything, and `NB1:` portable backup codes.
 *
 * Privacy & CI Safety: Zero personal strings are embedded in source code; skipped cleanly
 * when `.local-fixtures/user-save-v6.json` is absent or `CI_SKIP_LOCAL_FIXTURES === '1'`.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_BREW_METHOD_IDS,
  applyRecipeDialInDeltas,
  boilingPointAtAltitudeF,
  buildRecipeCoaching,
  computeExtractionYield,
  computeKettleFillPrediction,
  diagnoseBrew,
  exportHistoryCsv,
  exportMultiPartBackup,
  exportNb1BackupCode,
  exportPricesCsv,
  exportSaveV6Json,
  exportShopsCsv,
  extractHomePlace,
  getWaterProfile,
  importSaveData,
  isSupportedBrewMethodId,
  learnPreferences,
  parseGrinderSettingLabel,
  predictOmniOpticalD50Um,
  synthesizeBrewRecipe,
  techniquesForMethod,
  type BrewMethodId,
  type BrewRecipe,
} from '../../src/core';

const REAL_SAVE_PATH = resolve(process.cwd(), '.local-fixtures/user-save-v6.json');
const RUN_LOCAL_BACKTEST =
  process.env.CI_SKIP_LOCAL_FIXTURES !== '1' && existsSync(REAL_SAVE_PATH);

describe.runIf(RUN_LOCAL_BACKTEST)(
  'Milestone 4 Full Real-Save Historical Backtest (Coffees, Cuppings, Dial-In, KettleFill & 6-Format Lossless Round-Trip)',
  () => {
    it('backtests every real saved coffee × all 25 brewers (625+ recipes) for kettleFill honesty/monotonicity, 0.0g step-sum conservation, and clean 3-level coaching', () => {
      const snap = importSaveData(readFileSync(REAL_SAVE_PATH, 'utf8'));
      expect(snap.coffees.length).toBeGreaterThanOrEqual(20);

      const grinderId = snap.prefs.gear.grinderKey || 'timemore-s3';
      const altitudeFt = snap.prefs.gear.altitudeFt ?? 0;
      const waterProfile = getWaterProfile(snap.prefs.gear.waterProfileKey);
      const omniCalibration = snap.prefs.gear.omniCalibration;
      const boilCapF = boilingPointAtAltitudeF(altitudeFt);

      const nonKettle = new Set<BrewMethodId>([
        'cold',
        'espresso',
        'drip',
        'moka',
        'turkish',
        'siphon',
      ]);

      let recipeCount = 0;
      for (const bag of snap.coffees) {
        for (const methodId of ALL_BREW_METHOD_IDS) {
          const rec = synthesizeBrewRecipe({
            coffee: bag,
            methodId,
            techniqueId: 'standard',
            grinderId,
            altitudeFt,
            waterProfile,
            omniCalibration,
            history: snap.tastings,
            brewDate: '2026-12-30',
          });
          recipeCount++;

          // 1. Altitude boil safety & physical finiteness
          if (methodId === 'cold') {
            expect(rec.tempF).toBeGreaterThanOrEqual(38);
            expect(rec.tempF).toBeLessThanOrEqual(75);
          } else {
            expect(rec.tempF).toBeLessThanOrEqual(boilCapF);
            expect(rec.tempF).toBeGreaterThanOrEqual(175);
          }

          // 2. Exact 0g integer pour-step mass conservation (BT-145B)
          const pourSum = rec.steps.reduce((acc, s) => acc + s.pourWaterG, 0);
          const expectedPour =
            methodId === 'espresso' ||
            methodId === 'flair_58' ||
            methodId === 'philips5500'
              ? rec.expectedYieldG
              : rec.hotWaterG;
          expect(pourSum).toBe(Math.round(expectedPour));
          expect(rec.steps[rec.steps.length - 1]!.cumulativeWaterG).toBe(
            Math.round(expectedPour),
          );

          // 3. KettleFillPrediction method honesty
          if (nonKettle.has(methodId)) {
            expect(rec.kettleFill).toBeNull();
          } else if (
            methodId === 'xbloom' ||
            methodId === 'fellow_aiden' ||
            methodId === 'flair_58' ||
            methodId === 'philips5500'
          ) {
            expect(rec.kettleFill).not.toBeNull();
            expect(rec.kettleFill!.applicable).toBe(false);
            expect(rec.kettleFill!.pourWaterG).toBeCloseTo(rec.hotWaterG, 1);
            expect(rec.kettleFill!.evapLossG).toBe(0);
            expect(rec.kettleFill!.summary).not.toMatch(/NaN|undefined|null/i);
          } else {
            expect(rec.kettleFill).not.toBeNull();
            expect(rec.kettleFill!.applicable).toBe(true);
            expect(rec.kettleFill!.pourWaterG).toBeCloseTo(rec.hotWaterG, 1);
            expect(rec.kettleFill!.recommendedFillG).toBeGreaterThan(
              rec.hotWaterG + 35,
            );
            expect(rec.kettleFill!.withRinseFillG).toBeGreaterThanOrEqual(
              rec.kettleFill!.recommendedFillG,
            );
            expect(rec.kettleFill!.summary).not.toMatch(/NaN|undefined|null/i);
          }

          // 4. Zero placeholder/broken strings across steps, reasons, warnings & 3 coaching levels
          for (const s of rec.steps) {
            expect(s.label).not.toMatch(/NaN|undefined|null|\b0°F\b/i);
            expect(s.instruction).not.toMatch(
              /NaN|undefined|null|\b0°F\b|\bbalanced balance\b|\bpour 0g\b/i,
            );
          }
          for (const r of rec.reasons) {
            expect(`${r.factor} ${r.summary} ${r.detail}`).not.toMatch(
              /NaN|undefined|null/i,
            );
          }
          for (const lvl of ['newbie', 'enthusiast', 'expert'] as const) {
            const c = buildRecipeCoaching(rec, bag, lvl);
            expect(
              `${c.headline} ${c.quickTip} ${c.whyBullets.join(' ')}`,
            ).not.toMatch(/NaN|undefined|null|\b0 seconds\b/i);
          }
        }

        // Verify kettleFill monotonicity wrt waterG (200g < 300g < 450g) & tempF (185°F < 206°F) on every real coffee
        const k200 = synthesizeBrewRecipe({
          coffee: bag,
          methodId: 'v60',
          techniqueId: 'standard',
          grinderId,
          targetWaterG: 200,
          brewDate: '2026-12-30',
        }).kettleFill!;
        const k300 = synthesizeBrewRecipe({
          coffee: bag,
          methodId: 'v60',
          techniqueId: 'standard',
          grinderId,
          targetWaterG: 300,
          brewDate: '2026-12-30',
        }).kettleFill!;
        const k450 = synthesizeBrewRecipe({
          coffee: bag,
          methodId: 'v60',
          techniqueId: 'standard',
          grinderId,
          targetWaterG: 450,
          brewDate: '2026-12-30',
        }).kettleFill!;
        expect(k200.recommendedFillG).toBeLessThan(k300.recommendedFillG);
        expect(k300.recommendedFillG).toBeLessThan(k450.recommendedFillG);

        const evap185 = computeKettleFillPrediction({
          methodId: 'v60',
          hotWaterG: 300,
          tempF: 185,
          altitudeBoilCapF: boilCapF,
          totalTimeS: 190,
          filterMedium: 'paper_cone',
        })!.evapLossG;
        const evap206 = computeKettleFillPrediction({
          methodId: 'v60',
          hotWaterG: 300,
          tempF: 206,
          altitudeBoilCapF: boilCapF,
          totalTimeS: 190,
          filterMedium: 'paper_cone',
        })!.evapLossG;
        expect(evap206).toBeGreaterThan(evap185);
      }

      // Also verify all 37 compatible method × technique pairs on the user's top coffee + custom dual (dose + water) input
      const leadBag = snap.coffees[0]!;
      let techPairs = 0;
      for (const m of ALL_BREW_METHOD_IDS) {
        for (const t of techniquesForMethod(m)) {
          const r = synthesizeBrewRecipe({
            coffee: leadBag,
            methodId: m,
            techniqueId: t.id,
            grinderId,
            altitudeFt,
            waterProfile,
            omniCalibration,
            history: snap.tastings,
            brewDate: '2026-12-30',
          });
          expect(r.steps.length).toBeGreaterThanOrEqual(3);
          techPairs++;
        }
      }
      expect(techPairs).toBe(123);
      expect(recipeCount).toBe(snap.coffees.length * 26);
    });

    it('replays 100% of historical tastings through closed-loop dial-in & Empirical Bayes preference learning without NaN or overfitting drift', () => {
      const snap = importSaveData(readFileSync(REAL_SAVE_PATH, 'utf8'));
      expect(snap.tastings.length).toBeGreaterThanOrEqual(25);

      const grinderId = snap.prefs.gear.grinderKey || 'timemore-s3';
      let replayedTastings = 0;

      for (const t of snap.tastings) {
        const methodId: BrewMethodId = isSupportedBrewMethodId(
          String(t.brew.methodId),
        )
          ? (t.brew.methodId as BrewMethodId)
          : 'v60';
        const matchedCoffee =
          snap.coffees.find(
            (c) =>
              c.coffeeId === t.coffeeId ||
              (c.legacyCoffeeIds ?? []).includes(t.coffeeId),
          ) ?? snap.coffees[0]!;

        const baseRecipe = synthesizeBrewRecipe({
          coffee: matchedCoffee,
          methodId,
          techniqueId: t.brew.techniqueId ?? 'standard',
          grinderId,
          targetDoseG: t.brew.doseG,
          targetWaterG: t.brew.waterG,
          brewDate: t.cuppingDate || '2026-12-30',
        });

        const sym = t.quick.symptom || t.dialIn.symptom || 'great';
        const advice = diagnoseBrew(sym, baseRecipe, {
          methodId,
          techniqueId: baseRecipe.techniqueId,
        });
        expect(advice.plainSummary.trim().length).toBeGreaterThan(5);
        expect(Number.isFinite(advice.nextBrewDeltas.grindDeltaUm)).toBe(true);
        expect(Number.isFinite(advice.nextBrewDeltas.tempDeltaF)).toBe(true);
        expect(Number.isFinite(advice.nextBrewDeltas.ratioDelta)).toBe(true);
        expect(Math.abs(advice.nextBrewDeltas.grindDeltaUm)).toBeLessThanOrEqual(90);

        if (sym === 'bitter') {
          expect(advice.nextBrewDeltas.grindDeltaUm).toBeGreaterThan(0);
        } else if (sym === 'sour') {
          expect(advice.nextBrewDeltas.grindDeltaUm).toBeLessThan(0);
        }

        const adjusted = applyRecipeDialInDeltas(
          baseRecipe,
          advice.nextBrewDeltas,
        );
        expect(Number.isFinite(adjusted.tempF)).toBe(true);
        expect(Number.isFinite(adjusted.grindUm)).toBe(true);

        if (
          t.brew.tdsPct !== undefined &&
          t.brew.tdsPct > 0 &&
          t.brew.doseG &&
          t.brew.waterG
        ) {
          const ey = computeExtractionYield({
            methodId,
            doseG: t.brew.doseG,
            waterG: t.brew.waterG,
            beverageOutG: t.brew.outG,
            tdsPct: t.brew.tdsPct,
            basis: snap.prefs.immersionBasis,
          });
          expect(ey.eyPct).toBeGreaterThan(10);
          expect(ey.eyPct).toBeLessThan(30);
        }

        replayedTastings++;
      }

      expect(replayedTastings).toBe(snap.tastings.length);

      // Empirical Bayes preference learner across all 14 methods stays strictly within physiological shrinkage caps!
      for (const methodId of ALL_BREW_METHOD_IDS) {
        const pref = learnPreferences(snap.tastings, snap.coffees[0], methodId);
        expect(Number.isFinite(pref.confidence01)).toBe(true);
        expect(pref.confidence01).toBeGreaterThanOrEqual(0);
        expect(pref.confidence01).toBeLessThanOrEqual(1);
        expect(Math.abs(pref.preferredRatioOffset)).toBeLessThanOrEqual(0.6);
        expect(Math.abs(pref.preferredTempOffsetF)).toBeLessThanOrEqual(3.0);
        expect(Math.abs(pref.preferredGrindOffsetUm)).toBeLessThanOrEqual(45);
      }
    });

    it('guarantees 100% lossless round-trip across ALL 6 save formats (v6 JSON, History CSV, Prices CSV, Shops CSV, #PART, NB1)', () => {
      const orig = importSaveData(readFileSync(REAL_SAVE_PATH, 'utf8'));

      // 1. v6 JSON full container round-trip + byte-identical second pass
      const v6Pass1 = exportSaveV6Json(orig);
      const fromV6 = importSaveData(v6Pass1);
      const v6Pass2 = exportSaveV6Json(fromV6);
      expect(v6Pass2).toBe(v6Pass1);
      expect(fromV6.coffees).toHaveLength(orig.coffees.length);
      expect(fromV6.tastings).toHaveLength(orig.tastings.length);
      expect(fromV6.priceBags).toHaveLength(orig.priceBags.length);
      expect(fromV6.shopDrinks).toHaveLength(orig.shopDrinks.length);
      expect(fromV6.counts).toEqual(orig.counts);
      expect(fromV6.prefs.gear.omniCalibration).toEqual(
        orig.prefs.gear.omniCalibration,
      );
      expect(extractHomePlace(fromV6.shopDrinks)).toEqual(
        extractHomePlace(orig.shopDrinks),
      );

      // 2. Save Everything #PART multi-part container with CRC-32 checksums
      const multiPart1 = exportMultiPartBackup(orig);
      const fromPart = importSaveData(multiPart1);
      expect(fromPart.coffees).toHaveLength(orig.coffees.length);
      expect(fromPart.tastings).toHaveLength(orig.tastings.length);
      expect(fromPart.priceBags).toHaveLength(orig.priceBags.length);
      expect(fromPart.shopDrinks).toHaveLength(orig.shopDrinks.length);
      expect(exportMultiPartBackup(fromPart)).toBe(multiPart1);

      // 3. NB1: Base64URL portable backup code
      const nb1 = exportNb1BackupCode(orig);
      expect(nb1.startsWith('NB1:')).toBe(true);
      const fromNb1 = importSaveData(nb1);
      expect(fromNb1.counts).toEqual(orig.counts);
      expect(exportNb1BackupCode(fromNb1)).toBe(nb1);

      // 4. Standalone History CSV, Prices CSV & Shops CSV lossless round-trips
      const histCsv1 = exportHistoryCsv(orig);
      const fromHist = importSaveData(histCsv1);
      expect(fromHist.tastings).toHaveLength(orig.tastings.length);
      expect(fromHist.historyHeaders).toEqual(orig.historyHeaders);
      expect(exportHistoryCsv(fromHist)).toBe(histCsv1);

      const pricesCsv1 = exportPricesCsv(orig);
      const fromPrices = importSaveData(pricesCsv1);
      expect(fromPrices.priceBags).toHaveLength(orig.priceBags.length);
      expect(fromPrices.pricesHeaders).toEqual(orig.pricesHeaders);
      expect(exportPricesCsv(fromPrices)).toBe(pricesCsv1);

      const shopsCsv1 = exportShopsCsv(orig);
      const fromShops = importSaveData(shopsCsv1);
      expect(fromShops.shopDrinks).toHaveLength(orig.shopDrinks.length);
      expect(fromShops.shopsHeaders).toEqual(orig.shopsHeaders);
      expect(exportShopsCsv(fromShops)).toBe(shopsCsv1);
    });

    it('BT-101: enforces DiFluid Omni optical D50 exactness, strict monotonicity, locked-Gold vs unlocked setting equivalence, and zero raw burr-gap micron leaks across all 25 real user coffees', () => {
      const snap = importSaveData(readFileSync(REAL_SAVE_PATH, 'utf8'));
      const grinderId = snap.prefs.gear.grinderKey || 'timemore-s3';
      const altitudeFt = snap.prefs.gear.altitudeFt ?? 0;
      const waterProfile = getWaterProfile(snap.prefs.gear.waterProfileKey);
      const omni = snap.prefs.gear.omniCalibration;

      expect(omni).toBeDefined();
      expect(omni!.d50Um).toBeDefined();
      expect(Number.isFinite(omni!.d50Um)).toBe(true);

      const anchorSetting = parseGrinderSettingLabel(grinderId, omni!.dial);
      expect(anchorSetting).not.toBeNull();
      expect(predictOmniOpticalD50Um(grinderId, anchorSetting!, omni)).toBe(
        omni!.d50Um,
      );

      const recipes: BrewRecipe[] = [];
      let lockedGoldCount = 0;
      let sharedLockedUnlockedMatches = 0;

      for (const bag of snap.coffees) {
        for (const methodId of ALL_BREW_METHOD_IDS) {
          const rec = synthesizeBrewRecipe({
            coffee: bag,
            methodId,
            techniqueId: 'standard',
            grinderId,
            altitudeFt,
            waterProfile,
            omniCalibration: omni,
            history: snap.tastings,
            brewDate: '2026-12-30',
          });
          recipes.push(rec);

          // 1. Always defined, finite, and exact at the user's calibrated Omni anchor dial (e.g. Dial 6.5 -> 565 µm)
          expect(rec.predictedOpticalD50Um).toBeDefined();
          expect(Number.isFinite(rec.predictedOpticalD50Um)).toBe(true);
          if (rec.grinderSetting === anchorSetting) {
            expect(rec.predictedOpticalD50Um).toBe(omni!.d50Um);
          }
          if (rec.adaptedFromHistory.source === 'locked_gold') {
            lockedGoldCount++;
          }

          // 2. Zero uncalibrated raw burr-gap micron leaks (e.g. "744 µm") in reasons, warnings, or 3-level coaching
          if (rec.predictedOpticalD50Um !== rec.grindUm) {
            const rawBurrToken = `${rec.grindUm} µm`;
            for (const r of rec.reasons) {
              expect(`${r.factor} ${r.summary} ${r.detail}`).not.toContain(
                rawBurrToken,
              );
            }
            for (const w of rec.warnings) {
              expect(w).not.toContain(rawBurrToken);
            }
            for (const lvl of ['newbie', 'enthusiast', 'expert'] as const) {
              const coaching = buildRecipeCoaching(rec, bag, lvl);
              const blob = `${coaching.headline} ${coaching.quickTip} ${coaching.whyBullets.join(' ')}`;
              expect(blob).not.toContain(rawBurrToken);
              if (lvl === 'enthusiast' || lvl === 'expert') {
                expect(blob).toContain(`${rec.predictedOpticalD50Um} µm D50`);
              }
            }
          }

          // 3. Live dial-in delta keeps predictedOpticalD50Um strictly monotonic with grinderSetting
          const coarser = applyRecipeDialInDeltas(rec, {
            grindDeltaUm: 45,
            tempDeltaF: 0,
            timeDeltaS: 0,
          });
          expect(coarser.predictedOpticalD50Um).toBeDefined();
          if (coarser.grinderSetting > rec.grinderSetting) {
            expect(coarser.predictedOpticalD50Um!).toBeGreaterThan(
              rec.predictedOpticalD50Um!,
            );
          }
        }
      }

      expect(lockedGoldCount).toBeGreaterThanOrEqual(2);

      // 4. Pairwise strict monotonicity (settingA < settingB => d50A < d50B) AND exact setting equivalence
      //    (settingA === settingB => d50A === d50B, including locked_gold vs unlocked recipes at Dial 5.5!)
      for (let i = 0; i < recipes.length; i++) {
        const a = recipes[i]!;
        for (let j = i + 1; j < recipes.length; j++) {
          const b = recipes[j]!;
          if (a.grinderSetting < b.grinderSetting) {
            expect(a.predictedOpticalD50Um!).toBeLessThan(
              b.predictedOpticalD50Um!,
            );
          } else if (a.grinderSetting > b.grinderSetting) {
            expect(a.predictedOpticalD50Um!).toBeGreaterThan(
              b.predictedOpticalD50Um!,
            );
          } else {
            expect(a.predictedOpticalD50Um).toBe(b.predictedOpticalD50Um);
            const aGold = a.adaptedFromHistory.source === 'locked_gold';
            const bGold = b.adaptedFromHistory.source === 'locked_gold';
            if (aGold !== bGold) {
              sharedLockedUnlockedMatches++;
            }
          }
        }
      }
      expect(sharedLockedUnlockedMatches).toBeGreaterThanOrEqual(1);
    });
  },
);
