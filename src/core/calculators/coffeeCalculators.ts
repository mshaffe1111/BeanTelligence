/**
 * Barista Calculators & Extraction Science Tools Engine (Powers Sprint 10 Calculators).
 *
 * Implements 6 peer-reviewed & Build-145 verified calculator suites:
 *   1. Water-Poured vs. Beverage-Yield Bidirectional Ratio, Concentrate Bypass & Flash-Iced Solver
 *      (exact conservation-of-mass: percolation `1:16.7` vs Liang immersion `1:14.6`, hybrid range,
 *      Moka boiler delivery fraction, and Turkish boil-off + sludge accounting)
 *   2. Refractometer `TDS% <-> EY%` Bidirectional Solver (`0.85 * Brix`, beverage vs Liang Eq. 4)
 *   3. Pharmacokinetic Caffeine & Bedtime Half-Life Solver (1-compartment oral Bateman absorption
 *      with t_max = 45 min + simple exponential decay, 7 species + Laurina + decaf 97-99.9% + pods/cafes,
 *      and Build-145 rule: after-midnight drinks `t < wake` count toward upcoming bedtime `t + 24h`)
 *   4. 2-Bag Value, Cost-Per-Cup, Bag Burn-Down (`cupsLeft`), Bulk-Trap Stale Risk & Yearly Savings
 *      (exact `yearlySavings = round2(12 * monthlySavings)`, and NEVER outputs `"0% more"` on near-ties)
 *   5. Custom Water Chemistry (`GH` / `KH` ppm as `CaCO3`) Mineral Concentrate Dosing & Tap/RO Blend
 *      (exact IUPAC stoichiometry for Epsom `MgSO4*7H2O`, `CaCl2*2H2O`/anhydrous, `NaHCO3`, `KHCO3`)
 *   6. Cross-Grinder Setting Translator & Optical Micron Ruler (across all 29 calibrated grinders
 *      including `xbloom-omni` `1-80` steps + `60-120 RPM`) + CO2 Roast-Resting & Freezer Split Planner
 *
 * STRICT BOUNDARY: 100% pure TypeScript. Zero DOM, zero UI framework, zero PixiJS imports.
 */

import type {
  BrewMethodId,
  CoffeeBag,
  DecafProcess,
  EvidenceTier,
  OmniParticleCalibration,
  PriceBagRecord,
  ProcessMethod,
  RoastLevel,
  UserGrinderCalibration,
  XBloomGrinderRpm,
} from '../contracts';
import {
  formatGrinderSetting,
  getGrinderProfile,
  GRINDER_PROFILES,
  grinderSettingToMicrons,
  invertOmniOpticalD50ToGrinderSetting,
  micronsToGrinderSetting,
  parseGrinderSettingLabel,
  predictOmniOpticalD50Um,
} from '../gear/grinders';
import { getBrewMethod, isSupportedBrewMethodId } from '../gear/methods';
import { brixToTds } from '../physics/brewEngine';
import { recommendXBloomGrinderRpm } from '../xbloom/xbloomModel';

// ---------------------------------------------------------------------------
// Shared Pure Math & Date Helpers
// ---------------------------------------------------------------------------

const DAYS_PER_MONTH = 365.25 / 12; // 30.4375 days/month
const GRAMS_PER_OZ = 28.349523125;
const GRAMS_PER_LB = 453.59237;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function safeClamp(
  v: number | undefined,
  min: number,
  max: number,
  fallback: number,
): number {
  if (v === undefined || !Number.isFinite(v)) {
    return clamp(fallback, min, max);
  }
  return clamp(v, min, max);
}

function isFinitePositive(v: number | undefined): v is number {
  return v !== undefined && Number.isFinite(v) && v > 0;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function sanitizeIsoDate(raw: string | undefined, fallback = '2026-01-01'): string {
  if (!raw) return fallback;
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return fallback;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : fallback;
}

function addDaysIso(baseIso: string, deltaDays: number): string {
  const safeBase = sanitizeIsoDate(baseIso);
  const m = safeBase.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return safeBase;
  const safeDelta = Number.isFinite(deltaDays) ? clamp(Math.round(deltaDays), -36500, 36500) : 0;
  const ms =
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) +
    safeDelta * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

function diffDaysIso(earlierIso: string, laterIso: string): number | null {
  const m1 = earlierIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  const m2 = laterIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m1 || !m2) return null;
  const t1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const t2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return null;
  return Math.round((t2 - t1) / 86_400_000);
}

export function formatMinutesAsClock12h(totalMinutes: number): string {
  const safeMin = Number.isFinite(totalMinutes) ? totalMinutes : 0;
  const norm = ((Math.round(safeMin) % 1440) + 1440) % 1440;
  const hr24 = Math.floor(norm / 60);
  const mn = norm % 60;
  const hr12 = hr24 % 12 || 12;
  const suffix = hr24 < 12 ? 'AM' : 'PM';
  return `${hr12}:${String(mn).padStart(2, '0')} ${suffix}`;
}

// ---------------------------------------------------------------------------
// SUITE 1: Water-Poured vs. Beverage-Yield Ratio, Bypass & Flash-Iced Solver
// ---------------------------------------------------------------------------

export interface BrewRatioAndYieldInput {
  methodId: BrewMethodId;
  mode: 'water_to_cup' | 'cup_to_water' | 'target_strength_to_ratio';
  doseG?: number;
  waterPouredG?: number;
  desiredBeverageG?: number;
  ratio?: number;
  /** Target or assumed cup TDS% (default method midpoint, e.g. 1.35% filter, 9.5% espresso). */
  tdsPct?: number;
  /** Target EY% when solving `target_strength_to_ratio` (default 20.0%). */
  targetEyPct?: number;
  /** Optional user-calibrated liquid retention ratio (`L_ret`, g water kept per g dry coffee). */
  customRetentionGPerG?: number;
  /** Alias for `customRetentionGPerG` (`L_ret`, g/g). */
  liquidRetainedRatio?: number;
  /** Alias for `customRetentionGPerG` (`L_ret`, mL/g). */
  absorptionMlPerG?: number;
  /** Optional user-calibrated Moka boiler delivery fraction (default 0.75). */
  mokaDeliveryFraction?: number;
  /** Optional Turkish boil-off percentage (default 8%). */
  turkishBoilOffPct?: number;
  /** Optional Turkish unsettled grounds left in cezve/cup bottom (default 6g). */
  turkishSludgeG?: number;
}

export interface BrewRatioAndYieldResult {
  ok: boolean;
  reason?: string;
  methodId: BrewMethodId;
  accountingBasis:
    | 'percolation_mass_balance'
    | 'liang_full_immersion'
    | 'hybrid_dual_range'
    | 'espresso_beverage_ratio'
    | 'moka_boiler_fraction'
    | 'turkish_boil_balance';
  doseG: number;
  waterPouredG: number;
  expectedBeverageG: number;
  beverageRangeG: [number, number];
  retainedOrLostG: number;
  waterToCoffeeRatio: number;
  beverageToCoffeeRatio: number;
  /** Populated for hybrid brewers (AeroPress, Siphon) showing [Liang immersion ratio, Percolation ratio]. */
  hybridRatioRange?: [number, number];
  tdsPct: number;
  targetEyPct: number;
  retentionGPerG: number;
  /** Transparent alias of `retentionGPerG` (`L_ret`, g water retained per g dry coffee). */
  liquidRetainedRatio: number;
  summary: string;
  evidenceTier: EvidenceTier;
}

const YIELD_RETENTION_BANDS: Record<
  BrewMethodId,
  { r: number; lo: number; hi: number; defaultTds: number }
> = {
  v60: { r: 2.1, lo: 1.8, hi: 2.5, defaultTds: 1.35 },
  kalita: { r: 2.1, lo: 1.8, hi: 2.5, defaultTds: 1.35 },
  chemex: { r: 2.1, lo: 1.8, hi: 2.5, defaultTds: 1.35 },
  drip: { r: 1.8, lo: 1.2, hi: 2.2, defaultTds: 1.3 },
  phin: { r: 2.1, lo: 1.8, hi: 2.5, defaultTds: 2.5 },
  press: { r: 2.5, lo: 2.0, hi: 3.0, defaultTds: 1.35 },
  clever: { r: 2.3, lo: 1.9, hi: 2.6, defaultTds: 1.35 },
  switch: { r: 2.3, lo: 1.9, hi: 2.6, defaultTds: 1.35 },
  cold: { r: 2.0, lo: 1.5, hi: 2.5, defaultTds: 2.2 },
  aeropress: { r: 1.7, lo: 1.3, hi: 2.2, defaultTds: 1.45 },
  siphon: { r: 1.5, lo: 1.0, hi: 2.0, defaultTds: 1.35 },
  espresso: { r: 1.2, lo: 1.0, hi: 1.5, defaultTds: 9.5 },
  moka: { r: 1.5, lo: 1.2, hi: 1.8, defaultTds: 3.6 },
  turkish: { r: 0.0, lo: 0.0, hi: 0.0, defaultTds: 2.4 },
  xbloom: { r: 2.0, lo: 1.7, hi: 2.4, defaultTds: 1.35 },
  orea_v4: { r: 1.95, lo: 1.7, hi: 2.3, defaultTds: 1.36 },
  origami: { r: 1.95, lo: 1.7, hi: 2.35, defaultTds: 1.35 },
  april: { r: 2.0, lo: 1.75, hi: 2.35, defaultTds: 1.32 },
  fellow_stagg_x: { r: 2.0, lo: 1.75, hi: 2.4, defaultTds: 1.36 },
  cafec_deep_27: { r: 1.9, lo: 1.65, hi: 2.25, defaultTds: 1.38 },
  timemore_b75: { r: 1.95, lo: 1.7, hi: 2.3, defaultTds: 1.35 },
  nextlevel_pulsar: { r: 1.9, lo: 1.65, hi: 2.25, defaultTds: 1.34 },
  ceado_hoop: { r: 1.95, lo: 1.7, hi: 2.3, defaultTds: 1.34 },
  fellow_aiden: { r: 2.0, lo: 1.75, hi: 2.4, defaultTds: 1.36 },
  flair_58: { r: 1.2, lo: 1.0, hi: 1.5, defaultTds: 9.2 },
  philips5500: { r: 1.6, lo: 1.3, hi: 2.0, defaultTds: 2.6 },
};

/**
 * Bidirectional brew ratio, water-poured, and cup-beverage yield solver honoring exact
 * conservation of dissolved solids (`cup = (water - r*dose) / (1 - TDS)`) and Liang et al. (2021)
 * total-water immersion extraction (`1:14.6` immersion vs `1:16.7` V60 percolation at 1.35% TDS / 20% EY).
 */
export function solveBrewRatioAndYield(
  input: BrewRatioAndYieldInput,
): BrewRatioAndYieldResult {
  const safeMethodId: BrewMethodId = isSupportedBrewMethodId(input.methodId)
    ? input.methodId
    : 'v60';
  const spec = getBrewMethod(safeMethodId);
  const band = YIELD_RETENTION_BANDS[safeMethodId];
  const rawCustomRetention =
    input.customRetentionGPerG ??
    input.liquidRetainedRatio ??
    input.absorptionMlPerG;
  const hasCustomRetention =
    rawCustomRetention !== undefined &&
    Number.isFinite(rawCustomRetention) &&
    rawCustomRetention >= 0;
  const r = hasCustomRetention ? clamp(rawCustomRetention, 0, 6.0) : band.r;
  const rLo = hasCustomRetention ? Math.max(0, r - 0.19) : band.lo;
  const rHi = hasCustomRetention ? r + 0.19 : band.hi;
  const rRounded = round2(r);

  const tdsPct = isFinitePositive(input.tdsPct)
    ? clamp(input.tdsPct, 0.2, 25)
    : band.defaultTds;
  const tFrac = tdsPct / 100;
  const targetEyPct = isFinitePositive(input.targetEyPct)
    ? clamp(input.targetEyPct, 8, 32)
    : 20.0;
  const eFrac = targetEyPct / 100;

  const isFullImmersion =
    safeMethodId === 'press' ||
    safeMethodId === 'clever' ||
    safeMethodId === 'switch' ||
    safeMethodId === 'cold';
  const isHybrid =
    safeMethodId === 'aeropress' ||
    safeMethodId === 'siphon' ||
    safeMethodId === 'nextlevel_pulsar';
  const isEspressoMethod =
    safeMethodId === 'espresso' || safeMethodId === 'flair_58';

  const basis: BrewRatioAndYieldResult['accountingBasis'] =
    safeMethodId === 'moka'
      ? 'moka_boiler_fraction'
      : safeMethodId === 'turkish'
        ? 'turkish_boil_balance'
        : isEspressoMethod
          ? 'espresso_beverage_ratio'
          : isFullImmersion
            ? 'liang_full_immersion'
            : isHybrid
              ? 'hybrid_dual_range'
              : 'percolation_mass_balance';

  // Mode 3: Solve ideal water-to-coffee ratio from target TDS% and EY%
  if (input.mode === 'target_strength_to_ratio') {
    const doseG = isFinitePositive(input.doseG)
      ? clamp(input.doseG, 0.5, 5000)
      : spec.defaultDoseG;
    const immRatio = eFrac * ((1 - tFrac) / tFrac); // 0.20 * 0.9865 / 0.0135 = 14.6148
    const percRatio = r + immRatio; // 2.1 + 14.6148 = 16.7148

    let solvedWaterRatio: number;
    let hybridRange: [number, number] | undefined;

    if (isEspressoMethod) {
      const bevRatio = eFrac / tFrac;
      const expectedBevG = doseG * bevRatio;
      const waterChargedG = expectedBevG * (1 - tFrac) + r * doseG;
      return {
        ok: true,
        methodId: safeMethodId,
        accountingBasis: basis,
        doseG: round1(doseG),
        waterPouredG: round1(waterChargedG),
        expectedBeverageG: round1(expectedBevG),
        beverageRangeG: [round1(expectedBevG * 0.95), round1(expectedBevG * 1.05)],
        retainedOrLostG: round1(Math.max(0, waterChargedG - expectedBevG)),
        waterToCoffeeRatio: round2(waterChargedG / doseG),
        beverageToCoffeeRatio: round2(bevRatio),
        tdsPct: round2(tdsPct),
        targetEyPct: round1(targetEyPct),
        retentionGPerG: rRounded,
        liquidRetainedRatio: rRounded,
        summary: `For ${round2(tdsPct)}% TDS at ${round1(targetEyPct)}% EY, pull a 1:${round2(bevRatio)} espresso yield (${round1(doseG)}g in -> ${round1(expectedBevG)}g out).`,
        evidenceTier: 'peer_reviewed',
      };
    }

    if (isFullImmersion) {
      // Build-145 + Liang et al. 2021 law: full immersion counts extraction across ALL water poured (1:14.6, NEVER 1:17.1!)
      solvedWaterRatio = immRatio;
    } else if (isHybrid) {
      hybridRange = [round1(immRatio), round1(percRatio)];
      solvedWaterRatio = 0.55 * immRatio + 0.45 * percRatio;
    } else {
      solvedWaterRatio = percRatio;
    }

    const waterPouredG = doseG * solvedWaterRatio;
    const expectedBevG = Math.max(0, (waterPouredG - r * doseG) / (1 - tFrac));
    const bevLoG = Math.max(0, (waterPouredG - rHi * doseG) / (1 - tFrac));
    const bevHiG = Math.max(0, (waterPouredG - rLo * doseG) / (1 - tFrac));

    return {
      ok: true,
      methodId: safeMethodId,
      accountingBasis: basis,
      doseG: round1(doseG),
      waterPouredG: round1(waterPouredG),
      expectedBeverageG: round1(expectedBevG),
      beverageRangeG: [round1(bevLoG), round1(bevHiG)],
      retainedOrLostG: round1(waterPouredG - expectedBevG),
      waterToCoffeeRatio: round1(solvedWaterRatio),
      beverageToCoffeeRatio: round2(expectedBevG / doseG),
      hybridRatioRange: hybridRange,
      tdsPct: round2(tdsPct),
      targetEyPct: round1(targetEyPct),
      retentionGPerG: rRounded,
      liquidRetainedRatio: rRounded,
      summary: hybridRange
        ? `Hybrid range spans 1:${hybridRange[0]} (full steep) to 1:${hybridRange[1]} (percolation), centered near 1:${round1(solvedWaterRatio)}.`
        : isFullImmersion
          ? `Immersion equilibrium reaches ${round2(tdsPct)}% TDS at 1:${round1(solvedWaterRatio)} water poured (${round1(waterPouredG)}g water -> ~${round1(expectedBevG)}g in cup).`
          : `Percolation mass balance reaches ${round2(tdsPct)}% TDS at 1:${round1(solvedWaterRatio)} (${round1(waterPouredG)}g poured -> ~${round1(expectedBevG)}g in cup).`,
      evidenceTier: 'peer_reviewed',
    };
  }

  // Mode 1: Forward (Water Poured + Dose/Ratio -> Expected Cup Beverage Yield)
  if (input.mode === 'water_to_cup') {
    const ratio = isFinitePositive(input.ratio)
      ? clamp(input.ratio, 0.5, 100)
      : spec.defaultRatio;
    const clampedWaterIn = isFinitePositive(input.waterPouredG)
      ? clamp(input.waterPouredG, 1, 100000)
      : undefined;
    const doseG = isFinitePositive(input.doseG)
      ? clamp(input.doseG, 0.5, 5000)
      : clampedWaterIn !== undefined
        ? clamp(clampedWaterIn / ratio, 0.5, 5000)
        : spec.defaultDoseG;
    const waterPouredG =
      clampedWaterIn !== undefined ? clampedWaterIn : doseG * ratio;

    if (safeMethodId === 'moka') {
      const f = safeClamp(input.mokaDeliveryFraction, 0.3, 0.95, 0.75);
      const bev = f * waterPouredG;
      return {
        ok: bev > 0,
        methodId: 'moka',
        accountingBasis: basis,
        doseG: round1(doseG),
        waterPouredG: round1(waterPouredG),
        expectedBeverageG: round1(bev),
        beverageRangeG: [round1(0.65 * waterPouredG), round1(0.8 * waterPouredG)],
        retainedOrLostG: round1(waterPouredG - bev),
        waterToCoffeeRatio: round2(waterPouredG / doseG),
        beverageToCoffeeRatio: round2(bev / doseG),
        tdsPct: round2(tdsPct),
        targetEyPct: round1(targetEyPct),
        retentionGPerG: rRounded,
        liquidRetainedRatio: rRounded,
        summary: `Moka boiler delivers ~${Math.round(f * 100)}% of charged water (~${round1(bev)}g cup from ${round1(waterPouredG)}g base fill).`,
        evidenceTier: 'craft_convention',
      };
    }

    if (safeMethodId === 'turkish') {
      const boilFrac = safeClamp(input.turkishBoilOffPct, 0, 40, 8) / 100;
      const sludgeG = safeClamp(
        input.turkishSludgeG,
        0,
        waterPouredG * 0.5,
        Math.min(6, waterPouredG * 0.5),
      );
      const bev = Math.max(0, waterPouredG * (1 - boilFrac) - sludgeG);
      return {
        ok: bev > 0,
        reason: bev <= 0 ? 'Water volume is too small for boil-off and cezve grounds.' : undefined,
        methodId: 'turkish',
        accountingBasis: basis,
        doseG: round1(doseG),
        waterPouredG: round1(waterPouredG),
        expectedBeverageG: round1(bev),
        beverageRangeG: [round1(Math.max(0, bev - 4)), round1(bev + 4)],
        retainedOrLostG: round1(waterPouredG - bev),
        waterToCoffeeRatio: round2(waterPouredG / doseG),
        beverageToCoffeeRatio: round2(bev / doseG),
        tdsPct: round2(tdsPct),
        targetEyPct: round1(targetEyPct),
        retentionGPerG: 0,
        liquidRetainedRatio: 0,
        summary: `After ~${Math.round(boilFrac * 100)}% foam boil-off and ~${round1(sludgeG)}g settled grounds, ${round1(waterPouredG)}g water yields ~${round1(bev)}g drinkable coffee.`,
        evidenceTier: 'craft_convention',
      };
    }

    const bev = (waterPouredG - r * doseG) / (1 - tFrac);
    if (bev <= 0) {
      return {
        ok: false,
        reason: 'Water poured is smaller than the liquid absorbed by the dry coffee bed.',
        methodId: safeMethodId,
        accountingBasis: basis,
        doseG: round1(doseG),
        waterPouredG: round1(waterPouredG),
        expectedBeverageG: 0,
        beverageRangeG: [0, 0],
        retainedOrLostG: round1(waterPouredG),
        waterToCoffeeRatio: round2(waterPouredG / doseG),
        beverageToCoffeeRatio: 0,
        tdsPct: round2(tdsPct),
        targetEyPct: round1(targetEyPct),
        retentionGPerG: rRounded,
        liquidRetainedRatio: rRounded,
        summary: 'Increase water ratio above coffee bed retention.',
        evidenceTier: 'physics_model',
      };
    }
    const bevLo = Math.max(0, (waterPouredG - rHi * doseG) / (1 - tFrac));
    const bevHi = Math.max(0, (waterPouredG - rLo * doseG) / (1 - tFrac));

    return {
      ok: true,
      methodId: safeMethodId,
      accountingBasis: basis,
      doseG: round1(doseG),
      waterPouredG: round1(waterPouredG),
      expectedBeverageG: round1(bev),
      beverageRangeG: [round1(bevLo), round1(bevHi)],
      retainedOrLostG: round1(waterPouredG - bev),
      waterToCoffeeRatio: round2(waterPouredG / doseG),
      beverageToCoffeeRatio: round2(bev / doseG),
      tdsPct: round2(tdsPct),
      targetEyPct: round1(targetEyPct),
      retentionGPerG: rRounded,
      liquidRetainedRatio: rRounded,
      summary: `${round1(doseG)}g coffee + ${round1(waterPouredG)}g water yields ~${round1(bev)}g in the cup (grounds keep ~${round1(r * doseG)}g water; ~${round1(bev * tFrac)}g dissolved coffee enters the cup).`,
      evidenceTier: 'peer_reviewed',
    };
  }

  // Mode 2: Inverse (`cup_to_water` — Desired Cup Size + Ratio -> Required Coffee Dose & Water to Pour)
  const desiredBev = isFinitePositive(input.desiredBeverageG)
    ? clamp(input.desiredBeverageG, 5, 100000)
    : safeMethodId === 'flair_58'
      ? 40
      : safeMethodId === 'espresso'
        ? 36
        : 250;
  const ratio = isFinitePositive(input.ratio)
    ? clamp(input.ratio, 0.5, 100)
    : spec.defaultRatio;

  if (safeMethodId === 'moka') {
    const f = safeClamp(input.mokaDeliveryFraction, 0.3, 0.95, 0.75);
    const waterG = desiredBev / f;
    const doseG = waterG / ratio;
    return {
      ok: true,
      methodId: 'moka',
      accountingBasis: basis,
      doseG: round1(doseG),
      waterPouredG: round1(waterG),
      expectedBeverageG: round1(desiredBev),
      beverageRangeG: [round1(desiredBev * 0.9), round1(desiredBev * 1.07)],
      retainedOrLostG: round1(waterG - desiredBev),
      waterToCoffeeRatio: round2(ratio),
      beverageToCoffeeRatio: round2(desiredBev / doseG),
      tdsPct: round2(tdsPct),
      targetEyPct: round1(targetEyPct),
      retentionGPerG: rRounded,
      liquidRetainedRatio: rRounded,
      summary: `For ~${round1(desiredBev)}g Moka coffee out, fill boiler with ${round1(waterG)}g water and dose ${round1(doseG)}g coffee.`,
      evidenceTier: 'craft_convention',
    };
  }

  if (safeMethodId === 'turkish') {
    const boilFrac = safeClamp(input.turkishBoilOffPct, 0, 40, 8) / 100;
    const sludgeG = safeClamp(input.turkishSludgeG, 0, 40, 6);
    const waterG = (desiredBev + sludgeG) / (1 - boilFrac);
    const doseG = waterG / ratio;
    return {
      ok: true,
      methodId: 'turkish',
      accountingBasis: basis,
      doseG: round1(doseG),
      waterPouredG: round1(waterG),
      expectedBeverageG: round1(desiredBev),
      beverageRangeG: [round1(desiredBev), round1(desiredBev)],
      retainedOrLostG: round1(waterG - desiredBev),
      waterToCoffeeRatio: round2(ratio),
      beverageToCoffeeRatio: round2(desiredBev / doseG),
      tdsPct: round2(tdsPct),
      targetEyPct: round1(targetEyPct),
      retentionGPerG: 0,
      liquidRetainedRatio: 0,
      summary: `For ~${round1(desiredBev)}g Turkish coffee in the cup, start with ${round1(waterG)}g cold water and ${round1(doseG)}g powder-fine coffee.`,
      evidenceTier: 'craft_convention',
    };
  }

  if (isEspressoMethod) {
    const doseG = desiredBev / ratio;
    const waterG = desiredBev * (1 - tFrac) + r * doseG;
    return {
      ok: true,
      methodId: safeMethodId,
      accountingBasis: basis,
      doseG: round1(doseG),
      waterPouredG: round1(waterG),
      expectedBeverageG: round1(desiredBev),
      beverageRangeG: [round1(desiredBev), round1(desiredBev)],
      retainedOrLostG: round1(Math.max(0, waterG - desiredBev)),
      waterToCoffeeRatio: round2(waterG / doseG),
      beverageToCoffeeRatio: round2(ratio),
      tdsPct: round2(tdsPct),
      targetEyPct: round1(targetEyPct),
      retentionGPerG: rRounded,
      liquidRetainedRatio: rRounded,
      summary: `For a ${round1(desiredBev)}g shot at 1:${round2(ratio)}, dose ${round1(doseG)}g coffee (~${round1(waterG)}g group water delivered).`,
      evidenceTier: 'peer_reviewed',
    };
  }

  if (ratio <= r + 0.05) {
    return {
      ok: false,
      reason: `Ratio 1:${round2(ratio)} is thinner than coffee bed retention (${rRounded} g/g) and cannot yield liquid in the cup.`,
      methodId: safeMethodId,
      accountingBasis: basis,
      doseG: 0,
      waterPouredG: 0,
      expectedBeverageG: round1(desiredBev),
      beverageRangeG: [0, 0],
      retainedOrLostG: 0,
      waterToCoffeeRatio: round2(ratio),
      beverageToCoffeeRatio: 0,
      tdsPct: round2(tdsPct),
      targetEyPct: round1(targetEyPct),
      retentionGPerG: rRounded,
      liquidRetainedRatio: rRounded,
      summary: 'Choose a ratio larger than coffee ground retention.',
      evidenceTier: 'physics_model',
    };
  }

  const doseG = (desiredBev * (1 - tFrac)) / (ratio - r);
  const waterG = ratio * doseG;

  return {
    ok: true,
    methodId: safeMethodId,
    accountingBasis: basis,
    doseG: round1(doseG),
    waterPouredG: round1(waterG),
    expectedBeverageG: round1(desiredBev),
    beverageRangeG: [
      round1(Math.max(0, (waterG - rHi * doseG) / (1 - tFrac))),
      round1(Math.max(0, (waterG - rLo * doseG) / (1 - tFrac))),
    ],
    retainedOrLostG: round1(waterG - desiredBev),
    waterToCoffeeRatio: round2(ratio),
    beverageToCoffeeRatio: round2(desiredBev / doseG),
    tdsPct: round2(tdsPct),
    targetEyPct: round1(targetEyPct),
    retentionGPerG: rRounded,
    liquidRetainedRatio: rRounded,
    summary: `To finish with ${round1(desiredBev)}g in your cup at 1:${round1(ratio)}, weigh ${round1(doseG)}g coffee and pour ${round1(waterG)}g water.`,
    evidenceTier: 'peer_reviewed',
  };
}

