/**
 * Bean-to-Brewer Physics Matchmaker (`BT-174`) & Bean-to-Recipe Causal Proof Engine (`BT-173`).
 *
 * Answers two vital real-world coffee drinker questions with zero hand-waving or generic filler:
 *   1. "Which brewer is best for THIS exact bag of coffee (overall and in my own gear)?" (`recommendBestBrewersForBag`)
 *   2. "How do I know this pour-over / xBloom / Philips recipe is genuinely dialed in for THESE beans?" (`buildBeanToRecipeProof`)
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import {
  ALL_BREW_METHOD_IDS,
  type BeanBrewerMatchReport,
  type BeanRecipeProofItem,
  type BrewMethodId,
  type BrewRecipe,
  type BrewerMatchCandidate,
  type CoffeeBag,
  type KalitaVariantId,
  type TempUnit,
} from '../contracts';
import { splitSensoryNotesList } from '../analytics/tasteAnalytics';
import { getKalitaVariantSpec } from '../gear/kalitaVariants';
import { getBrewMethod, isSupportedBrewMethodId } from '../gear/methods';
import {
  computeCo2Freshness,
  formatBrewDuration,
} from '../physics/brewEngine';
import { normalizeMethodId } from '../storage/schema';
import { recommendXBloomGrinderRpm } from '../xbloom/xbloomModel';

export interface RecommendBestBrewersOptions {
  readonly ownedBrewers?: readonly string[];
  readonly remainingGrams?: number | null;
  readonly activeMethodId?: BrewMethodId;
  readonly brewDate?: string;
}

export interface BeanToRecipeProofOptions {
  readonly methodId?: BrewMethodId;
  readonly tempUnit?: TempUnit;
  /** Exact displayed micron target (e.g. Omni-calibrated `D50 µm`) so proof & grinder tile never diverge (`BT-179`). */
  readonly effectiveGrindUm?: number;
  readonly isCardlessXbloom?: boolean;
  readonly xbloomRpm?: number;
  readonly xbloomGrindStep?: number;
  readonly kalitaVariant?: KalitaVariantId;
  readonly brewDate?: string;
}

const FLORAL_CITRUS_TEA_RE =
  /\b(?:jasmine|bergamot|floral|blossom|rose|hibiscus|honeysuckle|chamomile|lavender|earl grey|black tea|white tea|lemon|lime|grapefruit|yuzu|blood orange|mandarin|tangerine|citrus|peach|white peach|apricot|nectarine|blackcurrant|raspberry|cranberry)\b/i;

const FERMENT_JAMMY_TROPICAL_RE =
  /\b(?:wine|winey|boozy|rum|sangria|pineapple|mango|passion\s*fruit|guava|papaya|lychee|strawberry|blueberry|jammy|tropical|funky|compote|cherry liqueur|kombucha)\b/i;

const CHOCO_CARAMEL_NUT_SPICE_RE =
  /\b(?:chocolate|dark chocolate|milk chocolate|cocoa|cacao|fudge|mocha|caramel|toffee|butterscotch|brown sugar|maple|molasses|hazelnut|almond|walnut|pecan|praline|peanut|nutty|cinnamon|cardamom|clove|nutmeg|vanilla|toast|biscuit)\b/i;

const ETHIOPIAN_OR_FINES_VARIETAL_RE =
  /\b(?:heirloom|landrace|kurume|daga|wolisho|74110|74112|74158|pink\s*bourbon|chiroso|gesha|geisha|sl28|sl34)\b/i;

function clampScore(v: number): number {
  return Math.max(25, Math.min(99, Math.round(v)));
}

function isBagDecaf(bag: CoffeeBag | null): boolean {
  if (!bag) return false;
  const legacyFlag = (bag as unknown as { isDecaf?: boolean }).isDecaf;
  return Boolean(bag.decaf || legacyFlag);
}

function resolveOwnedBrewerSet(
  ownedRaw?: readonly string[],
): Set<BrewMethodId> {
  const out = new Set<BrewMethodId>();
  if (!ownedRaw) return out;
  for (const item of ownedRaw) {
    if (!item || !item.trim()) continue;
    const trimmed = item.trim();
    if (isSupportedBrewMethodId(trimmed)) {
      out.add(trimmed);
      continue;
    }
    const norm = normalizeMethodId(trimmed);
    if (isSupportedBrewMethodId(norm)) {
      out.add(norm);
    }
  }
  return out;
}

function formatBagDisplayName(bag: CoffeeBag | null): string {
  if (!bag) return 'Your Active Coffee';
  const name = bag.name.trim();
  const roaster = bag.roaster.trim();
  if (roaster && name) return `${roaster} · ${name}`;
  return name || roaster || 'Your Active Coffee';
}

function humanRoastTitle(roast: CoffeeBag['roastLevel'] | undefined): string {
  switch (roast) {
    case 'light':
      return 'Light Roast';
    case 'medium_light':
      return 'Medium-Light Roast';
    case 'medium':
      return 'Medium Roast';
    case 'medium_dark':
      return 'Medium-Dark Roast';
    case 'dark':
      return 'Dark Roast';
    default:
      return 'Specialty Roast';
  }
}

