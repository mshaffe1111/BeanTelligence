/**
 * "Blind Sip & Foil Scratch-Off Reveal" Palate Match Engine & 3-Cup Salami Split-Pour Mini-Lesson (`v2.2.0` Sprint 15).
 *
 * Evaluates a user's blind flavor picks against the roaster's printed bag notes using both:
 *   1. Exact / sub-descriptor note matches (100% credit, e.g. "Peach" <-> "White Peach")
 *   2. 9-Family SCA Coffee Taster's Flavor Wheel sibling matches (75% credit, e.g. "Apricot" <-> "Peach" in Fruity,
 *      "Cocoa" <-> "Dark Chocolate" in Nutty / Cocoa, "Honey" <-> "Toffee" in Sweet)
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports, zero emoji, zero em-dashes.
 */

import type {
  BlindPalateFamilyMatch,
  BlindPalateMatchResult,
  BrewRecipe,
  SalamiSplitPourLesson,
} from '../contracts';
import {
  formatSensoryNoteDisplay,
  matchNoteToFlavorFamilies,
  splitSensoryNotesList,
} from '../analytics/tasteAnalytics';
import { FLAVOR_WHEEL_FAMILIES } from './scoring';

const FAMILY_META_BY_ID = new Map(
  FLAVOR_WHEEL_FAMILIES.map((f) => [f.id, f] as const),
);

function normalizeDescriptorToken(note: string): string {
  return note
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function dedupeFormattedNotes(rawNotes: readonly string[]): string[] {
  const split = splitSensoryNotesList(rawNotes);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of split) {
    const formatted = formatSensoryNoteDisplay(item);
    const key = normalizeDescriptorToken(formatted);
    if (!formatted || !key || seen.has(key)) continue;
    seen.add(key);
    out.push(formatted);
  }
  return out;
}

function isDirectDescriptorHit(pickedNorm: string, roasterNorm: string): boolean {
  if (!pickedNorm || !roasterNorm) return false;
  if (pickedNorm === roasterNorm) return true;
  // Handle specific modifier variants ("peach" <-> "white peach", "chocolate" <-> "milk chocolate")
  if (pickedNorm.length >= 4 && roasterNorm.includes(pickedNorm)) {
    return true;
  }
  if (roasterNorm.length >= 4 && pickedNorm.includes(roasterNorm)) {
    return true;
  }
  return false;
}

/**
 * Score a blind tasting attempt against the roaster's printed bag notes with warm,
 * encouraging head-barista celebration prose.
 */