export interface ConcentrateBypassInput {
  concentrateBeverageG: number;
  concentrateTdsPct: number;
  /** Forward mode: known bypass water added (g). */
  bypassWaterG?: number;
  /** Inverse mode: target final drinking TDS% (e.g. 1.35%). */
  targetTdsPct?: number;
  /** Optional doseG to report total effective drinking ratio and exact EY% conservation. */
  doseG?: number;
}

export interface ConcentrateBypassResult {
  ok: boolean;
  reason?: string;
  concentrateBeverageG: number;
  bypassWaterG: number;
  finalBeverageG: number;
  initialTdsPct: number;
  finalTdsPct: number;
  /** Total extracted soluble coffee solids (g), strictly invariant under pure-water bypass dilution. */
  extractedSolidsG: number;
  /** Reference coffee dose (g) used for EY% evaluation (`input.doseG` when provided, else 1:8 concentrate default). */
  doseGUsed: number;
  /** Initial extraction yield (%) prior to bypass water addition (`initialEyPct === finalEyPct`). */
  initialEyPct: number;
  /** Final extraction yield (%) after bypass water addition (`initialEyPct === finalEyPct` to exact float equality). */
  finalEyPct: number;
  effectiveCupToDoseRatio: number | null;
  summary: string;
}

export function solveConcentrateBypassDilution(
  input: ConcentrateBypassInput,
): ConcentrateBypassResult {
  const concG = input.concentrateBeverageG;
  const initTds = input.concentrateTdsPct;

  if (
    !(
      Number.isFinite(concG) &&
      concG > 0 &&
      concG <= 100000 &&
      Number.isFinite(initTds) &&
      initTds > 0 &&
      initTds < 30
    )
  ) {
    const safeConc = isFinitePositive(concG) ? round1(clamp(concG, 0, 100000)) : 0;
    const safeTds = isFinitePositive(initTds) ? round2(clamp(initTds, 0, 30)) : 0;
    return {
      ok: false,
      reason: 'Enter a positive concentrate weight (<= 100,000g) and TDS% below 30%.',
      concentrateBeverageG: safeConc,
      bypassWaterG: 0,
      finalBeverageG: safeConc,
      initialTdsPct: safeTds,
      finalTdsPct: safeTds,
      extractedSolidsG: 0,
      doseGUsed: 0,
      initialEyPct: 0,
      finalEyPct: 0,
      effectiveCupToDoseRatio: null,
      summary: 'Invalid concentrate parameters.',
    };
  }

  const hasExplicitDose = isFinitePositive(input.doseG);
  const rawDoseG = hasExplicitDose
    ? clamp(input.doseG!, 0.5, 5000)
    : clamp(concG / 8, 1, 5000);
  const rawExtractedSolidsG = concG * (initTds / 100);
  const extractedSolidsG = round2(rawExtractedSolidsG);
  // Conservation of extracted coffee solids: adding 0% TDS bypass water NEVER changes EY%!
  const conservedEyPct = round2((rawExtractedSolidsG / rawDoseG) * 100);
  const doseGUsed = round1(rawDoseG);

  if (input.targetTdsPct !== undefined && input.bypassWaterG === undefined) {
    const target = input.targetTdsPct;
    if (!(Number.isFinite(target) && target > 0)) {
      return {
        ok: false,
        reason: 'Target TDS% must be greater than 0%.',
        concentrateBeverageG: round1(concG),
        bypassWaterG: 0,
        finalBeverageG: round1(concG),
        initialTdsPct: round2(initTds),
        finalTdsPct: round2(initTds),
        extractedSolidsG,
        doseGUsed,
        initialEyPct: conservedEyPct,
        finalEyPct: conservedEyPct,
        effectiveCupToDoseRatio: hasExplicitDose ? round2(concG / rawDoseG) : null,
        summary: 'Target TDS% must be positive.',
      };
    }
    if (target >= initTds) {
      return {
        ok: false,
        reason:
          'Target TDS% is already at or above concentrate strength; bypass water can only dilute a stronger brew.',
        concentrateBeverageG: round1(concG),
        bypassWaterG: 0,
        finalBeverageG: round1(concG),
        initialTdsPct: round2(initTds),
        finalTdsPct: round2(initTds),
        extractedSolidsG,
        doseGUsed,
        initialEyPct: conservedEyPct,
        finalEyPct: conservedEyPct,
        effectiveCupToDoseRatio: hasExplicitDose ? round2(concG / rawDoseG) : null,
        summary: 'No bypass water needed: concentrate is already at or below target strength.',
      };
    }
    const bypassG = clamp(concG * (initTds / target - 1), 0, 200000);
    const finalG = concG + bypassG;
    return {
      ok: true,
      concentrateBeverageG: round1(concG),
      bypassWaterG: round1(bypassG),
      finalBeverageG: round1(finalG),
      initialTdsPct: round2(initTds),
      finalTdsPct: round2(target),
      extractedSolidsG,
      doseGUsed,
      initialEyPct: conservedEyPct,
      finalEyPct: conservedEyPct,
      effectiveCupToDoseRatio: hasExplicitDose ? round2(finalG / rawDoseG) : null,
      summary: `Add ${round1(bypassG)}g bypass water to ${round1(concG)}g concentrate (${round2(initTds)}% TDS) for ${round1(finalG)}g at ${round2(target)}% TDS (${conservedEyPct}% EY unchanged).`,
    };
  }

  const bypassG =
    input.bypassWaterG !== undefined && Number.isFinite(input.bypassWaterG)
      ? clamp(input.bypassWaterG, 0, 200000)
      : 0;
  const finalG = concG + bypassG;
  const finalTds = (initTds * concG) / finalG;

  return {
    ok: true,
    concentrateBeverageG: round1(concG),
    bypassWaterG: round1(bypassG),
    finalBeverageG: round1(finalG),
    initialTdsPct: round2(initTds),
    finalTdsPct: round2(finalTds),
    extractedSolidsG,
    doseGUsed,
    initialEyPct: conservedEyPct,
    finalEyPct: conservedEyPct,
    effectiveCupToDoseRatio: hasExplicitDose ? round2(finalG / rawDoseG) : null,
    summary: `Diluting ${round1(concG)}g (${round2(initTds)}% TDS) with ${round1(bypassG)}g water yields ${round1(finalG)}g at ${round2(finalTds)}% TDS (${conservedEyPct}% EY unchanged).`,
  };
}

export interface FlashIcedSplitInput {
  doseG: number;
  totalRatio?: number;
  iceSharePct?: number;
  retentionGPerG?: number;
  hotDripTempC?: number;
}

export interface FlashIcedSplitResult {
  doseG: number;
  totalWaterEquivalentG: number;
  hotWaterPouredG: number;
  carafeIceG: number;
  iceSharePct: number;
  bloomHotWaterG: number;
  remainingHotWaterG: number;
  expectedChilledBeverageG: number;
  estimatedEquilibriumTempC: number;
  fullyMeltsAndChills: boolean;
  summary: string;
}

export function solveFlashIcedSplit(
  input: FlashIcedSplitInput,
): FlashIcedSplitResult {
  const doseG = safeClamp(
    isFinitePositive(input.doseG) ? input.doseG : undefined,
    5,
    180,
    20,
  );
  const ratio = safeClamp(
    isFinitePositive(input.totalRatio) ? input.totalRatio : undefined,
    10,
    22,
    15.5,
  );
  const iceSharePct = safeClamp(
    isFinitePositive(input.iceSharePct) ? input.iceSharePct : undefined,
    15,
    55,
    38,
  );
  const lrr = safeClamp(
    isFinitePositive(input.retentionGPerG) ? input.retentionGPerG : undefined,
    1.0,
    3.0,
    2.1,
  );
  const dripTempC = safeClamp(
    isFinitePositive(input.hotDripTempC) ? input.hotDripTempC : undefined,
    55,
    92,
    72,
  );

  const totalWaterG = doseG * ratio;
  const carafeIceG = Math.round(totalWaterG * (iceSharePct / 100));
  const hotWaterPouredG = round1(totalWaterG - carafeIceG);
  const bloomHotWaterG = round1(
    Math.min(hotWaterPouredG * 0.45, Math.max(doseG * 2.5, 40)),
  );
  const remainingHotWaterG = round1(Math.max(0, hotWaterPouredG - bloomHotWaterG));
  const hotDripIntoCarafeG = Math.max(10, hotWaterPouredG - lrr * doseG);

  // Enthalpy balance: latent heat of fusion of 0°C ice L_f = 334 J/g, c_p water = 4.184 J/(g*K) -> L_f / c_p = 79.83°C
  const latentEquivC = 79.83;
  const rawEqTempC =
    (hotDripIntoCarafeG * dripTempC - carafeIceG * latentEquivC) /
    (hotDripIntoCarafeG + carafeIceG);
  const estimatedEquilibriumTempC = round1(Math.max(0, rawEqTempC));
  const expectedChilledBeverageG = round1(hotDripIntoCarafeG + carafeIceG);
  const fullyMeltsAndChills = estimatedEquilibriumTempC <= 10;

  return {
    doseG: round1(doseG),
    totalWaterEquivalentG: round1(totalWaterG),
    hotWaterPouredG,
    carafeIceG,
    iceSharePct: round1(iceSharePct),
    bloomHotWaterG,
    remainingHotWaterG,
    expectedChilledBeverageG,
    estimatedEquilibriumTempC,
    fullyMeltsAndChills,
    summary: fullyMeltsAndChills
      ? `Place ${carafeIceG}g ice in carafe and pour ${hotWaterPouredG}g hot water over ${round1(doseG)}g finely ground coffee (~${estimatedEquilibriumTempC}°C flash-chilled cup).`
      : `At ${round1(iceSharePct)}% ice (${carafeIceG}g), carafe reaches ~${estimatedEquilibriumTempC}°C; serve over fresh ice cubes to chill completely.`,
  };
}

// ---------------------------------------------------------------------------
// SUITE 2: Refractometer `TDS% <-> EY%` Bidirectional Solver
// ---------------------------------------------------------------------------

export interface RefractometerSolverInput {
  /** Optional brew method ID (defaults from `methodStyle` or `'v60'`). */
  methodId?: BrewMethodId;
  /** Optional explicit physics regime override (`'percolation'` | `'immersion'` | `'hybrid'`). */
  methodStyle?: 'percolation' | 'immersion' | 'hybrid';
  /** Optional explicit EY accounting basis override (`'beverage'` | `'total_water'` | `'liang'` | `'standard_total_water'`). */
  basis?: 'beverage' | 'total_water' | 'liang' | 'standard_total_water';
  doseG: number;
  /** Total brew water poured (`pourWaterG` alias also accepted). Optional when `beverageWeightG` is given. */
  waterPouredG?: number;
  /** Alias for `waterPouredG` (g). */
  pourWaterG?: number;
  /** Weighed finished beverage in server/cup (`m_bev`, g). When omitted, estimated as `pourWaterG - L_ret * doseG`. */
  beverageWeightG?: number;
  /** Provide `tdsPct` or `brix` for forward `tds_to_ey`; provide `targetEyPct` for inverse `ey_to_tds`. */
  tdsPct?: number;
  brix?: number;
  targetEyPct?: number;
  /** Liquid retained ratio `L_ret` in g water per g dry coffee (default `2.0 g/g` for percolation). */
  retentionGPerG?: number;
  /** Alias for `retentionGPerG` (`L_ret`, default `2.0 g/g` for percolation). */
  liquidRetainedRatio?: number;
  /** Alias for `retentionGPerG` (`L_ret`, mL/g, default `2.0` for percolation). */
  absorptionMlPerG?: number;
}

