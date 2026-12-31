/**
 * Philips 5500 Series LatteGo (`EP5547` / `EP5544`) Pure-TypeScript Super-Automatic Engine (`BT-158`).
 *
 * Hardware & Extraction Physics Grounding:
 *   - 20 Official Hot & Iced Beverages (`PHILIPS_5500_DRINKS`), including cold-extraction
 *     low-temperature iced cycles, milk-first Flat White / Latte Macchiato sequencing,
 *     hot-water bypass Americano / Italiano, and dual-cycle Travel Mug programs.
 *   - Internal 12-Step 100% Flat Ceramic Grinder (`philips-5500-ceramic`, `Step 1..12` -> `250..580 µm`):
 *     hardware interlock requires adjusting the hopper knob ONLY while burrs are actively spinning,
 *     1 step at a time, followed by 3-5 Saeco Adapting System (SAS) self-calibration shots.
 *   - 5-Bean Aroma Strength Dosing (`1..5` -> `7.0g, 8.2g, 9.3g, 10.4g, 11.5g` dry coffee puck)
 *     + `ExtraShot` (`+8.8g` Ristretto booster cycle adding ~30 mL concentrated espresso without
 *     over-extracting the primary puck) + Pre-Ground bypass chute (`~8.5g` scoop).
 *   - 3 Thermoblock Temperature Settings: `low` (~190°F / 87.8°C), `medium` (~196°F / 91.1°C),
 *     `high` (~201°F / 93.9°C).
 *   - `BT-158` Legacy `Philips 5500` History Parser (`parseLegacyPhilipsTechniqueDetail`):
 *     recovers true multi-puck dry coffee mass (`strength 5` + `ExtraShot` = `20.3g`),
 *     espresso core vs. Americano bypass volume, temperature, and physically bounded super-auto
 *     Extraction Yield % (`~21.0%–23.2%`, never fake `1:16 -> 36.0%` EY).
 *
 * STRICT BOUNDARY: 100% pure TypeScript. Zero DOM, zero UI, zero PixiJS imports.
 */

import type {
  BrewRecipe,
  CoffeeBag,
  ParsedLegacyPhilipsDetail,
  Philips5500DrinkId,
  Philips5500DrinkSpec,
  Philips5500MachineState,
  Philips5500MilkType,
  Philips5500TempLevel,
  PourStep,
  RecipeReason,
  TastingRecord,
  TempUnit,
} from '../contracts';
import { ALL_PHILIPS_5500_DRINK_IDS } from '../contracts';
import {
  formatGrinderSetting,
  getGrinderProfile,
  grinderSettingToMicrons,
} from '../gear/grinders';
import {
  boilingPointAtAltitudeC,
  cToF,
  computeCo2Freshness,
  describeGrindKitchenTexture,
  fToC,
} from '../physics/brewEngine';
import { classifyElevationMeters } from '../storage/schema';

// ---------------------------------------------------------------------------
// 1. Hardware Calibration Constants & Full 20-Drink Menu
// ---------------------------------------------------------------------------

export const PHILIPS_5500_STORAGE_KEY = 'beantelligence-philips5500-v1';

export const PHILIPS_5500_AROMA_DOSE_G: Readonly<
  Record<1 | 2 | 3 | 4 | 5, number>
> = {
  1: 7.0,
  2: 8.2,
  3: 9.3,
  4: 10.4,
  5: 11.5,
};

export const PHILIPS_5500_EXTRASHOT_DOSE_G = 8.8;
export const PHILIPS_5500_EXTRASHOT_ML = 30;
export const PHILIPS_5500_SCOOP_DOSE_G = 8.5;
export const PHILIPS_5500_AQUACLEAN_MAX_CUPS = 625;

export const PHILIPS_5500_TEMP_F: Readonly<
  Record<Philips5500TempLevel, number>
> = {
  low: 190,
  medium: 196,
  high: 201,
};

export const PHILIPS_5500_HARDWARE_SAFETY_CUE =
  'Adjust hopper dial ONLY while grinding, 1 step at a time; allow 3-5 SAS shots to settle.';

