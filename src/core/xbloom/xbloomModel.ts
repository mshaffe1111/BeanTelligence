/**
 * xBloom Studio & Original Pure-TypeScript Recipe, NFC Binary & BLE J15 Protocol Engine.
 *
 * Hardware & Protocol Grounding:
 *   - xBloom Studio (J15): 48mm conical electric grinder, 80 steps (180-1080 um, ~18.75 um/step),
 *     variable 60-120 RPM motor (10-RPM increments), kinematic spout 3.0-3.5 mL/s (0.1 steps),
 *     instant-heating nozzle 40-95°C + 'RT' (~22°C Samo bloom) & 'BP' (~100°C),
 *     mechanical dripper-cradle shaker agitation (locked OFF on 'other' third-party drippers).
 *   - xBloom Original: 30 grind steps (420-1050 um), fixed ~80-85 RPM, 3.5 mL/s flow.
 *   - NFC Tag Binary Format: Byte-compatible with `davidwmoss/XBRecipeWriterPlus`
 *     (7-byte XID, cupType, N<<3 pour count, 8-byte pour descriptors, offset-40 grind byte,
 *     ratio, and Dallas/Maxim 1-Wire CRC-8 `0x8C` reflected polynomial).
 *   - BLE J15 GATT Command Framing: Byte-compatible with `brAzzi64/xbloom-ble` HCI snoop captures
 *     (`0x58 0x01` header, little-endian command & length = N + 12, subtype `0x01`,
 *     and reflected CCITT CRC-16 polynomial `0x8408`, init `0x0000`).
 *
 * STRICT BOUNDARY: 100% pure TypeScript. Zero DOM, zero Web Bluetooth/NFC globals, zero UI imports.
 */

import type {
  AgitationLevel,
  BrewMethodId,
  BrewRecipe,
  CoffeeBag,
  DialInSymptomId,
  EvidenceTier,
  PourStep,
  RecipeReason,
  TempUnit,
  XBloomAgitationMode,
  XBloomCupType,
  XBloomGrinderRpm,
  XBloomModelId,
  XBloomPourPattern,
  XBloomPourStage,
  XBloomRecipeCard,
  XBloomSpecialTemp,
} from '../contracts';
import {
  grinderSettingToMicrons,
  micronsToGrinderSetting,
} from '../gear/grinders';
import {
  boilingPointAtAltitudeC,
  cToF,
  describeGrindKitchenTexture,
  synthesizeBrewRecipe,
} from '../physics/brewEngine';
import { bytesToUtf8 } from '../storage/schema';

// ---------------------------------------------------------------------------
// 1. Hardware Constants & GATT / NFC Tables
// ---------------------------------------------------------------------------

export const XBLOOM_GATT_UUIDS = {
  service: '0000e0ff-3c17-d293-8e48-14fe2e4da212',
  commandWriteFfe1: '0000ffe1-0000-1000-8000-00805f9b34fb',
  notifyFfe2: '0000ffe2-0000-1000-8000-00805f9b34fb',
  statusFfe3: '0000ffe3-0000-1000-8000-00805f9b34fb',
} as const;

export const XBLOOM_BLE_COMMANDS = {
  GRINDER_START: 3500,
  GRINDER_STOP: 3505,
  BREWER_START: 4506,
  BREWER_STOP: 4507,
  EXECUTE_RECIPE: 8002,
  SEND_RECIPE: 8004,
  WEIGHT_UNIT: 8005,
  TEMP_UNIT: 8010,
  BREWER_QUIT: 8013,
  EXIT_SCALE: 8014,
  BREWER_PAUSE: 8019,
  BACK_TO_HOME: 8022,
  MTU_HANDSHAKE: 8100,
  BYPASS_AND_DOSE: 8102,
  SET_CUP_RANGE: 8104,
  SCALE_TARE: 8500,
  MODE_SWITCH: 11511,
} as const;

export const XBLOOM_CUP_DOSE_LIMITS_G: Record<
  XBloomCupType,
  { minG: number; maxG: number; defaultG: number; nfcCode: number }
> = {
  xpod: { minG: 8, maxG: 16, defaultG: 15, nfcCode: 0x00 },
  omni_dripper_2: { minG: 8, maxG: 20, defaultG: 15, nfcCode: 0x02 },
  other: { minG: 8, maxG: 25, defaultG: 18, nfcCode: 0x01 },
};

export const XBLOOM_VALID_RPMS: readonly XBloomGrinderRpm[] = [
  60, 70, 80, 90, 100, 110, 120,
] as const;

const XBLOOM_NFC_GRIND_OFFSET = 40;
const XBLOOM_NFC_GRINDER_OFF = 41; // byte 0x29 => 40 + 41 = 81 sentinel

/** Dallas/Maxim 1-Wire CRC-8 lookup table (reflected polynomial 0x8C, init 0x00). */
const CRC8_MAXIM_TABLE: readonly number[] = [
  0x00, 0x5e, 0xbc, 0xe2, 0x61, 0x3f, 0xdd, 0x83, 0xc2, 0x9c, 0x7e, 0x20, 0xa3, 0xfd, 0x1f, 0x41,
  0x9d, 0xc3, 0x21, 0x7f, 0xfc, 0xa2, 0x40, 0x1e, 0x5f, 0x01, 0xe3, 0xbd, 0x3e, 0x60, 0x82, 0xdc,
  0x23, 0x7d, 0x9f, 0xc1, 0x42, 0x1c, 0xfe, 0xa0, 0xe1, 0xbf, 0x5d, 0x03, 0x80, 0xde, 0x3c, 0x62,
  0xbe, 0xe0, 0x02, 0x5c, 0xdf, 0x81, 0x63, 0x3d, 0x7c, 0x22, 0xc0, 0x9e, 0x1d, 0x43, 0xa1, 0xff,
  0x46, 0x18, 0xfa, 0xa4, 0x27, 0x79, 0x9b, 0xc5, 0x84, 0xda, 0x38, 0x66, 0xe5, 0xbb, 0x59, 0x07,
  0xdb, 0x85, 0x67, 0x39, 0xba, 0xe4, 0x06, 0x58, 0x19, 0x47, 0xa5, 0xfb, 0x78, 0x26, 0xc4, 0x9a,
  0x65, 0x3b, 0xd9, 0x87, 0x04, 0x5a, 0xb8, 0xe6, 0xa7, 0xf9, 0x1b, 0x45, 0xc6, 0x98, 0x7a, 0x24,
  0xf8, 0xa6, 0x44, 0x1a, 0x99, 0xc7, 0x25, 0x7b, 0x3a, 0x64, 0x86, 0xd8, 0x5b, 0x05, 0xe7, 0xb9,
  0x8c, 0xd2, 0x30, 0x6e, 0xed, 0xb3, 0x51, 0x0f, 0x4e, 0x10, 0xf2, 0xac, 0x2f, 0x71, 0x93, 0xcd,
  0x11, 0x4f, 0xad, 0xf3, 0x70, 0x2e, 0xcc, 0x92, 0xd3, 0x8d, 0x6f, 0x31, 0xb2, 0xec, 0x0e, 0x50,
  0xaf, 0xf1, 0x13, 0x4d, 0xce, 0x90, 0x72, 0x2c, 0x6d, 0x33, 0xd1, 0x8f, 0x0c, 0x52, 0xb0, 0xee,
  0x32, 0x6c, 0x8e, 0xd0, 0x53, 0x0d, 0xef, 0xb1, 0xf0, 0xae, 0x4c, 0x12, 0x91, 0xcf, 0x2d, 0x73,
  0xca, 0x94, 0x76, 0x28, 0xab, 0xf5, 0x17, 0x49, 0x08, 0x56, 0xb4, 0xea, 0x69, 0x37, 0xd5, 0x8b,
  0x57, 0x09, 0xeb, 0xb5, 0x36, 0x68, 0x8a, 0xd4, 0x95, 0xcb, 0x29, 0x77, 0xf4, 0xaa, 0x48, 0x16,
  0xe9, 0xb7, 0x55, 0x0b, 0x88, 0xd6, 0x34, 0x6a, 0x2b, 0x75, 0x97, 0xc9, 0x4a, 0x14, 0xf6, 0xa8,
  0x74, 0x2a, 0xc8, 0x96, 0x15, 0x4b, 0xa9, 0xf7, 0xb6, 0xe8, 0x0a, 0x54, 0xd7, 0x89, 0x6b, 0x35,
];

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function snapXBloomRpm(rawRpm: number): XBloomGrinderRpm {
  const clamped = clamp(Math.round(rawRpm / 10) * 10, 60, 120);
  return clamped as XBloomGrinderRpm;
}

/**
 * Split any pour volume > 127 mL into firmware-safe <= 127 mL sub-packets
 * while conserving exact integer milliliters.
 */
export function splitVolumeIntoFirmwareSubPackets(volumeMl: number): number[] {
  const safeTotal = Math.max(1, Math.round(volumeMl));
  const packets: number[] = [];
  let rem = safeTotal;
  while (rem > 127) {
    packets.push(127);
    rem -= 127;
  }
  if (rem > 0) packets.push(rem);
  return packets;
}

/**
 * Largest-Remainder (Hamilton) integer apportionment: converts arbitrary non-negative
 * pour weights into positive integers (>= 1 mL per stage when total >= stageCount)
 * summing to the EXACT integer `targetTotalMl`.
 */
export function apportionIntegerPourVolumes(
  rawWeights: readonly number[],
  targetTotalMl: number,
): number[] {
  const n = rawWeights.length;
  if (n === 0) return [];
  const total = Math.max(n, Math.round(targetTotalMl));
  if (n === 1) return [total];

  const cleanWeights = rawWeights.map((w) =>
    Number.isFinite(w) && w > 0 ? w : 1,
  );
  const weightSum = cleanWeights.reduce((a, b) => a + b, 0);
  const exact = cleanWeights.map((w) => (w / weightSum) * total);
  const floors = exact.map((x) => Math.max(1, Math.floor(x)));

  let currentSum = floors.reduce((a, b) => a + b, 0);
  const remainders = exact.map((x, idx) => ({
    idx,
    frac: x - floors[idx]!,
  }));

  if (currentSum < total) {
    remainders.sort((a, b) => b.frac - a.frac || a.idx - b.idx);
    let diff = total - currentSum;
    let cursor = 0;
    while (diff > 0) {
      const target = remainders[cursor % n]!.idx;
      floors[target]! += 1;
      diff--;
      cursor++;
    }
  } else if (currentSum > total) {
    remainders.sort((a, b) => a.frac - b.frac || b.idx - a.idx);
    let diff = currentSum - total;
    let cursor = 0;
    let guard = 0;
    while (diff > 0 && guard < n * total) {
      const target = remainders[cursor % n]!.idx;
      if (floors[target]! > 1) {
        floors[target]! -= 1;
        diff--;
      }
      cursor++;
      guard++;
    }
  }

  return floors;
}

// ---------------------------------------------------------------------------
// 2. Bean-Physics RPM Recommender (48mm Conical Burr Rotational Speed)
// ---------------------------------------------------------------------------

export interface XBloomRpmRecommendation {
  rpm: XBloomGrinderRpm;
  reason: string;
  evidenceTier: EvidenceTier;
}

/**
 * Recommend an xBloom Studio 48mm burr speed (60-120 RPM in 10-RPM increments)
 * from bean brittleness (decaf/roast), processing fines propensity, density, and cup goal.
 */
export function recommendXBloomGrinderRpm(
  coffee: Partial<
    Pick<
      CoffeeBag,
      'roastLevel' | 'process' | 'decaf' | 'elevationClass' | 'elevationM' | 'varietal'
    >
  > = {},
  goal: 'clarity' | 'balanced' | 'sweetness_body' = 'balanced',
): XBloomRpmRecommendation {
  let rpmNum = 90;
  const reasons: string[] = [];

  if (coffee.decaf) {
    rpmNum = 60;
    reasons.push(
      '60 RPM slow-shear protects porous decaf cell walls from shattering into clogging ultra-fines',
    );
  } else {
    switch (coffee.roastLevel) {
      case 'dark':
        rpmNum = 70;
        reasons.push('70 RPM limits brittle dark-roast fines and dry bitterness');
        break;
      case 'medium_dark':
        rpmNum = 80;
        reasons.push('80 RPM keeps medium-dark roast fines controlled for a clean finish');
        break;
      case 'medium':
        rpmNum = 90;
        reasons.push('90 RPM balances sweetness and body on medium roasts');
        break;
      case 'medium_light':
        rpmNum = 90;
        reasons.push('90 RPM balances fruit clarity and syrupy sweetness on medium-light beans');
        break;
      case 'light':
        rpmNum = 80;
        reasons.push('80 RPM narrows particle span on dense light roasts so florals and acids stay crisp');
        break;
      default:
        rpmNum = 90;
        reasons.push('90 RPM balanced baseline for 48mm conical burrs');
        break;
    }

    if (
      coffee.process === 'natural' ||
      coffee.process === 'anaerobic' ||
      coffee.process === 'co_ferment' ||
      coffee.process === 'thermal_shock'
    ) {
      rpmNum -= 10;
      reasons.push('lowered 10 RPM to prevent heavy ferment/natural fines from stalling drawdown');
    }

    if (
      /\b(?:gesha|geisha|ethiopia|heirloom|74110|74112)\b/i.test(
        coffee.varietal ?? '',
      )
    ) {
      rpmNum = Math.min(rpmNum, 80);
      reasons.push('capped at 80 RPM for delicate floral/heirloom clarity');
    }
  }

  if (goal === 'clarity') {
    rpmNum -= 10;
    reasons.push('clarity goal shifts 10 RPM slower for narrower unimodal extraction');
  } else if (goal === 'sweetness_body' && !coffee.decaf) {
    rpmNum += 20;
    reasons.push('sweetness/body goal shifts 20 RPM faster for fuller texture');
  }

  const rpm = snapXBloomRpm(rpmNum);
  return {
    rpm,
    reason: reasons.join('; ') + '.',
    evidenceTier: 'craft_convention',
  };
}

// ---------------------------------------------------------------------------
// 3. Recipe -> xBloom Card Synthesis (`synthesizeXBloomCardFromRecipe`)
// ---------------------------------------------------------------------------

export interface SynthesizeXBloomOptions {
  model?: XBloomModelId;
  cupType?: XBloomCupType;
  useBuiltInGrinder?: boolean;
  xid?: string;
  title?: string;
  subtitle?: string;
  /** Optional Room-Temperature (~22°C Samo) bloom override on Pour 1 to preserve volatile aromatics. */
  samoRoomTempBloom?: boolean;
  /** Use 'river' display label for circular laminar pours when desired. */
  preferRiverPattern?: boolean;
  goal?: 'clarity' | 'balanced' | 'sweetness_body';
  /** Optional local altitude in feet for Clausius-Clapeyron boiling-point cap on numeric pours. */
  altitudeFt?: number;
  /** Optional local altitude in meters for Clausius-Clapeyron boiling-point cap on numeric pours. */
  altitudeM?: number;
}

function patternToHardwareCode(pattern: XBloomPourPattern): 0 | 1 | 2 {
  if (pattern === 'center') return 0;
  if (pattern === 'spiral') return 2;
  // Both 'circular' and 'river' execute hardware pattern code 1 (Circular)
  return 1;
}

function agitationToHardwareMask(agitation: XBloomAgitationMode): 0 | 1 | 2 | 3 {
  switch (agitation) {
    case 'before':
      return 1;
    case 'after':
      return 2;
    case 'both':
      return 3;
    default:
      return 0;
  }
}

function hardwareMaskToAgitation(mask: number): XBloomAgitationMode {
  const bits = mask & 0x03;
  if (bits === 1) return 'before';
  if (bits === 2) return 'after';
  if (bits === 3) return 'both';
  return 'none';
}

function hardwareCodeToPattern(code: number): XBloomPourPattern {
  if (code === 0) return 'center';
  if (code === 2) return 'spiral';
  return 'circular';
}

function resolveEffectiveTempC(temp: number | XBloomSpecialTemp): number {
  if (temp === 'RT') return 22;
  if (temp === 'BP') return 100;
  return clamp(Math.round(temp), 40, 95);
}

