/**
 * Peer-Reviewed Coffee Extraction Physics & Recipe Synthesis Engine.
 *
 * Scientific Grounding:
 *   - UC Davis Coffee Center (Batali, Cotter, Guinard, Ristenpart 2020–2022):
 *       Roast solubility ceilings, independent TDS (strength) vs EY% sensory axes.
 *   - Liang et al. (2021, Scientific Reports):
 *       Percolation beverage-weight EY vs. full-immersion total-water EY accounting
 *       + decaf porous fines & lower total extractable mass.
 *   - Smrke et al. (2018, 2024):
 *       Exponential CO2 degassing decay post-roast -> dynamic bloom water & duration.
 *   - Jonathan Gagné (*The Physics of Filter Coffee*, 2020):
 *       Liquid retention ratios (LRR ~1.8–2.1 g/g), Darcy bed permeability, fines migration.
 *   - International Standard Atmosphere (ISA) + Clausius-Clapeyron Equation:
 *       Exact barometric boiling-point cap at brewing altitude with automatic grind compensation.
 *   - Tetsu Kasuya 4:6 Pulse Method (craft convention, clearly tagged).
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports.
 */

import type {
  BrewAdaptationSummary,
  BrewMethodId,
  BrewRecipe,
  BrewRecipeRequest,
  BrewTechniqueId,
  Co2FreshnessStage,
  CoffeeBag,
  ExperienceLevel,
  ImmersionEyBasis,
  LegacyRecordMethodId,
  PourPhaseKind,
  PourStep,
  Pulse46Options,
  RecipeReason,
  TastingRecord,
  UserGrinderCalibration,
  WaterProfile,
  WaterProfileKey,
} from '../contracts';
import { diagnoseBrew } from '../cupping/dialIn';
import { learnPreferences } from '../cupping/preferences';
import {
  findGrinderByNameOrId,
  formatGrinderSetting,
  getGrinderProfile,
  grinderSettingToMicrons,
  micronsToGrinderSetting,
  parseGrinderSettingLabel,
  predictOmniOpticalD50Um,
} from '../gear/grinders';
import { getBrewMethod, isSupportedBrewMethodId } from '../gear/methods';
import { isTechniqueCompatible } from '../gear/techniques';
import {
  classifyElevationMeters,
  normalizeCoffeeIdentityKey,
} from '../storage/schema';

// ---------------------------------------------------------------------------
// 1. Water Chemistry Profiles (Hendon / Colonna-Dashwood GH & KH Buffering)
// ---------------------------------------------------------------------------

export const WATER_PROFILES: Record<WaterProfileKey, WaterProfile> = {
  sca_ideal: {
    key: 'sca_ideal',
    name: 'SCA Ideal Target',
    ghPpm: 68,
    khPpm: 40,
    tdsPpm: 120,
    description: 'Balanced magnesium/calcium hardness with moderate 40 ppm alkalinity buffer.',
  },
  third_wave_light: {
    key: 'third_wave_light',
    name: 'Light Roast Specialty Water',
    ghPpm: 65,
    khPpm: 25,
    tdsPpm: 110,
    description: 'Lower alkalinity (25 ppm KH) lets crisp floral and citrus acids shine.',
  },
  soft: {
    key: 'soft',
    name: 'Soft / Low-Mineral Water',
    ghPpm: 22,
    khPpm: 15,
    tdsPpm: 45,
    description: 'Very soft water highlights bright acidity but can taste sharp or hollow without finer extraction.',
  },
  filtered: {
    key: 'filtered',
    name: 'Carbon-Filtered Tap',
    ghPpm: 80,
    khPpm: 48,
    tdsPpm: 140,
    description: 'Clean chlorine-free tap water with balanced everyday mineral buffering.',
  },
  tap_hard: {
    key: 'tap_hard',
    name: 'Hard / High-Alkalinity Tap',
    ghPpm: 165,
    khPpm: 110,
    tdsPpm: 260,
    description: 'High bicarbonate buffers organic acids heavily—can mute fruity light roasts.',
  },
  distilled_remin: {
    key: 'distilled_remin',
    name: 'Remineralized RO / Distilled',
    ghPpm: 70,
    khPpm: 35,
    tdsPpm: 115,
    description: 'Precision mineral packets in RO/distilled water for repeatable extraction.',
  },
  custom: {
    key: 'custom',
    name: 'Custom Water Profile',
    ghPpm: 68,
    khPpm: 40,
    tdsPpm: 120,
    description: 'User-specified GH and KH mineral targets.',
  },
};

export function getWaterProfile(key?: WaterProfileKey | string): WaterProfile {
  if (key && Object.prototype.hasOwnProperty.call(WATER_PROFILES, key)) {
    return WATER_PROFILES[key as WaterProfileKey];
  }
  return WATER_PROFILES.sca_ideal;
}

// ---------------------------------------------------------------------------
// 2. Core Physics Functions (Altitude Boiling Cap, EY Accounting, Brix->TDS, CO2)
// ---------------------------------------------------------------------------

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function fToC(f: number): number {
  return Number((((f - 32) * 5) / 9).toFixed(1));
}

export function cToF(c: number): number {
  return Number(((c * 9) / 5 + 32).toFixed(1));
}

/**
 * Format any brew duration cleanly for humans:
 *   - `>= 3600s` (e.g., Cold Brew 15h = 54,000s) -> `"15h"` or `"15h 30m"` (NEVER `"900:00"`!)
 *   - `< 3600s` -> `"M:SS"` (e.g., `"0:29"`, `"3:10"`, `"7:00"`)
 */
export function formatBrewDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '0:00';
  }
  const rounded = Math.round(totalSeconds);
  if (rounded >= 3600) {
    const hours = Math.floor(rounded / 3600);
    const remMins = Math.round((rounded % 3600) / 60);
    if (remMins === 60) {
      return `${hours + 1}h`;
    }
    return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  }
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Exact water boiling point (°C) at altitude (meters) via ISA troposphere pressure
 * + Clausius-Clapeyron enthalpy of vaporization (ΔH_vap = 40,650 J/mol).
 */
export function boilingPointAtAltitudeC(altitudeM: number): number {
  const h = clamp(Number.isFinite(altitudeM) ? altitudeM : 0, -400, 6000);
  const pressureRatio = Math.pow(1 - 2.25577e-5 * h, 5.25588);
  const invT = 1 / 373.15 - (8.31446 / 40650) * Math.log(pressureRatio);
  const boilC = 1 / invT - 273.15;
  return Number(boilC.toFixed(1));
}

export function boilingPointAtAltitudeF(altitudeFt: number): number {
  const hMeters = (Number.isFinite(altitudeFt) ? altitudeFt : 0) * 0.3048;
  return cToF(boilingPointAtAltitudeC(hMeters));
}

/**
 * Standard optical sucrose Brix -> coffee TDS% approximation (craft/empirical ~0.85x).
 */
export function brixToTds(brix: number): number {
  if (!Number.isFinite(brix) || brix <= 0) return 0;
  return Number((brix * 0.85).toFixed(3));
}

export interface ExtractionYieldInput {
  methodId: BrewMethodId;
  doseG: number;
  waterG: number;
  beverageOutG?: number;
  tdsPct: number;
  basis?: ImmersionEyBasis;
}

export interface ExtractionYieldResult {
  eyPct: number;
  eyBeveragePct: number;
  eyTotalWaterPct: number;
  basis: ImmersionEyBasis;
  eyBasisLabel: 'Liang Total-Water' | 'Cup Beverage';
  expectedBeverageOutG: number;
}

/**
 * Compute coffee Extraction Yield (EY%) with strict separation between:
 *   - Percolation / Pressure beverage-weight EY = TDS% * M_beverage / M_dose
 *   - Liang et al. (2021, Scientific Reports, Eq. 4) full-immersion total-water EY:
 *       E_Liang = [TDS / (1 - TDS)] * (M_water / M_dose)
 * Never conflates percolation EY with total-water immersion EY, and never applies
 * uniform-concentration total-water math to pressurized espresso pucks.
 */
export function computeExtractionYield(
  input: ExtractionYieldInput,
): ExtractionYieldResult {
  const safeMethodId: BrewMethodId = isSupportedBrewMethodId(input.methodId)
    ? input.methodId
    : 'v60';
  const method = getBrewMethod(safeMethodId);
  const doseG = Math.max(0.1, Number.isFinite(input.doseG) ? input.doseG : method.defaultDoseG);
  const waterG = Math.max(1, Number.isFinite(input.waterG) ? input.waterG : method.defaultWaterG);
  const tdsPct = Math.max(0, Number.isFinite(input.tdsPct) ? input.tdsPct : 0);

  const isEspresso = safeMethodId === 'espresso';
  const expectedBeverageOutG = isEspresso
    ? Number((input.beverageOutG ?? waterG).toFixed(1))
    : Number(
        Math.max(
          waterG * 0.4,
          input.beverageOutG ?? waterG - doseG * method.retentionRatio,
        ).toFixed(1),
      );

  const eyBeveragePct = Number(((tdsPct * expectedBeverageOutG) / doseG).toFixed(2));

  // Exact Liang et al. (2021) Eq. 4 applies ONLY to immersion & hybrid regimes where
  // retained liquid equilibrates near cup TDS; percolation & espresso strictly use beverage-mass EY!
  const tdsFrac = clamp(tdsPct / 100, 0, 0.45);
  const isImmersionOrHybrid =
    method.extractionPhysics === 'immersion' || method.extractionPhysics === 'hybrid';
  const eyTotalWaterPct = isImmersionOrHybrid
    ? Number(
        (((tdsFrac / Math.max(0.5, 1 - tdsFrac)) * (waterG / doseG)) * 100).toFixed(2),
      )
    : eyBeveragePct;

  const requestedBasis: ImmersionEyBasis = input.basis ?? 'liang';
  const effectiveBasis: ImmersionEyBasis = isImmersionOrHybrid
    ? requestedBasis
    : 'beverage';

  const eyPct =
    effectiveBasis === 'liang' && method.extractionPhysics === 'immersion'
      ? eyTotalWaterPct
      : effectiveBasis === 'liang' && method.extractionPhysics === 'hybrid'
        ? Number((eyBeveragePct * 0.55 + eyTotalWaterPct * 0.45).toFixed(2))
        : eyBeveragePct;

  return {
    eyPct,
    eyBeveragePct,
    eyTotalWaterPct,
    basis: effectiveBasis,
    eyBasisLabel: effectiveBasis === 'liang' ? 'Liang Total-Water' : 'Cup Beverage',
    expectedBeverageOutG,
  };
}

/**
 * Compute Smrke et al. (2018/2024) CO2 freshness stage & dynamic bloom calibration
 * from roast date, optional brew date, and optional cryo-freeze offset days.
 */
export function computeCo2Freshness(
  roastDate?: string,
  brewDate?: string,
  isFrozen?: boolean,
  freezeDaysOffset?: number,
): {
  days: number | null;
  stage: Co2FreshnessStage;
  bloomMultiplier: number;
  bloomTimeS: number;
  grindDeltaUm: number;
  ratioDelta: number;
} {
  if (!roastDate || !/^\d{4}-\d{2}-\d{2}/.test(roastDate)) {
    return {
      days: null,
      stage: 'unknown',
      bloomMultiplier: 2.2,
      bloomTimeS: 38,
      grindDeltaUm: 0,
      ratioDelta: 0,
    };
  }

  const roastMs = Date.parse(roastDate.slice(0, 10) + 'T00:00:00Z');
  const brewIso =
    brewDate && /^\d{4}-\d{2}-\d{2}/.test(brewDate)
      ? brewDate.slice(0, 10)
      : new Date().toISOString().slice(0, 10);
  const brewMs = Date.parse(brewIso + 'T00:00:00Z');

  if (!Number.isFinite(roastMs) || !Number.isFinite(brewMs)) {
    return {
      days: null,
      stage: 'unknown',
      bloomMultiplier: 2.2,
      bloomTimeS: 38,
      grindDeltaUm: 0,
      ratioDelta: 0,
    };
  }

  const rawDays = Math.max(0, Math.round((brewMs - roastMs) / 86_400_000));
  const frozenCredit =
    isFrozen && freezeDaysOffset && Number.isFinite(freezeDaysOffset)
      ? Math.max(0, freezeDaysOffset)
      : 0;
  const effectiveDays = Math.max(0, rawDays - frozenCredit);

  if (effectiveDays <= 3) {
    return {
      days: effectiveDays,
      stage: 'peak_degas',
      bloomMultiplier: 3.0,
      bloomTimeS: 55,
      grindDeltaUm: 20,
      ratioDelta: 0,
    };
  }
  if (effectiveDays <= 7) {
    return {
      days: effectiveDays,
      stage: 'fresh',
      bloomMultiplier: 2.7,
      bloomTimeS: 45,
      grindDeltaUm: 10,
      ratioDelta: 0,
    };
  }
  if (effectiveDays <= 28) {
    return {
      days: effectiveDays,
      stage: 'prime',
      bloomMultiplier: 2.5,
      bloomTimeS: 40,
      grindDeltaUm: 0,
      ratioDelta: 0,
    };
  }
  if (effectiveDays <= 60) {
    return {
      days: effectiveDays,
      stage: 'mellow',
      bloomMultiplier: 2.3,
      bloomTimeS: 35,
      grindDeltaUm: -12,
      ratioDelta: -0.15,
    };
  }
  return {
    days: effectiveDays,
    stage: 'aged',
    bloomMultiplier: 2.2,
    bloomTimeS: 35,
    grindDeltaUm: -22,
    ratioDelta: -0.4,
  };
}

// ---------------------------------------------------------------------------
// 3. Timed PourStep[] Generators for ALL 14 Brew Methods x 4 Techniques
// ---------------------------------------------------------------------------

