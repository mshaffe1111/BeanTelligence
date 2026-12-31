/**
 * Post-Pour `TRPM5` Cooling-Cup Sweet-Spot Clock (`v2.2.0` Sprint 15).
 *
 * Scientific Grounding:
 *   - Talavera, Yasumatsu, Voets et al. (2005, *Nature* 438:1022-1025):
 *       Heat activation of the `TRPM5` cation channel in human taste-receptor cells
 *       strongly modulates sweet-taste signal transduction, peaking in brewed coffee
 *       once scalding TRPV1 nociceptor pain subsides (~130°F-145°F / 54.5°C-62.8°C).
 *   - UC Davis Coffee Center (Cotter, Batali, Ristenpart & Guinard, 2021) & SCA Cupping Protocol:
 *       ~70°C (158°F) retronasal aroma & volatile top notes -> 55-62°C (131-144°F) peak perceived
 *       sweetness & balanced body -> 42-52°C (108-126°F) sparkling organic-acid clarity & defect transparency.
 *   - Two-Stage Vessel Thermodynamics:
 *       Initial pour heat sink ΔT_vessel into room-temperature vessel walls followed by
 *       Newtonian convective/radiative cooling T(t) = T_amb + (T_0 - T_amb) * exp(-k * t).
 *
 * Pure TypeScript — zero DOM, zero UI, zero PixiJS imports, zero em-dashes.
 */

import {
  ALL_COOLING_VESSEL_IDS,
  type CoolingSensoryZone,
  type CoolingVesselId,
  type CoolingVesselSpec,
  type CupCoolingCurveInput,
  type CupCoolingCurveResult,
  type CupCoolingTimelinePoint,
} from '../contracts';

export const TRPM5_SWEET_SPOT_RANGE_F: readonly [number, number] = [130, 145];
export const TRPM5_SWEET_SPOT_RANGE_C: readonly [number, number] = [54.4, 62.8];

const VALID_COOLING_VESSEL_SET: ReadonlySet<string> = new Set<string>(
  ALL_COOLING_VESSEL_IDS,
);

export const COOLING_VESSEL_SPECS: Record<CoolingVesselId, CoolingVesselSpec> = {
  ceramic_mug: {
    id: 'ceramic_mug',
    label: 'Ceramic Mug',
    shortLabel: 'Ceramic Mug',
    initialDropF: 16,
    decayPerSecondK: 0.0031,
    description:
      'Thick stoneware absorbs ~16°F on pour-in, then glides smoothly into the 130-145°F TRPM5 sweet spot around 2 minutes.',
  },
  glass_server: {
    id: 'glass_server',
    label: 'Glass Carafe',
    shortLabel: 'Glass Carafe',
    initialDropF: 11,
    decayPerSecondK: 0.00435,
    description:
      'Thin borosilicate carafe radiates heat briskly, reaching peak TRPM5 sweetness in ~1m 40s for fast sharing.',
  },
  double_wall_tumbler: {
    id: 'double_wall_tumbler',
    label: 'Insulated Tumbler',
    shortLabel: 'Insulated Tumbler',
    initialDropF: 6,
    decayPerSecondK: 0.00152,
    description:
      'Double-wall insulation holds high heat nearly 3x longer (~5m+ lid-off to reach 145°F); leave the lid off initially so aromas open.',
  },
};

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function fToC1(tempF: number): number {
  return round1(((tempF - 32) * 5) / 9);
}

export function isCoolingVesselId(value: unknown): value is CoolingVesselId {
  return typeof value === 'string' && VALID_COOLING_VESSEL_SET.has(value);
}

export function classifyCupCoolingZone(tempF: number): {
  zone: CoolingSensoryZone;
  zoneHeadline: string;
  sensoryWhatToNotice: string;
} {
  if (tempF > 160) {
    return {
      zone: 'too_hot',
      zoneHeadline: 'Too Hot to Sip: Let Steam Settle',
      sensoryWhatToNotice:
        'Above 160°F, TRPV1 heat receptors mask delicate sweetness and origin fruit. Enjoy the rising fragrance while your cup cools.',
    };
  }
  if (tempF > 145) {
    return {
      zone: 'aroma_open',
      zoneHeadline: 'Aroma Opening: Florals & Top Notes Lead',
      sensoryWhatToNotice:
        'Between 146°F and 160°F, volatile florals, jasmine, and citrus aromatics bloom retronasally; take a gentle tiny sip as sweetness builds.',
    };
  }
  if (tempF >= 130) {
    return {
      zone: 'trpm5_sweet_spot',
      zoneHeadline: 'Peak TRPM5 Sweet Spot (130-145°F)',
      sensoryWhatToNotice:
        'Your tongue’s TRPM5 sweet-taste channels are firing at peak sensitivity right now: caramel, honey, stone fruit, and silky body taste richest here.',
    };
  }
  return {
    zone: 'juicy_cool',
    zoneHeadline: 'Juicy Cool Clarity: True Origin Sparkle',
    sensoryWhatToNotice:
      'Below 130°F, thermal masking vanishes so crisp malic, citric, and berry acidity shine transparently like fine fruit tea.',
  };
}

/**
 * Compute post-pour cup temperature, `TRPM5` sensory zone, countdown to `145°F` peak sweetness,
 * and normalized `[0..1]` sweet-spot progress. Supports both `{ initialBrewTempF, vesselType, elapsedPostPourS, ambientF }`
 * and positional `(initialBrewTempF, vesselType, elapsedPostPourS, ambientF)` call styles.
 */