export interface RefractometerSolverResult {
  ok: boolean;
  reason?: string;
  direction: 'tds_to_ey' | 'ey_to_tds';
  methodId: BrewMethodId;
  methodStyle: 'percolation' | 'immersion' | 'hybrid';
  doseG: number;
  waterPouredG: number;
  pourWaterG: number;
  /** Liquid retained ratio `L_ret` (g water kept per g dry coffee, default `2.0` on percolation). */
  liquidRetainedRatio: number;
  /** Estimated beverage mass from pour water (`max(0, pourWaterG - L_ret * doseG)`). */
  estimatedBeverageG: number;
  /** Effective beverage mass (`m_bev`) used in percolation EY% (`beverageWeightG` when weighed, else `estimatedBeverageG`). */
  beverageWeightG: number;
  beverageWeightSource: 'measured' | 'estimated_from_pour';
  tdsPct: number;
  equivalentBrix: number;
  /** Percolation beverage-mass EY% = `m_bev * TDS% / doseG`. */
  eyBeveragePct: number;
  /** Liang et al. (2021, Eq. 4) immersion total-water EY% = `pourWaterG * TDS% / ((1 - TDS/100) * doseG)`. */
  eyLiangTotalWaterPct: number;
  /** Standard craft total-water immersion EY% = `pourWaterG * TDS% / doseG`. */
  eyStandardImmersionPct: number;
  primaryEyPct: number;
  primaryBasisLabel:
    | 'Liang Total-Water'
    | 'Standard Total-Water'
    | 'Cup Beverage';
  dissolvedSolidsInCupG: number;
  zoneVerdict: 'under' | 'ideal' | 'over';
  summary: string;
  evidenceTier: EvidenceTier;
}

export function solveRefractometerExtraction(
  input: RefractometerSolverInput,
): RefractometerSolverResult {
  const defaultMethodForStyle: BrewMethodId =
    input.methodStyle === 'immersion' ||
    input.basis === 'total_water' ||
    input.basis === 'liang' ||
    input.basis === 'standard_total_water'
      ? 'press'
      : input.methodStyle === 'hybrid'
        ? 'aeropress'
        : 'v60';
  const safeMethodId: BrewMethodId =
    input.methodId && isSupportedBrewMethodId(input.methodId)
      ? input.methodId
      : defaultMethodForStyle;
  const spec = getBrewMethod(safeMethodId);

  const methodStyle: 'percolation' | 'immersion' | 'hybrid' =
    input.methodStyle === 'percolation' ||
    input.methodStyle === 'immersion' ||
    input.methodStyle === 'hybrid'
      ? input.methodStyle
      : spec.extractionPhysics === 'immersion'
        ? 'immersion'
        : spec.extractionPhysics === 'hybrid'
          ? 'hybrid'
          : 'percolation';

  const doseG = safeClamp(
    isFinitePositive(input.doseG) ? input.doseG : undefined,
    0.5,
    5000,
    spec.defaultDoseG,
  );

  const rawRetentionInput =
    input.liquidRetainedRatio ?? input.absorptionMlPerG ?? input.retentionGPerG;
  const defaultLrr =
    methodStyle === 'percolation' && safeMethodId !== 'espresso'
      ? 2.0
      : spec.retentionRatio;
  const lrr =
    rawRetentionInput !== undefined &&
    Number.isFinite(rawRetentionInput) &&
    rawRetentionInput >= 0
      ? clamp(rawRetentionInput, 0, 5.0)
      : defaultLrr;

  const hasExplicitBeverage = isFinitePositive(input.beverageWeightG);
  const explicitBevG = hasExplicitBeverage
    ? clamp(input.beverageWeightG!, 0.5, 100000)
    : undefined;

  const rawPourInput = input.waterPouredG ?? input.pourWaterG;
  const waterPouredG = isFinitePositive(rawPourInput)
    ? clamp(rawPourInput, 1, 100000)
    : explicitBevG !== undefined
      ? clamp(explicitBevG + lrr * doseG, 1, 100000)
      : spec.defaultWaterG;

  const rawEstBevG = waterPouredG - lrr * doseG;
  const estimatedBeverageG = round1(Math.max(0, rawEstBevG));
  const beverageWeightSource: RefractometerSolverResult['beverageWeightSource'] =
    explicitBevG !== undefined ? 'measured' : 'estimated_from_pour';

  const isImmersion = methodStyle === 'immersion';
  const isHybrid = methodStyle === 'hybrid';

  const primaryBasisLabel: RefractometerSolverResult['primaryBasisLabel'] =
    input.basis === 'beverage'
      ? 'Cup Beverage'
      : input.basis === 'standard_total_water'
        ? 'Standard Total-Water'
        : input.basis === 'total_water' || input.basis === 'liang'
          ? 'Liang Total-Water'
          : isImmersion || isHybrid
            ? 'Liang Total-Water'
            : 'Cup Beverage';

  const computeAllEyMetrics = (tdsValPct: number, bevMassG: number) => {
    const tFrac = clamp(tdsValPct / 100, 0, 0.45);
    const eyBev = bevMassG > 0 ? round2((bevMassG * tdsValPct) / doseG) : 0;
    const eyLiang = round2(
      ((tFrac / Math.max(0.5, 1 - tFrac)) * (waterPouredG / doseG)) * 100,
    );
    const eyStdImm = round2((waterPouredG * tdsValPct) / doseG);
    const primary =
      primaryBasisLabel === 'Cup Beverage'
        ? eyBev
        : primaryBasisLabel === 'Standard Total-Water'
          ? eyStdImm
          : isHybrid && input.basis === undefined
            ? round2(0.55 * eyBev + 0.45 * eyLiang)
            : eyLiang;
    return { eyBev, eyLiang, eyStdImm, primary };
  };

  // Inverse mode: Target EY% -> Required TDS%
  const hasForwardTdsOrBrix =
    (input.tdsPct !== undefined && Number.isFinite(input.tdsPct)) ||
    (input.brix !== undefined && Number.isFinite(input.brix));

  if (
    input.targetEyPct !== undefined &&
    Number.isFinite(input.targetEyPct) &&
    !hasForwardTdsOrBrix
  ) {
    const targetEy = safeClamp(input.targetEyPct, 5, 34, 20);
    const eFrac = targetEy / 100;
    const ratio = waterPouredG / doseG;

    const bevG =
      explicitBevG !== undefined
        ? explicitBevG
        : safeMethodId === 'espresso' && rawPourInput === undefined
          ? doseG * 2
          : Math.max(0, rawEstBevG);

    if (primaryBasisLabel === 'Cup Beverage' && bevG <= 0) {
      return {
        ok: false,
        reason:
          'Pour water is smaller than liquid retained by the coffee bed (L_ret * dose); increase pour water or enter weighed beverage yield.',
        direction: 'ey_to_tds',
        methodId: safeMethodId,
        methodStyle,
        doseG: round1(doseG),
        waterPouredG: round1(waterPouredG),
        pourWaterG: round1(waterPouredG),
        liquidRetainedRatio: round2(lrr),
        estimatedBeverageG,
        beverageWeightG: 0,
        beverageWeightSource,
        tdsPct: 0,
        equivalentBrix: 0,
        eyBeveragePct: 0,
        eyLiangTotalWaterPct: 0,
        eyStandardImmersionPct: 0,
        primaryEyPct: 0,
        primaryBasisLabel,
        dissolvedSolidsInCupG: 0,
        zoneVerdict: 'under',
        summary: 'Increase pour water above coffee bed liquid retention.',
        evidenceTier: 'physics_model',
      };
    }

    let solvedTdsFrac: number;
    if (primaryBasisLabel === 'Standard Total-Water') {
      solvedTdsFrac = (eFrac * doseG) / waterPouredG;
    } else if (
      primaryBasisLabel === 'Liang Total-Water' &&
      !(isHybrid && input.basis === undefined)
    ) {
      // Liang Eq. 4: e = (t / (1 - t)) * R  =>  t = e / (R + e)
      solvedTdsFrac = eFrac / Math.max(0.5, ratio + eFrac);
    } else if (isHybrid && input.basis === undefined) {
      const bevEst = bevG > 0 ? bevG : Math.max(doseG * 0.5, waterPouredG - lrr * doseG);
      const tImm = eFrac / Math.max(0.5, ratio + eFrac);
      const tBev = (eFrac * doseG) / bevEst;
      solvedTdsFrac = 0.45 * tImm + 0.55 * tBev;
    } else {
      solvedTdsFrac = (eFrac * doseG) / bevG;
    }

    const tdsPct = round2(clamp(solvedTdsFrac * 100, 0.05, 25));
    const metrics = computeAllEyMetrics(tdsPct, bevG);

    const zoneVerdict =
      targetEy < spec.targetEyRangePct[0]
        ? 'under'
        : targetEy > spec.targetEyRangePct[1]
          ? 'over'
          : 'ideal';

    return {
      ok: true,
      direction: 'ey_to_tds',
      methodId: safeMethodId,
      methodStyle,
      doseG: round1(doseG),
      waterPouredG: round1(waterPouredG),
      pourWaterG: round1(waterPouredG),
      liquidRetainedRatio: round2(lrr),
      estimatedBeverageG,
      beverageWeightG: round1(bevG),
      beverageWeightSource,
      tdsPct,
      equivalentBrix: round2(tdsPct / 0.85),
      eyBeveragePct: metrics.eyBev,
      eyLiangTotalWaterPct: metrics.eyLiang,
      eyStandardImmersionPct: metrics.eyStdImm,
      primaryEyPct: round1(targetEy),
      primaryBasisLabel,
      dissolvedSolidsInCupG: round2((tdsPct / 100) * bevG),
      zoneVerdict,
      summary: `Reaching ${round1(targetEy)}% EY (${primaryBasisLabel}) with ${round1(doseG)}g coffee and ${round1(waterPouredG)}g water requires ~${tdsPct}% TDS (~${round2(tdsPct / 0.85)} Brix).`,
      evidenceTier: 'peer_reviewed',
    };
  }

  // Forward mode: TDS% (or Brix) -> EY%
  const resolvedTdsPct =
    input.tdsPct !== undefined && Number.isFinite(input.tdsPct)
      ? clamp(input.tdsPct, 0.05, 25)
      : input.brix !== undefined && Number.isFinite(input.brix)
        ? clamp(brixToTds(Math.max(0.06, input.brix)), 0.05, 25)
        : 1.35;

  const bevG =
    explicitBevG !== undefined ? explicitBevG : Math.max(0, rawEstBevG);

  if (primaryBasisLabel === 'Cup Beverage' && bevG <= 0) {
    const metricsZero = computeAllEyMetrics(resolvedTdsPct, 0);
    return {
      ok: false,
      reason:
        'Pour water is smaller than liquid retained by the coffee bed (L_ret * dose); increase pour water or enter weighed beverage yield.',
      direction: 'tds_to_ey',
      methodId: safeMethodId,
      methodStyle,
      doseG: round1(doseG),
      waterPouredG: round1(waterPouredG),
      pourWaterG: round1(waterPouredG),
      liquidRetainedRatio: round2(lrr),
      estimatedBeverageG: 0,
      beverageWeightG: 0,
      beverageWeightSource,
      tdsPct: round2(resolvedTdsPct),
      equivalentBrix: round2(resolvedTdsPct / 0.85),
      eyBeveragePct: 0,
      eyLiangTotalWaterPct: metricsZero.eyLiang,
      eyStandardImmersionPct: metricsZero.eyStdImm,
      primaryEyPct: 0,
      primaryBasisLabel,
      dissolvedSolidsInCupG: 0,
      zoneVerdict: 'under',
      summary: 'Increase pour water above coffee bed liquid retention.',
      evidenceTier: 'physics_model',
    };
  }

  const metrics = computeAllEyMetrics(resolvedTdsPct, bevG);

  const zoneVerdict =
    metrics.primary < spec.targetEyRangePct[0]
      ? 'under'
      : metrics.primary > spec.targetEyRangePct[1]
        ? 'over'
        : 'ideal';

  return {
    ok: true,
    direction: 'tds_to_ey',
    methodId: safeMethodId,
    methodStyle,
    doseG: round1(doseG),
    waterPouredG: round1(waterPouredG),
    pourWaterG: round1(waterPouredG),
    liquidRetainedRatio: round2(lrr),
    estimatedBeverageG,
    beverageWeightG: round1(bevG),
    beverageWeightSource,
    tdsPct: round2(resolvedTdsPct),
    equivalentBrix: round2(resolvedTdsPct / 0.85),
    eyBeveragePct: metrics.eyBev,
    eyLiangTotalWaterPct: metrics.eyLiang,
    eyStandardImmersionPct: metrics.eyStdImm,
    primaryEyPct: metrics.primary,
    primaryBasisLabel,
    dissolvedSolidsInCupG: round2((resolvedTdsPct / 100) * bevG),
    zoneVerdict,
    summary: `${round2(resolvedTdsPct)}% TDS gives ${metrics.primary}% EY (${primaryBasisLabel}; cup-beverage EY ${metrics.eyBev}%).`,
    evidenceTier: 'peer_reviewed',
  };
}

// ---------------------------------------------------------------------------
// SUITE 3: Pharmacokinetic Caffeine & Bedtime Half-Life Solver
// ---------------------------------------------------------------------------

export type CaffeineSpeciesOrCultivar =
  | 'arabica'
  | 'robusta'
  | 'blend'
  | 'liberica'
  | 'excelsa'
  | 'stenophylla'
  | 'eugenioides'
  | 'laurina';

export type CaffeineDrinkKind = 'home' | 'shop' | 'pod' | 'custom';

export type CaffeineShopDrinkId =
  | 'latte'
  | 'cappuccino'
  | 'americano'
  | 'flat_white'
  | 'mocha'
  | 'brewed'
  | 'cold_brew'
  | 'espresso';

export type CaffeinePodSystemId =
  | 'keurig_reg'
  | 'keurig_bold'
  | 'nespresso_ristretto'
  | 'nespresso_espresso'
  | 'nespresso_lungo'
  | 'vertuo_espresso'
  | 'vertuo_double'
  | 'vertuo_gran_lungo'
  | 'vertuo_mug';

export interface CaffeineDrinkEstimateInput {
  kind?: CaffeineDrinkKind;
  /** Clock time in minutes after midnight (0..1439, e.g. 480 = 8:00 AM, 30 = 12:30 AM). */
  timeMinutes?: number;
  label?: string;
  servings?: number;
  // Home brew parameters
  methodId?: BrewMethodId | 'instant';
  doseG?: number;
  cupVolumeMl?: number;
  espressoShots?: number;
  species?: CaffeineSpeciesOrCultivar;
  /** Robusta percentage [0..100] when `species === 'blend'` (default 30%). */
  robustaSharePct?: number;
  decaf?: boolean;
  decafProcess?: DecafProcess;
  halfCaf?: boolean;
  // Shop parameters
  shopDrink?: CaffeineShopDrinkId;
  sizeOz?: 8 | 12 | 16 | 20;
  venue?: 'chain' | 'independent_cafe';
  // Pod parameters
  podId?: CaffeinePodSystemId;
  // Custom direct mg
  customMg?: number;
}

export interface CaffeineRangeMg {
  lo: number;
  mid: number;
  hi: number;
}

export interface CaffeineDrinkEstimateResult {
  kind: CaffeineDrinkKind;
  label: string;
  caffeineMg: CaffeineRangeMg;
  estimatedDryCoffeeG: number | null;
  evidenceTier: EvidenceTier;
}

const BEAN_CAFFEINE_MG_PER_G: Record<
  Exclude<CaffeineSpeciesOrCultivar, 'blend'>,
  CaffeineRangeMg
> = {
  arabica: { lo: 7.5, mid: 12.5, hi: 16.0 }, // de Paula & Farah 2019
  robusta: { lo: 18.0, mid: 24.0, hi: 26.5 },
  liberica: { lo: 10.5, mid: 12.5, hi: 15.0 },
  excelsa: { lo: 10.5, mid: 13.0, hi: 15.5 },
  stenophylla: { lo: 9.0, mid: 11.5, hi: 13.5 },
  eugenioides: { lo: 1.5, mid: 2.2, hi: 3.2 }, // ~0.22% dry mass
  laurina: { lo: 4.5, mid: 6.0, hi: 7.5 }, // Bourbon Pointu ~0.6% dry mass
};

const METHOD_CAFFEINE_EXTRACTION_SHARE: Record<
  'filter' | 'immersion' | 'aeropress' | 'moka' | 'espresso',
  CaffeineRangeMg
> = {
  filter: { lo: 0.84, mid: 0.94, hi: 0.97 }, // Vandeponseele 2021
  immersion: { lo: 0.78, mid: 0.88, hi: 0.97 },
  aeropress: { lo: 0.78, mid: 0.91, hi: 0.97 },
  moka: { lo: 0.74, mid: 0.84, hi: 0.94 },
  espresso: { lo: 0.65, mid: 0.75, hi: 0.88 }, // Ludwig et al. 2014
};

const POD_CAFFEINE_TABLE: Record<
  CaffeinePodSystemId,
  { label: string; regular: CaffeineRangeMg; decaf: CaffeineRangeMg }
> = {
  keurig_reg: { label: 'Keurig K-Cup Regular (8 oz)', regular: { lo: 75, mid: 100, hi: 125 }, decaf: { lo: 2, mid: 3, hi: 4 } },
  keurig_bold: { label: 'Keurig K-Cup Extra Bold (8 oz)', regular: { lo: 125, mid: 138, hi: 150 }, decaf: { lo: 2, mid: 3, hi: 4 } },
  nespresso_ristretto: { label: 'Nespresso Original Ristretto (25 mL)', regular: { lo: 40, mid: 51, hi: 120 }, decaf: { lo: 2, mid: 3, hi: 4 } },
  nespresso_espresso: { label: 'Nespresso Original Espresso (40 mL)', regular: { lo: 50, mid: 66, hi: 130 }, decaf: { lo: 2, mid: 3, hi: 4 } },
  nespresso_lungo: { label: 'Nespresso Original Lungo (110 mL)', regular: { lo: 56, mid: 66, hi: 110 }, decaf: { lo: 2, mid: 3, hi: 4 } },
  vertuo_espresso: { label: 'Nespresso Vertuo Espresso (40 mL)', regular: { lo: 60, mid: 105, hi: 150 }, decaf: { lo: 4, mid: 8, hi: 12 } },
  vertuo_double: { label: 'Nespresso Vertuo Double Espresso (80 mL)', regular: { lo: 130, mid: 145, hi: 160 }, decaf: { lo: 4, mid: 8, hi: 12 } },
  vertuo_gran_lungo: { label: 'Nespresso Vertuo Gran Lungo (150 mL)', regular: { lo: 120, mid: 160, hi: 200 }, decaf: { lo: 4, mid: 8, hi: 12 } },
  vertuo_mug: { label: 'Nespresso Vertuo Mug (230 mL)', regular: { lo: 130, mid: 165, hi: 200 }, decaf: { lo: 4, mid: 8, hi: 12 } },
};

function scaleRange(r: CaffeineRangeMg, factor: number): CaffeineRangeMg {
  return {
    lo: round1(r.lo * factor),
    mid: round1(r.mid * factor),
    hi: round1(r.hi * factor),
  };
}

function decafResidualFraction(process?: DecafProcess): CaffeineRangeMg {
  if (
    process === 'swiss_water' ||
    process === 'mountain_water' ||
    process === 'co2'
  ) {
    // Certified >= 99.9% water/CO2 decaf specs; real brewed residual ~0.3-1.5%
    return { lo: 0.001, mid: 0.008, hi: 0.02 };
  }
  if (process === 'ea_sugarcane' || process === 'methylene_chloride') {
    // EU/US >= 97% removal standard -> ~2.5% typical residual
    return { lo: 0.01, mid: 0.025, hi: 0.04 };
  }
  // Build-145 / FDA McCusker 2006 unknown decaf range
  return { lo: 0.005, mid: 0.045, hi: 0.085 };
}