export const PHILIPS_5500_DRINKS: readonly Philips5500DrinkSpec[] = [
  {
    id: 'espresso',
    name: 'Espresso',
    shortName: 'Espresso',
    category: 'black',
    isIced: false,
    usesMilk: false,
    usesHotWaterBypass: false,
    milkFirst: false,
    supportsTwoX: true,
    supportsExtraShot: true,
    coffeeMlBars: [30, 40, 55],
    milkMlBars: null,
    waterMlBars: null,
    defaultAromaStrength: 4,
    defaultCoffeeBar: 2,
    defaultMilkBar: 0,
    defaultWaterBar: 0,
    defaultIceG: 0,
    description: 'Concentrated 40 mL crema-crowned espresso shot.',
  },
  {
    id: 'coffee',
    name: 'Coffee (Caffe Crema)',
    shortName: 'Coffee',
    category: 'black',
    isIced: false,
    usesMilk: false,
    usesHotWaterBypass: false,
    milkFirst: false,
    supportsTwoX: true,
    supportsExtraShot: true,
    coffeeMlBars: [90, 120, 160],
    milkMlBars: null,
    waterMlBars: null,
    defaultAromaStrength: 3,
    defaultCoffeeBar: 2,
    defaultMilkBar: 0,
    defaultWaterBar: 0,
    defaultIceG: 0,
    description: 'European long crema cup pulled smoothly through a medium-fine puck.',
  },
  {
    id: 'americano',
    name: 'Americano',
    shortName: 'Americano',
    category: 'black',
    isIced: false,
    usesMilk: false,
    usesHotWaterBypass: true,
    milkFirst: false,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [30, 35, 45],
    milkMlBars: null,
    waterMlBars: [90, 120, 160],
    defaultAromaStrength: 4,
    defaultCoffeeBar: 2,
    defaultMilkBar: 0,
    defaultWaterBar: 2,
    defaultIceG: 0,
    description: 'Clean short espresso core topped with pure hot bypass water for zero bitter over-pull.',
  },
  {
    id: 'cappuccino',
    name: 'Cappuccino',
    shortName: 'Cappuccino',
    category: 'milk',
    isIced: false,
    usesMilk: true,
    usesHotWaterBypass: false,
    milkFirst: true,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [35, 45, 60],
    milkMlBars: [90, 130, 175],
    waterMlBars: null,
    defaultAromaStrength: 4,
    defaultCoffeeBar: 2,
    defaultMilkBar: 2,
    defaultWaterBar: 0,
    defaultIceG: 0,
    description: 'Plush LatteGo cyclonic milk foam layered with rich espresso.',
  },
  {
    id: 'latte_macchiato',
    name: 'Latte Macchiato',
    shortName: 'Latte Macchiato',
    category: 'milk',
    isIced: false,
    usesMilk: true,
    usesHotWaterBypass: false,
    milkFirst: true,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [35, 45, 60],
    milkMlBars: [150, 200, 250],
    waterMlBars: null,
    defaultAromaStrength: 4,
    defaultCoffeeBar: 2,
    defaultMilkBar: 2,
    defaultWaterBar: 0,
    defaultIceG: 0,
    description: 'Tall three-layer glass of silky steamed milk marked gently by espresso.',
  },
  {
    id: 'flat_white',
    name: 'Flat White',
    shortName: 'Flat White',
    category: 'milk',
    isIced: false,
    usesMilk: true,
    usesHotWaterBypass: false,
    milkFirst: true,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [40, 55, 70],
    milkMlBars: [80, 110, 145],
    waterMlBars: null,
    defaultAromaStrength: 5,
    defaultCoffeeBar: 2,
    defaultMilkBar: 2,
    defaultWaterBar: 0,
    defaultIceG: 0,
    description: 'Espresso-forward microfoam cup (dispenses warm milk first, then punchy coffee).',
  },
  {
    id: 'cafe_au_lait',
    name: 'Cafe au Lait',
    shortName: 'Cafe au Lait',
    category: 'milk',
    isIced: false,
    usesMilk: true,
    usesHotWaterBypass: false,
    milkFirst: false,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [75, 100, 130],
    milkMlBars: [75, 100, 130],
    waterMlBars: null,
    defaultAromaStrength: 3,
    defaultCoffeeBar: 2,
    defaultMilkBar: 2,
    defaultWaterBar: 0,
    defaultIceG: 0,
    description: 'Balanced 1:1 morning mug of brewed coffee and warm LatteGo milk.',
  },
  {
    id: 'caffe_latte',
    name: 'Caffe Latte',
    shortName: 'Caffe Latte',
    category: 'milk',
    isIced: false,
    usesMilk: true,
    usesHotWaterBypass: false,
    milkFirst: false,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [40, 55, 70],
    milkMlBars: [130, 175, 220],
    waterMlBars: null,
    defaultAromaStrength: 4,
    defaultCoffeeBar: 2,
    defaultMilkBar: 2,
    defaultWaterBar: 0,
    defaultIceG: 0,
    description: 'Espresso base finished with creamy steamed LatteGo milk.',
  },
  {
    id: 'cortado',
    name: 'Cortado',
    shortName: 'Cortado',
    category: 'milk',
    isIced: false,
    usesMilk: true,
    usesHotWaterBypass: false,
    milkFirst: false,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [30, 40, 50],
    milkMlBars: [35, 45, 60],
    waterMlBars: null,
    defaultAromaStrength: 5,
    defaultCoffeeBar: 2,
    defaultMilkBar: 2,
    defaultWaterBar: 0,
    defaultIceG: 0,
    description: 'Compact ~1:1 Gibraltar ratio cutting bright espresso with warm textured milk.',
  },
  {
    id: 'espresso_lungo',
    name: 'Espresso Lungo',
    shortName: 'Lungo',
    category: 'black',
    isIced: false,
    usesMilk: false,
    usesHotWaterBypass: false,
    milkFirst: false,
    supportsTwoX: true,
    supportsExtraShot: true,
    coffeeMlBars: [65, 85, 115],
    milkMlBars: null,
    waterMlBars: null,
    defaultAromaStrength: 4,
    defaultCoffeeBar: 2,
    defaultMilkBar: 0,
    defaultWaterBar: 0,
    defaultIceG: 0,
    description: 'Stretched 85 mL espresso pull calling for a step coarser hopper dial.',
  },
  {
    id: 'ristretto',
    name: 'Ristretto',
    shortName: 'Ristretto',
    category: 'black',
    isIced: false,
    usesMilk: false,
    usesHotWaterBypass: false,
    milkFirst: false,
    supportsTwoX: true,
    supportsExtraShot: false,
    coffeeMlBars: [20, 28, 35],
    milkMlBars: null,
    waterMlBars: null,
    defaultAromaStrength: 5,
    defaultCoffeeBar: 2,
    defaultMilkBar: 0,
    defaultWaterBar: 0,
    defaultIceG: 0,
    description: 'Syrupy, sweet 28 mL short pull capturing peak early aromatics.',
  },
  {
    id: 'italiano',
    name: 'Italiano',
    shortName: 'Italiano',
    category: 'black',
    isIced: false,
    usesMilk: false,
    usesHotWaterBypass: true,
    milkFirst: false,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [25, 32, 40],
    milkMlBars: null,
    waterMlBars: [55, 75, 95],
    defaultAromaStrength: 5,
    defaultCoffeeBar: 2,
    defaultMilkBar: 0,
    defaultWaterBar: 2,
    defaultIceG: 0,
    description: 'Punchy short Ristretto-style shot topped with a compact splash of hot bypass water.',
  },
  {
    id: 'iced_coffee',
    name: 'Iced Coffee',
    shortName: 'Iced Coffee',
    category: 'iced',
    isIced: true,
    usesMilk: false,
    usesHotWaterBypass: false,
    milkFirst: false,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [70, 95, 125],
    milkMlBars: null,
    waterMlBars: null,
    defaultAromaStrength: 4,
    defaultCoffeeBar: 2,
    defaultMilkBar: 0,
    defaultWaterBar: 0,
    defaultIceG: 140,
    description: 'Low-temp Philips iced-extraction cycle brewed straight over 140g ice.',
  },
  {
    id: 'iced_americano',
    name: 'Iced Americano',
    shortName: 'Iced Americano',
    category: 'iced',
    isIced: true,
    usesMilk: false,
    usesHotWaterBypass: true,
    milkFirst: false,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [30, 40, 50],
    milkMlBars: null,
    waterMlBars: [60, 85, 110],
    defaultAromaStrength: 5,
    defaultCoffeeBar: 2,
    defaultMilkBar: 0,
    defaultWaterBar: 2,
    defaultIceG: 150,
    description: 'Concentrated espresso + tempered bypass water flash-chilled over 150g ice.',
  },
  {
    id: 'iced_latte',
    name: 'Iced Latte',
    shortName: 'Iced Latte',
    category: 'iced',
    isIced: true,
    usesMilk: true,
    usesHotWaterBypass: false,
    milkFirst: true,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [35, 45, 55],
    milkMlBars: [110, 145, 180],
    waterMlBars: null,
    defaultAromaStrength: 4,
    defaultCoffeeBar: 2,
    defaultMilkBar: 2,
    defaultWaterBar: 0,
    defaultIceG: 140,
    description: 'Chilled ice glass topped with velvety milk foam and warm-extracted espresso.',
  },
  {
    id: 'iced_cappuccino',
    name: 'Iced Cappuccino',
    shortName: 'Iced Cappuccino',
    category: 'iced',
    isIced: true,
    usesMilk: true,
    usesHotWaterBypass: false,
    milkFirst: false,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [35, 45, 55],
    milkMlBars: [80, 110, 140],
    waterMlBars: null,
    defaultAromaStrength: 4,
    defaultCoffeeBar: 2,
    defaultMilkBar: 2,
    defaultWaterBar: 0,
    defaultIceG: 135,
    description: 'Crisp iced espresso crowned with airy LatteGo milk foam.',
  },
  {
    id: 'iced_cafe_au_lait',
    name: 'Iced Cafe au Lait',
    shortName: 'Iced Au Lait',
    category: 'iced',
    isIced: true,
    usesMilk: true,
    usesHotWaterBypass: false,
    milkFirst: false,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [60, 80, 100],
    milkMlBars: [70, 95, 120],
    waterMlBars: null,
    defaultAromaStrength: 4,
    defaultCoffeeBar: 2,
    defaultMilkBar: 2,
    defaultWaterBar: 0,
    defaultIceG: 140,
    description: 'Smooth low-temp coffee and creamy milk chilled over ice cubes.',
  },
  {
    id: 'iced_caffe_latte',
    name: 'Iced Caffe Latte',
    shortName: 'Iced Caffe Latte',
    category: 'iced',
    isIced: true,
    usesMilk: true,
    usesHotWaterBypass: false,
    milkFirst: false,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [35, 45, 60],
    milkMlBars: [120, 155, 190],
    waterMlBars: null,
    defaultAromaStrength: 4,
    defaultCoffeeBar: 2,
    defaultMilkBar: 2,
    defaultWaterBar: 0,
    defaultIceG: 145,
    description: 'Espresso pulled over ice first, then finished with LatteGo milk.',
  },
  {
    id: 'iced_flat_white',
    name: 'Iced Flat White',
    shortName: 'Iced Flat White',
    category: 'iced',
    isIced: true,
    usesMilk: true,
    usesHotWaterBypass: false,
    milkFirst: true,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [40, 50, 65],
    milkMlBars: [75, 100, 125],
    waterMlBars: null,
    defaultAromaStrength: 5,
    defaultCoffeeBar: 2,
    defaultMilkBar: 2,
    defaultWaterBar: 0,
    defaultIceG: 130,
    description: 'Double-intense iced flat white with high coffee-to-milk punch.',
  },
  {
    id: 'travel_mug',
    name: 'Travel Mug',
    shortName: 'Travel Mug',
    category: 'travel',
    isIced: false,
    usesMilk: false,
    usesHotWaterBypass: true,
    milkFirst: false,
    supportsTwoX: false,
    supportsExtraShot: true,
    coffeeMlBars: [110, 150, 190],
    milkMlBars: null,
    waterMlBars: [90, 150, 220],
    defaultAromaStrength: 4,
    defaultCoffeeBar: 2,
    defaultMilkBar: 0,
    defaultWaterBar: 2,
    defaultIceG: 0,
    description: 'Sequential dual-cycle commuter tumbler fill (240 / 360 / 470 mL).',
  },
] as const;

export const PHILIPS_5500_DRINK_BY_ID: Readonly<
  Record<Philips5500DrinkId, Philips5500DrinkSpec>
> = Object.fromEntries(
  PHILIPS_5500_DRINKS.map((d) => [d.id, d]),
) as Record<Philips5500DrinkId, Philips5500DrinkSpec>;

export function getPhilips5500DrinkSpec(
  drinkId: Philips5500DrinkId | string | undefined,
): Philips5500DrinkSpec {
  if (
    drinkId &&
    Object.prototype.hasOwnProperty.call(PHILIPS_5500_DRINK_BY_ID, drinkId)
  ) {
    return PHILIPS_5500_DRINK_BY_ID[drinkId as Philips5500DrinkId];
  }
  return PHILIPS_5500_DRINK_BY_ID.americano;
}

