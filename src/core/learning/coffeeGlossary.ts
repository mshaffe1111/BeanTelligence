/**
 * Warm Beginner "What's this?" Coffee Learning Micro-Glossary (`BT-137`).
 *
 * Written in Beanjamin's welcoming, zero-condescension barista voice so a brand-new
 * coffee drinker at 6:45 AM understands every bag term in two friendly sentences,
 * while 20-year coffee experimenters get the real peer-reviewed chemistry underneath.
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports, zero em-dashes.
 */

import type {
  BrewRecipe,
  CoffeeBag,
  CoffeeLearningCard,
} from '../contracts';

export const COFFEE_LEARNING_CARDS: readonly CoffeeLearningCard[] = [
  {
    id: 'process_washed',
    term: 'Washed Process',
    plainTitle: 'Crisp & Sparkling: Fruit Washed Off Before Drying',
    warmExplanation:
      'Farmers scrub all the sticky cherry fruit off the coffee seed with fresh water before drying it in the sun. In your mug, washed coffees taste super clean, bright, and refreshing, like crisp apple, citrus, or jasmine tea.',
    masterNote:
      'Wet fermentation (12 to 72h) degrades mucilage pectins before drying, minimizing free simple-sugar infusion into the endosperm and spotlighting terroir-driven malic, citric, and phosphoric acidity.',
  },
  {
    id: 'process_natural',
    term: 'Natural Process',
    plainTitle: 'Jammy & Berry-Sweet: Dried Inside the Whole Cherry',
    warmExplanation:
      'Instead of washing the fruit away, the whole red coffee cherry dries slowly around the bean just like a grape turning into a raisin. That natural fruit sweetness soaks inward, giving your cup lush blueberry, strawberry, and syrupy body.',
    masterNote:
      'Extended pericarp drying drives osmotic migration of fructose, sucrose, and ethyl esters into the seed while subtly loosening cellular cellulose, increasing extraction speed and fine-particle fragility.',
  },
  {
    id: 'process_honey',
    term: 'Honey Process',
    plainTitle: 'Zero Bee Honey Added! Sticky Fruit Nectar Left on the Bean',
    warmExplanation:
      'No bees are involved here: farmers peel off the cherry skin but leave a golden layer of sticky fruit nectar ("miel") on the bean while it dries. It sits right in the sweet spot between washed sparkle and natural berry richness, often tasting like brown sugar and ripe peach.',
    masterNote:
      'Yellow, Red, and Black Honey tiers vary retained mucilage thickness and drying speed, balancing clean organic acid clarity with heightened caramel-sweet Maillard precursors.',
  },
  {
    id: 'process_fermented',
    term: 'Anaerobic & Thermal Shock',
    plainTitle: 'Sealed-Tank Fruit & Spice Fireworks',
    warmExplanation:
      'The coffee cherries rest in oxygen-free tanks (like winemaking!) before drying, creating wild tropical fruit, cinnamon, or Sangria aromatics. Because these beans open up fast in hot water, slightly cooler brew water keeps them sweet instead of boozy.',
    masterNote:
      'Controlled anoxic lactic/yeast fermentation elevates volatile acetate and lactate esters and increases seed porosity; brewing 3 to 6°F cooler prevents late solvent-like over-extraction.',
  },
  {
    id: 'why_we_bloom',
    term: 'Why We Bloom',
    plainTitle: 'Letting Fresh Roast Bubbles Burp Out First',
    warmExplanation:
      'Roasting traps tiny carbon-dioxide gas bubbles inside coffee beans, and those bubbles push brew water away like a raincoat. Pouring a small splash first and waiting 35 to 45 seconds lets the gas fizz out so the rest of your water reaches every single ground evenly.',
    masterNote:
      'Per Smrke et al. (2018, 2024), CO2 outgassing during initial hot wetting collapses hydrophobic gas pockets inside micropores, restoring Darcy bed permeability before main percolation.',
  },
  {
    id: 'brew_ratio',
    term: 'Brew Ratio (1:16)',
    plainTitle: 'Your Cup Strength Dial: Water Grams per Gram of Coffee',
    warmExplanation:
      'A 1:16 ratio simply means 16 grams of water for every 1 gram of coffee (like 15g coffee and 240g water). Lower numbers like 1:14 make a richer, fuller mug, while higher numbers like 1:17 open up light, tea-like fruit notes.',
    masterNote:
      'Per UC Davis Brewing Control Chart studies (Batali et al. 2020), ratio primarily steers beverage TDS% (mouthfeel and perceived intensity) while also shifting concentration-gradient driving force.',
  },
  {
    id: 'cone_vs_flat_paper',
    term: 'Cone vs. Flat Wave Paper',
    plainTitle: 'Sparkling Spotlight vs. Sweet Round Harmony',
    warmExplanation:
      'Pointed cone filters funnel water fast toward the tip, highlighting lively fruit sparkle and floral highs. Flat-bottom wave filters let water travel evenly across a wide level pancake of coffee, giving you rounder, chocolate-and-honey sweetness that is super forgiving.',
    masterNote:
      'Conical beds create radial velocity gradients and slight peripheral wall bypass, whereas flat-bottom geometries equalize vertical streamline path lengths (Gagné 2020; UC Davis dripper geometry study).',
  },
  {
    id: 'zero_bypass',
    term: 'Zero-Bypass Brewing',
    plainTitle: 'Every Drop Flows Straight Through the Coffee Bed',
    warmExplanation:
      'In classic cones, a little clean water sneaks out through the paper sides without touching much coffee. Smooth-walled cylinder brewers (like Pulsar or Hoop) seal the sides so 100% of your water travels evenly through the grounds, unlocking huge sweetness with a coarser grind.',
    masterNote:
      'Eliminating peripheral wall bypass removes unextracted dilution streams, allowing 1:17 to 1:18 ratios to reach 21 to 22.5% uniform extraction yield without localized fine-channel astringency.',
  },
  {
    id: 'sour_vs_bitter',
    term: 'Sour vs. Bitter',
    plainTitle: 'Zingy Lemon Early vs. Dry Dark-Cocoa Late',
    warmExplanation:
      'Bright fruit acids dissolve first, cozy sugars dissolve second, and heavy bitter notes come out last. If your sip tastes sharp and lemony (under-extracted), grind one notch finer; if it finishes dry and harsh like burnt toast (over-extracted), grind one notch coarser.',
    masterNote:
      'Differential dissolution kinetics follow molecular polarity and mass: low-MW organic acids extract rapidly, intermediate disaccharides/melanoidins balance mid-brew, and hydrophobic phenylindanes/chlorogenic lactones dominate late tails.',
  },
  {
    id: 'peak_rest_days',
    term: 'Peak Rest Days',
    plainTitle: 'Why Brand-New Roast Dates Taste Better After a Short Nap',
    warmExplanation:
      'Day-1 beans straight out of the roaster are packed with so much fizzy roast gas that flavors can taste muted and bubbly. Letting light roasts rest 7 to 21 days (and medium-dark roasts 3 to 10 days) lets the fizz calm down so hidden fruit and caramel shine.',
    masterNote:
      'Exponential CO2 decay scales inversely with roast porosity (Smrke et al. 2018); espresso and dense Nordic roasts peak at days 12 to 32 once headspace pressure no longer disrupts bed uniformity.',
  },
  {
    id: 'water_minerals',
    term: 'Water Minerals (GH & KH)',
    plainTitle: 'Coffee Is 98.6% Water: Minerals Carry the Flavor',
    warmExplanation:
      'Pure distilled water tastes surprisingly flat and sharp because it lacks tiny mineral helpers like magnesium to grab sweet fruit aromas. On the flip side, hard tap water full of baking-soda minerals cancels out bright berry sparkle, so balanced filtered water makes every bag sing.',
    masterNote:
      'Per Hendon et al. (2014, J. Agric. Food Chem.), divalent Mg2+ binds oxygen-rich volatile flavor compounds strongly (GH ~55 to 90 ppm), while HCO3- alkalinity above ~50 ppm KH buffers desirable organic acids.',
  },
  {
    id: 'grind_size_flow',
    term: 'Grind Size & Kitchen Feel',
    plainTitle: 'Table Salt vs. Coarse Sea Salt in Your Filter',
    warmExplanation:
      'Think of water flowing through a jar of marbles versus a jar of fine sand: finer grounds slow water down and pull out more flavor, while coarser grounds let water cruise through faster. Matching your grind to familiar kitchen textures like table salt or raw sugar gets you in the sweet zone right away.',
    masterNote:
      'Per the Kozeny-Carman equation, bed permeability scales with the square of Sauter mean diameter (D32^2), making sub-100 µm micro-fines the primary driver of hydraulic resistance and contact time.',
  },
] as const;