function micronsToOriginalStep(grindUm: number): {
  step: number;
  clamped: boolean;
} {
  const raw = Math.round(1 + ((grindUm - 420) / (1050 - 420)) * 29);
  const step = clamp(raw, 1, 30);
  return { step, clamped: step !== raw };
}

function originalStepToMicrons(step: number): number {
  const clamped = clamp(step, 1, 30);
  return Math.round(420 + ((clamped - 1) / 29) * (1050 - 420));
}

function sanitizeXid(raw: string | undefined, fallbackSeed: string): string {
  const source = (raw && raw.trim() ? raw.trim() : fallbackSeed)
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/\s+/g, '')
    .toUpperCase();
  return (source || 'BT0001').slice(0, 7);
}

function isBrewRecipeLike(val: unknown): val is BrewRecipe {
  return (
    Boolean(val) &&
    typeof val === 'object' &&
    Array.isArray((val as BrewRecipe).steps) &&
    typeof (val as BrewRecipe).hotWaterG === 'number'
  );
}

/**
 * Convert any BeanTelligence `BrewRecipe` + `CoffeeBag` into a hardware-bounded
 * `XBloomRecipeCard` with exact 100.0% integer pour conservation, local altitude
 * boiling-point cap (`tempC <= Math.min(95, Math.floor(boilPointC - 0.5))`), and dripper safety locks.
 *
 * Accepts EITHER `(recipe, coffee?, options?)` OR `(coffee, recipe, options?)`.
 */
export function synthesizeXBloomCardFromRecipe(
  recipe: BrewRecipe,
  coffee?: Partial<CoffeeBag>,
  options?: SynthesizeXBloomOptions,
): XBloomRecipeCard;
export function synthesizeXBloomCardFromRecipe(
  coffee: Partial<CoffeeBag>,
  recipe: BrewRecipe,
  options?: SynthesizeXBloomOptions,
): XBloomRecipeCard;
export function synthesizeXBloomCardFromRecipe(
  first: BrewRecipe | Partial<CoffeeBag>,
  second: Partial<CoffeeBag> | BrewRecipe = {},
  options: SynthesizeXBloomOptions = {},
): XBloomRecipeCard {
  const recipe: BrewRecipe = isBrewRecipeLike(first)
    ? first
    : (second as BrewRecipe);
  const coffee: Partial<CoffeeBag> = isBrewRecipeLike(first)
    ? (second as Partial<CoffeeBag>)
    : first;
  const model: XBloomModelId = options.model ?? 'studio';
  const cupType: XBloomCupType = options.cupType ?? 'omni_dripper_2';
  const useBuiltInGrinder = options.useBuiltInGrinder ?? true;
  const limits = XBLOOM_CUP_DOSE_LIMITS_G[cupType];
  const warnings: string[] = [];
  const notes: string[] = [];

  // 1. Enforce physical dripper dose bounds while preserving exact brew ratio
  const origDose = recipe.doseG > 0 ? recipe.doseG : limits.defaultG;
  const clampedDose = clamp(Math.round(origDose), limits.minG, limits.maxG);
  const doseScale = clampedDose / origDose;
  if (Math.abs(clampedDose - origDose) >= 0.5) {
    warnings.push(
      `Scaled dose from ${round1(origDose)}g to ${clampedDose}g to fit ${cupType === 'xpod' ? 'xPod (16g max)' : cupType === 'omni_dripper_2' ? 'Omni Dripper 2 (20g max)' : 'third-party cradle (8-25g)'} capacity while preserving the 1:${round1(recipe.ratio)} ratio.`,
    );
  }

  const rawHotWater = Math.max(clampedDose * 2, recipe.hotWaterG * doseScale);
  const totalWaterMl = Math.max(20, Math.round(rawHotWater));
  const carafeIceG =
    recipe.iceG > 0 ? Math.max(0, Math.round(recipe.iceG * doseScale)) : 0;
  const ratio = round1((totalWaterMl + carafeIceG) / clampedDose);

  // 2. Built-in grinder step & RPM
  let grindSize: number | null = null;
  let predictedMicrons: number | null = Math.round(recipe.grindUm);

  if (useBuiltInGrinder) {
    if (model === 'studio') {
      const mapped = micronsToGrinderSetting('xbloom-omni', recipe.grindUm);
      grindSize = clamp(Math.round(mapped.setting), 1, 80);
      predictedMicrons = grinderSettingToMicrons('xbloom-omni', grindSize);
      if (mapped.clamped) {
        warnings.push(
          `Target grind (${Math.round(recipe.grindUm)} um) was clamped to xBloom Studio Step ${grindSize}.`,
        );
      }
    } else {
      const orig = micronsToOriginalStep(recipe.grindUm);
      grindSize = orig.step;
      predictedMicrons = originalStepToMicrons(orig.step);
      if (orig.clamped) {
        warnings.push(
          `Target grind (${Math.round(recipe.grindUm)} um) was clamped to xBloom Original Step ${grindSize} (420-1050 um filter range).`,
        );
      }
    }
  } else {
    notes.push(
      `Built-in grinder bypassed: pre-grind ${clampedDose}g at ${recipe.grinderSettingLabel} (~${Math.round(recipe.grindUm)} um).`,
    );
  }

  const rpmRec =
    model === 'studio'
      ? recommendXBloomGrinderRpm(coffee, options.goal ?? 'balanced')
      : {
          rpm: 80 as XBloomGrinderRpm,
          reason: 'xBloom Original uses a fixed ~80-85 RPM burr motor.',
          evidenceTier: 'craft_convention' as EvidenceTier,
        };

  // 3. Extract or synthesize 2-5 staged pours with exact integer volume conservation
  const activeWaterSteps = recipe.steps.filter(
    (s) => !s.isIceStep && s.pourWaterG > 0.5,
  );

  interface RawStageSeed {
    label: string;
    weightWater: number;
    pauseS: number;
    isBloom: boolean;
  }

  let seeds: RawStageSeed[];
  if (activeWaterSteps.length >= 2 && activeWaterSteps.length <= 5) {
    seeds = activeWaterSteps.map((s, idx) => {
      const pourDur = Math.max(4, Math.round(s.pourWaterG / 3.3));
      const stepSpan = Math.max(pourDur, s.endTimeS - s.startTimeS);
      return {
        label: idx === 0 ? 'Bloom' : `Pour ${idx + 1}`,
        weightWater: s.pourWaterG,
        pauseS: clamp(Math.round(stepSpan - pourDur), 5, 120),
        isBloom: idx === 0 || s.kind === 'bloom',
      };
    });
  } else if (activeWaterSteps.length > 5) {
    // Condense >5 pours into 5 xBloom hardware stages (Bloom + 4 pours)
    const firstFour = activeWaterSteps.slice(0, 4);
    const tail = activeWaterSteps.slice(4);
    const tailWater = tail.reduce((acc, s) => acc + s.pourWaterG, 0);
    const tailSpan =
      tail[tail.length - 1]!.endTimeS - tail[0]!.startTimeS;
    seeds = [
      ...firstFour.map((s, idx) => {
        const pourDur = Math.max(4, Math.round(s.pourWaterG / 3.3));
        return {
          label: idx === 0 ? 'Bloom' : `Pour ${idx + 1}`,
          weightWater: s.pourWaterG,
          pauseS: clamp(Math.round(s.endTimeS - s.startTimeS - pourDur), 6, 90),
          isBloom: idx === 0,
        };
      }),
      {
        label: 'Pour 5 (Final)',
        weightWater: tailWater,
        pauseS: clamp(Math.round(tailSpan - tailWater / 3.3), 10, 120),
        isBloom: false,
      },
    ];
  } else {
    // Single-pour or immersion recipe -> synthesize clean 3-stage xBloom percolation profile
    const bloomTarget = clamp(clampedDose * 3, 30, Math.round(totalWaterMl * 0.35));
    const remaining = Math.max(10, totalWaterMl - bloomTarget);
    seeds = [
      {
        label: 'Bloom',
        weightWater: bloomTarget,
        pauseS: clamp(Math.round(recipe.bloomTimeS || 35), 25, 60),
        isBloom: true,
      },
      {
        label: 'Main Pour 1',
        weightWater: remaining * 0.55,
        pauseS: 18,
        isBloom: false,
      },
      {
        label: 'Main Pour 2',
        weightWater: remaining * 0.45,
        pauseS: 25,
        isBloom: false,
      },
    ];
  }

  const intVolumes = apportionIntegerPourVolumes(
    seeds.map((s) => s.weightWater),
    totalWaterMl,
  );

  // Altitude boiling-point cap: numeric pours NEVER exceed min(95, floor(boilPointC - 0.5))
  const recipeBoilAlias = (recipe as BrewRecipe & { boilPointC?: number }).boilPointC;
  const localBoilC =
    options.altitudeM !== undefined && Number.isFinite(options.altitudeM)
      ? boilingPointAtAltitudeC(options.altitudeM)
      : options.altitudeFt !== undefined && Number.isFinite(options.altitudeFt)
        ? boilingPointAtAltitudeC(options.altitudeFt * 0.3048)
        : recipeBoilAlias !== undefined &&
            Number.isFinite(recipeBoilAlias) &&
            recipeBoilAlias > 60
          ? recipeBoilAlias
          : Number.isFinite(recipe.altitudeBoilCapC) &&
              recipe.altitudeBoilCapC > 60
            ? recipe.altitudeBoilCapC
            : 100.0;
  const maxNumericNozzleTempC = clamp(
    Math.min(95, Math.floor(localBoilC - 0.5)),
    40,
    95,
  );

  // Base nozzle temperature (xBloom heater maxes at 95°C at sea level, capped to maxNumericNozzleTempC at altitude)
  const baseNozzleTempC =
    recipe.tempC >= 98.5 && localBoilC >= 98.5
      ? ('BP' as const)
      : clamp(Math.round(recipe.tempC), 40, maxNumericNozzleTempC);
  if (Math.round(recipe.tempC) > maxNumericNozzleTempC && localBoilC < 96.0) {
    notes.push(
      `Altitude boiling cap: nozzle temperature capped at ${maxNumericNozzleTempC}°C (local boiling point ${localBoilC.toFixed(1)}°C).`,
    );
  } else if (recipe.tempC > 95 && recipe.tempC < 98.5) {
    notes.push(
      'xBloom proportional heater regulates numbered steps up to 95°C (use BP boil setting only for full ~100°C at sea level).',
    );
  }

  const shouldCoolTail =
    coffee.roastLevel === 'dark' ||
    coffee.roastLevel === 'medium_dark' ||
    coffee.process === 'anaerobic' ||
    coffee.process === 'co_ferment' ||
    coffee.process === 'thermal_shock' ||
    Boolean(coffee.decaf);

  const pours: XBloomPourStage[] = seeds.map((seed, idx) => {
    const pourNumber = idx + 1;
    const isLast = idx === seeds.length - 1;
    const volumeMl = intVolumes[idx]!;

    let tempC: number | XBloomSpecialTemp;
    if (idx === 0 && options.samoRoomTempBloom) {
      tempC = 'RT';
    } else if (isLast && shouldCoolTail && typeof baseNozzleTempC === 'number') {
      tempC = clamp(baseNozzleTempC - 2, 40, maxNumericNozzleTempC);
    } else {
      tempC = baseNozzleTempC;
    }
    const effectiveTempC =
      tempC === 'BP'
        ? Math.round(localBoilC)
        : resolveEffectiveTempC(tempC);

    let flowRateMlPerS = 3.5;
    if (model === 'studio') {
      if (seed.isBloom) {
        flowRateMlPerS = 3.0;
      } else if (recipe.agitationLevel === 'gentle') {
        flowRateMlPerS = 3.0;
      } else if (recipe.agitationLevel === 'active') {
        flowRateMlPerS = 3.5;
      } else {
        flowRateMlPerS = isLast ? 3.2 : 3.3;
      }
    }

    let pattern: XBloomPourPattern;
    if (seed.isBloom) {
      pattern = 'spiral';
    } else if (isLast && recipe.agitationLevel === 'gentle') {
      pattern = 'center';
    } else if (idx % 2 === 1) {
      pattern = 'spiral';
    } else {
      pattern = options.preferRiverPattern ? 'river' : 'circular';
    }

    // Hardware safety rule: 'other' third-party drippers MUST lock mechanical shaker agitation OFF!
    let agitation: XBloomAgitationMode = 'none';
    if (cupType !== 'other') {
      if (seed.isBloom && recipe.agitationLevel !== 'gentle') {
        agitation = 'after';
      } else if (isLast && recipe.agitationLevel === 'active') {
        agitation = 'after';
      }
    }

    const pauseS = clamp(Math.round(seed.pauseS), 0, 255);

    return {
      pourNumber,
      label: seed.label,
      volumeMl,
      tempC,
      effectiveTempC,
      flowRateMlPerS: round1(flowRateMlPerS),
      pattern,
      hardwarePatternCode: patternToHardwareCode(pattern),
      pauseS,
      agitation,
      hardwareAgitationMask: agitationToHardwareMask(agitation),
      firmwareSubPacketsMl: splitVolumeIntoFirmwareSubPackets(volumeMl),
    };
  });

  if (cupType === 'other') {
    notes.push(
      'Third-party dripper mode (Other): cradle vibration agitation is locked off to keep external V60/Kalita cones stable.',
    );
  }
  if (carafeIceG > 0) {
    notes.push(
      `Flash-Iced setup: place ${carafeIceG}g ice in the carafe before starting the ${totalWaterMl} mL xBloom pour program.`,
    );
  }
  if (totalWaterMl > 500) {
    warnings.push(
      `Total hot water (${totalWaterMl} mL) approaches the internal reservoir capacity; top off the water tank before brewing.`,
    );
  }

  const pourDispenseS = pours.reduce(
    (acc, p) => acc + p.volumeMl / Math.max(2.5, p.flowRateMlPerS) + p.pauseS,
    0,
  );
  const grindOverheadS = useBuiltInGrinder ? Math.round(clampedDose * 1.1) : 0;
  const estimatedTotalTimeS = Math.round(grindOverheadS + pourDispenseS + 15);

  const coffeeTitle = [coffee.roaster, coffee.name]
    .map((s) => (s ?? '').trim())
    .filter(Boolean)
    .join(' - ');
  const title =
    options.title?.trim() ||
    (coffeeTitle ? `${coffeeTitle} (xBloom)` : 'BeanTelligence xBloom Recipe');
  const xid = sanitizeXid(options.xid, coffee.id || coffee.name || 'BTX01');
  const cardIdPrefix = options.xid ? 'xbloom' : 'xbloom-cardless';

  const rawCard: XBloomRecipeCard = {
    id: `${cardIdPrefix}-${xid.toLowerCase()}-${clampedDose}g-${totalWaterMl}ml`,
    xid,
    title,
    subtitle: options.subtitle,
    model,
    cupType,
    doseG: clampedDose,
    totalWaterMl,
    carafeIceG,
    ratio,
    useBuiltInGrinder,
    grindSize,
    predictedMicrons,
    rpm: rpmRec.rpm,
    rpmReason: rpmRec.reason,
    pours,
    estimatedTotalTimeS,
    bypassWaterMl: 0,
    notes,
    warnings,
    evidenceTier: 'physics_model',
  };
  return clampXBloomCardToAltitude(rawCard, localBoilC);
}

/**
 * Clamp all numeric pour temperatures in an `XBloomRecipeCard` strictly within the local
 * Clausius-Clapeyron altitude boiling-point safety ceiling `Math.min(95, Math.max(40, Math.floor(boilPointC - 0.5)))`
 * (`BT-141`). Preserves `'RT'` (`~22°C` Samo bloom) and `'BP'` tokens intact so presets, imported
 * cards, manual stage edits, and live altitude changes never command impossible super-boiling pours.
 */