export const DEFAULT_PHILIPS_5500_STATE: Philips5500MachineState = {
  drink: 'americano',
  milkType: 'whole',
  hopperStep: 5,
  aromaStrength: 4,
  coffeeBar: 2,
  milkBar: 0,
  waterBar: 2,
  temp: 'medium',
  extraShot: false,
  twoX: false,
  scoopMode: false,
  iceG: 0,
  travelSizeMl: 360,
  sasShotsRemaining: 0,
  aquaCleanCupsUsed: 120,
};

// ---------------------------------------------------------------------------
// 2. Lossless Machine State Normalization & Technique-Detail Formatting
// ---------------------------------------------------------------------------

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function normalizePhilips5500DrinkId(
  raw: string | undefined | null,
): Philips5500DrinkId {
  const s = (raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!s) return 'americano';
  if (
    (ALL_PHILIPS_5500_DRINK_IDS as readonly string[]).includes(s)
  ) {
    return s as Philips5500DrinkId;
  }
  if (s.includes('iced_flat')) return 'iced_flat_white';
  if (s.includes('iced_americano')) return 'iced_americano';
  if (s.includes('iced_cappuccino')) return 'iced_cappuccino';
  if (s.includes('iced_cafe_au_lait') || s.includes('iced_au_lait')) {
    return 'iced_cafe_au_lait';
  }
  if (s.includes('iced_caffe_latte')) return 'iced_caffe_latte';
  if (s.includes('iced_latte')) return 'iced_latte';
  if (s.includes('iced_coffee') || s.includes('iced_crema')) return 'iced_coffee';
  if (s.includes('travel')) return 'travel_mug';
  if (s.includes('americano')) return 'americano';
  if (s.includes('flat_white') || s.includes('flatwhite')) return 'flat_white';
  if (s.includes('latte_macchiato') || s.includes('macchiato')) {
    return 'latte_macchiato';
  }
  if (s.includes('cafe_au_lait') || s.includes('au_lait')) return 'cafe_au_lait';
  if (s.includes('caffe_latte') || s === 'latte') return 'caffe_latte';
  if (s.includes('cappuccino')) return 'cappuccino';
  if (s.includes('cortado')) return 'cortado';
  if (s.includes('ristretto')) return 'ristretto';
  if (s.includes('lungo')) return 'espresso_lungo';
  if (s.includes('italiano')) return 'italiano';
  if (s.includes('crema') || s === 'coffee' || s.includes('black_coffee')) {
    return 'coffee';
  }
  if (s.includes('espresso')) return 'espresso';
  return 'americano';
}

function normalizePhilipsTempLevel(raw: unknown): Philips5500TempLevel {
  if (raw === 1 || raw === '1') return 'low';
  if (raw === 3 || raw === '3') return 'high';
  if (raw === 2 || raw === '2') return 'medium';
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'low' || s === 'min' || s === 'cool') return 'low';
  if (s === 'high' || s === 'max' || s === 'hot') return 'high';
  return 'medium';
}

function normalizePhilipsMilkType(raw: unknown): Philips5500MilkType {
  const s = String(raw ?? '').trim().toLowerCase();
  if (
    s === 'whole' ||
    s === 'oat' ||
    s === 'almond' ||
    s === 'skim' ||
    s === 'soy' ||
    s === 'none'
  ) {
    return s;
  }
  if (s.includes('oat')) return 'oat';
  if (s.includes('almond')) return 'almond';
  if (s.includes('skim') || s.includes('nonfat')) return 'skim';
  if (s.includes('soy')) return 'soy';
  if (s.includes('black') || s.includes('no milk')) return 'none';
  return 'whole';
}

/**
 * Normalize partial or legacy v5/v6 `brew.machine` / `beantelligence-philips5500-v1`
 * JSON objects (supporting legacy `ceramicStep`, `strength`, `temperature: 1|2|3`, etc.)
 * into a schema-complete `Philips5500MachineState`.
 */
export function normalizePhilips5500MachineState(
  raw?: Partial<Philips5500MachineState> | Record<string, unknown> | null,
): Philips5500MachineState {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PHILIPS_5500_STATE };
  }
  const obj = raw as Record<string, unknown>;
  const drink = normalizePhilips5500DrinkId(
    typeof obj['drink'] === 'string' ? obj['drink'] : undefined,
  );
  const spec = getPhilips5500DrinkSpec(drink);

  const rawHopper =
    typeof obj['hopperStep'] === 'number'
      ? obj['hopperStep']
      : typeof obj['ceramicStep'] === 'number'
        ? obj['ceramicStep']
        : Number(obj['hopperStep'] ?? obj['ceramicStep']);
  const hopperStep = Number.isFinite(rawHopper)
    ? Math.round(clamp(rawHopper, 1, 12))
    : DEFAULT_PHILIPS_5500_STATE.hopperStep;

  const rawStrength = Number(obj['aromaStrength'] ?? obj['strength']);
  const aromaStrength = (
    Number.isFinite(rawStrength)
      ? Math.round(clamp(rawStrength, 1, 5))
      : spec.defaultAromaStrength
  ) as 1 | 2 | 3 | 4 | 5;

  const rawCoffeeBar = Number(obj['coffeeBar']);
  const coffeeBar = (
    Number.isFinite(rawCoffeeBar)
      ? Math.round(clamp(rawCoffeeBar, 1, 3))
      : spec.defaultCoffeeBar
  ) as 1 | 2 | 3;

  const rawMilkBar = Number(obj['milkBar']);
  const milkBar = (
    spec.usesMilk
      ? Number.isFinite(rawMilkBar) && rawMilkBar >= 1
        ? Math.round(clamp(rawMilkBar, 1, 3))
        : spec.defaultMilkBar
      : 0
  ) as 0 | 1 | 2 | 3;

  const rawWaterBar = Number(obj['waterBar']);
  const waterBar = (
    spec.usesHotWaterBypass
      ? Number.isFinite(rawWaterBar) && rawWaterBar >= 1
        ? Math.round(clamp(rawWaterBar, 1, 3))
        : spec.defaultWaterBar
      : 0
  ) as 0 | 1 | 2 | 3;

  const scoopMode = Boolean(obj['scoopMode']);
  const extraShot =
    !scoopMode && spec.supportsExtraShot && Boolean(obj['extraShot']);
  const twoX = !scoopMode && spec.supportsTwoX && Boolean(obj['twoX']);

  const rawTravel = Number(obj['travelSizeMl']);
  const travelSizeMl: 240 | 360 | 470 =
    rawTravel === 240 || rawTravel === 470 ? rawTravel : 360;

  const rawIce = Number(obj['iceG']);
  const iceG = spec.isIced
    ? Number.isFinite(rawIce) && rawIce > 0
      ? Math.round(clamp(rawIce, 60, 260))
      : spec.defaultIceG
    : 0;

  const rawSas = Number(obj['sasShotsRemaining']);
  const sasShotsRemaining = Number.isFinite(rawSas)
    ? Math.round(clamp(rawSas, 0, 5))
    : 0;

  const rawAqua = Number(obj['aquaCleanCupsUsed']);
  const aquaCleanCupsUsed = Number.isFinite(rawAqua)
    ? Math.max(0, Math.round(rawAqua))
    : DEFAULT_PHILIPS_5500_STATE.aquaCleanCupsUsed;
  const rawMilkNote =
    typeof obj['milkPairingNote'] === 'string' && obj['milkPairingNote'].trim()
      ? obj['milkPairingNote'].trim()
      : undefined;

  return {
    drink,
    milkType: spec.usesMilk
      ? normalizePhilipsMilkType(obj['milkType']) === 'none'
        ? 'whole'
        : normalizePhilipsMilkType(obj['milkType'])
      : 'none',
    hopperStep,
    aromaStrength,
    coffeeBar,
    milkBar,
    waterBar,
    temp: normalizePhilipsTempLevel(obj['temp'] ?? obj['temperature']),
    extraShot,
    twoX,
    scoopMode,
    iceG,
    travelSizeMl,
    sasShotsRemaining,
    aquaCleanCupsUsed,
    ...(rawMilkNote ? { milkPairingNote: rawMilkNote } : {}),
  };
}

/**
 * Update `hopperStep` (`1..12`) safely and reset `sasShotsRemaining = 3` whenever the
 * internal ceramic hopper dial moves to a new step so the user knows SAS is self-calibrating.
 */
export function setPhilips5500HopperStep(
  state: Partial<Philips5500MachineState>,
  nextHopperStep: number,
): Philips5500MachineState {
  const norm = normalizePhilips5500MachineState(state);
  const clampedStep = Number.isFinite(nextHopperStep)
    ? Math.round(clamp(nextHopperStep, 1, 12))
    : norm.hopperStep;
  return {
    ...norm,
    hopperStep: clampedStep,
    sasShotsRemaining:
      clampedStep !== norm.hopperStep ? 3 : norm.sasShotsRemaining,
  };
}