function humanProcessTitle(proc: CoffeeBag['process'] | undefined): string {
  switch (proc) {
    case 'washed':
      return 'Washed';
    case 'natural':
      return 'Natural';
    case 'honey':
      return 'Honey';
    case 'anaerobic':
      return 'Anaerobic';
    case 'carbonic':
      return 'Carbonic Maceration';
    case 'wet_hulled':
      return 'Wet-Hulled';
    case 'co_ferment':
      return 'Co-Ferment';
    case 'thermal_shock':
      return 'Thermal Shock';
    default:
      return 'Specialty Process';
  }
}

/**
 * Physics-grounded Best-Brewer Matchmaker (`BT-174`).
 * Evaluates all 26 calibrated brewers against the active coffee bag's roast density,
 * elevation, processing fines/solubility, decaf fragility, roast age, sensory flavor profile,
 * and leftover micro-dose grams.
 */
export function recommendBestBrewersForBag(
  bag: CoffeeBag | null,
  options: RecommendBestBrewersOptions = {},
): BeanBrewerMatchReport {
  const bagDisplayName = formatBagDisplayName(bag);
  const ownedSet = resolveOwnedBrewerSet(options.ownedBrewers);
  const hasOwnedList = ownedSet.size > 0;

  const rawRemaining =
    options.remainingGrams !== undefined
      ? options.remainingGrams
      : (bag?.remainingG ?? null);
  const remainingG =
    rawRemaining !== null &&
    rawRemaining !== undefined &&
    Number.isFinite(rawRemaining) &&
    rawRemaining > 0
      ? rawRemaining
      : null;
  const isMicroDose = remainingG !== null && remainingG > 4 && remainingG <= 14.5;

  const decaf = isBagDecaf(bag);
  const roast = bag?.roastLevel ?? 'medium';
  const proc = bag?.process ?? 'unknown';
  const elevM =
    bag?.elevationM !== undefined && Number.isFinite(bag.elevationM)
      ? bag.elevationM
      : null;
  const isHighAltitude =
    (elevM !== null && elevM >= 1800) ||
    bag?.elevationClass === 'very_high' ||
    bag?.elevationClass === 'high';
  const isLightOrMedLight = roast === 'light' || roast === 'medium_light';
  const isMedOrDark =
    roast === 'medium' || roast === 'medium_dark' || roast === 'dark';
  const isDarkLeaning = roast === 'medium_dark' || roast === 'dark';

  const notesList = bag
    ? splitSensoryNotesList([...(bag.bagNotes ?? []), bag.bagNotesRaw])
    : [];
  const notesText = notesList.join(' ');
  const topNotesLabel =
    notesList.slice(0, 2).join(' and ') ||
    (isLightOrMedLight ? 'floral and citrus' : 'chocolate and caramel');

  const isFloralCitrusWashed =
    !decaf &&
    ((isLightOrMedLight && (proc === 'washed' || proc === 'unknown')) ||
      isHighAltitude ||
      FLORAL_CITRUS_TEA_RE.test(notesText)) &&
    !isDarkLeaning;

  const isFermentNaturalHoney =
    proc === 'anaerobic' ||
    proc === 'carbonic' ||
    proc === 'co_ferment' ||
    proc === 'thermal_shock' ||
    proc === 'natural' ||
    proc === 'honey' ||
    FERMENT_JAMMY_TROPICAL_RE.test(notesText);

  const isChocoCaramelNut =
    isDarkLeaning ||
    (isMedOrDark && CHOCO_CARAMEL_NUT_SPICE_RE.test(notesText)) ||
    (!isLightOrMedLight && !isFloralCitrusWashed && !isFermentNaturalHoney);

  const todayIso = options.brewDate ?? new Date().toISOString().slice(0, 10);
  const freshness = bag
    ? computeCo2Freshness(
        bag.roastDate,
        todayIso,
        bag.isFrozen,
        bag.freezeDaysOffset,
      )
    : { days: null, stage: 'unknown' as const };
  const isRestedOlderBag =
    freshness.days !== null && freshness.days > 28 && !bag?.isFrozen;

  interface ScoredInternal {
    methodId: BrewMethodId;
    rawScore: number;
    score: number;
    reason: string;
    kalitaVariant?: KalitaVariantId;
    archetypeTag: string;
  }

  const scored: ScoredInternal[] = ALL_BREW_METHOD_IDS.map((methodId) => {
    const spec = getBrewMethod(methodId);
    let score = 68;
    let reason = `${spec.name} delivers balanced ${spec.extractionPhysics} extraction for ${topNotesLabel}.`;
    let kalitaVariant: KalitaVariantId | undefined;
    let archetypeTag = 'Balanced Pick';

    // Baseline versatility prior
    if (
      methodId === 'v60' ||
      methodId === 'switch' ||
      methodId === 'kalita' ||
      methodId === 'aeropress' ||
      methodId === 'xbloom'
    ) {
      score += 4;
    }

    // 1. Micro-Dose Leftover Remnant Physics (4g < remainingG <= 14.5g)
    if (isMicroDose && remainingG !== null) {
      const remLabel = `${Math.round(remainingG * 10) / 10}g`;
      if (methodId === 'cafec_deep_27') {
        score += 36;
        archetypeTag = 'Micro-Dose Saver';
        reason = `Only ${remLabel} left: Cafec Deep 27's narrow 27-degree cone triples column height on micro-doses so your final cup extracts sweet and full instead of channeling shallow.`;
      } else if (methodId === 'kalita') {
        score += 28;
        kalitaVariant = 'tsubame_155_copper';
        archetypeTag = 'Micro-Dose 155';
        reason = `With ${remLabel} remaining, the compact Kalita 155 floor keeps proper flat-bed depth so a small single cup never runs thin or watery.`;
      } else if (methodId === 'aeropress') {
        score += 24;
        archetypeTag = 'Micro-Dose Steep';
        reason = `AeroPress zero-bypass immersion holds ${remLabel} micro-doses in full contact with zero shallow-cone channeling.`;
      } else if (methodId === 'timemore_b75') {
        score += 12;
        reason = `${spec.name} handles compact ${remLabel} single-cup doses cleanly with low wall bypass.`;
      } else if (methodId === 'april') {
        score += 8;
        reason = `${spec.name} brews small 12g Nordic cups cleanly with low wall bypass.`;
      } else if (
        methodId === 'chemex' ||
        methodId === 'drip' ||
        methodId === 'press' ||
        methodId === 'philips5500'
      ) {
        score -= 18;
      }
    }

    // 2. Decaf Fines-Protection Physics (EA / Swiss-Water porous cell walls shatter into micro-fines)
    if (decaf) {
      if (methodId === 'switch') {
        score += 24;
        archetypeTag = 'Zero-Stall Decaf Pick';
        reason =
          'Decaf beans fracture into extra micro-fines; Hario Switch steeps in closed-valve immersion first so you get syrupy sweetness without paper-choking astringency.';
      } else if (methodId === 'nextlevel_pulsar') {
        score += 22;
        archetypeTag = 'Zero-Bypass Decaf';
        reason =
          'NextLevel Pulsar closed-valve saturation and 80mm flat dispersion prevent fragile decaf fines from channeling or stalling.';
      } else if (methodId === 'clever') {
        score += 21;
        archetypeTag = 'Foolproof Decaf';
        reason =
          'Adding water before coffee in Clever Dripper keeps porous decaf micro-fines suspended off the paper filter for a fast, sweet drain.';
      } else if (methodId === 'xbloom') {
        score += 20;
        archetypeTag = '60 RPM Low-Fines';
        reason =
          'xBloom Studio drops its 48mm burr speed to a gentle 60 RPM for decaf, slashing fines shatter while holding soothing temperature.';
      } else if (methodId === 'aeropress') {
        score += 15;
        reason =
          'AeroPress gentle pressure pushes past decaf micro-fines cleanly without bitter late-drawdown stalling.';
      } else if (methodId === 'chemex' || methodId === 'v60') {
        score -= 8;
      }
    }

    // 3. Floral / Citrus / Berry / Tea Washed Light or High-Altitude (>= 1,800m) Clarity Physics
    if (isFloralCitrusWashed && !decaf) {
      if (methodId === 'v60') {
        score += 23;
        archetypeTag = 'Peak Clarity Pick';
        reason = `Hario V60's 60-degree spiral ribs let high-density ${topNotesLabel} aromatics sparkle with crisp, transparent acidity.`;
      } else if (methodId === 'origami') {
        score += 22;
        archetypeTag = 'Floral Clarity Pick';
        reason = `Origami's 20 deep vertical air channels vent freely around cone paper, lifting delicate ${topNotesLabel} top notes with silky tea-like clarity.`;
      } else if (methodId === 'orea_v4') {
        score += 21;
        archetypeTag = 'Juicy Flat-Bed Pick';
        reason = `Orea V4's fast open floor pairs sparkling ${topNotesLabel} clarity with ripe flat-bottom stone-fruit sweetness.`;
      } else if (methodId === 'xbloom') {
        score += 19;
        archetypeTag = '70 RPM Precision';
        reason = `xBloom Studio grinds dense high-grown beans at 70 RPM for low fines and feeds precision spiral pulses to highlight ${topNotesLabel}.`;
      } else if (methodId === 'april') {
        score += 18;
        archetypeTag = 'Nordic Light-Roast Pick';
        reason = `April Brewer's raised floor fins and 1:16.7 Nordic profile frame delicate ${topNotesLabel} sweetness without astringency.`;
      } else if (methodId === 'cafec_deep_27') {
        score += 14;
        if (!isMicroDose) {
          reason = `Cafec Deep 27's fast Abaca cone paper lifts crisp ${topNotesLabel} aromatics on compact solo pours.`;
        }
      } else if (methodId === 'chemex') {
        score += 13;
        reason = `Chemex thick 3-ply paper strips heavy oils so ${topNotesLabel} finishes crystal-clean and tea-like.`;
      } else if (methodId === 'kalita' && !kalitaVariant) {
        score += 11;
        kalitaVariant = isMicroDose ? 'tsubame_155_copper' : 'tsubame_185_copper';
        reason = `Kalita Tsubame's embossed raised floor drains briskly without choking, pairing ${topNotesLabel} brightness with round wave-filter sweetness.`;
      } else if (methodId === 'moka' || methodId === 'turkish' || methodId === 'press') {
        score -= 10;
      }
    }

    // 4. Anaerobic / Natural / Honey / Co-Ferment / Winey / Tropical OR Rested (>28d) Lots
    if ((isFermentNaturalHoney || isRestedOlderBag) && !decaf) {
      const lotHook = isFermentNaturalHoney
        ? `${humanProcessTitle(proc).toLowerCase()} ${topNotesLabel}`
        : `rested (${freshness.days}d) ${topNotesLabel}`;
      if (methodId === 'switch') {
        score += 23;
        archetypeTag = isRestedOlderBag ? 'Rested-Bean Saver' : 'Jammy Hybrid Pick';
        reason = isRestedOlderBag
          ? `At ${freshness.days} days off roast, Hario Switch closed-valve immersion builds rich body and sweetness that open cones lose on low-gas beans.`
          : `Hario Switch combines an open aromatic bloom with a cooler closed-valve steep, polishing ${lotHook} into lush sweetness without boozy harshness.`;
      } else if (methodId === 'nextlevel_pulsar') {
        score += 21;
        archetypeTag = 'Zero-Bypass Sweetness';
        reason = `NextLevel Pulsar's valved dispersion cap extracts ${lotHook} uniformly at a coarser grind with zero channeling.`;
      } else if (methodId === 'clever') {
        score += 18;
        archetypeTag = 'Lush Steep & Release';
        reason = `Clever Dripper full immersion rounds out ${lotHook} while paper filtration keeps the finish syrupy and clean.`;
      } else if (methodId === 'aeropress') {
        score += 18;
        archetypeTag = 'Velvety Immersion Pick';
        reason = `AeroPress immersion plus gentle pressure concentrates ${lotHook} into a juicy, low-bitterness cup.`;
      } else if (methodId === 'timemore_b75') {
        score += 17;
        archetypeTag = 'Fast 20-Rib Flat Bed';
        reason = `Timemore B75's steep 75-degree walls and fast 20-rib floor prevent ${lotHook} fines from stalling late drawdown.`;
      }
    }

    // 5. Chocolate / Caramel / Nut / Spice Medium-to-Dark Roasts
    if (isChocoCaramelNut && !decaf) {
      if (methodId === 'kalita') {
        score += 23;
        if (!kalitaVariant) {
          kalitaVariant = isMicroDose ? 'wave_155_ceramic' : 'wave_185_ceramic';
        }
        archetypeTag = 'Round Sweetness Pick';
        reason = `Kalita Hasami Porcelain's flat wave bed and steady thermal mass maximize creamy ${topNotesLabel} sweetness with zero sharp edges.`;
      } else if (methodId === 'philips5500') {
        score += 21;
        archetypeTag = 'Effortless Crema & Milk';
        reason = `Philips 5500 LatteGo turns ${humanRoastTitle(roast).toLowerCase()} ${topNotesLabel} beans into plush crema-topped Americanos and silky LatteGo cappuccinos at 1 touch.`;
      } else if (methodId === 'fellow_stagg_x') {
        score += 19;
        archetypeTag = 'Vacuum Flat-Bed Body';
        reason = `Fellow Stagg [X] vacuum insulation and flat wave geometry build rich, syrupy ${topNotesLabel} body.`;
      } else if (methodId === 'press') {
        score += 18;
        archetypeTag = 'Plush Full-Body Pick';
        reason = `French Press metal mesh preserves natural coffee oils so ${topNotesLabel} tastes velvety, deep, and comforting.`;
      } else if (methodId === 'espresso' || methodId === 'flair_58') {
        score += 17;
        archetypeTag = 'Syrupy Espresso Pick';
        reason = `Soluble ${humanRoastTitle(roast).toLowerCase()} sugars caramelize beautifully under 9-bar extraction for rich ${topNotesLabel} crema.`;
      } else if (methodId === 'moka') {
        score += 14;
        reason = `Stovetop Moka Pot pressure highlights cozy ${topNotesLabel} intensity for classic cafe-style cups.`;
      }
    }

    if (methodId === 'kalita' && !kalitaVariant) {
      kalitaVariant = isMicroDose ? 'tsubame_155_copper' : 'tsubame_185_steel';
    }

    const cleanReason = reason.replace(/\b([A-Za-z]+)\s+\1\b/gi, '$1');
    return {
      methodId,
      rawScore: score,
      score: clampScore(score),
      reason: cleanReason,
      ...(kalitaVariant ? { kalitaVariant } : {}),
      archetypeTag,
    };
  });

  scored.sort((a, b) => {
    if (b.rawScore !== a.rawScore) return b.rawScore - a.rawScore;
    if (b.score !== a.score) return b.score - a.score;
    const aOwned = ownedSet.has(a.methodId) ? 1 : 0;
    const bOwned = ownedSet.has(b.methodId) ? 1 : 0;
    if (bOwned !== aOwned) return bOwned - aOwned;
    if (options.activeMethodId) {
      const aAct = a.methodId === options.activeMethodId ? 1 : 0;
      const bAct = b.methodId === options.activeMethodId ? 1 : 0;
      if (bAct !== aAct) return bAct - aAct;
    }
    return a.methodId.localeCompare(b.methodId);
  });

  const bestOverallRaw = scored[0]!;
  const ownedRanked = hasOwnedList
    ? scored.filter((item) => ownedSet.has(item.methodId))
    : [];
  const bestOwnedRaw = ownedRanked[0] ?? null;
  const runnerUpOwnedRaw = ownedRanked[1] ?? null;

  const toCandidate = (
    item: ScoredInternal,
    roleBadge?: string,
  ): BrewerMatchCandidate => {
    const spec = getBrewMethod(item.methodId);
    const isOwned = ownedSet.has(item.methodId);
    let badge = roleBadge ?? item.archetypeTag;
    if (!roleBadge) {
      if (bestOverallRaw.methodId === item.methodId && isOwned) {
        badge = isMicroDose ? 'Best in Your Gear · Micro-Dose' : 'Best Overall & Owned';
      } else if (bestOverallRaw.methodId === item.methodId) {
        badge = isMicroDose ? 'Micro-Dose Saver' : 'Best Overall';
      } else if (bestOwnedRaw?.methodId === item.methodId) {
        badge = 'Best in Your Gear';
      } else if (runnerUpOwnedRaw?.methodId === item.methodId) {
        badge = 'Runner-Up in Your Gear';
      }
    }
    return {
      methodId: item.methodId,
      methodName: spec.name,
      score: item.score,
      badge,
      headlineReason: item.reason,
      ...(item.kalitaVariant
        ? { recommendedKalitaVariant: item.kalitaVariant }
        : {}),
      isOwned,
    };
  };

  const bestOverall = toCandidate(
    bestOverallRaw,
    bestOverallRaw.methodId === bestOwnedRaw?.methodId
      ? isMicroDose
        ? 'Best in Your Gear · Micro-Dose'
        : 'Best Overall & Owned'
      : isMicroDose
        ? 'Micro-Dose Saver'
        : 'Best Overall',
  );
  const bestOwned = bestOwnedRaw
    ? toCandidate(
        bestOwnedRaw,
        bestOwnedRaw.methodId === bestOverallRaw.methodId
          ? bestOverall.badge
          : 'Best in Your Gear',
      )
    : null;
  const runnerUpOwned = runnerUpOwnedRaw
    ? toCandidate(runnerUpOwnedRaw, 'Runner-Up in Your Gear')
    : null;

  // Assemble top 6 distinct candidates, ensuring bestOwned & runnerUpOwned appear even if user owns niche gear
  const topIds = new Set<BrewMethodId>();
  const topCandidates: BrewerMatchCandidate[] = [];
  const pushUnique = (cand: BrewerMatchCandidate) => {
    if (topIds.has(cand.methodId)) return;
    topIds.add(cand.methodId);
    topCandidates.push(cand);
  };

  pushUnique(bestOverall);
  if (bestOwned) pushUnique(bestOwned);
  if (runnerUpOwned) pushUnique(runnerUpOwned);
  for (const item of scored) {
    if (topCandidates.length >= 6) break;
    pushUnique(toCandidate(item));
  }

  return {
    bagDisplayName,
    bestOwned,
    runnerUpOwned,
    bestOverall,
    topCandidates,
  };
}

