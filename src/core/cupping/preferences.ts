/**
 * Conservative Cross-Coffee Empirical Bayes Preference Learning.
 *
 * Learns personal ratio, temperature, grind, roast, process, and flavor preferences
 * from tasting history WITHOUT wild overfitting:
 *   - Weights tastings by similarity to the current coffee & method + enjoyment signal.
 *   - Applies James-Stein / Empirical Bayes shrinkage lambda = n_eff / (n_eff + K0) with K0 = 4.0.
 *   - Hard physiological clamps (±0.6 ratio, ±3.0°F temp, ±45 µm grind) so recipes never drift absurdly.
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import type {
  BrewMethodId,
  CoffeeBag,
  LearnedPreferenceProfile,
  ProcessMethod,
  RoastLevel,
  TastingRecord,
} from '../contracts';
import { getBrewMethod, isSupportedBrewMethodId } from '../gear/methods';

const SHRINKAGE_PRIOR_K0 = 4.0;
const MAX_RATIO_OFFSET = 0.6;
const MAX_TEMP_OFFSET_F = 3.0;
const MAX_GRIND_OFFSET_UM = 45;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function isPositiveCup(t: TastingRecord): boolean {
  if (t.dialIn.locked) return true;
  if (t.quick.symptom === 'great') return true;
  if (t.quick.ratingStars !== undefined && t.quick.ratingStars >= 4.0) return true;
  if (t.cva.totalScore !== undefined && t.cva.totalScore >= 85.0) return true;
  if (t.quick.makeAgain === 'yes' && (t.quick.ratingStars ?? 3.5) >= 3.5) return true;
  return false;
}

function similarityWeight(
  t: TastingRecord,
  currentCoffee?: Partial<CoffeeBag>,
  methodId?: BrewMethodId,
): number {
  let w = 1.0;
  if (t.dialIn.locked) w += 1.5;
  if (t.quick.ratingStars !== undefined && t.quick.ratingStars >= 4.5) w += 0.6;
  if (t.cva.totalScore !== undefined && t.cva.totalScore >= 88) w += 0.6;

  if (methodId && t.brew.methodId === methodId) {
    w += 1.2;
  }
  if (currentCoffee) {
    if (
      currentCoffee.roastLevel &&
      currentCoffee.roastLevel !== 'unknown' &&
      t.coffee.roastLevel === currentCoffee.roastLevel
    ) {
      w += 0.9;
    }
    if (
      currentCoffee.process &&
      currentCoffee.process !== 'unknown' &&
      t.coffee.process === currentCoffee.process
    ) {
      w += 0.7;
    }
    if (
      currentCoffee.origin &&
      t.coffee.origin &&
      t.coffee.origin.toLowerCase().includes(currentCoffee.origin.trim().toLowerCase())
    ) {
      w += 0.5;
    }
  }
  return w;
}

/**
 * Learn conservative personal taste & recipe preferences across a user's tasting history.
 */