export function estimateDrinkCaffeineMg(
  input: CaffeineDrinkEstimateInput,
): CaffeineDrinkEstimateResult {
  const kind: CaffeineDrinkKind =
    input.kind === 'home' ||
    input.kind === 'shop' ||
    input.kind === 'pod' ||
    input.kind === 'custom'
      ? input.kind
      : 'home';
  const servings = safeClamp(
    isFinitePositive(input.servings) ? input.servings : undefined,
    0.25,
    10,
    1,
  );

  if (kind === 'custom') {
    const rawCustom =
      input.customMg !== undefined && Number.isFinite(input.customMg)
        ? Math.max(0, input.customMg)
        : 100;
    const mg = clamp(rawCustom, 0, 1200) * servings;
    return {
      kind,
      label: input.label ?? 'Custom Caffeine Entry',
      caffeineMg: { lo: round1(mg), mid: round1(mg), hi: round1(mg) },
      estimatedDryCoffeeG: null,
      evidenceTier: 'empirical_personal',
    };
  }

  if (kind === 'pod') {
    const podKey: CaffeinePodSystemId =
      input.podId && Object.prototype.hasOwnProperty.call(POD_CAFFEINE_TABLE, input.podId)
        ? input.podId
        : 'nespresso_espresso';
    const pod = POD_CAFFEINE_TABLE[podKey];
    const base = input.decaf ? pod.decaf : pod.regular;
    const eff = input.halfCaf
      ? {
          lo: 0.5 * (pod.regular.lo + pod.decaf.lo),
          mid: 0.5 * (pod.regular.mid + pod.decaf.mid),
          hi: 0.5 * (pod.regular.hi + pod.decaf.hi),
        }
      : base;
    return {
      kind,
      label: input.label ?? pod.label,
      caffeineMg: scaleRange(eff, servings),
      estimatedDryCoffeeG: null,
      evidenceTier: 'peer_reviewed',
    };
  }

  if (kind === 'shop') {
    const drink: CaffeineShopDrinkId =
      input.shopDrink === 'latte' ||
      input.shopDrink === 'cappuccino' ||
      input.shopDrink === 'americano' ||
      input.shopDrink === 'flat_white' ||
      input.shopDrink === 'mocha' ||
      input.shopDrink === 'brewed' ||
      input.shopDrink === 'cold_brew' ||
      input.shopDrink === 'espresso'
        ? input.shopDrink
        : 'latte';
    const sizeOz: 8 | 12 | 16 | 20 =
      input.sizeOz === 8 ||
      input.sizeOz === 12 ||
      input.sizeOz === 16 ||
      input.sizeOz === 20
        ? input.sizeOz
        : 12;
    const shotProfile: CaffeineRangeMg =
      input.venue === 'independent_cafe'
        ? { lo: 51, mid: 140, hi: 322 } // Crozier et al. 2012 Glasgow specialty cafes
        : drink === 'flat_white'
          ? { lo: 50, mid: 65, hi: 120 }
          : { lo: 55, mid: 75, hi: 140 };

    let range: CaffeineRangeMg;
    if (drink === 'brewed') {
      const brewedBySize: Record<8 | 12 | 16 | 20, number> = {
        8: 155,
        12: 260,
        16: 310,
        20: 410,
      };
      const mid = brewedBySize[sizeOz];
      range = input.decaf
        ? { lo: 4, mid: Math.round((sizeOz / 16) * 25), hi: Math.round((sizeOz / 16) * 30) }
        : { lo: mid * 0.7, mid, hi: mid * 1.2 };
    } else if (drink === 'cold_brew') {
      const coldBySize: Record<8 | 12 | 16 | 20, number> = {
        8: 103,
        12: 155,
        16: 205,
        20: 258,
      };
      const mid = coldBySize[sizeOz];
      range = input.decaf
        ? { lo: 3, mid: 12, hi: 22 }
        : { lo: mid * 0.75, mid, hi: mid * 1.2 };
    } else {
      const defaultShots: Record<8 | 12 | 16 | 20, number> =
        drink === 'americano'
          ? { 8: 1, 12: 2, 16: 3, 20: 4 }
          : drink === 'flat_white'
            ? { 8: 1, 12: 2, 16: 3, 20: 3 }
            : drink === 'espresso'
              ? { 8: 2, 12: 2, 16: 2, 20: 2 }
              : { 8: 1, 12: 1, 16: 2, 20: 2 };
      const shots = isFinitePositive(input.espressoShots)
        ? clamp(input.espressoShots, 0.5, 12)
        : defaultShots[sizeOz];
      const baseShot = input.decaf ? { lo: 3, mid: 9, hi: 16 } : shotProfile;
      const mochaCocoaMg =
        drink === 'mocha'
          ? ({ 8: 15, 12: 20, 16: 25, 20: 35 } as const)[sizeOz]
          : 0;
      range = {
        lo: baseShot.lo * shots + mochaCocoaMg,
        mid: baseShot.mid * shots + mochaCocoaMg,
        hi: baseShot.hi * shots + mochaCocoaMg,
      };
    }

    if (input.halfCaf && !input.decaf) {
      const decafEst = estimateDrinkCaffeineMg({
        ...input,
        decaf: true,
        halfCaf: false,
        servings: 1,
      }).caffeineMg;
      range = {
        lo: 0.5 * (range.lo + decafEst.lo),
        mid: 0.5 * (range.mid + decafEst.mid),
        hi: 0.5 * (range.hi + decafEst.hi),
      };
    }

    return {
      kind,
      label: input.label ?? `Cafe ${drink.replace('_', ' ')} (${sizeOz} oz)`,
      caffeineMg: scaleRange(range, servings),
      estimatedDryCoffeeG: null,
      evidenceTier: 'peer_reviewed',
    };
  }

  // Home brew
  const rawMethod = input.methodId ?? 'v60';
  if (rawMethod === 'instant') {
    const grams = safeClamp(
      isFinitePositive(input.doseG) ? input.doseG : undefined,
      0.5,
      50,
      2,
    );
    // Ludwig et al. 2014: 24-44 mg per gram dry instant crystals (midpoint 34 mg/g)
    const reg: CaffeineRangeMg = {
      lo: grams * 24,
      mid: grams * 34,
      hi: grams * 44,
    };
    const res = input.decaf
      ? scaleRange(reg, 0.045)
      : input.halfCaf
        ? scaleRange(reg, 0.52)
        : reg;
    return {
      kind,
      label: input.label ?? `Instant Coffee (${round1(grams)}g)`,
      caffeineMg: scaleRange(res, servings),
      estimatedDryCoffeeG: round1(grams * servings),
      evidenceTier: 'peer_reviewed',
    };
  }

  const method: BrewMethodId = isSupportedBrewMethodId(rawMethod)
    ? rawMethod
    : 'v60';

  let dryGrams: number;
  if (isFinitePositive(input.doseG)) {
    dryGrams = clamp(input.doseG, 0.5, 250);
  } else if (method === 'espresso' && isFinitePositive(input.espressoShots)) {
    dryGrams = clamp(input.espressoShots, 0.5, 8) * 9;
  } else if (isFinitePositive(input.cupVolumeMl)) {
    const clampedVol = clamp(input.cupVolumeMl, 15, 3000);
    // Build-145 fix: work out dry coffee grams from Cup Yield's conservation sum, not cup / ratio!
    const yieldSolved = solveBrewRatioAndYield({
      methodId: method,
      mode: 'cup_to_water',
      desiredBeverageG: clampedVol,
    });
    dryGrams =
      yieldSolved.ok && yieldSolved.doseG > 0
        ? clamp(yieldSolved.doseG, 0.5, 250)
        : clamp(clampedVol / getBrewMethod(method).defaultRatio, 0.5, 250);
  } else {
    dryGrams = getBrewMethod(method).defaultDoseG;
  }

  const sp: CaffeineSpeciesOrCultivar =
    input.species === 'blend' ||
    (input.species &&
      Object.prototype.hasOwnProperty.call(BEAN_CAFFEINE_MG_PER_G, input.species))
      ? input.species
      : 'arabica';
  let beanMgPerG: CaffeineRangeMg;
  if (sp === 'blend') {
    const robFrac = safeClamp(input.robustaSharePct, 0, 100, 30) / 100;
    const ara = BEAN_CAFFEINE_MG_PER_G.arabica;
    const rob = BEAN_CAFFEINE_MG_PER_G.robusta;
    beanMgPerG = {
      lo: ara.lo * (1 - robFrac) + rob.lo * robFrac,
      mid: ara.mid * (1 - robFrac) + rob.mid * robFrac,
      hi: ara.hi * (1 - robFrac) + rob.hi * robFrac,
    };
  } else {
    beanMgPerG = BEAN_CAFFEINE_MG_PER_G[sp];
  }

  const shareKey =
    method === 'espresso'
      ? 'espresso'
      : method === 'moka'
        ? 'moka'
        : method === 'aeropress'
          ? 'aeropress'
          : method === 'press' ||
              method === 'clever' ||
              method === 'switch' ||
              method === 'siphon' ||
              method === 'cold' ||
              method === 'turkish'
            ? 'immersion'
            : 'filter';
  const share = METHOD_CAFFEINE_EXTRACTION_SHARE[shareKey];

  const regularMg: CaffeineRangeMg = {
    lo: dryGrams * beanMgPerG.lo * share.lo,
    mid: dryGrams * beanMgPerG.mid * share.mid,
    hi: dryGrams * beanMgPerG.hi * share.hi,
  };

  let finalSingle: CaffeineRangeMg = regularMg;
  if (input.decaf) {
    if (method === 'espresso' && !input.decafProcess) {
      const shots = dryGrams / 9;
      finalSingle = { lo: 3 * shots, mid: 9 * shots, hi: 16 * shots };
    } else {
      const resid = decafResidualFraction(input.decafProcess);
      finalSingle = {
        lo: regularMg.mid * resid.lo,
        mid: regularMg.mid * resid.mid,
        hi: regularMg.mid * resid.hi,
      };
    }
  } else if (input.halfCaf) {
    const resid = decafResidualFraction(input.decafProcess);
    finalSingle = {
      lo: 0.5 * regularMg.lo + 0.5 * regularMg.mid * resid.lo,
      mid: 0.5 * regularMg.mid + 0.5 * regularMg.mid * resid.mid,
      hi: 0.5 * regularMg.hi + 0.5 * regularMg.mid * resid.hi,
    };
  }

  return {
    kind,
    label: input.label ?? `${getBrewMethod(method).shortName} (${round1(dryGrams)}g)`,
    caffeineMg: scaleRange(finalSingle, servings),
    estimatedDryCoffeeG: round1(dryGrams * servings),
    evidenceTier: 'peer_reviewed',
  };
}

/** Bisection solver for Bateman absorption rate `ka` such that single-dose peak lands at `t_max = 0.75 h` (45 min). */
function solveBatemanKaForHalfLife(halfLifeHours: number): {
  ka: number;
  ke: number;
} {
  const ke = Math.LN2 / halfLifeHours;
  const f = (ka: number) => Math.log(ka / ke) / (ka - ke) - 0.75;
  let lo = ke * 1.0001;
  let hi = 60.0;
  for (let i = 0; i < 70; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) > 0) lo = mid;
    else hi = mid;
  }
  return { ka: (lo + hi) / 2, ke };
}

function evaluateSingleDoseRemainingMg(
  doseMg: number,
  elapsedHours: number,
  halfLifeHours: number,
  pkModel: 'bateman' | 'exponential',
): number {
  if (elapsedHours <= 0 || doseMg <= 0) return 0;
  if (pkModel === 'exponential') {
    return doseMg * Math.pow(2, -elapsedHours / halfLifeHours);
  }
  const { ka, ke } = solveBatemanKaForHalfLife(halfLifeHours);
  return (
    doseMg *
    (ka / (ka - ke)) *
    (Math.exp(-ke * elapsedHours) - Math.exp(-ka * elapsedHours))
  );
}

export interface CaffeineTimelineInput {
  drinks: readonly CaffeineDrinkEstimateInput[];
  /** Wake time in minutes after midnight (default 420 = 7:00 AM). */
  wakeMinutes?: number;
  /** Bedtime in minutes after midnight (default 1380 = 11:00 PM; <= wakeMinutes means after midnight, e.g. 60 = 1:00 AM). */
  bedMinutes?: number;
  /** Elimination half-life in hours (default 5.0h; slider 3.0-8.0h, physiological range 2.5-14.0h). */
  halfLifeHours?: number;
  /** Sleep sensitivity line in mg remaining at bedtime (Careful = 35 mg, Relaxed = 57 mg per Gardiner 2023/2024). */
  bedtimeThresholdMg?: number;
  pkModel?: 'bateman' | 'exponential';
  /** Reference cup size in mg for computing "latest safe cutoff time" (default 150 mg). */
  referenceCupMg?: number;
}

export interface ScheduledCaffeineDrink {
  index: number;
  label: string;
  clockMinutes: number;
  clockLabel: string;
  /** Effective timeline hour relative to wake day; `> 24` when drink occurred after midnight (`t < wake`). */
  effectiveTimelineHour: number;
  countedAfterMidnight: boolean;
  caffeineMg: CaffeineRangeMg;
}

export interface CaffeineTimelineResult {
  wakeMinutes: number;
  bedMinutes: number;
  bedTimelineHour: number;
  halfLifeHours: number;
  bedtimeThresholdMg: number;
  pkModel: 'bateman' | 'exponential';
  scheduledDrinks: ScheduledCaffeineDrink[];
  totalDailyIntakeMg: CaffeineRangeMg;
  remainingAtBedtimeMg: CaffeineRangeMg;
  overBedtimeThreshold: boolean;
  sleepDisruptionRisk: 'low' | 'moderate' | 'high';
  fdaDailySafety: 'within_400mg' | 'range_may_exceed_400mg' | 'exceeds_400mg';
  singleBolusStacksOver200Mg: Array<{
    startHour: number;
    combinedMg: number;
    drinkIndices: number[];
  }>;
  peakBodyMg: number;
  peakTimelineHour: number;
  peakClockLabel: string;
  sleepReadyTimelineHour: number;
  sleepReadyClockLabel: string;
  latestSafeCutoffMinutes: number | null;
  latestSafeCutoffClockLabel: string | null;
  curvePoints: Array<{ timelineHour: number; clockLabel: string; bodyMg: number }>;
  summary: string;
  evidenceTier: EvidenceTier;
}

export function solveCaffeineBedtimeTimeline(
  input: CaffeineTimelineInput,
): CaffeineTimelineResult {
  const wakeMinutes = Math.round(safeClamp(input.wakeMinutes, 0, 1439, 420));
  const bedMinutes = Math.round(safeClamp(input.bedMinutes, 0, 1439, 1380));
  const halfLifeHours = safeClamp(
    isFinitePositive(input.halfLifeHours) ? input.halfLifeHours : undefined,
    2.5,
    14.0,
    5.0,
  );
  const bedtimeThresholdMg = safeClamp(
    isFinitePositive(input.bedtimeThresholdMg)
      ? input.bedtimeThresholdMg
      : undefined,
    10,
    120,
    35,
  );
  const pkModel: 'bateman' | 'exponential' =
    input.pkModel === 'exponential' ? 'exponential' : 'bateman';
  const refCupMg = safeClamp(
    isFinitePositive(input.referenceCupMg) ? input.referenceCupMg : undefined,
    30,
    400,
    150,
  );

  const wakeH = wakeMinutes / 60;
  // Build-145 rule: bedtime at or before wake time lies after midnight on the current wake day
  const rawBedH = bedMinutes / 60;
  const bedTimelineHour = rawBedH <= wakeH ? rawBedH + 24 : rawBedH;

  // Build-145 after-midnight drink rule: any drink timed before wake-up (`t < wakeH`)
  // occurred after midnight at the end of this wake day and counts cleanly toward bedtime!
  const safeDrinks = Array.isArray(input.drinks) ? input.drinks : [];
  const scheduledDrinks: ScheduledCaffeineDrink[] = safeDrinks
    .map((d, idx) => {
      const est = estimateDrinkCaffeineMg(d);
      const clockMin = Math.round(safeClamp(d.timeMinutes, 0, 1439, 480));
      const rawH = clockMin / 60;
      const countedAfterMidnight = rawH < wakeH;
      const effectiveTimelineHour = countedAfterMidnight ? rawH + 24 : rawH;
      return {
        index: idx,
        label: est.label,
        clockMinutes: clockMin,
        clockLabel: formatMinutesAsClock12h(clockMin),
        effectiveTimelineHour,
        countedAfterMidnight,
        caffeineMg: est.caffeineMg,
      };
    })
    .sort((a, b) => a.effectiveTimelineHour - b.effectiveTimelineHour);

  const totalDailyIntakeMg: CaffeineRangeMg = scheduledDrinks.reduce(
    (acc, d) => ({
      lo: round1(acc.lo + d.caffeineMg.lo),
      mid: round1(acc.mid + d.caffeineMg.mid),
      hi: round1(acc.hi + d.caffeineMg.hi),
    }),
    { lo: 0, mid: 0, hi: 0 },
  );

  const bodyAtHour = (h: number, key: 'lo' | 'mid' | 'hi' = 'mid'): number => {
    let sum = 0;
    for (const d of scheduledDrinks) {
      const dt = h - d.effectiveTimelineHour;
      if (dt > 0) {
        sum += evaluateSingleDoseRemainingMg(
          d.caffeineMg[key],
          dt,
          halfLifeHours,
          pkModel,
        );
      } else if (dt === 0 && pkModel === 'exponential') {
        sum += d.caffeineMg[key];
      }
    }
    return sum;
  };

  const remainingAtBedtimeMg: CaffeineRangeMg = {
    lo: round1(bodyAtHour(bedTimelineHour, 'lo')),
    mid: round1(bodyAtHour(bedTimelineHour, 'mid')),
    hi: round1(bodyAtHour(bedTimelineHour, 'hi')),
  };

  // Sample 15-minute curve from wakeH through max(bedTimelineHour + 2, lastDrink + 12)
  const startH =
    scheduledDrinks.length > 0
      ? Math.min(wakeH, scheduledDrinks[0]!.effectiveTimelineHour)
      : wakeH;
  const maxDrinkH =
    scheduledDrinks.length > 0
      ? scheduledDrinks[scheduledDrinks.length - 1]!.effectiveTimelineHour
      : wakeH;
  const horizonEndH = Math.max(bedTimelineHour + 2, maxDrinkH + 2);

  const curvePoints: CaffeineTimelineResult['curvePoints'] = [];
  let peakBodyMg = 0;
  let peakTimelineHour = wakeH;

  for (let h = startH; h <= horizonEndH + 1e-9; h += 0.25) {
    const mg = round1(bodyAtHour(h, 'mid'));
    curvePoints.push({
      timelineHour: round2(h),
      clockLabel: formatMinutesAsClock12h(Math.round(h * 60)),
      bodyMg: mg,
    });
    if (h <= bedTimelineHour + 1e-9 && mg > peakBodyMg) {
      peakBodyMg = mg;
      peakTimelineHour = round2(h);
    }
  }
  // Also refine peak at 5-minute resolution
  if (scheduledDrinks.length > 0) {
    for (let h = scheduledDrinks[0]!.effectiveTimelineHour; h <= bedTimelineHour + 1e-9; h += 1 / 12) {
      const mg = round1(bodyAtHour(h, 'mid'));
      if (mg > peakBodyMg) {
        peakBodyMg = mg;
        peakTimelineHour = round2(h);
      }
    }
  }

  // Solve sleep-ready hour (first time after last absorption peak where bodyMg <= bedtimeThresholdMg)
  let sleepReadyTimelineHour = wakeH;
  if (scheduledDrinks.length > 0) {
    const searchStart = Math.max(peakTimelineHour, maxDrinkH + 0.75);
    sleepReadyTimelineHour = searchStart;
    for (let h = searchStart; h <= searchStart + 48; h += 1 / 12) {
      if (bodyAtHour(h, 'mid') <= bedtimeThresholdMg) {
        sleepReadyTimelineHour = round2(h);
        break;
      }
    }
  }

  // Solve latest safe cutoff time for a single `referenceCupMg` drink to land <= bedtimeThresholdMg at bedTimelineHour
  let latestSafeCutoffMinutes: number | null = null;
  if (refCupMg <= bedtimeThresholdMg) {
    latestSafeCutoffMinutes = ((Math.round((bedTimelineHour - 0.5) * 60) % 1440) + 1440) % 1440;
  } else {
    // Bisection on elapsed hours dt in [0.75, 48] such that singleDose(refCupMg, dt) == bedtimeThresholdMg
    let loDt = 0.75;
    let hiDt = 48.0;
    for (let i = 0; i < 60; i++) {
      const midDt = (loDt + hiDt) / 2;
      if (
        evaluateSingleDoseRemainingMg(refCupMg, midDt, halfLifeHours, pkModel) >
        bedtimeThresholdMg
      ) {
        loDt = midDt;
      } else {
        hiDt = midDt;
      }
    }
    const cutoffH = bedTimelineHour - (loDt + hiDt) / 2;
    if (cutoffH >= wakeH) {
      latestSafeCutoffMinutes =
        ((Math.round(cutoffH * 60) % 1440) + 1440) % 1440;
    }
  }

  // EFSA 200mg 1-hour bolus stack check
  const singleBolusStacksOver200Mg: CaffeineTimelineResult['singleBolusStacksOver200Mg'] =
    [];
  let curStack: {
    startHour: number;
    endHour: number;
    combinedMg: number;
    drinkIndices: number[];
  } | null = null;
  for (const d of scheduledDrinks) {
    if (curStack && d.effectiveTimelineHour - curStack.endHour <= 1.0 + 1e-9) {
      curStack.endHour = d.effectiveTimelineHour;
      curStack.combinedMg = round1(curStack.combinedMg + d.caffeineMg.mid);
      curStack.drinkIndices.push(d.index);
    } else {
      if (curStack && curStack.combinedMg > 200) {
        singleBolusStacksOver200Mg.push({
          startHour: curStack.startHour,
          combinedMg: curStack.combinedMg,
          drinkIndices: curStack.drinkIndices,
        });
      }
      curStack = {
        startHour: d.effectiveTimelineHour,
        endHour: d.effectiveTimelineHour,
        combinedMg: d.caffeineMg.mid,
        drinkIndices: [d.index],
      };
    }
  }
  if (curStack && curStack.combinedMg > 200) {
    singleBolusStacksOver200Mg.push({
      startHour: curStack.startHour,
      combinedMg: curStack.combinedMg,
      drinkIndices: curStack.drinkIndices,
    });
  }

  const overBedtimeThreshold = remainingAtBedtimeMg.mid > bedtimeThresholdMg;
  const sleepDisruptionRisk: CaffeineTimelineResult['sleepDisruptionRisk'] =
    remainingAtBedtimeMg.mid > 57
      ? 'high'
      : remainingAtBedtimeMg.mid > 35
        ? 'moderate'
        : 'low';

  const fdaDailySafety: CaffeineTimelineResult['fdaDailySafety'] =
    totalDailyIntakeMg.mid > 400
      ? 'exceeds_400mg'
      : totalDailyIntakeMg.hi > 400
        ? 'range_may_exceed_400mg'
        : 'within_400mg';

  const bedClock = formatMinutesAsClock12h(bedMinutes);
  const sleepReadyClock = formatMinutesAsClock12h(
    Math.round(sleepReadyTimelineHour * 60),
  );
  const summary =
    scheduledDrinks.length === 0
      ? `No drinks logged yet. Latest safe ${refCupMg} mg cup for a ${bedClock} bedtime is ${latestSafeCutoffMinutes !== null ? formatMinutesAsClock12h(latestSafeCutoffMinutes) : 'at wake-up'}.`
      : overBedtimeThreshold
        ? `Estimated ${remainingAtBedtimeMg.mid} mg active at ${bedClock} (above ${bedtimeThresholdMg} mg sleep line); drops below ${bedtimeThresholdMg} mg around ${sleepReadyClock}.`
        : `Estimated ${remainingAtBedtimeMg.mid} mg remaining at ${bedClock}, comfortably under your ${bedtimeThresholdMg} mg sleep target.`;

  return {
    wakeMinutes,
    bedMinutes,
    bedTimelineHour: round2(bedTimelineHour),
    halfLifeHours: round2(halfLifeHours),
    bedtimeThresholdMg,
    pkModel,
    scheduledDrinks,
    totalDailyIntakeMg,
    remainingAtBedtimeMg,
    overBedtimeThreshold,
    sleepDisruptionRisk,
    fdaDailySafety,
    singleBolusStacksOver200Mg,
    peakBodyMg,
    peakTimelineHour,
    peakClockLabel: formatMinutesAsClock12h(Math.round(peakTimelineHour * 60)),
    sleepReadyTimelineHour,
    sleepReadyClockLabel: sleepReadyClock,
    latestSafeCutoffMinutes,
    latestSafeCutoffClockLabel:
      latestSafeCutoffMinutes !== null
        ? formatMinutesAsClock12h(latestSafeCutoffMinutes)
        : null,
    curvePoints,
    summary,
    evidenceTier: 'peer_reviewed',
  };
}