const CARD_BY_ID = new Map<string, CoffeeLearningCard>(
  COFFEE_LEARNING_CARDS.map((card) => [card.id, card]),
);

export function getCoffeeLearningCard(
  id: string,
): CoffeeLearningCard | undefined {
  return CARD_BY_ID.get(id);
}

/**
 * Pick the 4 to 6 most helpful, context-matched `"What's this?"` learning cards
 * for the user's current bag and active brew recipe so beginners always see
 * explanations directly relevant to what is on their counter right now.
 */
export function getContextualLearningCards(
  bag?: Partial<CoffeeBag> | null,
  recipe?: Partial<BrewRecipe> | null,
): readonly CoffeeLearningCard[] {
  const picked: CoffeeLearningCard[] = [];
  const add = (id: string) => {
    const card = CARD_BY_ID.get(id);
    if (card && !picked.some((c) => c.id === card.id)) {
      picked.push(card);
    }
  };

  // 1. Match the bag's exact processing method first!
  const proc = bag?.process;
  if (proc === 'honey') {
    add('process_honey');
  } else if (proc === 'natural') {
    add('process_natural');
  } else if (
    proc === 'anaerobic' ||
    proc === 'thermal_shock' ||
    proc === 'co_ferment' ||
    proc === 'carbonic'
  ) {
    add('process_fermented');
  } else {
    add('process_washed');
  }

  // 2. Match active brewer geometry / zero-bypass / paper choice
  const methodId = recipe?.methodId;
  if (
    methodId === 'nextlevel_pulsar' ||
    methodId === 'ceado_hoop' ||
    recipe?.techniqueId === 'gagne_zero_bypass'
  ) {
    add('zero_bypass');
  } else if (
    methodId === 'origami' ||
    methodId === 'v60' ||
    methodId === 'kalita' ||
    methodId === 'orea_v4' ||
    methodId === 'april' ||
    methodId === 'fellow_stagg_x' ||
    methodId === 'timemore_b75' ||
    methodId === 'cafec_deep_27'
  ) {
    add('cone_vs_flat_paper');
  }

  // 3. Freshness / bloom relevance
  if (
    recipe?.co2FreshnessStage === 'peak_degas' ||
    recipe?.co2FreshnessStage === 'fresh'
  ) {
    add('peak_rest_days');
  }
  add('why_we_bloom');

  // 4. Universal beginner unlocks: grind feel, ratio, and sour-vs-bitter taste compass
  add('grind_size_flow');
  add('brew_ratio');
  add('sour_vs_bitter');

  return picked.slice(0, 6);
}
