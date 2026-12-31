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
  BrewMethodId,
  BrewRecipe,
  CoffeeBag,
  DialInSymptomId,
  EvidenceTier,
  PourStep,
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
import { cToF, synthesizeBrewRecipe } from '../physics/brewEngine';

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

/**
 * Convert any BeanTelligence `BrewRecipe` + `CoffeeBag` into a hardware-bounded
 * `XBloomRecipeCard` with exact integer pour conservation and dripper safety locks.
 */
export function synthesizeXBloomCardFromRecipe(
  recipe: BrewRecipe,
  coffee: Partial<CoffeeBag> = {},
  options: SynthesizeXBloomOptions = {},
): XBloomRecipeCard {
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

  // Base nozzle temperature (xBloom heater maxes at 95°C unless 'BP' boil mode is explicitly chosen)
  const baseNozzleTempC =
    recipe.tempC >= 98.5 ? ('BP' as const) : clamp(Math.round(recipe.tempC), 40, 95);
  if (recipe.tempC > 95 && recipe.tempC < 98.5) {
    notes.push(
      'xBloom proportional heater regulates numbered steps up to 95°C (use BP boil setting only for full ~100°C).',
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
      tempC = clamp(baseNozzleTempC - 2, 40, 95);
    } else {
      tempC = baseNozzleTempC;
    }
    const effectiveTempC = resolveEffectiveTempC(tempC);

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

  return {
    id: `xbloom-${xid.toLowerCase()}-${clampedDose}g-${totalWaterMl}ml`,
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
// 6. Bidirectional Parser: xBloom JSON / Cloud `recipeVo` / NFC -> Coffee & BrewRecipe
// ---------------------------------------------------------------------------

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

  // Case B: Official xBloom Cloud API `recipeVo` payload (`XBloomRecipe.ts` schema)
  if (obj['recipeVo'] && typeof obj['recipeVo'] === 'object') {
    const vo = obj['recipeVo'] as Record<string, unknown>;
    const podsVo =
      vo['podsVo'] && typeof vo['podsVo'] === 'object'
        ? (vo['podsVo'] as Record<string, unknown>)
        : undefined;
    const doseG = clamp(Math.round(Number(vo['dose'] ?? 15) || 15), 5, 30);
    const rawCup = Number(vo['cupType'] ?? 2);
    const cupType: XBloomCupType =
      rawCup === 1 ? 'xpod' : rawCup === 3 ? 'other' : 'omni_dripper_2';
    const isSetGrinder = Number(vo['isSetGrinderSize'] ?? 1);
    const rawGrind = Number(vo['grinderSize'] ?? 81);
    const useBuiltInGrinder = isSetGrinder !== 2 && rawGrind !== 81 && rawGrind >= 1;
    const grindSize = useBuiltInGrinder ? clamp(Math.round(rawGrind), 1, 80) : null;
    const rpm = snapXBloomRpm(Number(vo['rpm'] ?? 90) || 90);
    const rawList = Array.isArray(vo['pourList'])
      ? (vo['pourList'] as Array<Record<string, unknown>>)
      : [];

    const pours: XBloomPourStage[] = rawList.map((pd, idx) => {
      const vol = Math.max(1, Math.round(Number(pd['volume'] ?? 50) || 50));
      const tNum = Number(pd['temperature'] ?? 93) || 93;
      const tempC: number | XBloomSpecialTemp =
        tNum <= 30 ? 'RT' : tNum >= 99 ? 'BP' : clamp(Math.round(tNum), 40, 95);
      // Cloud pattern codes: 1 = Centered, 2 = Spiral, 3 = Circular
      const cloudPat = Number(pd['pattern'] ?? 2);
      const pattern: XBloomPourPattern =
        cloudPat === 1 ? 'center' : cloudPat === 2 ? 'spiral' : 'circular';
      const vibBefore = Number(pd['isEnableVibrationBefore'] ?? 0) === 1;
      const vibAfter = Number(pd['isEnableVibrationAfter'] ?? 0) === 1;
      let agitation: XBloomAgitationMode = 'none';
      if (cupType !== 'other') {
        if (vibBefore && vibAfter) agitation = 'both';
        else if (vibBefore) agitation = 'before';
        else if (vibAfter) agitation = 'after';
      }
      const flow = round1(clamp(Number(pd['flowRate'] ?? 3.3) || 3.3, 3.0, 3.5));
      const pauseS = clamp(Math.round(Number(pd['pausing'] ?? 15) || 0), 0, 360);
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
        : Math.round(doseG * (Number(vo['grandWater'] ?? 16) || 16));

    return {
      id: `xbloom-cloud-${sanitizeXid(String(podsVo?.['id'] ?? 'CLOUD'), 'CLOUD').toLowerCase()}`,
      xid: sanitizeXid(String(podsVo?.['id'] ?? 'CLOUD'), 'CLOUD'),
      title: String(vo['theName'] ?? 'xBloom Cloud Recipe'),
      subtitle:
        typeof podsVo?.['subtitle'] === 'string' ? podsVo['subtitle'] : undefined,
      model: 'studio',
      cupType,
      doseG,
      totalWaterMl,
      carafeIceG: 0,
      ratio: round1(totalWaterMl / doseG),
      useBuiltInGrinder,
      grindSize,
      predictedMicrons:
        grindSize !== null ? grinderSettingToMicrons('xbloom-omni', grindSize) : null,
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

/**
 * Parse an xBloom card (JSON string/object, Cloud `recipeVo`, `XBRecipeWriterPlus` JSON,
 * NFC `Uint8Array` / `number[]`, or hex string) into an `XBloomRecipeCard`, a `CoffeeBag`,
 * and an executable BeanTelligence `BrewRecipe` (`kalita` flat-bottom for Omni/xPod, `v60` for Other).
 */
export function parseXBloomCardToCoffeeAndRecipe(
  input: string | Record<string, unknown> | Uint8Array | readonly number[],
  options: { methodOverride?: BrewMethodId; brewDate?: string } = {},
): ParsedXBloomImport {
  let card: XBloomRecipeCard;

  if (input instanceof Uint8Array || Array.isArray(input)) {
    card = decodeXBloomNfcPayload(input as ArrayLike<number>);
  } else if (typeof input === 'string') {
    const trimmed = input.trim();
    if (trimmed.startsWith('{')) {
      card = normalizeImportedCardObject(
        JSON.parse(trimmed) as Record<string, unknown>,
      );
    } else {
      card = decodeXBloomNfcPayload(hexToBytes(trimmed));
    }
  } else {
    card = normalizeImportedCardObject(input as Record<string, unknown>);
  }

  const titleParts = card.title
    .replace(/\s*\(xBloom\)\s*$/i, '')
    .split(/\s*(?:\||-)\s*/);
  const roaster = titleParts.length >= 2 ? titleParts[0]!.trim() : 'xBloom';
  const name =
    titleParts.length >= 2
      ? titleParts.slice(1).join(' - ').trim()
      : card.title.trim() || 'xBloom Pod Lot';

  const coffee: CoffeeBag = {
    id: `coffee-${card.id}`,
    coffeeId: `coffee-${card.id}`,
    roaster,
    name,
    origin: '',
    species: 'arabica',
    blend: false,
    roastLevel:
      card.pours[0] && card.pours[0].effectiveTempC <= 88
        ? 'medium_dark'
        : card.pours[0] && card.pours[0].effectiveTempC >= 93
          ? 'light'
          : 'medium_light',
    process: 'washed',
    decaf: card.rpm <= 60,
    elevationClass: 'high',
    bagNotes: card.subtitle
      ? card.subtitle
          .split(/[,;/|]+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
    bagNotesRaw: card.subtitle,
  };

  // Omni Dripper 2 and xPods are flat-bottom percolators ('kalita' geometry); 'other' defaults to 'v60'
  const methodId: BrewMethodId =
    options.methodOverride ?? (card.cupType === 'other' ? 'v60' : 'kalita');
  const techniqueId = card.carafeIceG > 0 ? 'flash' : 'pulse';

  const baseRecipe = synthesizeBrewRecipe({
    coffee,
    methodId,
    techniqueId,
    grinderId: 'xbloom-omni',
    targetDoseG: card.doseG,
    targetWaterG: card.totalWaterMl + card.carafeIceG,
    brewDate: options.brewDate ?? '2026-12-30',
  });

  // Override steps, grind, and temperature to reflect the exact xBloom card stages!
  const primaryTempC =
    card.pours.find((p) => p.tempC !== 'RT')?.effectiveTempC ??
    card.pours[0]?.effectiveTempC ??
    93;
  const primaryTempF = Math.round(cToF(primaryTempC));

  let cursorS = 0;
  let cumWater = 0;
  const steps: PourStep[] = [];
  if (card.carafeIceG > 0) {
    cumWater += card.carafeIceG;
    steps.push({
      index: 1,
      kind: 'ice',
      label: 'Carafe Ice',
      instruction: `Add ${card.carafeIceG}g ice to the carafe beneath the dripper.`,
      startTimeS: 0,
      endTimeS: 0,
      pourWaterG: card.carafeIceG,
      cumulativeWaterG: cumWater,
      isIceStep: true,
    });
  }

  card.pours.forEach((p, idx) => {
    const pourDur = Math.max(3, Math.round(p.volumeMl / p.flowRateMlPerS));
    const endS = cursorS + pourDur + p.pauseS;
    cumWater += p.volumeMl;
    const tempText =
      p.tempC === 'RT'
        ? 'Room-Temp (~22°C)'
        : p.tempC === 'BP'
          ? 'Boiling (~100°C)'
          : `${p.effectiveTempC}°C`;
    steps.push({
      index: steps.length + 1,
      kind: idx === 0 ? 'bloom' : 'pour',
      label: p.label,
      instruction: `${p.pattern.charAt(0).toUpperCase() + p.pattern.slice(1)} pour ${p.volumeMl} mL at ${tempText} (${p.flowRateMlPerS} mL/s), pause ${p.pauseS}s.`,
      startTimeS: cursorS,
      endTimeS: endS,
      pourWaterG: p.volumeMl,
      cumulativeWaterG: cumWater,
      flowRateGps: p.flowRateMlPerS,
      agitationCue:
        p.agitation !== 'none' ? `Cradle shake (${p.agitation})` : undefined,
    });
    cursorS = endS;
  });

  const grindUm = card.predictedMicrons ?? baseRecipe.grindUm;
  const grindStep = card.grindSize ?? baseRecipe.grinderSetting;

  const recipe: BrewRecipe = {
    ...baseRecipe,
    doseG: card.doseG,
    waterG: card.totalWaterMl + card.carafeIceG,
    hotWaterG: card.totalWaterMl,
    iceG: card.carafeIceG,
    ratio: card.ratio,
    tempC: primaryTempC,
    tempF: primaryTempF,
    grindUm,
    grinderId: 'xbloom-omni',
    grinderName: 'xBloom Studio / Omni Grinder (1-80)',
    grinderSetting: grindStep,
    grinderSettingLabel: card.useBuiltInGrinder
      ? `Step ${grindStep} (${card.rpm} RPM)`
      : `Pre-Ground (~${grindUm} um)`,
    bloomWaterG: card.pours[0]?.volumeMl ?? baseRecipe.bloomWaterG,
    bloomTimeS:
      card.pours[0] !== undefined
        ? Math.round(
            card.pours[0].volumeMl / card.pours[0].flowRateMlPerS +
              card.pours[0].pauseS,
          )
        : baseRecipe.bloomTimeS,
    totalTimeS: Math.max(cursorS, card.estimatedTotalTimeS),
    steps,
  };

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