export function clampXBloomCardToAltitude(
  card: XBloomRecipeCard,
  boilPointC?: number,
): XBloomRecipeCard {
  const hasBoilCap =
    boilPointC !== undefined && Number.isFinite(boilPointC) && boilPointC > 40;
  const maxNumericTempC = hasBoilCap
    ? clamp(Math.min(95, Math.floor(boilPointC - 0.5)), 40, 95)
    : 95;

  let wasAltitudeClamped = false;
  const nextPours: XBloomPourStage[] = card.pours.map((pour) => {
    if (pour.tempC === 'RT') {
      return { ...pour, effectiveTempC: 22 };
    }
    if (pour.tempC === 'BP') {
      const bpEff = hasBoilCap
        ? Math.round(clamp(boilPointC, 40, 100))
        : 100;
      return { ...pour, effectiveTempC: bpEff };
    }
    const rawNum = Number.isFinite(pour.tempC) ? Math.round(pour.tempC) : 93;
    const clampedNum = clamp(rawNum, 40, maxNumericTempC);
    if (hasBoilCap && rawNum > clampedNum) {
      wasAltitudeClamped = true;
    }
    return {
      ...pour,
      tempC: clampedNum,
      effectiveTempC: clampedNum,
    };
  });

  const nextNotes = [...card.notes];
  if (
    wasAltitudeClamped &&
    hasBoilCap &&
    !nextNotes.some((n) => n.startsWith('Altitude boiling cap:'))
  ) {
    nextNotes.push(
      `Altitude boiling cap: nozzle temperature capped at ${maxNumericTempC}°C (local boiling point ${boilPointC.toFixed(1)}°C).`,
    );
  }

  return {
    ...card,
    pours: nextPours,
    notes: nextNotes,
    warnings: [...card.warnings],
  };
}

// ---------------------------------------------------------------------------
// 4. NFC Tag Binary Codec (`XBRecipeWriterPlus` Byte-Compatible)
// ---------------------------------------------------------------------------

/**
 * Compute Dallas/Maxim 1-Wire CRC-8 (`0x8C` reflected polynomial, init `0x00`)
 * used by xBloom NFC recipe cards (`XBRecipeWriterPlus`).
 */
export function computeXBloomNfcCrc8(bytes: ArrayLike<number>): number {
  let crc = 0x00;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC8_MAXIM_TABLE[(crc ^ (bytes[i]! & 0xff)) & 0xff]!;
  }
  return crc & 0xff;
}

export function bytesToHex(bytes: ArrayLike<number>): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += (bytes[i]! & 0xff).toString(16).padStart(2, '0');
  }
  return hex;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/^0x/i, '').replace(/[\s:-]+/g, '');
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
    throw new Error('Invalid hex string for xBloom binary payload');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Encode an `XBloomRecipeCard` into an NFC card binary byte payload compatible
 * with `XBRecipeWriterPlus` (`getData(prefix, withSignature)`).
 */
export function encodeXBloomNfcPayload(
  card: XBloomRecipeCard,
  options: { prefix32?: ArrayLike<number>; withSignature?: boolean } = {},
): Uint8Array {
  const data: number[] = [];

  if (options.prefix32 && options.prefix32.length >= 32) {
    for (let i = 0; i < 32; i++) data.push(options.prefix32[i]! & 0xff);
  } else {
    for (let i = 0; i < 32; i++) data.push(0x00);
  }

  // 7-byte ASCII XID (offsets 32..38)
  const xid = sanitizeXid(card.xid, 'BT0001');
  for (let i = 0; i < 7; i++) {
    data.push(i < xid.length ? xid.charCodeAt(i) & 0x7f : 0x00);
  }

  // Byte 39: cupType (0x00 xPod, 0x01 Other, 0x02 Omni)
  data.push(XBLOOM_CUP_DOSE_LIMITS_G[card.cupType].nfcCode);

  // Byte 40: pours.length << 3
  const pours = card.pours.slice(0, 10);
  data.push((pours.length << 3) & 0xff);

  // 8 bytes per pour
  const dose5Bit = clamp(Math.round(card.doseG), 1, 31) & 0x1f;
  for (let i = 0; i < pours.length; i++) {
    const p = pours[i]!;
    const volByte = clamp(Math.round(p.volumeMl), 1, 255) & 0xff;
    const tempByte = clamp(Math.round(p.effectiveTempC), 0, 105) & 0xff;
    const patternByte = p.hardwarePatternCode & 0x03;
    const agitationByte =
      card.cupType === 'other' ? 0x00 : p.hardwareAgitationMask & 0x03;

    const clampedPause = clamp(Math.round(p.pauseS), 0, 360);
    const waitMinutes = clampedPause > 255 ? Math.floor(clampedPause / 60) : 0;
    const waitSeconds = clampedPause > 255 ? clampedPause % 60 : clampedPause;
    const waitSecondsByte =
      waitSeconds === 0 ? 0x00 : (256 - waitSeconds) & 0xff;
    const waitMinutesBits = (waitMinutes & 0x07) << 5;

    data.push(volByte);
    data.push(tempByte);
    data.push(patternByte);
    data.push(agitationByte);
    data.push(waitSecondsByte);
    if (i === 0) {
      data.push((waitMinutesBits | dose5Bit) & 0xff);
      data.push(clamp(Math.round(card.rpm), 60, 120) & 0xff);
    } else {
      data.push(waitMinutesBits & 0xff);
      data.push(0x00);
    }
    const flowByte = clamp(Math.round(p.flowRateMlPerS * 10), 30, 35) & 0xff;
    data.push(flowByte);
  }

  // Grind size byte (offset -40; 41 = 0x29 disables grinder)
  if (!card.useBuiltInGrinder || card.grindSize === null) {
    data.push(XBLOOM_NFC_GRINDER_OFF);
  } else {
    const step = clamp(Math.round(card.grindSize), 1, 80);
    data.push((step - XBLOOM_NFC_GRIND_OFFSET + 256) & 0xff);
  }

  // Ratio byte & CRC-8 checksum
  const intRatio = clamp(
    Math.round(card.totalWaterMl / Math.max(1, card.doseG)),
    1,
    255,
  );
  data.push(intRatio);
  const checksum = computeXBloomNfcCrc8(data);
  data.push(checksum);

  const payload = options.withSignature ? data : data.slice(32);
  return new Uint8Array(payload);
}

/**
 * Decode an xBloom NFC tag payload (with or without the 32-byte card hash prefix)
 * back into a validated `XBloomRecipeCard`.
 */
export function decodeXBloomNfcPayload(
  rawBytes: ArrayLike<number>,
): XBloomRecipeCard & { checksumValid: boolean } {
  const arr: number[] = [];
  for (let i = 0; i < rawBytes.length; i++) arr.push(rawBytes[i]! & 0xff);

  if (arr.length < 20) {
    throw new Error(`xBloom NFC payload too short (${arr.length} bytes)`);
  }

  // Auto-detect whether 32-byte signature prefix is present
  let data: number[];
  const candUnsignedPours = arr[8]! >> 3;
  const isUnsignedMatch =
    candUnsignedPours >= 1 &&
    candUnsignedPours <= 12 &&
    arr.length === 12 + candUnsignedPours * 8;

  if (isUnsignedMatch) {
    data = Array.from({ length: 32 }, () => 0).concat(arr);
  } else if (arr.length >= 44) {
    data = arr;
  } else {
    throw new Error('Unrecognized xBloom NFC payload length');
  }

  const xidChars: number[] = [];
  for (let i = 32; i < 39; i++) {
    if (data[i]! !== 0) xidChars.push(data[i]!);
  }
  const xid =
    String.fromCharCode(...xidChars).trim() || 'XBCARD';

  const cupCode = data[39]! & 0x0f;
  const cupType: XBloomCupType =
    cupCode === 0x02
      ? 'omni_dripper_2'
      : cupCode === 0x01
        ? 'other'
        : 'xpod';

  const pourCount = data[40]! >> 3;
  const poursByteLen = pourCount * 8;
  if (pourCount < 1 || 43 + poursByteLen >= data.length) {
    throw new Error('Corrupted pour count in xBloom NFC payload');
  }

  const rawGrindByte = data[41 + poursByteLen]!;
  let useBuiltInGrinder = true;
  let grindSize: number | null;
  if (rawGrindByte === XBLOOM_NFC_GRINDER_OFF) {
    useBuiltInGrinder = false;
    grindSize = null;
  } else {
    // Recover signed offset for steps 1..39 (bytes 217..255) as well as 40..80 (bytes 0..40)
    const signedOffset = rawGrindByte >= 216 ? rawGrindByte - 256 : rawGrindByte;
    grindSize = clamp(signedOffset + XBLOOM_NFC_GRIND_OFFSET, 1, 80);
  }

  const storedChecksum = data[43 + poursByteLen]!;
  const computedChecksum = computeXBloomNfcCrc8(
    data.slice(0, 43 + poursByteLen),
  );
  const checksumValid = storedChecksum === computedChecksum;

  let doseG = 15;
  let rpm: XBloomGrinderRpm = 120;
  const pours: XBloomPourStage[] = [];

  for (let pIdx = 0; pIdx < pourCount; pIdx++) {
    const base = 41 + pIdx * 8;
    const volumeMl = Math.max(1, data[base]!);
    const rawTemp = data[base + 1]!;
    const tempC: number | XBloomSpecialTemp =
      rawTemp <= 30 ? 'RT' : rawTemp >= 99 ? 'BP' : clamp(rawTemp, 40, 95);
    const effectiveTempC = resolveEffectiveTempC(tempC);
    const patternCode = (data[base + 2]! & 0x03) as 0 | 1 | 2;
    const rawAgMask = (cupType === 'other' ? 0 : data[base + 3]! & 0x03) as
      | 0
      | 1
      | 2
      | 3;
    let pauseS = (256 - data[base + 4]!) & 0xff;
    const doseAndWaitMin = data[base + 5]!;
    const waitMinutes = (doseAndWaitMin >> 5) & 0x07;
    pauseS = Math.min(360, pauseS + waitMinutes * 60);

    if (pIdx === 0) {
      const parsedDose = doseAndWaitMin & 0x1f;
      if (parsedDose >= 1 && parsedDose <= 31) doseG = parsedDose;
      const rawRpm = data[base + 6]!;
      rpm = rawRpm >= 60 && rawRpm <= 120 ? snapXBloomRpm(rawRpm) : 120;
    }

    const rawFlow = data[base + 7]!;
    const flowRateMlPerS = round1(
      clamp(rawFlow >= 25 && rawFlow <= 40 ? rawFlow / 10 : 3.3, 3.0, 3.5),
    );

    pours.push({
      pourNumber: pIdx + 1,
      label: pIdx === 0 ? 'Bloom' : `Pour ${pIdx + 1}`,
      volumeMl,
      tempC,
      effectiveTempC,
      flowRateMlPerS,
      pattern: hardwareCodeToPattern(patternCode),
      hardwarePatternCode: patternCode > 2 ? 1 : patternCode,
      pauseS,
      agitation: hardwareMaskToAgitation(rawAgMask),
      hardwareAgitationMask: rawAgMask,
      firmwareSubPacketsMl: splitVolumeIntoFirmwareSubPackets(volumeMl),
    });
  }

  const totalWaterMl = pours.reduce((acc, p) => acc + p.volumeMl, 0);
  const ratio = round1(totalWaterMl / Math.max(1, doseG));
  const predictedMicrons =
    grindSize !== null
      ? grinderSettingToMicrons('xbloom-omni', grindSize)
      : null;

  const pourDispenseS = pours.reduce(
    (acc, p) => acc + p.volumeMl / p.flowRateMlPerS + p.pauseS,
    0,
  );

  return {
    id: `xbloom-nfc-${xid.toLowerCase()}`,
    xid,
    title: `xBloom NFC Card (${xid})`,
    model: 'studio',
    cupType,
    doseG,
    totalWaterMl,
    carafeIceG: 0,
    ratio,
    useBuiltInGrinder,
    grindSize,
    predictedMicrons,
    rpm,
    rpmReason: `Decoded from NFC card (${rpm} RPM).`,
    pours,
    estimatedTotalTimeS: Math.round(pourDispenseS + (useBuiltInGrinder ? 18 : 5)),
    bypassWaterMl: 0,
    notes: [],
    warnings: checksumValid
      ? []
      : ['NFC CRC-8 checksum mismatch; verify imported tag bytes.'],
    evidenceTier: 'physics_model',
    checksumValid,
  };
}

/**
 * Alias of `encodeXBloomNfcPayload` returning the compact unsigned NDEF binary byte array
 * (7-byte ASCII XID + cupType + pour descriptors + signed offset-40 grind byte + ratio + Dallas/Maxim CRC-8).
 */
export function encodeXBloomNfcBinary(
  card: XBloomRecipeCard,
  options: { prefix32?: ArrayLike<number>; withSignature?: boolean } = {},
): Uint8Array {
  return encodeXBloomNfcPayload(card, options);
}

/**
 * Decode either a binary `Uint8Array` / `number[]` OR a formatted hex string (such as `formatXBloomNdefHex(card)`)
 * back into a validated `XBloomRecipeCard` with `checksumValid`.
 */
export function decodeXBloomNfcBinary(
  rawBytesOrHex: ArrayLike<number> | string,
): XBloomRecipeCard & { checksumValid: boolean } {
  if (typeof rawBytesOrHex === 'string') {
    const stripped = rawBytesOrHex
      .trim()
      .replace(/^\s*(?:block|page|addr)\s*(?:0x)?[0-9a-f]+\s*[:=-]\s*/gim, '')
      .replace(/^\s*\[(?:0x)?[0-9a-f]+\]\s*[:=-]\s*/gim, '');
    return decodeXBloomNfcPayload(hexToBytes(stripped));
  }
  return decodeXBloomNfcPayload(rawBytesOrHex);
}

/**
 * Format an `XBloomRecipeCard` into upper-case space-separated 2-digit NDEF binary hex bytes
 * (e.g. `"58 42 30 31 ..."` ending with the Dallas/Maxim 1-Wire CRC-8 `0x8C` byte)
 * for the live NDEF Binary Hex Inspector.
 */
export function formatXBloomNdefHex(
  card: XBloomRecipeCard,
  options: { prefix32?: ArrayLike<number>; withSignature?: boolean } = {},
): string {
  const bytes = encodeXBloomNfcBinary(card, options);
  return Array.from(bytes, (b) =>
    (b & 0xff).toString(16).padStart(2, '0').toUpperCase(),
  ).join(' ');
}

// ---------------------------------------------------------------------------
// 5. BLE J15 Protocol CRC-16 (`0x8408`) & Packet Framing (`brAzzi64/xbloom-ble`)
// ---------------------------------------------------------------------------

/**
 * Compute xBloom J15 BLE CRC-16 (`com.leonxtp.library.CRC16.calcCRC`):
 * Reflected CCITT polynomial `0x8408`, initial value `0x0000`.
 */
export function computeXBloomBleCrc16(bytes: ArrayLike<number>): number {
  let crc = 0x0000;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i]! & 0xff;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x0001) !== 0) {
        crc = ((crc >>> 1) ^ 0x8408) & 0xffff;
      } else {
        crc = (crc >>> 1) & 0xffff;
      }
    }
  }
  return crc & 0xffff;
}

export interface XBloomBlePacket {
  commandCode: number;
  funcCode: 1 | 2;
  bytes: Uint8Array;
  hexUpper: string;
}

function writeUint16LE(out: number[], val: number): void {
  out.push(val & 0xff, (val >>> 8) & 0xff);
}

function writeUint32LE(out: number[], val: number): void {
  out.push(
    val & 0xff,
    (val >>> 8) & 0xff,
    (val >>> 16) & 0xff,
    (val >>> 24) & 0xff,
  );
}

function writeFloat32LE(out: number[], val: number): void {
  const buf = new ArrayBuffer(4);
  new DataView(buf).setFloat32(0, val, true);
  const u8 = new Uint8Array(buf);
  out.push(u8[0]!, u8[1]!, u8[2]!, u8[3]!);
}

/**
 * Build a framed J15 BLE GATT FFE1 write packet:
 *   `58 01 [funcCode] [cmd_lo cmd_hi] [len_b0..b3] 01 [payload...] [crc_lo crc_hi]`
 */