/**
 * Bean-to-Recipe Causal Proof Engine (`BT-173`).
 * Generates 4 crisp, non-generic causal proof cards linking THIS exact bag's
 * roast/elevation, process/decaf/fines (incl. cardless xBloom Omni Step & RPM!),
 * post-roast CO2 age, and active brewer/Kalita geometry directly to the recipe numbers.
 */
export function buildBeanToRecipeProof(
  bag: CoffeeBag | null,
  recipe: BrewRecipe,
  options: BeanToRecipeProofOptions = {},
): readonly BeanRecipeProofItem[] {
  const methodId = options.methodId ?? recipe.methodId;
  const method = getBrewMethod(methodId);
  const tempUnit: TempUnit = options.tempUnit ?? 'F';
  const tempLabel =
    tempUnit === 'C'
      ? `${Math.round(recipe.tempC)}°C`
      : `${Math.round(recipe.tempF)}°F`;
  const slurryLabel =
    tempUnit === 'C'
      ? `${Math.round(recipe.predictedSlurryTempC)}°C`
      : `${Math.round(recipe.predictedSlurryTempF)}°F`;

  const decaf = isBagDecaf(bag);
  const roastTitle = humanRoastTitle(bag?.roastLevel);
  const procTitle = humanProcessTitle(bag?.process);
  const elevM =
    bag?.elevationM !== undefined && Number.isFinite(bag.elevationM) && bag.elevationM > 0
      ? Math.round(bag.elevationM)
      : null;

  const legacyNestedGrindUm = (
    recipe as unknown as { grind?: { targetUm?: number } }
  ).grind?.targetUm;
  const effectiveGrindUm = Math.round(
    options.effectiveGrindUm !== undefined &&
      Number.isFinite(options.effectiveGrindUm) &&
      options.effectiveGrindUm > 0
      ? options.effectiveGrindUm
      : recipe.predictedOpticalD50Um !== undefined &&
          Number.isFinite(recipe.predictedOpticalD50Um) &&
          recipe.predictedOpticalD50Um > 0
        ? recipe.predictedOpticalD50Um
        : legacyNestedGrindUm !== undefined &&
            Number.isFinite(legacyNestedGrindUm) &&
            legacyNestedGrindUm > 0
          ? legacyNestedGrindUm
          : recipe.grindUm,
  );
  const isOpticalD50 =
    (options.effectiveGrindUm !== undefined &&
      recipe.predictedOpticalD50Um !== undefined &&
      Math.round(options.effectiveGrindUm) ===
        Math.round(recipe.predictedOpticalD50Um)) ||
    (options.effectiveGrindUm === undefined &&
      recipe.predictedOpticalD50Um !== undefined);
  const grindDisplayToken = isOpticalD50
    ? `${effectiveGrindUm} µm D50`
    : `${effectiveGrindUm} µm`;

  // 1. Thermal & Bean-Density Proof ('thermal_density')
  const elevBadge =
    elevM !== null
      ? `${elevM.toLocaleString('en-US')}m Elevation`
      : bag?.elevationClass === 'very_high'
        ? 'Very High Altitude Lot'
        : bag?.elevationClass === 'high'
          ? 'High-Grown Hard Bean'
          : decaf
            ? 'Porous Decaf Cell Structure'
            : 'Balanced Cell Density';
  const thermalFactorLabel = `${roastTitle} · ${elevBadge}`;

  let thermalEffect: string;
  if (methodId === 'cold') {
    thermalEffect = `${tempLabel} cool 1:${recipe.ratio} immersion over ${formatBrewDuration(recipe.totalTimeS)} extracts sweet sugars slowly without harsh acids.`;
  } else if (recipe.wasBoilCapped) {
    const boilLabel =
      tempUnit === 'C'
        ? `${recipe.altitudeBoilCapC}°C`
        : `${recipe.altitudeBoilCapF}°F`;
    thermalEffect = `Local boiling cap (${boilLabel}) holds water at ${tempLabel}, paired with ${grindDisplayToken} to reach ${recipe.predictedEyPct}% EY.`;
  } else if (decaf) {
    thermalEffect = `${tempLabel} gentle water (slurry ~${slurryLabel}) dissolves porous decaf sugars cleanly without woody tail bitterness.`;
  } else if (
    bag?.roastLevel === 'light' ||
    bag?.roastLevel === 'medium_light' ||
    (elevM !== null && elevM >= 1800)
  ) {
    thermalEffect = `${tempLabel} brew water (slurry ~${slurryLabel}) supplies the thermal energy needed to unlock dense high-grown fruit sweetness.`;
  } else if (bag?.roastLevel === 'dark' || bag?.roastLevel === 'medium_dark') {
    thermalEffect = `${tempLabel} cooler water (slurry ~${slurryLabel}) tames fast-extracting dark-roast porosity so cocoa and caramel shine smoothly.`;
  } else {
    thermalEffect = `${tempLabel} balanced brew heat (slurry ~${slurryLabel}) hits sweet caramel-and-fruit equilibrium without harsh phenolics.`;
  }

  // 2. Processing, Cultivar & Fines-Control Proof ('process_fines')
  const varietalClean = bag?.varietal?.trim() || '';
  const originClean = bag?.origin?.trim() || '';
  const isFinesProneLot =
    decaf ||
    ETHIOPIAN_OR_FINES_VARIETAL_RE.test(`${varietalClean} ${originClean}`) ||
    bag?.process === 'natural' ||
    bag?.process === 'anaerobic' ||
    bag?.process === 'co_ferment' ||
    bag?.process === 'thermal_shock';

  const processFactorParts = [
    decaf ? 'Decaf' : procTitle,
    varietalClean || (originClean && originClean !== 'Unknown' ? originClean : ''),
  ].filter(Boolean);
  const processFactorLabel =
    processFactorParts.join(' · ') || `${procTitle} Solubility`;

  let processEffect: string;
  if (methodId === 'xbloom' || options.isCardlessXbloom) {
    const goal =
      bag?.roastLevel === 'light' || bag?.roastLevel === 'medium_light'
        ? 'clarity'
        : bag?.roastLevel === 'dark' || bag?.roastLevel === 'medium_dark'
          ? 'sweetness_body'
          : 'balanced';
    const rpm =
      options.xbloomRpm ??
      recommendXBloomGrinderRpm(bag ?? {}, goal).rpm;
    const omniStep =
      options.xbloomGrindStep ?? Math.round(recipe.grinderSetting);
    const modeTag = options.isCardlessXbloom ? 'Cardless Omni' : 'xBloom Studio';
    processEffect = decaf
      ? `${modeTag} Step ${omniStep} (${grindDisplayToken}) at ${rpm} RPM low-shear burr speed slashes brittle decaf fines for clean drainage.`
      : isFinesProneLot
        ? `${modeTag} Step ${omniStep} (${grindDisplayToken}) at ${rpm} RPM burr speed curbs micro-fines shatter to protect ${procTitle.toLowerCase()} clarity.`
        : `${modeTag} Step ${omniStep} (${grindDisplayToken}) at ${rpm} RPM feeds uniform 48mm particles for repeatable ${recipe.predictedEyPct}% extraction.`;
  } else if (methodId === 'turkish') {
    processEffect = `Powder-fine ${recipe.grinderSettingLabel} (${grindDisplayToken}) builds dense cezve suspension and velvety kaymak foam for ${decaf ? 'gentle decaf' : procTitle.toLowerCase()} sweetness.`;
  } else if (methodId === 'press') {
    processEffect = `Calibrated coarse ${recipe.grinderSettingLabel} (${grindDisplayToken}) keeps ${decaf ? 'porous decaf' : procTitle.toLowerCase()} immersion body rich without muddy cup silt.`;
  } else if (methodId === 'cold') {
    processEffect = `Coarse ${recipe.grinderSettingLabel} (${grindDisplayToken}) extracts smooth ${decaf ? 'decaf' : procTitle.toLowerCase()} fruit-and-cocoa sweetness without cloudy sediment.`;
  } else if (methodId === 'siphon') {
    processEffect = `Balanced ${recipe.grinderSettingLabel} (${grindDisplayToken}) matches ${decaf ? 'decaf' : procTitle.toLowerCase()} upper-globe immersion and clean cloth vacuum filtration.`;
  } else if (methodId === 'philips5500') {
    processEffect = `${recipe.grinderSettingLabel} (${grindDisplayToken} internal ceramic gap, adjusted ONLY while grinding) prevents ${decaf ? 'porous decaf' : procTitle.toLowerCase()} puck channeling.`;
  } else if (methodId === 'espresso' || methodId === 'flair_58') {
    processEffect = `Tuned to ${recipe.grinderSettingLabel} (${grindDisplayToken}) against 9-bar puck channeling and fines migration on ${decaf ? 'porous decaf' : procTitle.toLowerCase()} beans.`;
  } else if (methodId === 'moka') {
    processEffect = `Dialed to ${recipe.grinderSettingLabel} (${grindDisplayToken}) for steady steam-pressure puck resistance without harsh ${decaf ? 'decaf' : procTitle.toLowerCase()} sputter.`;
  } else if (methodId === 'aeropress') {
    processEffect = `Calibrated to ${recipe.grinderSettingLabel} (${grindDisplayToken}) for a smooth low-pressure cap press and syrupy ${decaf ? 'decaf' : procTitle.toLowerCase()} clarity.`;
  } else if (methodId === 'clever') {
    processEffect = `Dialed to ${recipe.grinderSettingLabel} (${grindDisplayToken}) with water-first dosing so ${decaf ? 'fragile decaf' : procTitle.toLowerCase()} fines stay off the #4 cone paper.`;
  } else if (decaf) {
    processEffect = `Coarsened to ${recipe.grinderSettingLabel} (${grindDisplayToken}) with ${recipe.agitationLevel} handling so fragile decaf fines never blind your paper filter.`;
  } else if (isFinesProneLot) {
    processEffect = `Dialed to ${recipe.grinderSettingLabel} (${grindDisplayToken}) with ${recipe.agitationLevel} agitation so ${varietalClean || procTitle.toLowerCase()} fines never stall drawdown.`;
  } else {
    processEffect = `Calibrated to ${recipe.grinderSettingLabel} (${grindDisplayToken}) on ${recipe.grinderName} for clean, channel-free ${procTitle.toLowerCase()} flow.`;
  }

  // 3. Roast-Age CO2 Degassing & Bloom / Steep Proof ('age_bloom')
  const todayIso = options.brewDate ?? new Date().toISOString().slice(0, 10);
  const co2 = bag
    ? computeCo2Freshness(
        bag.roastDate,
        todayIso,
        bag.isFrozen,
        bag.freezeDaysOffset,
      )
    : { days: recipe.co2FreshnessDays, stage: recipe.co2FreshnessStage };
  const days = co2.days ?? recipe.co2FreshnessDays;

  let ageFactorLabel: string;
  if (bag?.isFrozen) {
    ageFactorLabel =
      days !== null
        ? `Cryo-Frozen Vault (${days}d Effective Age)`
        : 'Cryo-Frozen Bean Vault';
  } else if (days !== null) {
    const stageTag =
      days <= 4
        ? 'Ultra-Fresh CO2'
        : days <= 24
          ? 'Peak Degas Window'
          : days <= 42
            ? 'Mellow Rested'
            : 'Low-Gas Rested';
    ageFactorLabel = `Day ${days} Off Roast · ${stageTag}`;
  } else {
    ageFactorLabel = 'Balanced CO2 Degas Baseline';
  }

  let ageEffect: string;
  if (methodId === 'turkish') {
    ageEffect =
      days !== null && days <= 6
        ? `Fresh ${days}d CO2 micro-foam rise across ${recipe.doseG}g powder grounds builds glossy kaymak before first boil at 1:${recipe.ratio}.`
        : `Gradual 1:${recipe.ratio} cezve simmer across ${recipe.doseG}g grounds lifts dense micro-foam rise before first boil.`;
  } else if (methodId === 'press') {
    ageEffect = `Crust stir and degas settle window across ${recipe.doseG}g grounds at 1:${recipe.ratio} vents roast CO2 cleanly before skimming.`;
  } else if (methodId === 'cold') {
    ageEffect = `Initial stir and ${formatBrewDuration(recipe.totalTimeS)} cold-steep CO2 release allowance saturate ${recipe.doseG}g grounds evenly at 1:${recipe.ratio}.`;
  } else if (methodId === 'siphon') {
    ageEffect = `Vacuum agitation and gentle dome settle across ${recipe.doseG}g grounds vent roast CO2 smoothly at 1:${recipe.ratio}.`;
  } else if (
    methodId === 'espresso' ||
    methodId === 'flair_58' ||
    methodId === 'philips5500'
  ) {
    ageEffect =
      days !== null && days <= 6
        ? `Pre-infusion CO2 crema control tames fresh ${days}d gas across the ${recipe.doseG}g puck at 1:${recipe.ratio}.`
        : `Pre-infusion CO2 crema control saturates the ${recipe.doseG}g puck evenly for balanced 1:${recipe.ratio} (${recipe.expectedYieldG}g) extraction.`;
  } else if (methodId === 'moka') {
    ageEffect = `Pre-warmed boiler water controls CO2 steam expansion through the ${recipe.doseG}g basket across your 1:${recipe.ratio} stovetop pull.`;
  } else if (methodId === 'aeropress') {
    ageEffect = `Gentle wet-steep CO2 release inside the sealed chamber vents ${recipe.doseG}g grounds cleanly before your smooth 1:${recipe.ratio} press.`;
  } else if (methodId === 'clever') {
    ageEffect = `Water-first immersion steep across ${recipe.doseG}g grounds vents roast CO2 upward before your clean 1:${recipe.ratio} valve release.`;
  } else if (recipe.bloomTimeS > 0 && recipe.bloomWaterG > 0) {
    ageEffect =
      days !== null && days <= 5
        ? `${recipe.bloomTimeS}s bloom with ${Math.round(recipe.bloomWaterG)}g water vents vigorous trapped roast gas before main pours begin.`
        : days !== null && days > 30
          ? `${recipe.bloomTimeS}s bloom with ${Math.round(recipe.bloomWaterG)}g water wets low-gas grounds gently while ${grindDisplayToken} recovers full sweetness.`
          : `${recipe.bloomTimeS}s bloom with ${Math.round(recipe.bloomWaterG)}g water releases CO2 pockets evenly so main pours extract uniformly.`;
  } else {
    ageEffect = `Gentle 1:${recipe.ratio} saturation across ${recipe.doseG}g grounds releases trapped roast gas evenly over ${formatBrewDuration(recipe.totalTimeS)}.`;
  }

  // 4. Brewer Hydrodynamics & Ratio Proof ('geometry_ratio')
  const activeKalitaId = options.kalitaVariant ?? recipe.kalitaVariant;
  let geometryFactorLabel = `${method.name} · 1:${recipe.ratio} Ratio`;
  let geometryEffect: string;

  if (methodId === 'kalita' && activeKalitaId) {
    const kv = getKalitaVariantSpec(activeKalitaId);
    geometryFactorLabel = `${kv.shortLabel} (${kv.tag}) · 1:${recipe.ratio}`;
    geometryEffect = `1:${recipe.ratio} ratio (${recipe.doseG}g to ${Math.round(recipe.waterG)}g) through ${kv.paperLabel} (${grindDisplayToken}) targets ${recipe.predictedEyPct}% EY in ${formatBrewDuration(recipe.totalTimeS)}.`;
  } else if (methodId === 'philips5500') {
    geometryFactorLabel = `Philips 5500 LatteGo · ${recipe.doseG}g Dry Coffee`;
    geometryEffect = `1:${recipe.ratio} dispense (~${Math.round(recipe.expectedYieldG)}g out at ${recipe.predictedTdsPct}% TDS) hits ${recipe.predictedEyPct}% EY without single-puck bitterness.`;
  } else if (methodId === 'xbloom') {
    geometryFactorLabel = `xBloom Kinematic Spout · 1:${recipe.ratio}`;
    geometryEffect = `1:${recipe.ratio} program (${recipe.steps.length} precision pours, ${recipe.doseG}g to ${Math.round(recipe.waterG)}g) targets ${recipe.predictedEyPct}% EY in ${formatBrewDuration(recipe.totalTimeS)}.`;
  } else {
    geometryEffect = `1:${recipe.ratio} ratio (${recipe.doseG}g coffee to ${Math.round(recipe.waterG)}g water, ~${Math.round(recipe.expectedYieldG)}g in cup) targets ${recipe.predictedEyPct}% EY in ${formatBrewDuration(recipe.totalTimeS)}.`;
  }

  return [
    {
      id: 'thermal_density',
      factorLabel: thermalFactorLabel,
      recipeEffect: thermalEffect,
    },
    {
      id: 'process_fines',
      factorLabel: processFactorLabel,
      recipeEffect: processEffect,
    },
    {
      id: 'age_bloom',
      factorLabel: ageFactorLabel,
      recipeEffect: ageEffect,
    },
    {
      id: 'geometry_ratio',
      factorLabel: geometryFactorLabel,
      recipeEffect: geometryEffect,
    },
  ];
}