/**
 * Advance Philips 5500 LatteGo machine telemetry after a completed brew cycle:
 *   - Resets `sasShotsRemaining = 3` if `previousHopperStep` was provided and changed,
 *     otherwise decrements `sasShotsRemaining: Math.max(0, state.sasShotsRemaining - 1)`.
 *   - Increments `aquaCleanCupsUsed` by `2` when `twoX` is active (on twin-cup drinks) or `1` otherwise.
 */
export function applyPhilips5500BrewCompletion(
  state: Philips5500MachineState,
  previousHopperStep?: number,
): Philips5500MachineState {
  const norm = normalizePhilips5500MachineState(state);
  const hopperChanged =
    previousHopperStep !== undefined &&
    Number.isFinite(previousHopperStep) &&
    Math.round(previousHopperStep) !== norm.hopperStep;
  const cupIncrement = norm.twoX ? 2 : 1;
  return {
    ...norm,
    sasShotsRemaining: hopperChanged
      ? 3
      : Math.max(0, norm.sasShotsRemaining - 1),
    aquaCleanCupsUsed: norm.aquaCleanCupsUsed + cupIncrement,
  };
}

const HIGH_ACID_FRUIT_OR_ORIGIN_RE =
  /\b(?:kenya|kenyan|ethiopia|ethiopian|yirgacheffe|guji|gedeb|sidama|nyeri|kirinyaga|sl28|sl34|citrus|lemon|lime|grapefruit|bergamot|blood\s*orange|tangerine|yuzu|hibiscus|cranberry|currant|blackcurrant|redcurrant|raspberry|blackberry|strawberry|blueberry|berry|pineapple|passion\s*fruit|rhubarb|green\s*apple|tart|bright)\b/i;

/**
 * Evaluate casein / plant-protein isoelectric curdling ("feathering") & acid-milk harmony
 * when pairing a Philips 5500 LatteGo milk beverage with a high-acid specialty coffee bag.
 */
export function computePhilips5500MilkPairingNote(
  state: Philips5500MachineState,
  bag?: Partial<CoffeeBag> | null,
): string | undefined {
  const spec = getPhilips5500DrinkSpec(state.drink);
  if (!spec.usesMilk || !bag) return undefined;

  const roast = bag.roastLevel ?? 'unknown';
  const notesHaystack = [
    bag.origin ?? '',
    bag.region ?? '',
    bag.varietal ?? '',
    bag.name ?? '',
    ...(bag.bagNotes ?? []),
    bag.bagNotesRaw ?? '',
  ].join(' ');
  const hasBrightFruitOrAcidOrigin =
    HIGH_ACID_FRUIT_OR_ORIGIN_RE.test(notesHaystack);
  const isLightRoast = roast === 'light' || roast === 'medium_light';

  if (!isLightRoast && !hasBrightFruitOrAcidOrigin) {
    return undefined;
  }

  const fragileMilk =
    state.milkType === 'skim' ||
    state.milkType === 'almond' ||
    state.milkType === 'soy';
  if (fragileMilk || state.temp === 'high') {
    const milkWord =
      state.milkType === 'almond'
        ? 'almond'
        : state.milkType === 'skim'
          ? 'skim'
          : state.milkType === 'soy'
            ? 'soy'
            : 'hot';
    return `Bright light-roast acids can clash or feather in hot ${milkWord} milk; try Oat or Whole milk at Medium temp, or switch to Cortado / Flat White (Coffee Bar 2 + Milk Bar 2) so the fruit sweetness shines through!`;
  }

  if (
    state.drink === 'latte_macchiato' ||
    state.drink === 'caffe_latte' ||
    state.drink === 'cafe_au_lait' ||
    state.milkBar === 3
  ) {
    return `Bright origin-fruit pairing tip: large milk volumes can mute delicate berry and citrus aromatics; try Cortado or Flat White (Coffee Bar 2 + Milk Bar 2) or toggle +ExtraShot so the fruit sweetness shines through!`;
  }

  return `Sweet milk-chemistry match: ${state.milkType === 'oat' ? 'Oat' : 'Whole'} milk at Medium temp buffers bright light-roast organic acids smoothly without feathering.`;
}

export function resolvePhilips5500Volumes(state: Philips5500MachineState): {
  spec: Philips5500DrinkSpec;
  puckDoseG: number;
  extraShotDoseG: number;
  totalDoseG: number;
  espressoCoreMl: number;
  extraShotMl: number;
  bypassWaterMl: number;
  milkMl: number;
  iceG: number;
  machineHotLiquidMl: number;
  totalCupOutputG: number;
} {
  const norm = normalizePhilips5500MachineState(state);
  const spec = getPhilips5500DrinkSpec(norm.drink);
  const cycleMult =
    norm.drink === 'travel_mug'
      ? norm.travelSizeMl === 470
        ? 2
        : norm.travelSizeMl === 360
          ? 1.5
          : 1
      : norm.twoX && spec.supportsTwoX
        ? 2
        : 1;

  const singlePuckG = norm.scoopMode
    ? PHILIPS_5500_SCOOP_DOSE_G
    : PHILIPS_5500_AROMA_DOSE_G[norm.aromaStrength];
  const puckDoseG = round1(
    norm.drink === 'travel_mug' && cycleMult > 1
      ? singlePuckG * (norm.travelSizeMl === 470 ? 2 : 1)
      : singlePuckG * cycleMult,
  );
  const extraShotDoseG =
    norm.extraShot && !norm.scoopMode
      ? PHILIPS_5500_EXTRASHOT_DOSE_G
      : norm.drink === 'travel_mug' && norm.travelSizeMl === 360 && !norm.scoopMode
        ? PHILIPS_5500_EXTRASHOT_DOSE_G
        : 0;
  const totalDoseG = round1(puckDoseG + extraShotDoseG);

  const baseCoffeeMl = spec.coffeeMlBars[norm.coffeeBar - 1];
  const espressoCoreMl =
    norm.drink === 'travel_mug'
      ? Math.round(norm.travelSizeMl * 0.45)
      : Math.round(baseCoffeeMl * (norm.twoX && spec.supportsTwoX ? 2 : 1));
  const extraShotMl =
    extraShotDoseG > 0 ? PHILIPS_5500_EXTRASHOT_ML : 0;

  const bypassWaterMl =
    norm.drink === 'travel_mug'
      ? Math.max(0, norm.travelSizeMl - espressoCoreMl - extraShotMl)
      : spec.usesHotWaterBypass && spec.waterMlBars && norm.waterBar >= 1
        ? spec.waterMlBars[norm.waterBar - 1]
        : 0;

  const milkMl =
    spec.usesMilk && spec.milkMlBars && norm.milkBar >= 1
      ? spec.milkMlBars[norm.milkBar - 1]
      : 0;

  const iceG = spec.isIced ? Math.max(60, norm.iceG || spec.defaultIceG) : 0;
  const machineHotLiquidMl = espressoCoreMl + extraShotMl + bypassWaterMl;
  const totalCupOutputG = machineHotLiquidMl + milkMl + iceG;

  return {
    spec,
    puckDoseG,
    extraShotDoseG,
    totalDoseG,
    espressoCoreMl,
    extraShotMl,
    bypassWaterMl,
    milkMl,
    iceG,
    machineHotLiquidMl,
    totalCupOutputG,
  };
}

/**
 * Format a legacy-v5-compatible `brew_technique_detail` summary string so new Philips 5500
 * brews round-trip cleanly through `BeanTelligence Taste History.csv` and `parseLegacyPhilipsTechniqueDetail`.
 */
export function formatPhilips5500TechniqueDetail(
  state: Philips5500MachineState,
): string {
  const norm = normalizePhilips5500MachineState(state);
  const vols = resolvePhilips5500Volumes(norm);
  const tempNum = norm.temp === 'low' ? 1 : norm.temp === 'high' ? 3 : 2;
  const parts: string[] = [
    vols.spec.name,
    norm.scoopMode ? 'pre-ground scoop' : `strength ${norm.aromaStrength}`,
    `temperature ${tempNum}`,
    `hopper step ${norm.hopperStep}`,
    `coffee ${vols.espressoCoreMl} mL`,
  ];
  if (norm.extraShot && !norm.scoopMode) {
    parts.push('ExtraShot');
  }
  if (norm.twoX && vols.spec.supportsTwoX) {
    parts.push('2x');
  }
  if (vols.bypassWaterMl > 0) {
    parts.push(`water ${vols.bypassWaterMl} mL`);
  }
  if (vols.milkMl > 0) {
    parts.push(`milk ${vols.milkMl} mL (${norm.milkType})`);
  }
  if (vols.iceG > 0) {
    parts.push(`ice ${vols.iceG}g`);
  }
  return parts.join(', ');
}

// ---------------------------------------------------------------------------
// 3. Active-Bean Adaptation & Full `BrewRecipe` Synthesis
// ---------------------------------------------------------------------------