export function buildXBloomBleCommandPacket(params: {
  commandCode: number;
  funcCode?: 1 | 2;
  int32Payload?: readonly number[];
  rawPayload?: ArrayLike<number>;
}): XBloomBlePacket {
  const funcCode: 1 | 2 = params.funcCode ?? 1;
  const payload: number[] = [];

  if (params.rawPayload) {
    for (let i = 0; i < params.rawPayload.length; i++) {
      payload.push(params.rawPayload[i]! & 0xff);
    }
  } else if (params.int32Payload) {
    for (const n of params.int32Payload) {
      writeUint32LE(payload, n | 0);
    }
  }

  const totalLen = payload.length + 12;
  const frame: number[] = [0x58, 0x01, funcCode];
  writeUint16LE(frame, params.commandCode);
  writeUint32LE(frame, totalLen);
  frame.push(0x01);
  for (const b of payload) frame.push(b);

  const crc = computeXBloomBleCrc16(frame);
  writeUint16LE(frame, crc);

  const bytes = new Uint8Array(frame);
  return {
    commandCode: params.commandCode,
    funcCode,
    bytes,
    hexUpper: bytesToHex(bytes).toUpperCase(),
  };
}

/**
 * Build the pure-TS J15 BLE packet sequence for connecting, taring, setting dose/cup,
 * and controlling an xBloom Studio over Web Bluetooth in Sprint 11.
 */
export function buildXBloomBleBrewSequence(
  card: XBloomRecipeCard,
  options: { cupMaxWeightG?: number; cupMinWeightG?: number } = {},
): {
  handshake: XBloomBlePacket;
  tareScale: XBloomBlePacket;
  bypassAndDose: XBloomBlePacket;
  setCupRange: XBloomBlePacket;
  modePro: XBloomBlePacket;
  modeAuto: XBloomBlePacket;
  executeRecipe: XBloomBlePacket;
  stopBrew: XBloomBlePacket;
} {
  const bypassPayload: number[] = [];
  writeFloat32LE(bypassPayload, card.bypassWaterMl > 0 ? 1.0 : 0.0);
  writeFloat32LE(bypassPayload, card.bypassWaterMl);
  writeUint32LE(bypassPayload, Math.round(card.doseG));

  const cupPayload: number[] = [];
  writeFloat32LE(cupPayload, options.cupMaxWeightG ?? 200.0);
  writeFloat32LE(cupPayload, options.cupMinWeightG ?? 80.0);

  return {
    handshake: buildXBloomBleCommandPacket({
      commandCode: XBLOOM_BLE_COMMANDS.MTU_HANDSHAKE,
      funcCode: 1,
      int32Payload: [185, 1],
    }),
    tareScale: buildXBloomBleCommandPacket({
      commandCode: XBLOOM_BLE_COMMANDS.SCALE_TARE,
      funcCode: 1,
    }),
    bypassAndDose: buildXBloomBleCommandPacket({
      commandCode: XBLOOM_BLE_COMMANDS.BYPASS_AND_DOSE,
      funcCode: 1,
      rawPayload: bypassPayload,
    }),
    setCupRange: buildXBloomBleCommandPacket({
      commandCode: XBLOOM_BLE_COMMANDS.SET_CUP_RANGE,
      funcCode: 1,
      rawPayload: cupPayload,
    }),
    modePro: buildXBloomBleCommandPacket({
      commandCode: XBLOOM_BLE_COMMANDS.MODE_SWITCH,
      funcCode: 2,
      rawPayload: [0x00, 0x00, 0x00, 0x00],
    }),
    modeAuto: buildXBloomBleCommandPacket({
      commandCode: XBLOOM_BLE_COMMANDS.MODE_SWITCH,
      funcCode: 2,
      rawPayload: [0x91, 0x32, 0x78, 0x56],
    }),
    executeRecipe: buildXBloomBleCommandPacket({
      commandCode: XBLOOM_BLE_COMMANDS.EXECUTE_RECIPE,
      funcCode: 1,
    }),
    stopBrew: buildXBloomBleCommandPacket({
      commandCode: XBLOOM_BLE_COMMANDS.BREWER_STOP,
      funcCode: 1,
    }),
  };
}

// ---------------------------------------------------------------------------
// 6. Bidirectional Parser: Share URLs / Cloud `recipeVo` / NFC / Reference Cards
// ---------------------------------------------------------------------------

export interface XBloomShareLinkInfo {
  shareId?: string;
  xid?: string;
  url?: string;
}

/**
 * Extract `shareId`, `xid`, and canonical share `url` from an `xbloom.com` share link
 * (e.g. `https://share-h5.xbloom.com/?id=...`, `?tableIdOfRSA=...`, or `?xid=ETH01`),
 * even when embedded inside chat/SMS wrapper text.
 */
export function extractXBloomShareId(input: string): XBloomShareLinkInfo | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(
    /https?:\/\/(?:[a-z0-9-]+\.)*xbloom\.com[^\s)"'<>]*/i,
  );
  let url: string | undefined;
  let shareId: string | undefined;
  let xid: string | undefined;

  if (urlMatch) {
    url = urlMatch[0]!.replace(/[.,;!]+$/, '');
    const qIdx = url.indexOf('?');
    if (qIdx >= 0) {
      const queryStr = url.slice(qIdx + 1).split('#')[0] ?? '';
      for (const pair of queryStr.split('&')) {
        if (!pair) continue;
        const eqIdx = pair.indexOf('=');
        const rawK = eqIdx >= 0 ? pair.slice(0, eqIdx) : pair;
        const rawV = eqIdx >= 0 ? pair.slice(eqIdx + 1) : '';
        let k = rawK.trim().toLowerCase();
        let v = rawV.trim();
        try {
          k = decodeURIComponent(k).toLowerCase();
          v = decodeURIComponent(v.replace(/\+/g, '%20')).trim();
        } catch {
          // preserve raw undecoded token on malformed percent-encoding
        }
        if (!v) continue;
        if (
          k === 'id' ||
          k === 'tableidofrsa' ||
          k === 'shareid' ||
          k === 'recipeid'
        ) {
          shareId = v;
        } else if (k === 'xid' || k === 'podid') {
          xid = sanitizeXid(v, v);
        }
      }
    }
    if (!shareId && !xid) {
      const segMatch = url.match(/\/(?:recipe|share|pod)s?\/([A-Za-z0-9_-]{3,64})/i);
      if (segMatch) {
        const tok = segMatch[1]!;
        if (tok.length <= 7) xid = sanitizeXid(tok, tok);
        else shareId = tok;
      }
    }
  }

  const explicitXid = trimmed.match(/\bxid\s*[:=]\s*([A-Za-z0-9_-]{2,7})\b/i);
  if (explicitXid && !xid) {
    xid = sanitizeXid(explicitXid[1]!, explicitXid[1]!);
  }

  if (!url && !shareId && !xid) return null;
  return {
    ...(shareId ? { shareId } : {}),
    ...(xid ? { xid } : {}),
    ...(url ? { url } : {}),
  };
}

export interface XBloomReferenceCardPreset {
  id: string;
  label: string;
  styleTag: 'light_washed' | 'floral_xpod' | 'medium_natural' | 'flash_iced';
  description: string;
  card: XBloomRecipeCard;
  bag: Partial<CoffeeBag>;
}

function makeStage(params: {
  pourNumber: number;
  label: string;
  volumeMl: number;
  tempC: number | XBloomSpecialTemp;
  flowRateMlPerS: number;
  pattern: XBloomPourPattern;
  pauseS: number;
  agitation: XBloomAgitationMode;
}): XBloomPourStage {
  return {
    pourNumber: params.pourNumber,
    label: params.label,
    volumeMl: params.volumeMl,
    tempC: params.tempC,
    effectiveTempC: resolveEffectiveTempC(params.tempC),
    flowRateMlPerS: params.flowRateMlPerS,
    pattern: params.pattern,
    hardwarePatternCode: patternToHardwareCode(params.pattern),
    pauseS: params.pauseS,
    agitation: params.agitation,
    hardwareAgitationMask: agitationToHardwareMask(params.agitation),
    firmwareSubPacketsMl: splitVolumeIntoFirmwareSubPackets(params.volumeMl),
  };
}

/**
 * Four curated, physics-verified xBloom starter reference cards so users can test
 * or bind a physical NFC tag in 1 tap completely offline.
 */
export const BUILTIN_XBLOOM_REFERENCE_CARDS: readonly XBloomReferenceCardPreset[] =
  [
    {
      id: 'light-washed-omni2',
      label: 'Light Washed Clarity (Omni Dripper 2)',
      styleTag: 'light_washed',
      description:
        '4-pour high-clarity 1:16.5 profile at 80 RPM with gentle thermal step-down (93 to 91°C).',
      bag: {
        roaster: 'Reference Lot',
        name: 'High-Elevation Washed Ethiopia',
        origin: 'Ethiopia',
        region: 'Yirgacheffe',
        roastLevel: 'light',
        process: 'washed',
        varietal: 'Heirloom',
        bagNotes: ['Bergamot', 'White Peach', 'Black Tea'],
      },
      card: {
        id: 'xbloom-ref-light-washed-omni2',
        xid: 'BTOMNI1',
        title: 'Reference Lot - High-Elevation Washed Ethiopia (xBloom)',
        subtitle: 'Bergamot, White Peach, Black Tea',
        model: 'studio',
        cupType: 'omni_dripper_2',
        doseG: 15,
        totalWaterMl: 248,
        carafeIceG: 0,
        ratio: 16.5,
        useBuiltInGrinder: true,
        grindSize: 46,
        predictedMicrons: grinderSettingToMicrons('xbloom-omni', 46),
        rpm: 80,
        rpmReason:
          '80 RPM narrows particle span on dense light washed beans so florals stay crisp.',
        pours: [
          makeStage({
            pourNumber: 1,
            label: 'Bloom',
            volumeMl: 45,
            tempC: 93,
            flowRateMlPerS: 3.0,
            pattern: 'spiral',
            pauseS: 35,
            agitation: 'after',
          }),
          makeStage({
            pourNumber: 2,
            label: 'Pour 2',
            volumeMl: 70,
            tempC: 93,
            flowRateMlPerS: 3.3,
            pattern: 'spiral',
            pauseS: 16,
            agitation: 'none',
          }),
          makeStage({
            pourNumber: 3,
            label: 'Pour 3',
            volumeMl: 70,
            tempC: 92,
            flowRateMlPerS: 3.3,
            pattern: 'circular',
            pauseS: 15,
            agitation: 'none',
          }),
          makeStage({
            pourNumber: 4,
            label: 'Pour 4',
            volumeMl: 63,
            tempC: 91,
            flowRateMlPerS: 3.1,
            pattern: 'center',
            pauseS: 20,
            agitation: 'none',
          }),
        ],
        estimatedTotalTimeS: 196,
        bypassWaterMl: 0,
        notes: [],
        warnings: [],
        evidenceTier: 'physics_model',
      },
    },
    {
      id: 'light-floral-xpod',
      label: 'Floral Gesha Samo Bloom (xPod)',
      styleTag: 'floral_xpod',
      description:
        'Room-temperature Samo bloom (RT ~22°C) locking volatile monoterpenes before 93°C extraction.',
      bag: {
        roaster: 'Reference Lot',
        name: 'Panama Boquete Gesha xPod',
        origin: 'Panama',
        region: 'Boquete',
        roastLevel: 'light',
        process: 'washed',
        varietal: 'Gesha / Geisha',
        bagNotes: ['Jasmine', 'Orange Blossom', 'Honey'],
      },
      card: {
        id: 'xbloom-ref-light-floral-xpod',
        xid: 'BTXPOD1',
        title: 'Reference Lot - Panama Boquete Gesha xPod (xBloom)',
        subtitle: 'Jasmine, Orange Blossom, Honey',
        model: 'studio',
        cupType: 'xpod',
        doseG: 15,
        totalWaterMl: 240,
        carafeIceG: 0,
        ratio: 16.0,
        useBuiltInGrinder: true,
        grindSize: 44,
        predictedMicrons: grinderSettingToMicrons('xbloom-omni', 44),
        rpm: 70,
        rpmReason:
          '70 RPM slow-feed clarity setting preserves delicate floral aromatics in xPod.',
        pours: [
          makeStage({
            pourNumber: 1,
            label: 'Samo RT Bloom',
            volumeMl: 45,
            tempC: 'RT',
            flowRateMlPerS: 3.0,
            pattern: 'spiral',
            pauseS: 35,
            agitation: 'after',
          }),
          makeStage({
            pourNumber: 2,
            label: 'Pour 2',
            volumeMl: 65,
            tempC: 93,
            flowRateMlPerS: 3.3,
            pattern: 'spiral',
            pauseS: 15,
            agitation: 'none',
          }),
          makeStage({
            pourNumber: 3,
            label: 'Pour 3',
            volumeMl: 65,
            tempC: 92,
            flowRateMlPerS: 3.2,
            pattern: 'circular',
            pauseS: 15,
            agitation: 'none',
          }),
          makeStage({
            pourNumber: 4,
            label: 'Pour 4',
            volumeMl: 65,
            tempC: 91,
            flowRateMlPerS: 3.1,
            pattern: 'center',
            pauseS: 18,
            agitation: 'none',
          }),
        ],
        estimatedTotalTimeS: 190,
        bypassWaterMl: 0,
        notes: [
          'Pour 1 dispenses unheated RT water (~22°C) to retain volatile floral esters (Smrke Samo bloom).',
        ],
        warnings: [],
        evidenceTier: 'peer_reviewed',
      },
    },
    {
      id: 'medium-natural-spiral',
      label: 'Medium Natural Sweet Spiral (Omni Dripper 2)',
      styleTag: 'medium_natural',
      description:
        '3-pour 1:15.5 sweetness-focused profile stepping down 91 to 88°C to prevent late husk bitterness.',
      bag: {
        roaster: 'Reference Lot',
        name: 'Colombia Huila Pink Bourbon Natural',
        origin: 'Colombia',
        region: 'Huila',
        roastLevel: 'medium_light',
        process: 'natural',
        varietal: 'Pink Bourbon',
        bagNotes: ['Strawberry', 'Milk Chocolate', 'Panela'],
      },
      card: {
        id: 'xbloom-ref-medium-natural-spiral',
        xid: 'BTNAT01',
        title: 'Reference Lot - Colombia Huila Natural (xBloom)',
        subtitle: 'Strawberry, Milk Chocolate, Panela',
        model: 'studio',
        cupType: 'omni_dripper_2',
        doseG: 16,
        totalWaterMl: 248,
        carafeIceG: 0,
        ratio: 15.5,
        useBuiltInGrinder: true,
        grindSize: 50,
        predictedMicrons: grinderSettingToMicrons('xbloom-omni', 50),
        rpm: 80,
        rpmReason:
          '80 RPM limits natural-process fines so syrupy fruit sweetness drains cleanly.',
        pours: [
          makeStage({
            pourNumber: 1,
            label: 'Bloom',
            volumeMl: 48,
            tempC: 91,
            flowRateMlPerS: 3.1,
            pattern: 'spiral',
            pauseS: 35,
            agitation: 'after',
          }),
          makeStage({
            pourNumber: 2,
            label: 'Sweetness Pour',
            volumeMl: 105,
            tempC: 90,
            flowRateMlPerS: 3.3,
            pattern: 'spiral',
            pauseS: 18,
            agitation: 'none',
          }),
          makeStage({
            pourNumber: 3,
            label: 'Cool Finish',
            volumeMl: 95,
            tempC: 88,
            flowRateMlPerS: 3.0,
            pattern: 'center',
            pauseS: 22,
            agitation: 'none',
          }),
        ],
        estimatedTotalTimeS: 185,
        bypassWaterMl: 0,
        notes: [],
        warnings: [],
        evidenceTier: 'physics_model',
      },
    },
    {
      id: 'flash-iced-japanese-omni',
      label: 'Flash-Iced Japanese Omni (175 mL + 105g Ice)',
      styleTag: 'flash_iced',
      description:
        'Concentrated finer 3-pour hot extraction dripped directly onto 105g carafe ice for instant aroma lock.',
      bag: {
        roaster: 'Reference Lot',
        name: 'Kenya Nyeri SL28 Flash-Iced',
        origin: 'Kenya',
        region: 'Nyeri',
        roastLevel: 'light',
        process: 'washed',
        varietal: 'SL28',
        bagNotes: ['Blackcurrant', 'Blood Orange', 'Hibiscus'],
      },
      card: {
        id: 'xbloom-ref-flash-iced-omni',
        xid: 'BTICE01',
        title: 'Reference Lot - Kenya Nyeri Flash-Iced (xBloom)',
        subtitle: 'Blackcurrant, Blood Orange, Hibiscus',
        model: 'studio',
        cupType: 'omni_dripper_2',
        doseG: 18,
        totalWaterMl: 175,
        carafeIceG: 105,
        ratio: 15.6,
        useBuiltInGrinder: true,
        grindSize: 38,
        predictedMicrons: grinderSettingToMicrons('xbloom-omni', 38),
        rpm: 80,
        rpmReason:
          'Step 38 at 80 RPM compensates for shorter hot-water volume over 105g carafe ice.',
        pours: [
          makeStage({
            pourNumber: 1,
            label: 'Bloom',
            volumeMl: 50,
            tempC: 92,
            flowRateMlPerS: 3.0,
            pattern: 'spiral',
            pauseS: 38,
            agitation: 'after',
          }),
          makeStage({
            pourNumber: 2,
            label: 'Concentrate Pour 1',
            volumeMl: 65,
            tempC: 92,
            flowRateMlPerS: 3.1,
            pattern: 'spiral',
            pauseS: 18,
            agitation: 'none',
          }),
          makeStage({
            pourNumber: 3,
            label: 'Concentrate Pour 2',
            volumeMl: 60,
            tempC: 90,
            flowRateMlPerS: 3.0,
            pattern: 'center',
            pauseS: 20,
            agitation: 'none',
          }),
        ],
        estimatedTotalTimeS: 168,
        bypassWaterMl: 0,
        notes: [
          'Flash-Iced setup: load 105g ice into carafe before starting the 175 mL hot pour sequence.',
        ],
        warnings: [],
        evidenceTier: 'physics_model',
      },
    },
  ];