export function learnPreferences(
  history: readonly TastingRecord[],
  currentCoffee?: Partial<CoffeeBag>,
  methodId?: BrewMethodId,
): LearnedPreferenceProfile {
  if (!history || history.length === 0) {
    return {
      sampleCount: 0,
      preferredRatioOffset: 0,
      preferredTempOffsetF: 0,
      preferredGrindOffsetUm: 0,
      preferredRoastLevels: [],
      preferredProcesses: [],
      likedFlavorTags: [],
      dislikedFlavorTags: [],
      confidence01: 0,
      summary: 'Taste a few cups together and we will start tailoring recipes around the flavors you love.',
    };
  }

  let ratioWeightedSum = 0;
  let ratioWeightTotal = 0;
  let ratioWeightSqSum = 0;
  let tempWeightedSum = 0;
  let tempWeightTotal = 0;
  let tempWeightSqSum = 0;
  let grindWeightedSum = 0;
  let grindWeightTotal = 0;
  let grindWeightSqSum = 0;

  const roastScores = new Map<
    RoastLevel,
    { sum: number; count: number; standouts: number }
  >();
  const procScores = new Map<
    ProcessMethod,
    { sum: number; count: number; standouts: number }
  >();
  const likedCounts = new Map<string, number>();
  const dislikedCounts = new Map<string, number>();

  let positiveCount = 0;

  for (const t of history) {
    const positive = isPositiveCup(t);
    const w = similarityWeight(t, currentCoffee, methodId);

    // Aggregate flavor tags (always collect from all tastings!)
    for (const tag of t.quick.flavorsLiked) {
      const norm = tag.trim().toLowerCase();
      if (norm) likedCounts.set(norm, (likedCounts.get(norm) ?? 0) + 1);
    }
    for (const tag of t.quick.flavorsNotLiked) {
      const norm = tag.trim().toLowerCase();
      if (norm) dislikedCounts.set(norm, (dislikedCounts.get(norm) ?? 0) + 1);
    }
    if (positive) {
      for (const word of t.cva.flavorWords.flavor) {
        const norm = word.trim().toLowerCase();
        if (norm) likedCounts.set(norm, (likedCounts.get(norm) ?? 0) + 1);
      }
    }

    // Track enjoyment score by roast & process ONLY when an actual enjoyment signal exists
    const hasRatingSignal =
      t.quick.ratingStars !== undefined ||
      t.cva.totalScore !== undefined ||
      t.dialIn.locked;
    if (hasRatingSignal) {
      const cupQuality =
        t.quick.ratingStars !== undefined
          ? t.quick.ratingStars
          : t.cva.totalScore !== undefined
            ? clamp((t.cva.totalScore - 70) / 5, 1, 5)
            : 4.5;
      const isStandout =
        t.dialIn.locked ||
        (t.quick.ratingStars !== undefined && t.quick.ratingStars >= 4.5) ||
        (t.cva.totalScore !== undefined && t.cva.totalScore >= 88);

      if (t.coffee.roastLevel !== 'unknown') {
        const cur = roastScores.get(t.coffee.roastLevel) ?? {
          sum: 0,
          count: 0,
          standouts: 0,
        };
        roastScores.set(t.coffee.roastLevel, {
          sum: cur.sum + cupQuality,
          count: cur.count + 1,
          standouts: cur.standouts + (isStandout ? 1 : 0),
        });
      }
      if (t.coffee.process !== 'unknown') {
        const cur = procScores.get(t.coffee.process) ?? {
          sum: 0,
          count: 0,
          standouts: 0,
        };
        procScores.set(t.coffee.process, {
          sum: cur.sum + cupQuality,
          count: cur.count + 1,
          standouts: cur.standouts + (isStandout ? 1 : 0),
        });
      }
    }

    // Parameter offsets: compare actual liked brew against its recommended/method baseline
    if (positive && isSupportedBrewMethodId(t.brew.methodId)) {
      positiveCount++;
      const methodSpec = getBrewMethod(t.brew.methodId);

      if (t.brew.ratio !== undefined && Number.isFinite(t.brew.ratio)) {
        const baselineRatio = t.brew.ratioRecommended ?? methodSpec.defaultRatio;
        const delta = clamp(t.brew.ratio - baselineRatio, -2.0, 2.0);
        ratioWeightedSum += delta * w;
        ratioWeightTotal += w;
        ratioWeightSqSum += w * w;
      }

      if (t.brew.tempF !== undefined && Number.isFinite(t.brew.tempF)) {
        const baselineTemp = t.brew.tempRecommendedF ?? methodSpec.defaultTempF;
        const delta = clamp(t.brew.tempF - baselineTemp, -8, 8);
        tempWeightedSum += delta * w;
        tempWeightTotal += w;
        tempWeightSqSum += w * w;
      }

      if (
        t.brew.grindTargetUm !== undefined &&
        Number.isFinite(t.brew.grindTargetUm)
      ) {
        const delta = clamp(
          t.brew.grindTargetUm - methodSpec.defaultGrindUm,
          -120,
          120,
        );
        grindWeightedSum += delta * w;
        grindWeightTotal += w;
        grindWeightSqSum += w * w;
      }
    }

    // Also incorporate directional symptom feedback softly (e.g., repeated "thin" -> nudge tighter ratio; repeated "sour" -> nudge finer/hotter)
    const sym = t.quick.symptom || t.dialIn.symptom;
    const sw = w * 0.45;
    if (sym === 'thin') {
      ratioWeightedSum += -0.45 * sw;
      ratioWeightTotal += sw;
      ratioWeightSqSum += sw * sw;
    } else if (sym === 'strong') {
      ratioWeightedSum += 0.45 * sw;
      ratioWeightTotal += sw;
      ratioWeightSqSum += sw * sw;
    } else if (sym === 'sour') {
      grindWeightedSum += -25 * sw;
      grindWeightTotal += sw;
      grindWeightSqSum += sw * sw;
      tempWeightedSum += 1.5 * sw;
      tempWeightTotal += sw;
      tempWeightSqSum += sw * sw;
    } else if (sym === 'bitter' || sym === 'astringent' || sym === 'burnt') {
      grindWeightedSum += 25 * sw;
      grindWeightTotal += sw;
      grindWeightSqSum += sw * sw;
      tempWeightedSum += -1.5 * sw;
      tempWeightTotal += sw;
      tempWeightSqSum += sw * sw;
    }
  }

  // Empirical Bayes shrinkage using Kish's effective sample size: n_eff = (sum w)^2 / sum(w^2)
  // Prevents a single heavily weighted brew from acting like multiple observations!
  const kishShrink = (wSum: number, wTotal: number, wSqSum: number): number => {
    if (wTotal <= 0 || wSqSum <= 0) return 0;
    const mean = wSum / wTotal;
    const nEff = (wTotal * wTotal) / wSqSum;
    const lambda = nEff / (nEff + SHRINKAGE_PRIOR_K0);
    return mean * lambda;
  };

  const shrunkRatio = kishShrink(ratioWeightedSum, ratioWeightTotal, ratioWeightSqSum);
  const shrunkTemp = kishShrink(tempWeightedSum, tempWeightTotal, tempWeightSqSum);
  const shrunkGrind = kishShrink(grindWeightedSum, grindWeightTotal, grindWeightSqSum);

  const preferredRatioOffset = Number(
    clamp(shrunkRatio, -MAX_RATIO_OFFSET, MAX_RATIO_OFFSET).toFixed(2),
  );
  const preferredTempOffsetF = Number(
    clamp(shrunkTemp, -MAX_TEMP_OFFSET_F, MAX_TEMP_OFFSET_F).toFixed(1),
  );
  const preferredGrindOffsetUm = Math.round(
    clamp(shrunkGrind, -MAX_GRIND_OFFSET_UM, MAX_GRIND_OFFSET_UM),
  );

  // Empirical Bayes roast & process preference score (prior mean 3.4, prior m=3 + standout bonus)
  // Prevents 1-2 average dark/med-dark cups from outranking 15+ light/med-light cups with 5★ Gold Locks!
  const bayesPreferenceScore = (s: {
    sum: number;
    count: number;
    standouts: number;
  }): number => (s.sum + 3 * 3.4) / (s.count + 3) + 0.08 * Math.min(3, s.standouts);

  const preferredRoastLevels = Array.from(roastScores.entries())
    .map(([r, s]) => ({ key: r, score: bayesPreferenceScore(s), count: s.count }))
    .filter((x) => x.score >= 3.65 && x.count >= 2)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.key)
    .slice(0, 3);

  const preferredProcesses = Array.from(procScores.entries())
    .map(([p, s]) => ({ key: p, score: bayesPreferenceScore(s), count: s.count }))
    .filter((x) => x.score >= 3.65 && x.count >= 2)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.key)
    .slice(0, 3);

  const likedFlavorTags = Array.from(likedCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const dislikedFlavorTags = Array.from(dislikedCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const confidence01 = Number(
    clamp(
      (positiveCount + history.length * 0.25) /
        (positiveCount + history.length * 0.25 + 6),
      0,
      0.95,
    ).toFixed(2),
  );

  const summaryParts: string[] = [];
  if (preferredRoastLevels.length > 0) {
    summaryParts.push(`you shine on ${preferredRoastLevels[0]!.replace('_', '-')} roasts`);
  }
  if (likedFlavorTags.length > 0) {
    summaryParts.push(
      `love ${likedFlavorTags
        .slice(0, 3)
        .map((x) => x.tag)
        .join(', ')}`,
    );
  }
  if (Math.abs(preferredRatioOffset) >= 0.15) {
    summaryParts.push(
      preferredRatioOffset < 0
        ? `enjoy slightly richer cups (${preferredRatioOffset.toFixed(1)} ratio)`
        : `enjoy clean, tea-like clarity (+${preferredRatioOffset.toFixed(1)} ratio)`,
    );
  }

  const cupWord = history.length === 1 ? 'cup' : 'cups';
  const summary =
    summaryParts.length > 0
      ? `Tuned to your palate across ${history.length} ${cupWord}: ${summaryParts.join(', ')}.`
      : `Tuned from ${history.length} ${cupWord} on your bar, keeping close to balanced sweet-spot physics.`;

  return {
    sampleCount: history.length,
    preferredRatioOffset,
    preferredTempOffsetF,
    preferredGrindOffsetUm,
    preferredRoastLevels,
    preferredProcesses,
    likedFlavorTags,
    dislikedFlavorTags,
    confidence01,
    summary,
  };
}
