/**
 * Botanical Origin Flavor Family Classifier ("Sunlit Studio Counter" Shelf Spines).
 *
 * Maps any CoffeeBag into one of the 7 canonical Onyx/DAK botanical flavor families
 * using tasting notes (lead-note weighted), processing method, varietal, origin,
 * bag name clues, and roast level so multi-bag shelves read like a specialty roaster
 * gallery rather than uniform fallback tiles.
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import type {
  BagFlavorPalette,
  BagFlavorPaletteId,
  CoffeeBag,
} from '../contracts';

export const ALL_BOTANICAL_FLAVOR_FAMILIES = [
  'floral',
  'berry',
  'citrus',
  'stonefruit',
  'chocolate',
  'herbal',
  'boozy',
] as const;

export type BotanicalFlavorFamily =
  (typeof ALL_BOTANICAL_FLAVOR_FAMILIES)[number];

export interface BotanicalFlavorClassification {
  family: BotanicalFlavorFamily;
  label: string;
  accentHex: string;
}

/** Exact vibrant non-brown WCAG-verified palette hexes locked in docs/RESET_BLUEPRINT.md. */
export const BOTANICAL_FLAVOR_META: Record<
  BotanicalFlavorFamily,
  BotanicalFlavorClassification
> = {
  floral: {
    family: 'floral',
    label: 'Floral & Jasmine',
    accentHex: '#D4920A',
  },
  berry: {
    family: 'berry',
    label: 'Berry & Hibiscus',
    accentHex: '#C4255C',
  },
  citrus: {
    family: 'citrus',
    label: 'Citrus & Bergamot',
    accentHex: '#E05A1E',
  },
  stonefruit: {
    family: 'stonefruit',
    label: 'Stonefruit & Honey',
    accentHex: '#E26D5A',
  },
  chocolate: {
    family: 'chocolate',
    label: 'Chocolate & Caramel',
    accentHex: '#2E5266',
  },
  herbal: {
    family: 'herbal',
    label: 'Herbal & Tea',
    accentHex: '#147A5E',
  },
  boozy: {
    family: 'boozy',
    label: 'Boozy & Fermented',
    accentHex: '#8E2965',
  },
};

const NOTE_KEYWORDS: Record<BotanicalFlavorFamily, readonly string[]> = {
  floral: [
    'jasmine',
    'honeysuckle',
    'rose',
    'blossom',
    'orange blossom',
    'lavender',
    'chamomile',
    'violet',
    'lilac',
    'magnolia',
    'elderflower',
    'floral',
    'flower',
    'perfume',
    'geranium',
    'orchid',
    'neroli',
    'hibiscus tea',
  ],
  berry: [
    'blueberry',
    'strawberry',
    'raspberry',
    'blackberry',
    'blackcurrant',
    'black currant',
    'red currant',
    'cassis',
    'cranberry',
    'cherry',
    'hibiscus',
    'jam',
    'berry',
    'berries',
    'pomegranate',
    'concord',
    'grape',
    'mulberry',
    'acai',
    'fruit punch',
    'watermelon',
  ],
  citrus: [
    'bergamot',
    'lemon',
    'lime',
    'blood orange',
    'orange',
    'tangerine',
    'clementine',
    'grapefruit',
    'yuzu',
    'mandarin',
    'pomelo',
    'kumquat',
    'citrus',
    'zest',
    'lemonade',
    'marmalade',
    'citric',
  ],
  stonefruit: [
    'peach',
    'white peach',
    'nectarine',
    'apricot',
    'mango',
    'papaya',
    'passionfruit',
    'passion fruit',
    'pineapple',
    'guava',
    'lychee',
    'melon',
    'cantaloupe',
    'apple',
    'pear',
    'plum',
    'kiwi',
    'fig',
    'date',
    'tamarind',
    'honey',
    'tropical',
    'stonefruit',
    'stone fruit',
    'raisin',
    'dried fruit',
  ],
  chocolate: [
    'dark chocolate',
    'milk chocolate',
    'chocolate',
    'cocoa',
    'cacao',
    'fudge',
    'brownie',
    'mocha',
    'hazelnut',
    'almond',
    'walnut',
    'peanut',
    'pecan',
    'pistachio',
    'praline',
    'marzipan',
    'caramel',
    'toffee',
    'butterscotch',
    'brown sugar',
    'panela',
    'molasses',
    'maple',
    'vanilla',
    'nougat',
    'marshmallow',
    'graham',
    'biscuit',
    'pastry',
    'nutty',
    'nuts',
    'cane sugar',
    'butter',
  ],
  herbal: [
    'black tea',
    'green tea',
    'oolong',
    'white tea',
    'earl grey',
    'tea-like',
    'tea',
    'mint',
    'spearmint',
    'peppermint',
    'sage',
    'lemongrass',
    'thyme',
    'basil',
    'cedar',
    'pine',
    'eucalyptus',
    'cardamom',
    'clove',
    'cinnamon',
    'ginger',
    'nutmeg',
    'spice',
    'spiced',
    'herbal',
    'botanical',
    'tobacco',
    'earthy',
    'woody',
    'savory',
  ],
  boozy: [
    'red wine',
    'white wine',
    'winey',
    'wine',
    'champagne',
    'cognac',
    'rum',
    'whiskey',
    'whisky',
    'brandy',
    'amaretto',
    'sangria',
    'cider',
    'kombucha',
    'boozy',
    'fermented',
    'funky',
    'liqueur',
    'port',
    'sherry',
    'bourbon barrel',
  ],
};