// ---------------------------------------------------------------------------
// SUITE 4: 2-Bag Value, Cost-Per-Cup, Burn-Down (`cupsLeft`) & Yearly Savings
// ---------------------------------------------------------------------------

export interface BagEconomicsInput {
  name?: string;
  roaster?: string;
  kind?: 'bag' | 'pods';
  price: number;
  shippingCost?: number;
  currency?: string;
  /** Weight in grams (or provide `size` + `sizeUnit`: 'g' | 'kg' | 'oz' | 'lb' | 'pods'). */
  bagWeightG?: number;
  size?: number;
  sizeUnit?: 'g' | 'kg' | 'oz' | 'lb' | 'pods' | string;
  remainingG?: number;
  doseG?: number;
  cupsPerDay?: number;
  cafeCupPrice?: number;
  roastDate?: string;
  roastLevel?: RoastLevel;
  isFrozen?: boolean;
  now?: string;
}

export interface BagEconomicsResult {
  ok: boolean;
  reason?: string;
  name: string;
  roaster: string;
  kind: 'bag' | 'pods';
  currency: string;
  effectiveTotalPrice: number;
  bagWeightG: number | null;
  remainingG: number | null;
  doseG: number | null;
  cupsInBag: number;
  cupsLeft: number;
  daysInBag: number;
  daysRemaining: number;
  costPerGram: number | null;
  costPer100g: number | null;
  costPer12Oz: number | null;
  costPerCup: number;
  dailyCost: number;
  weeklyCost: number;
  monthlyCost: number;
  /** Exact 12 * monthlyCost (Build-145 invariant). */
  yearlyCost: number;
  monthlyCafeSavings: number | null;
  /** Exact 12 * monthlyCafeSavings. */
  yearlyCafeSavings: number | null;
  freshWindowDays: number;
  staleCupsAtRisk: number;
  effectiveCostPerFreshCup: number;
  isBulkTrap: boolean;
}

function resolveInputGrams(input: BagEconomicsInput): number | null {
  if (
    input.bagWeightG !== undefined &&
    Number.isFinite(input.bagWeightG) &&
    input.bagWeightG > 0
  ) {
    return input.bagWeightG;
  }
  if (
    input.size !== undefined &&
    Number.isFinite(input.size) &&
    input.size > 0
  ) {
    const u = (input.sizeUnit ?? 'g').trim().toLowerCase();
    if (u === 'kg' || u === 'kilogram' || u === 'kilograms') {
      return input.size * 1000;
    }
    if (u === 'oz' || u === 'ounce' || u === 'ounces') {
      return input.size * GRAMS_PER_OZ;
    }
    if (u === 'lb' || u === 'lbs' || u === 'pound' || u === 'pounds') {
      return input.size * GRAMS_PER_LB;
    }
    if (u === 'g' || u === 'gram' || u === 'grams' || u === '') {
      return input.size;
    }
  }
  return null;
}

export function normalizeCurrencySymbol(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '$';
  switch (trimmed.toUpperCase()) {
    case 'USD':
    case 'US$':
    case '$':
      return '$';
    case 'CAD':
    case 'CA$':
    case 'C$':
      return 'CA$';
    case 'AUD':
    case 'A$':
    case 'AU$':
      return 'A$';
    case 'EUR':
    case '€':
      return '€';
    case 'GBP':
    case '£':
      return '£';
    case 'JPY':
    case '¥':
      return '¥';
    default:
      return trimmed;
  }
}

export function bagEconomicsInputFromSavedRecord(
  record: CoffeeBag | PriceBagRecord,
  defaults: { doseG?: number; cupsPerDay?: number; cafeCupPrice?: number } = {},
): BagEconomicsInput {
  if ('coffeeId' in record) {
    return {
      name: record.name,
      roaster: record.roaster,
      kind: 'bag',
      price: record.price ?? 0,
      currency: normalizeCurrencySymbol(record.currency),
      bagWeightG: record.bagWeightG ?? 340,
      remainingG: record.remainingG,
      doseG: defaults.doseG ?? 18,
      cupsPerDay: defaults.cupsPerDay ?? 1.5,
      cafeCupPrice: defaults.cafeCupPrice,
      roastDate: record.roastDate,
      roastLevel: record.roastLevel,
      isFrozen: record.isFrozen,
    };
  }
  return {
    name: record.coffee,
    roaster: record.roaster,
    kind: record.kind === 'pods' || record.sizeUnit === 'pods' ? 'pods' : 'bag',
    price: record.bagPrice ?? 0,
    currency: normalizeCurrencySymbol(record.currency),
    size: record.bagSize,
    sizeUnit: record.sizeUnit || 'g',
    remainingG: record.remainingG,
    doseG: record.doseG ?? defaults.doseG ?? 18,
    cupsPerDay: record.cupsPerDay ?? defaults.cupsPerDay ?? 1.5,
    cafeCupPrice: defaults.cafeCupPrice,
    roastDate: record.roastDate || undefined,
  };
}

function makeInvalidBagEconomicsResult(
  meta: {
    name: string;
    roaster: string;
    kind: 'bag' | 'pods';
    currency: string;
  },
  reason: string,
): BagEconomicsResult {
  return {
    ok: false,
    reason,
    name: meta.name,
    roaster: meta.roaster,
    kind: meta.kind,
    currency: meta.currency,
    effectiveTotalPrice: 0,
    bagWeightG: null,
    remainingG: null,
    doseG: null,
    cupsInBag: 0,
    cupsLeft: 0,
    daysInBag: 0,
    daysRemaining: 0,
    costPerGram: null,
    costPer100g: null,
    costPer12Oz: null,
    costPerCup: 0,
    dailyCost: 0,
    weeklyCost: 0,
    monthlyCost: 0,
    yearlyCost: 0,
    monthlyCafeSavings: null,
    yearlyCafeSavings: null,
    freshWindowDays: 35,
    staleCupsAtRisk: 0,
    effectiveCostPerFreshCup: 0,
    isBulkTrap: false,
  };
}

export function evaluateBagEconomics(
  input: BagEconomicsInput,
): BagEconomicsResult {
  const name = (input.name ?? 'Coffee Bag').trim() || 'Coffee Bag';
  const roaster = (input.roaster ?? '').trim();
  const currency = normalizeCurrencySymbol(input.currency);
  const kind: 'bag' | 'pods' =
    input.kind === 'pods' || input.sizeUnit === 'pods' ? 'pods' : 'bag';
  const meta = { name, roaster, kind, currency };

  const basePrice = Number.isFinite(input.price) ? input.price : 0;
  const shipping = isFinitePositive(input.shippingCost)
    ? clamp(input.shippingCost, 0, 5000)
    : 0;
  const totalPrice = basePrice > 0 ? basePrice + shipping : 0;
  const cupsPerDay = safeClamp(
    isFinitePositive(input.cupsPerDay) ? input.cupsPerDay : undefined,
    0.1,
    50,
    1.5,
  );

  if (!(basePrice > 0 && totalPrice > 0 && totalPrice <= 20000)) {
    return makeInvalidBagEconomicsResult(
      meta,
      'Price must be greater than 0 and at most 20,000.',
    );
  }

  let bagWeightG: number | null = null;
  let remainingG: number | null = null;
  let doseG: number | null = null;
  let cupsInBag: number;
  let cupsLeft: number;
  let costPerGram: number | null = null;

  if (kind === 'pods') {
    const rawPodCount = input.size ?? input.bagWeightG ?? 0;
    const podCount = Number.isFinite(rawPodCount) ? Math.round(rawPodCount) : 0;
    if (!(podCount >= 1 && podCount <= 1000)) {
      return makeInvalidBagEconomicsResult(
        meta,
        'Pod count must be between 1 and 1,000.',
      );
    }
    cupsInBag = podCount;
    cupsLeft =
      input.remainingG !== undefined && Number.isFinite(input.remainingG)
        ? clamp(Math.round(input.remainingG), 0, podCount)
        : podCount;
  } else {
    bagWeightG = resolveInputGrams(input);
    doseG = safeClamp(
      isFinitePositive(input.doseG) ? input.doseG : undefined,
      1,
      200,
      18,
    );
    if (!bagWeightG || bagWeightG < doseG || bagWeightG > 100000) {
      return makeInvalidBagEconomicsResult(
        meta,
        'Bag weight must be valid (<= 100,000g) and at least one dose.',
      );
    }
    remainingG =
      input.remainingG !== undefined && Number.isFinite(input.remainingG)
        ? clamp(input.remainingG, 0, bagWeightG)
        : bagWeightG;
    costPerGram = totalPrice / bagWeightG;
    cupsInBag = bagWeightG / doseG;
    cupsLeft = remainingG / doseG;
  }

  const costPerCup =
    kind === 'pods' ? totalPrice / cupsInBag : costPerGram! * doseG!;
  const dailyCost = costPerCup * cupsPerDay;
  const weeklyCost = dailyCost * 7;
  // Build-145 invariant: monthlyCost is rounded to cents and yearlyCost is EXACT 12 * monthlyCost
  const monthlyCost = round2(dailyCost * DAYS_PER_MONTH);
  const yearlyCost = round2(12 * monthlyCost);

  let monthlyCafeSavings: number | null = null;
  let yearlyCafeSavings: number | null = null;
  if (isFinitePositive(input.cafeCupPrice) && input.cafeCupPrice <= 500) {
    const dailyCafeDelta = (input.cafeCupPrice - costPerCup) * cupsPerDay;
    monthlyCafeSavings = round2(dailyCafeDelta * DAYS_PER_MONTH);
    yearlyCafeSavings = round2(12 * monthlyCafeSavings);
  }

  // Freshness fade window & bulk-trap detection
  const baseFreshDays =
    input.roastLevel === 'dark'
      ? 24
      : input.roastLevel === 'medium_dark'
        ? 30
        : input.roastLevel === 'light'
          ? 45
          : 38;
  const alreadyAgedDays =
    input.roastDate && input.now
      ? Math.max(0, diffDaysIso(input.roastDate, input.now) ?? 0)
      : 0;
  const freshWindowDays = input.isFrozen
    ? 365
    : Math.max(5, baseFreshDays - alreadyAgedDays);

  const daysInBag = cupsInBag / cupsPerDay;
  const daysRemaining = cupsLeft / cupsPerDay;
  const freshCupsCapacity = freshWindowDays * cupsPerDay;
  const staleCupsAtRisk =
    input.isFrozen || kind === 'pods'
      ? 0
      : round1(Math.max(0, cupsLeft - freshCupsCapacity));
  const freshCupsUsable = Math.max(1, cupsInBag - staleCupsAtRisk);
  const effectiveCostPerFreshCup = round2(totalPrice / freshCupsUsable);
  const isBulkTrap = !input.isFrozen && kind === 'bag' && staleCupsAtRisk >= 3;

  return {
    ok: true,
    name,
    roaster,
    kind,
    currency,
    effectiveTotalPrice: round2(totalPrice),
    bagWeightG: bagWeightG !== null ? round1(bagWeightG) : null,
    remainingG: remainingG !== null ? round1(remainingG) : null,
    doseG: doseG !== null ? round1(doseG) : null,
    cupsInBag: round1(cupsInBag),
    cupsLeft: round1(cupsLeft),
    daysInBag: round1(daysInBag),
    daysRemaining: round1(daysRemaining),
    costPerGram: costPerGram !== null ? round3(costPerGram) : null,
    costPer100g: costPerGram !== null ? round2(costPerGram * 100) : null,
    costPer12Oz:
      costPerGram !== null ? round2(costPerGram * (12 * GRAMS_PER_OZ)) : null,
    costPerCup: round2(costPerCup),
    dailyCost: round2(dailyCost),
    weeklyCost: round2(weeklyCost),
    monthlyCost,
    yearlyCost,
    monthlyCafeSavings,
    yearlyCafeSavings,
    freshWindowDays,
    staleCupsAtRisk,
    effectiveCostPerFreshCup,
    isBulkTrap,
  };
}

export interface TwoBagComparisonResult {
  ok: boolean;
  reason?: string;
  bagA: BagEconomicsResult;
  bagB: BagEconomicsResult;
  /** `'a' | 'b' | 'same'` (Build-145 near-tie rule: < $0.005/cup OR < 1% relative gap => `'same'`). */
  cheaper: 'a' | 'b' | 'same';
  perCupSavings: number;
  monthlySavings: number;
  /** Exact `12 * monthlySavings` (Build-145 invariant: year and month ALWAYS reconcile to the cent). */
  yearlySavings: number;
  percentLess: number;
  headline: string;
  bulkTrapWarning: string | null;
}

export function compareTwoBagsValue(
  bagAInput: BagEconomicsInput | CoffeeBag | PriceBagRecord,
  bagBInput: BagEconomicsInput | CoffeeBag | PriceBagRecord,
  sharedDefaults: { doseG?: number; cupsPerDay?: number; now?: string } = {},
): TwoBagComparisonResult {
  const normA: BagEconomicsInput =
    'coffeeId' in bagAInput || 'sizeUnit' in bagAInput && 'rawExtra' in bagAInput
      ? bagEconomicsInputFromSavedRecord(
          bagAInput as CoffeeBag | PriceBagRecord,
          sharedDefaults,
        )
      : {
          ...(bagAInput as BagEconomicsInput),
          doseG: (bagAInput as BagEconomicsInput).doseG ?? sharedDefaults.doseG,
          cupsPerDay:
            (bagAInput as BagEconomicsInput).cupsPerDay ??
            sharedDefaults.cupsPerDay,
          now: (bagAInput as BagEconomicsInput).now ?? sharedDefaults.now,
        };

  const normB: BagEconomicsInput =
    'coffeeId' in bagBInput || 'sizeUnit' in bagBInput && 'rawExtra' in bagBInput
      ? bagEconomicsInputFromSavedRecord(
          bagBInput as CoffeeBag | PriceBagRecord,
          sharedDefaults,
        )
      : {
          ...(bagBInput as BagEconomicsInput),
          doseG: (bagBInput as BagEconomicsInput).doseG ?? sharedDefaults.doseG,
          cupsPerDay:
            (bagBInput as BagEconomicsInput).cupsPerDay ??
            sharedDefaults.cupsPerDay,
          now: (bagBInput as BagEconomicsInput).now ?? sharedDefaults.now,
        };

  const a = evaluateBagEconomics(normA);
  const b = evaluateBagEconomics(normB);

  if (!a.ok || !b.ok) {
    return {
      ok: false,
      reason: a.reason ?? b.reason ?? 'Unable to compare bags.',
      bagA: a,
      bagB: b,
      cheaper: 'same',
      perCupSavings: 0,
      monthlySavings: 0,
      yearlySavings: 0,
      percentLess: 0,
      headline: 'Enter valid prices and weights for both bags to compare value.',
      bulkTrapWarning: null,
    };
  }

  // Raw unrounded per-cup cost check so sub-cent / sub-1% near-ties NEVER say "0% more" or "0% less"!
  const rawCupA =
    a.kind === 'pods'
      ? a.effectiveTotalPrice / a.cupsInBag
      : (a.effectiveTotalPrice / a.bagWeightG!) * a.doseG!;
  const rawCupB =
    b.kind === 'pods'
      ? b.effectiveTotalPrice / b.cupsInBag
      : (b.effectiveTotalPrice / b.bagWeightG!) * b.doseG!;

  const loCup = Math.min(rawCupA, rawCupB);
  const hiCup = Math.max(rawCupA, rawCupB);
  const rawGap = hiCup - loCup;
  const rawPctLess = hiCup > 0 ? (rawGap / hiCup) * 100 : 0;
  const roundedPct = Math.round(rawPctLess);

  const isNearTie =
    rawGap < 0.005 ||
    (loCup > 0 && rawGap / loCup < 0.01) ||
    roundedPct < 1;

  const cheaper: 'a' | 'b' | 'same' = isNearTie
    ? 'same'
    : rawCupA <= rawCupB
      ? 'a'
      : 'b';

  const perCupSavings = round2(Math.abs(a.costPerCup - b.costPerCup));
  const monthlySavings = round2(Math.abs(a.monthlyCost - b.monthlyCost));
  // Build-145 exact law: a year of savings is EXACTLY 12 of the monthly savings shown!
  const yearlySavings = round2(12 * monthlySavings);
  const sym = a.currency;

  let headline: string;
  if (cheaper === 'same') {
    headline = `Both bags cost about the same per cup (${sym}${a.costPerCup.toFixed(2)} vs ${sym}${b.costPerCup.toFixed(2)}).`;
  } else {
    const winner = cheaper === 'a' ? a : b;
    headline = `${winner.name} costs ${roundedPct}% less per cup (saves ${sym}${monthlySavings.toFixed(2)}/month, ${sym}${yearlySavings.toFixed(2)}/year).`;
  }

  let bulkTrapWarning: string | null = null;
  if (a.isBulkTrap || b.isBulkTrap) {
    const trapped = a.isBulkTrap ? a : b;
    bulkTrapWarning = `${trapped.name} has ~${trapped.staleCupsAtRisk} cups that may fade past peak before finishing unless you freeze part of the bag.`;
  }

  return {
    ok: true,
    bagA: a,
    bagB: b,
    cheaper,
    perCupSavings,
    monthlySavings,
    yearlySavings,
    percentLess: cheaper === 'same' ? 0 : roundedPct,
    headline,
    bulkTrapWarning,
  };
}

