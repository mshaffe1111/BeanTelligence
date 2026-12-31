/**
 * 16-Symptom Closed-Loop Dial-In Engine & Per-Coffee Dial-In Trail Builder.
 *
 * Grounded in UC Davis Coffee Center sensory research (Batali et al. 2020/2022:
 * strength/TDS drives bitterness/body/sourness intensity independently of EY%),
 * Jonathan Gagné's hydraulic channeling & fines physics, and Tetsu Kasuya's 4:6 method.
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import type {
  BrewMethodId,
  BrewRecipe,
  BrewTechniqueId,
  CoffeeBag,
  DialInAdjustment,
  DialInAdvice,
  DialInSymptomId,
  LegacyRecordMethodId,
  Pulse46Options,
  TastingRecord,
} from '../contracts';
import { getBrewMethod } from '../gear/methods';
import { normalizeCoffeeIdentityKey } from '../storage/schema';

export interface SymptomMeta {
  id: DialInSymptomId;
  label: string;
  shortHint: string;
  category:
    | 'positive'
    | 'extraction'
    | 'strength'
    | 'flow'
    | 'freshness'
    | 'preference';
}

export const DIAL_IN_SYMPTOM_META: Record<DialInSymptomId, SymptomMeta> = {
  great: {
    id: 'great',
    label: 'Tastes Great!',
    shortHint: 'Balanced, sweet, clean — lock this as your Gold Cup.',
    category: 'positive',
  },
  sour: {
    id: 'sour',
    label: 'Too Sour / Sharp',
    shortHint: 'Pinchy lemon/vinegar tang, thin finish — classic under-extraction.',
    category: 'extraction',
  },
  bitter: {
    id: 'bitter',
    label: 'Too Bitter / Harsh',
    shortHint: 'Heavy lingering bitterness — over-extracted or brewed too concentrated.',
    category: 'extraction',
  },
  astringent: {
    id: 'astringent',
    label: 'Dry / Astringent',
    shortHint: 'Chalky, mouth-drying tea-bag puckering from channeling or late fines.',
    category: 'extraction',
  },
  thin: {
    id: 'thin',
    label: 'Thin / Watery',
    shortHint: 'Flavors feel diluted and body feels light (low TDS strength).',
    category: 'strength',
  },
  strong: {
    id: 'strong',
    label: 'Too Strong / Heavy',
    shortHint: 'Intense, overwhelming, syrupy concentration (high TDS strength).',
    category: 'strength',
  },
  hollow: {
    id: 'hollow',
    label: 'Hollow / Empty Middle',
    shortHint: 'Initial bright hit that drops off to nothing — lacking mid-palate sweetness.',
    category: 'extraction',
  },
  muted: {
    id: 'muted',
    label: 'Muted / Flat / Dull',
    shortHint: 'Flavors feel muffled, lacking sparkle or clear aroma separation.',
    category: 'extraction',
  },
  muddy: {
    id: 'muddy',
    label: 'Muddy / Silty',
    shortHint: 'Blurry flavors or gritty sediment masking clarity.',
    category: 'flow',
  },
  burnt: {
    id: 'burnt',
    label: 'Burnt / Ashy / Roasty',
    shortHint: 'Charred or smoky bitterness dominating the cup.',
    category: 'extraction',
  },
  uneven: {
    id: 'uneven',
    label: 'Sour & Bitter Together',
    shortHint: 'Both sharp sourness and dry bitterness — hallmark of bed channeling.',
    category: 'flow',
  },
  choked: {
    id: 'choked',
    label: 'Brew Stalled / Choked',
    shortHint: 'Drawdown crawled far past target time or shot choked.',
    category: 'flow',
  },
  gassy: {
    id: 'gassy',
    label: 'Gassy / Roasty Fresh',
    shortHint: 'Fizzy CO₂ bite & huge unruly bloom from ultra-fresh beans (<5 days).',
    category: 'freshness',
  },
  papery: {
    id: 'papery',
    label: 'Papery / Cardboard',
    shortHint: 'Unrinsed paper filter taste or early bean oxidation.',
    category: 'freshness',
  },
  stale: {
    id: 'stale',
    label: 'Stale / Woody / Old',
    shortHint: 'Flat cedar/straw aroma with faded fruit from aged beans.',
    category: 'freshness',
  },
  notforme: {
    id: 'notforme',
    label: 'Clean Brew, Not My Style',
    shortHint: 'Well-extracted cup, just not your favorite flavor profile.',
    category: 'preference',
  },
};

export interface DiagnoseBrewContext {
  methodId?: BrewMethodId;
  techniqueId?: BrewTechniqueId;
  actualTimeS?: number;
}

export interface ExtendedDialInAdvice extends DialInAdvice {
  pulseRecommendation?: Partial<Pulse46Options>;
}

/**
 * Diagnose a cup symptom and output prioritized, peer-reviewed + method-aware
 * next-brew adjustments and exact parameter deltas.
 */