export interface Philips5500DialInOffset {
  readonly grindDeltaUm?: number;
  readonly tempDeltaF?: number;
  readonly ratioDelta?: number;
}

/**
 * Dynamically tailor `Philips5500MachineState` (`hopperStep`, `aromaStrength`, `temp`,
 * `coffeeBar`, and `extraShot`) to the active coffee bag's `roastLevel`, `process`,
 * `decaf`, `elevationM`, and optional prior `Taste + Fix` dial-in deltas.
 */
export function recommendPhilips5500SettingsForBag(
  bag?: Partial<CoffeeBag> | null,
  baseState?: Partial<Philips5500MachineState> | null,
  dialInOffset?: Philips5500DialInOffset | null,
): Philips5500MachineState {
  const base = normalizePhilips5500MachineState(baseState);
  const spec = getPhilips5500DrinkSpec(base.drink);

  const roast = bag?.roastLevel ?? 'medium';
  const process = bag?.process ?? 'washed';
  const decaf = Boolean(bag?.decaf);
  const elevClass =
    bag?.elevationM !== undefined && bag.elevationM > 0
      ? classifyElevationMeters(bag.elevationM)
      : (bag?.elevationClass ?? 'mid');

  // 1. Hopper Step baseline by roast solubility, process porosity & seed density
  let step =
    roast === 'light'
      ? 3
      : roast === 'medium_light'
        ? 3
        : roast === 'medium'
          ? 4
          : roast === 'medium_dark'
            ? 5
            : roast === 'dark'
              ? 6
              : 4;

  // Long black pulls (Coffee / Lungo / Cafe au Lait) push more water through 1 puck -> coarsen +2 steps!
  if (
    base.drink === 'coffee' ||
    base.drink === 'espresso_lungo' ||
    base.drink === 'cafe_au_lait' ||
    base.drink === 'iced_coffee' ||
    base.drink === 'iced_cafe_au_lait'
  ) {
    step += 2;
  } else if (base.drink === 'ristretto') {
    step -= 1;
  }

  if (
    process === 'natural' ||
    process === 'anaerobic' ||
    process === 'co_ferment' ||
    process === 'thermal_shock' ||
    process === 'wet_hulled'
  ) {
    step += 1;
  }
  if (elevClass === 'very_high' && roast === 'light' && process === 'washed') {
    step -= 1;
  }
  if (decaf) {
    // Pressurized super-auto brew chamber loses puck resistance on porous decaf unless slightly tighter or stronger
    step = Math.max(2, step);
  }

  // 2. Aroma Strength (1..5 beans) & Thermoblock Temp (low / medium / high)
  let aroma: number =
    roast === 'light' || roast === 'medium_light'
      ? 5
      : roast === 'dark'
        ? 3
        : decaf
          ? 5
          : Math.max(4, spec.defaultAromaStrength);

  let temp: Philips5500TempLevel = spec.isIced
    ? 'low'
    : roast === 'light' || roast === 'medium_light'
      ? 'high'
      : roast === 'dark' ||
          roast === 'medium_dark' ||
          process === 'anaerobic' ||
          process === 'co_ferment'
        ? 'low'
        : 'medium';

  let coffeeBar: number =
    roast === 'light' && !spec.usesHotWaterBypass && base.drink === 'espresso'
      ? 2
      : roast === 'dark' && base.drink === 'espresso'
        ? 1
        : base.coffeeBar;
  let waterBar: number = base.waterBar;
  let extraShot = base.extraShot;

  // 3. Closed-loop Taste + Fix dial-in deltas (~30 µm per ceramic hopper step)
  if (dialInOffset) {
    if (
      dialInOffset.grindDeltaUm !== undefined &&
      Number.isFinite(dialInOffset.grindDeltaUm) &&
      dialInOffset.grindDeltaUm !== 0
    ) {
      const stepDelta =
        dialInOffset.grindDeltaUm > 0
          ? Math.max(1, Math.round(dialInOffset.grindDeltaUm / 30))
          : Math.min(-1, Math.round(dialInOffset.grindDeltaUm / 30));
      step += stepDelta;
    }

    if (
      dialInOffset.tempDeltaF !== undefined &&
      Number.isFinite(dialInOffset.tempDeltaF) &&
      !spec.isIced
    ) {
      if (dialInOffset.tempDeltaF >= 2) {
        temp = temp === 'low' ? 'medium' : 'high';
      } else if (dialInOffset.tempDeltaF <= -2) {
        temp = temp === 'high' ? 'medium' : 'low';
      }
    }

    if (
      dialInOffset.ratioDelta !== undefined &&
      Number.isFinite(dialInOffset.ratioDelta)
    ) {
      if (dialInOffset.ratioDelta <= -0.15) {
        if (aroma < 5) {
          aroma += 1;
        } else if (spec.supportsExtraShot && !base.scoopMode) {
          extraShot = true;
        }
      } else if (dialInOffset.ratioDelta >= 0.2) {
        if (spec.usesHotWaterBypass && waterBar < 3) {
          waterBar += 1;
        } else if (coffeeBar < 3) {
          coffeeBar += 1;
        }
      }
    }
  }

  const clampedHopperStep = Math.round(clamp(step, 2, 11));
  const sasShotsRemaining =
    baseState &&
    typeof baseState.hopperStep === 'number' &&
    baseState.hopperStep !== clampedHopperStep
      ? 3
      : base.sasShotsRemaining;

  const candidate = normalizePhilips5500MachineState({
    ...base,
    hopperStep: clampedHopperStep,
    aromaStrength: clamp(aroma, 1, 5) as 1 | 2 | 3 | 4 | 5,
    coffeeBar: clamp(coffeeBar, 1, 3) as 1 | 2 | 3,
    waterBar: spec.usesHotWaterBypass
      ? (clamp(waterBar || spec.defaultWaterBar, 1, 3) as 1 | 2 | 3)
      : 0,
    temp,
    extraShot,
    sasShotsRemaining,
  });
  const milkPairingNote = computePhilips5500MilkPairingNote(candidate, bag);
  return milkPairingNote
    ? { ...candidate, milkPairingNote }
    : candidate;
}

export interface BuildPhilips5500RecipeOptions {
  readonly altitudeFt?: number;
  readonly altitudeM?: number;
  readonly tempUnit?: TempUnit;
  readonly brewDate?: string;
  readonly history?: readonly TastingRecord[];
}

export interface Philips5500BrewRecipe extends BrewRecipe {
  readonly techniqueDetail: string;
  readonly espressoCoreMl: number;
  readonly bypassWaterMl: number;
  readonly milkMl: number;
  readonly yieldOutG: number;
  readonly machineState: Philips5500MachineState;
  readonly milkPairingNote?: string;
}

/**
 * Build a complete, physically honest `BrewRecipe` from a `Philips5500MachineState`
 * with true SAS + ExtraShot dry puck mass, authentic step-by-step guided extraction
 * (`Pre-warm rinse -> Ceramic grind & SAS tamp -> Brew / ExtraShot -> LatteGo milk / Hot bypass`),
 * hardware safety warnings, and v5-compatible `techniqueDetail`.
 */