// ---------------------------------------------------------------------------
// SUITE 5: Custom Water Chemistry Mineral Dosing & Tap/RO Blend Calculator
// ---------------------------------------------------------------------------

// IUPAC 2021 Standard Molar Masses (g/mol) for Coffee Water Remineralization
export const WATER_IUPAC_MOLAR_MASS_G_PER_MOL = {
  caCo3: 100.0869,
  mgSo4Heptahydrate: 246.4746,
  caCl2Dihydrate: 147.0146,
  caCl2Anhydrous: 110.984,
  naHco3: 84.0066,
  kHco3: 100.1151,
} as const;

// IUPAC Stoichiometric Constants (mg/L salt per 1.0 ppm as CaCO3, M_CaCO3 = 100.0869 g/mol)
export const WATER_SALT_MG_PER_L_PER_PPM_CACO3 = {
  /** MgSO4 * 7H2O (246.4746 g/mol, divalent -> 1 mol = 1 mol CaCO3 hardness -> 2.4626 mg/L). */
  epsomHeptahydrate:
    WATER_IUPAC_MOLAR_MASS_G_PER_MOL.mgSo4Heptahydrate /
    WATER_IUPAC_MOLAR_MASS_G_PER_MOL.caCo3,
  /** CaCl2 * 2H2O (147.0146 g/mol, divalent -> 1 mol = 1 mol CaCO3 hardness -> 1.4689 mg/L). */
  calciumChlorideDihydrate:
    WATER_IUPAC_MOLAR_MASS_G_PER_MOL.caCl2Dihydrate /
    WATER_IUPAC_MOLAR_MASS_G_PER_MOL.caCo3,
  /** Anhydrous CaCl2 (110.9840 g/mol, divalent -> 1.1089 mg/L). */
  calciumChlorideAnhydrous:
    WATER_IUPAC_MOLAR_MASS_G_PER_MOL.caCl2Anhydrous /
    WATER_IUPAC_MOLAR_MASS_G_PER_MOL.caCo3,
  /** NaHCO3 (84.0066 g/mol; 2 mol HCO3- = 1 mol CaCO3 alkalinity -> 2 * 84.0066 / 100.0869 = 1.6787 mg/L). */
  sodiumBicarbonate:
    (2 * WATER_IUPAC_MOLAR_MASS_G_PER_MOL.naHco3) /
    WATER_IUPAC_MOLAR_MASS_G_PER_MOL.caCo3,
  /** KHCO3 (100.1151 g/mol; 2 mol HCO3- = 1 mol CaCO3 alkalinity -> 2 * 100.1151 / 100.0869 = 2.0006 mg/L). */
  potassiumBicarbonate:
    (2 * WATER_IUPAC_MOLAR_MASS_G_PER_MOL.kHco3) /
    WATER_IUPAC_MOLAR_MASS_G_PER_MOL.caCo3,
} as const;

export type WaterMineralTargetPresetId =
  | 'sca_target'
  | 'hendon'
  | 'barista_hustle_4'
  | 'rao_perger'
  | 'light_roast_clarity'
  | 'espresso_boiler_safe';

export interface WaterMineralTargetPreset {
  id: WaterMineralTargetPresetId;
  label: string;
  shortLabel: string;
  targetGhPpm: number;
  targetKhPpm: number;
  mgFractionOfGh01: number;
  bufferSalt: 'nahco3' | 'khco3';
  recommendedUse: string;
  evidenceTier: EvidenceTier;
}

export const WATER_MINERAL_TARGET_PRESETS: readonly WaterMineralTargetPreset[] = [
  {
    id: 'sca_target',
    label: 'SCA Target (68 GH / 40 KH)',
    shortLabel: 'SCA Target',
    targetGhPpm: 68,
    targetKhPpm: 40,
    mgFractionOfGh01: 0.65,
    bufferSalt: 'nahco3',
    recommendedUse: 'Balanced all-around filter & cupping benchmark (SCA Water Standard).',
    evidenceTier: 'peer_reviewed',
  },
  {
    id: 'hendon',
    label: 'Hendon Zone (95 GH / 42 KH)',
    shortLabel: 'Hendon',
    targetGhPpm: 95,
    targetKhPpm: 42,
    mgFractionOfGh01: 0.7,
    bufferSalt: 'nahco3',
    recommendedUse: 'Colonna-Dashwood & Hendon high-extraction sweet-spot hardness.',
    evidenceTier: 'peer_reviewed',
  },
  {
    id: 'barista_hustle_4',
    label: 'Barista Hustle #4 (80 GH / 40 KH)',
    shortLabel: 'BH #4',
    targetGhPpm: 80,
    targetKhPpm: 40,
    mgFractionOfGh01: 1.0,
    bufferSalt: 'nahco3',
    recommendedUse: 'Classic 2-bottle Epsom + Baking Soda DIY filter water.',
    evidenceTier: 'craft_convention',
  },
  {
    id: 'rao_perger',
    label: 'Rao-Perger (77 GH / 45 KH)',
    shortLabel: 'Rao-Perger',
    targetGhPpm: 77,
    targetKhPpm: 45,
    mgFractionOfGh01: 0.7,
    bufferSalt: 'khco3',
    recommendedUse: 'Round sweetness & structured fruit clarity with potassium bicarbonate.',
    evidenceTier: 'craft_convention',
  },
  {
    id: 'light_roast_clarity',
    label: 'Light Roast Clarity (55 GH / 25 KH)',
    shortLabel: 'Light Clarity',
    targetGhPpm: 55,
    targetKhPpm: 25,
    mgFractionOfGh01: 0.8,
    bufferSalt: 'nahco3',
    recommendedUse: 'Low-alkalinity Mg-forward profile so delicate florals & citrus acids sparkle.',
    evidenceTier: 'peer_reviewed',
  },
  {
    id: 'espresso_boiler_safe',
    label: 'Espresso Boiler-Safe (60 GH / 45 KH)',
    shortLabel: 'Boiler-Safe',
    targetGhPpm: 60,
    targetKhPpm: 45,
    mgFractionOfGh01: 0.85,
    bufferSalt: 'khco3',
    recommendedUse: 'Low-Ca2+ / low-Cl- stainless boiler protection (<10 mg/L Cl-) with plush body.',
    evidenceTier: 'physics_model',
  },
] as const;

export interface CustomWaterMineralInput {
  /** Optional preset ID; explicit `targetGhPpm` / `targetKhPpm` / `mgFractionOfGh01` / `bufferSalt` override preset defaults. */
  presetId?: WaterMineralTargetPresetId;
  /** Batch volume of RO/distilled brew water to remineralize in liters (default 1.0 L). */
  batchVolumeL?: number;
  /** Target General Hardness (GH) in ppm as CaCO3 (default 68 ppm SCA Ideal). */
  targetGhPpm?: number;
  /** Target Carbonate Hardness / Alkalinity (KH) in ppm as CaCO3 (default 40 ppm SCA Ideal). */
  targetKhPpm?: number;
  /** Fraction of GH supplied by Magnesium (Epsom) vs Calcium (0..1; default 0.70 Hendon Mg-forward; 1.0 = Epsom-only). */
  mgFractionOfGh01?: number;
  calciumForm?: 'cacl2_dihydrate' | 'cacl2_anhydrous';
  bufferSalt?: 'nahco3' | 'khco3';
  /** Volume of 1 dropper drop in mL (default 0.05 mL = 20 drops/mL). */
  dropVolumeMl?: number;
}

export interface CustomWaterMineralResult {
  batchVolumeL: number;
  targetGhPpm: number;
  targetKhPpm: number;
  mgGhPpm: number;
  caGhPpm: number;
  directDrySaltsG: {
    epsomSaltG: number;
    calciumSaltG: number;
    calciumSaltLabel: string;
    bufferSaltG: number;
    bufferSaltLabel: string;
  };
  /** 1,000x Stock Concentrate (1.0 mL stock into 1.0 L RO water = 1.0 ppm as CaCO3). */
  stock1000x: {
    stockBottleSaltsPerLiterG: {
      epsomStockGPerL: number;
      calciumStockGPerL: number;
      bufferStockGPerL: number;
    };
    doseIntoBatchMl: {
      epsomStockMl: number;
      calciumStockMl: number;
      bufferStockMl: number;
    };
  };
  /** 10,000x Pocket Dropper Concentrate (1 drop = 0.05 mL -> 0.5 ppm in 1 L, or 2.0 ppm in 250 mL cup). */
  dropper10000xDrops: {
    epsomDrops: number;
    calciumDrops: number;
    bufferDrops: number;
  };
  elementalIonsMgL: {
    mg2Plus: number;
    ca2Plus: number;
    hco3Minus: number;
    so4TwoMinus: number;
    clMinus: number;
    naPlus: number;
    kPlus: number;
    estimatedTotalSaltsMgL: number;
  };
  zoneVerdict:
    | 'sca_balanced'
    | 'hendon_bright_specialty'
    | 'rpavlis_zero_scale'
    | 'under_buffered_sharp'
    | 'over_buffered_flat'
    | 'scale_prone_hard';
  boilerScaleRisk: 'none' | 'low' | 'moderate' | 'high';
  chlorideCorrosionWarning: string | null;
  summary: string;
  evidenceTier: EvidenceTier;
}

export function calculateCustomWaterMinerals(
  input: CustomWaterMineralInput,
): CustomWaterMineralResult {
  const preset = input.presetId
    ? WATER_MINERAL_TARGET_PRESETS.find((p) => p.id === input.presetId)
    : undefined;
  const batchVolumeL = safeClamp(
    isFinitePositive(input.batchVolumeL) ? input.batchVolumeL : undefined,
    0.1,
    100,
    1.0,
  );
  const targetGhPpm = safeClamp(
    input.targetGhPpm,
    0,
    500,
    preset?.targetGhPpm ?? 68,
  );
  const targetKhPpm = safeClamp(
    input.targetKhPpm,
    0,
    400,
    preset?.targetKhPpm ?? 40,
  );
  const mgFrac = safeClamp(
    input.mgFractionOfGh01,
    0,
    1,
    preset?.mgFractionOfGh01 ?? 0.7,
  );
  const calciumForm: 'cacl2_dihydrate' | 'cacl2_anhydrous' =
    input.calciumForm === 'cacl2_anhydrous'
      ? 'cacl2_anhydrous'
      : 'cacl2_dihydrate';
  const bufferSalt: 'nahco3' | 'khco3' =
    input.bufferSalt === 'khco3' ||
    (input.bufferSalt === undefined && preset?.bufferSalt === 'khco3')
      ? 'khco3'
      : 'nahco3';
  const dropMl = safeClamp(
    isFinitePositive(input.dropVolumeMl) ? input.dropVolumeMl : undefined,
    0.02,
    0.1,
    0.05,
  );

  const mgGhPpm = targetGhPpm * mgFrac;
  const caGhPpm = targetGhPpm * (1 - mgFrac);

  const caFactor =
    calciumForm === 'cacl2_anhydrous'
      ? WATER_SALT_MG_PER_L_PER_PPM_CACO3.calciumChlorideAnhydrous
      : WATER_SALT_MG_PER_L_PER_PPM_CACO3.calciumChlorideDihydrate;
  const bufFactor =
    bufferSalt === 'khco3'
      ? WATER_SALT_MG_PER_L_PER_PPM_CACO3.potassiumBicarbonate
      : WATER_SALT_MG_PER_L_PER_PPM_CACO3.sodiumBicarbonate;

  const epsomMgPerL = mgGhPpm * WATER_SALT_MG_PER_L_PER_PPM_CACO3.epsomHeptahydrate;
  const caMgPerL = caGhPpm * caFactor;
  const bufMgPerL = targetKhPpm * bufFactor;

  const epsomSaltG = round3((epsomMgPerL * batchVolumeL) / 1000);
  const calciumSaltG = round3((caMgPerL * batchVolumeL) / 1000);
  const bufferSaltG = round3((bufMgPerL * batchVolumeL) / 1000);

  // 1,000x stock: 1.0 mL in 1.0 L = 1.0 ppm => doseMl = ppm * batchVolumeL
  const epsomStockMl = round1(mgGhPpm * batchVolumeL);
  const calciumStockMl = round1(caGhPpm * batchVolumeL);
  const bufferStockMl = round1(targetKhPpm * batchVolumeL);

  // 10,000x dropper: 0.1 mL in 1.0 L = 1.0 ppm => requiredMl = (ppm * batchVolumeL) / 10
  const epsomDrops = Math.round((mgGhPpm * batchVolumeL) / (10 * dropMl));
  const calciumDrops = Math.round((caGhPpm * batchVolumeL) / (10 * dropMl));
  const bufferDrops = Math.round((targetKhPpm * batchVolumeL) / (10 * dropMl));

  // Elemental ions (mg/L)
  // 1 ppm CaCO3 = 0.0099913 mmol/L divalent ion; 1 ppm KH as CaCO3 = 0.0199826 mmol/L HCO3-
  const mmolMg = mgGhPpm / 100.0869;
  const mmolCa = caGhPpm / 100.0869;
  const mmolHco3 = (2 * targetKhPpm) / 100.0869;

  const mg2Plus = round2(mmolMg * 24.305);
  const ca2Plus = round2(mmolCa * 40.078);
  const so4TwoMinus = round2(mmolMg * 96.06);
  const clMinus = round2(mmolCa * 2 * 35.453);
  const hco3Minus = round2(mmolHco3 * 61.0168);
  const naPlus = bufferSalt === 'nahco3' ? round2(mmolHco3 * 22.9898) : 0;
  const kPlus = bufferSalt === 'khco3' ? round2(mmolHco3 * 39.0983) : 0;
  const estimatedTotalSaltsMgL = round1(
    mg2Plus + ca2Plus + so4TwoMinus + clMinus + hco3Minus + naPlus + kPlus,
  );

  // Calcite precipitation product proxy (Ca_GH * KH)
  const calciteProduct = caGhPpm * targetKhPpm;
  const boilerScaleRisk: CustomWaterMineralResult['boilerScaleRisk'] =
    caGhPpm < 2
      ? 'none'
      : calciteProduct > 4500 || (caGhPpm > 85 && targetKhPpm > 60)
        ? 'high'
        : calciteProduct > 2200
          ? 'moderate'
          : 'low';

  const chlorideCorrosionWarning =
    clMinus > 35
      ? `Chloride concentration is ${clMinus} mg/L (> 35 mg/L stainless-steel boiler pitting threshold); lower CaCl2 or supply more GH via Epsom salt for espresso boilers.`
      : null;

  let zoneVerdict: CustomWaterMineralResult['zoneVerdict'];
  if (targetGhPpm < 5 && targetKhPpm >= 35 && targetKhPpm <= 65 && bufferSalt === 'khco3') {
    zoneVerdict = 'rpavlis_zero_scale';
  } else if (boilerScaleRisk === 'high') {
    zoneVerdict = 'scale_prone_hard';
  } else if (targetKhPpm > 75) {
    zoneVerdict = 'over_buffered_flat';
  } else if (targetKhPpm < 15) {
    zoneVerdict = 'under_buffered_sharp';
  } else if (targetKhPpm <= 32 && mgFrac >= 0.65 && targetGhPpm >= 40 && targetGhPpm <= 95) {
    zoneVerdict = 'hendon_bright_specialty';
  } else {
    zoneVerdict = 'sca_balanced';
  }

  return {
    batchVolumeL: round2(batchVolumeL),
    targetGhPpm: round1(targetGhPpm),
    targetKhPpm: round1(targetKhPpm),
    mgGhPpm: round1(mgGhPpm),
    caGhPpm: round1(caGhPpm),
    directDrySaltsG: {
      epsomSaltG,
      calciumSaltG,
      calciumSaltLabel:
        calciumForm === 'cacl2_anhydrous'
          ? 'Calcium Chloride (Anhydrous CaCl2)'
          : 'Calcium Chloride Dihydrate (CaCl2*2H2O)',
      bufferSaltG,
      bufferSaltLabel:
        bufferSalt === 'khco3'
          ? 'Potassium Bicarbonate (KHCO3)'
          : 'Baking Soda (NaHCO3)',
    },
    stock1000x: {
      stockBottleSaltsPerLiterG: {
        epsomStockGPerL: round3(
          WATER_SALT_MG_PER_L_PER_PPM_CACO3.epsomHeptahydrate,
        ),
        calciumStockGPerL: round3(caFactor),
        bufferStockGPerL: round3(bufFactor),
      },
      doseIntoBatchMl: {
        epsomStockMl,
        calciumStockMl,
        bufferStockMl,
      },
    },
    dropper10000xDrops: {
      epsomDrops,
      calciumDrops,
      bufferDrops,
    },
    elementalIonsMgL: {
      mg2Plus,
      ca2Plus,
      hco3Minus,
      so4TwoMinus,
      clMinus,
      naPlus,
      kPlus,
      estimatedTotalSaltsMgL,
    },
    zoneVerdict,
    boilerScaleRisk,
    chlorideCorrosionWarning,
    summary: `For ${round2(batchVolumeL)} L at ${round1(targetGhPpm)} ppm GH / ${round1(targetKhPpm)} ppm KH (${mg2Plus} mg/L Mg2+, ${ca2Plus} mg/L Ca2+, ${hco3Minus} mg/L HCO3-), add ${epsomStockMl} mL Mg stock + ${calciumStockMl} mL Ca stock + ${bufferStockMl} mL KH stock (1,000x).`,
    evidenceTier: 'peer_reviewed',
  };
}

export interface TapRoBlendInput {
  tapGhPpm: number;
  tapKhPpm: number;
  targetKhPpm?: number;
  targetGhPpm?: number;
  batchVolumeL?: number;
  prioritize?: 'kh_alkalinity' | 'gh_hardness';
}

export interface TapRoBlendResult {
  ok: boolean;
  tapFraction01: number;
  tapWaterMl: number;
  roWaterMl: number;
  resultingGhPpm: number;
  resultingKhPpm: number;
  summary: string;
}

