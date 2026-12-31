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
import {
  parseLegacyPhilipsTechniqueDetail,
  PHILIPS_5500_HARDWARE_SAFETY_CUE,
} from '../philips/philips5500';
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
    shortHint: 'Balanced, sweet, and clean. Lock this as your Gold Cup.',
    category: 'positive',
  },
  sour: {
    id: 'sour',
    label: 'Too Sour / Sharp',
    shortHint: 'Pinchy lemon or vinegar tang with a thin finish (classic under-extraction).',
    category: 'extraction',
  },
  bitter: {
    id: 'bitter',
    label: 'Too Bitter / Harsh',
    shortHint: 'Heavy lingering bitterness from over-extraction or overly tight ratio.',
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
    shortHint: 'Initial bright hit that drops off quickly, lacking mid-palate sweetness.',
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
    shortHint: 'Both sharp sourness and dry bitterness, a hallmark of bed channeling.',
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

function diagnosePhilips5500Brew(
  symptom: DialInSymptomId,
  meta: SymptomMeta,
): ExtendedDialInAdvice {
  switch (symptom) {
    case 'great':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Right in the Philips 5500 sweet spot! Save these Hopper Step, Aroma Strength, and Bar settings to your Profile and lock this as your Gold Cup.',
        likelyCause:
          'Balanced ceramic-burr puck resistance, SAS dosing, and thermoblock temperature.',
        adjustments: [],
        nextBrewDeltas: {
          grindDeltaUm: 0,
          tempDeltaF: 0,
          ratioDelta: 0,
          timeDeltaS: 0,
        },
        evidenceTier: 'empirical_personal',
        canLockAsGold: true,
      };

    case 'sour':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Turn the internal ceramic hopper dial 1 step finer (e.g. Step 5 -> Step 4 ONLY WHILE GRINDING; allow 3-5 SAS shots to adapt), raise Brew Temp to High, or bump Aroma Strength +1 bean.',
        likelyCause:
          'Coarse ceramic hopper step or cool thermoblock setting let pressurized water rush past dense grounds before sugars dissolved.',
        adjustments: [
          {
            parameter: 'grind',
            direction: 'finer',
            magnitudeLabel:
              '1 Hopper Step finer (-30 µm, ONLY WHILE GRINDING; 3-5 SAS shots to settle)',
            deltaUm: -30,
            priority: 1,
            why: `Finer ceramic particles increase puck resistance and surface area. ${PHILIPS_5500_HARDWARE_SAFETY_CUE}`,
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'temp',
            direction: 'hotter',
            magnitudeLabel: 'Set Philips Temp menu Medium -> High (+5°F)',
            deltaTempF: 5,
            priority: 2,
            why: 'Higher thermoblock temperature (~201°F) accelerates sweet Maillard extraction on light and medium roasts.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'ratio',
            direction: 'weaker',
            magnitudeLabel: 'Raise Coffee Length +1 Bar (or bump Aroma Strength 3 -> 4 beans)',
            deltaRatio: 0.25,
            priority: 3,
            why: 'Slightly longer coffee bar volume pulls balancing sugars to soften sharp early acids.',
            evidenceTier: 'peer_reviewed',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: -30,
          tempDeltaF: 5,
          ratioDelta: 0.25,
          timeDeltaS: 0,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };

    case 'bitter':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Turn the internal ceramic hopper dial 1 step coarser (e.g. Step 4 -> Step 5 ONLY WHILE GRINDING; allow 3-5 SAS shots to adapt), lower Temp High -> Medium/Low, or shorten Coffee Length to Bar 1-2 (+Hot Bypass instead).',
        likelyCause:
          'Over-fine hopper step or long single-puck Coffee Bar pull stripped bitter late compounds from the SAS puck.',
        adjustments: [
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel:
              '1 Hopper Step coarser (+30 µm, ONLY WHILE GRINDING; 3-5 SAS shots to settle)',
            deltaUm: 30,
            priority: 1,
            why: `Opening the ceramic gap reduces harsh late-stage phenolic extraction. ${PHILIPS_5500_HARDWARE_SAFETY_CUE}`,
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'temp',
            direction: 'cooler',
            magnitudeLabel: 'Set Philips Temp menu High -> Medium or Low (-5°F)',
            deltaTempF: -5,
            priority: 2,
            why: 'Cooler thermoblock extraction (~190-196°F) tames roasty bitterness on medium-dark and dark beans.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'ratio',
            direction: 'stronger',
            magnitudeLabel: 'Shorten Coffee Length to Bar 1-2 (use Americano Water Bar for mug volume)',
            deltaRatio: -0.3,
            priority: 3,
            why: 'Cutting pressurized puck flow early and adding clean bypass water eliminates bitter tail over-pulling.',
            evidenceTier: 'physics_model',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: 30,
          tempDeltaF: -5,
          ratioDelta: -0.3,
          timeDeltaS: 0,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };

    case 'astringent':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Mouth-drying super-auto astringency comes from pushing too much water through 1 fine puck: step the ceramic hopper 1 notch coarser ONLY WHILE GRINDING (allow 3-5 SAS shots) and use ExtraShot or Americano Water Bars instead of Coffee Bar 3.',
        likelyCause:
          'Long Coffee Bar 3 volume or tight Hopper Step forced localized channeling through the pressurized brew-group screen.',
        adjustments: [
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel:
              '1 Hopper Step coarser (+30 µm, ONLY WHILE GRINDING; 3-5 SAS shots)',
            deltaUm: 30,
            priority: 1,
            why: 'Relieves localized high-velocity channeling inside the removable brew group.',
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'temp',
            direction: 'cooler',
            magnitudeLabel: 'Lower Philips Temp 1 level (-5°F)',
            deltaTempF: -5,
            priority: 2,
            why: 'Reduces extraction of drying polyphenols at the tail of the cycle.',
            evidenceTier: 'peer_reviewed',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: 30,
          tempDeltaF: -5,
          ratioDelta: 0,
          timeDeltaS: 0,
        },
        evidenceTier: 'physics_model',
        canLockAsGold: false,
      };

    case 'thin':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Boost Philips 5500 Aroma Strength to 4-5 beans (up to 11.5g puck), toggle +ExtraShot (+8.8g Ristretto booster), or drop Coffee/Water Length by 1 bar for richer body.',
        likelyCause:
          'Low Aroma Strength bean count or high Coffee/Water Bar volume diluted dissolved solids (low TDS%).',
        adjustments: [
          {
            parameter: 'ratio',
            direction: 'stronger',
            magnitudeLabel:
              'Bump Aroma Strength +1-2 beans (or enable +ExtraShot) & drop Water/Coffee 1 Bar',
            deltaRatio: -0.4,
            priority: 1,
            why: 'Increases dry coffee puck mass from ~8-9g up to 11.5g (+8.8g ExtraShot) so TDS climbs without bitter over-pull.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'grind',
            direction: 'finer',
            magnitudeLabel:
              '1 Hopper Step finer (-30 µm, ONLY WHILE GRINDING; 3-5 SAS shots)',
            deltaUm: -30,
            priority: 2,
            why: 'Slows pressurized flow slightly to build thicker crema and syrupy mouthfeel.',
            evidenceTier: 'physics_model',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: -30,
          tempDeltaF: 0,
          ratioDelta: -0.4,
          timeDeltaS: 0,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };

    case 'strong':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Lower Aroma Strength by 1 bean (or turn off +ExtraShot), or add +1 Water/Milk Bar on the Philips 5500 display so flavors open up.',
        likelyCause:
          'High 5-bean + ExtraShot concentration or short Bar 1 volume packed high TDS intensity.',
        adjustments: [
          {
            parameter: 'ratio',
            direction: 'weaker',
            magnitudeLabel:
              'Raise Water/Milk Bar +1 (or lower Aroma Strength by 1 bean)',
            deltaRatio: 0.45,
            priority: 1,
            why: 'Clean hot-water bypass or milk volume lowers TDS cleanly without changing puck extraction.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel:
              'Optional: 1 Hopper Step coarser (+30 µm while grinding)',
            deltaUm: 30,
            priority: 2,
            why: 'Lightens body slightly while keeping the shot brisk and clean.',
            evidenceTier: 'physics_model',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: 30,
          tempDeltaF: 0,
          ratioDelta: 0.45,
          timeDeltaS: 0,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };

    case 'hollow':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Bump Aroma Strength +1 bean (toward 4-5 beans), step the ceramic hopper 1 notch finer ONLY WHILE GRINDING (allow 3-5 SAS shots), and set Temp Medium -> High.',
        likelyCause:
          'Light puck dose or slightly coarse ceramic grind left mid-palate sugars under-developed.',
        adjustments: [
          {
            parameter: 'grind',
            direction: 'finer',
            magnitudeLabel:
              '1 Hopper Step finer (-30 µm, ONLY WHILE GRINDING; 3-5 SAS shots)',
            deltaUm: -30,
            priority: 1,
            why: 'Pushes pressurized super-auto extraction into the sweet ~20-21.5% EY window.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'ratio',
            direction: 'stronger',
            magnitudeLabel: 'Increase Aroma Strength +1 bean (up to 11.5g puck)',
            deltaRatio: -0.3,
            priority: 2,
            why: 'Fills out mid-palate sweetness and crema density.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'temp',
            direction: 'hotter',
            magnitudeLabel: 'Set Philips Temp +1 level (+5°F)',
            deltaTempF: 5,
            priority: 3,
            why: 'Helps denser specialty beans finish extracting caramel sweetness.',
            evidenceTier: 'physics_model',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: -30,
          tempDeltaF: 5,
          ratioDelta: -0.3,
          timeDeltaS: 0,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };

    case 'muted':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Raise Philips 5500 Brew Temp to High, step the ceramic hopper 1 notch finer ONLY WHILE GRINDING (allow 3-5 SAS shots), and check your AquaClean water filter.',
        likelyCause:
          'Cool thermoblock setting, aged AquaClean cartridge, or high-alkalinity tank water muting aromatics.',
        adjustments: [
          {
            parameter: 'temp',
            direction: 'hotter',
            magnitudeLabel: 'Set Philips Temp menu to High (201°F)',
            deltaTempF: 5,
            priority: 1,
            why: 'Higher thermoblock heat lifts volatile fruit and floral aromatics.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'grind',
            direction: 'finer',
            magnitudeLabel:
              '1 Hopper Step finer (-30 µm, ONLY WHILE GRINDING; 3-5 SAS shots)',
            deltaUm: -30,
            priority: 2,
            why: 'Increases aromatic extraction yield from dense specialty beans.',
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'water',
            direction: 'check',
            magnitudeLabel: 'Check AquaClean filter life & tank water KH (<50 ppm)',
            priority: 3,
            why: 'Hard bicarbonate tank water neutralizes lively organic acids.',
            evidenceTier: 'peer_reviewed',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: -30,
          tempDeltaF: 5,
          ratioDelta: 0,
          timeDeltaS: 0,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };

    case 'muddy':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Turn the ceramic hopper dial 1 step coarser ONLY WHILE GRINDING (allow 3-5 SAS shots) and rinse the removable Philips brew group under lukewarm tap water to clear settled fines.',
        likelyCause:
          'Fine ceramic dust or residual oils on the stainless brew-group shower screen clouded the cup.',
        adjustments: [
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel:
              '1 Hopper Step coarser (+30 µm, ONLY WHILE GRINDING; 3-5 SAS shots)',
            deltaUm: 30,
            priority: 1,
            why: 'Cuts fine ceramic dust passing through the metal brew-group screen.',
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'water',
            direction: 'check',
            magnitudeLabel: 'Rinse removable brew group under lukewarm tap water',
            priority: 2,
            why: 'Flushing accumulated coffee oils and micro-fines off the upper piston restores crisp clarity.',
            evidenceTier: 'craft_convention',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: 30,
          tempDeltaF: 0,
          ratioDelta: 0,
          timeDeltaS: 0,
        },
        evidenceTier: 'physics_model',
        canLockAsGold: false,
      };

    case 'burnt':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Set Philips 5500 Brew Temp to Low (190°F), turn the ceramic hopper dial 1-2 steps coarser ONLY WHILE GRINDING (1 step per shot, allow 3-5 SAS shots), and shorten Coffee Length to Bar 1.',
        likelyCause:
          'High thermoblock heat and long puck flow rapidly pull smoky pyrolysis compounds from dark roasts.',
        adjustments: [
          {
            parameter: 'temp',
            direction: 'cooler',
            magnitudeLabel: 'Set Philips Temp menu to Low (190°F, -6°F)',
            deltaTempF: -6,
            priority: 1,
            why: 'Low thermoblock setting dramatically suppresses smoky, ashy dark-roast bitterness.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel:
              '1-2 Hopper Steps coarser (+30 to +60 µm while grinding; 1 step per shot)',
            deltaUm: 30,
            priority: 2,
            why: `Shortens contact resistance on porous dark beans. ${PHILIPS_5500_HARDWARE_SAFETY_CUE}`,
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'ratio',
            direction: 'stronger',
            magnitudeLabel: 'Set Coffee Length to Bar 1 (use Water/Milk Bars for volume)',
            deltaRatio: -0.35,
            priority: 3,
            why: 'Stops puck flow before the bitter dark-roast tail extracts.',
            evidenceTier: 'craft_convention',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: 30,
          tempDeltaF: -6,
          ratioDelta: -0.35,
          timeDeltaS: 0,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };

    case 'uneven':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Super-auto puck channeling (sour + bitter together): step the ceramic hopper 1 notch coarser ONLY WHILE GRINDING, allow 3-5 SAS shots to recalibrate puck tamp density, and rinse the brew group.',
        likelyCause:
          'Over-fine Hopper Step (Step 1-2) or uncalibrated SAS transition cracked the compacted puck under pump pressure.',
        adjustments: [
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel:
              '1 Hopper Step coarser (+30 µm, ONLY WHILE GRINDING; 3-5 SAS shots)',
            deltaUm: 30,
            priority: 1,
            why: 'Per Cameron & Hendon (2020), backing off an over-fine espresso step restores uniform puck permeation.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'beans',
            direction: 'check',
            magnitudeLabel: 'Pull 3-5 SAS settling shots & rinse removable brew group',
            priority: 2,
            why: 'Saeco Adapting System needs 3-5 consecutive cycles after any hopper move to stabilize dry puck mass.',
            evidenceTier: 'craft_convention',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: 30,
          tempDeltaF: 0,
          ratioDelta: 0,
          timeDeltaS: 0,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };

    case 'choked':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Philips 5500 brew group choked (slow drips): on your next shot turn the internal ceramic hopper knob 1 step coarser ONLY WHILE GRINDING (repeat 1 step per shot if needed, allow 3-5 SAS shots) and rinse the brew group in lukewarm water.',
        likelyCause:
          'Hopper Step set too fine (Step 1-2) or oily beans blinded the pressurized brew-group piston screen.',
        adjustments: [
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel:
              '1-2 Hopper Steps coarser (+60 µm, 1 step per shot ONLY WHILE GRINDING)',
            deltaUm: 60,
            priority: 1,
            why: `Opens ceramic burr clearance so the pump flows steadily. ${PHILIPS_5500_HARDWARE_SAFETY_CUE}`,
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'beans',
            direction: 'check',
            magnitudeLabel: 'Lower Aroma Strength 1 bean & rinse removable brew group',
            priority: 2,
            why: 'Slightly thinner puck + clean stainless piston screen restores smooth crema flow immediately.',
            evidenceTier: 'craft_convention',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: 60,
          tempDeltaF: 0,
          ratioDelta: 0,
          timeDeltaS: 0,
        },
        evidenceTier: 'physics_model',
        canLockAsGold: false,
      };

    case 'gassy':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Ultra-fresh beans (<7 days off roast) foam heavily inside the pressurized brew group: rest beans in a valve bag for 7-12 days before loading the Philips 5500 hopper.',
        likelyCause:
          'High trapped roast CO₂ (Smrke 2018) disrupts short super-auto pre-wetting and creates airy, tart crema.',
        adjustments: [
          {
            parameter: 'beans',
            direction: 'rest',
            magnitudeLabel: 'Rest beans 7-12 days off roast before filling hopper',
            priority: 1,
            why: 'Letting peak CO₂ degas naturally stabilizes SAS dosing weight and pressurized crema texture.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel:
              'Optional: 1 Hopper Step coarser (+30 µm while grinding)',
            deltaUm: 30,
            priority: 2,
            why: 'Helps pressurized water wet gassy grounds evenly if brewing fresh today.',
            evidenceTier: 'physics_model',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: 30,
          tempDeltaF: 0,
          ratioDelta: 0,
          timeDeltaS: 0,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };

    case 'papery':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Philips 5500 uses a stainless metal brew-group screen (no paper filter), so cardboard or papery notes point to beans staling in the open hopper. Keep only 2-3 days of beans in the Aroma Seal hopper!',
        likelyCause:
          'Oxidized bean lipids from beans sitting warm inside the machine hopper or an overdue brew-group oil clean.',
        adjustments: [
          {
            parameter: 'beans',
            direction: 'check',
            magnitudeLabel: 'Store main bag airtight & load only 2-3 days of beans in hopper',
            priority: 1,
            why: 'Warmth above the thermoblock speeds lipid oxidation when a full bag sits in the hopper all week.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'ratio',
            direction: 'stronger',
            magnitudeLabel: 'Bump Aroma Strength +1 bean & run a coffee-oil cleaning tablet',
            deltaRatio: -0.2,
            priority: 2,
            why: 'Fresh oil removal and fuller dose restore clean caramel sweetness.',
            evidenceTier: 'craft_convention',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: 0,
          tempDeltaF: 0,
          ratioDelta: -0.2,
          timeDeltaS: 0,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };

    case 'stale':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Bump Aroma Strength to 5 beans (or add +ExtraShot), step the ceramic hopper 1 notch finer ONLY WHILE GRINDING (allow 3-5 SAS shots), and lower Temp to Medium so faded beans taste rich instead of woody.',
        likelyCause:
          'Aged beans lose CO₂ puck resistance and volatile top notes, running fast and thin through the brew group.',
        adjustments: [
          {
            parameter: 'ratio',
            direction: 'stronger',
            magnitudeLabel: 'Set Aroma Strength 5 beans (or toggle +ExtraShot)',
            deltaRatio: -0.35,
            priority: 1,
            why: 'Maximizes dry coffee mass (11.5g + 8.8g ExtraShot) to rebuild body and sweetness.',
            evidenceTier: 'craft_convention',
          },
          {
            parameter: 'grind',
            direction: 'finer',
            magnitudeLabel:
              '1 Hopper Step finer (-30 µm, ONLY WHILE GRINDING; 3-5 SAS shots)',
            deltaUm: -30,
            priority: 2,
            why: 'Restores puck resistance lost when CO₂ finishes degassing.',
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'temp',
            direction: 'cooler',
            magnitudeLabel: 'Set Philips Temp to Medium or Low (-4°F)',
            deltaTempF: -4,
            priority: 3,
            why: 'Avoids pulling flat woody notes out of older beans.',
            evidenceTier: 'craft_convention',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: -30,
          tempDeltaF: -4,
          ratioDelta: -0.35,
          timeDeltaS: 0,
        },
        evidenceTier: 'craft_convention',
        canLockAsGold: false,
      };

    case 'notforme':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary:
          'Extraction looks clean on your Philips 5500, so this bean profile just is not your favorite black. Try it as a LatteGo Cortado, Flat White, or Iced Latte before moving on!',
        likelyCause:
          'Bean-intrinsic origin or roast character rather than a Philips 5500 setting flaw.',
        adjustments: [
          {
            parameter: 'beans',
            direction: 'check',
            magnitudeLabel: 'Try LatteGo Flat White, Cortado, or Iced Americano',
            priority: 1,
            why: 'Cyclonic milk microfoam or cold-extraction over ice softens intense roast or ferment notes beautifully.',
            evidenceTier: 'craft_convention',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: 0,
          tempDeltaF: 0,
          ratioDelta: 0,
          timeDeltaS: 0,
        },
        evidenceTier: 'empirical_personal',
        canLockAsGold: false,
      };
  }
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
  const meta = DIAL_IN_SYMPTOM_META[symptom];
  if (methodId === 'philips5500') {
    return diagnosePhilips5500Brew(symptom, meta);
  }
  const method = getBrewMethod(methodId);
  const isEspresso = methodId === 'espresso' || methodId === 'flair_58';
  const isCold = methodId === 'cold';
  const isMoka = methodId === 'moka';
  const isTurkish = methodId === 'turkish';
  const isImmersion = method.extractionPhysics === 'immersion';
  const isPulse = techniqueId === 'pulse';
  const usesPaperFilter =
    method.filterMedium === 'paper_fast' ||
    method.filterMedium === 'paper_cone' ||
    method.filterMedium === 'paper_flat' ||
    method.filterMedium === 'paper_thick';

  // Proportional beverage-yield ratio scaling so Phin (1:6.5) & Moka (1:8.5) never jump by full V60 (±1.2) deltas!
  const ratioScale = isEspresso
    ? 1.0
    : Math.min(1.0, Math.max(0.35, (method.defaultRatio - method.retentionRatio) / 14.0));
  const scaleRatio = (d: number): number => Number((d * ratioScale).toFixed(2));

  // Scale grind step size to the brewer's natural micron window
  const baseGrindStep = isEspresso ? 18 : isTurkish ? 15 : isCold ? 90 : 45;

  switch (symptom) {
    case 'great':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Right in the sweet spot! Lock this recipe as your Gold Cup so it is always ready in one tap.',
        likelyCause: 'Balanced extraction yield (~19–21.5% EY) paired with your preferred cup strength.',
        adjustments: [],
        nextBrewDeltas: { grindDeltaUm: 0, tempDeltaF: 0, ratioDelta: 0, timeDeltaS: 0 },
        evidenceTier: 'empirical_personal',
        canLockAsGold: true,
      };

    case 'sour': {
      const grindDelta = -baseGrindStep;
      const tempDelta = isCold ? 0 : 3;
      const ratioDelta = isEspresso ? 0.25 : scaleRatio(0.4);
      const timeDelta = isCold ? 7200 : isImmersion ? 45 : 0;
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
                magnitudeLabel: '+2 hours steep (or counter ~68°F vs fridge)',
                deltaTimeS: 7200,
                priority: 2 as const,
                why: 'Per Fuller & Rao (2017), longer or slightly warmer ambient immersion diffuses sweet aromatics to balance sharp acids.',
                evidenceTier: 'peer_reviewed' as const,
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
          magnitudeLabel: isEspresso
            ? '+0.25 longer yield'
            : `+${ratioDelta} more water per g`,
          deltaRatio: ratioDelta,
          priority: 3,
          why: 'Per UC Davis sensory data (Batali et al. 2020), slightly lower TDS softens perceived sourness while pushing EY higher.',
          evidenceTier: 'peer_reviewed',
        },
      ];
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: isCold
          ? 'Every new cold-brew batch teaches us something: extend steep +2 hours (or steep on a cool counter instead of the fridge) and grind slightly finer to invite the sweetness out.'
          : isPulse
            ? 'Every new bag takes a cup to meet: shift your 4:6 first 40% toward the Sweet split and grind slightly finer so sweetness catches up.'
            : 'Every new bag takes a cup to meet: grind a notch finer and bump water temperature slightly so natural sweetness catches up to the brightness.',
        likelyCause: 'Fast-dissolving bright organic acids extracted early, while slower caramel and fruit sugars stayed behind in the grounds.',
        adjustments,
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: tempDelta,
          ratioDelta,
          timeDeltaS: timeDelta,
        },
        pulseRecommendation: isPulse ? { balance: 'sweet' } : undefined,
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'bitter': {
      const grindDelta = baseGrindStep;
      const tempDelta = isCold ? 0 : -4;
      const ratioDelta = isEspresso ? -0.2 : scaleRatio(-0.3);
      const timeDelta = isCold ? -7200 : isImmersion ? -45 : 0;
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
        ...(isCold
          ? [
              {
                parameter: 'time' as const,
                direction: 'shorter' as const,
                magnitudeLabel: '-2 hours shorter steep',
                deltaTimeS: -7200,
                priority: 2 as const,
                why: 'Shortening cold steep (e.g. 12–13h on dark/porous beans) prevents late woody, astringent phenolics from accumulating.',
                evidenceTier: 'peer_reviewed' as const,
              },
            ]
          : isMoka
            ? [
                {
                  parameter: 'temp' as const,
                  direction: 'cooler' as const,
                  magnitudeLabel: `Cut heat before sputtering & preheat boiler (${tempDelta}°F)`,
                  deltaTempF: tempDelta,
                  priority: 2 as const,
                  why: 'Per Navarini et al. (2009), superheated steam sputtering blasts harsh bitters through the depleted puck; cut flame early & chill base under cold tap.',
                  evidenceTier: 'peer_reviewed' as const,
                },
              ]
            : [
                {
                  parameter: 'temp' as const,
                  direction: 'cooler' as const,
                  magnitudeLabel: `${tempDelta}°F cooler`,
                  deltaTempF: tempDelta,
                  priority: 2 as const,
                  why: 'Slightly cooler slurry temperature curbs harsh bitter extraction on medium/dark or highly soluble beans.',
                  evidenceTier: 'peer_reviewed' as const,
                },
              ]),
        {
          parameter: 'agitation',
          direction: 'gentler',
          magnitudeLabel: isTurkish
            ? 'Pull before boiling & avoid re-stirring'
            : isCold
              ? 'Filter cleanly through wet paper'
              : 'Pour closer & gentler',
          priority: 3,
          why: isTurkish
            ? 'Boiling ruptures the köpük foam emulsion and scours bitter dust into suspension.'
            : 'Reducing turbulence limits fines migration and late dry bitterness.',
          evidenceTier: 'physics_model',
        },
      ];
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: isCold
          ? 'Easy fix for your next batch: shorten your steep by 2 hours and coarsen the grind so smooth cocoa shines without woody bitterness.'
          : isMoka
            ? 'Classic stovetop fix: pull your Moka pot off heat BEFORE steam sputtering, chill the base under cold water, and grind a step coarser.'
            : 'Easy fix for your next cup: open the grind a step coarser and drop water temperature a few degrees so sweetness leads the finish.',
        likelyCause: isMoka
          ? 'Stove-baking dry grounds or letting superheated steam sputter through the depleted puck (Navarini et al. 2009).'
          : 'Excessive extraction of late bitter compounds (or high-temp scouring of dark/porous beans).',
        adjustments,
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: tempDelta,
          ratioDelta,
          timeDeltaS: timeDelta,
        },
        pulseRecommendation: isPulse ? { balance: 'bright', strength: 'light' } : undefined,
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'astringent': {
      const grindDelta = Math.round(baseGrindStep * 1.25);
      const tempDelta = isCold ? 0 : -3;
      const timeDelta = isCold ? -5400 : 0;
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: isCold
          ? 'Dry, papery-astringent cold brew comes from over-steeping or suspended micro-fines. Coarsen grind, cut steep 1.5 hours, and finish through wet paper.'
          : isEspresso
            ? 'Dry espresso astringency signals localized puck channeling (Rao/Gagné). Coarsen slightly, break clumps with WDT, and lengthen pre-infusion.'
            : 'Mouth-drying astringency comes from local over-extraction (channeling) or over-agitated fines. Coarsen grind and pour gently.',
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
            magnitudeLabel: isEspresso
              ? 'Thorough WDT + 6–8s gentle pre-infusion'
              : 'Zero harsh stirring / low pour height (~2 cm)',
            priority: 2,
            why: isEspresso
              ? 'Uniform density prevents high-velocity channel jets that tear out dry polyphenols.'
              : 'Aggressive swirling drives fines into the paper pores and intensifies dry puckering.',
            evidenceTier: 'physics_model',
          },
          ...(isCold
            ? [
                {
                  parameter: 'time' as const,
                  direction: 'shorter' as const,
                  magnitudeLabel: '-1.5 hours shorter steep',
                  deltaTimeS: -5400,
                  priority: 3 as const,
                  why: 'Limits late-stage dry phenolic extraction in cold immersion.',
                  evidenceTier: 'physics_model' as const,
                },
              ]
            : [
                {
                  parameter: 'temp' as const,
                  direction: 'cooler' as const,
                  magnitudeLabel: `${tempDelta}°F cooler`,
                  deltaTempF: tempDelta,
                  priority: 3 as const,
                  why: 'Lower slurry temperature reduces phenolic astringency extraction.',
                  evidenceTier: 'peer_reviewed' as const,
                },
              ]),
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: tempDelta,
          ratioDelta: 0,
          timeDeltaS: timeDelta,
        },
        evidenceTier: 'physics_model',
        canLockAsGold: false,
      };
    }

    case 'thin': {
      const ratioDelta = isEspresso ? -0.3 : scaleRatio(-1.0);
      const grindDelta = -Math.round(baseGrindStep * 0.5);
      const timeDelta = isCold ? 5400 : 0;
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Clean flavor, just feeling a bit light on body: use a slightly tighter coffee-to-water ratio (a little more coffee per cup) and a touch finer grind.',
        likelyCause: 'Per UC Davis Batali et al. (2020), thin/watery perception tracks TDS concentration far more strongly than EY%.',
        adjustments: [
          {
            parameter: 'ratio',
            direction: 'stronger',
            magnitudeLabel: `Tighten ratio by ${Math.abs(ratioDelta).toFixed(2)}`,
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
          timeDeltaS: timeDelta,
        },
        pulseRecommendation: isPulse ? { strength: 'strong' } : undefined,
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'strong': {
      const ratioDelta = isEspresso ? 0.35 : scaleRatio(1.2);
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: 'Plenty of rich flavor here, just packed a little too tight: add a bit more brew water to lengthen your ratio so the fruit and sweetness open up.',
        likelyCause: 'High dissolved-solids concentration (TDS) compresses flavor separation and amplifies intensity.',
        adjustments: [
          {
            parameter: 'ratio',
            direction: 'weaker',
            magnitudeLabel: `Lengthen ratio by +${ratioDelta.toFixed(2)}`,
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
      const ratioDelta = isEspresso ? -0.15 : scaleRatio(-0.5);
      const timeDelta = isCold ? 5400 : 0;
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
            magnitudeLabel: `Tighten ratio by ${Math.abs(ratioDelta).toFixed(2)}`,
            deltaRatio: ratioDelta,
            priority: 2,
            why: 'Builds mid-palate density and caramel sweetness.',
            evidenceTier: 'peer_reviewed',
          },
          ...(isCold
            ? [
                {
                  parameter: 'time' as const,
                  direction: 'longer' as const,
                  magnitudeLabel: '+1.5 hours steep',
                  deltaTimeS: 5400,
                  priority: 3 as const,
                  why: 'Gives dense grounds extra cold-diffusion time to fill out mid-palate sweetness.',
                  evidenceTier: 'physics_model' as const,
                },
              ]
            : [
                {
                  parameter: 'temp' as const,
                  direction: 'hotter' as const,
                  magnitudeLabel: `+${tempDelta}°F hotter`,
                  deltaTempF: tempDelta,
                  priority: 3 as const,
                  why: 'Helps denser light roasts finish extracting sweet compounds.',
                  evidenceTier: 'physics_model' as const,
                },
              ]),
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: tempDelta,
          ratioDelta,
          timeDeltaS: timeDelta,
        },
        pulseRecommendation: isPulse ? { balance: 'sweet', strength: 'medium' } : undefined,
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'muted': {
      const grindDelta = -Math.round(baseGrindStep * 0.7);
      const tempDelta = isCold ? 0 : 3;
      const timeDelta = isCold ? 5400 : 0;
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: isCold
          ? 'Flavors feel muffled. Grind slightly finer, steep +1.5h longer (or try Flash Iced to preserve volatile aromatics), and check water alkalinity (<50 ppm KH).'
          : 'Flavors feel muffled. Raise brew temperature, grind slightly finer, and double-check water alkalinity (high KH buffers bright acidity).',
        likelyCause: 'Either under-extracted aromatics, high-alkalinity tap water neutralizing bright acids, or overly cool slurry temperature.',
        adjustments: [
          ...(isCold
            ? [
                {
                  parameter: 'time' as const,
                  direction: 'longer' as const,
                  magnitudeLabel: '+1.5 hours steep (or try Flash Iced)',
                  deltaTimeS: 5400,
                  priority: 1 as const,
                  why: 'Cold water suppresses volatile aromatics; longer steeping builds clarity, or Flash Iced captures hot aromatics over ice.',
                  evidenceTier: 'peer_reviewed' as const,
                },
              ]
            : [
                {
                  parameter: 'temp' as const,
                  direction: 'hotter' as const,
                  magnitudeLabel: `+${tempDelta}°F hotter`,
                  deltaTempF: tempDelta,
                  priority: 1 as const,
                  why: 'Boosts volatile aromatic extraction and restores crisp fruit/floral separation.',
                  evidenceTier: 'peer_reviewed' as const,
                },
              ]),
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
          timeDeltaS: timeDelta,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'muddy': {
      const grindDelta = Math.round(baseGrindStep * 1.1);
      const isPress = methodId === 'press';
      const isAero = methodId === 'aeropress';
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: isPress
          ? 'Suspended French Press silt is blurring flavors. Coarsen grind, break & skim crust, settle 5 full minutes, and rest mesh at surface (never slam plunger!).'
          : isAero
            ? 'Silt forced past the AeroPress micro-filter. Coarsen slightly, press gently, and stop BEFORE the air hiss (or use 2 paper filters).'
            : isCold
              ? 'Suspended cold-brew micro-fines are clouding the cup. Coarsen grind and double-strain through a pre-wetted paper filter.'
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
            magnitudeLabel: isPress
              ? 'Skim foam, settle 5 min & pour without plunging (Hoffmann)'
              : isAero
                ? 'Stop press before the air hiss (or double paper filter)'
                : isCold
                  ? 'Double-filter through a pre-wetted paper filter'
                  : 'Gentle low-height center pour, minimal swirling',
            priority: 2,
            why: 'Letting fines settle (or keeping them undisturbed on the bed surface) dramatically improves cup clarity.',
            evidenceTier: 'craft_convention',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: 0,
          ratioDelta: 0,
          timeDeltaS: isPress ? 180 : isImmersion && !isCold ? 60 : 0,
        },
        evidenceTier: 'physics_model',
        canLockAsGold: false,
      };
    }

    case 'burnt': {
      const tempDelta = isCold ? 0 : -7;
      const grindDelta = Math.round(baseGrindStep * 1.1);
      const ratioDelta = isEspresso ? -0.25 : scaleRatio(-0.6);
      const timeDelta = isCold ? -10800 : isImmersion ? -60 : 0;
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: isCold
          ? 'Roasty, charred notes are over-extracting in cold immersion. Cut steep time by 3 hours (aim 11–12h) and coarsen grind.'
          : isMoka
            ? 'Scorched Moka extraction! Preheat boiler water (~160°F) so grounds never bake on the stove, use low flame, and quench the base in cold water BEFORE sputtering.'
            : 'Roasty, charred flavors are over-extracting. Drop water temperature sharply (-7°F), coarsen grind, and keep the brew shorter.',
        likelyCause: isMoka
          ? 'Cold-start stove baking plus superheated steam blow-through at the tail end of the Moka cycle (Navarini et al. 2009).'
          : 'Dark or heavily developed beans are very porous; hot water rapidly pulls smoky pyrolysis compounds.',
        adjustments: [
          ...(isCold
            ? [
                {
                  parameter: 'time' as const,
                  direction: 'shorter' as const,
                  magnitudeLabel: '-3 hours shorter steep (11–12h)',
                  deltaTimeS: -10800,
                  priority: 1 as const,
                  why: 'Porous dark roasts reach sweet equilibrium rapidly in cold water; extra hours pull smoky ashy bitterness.',
                  evidenceTier: 'peer_reviewed' as const,
                },
              ]
            : [
                {
                  parameter: 'temp' as const,
                  direction: 'cooler' as const,
                  magnitudeLabel: isMoka
                    ? `Preheat boiler ~160°F & quench before sputter (${tempDelta}°F)`
                    : `${tempDelta}°F cooler`,
                  deltaTempF: tempDelta,
                  priority: 1 as const,
                  why: 'Cooler extraction temperatures dramatically suppress burnt, ashy aromatics while preserving sweet chocolate body.',
                  evidenceTier: 'peer_reviewed' as const,
                },
              ]),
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
            magnitudeLabel: `Shorten ratio by ${Math.abs(ratioDelta).toFixed(2)}`,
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
          timeDeltaS: timeDelta,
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
        plainSummary: isEspresso
          ? 'Textbook espresso puck channeling (sour + bitter together): DO NOT grind finer! Coarsen slightly, break clumps thoroughly with WDT, and extend low-pressure pre-infusion.'
          : 'Classic channeling: water blasted fast through one path (over-extracting bitter) while bypassing the rest (under-extracting sour). Coarsen grind and level the bed.',
        likelyCause: 'Non-uniform bed permeability (clumps, too-fine grind, or aggressive uneven pouring) splits extraction into simultaneous sour and bitter pockets.',
        adjustments: [
          {
            parameter: 'grind',
            direction: 'coarser',
            magnitudeLabel: `+${grindDelta} µm coarser`,
            deltaUm: grindDelta,
            priority: 1,
            why: 'Cameron/Hendon (2020, Matter) & Rao/Gagné prove slightly coarser, unclogged beds extract far more uniformly than over-fine beds that blow out channels.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'bloom',
            direction: 'more',
            magnitudeLabel: isEspresso
              ? 'Thorough WDT + level tamp + 6–10s pre-infusion'
              : 'Thorough wet bloom + excavate dry pockets',
            priority: 2,
            why: isEspresso
              ? 'Eliminating density gradients and pre-wetting the puck heals micro-fissures before 9-bar pressure hits.'
              : 'Eliminates dry pockets and trapped CO₂ channels before the main pours begin.',
            evidenceTier: 'physics_model',
          },
          {
            parameter: 'agitation',
            direction: 'gentler',
            magnitudeLabel: isEspresso
              ? 'Consider 6-bar pull or longer 1:2.5 ratio'
              : 'Low spout height (~2 cm) & stay off paper walls',
            priority: 3,
            why: isEspresso
              ? 'Lower hydraulic pressure reduces mechanical channel blowout on dense light roasts.'
              : 'Keeps bed flat so all grounds experience uniform water contact.',
            evidenceTier: 'physics_model',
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
      const isKalita = methodId === 'kalita';
      const isChemex = methodId === 'chemex';
      const isClever = methodId === 'clever';
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: isKalita
          ? 'Happens to every Kalita fan when a bag sheds extra fines (3-hole stall): coarsen decisively, pour shallower pulses (~1.5 cm head), and skip swirling.'
          : isChemex
            ? 'Classic Chemex air-channel stall: make sure the thick 3-ply fold sits directly over the front glass spout (air vent) and coarsen decisively.'
            : isClever
              ? 'Easy Clever trick when paper slows down: pour HOT WATER FIRST then stir coffee on top (Hoffmann water first method) and coarsen your grind.'
              : isEspresso
                ? 'That fine puck locked up at 9 bar: open the grind decisively and double-check that the basket has clean headspace.'
                : 'Some beans shed extra micro-fines and slow down the filter: make a decisive coarser grind jump and skip swirling next cup.',
        likelyCause: isKalita
          ? 'High water column (P = ρgh) compressed wet wave paper and migrated fines flat across the 3 restricted bottom drain holes.'
          : isChemex
            ? 'Smooth glass walls formed an airtight vacuum seal behind the 3-ply paper, or fines blinded the dense bonded filter.'
            : 'Migrated micro-fines sealed the paper filter pores or compacted the puck, collapsing Darcy permeability.',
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
            magnitudeLabel: isKalita
              ? 'Shallow pulses (~1.5 cm head), low spout, ZERO swirling'
              : isChemex
                ? 'Align 3-ply fold over front pouring spout air vent'
                : isClever
                  ? 'Add hot water FIRST, then coffee grounds on top'
                  : isEspresso
                    ? 'Check dose headspace (2 mm) & WDT evenly'
                    : 'Skip aggressive swirls & pour closer (~2 cm)',
            priority: 2,
            why: isKalita
              ? 'Preventing wet paper sag & fines migration keeps all 3 Kalita exit holes draining smoothly.'
              : isChemex
                ? 'An unobstructed spout air channel lets displaced carafe air escape so gravity drawdown flows cleanly.'
                : 'Turbulence washes loose fines straight down onto the filter wall, especially on Ethiopian and Decaf beans.',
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
        plainSummary: isEspresso
          ? 'Ultra-fresh beans (<7 days off roast) hold heavy CO₂ that causes runaway foamy channeling at 9 bar. Rest beans 7–14 days or extend pre-infusion to 8–12s.'
          : 'Super-fresh beans still hold heavy CO₂ gas that repels brew water. Extend bloom to 50–60s with 3× bloom water, or rest the bag 3–5 more days.',
        likelyCause: 'Per Smrke et al. (2018), freshly roasted coffee releases trapped CO₂ bubbles that form insulating gas pockets around grounds.',
        adjustments: [
          {
            parameter: 'bloom',
            direction: 'longer',
            magnitudeLabel: isEspresso
              ? 'Extend low-pressure pre-infusion (8–12s)'
              : '3× coffee weight bloom for 55s',
            deltaTimeS: isEspresso ? 6 : 20,
            priority: 1,
            why: isEspresso
              ? 'Longer low-pressure wetting lets pressurized CO₂ vent before 9-bar flow tears channels in the puck.'
              : 'Hot water accelerates CO₂ degassing so main pours wet the coffee evenly.',
            evidenceTier: 'peer_reviewed',
          },
          {
            parameter: 'beans',
            direction: 'rest',
            magnitudeLabel: isEspresso
              ? 'Rest espresso beans 7–14 days post-roast'
              : 'Rest 4–7 days post-roast (or pre-grind 10 min early)',
            priority: 2,
            why: 'Resting lets peak carbonic bite mellow and unlocks hidden fruit sweetness.',
            evidenceTier: 'peer_reviewed',
          },
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: 0,
          ratioDelta: 0,
          timeDeltaS: isEspresso ? 6 : 20,
        },
        evidenceTier: 'peer_reviewed',
        canLockAsGold: false,
      };
    }

    case 'papery':
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: usesPaperFilter
          ? methodId === 'chemex'
            ? 'Flush the thick 3-ply Chemex bonded filter thoroughly with 150g+ hot water (and dump the rinse!) before dosing coffee.'
            : 'Rinse your paper filter thoroughly with hot water (and dump the rinse water!) before dosing coffee.'
          : `${method.name} uses no paper filter, so papery or cardboard flavor here points to bean lipid oxidation (staling). Check roast date and airtight storage.`,
        likelyCause: usesPaperFilter
          ? 'Unbleached/thick paper filters leach woody cellulose flavor unless flushed with 80–150g hot water; can also signal early bean staling.'
          : 'Oxidized coffee lipids (aldehydes like hexanal/trans-2-nonenal) create dry cardboard notes in aged or unsealed beans.',
        adjustments: usesPaperFilter
          ? [
              {
                parameter: 'water',
                direction: 'more',
                magnitudeLabel:
                  methodId === 'chemex'
                    ? 'Flush 3-ply filter with 150g boiling water & discard'
                    : 'Flush filter with 100g hot water & discard',
                priority: 1,
                why: 'Eliminates residual paper cellulose taste and preheats the brewer simultaneously.',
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
            ]
          : [
              {
                parameter: 'beans',
                direction: 'check',
                magnitudeLabel: 'Check roast date & airtight valve storage',
                priority: 1,
                why: 'With no paper filter present, cardboard aromatics come directly from oxidized bean lipids or pre-ground staleness.',
                evidenceTier: 'peer_reviewed',
              },
              {
                parameter: 'ratio',
                direction: 'stronger',
                magnitudeLabel: 'Tighten ratio slightly to boost remaining sweetness',
                deltaRatio: isEspresso ? -0.15 : scaleRatio(-0.5),
                priority: 2,
                why: 'Fuller concentration helps mask flat oxidized top notes until a fresher bag is opened.',
                evidenceTier: 'craft_convention',
              },
            ],
        nextBrewDeltas: { grindDeltaUm: 0, tempDeltaF: 0, ratioDelta: 0, timeDeltaS: 0 },
        evidenceTier: usesPaperFilter ? 'craft_convention' : 'peer_reviewed',
        canLockAsGold: false,
      };

    case 'stale': {
      const grindDelta = -Math.round(baseGrindStep * 0.6);
      const ratioDelta = isEspresso ? -0.2 : scaleRatio(-0.8);
      const tempDelta = isCold ? 0 : -3;
      return {
        symptom,
        symptomLabel: meta.label,
        plainSummary: isCold
          ? 'Volatile top-note aromatics have faded with bean age. Tighten ratio for fuller chocolate sweetness and grind slightly finer.'
          : 'Volatile top-note aromatics have faded with bean age. Tighten ratio for fuller sweetness and drop temp slightly to avoid papery woody notes.',
        likelyCause: 'Oxidation and aroma volatilization over time leave fewer delicate florals while accentuating flat woody notes.',
        adjustments: [
          {
            parameter: 'ratio',
            direction: 'stronger',
            magnitudeLabel: `Tighten ratio by ${Math.abs(ratioDelta).toFixed(2)}`,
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
          ...(!isCold
            ? [
                {
                  parameter: 'temp' as const,
                  direction: 'cooler' as const,
                  magnitudeLabel: `${tempDelta}°F cooler`,
                  deltaTempF: tempDelta,
                  priority: 3 as const,
                  why: 'Avoids amplifying woody/cardboard oxidized notes.',
                  evidenceTier: 'craft_convention' as const,
                },
              ]
            : []),
        ],
        nextBrewDeltas: {
          grindDeltaUm: grindDelta,
          tempDeltaF: tempDelta,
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
        plainSummary: 'Brew quality looks solid, so this bean’s origin or process character simply is not your favorite style. Logged so BeanTelligence learns your taste!',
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

/** Canonical alias of `diagnoseBrew` supporting Philips 5500 LatteGo & all 26 brewers. */
export const computeDialInAdvice = diagnoseBrew;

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
  order?: 'chronological' | 'newest_first',
): DialInTrailEntry[];
export function buildDialInTrail(
  history: readonly TastingRecord[],
  coffeeTarget: DialInTrailTarget,
  methodId?: LegacyRecordMethodId,
  order?: 'chronological' | 'newest_first',
): DialInTrailEntry[];
export function buildDialInTrail(
  history: readonly TastingRecord[],
  coffeeTarget: DialInTrailTarget,
  methodIdOrOrder?: LegacyRecordMethodId | 'chronological' | 'newest_first',
  explicitOrder?: 'chronological' | 'newest_first',
): DialInTrailEntry[] {
  const isOrderArg =
    methodIdOrOrder === 'chronological' || methodIdOrOrder === 'newest_first';
  const methodId: LegacyRecordMethodId | undefined = isOrderArg
    ? undefined
    : methodIdOrOrder;
  const order: 'chronological' | 'newest_first' = isOrderArg
    ? methodIdOrOrder
    : (explicitOrder ?? 'chronological');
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

  const entries: DialInTrailEntry[] = chronological.map((t, index) => {
    const philipsFallback =
      t.brew.methodId === 'philips5500'
        ? parseLegacyPhilipsTechniqueDetail(
            t.brew.techniqueDetail || t.brew.pourNotes || '',
            t.brew.outG,
            t.brew.tdsPct,
            t.brew.grindSetting,
          )
        : null;

    return {
      tastingId: t.id,
      attempt: index + 1,
      rawAttempt: t.brew.attempt,
      date: t.cuppingDate || t.savedAt.slice(0, 10),
      methodId: t.brew.methodId,
      methodRaw: t.brew.methodRaw || t.brew.methodId,
      doseG: t.brew.doseG ?? philipsFallback?.doseG,
      waterG: t.brew.waterG ?? philipsFallback?.effectiveBeverageOutG,
      ratio: t.brew.ratio ?? philipsFallback?.ratio,
      tempF: t.brew.tempF ?? philipsFallback?.tempF,
      grindUm: t.brew.grindTargetUm ?? philipsFallback?.grindUm,
      grindSetting: t.brew.grindSetting ?? philipsFallback?.grindLabel,
      actualTimeS: t.brew.actualTimeS,
      symptom: t.quick.symptom || t.dialIn.symptom || '',
      ratingStars: t.quick.ratingStars,
      cvaScore: t.cva.totalScore,
      changeNote: t.dialIn.change || t.brew.adjustmentNote,
      locked: t.dialIn.locked,
    };
  });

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
        'Clean sweetness, lively balance, and effortless finish: right in the pocket to lock as a Gold Cup.',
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
        'Late bitter compounds are taking over the finish. Open the grind a step coarser and cool the water slightly.',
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
        'Intense roast bitterness with thick weight. Drop water temperature, coarsen the grind, and keep pours gentle.',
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
        ? 'Suspended fines and heavy strength are blurring clarity. Coarsen slightly and let the bed settle calmly.'
        : 'Bold, concentrated cup. Add a little more brew water per gram to open up the fruit and aromatics.',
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
        'Strong intensity fighting a sharp sour edge. Lengthen the ratio slightly and keep your pour level so the bed extracts evenly.',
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
        'Crisp acids landed early before sweetness caught up. Nudge the grind finer or bump brew temp a few degrees.',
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
        'Bright sip that drops off to an empty middle. Tighten your ratio slightly and grind finer to pull out caramel sweetness.',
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
        'Clean flavor, just feeling a bit light on the palate. Use a touch more coffee per cup for fuller body.',
      padXY,
    };
  }

  // Southeast: Thin + Dry/Bitter (+x, -y)
  return {
    symptom: 'astringent',
    inSweetSpot: false,
    zoneLabel: 'Thin & Dry',
    plainHint:
      'Light body paired with a mouth-drying finish points to bed channeling. Coarsen the grind slightly and pour slower and closer.',
    padXY,
  };
}