export interface ParsedXBloomImport {
  card: XBloomRecipeCard;
  coffee: CoffeeBag;
  recipe: BrewRecipe;
}

function normalizeImportedCardObject(obj: Record<string, unknown>): XBloomRecipeCard {
  // Case A: Already an XBloomRecipeCard
  if (
    Array.isArray(obj['pours']) &&
    typeof obj['totalWaterMl'] === 'number' &&
    typeof obj['doseG'] === 'number'
  ) {
    const cupType = (obj['cupType'] as XBloomCupType) ?? 'omni_dripper_2';
    const rawPours = obj['pours'] as Array<Record<string, unknown>>;
    const pours: XBloomPourStage[] = rawPours.map((p, idx) => {
      const vol = Math.max(1, Math.round(Number(p['volumeMl'] ?? p['volume'] ?? 50)));
      const tRaw = p['tempC'] ?? p['temperature'] ?? 93;
      const tempC: number | XBloomSpecialTemp =
        tRaw === 'RT' || tRaw === 'BP'
          ? tRaw
          : clamp(Math.round(Number(tRaw) || 93), 40, 95);
      const patternRaw = String(p['pattern'] ?? 'spiral').toLowerCase();
      const pattern: XBloomPourPattern =
        patternRaw === 'center' ||
        patternRaw === 'circular' ||
        patternRaw === 'spiral' ||
        patternRaw === 'river'
          ? patternRaw
          : 'spiral';
      const agRaw = String(p['agitation'] ?? 'none').toLowerCase();
      const agitation: XBloomAgitationMode =
        cupType === 'other'
          ? 'none'
          : agRaw === 'before' || agRaw === 'after' || agRaw === 'both'
            ? agRaw
            : 'none';
      const flow = round1(clamp(Number(p['flowRateMlPerS'] ?? 3.3) || 3.3, 3.0, 3.5));
      const pauseS = clamp(Math.round(Number(p['pauseS'] ?? 15) || 0), 0, 360);
      return {
        pourNumber: idx + 1,
        label: String(p['label'] ?? (idx === 0 ? 'Bloom' : `Pour ${idx + 1}`)),
        volumeMl: vol,
        tempC,
        effectiveTempC: resolveEffectiveTempC(tempC),
        flowRateMlPerS: flow,
        pattern,
        hardwarePatternCode: patternToHardwareCode(pattern),
        pauseS,
        agitation,
        hardwareAgitationMask: agitationToHardwareMask(agitation),
        firmwareSubPacketsMl: splitVolumeIntoFirmwareSubPackets(vol),
      };
    });
    const doseG = clamp(Math.round(Number(obj['doseG']) || 15), 5, 30);
    const totalWaterMl = pours.reduce((s, p) => s + p.volumeMl, 0);
    const carafeIceG = Math.max(0, Math.round(Number(obj['carafeIceG'] ?? 0) || 0));
    const useBuiltInGrinder = obj['useBuiltInGrinder'] !== false && obj['grindSize'] !== null;
    const grindSize =
      useBuiltInGrinder && typeof obj['grindSize'] === 'number'
        ? clamp(Math.round(obj['grindSize']), 1, 80)
        : null;
    const rpm = snapXBloomRpm(Number(obj['rpm'] ?? 90) || 90);
    return {
      id: String(obj['id'] ?? 'xbloom-import'),
      xid: sanitizeXid(String(obj['xid'] ?? 'XBIMP'), 'XBIMP'),
      title: String(obj['title'] ?? 'Imported xBloom Recipe'),
      subtitle: typeof obj['subtitle'] === 'string' ? obj['subtitle'] : undefined,
      model: obj['model'] === 'original' ? 'original' : 'studio',
      cupType,
      doseG,
      totalWaterMl,
      carafeIceG,
      ratio: round1((totalWaterMl + carafeIceG) / doseG),
      useBuiltInGrinder,
      grindSize,
      predictedMicrons:
        grindSize !== null ? grinderSettingToMicrons('xbloom-omni', grindSize) : null,
      rpm,
      rpmReason: String(obj['rpmReason'] ?? `Imported (${rpm} RPM).`),
      pours,
      estimatedTotalTimeS:
        Number(obj['estimatedTotalTimeS']) ||
        Math.round(
          pours.reduce((s, p) => s + p.volumeMl / p.flowRateMlPerS + p.pauseS, 12),
        ),
      bypassWaterMl: Math.max(0, Math.round(Number(obj['bypassWaterMl'] ?? 0) || 0)),
      notes: Array.isArray(obj['notes']) ? obj['notes'].map(String) : [],
      warnings: Array.isArray(obj['warnings']) ? obj['warnings'].map(String) : [],
      evidenceTier: 'physics_model',
    };
  }

  // Case B: Official xBloom Cloud API `recipeVo` or nested `data.recipeVo` / `result.recipeVo` payload
  const nestedData =
    obj['data'] && typeof obj['data'] === 'object' && !Array.isArray(obj['data'])
      ? (obj['data'] as Record<string, unknown>)
      : obj['result'] && typeof obj['result'] === 'object' && !Array.isArray(obj['result'])
        ? (obj['result'] as Record<string, unknown>)
        : undefined;
  const resolvedVo =
    obj['recipeVo'] && typeof obj['recipeVo'] === 'object'
      ? (obj['recipeVo'] as Record<string, unknown>)
      : nestedData?.['recipeVo'] && typeof nestedData['recipeVo'] === 'object'
        ? (nestedData['recipeVo'] as Record<string, unknown>)
        : Array.isArray(obj['pourList'])
          ? obj
          : undefined;

  if (resolvedVo) {
    const vo = resolvedVo;
    const podsVo =
      vo['podsVo'] && typeof vo['podsVo'] === 'object'
        ? (vo['podsVo'] as Record<string, unknown>)
        : undefined;
    const beanInfoObj =
      vo['beanInfo'] && typeof vo['beanInfo'] === 'object' && !Array.isArray(vo['beanInfo'])
        ? (vo['beanInfo'] as Record<string, unknown>)
        : undefined;
    const beanInfoStr =
      typeof vo['beanInfo'] === 'string' ? vo['beanInfo'].trim() : '';
    const roasterPrefix =
      typeof vo['roaster'] === 'string' && vo['roaster'].trim()
        ? vo['roaster'].trim()
        : typeof beanInfoObj?.['roaster'] === 'string' && beanInfoObj['roaster'].trim()
          ? beanInfoObj['roaster'].trim()
          : '';

    const doseG = clamp(
      Math.round(Number(vo['dose'] ?? vo['dosage'] ?? 15) || 15),
      5,
      30,
    );
    const rawCup = vo['cupType'] ?? 2;
    const rawCupLower = String(rawCup).trim().toLowerCase();
    const cupType: XBloomCupType =
      rawCup === 1 || rawCupLower === '1' || rawCupLower === 'xpod'
        ? 'xpod'
        : rawCup === 3 ||
            rawCupLower === '3' ||
            rawCupLower === 'other' ||
            rawCupLower === 'third_party'
          ? 'other'
          : 'omni_dripper_2';
    const isSetGrinder = Number(vo['isSetGrinderSize'] ?? 1);
    const rawGrind = Number(vo['grinderSize'] ?? vo['grindSize'] ?? 81);
    const useBuiltInGrinder =
      vo['grinder'] !== false &&
      isSetGrinder !== 2 &&
      rawGrind !== 81 &&
      rawGrind >= 1;
    const grindSize = useBuiltInGrinder
      ? clamp(Math.round(rawGrind), 1, 80)
      : null;
    const rpm = snapXBloomRpm(
      Number(vo['rpm'] ?? vo['grindRPM'] ?? 90) || 90,
    );
    const rawList = Array.isArray(vo['pourList'])
      ? (vo['pourList'] as Array<Record<string, unknown>>)
      : [];

    const pours: XBloomPourStage[] = rawList.map((pd, idx) => {
      const vol = Math.max(
        1,
        Math.round(Number(pd['volume'] ?? pd['volumeMl'] ?? 50) || 50),
      );
      const tVal = pd['temperature'] ?? pd['waterTemp'] ?? pd['tempC'] ?? 93;
      const tempC: number | XBloomSpecialTemp =
        String(tVal).toUpperCase() === 'RT'
          ? 'RT'
          : String(tVal).toUpperCase() === 'BP'
            ? 'BP'
            : (Number(tVal) || 93) <= 30
              ? 'RT'
              : (Number(tVal) || 93) >= 99
                ? 'BP'
                : clamp(Math.round(Number(tVal) || 93), 40, 95);
      // Cloud pattern codes: 1 = Centered, 2 = Spiral, 3 = Circular (plus string aliases)
      const rawPat = pd['pattern'] ?? pd['patter'] ?? pd['pourPattern'] ?? 2;
      let pattern: XBloomPourPattern;
      if (typeof rawPat === 'string' && !/^\d+$/.test(rawPat.trim())) {
        const pl = rawPat.trim().toLowerCase();
        pattern =
          pl === 'center' || pl === 'centered'
            ? 'center'
            : pl === 'circular'
              ? 'circular'
              : pl === 'river'
                ? 'river'
                : 'spiral';
      } else {
        const cloudPat = Number(rawPat);
        pattern =
          cloudPat === 1 ? 'center' : cloudPat === 2 ? 'spiral' : 'circular';
      }
      const vibBefore =
        pd['isEnableVibrationBefore'] === 1 ||
        pd['isEnableVibrationBefore'] === true ||
        pd['agitationBefore'] === 1 ||
        pd['agitationBefore'] === true;
      const vibAfter =
        pd['isEnableVibrationAfter'] === 1 ||
        pd['isEnableVibrationAfter'] === true ||
        pd['agitationAfter'] === 1 ||
        pd['agitationAfter'] === true;
      let agitation: XBloomAgitationMode = 'none';
      if (cupType !== 'other') {
        if (typeof pd['agitation'] === 'string') {
          const al = pd['agitation'].toLowerCase();
          if (al === 'before' || al === 'after' || al === 'both') agitation = al;
        } else if (vibBefore && vibAfter) {
          agitation = 'both';
        } else if (vibBefore) {
          agitation = 'before';
        } else if (vibAfter) {
          agitation = 'after';
        }
      }
      const rawFlow = Number(pd['flowRate'] ?? pd['flowRateMlPerS'] ?? 3.3) || 3.3;
      const flow = round1(
        clamp(rawFlow > 10 ? rawFlow / 10 : rawFlow, 3.0, 3.5),
      );
      const pauseS = clamp(
        Math.round(
          Number(pd['pausing'] ?? pd['pause'] ?? pd['pauseS'] ?? 15) || 0,
        ),
        0,
        360,
      );
      return {
        pourNumber: idx + 1,
        label: idx === 0 ? 'Bloom' : `Pour ${idx + 1}`,
        volumeMl: vol,
        tempC,
        effectiveTempC: resolveEffectiveTempC(tempC),
        flowRateMlPerS: flow,
        pattern,
        hardwarePatternCode: patternToHardwareCode(pattern),
        pauseS,
        agitation,
        hardwareAgitationMask: agitationToHardwareMask(agitation),
        firmwareSubPacketsMl: splitVolumeIntoFirmwareSubPackets(vol),
      };
    });

    const totalWaterMl =
      pours.length > 0
        ? pours.reduce((s, p) => s + p.volumeMl, 0)
        : Math.round(
            doseG * (Number(vo['grandWater'] ?? vo['ratio'] ?? 16) || 16),
          );

    const baseTitle = String(
      vo['theName'] ?? vo['title'] ?? vo['name'] ?? (beanInfoStr || 'xBloom Cloud Recipe'),
    );
    const fullTitle =
      roasterPrefix && !baseTitle.toLowerCase().includes(roasterPrefix.toLowerCase())
        ? `${roasterPrefix} | ${baseTitle}`
        : baseTitle;
    const rawSubtitle =
      typeof podsVo?.['subtitle'] === 'string'
        ? podsVo['subtitle']
        : typeof beanInfoObj?.['notes'] === 'string'
          ? beanInfoObj['notes']
          : undefined;
    const resolvedXid = sanitizeXid(
      String(podsVo?.['id'] ?? vo['xid'] ?? 'CLOUD'),
      'CLOUD',
    );

    return {
      id: `xbloom-cloud-${resolvedXid.toLowerCase()}`,
      xid: resolvedXid,
      title: fullTitle,
      subtitle: rawSubtitle,
      model: 'studio',
      cupType,
      doseG,
      totalWaterMl,
      carafeIceG: 0,
      ratio: round1(totalWaterMl / doseG),
      useBuiltInGrinder,
      grindSize,
      predictedMicrons:
        grindSize !== null
          ? grinderSettingToMicrons('xbloom-omni', grindSize)
          : null,
      rpm,
      rpmReason: `xBloom Cloud recipe (${rpm} RPM).`,
      pours,
      estimatedTotalTimeS: Math.round(
        pours.reduce((s, p) => s + p.volumeMl / p.flowRateMlPerS + p.pauseS, 15),
      ),
      bypassWaterMl: 0,
      notes: [],
      warnings: [],
      evidenceTier: 'physics_model',
    };
  }

  // Case C: `XBRecipeWriterPlus` JSON (`{ title, xid, dosage, ratio, grindSize, grindRPM, grinder, cupType, pours }`)
  const dosage = clamp(
    Math.round(Number(obj['dosage'] ?? obj['dose'] ?? 15) || 15),
    5,
    30,
  );
  const rawCupNum = obj['cupType'];
  const cupType: XBloomCupType =
    rawCupNum === 0x02 || rawCupNum === 'omni'
      ? 'omni_dripper_2'
      : rawCupNum === 0x01 || rawCupNum === 'other'
        ? 'other'
        : 'xpod';
  const grinderEnabled = obj['grinder'] !== false && obj['no_grind'] !== true;
  const rawGs = Number(obj['grindSize'] ?? 46);
  const useBuiltInGrinder = grinderEnabled && rawGs !== 81 && rawGs >= 1;
  const grindSize = useBuiltInGrinder ? clamp(Math.round(rawGs), 1, 80) : null;
  const rpm = snapXBloomRpm(Number(obj['grindRPM'] ?? obj['rpm'] ?? 90) || 90);
  const rawPours = Array.isArray(obj['pours']) ? obj['pours'] : [];

  const pours: XBloomPourStage[] = rawPours.map((rawP, idx) => {
    const p =
      typeof rawP === 'string'
        ? (JSON.parse(rawP) as Record<string, unknown>)
        : (rawP as Record<string, unknown>);
    const vol = Math.max(1, Math.round(Number(p['volume'] ?? 50) || 50));
    const tNum = Number(p['temperature'] ?? obj['temp'] ?? 93) || 93;
    const tempC: number | XBloomSpecialTemp =
      tNum <= 30 ? 'RT' : tNum >= 99 ? 'BP' : clamp(Math.round(tNum), 40, 95);
    const patVal = p['pourPattern'] ?? p['pattern'] ?? obj['pattern'] ?? 2;
    const pattern: XBloomPourPattern =
      typeof patVal === 'string'
        ? patVal === 'center' || patVal === 'circular' || patVal === 'river'
          ? patVal
          : 'spiral'
        : hardwareCodeToPattern(Number(patVal));
    const agMask =
      cupType === 'other'
        ? 0
        : (clamp(Number(p['agitation'] ?? 0) || 0, 0, 3) as 0 | 1 | 2 | 3);
    const rawFlowVal = Number(p['flowRate'] ?? 33) || 33;
    const flow = round1(
      clamp(rawFlowVal > 10 ? rawFlowVal / 10 : rawFlowVal, 3.0, 3.5),
    );
    const pauseS = clamp(
      Math.round(Number(p['pauseTime'] ?? p['pause'] ?? 15) || 0),
      0,
      360,
    );
    return {
      pourNumber: idx + 1,
      label: idx === 0 ? 'Bloom' : `Pour ${idx + 1}`,
      volumeMl: vol,
      tempC,
      effectiveTempC: resolveEffectiveTempC(tempC),
      flowRateMlPerS: flow,
      pattern,
      hardwarePatternCode: patternToHardwareCode(pattern),
      pauseS,
      agitation: hardwareMaskToAgitation(agMask),
      hardwareAgitationMask: agMask,
      firmwareSubPacketsMl: splitVolumeIntoFirmwareSubPackets(vol),
    };
  });

  const totalWaterMl =
    pours.length > 0
      ? pours.reduce((s, p) => s + p.volumeMl, 0)
      : Math.round(dosage * (Number(obj['ratio'] ?? 16) || 16));

  return {
    id: `xbloom-writer-${sanitizeXid(String(obj['xid'] ?? 'XBWRT'), 'XBWRT').toLowerCase()}`,
    xid: sanitizeXid(String(obj['xid'] ?? 'XBWRT'), 'XBWRT'),
    title: String(obj['title'] ?? 'Imported xBloom Card'),
    model: 'studio',
    cupType,
    doseG: dosage,
    totalWaterMl,
    carafeIceG: 0,
    ratio: round1(totalWaterMl / dosage),
    useBuiltInGrinder,
    grindSize,
    predictedMicrons:
      grindSize !== null ? grinderSettingToMicrons('xbloom-omni', grindSize) : null,
    rpm,
    rpmReason: `Imported (${rpm} RPM).`,
    pours,
    estimatedTotalTimeS: Math.round(
      pours.reduce((s, p) => s + p.volumeMl / p.flowRateMlPerS + p.pauseS, 15),
    ),
    bypassWaterMl: 0,
    notes: [],
    warnings: [],
    evidenceTier: 'physics_model',
  };
}