export function solveTapRoWaterBlend(input: TapRoBlendInput): TapRoBlendResult {
  const batchMl = Math.round(
    safeClamp(
      isFinitePositive(input.batchVolumeL) ? input.batchVolumeL : undefined,
      0.1,
      50,
      1.0,
    ) * 1000,
  );
  const tapGh = safeClamp(input.tapGhPpm, 0, 5000, 0);
  const tapKh = safeClamp(input.tapKhPpm, 0, 5000, 0);
  const targetKh = safeClamp(input.targetKhPpm, 0, 2000, 40);
  const targetGh = safeClamp(input.targetGhPpm, 0, 2000, 68);
  const prio: 'kh_alkalinity' | 'gh_hardness' =
    input.prioritize === 'gh_hardness' ? 'gh_hardness' : 'kh_alkalinity';

  if (tapGh <= 0 && tapKh <= 0) {
    return {
      ok: false,
      tapFraction01: 0,
      tapWaterMl: 0,
      roWaterMl: batchMl,
      resultingGhPpm: 0,
      resultingKhPpm: 0,
      summary: 'Tap water has 0 ppm minerals; remineralize RO water instead of blending.',
    };
  }

  const rawFrac =
    prio === 'kh_alkalinity' && tapKh > 0
      ? targetKh / tapKh
      : tapGh > 0
        ? targetGh / tapGh
        : targetKh / Math.max(1, tapKh);

  const frac = clamp(rawFrac, 0, 1);
  const tapWaterMl = Math.round(batchMl * frac);
  const roWaterMl = batchMl - tapWaterMl;
  const resultingGhPpm = round1(tapGh * frac);
  const resultingKhPpm = round1(tapKh * frac);

  return {
    ok: true,
    tapFraction01: round3(frac),
    tapWaterMl,
    roWaterMl,
    resultingGhPpm,
    resultingKhPpm,
    summary:
      rawFrac > 1
        ? `Tap water is already softer than target (${tapKh} ppm KH); use 100% filtered tap (${batchMl} mL).`
        : `Mix ${tapWaterMl} mL filtered tap + ${roWaterMl} mL RO/distilled water (${Math.round(frac * 100)}% tap) for ${resultingGhPpm} ppm GH and ${resultingKhPpm} ppm KH.`,
  };
}

// ---------------------------------------------------------------------------
// SUITE 6: Cross-Grinder Translator, Optical Micron Ruler & Roast-Rest Planner
// ---------------------------------------------------------------------------

export type OpticalMicronBandId =
  | 'turkish_powder'
  | 'espresso_fine'
  | 'moka_aeropress_fine'
  | 'pourover_medium_fine'
  | 'chemex_drip_medium'
  | 'french_press_coarse'
  | 'cold_brew_extra_coarse';

export interface OpticalMicronBand {
  id: OpticalMicronBandId;
  label: string;
  visualAnalogy: string;
  typicalMethods: string;
  minUm: number;
  maxUm: number;
}

export function classifyOpticalMicronBand(microns: number): OpticalMicronBand {
  const um = safeClamp(microns, 40, 2500, 660);
  if (um < 210) {
    return {
      id: 'turkish_powder',
      label: 'Powder-Fine',
      visualAnalogy: 'Powdered sugar / cocoa powder',
      typicalMethods: 'Turkish Cezve / Ibrik',
      minUm: 80,
      maxUm: 209,
    };
  }
  if (um < 360) {
    return {
      id: 'espresso_fine',
      label: 'Espresso Fine',
      visualAnalogy: 'Fine flour-salt crystals that clump when pinched',
      typicalMethods: '9-Bar Espresso',
      minUm: 210,
      maxUm: 359,
    };
  }
  if (um < 560) {
    return {
      id: 'moka_aeropress_fine',
      label: 'Fine Filter',
      visualAnalogy: 'Fine table salt',
      typicalMethods: 'Moka Pot, Short AeroPress, Vietnamese Phin',
      minUm: 360,
      maxUm: 559,
    };
  }
  if (um < 730) {
    return {
      id: 'pourover_medium_fine',
      label: 'Medium-Fine Pour-Over',
      visualAnalogy: 'Caster / granulated sugar',
      typicalMethods: 'V60, Kalita Wave, xBloom Omni, Switch, Clever',
      minUm: 560,
      maxUm: 729,
    };
  }
  if (um < 870) {
    return {
      id: 'chemex_drip_medium',
      label: 'Medium Drip',
      visualAnalogy: 'Raw cane sugar / beach sand',
      typicalMethods: 'Chemex, Automatic Batch Drip, Siphon',
      minUm: 730,
      maxUm: 869,
    };
  }
  if (um < 1030) {
    return {
      id: 'french_press_coarse',
      label: 'Coarse Immersion',
      visualAnalogy: 'Kosher saltflakes / rough sea salt',
      typicalMethods: 'French Press, Cupping Bowl',
      minUm: 870,
      maxUm: 1029,
    };
  }
  return {
    id: 'cold_brew_extra_coarse',
    label: 'Extra-Coarse',
    visualAnalogy: 'Coarse pretzel / rock salt',
    typicalMethods: 'Toddy / Immersion Cold Brew',
    minUm: 1030,
    maxUm: 1400,
  };
}

export interface GrinderTranslationInput {
  sourceGrinderId?: string;
  targetGrinderId?: string;
  sourceSettingLabel?: string;
  sourceSettingNumber?: number;
  /** Direct target burr-gap/particle microns when translating from a raw micron target. */
  targetMicrons?: number;
  calibrationsByGrinder?: Record<string, UserGrinderCalibration>;
  omniCalibration?: OmniParticleCalibration | null;
  /** ID of the specific grinder on which `omniCalibration` was recorded (e.g. `'timemore-s3'`). */
  calibratedGrinderId?: string | null;
  coffeeForRpm?: Partial<
    Pick<CoffeeBag, 'roastLevel' | 'process' | 'decaf' | 'varietal'>
  >;
}

export interface TranslatedGrinderEntry {
  grinderId: string;
  grinderName: string;
  brand: string;
  setting: number;
  settingLabel: string;
  clamped: boolean;
  /** Physical micron target achieved by this grinder after clamping to its burr floor/ceiling. */
  clampedTargetMicrons: number;
  /** Populated whenever `sourceMicrons` falls finer than the grinder's burr floor or coarser than its ceiling (`BT-120b`). */
  burrLimitWarning: string | null;
  filterOnly: boolean;
  finesFactor: number;
  recommendedXBloomRpm?: XBloomGrinderRpm;
}

export interface GrinderTranslationResult {
  /** Unified optical/effective particle size target (µm) driving band, summary, and all 29 translations. */
  resolvedMicrons: number;
  /** Alias of `resolvedMicrons` (µm). */
  sourceMicrons: number;
  predictedOmniOpticalD50Um?: number;
  band: OpticalMicronBand;
  sourceSummary: string;
  /** Convenience burr-limit warning for `input.targetGrinderId` when specified, else `null`. */
  targetBurrWarning: string | null;
  translations: TranslatedGrinderEntry[];
}

export function translateGrinderSettingAcrossCatalog(
  input: GrinderTranslationInput,
): GrinderTranslationResult {
  let resolvedMicrons = 660;
  let sourceSummary = '660 µm reference pour-over target';
  let predictedOmniOpticalD50Um: number | undefined;

  const activeOmni = input.omniCalibration ?? undefined;
  let resolvedCalGrinderId: string | undefined;
  if (
    typeof input.calibratedGrinderId === 'string' &&
    input.calibratedGrinderId.trim() !== ''
  ) {
    resolvedCalGrinderId = getGrinderProfile(input.calibratedGrinderId).id;
  } else if (
    typeof activeOmni?.grinderId === 'string' &&
    activeOmni.grinderId.trim() !== ''
  ) {
    resolvedCalGrinderId = getGrinderProfile(activeOmni.grinderId).id;
  } else if (
    input.calibratedGrinderId === undefined &&
    activeOmni &&
    input.sourceGrinderId
  ) {
    resolvedCalGrinderId = getGrinderProfile(input.sourceGrinderId).id;
  }

  if (
    input.targetMicrons !== undefined &&
    Number.isFinite(input.targetMicrons) &&
    input.targetMicrons > 0
  ) {
    resolvedMicrons = Math.round(clamp(input.targetMicrons, 90, 1350));
    sourceSummary = `${resolvedMicrons} µm direct micron target`;
  } else if (input.sourceGrinderId) {
    const srcGrinder = getGrinderProfile(input.sourceGrinderId);
    const srcCal = input.calibrationsByGrinder?.[srcGrinder.id];
    const parsedNum =
      input.sourceSettingNumber !== undefined &&
      Number.isFinite(input.sourceSettingNumber)
        ? input.sourceSettingNumber
        : parseGrinderSettingLabel(srcGrinder.id, input.sourceSettingLabel);
    const safeSetting =
      parsedNum ??
      micronsToGrinderSetting(srcGrinder.id, 660, srcCal).setting;

    const isSrcOmniCalibrated =
      Boolean(activeOmni) && resolvedCalGrinderId === srcGrinder.id;
    const omniD50 = isSrcOmniCalibrated
      ? predictOmniOpticalD50Um(srcGrinder.id, safeSetting, activeOmni)
      : undefined;

    if (omniD50 !== undefined) {
      resolvedMicrons = omniD50;
      predictedOmniOpticalD50Um = omniD50;
      sourceSummary = `${srcGrinder.name} at ${formatGrinderSetting(srcGrinder, safeSetting)} (~${resolvedMicrons} µm D50)`;
    } else {
      resolvedMicrons = grinderSettingToMicrons(
        srcGrinder.id,
        safeSetting,
        srcCal,
      );
      sourceSummary = `${srcGrinder.name} at ${formatGrinderSetting(srcGrinder, safeSetting)} (~${resolvedMicrons} µm)`;
    }
  }

  const band = classifyOpticalMicronBand(resolvedMicrons);
  const xbloomRpm = recommendXBloomGrinderRpm(input.coffeeForRpm ?? {}).rpm;

  const translations: TranslatedGrinderEntry[] = GRINDER_PROFILES.map((g) => {
    const cal = input.calibrationsByGrinder?.[g.id];
    const isTargetOmniCalibrated =
      Boolean(activeOmni) && resolvedCalGrinderId === g.id;
    const invOmni = isTargetOmniCalibrated
      ? invertOmniOpticalD50ToGrinderSetting(g.id, resolvedMicrons, activeOmni)
      : undefined;
    const mapped =
      invOmni ?? micronsToGrinderSetting(g.id, resolvedMicrons, cal);

    const fineFloorUm = isTargetOmniCalibrated
      ? (predictOmniOpticalD50Um(g.id, g.minSetting, activeOmni) ?? g.minUm)
      : g.filterOnly
        ? Math.max(g.minUm, g.anchors[0]?.microns ?? g.minUm, 320)
        : g.minUm;
    const coarseCeilUm = isTargetOmniCalibrated
      ? (predictOmniOpticalD50Um(g.id, g.maxSetting, activeOmni) ?? g.maxUm)
      : g.maxUm;
    const clampedTargetMicrons = Math.round(
      clamp(resolvedMicrons, fineFloorUm, coarseCeilUm),
    );

    let burrLimitWarning: string | null = null;
    if (
      resolvedMicrons < fineFloorUm - 12 ||
      (g.filterOnly && resolvedMicrons < 340)
    ) {
      const burrDesc = g.filterOnly
        ? g.burrType === 'flat_electric'
          ? 'uses filter-only flat burrs'
          : g.burrType === 'blade'
            ? 'uses a non-uniform blade mill'
            : 'uses filter-only burrs'
        : 'reaches its physical fine burr stop';
      const displayFloor = Math.round(
        g.filterOnly ? Math.max(fineFloorUm, 320) : fineFloorUm,
      );
      burrLimitWarning = `Burr limit: ${g.name} ${burrDesc} (floor ~${displayFloor} µm) and cannot grind fine enough for ${resolvedMicrons} µm ${band.label}.`;
    } else if (resolvedMicrons > coarseCeilUm + 40) {
      burrLimitWarning = `Burr limit: ${g.name} tops out near ~${Math.round(coarseCeilUm)} µm and cannot grind coarse enough for ${resolvedMicrons} µm ${band.label}.`;
    }

    return {
      grinderId: g.id,
      grinderName: g.name,
      brand: g.brand,
      setting: mapped.setting,
      settingLabel:
        g.id === 'xbloom-omni'
          ? `${mapped.label} (${xbloomRpm} RPM)`
          : mapped.label,
      clamped: mapped.clamped || burrLimitWarning !== null,
      clampedTargetMicrons,
      burrLimitWarning,
      filterOnly: Boolean(g.filterOnly),
      finesFactor: g.finesFactor,
      recommendedXBloomRpm: g.id === 'xbloom-omni' ? xbloomRpm : undefined,
    };
  });

  const resolvedTargetId = input.targetGrinderId
    ? getGrinderProfile(input.targetGrinderId).id
    : undefined;
  const targetBurrWarning = resolvedTargetId
    ? (translations.find((t) => t.grinderId === resolvedTargetId)
        ?.burrLimitWarning ?? null)
    : null;

  return {
    resolvedMicrons,
    sourceMicrons: resolvedMicrons,
    predictedOmniOpticalD50Um,
    band,
    sourceSummary,
    targetBurrWarning,
    translations,
  };
}

export interface RoastRestingPlanInput {
  roastDate: string;
  roastLevel: RoastLevel;
  process?: ProcessMethod;
  decaf?: boolean;
  brewStyle?: 'filter' | 'espresso';
  bagWeightG?: number;
  doseG?: number;
  cupsPerDay?: number;
  now?: string;
}

export interface RoastRestingPlanResult {
  roastDate: string;
  currentAgeDays: number;
  currentState: 'too_gassy' | 'peak_window' | 'mellow_good' | 'fading';
  milestones: {
    readyDay: number;
    readyDate: string;
    peakEndDay: number;
    peakEndDate: string;
    fadeDay: number;
    fadeDate: string;
    freezeByDay: number;
    freezeByDate: string;
  };
  freezerSplitAdvice: {
    shouldFreezePortion: boolean;
    keepOnCounterG: number;
    freezeNowG: number;
    cryoSlowdownFactor: number;
    message: string;
  };
  vitalityCurve: Array<{
    day: number;
    ambientVitality0to100: number;
    cryoFrozenVitality0to100: number;
  }>;
  summary: string;
  evidenceTier: EvidenceTier;
}

export function planRoastRestingWindow(
  input: RoastRestingPlanInput,
): RoastRestingPlanResult {
  const brewStyle: 'filter' | 'espresso' =
    input.brewStyle === 'espresso' ? 'espresso' : 'filter';
  const isEsp = brewStyle === 'espresso';
  const safeRoastDate = sanitizeIsoDate(input.roastDate);

  // Smrke et al. (2018, 2024) degassing kinetics: dense light roasts & espresso need longer rest;
  // porous decaf and dark roasts degas & oxidize 2-3x faster!
  let readyDay: number;
  let peakEndDay: number;
  let fadeDay: number;

  if (input.decaf) {
    readyDay = isEsp ? 3 : 2;
    peakEndDay = isEsp ? 14 : 16;
    fadeDay = isEsp ? 22 : 26;
  } else {
    switch (input.roastLevel) {
      case 'light':
        readyDay = isEsp ? 12 : 7;
        peakEndDay = isEsp ? 35 : 32;
        fadeDay = isEsp ? 50 : 48;
        break;
      case 'medium_light':
        readyDay = isEsp ? 9 : 5;
        peakEndDay = isEsp ? 28 : 26;
        fadeDay = isEsp ? 42 : 40;
        break;
      case 'medium_dark':
        readyDay = isEsp ? 5 : 3;
        peakEndDay = isEsp ? 18 : 18;
        fadeDay = isEsp ? 28 : 30;
        break;
      case 'dark':
        readyDay = isEsp ? 4 : 2;
        peakEndDay = isEsp ? 14 : 14;
        fadeDay = isEsp ? 21 : 24;
        break;
      default:
        readyDay = isEsp ? 7 : 4;
        peakEndDay = isEsp ? 24 : 22;
        fadeDay = isEsp ? 35 : 35;
        break;
    }
  }

  if (
    !input.decaf &&
    (input.process === 'anaerobic' ||
      input.process === 'co_ferment' ||
      input.process === 'thermal_shock' ||
      input.process === 'carbonic')
  ) {
    // Heavily fermented lots benefit from +2-3 extra rest days for volatile fermentation esters to settle
    readyDay += 2;
    peakEndDay += 4;
    fadeDay += 5;
  }

  const freezeByDay = Math.round(readyDay + (peakEndDay - readyDay) * 0.45);
  const nowIso = input.now
    ? sanitizeIsoDate(input.now, addDaysIso(safeRoastDate, readyDay))
    : addDaysIso(safeRoastDate, readyDay);
  const currentAgeDays = clamp(
    Math.max(0, diffDaysIso(safeRoastDate, nowIso) ?? 0),
    0,
    36500,
  );

  const currentState: RoastRestingPlanResult['currentState'] =
    currentAgeDays < readyDay
      ? 'too_gassy'
      : currentAgeDays <= peakEndDay
        ? 'peak_window'
        : currentAgeDays <= fadeDay
          ? 'mellow_good'
          : 'fading';

  const bagG = safeClamp(
    isFinitePositive(input.bagWeightG) ? input.bagWeightG : undefined,
    20,
    5000,
    340,
  );
  const doseG = safeClamp(
    isFinitePositive(input.doseG) ? input.doseG : undefined,
    5,
    100,
    18,
  );
  const cupsPerDay = safeClamp(
    isFinitePositive(input.cupsPerDay) ? input.cupsPerDay : undefined,
    0.2,
    20,
    1.5,
  );
  const dailyConsumptionG = doseG * cupsPerDay;
  const usableAmbientDays = Math.max(5, fadeDay - Math.max(readyDay, currentAgeDays));
  const counterCapacityG = Math.round(usableAmbientDays * dailyConsumptionG);

  // Arrhenius -18°C / 0°F cryo slowdown factor (~12.3x slower CO2 diffusivity & lipid oxidation)
  const cryoSlowdownFactor = 12.3;
  const shouldFreezePortion = bagG > counterCapacityG + doseG * 2;
  const keepOnCounterG = shouldFreezePortion
    ? Math.min(bagG, Math.max(doseG * 4, counterCapacityG))
    : bagG;
  const freezeNowG = Math.max(0, Math.round(bagG - keepOnCounterG));

  const vitalityAtEffectiveAge = (effAge: number): number => {
    if (effAge < readyDay) {
      return round1(55 + 45 * (effAge / Math.max(1, readyDay)));
    }
    if (effAge <= peakEndDay) {
      return 100;
    }
    const overDays = effAge - peakEndDay;
    const decaySpan = Math.max(7, fadeDay - peakEndDay);
    return round1(clamp(100 * Math.exp(-0.42 * (overDays / decaySpan)), 18, 100));
  };

  const vitalityCurve: RoastRestingPlanResult['vitalityCurve'] = [];
  for (let d = 0; d <= 60; d += 3) {
    const ambient = vitalityAtEffectiveAge(d);
    const frozenEffAge =
      d <= freezeByDay
        ? d
        : freezeByDay + (d - freezeByDay) / cryoSlowdownFactor;
    const cryo = vitalityAtEffectiveAge(frozenEffAge);
    vitalityCurve.push({
      day: d,
      ambientVitality0to100: ambient,
      cryoFrozenVitality0to100: cryo,
    });
  }

  const readyDate = addDaysIso(safeRoastDate, readyDay);
  const peakEndDate = addDaysIso(safeRoastDate, peakEndDay);
  const fadeDate = addDaysIso(safeRoastDate, fadeDay);
  const freezeByDate = addDaysIso(safeRoastDate, freezeByDay);

  const summary =
    currentState === 'too_gassy'
      ? `Day ${currentAgeDays} off roast: still resting; opens for ${brewStyle} on ${readyDate} (Day ${readyDay}) and peaks through ${peakEndDate}.`
      : currentState === 'peak_window'
        ? `Day ${currentAgeDays} off roast: right in peak ${brewStyle} flavor window through ${peakEndDate} (Day ${peakEndDay}).`
        : currentState === 'mellow_good'
          ? `Day ${currentAgeDays} off roast: past initial peak but sweet and brewable until ~${fadeDate}.`
          : `Day ${currentAgeDays} off roast: aromatics are fading; grind slightly finer or use higher ratio immersion.`;

  return {
    roastDate: safeRoastDate,
    currentAgeDays,
    currentState,
    milestones: {
      readyDay,
      readyDate,
      peakEndDay,
      peakEndDate,
      fadeDay,
      fadeDate,
      freezeByDay,
      freezeByDate,
    },
    freezerSplitAdvice: {
      shouldFreezePortion,
      keepOnCounterG: Math.round(keepOnCounterG),
      freezeNowG,
      cryoSlowdownFactor,
      message: shouldFreezePortion
        ? currentAgeDays > freezeByDay
          ? `Optimal freeze date (${freezeByDate}) has passed (Day ${currentAgeDays} off roast); freeze remaining ~${freezeNowG}g at 0°F today to slow further flavor fade.`
          : `Keep ~${Math.round(keepOnCounterG)}g on your counter and seal ~${freezeNowG}g in airtight freezer tubes around ${freezeByDate} (0°F slows aging ~12.3x).`
        : currentAgeDays > fadeDay
          ? `Optimal freeze date (${freezeByDate}) has passed (Day ${currentAgeDays} off roast); freeze any remaining beans at 0°F today to slow further flavor fade.`
          : `At ${round1(dailyConsumptionG)}g/day, you will finish all ${Math.round(bagG)}g fresh before ${fadeDate} with no freezing needed.`,
    },
    vitalityCurve,
    summary,
    evidenceTier: 'peer_reviewed',
  };
}