interface StepBuildParams {
  methodId: BrewMethodId;
  techniqueId: BrewTechniqueId;
  doseG: number;
  waterG: number;
  hotWaterG: number;
  iceG: number;
  expectedYieldG: number;
  bloomWaterG: number;
  bloomTimeS: number;
  totalTimeS: number;
  tempF: number;
  pulse46: Pulse46Options;
  gentleAgitation: boolean;
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function buildPourSteps(p: StepBuildParams): PourStep[] {
  const steps: PourStep[] = [];
  let idx = 0;
  const push = (step: Omit<PourStep, 'index'>) => {
    steps.push({ index: idx++, ...step });
  };

  // Optional prep/ice placement step for Flash Iced (strictly positive duration so t=0 starts on Step 1!)
  let timeOffset = 0;
  if (p.techniqueId === 'flash' && p.iceG > 0) {
    push({
      kind: 'ice',
      label: 'Load Carafe Ice',
      instruction: `Place ${r1(p.iceG)}g clean ice cubes directly into the server below your brewer and tare the scale.`,
      startTimeS: 0,
      endTimeS: 10,
      pourWaterG: 0,
      cumulativeWaterG: 0,
      isIceStep: true,
    });
    timeOffset = 10;
  }

  // Tetsu Kasuya 4:6 Pulse Pours (for v60, kalita, chemex)
  if (p.techniqueId === 'pulse') {
    const first40 = p.hotWaterG * 0.4;
    const rem60 = p.hotWaterG - first40;
    const p1Share =
      p.pulse46.balance === 'bright'
        ? 0.58
        : p.pulse46.balance === 'sweet'
          ? 0.42
          : 0.5;
    const pour1 = r1(first40 * p1Share);
    const pour2 = r1(first40 - pour1);
    const strengthCount =
      p.pulse46.strength === 'light'
        ? 2
        : p.pulse46.strength === 'strong'
          ? 4
          : 3;
    const pulseAmt = rem60 / strengthCount;

    let t = 0;
    let cum = 0;

    cum = r1(cum + pour1);
    push({
      kind: 'bloom',
      label: '4:6 Pour 1 (Acidity/Sweetness)',
      instruction: `Pour ${pour1}g evenly to saturate grounds (${p.pulse46.balance} balance split). Let bed nearly drain.`,
      startTimeS: t,
      endTimeS: t + 45,
      pourWaterG: pour1,
      cumulativeWaterG: cum,
      flowRateGps: r1(pour1 / 12),
      agitationCue: p.gentleAgitation ? 'Gentle center spiral' : 'Even spiral wet',
    });
    t += 45;

    cum = r1(cum + pour2);
    push({
      kind: 'pour',
      label: '4:6 Pour 2 (Finish First 40%)',
      instruction: `Pour ${pour2}g to reach ${cum}g (completes flavor-balance 40%). Wait until slurry drains.`,
      startTimeS: t,
      endTimeS: t + 45,
      pourWaterG: pour2,
      cumulativeWaterG: cum,
      flowRateGps: r1(pour2 / 12),
      agitationCue: 'Steady concentric spiral',
    });
    t += 45;

    const pulseDur = Math.max(30, Math.round(105 / strengthCount));
    for (let k = 1; k <= strengthCount; k++) {
      const amt = k === strengthCount ? r1(p.hotWaterG - cum) : r1(pulseAmt);
      cum = k === strengthCount ? r1(p.hotWaterG) : r1(cum + amt);
      push({
        kind: k === strengthCount ? 'drawdown' : 'pour',
        label: `4:6 Strength Pulse ${k}/${strengthCount}`,
        instruction:
          k === strengthCount
            ? `Final pulse of ${amt}g to ${cum}g, then let bed draw down cleanly.`
            : `Add ${amt}g pulse to ${cum}g and allow drawdown before next pulse.`,
        startTimeS: t,
        endTimeS: t + pulseDur,
        pourWaterG: amt,
        cumulativeWaterG: cum,
        flowRateGps: r1(amt / 12),
        agitationCue: k === strengthCount ? 'Light settling swirl' : 'Center-out spiral',
      });
      t += pulseDur;
    }

    return steps;
  }

  // Method-specific authentic step schedules for ALL 14 brewers
  switch (p.methodId) {
    case 'v60':
    case 'kalita':
    case 'chemex': {
      const bWater = Math.min(r1(p.bloomWaterG), r1(p.hotWaterG * 0.35));
      const rem = r1(p.hotWaterG - bWater);
      const midPour = r1(rem * 0.55);
      const finalPour = r1(p.hotWaterG - bWater - midPour);
      const t1 = p.bloomTimeS;
      const t2 = t1 + Math.round((p.totalTimeS - t1) * 0.35);
      const t3 = t1 + Math.round((p.totalTimeS - t1) * 0.68);

      const prepCue =
        p.methodId === 'chemex'
          ? 'Place the thick three-ply fold toward the pouring spout and rinse well first. '
          : p.methodId === 'kalita'
            ? 'Rinse the wave filter with hot water first to warm the flat bottom. '
            : 'Rinse the cone filter with hot water first and empty the server. ';

      push({
        kind: 'bloom',
        label: 'CO₂ Bloom',
        instruction: `${prepCue}Pour ${bWater}g in a gentle circular pour over ${p.doseG}g grounds until every dry spot is wet, then let trapped CO₂ bubble out.`,
        startTimeS: 0,
        endTimeS: t1,
        pourWaterG: bWater,
        cumulativeWaterG: bWater,
        flowRateGps: r1(bWater / 10),
        agitationCue: p.gentleAgitation ? 'Gentle wet — skip vigorous swirling' : 'Swirl gently 2 seconds to wet all grounds',
      });
      push({
        kind: 'pour',
        label: 'First Main Pour',
        instruction:
          p.methodId === 'kalita'
            ? `Pour ${midPour}g in calm nickel-sized circles right down the center to ${r1(bWater + midPour)}g without disturbing the wave ridges.`
            : p.methodId === 'chemex'
              ? `Pour ${midPour}g in a steady circular spiral to ${r1(bWater + midPour)}g, keeping water ~1.5 cm below the glass rim.`
              : `Pour ${midPour}g in a slow, steady circular spiral from the center outward to ${r1(bWater + midPour)}g.`,
        startTimeS: t1,
        endTimeS: t2,
        pourWaterG: midPour,
        cumulativeWaterG: r1(bWater + midPour),
        flowRateGps: r1(midPour / Math.max(15, t2 - t1)),
        agitationCue: p.methodId === 'chemex' ? 'Keep stream steady, 1.5 cm below rim' : 'Gentle circular pour (~5 g/s)',
      });
      push({
        kind: 'pour',
        label: 'Second Main Pour',
        instruction: `Top up smoothly with the final ${finalPour}g in a low circular pour to reach ${r1(p.hotWaterG)}g total hot water.`,
        startTimeS: t2,
        endTimeS: t3,
        pourWaterG: finalPour,
        cumulativeWaterG: r1(p.hotWaterG),
        flowRateGps: r1(finalPour / Math.max(15, t3 - t2)),
        agitationCue: 'Low center-out spiral to wash stray grounds gently',
      });
      push({
        kind: 'drawdown',
        label: 'Final Drawdown',
        instruction: p.gentleAgitation
          ? 'Hands off the brewer now — let the bed drain calmly on its own for clean, non-astringent clarity.'
          : 'Swirl once gently to flatten the coffee bed evenly, then watch the brew draw down cleanly.',
        startTimeS: t3,
        endTimeS: Math.max(t3 + 25, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
        agitationCue: p.gentleAgitation ? 'No swirl — let drain naturally' : 'Swirl once to flatten the bed',
      });
      break;
    }

    case 'switch': {
      const openPour = r1(p.hotWaterG * 0.45);
      const steepPour = r1(p.hotWaterG - openPour);
      const t1 = p.bloomTimeS;
      const t2 = t1 + 35;
      const t3 = t2 + 75;
      push({
        kind: 'bloom',
        label: 'Open-Valve Bloom',
        instruction: `Start with the switch lever DOWN (open) and pour ${r1(p.bloomWaterG)}g in a gentle circular pour to bloom out fresh CO₂.`,
        startTimeS: 0,
        endTimeS: t1,
        pourWaterG: r1(p.bloomWaterG),
        cumulativeWaterG: r1(p.bloomWaterG),
        valveState: 'open',
        agitationCue: 'Gentle circular wet with valve open',
      });
      push({
        kind: 'pour',
        label: 'Open-Valve Percolation',
        instruction: `Keep the switch OPEN and pour calmly to ${openPour}g — this open phase unlocks bright pour-over clarity.`,
        startTimeS: t1,
        endTimeS: t2,
        pourWaterG: r1(openPour - p.bloomWaterG),
        cumulativeWaterG: openPour,
        valveState: 'open',
        agitationCue: 'Steady center spiral',
      });
      push({
        kind: 'steep',
        label: 'Closed-Valve Steep',
        instruction: `Flip the switch UP (closed) to seal the steel ball, pour the remaining ${steepPour}g to ${r1(p.hotWaterG)}g, and steep for syrupy sweetness.`,
        startTimeS: t2,
        endTimeS: t3,
        pourWaterG: steepPour,
        cumulativeWaterG: r1(p.hotWaterG),
        valveState: 'closed',
        agitationCue: 'One calm stir to submerge top crust',
      });
      push({
        kind: 'drawdown',
        label: 'Release Valve & Drain',
        instruction: 'Flip the switch DOWN (open), swirl once to flatten the bed, and let the hybrid brew glide cleanly into your carafe.',
        startTimeS: t3,
        endTimeS: Math.max(t3 + 45, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
        valveState: 'open',
      });
      break;
    }

    case 'clever': {
      const steepEnd = Math.max(120, p.totalTimeS - 75);
      push({
        kind: 'pour',
        label: 'Water-First Fill & Dose',
        instruction: `Pour ${r1(p.hotWaterG)}g hot water into rinsed Clever first, then add ${p.doseG}g coffee on top (cuts fines clogging!).`,
        startTimeS: 0,
        endTimeS: 20,
        pourWaterG: r1(p.hotWaterG),
        cumulativeWaterG: r1(p.hotWaterG),
        valveState: 'closed',
        agitationCue: 'Gentle paddle submerge (3 strokes)',
      });
      push({
        kind: 'steep',
        label: 'Full Immersion Steep',
        instruction: 'Cover lid and steep undisturbed for uniform extraction.',
        startTimeS: 20,
        endTimeS: steepEnd,
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
        valveState: 'closed',
      });
      push({
        kind: 'agitate',
        label: 'Break Crust & Settle',
        instruction: 'Gently stir surface crust and pause 20s so fines settle before draining.',
        startTimeS: steepEnd,
        endTimeS: steepEnd + 20,
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
        valveState: 'closed',
        agitationCue: '2 gentle top-crust stirs',
      });
      push({
        kind: 'drawdown',
        label: 'Set on Carafe & Drain',
        instruction: 'Place Clever onto your mug/server to open valve and drain completely.',
        startTimeS: steepEnd + 20,
        endTimeS: Math.max(steepEnd + 75, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
        valveState: 'open',
      });
      break;
    }

    case 'siphon': {
      push({
        kind: 'prep',
        label: 'Vapor Rise to Upper Chamber',
        instruction: `Heat ${r1(p.hotWaterG)}g water in lower bulb until vapor pushes water cleanly into upper chamber (~${Math.round(p.tempF)}°F).`,
        startTimeS: 0,
        endTimeS: 35,
        pourWaterG: r1(p.hotWaterG),
        cumulativeWaterG: r1(p.hotWaterG),
      });
      push({
        kind: 'steep',
        label: 'Immersion Steep & Paddle Fold',
        instruction: `Add ${p.doseG}g coffee, gently fold grounds into water with bamboo paddle, and steep on low heat.`,
        startTimeS: 35,
        endTimeS: 105,
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
        agitationCue: 'Gentle figure-8 fold at 0:35 and 1:25',
      });
      push({
        kind: 'drawdown',
        label: 'Kill Heat & Vacuum Drawdown',
        instruction: 'Remove heat source, give one gentle whirlpool stir, and let vacuum pull brewed coffee through cloth filter.',
        startTimeS: 105,
        endTimeS: Math.max(155, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
      });
      break;
    }

    case 'aeropress': {
      const steepEnd = Math.max(85, p.totalTimeS - 35);
      push({
        kind: 'pour',
        label: 'Add Water & Seal Plunger',
        instruction: `Pour all ${r1(p.hotWaterG)}g water over ${p.doseG}g grounds, then insert plunger 1 cm to create a vacuum seal.`,
        startTimeS: 0,
        endTimeS: 15,
        pourWaterG: r1(p.hotWaterG),
        cumulativeWaterG: r1(p.hotWaterG),
        agitationCue: 'Wet all grounds evenly',
      });
      push({
        kind: 'steep',
        label: 'Immersion Steep',
        instruction: 'Let coffee steep calmly until swirl time.',
        startTimeS: 15,
        endTimeS: steepEnd - 15,
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
      });
      push({
        kind: 'agitate',
        label: 'Gentle Swirl & Settle',
        instruction: 'Swirl the AeroPress gently to sink floating grounds and wait 15s for bed to level.',
        startTimeS: steepEnd - 15,
        endTimeS: steepEnd,
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
        agitationCue: '2-second gentle circular swirl',
      });
      push({
        kind: 'press',
        label: 'Slow 30-Second Press',
        instruction: 'Press steadily and gently for ~30s; stop right as you hear the soft air hiss.',
        startTimeS: steepEnd,
        endTimeS: Math.max(steepEnd + 30, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
      });
      break;
    }

    case 'press': {
      push({
        kind: 'pour',
        label: 'Full Immersion Pour',
        instruction: `Pour all ${r1(p.hotWaterG)}g hot water over ${p.doseG}g coarse grounds to saturate thoroughly.`,
        startTimeS: 0,
        endTimeS: 20,
        pourWaterG: r1(p.hotWaterG),
        cumulativeWaterG: r1(p.hotWaterG),
      });
      push({
        kind: 'steep',
        label: '4-Minute Steep',
        instruction: 'Steep undisturbed so crust forms naturally and extraction approaches equilibrium.',
        startTimeS: 20,
        endTimeS: 240,
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
      });
      push({
        kind: 'agitate',
        label: 'Break Crust & Skim Foam',
        instruction: 'Stir top crust gently with a spoon so grounds sink, then skim off floating pale foam & bits.',
        startTimeS: 240,
        endTimeS: 265,
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
        agitationCue: 'Skim surface foam with 2 spoons',
      });
      push({
        kind: 'drawdown',
        label: '3-Minute Settle & Gentle Pour',
        instruction: 'Wait 3 minutes for fines to settle to bottom, rest mesh screen just at liquid surface (do not slam plunger!), and pour slowly.',
        startTimeS: 265,
        endTimeS: Math.max(420, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
      });
      break;
    }

    case 'moka': {
      push({
        kind: 'prep',
        label: 'Pre-Heat Boiler & Load Basket',
        instruction: `Fill the base chamber with ${r1(p.hotWaterG)}g pre-heated water (just below the brass safety valve), level ${p.doseG}g coffee loosely without tamping, and screw tight using a kitchen towel.`,
        startTimeS: 0,
        endTimeS: 45,
        pourWaterG: r1(p.hotWaterG),
        cumulativeWaterG: r1(p.hotWaterG),
      });
      push({
        kind: 'pour',
        label: 'Gentle Low-Heat Extraction',
        instruction: 'Heat gently on low flame with the lid propped open; watch for warm honey-thick coffee gliding steadily out of the column.',
        startTimeS: 45,
        endTimeS: 130,
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
      });
      push({
        kind: 'finish',
        label: 'Pull Off Heat Before Sputtering',
        instruction: 'The instant the stream turns pale and starts bubbling, pull off heat before sputtering and chill the base under a cool towel or tap to lock in sweet syrupy flavor.',
        startTimeS: 130,
        endTimeS: Math.max(150, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
      });
      break;
    }

    case 'turkish': {
      const targetPeakF = Math.round(p.tempF);
      push({
        kind: 'prep',
        label: 'Dissolve Powder-Fine Grounds',
        instruction: `Combine ${p.doseG}g powder-fine coffee and ${r1(p.hotWaterG)}g warm starter water (~140°F, ramping to ${targetPeakF}°F) in your cezve; stir gently until lump-free, then put the spoon down.`,
        startTimeS: 0,
        endTimeS: 20,
        pourWaterG: r1(p.hotWaterG),
        cumulativeWaterG: r1(p.hotWaterG),
      });
      push({
        kind: 'steep',
        label: `Slow Foam Rise to ${targetPeakF}°F`,
        instruction: `Heat slowly over a low flame (~2 minutes, rising toward ${targetPeakF}°F without boiling) until a plush dark foam crests upward.`,
        startTimeS: 20,
        endTimeS: 135,
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
      });
      push({
        kind: 'finish',
        label: `Pull at ${targetPeakF}°F & Settle`,
        instruction: `Lift off heat right at ${targetPeakF}°F (just before boiling), pour slowly to preserve the foam crown, and rest 2 minutes so sediment settles in the cup.`,
        startTimeS: 135,
        endTimeS: Math.max(150, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
      });
      break;
    }

    case 'phin': {
      const bWater = Math.min(r1(p.doseG * 1.5), r1(p.hotWaterG * 0.3));
      const mainWater = r1(p.hotWaterG - bWater);
      push({
        kind: 'bloom',
        label: 'Phin Chamber Bloom',
        instruction: `Level ${p.doseG}g grounds, set gravity press lightly on top, pour ${bWater}g hot water and let bloom 45s.`,
        startTimeS: 0,
        endTimeS: 45,
        pourWaterG: bWater,
        cumulativeWaterG: bWater,
      });
      push({
        kind: 'pour',
        label: 'Fill Chamber & Cap Lid',
        instruction: `Pour remaining ${mainWater}g to reach ${r1(p.hotWaterG)}g and place cap on top to retain heat.`,
        startTimeS: 45,
        endTimeS: 75,
        pourWaterG: mainWater,
        cumulativeWaterG: r1(p.hotWaterG),
      });
      push({
        kind: 'drawdown',
        label: 'Slow Gravity Drip (~1 drop/sec)',
        instruction: 'Allow steady 4–5 minute drip into glass (or over sweetened condensed milk).',
        startTimeS: 75,
        endTimeS: Math.max(300, p.totalTimeS),
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
      });
      break;
    }

    case 'espresso': {
      const shotTime = Math.max(22, Math.min(40, p.totalTimeS));
      push({
        kind: 'prep',
        label: 'WDT, Level & Tamp Puck',
        instruction: `Dose ${p.doseG}g into preheated portafilter, break clumps (WDT), tamp flat and level, and lock into group head.`,
        startTimeS: 0,
        endTimeS: 10,
        pourWaterG: 0,
        cumulativeWaterG: 0,
      });
      push({
        kind: 'bloom',
        label: 'Pre-Infusion',
        instruction: 'Wet puck gently at low pressure until first dark tiger-striped drops bead across basket.',
        startTimeS: 10,
        endTimeS: 16,
        pourWaterG: 2,
        cumulativeWaterG: 2,
      });
      push({
        kind: 'press',
        label: `9-Bar Pull to ${r1(p.expectedYieldG)}g Yield`,
        instruction: `Extract smoothly at ~9 bar and cut shot right at ${r1(p.expectedYieldG)}g beverage weight on scale.`,
        startTimeS: 16,
        endTimeS: 16 + shotTime,
        pourWaterG: r1(p.expectedYieldG - 2),
        cumulativeWaterG: r1(p.expectedYieldG),
        flowRateGps: r1(p.expectedYieldG / Math.max(15, shotTime - 6)),
      });
      break;
    }

    case 'drip': {
      push({
        kind: 'prep',
        label: 'Rinse Filter & Load Reservoir',
        instruction: `Rinse filter, level ${p.doseG}g grounds in basket, and fill reservoir with ${r1(p.hotWaterG)}g fresh water.`,
        startTimeS: 0,
        endTimeS: 15,
        pourWaterG: 0,
        cumulativeWaterG: 0,
      });
      push({
        kind: 'bloom',
        label: 'Showerhead Bloom',
        instruction: 'Let first ~15% of water saturate bed; gently swirl/stir basket once if accessible.',
        startTimeS: 15,
        endTimeS: 55,
        pourWaterG: r1(p.hotWaterG * 0.18),
        cumulativeWaterG: r1(p.hotWaterG * 0.18),
      });
      push({
        kind: 'drawdown',
        label: 'Batch Percolation & Swirl Carafe',
        instruction: `Complete brew cycle to ${r1(p.hotWaterG)}g total water, then swirl carafe to homogenize layers.`,
        startTimeS: 55,
        endTimeS: Math.max(240, p.totalTimeS),
        pourWaterG: r1(p.hotWaterG * 0.82),
        cumulativeWaterG: r1(p.hotWaterG),
      });
      break;
    }

    case 'cold': {
      const steepSec = Math.max(36000, p.totalTimeS);
      push({
        kind: 'pour',
        label: 'Combine Coarse Grounds & Cold Water',
        instruction: `Pour ${r1(p.hotWaterG)}g filtered room/cold water over ${p.doseG}g coarse grounds and stir until every bean is wet.`,
        startTimeS: 0,
        endTimeS: 60,
        pourWaterG: r1(p.hotWaterG),
        cumulativeWaterG: r1(p.hotWaterG),
      });
      push({
        kind: 'steep',
        label: `Slow Steep (${formatBrewDuration(steepSec)})`,
        instruction: `Cover and steep ${formatBrewDuration(steepSec)} (cool counter or fridge).`,
        startTimeS: 60,
        endTimeS: steepSec,
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
      });
      push({
        kind: 'drawdown',
        label: 'Filter Through Paper for Clean Concentrate',
        instruction: 'Strain through mesh then wet paper filter for silky, silt-free concentrate. Dilute 1:1 with water/milk over ice to serve.',
        startTimeS: steepSec,
        endTimeS: steepSec + 300,
        pourWaterG: 0,
        cumulativeWaterG: r1(p.hotWaterG),
      });
      break;
    }
  }

  // Iced After chilling step
  if (p.techniqueId === 'iceafter' && p.iceG > 0) {
    const lastEnd = steps[steps.length - 1]?.endTimeS ?? p.totalTimeS;
    push({
      kind: 'ice',
      label: 'Pour Brew Over Ice',
      instruction: `Swirl finished hot brew, then pour smoothly over ${r1(p.iceG)}g fresh ice cubes and stir 10 seconds to flash-chill.`,
      startTimeS: lastEnd,
      endTimeS: lastEnd + 15,
      pourWaterG: 0,
      cumulativeWaterG: r1(p.waterG),
      isIceStep: true,
    });
  }

  // Shift all non-initial steps cleanly by timeOffset (e.g. Flash Iced 0..10s ice-load prep!)
  if (timeOffset > 0) {
    for (let i = 1; i < steps.length; i++) {
      const s = steps[i]!;
      s.startTimeS += timeOffset;
      s.endTimeS = Math.max(s.startTimeS + 1, s.endTimeS + timeOffset);
    }
  }

  // Exact pour-sum reconciliation: guarantee sum(pourWaterG) === target hotWaterG (or expectedYieldG on Espresso)
  const expectedPourTotalG =
    p.methodId === 'espresso' ? r1(p.expectedYieldG) : r1(p.hotWaterG);
  let lastPourIdx = -1;
  let pourSum = 0;
  for (let i = 0; i < steps.length; i++) {
    if (steps[i]!.pourWaterG > 0) {
      pourSum = r1(pourSum + steps[i]!.pourWaterG);
      lastPourIdx = i;
    }
  }
  if (lastPourIdx >= 0 && Math.abs(expectedPourTotalG - pourSum) > 0.001) {
    const residual = r1(expectedPourTotalG - pourSum);
    steps[lastPourIdx]!.pourWaterG = r1(
      Math.max(0.1, steps[lastPourIdx]!.pourWaterG + residual),
    );
  }
  let runningWaterG = 0;
  for (const s of steps) {
    if (s.pourWaterG > 0) {
      runningWaterG = r1(runningWaterG + s.pourWaterG);
    }
    if (s.isIceStep && p.techniqueId === 'iceafter') {
      s.cumulativeWaterG = r1(p.waterG);
    } else {
      s.cumulativeWaterG = runningWaterG;
    }
  }

  return steps;
}

// ---------------------------------------------------------------------------
// 4. Main Peer-Reviewed Recipe Synthesis Engine
// ---------------------------------------------------------------------------

/**
 * Synthesize a physically honest, fully explained coffee recipe using EVERY
 * essential coffee field, gear calibration, altitude boil cap, water profile,
 * and closed-loop tasting/dial-in history.
 */
export function synthesizeBrewRecipe(request: BrewRecipeRequest): BrewRecipe {
  const { coffee } = request;
  const warnings: string[] = [];
  const reasons: RecipeReason[] = [];

  // Guard legacy / non-brewer methodIds (e.g. 'philips5500', 'cupping', 'other') so synthesis NEVER throws (BT-065)
  const rawMethodId = String(request.methodId ?? 'v60');
  let methodId: BrewMethodId;
  if (isSupportedBrewMethodId(rawMethodId)) {
    methodId = rawMethodId;
  } else {
    const looksEspresso = /philips|lattego|superauto|espresso/i.test(rawMethodId);
    methodId = looksEspresso ? 'espresso' : 'v60';
    warnings.push(
      `Unsupported legacy brewer "${rawMethodId}" — mapped safely to ${getBrewMethod(methodId).name}.`,
    );
  }
  const method = getBrewMethod(methodId);

  // Guard incompatible technique gracefully (never throw or emit invalid recipe)
  let techniqueId: BrewTechniqueId = request.techniqueId ?? 'standard';
  if (!isTechniqueCompatible(methodId, techniqueId)) {
    warnings.push(
      `${techniqueId} technique is not suited for ${method.name} — switched to Standard recipe.`,
    );
    techniqueId = 'standard';
  }

  const isCold = methodId === 'cold';
  const isEspresso = methodId === 'espresso';
  const isGravityFilter =
    method.extractionPhysics === 'percolation' ||
    method.extractionPhysics === 'hybrid';

  const hasExplicitRatio =
    request.targetRatio !== undefined &&
    Number.isFinite(request.targetRatio) &&
    request.targetRatio > 0;
  let tempF = method.defaultTempF;
  let grindUm = method.defaultGrindUm;
  let ratio = hasExplicitRatio ? request.targetRatio! : method.defaultRatio;
  let totalTimeS = method.defaultBrewTimeS;
  let gentleAgitation = false;

  // Helper: only shift ratio automatically when user has NOT locked an explicit targetRatio (BT-065)
  const addRatioDelta = (delta: number) => {
    if (!hasExplicitRatio) ratio += delta;
  };

  // --- FACTOR 1: Roast Level (UC Davis / Batali / Smrke solubility) ---
  switch (coffee.roastLevel) {
    case 'light':
      if (!isCold) tempF += 4;
      grindUm -= isEspresso ? 15 : 35;
      addRatioDelta(isEspresso ? 0.25 : 0.3);
      reasons.push({
        factor: 'Roast Level (Light)',
        summary: 'Hotter water & finer grind for dense, less-porous light roast.',
        detail:
          'Light roasts retain tighter cell walls and lower porosity, requiring more thermal energy and surface area to reach sweet 20–21% EY.',
        deltaSummary: isCold ? '-35 µm, +0.3 ratio' : '+4°F, -35 µm, +0.3 ratio',
        evidenceTier: 'peer_reviewed',
        citation: 'Batali et al. (UC Davis Coffee Center); Smrke et al. (2018)',
      });
      break;
    case 'medium_light':
      if (!isCold) tempF += 2;
      grindUm -= isEspresso ? 8 : 15;
      addRatioDelta(0.1);
      reasons.push({
        factor: 'Roast Level (Medium-Light)',
        summary: 'Slightly warmer & finer to highlight origin fruit and sweetness.',
        detail:
          'Moderately dense structure extracts cleanly with a gentle thermal boost.',
        deltaSummary: isCold ? '-15 µm' : '+2°F, -15 µm',
        evidenceTier: 'peer_reviewed',
        citation: 'UC Davis Coffee Center solubility model',
      });
      break;
    case 'medium':
      reasons.push({
        factor: 'Roast Level (Medium)',
        summary: 'Balanced baseline solubility — centered temp and grind.',
        detail:
          'Balanced bean porosity unlocks caramel sweetness and rounded acidity without scorching.',
        evidenceTier: 'peer_reviewed',
      });
      break;
    case 'medium_dark':
      if (!isCold) tempF -= 5;
      grindUm += isEspresso ? 12 : 35;
      addRatioDelta(isEspresso ? -0.15 : -0.4);
      reasons.push({
        factor: 'Roast Level (Medium-Dark)',
        summary: 'Cooler water & coarser grind to prevent bitter over-extraction.',
        detail:
          'Expanded porous cell structure extracts rapidly; lowering temperature suppresses harsh roast bitterness.',
        deltaSummary: isCold ? '+35 µm, -0.4 ratio' : '-5°F, +35 µm, -0.4 ratio',
        evidenceTier: 'peer_reviewed',
        citation: 'Batali et al. (UC Davis)',
      });
      break;
    case 'dark':
      if (!isCold) tempF -= 10;
      grindUm += isEspresso ? 20 : 70;
      addRatioDelta(isEspresso ? -0.3 : -0.8);
      reasons.push({
        factor: 'Roast Level (Dark)',
        summary: 'Much cooler water, coarser grind & tighter ratio to tame ashy bitterness.',
        detail:
          'Brittle, highly porous dark-roasted beans dissolve bitter pyrolysis compounds fast at high temperature.',
        deltaSummary: isCold ? '+70 µm, -0.8 ratio' : '-10°F, +70 µm, -0.8 ratio',
        evidenceTier: 'peer_reviewed',
        citation: 'UC Davis Coffee Center roast porosity research',
      });
      break;
    case 'unknown':
      reasons.push({
        factor: 'Roast Level (Unknown)',
        summary: 'Using balanced medium baseline until roast level is known.',
        detail: 'Select a roast level if visible on the bag for sharper calibration.',
        evidenceTier: 'craft_convention',
      });
      break;
  }

  // --- FACTOR 2: Roast Date / CO2 Degassing (Smrke et al. 2018/2024) ---
  const co2 = computeCo2Freshness(
    coffee.roastDate,
    request.brewDate,
    coffee.isFrozen,
    coffee.freezeDaysOffset,
  );
  grindUm += isEspresso ? Math.round(co2.grindDeltaUm * 0.4) : co2.grindDeltaUm;
  addRatioDelta(isEspresso ? co2.ratioDelta * 0.25 : co2.ratioDelta);
  if (co2.days !== null) {
    if (co2.stage === 'peak_degas') {
      warnings.push(
        `Ultra-fresh beans (${co2.days}d post-roast): high CO₂ may cause bubbly uneven extraction — extended bloom to ${co2.bloomTimeS}s.`,
      );
    } else if (co2.stage === 'aged') {
      warnings.push(
        `Aged beans (${co2.days}d post-roast): tightened ratio & fined grind to recover body and sweetness.`,
      );
    }
    reasons.push({
      factor: `Freshness & CO₂ (${co2.days}d post-roast)`,
      summary: `Bloom scaled to ${co2.bloomMultiplier}× dose for ${co2.bloomTimeS}s (${co2.stage.replace('_', ' ')}).`,
      detail:
        co2.stage === 'peak_degas' || co2.stage === 'fresh'
          ? 'High trapped CO₂ creates buoyant gas pockets; larger, longer bloom clears gas so main pours extract evenly.'
          : co2.stage === 'aged'
            ? 'Minimal CO₂ remains; shorter bloom, finer grind, and slightly tighter ratio rebuild cup vibrancy.'
            : 'Beans are in their prime degassing window for balanced extraction.',
      deltaSummary: `Bloom ${co2.bloomMultiplier}× / ${co2.bloomTimeS}s`,
      evidenceTier: 'peer_reviewed',
      citation: 'Smrke et al. (2018, 2024) CO₂ degassing kinetics',
    });
  }

  // --- FACTOR 3: Processing Method (Cellular Permeability & Soluble Sugars) ---
  switch (coffee.process) {
    case 'honey':
      if (!isCold) tempF -= 2;
      grindUm += isEspresso ? 6 : 15;
      reasons.push({
        factor: 'Process (Honey)',
        summary: 'Slightly cooler & coarser for mucilage-rich sweetness.',
        detail: 'Residual fruit mucilage raises surface solubility, extracting sweet notes earlier.',
        deltaSummary: isCold ? '+15 µm' : '-2°F, +15 µm',
        evidenceTier: 'physics_model',
      });
      break;
    case 'natural':
      if (!isCold) tempF -= 3;
      grindUm += isEspresso ? 10 : 28;
      reasons.push({
        factor: 'Process (Natural)',
        summary: 'Cooler water & coarser grind for porous fruit-dried beans.',
        detail:
          'Whole-cherry drying increases bean porosity and soluble fruit sugars, making naturals extract faster and produce more fines.',
        deltaSummary: isCold ? '+28 µm' : '-3°F, +28 µm',
        evidenceTier: 'physics_model',
      });
      break;
    case 'anaerobic':
    case 'carbonic':
    case 'co_ferment':
    case 'thermal_shock':
      if (!isCold) tempF -= 5;
      grindUm += isEspresso ? 14 : 42;
      gentleAgitation = true;
      reasons.push({
        factor: `Process (${coffee.process.replace('_', ' ')})`,
        summary: 'Lower temp, coarser grind & gentle pours to keep ferments juicy rather than boozy.',
        detail:
          'Extended fermentation breaks down cell walls and concentrates volatile esters—hot turbulent pours quickly turn astringent.',
        deltaSummary: isCold ? '+42 µm, gentle' : '-5°F, +42 µm, gentle agitation',
        evidenceTier: 'physics_model',
      });
      break;
    case 'wet_hulled':
      if (!isCold) tempF -= 4;
      grindUm += isEspresso ? 12 : 35;
      reasons.push({
        factor: 'Process (Wet-Hulled / Giling Basah)',
        summary: 'Cooler & coarser for spongy, fast-extracting Indonesian structure.',
        detail: 'High-moisture hulling leaves a porous cellular matrix that over-extracts easily.',
        deltaSummary: isCold ? '+35 µm' : '-4°F, +35 µm',
        evidenceTier: 'physics_model',
      });
      break;
    case 'washed':
      reasons.push({
        factor: 'Process (Washed)',
        summary: 'Clean, intact cell structure — baseline extraction kinetics.',
        detail: 'Washed coffees tolerate full thermal energy cleanly, rewarding clarity.',
        evidenceTier: 'physics_model',
      });
      break;
    default:
      break;
  }

  // --- FACTOR 4: Elevation / Bean Density ---
  const effElevClass =
    coffee.elevationM !== undefined && coffee.elevationM > 0
      ? classifyElevationMeters(coffee.elevationM)
      : coffee.elevationClass;

  if (effElevClass === 'very_high') {
    if (!isCold) tempF += 2;
    grindUm -= isEspresso ? 8 : 20;
    reasons.push({
      factor: `Elevation (${coffee.elevationM ? `${coffee.elevationM}m` : 'Very High'})`,
      summary: 'Slightly hotter & finer for ultra-dense high-altitude beans.',
      detail: 'Slow high-altitude cherry maturation yields hard, dense seeds with tightly packed organic acids.',
      deltaSummary: isCold ? '-20 µm' : '+2°F, -20 µm',
      evidenceTier: 'physics_model',
    });
  } else if (effElevClass === 'high') {
    if (!isCold) tempF += 1;
    grindUm -= isEspresso ? 4 : 10;
    reasons.push({
      factor: `Elevation (${coffee.elevationM ? `${coffee.elevationM}m` : 'High'})`,
      summary: 'Slight boost for dense high-grown seed structure.',
      detail: 'High-grown specialty beans benefit from slightly higher energy to open floral/fruit complexity.',
      deltaSummary: isCold ? '-10 µm' : '+1°F, -10 µm',
      evidenceTier: 'physics_model',
    });
  } else if (effElevClass === 'low') {
    if (!isCold) tempF -= 2;
    grindUm += isEspresso ? 6 : 20;
    reasons.push({
      factor: `Elevation (${coffee.elevationM ? `${coffee.elevationM}m` : 'Lower'})`,
      summary: 'Gentler temp & coarser grind for softer low-elevation beans.',
      detail: 'Lower-grown beans are softer and extract faster with less thermal energy.',
      deltaSummary: isCold ? '+20 µm' : '-2°F, +20 µm',
      evidenceTier: 'physics_model',
    });
  }

  // --- FACTOR 5: Decaf Chemistry & Fines (Liang et al. 2021) ---
  if (coffee.decaf) {
    gentleAgitation = true;
    const isEa = coffee.decafProcess === 'ea_sugarcane';
    if (!isCold) tempF -= isEa ? 3 : 4;
    if (isEspresso) {
      grindUm -= 12; // Brittle decaf puck often runs fast under 9-bar pressure
    } else if (isGravityFilter) {
      grindUm += isEa ? 40 : 58; // Extra fines choke gravity paper filters!
    } else {
      grindUm += 30;
    }
    addRatioDelta(isEspresso ? -0.1 : -0.6);
    reasons.push({
      factor: `Decaf (${coffee.decafProcess && coffee.decafProcess !== 'none' ? coffee.decafProcess.replace('_', ' ') : 'Decaffeinated'})`,
      summary: isEspresso
        ? 'Cooler temp & finer puck grind to hold 9-bar resistance on brittle decaf.'
        : 'Coarser grind, cooler water, tighter ratio & gentle pours to stop decaf fines choking the filter.',
      detail:
        'Decaffeination strips ~10–15% total extractables and makes beans brittle, shedding extra micro-fines that clog gravity paper filters.',
      deltaSummary: isEspresso
        ? '-4°F, -12 µm, -0.1 ratio'
        : `${isCold ? '' : `-${isEa ? 3 : 4}°F, `}+${isEa ? 40 : 58} µm, -0.6 ratio`,
      evidenceTier: 'peer_reviewed',
      citation: 'Liang et al. (2021) decaf extraction & brittle fines hydraulics',
    });
  }

  // --- FACTOR 6: Species, Origin, Varietal & Bag Notes ---
  if (coffee.species === 'robusta' || coffee.species === 'blend') {
    if (!isCold) tempF -= 5;
    grindUm += isEspresso ? 10 : 25;
    addRatioDelta(isEspresso ? -0.15 : -0.5);
    reasons.push({
      factor: `Species (${coffee.species === 'robusta' ? 'Robusta' : 'Arabica/Robusta Blend'})`,
      summary: 'Cooler water & tighter ratio to highlight chocolate body and curb chlorogenic bitterness.',
      detail: 'Robusta contains nearly double the caffeine and chlorogenic acids of Arabica.',
      deltaSummary: isCold ? '+25 µm, -0.5 ratio' : '-5°F, +25 µm, -0.5 ratio',
      evidenceTier: 'peer_reviewed',
    });
  }
  if (coffee.origin || coffee.varietal || coffee.bagNotes.length > 0) {
    const descriptorParts: string[] = [];
    if (coffee.origin) descriptorParts.push(coffee.origin);
    if (coffee.varietal) descriptorParts.push(coffee.varietal);
    if (coffee.bagNotes.length > 0) {
      descriptorParts.push(`notes: ${coffee.bagNotes.slice(0, 3).join(', ')}`);
    }
    reasons.push({
      factor: 'Origin, Varietal & Cup Profile',
      summary: `Tuned to showcase ${descriptorParts.join(' · ')}.`,
      detail:
        'Origin, cultivar, and roaster tasting notes calibrate expected sensory balance and similarity matching in your tasting history.',
      evidenceTier: 'craft_convention',
    });
  }

  // --- FACTOR 7: Smooth Continuous Water Chemistry (KH & GH) & Brewer Thermal Mass (BT-065) ---
  const waterProfile = request.waterProfile ?? getWaterProfile('sca_ideal');
  if (waterProfile.ghPpm <= 30) {
    // Very soft water (low Mg/Ca): grind finer to recover sweetness per Hendon et al. (2014)
    const umShift = isEspresso ? 5 : isCold ? 25 : 15;
    grindUm -= umShift;
    reasons.push({
      factor: `Water Chemistry (${waterProfile.name})`,
      summary: 'Slightly finer grind to boost sweetness in very soft water.',
      detail: `Low magnesium/calcium hardness (${waterProfile.ghPpm} ppm GH, ${waterProfile.khPpm} ppm KH) extracts fewer flavor-binding ions.`,
      deltaSummary: `-${umShift} µm`,
      evidenceTier: 'peer_reviewed',
      citation: 'Hendon et al. (2014) J. Agric. Food Chem.',
    });
  } else if (waterProfile.khPpm > 40) {
    // Smooth continuous alkalinity scaling across 40–120 ppm KH (differentiates 40 SCA vs 48 Filtered vs 110 Hard!)
    const khExcess = waterProfile.khPpm - 40;
    const rawUm = Math.round(clamp(khExcess * 0.25, 1, 20));
    const umShift = isEspresso
      ? Math.max(1, Math.round(rawUm * 0.35))
      : isCold
        ? Math.round(rawUm * 1.5)
        : rawUm;
    const tempBump = Number(clamp(khExcess * 0.03, 0.2, 2.0).toFixed(1));
    grindUm -= umShift;
    if (!isCold) tempF += tempBump;
    if (waterProfile.khPpm >= 80) {
      warnings.push(
        `High water alkalinity (${waterProfile.khPpm} ppm KH) can mute bright acidity — consider filtered or remineralized water.`,
      );
    }
    reasons.push({
      factor: `Water Chemistry (${waterProfile.name})`,
      summary:
        waterProfile.khPpm >= 80
          ? 'Extraction bump to cut through high-alkalinity acid buffering.'
          : 'Subtle extraction calibration for moderate water alkalinity.',
      detail: `At ${waterProfile.khPpm} ppm KH, bicarbonate neutralizes organic acids proportionally; smooth tuning keeps cup brightness intact.`,
      deltaSummary: isCold ? `-${umShift} µm` : `+${tempBump}°F, -${umShift} µm`,
      evidenceTier: 'peer_reviewed',
      citation: 'Colonna-Dashwood & Hendon (2015) Water for Coffee',
    });
  } else if (waterProfile.khPpm < 40) {
    // Low-alkalinity specialty water (e.g. 25 ppm Light Roast / 35 ppm Remin): gently cleaner/coarser
    const khBelow = 40 - waterProfile.khPpm;
    const rawUm = Math.round(clamp(khBelow * 0.3, 1, 8));
    const umShift = isEspresso ? Math.max(1, Math.round(rawUm * 0.35)) : rawUm;
    grindUm += umShift;
    reasons.push({
      factor: `Water Chemistry (${waterProfile.name})`,
      summary: 'Slightly cleaner grind for low-buffer specialty water.',
      detail: `At ${waterProfile.khPpm} ppm KH (${waterProfile.ghPpm} ppm GH), low alkalinity lets floral and citrus acids shine without harshness.`,
      deltaSummary: `+${umShift} µm`,
      evidenceTier: 'peer_reviewed',
      citation: 'Colonna-Dashwood & Hendon (2015) Water for Coffee',
    });
  }

  if (
    !isCold &&
    !isEspresso &&
    request.preheat === 'none' &&
    (request.brewerMaterial === 'ceramic' || request.brewerMaterial === 'glass')
  ) {
    tempF += 3;
    warnings.push(
      `Unpreheated ${request.brewerMaterial} brewer absorbs heat — bumped kettle temp +3°F (a hot rinse is even better!).`,
    );
  }

  // --- FACTOR 8: Grinder Burr Fines & DiFluid Omni Span Compensation (BT-060) ---
  const grinderProfile = getGrinderProfile(request.grinderId);
  if (isEspresso && grinderProfile.filterOnly) {
    warnings.push(
      `${grinderProfile.name} is a filter-only grinder — cannot grind true espresso.`,
    );
  } else if (isEspresso && grinderProfile.id === 'timemore-s3') {
    warnings.push(
      'Timemore Chestnut S3 is optimized as a filter grinder — Espresso settings (Dial 0.0–1.5) require tight zeroing and high torque.',
    );
  }

  const omniSpan = request.omniCalibration?.span;
  if (
    omniSpan !== undefined &&
    Number.isFinite(omniSpan) &&
    omniSpan > 0 &&
    isGravityFilter &&
    (omniSpan > 1.35 || omniSpan < 0.95)
  ) {
    if (omniSpan > 1.35) {
      const fineOffset = Math.round(clamp((omniSpan - 1.2) * 80, 10, 45));
      grindUm += fineOffset;
      reasons.push({
        factor: `DiFluid Omni Fines Distribution (Span ${omniSpan.toFixed(2)})`,
        summary: `Opened grind +${fineOffset} µm for measured wider particle span.`,
        detail:
          'Your DiFluid Omni particle scan measured elevated fines spread; coarsening prevents late-drawdown astringency.',
        deltaSummary: `+${fineOffset} µm`,
        evidenceTier: 'empirical_personal',
      });
    } else {
      const unimodalOffset = Math.round(clamp((1.05 - omniSpan) * 80, 10, 35));
      grindUm -= unimodalOffset;
      reasons.push({
        factor: `DiFluid Omni Unimodal Distribution (Span ${omniSpan.toFixed(2)})`,
        summary: `Tightened grind -${unimodalOffset} µm for measured narrow particle span.`,
        detail:
          'Your DiFluid Omni scan shows a clean unimodal grind distribution that tolerates finer extraction without choking.',
        deltaSummary: `-${unimodalOffset} µm`,
        evidenceTier: 'empirical_personal',
      });
    }
  } else if (grinderProfile.finesFactor >= 1.15 && isGravityFilter) {
    const fineOffset = Math.round((grinderProfile.finesFactor - 1.0) * 140);
    grindUm += fineOffset;
    reasons.push({
      factor: `Grinder Fines Profile (${grinderProfile.name})`,
      summary: `Opened grind +${fineOffset} µm to offset extra fines from ${grinderProfile.burrType.replace('_', ' ')} burrs.`,
      detail: 'Wider particle distributions generate more choking micro-fines; coarsening median target keeps drawdown steady.',
      deltaSummary: `+${fineOffset} µm`,
      evidenceTier: 'physics_model',
    });
  } else if (grinderProfile.finesFactor <= 0.9 && isGravityFilter) {
    grindUm -= 20;
    reasons.push({
      factor: `Unimodal Flat Burrs (${grinderProfile.name})`,
      summary: 'Tightened grind -20 µm for clean low-fines flat burrs.',
      detail: 'Low fines production drains faster, allowing a slightly finer setting for higher sweet extraction without astringency.',
      deltaSummary: '-20 µm',
      evidenceTier: 'physics_model',
    });
  }

  // --- FACTOR 9: Brew Technique Adjustments (Standard, 4:6 Pulse, Flash Iced, Iced After — BT-061) ---
  const pulse46: Pulse46Options = request.pulse46 ?? {
    balance: 'balanced',
    strength: 'medium',
  };
  const hasExplicitIceShare =
    request.iceSharePct !== undefined &&
    Number.isFinite(request.iceSharePct) &&
    request.iceSharePct > 0;
  let iceShare = 0;

  if (techniqueId === 'pulse') {
    grindUm += 75;
    totalTimeS = Math.max(totalTimeS, 210);
    reasons.push({
      factor: 'Technique (4:6 Pulse Pours)',
      summary: `Coarsened grind +75 µm for multi-pulse drainage (${pulse46.balance} / ${pulse46.strength}).`,
      detail:
        'Multiple bed-drainage cycles increase agitation and total contact time, requiring a coarser grind to stay clean and sweet.',
      deltaSummary: '+75 µm, 4–6 pulses',
      evidenceTier: 'craft_convention',
      citation: 'Tetsu Kasuya 2016 World Brewers Cup 4:6 method',
    });
  } else if (techniqueId === 'flash') {
    iceShare = hasExplicitIceShare
      ? clamp(request.iceSharePct!, 15, 60) / 100
      : 0.4;
    const icePctLabel = Math.round(iceShare * 100);
    const hotPctLabel = 100 - icePctLabel;
    grindUm -= isEspresso ? 10 : 70;
    if (!isCold) tempF += 2;
    addRatioDelta(-0.4);
    reasons.push({
      factor: 'Technique (Flash Iced)',
      summary: `${icePctLabel}% carafe ice + ${hotPctLabel}% hot brew water; ground finer (-70 µm) to hit full extraction.`,
      detail:
        `Because only ${hotPctLabel}% of the water passes hot through the coffee bed, grinding finer and bumping temp keeps EY near 20% while ice locks in volatile aromatics.`,
      deltaSummary: `${icePctLabel}% ice, -70 µm, +2°F`,
      evidenceTier: 'physics_model',
    });
  } else if (techniqueId === 'iceafter') {
    iceShare = hasExplicitIceShare
      ? clamp(request.iceSharePct!, 15, 60) / 100
      : 0.28;
    const icePctLabel = Math.round(iceShare * 100);
    addRatioDelta(isEspresso ? 0 : -1.0);
    reasons.push({
      factor: 'Technique (Iced After)',
      summary: `Brewed slightly stronger hot, then chilled over ${icePctLabel}% ice afterward.`,
      detail:
        'Tighter hot brew ratio prevents the cup from tasting diluted once poured over ice.',
      deltaSummary: `${icePctLabel}% serving ice, -1.0 ratio`,
      evidenceTier: 'craft_convention',
    });
  }

  // --- FACTOR 9B: Darcy Bed-Depth Grind Scaling for Filter Batch Sizes (Gagné Ch. 2 — BT-060) ---
  if (isGravityFilter && methodId !== 'phin') {
    const prelimRatio = clamp(ratio, method.minRatio, method.maxRatio);
    const prelimDoseG =
      request.targetDoseG !== undefined &&
      Number.isFinite(request.targetDoseG) &&
      request.targetDoseG > 0
        ? clamp(request.targetDoseG, 4, 250)
        : clamp(
            (request.targetWaterG !== undefined &&
            Number.isFinite(request.targetWaterG) &&
            request.targetWaterG > 0
              ? request.targetWaterG
              : method.defaultWaterG) / prelimRatio,
            4,
            250,
          );
    const doseDeltaG = prelimDoseG - method.defaultDoseG;
    if (Math.abs(doseDeltaG) >= 1.5) {
      const bedDepthUm = Math.round(clamp(doseDeltaG * 5, -35, 75));
      grindUm += bedDepthUm;
      reasons.push({
        factor: `Darcy Bed-Depth Scaling (${r1(prelimDoseG)}g dose)`,
        summary:
          bedDepthUm > 0
            ? `Coarsened +${bedDepthUm} µm for a deeper coffee bed so drawdown stays crisp.`
            : `Fined ${bedDepthUm} µm for a shallower single-cup bed to maintain contact time.`,
        detail:
          'Per Darcy’s Law (ΔP ∝ L / d²), taller filter beds increase hydraulic resistance; scaling grind with batch size preserves even percolation.',
        deltaSummary: `${bedDepthUm >= 0 ? '+' : ''}${bedDepthUm} µm`,
        evidenceTier: 'physics_model',
        citation: 'Jonathan Gagné, The Physics of Filter Coffee (Ch. 2)',
      });
    }
  }

  // --- FACTOR 10: Closed-Loop History Adaptation (Gold Lock > Symptom Dial-In > High-Rated Winner > Cross-Coffee) ---
  let adaptedFromHistory: BrewAdaptationSummary = {
    applied: false,
    source: 'none',
    basedOnCount: 0,
    tempDeltaF: 0,
    grindDeltaUm: 0,
    ratioDelta: 0,
    summary: 'Fresh science baseline (no prior history applied).',
    confidence01: 0,
  };
  let lockedGrinderSetting: number | null = null;
  let dialAnchorSetting: number | null = null;
  let dialGrindDirection: -1 | 0 | 1 = 0;
  let sameCoffeeMeasuredEy: number | undefined;

  const isSameGrinderLog = (loggedGrinderName?: string): boolean => {
    if (!loggedGrinderName || !loggedGrinderName.trim()) return true;
    const found = findGrinderByNameOrId(loggedGrinderName);
    return !found || found.id === grinderProfile.id;
  };

  const history = request.history ?? [];
  if (history.length > 0) {
    const coffeeKey = normalizeCoffeeIdentityKey(coffee.roaster, coffee.name);
    const sameCoffeeMethod = history
      .filter(
        (t) =>
          (t.coffeeId === coffee.coffeeId ||
            normalizeCoffeeIdentityKey(t.coffee.roaster, t.coffee.coffeeName) ===
              coffeeKey) &&
          t.brew.methodId === methodId,
      )
      .sort((a, b) => (b.savedAt || b.cuppingDate).localeCompare(a.savedAt || a.cuppingDate));

    // Extract recent real DiFluid R2 measured EY on this coffee+method if logged (BT-062)
    const measuredRows = sameCoffeeMethod.filter(
      (t) =>
        t.brew.tdsPct !== undefined &&
        t.brew.tdsPct > 0 &&
        t.brew.eyPct !== undefined &&
        t.brew.eyPct >= 13 &&
        t.brew.eyPct <= 26,
    );
    if (measuredRows.length > 0) {
      const avgEy =
        measuredRows.slice(0, 3).reduce((acc, t) => acc + (t.brew.eyPct ?? 0), 0) /
        Math.min(3, measuredRows.length);
      sameCoffeeMeasuredEy = Number(avgEy.toFixed(2));
    }

    const goldLock: TastingRecord | undefined = sameCoffeeMethod.find(
      (t) => t.dialIn.locked,
    );

    if (goldLock) {
      const origTemp = tempF;
      const origGrind = grindUm;
      const origRatio = ratio;
      if (goldLock.brew.tempF !== undefined && !isCold) tempF = goldLock.brew.tempF;

      // BT-060: Honor exact saved `grindSetting` (e.g. "Dial 5.5" -> 55 clicks) on matching grinder!
      const parsedGoldSetting = isSameGrinderLog(goldLock.brew.grinderName)
        ? parseGrinderSettingLabel(request.grinderId, goldLock.brew.grindSetting)
        : null;
      if (parsedGoldSetting !== null) {
        lockedGrinderSetting = parsedGoldSetting;
        grindUm =
          goldLock.brew.grindTargetUm ??
          grinderSettingToMicrons(
            request.grinderId,
            parsedGoldSetting,
            request.grinderCalibration,
          );
      } else if (goldLock.brew.grindTargetUm !== undefined) {
        grindUm = goldLock.brew.grindTargetUm;
      }

      if (goldLock.brew.ratio !== undefined && !hasExplicitRatio) {
        ratio = goldLock.brew.ratio;
      }
      adaptedFromHistory = {
        applied: true,
        source: 'locked_gold',
        basedOnCount: 1,
        tempDeltaF: Number((tempF - origTemp).toFixed(1)),
        grindDeltaUm: Math.round(grindUm - origGrind),
        ratioDelta: Number((ratio - origRatio).toFixed(2)),
        summary: 'Replaying your locked Gold Cup recipe for this exact coffee & brewer.',
        confidence01: 1.0,
      };
      reasons.push({
        factor: 'Locked Gold Cup Replay',
        summary: adaptedFromHistory.summary,
        detail: 'Your verified favorite brew settings override baseline estimates.',
        evidenceTier: 'empirical_personal',
      });
    } else if (sameCoffeeMethod.length > 0) {
      const latest = sameCoffeeMethod[0]!;
      const sym = latest.quick.symptom || latest.dialIn.symptom;
      if (sym && sym !== 'great' && sym !== 'notforme') {
        const advice = diagnoseBrew(sym, undefined, { methodId, techniqueId });
        const d = advice.nextBrewDeltas;

        // BT-060: Anchor from actual logged grinder click when available so bitter -> STRICTLY coarser!
        const parsedPrevSetting = isSameGrinderLog(latest.brew.grinderName)
          ? parseGrinderSettingLabel(request.grinderId, latest.brew.grindSetting)
          : null;
        const baseTemp = latest.brew.tempF ?? tempF;
        const baseGrind =
          parsedPrevSetting !== null
            ? grinderSettingToMicrons(
                request.grinderId,
                parsedPrevSetting,
                request.grinderCalibration,
              )
            : (latest.brew.grindTargetUm ?? grindUm);
        const baseRatio = latest.brew.ratio ?? ratio;

        if (!isCold) tempF = baseTemp + d.tempDeltaF;
        grindUm = baseGrind + d.grindDeltaUm;
        if (!hasExplicitRatio) ratio = baseRatio + d.ratioDelta;
        totalTimeS = Math.max(20, totalTimeS + d.timeDeltaS);

        if (parsedPrevSetting !== null && d.grindDeltaUm !== 0) {
          dialAnchorSetting = parsedPrevSetting;
          dialGrindDirection = d.grindDeltaUm > 0 ? 1 : -1;
        }

        adaptedFromHistory = {
          applied: true,
          source: 'same_coffee_dial',
          basedOnCount: sameCoffeeMethod.length,
          tempDeltaF: d.tempDeltaF,
          grindDeltaUm: d.grindDeltaUm,
          ratioDelta: d.ratioDelta,
          summary: `Dialed in from your last brew ("${sym}"): ${advice.plainSummary}`,
          confidence01: 0.85,
        };
        reasons.push({
          factor: 'Closed-Loop Dial-In',
          summary: adaptedFromHistory.summary,
          detail: advice.likelyCause,
          deltaSummary: `${d.grindDeltaUm >= 0 ? '+' : ''}${d.grindDeltaUm} µm, ${d.tempDeltaF >= 0 ? '+' : ''}${d.tempDeltaF}°F`,
          evidenceTier: 'empirical_personal',
        });
      } else {
        // BT-062: Honor strong non-Gold same-coffee winners (4.0-5.0★ / >=86 CVA / symptom='great')
        const winners = sameCoffeeMethod
          .filter((t) => {
            const ts = t.quick.symptom || t.dialIn.symptom;
            const unresolved = Boolean(ts && ts !== 'great' && ts !== 'notforme');
            return (
              !unresolved &&
              ((t.quick.ratingStars ?? 0) >= 4.0 ||
                (t.cva.totalScore ?? 0) >= 86 ||
                ts === 'great')
            );
          })
          .sort((a, b) => {
            const scoreA =
              (a.quick.ratingStars ?? 3.5) * 20 +
              (a.cva.totalScore ?? 80) +
              (a.quick.symptom === 'great' ? 6 : 0);
            const scoreB =
              (b.quick.ratingStars ?? 3.5) * 20 +
              (b.cva.totalScore ?? 80) +
              (b.quick.symptom === 'great' ? 6 : 0);
            return scoreB - scoreA;
          });

        const bestWinner = winners[0];
        if (bestWinner) {
          const origTemp = tempF;
          const origGrind = grindUm;
          const origRatio = ratio;
          const isFiveStar =
            (bestWinner.quick.ratingStars ?? 0) >= 4.8 ||
            (bestWinner.cva.totalScore ?? 0) >= 90;
          const w = isFiveStar ? 0.85 : 0.75;

          if (bestWinner.brew.tempF !== undefined && !isCold) {
            tempF = Number((tempF * (1 - w) + bestWinner.brew.tempF * w).toFixed(1));
          }

          const parsedWinSetting = isSameGrinderLog(bestWinner.brew.grinderName)
            ? parseGrinderSettingLabel(request.grinderId, bestWinner.brew.grindSetting)
            : null;
          const winnerGrindUm =
            parsedWinSetting !== null
              ? grinderSettingToMicrons(
                  request.grinderId,
                  parsedWinSetting,
                  request.grinderCalibration,
                )
              : bestWinner.brew.grindTargetUm;
          if (winnerGrindUm !== undefined) {
            grindUm = Math.round(grindUm * (1 - w) + winnerGrindUm * w);
          }

          if (bestWinner.brew.ratio !== undefined && !hasExplicitRatio) {
            ratio = Number((ratio * (1 - w) + bestWinner.brew.ratio * w).toFixed(2));
          }

          const starStr =
            bestWinner.quick.ratingStars !== undefined
              ? `${bestWinner.quick.ratingStars}★`
              : bestWinner.cva.totalScore !== undefined
                ? `${bestWinner.cva.totalScore.toFixed(1)} CVA`
                : 'great';
          adaptedFromHistory = {
            applied: true,
            source: 'same_coffee_winner',
            basedOnCount: winners.length,
            tempDeltaF: Number((tempF - origTemp).toFixed(1)),
            grindDeltaUm: Math.round(grindUm - origGrind),
            ratioDelta: Number((ratio - origRatio).toFixed(2)),
            summary: `Anchored to your winning ${starStr} brew on this coffee & brewer.`,
            confidence01: isFiveStar ? 0.92 : 0.82,
          };
          reasons.push({
            factor: `Prior Winning Brew (${starStr})`,
            summary: adaptedFromHistory.summary,
            detail:
              'Blends strongly toward your proven high-rated cup on this exact coffee & brewer.',
            deltaSummary: `${adaptedFromHistory.grindDeltaUm >= 0 ? '+' : ''}${adaptedFromHistory.grindDeltaUm} µm, ${adaptedFromHistory.tempDeltaF >= 0 ? '+' : ''}${adaptedFromHistory.tempDeltaF}°F`,
            evidenceTier: 'empirical_personal',
          });
        }
      }
    } else {
      const learned = learnPreferences(history, coffee, methodId);
      if (learned.sampleCount >= 2 && learned.confidence01 >= 0.25) {
        const appliedTemp = isCold ? 0 : learned.preferredTempOffsetF;
        const appliedGrind = isEspresso
          ? Math.round(learned.preferredGrindOffsetUm * 0.35)
          : learned.preferredGrindOffsetUm;
        const appliedRatio = !hasExplicitRatio
          ? isEspresso
            ? Number((learned.preferredRatioOffset * 0.25).toFixed(2))
            : learned.preferredRatioOffset
          : 0;

        tempF += appliedTemp;
        grindUm += appliedGrind;
        ratio += appliedRatio;

        adaptedFromHistory = {
          applied:
            Math.abs(appliedTemp) > 0 ||
            Math.abs(appliedGrind) > 0 ||
            Math.abs(appliedRatio) > 0,
          source: 'cross_coffee_preference',
          basedOnCount: learned.sampleCount,
          tempDeltaF: appliedTemp,
          grindDeltaUm: appliedGrind,
          ratioDelta: appliedRatio,
          summary: learned.summary,
          confidence01: learned.confidence01,
        };
        if (adaptedFromHistory.applied) {
          reasons.push({
            factor: 'Personal Palate Adaptation',
            summary: learned.summary,
            detail:
              'Conservative Empirical Bayes nudge derived from your previous liked cups across similar coffees.',
            deltaSummary: `${appliedGrind >= 0 ? '+' : ''}${appliedGrind} µm, ${appliedTemp >= 0 ? '+' : ''}${appliedTemp}°F, ${appliedRatio >= 0 ? '+' : ''}${appliedRatio} ratio`,
            evidenceTier: 'empirical_personal',
          });
        }
      }
    }
  }

  // --- FACTOR 11: Brewing Altitude Boiling-Point Cap (ISA + Clausius-Clapeyron — BT-065) ---
  const altitudeM =
    request.altitudeM !== undefined && Number.isFinite(request.altitudeM)
      ? request.altitudeM
      : (request.altitudeFt !== undefined && Number.isFinite(request.altitudeFt)
          ? request.altitudeFt
          : 0) * 0.3048;
  const altitudeBoilCapC = boilingPointAtAltitudeC(altitudeM);
  const altitudeBoilCapF = cToF(altitudeBoilCapC);
  const practicalPourCapF = Number((altitudeBoilCapF - 0.5).toFixed(1));
  let wasBoilCapped = false;

  // Compare against sea-level-clamped target so low altitudes (e.g. 820 ft, boil=210.6°F) NEVER falsely show "(Alt)" at 210°F!
  const seaLevelTargetTempF = isCold
    ? clamp(Math.round(tempF), 38, 75)
    : Number(clamp(tempF, 175, 210).toFixed(1));

  if (!isCold && altitudeM > 0 && practicalPourCapF < seaLevelTargetTempF - 0.05) {
    const deficitC = fToC(seaLevelTargetTempF) - fToC(practicalPourCapF);
    tempF = practicalPourCapF;
    wasBoilCapped = true;
    const compUm = Math.round(Math.max(8, deficitC * 12));
    if (lockedGrinderSetting === null) {
      grindUm -= isEspresso ? Math.round(compUm * 0.4) : compUm;
    }
    warnings.push(
      `Altitude boiling cap (${altitudeBoilCapF}°F / ${altitudeBoilCapC}°C at ${Math.round(altitudeM)}m): capped brew temp and fined grind -${compUm} µm to preserve extraction.`,
    );
    reasons.push({
      factor: `Altitude Boiling Cap (${Math.round(altitudeM)}m)`,
      summary: `Capped water at ${tempF}°F (boil = ${altitudeBoilCapF}°F) and compensated -${compUm} µm finer.`,
      detail:
        'Lower barometric pressure reduces water’s boiling point per the Clausius-Clapeyron relation; grinding finer recovers lost thermal extraction rate.',
      deltaSummary: `Cap ${tempF}°F, -${compUm} µm`,
      evidenceTier: 'peer_reviewed',
      citation: 'ISA Troposphere + Clausius-Clapeyron boiling relation',
    });
  }

  // --- Clamp All Physical Parameters Strictly Within Safe Method Bounds ---
  ratio = Number(clamp(ratio, method.minRatio, method.maxRatio).toFixed(2));
  tempF = isCold
    ? clamp(Math.round(tempF), 38, 75)
    : Number(clamp(tempF, 175, Math.min(210, practicalPourCapF)).toFixed(1));
  const tempC = fToC(tempF);
  grindUm = Math.round(
    clamp(grindUm, method.grindRangeUm[0], method.grindRangeUm[1]),
  );

  // Dose & Water reconciliation — preserve user's exact targetWaterG (e.g. 250.0g / 500.0g)
  // AND preserve exact target/locked ratio (never clobbering Gold-locked 16.4 due to 0.1g dose rounding).
  // Espresso guardrail (BT-047): cap unoverridden target yield to [18g, 90g] and basket dose to [7g, 32g]
  // so accidental filter-scale water carryover (e.g. 250g V60) NEVER creates an impossible 117g portafilter dose!
  let doseG: number;
  let waterG: number;
  if (
    request.targetDoseG !== undefined &&
    Number.isFinite(request.targetDoseG) &&
    request.targetDoseG > 0
  ) {
    doseG = r1(clamp(request.targetDoseG, 4, 250));
    waterG = r1(doseG * ratio);
  } else {
    const requestedWater =
      request.targetWaterG !== undefined &&
      Number.isFinite(request.targetWaterG) &&
      request.targetWaterG > 0
        ? request.targetWaterG
        : method.defaultWaterG;
    if (isEspresso) {
      const clampedYield = r1(clamp(requestedWater, 18, 90));
      if (requestedWater > 90) {
        warnings.push(
          `Espresso target yield capped from ${Math.round(requestedWater)}g to ${clampedYield}g (realistic espresso range: 18–90g out).`,
        );
      }
      waterG = clampedYield;
      const rawDose = waterG / ratio;
      doseG = r1(clamp(rawDose, 7, 32));
      if (rawDose < 7 || rawDose > 32) {
        waterG = r1(doseG * ratio);
      }
    } else {
      waterG = r1(clamp(requestedWater, 15, 3000));
      const rawDose = waterG / ratio;
      doseG = r1(clamp(rawDose, 4, 250));
      if (rawDose < 4 || rawDose > 250) {
        waterG = r1(doseG * ratio);
      }
    }
  }

  const iceG = iceShare > 0 ? r1(waterG * iceShare) : 0;
  const hotWaterG = r1(waterG - iceG);
  const isLightRoast =
    coffee.roastLevel === 'light' || coffee.roastLevel === 'medium_light';
  const effectiveBloomMult = isLightRoast
    ? Math.max(2.5, co2.bloomMultiplier)
    : Math.max(2.2, co2.bloomMultiplier);
  const effectiveBloomTimeS = isLightRoast
    ? Math.max(40, co2.bloomTimeS)
    : Math.max(35, co2.bloomTimeS);
  // Tight-chamber concentrated brewers (Phin, Moka, Turkish) bloom at authentic chamber
  // proportions (1.3-1.8x) so CO2 freshness scales smoothly without hitting the water cap.
  const isTightChamber =
    methodId === 'phin' || methodId === 'moka' || methodId === 'turkish';
  const bloomWaterG =
    isCold || isEspresso
      ? 0
      : isTightChamber
        ? r1(Math.min(hotWaterG * 0.42, doseG * (effectiveBloomMult * 0.6)))
        : r1(Math.min(hotWaterG * 0.35, doseG * effectiveBloomMult));
  const bloomTimeS = isCold || isEspresso ? 0 : effectiveBloomTimeS;

  // Map microns -> calibrated grinder setting (honoring locked Gold Cup setting & bitter/sour directionality!)
  let mappedGrind = micronsToGrinderSetting(
    request.grinderId,
    grindUm,
    request.grinderCalibration,
  );
  if (lockedGrinderSetting !== null) {
    mappedGrind = {
      grinder: grinderProfile,
      setting: lockedGrinderSetting,
      label: formatGrinderSetting(grinderProfile, lockedGrinderSetting),
      clamped: false,
    };
  } else if (dialAnchorSetting !== null && dialGrindDirection !== 0) {
    const step = grinderProfile.stepSize >= 1 ? grinderProfile.stepSize : grinderProfile.stepSize;
    if (
      dialGrindDirection > 0 &&
      mappedGrind.setting <= dialAnchorSetting &&
      dialAnchorSetting < grinderProfile.maxSetting
    ) {
      const nudgedSetting = Math.min(
        grinderProfile.maxSetting,
        Number((dialAnchorSetting + step).toFixed(2)),
      );
      mappedGrind = {
        grinder: grinderProfile,
        setting: nudgedSetting,
        label: formatGrinderSetting(grinderProfile, nudgedSetting),
        clamped: nudgedSetting >= grinderProfile.maxSetting,
      };
      grindUm = Math.round(
        clamp(
          grinderSettingToMicrons(
            request.grinderId,
            nudgedSetting,
            request.grinderCalibration,
          ),
          method.grindRangeUm[0],
          method.grindRangeUm[1],
        ),
      );
    } else if (
      dialGrindDirection < 0 &&
      mappedGrind.setting >= dialAnchorSetting &&
      dialAnchorSetting > grinderProfile.minSetting
    ) {
      const nudgedSetting = Math.max(
        grinderProfile.minSetting,
        Number((dialAnchorSetting - step).toFixed(2)),
      );
      mappedGrind = {
        grinder: grinderProfile,
        setting: nudgedSetting,
        label: formatGrinderSetting(grinderProfile, nudgedSetting),
        clamped: nudgedSetting <= grinderProfile.minSetting,
      };
      grindUm = Math.round(
        clamp(
          grinderSettingToMicrons(
            request.grinderId,
            nudgedSetting,
            request.grinderCalibration,
          ),
          method.grindRangeUm[0],
          method.grindRangeUm[1],
        ),
      );
    }
  }
  const isFilterFocusedGrinder =
    Boolean(grinderProfile.filterOnly) || grinderProfile.id === 'timemore-s3';
  const nearZeroPoint =
    mappedGrind.clamped ||
    mappedGrind.setting <= grinderProfile.minSetting + 2 * grinderProfile.stepSize;

  if (methodId === 'turkish' && (isFilterFocusedGrinder || nearZeroPoint)) {
    warnings.push(
      `Burr-rub limit: ${grinderProfile.name} is a filter-focused grinder — true powder-fine Turkish (~150 µm) sits at or below burr zero-point (${mappedGrind.label}); back off a few clicks or use a dedicated Turkish/espresso grinder to prevent burr contact.`,
    );
  } else if (isEspresso && nearZeroPoint && !grinderProfile.filterOnly && grinderProfile.id !== 'timemore-s3') {
    warnings.push(
      `Burr-rub limit: target espresso grind (${grindUm} µm) sits right at ${grinderProfile.name}'s zero-point (${mappedGrind.label}) — verify burr clearance before grinding.`,
    );
  } else if (mappedGrind.clamped) {
    warnings.push(
      `Target grind (${grindUm} µm) sits near the limit of ${mappedGrind.grinder.name} (${mappedGrind.label}).`,
    );
  }

  const predictedOpticalD50Um = predictOmniOpticalD50Um(
    mappedGrind.grinder.id,
    mappedGrind.setting,
    request.omniCalibration,
  );

  // Dynamic brew duration responding to dose/water batch size, grind resistance, process fines, roast & CO2 (BT-062)
  if (!isCold && !isEspresso) {
    const volDeltaS = Math.round(
      clamp((waterG - method.defaultWaterG) * 0.14, -28, 65),
    );
    const grindDragS = Math.round(
      clamp((method.defaultGrindUm - grindUm) * 0.18, -22, 30),
    );
    const processDragS =
      coffee.process === 'anaerobic' ||
      coffee.process === 'carbonic' ||
      coffee.process === 'co_ferment' ||
      coffee.process === 'thermal_shock'
        ? 15
        : coffee.process === 'natural'
          ? 12
          : coffee.process === 'wet_hulled'
            ? 10
            : coffee.process === 'honey'
              ? 6
              : 0;
    const decafDragS = coffee.decaf && isGravityFilter ? 18 : 0;
    const roastTimeS =
      coffee.roastLevel === 'light'
        ? 6
        : coffee.roastLevel === 'medium_light'
          ? 3
          : coffee.roastLevel === 'medium_dark'
            ? -5
            : coffee.roastLevel === 'dark'
              ? -9
              : 0;
    const co2TimeS =
      co2.stage === 'peak_degas'
        ? 12
        : co2.stage === 'fresh'
          ? 6
          : co2.stage === 'aged'
            ? -6
            : 0;

    totalTimeS = Math.round(
      clamp(
        totalTimeS +
          volDeltaS +
          grindDragS +
          processDragS +
          decafDragS +
          roastTimeS +
          co2TimeS,
        Math.max(60, Math.round(method.defaultBrewTimeS * 0.65)),
        Math.round(method.defaultBrewTimeS * 1.65),
      ),
    );
  } else if (isEspresso) {
    const grindShotS = Math.round(
      clamp((method.defaultGrindUm - grindUm) * 0.15, -5, 7),
    );
    totalTimeS = Math.round(clamp(totalTimeS + grindShotS, 23, 38));
  }

  // Dynamic physically-responsive target EY% + exact mass-balance inverse TDS solver (BT-062 & BT-065)
  const roastCeiling =
    coffee.roastLevel === 'light'
      ? 19.9
      : coffee.roastLevel === 'medium_light'
        ? 20.4
        : coffee.roastLevel === 'medium'
          ? 20.2
          : coffee.roastLevel === 'medium_dark'
            ? 19.5
            : coffee.roastLevel === 'dark'
              ? 18.8
              : 20.0;
  const processEyShift =
    coffee.process === 'anaerobic' ||
    coffee.process === 'carbonic' ||
    coffee.process === 'co_ferment' ||
    coffee.process === 'thermal_shock'
      ? 0.9
      : coffee.process === 'natural'
        ? 0.55
        : coffee.process === 'wet_hulled'
          ? 0.45
          : coffee.process === 'honey'
            ? 0.3
            : 0;
  const elevEyShift =
    effElevClass === 'very_high'
      ? -0.4
      : effElevClass === 'high'
        ? -0.15
        : effElevClass === 'low'
          ? 0.3
          : 0;
  const decafPenalty = coffee.decaf ? -1.3 : 0;
  const waterEyShift = clamp(
    (waterProfile.ghPpm - 68) * 0.004 - (waterProfile.khPpm - 40) * 0.003,
    -0.4,
    0.4,
  );
  // Subtle kinetic adjustment (damped so roast/process solubility differences aren't cancelled out)
  const kineticsScale = method.extractionPhysics === 'immersion' ? 0.15 : 0.35;
  const paramEyShift = clamp(
    kineticsScale *
      ((tempF - method.defaultTempF) * 0.05 +
        ((method.defaultGrindUm - grindUm) / 100) * 0.3 +
        (ratio - method.defaultRatio) * 0.25),
    -0.9,
    0.9,
  );
  const methodMidEy =
    (method.targetEyRangePct[0] + method.targetEyRangePct[1]) / 2;
  let targetEyPct = clamp(
    (roastCeiling * 0.65 + methodMidEy * 0.35) +
      processEyShift +
      elevEyShift +
      decafPenalty +
      waterEyShift +
      paramEyShift,
    16.5,
    methodId === 'phin' ? 18.6 : 22.6,
  );
  if (sameCoffeeMeasuredEy !== undefined) {
    targetEyPct = clamp(
      targetEyPct * 0.65 + sameCoffeeMeasuredEy * 0.35,
      15.5,
      23.0,
    );
  }

  const expectedYieldG = isEspresso
    ? waterG
    : r1(Math.max(waterG * 0.45, waterG - doseG * method.retentionRatio));

  // Exact mass-balance inverse TDS solver guaranteeing <= 0.05% EY<->TDS conservation across ALL 14 methods & bases!
  // Physical note (Liang et al. 2021): full immersion equilibrium TDS is governed by total-water partition
  // regardless of whether the user chooses 'liang' or 'beverage' reporting basis (toggling display basis
  // changes reported EY, never magically inflating Cold Brew / French Press TDS!).
  const requestedBasis: ImmersionEyBasis = request.immersionBasis ?? 'liang';
  const effectiveBasis: ImmersionEyBasis =
    method.extractionPhysics === 'immersion' || method.extractionPhysics === 'hybrid'
      ? requestedBasis
      : 'beverage';
  const targetE = targetEyPct / 100;
  const rWater = waterG / doseG;
  const rBev = expectedYieldG / doseG;

  let solvedTdsPct: number;
  if (method.extractionPhysics === 'immersion') {
    // Exact inverse of Liang Eq. 4: E = [t / (1 - t)] * R_water => t = E / (R_water + E)
    solvedTdsPct = (targetE / (rWater + targetE)) * 100;
  } else if (method.extractionPhysics === 'hybrid' && effectiveBasis === 'liang') {
    // Exact fixed-point inverse of 0.55 * t * R_bev + 0.45 * [t / (1 - t)] * R_water = E
    let t = targetE / Math.max(0.1, 0.55 * rBev + 0.45 * rWater);
    for (let iter = 0; iter < 5; iter++) {
      const denom = 0.55 * rBev + (0.45 * rWater) / Math.max(0.5, 1 - t);
      t = targetE / Math.max(0.1, denom);
    }
    solvedTdsPct = t * 100;
  } else {
    solvedTdsPct = (targetEyPct * doseG) / expectedYieldG;
  }
  const predictedTdsPct = Number(clamp(solvedTdsPct, 0.3, 18.0).toFixed(2));

  const eyResult = computeExtractionYield({
    methodId,
    doseG,
    waterG,
    beverageOutG: expectedYieldG,
    tdsPct: predictedTdsPct,
    basis: effectiveBasis,
  });

  const extractionZone: BrewRecipe['extractionZone'] =
    eyResult.eyPct < 18.0
      ? 'under'
      : eyResult.eyPct > 22.5
        ? 'over'
        : 'balanced';

  const strengthZone: BrewRecipe['strengthZone'] =
    predictedTdsPct < 1.15
      ? 'light'
      : predictedTdsPct <= 1.55
        ? 'balanced'
        : predictedTdsPct <= 2.4
          ? 'strong'
          : 'concentrated';

  // Generate authentic timed PourStep[] schedule
  const steps = buildPourSteps({
    methodId,
    techniqueId,
    doseG,
    waterG,
    hotWaterG,
    iceG,
    expectedYieldG,
    bloomWaterG,
    bloomTimeS,
    totalTimeS,
    tempF,
    pulse46,
    gentleAgitation,
  });

  const finalStepEnd = steps[steps.length - 1]?.endTimeS ?? totalTimeS;

  return {
    methodId,
    techniqueId,
    doseG,
    waterG,
    hotWaterG,
    iceG,
    ratio,
    expectedYieldG,
    tempF,
    tempC,
    altitudeBoilCapF,
    altitudeBoilCapC,
    wasBoilCapped,
    grindUm,
    predictedOpticalD50Um,
    grinderId: mappedGrind.grinder.id,
    grinderName: mappedGrind.grinder.name,
    grinderSetting: mappedGrind.setting,
    grinderSettingLabel: mappedGrind.label,
    bloomWaterG,
    bloomTimeS,
    totalTimeS: Math.max(totalTimeS, finalStepEnd),
    steps,
    predictedTdsPct,
    predictedEyPct: eyResult.eyPct,
    predictedEyBeveragePct: eyResult.eyBeveragePct,
    predictedEyTotalWaterPct: eyResult.eyTotalWaterPct,
    eyBasis: eyResult.basis,
    eyBasisLabel: eyResult.eyBasisLabel,
    extractionZone,
    strengthZone,
    co2FreshnessDays: co2.days,
    co2FreshnessStage: co2.stage,
    reasons,
    adaptedFromHistory,
    warnings,
  };
}

export interface RecipeDialInDeltaInput {
  readonly grindDeltaUm: number;
  readonly tempDeltaF: number;
  readonly timeDeltaS: number;
}

/**
 * Physics-safe dial-in delta applier for an existing `BrewRecipe` (S4-CORE-2).
 *   - Keeps Cold Brew strictly inside `[38°F, 75°F]` (never jumping to `175°F`!).
 *   - Keeps hot brewers within `[175°F, min(210°F, altitudeBoilCapF - 1°F)]`.
 *   - Re-syncs any PourStep label/instruction referencing the old peak temperature
 *     (e.g. Turkish Steps 1–3 and Siphon Step 1) so the stat card and Step 1 ALWAYS agree 100%.
 */
export function applyRecipeDialInDeltas(
  recipe: BrewRecipe,
  deltas: RecipeDialInDeltaInput,
  calibration?: UserGrinderCalibration,
): BrewRecipe {
  const grindDelta = Number.isFinite(deltas.grindDeltaUm) ? deltas.grindDeltaUm : 0;
  const tempDelta = Number.isFinite(deltas.tempDeltaF) ? deltas.tempDeltaF : 0;
  const timeDelta = Number.isFinite(deltas.timeDeltaS) ? deltas.timeDeltaS : 0;

  if (grindDelta === 0 && tempDelta === 0 && timeDelta === 0) {
    return recipe;
  }

  const method = getBrewMethod(recipe.methodId);
  const isCold = recipe.methodId === 'cold';
  const nextGrindUm = Math.round(
    clamp(
      recipe.grindUm + grindDelta,
      method.grindRangeUm[0],
      method.grindRangeUm[1],
    ),
  );
  const mapped = micronsToGrinderSetting(
    recipe.grinderId,
    nextGrindUm,
    calibration,
  );

  const practicalCapF = Number((recipe.altitudeBoilCapF - 0.5).toFixed(1));
  const nextTempF = isCold
    ? clamp(Math.round(recipe.tempF), 38, 75)
    : Number(
        clamp(recipe.tempF + tempDelta, 175, Math.min(210, practicalCapF)).toFixed(
          1,
        ),
      );
  const nextTempC = fToC(nextTempF);

  const oldRoundedF = Math.round(recipe.tempF);
  const newRoundedF = Math.round(nextTempF);
  const syncedSteps =
    oldRoundedF !== newRoundedF
      ? recipe.steps.map((step) => {
          const oldToken = `${oldRoundedF}°F`;
          const newToken = `${newRoundedF}°F`;
          if (
            !step.label.includes(oldToken) &&
            !step.instruction.includes(oldToken)
          ) {
            return step;
          }
          return {
            ...step,
            label: step.label.split(oldToken).join(newToken),
            instruction: step.instruction.split(oldToken).join(newToken),
          };
        })
      : recipe.steps;

  const minTimeS = isCold ? 28800 : 20;
  const nextTotalTimeS = Math.max(
    minTimeS,
    Math.round(recipe.totalTimeS + timeDelta),
  );

  return {
    ...recipe,
    grindUm: nextGrindUm,
    grinderSetting: mapped.setting,
    grinderSettingLabel: mapped.label,
    tempF: nextTempF,
    tempC: nextTempC,
    totalTimeS: nextTotalTimeS,
    steps: syncedSteps,
  };
}

// ---------------------------------------------------------------------------
// 5. Method-Aware SCA Brewing Control Chart Projection (Screen 4 Crisp 2D SVG)
// ---------------------------------------------------------------------------

export interface ControlChartPoint {
  id: string;
  label: string;
  eyPct: number;
  tdsPct: number;
  /** Normalized [0, 1] plot coordinates (x = EY left->right, y = TDS bottom->top). */
  xNorm: number;
  yNorm: number;
  kind: 'current' | 'history' | 'gold';
  date?: string;
  methodId?: LegacyRecordMethodId;
  ratingStars?: number;
  cvaScore?: number;
  isModeled: boolean;
}

export interface ControlChartAxis {
  min: number;
  max: number;
  ticks: number[];
  label: string;
}

export interface ControlChartRatioLine {
  ratio: number;
  label: string;
  x0Norm: number;
  y0Norm: number;
  x1Norm: number;
  y1Norm: number;
}

export interface ControlChartData {
  methodId: BrewMethodId;
  chartRegime: 'filter' | 'concentrate' | 'espresso';
  eyAxis: ControlChartAxis;
  tdsAxis: ControlChartAxis;
  sweetSpot: {
    eyMin: number;
    eyMax: number;
    tdsMin: number;
    tdsMax: number;
    x0Norm: number;
    x1Norm: number;
    y0Norm: number;
    y1Norm: number;
  };
  ratioLines: ControlChartRatioLine[];
  currentPoint: ControlChartPoint;
  historyPoints: ControlChartPoint[];
  eyBasis: ImmersionEyBasis;
  eyBasisNote: string;
}

function chartRegimeForMethod(
  methodId: BrewMethodId,
): 'filter' | 'concentrate' | 'espresso' {
  if (methodId === 'espresso') return 'espresso';
  if (
    methodId === 'moka' ||
    methodId === 'turkish' ||
    methodId === 'phin' ||
    methodId === 'cold'
  ) {
    return 'concentrate';
  }
  return 'filter';
}

function buildNumericTicks(min: number, max: number, step: number): number[] {
  const ticks: number[] = [];
  const start = Math.ceil(min / step) * step;
  for (let v = start; v <= max + step * 0.001; v += step) {
    ticks.push(Number(v.toFixed(2)));
  }
  return ticks;
}

function clipRatioLineToBounds(
  ratio: number,
  slopeTdsPerEy: number,
  eyMin: number,
  eyMax: number,
  tdsMin: number,
  tdsMax: number,
): { ey0: number; tds0: number; ey1: number; tds1: number } | null {
  // TDS = slopeTdsPerEy * EY -> find intersection segment with [eyMin, eyMax] x [tdsMin, tdsMax]
  if (slopeTdsPerEy <= 0 || !Number.isFinite(slopeTdsPerEy)) return null;
  const eyFromTdsMin = tdsMin / slopeTdsPerEy;
  const eyFromTdsMax = tdsMax / slopeTdsPerEy;
  const ey0 = Math.max(eyMin, eyFromTdsMin);
  const ey1 = Math.min(eyMax, eyFromTdsMax);
  if (ey1 <= ey0 + 0.1) return null;
  const tds0 = ey0 * slopeTdsPerEy;
  const tds1 = ey1 * slopeTdsPerEy;
  if (!Number.isFinite(ratio)) return null;
  return { ey0, tds0, ey1, tds1 };
}

/**
 * Project the current brew recipe and matching historical brews onto an authentic,
 * method-aware SCA Brewing Control Chart (Extraction Yield % vs. Strength TDS %).
 * Automatically scales axes for Filter/Immersion, Concentrate (Moka/Turkish/Phin/Cold),
 * and 9-Bar Espresso, with clipped constant-ratio iso-lines and normalized SVG coordinates.
 */
export function buildControlChartData(
  recipe: BrewRecipe,
  history: readonly TastingRecord[] = [],
  coffee?: Pick<CoffeeBag, 'coffeeId' | 'legacyCoffeeIds' | 'roaster' | 'name'>,
): ControlChartData {
  const method = getBrewMethod(recipe.methodId);
  const regime = chartRegimeForMethod(recipe.methodId);

  // Extract matching historical points for this coffee in the same strength regime
  const idSet = new Set<string>();
  let coffeeIdentity: string | null = null;
  if (coffee) {
    if (coffee.coffeeId) idSet.add(coffee.coffeeId.trim().toLowerCase());
    for (const lid of coffee.legacyCoffeeIds ?? []) {
      if (lid) idSet.add(lid.trim().toLowerCase());
    }
    const k = normalizeCoffeeIdentityKey(coffee.roaster, coffee.name);
    if (k !== '||') coffeeIdentity = k;
  }

  interface RawHistPoint {
    id: string;
    label: string;
    eyPct: number;
    tdsPct: number;
    kind: 'history' | 'gold';
    date: string;
    methodId: LegacyRecordMethodId;
    ratingStars?: number;
    cvaScore?: number;
    isModeled: boolean;
  }

  const rawHist: RawHistPoint[] = [];
  if (history.length > 0 && coffee) {
    const matched = history
      .filter((t) => {
        const cid = t.coffeeId.trim().toLowerCase();
        const rk = normalizeCoffeeIdentityKey(t.coffee.roaster, t.coffee.coffeeName);
        return idSet.has(cid) || (coffeeIdentity !== null && rk === coffeeIdentity);
      })
      .sort((a, b) => {
        const da = a.cuppingDate || a.savedAt.slice(0, 10) || '';
        const db = b.cuppingDate || b.savedAt.slice(0, 10) || '';
        return da.localeCompare(db);
      });

    let tryNum = 0;
    for (const t of matched) {
      tryNum++;
      let ey = t.brew.eyPct;
      let tds = t.brew.tdsPct;
      let isModeled = false;

      // Recompute EY if refractometer TDS + brew masses were logged without EY
      if (
        (ey === undefined || !Number.isFinite(ey)) &&
        tds !== undefined &&
        Number.isFinite(tds) &&
        tds > 0 &&
        t.brew.doseG &&
        t.brew.waterG
      ) {
        const calc = computeExtractionYield({
          methodId: recipe.methodId,
          doseG: t.brew.doseG,
          waterG: t.brew.waterG,
          beverageOutG: t.brew.outG,
          tdsPct: tds,
          basis: recipe.eyBasis,
        });
        ey = calc.eyPct;
      }

      // Fall back to modeled EY & modeled TDS when refractometer wasn't used
      if (
        (ey === undefined || !Number.isFinite(ey)) &&
        t.brew.eyModelPct !== undefined &&
        Number.isFinite(t.brew.eyModelPct)
      ) {
        ey = t.brew.eyModelPct;
        isModeled = true;
      }
      if (
        ey !== undefined &&
        Number.isFinite(ey) &&
        (tds === undefined || !Number.isFinite(tds) || tds <= 0)
      ) {
        const effRatio = t.brew.ratio ?? recipe.ratio;
        const denom =
          method.extractionPhysics === 'immersion' || recipe.methodId === 'espresso'
            ? Math.max(1, effRatio)
            : Math.max(1, effRatio - method.retentionRatio);
        tds = Number((ey / denom).toFixed(2));
        isModeled = true;
      }

      if (
        ey === undefined ||
        tds === undefined ||
        !Number.isFinite(ey) ||
        !Number.isFinite(tds) ||
        ey <= 0 ||
        tds <= 0
      ) {
        continue;
      }

      // Skip wildly cross-regime outliers (e.g. a 10% TDS espresso dot on a 1.3% filter chart)
      if (regime === 'filter' && tds > 3.2) continue;
      if (regime === 'espresso' && tds < 3.5) continue;

      rawHist.push({
        id: t.id,
        label: `Try #${tryNum}`,
        eyPct: Number(ey.toFixed(2)),
        tdsPct: Number(tds.toFixed(2)),
        kind: t.dialIn.locked ? 'gold' : 'history',
        date: t.cuppingDate || t.savedAt.slice(0, 10),
        methodId: t.brew.methodId,
        ratingStars: t.quick.ratingStars,
        cvaScore: t.cva.totalScore,
        isModeled,
      });
    }
  }

  // Baseline axis domains per regime, expanded cleanly if current/history points sit near edges
  let eyMin = 14;
  let eyMax = 26;
  let tdsMin = regime === 'espresso' ? 6.0 : regime === 'concentrate' ? 1.5 : 0.9;
  let tdsMax = regime === 'espresso' ? 14.0 : regime === 'concentrate' ? 5.0 : 1.8;
  const tdsStep = regime === 'espresso' ? 2.0 : regime === 'concentrate' ? 0.5 : 0.15;

  const allEys = [
    recipe.predictedEyPct,
    method.targetEyRangePct[0],
    method.targetEyRangePct[1],
    ...rawHist.map((p) => p.eyPct),
  ];
  const allTdss = [
    recipe.predictedTdsPct,
    method.targetTdsRangePct[0],
    method.targetTdsRangePct[1],
    ...rawHist.map((p) => p.tdsPct),
  ];

  const minPointEy = Math.min(...allEys);
  const maxPointEy = Math.max(...allEys);
  if (minPointEy < eyMin + 0.5) eyMin = Math.max(8, Math.floor(minPointEy - 1));
  if (maxPointEy > eyMax - 0.5) eyMax = Math.min(32, Math.ceil(maxPointEy + 1));

  const minPointTds = Math.min(...allTdss);
  const maxPointTds = Math.max(...allTdss);
  if (minPointTds < tdsMin + tdsStep * 0.25) {
    tdsMin = Math.max(
      0.2,
      Number((Math.floor((minPointTds - tdsStep * 0.5) / tdsStep) * tdsStep).toFixed(2)),
    );
  }
  if (maxPointTds > tdsMax - tdsStep * 0.25) {
    tdsMax = Number(
      (Math.ceil((maxPointTds + tdsStep * 0.5) / tdsStep) * tdsStep).toFixed(2),
    );
  }

  const normX = (ey: number): number =>
    Number(clamp((ey - eyMin) / Math.max(0.1, eyMax - eyMin), 0, 1).toFixed(4));
  const normY = (tds: number): number =>
    Number(clamp((tds - tdsMin) / Math.max(0.05, tdsMax - tdsMin), 0, 1).toFixed(4));

  const sweetSpot = {
    eyMin: method.targetEyRangePct[0],
    eyMax: method.targetEyRangePct[1],
    tdsMin: method.targetTdsRangePct[0],
    tdsMax: method.targetTdsRangePct[1],
    x0Norm: normX(method.targetEyRangePct[0]),
    x1Norm: normX(method.targetEyRangePct[1]),
    y0Norm: normY(method.targetTdsRangePct[0]),
    y1Norm: normY(method.targetTdsRangePct[1]),
  };

  // Constant-ratio diagonal iso-lines
  const candidateRatios =
    regime === 'espresso'
      ? [1.5, 2.0, 2.5, 3.0]
      : regime === 'concentrate'
        ? [6, 8, 10, 12]
        : [13, 15, 16, 17, 18];

  const ratioLines: ControlChartRatioLine[] = [];
  for (const r of candidateRatios) {
    const denom =
      regime === 'espresso' ||
      (method.extractionPhysics === 'immersion' && recipe.eyBasis === 'liang')
        ? r
        : Math.max(1, r - method.retentionRatio);
    const slope = 1 / denom;
    const seg = clipRatioLineToBounds(r, slope, eyMin, eyMax, tdsMin, tdsMax);
    if (!seg) continue;
    ratioLines.push({
      ratio: r,
      label: `1:${r}`,
      x0Norm: normX(seg.ey0),
      y0Norm: normY(seg.tds0),
      x1Norm: normX(seg.ey1),
      y1Norm: normY(seg.tds1),
    });
  }

  const currentPoint: ControlChartPoint = {
    id: 'current-recipe',
    label: 'This Brew',
    eyPct: recipe.predictedEyPct,
    tdsPct: recipe.predictedTdsPct,
    xNorm: normX(recipe.predictedEyPct),
    yNorm: normY(recipe.predictedTdsPct),
    kind: 'current',
    methodId: recipe.methodId,
    isModeled: true,
  };

  const historyPoints: ControlChartPoint[] = rawHist.map((h) => ({
    ...h,
    xNorm: normX(h.eyPct),
    yNorm: normY(h.tdsPct),
  }));

  const eyBasisNote =
    recipe.eyBasis === 'liang' && method.extractionPhysics === 'immersion'
      ? 'Liang (2021) total-water immersion EY basis'
      : recipe.eyBasis === 'liang' && method.extractionPhysics === 'hybrid'
        ? 'Hybrid percolation/immersion EY basis'
        : 'Gagné / SCA beverage-weight EY basis';

  return {
    methodId: recipe.methodId,
    chartRegime: regime,
    eyAxis: {
      min: eyMin,
      max: eyMax,
      ticks: buildNumericTicks(eyMin, eyMax, 2),
      label: 'Extraction Yield (EY %)',
    },
    tdsAxis: {
      min: tdsMin,
      max: tdsMax,
      ticks: buildNumericTicks(tdsMin, tdsMax, tdsStep),
      label: 'Strength (TDS %)',
    },
    sweetSpot,
    ratioLines,
    currentPoint,
    historyPoints,
    eyBasis: recipe.eyBasis,
    eyBasisNote,
  };
}

// ---------------------------------------------------------------------------
// 6. Physics-Driven Pour-Flow Sparkline Data (Screen 3 Technique Wave Cards)
// ---------------------------------------------------------------------------

export interface PourCurvePoint {
  /** Normalized elapsed time in [0, 1]. */
  t01: number;
  /** Normalized active pour flow intensity in [0, 1]. */
  flow01: number;
  /** Strictly non-decreasing cumulative liquid fraction in [0, 1]. */
  cumulative01: number;
  phase: PourPhaseKind;
}

export interface TechniquePourCurve {
  techniqueId: BrewTechniqueId;
  methodId: BrewMethodId;
  /** Concise 3–5 word taste outcome for the Technique Card subtitle. */
  tasteOutcome: string;
  pourCount: number;
  iceFraction: number;
  points: PourCurvePoint[];
}

const TECHNIQUE_TASTE_OUTCOMES: Record<BrewTechniqueId, string> = {
  standard: 'Balanced sweetness & clarity',
  pulse: 'Bright layered pulse control',
  flash: 'Crisp aromatic flash-chill',
  iceafter: 'Smooth slow-chilled body',
};

const REFERENCE_CURVE_COFFEE: CoffeeBag = {
  id: 'curve-ref',
  coffeeId: 'curve-ref',
  roaster: 'Reference',
  name: 'Balanced Washed',
  origin: 'Colombia',
  species: 'arabica',
  blend: false,
  roastLevel: 'medium',
  process: 'washed',
  decaf: false,
  elevationClass: 'mid',
  roastDate: '2026-12-16',
  bagNotes: ['Caramel', 'Citrus'],
};

/**
 * Compute normalized, physics-driven pour-rhythm curve points directly from
 * `synthesizeBrewRecipe()`'s real timed `PourStep[]` schedule (zero fake squiggles).
 */
export function buildTechniquePourCurve(
  techniqueId: BrewTechniqueId,
  methodId: BrewMethodId = 'v60',
): TechniquePourCurve {
  const effectiveMethodId: BrewMethodId = isTechniqueCompatible(
    methodId,
    techniqueId,
  )
    ? methodId
    : 'v60';

  const recipe = synthesizeBrewRecipe({
    coffee: REFERENCE_CURVE_COFFEE,
    methodId: effectiveMethodId,
    techniqueId,
    grinderId: 'timemore-s3',
    brewDate: '2026-12-30',
  });

  const totalS = Math.max(1, recipe.totalTimeS);
  const iceFraction =
    recipe.waterG > 0 ? Number((recipe.iceG / recipe.waterG).toFixed(2)) : 0;

  // Build active pour sub-windows from real steps so flow waves & cumulative mass are physically faithful
  interface FlowSegment {
    startS: number;
    endS: number;
    pourEndS: number;
    startWaterG: number;
    endWaterG: number;
    peakFlowGps: number;
    phase: PourPhaseKind;
  }

  const segments: FlowSegment[] = [];
  let prevCumG = 0;
  let maxFlowGps = 0.001;
  let pourCount = 0;

  for (const step of recipe.steps) {
    const durS = Math.max(1, step.endTimeS - step.startTimeS);
    const addedG = Math.max(0, step.cumulativeWaterG - prevCumG);

    if (addedG > 0 || step.pourWaterG > 0) {
      pourCount++;
      // Bloom and 4:6 pulses pour briskly in the first fraction of the step, then rest/drain
      const activeFrac =
        step.kind === 'bloom'
          ? 0.28
          : techniqueId === 'pulse'
            ? 0.32
            : step.kind === 'ice'
              ? 0.85
              : 0.62;
      const pourDurS = Math.max(2, Math.min(durS, durS * activeFrac));
      const avgGps = Math.max(addedG, step.pourWaterG) / pourDurS;
      if (avgGps > maxFlowGps) maxFlowGps = avgGps;

      segments.push({
        startS: step.startTimeS,
        endS: Math.max(step.endTimeS, step.startTimeS + 1),
        pourEndS: step.startTimeS + pourDurS,
        startWaterG: prevCumG,
        endWaterG: Math.max(prevCumG, step.cumulativeWaterG),
        peakFlowGps: avgGps,
        phase: step.kind,
      });
    } else {
      segments.push({
        startS: step.startTimeS,
        endS: Math.max(step.endTimeS, step.startTimeS + 1),
        pourEndS: step.startTimeS,
        startWaterG: prevCumG,
        endWaterG: Math.max(prevCumG, step.cumulativeWaterG),
        peakFlowGps: 0,
        phase: step.kind,
      });
    }

    prevCumG = Math.max(prevCumG, step.cumulativeWaterG);
  }

  const maxCumG = Math.max(1, prevCumG);
  const sampleCount = 32;
  const points: PourCurvePoint[] = [];
  let runningCum01 = 0;

  for (let i = 0; i <= sampleCount; i++) {
    const t01 = Number((i / sampleCount).toFixed(4));
    const tS = t01 * totalS;

    // Locate matching step segment
    let seg = segments[segments.length - 1];
    for (const candidate of segments) {
      if (tS >= candidate.startS && tS <= candidate.endS) {
        seg = candidate;
        break;
      }
    }

    let flow01 = 0;
    let cum01 = runningCum01;
    let phase: PourPhaseKind = seg?.phase ?? 'drawdown';

    if (i === 0) {
      flow01 = 0;
      cum01 = 0;
      phase = segments[0]?.phase ?? 'bloom';
    } else if (i === sampleCount) {
      flow01 = 0;
      cum01 = 1;
      phase = segments[segments.length - 1]?.phase ?? 'drawdown';
    } else if (seg) {
      if (seg.peakFlowGps > 0 && tS >= seg.startS && tS <= seg.pourEndS) {
        const u = clamp(
          (tS - seg.startS) / Math.max(0.5, seg.pourEndS - seg.startS),
          0,
          1,
        );
        // Smooth raised-cosine pulse wave scaled by physical flow intensity
        const bell = 0.5 * (1 - Math.cos(2 * Math.PI * u));
        flow01 = Number(
          clamp((seg.peakFlowGps / maxFlowGps) * bell, 0, 1).toFixed(3),
        );
        // Smooth ease-in-out cumulative liquid rise during active pouring
        const ease = 0.5 * (1 - Math.cos(Math.PI * u));
        const waterAtT =
          seg.startWaterG + (seg.endWaterG - seg.startWaterG) * ease;
        cum01 = waterAtT / maxCumG;
      } else if (seg.endWaterG > seg.startWaterG && tS > seg.pourEndS) {
        cum01 = seg.endWaterG / maxCumG;
      } else {
        cum01 = seg.endWaterG / maxCumG;
      }
    }

    // Enforce strict non-decreasing monotonicity in [0, 1]
    runningCum01 = Number(clamp(Math.max(runningCum01, cum01), 0, 1).toFixed(4));
    points.push({
      t01,
      flow01,
      cumulative01: runningCum01,
      phase,
    });
  }

  return {
    techniqueId,
    methodId: effectiveMethodId,
    tasteOutcome: TECHNIQUE_TASTE_OUTCOMES[techniqueId],
    pourCount: Math.max(1, pourCount),
    iceFraction,
    points,
  };
}

// ---------------------------------------------------------------------------
// 7. Audience-Aware Recipe Coaching (Newbie / Enthusiast / Expert)
// ---------------------------------------------------------------------------

export interface RecipeCoaching {
  level: ExperienceLevel;
  headline: string;
  quickTip: string;
  whyBullets: string[];
}

function humanRoastLabel(roast: CoffeeBag['roastLevel']): string {
  switch (roast) {
    case 'light':
      return 'light-roast';
    case 'medium_light':
      return 'medium-light';
    case 'medium':
      return 'medium-roast';
    case 'medium_dark':
      return 'medium-dark';
    case 'dark':
      return 'dark-roast';
    default:
      return 'balanced';
  }
}

function humanProcessLabel(proc: CoffeeBag['process']): string {
  switch (proc) {
    case 'washed':
      return 'washed';
    case 'natural':
      return 'natural-process';
    case 'honey':
      return 'honey-process';
    case 'anaerobic':
      return 'anaerobic';
    case 'wet_hulled':
      return 'wet-hulled';
    case 'carbonic':
      return 'carbonic';
    case 'co_ferment':
      return 'co-fermented';
    case 'thermal_shock':
      return 'thermal-shock';
    default:
      return 'specialty';
  }
}

/**
 * Generate audience-adapted recipe coaching tailored to this specific coffee,
 * brew method, and user experience level (`newbie` | `enthusiast` | `expert`).
 */
export function buildRecipeCoaching(
  recipe: BrewRecipe,
  coffee: CoffeeBag,
  level: ExperienceLevel,
): RecipeCoaching {
  const method = getBrewMethod(recipe.methodId);
  const coffeeLabel = coffee.name.trim() || 'this coffee';
  const roastText = humanRoastLabel(coffee.roastLevel);
  const procText = humanProcessLabel(coffee.process);
  const durText = formatBrewDuration(recipe.totalTimeS);
  const isCold = recipe.methodId === 'cold';

  // --- LEVEL 1: NEWBIE (Warm, zero-jargon everyday kitchen English) ---
  if (level === 'newbie') {
    let headline: string;
    if (recipe.adaptedFromHistory.source === 'locked_gold') {
      headline = `Your saved Gold Cup for ${coffeeLabel} — pour calmly and enjoy.`;
    } else if (coffee.decaf) {
      headline = `Gentle ${method.shortName} recipe tuned so decaf stays sweet, never muddy.`;
    } else if (coffee.roastLevel === 'light' || coffee.roastLevel === 'medium_light') {
      headline = `Warm, steady ${method.shortName} brew to bring out ${coffeeLabel}'s fruit and sweetness.`;
    } else if (coffee.roastLevel === 'dark' || coffee.roastLevel === 'medium_dark') {
      headline = `Cooler, smooth ${method.shortName} recipe to keep chocolate notes rich without bitterness.`;
    } else {
      headline = `Balanced ${method.shortName} recipe tailored for ${coffeeLabel}.`;
    }

    let quickTip: string;
    if (recipe.co2FreshnessStage === 'peak_degas' && recipe.co2FreshnessDays !== null) {
      quickTip = `These beans are only ${recipe.co2FreshnessDays} days off roast — let the bubbly bloom rest a full ${recipe.bloomTimeS} seconds before pouring more.`;
    } else if (coffee.decaf) {
      quickTip = `Pour slowly and skip swirling — decaf beans crumble more easily and can slow down paper filters.`;
    } else if (recipe.wasBoilCapped) {
      quickTip = `Water boils a little cooler at your elevation (${recipe.altitudeBoilCapF}°F), so we ground a notch finer to keep the cup sweet.`;
    } else if (isCold) {
      quickTip = `Stir once so every coarse ground is wet, steep ${durText}, and strain through a wet paper filter for a clean concentrate.`;
    } else if (recipe.methodId === 'espresso') {
      quickTip = `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel}, tamp level, and stop the shot right at ${recipe.expectedYieldG}g in the cup.`;
    } else {
      quickTip = `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel}, pour in calm circular spirals, and aim to finish around ${durText}.`;
    }

    const whyBullets: string[] = [];
    if (isCold) {
      whyBullets.push(
        `Cool water + ${durText} steep: slow soaking pulls out sweet cocoa flavors while leaving harsh sourness behind.`,
      );
    } else {
      const tempReason =
        coffee.roastLevel === 'light' || coffee.roastLevel === 'medium_light'
          ? 'lighter beans are denser, so hotter water helps unlock their natural fruit and sweetness.'
          : coffee.roastLevel === 'dark' || coffee.roastLevel === 'medium_dark'
            ? 'darker beans open up fast, so cooler water keeps the finish smooth instead of smoky.'
            : 'warm, steady heat brings out balanced sweetness without harshness.';
      whyBullets.push(
        `Water at ${recipe.tempF}°F (${recipe.tempC}°C): ${tempReason}`,
      );
    }

    whyBullets.push(
      `Grind at ${recipe.grinderSettingLabel}: sized for ${method.name} and ${procText} beans so water flows evenly without rushing or clogging.`,
    );

    if (recipe.bloomTimeS > 0 && recipe.bloomWaterG > 0) {
      whyBullets.push(
        `${recipe.bloomTimeS}-second bloom (${recipe.bloomWaterG}g water): lets trapped roast bubbles escape first so the rest of your pour tastes sweet and even.`,
      );
    } else if (recipe.iceG > 0) {
      whyBullets.push(
        `${recipe.iceG}g ice + ${recipe.hotWaterG}g hot water: chills the coffee fast so bright aromas stay crisp rather than watered down.`,
      );
    } else {
      whyBullets.push(
        `${recipe.doseG}g coffee to ${recipe.waterG}g water: keeps cup strength rich and balanced without feeling watery or heavy.`,
      );
    }

    if (recipe.adaptedFromHistory.applied) {
      whyBullets.push(
        `Adjusted from your earlier cups so this brew moves closer to what you already enjoy.`,
      );
    }

    return { level, headline, quickTip, whyBullets };
  }

  // --- LEVEL 2: ENTHUSIAST (Specialty coffee craft: roast, process, freshness, grind & ratio) ---
  if (level === 'enthusiast') {
    const headline =
      recipe.adaptedFromHistory.source === 'locked_gold'
        ? `Gold Cup Replay · ${method.name} 1:${recipe.ratio} (${recipe.grinderSettingLabel})`
        : `${method.name} · 1:${recipe.ratio} at ${recipe.tempF}°F — ${roastText} ${procText} dial`;

    const quickTip = recipe.adaptedFromHistory.applied
      ? `${recipe.adaptedFromHistory.summary} Target ${recipe.grinderSettingLabel} (~${recipe.grindUm} µm) and finish near ${durText}.`
      : `Set ${recipe.grinderName} to ${recipe.grinderSettingLabel} (~${recipe.grindUm} µm), keep slurry steady around ${recipe.tempF}°F, and aim for a ${durText} total brew.`;

    const whyBullets = recipe.reasons
      .slice(0, 4)
      .map((r) => `${r.factor}: ${r.summary}`);

    if (whyBullets.length < 3) {
      whyBullets.push(
        `Cup balance: 1:${recipe.ratio} (${recipe.doseG}g / ${recipe.waterG}g) targeting ${recipe.strengthZone} body and ${recipe.extractionZone} sweetness.`,
      );
    }

    return { level, headline, quickTip, whyBullets };
  }

  // --- LEVEL 3: EXPERT (Lab-grade extraction physics: EY%, TDS%, basis, degassing, LRR, boil cap) ---
  const basisTag =
    recipe.eyBasis === 'liang' && method.extractionPhysics === 'immersion'
      ? 'Liang total-water'
      : recipe.eyBasis === 'liang' && method.extractionPhysics === 'hybrid'
        ? 'Hybrid'
        : 'Beverage-mass';

  const headline = `Target ${recipe.predictedEyPct}% EY (${basisTag}) · ${recipe.predictedTdsPct}% TDS · ${recipe.grindUm} µm (${recipe.grinderSettingLabel})`;

  let quickTip: string;
  if (recipe.adaptedFromHistory.applied) {
    const d = recipe.adaptedFromHistory;
    quickTip = `History adaptation (${d.source}, n=${d.basedOnCount}, conf=${Math.round(d.confidence01 * 100)}%): Δgrind ${d.grindDeltaUm >= 0 ? '+' : ''}${d.grindDeltaUm} µm, Δtemp ${d.tempDeltaF >= 0 ? '+' : ''}${d.tempDeltaF}°F, Δratio ${d.ratioDelta >= 0 ? '+' : ''}${d.ratioDelta}.`;
  } else if (method.extractionPhysics === 'immersion') {
    quickTip = `Immersion retention LRR = ${method.retentionRatio} g/g yields ~${recipe.expectedYieldG}g out (EY_bev ${recipe.predictedEyBeveragePct}% vs Liang EY_total ${recipe.predictedEyTotalWaterPct}%).`;
  } else if (recipe.wasBoilCapped) {
    quickTip = `Altitude Clausius-Clapeyron cap active (${recipe.altitudeBoilCapC}°C / ${recipe.altitudeBoilCapF}°F); grind auto-compensated finer to hold ${recipe.predictedEyPct}% EY.`;
  } else {
    quickTip = `Expected beverage yield ${recipe.expectedYieldG}g (LRR ${method.retentionRatio} g/g) at 1:${recipe.ratio} — tune ±35 µm if actual drawdown drifts >15s from ${durText}.`;
  }

  const whyBullets: string[] = recipe.reasons.slice(0, 5).map((r) => {
    const delta = r.deltaSummary ? ` [${r.deltaSummary}]` : '';
    const tier = r.evidenceTier === 'peer_reviewed' ? 'Tier A' : r.evidenceTier === 'physics_model' ? 'Tier B' : r.evidenceTier === 'empirical_personal' ? 'Tier C' : 'Tier D';
    return `${r.factor} (${tier})${delta}: ${r.detail}`;
  });

  whyBullets.push(
    `Hydraulics & Retention: ${recipe.doseG}g dose / ${recipe.waterG}g total (${recipe.hotWaterG}g hot${recipe.iceG > 0 ? ` + ${recipe.iceG}g ice` : ''}) -> ~${recipe.expectedYieldG}g yield; local boil ceiling ${recipe.altitudeBoilCapC}°C (${recipe.altitudeBoilCapF}°F).`,
  );

  return { level, headline, quickTip, whyBullets };
}