export function buildBrewRecipeFromPhilips5500(
  rawState: Partial<Philips5500MachineState>,
  bag?: Partial<CoffeeBag> | null,
  options: BuildPhilips5500RecipeOptions = {},
): Philips5500BrewRecipe {
  const state = normalizePhilips5500MachineState(rawState);
  const vols = resolvePhilips5500Volumes(state);
  const grinder = getGrinderProfile('philips-5500-ceramic');
  const grindUm = grinderSettingToMicrons(grinder.id, state.hopperStep);
  const grinderSettingLabel = formatGrinderSetting(grinder, state.hopperStep);

  const altitudeM =
    options.altitudeM !== undefined && Number.isFinite(options.altitudeM)
      ? options.altitudeM
      : (options.altitudeFt !== undefined && Number.isFinite(options.altitudeFt)
          ? options.altitudeFt
          : 0) * 0.3048;
  const altitudeBoilCapC = boilingPointAtAltitudeC(altitudeM);
  const altitudeBoilCapF = cToF(altitudeBoilCapC);
  const practicalCapF = Number((altitudeBoilCapF - 0.5).toFixed(1));

  const requestedTempF = vols.spec.isIced
    ? 178
    : PHILIPS_5500_TEMP_F[state.temp];
  const wasBoilCapped = altitudeM > 0 && practicalCapF < requestedTempF - 0.05;
  const tempF = wasBoilCapped ? practicalCapF : requestedTempF;
  const tempC = fToC(tempF);
  const predictedSlurryTempF = Number(Math.max(165, tempF - 1.5).toFixed(1));
  const predictedSlurryTempC = fToC(predictedSlurryTempF);

  const tempDisplay =
    options.tempUnit === 'C'
      ? `${Math.round(tempC)}°C`
      : `${Math.round(tempF)}°F`;
  const tempTierLabel = vols.spec.isIced
    ? 'Cold-Extraction Warm Pulse'
    : state.temp === 'high'
      ? 'High'
      : state.temp === 'low'
        ? 'Low'
        : 'Medium';

  // Step-by-step guided machine sequence conserving exact integer liquid grams
  const steps: PourStep[] = [];
  let cursorS = 0;
  let runningG = 0;
  const pushStep = (s: Omit<PourStep, 'index'>) => {
    steps.push({ index: steps.length, ...s });
  };

  if (vols.iceG > 0) {
    pushStep({
      kind: 'ice',
      label: 'Load Glass Ice & Wake Thermoblock',
      instruction: `Fill your serving glass two-thirds full with ${vols.iceG}g ice cubes after the Philips 5500 startup hot rinse finishes.`,
      startTimeS: cursorS,
      endTimeS: cursorS + 8,
      pourWaterG: 0,
      cumulativeWaterG: 0,
      isIceStep: true,
    });
    cursorS += 8;
  } else {
    pushStep({
      kind: 'prep',
      label: 'Pre-Warm Rinse & Cup Placement',
      instruction: `Let Philips 5500 run its automatic hot spout rinse into a catch cup, then center your mug beneath the adjustable dual spouts.`,
      startTimeS: cursorS,
      endTimeS: cursorS + 6,
      pourWaterG: 0,
      cumulativeWaterG: 0,
    });
    cursorS += 6;
  }

  // LatteGo milk-first drinks (Flat White, Latte Macchiato, Cappuccino, Iced Latte, Iced Flat White)
  if (vols.milkMl > 0 && vols.spec.milkFirst) {
    runningG += vols.milkMl;
    const milkDur = Math.max(12, Math.round(vols.milkMl / 11));
    pushStep({
      kind: 'pour',
      label: `LatteGo Cyclonic Milk (${vols.milkMl} mL)`,
      instruction: `High-speed 2-piece LatteGo chamber whips ${vols.milkMl} mL ${state.milkType} milk microfoam into your cup first.`,
      startTimeS: cursorS,
      endTimeS: cursorS + milkDur,
      pourWaterG: vols.milkMl,
      cumulativeWaterG: runningG,
      flowRateGps: round1(vols.milkMl / milkDur),
    });
    cursorS += milkDur;
  }

  // Ceramic grind & SAS low-pressure pre-wetting
  pushStep({
    kind: 'bloom',
    label: state.scoopMode
      ? `Pre-Ground Bypass Dosing (~${vols.puckDoseG}g)`
      : `Ceramic Grind (${grinderSettingLabel}) & SAS Tamp`,
    instruction: state.scoopMode
      ? `Add 1 level scoop (~${vols.puckDoseG}g) into the pre-ground chute; brew group tamps and pre-infuses for 3s.`
      : `12-step flat ceramic burrs grind ~${vols.puckDoseG}g (${state.aromaStrength}/5 beans) and SAS pre-wets the puck. ${PHILIPS_5500_HARDWARE_SAFETY_CUE}`,
    startTimeS: cursorS,
    endTimeS: cursorS + 9,
    pourWaterG: 0,
    cumulativeWaterG: runningG,
  });
  cursorS += 9;

  // Primary pressurized extraction
  runningG += vols.espressoCoreMl;
  const brewDur = Math.max(16, Math.round(12 + vols.espressoCoreMl * 0.22));
  pushStep({
    kind: 'press',
    label: `Brew Group Extraction (${vols.espressoCoreMl} mL @ ${tempTierLabel})`,
    instruction: `Thermoblock extracts ${vols.espressoCoreMl} mL through the compacted puck at ${tempDisplay} (${tempTierLabel}) to reach ${runningG}g.`,
    startTimeS: cursorS,
    endTimeS: cursorS + brewDur,
    pourWaterG: vols.espressoCoreMl,
    cumulativeWaterG: runningG,
    flowRateGps: round1(vols.espressoCoreMl / brewDur),
  });
  cursorS += brewDur;

  // Optional +8.8g Ristretto ExtraShot cycle
  if (vols.extraShotMl > 0) {
    runningG += vols.extraShotMl;
    pushStep({
      kind: 'press',
      label: `ExtraShot Ristretto Cycle (+${vols.extraShotDoseG}g -> ${vols.extraShotMl} mL)`,
      instruction: `Grinds a fresh ~${vols.extraShotDoseG}g booster puck and pulls ${vols.extraShotMl} mL sweet Ristretto to ${runningG}g with zero bitter over-extraction.`,
      startTimeS: cursorS,
      endTimeS: cursorS + 20,
      pourWaterG: vols.extraShotMl,
      cumulativeWaterG: runningG,
      flowRateGps: 1.5,
    });
    cursorS += 20;
  }

  // Optional LatteGo milk-after (Caffe Latte, Cortado, Cafe au Lait, Iced Cappuccino, Iced Caffe Latte)
  if (vols.milkMl > 0 && !vols.spec.milkFirst) {
    runningG += vols.milkMl;
    const milkDur = Math.max(10, Math.round(vols.milkMl / 11));
    pushStep({
      kind: 'pour',
      label: `LatteGo Cyclonic Milk (${vols.milkMl} mL)`,
      instruction: `LatteGo froths ${vols.milkMl} mL ${state.milkType} milk directly over the crema to reach ${runningG}g.`,
      startTimeS: cursorS,
      endTimeS: cursorS + milkDur,
      pourWaterG: vols.milkMl,
      cumulativeWaterG: runningG,
      flowRateGps: round1(vols.milkMl / milkDur),
    });
    cursorS += milkDur;
  }

  // Optional pure hot-water bypass (Americano, Italiano, Iced Americano, Travel Mug)
  if (vols.bypassWaterMl > 0) {
    runningG += vols.bypassWaterMl;
    const bypassDur = Math.max(8, Math.round(vols.bypassWaterMl / 14));
    pushStep({
      kind: 'pour',
      label: `Clean Hot-Water Bypass (${vols.bypassWaterMl} mL)`,
      instruction: `Dispenses ${vols.bypassWaterMl} mL clean hot water bypassing the spent puck to reach ${runningG}g without astringent tail compounds.`,
      startTimeS: cursorS,
      endTimeS: cursorS + bypassDur,
      pourWaterG: vols.bypassWaterMl,
      cumulativeWaterG: runningG,
      flowRateGps: round1(vols.bypassWaterMl / bypassDur),
    });
    cursorS += bypassDur;
  }

  // Ready & 15-second LatteGo rinse reminder
  const totalWithIceG = runningG + vols.iceG;
  pushStep({
    kind: 'finish',
    label: vols.milkMl > 0 ? 'Serve & 15s LatteGo Rinse' : 'Swirl Crema & Serve',
    instruction:
      vols.milkMl > 0
        ? `Enjoy your ${vols.spec.name} (~${totalWithIceG}g total) and rinse the 2-piece tubeless LatteGo chamber under running tap water in 15s.`
        : vols.iceG > 0
          ? `Stir gently over the ${vols.iceG}g ice cubes (~${totalWithIceG}g chilled drink) so aromatics lock in crisp.`
          : `Give the cup one gentle swirl to integrate the crema layer (~${totalWithIceG}g out) and enjoy.`,
    startTimeS: cursorS,
    endTimeS: cursorS + 6,
    pourWaterG: 0,
    cumulativeWaterG: vols.iceG > 0 ? totalWithIceG : runningG,
  });
  cursorS += 6;

  // Physics-modeled super-auto EY% & coffee-liquid TDS%
  const espressoPlusExtraMl = Math.max(20, vols.espressoCoreMl + vols.extraShotMl);
  const puckWaterRatio = espressoPlusExtraMl / Math.max(7, vols.totalDoseG);
  const stepFinenessShift = (6 - state.hopperStep) * 0.32;
  const tempEyShift =
    state.temp === 'high' ? 0.45 : state.temp === 'low' ? -0.45 : 0;
  const pullLengthShift = clamp((puckWaterRatio - 3.2) * 0.38, -1.1, 1.4);
  const roastShift =
    bag?.roastLevel === 'light'
      ? -0.35
      : bag?.roastLevel === 'dark'
        ? -0.45
        : 0.15;
  const predictedEyPct = Number(
    clamp(
      19.8 + stepFinenessShift + tempEyShift + pullLengthShift + roastShift,
      17.2,
      22.8,
    ).toFixed(2),
  );
  const coffeeOnlyLiquidG = Math.max(20, vols.machineHotLiquidMl + vols.iceG * 0.55);
  const predictedTdsPct = Number(
    clamp((predictedEyPct * vols.totalDoseG) / coffeeOnlyLiquidG, 1.15, 11.5).toFixed(
      2,
    ),
  );

  const co2 = computeCo2Freshness(
    bag?.roastDate,
    options.brewDate,
    bag?.isFrozen,
    bag?.freezeDaysOffset,
    bag?.roastLevel,
  );

  const milkPairingNote =
    computePhilips5500MilkPairingNote(state, bag) ?? state.milkPairingNote;
  const stateWithNote: Philips5500MachineState = milkPairingNote
    ? { ...state, milkPairingNote }
    : state;

  const warnings: string[] = [
    `Ceramic hopper safety: ${PHILIPS_5500_HARDWARE_SAFETY_CUE}`,
  ];
  if (milkPairingNote) {
    warnings.push(`Milk-bean chemistry: ${milkPairingNote}`);
  }
  if (state.sasShotsRemaining > 0) {
    warnings.push(
      `Saeco Adapting System (SAS) settling: ${state.sasShotsRemaining} shot${state.sasShotsRemaining === 1 ? '' : 's'} remaining before new hopper step reaches steady puck weight.`,
    );
  }
  if (state.aquaCleanCupsUsed >= PHILIPS_5500_AQUACLEAN_MAX_CUPS - 45) {
    warnings.push(
      `AquaClean filter nearing replacement (${state.aquaCleanCupsUsed}/${PHILIPS_5500_AQUACLEAN_MAX_CUPS} cups used); swap filter soon to protect thermoblock scale-free flow.`,
    );
  }
  if (bag?.roastLevel === 'dark') {
    warnings.push(
      'Dark-roast hopper tip: avoid heavy surface-oiled French/Italian beans that can coat the ceramic chute; rinse the removable brew group weekly in lukewarm water.',
    );
  }
  if (wasBoilCapped) {
    warnings.push(
      `Altitude boiling cap (${altitudeBoilCapF}°F / ${altitudeBoilCapC}°C): thermoblock capped cleanly below local boil.`,
    );
  }

  const reasons: RecipeReason[] = [
    {
      factor: `Philips 5500 ${vols.spec.name} (${state.aromaStrength}/5 Beans${state.extraShot ? ' + ExtraShot' : ''})`,
      summary: `Doses ~${vols.totalDoseG}g dry coffee (${vols.puckDoseG}g primary puck${vols.extraShotDoseG > 0 ? ` + ${vols.extraShotDoseG}g Ristretto ExtraShot` : ''}) into ~${vols.totalCupOutputG}g cup output.`,
      detail:
        vols.bypassWaterMl > 0
          ? `Extracts ${espressoPlusExtraMl} mL concentrated espresso first, then adds ${vols.bypassWaterMl} mL pure hot bypass water so strength scales cleanly without bitter over-extraction.`
          : vols.milkMl > 0
            ? `Pairs ${espressoPlusExtraMl} mL espresso with ${vols.milkMl} mL high-velocity LatteGo cyclonic ${state.milkType} microfoam.`
            : `Pressurized brew group pulls ${espressoPlusExtraMl} mL through the SAS-compacted ceramic puck.`,
      deltaSummary: `${vols.totalDoseG}g -> ${vols.totalCupOutputG}g`,
      evidenceTier: 'physics_model',
    },
    {
      factor: `12-Step Flat Ceramic Hopper (${grinderSettingLabel})`,
      summary: `Targets ~${grindUm} µm at ${tempDisplay} (${tempTierLabel} thermoblock setting).`,
      detail: PHILIPS_5500_HARDWARE_SAFETY_CUE,
      deltaSummary: `${grinderSettingLabel} (~${grindUm} µm), ${tempTierLabel}`,
      evidenceTier: 'craft_convention',
    },
  ];

  const minTankMl = Math.max(
    300,
    Math.ceil((vols.machineHotLiquidMl + 80) / 10) * 10,
  );
  const hotDispensedG = runningG;
  const totalWaterAndMilkG = hotDispensedG + vols.iceG;
  const ratio = Number(
    (totalWaterAndMilkG / Math.max(1, vols.totalDoseG)).toFixed(2),
  );
  const techniqueDetail = formatPhilips5500TechniqueDetail(state);

  return {
    methodId: 'philips5500',
    techniqueId: vols.iceG > 0 ? 'iceafter' : 'standard',
    doseG: vols.totalDoseG,
    waterG: totalWaterAndMilkG,
    hotWaterG: hotDispensedG,
    iceG: vols.iceG,
    ratio,
    expectedYieldG: totalWaterAndMilkG,
    yieldOutG: totalWaterAndMilkG,
    espressoCoreMl: espressoPlusExtraMl,
    bypassWaterMl: vols.bypassWaterMl,
    milkMl: vols.milkMl,
    techniqueDetail,
    machineState: stateWithNote,
    ...(milkPairingNote ? { milkPairingNote } : {}),
    kettleFill: {
      applicable: false,
      heatingMode: 'electric_pid',
      pourWaterG: hotDispensedG,
      evapLossG: 0,
      pourBufferG: 0,
      filterRinseG: 0,
      recommendedFillG: minTankMl,
      withRinseFillG: minTankMl,
      summary: `Philips 5500 LatteGo heats water inline via its AquaClean reservoir (no kettle needed); keep at least ${minTankMl} mL in the tank.`,
    },
    tempF,
    tempC,
    predictedSlurryTempF,
    predictedSlurryTempC,
    altitudeBoilCapF,
    altitudeBoilCapC,
    wasBoilCapped,
    grindUm,
    grinderId: grinder.id,
    grinderName: grinder.name,
    grinderSetting: state.hopperStep,
    grinderSettingLabel,
    grindTextureAnalogy: describeGrindKitchenTexture(grindUm),
    bloomWaterG: 0,
    bloomTimeS: 0,
    totalTimeS: cursorS,
    prepTip: `Check AquaClean water tank (>= ${minTankMl} mL)${vols.milkMl > 0 ? `, fill LatteGo chamber past ${vols.milkMl} mL ${state.milkType} milk,` : ''} and remember: ${PHILIPS_5500_HARDWARE_SAFETY_CUE}`,
    steps,
    predictedTdsPct,
    predictedEyPct,
    predictedEyBeveragePct: predictedEyPct,
    predictedEyTotalWaterPct: predictedEyPct,
    eyBasis: 'beverage',
    eyBasisLabel: 'Cup Beverage',
    extractionZone:
      predictedEyPct < 18.0
        ? 'under'
        : predictedEyPct > 22.5
          ? 'over'
          : 'balanced',
    strengthZone:
      predictedTdsPct < 1.35
        ? 'light'
        : predictedTdsPct <= 2.2
          ? 'balanced'
          : predictedTdsPct <= 4.0
            ? 'strong'
            : 'concentrated',
    co2FreshnessDays: co2.days,
    co2FreshnessStage: co2.stage,
    effectiveFilterMedium: 'pressurized_basket',
    agitationLevel: 'moderate',
    flavorGoalSummary: `${vols.spec.name} super-automatic profile (${grinderSettingLabel}, ${state.aromaStrength}/5 beans, ${tempTierLabel} temp).`,
    reasons,
    adaptedFromHistory: {
      applied: false,
      source: 'none',
      basedOnCount: 0,
      tempDeltaF: 0,
      grindDeltaUm: 0,
      ratioDelta: 0,
      summary: 'Tailored to your active coffee bag & Philips 5500 LatteGo drink settings.',
      confidence01: 0.85,
    },
    warnings,
  };
}