// ---------------------------------------------------------------------------
// SUITE 7: DiFluid Omni Particle Size Distribution (PSD) & Kozeny-Carman Bench
// ---------------------------------------------------------------------------

export type OmniUniformityGrade =
  | 'tight_unimodal'
  | 'balanced_specialty'
  | 'broad_bimodal'
  | 'excess_fines_choke';

export interface OmniParticleDistributionInput {
  d10Um: number;
  d50Um: number;
  d90Um: number;
  /** Optional measured <100 um micro-fines volume percentage (0..100). */
  finesUnder100UmPct?: number;
  /** Optional measured >900 um boulder volume percentage (0..100). */
  bouldersOver900UmPct?: number;
  grinderId?: string;
  settingValue?: number | string;
}

export interface OmniParticleDistributionResult {
  d10Um: number;
  d50Um: number;
  d90Um: number;
  /** Relative distribution span = (D90 - D10) / D50. */
  span: number;
  finesUnder100UmPct: number;
  bouldersOver900UmPct: number;
  finesEstimated: boolean;
  /** Sauter surface-volume mean diameter proxy D32 (um) governing Darcy resistance. */
  estimatedSauterD32Um: number;
  /** Relative Kozeny-Carman bed permeability vs a balanced 565 um D50 / 1.15-span filter reference (1.0 = baseline, <0.8 = slow/clog risk, >1.25 = fast). */
  kozenyCarmanPermeabilityFactor: number;
  /** Estimated drawdown time shift (%) relative to a standard filter PSD at the same nominal D50. */
  predictedDrawdownShiftPct: number;
  uniformityGrade: OmniUniformityGrade;
  band: OpticalMicronBand;
  /** Ready-to-persist `OmniParticleCalibration` record for `prefs.gear.omniCalibration`. */
  calibration: OmniParticleCalibration;
  wasReordered: boolean;
  summary: string;
  evidenceTier: EvidenceTier;
}

/** Abramowitz & Stegun 7.1.26 standard normal CDF approximation (max error < 1.5e-7). */
function standardNormalCdf(z: number): number {
  if (!Number.isFinite(z)) return 0.5;
  if (z <= -8) return 0;
  if (z >= 8) return 1;
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t -
      0.284496736) *
      t +
      0.254829592) *
      t) *
      Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

/**
 * Evaluate optical particle size distribution metrics (DiFluid Omni / laser diffraction),
 * computing relative span `(D90 - D10) / D50`, fines/boulder tails, Kozeny-Carman bed
 * permeability impact, and a ready-to-save `OmniParticleCalibration` anchor.
 */
export function evaluateOmniParticleDistribution(
  input: OmniParticleDistributionInput,
): OmniParticleDistributionResult {
  const raw10 = Number.isFinite(input.d10Um) ? clamp(input.d10Um, 5, 2400) : 195;
  const raw50 = Number.isFinite(input.d50Um) ? clamp(input.d50Um, 10, 2450) : 565;
  const raw90 = Number.isFinite(input.d90Um) ? clamp(input.d90Um, 15, 2500) : 860;

  const wasReordered = !(raw10 <= raw50 && raw50 <= raw90);
  const sorted = [raw10, raw50, raw90].sort((a, b) => a - b);
  const d10Um = round1(sorted[0]!);
  const d50Um = round1(Math.max(d10Um + 1, sorted[1]!));
  const d90Um = round1(Math.max(d50Um + 1, sorted[2]!));

  const span = round2((d90Um - d10Um) / Math.max(1, d50Um));

  // Log-normal dispersion sigma_ln from 10th-90th interdecile ratio (z_90 - z_10 = 2.563103)
  const ratio90to10 = Math.max(1.05, d90Um / Math.max(1, d10Um));
  const sigmaLn = Math.max(0.08, Math.log(ratio90to10) / 2.563103);

  const hasExplicitFines =
    input.finesUnder100UmPct !== undefined &&
    Number.isFinite(input.finesUnder100UmPct);
  // Moroney et al. (2015) bimodal PSD: main boulder/coarse mode + ~25-45 um fractured cell-wall fines mode
  const bimodalShardFloorPct = 5.0 + Math.max(0, (span - 0.65) * 10.5);
  const finesUnder100UmPct = hasExplicitFines
    ? round1(clamp(input.finesUnder100UmPct!, 0, 95))
    : round1(
        clamp(
          standardNormalCdf(Math.log(100 / d50Um) / sigmaLn) * 100 +
            bimodalShardFloorPct,
          0.5,
          85,
        ),
      );

  const hasExplicitBoulders =
    input.bouldersOver900UmPct !== undefined &&
    Number.isFinite(input.bouldersOver900UmPct);
  const bouldersOver900UmPct = hasExplicitBoulders
    ? round1(clamp(input.bouldersOver900UmPct!, 0, 95))
    : round1(
        clamp(
          (1 - standardNormalCdf(Math.log(900 / d50Um) / sigmaLn)) * 100,
          0,
          95,
        ),
      );

  // Harmonic Sauter mean diameter proxy D32 = 1 / (f_fines / 42um + (1 - f_fines) / D50)
  const finesFrac = clamp(finesUnder100UmPct / 100, 0, 0.85);
  const estimatedSauterD32Um = round1(
    1 / (finesFrac / 42 + (1 - finesFrac) / Math.max(30, d50Um)),
  );

  // Reference balanced specialty conical PSD at the same nominal D50 (span = 1.18, sigma_ln = 0.57):
  const refBimodalShardFloorPct = 5.0 + (1.18 - 0.65) * 10.5; // ~10.57% shard floor
  const refFinesAtSameD50 =
    clamp(
      standardNormalCdf(Math.log(100 / d50Um) / 0.57) * 100 +
        refBimodalShardFloorPct,
      1.0,
      75,
    ) / 100;
  const refD32AtSameD50 =
    1 / (refFinesAtSameD50 / 42 + (1 - refFinesAtSameD50) / Math.max(30, d50Um));
  const psdPermeabilityRatio = Math.pow(
    estimatedSauterD32Um / Math.max(20, refD32AtSameD50),
    2,
  );
  const kozenyCarmanPermeabilityFactor = round2(
    clamp(psdPermeabilityRatio * Math.pow(d50Um / 565, 0.65), 0.15, 3.5),
  );
  // Drawdown time varies inversely with PSD permeability at fixed D50
  const predictedDrawdownShiftPct = round1(
    clamp((1 / Math.max(0.25, psdPermeabilityRatio) - 1) * 100, -55, 180),
  );

  let uniformityGrade: OmniUniformityGrade;
  if (finesUnder100UmPct >= 22 || (d10Um < 115 && span > 1.42)) {
    uniformityGrade = 'excess_fines_choke';
  } else if (span <= 1.05 && finesUnder100UmPct < 14) {
    uniformityGrade = 'tight_unimodal';
  } else if (span <= 1.38) {
    uniformityGrade = 'balanced_specialty';
  } else {
    uniformityGrade = 'broad_bimodal';
  }

  let dial: string | undefined;
  let dialNumber: number | undefined;
  const hasUsableSettingValue =
    input.settingValue !== undefined &&
    (typeof input.settingValue !== 'number' ||
      Number.isFinite(input.settingValue));
  if (hasUsableSettingValue && String(input.settingValue).trim() !== '') {
    const rawStr = String(input.settingValue).trim();
    if (!/^(?:nan|[+-]?infinity|undefined|null)$/i.test(rawStr)) {
      if (input.grinderId) {
        const g = getGrinderProfile(input.grinderId);
        const parsed = parseGrinderSettingLabel(g.id, rawStr);
        if (parsed !== null && Number.isFinite(parsed)) {
          dialNumber = parsed;
          dial = rawStr;
        } else {
          dial = rawStr;
        }
      } else {
        dial = rawStr;
        const num = Number(rawStr);
        if (Number.isFinite(num)) dialNumber = num;
      }
    }
  }

  const resolvedOmniGrinderId = input.grinderId
    ? getGrinderProfile(input.grinderId).id
    : undefined;
  const calibration: OmniParticleCalibration = {
    ...(resolvedOmniGrinderId !== undefined
      ? { grinderId: resolvedOmniGrinderId }
      : {}),
    ...(dial !== undefined ? { dial } : {}),
    ...(dialNumber !== undefined ? { dialNumber } : {}),
    d10Um,
    d50Um,
    d90Um,
    span,
  };

  const band = classifyOpticalMicronBand(d50Um);
  const gradeSummary =
    uniformityGrade === 'tight_unimodal'
      ? 'Tight unimodal distribution for high-clarity extraction and fast drawdown'
      : uniformityGrade === 'balanced_specialty'
        ? 'Balanced specialty particle spread combining sweet body with clean filtration'
        : uniformityGrade === 'broad_bimodal'
          ? 'Broad bimodal spread; use gentler laminar pours to avoid fines migration'
          : 'High <100 µm micro-fines load; expect slower drawdown and reduce swirl agitation';

  return {
    d10Um,
    d50Um,
    d90Um,
    span,
    finesUnder100UmPct,
    bouldersOver900UmPct,
    finesEstimated: !hasExplicitFines,
    estimatedSauterD32Um,
    kozenyCarmanPermeabilityFactor,
    predictedDrawdownShiftPct,
    uniformityGrade,
    band,
    calibration,
    wasReordered,
    summary: `D50 ${d50Um} µm (span ${span.toFixed(2)}, ~${finesUnder100UmPct}% fines <100 µm): ${gradeSummary}.`,
    evidenceTier: 'physics_model',
  };
}

// ---------------------------------------------------------------------------
// SUITE 8: Tap-Tempo & Live-Scale Gooseneck Flow-Rate Pacer (`evaluatePourTapPacer`)
// ---------------------------------------------------------------------------

export type PourStreamRegime =
  | 'idle'
  | 'droplet_breakup'
  | 'gentle_laminar'
  | 'laminar_steady'
  | 'active_mixing'
  | 'turbulent_high_agitation';

export type PourPaceStatus = 'awaiting_taps' | 'slow' | 'on_pace' | 'fast';

export interface PourTapPacerInput {
  /** Cumulative scale target at the end of this pour stage (g). */
  targetWaterG: number;
  /** Starting scale weight at the beginning of this pour stage (g, default 0). */
  startWaterG?: number;
  /** Target pour duration for this stage in seconds (s). */
  targetDurationS: number;
  /** Tap or scale-sample timestamps in milliseconds. */
  tapTimestampsMs: readonly number[];
  /** Mass increment per manual tap when tapping every N grams on a non-BLE scale (default 10g). */
  gramsPerTap?: number;
  /** Optional current live scale weight reading (g). */
  currentScaleWeightG?: number;
  /** Optional paired scale weight readings matching `tapTimestampsMs` for trailing regression. */
  tapWeightReadingsG?: readonly number[];
}

export interface PourTapPacerResult {
  stageWaterToPourG: number;
  pouredSoFarG: number;
  remainingWaterG: number;
  elapsedS: number;
  tapCount: number;
  meanTapIntervalS: number | null;
  targetFlowRateGps: number;
  liveFlowRateGps: number;
  flowDeltaGps: number;
  paceStatus: PourPaceStatus;
  streamRegime: PourStreamRegime;
  projectedDurationS: number;
  projectedDeltaS: number;
  coachingCue: string;
  evidenceTier: EvidenceTier;
}

function classifyPourStreamRegime(flowGps: number): PourStreamRegime {
  if (!(flowGps > 0)) return 'idle';
  if (flowGps < 2.2) return 'droplet_breakup';
  if (flowGps < 3.0) return 'gentle_laminar';
  if (flowGps <= 5.5) return 'laminar_steady';
  if (flowGps <= 7.5) return 'active_mixing';
  return 'turbulent_high_agitation';
}

/**
 * Compute real-time gooseneck pour flow rate (g/s), Gagné Rayleigh-Plateau stream regime,
 * pace delta (`slow` / `on_pace` / `fast`), and projected finish time from manual weight-milestone
 * taps or live BLE scale timestamps.
 */
export function evaluatePourTapPacer(
  input: PourTapPacerInput,
): PourTapPacerResult {
  const startG = safeClamp(input.startWaterG, 0, 10000, 0);
  const rawTargetG =
    Number.isFinite(input.targetWaterG) && input.targetWaterG > startG
      ? clamp(input.targetWaterG, startG + 1, startG + 20000)
      : startG + 100;
  const stageWaterToPourG = round1(Math.max(1, rawTargetG - startG));
  const targetDurationS = safeClamp(
    isFinitePositive(input.targetDurationS) ? input.targetDurationS : undefined,
    1,
    600,
    25,
  );
  const gramsPerTap = safeClamp(
    isFinitePositive(input.gramsPerTap) ? input.gramsPerTap : undefined,
    1,
    100,
    10,
  );

  const targetFlowRateGps = round2(stageWaterToPourG / targetDurationS);

  const validPairs: Array<{ tMs: number; wG?: number }> = [];
  const rawTaps = Array.isArray(input.tapTimestampsMs)
    ? input.tapTimestampsMs
    : [];
  const weights = Array.isArray(input.tapWeightReadingsG)
    ? input.tapWeightReadingsG
    : undefined;
  for (let i = 0; i < rawTaps.length; i++) {
    const tMs = rawTaps[i]!;
    if (!Number.isFinite(tMs)) continue;
    const clampedMs = clamp(
      tMs,
      -Number.MAX_SAFE_INTEGER,
      Number.MAX_SAFE_INTEGER,
    );
    const wVal = weights && i < weights.length ? weights[i] : undefined;
    validPairs.push({
      tMs: clampedMs,
      wG:
        wVal !== undefined && Number.isFinite(wVal)
          ? clamp(wVal, 0, 50000)
          : undefined,
    });
  }
  validPairs.sort((a, b) => a.tMs - b.tMs);

  const tapCount = validPairs.length;
  const elapsedS =
    tapCount >= 2
      ? round2(
          Math.max(
            0,
            (validPairs[tapCount - 1]!.tMs - validPairs[0]!.tMs) / 1000,
          ),
        )
      : 0;
  const meanTapIntervalS =
    tapCount >= 2 && elapsedS > 0
      ? round2(elapsedS / (tapCount - 1))
      : null;

  let pouredSoFarG = 0;
  if (
    input.currentScaleWeightG !== undefined &&
    Number.isFinite(input.currentScaleWeightG)
  ) {
    pouredSoFarG = clamp(input.currentScaleWeightG - startG, 0, stageWaterToPourG);
  } else if (
    tapCount > 0 &&
    validPairs[tapCount - 1]!.wG !== undefined
  ) {
    pouredSoFarG = clamp(
      validPairs[tapCount - 1]!.wG! - startG,
      0,
      stageWaterToPourG,
    );
  } else if (tapCount >= 2) {
    pouredSoFarG = clamp((tapCount - 1) * gramsPerTap, 0, stageWaterToPourG);
  }
  pouredSoFarG = round1(pouredSoFarG);

  let liveFlowRateGps = 0;
  if (tapCount >= 2 && elapsedS > 0.05) {
    // Use trailing window of up to 4 most recent taps for responsive instantaneous flow rate
    const winStartIdx = Math.max(0, tapCount - 4);
    const firstWin = validPairs[winStartIdx]!;
    const lastWin = validPairs[tapCount - 1]!;
    const winDtS = (lastWin.tMs - firstWin.tMs) / 1000;

    if (
      winDtS > 0.05 &&
      firstWin.wG !== undefined &&
      lastWin.wG !== undefined
    ) {
      liveFlowRateGps = Math.max(0, (lastWin.wG - firstWin.wG) / winDtS);
    } else if (
      input.currentScaleWeightG !== undefined &&
      Number.isFinite(input.currentScaleWeightG) &&
      elapsedS > 0.1
    ) {
      liveFlowRateGps = Math.max(0, (input.currentScaleWeightG - startG) / elapsedS);
    } else if (winDtS > 0.05) {
      const winIntervals = tapCount - 1 - winStartIdx;
      liveFlowRateGps = (winIntervals * gramsPerTap) / winDtS;
    }
  }
  liveFlowRateGps = round2(clamp(liveFlowRateGps, 0, 40));

  const flowDeltaGps =
    tapCount >= 2 && liveFlowRateGps > 0
      ? round2(liveFlowRateGps - targetFlowRateGps)
      : 0;

  const toleranceGps = Math.max(0.4, targetFlowRateGps * 0.15);
  let paceStatus: PourPaceStatus = 'awaiting_taps';
  if (tapCount >= 2 && liveFlowRateGps > 0) {
    if (flowDeltaGps < -toleranceGps) paceStatus = 'slow';
    else if (flowDeltaGps > toleranceGps) paceStatus = 'fast';
    else paceStatus = 'on_pace';
  }

  const streamRegime = classifyPourStreamRegime(liveFlowRateGps);
  const remainingWaterG = round1(Math.max(0, stageWaterToPourG - pouredSoFarG));
  const effectiveRate =
    liveFlowRateGps > 0.1 ? liveFlowRateGps : targetFlowRateGps;
  const projectedDurationS = round1(
    elapsedS + remainingWaterG / Math.max(0.1, effectiveRate),
  );
  const projectedDeltaS = round1(projectedDurationS - targetDurationS);

  let coachingCue: string;
  if (paceStatus === 'awaiting_taps') {
    coachingCue = `Tap every ${gramsPerTap}g poured to pace toward ${targetFlowRateGps.toFixed(1)} g/s (${stageWaterToPourG}g in ${Math.round(targetDurationS)}s).`;
  } else if (streamRegime === 'droplet_breakup') {
    coachingCue = `Flow (${liveFlowRateGps.toFixed(1)} g/s) is below 2.2 g/s droplet breakup; tilt spout slightly to keep a continuous laminar thread.`;
  } else if (streamRegime === 'turbulent_high_agitation') {
    coachingCue = `Flow (${liveFlowRateGps.toFixed(1)} g/s) exceeds 7.5 g/s turbulent threshold; ease kettle tilt to avoid churning fines into the filter wall.`;
  } else if (paceStatus === 'slow') {
    coachingCue = `Pouring ${Math.abs(flowDeltaGps).toFixed(1)} g/s slower than ${targetFlowRateGps.toFixed(1)} g/s target (projected +${Math.abs(Math.round(projectedDeltaS))}s).`;
  } else if (paceStatus === 'fast') {
    coachingCue = `Pouring ${flowDeltaGps.toFixed(1)} g/s faster than ${targetFlowRateGps.toFixed(1)} g/s target (projected -${Math.abs(Math.round(projectedDeltaS))}s).`;
  } else {
    coachingCue = `Locked on pace at ${liveFlowRateGps.toFixed(1)} g/s (${streamRegime.replace(/_/g, ' ')}, ~${Math.round(remainingWaterG)}g remaining).`;
  }

  return {
    stageWaterToPourG,
    pouredSoFarG,
    remainingWaterG,
    elapsedS,
    tapCount,
    meanTapIntervalS,
    targetFlowRateGps,
    liveFlowRateGps,
    flowDeltaGps,
    paceStatus,
    streamRegime,
    projectedDurationS,
    projectedDeltaS,
    coachingCue,
    evidenceTier: 'physics_model',
  };
}