function buildFamilyRegex(keywords: readonly string[]): RegExp {
  const escaped = keywords.map((k) =>
    k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  );
  return new RegExp(`\\b(?:${escaped.join('|')})\\b`, 'i');
}

/** Pre-compiled once at module load for O(1) keystroke speed across 200+ coffees. */
const PRECOMPILED_NOTE_REGEX: Record<BotanicalFlavorFamily, RegExp> = {
  floral: buildFamilyRegex(NOTE_KEYWORDS.floral),
  berry: buildFamilyRegex(NOTE_KEYWORDS.berry),
  citrus: buildFamilyRegex(NOTE_KEYWORDS.citrus),
  stonefruit: buildFamilyRegex(NOTE_KEYWORDS.stonefruit),
  chocolate: buildFamilyRegex(NOTE_KEYWORDS.chocolate),
  herbal: buildFamilyRegex(NOTE_KEYWORDS.herbal),
  boozy: buildFamilyRegex(NOTE_KEYWORDS.boozy),
};

/**
 * Classify a CoffeeBag into one of the 7 canonical Onyx/DAK botanical flavor families.
 */
export function classifyCoffeeFlavorFamily(
  bag: Pick<
    CoffeeBag,
    | 'name'
    | 'bagNotes'
    | 'bagNotesRaw'
    | 'process'
    | 'roastLevel'
    | 'origin'
    | 'varietal'
  >,
): BotanicalFlavorClassification {
  const scores: Record<BotanicalFlavorFamily, number> = {
    floral: 0,
    berry: 0,
    citrus: 0,
    stonefruit: 0,
    chocolate: 0,
    herbal: 0,
    boozy: 0,
  };

  // 1. Tasting notes (highest fidelity signal; lead note carries an extra +1.2 dominance weight)
  const noteTokens: string[] = [
    ...(bag.bagNotes ?? []),
    ...(bag.bagNotesRaw
      ? bag.bagNotesRaw.split(/[,;\n/|•]+/).map((s) => s.trim())
      : []),
  ].filter(Boolean);

  const uniqueNotes = Array.from(
    new Set(noteTokens.map((n) => n.toLowerCase())),
  );

  let noteHits = 0;
  uniqueNotes.forEach((note, idx) => {
    const leadBonus = idx === 0 ? 1.2 : idx === 1 ? 0.4 : 0;
    for (const family of ALL_BOTANICAL_FLAVOR_FAMILIES) {
      if (PRECOMPILED_NOTE_REGEX[family].test(note)) {
        scores[family] += 3.0 + leadBonus;
        noteHits++;
      }
    }
  });

  // 2. Process method signal (stronger when notes are sparse; subtle tiebreaker otherwise)
  const procWeight = noteHits === 0 ? 2.4 : 1.1;
  switch (bag.process) {
    case 'anaerobic':
    case 'carbonic':
    case 'co_ferment':
    case 'thermal_shock':
      scores.boozy += procWeight * 1.45;
      break;
    case 'honey':
      scores.stonefruit += procWeight * 1.1;
      break;
    case 'natural':
      scores.berry += procWeight * 1.05;
      break;
    case 'wet_hulled':
      scores.herbal += procWeight * 1.3;
      break;
    default:
      break;
  }

  // 3. Varietal, Origin, and Bag Name cues (essential for uncupped bags without bagNotes yet)
  const nameLower = (bag.name ?? '').toLowerCase();
  const originLower = (bag.origin ?? '').toLowerCase();
  const varietalLower = (bag.varietal ?? '').toLowerCase();
  const combinedMeta = `${nameLower} ${originLower} ${varietalLower}`;

  if (/\b(?:geisha|gesha)\b/.test(combinedMeta)) {
    scores.floral += noteHits === 0 ? 2.8 : 1.3;
  }
  if (/\b(?:sl28|sl34|sl14|kenya)\b/.test(combinedMeta)) {
    scores.berry += noteHits === 0 ? 2.4 : 0.8;
  }
  if (/\b(?:anaerobic|ferment|wine|barrel|rum|whiskey)\b/.test(nameLower)) {
    scores.boozy += 2.2;
  }
  if (/\b(?:honey|peach|mango|apricot|pacamara)\b/.test(nameLower)) {
    scores.stonefruit += 2.0;
  }
  if (/\b(?:citrus|lemon|bergamot|yuzu|orange)\b/.test(nameLower)) {
    scores.citrus += 2.0;
  }
  if (/\b(?:berry|cherry|hibiscus|natural)\b/.test(nameLower)) {
    scores.berry += 1.6;
  }
  if (/\b(?:tea|herbal|sumatra|sulawesi|java|vietnam|papua|india|yemen)\b/.test(combinedMeta)) {
    scores.herbal += noteHits === 0 ? 2.1 : 0.9;
  }
  if (/\b(?:ethiopia|yirgacheffe|guji|sidama|gedeb|panama)\b/.test(combinedMeta)) {
    scores.floral += noteHits === 0 ? 1.8 : 0.6;
    scores.citrus += noteHits === 0 ? 1.2 : 0.4;
  }
  if (/\b(?:rwanda|burundi|uganda|tanzania)\b/.test(combinedMeta)) {
    scores.berry += noteHits === 0 ? 1.9 : 0.6;
  }
  if (/\b(?:costa rica|el salvador|guatemala|colombia|columbia|honduras|peru|ecuador)\b/.test(combinedMeta)) {
    if (bag.roastLevel === 'light' || bag.roastLevel === 'medium_light') {
      scores.stonefruit += noteHits === 0 ? 1.6 : 0.4;
    } else {
      scores.chocolate += noteHits === 0 ? 1.6 : 0.4;
    }
  }
  if (/\b(?:brazil|mexico|nicaragua|espresso|house|classic|breakfast|decaf)\b/.test(combinedMeta)) {
    scores.chocolate += noteHits === 0 ? 1.8 : 0.5;
  }

  // 4. Roast level gentle prior (never overrides explicit tasting notes)
  const roastWeight = noteHits === 0 ? 1.4 : 0.35;
  if (bag.roastLevel === 'dark' || bag.roastLevel === 'medium_dark') {
    scores.chocolate += roastWeight;
  } else if (bag.roastLevel === 'light') {
    scores.citrus += roastWeight * 0.65;
  } else if (bag.roastLevel === 'medium_light') {
    scores.stonefruit += roastWeight * 0.6;
  } else if (bag.roastLevel === 'medium') {
    scores.chocolate += roastWeight * 0.5;
  }

  // Pick highest scoring family (deterministic order; graceful fallback to chocolate if completely blank)
  let bestFamily: BotanicalFlavorFamily = 'chocolate';
  let bestScore = -1;
  for (const family of ALL_BOTANICAL_FLAVOR_FAMILIES) {
    if (scores[family] > bestScore) {
      bestScore = scores[family];
      bestFamily = family;
    }
  }

  if (bestScore <= 0) {
    // Completely empty bag with zero notes/origin/process/roast -> warm neutral chocolate
    return BOTANICAL_FLAVOR_META.chocolate;
  }

  return BOTANICAL_FLAVOR_META[bestFamily];
}