// ---------------------------------------------------------------------------
// 4. `BT-158` Legacy `Philips 5500` History Parser (`parseLegacyPhilipsTechniqueDetail`)
// ---------------------------------------------------------------------------

function parseMlValueOrRange(
  text: string,
  keyword: 'coffee' | 'water' | 'milk',
): { range?: readonly [number, number]; midpointMl: number } | null {
  const rangeRe = new RegExp(
    `\\b${keyword}\\s*[:=]?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:to|-|–|~)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:ml|g)?\\b`,
    'i',
  );
  const rm = text.match(rangeRe);
  if (rm) {
    const lo = Number(rm[1]);
    const hi = Number(rm[2]);
    if (Number.isFinite(lo) && Number.isFinite(hi) && lo > 0 && hi >= lo) {
      return {
        range: [Math.round(lo), Math.round(hi)],
        midpointMl: Math.round((lo + hi) / 2),
      };
    }
  }

  const singleRe = new RegExp(
    `\\b${keyword}\\s*[:=]?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:ml|g)\\b`,
    'i',
  );
  const sm = text.match(singleRe);
  if (sm) {
    const v = Number(sm[1]);
    if (Number.isFinite(v) && v > 0) {
      return { midpointMl: Math.round(v) };
    }
  }
  return null;
}