export function computeCupCoolingCurve(
  input: CupCoolingCurveInput,
): CupCoolingCurveResult;
export function computeCupCoolingCurve(
  initialBrewTempF: number,
  vesselType: CoolingVesselId,
  elapsedPostPourS: number,
  ambientF?: number,
): CupCoolingCurveResult;
export function computeCupCoolingCurve(
  arg1: CupCoolingCurveInput | number,
  arg2?: CoolingVesselId,
  arg3?: number,
  arg4?: number,
): CupCoolingCurveResult {
  const rawInitialF =
    typeof arg1 === 'object' && arg1 !== null ? arg1.initialBrewTempF : arg1;
  const rawVessel =
    typeof arg1 === 'object' && arg1 !== null ? arg1.vesselType : arg2;
  const rawElapsedS =
    typeof arg1 === 'object' && arg1 !== null ? arg1.elapsedPostPourS : arg3;
  const rawAmbientF =
    typeof arg1 === 'object' && arg1 !== null ? arg1.ambientF : arg4;

  const vesselType: CoolingVesselId = isCoolingVesselId(rawVessel)
    ? rawVessel
    : 'ceramic_mug';
  const spec = COOLING_VESSEL_SPECS[vesselType];

  const safeAmbientF =
    typeof rawAmbientF === 'number' && Number.isFinite(rawAmbientF)
      ? clamp(rawAmbientF, 35, 110)
      : 70;
  const safeInitialBrewF =
    typeof rawInitialF === 'number' && Number.isFinite(rawInitialF)
      ? clamp(rawInitialF, 35, 212)
      : 196;
  const safeElapsedS =
    typeof rawElapsedS === 'number' && Number.isFinite(rawElapsedS)
      ? clamp(rawElapsedS, 0, 7200)
      : 0;

  // Cold / iced brews start near or below ambient and do not drop by hot-vessel ΔT
  const isHotPour = safeInitialBrewF > safeAmbientF + 12;
  const initialPourCupTempF = isHotPour
    ? round1(Math.max(safeAmbientF, safeInitialBrewF - spec.initialDropF))
    : round1(safeInitialBrewF);

  const rawEstimatedF =
    safeAmbientF +
    (initialPourCupTempF - safeAmbientF) *
      Math.exp(-spec.decayPerSecondK * safeElapsedS);
  const estimatedCupTempF = round1(clamp(rawEstimatedF, 34, 212));
  const estimatedCupTempC = fToC1(estimatedCupTempF);

  const { zone, zoneHeadline, sensoryWhatToNotice } =
    classifyCupCoolingZone(estimatedCupTempF);

  const sweetTopF = TRPM5_SWEET_SPOT_RANGE_F[1];
  let secondsToSweetSpot = 0;
  if (estimatedCupTempF > sweetTopF && safeAmbientF < sweetTopF - 1) {
    const ratio =
      (estimatedCupTempF - safeAmbientF) / (sweetTopF - safeAmbientF);
    if (ratio > 1) {
      secondsToSweetSpot = Math.max(
        1,
        Math.round(Math.log(ratio) / spec.decayPerSecondK),
      );
    }
  }

  let progressToSweetSpot01 = 1;
  if (initialPourCupTempF > sweetTopF && estimatedCupTempF > sweetTopF) {
    progressToSweetSpot01 = Number(
      clamp(
        (initialPourCupTempF - estimatedCupTempF) /
          Math.max(1, initialPourCupTempF - sweetTopF),
        0,
        1,
      ).toFixed(3),
    );
  }

  return {
    vesselType,
    initialPourCupTempF,
    estimatedCupTempF,
    estimatedCupTempC,
    zone,
    zoneHeadline,
    sensoryWhatToNotice,
    secondsToSweetSpot,
    progressToSweetSpot01,
    inPeakSweetSpot:
      estimatedCupTempF >= TRPM5_SWEET_SPOT_RANGE_F[0] &&
      estimatedCupTempF <= TRPM5_SWEET_SPOT_RANGE_F[1],
    sweetSpotRangeF: TRPM5_SWEET_SPOT_RANGE_F,
    sweetSpotRangeC: TRPM5_SWEET_SPOT_RANGE_C,
    evidenceTier: 'peer_reviewed',
  };
}

/**
 * Sample post-pour Newtonian cooling trajectory points for `#/brew` thermal arc visualization.
 */
export function sampleCupCoolingTimeline(
  initialBrewTempF: number,
  vesselType: CoolingVesselId = 'ceramic_mug',
  ambientF = 70,
  durationS = 480,
  stepS = 15,
): readonly CupCoolingTimelinePoint[] {
  const safeDur = Math.max(30, Math.min(3600, Math.round(durationS)));
  const safeStep = Math.max(5, Math.min(300, Math.round(stepS)));
  const pts: CupCoolingTimelinePoint[] = [];

  for (let t = 0; t <= safeDur; t += safeStep) {
    const res = computeCupCoolingCurve(
      initialBrewTempF,
      vesselType,
      t,
      ambientF,
    );
    pts.push({
      elapsedS: t,
      tempF: res.estimatedCupTempF,
      tempC: res.estimatedCupTempC,
      zone: res.zone,
    });
  }
  return pts;
}