export function diagnoseBrew(
  symptom: DialInSymptomId,
  recipe?: Partial<BrewRecipe>,
  context: DiagnoseBrewContext = {},
): ExtendedDialInAdvice {
  const methodId: BrewMethodId = context.methodId ?? recipe?.methodId ?? 'v60';
  const techniqueId: BrewTechniqueId =
    context.techniqueId ?? recipe?.techniqueId ?? 'standard';
  const method = getBrewMethod(methodId);
  const isEspresso = methodId === 'espresso';
  const isCold = methodId === 'cold';
  const isImmersion = method.extractionPhysics === 'immersion';
  const isPulse = techniqueId === 'pulse';

  // Scale grind step size to the brewer's natural micron window
  const baseGrindStep = isEspresso ? 18 : methodId === 'turkish' ? 15 : isCold ? 90 : 45;
  const meta = DIAL_IN_SYMPTOM_META[symptom];

  switch (symptom) {
    case 'great':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'You nailed this cup! Lock this recipe as your Gold Cup so BeanTelligence replays it automatically.',
        likelyCause: 'Balanced extraction yield (~19–21.5% EY) paired with your preferred cup strength.',
        adjustments: [],
        nextBrewDeltas: { grindDeltaUm: 0, tempDeltaF: 0, ratioDelta: 0, timeDeltaS: 0 },
        evidenceTier: 'empirical_personal',
        canLockAsGold: true,
      };

    case 'sour': {
      const grindDelta = -baseGrindStep;
      const tempDelta = isCold ? 0 : 3;
      const ratioDelta = isEspresso ? 0.25 : 0.4;
      const timeDelta = isImmersion ? 45 : 0;
      const adjustments: DialInAdjustment[] = [
        {
          parameter: 'grind',
          direction: 'finer',
          magnitudeLabel: `${Math.abs(grindDelta)} µm finer`,
          deltaUm: grindDelta,
          priority: 1,
          why: 'Finer particles expose more surface area so sweet Maillard compounds catch up to fast-extracting organic acids.',
          evidenceTier: 'peer_reviewed',
        },
        ...(isCold
          ? [
              {
                parameter: 'time' as const,
                direction: 'longer' as const,
                magnitudeLabel: '+2 hours steep',
                deltaTimeS: 7200,
                priority: 2 as const,
                why: 'Longer immersion diffuses sweet aromatics to balance sharp acids in cold water.',
                evidenceTier: 'physics_model' as const,
              },
            ]
          : [
              {
                parameter: 'temp' as const,
                direction: 'hotter' as const,
                magnitudeLabel: `+${tempDelta}°F hotter`,
                deltaTempF: tempDelta,
                priority: 2 as const,
                why: 'Higher thermal energy accelerates extraction of slower-dissolving sugars and sweet aromatics.',
                evidenceTier: 'peer_reviewed' as const,
              },
            ]),
        {
          parameter: 'ratio',
          direction: 'weaker',
          magnitudeLabel: isEspresso ? '+0.25 longer yield' : '+0.4 more water per g',
          deltaRatio: ratioDelta,
          priority: 3,
          why: 'Per UC Davis sensory data (Batali et al. 2020), slightly lower TDS softens perceived sourness while pushing EY higher.',
          evidenceTier: 'peer_reviewed',
        },
      ];
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: isPulse
          ? 'Under-extracted cup. Shift your 4:6 first 40% toward the Sweet split and grind slightly finer.'
          : 'Under-extracted cup. Grind finer and bump water temperature slightly to unlock sweetness.',
        likelyCause: 'Fast-dissolving bright organic acids extracted, but slower sweet compounds were left behind in the grounds.',
        adjustments,
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: tempDelta,
          ratioDelta,
          timeDeltaS: isCold ? 7200 : timeDelta,
        },
        pulseRecommendation: isPulse ? { balance: 'sweet' } : undefined,
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'bitter': {
      const grindDelta = baseGrindStep;
      const tempDelta = isCold ? 0 : -4;
      const ratioDelta = isEspresso ? -0.2 : -0.3;
      const adjustments: DialInAdjustment[] = [
        {
          parameter: 'grind',
          direction: 'coarser',
          magnitudeLabel: `+${grindDelta} µm coarser`,
          deltaUm: grindDelta,
          priority: 1,
          why: 'Coarser grounds slow late-stage extraction of bitter chlorogenic acid lactones and reduce choking fines.',
          evidenceTier: 'peer_reviewed',
        },
        {
          parameter: 'temp',
          direction: 'cooler',
          magnitudeLabel: `${tempDelta}°F cooler`,
          deltaTempF: tempDelta,
          priority: 2,
          why: 'Slightly cooler slurry temperature curbs harsh bitter extraction on medium/dark or highly soluble beans.',
          evidenceTier: 'peer_reviewed',
        },
        {
          parameter: 'agitation',
          direction: 'gentler',
          magnitudeLabel: 'Pour closer & gentler',
          priority: 3,
          why: 'Reducing turbulence limits fines migration and late dry bitterness.',
          evidenceTier: 'physics_model',
        },
      ];
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Over-extracted or overly intense bitterness. Coarsen grind and drop water temperature a few degrees.',
        likelyCause: 'Excessive extraction of late bitter compounds (or high-temp scouring of dark/porous beans).',
        adjustments,
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: tempDelta,
          ratioDelta,
          timeDeltaS: isImmersion ? -45 : 0,
        },
        pulseRecommendation: isPulse ? { balance: 'bright', strength: 'light' } : undefined,
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'astringent': {
      const grindDelta = Math.round(baseGrindStep * 1.25);
      const tempDelta = isCold ? 0 : -3;
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Mouth-drying astringency comes from local over-extraction (channeling) or over-agitated fines. Coarsen grind and pour gently.',
        likelyCause: 'Tannic/phenolic compounds extracted from localized channels or fines trapped against the filter wall.',
        adjustments: [
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel: `+${grindDelta} µm coarser`,
            deltaUm: grindDelta,
            priority: 1,
            why: 'Reduces hydraulic resistance and prevents localized high-extraction channels (Gagné percolation model).',
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'agitation',
            direction: 'gentler',
            magnitudeLabel: 'Zero harsh stirring / low pour height',
            priority: 2,
            why: 'Aggressive swirling drives fines into the paper pores and intensifies dry puckering.',
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'temp',
            direction: 'cooler',
            magnitudeLabel: `${tempDelta}°F cooler`,
            deltaTempF: tempDelta,
            priority: 3,
            why: 'Lower slurry temperature reduces phenolic astringency extraction.',
            evidenceTier: 'peer_reviewed',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: tempDelta,
          ratioDelta: 0,
          timeDeltaS: 0,
        },
        evidenceTier: 'physics_model',
        canLockAsGold: false,
      };
    }

    case 'thin': {
      const ratioDelta = isEspresso ? -0.3 : -1.0;
      const grindDelta = -Math.round(baseGrindStep * 0.5);
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Low beverage strength (TDS). Use a tighter coffee-to-water ratio (more coffee per cup) and a touch finer grind.',
        likelyCause: 'Per UC Davis Batali et al. (2020), thin/watery perception tracks TDS concentration far more strongly than EY%.',
        adjustments: [
          {
            parameter: 'ratio',
            direction: 'stronger',
            magnitudeLabel: `Tighten ratio by ${Math.abs(ratioDelta).toFixed(1)}`,
            deltaRatio: ratioDelta,
            priority: 1,
            why: 'Raises beverage TDS directly into the rich, syrupy sweet spot without pushing into bitter over-extraction.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'grind',
            direction: 'finer',
            magnitudeLabel: `${Math.abs(grindDelta)} µm finer`,
            deltaUm: grindDelta,
            priority: 2,
            why: 'Maintains high extraction yield with the slightly higher coffee dose.',
            evidenceTier: 'physics_model',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: 0,
          ratioDelta,
          timeDeltaS: 0,
        },
        pulseRecommendation: isPulse ? { strength: 'strong' } : undefined,
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'strong': {
      const ratioDelta = isEspresso ? 0.35 : 1.2;
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Beverage strength (TDS) is too concentrated. Lengthen your brew ratio with more water while keeping extraction balanced.',
        likelyCause: 'High dissolved-solids concentration (TDS) compresses flavor separation and amplifies intensity.',
        adjustments: [
          {
            parameter: 'ratio',
            direction: 'weaker',
            magnitudeLabel: `Lengthen ratio by +${ratioDelta.toFixed(1)}`,
            deltaRatio: ratioDelta,
            priority: 1,
            why: 'Directly lowers TDS into a cleaner, more transparent strength band (Batali et al., UC Davis).',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel: `+${Math.round(baseGrindStep * 0.4)} µm coarser`,
            deltaUm: Math.round(baseGrindStep * 0.4),
            priority: 2,
            why: 'Keeps drawdown brisk and prevents over-extracting with the extra water volume.',
            evidenceTier: 'physics_model',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: Math.round(baseGrindStep * 0.4),
          tempDeltaF: 0,
          ratioDelta,
          timeDeltaS: 0,
        },
        pulseRecommendation: isPulse ? { strength: 'light' } : undefined,
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'hollow': {
      const grindDelta = -Math.round(baseGrindStep * 0.8);
      const tempDelta = isCold ? 0 : 2;
      const ratioDelta = isEspresso ? -0.15 : -0.5;
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Missing mid-palate sweetness and body. Grind slightly finer and tighten the ratio slightly so flavors connect.',
        likelyCause: 'Borderline low EY combined with slightly low TDS creates a bright attack that drops off before sweetness develops.',
        adjustments: [
          {
            parameter: 'grind',
            direction: 'finer',
            magnitudeLabel: `${Math.abs(grindDelta)} µm finer`,
            deltaUm: grindDelta,
            priority: 1,
            why: 'Pushes extraction into the 20–21% sweet-spot plateau.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'ratio',
            direction: 'stronger',
            magnitudeLabel: `Tighten ratio by ${Math.abs(ratioDelta).toFixed(1)}`,
            deltaRatio: ratioDelta,
            priority: 2,
            why: 'Builds mid-palate density and caramel sweetness.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'temp',
            direction: 'hotter',
            magnitudeLabel: `+${tempDelta}°F hotter`,
            deltaTempF: tempDelta,
            priority: 3,
            why: 'Helps denser light roasts finish extracting sweet compounds.',
            evidenceTier: 'physics_model',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: tempDelta,
          ratioDelta,
          timeDeltaS: 0,
        },
        pulseRecommendation: isPulse ? { balance: 'sweet', strength: 'medium' } : undefined,
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'muted': {
      const grindDelta = -Math.round(baseGrindStep * 0.7);
      const tempDelta = isCold ? 0 : 3;
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Flavors feel muffled. Raise brew temperature, grind slightly finer, and double-check water hardness (high alkalinity buffers acidity).',
        likelyCause: 'Either under-extracted aromatics, high-alkalinity tap water neutralizing bright acids, or overly cool slurry temperature.',
        adjustments: [
          {
            parameter: 'temp',
            direction: 'hotter',
            magnitudeLabel: `+${tempDelta}°F hotter`,
            deltaTempF: tempDelta,
            priority: 1,
            why: 'Boosts volatile aromatic extraction and restores crisp fruit/floral separation.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'grind',
            direction: 'finer',
            magnitudeLabel: `${Math.abs(grindDelta)} µm finer`,
            deltaUm: grindDelta,
            priority: 2,
            why: 'Increases total aromatic yield from dense beans.',
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'water',
            direction: 'check',
            magnitudeLabel: 'Check KH alkalinity (<50 ppm)',
            priority: 3,
            why: 'Bicarbonate alkalinity above 70 mg/L neutralizes citric/malic acids and makes great coffees taste flat.',
            evidenceTier: 'peer_reviewed',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: tempDelta,
          ratioDelta: 0,
          timeDeltaS: 0,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'muddy': {
      const grindDelta = Math.round(baseGrindStep * 1.1);
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: isImmersion
          ? 'Too many suspended fines in the cup. Coarsen grind, let grounds settle 3+ minutes after crust break, and pour slowly.'
          : 'Excess fines are blurring clarity. Coarsen grind slightly and avoid heavy stirring.',
        likelyCause: 'Suspended insoluble micro-fines (<100 µm) clouding texture and muting clean flavor separation.',
        adjustments: [
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel: `+${grindDelta} µm coarser`,
            deltaUm: grindDelta,
            priority: 1,
            why: 'Grinding coarser lowers the fraction of fractured micro-fines.',
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'agitation',
            direction: 'gentler',
            magnitudeLabel: isImmersion
              ? 'Break crust gently & settle 3 min before pouring'
              : 'Gentle center pour, minimal swirling',
            priority: 2,
            why: 'Letting fines settle (or keeping them undisturbed on the bed surface) dramatically improves cup clarity.',
            evidenceTier: 'craft_convention',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: 0,
          ratioDelta: 0,
          timeDeltaS: isImmersion ? 60 : 0,
        },
        evidenceTier: 'physics_model',
        canLockAsGold: false,
      };
    }

    case 'burnt': {
      const tempDelta = isCold ? 0 : -7;
      const grindDelta = Math.round(baseGrindStep * 1.1);
      const ratioDelta = isEspresso ? -0.25 : -0.6;
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Roasty, charred flavors are over-extracting. Drop water temperature sharply (-7°F), coarsen grind, and keep the brew shorter.',
        likelyCause: 'Dark or heavily developed beans are very porous; hot water rapidly pulls smoky pyrolysis compounds.',
        adjustments: [
          {
            parameter: 'temp',
            direction: 'cooler',
            magnitudeLabel: `${tempDelta}°F cooler`,
            deltaTempF: tempDelta,
            priority: 1,
            why: 'Cooler water (188–194°F) dramatically suppresses burnt, ashy aromatics while preserving sweet chocolate body.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel: `+${grindDelta} µm coarser`,
            deltaUm: grindDelta,
            priority: 2,
            why: 'Shortens contact time and avoids stripping bitter dry roast compounds.',
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'ratio',
            direction: 'stronger',
            magnitudeLabel: `Shorten ratio by ${Math.abs(ratioDelta).toFixed(1)}`,
            deltaRatio: ratioDelta,
            priority: 3,
            why: 'Using less total water per gram of dark roast prevents over-washing the late bitter tail.',
            evidenceTier: 'craft_convention',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: tempDelta,
          ratioDelta,
          timeDeltaS: isImmersion ? -60 : 0,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'uneven': {
      const grindDelta = Math.round(baseGrindStep * 1.2);
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Classic channeling: water blasted fast through one path (over-extracting bitter) while bypassing the rest (under-extracting sour). Coarsen grind and level the bed.',
        likelyCause: 'Non-uniform bed permeability (clumps, too-fine grind, or aggressive uneven pouring) splits extraction into simultaneous sour and bitter pockets.',
        adjustments: [
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel: `+${grindDelta} µm coarser`,
            deltaUm: grindDelta,
            priority: 1,
            why: 'Cameron/Hendon (2020) & Gagné show slightly coarser, unclogged beds extract far more evenly than over-fine beds.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'bloom',
            direction: 'more',
            magnitudeLabel: 'Thorough wet bloom + gentle level swirl',
            priority: 2,
            why: 'Eliminates dry pockets and trapped CO₂ channels before the main pours begin.',
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'agitation',
            direction: 'gentler',
            magnitudeLabel: 'Steady spiral pour (avoid hitting paper walls)',
            priority: 3,
            why: 'Keeps bed flat so all grounds experience uniform water contact.',
            evidenceTier: 'craft_convention',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: 0,
          ratioDelta: 0,
          timeDeltaS: 0,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'choked': {
      const grindDelta = Math.round(baseGrindStep * 1.6);
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Flow stalled from fine-particle clogging. Make a decisive coarser grind jump and reduce swirling.',
        likelyCause: 'Migrated micro-fines sealed the paper filter pores or compacted the puck, collapsing Darcy permeability.',
        adjustments: [
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel: `+${grindDelta} µm coarser`,
            deltaUm: grindDelta,
            priority: 1,
            why: 'Immediately opens inter-particle flow channels and brings drawdown back inside the target time window.',
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'agitation',
            direction: 'gentler',
            magnitudeLabel: 'Skip aggressive swirls & pour lower',
            priority: 2,
            why: 'Turbulence washes loose fines straight down onto the filter wall, especially on Ethiopian and Decaf beans.',
            evidenceTier: 'physics_model',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: 0,
          ratioDelta: 0,
          timeDeltaS: 0,
        },
        evidenceTier: 'physics_model',
        canLockAsGold: false,
      };
    }

    case 'gassy': {
      const grindDelta = Math.round(baseGrindStep * 0.5);
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Super-fresh beans still hold heavy CO₂ gas that repels brew water. Extend bloom to 50–60s with 3× bloom water, or rest the bag 3–5 more days.',
        likelyCause: 'Per Smrke et al. (2018), freshly roasted coffee releases trapped CO₂ bubbles that form insulating gas pockets around grounds.',
        adjustments: [
          {
            parameter: 'bloom',
            direction: 'longer',
            magnitudeLabel: '3× coffee weight bloom for 55s',
            deltaTimeS: 20,
            priority: 1,
            why: 'Hot water accelerates CO₂ degassing so main pours wet the coffee evenly.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'beans',
            direction: 'rest',
            magnitudeLabel: 'Rest 4–7 days post-roast (or pre-grind 10 min early)',
            priority: 2,
            why: 'Resting lets peak carbonic bite mellow and unlocks hidden fruit sweetness.',
            evidenceTier: 'peer_reviewed',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: 0,
          ratioDelta: 0,
          timeDeltaS: 20,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'papery':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Rinse your paper filter thoroughly with hot water (and dump the rinse water!) before dosing coffee.',
        likelyCause: 'Unbleached/thick paper filters leach woody cellulose flavor unless flushed with 80–120g hot water; can also signal early bean staling.',
        adjustments: [
          {
            parameter: 'water',
            direction: 'more',
            magnitudeLabel: 'Flush filter with 100g hot water & discard',
            priority: 1,
            why: 'Eliminates residual paper taste and preheats the brewer simultaneously.',
            evidenceTier: 'craft_convention',
          },
          {
            parameter: 'beans',
            direction: 'check',
            magnitudeLabel: 'Check roast date & airtight storage',
            priority: 2,
            why: 'Oxidized lipids in unsealed bags also taste like dry cardboard.',
            evidenceTier: 'peer_reviewed',
          },
        ],
        nextBrewDeltas: { grindDeltaUm: 0, tempDeltaF: 0, ratioDelta: 0, timeDeltaS: 0 },
        evidenceTier: 'craft_convention',
        canLockAsGold: false,
      };

    case 'stale': {
      const grindDelta = -Math.round(baseGrindStep * 0.6);
      const ratioDelta = isEspresso ? -0.2 : -0.8;
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Volatile top-note aromatics have faded with bean age. Tighten ratio for fuller sweetness and drop temp slightly to avoid papery woody notes.',
        likelyCause: 'Oxidation and aroma volatilization over time leave fewer delicate florals while accentuating flat woody notes.',
        adjustments: [
          {
            parameter: 'ratio',
            direction: 'stronger',
            magnitudeLabel: `Tighten ratio by ${Math.abs(ratioDelta).toFixed(1)}`,
            deltaRatio: ratioDelta,
            priority: 1,
            why: 'Boosts remaining sweetness and caramel body in aged beans.',
            evidenceTier: 'craft_convention',
          },
          {
            parameter: 'grind',
            direction: 'finer',
            magnitudeLabel: `${Math.abs(grindDelta)} µm finer`,
            deltaUm: grindDelta,
            priority: 2,
            why: 'Compensates for faster drawdown caused by zero remaining CO₂ resistance.',
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'temp',
            direction: 'cooler',
            magnitudeLabel: '-3°F cooler',
            deltaTempF: -3,
            priority: 3,
            why: 'Avoids amplifying woody/cardboard oxidized notes.',
            evidenceTier: 'craft_convention',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: isCold ? 0 : -3,
          ratioDelta,
          timeDeltaS: 0,
        },
        evidenceTier: 'craft_convention',
        canLockAsGold: false,
      };
    }

    case 'notforme':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Brew quality looks solid — this bean’s origin/process character simply isn’t your favorite style. Logged so BeanTelligence learns your taste!',
        likelyCause: 'Bean-intrinsic flavor chemistry (e.g., funky anaerobic ferment, floral gesha, or earthy dark roast) rather than a brewing flaw.',
        adjustments: [
          {
            parameter: 'beans',
            direction: 'check',
            magnitudeLabel: 'Try a different method (e.g., Iced or Milk/Immersion)',
            priority: 1,
            why: 'Switching between clean percolation (V60/Chemex) and sweet immersion (Switch/French Press) reshapes how intense process notes present.',
            evidenceTier: 'craft_convention',
          },
        ],
        nextBrewDeltas: { grindDeltaUm: 0, tempDeltaF: 0, ratioDelta: 0, timeDeltaS: 0 },
        evidenceTier: 'empirical_personal',
        canLockAsGold: false,
      };
  }
}

// ---------------------------------------------------------------------------
// Per-Coffee Dial-In Trail Builder
// ---------------------------------------------------------------------------

export interface DialInTrailEntry {
  tastingId: string;
  /** Strictly sequential chronological try number (1 = earliest brew, N = latest). */
  attempt: number;
  /** Original raw `brew_attempt` from legacy CSV (may be duplicate or missing). */
  rawAttempt?: number;
  date: string;
  methodId: LegacyRecordMethodId;
  methodRaw: string;
  doseG?: number;
  waterG?: number;
  ratio?: number;
  tempF?: number;
  grindUm?: number;
  grindSetting?: string;
  actualTimeS?: number;
  symptom?: DialInSymptomId | '';
  ratingStars?: number;
  cvaScore?: number;
  changeNote?: string;
  locked: boolean;
}

export type DialInTrailTarget =
  | string
  | Pick<CoffeeBag, 'coffeeId' | 'legacyCoffeeIds' | 'roaster' | 'name'>;

/**
 * Extract the chronological dial-in trail for a specific coffee (matching either
 * `coffeeId`, `legacyCoffeeIds`, or normalized `roaster||coffeeName`), optionally
 * filtered by brew method, assigning unique chronological 1..N try numbers so
 * legacy blank/duplicate `brew_attempt` cells never produce duplicate "Try #1" labels.
 */
export function buildDialInTrail(
  history: readonly TastingRecord[],
  coffeeTarget: DialInTrailTarget,
  methodId?: LegacyRecordMethodId,
  order: 'chronological' | 'newest_first' = 'chronological',
): DialInTrailEntry[] {
  const idSet = new Set<string>();
  let identityKey: string | null = null;

  if (typeof coffeeTarget === 'string') {
    const trimmed = coffeeTarget.trim().toLowerCase();
    idSet.add(trimmed);
    if (trimmed.includes('||')) identityKey = trimmed;
  } else {
    if (coffeeTarget.coffeeId) {
      idSet.add(coffeeTarget.coffeeId.trim().toLowerCase());
    }
    for (const lid of coffeeTarget.legacyCoffeeIds ?? []) {
      if (lid) idSet.add(lid.trim().toLowerCase());
    }
    const key = normalizeCoffeeIdentityKey(
      coffeeTarget.roaster,
      coffeeTarget.name,
    );
    if (key !== '||') identityKey = key;
  }

  const matching = history.filter((t) => {
    const rowCid = t.coffeeId.trim().toLowerCase();
    const rowKey = normalizeCoffeeIdentityKey(
      t.coffee.roaster,
      t.coffee.coffeeName,
    );
    const matchesCoffee =
      idSet.has(rowCid) ||
      (identityKey !== null && rowKey === identityKey) ||
      idSet.has(rowKey);
    if (!matchesCoffee) return false;
    if (methodId && t.brew.methodId !== methodId) return false;
    return true;
  });

  const chronological = [...matching].sort((a, b) => {
    const da = a.cuppingDate || a.savedAt.slice(0, 10) || '';
    const db = b.cuppingDate || b.savedAt.slice(0, 10) || '';
    if (da !== db) return da.localeCompare(db);
    const sa = a.savedAt || '';
    const sb = b.savedAt || '';
    if (sa !== sb) return sa.localeCompare(sb);
    return a.brew.attempt - b.brew.attempt;
  });

  const entries: DialInTrailEntry[] = chronological.map((t, index) => ({
    tastingId: t.id,
    attempt: index + 1,
    rawAttempt: t.brew.attempt,
    date: t.cuppingDate || t.savedAt.slice(0, 10),
    methodId: t.brew.methodId,
    methodRaw: t.brew.methodRaw || t.brew.methodId,
    doseG: t.brew.doseG,
    waterG: t.brew.waterG,
    ratio: t.brew.ratio,
    tempF: t.brew.tempF,
    grindUm: t.brew.grindTargetUm,
    grindSetting: t.brew.grindSetting,
    actualTimeS: t.brew.actualTimeS,
    symptom: t.quick.symptom || t.dialIn.symptom || '',
    ratingStars: t.quick.ratingStars,
    cvaScore: t.cva.totalScore,
    changeNote: t.dialIn.change || t.brew.adjustmentNote,
    locked: t.dialIn.locked,
  }));

  return order === 'newest_first' ? [...entries].reverse() : entries;
}

// ---------------------------------------------------------------------------
// 2D Tactile Taste Balance Pad Mapper (Screen 5 Quick Taste -> Dial-In Symptom)
// ---------------------------------------------------------------------------

export interface TastePadDialInMapping {
  symptom: DialInSymptomId;
  inSweetSpot: boolean;
  zoneLabel: string;
  plainHint: string;
  /** Clamped [x, y] coordinates in [-1, 1] ready to persist in `cva.intensities.padXY`. */
  padXY: [number, number];
}

const SWEET_SPOT_RADIUS = 0.25;

/**
 * Map a 2D tactile Taste Balance Pad coordinate into a verified `DialInSymptomId`,
 * sweet-spot verdict, and warm barista guidance.
 *
 * Axes (aligned with UC Davis Extraction vs. Strength sensory dimensions):
 *   - `x ∈ [-1, 1]`: `-1` Sour / Sharp (under-extracted) <-> `+1` Bitter / Dry (over-extracted)
 *   - `y ∈ [-1, 1]`: `-1` Tea-like / Thin (low TDS) <-> `+1` Heavy / Muddy (high TDS)
 *   - Center radius `<= 0.25`: Verdigris Sweet Spot (`'great'`)
 */
export function mapTastePadToDialIn(
  x: number,
  y: number,
): TastePadDialInMapping {
  const cx = Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
  const cy = Number.isFinite(y) ? Math.max(-1, Math.min(1, y)) : 0;
  const padXY: [number, number] = [
    Number(cx.toFixed(3)),
    Number(cy.toFixed(3)),
  ];

  const radius = Math.hypot(cx, cy);
  if (radius <= SWEET_SPOT_RADIUS) {
    return {
      symptom: 'great',
      inSweetSpot: true,
      zoneLabel: 'Sweet Spot',
      plainHint:
        'Clean sweetness, lively balance, and effortless finish — right in the pocket to lock as a Gold Cup.',
      padXY,
    };
  }

  // Polar sector angle in degrees [-180, 180]: 0° = East (+x Bitter), 90° = North (+y Heavy), -90° = South (-y Thin)
  const angleDeg = (Math.atan2(cy, cx) * 180) / Math.PI;

  // East: pure Bitter / Dry (+x)
  if (angleDeg >= -22.5 && angleDeg <= 22.5) {
    return {
      symptom: 'bitter',
      inSweetSpot: false,
      zoneLabel: 'Bitter & Harsh',
      plainHint:
        'Late bitter compounds are taking over the finish — open the grind a step coarser and cool the water slightly.',
      padXY,
    };
  }

  // Northeast: Heavy + Bitter (+x, +y)
  if (angleDeg > 22.5 && angleDeg < 67.5) {
    return {
      symptom: radius >= 0.72 ? 'burnt' : 'bitter',
      inSweetSpot: false,
      zoneLabel: radius >= 0.72 ? 'Heavy & Roasty' : 'Rich & Bitter',
      plainHint:
        'Intense roast bitterness with thick weight — drop water temperature, coarsen the grind, and keep pours gentle.',
      padXY,
    };
  }

  // North: pure Heavy / Muddy (+y)
  if (angleDeg >= 67.5 && angleDeg <= 112.5) {
    const isMuddy = radius >= 0.75;
    return {
      symptom: isMuddy ? 'muddy' : 'strong',
      inSweetSpot: false,
      zoneLabel: isMuddy ? 'Heavy & Muddy' : 'Strong & Dense',
      plainHint: isMuddy
        ? 'Suspended fines and heavy strength are blurring clarity — coarsen slightly and let the bed settle calmly.'
        : 'Bold, concentrated cup — add a little more brew water per gram to open up the fruit and aromatics.',
      padXY,
    };
  }

  // Northwest: Heavy + Sour (-x, +y)
  if (angleDeg > 112.5 && angleDeg < 157.5) {
    return {
      symptom: 'uneven',
      inSweetSpot: false,
      zoneLabel: 'Dense & Sharp',
      plainHint:
        'Strong intensity fighting a sharp sour edge — lengthen the ratio slightly and keep your pour level so the bed extracts evenly.',
      padXY,
    };
  }

  // West: pure Sour / Sharp (-x)
  if (angleDeg >= 157.5 || angleDeg <= -157.5) {
    return {
      symptom: 'sour',
      inSweetSpot: false,
      zoneLabel: 'Sour & Sharp',
      plainHint:
        'Crisp acids landed early before sweetness caught up — nudge the grind finer or bump brew temp a few degrees.',
      padXY,
    };
  }

  // Southwest: Thin + Sour (-x, -y)
  if (angleDeg > -157.5 && angleDeg < -112.5) {
    return {
      symptom: 'hollow',
      inSweetSpot: false,
      zoneLabel: 'Thin & Sharp',
      plainHint:
        'Bright sip that drops off to an empty middle — tighten your ratio slightly and grind finer to pull out caramel sweetness.',
      padXY,
    };
  }

  // South: pure Tea-like / Thin (-y)
  if (angleDeg >= -112.5 && angleDeg <= -67.5) {
    return {
      symptom: 'thin',
      inSweetSpot: false,
      zoneLabel: 'Tea-Like & Thin',
      plainHint:
        'Clean flavor, just feeling a bit light on the palate — use a touch more coffee per cup for fuller body.',
      padXY,
    };
  }

  // Southeast: Thin + Dry/Bitter (+x, -y)
  return {
    symptom: 'astringent',
    inSweetSpot: false,
    zoneLabel: 'Thin & Dry',
    plainHint:
      'Light body paired with a mouth-drying finish points to bed channeling — coarsen the grind slightly and pour slower and closer.',
    padXY,
  };
}