export function computeBlindPalateMatch(
  pickedNotes: readonly string[],
  roasterBagNotes: readonly string[],
): BlindPalateMatchResult {
  const picked = dedupeFormattedNotes(pickedNotes ?? []);
  const roaster = dedupeFormattedNotes(roasterBagNotes ?? []);

  if (picked.length === 0) {
    return {
      matchScore0to100: 0,
      exactMatches: [],
      familyMatches: [],
      missedRoasterNotes: roaster,
      bonusNotesTasted: [],
      headline: 'Pick 1 to 3 Blind Flavors First',
      celebrationCopy:
        'Take a warm sip before peeking at the bag, tap 1 to 3 flavors that jump out to you, and peel the roaster seal to compare.',
    };
  }

  if (roaster.length === 0) {
    return {
      matchScore0to100: 88,
      exactMatches: [],
      familyMatches: [],
      missedRoasterNotes: [],
      bonusNotesTasted: picked,
      headline: 'Pure Blind Tasting Logged',
      celebrationCopy: `This bag has no printed roaster notes to bias you, so your blind picks (${picked.join(', ')}) set the official flavor benchmark for this lot.`,
    };
  }

  const matchedRoasterIndices = new Set<number>();
  const matchedPickedIndices = new Set<number>();
  const exactMatches: string[] = [];
  const familyMatches: BlindPalateFamilyMatch[] = [];

  // Pass 1: Exact / direct descriptor hits (100% credit)
  picked.forEach((pNote, pIdx) => {
    const pNorm = normalizeDescriptorToken(pNote);
    for (let rIdx = 0; rIdx < roaster.length; rIdx++) {
      if (matchedRoasterIndices.has(rIdx)) continue;
      const rNote = roaster[rIdx]!;
      const rNorm = normalizeDescriptorToken(rNote);
      if (isDirectDescriptorHit(pNorm, rNorm)) {
        matchedRoasterIndices.add(rIdx);
        matchedPickedIndices.add(pIdx);
        exactMatches.push(rNote);
        break;
      }
    }
  });

  // Pass 2: SCA 9-Family Flavor Wheel sibling matches (78% credit)
  picked.forEach((pNote, pIdx) => {
    if (matchedPickedIndices.has(pIdx)) return;
    const pFams = matchNoteToFlavorFamilies(pNote);
    if (pFams.length === 0) return;

    for (let rIdx = 0; rIdx < roaster.length; rIdx++) {
      if (matchedRoasterIndices.has(rIdx)) continue;
      const rNote = roaster[rIdx]!;
      const rFams = matchNoteToFlavorFamilies(rNote);
      const sharedFamId = pFams.find((fid) => rFams.includes(fid));
      if (sharedFamId) {
        matchedRoasterIndices.add(rIdx);
        matchedPickedIndices.add(pIdx);
        const famMeta = FAMILY_META_BY_ID.get(sharedFamId);
        familyMatches.push({
          pickedNote: pNote,
          matchedRoasterNote: rNote,
          familyId: sharedFamId,
          familyLabel: famMeta?.label ?? 'Shared Flavor Family',
          colorHex: famMeta?.colorHex ?? '#C29240',
        });
        break;
      }
    }
  });

  const missedRoasterNotes = roaster.filter(
    (_, rIdx) => !matchedRoasterIndices.has(rIdx),
  );
  const bonusNotesTasted = picked.filter(
    (_, pIdx) => !matchedPickedIndices.has(pIdx),
  );

  // Compute generous, honest [0..100] palate alignment score
  const denom = Math.max(1, Math.min(roaster.length, Math.max(2, picked.length)));
  const rawPoints = exactMatches.length * 1.0 + familyMatches.length * 0.8;
  const basePct = (rawPoints / denom) * 100;
  // Reward curiosity even when water chemistry / temperature highlights a different facet of the bean
  const curiosityFloor =
    exactMatches.length + familyMatches.length > 0 ? 45 : 22;
  const matchScore0to100 = Math.round(
    Math.min(100, Math.max(curiosityFloor, basePct)),
  );

  const totalHits = exactMatches.length + familyMatches.length;
  let headline: string;
  let celebrationCopy: string;

  if (exactMatches.length >= 2 || (exactMatches.length >= 1 && matchScore0to100 >= 90)) {
    headline = `Roaster-Level Palate (${matchScore0to100}% Match)`;
    const hitList = [
      ...exactMatches,
      ...familyMatches.map(
        (fm) => `${fm.pickedNote} (${fm.familyLabel} match for ${fm.matchedRoasterNote})`,
      ),
    ].join(', ');
    celebrationCopy = `Dead-on blind call: you nailed ${hitList} before peeling the foil.`;
  } else if (totalHits >= 1) {
    headline =
      exactMatches.length > 0
        ? `${totalHits}/${roaster.length} Palate & Flavor-Wheel Match (${matchScore0to100}%)`
        : `${familyMatches.length}/${roaster.length} Flavor-Family Match (${matchScore0to100}%)`;
    const parts: string[] = [];
    if (exactMatches.length > 0) {
      parts.push(`spotted ${exactMatches.join(' and ')} directly`);
    }
    if (familyMatches.length > 0) {
      const famPairs = familyMatches
        .map(
          (fm) =>
            `${fm.pickedNote} right alongside the roaster's ${fm.matchedRoasterNote} (${fm.familyLabel} family)`,
        )
        .join(' and ');
      parts.push(`tasted ${famPairs}`);
    }
    celebrationCopy = `Great blind tasting: you ${parts.join(' and ')}.${
      missedRoasterNotes.length > 0
        ? ` As the cup cools into 130-145°F, listen for ${missedRoasterNotes.slice(0, 2).join(' and ')} opening up.`
        : ''
    }`;
  } else {
    headline = 'Unique Cup Perspective Logged';
    celebrationCopy = `You tasted ${picked.join(' and ')}, while the roaster printed ${roaster.join(', ')}. Water minerals, grind size, and cup temperature shift which notes step forward first, and your own palate is always valid.`;
  }

  return {
    matchScore0to100,
    exactMatches,
    familyMatches,
    missedRoasterNotes,
    bonusNotesTasted,
    headline,
    celebrationCopy,
  };
}

/**
 * Canonical 3-Cup "Salami Shot / Split-Pour" Sensory Extraction Mini-Lesson (`v2.2.0` Sprint 15).
 */