const B64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function tryDecodeBase64Utf8(token: string): string | null {
  const clean = token
    .trim()
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  if (clean.length < 8 || !/^[A-Za-z0-9_-]+$/.test(clean)) return null;
  const bytes: number[] = [];
  let buf = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    const val = B64_ALPHABET.indexOf(clean[i]!);
    if (val < 0) return null;
    buf = (buf << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buf >> bits) & 0xff);
    }
  }
  try {
    return bytesToUtf8(new Uint8Array(bytes));
  } catch {
    return null;
  }
}

function tryParseAppSummaryTextToCard(
  text: string,
  shareInfo: XBloomShareLinkInfo | null,
): XBloomRecipeCard | null {
  const doseM = text.match(/\b(?:dose|dosage)\s*[:=]?\s*(\d{1,2})\s*g\b|\b(\d{1,2})\s*g\s*(?:dose|coffee)\b/i);
  const pourLineRe =
    /(?:pour\s*\d+|bloom)\s*[:=-]?\s*(\d{2,3})\s*(?:ml|g)\b([^\r\n]*)/gi;

  const pourMatches: Array<{ vol: number; rest: string }> = [];
  let pm: RegExpExecArray | null;
  while ((pm = pourLineRe.exec(text)) !== null) {
    pourMatches.push({ vol: Number(pm[1]), rest: pm[2] ?? '' });
  }

  if (!doseM && pourMatches.length === 0) return null;

  const cupType: XBloomCupType = /\bxpod\b/i.test(text)
    ? 'xpod'
    : /\b(?:other|third[- ]party|v60)\b/i.test(text)
      ? 'other'
      : 'omni_dripper_2';
  const limits = XBLOOM_CUP_DOSE_LIMITS_G[cupType];
  const doseG = clamp(
    Number(doseM?.[1] ?? doseM?.[2] ?? limits.defaultG) || limits.defaultG,
    limits.minG,
    limits.maxG,
  );

  const ratioM = text.match(/\b1\s*:\s*(\d{1,2}(?:\.\d+)?)\b|\bratio\s*[:=]?\s*(\d{1,2}(?:\.\d+)?)\b/i);
  const targetRatio = Number(ratioM?.[1] ?? ratioM?.[2] ?? 16) || 16;

  const grindM = text.match(/\b(?:grind(?:\s*size)?|step)\s*[:=#]?\s*(\d{1,2})\b/i);
  const preGround = /\b(?:pre[- ]?ground|no[- ]?grind|grinder\s*off)\b/i.test(text);
  const useBuiltInGrinder = !preGround;
  const grindSize = useBuiltInGrinder
    ? clamp(Number(grindM?.[1] ?? 46) || 46, 1, 80)
    : null;

  const rpmM = text.match(/\b(\d{2,3})\s*rpm\b|\brpm\s*[:=]?\s*(\d{2,3})\b/i);
  const rpm = snapXBloomRpm(Number(rpmM?.[1] ?? rpmM?.[2] ?? 80) || 80);

  let pours: XBloomPourStage[];
  if (pourMatches.length > 0) {
    pours = pourMatches.slice(0, 6).map((item, idx) => {
      const r = item.rest;
      const tempM = r.match(/\b(RT|BP)\b|(\d{2,3})\s*°?\s*C\b/i);
      const tempC: number | XBloomSpecialTemp = tempM
        ? tempM[1]
          ? (tempM[1].toUpperCase() as XBloomSpecialTemp)
          : clamp(Number(tempM[2]) || 93, 40, 95)
        : 93;
      const pat: XBloomPourPattern = /\bcenter(?:ed)?\b/i.test(r)
        ? 'center'
        : /\briver\b/i.test(r)
          ? 'river'
          : /\bcircular\b/i.test(r)
            ? 'circular'
            : 'spiral';
      const flowM = r.match(/(\d(?:\.\d)?)\s*ml\s*\/\s*s/i);
      const flow = round1(clamp(Number(flowM?.[1] ?? 3.2) || 3.2, 3.0, 3.5));
      const pauseM = r.match(/(?:pause|wait)\s*[:=]?\s*(\d{1,3})\s*s?|\b(\d{1,3})\s*s\b/i);
      const pauseS = clamp(
        Number(pauseM?.[1] ?? pauseM?.[2] ?? (idx === 0 ? 30 : 15)) || 0,
        0,
        360,
      );
      let ag: XBloomAgitationMode = 'none';
      if (cupType !== 'other') {
        if (/\b(?:shake|agitat\w*)\s*both\b/i.test(r)) ag = 'both';
        else if (/\b(?:shake|agitat\w*)\s*before\b/i.test(r)) ag = 'before';
        else if (/\b(?:shake|agitat\w*)(?:\s*after)?\b/i.test(r)) ag = 'after';
      }
      return makeStage({
        pourNumber: idx + 1,
        label: idx === 0 ? 'Bloom' : `Pour ${idx + 1}`,
        volumeMl: clamp(Math.round(item.vol), 1, 255),
        tempC,
        flowRateMlPerS: flow,
        pattern: pat,
        pauseS,
        agitation: ag,
      });
    });
  } else {
    const totalMl = Math.max(40, Math.round(doseG * targetRatio));
    const vols = apportionIntegerPourVolumes([45, 100, 95], totalMl);
    pours = vols.map((vol, idx) =>
      makeStage({
        pourNumber: idx + 1,
        label: idx === 0 ? 'Bloom' : `Pour ${idx + 1}`,
        volumeMl: vol,
        tempC: 93 - idx,
        flowRateMlPerS: idx === 0 ? 3.0 : 3.2,
        pattern: idx === 2 ? 'center' : 'spiral',
        pauseS: idx === 0 ? 32 : 16,
        agitation: idx === 0 && cupType !== 'other' ? 'after' : 'none',
      }),
    );
  }

  const firstHeaderLine = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(
      (l) =>
        l.length > 2 &&
        !/^https?:\/\//i.test(l) &&
        !/^(?:dose|pour\s*\d|bloom|grind|ratio)\b/i.test(l),
    );
  const totalWaterMl = pours.reduce((s, p) => s + p.volumeMl, 0);
  const xid = sanitizeXid(shareInfo?.xid ?? shareInfo?.shareId, 'XBTXT1');

  return {
    id: `xbloom-summary-${xid.toLowerCase()}`,
    xid,
    title: firstHeaderLine || 'xBloom App Summary Recipe',
    model: 'studio',
    cupType,
    doseG,
    totalWaterMl,
    carafeIceG: 0,
    ratio: round1(totalWaterMl / doseG),
    useBuiltInGrinder,
    grindSize,
    predictedMicrons:
      grindSize !== null
        ? grinderSettingToMicrons('xbloom-omni', grindSize)
        : null,
    rpm,
    rpmReason: `Parsed from xBloom summary (${rpm} RPM).`,
    pours,
    estimatedTotalTimeS: Math.round(
      pours.reduce((s, p) => s + p.volumeMl / p.flowRateMlPerS + p.pauseS, 15),
    ),
    bypassWaterMl: 0,
    notes: shareInfo?.url ? [`Source link: ${shareInfo.url}`] : [],
    warnings: [],
    evidenceTier: 'physics_model',
  };
}

function parseXBloomStringInput(rawInput: string): XBloomRecipeCard {
  const trimmed = rawInput.trim();

  // 1. Direct or embedded JSON object (e.g. fenced code block or chat wrapper around `{...}`)
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(
        trimmed.slice(firstBrace, lastBrace + 1),
      ) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return normalizeImportedCardObject(parsed);
      }
    } catch {
      // fall through to share-URL / summary / hex dump checks
    }
  }

  // 2. Built-in reference preset ID or XID shorthand
  const presetHit = BUILTIN_XBLOOM_REFERENCE_CARDS.find(
    (p) =>
      p.id.toLowerCase() === trimmed.toLowerCase() ||
      p.card.xid.toLowerCase() === trimmed.toLowerCase(),
  );
  if (presetHit) {
    return {
      ...presetHit.card,
      pours: presetHit.card.pours.map((p) => ({ ...p })),
      notes: [...presetHit.card.notes],
      warnings: [...presetHit.card.warnings],
    };
  }

  // 3. Share URL (`https://share-h5.xbloom.com/?id=...`) and/or human app-summary paste
  const shareInfo = extractXBloomShareId(trimmed);
  if (shareInfo?.shareId) {
    const decodedB64 = tryDecodeBase64Utf8(shareInfo.shareId);
    if (decodedB64) {
      const bFirst = decodedB64.indexOf('{');
      const bLast = decodedB64.lastIndexOf('}');
      if (bFirst >= 0 && bLast > bFirst) {
        try {
          const obj = JSON.parse(
            decodedB64.slice(bFirst, bLast + 1),
          ) as Record<string, unknown>;
          const card = normalizeImportedCardObject(obj);
          if (shareInfo.url) {
            card.notes = [...card.notes, `Imported from ${shareInfo.url}`];
          }
          return card;
        } catch {
          // decoded token was binary RSA ID, not JSON
        }
      }
    }
  }

  const summaryCard = tryParseAppSummaryTextToCard(trimmed, shareInfo);
  if (summaryCard) {
    return summaryCard;
  }

  if (shareInfo) {
    const matchedRef = shareInfo.xid
      ? BUILTIN_XBLOOM_REFERENCE_CARDS.find(
          (p) => p.card.xid.toLowerCase() === shareInfo.xid!.toLowerCase(),
        )
      : undefined;
    const baseTemplate = (matchedRef ?? BUILTIN_XBLOOM_REFERENCE_CARDS[0]!).card;
    const xid = sanitizeXid(
      shareInfo.xid ?? shareInfo.shareId,
      baseTemplate.xid,
    );
    const shortRef = shareInfo.xid ?? shareInfo.shareId ?? xid;
    return {
      ...baseTemplate,
      id: `xbloom-share-${xid.toLowerCase()}`,
      xid,
      title: matchedRef
        ? matchedRef.card.title
        : `xBloom Shared Recipe (${shortRef.slice(0, 12)})`,
      pours: baseTemplate.pours.map((p) => ({ ...p })),
      notes: [
        ...baseTemplate.notes,
        `Bound offline from xBloom share link (${shareInfo.url ?? shortRef}).`,
      ],
      warnings: [...baseTemplate.warnings],
    };
  }

  // 4. Raw ISO-15693 (`NfcV`) hex block dump (supports `Block 00: ...`, colons, hyphens, spaces, newlines)
  const strippedHexDump = trimmed
    .replace(/^\s*(?:block|page|addr)\s*(?:0x)?[0-9a-f]+\s*[:=-]\s*/gim, '')
    .replace(/^\s*\[(?:0x)?[0-9a-f]+\]\s*[:=-]?\s*/gim, '');
  return decodeXBloomNfcPayload(hexToBytes(strippedHexDump));
}