/**
 * Parse legacy v5/v6 `Philips 5500` `brew_technique_detail` strings such as:
 * `"Americano, strength 5, temperature 3, coffee 30 to 40 mL, ExtraShot, water 100 to 140 mL"`
 * (`Tony's Coffee - Morning Tide`, `outG = 270`, `measuredTdsPct = 2.4`), recovering:
 *   - True dry coffee mass (`strength 5` = `11.5g` + `ExtraShot` = `+8.8g` -> `20.3g`, NEVER fake `1:16`!)
 *   - True espresso core (`35 mL` + `30 mL` ExtraShot) vs. Americano hot-water bypass (`120 mL`)
 *   - Thermoblock temperature (`temperature 3` -> `201°F` / `High`) & Hopper Step (`Hopper Step 6` default when unlogged)
 *   - Physically bounded super-auto Extraction Yield % (`~21.0%–23.2%` on `Morning Tide`, NEVER `36.0%`!).
 */
export function parseLegacyPhilipsTechniqueDetail(
  detail: string | undefined | null,
  outG?: number,
  measuredTdsPct?: number,
  loggedGrindSetting?: string,
): ParsedLegacyPhilipsDetail {
  const raw = (detail ?? '').trim();
  const leadToken = raw.split(/[,;|•]/)[0]?.trim() ?? '';
  const drinkId = normalizePhilips5500DrinkId(leadToken || raw);
  const spec = getPhilips5500DrinkSpec(drinkId);

  const strengthMatch = raw.match(
    /\b(?:aroma\s*)?strength\s*[:=]?\s*([1-5])\b|\b([1-5])\s*beans?\b/i,
  );
  const aromaStrength = (
    strengthMatch
      ? clamp(Number(strengthMatch[1] ?? strengthMatch[2]), 1, 5)
      : spec.defaultAromaStrength
  ) as 1 | 2 | 3 | 4 | 5;

  const extraShot = /\bextra\s*-?\s*shot\b|\+shot\b/i.test(raw);
  const twoX = /\b2\s*x\b|\btwin\s*cup\b|\bdouble\s*cup\b/i.test(raw);
  const scoopMode = /\b(?:pre-?ground|scoop)\b/i.test(raw);

  const tempMatch = raw.match(
    /\btemp(?:erature)?\s*[:=]?\s*(1|2|3|low|medium|med|high|max|min)\b/i,
  );
  let tempLevel: Philips5500TempLevel = spec.isIced ? 'low' : 'medium';
  if (tempMatch) {
    const tv = tempMatch[1]!.toLowerCase();
    if (tv === '3' || tv === 'high' || tv === 'max') tempLevel = 'high';
    else if (tv === '1' || tv === 'low' || tv === 'min') tempLevel = 'low';
    else tempLevel = 'medium';
  }
  const tempF = PHILIPS_5500_TEMP_F[tempLevel];
  const tempC = fToC(tempF);
  const tempTierText =
    tempLevel === 'high' ? 'High' : tempLevel === 'low' ? 'Low' : 'Medium';
  const tempLabel = `${tempF}°F (${tempTierText})`;

  const hopperCombined = `${loggedGrindSetting ?? ''} ${raw}`;
  const hopperMatch = hopperCombined.match(
    /\b(?:hopper|ceramic|grind|step|setting)\s*(?:step\s*)?[:=#]?\s*(\d{1,2})\b/i,
  );
  const parsedStep = hopperMatch ? Number(hopperMatch[1]) : Number.NaN;
  const hopperStepExplicit =
    Number.isFinite(parsedStep) && parsedStep >= 1 && parsedStep <= 12;
  const hopperStep = hopperStepExplicit ? Math.round(parsedStep) : 6;
  const grindLabel = `Hopper Step ${hopperStep}`;
  const grindUm = grinderSettingToMicrons('philips-5500-ceramic', hopperStep);

  const singlePuckG = scoopMode
    ? PHILIPS_5500_SCOOP_DOSE_G
    : PHILIPS_5500_AROMA_DOSE_G[aromaStrength];
  const puckDoseG = round1(singlePuckG * (twoX && spec.supportsTwoX ? 2 : 1));
  const extraShotDoseG =
    extraShot && !scoopMode ? PHILIPS_5500_EXTRASHOT_DOSE_G : 0;
  const doseG = round1(puckDoseG + extraShotDoseG);

  const parsedCoffee = parseMlValueOrRange(raw, 'coffee');
  const parsedWater = parseMlValueOrRange(raw, 'water');
  const parsedMilk = parseMlValueOrRange(raw, 'milk');

  const coffeeMl =
    parsedCoffee?.midpointMl ??
    spec.coffeeMlBars[spec.defaultCoffeeBar - 1] *
      (twoX && spec.supportsTwoX ? 2 : 1);
  const extraShotMl = extraShotDoseG > 0 ? PHILIPS_5500_EXTRASHOT_ML : 0;
  const waterBypassMl =
    parsedWater?.midpointMl ??
    (spec.usesHotWaterBypass && spec.waterMlBars
      ? spec.waterMlBars[spec.defaultWaterBar - 1]
      : 0);
  const milkMl =
    parsedMilk?.midpointMl ??
    (spec.usesMilk && spec.milkMlBars
      ? spec.milkMlBars[spec.defaultMilkBar - 1]
      : 0);

  const machineLiquidG = coffeeMl + extraShotMl + waterBypassMl;
  const hasValidOutG =
    outG !== undefined && Number.isFinite(outG) && outG > 0;
  const effectiveBeverageOutG = hasValidOutG
    ? round1(outG!)
    : machineLiquidG + milkMl;
  const ratio = Number(
    (effectiveBeverageOutG / Math.max(1, doseG)).toFixed(1),
  );

  // Physically honest super-auto EY% solver when refractometer TDS% was logged:
  // When `outG` (e.g. 270g mug total with extra post-dispense dilution/milk/ice) exceeds
  // the parsed single-cycle machine dispense (`35 + 30 + 120 = 185g`) AND `tds * outG / doseG`
  // would exceed the physical pressurized ceramic-puck solubility ceiling (~23.8%),
  // evaluate extraction mass against the machine-dispensed coffee+bypass stream (`185g * 2.4% / 20.3g = 21.9% EY`)
  // and clamp cleanly to [14.0%, 23.4%] so impossible 31.9% / 36.0% artifacts NEVER occur!
  let estimatedEyPct: number | undefined;
  if (
    measuredTdsPct !== undefined &&
    Number.isFinite(measuredTdsPct) &&
    measuredTdsPct > 0
  ) {
    const rawDirectEy = (measuredTdsPct * effectiveBeverageOutG) / doseG;
    const machineStreamEy = (measuredTdsPct * machineLiquidG) / doseG;
    const resolvedEy =
      hasValidOutG &&
      effectiveBeverageOutG > machineLiquidG * 1.12 &&
      rawDirectEy > 23.6
        ? machineStreamEy
        : rawDirectEy;
    estimatedEyPct = round1(clamp(resolvedEy, 14.0, 23.4));
  }

  const strengthPart = scoopMode
    ? 'Pre-Ground Scoop'
    : `${aromaStrength} ${aromaStrength === 1 ? 'Bean' : 'Beans'}${extraShot ? ' + Extra Shot' : ''}${twoX ? ' · 2x' : ''}`;
  const summaryLabel = `${spec.name} (${strengthPart} · ~${doseG}g → ${Math.round(effectiveBeverageOutG)}g)`;
  const tdsSuffix =
    measuredTdsPct !== undefined &&
    Number.isFinite(measuredTdsPct) &&
    measuredTdsPct > 0
      ? ` · ${measuredTdsPct.toFixed(2)}% TDS`
      : '';
  const compactTrySummary = `${grindLabel} · ${summaryLabel} · ${tempLabel}${tdsSuffix}`;

  const matched =
    raw.length > 0 &&
    (Boolean(strengthMatch) ||
      Boolean(tempMatch) ||
      Boolean(parsedCoffee) ||
      Boolean(parsedWater) ||
      Boolean(parsedMilk) ||
      extraShot ||
      leadToken.length > 0);

  return {
    matched,
    drinkId,
    drinkLabel: spec.name,
    aromaStrength,
    extraShot,
    twoX,
    scoopMode,
    tempLevel,
    tempF,
    tempC,
    tempLabel,
    hopperStep,
    hopperStepExplicit,
    grindLabel,
    grindUm,
    puckDoseG,
    extraShotDoseG,
    doseG,
    ...(parsedCoffee?.range ? { coffeeMlRange: parsedCoffee.range } : {}),
    coffeeMl,
    extraShotMl,
    ...(parsedWater?.range ? { waterBypassMlRange: parsedWater.range } : {}),
    waterBypassMl,
    ...(parsedMilk?.range ? { milkMlRange: parsedMilk.range } : {}),
    milkMl,
    machineLiquidG,
    effectiveBeverageOutG,
    ratio,
    ...(estimatedEyPct !== undefined ? { estimatedEyPct } : {}),
    summaryLabel,
    compactTrySummary,
  };
}