/**
 * Editorial 60-30-10 specialty roaster bag-card color palettes (inspired by DAK, Onyx,
 * La Cabra, and April tactile cardstock packaging — warm sunlit paper surfaces, cohesive
 * botanical spine accents, deep readable espresso ink, and zero neon/purple clashing).
 */
export const BAG_FLAVOR_PALETTES: Record<BagFlavorPaletteId, BagFlavorPalette> = {
  berry_rose: {
    familyId: 'berry_rose',
    paletteId: 'berry_rose',
    label: 'Berry & Hibiscus Rose',
    cardSurfaceHex: '#FDF4F5',
    spineAccentHex: '#B8335A',
    inkHex: '#2B161D',
    foilBadgeHex: '#FCE3E9',
    tastingMoodLine: 'Jammy berry brightness with lively floral sparkle',
  },
  citrus_apricot: {
    familyId: 'citrus_apricot',
    paletteId: 'citrus_apricot',
    label: 'Citrus & Sunlit Apricot',
    cardSurfaceHex: '#FEF7EE',
    spineAccentHex: '#D86327',
    inkHex: '#2C1B11',
    foilBadgeHex: '#FDE8D3',
    tastingMoodLine: 'Zesty orchard citrus balanced by honeyed apricot sweetness',
  },
  floral_sage: {
    familyId: 'floral_sage',
    paletteId: 'floral_sage',
    label: 'Jasmine & Botanical Tea',
    cardSurfaceHex: '#F4F9F5',
    spineAccentHex: '#1F7A5C',
    inkHex: '#152821',
    foilBadgeHex: '#DCF0E7',
    tastingMoodLine: 'Silky tea-like clarity with fragrant blossom lift',
  },
  cacao_hazelnut: {
    familyId: 'cacao_hazelnut',
    paletteId: 'cacao_hazelnut',
    label: 'Cacao & Toasted Hazelnut',
    cardSurfaceHex: '#FAF5EE',
    spineAccentHex: '#6E4730',
    inkHex: '#261A13',
    foilBadgeHex: '#EFE2D2',
    tastingMoodLine: 'Cozy chocolate praline depth with velvety caramel finish',
  },
  spiced_terracotta: {
    familyId: 'spiced_terracotta',
    paletteId: 'spiced_terracotta',
    label: 'Warm Spice & Terracotta Wine',
    cardSurfaceHex: '#FCF4F0',
    spineAccentHex: '#9A3B2E',
    inkHex: '#2A1714',
    foilBadgeHex: '#F7DFD8',
    tastingMoodLine: 'Aromatic cardamom spice and plush fermented fruit warmth',
  },
  tropical_coral: {
    familyId: 'tropical_coral',
    paletteId: 'tropical_coral',
    label: 'Tropical Nectar & Coral Peach',
    cardSurfaceHex: '#FFF5F1',
    spineAccentHex: '#D95B48',
    inkHex: '#2B1815',
    foilBadgeHex: '#FDE2DC',
    tastingMoodLine: 'Juicy mango, ripe white peach, and lush cane-sugar body',
  },
};