function inferCoffeeFromXBloomCard(
  card: XBloomRecipeCard,
  bag: Partial<CoffeeBag> = {},
): CoffeeBag {
  const safeTitle = (card.title || '').trim();
  const titleParts = safeTitle
    .replace(/\s*\(xBloom\)\s*$/i, '')
    .split(/\s*(?:\||-)\s*/);
  const inferredRoaster =
    titleParts.length >= 2 ? titleParts[0]!.trim() : 'xBloom';
  const inferredName =
    titleParts.length >= 2
      ? titleParts.slice(1).join(' - ').trim()
      : safeTitle || 'xBloom Pod Lot';

  const firstHotStage =
    card.pours.find((p) => p.tempC !== 'RT') ?? card.pours[0];
  const inferredRoast: CoffeeBag['roastLevel'] =
    firstHotStage && firstHotStage.effectiveTempC <= 88
      ? 'medium_dark'
      : firstHotStage && firstHotStage.effectiveTempC >= 93
        ? 'light'
        : 'medium_light';

  const subtitleNotes = card.subtitle
    ? card.subtitle
        .split(/[,;/|]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  const mergedNotes =
    bag.bagNotes && bag.bagNotes.length > 0 ? [...bag.bagNotes] : subtitleNotes;

  const id = (bag.id || `coffee-${card.id || 'xbloom'}`).trim();
  return {
    id,
    coffeeId: (bag.coffeeId || id).trim(),
    roaster: (bag.roaster ?? '').trim() || inferredRoaster,
    name: (bag.name ?? '').trim() || inferredName,
    origin: (bag.origin ?? '').trim(),
    ...(bag.region ? { region: bag.region } : {}),
    ...(bag.varietal ? { varietal: bag.varietal } : {}),
    species: bag.species ?? 'arabica',
    blend: bag.blend ?? false,
    roastLevel: bag.roastLevel ?? inferredRoast,
    process: bag.process ?? 'washed',
    decaf: bag.decaf ?? card.rpm <= 60,
    ...(bag.decafProcess ? { decafProcess: bag.decafProcess } : {}),
    elevationClass: bag.elevationClass ?? 'high',
    ...(bag.elevationM !== undefined && Number.isFinite(bag.elevationM)
      ? { elevationM: bag.elevationM }
      : {}),
    ...(bag.roastDate ? { roastDate: bag.roastDate } : {}),
    bagNotes: mergedNotes,
    bagNotesRaw: bag.bagNotesRaw ?? card.subtitle,
    ...(bag.isFrozen !== undefined ? { isFrozen: bag.isFrozen } : {}),
    ...(bag.freezeDaysOffset !== undefined &&
    Number.isFinite(bag.freezeDaysOffset)
      ? { freezeDaysOffset: bag.freezeDaysOffset }
      : {}),
  };
}

function formatXBloomPatternLabel(pattern: XBloomPourPattern): string {
  switch (pattern) {
    case 'center':
      return 'Center';
    case 'circular':
      return 'Circular';
    case 'river':
      return 'Circular (River)';
    default:
      return 'Spiral';
  }
}

function formatXBloomStageTempText(
  tempC: number | XBloomSpecialTemp,
  effectiveTempC: number,
  unit: TempUnit,
): string {
  if (tempC === 'RT') {
    return unit === 'F'
      ? 'Room-Temp (~72°F / 22°C Samo bloom)'
      : 'Room-Temp (~22°C Samo bloom)';
  }
  if (tempC === 'BP') {
    return unit === 'F'
      ? 'Boiling (~212°F / 100°C)'
      : 'Boiling (~100°C)';
  }
  return unit === 'F'
    ? `${Math.round(cToF(effectiveTempC))}°F (${effectiveTempC}°C)`
    : `${effectiveTempC}°C`;
}

function formatXBloomShakerPhrase(
  agitation: XBloomAgitationMode,
  cupType: XBloomCupType,
): { phrase: string; cue?: string } {
  if (cupType === 'other') {
    return {
      phrase: 'shaker agitation locked off for third-party dripper',
    };
  }
  switch (agitation) {
    case 'before':
      return {
        phrase: 'cradle shaker agitation before pour',
        cue: 'Cradle shaker agitation (before pour)',
      };
    case 'after':
      return {
        phrase: 'cradle shaker agitation after pour',
        cue: 'Cradle shaker agitation (after pour)',
      };
    case 'both':
      return {
        phrase: 'cradle shaker agitation before and after pour',
        cue: 'Cradle shaker agitation (before & after pour)',
      };
    default:
      return {
        phrase: 'no shaker agitation',
      };
  }
}

/**
 * Convert any scanned/imported `XBloomRecipeCard` (including `'RT'` Samo room-temp bloom stages,
 * thermal step-down profiles, `carafeIceG` flash-iced cards, and `xbloom-omni` `Step 1-80` + `60-120 RPM`)
 * into a complete, `NaN`-free BeanTelligence `BrewRecipe` ready to drive `#/brew`, `#/cupping`, and `#/dial-in`.
 *
 * Maps `omni_dripper_2` & `xpod` cards to the 15th canonical brewer `'xbloom'`, and `'other'` third-party
 * cradle drippers to `'v60'`.
 */
export function buildBrewRecipeFromXBloomCard(
  card: XBloomRecipeCard,
  bag: Partial<CoffeeBag> = {},
  tempUnit: TempUnit = 'C',
  options: { methodOverride?: BrewMethodId; brewDate?: string } = {},
): BrewRecipe {
  const unit: TempUnit = tempUnit === 'F' ? 'F' : 'C';
  const model: XBloomModelId = card.model === 'original' ? 'original' : 'studio';
  const cupType: XBloomCupType =
    card.cupType === 'xpod' ||
    card.cupType === 'other' ||
    card.cupType === 'omni_dripper_2'
      ? card.cupType
      : 'omni_dripper_2';
  const doseG =
    Number.isFinite(card.doseG) && card.doseG > 0
      ? clamp(round1(card.doseG), 5, 60)
      : 15;
  const carafeIceG =
    Number.isFinite(card.carafeIceG) && card.carafeIceG > 0
      ? Math.round(clamp(card.carafeIceG, 0, 1000))
      : 0;
  const bypassWaterMl =
    Number.isFinite(card.bypassWaterMl) && card.bypassWaterMl > 0
      ? Math.round(clamp(card.bypassWaterMl, 0, 1000))
      : 0;
  const rpm = snapXBloomRpm(Number.isFinite(card.rpm) ? card.rpm : 90);

  const rawStages = Array.isArray(card.pours) ? card.pours : [];
  const sanitizedPours: XBloomPourStage[] =
    rawStages.length > 0
      ? rawStages.map((p, idx) => {
          const volumeMl =
            Number.isFinite(p.volumeMl) && p.volumeMl > 0
              ? Math.max(1, Math.round(clamp(p.volumeMl, 1, 500)))
              : 50;
          const tempC: number | XBloomSpecialTemp =
            p.tempC === 'RT' || p.tempC === 'BP'
              ? p.tempC
              : Number.isFinite(p.tempC)
                ? clamp(Math.round(p.tempC), 40, 95)
                : 93;
          const effectiveTempC = resolveEffectiveTempC(tempC);
          const flowRateMlPerS =
            Number.isFinite(p.flowRateMlPerS) && p.flowRateMlPerS > 0
              ? round1(clamp(p.flowRateMlPerS, 3.0, 3.5))
              : 3.2;
          const pauseS =
            Number.isFinite(p.pauseS) && p.pauseS >= 0
              ? Math.round(clamp(p.pauseS, 0, 360))
              : 15;
          const pattern: XBloomPourPattern =
            p.pattern === 'center' ||
            p.pattern === 'circular' ||
            p.pattern === 'spiral' ||
            p.pattern === 'river'
              ? p.pattern
              : 'spiral';
          const agitation: XBloomAgitationMode =
            cupType === 'other'
              ? 'none'
              : p.agitation === 'before' ||
                  p.agitation === 'after' ||
                  p.agitation === 'both'
                ? p.agitation
                : 'none';
          return {
            pourNumber: idx + 1,
            label: (p.label || '').trim() || (idx === 0 ? 'Bloom' : `Pour ${idx + 1}`),
            volumeMl,
            tempC,
            effectiveTempC,
            flowRateMlPerS,
            pattern,
            hardwarePatternCode: patternToHardwareCode(pattern),
            pauseS,
            agitation,
            hardwareAgitationMask: agitationToHardwareMask(agitation),
            firmwareSubPacketsMl: splitVolumeIntoFirmwareSubPackets(volumeMl),
          };
        })
      : apportionIntegerPourVolumes(
          [45, 100, 95],
          Number.isFinite(card.totalWaterMl) && card.totalWaterMl > 0
            ? Math.round(clamp(card.totalWaterMl, 30, 600))
            : Math.round(doseG * 16),
        ).map((vol, idx) =>
          makeStage({
            pourNumber: idx + 1,
            label: idx === 0 ? 'Bloom' : `Pour ${idx + 1}`,
            volumeMl: vol,
            tempC: 93 - idx,
            flowRateMlPerS: idx === 0 ? 3.0 : 3.2,
            pattern: idx === 2 ? 'center' : 'spiral',
            pauseS: idx === 0 ? 32 : 16,
            agitation: idx === 0 && cupType !== 'other' ? 'after' : 'none',
          }),
        );

  const pourWaterTotalMl = sanitizedPours.reduce((s, p) => s + p.volumeMl, 0);
  const hotWaterG = pourWaterTotalMl + bypassWaterMl;
  const totalWaterG = hotWaterG + carafeIceG;
  const ratio = round1(totalWaterG / doseG);

  const coffee = inferCoffeeFromXBloomCard(
    { ...card, doseG, pours: sanitizedPours, rpm, cupType, model },
    bag,
  );

  const methodId: BrewMethodId =
    options.methodOverride ?? (cupType === 'other' ? 'v60' : 'xbloom');
  const techniqueId =
    carafeIceG > 0 ? 'flash' : sanitizedPours.length >= 2 ? 'pulse' : 'standard';

  const baseRecipe = synthesizeBrewRecipe({
    coffee,
    methodId,
    techniqueId,
    grinderId: 'xbloom-omni',
    targetDoseG: doseG,
    targetWaterG: totalWaterG,
    brewDate: options.brewDate ?? '2026-12-30',
  });

  // Resolve grind microns, step, and "Omni Step 48 · 90 RPM" label
  const useBuiltInGrinder =
    card.useBuiltInGrinder !== false &&
    card.grindSize !== null &&
    card.grindSize !== undefined &&
    Number.isFinite(card.grindSize);
  let grindStep: number;
  let grindUm: number;
  let grinderSettingLabel: string;

  if (useBuiltInGrinder) {
    if (model === 'original') {
      grindStep = clamp(Math.round(card.grindSize!), 1, 30);
      grindUm =
        card.predictedMicrons !== null &&
        card.predictedMicrons !== undefined &&
        Number.isFinite(card.predictedMicrons) &&
        card.predictedMicrons > 0
          ? Math.round(clamp(card.predictedMicrons, 180, 1300))
          : originalStepToMicrons(grindStep);
      grinderSettingLabel = `Original Step ${grindStep} · ${rpm} RPM`;
    } else {
      grindStep = clamp(Math.round(card.grindSize!), 1, 80);
      grindUm =
        card.predictedMicrons !== null &&
        card.predictedMicrons !== undefined &&
        Number.isFinite(card.predictedMicrons) &&
        card.predictedMicrons > 0
          ? Math.round(clamp(card.predictedMicrons, 180, 1300))
          : grinderSettingToMicrons('xbloom-omni', grindStep);
      grinderSettingLabel = `Omni Step ${grindStep} · ${rpm} RPM`;
    }
  } else {
    grindUm =
      card.predictedMicrons !== null &&
      card.predictedMicrons !== undefined &&
      Number.isFinite(card.predictedMicrons) &&
      card.predictedMicrons > 0
        ? Math.round(clamp(card.predictedMicrons, 180, 1300))
        : baseRecipe.grindUm;
    grindStep = micronsToGrinderSetting('xbloom-omni', grindUm).setting;
    grinderSettingLabel = `Pre-Ground (~${grindUm} µm)`;
  }

  // Volume-weighted slurry temperature + exact primary extraction stage header temperature (`BT-179`: 0°F drift vs Step 1!)
  const hotStages = sanitizedPours.filter((p) => p.tempC !== 'RT');
  const primaryTempC =
    hotStages.length > 0
      ? hotStages[0]!.effectiveTempC
      : sanitizedPours[0]!.effectiveTempC;
  const primaryTempF = round1(cToF(primaryTempC));

  const allWeightedTempC =
    sanitizedPours.reduce((s, p) => s + p.effectiveTempC * p.volumeMl, 0) /
    Math.max(1, pourWaterTotalMl);
  const thermalDropC = cupType === 'other' ? 4.5 : 3.5;
  const predictedSlurryTempC = round1(
    clamp(allWeightedTempC - thermalDropC, 22, 96),
  );
  const predictedSlurryTempF = round1(cToF(predictedSlurryTempC));
  const wasBoilCapped = primaryTempC > baseRecipe.altitudeBoilCapC;
  const cappedTempC = wasBoilCapped ? baseRecipe.altitudeBoilCapC : primaryTempC;
  const cappedTempF = wasBoilCapped
    ? baseRecipe.altitudeBoilCapF
    : Math.round(primaryTempF);

  // Build exact timed PourStep[] sequence (`durationS = round(volumeMl / flowRateMlPerS) + pauseS`)
  const dripperLabel =
    cupType === 'xpod'
      ? 'xPod capsule'
      : cupType === 'other'
        ? 'third-party cone dripper'
        : 'Omni Dripper 2';

  let cursorS = 0;
  let cumWater = 0;
  const steps: PourStep[] = [];

  if (carafeIceG > 0) {
    cumWater += carafeIceG;
    steps.push({
      index: steps.length,
      kind: 'ice',
      label: 'Carafe Ice',
      instruction: `Load ${carafeIceG}g ice into the carafe beneath the ${dripperLabel} before starting the xBloom pour sequence.`,
      startTimeS: 0,
      endTimeS: 0,
      pourWaterG: carafeIceG,
      cumulativeWaterG: cumWater,
      isIceStep: true,
    });
  }

  let shakerCount = 0;
  sanitizedPours.forEach((p, idx) => {
    const dispenseS = Math.max(1, Math.round(p.volumeMl / p.flowRateMlPerS));
    const stageDurationS = dispenseS + p.pauseS;
    const endS = cursorS + stageDurationS;
    cumWater += p.volumeMl;

    const patternLabel = formatXBloomPatternLabel(p.pattern);
    const tempText = formatXBloomStageTempText(p.tempC, p.effectiveTempC, unit);
    const shaker = formatXBloomShakerPhrase(p.agitation, cupType);
    if (p.agitation !== 'none') shakerCount++;

    const grindPrefix =
      idx === 0
        ? useBuiltInGrinder
          ? `Grind ${doseG}g at ${model === 'original' ? 'Original' : 'Omni'} Step ${grindStep} (${rpm} RPM); `
          : `Dose ${doseG}g pre-ground (~${grindUm} µm, ${rpm} RPM card profile); `
        : '';

    steps.push({
      index: steps.length,
      kind: idx === 0 ? 'bloom' : 'pour',
      label: p.label,
      instruction: `${grindPrefix}${patternLabel} pour ${p.volumeMl} mL at ${tempText} (${p.flowRateMlPerS.toFixed(1)} mL/s) to ${cumWater}g total, ${shaker.phrase}, pause ${p.pauseS}s.`,
      startTimeS: cursorS,
      endTimeS: endS,
      pourWaterG: p.volumeMl,
      cumulativeWaterG: cumWater,
      flowRateGps: p.flowRateMlPerS,
      ...(shaker.cue ? { agitationCue: shaker.cue } : {}),
    });
    cursorS = endS;
  });

  if (bypassWaterMl > 0) {
    const bypassDurS = Math.max(3, Math.round(bypassWaterMl / 10));
    cumWater += bypassWaterMl;
    steps.push({
      index: steps.length,
      kind: 'pour',
      label: 'Bypass Water',
      instruction: `Add ${bypassWaterMl} mL pure bypass water directly into the finished carafe to reach ${cumWater}g total without altering extraction yield.`,
      startTimeS: cursorS,
      endTimeS: cursorS + bypassDurS,
      pourWaterG: bypassWaterMl,
      cumulativeWaterG: cumWater,
    });
    cursorS += bypassDurS;
  }

  // Physics-coupled beverage yield, EY%, and TDS% reflecting card grind, RPM, thermal profile & ice/bypass
  const lrr = cupType === 'xpod' ? 2.05 : 2.0;
  const drainedHotG = Math.max(doseG * 0.8, pourWaterTotalMl - lrr * doseG);
  const expectedYieldG = round1(drainedHotG + carafeIceG + bypassWaterMl);

  const grindShiftEy = (baseRecipe.grindUm - grindUm) * 0.014;
  const rpmShiftEy = useBuiltInGrinder ? (rpm - 85) * 0.015 : 0;
  const thermalShiftEy = (allWeightedTempC - baseRecipe.tempC) * 0.09;
  const stageAgitationShiftEy =
    shakerCount * 0.22 + clamp((sanitizedPours.length - 3) * 0.18, -0.35, 0.55);
  const hotContactRatioShiftEy = (pourWaterTotalMl / doseG - 15.5) * 0.2;

  const rawEyPct =
    baseRecipe.predictedEyBeveragePct +
    grindShiftEy +
    rpmShiftEy +
    thermalShiftEy +
    stageAgitationShiftEy +
    hotContactRatioShiftEy;
  const predictedEyBeveragePct = Number(clamp(rawEyPct, 13.5, 25.5).toFixed(2));
  const predictedTdsPct = Number(
    clamp(
      (predictedEyBeveragePct * doseG) / Math.max(15, expectedYieldG),
      0.4,
      4.5,
    ).toFixed(2),
  );

  const extractionZone: BrewRecipe['extractionZone'] =
    predictedEyBeveragePct < 18.0
      ? 'under'
      : predictedEyBeveragePct > 22.0
        ? 'over'
        : 'balanced';
  const strengthZone: BrewRecipe['strengthZone'] =
    predictedTdsPct < 1.18
      ? 'light'
      : predictedTdsPct <= 1.5
        ? 'balanced'
        : predictedTdsPct <= 2.2
          ? 'strong'
          : 'concentrated';

  const meanFlow =
    sanitizedPours.reduce((s, p) => s + p.flowRateMlPerS, 0) /
    sanitizedPours.length;
  const agitationLevel: AgitationLevel =
    shakerCount >= 2 || meanFlow >= 3.45
      ? 'active'
      : shakerCount === 0 && meanFlow <= 3.1
        ? 'gentle'
        : 'moderate';

  const hasSamoRt = sanitizedPours.some((p) => p.tempC === 'RT');
  const stageTempsC = sanitizedPours.map((p) => p.effectiveTempC);
  const hasThermalStepDown =
    hotStages.length >= 2 &&
    hotStages[hotStages.length - 1]!.effectiveTempC <=
      hotStages[0]!.effectiveTempC - 2;

  const isSynthesizedCardless =
    card.id.startsWith('xbloom-cardless-') ||
    (cupType !== 'xpod' &&
      !['BTOMNI1', 'BTXPOD1', 'BTNAT01', 'BTICE01'].includes(
        (card.xid || '').toUpperCase(),
      ) &&
      /^xbloom-(?!nfc-|cloud-)[a-z0-9_-]+-\d+(?:\.\d+)?g-\d+ml$/i.test(
        card.id,
      ));
  const beanDisplay = coffee.name.trim() || 'your beans';
  const pourScheduleSummary = sanitizedPours
    .map((p) => `${formatXBloomPatternLabel(p.pattern)} ${p.volumeMl} mL`)
    .join(' -> ');

  const reasons: RecipeReason[] = [
    {
      factor: isSynthesizedCardless
        ? 'Cardless AI Roastmaster Kinematics'
        : 'xBloom Card Kinematics',
      summary: `${sanitizedPours.length}-stage ${dripperLabel} program (${pourWaterTotalMl} mL hot${carafeIceG > 0 ? ` + ${carafeIceG}g ice` : ''}${bypassWaterMl > 0 ? ` + ${bypassWaterMl} mL bypass` : ''})`,
      detail: isSynthesizedCardless
        ? `Cardless AI Roastmaster recipe tuned for ${beanDisplay} across ${pourScheduleSummary}.`
        : `Executes xBloom card ${sanitizeXid(card.xid, 'XBCARD')} across ${pourScheduleSummary}.`,
      deltaSummary: `1:${ratio}`,
      evidenceTier: card.evidenceTier ?? 'physics_model',
    },
    {
      factor: '48mm Conical Step & Burr RPM',
      summary: grinderSettingLabel,
      detail: useBuiltInGrinder
        ? (card.rpmReason || `${rpm} RPM rotational speed paired with Step ${grindStep} (~${grindUm} µm).`).replace(/—/g, '-')
        : `Built-in grinder disabled on card; dose ${doseG}g pre-ground near ${grindUm} µm.`,
      deltaSummary: `~${grindUm} µm`,
      evidenceTier: 'craft_convention',
    },
    {
      factor: hasSamoRt
        ? 'Samo Room-Temp Bloom'
        : hasThermalStepDown
          ? 'Staged Thermal Step-Down'
          : 'Instant-Heater Nozzle Temp',
      summary: hasSamoRt
        ? `RT (~22°C) bloom -> ${formatXBloomStageTempText(hotStages[0]?.tempC ?? 93, primaryTempC, unit)} extraction`
        : hasThermalStepDown
          ? `Steps down ${Math.max(...stageTempsC)}°C -> ${Math.min(...stageTempsC)}°C across pours`
          : `Regulated ${formatXBloomStageTempText(sanitizedPours[0]!.tempC, cappedTempC, unit)} nozzle stream`,
      detail: hasSamoRt
        ? 'Unheated first-stage wetting traps volatile monoterpenes and fruity esters before hot extraction stages begin (Smrke & Yeretzian, ZHAW).'
        : hasThermalStepDown
          ? 'Cooler late-stage pours curb bitter phenolic and astringent tail extraction once desirable acids and sugars have dissolved.'
          : 'Proportional inline heater maintains target brew water temperature directly above the coffee bed.',
      evidenceTier: hasSamoRt ? 'peer_reviewed' : 'physics_model',
    },
  ];

  const minReservoirMl = Math.max(250, Math.ceil((pourWaterTotalMl + 45) / 10) * 10);
  const prepTip = `${carafeIceG > 0 ? `Place ${carafeIceG}g ice in carafe, check` : 'Check'} xBloom water tank (>= ${minReservoirMl} mL), seat ${dripperLabel}${cupType === 'xpod' ? '' : ' with rinsed filter'}, and load ${doseG}g ${useBuiltInGrinder ? 'whole beans into hopper' : 'pre-ground coffee'}.`;

  const mergedWarnings = [
    ...baseRecipe.warnings,
    ...(Array.isArray(card.warnings) ? card.warnings : []),
  ]
    .map((w) => w.replace(/—/g, '-'))
    .filter((w, i, arr) => Boolean(w) && arr.indexOf(w) === i);

  const firstStage = sanitizedPours[0]!;
  const bloomDurationS =
    Math.max(1, Math.round(firstStage.volumeMl / firstStage.flowRateMlPerS)) +
    firstStage.pauseS;

  return {
    ...baseRecipe,
    methodId,
    techniqueId,
    doseG,
    waterG: totalWaterG,
    hotWaterG,
    iceG: carafeIceG,
    ratio,
    expectedYieldG,
    kettleFill: null,
    tempC: cappedTempC,
    tempF: cappedTempF,
    predictedSlurryTempC,
    predictedSlurryTempF,
    wasBoilCapped,
    grindUm,
    grinderId: 'xbloom-omni',
    grinderName:
      model === 'original'
        ? 'xBloom Original Grinder (1-30)'
        : 'xBloom Studio / Omni Grinder (1-80)',
    grinderSetting: grindStep,
    grinderSettingLabel,
    grindTextureAnalogy: describeGrindKitchenTexture(grindUm),
    bloomWaterG: firstStage.volumeMl,
    bloomTimeS: bloomDurationS,
    totalTimeS: cursorS,
    prepTip,
    steps,
    predictedTdsPct,
    predictedEyPct: predictedEyBeveragePct,
    predictedEyBeveragePct,
    predictedEyTotalWaterPct: predictedEyBeveragePct,
    eyBasis: 'beverage',
    eyBasisLabel: 'Cup Beverage',
    extractionZone,
    strengthZone,
    effectiveFilterMedium: cupType === 'other' ? 'paper_cone' : 'paper_flat',
    agitationLevel,
    scienceWhy: isSynthesizedCardless
      ? `Cardless AI Roastmaster recipe tuned for ${beanDisplay}: ${grinderSettingLabel} across ${sanitizedPours.length} precision stages targeting ${predictedEyBeveragePct}% EY.`
      : `xBloom card ${sanitizeXid(card.xid, 'XBCARD')} (${grinderSettingLabel}) across ${sanitizedPours.length} stages targeting ${predictedEyBeveragePct}% EY.`,
    reasons,
    warnings: mergedWarnings,
  };
}

/**
 * Parse an xBloom card (JSON string/object, Cloud `recipeVo` / `data.recipeVo`,
 * `https://share-h5.xbloom.com/?id=...` share link, app summary text,
 * `XBRecipeWriterPlus` JSON, NFC `Uint8Array` / `number[]`, or ISO-15693 hex dump)
 * into an `XBloomRecipeCard`, a `CoffeeBag`, and an executable BeanTelligence `BrewRecipe`.
 */
export function parseXBloomCardToCoffeeAndRecipe(
  input: string | Record<string, unknown> | Uint8Array | readonly number[],
  options: {
    methodOverride?: BrewMethodId;
    brewDate?: string;
    tempUnit?: TempUnit;
  } = {},
): ParsedXBloomImport {
  let card: XBloomRecipeCard;

  if (input instanceof Uint8Array || Array.isArray(input)) {
    card = decodeXBloomNfcPayload(input as ArrayLike<number>);
  } else if (typeof input === 'string') {
    card = parseXBloomStringInput(input);
  } else {
    card = normalizeImportedCardObject(input as Record<string, unknown>);
  }

  const coffee = inferCoffeeFromXBloomCard(card);
  const recipe = buildBrewRecipeFromXBloomCard(
    card,
    coffee,
    options.tempUnit,
    options,
  );

  // Keep unused fToC reference clean if needed? No — remove unused fToC import!
  return { card, coffee, recipe };
}

// ---------------------------------------------------------------------------
// 7. Closed-Loop xBloom Dial-In Advisor (`diagnoseXBloomDialIn`)
// ---------------------------------------------------------------------------

export interface XBloomDialInDiagnosis {
  symptom: DialInSymptomId;
  summary: string;
  grindStepDelta: number;
  rpmDelta: number;
  tempDeltaC: number;
  flowDeltaMlPerS: number;
  nextCard: XBloomRecipeCard;
  evidenceTier: EvidenceTier;
}

/**
 * Translate a cup tasting symptom into hardware-accurate xBloom Studio/Original
 * step, RPM, nozzle temperature, flow-rate, and shaker agitation adjustments.
 */
export function diagnoseXBloomDialIn(
  symptom: DialInSymptomId,
  card: XBloomRecipeCard,
): XBloomDialInDiagnosis {
  let grindStepDelta = 0;
  let rpmDelta = 0;
  let tempDeltaC = 0;
  let flowDeltaMlPerS = 0;
  let ratioWaterDeltaMl = 0;
  let disableTailAgitation = false;
  let enableBloomAgitation = false;
  let summary = '';
  let evidenceTier: EvidenceTier = 'physics_model';

  const maxGrind = card.model === 'studio' ? 80 : 30;
  const stepScale = card.model === 'studio' ? 1 : 0.4;

  switch (symptom) {
    case 'great':
      summary = 'Cup is dialed in. Save this xBloom card or write it to an NFC tag.';
      evidenceTier = 'empirical_personal';
      break;
    case 'sour':
      grindStepDelta = -Math.max(1, Math.round(3 * stepScale));
      tempDeltaC = 2;
      enableBloomAgitation = card.cupType !== 'other';
      summary =
        'Under-extracted acidity: moved finer by 3 steps and raised nozzle temperature +2°C to boost extraction yield.';
      break;
    case 'bitter':
      grindStepDelta = Math.max(1, Math.round(3 * stepScale));
      tempDeltaC = -2;
      disableTailAgitation = true;
      summary =
        'Over-extracted bitterness: coarsened grind by 3 steps, lowered nozzle temperature -2°C, and calmed late agitation.';
      break;
    case 'astringent':
      grindStepDelta = Math.max(1, Math.round(3 * stepScale));
      rpmDelta = -10;
      flowDeltaMlPerS = -0.2;
      disableTailAgitation = true;
      summary =
        'Dry astringency from channeling/fines: coarsened 3 steps, slowed burr speed -10 RPM, and softened spout flow rate.';
      break;
    case 'choked':
      grindStepDelta = Math.max(2, Math.round(5 * stepScale));
      rpmDelta = -10;
      disableTailAgitation = true;
      summary =
        'Stalled dripper bed: coarsened 5 steps, slowed burr motor -10 RPM to cut ultra-fines, and disabled post-bloom shaking.';
      break;
    case 'thin':
      grindStepDelta = -Math.max(1, Math.round(2 * stepScale));
      ratioWaterDeltaMl = -Math.round(card.doseG * 1.0);
      rpmDelta = 10;
      summary =
        'Thin body: tightened water volume by 1 ratio point, moved 2 steps finer, and nudged RPM +10 for fuller texture.';
      break;
    case 'strong':
      ratioWaterDeltaMl = Math.round(card.doseG * 1.0);
      grindStepDelta = Math.max(1, Math.round(2 * stepScale));
      summary =
        'Too concentrated: added 1 ratio point of pour water and coarsened 2 steps so strength opens up cleanly.';
      break;
    case 'hollow':
      grindStepDelta = -Math.max(1, Math.round(2 * stepScale));
      enableBloomAgitation = card.cupType !== 'other';
      flowDeltaMlPerS = 0.2;
      summary =
        'Hollow middle: moved 2 steps finer and enabled bloom bed wetting agitation to eliminate dry bypass channels.';
      break;
    case 'muted':
      rpmDelta = -10;
      tempDeltaC = 1;
      summary =
        'Muted aromatics: slowed burr speed -10 RPM for a cleaner unimodal grind and nudged temperature +1°C.';
      evidenceTier = 'craft_convention';
      break;
    case 'muddy':
      grindStepDelta = Math.max(1, Math.round(3 * stepScale));
      rpmDelta = -10;
      disableTailAgitation = true;
      summary =
        'Muddy cup texture: slowed burr speed -10 RPM and coarsened 3 steps to reduce suspended fines.';
      break;
    case 'burnt':
      tempDeltaC = -4;
      grindStepDelta = Math.max(1, Math.round(3 * stepScale));
      summary =
        'Roasty/burnt finish: dropped nozzle temperature -4°C and coarsened 3 steps to leave harsh roast phenols behind.';
      break;
    case 'uneven':
      enableBloomAgitation = card.cupType !== 'other';
      flowDeltaMlPerS = -0.2;
      summary =
        'Uneven bed extraction: slowed spout flow for gentler laminar saturation and enabled post-bloom bed leveling.';
      break;
    case 'gassy':
      summary =
        'Fresh CO2 bloom resistance: extended Pour 1 bloom pause by +15s so trapped gas escapes before main pours.';
      break;
    default:
      summary =
        'Kept core xBloom parameters steady; check bean freshness or mineral water alkalinity.';
      evidenceTier = 'craft_convention';
      break;
  }

  const nextGrindSize =
    card.useBuiltInGrinder && card.grindSize !== null
      ? clamp(card.grindSize + grindStepDelta, 1, maxGrind)
      : card.grindSize;
  const nextRpm =
    card.model === 'studio'
      ? snapXBloomRpm(card.rpm + rpmDelta)
      : card.rpm;

  const nextTotalWaterMl = Math.max(
    card.doseG * 4,
    card.totalWaterMl + ratioWaterDeltaMl,
  );
  const nextVolumes = apportionIntegerPourVolumes(
    card.pours.map((p) => p.volumeMl),
    nextTotalWaterMl,
  );

  const nextPours: XBloomPourStage[] = card.pours.map((p, idx) => {
    const vol = nextVolumes[idx]!;
    const nextTempC: number | XBloomSpecialTemp =
      typeof p.tempC === 'number'
        ? clamp(p.tempC + tempDeltaC, 40, 95)
        : p.tempC;
    const nextFlow =
      card.model === 'studio'
        ? round1(clamp(p.flowRateMlPerS + flowDeltaMlPerS, 3.0, 3.5))
        : p.flowRateMlPerS;
    let nextAg = p.agitation;
    if (card.cupType === 'other') {
      nextAg = 'none';
    } else if (idx === 0 && enableBloomAgitation) {
      nextAg = 'after';
    } else if (idx > 0 && disableTailAgitation) {
      nextAg = 'none';
    }
    const nextPause =
      idx === 0 && symptom === 'gassy'
        ? clamp(p.pauseS + 15, 0, 255)
        : p.pauseS;

    return {
      ...p,
      volumeMl: vol,
      tempC: nextTempC,
      effectiveTempC: resolveEffectiveTempC(nextTempC),
      flowRateMlPerS: nextFlow,
      pauseS: nextPause,
      agitation: nextAg,
      hardwareAgitationMask: agitationToHardwareMask(nextAg),
      firmwareSubPacketsMl: splitVolumeIntoFirmwareSubPackets(vol),
    };
  });

  const nextPredictedMicrons =
    nextGrindSize !== null
      ? card.model === 'studio'
        ? grinderSettingToMicrons('xbloom-omni', nextGrindSize)
        : originalStepToMicrons(nextGrindSize)
      : card.predictedMicrons;

  const nextCard: XBloomRecipeCard = {
    ...card,
    totalWaterMl: nextTotalWaterMl,
    ratio: round1((nextTotalWaterMl + card.carafeIceG) / card.doseG),
    grindSize: nextGrindSize,
    predictedMicrons: nextPredictedMicrons,
    rpm: nextRpm,
    pours: nextPours,
  };

  return {
    symptom,
    summary,
    grindStepDelta:
      nextGrindSize !== null && card.grindSize !== null
        ? nextGrindSize - card.grindSize
        : 0,
    rpmDelta: nextRpm - card.rpm,
    tempDeltaC,
    flowDeltaMlPerS,
    nextCard,
    evidenceTier,
  };
}