export const SALAMI_SPLIT_POUR_LESSON: SalamiSplitPourLesson = {
  title: '3-Cup Salami Split-Pour Mini-Lesson',
  subtitle:
    'Taste how acids, sugars, and bitter tannins dissolve in sequence during a single brew.',
  howToRunIt:
    'Line up 3 warm mugs under your dripper (or espresso spout) and swap mugs at one-third and two-thirds of your total brew time so each mug catches one extraction phase.',
  cups: [
    {
      cupNumber: 1,
      phaseId: 'early_acids',
      title: 'Cup 1: Bright Fruit Acids & Aroma Salts',
      extractionWindowLabel: 'First 1/3 of Brew',
      timeShareLabel: '0% to 33% elapsed',
      dominantCompounds:
        'Fast-dissolving citric, malic, and phosphoric acids, potassium salts, and volatile floral esters.',
      whatYouTaste:
        'Intense, punchy citrus or berry brightness with heavy body and salty-tart concentration. By itself it tastes under-extracted!',
      dialInTakeaway:
        'If your finished daily cup tastes like Cup 1 (sharp and sour), grind a notch finer or brew 2 to 3°F warmer so Cup 2 sugars catch up.',
    },
    {
      cupNumber: 2,
      phaseId: 'mid_sugars',
      title: 'Cup 2: Caramelized Maillard Sugars',
      extractionWindowLabel: 'Middle 1/3 of Brew',
      timeShareLabel: '33% to 67% elapsed',
      dominantCompounds:
        'Medium-solubility sucrose, caramelized Maillard furanones, honeyed polysaccharides, and round melanoidins.',
      whatYouTaste:
        'Lush brown-sugar sweetness, stone-fruit roundness, and smooth syrupy balance that bridges Cup 1 sparkle.',
      dialInTakeaway:
        'Cup 2 is the sweet bridge that turns sharp fruit acids into ripe peach, honey, and milk chocolate.',
    },
    {
      cupNumber: 3,
      phaseId: 'late_tannins',
      title: 'Cup 3: Pale Dry Polyphenols & Structure',
      extractionWindowLabel: 'Final 1/3 of Brew',
      timeShareLabel: '67% to 100% elapsed',
      dominantCompounds:
        'Slow-diffusing chlorogenic acid lactones, phenylindanes, and high-molecular-weight plant polyphenols.',
      whatYouTaste:
        'Pale, watery, tea-thin liquid with dry roast bitterness and tongue-coating astringency on its own.',
      dialInTakeaway:
        'If your finished cup tastes harsh or papery like too much Cup 3, coarsen your grind or pull the dripper 15s earlier.',
    },
  ],
  combineAllThreeTip:
    'Sip Cup 1, Cup 2, and Cup 3 separately first, then pour Cup 1 + Cup 2 together (sweet and juicy!) before adding splashes of Cup 3 to feel the exact moment balance tips into dryness.',
  evidenceTier: 'peer_reviewed',
};

/**
 * Tailor the 3-Cup Salami Split-Pour swap timestamps to the user's active `BrewRecipe` when available.
 */
export function buildSalamiSplitPourLesson(
  recipe?: Pick<BrewRecipe, 'totalTimeS' | 'expectedYieldG'> | null,
): SalamiSplitPourLesson {
  if (!recipe || !Number.isFinite(recipe.totalTimeS) || recipe.totalTimeS < 15) {
    return SALAMI_SPLIT_POUR_LESSON;
  }
  const t1 = Math.round(recipe.totalTimeS / 3);
  const t2 = Math.round((recipe.totalTimeS * 2) / 3);
  const t3 = Math.round(recipe.totalTimeS);
  const fmt = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? `0${s}` : String(s)}`;
  };

  return {
    ...SALAMI_SPLIT_POUR_LESSON,
    cups: [
      {
        ...SALAMI_SPLIT_POUR_LESSON.cups[0],
        timeShareLabel: `0:00 to ${fmt(t1)}`,
      },
      {
        ...SALAMI_SPLIT_POUR_LESSON.cups[1],
        timeShareLabel: `${fmt(t1)} to ${fmt(t2)}`,
      },
      {
        ...SALAMI_SPLIT_POUR_LESSON.cups[2],
        timeShareLabel: `${fmt(t2)} to ${fmt(t3)}`,
      },
    ],
  };
}