const BOTANICAL_TO_PALETTE_ID: Record<BotanicalFlavorFamily, BagFlavorPaletteId> = {
  berry: 'berry_rose',
  citrus: 'citrus_apricot',
  floral: 'floral_sage',
  herbal: 'floral_sage',
  chocolate: 'cacao_hazelnut',
  boozy: 'spiced_terracotta',
  stonefruit: 'tropical_coral',
};

const WARM_BAKING_SPICE_RE =
  /\b(?:cardamom|cinnamon|clove|nutmeg|ginger|allspice|star\s+anise|chai|spiced?)\b/i;
const TEA_OR_BLOSSOM_RE =
  /\b(?:tea|jasmine|rose|blossom|chamomile|lavender|mint|sage|lemongrass|floral)\b/i;

/**
 * Classify any CoffeeBag (even partial or uncupped bags) into a cohesive 60-30-10
 * DAK/Onyx-inspired `BagFlavorPalette` for `#/gear`, `#/shelf`, and `#/entry`.
 */
export function classifyBagFlavorPalette(
  bag?: Partial<CoffeeBag> | null,
): BagFlavorPalette {
  if (!bag) {
    return BAG_FLAVOR_PALETTES.cacao_hazelnut;
  }
  const botanical = classifyCoffeeFlavorFamily({
    name: bag.name ?? '',
    bagNotes: bag.bagNotes ?? [],
    bagNotesRaw: bag.bagNotesRaw,
    process: bag.process ?? 'unknown',
    roastLevel: bag.roastLevel ?? 'unknown',
    origin: bag.origin ?? '',
    varietal: bag.varietal,
  });
  let paletteId = BOTANICAL_TO_PALETTE_ID[botanical.family];
  if (paletteId === 'floral_sage') {
    const notesBlob = [
      ...(bag.bagNotes ?? []),
      bag.bagNotesRaw ?? '',
      bag.name ?? '',
    ].join(' ');
    if (WARM_BAKING_SPICE_RE.test(notesBlob) && !TEA_OR_BLOSSOM_RE.test(notesBlob)) {
      paletteId = 'spiced_terracotta';
    }
  }
  return BAG_FLAVOR_PALETTES[paletteId];
}
