/**
 * BeanTelligence — Screen 4: Live 3D Brew Studio & Kitchen Timer (`brew`)
 *  - Persistent `[data-stage-mount="brew"]` NEVER detached or wiped on timer ticks.
 *  - Zero overlapping mascot bubble over the 3D craft vessel!
 *  - `Bar | Pour | Scale` 3D camera presets (`actions.onSetCameraPreset`).
 *  - Strict 390x844 mobile above-the-fold layout (`scrollY === 0`):
 *    3D Stage + Clock + Live Scale Grams + 1-line pour cue + Reset / Start Pour / Next.
 *  - Expandable `Physics` drawer with crisp 2D SVG SCA Control Chart (`renderScaControlChartSvg`).
 */

import type { BrewMethodId, BrewRecipe, CoffeeBag, PourStep, SoundMode } from '../../core/contracts.ts';
import { createCoffeeLearningDrawer } from '../components/CoffeeLearningDrawer.ts';
import { createCoffeePickerDropdown } from '../components/CoffeePickerDropdown.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type {
  CameraPreset,
  CoolingVesselType,
  KettleFillInfo,
  MidBrewStallRescuePlan,
  PostPourSipObservation,
  ScreenController,
  UiActions,
  UiViewModel,
} from '../types.ts';
import {
  computeCupCoolingSnapshot,
  renderCoolingSweetSpotArcSvg,
} from '../utils/sprint15Instruments.ts';
import {
  escapeHtml,
  evidenceBadgeMeta,
  formatRatio,
  formatTemp,
  formatTimer,
} from '../utils/formatters.ts';
import {
  formatBrewDuration,
  formatGrindTextureAnalogy,
  renderScaControlChartSvg,
} from '../utils/uiCraftHelpers.ts';

export interface BrewStudioController extends ScreenController {
  getBrewStageMount(): HTMLElement;
  getExtractionChartMount(): HTMLElement;
}

const SPIRAL_POUR_METHODS = new Set<BrewMethodId>([
  'v60',
  'chemex',
  'switch',
  'origami',
  'orea_v4',
  'april',
  'fellow_stagg_x',
  'cafec_deep_27',
  'timemore_b75',
  'nextlevel_pulsar',
]);
const CLOSEUP_CAMERA_METHODS = new Set<string>([
  'fellow_aiden',
  'flair_58',
  'xbloom',
  'philips5500',
  'espresso',
  'drip',
  'moka',
  'turkish',
  'cold',
  'siphon',
]);
const NON_SCALE_METHODS = new Set<string>([
  'moka',
  'turkish',
  'espresso',
  'cold',
  'siphon',
  'drip',
  'fellow_aiden',
  'philips5500',
]);
const IMMERSION_SWITCH_METHODS = new Set<string>([
  'switch',
  'clever',
  'nextlevel_pulsar',
]);
const PAPER_PERCOLATION_METHODS = new Set<string>([
  'v60',
  'chemex',
  'kalita',
  'switch',
  'clever',
  'origami',
  'orea_v4',
  'april',
  'fellow_stagg_x',
  'cafec_deep_27',
  'timemore_b75',
  'nextlevel_pulsar',
  'ceado_hoop',
]);
const PRESSURE_ESPRESSO_METHODS = new Set<string>([
  'philips5500',
  'espresso',
  'flair_58',
]);
const MACHINE_SEQUENCE_METHODS = new Set<string>([
  'philips5500',
  'xbloom',
  'fellow_aiden',
  'espresso',
]);
const START_EXTRACTION_METHODS = new Set<string>([
  'philips5500',
  'espresso',
  'flair_58',
  'moka',
]);
const START_STEEP_METHODS = new Set<string>([
  'press',
  'cold',
  'siphon',
  'aeropress',
  'clever',
]);
const START_BREW_METHODS = new Set<string>([
  'drip',
  'fellow_aiden',
  'xbloom',
  'turkish',
  'phin',
]);

function getMethodStartLabel(methodId: BrewMethodId): string {
  const id = String(methodId);
  if (START_EXTRACTION_METHODS.has(id)) return 'Start Extraction';
  if (START_STEEP_METHODS.has(id)) return 'Start Steep';
  if (START_BREW_METHODS.has(id)) return 'Start Brew';
  return 'Start Pour';
}

function compactWholeWords(raw: string, maxWords = 2): string {
  const words = raw
    .replace(/\s*\(.*?\)\s*/g, ' ')
    .replace(/[^\p{L}\p{N}\s/-]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w && !/^(&|and|the|to|of|in|on|with)$/i.test(w));
  return words.slice(0, maxWords).join(' ') || 'Brew Step';
}

const COACH_GLYPHS = {
  spiral:
    '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 10a1.6 1.6 0 1 1 1.6-1.6c0 1.8-1.5 3.1-3.3 3.1-2.5 0-4.3-2-4.3-4.5 0-3.2 2.7-5.5 6-5.5 3.9 0 6.8 3 6.8 6.9 0 2.7-1.4 5.1-3.6 6.4"/><path d="M14.5 16.5l-2-.3.5-2"/></svg>',
  center:
    '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="3.4"/><circle cx="10" cy="10" r="1.1" fill="currentColor" stroke="none"/></svg>',
  espresso:
    '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h12M6 5v3a4 4 0 0 0 8 0V5"/><path d="M10 12v5M7.5 15.5L10 18l2.5-2.5"/></svg>',
  swirl:
    '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15.5 7.5A6.5 6.5 0 0 0 4.2 6.8"/><path d="M4.5 3.8v3.2h3.2"/><path d="M4.5 12.5a6.5 6.5 0 0 0 11.3.7"/><path d="M15.5 16.2V13h-3.2"/></svg>',
  hold:
    '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="4" width="3.5" height="12" rx="1.2" fill="currentColor" stroke="none"/><rect x="11.5" y="4" width="3.5" height="12" rx="1.2" fill="currentColor" stroke="none"/></svg>',
  ready:
    '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3.2s4.5 4.8 4.5 7.8a4.5 4.5 0 1 1-9 0c0-3 4.5-7.8 4.5-7.8z"/></svg>',
  done:
    '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M6.8 10.2l2.2 2.2 4.4-4.6"/></svg>',
} as const;

interface StageCoachSnapshot {
  readonly tone: 'idle' | 'pour' | 'hold' | 'done';
  readonly glyph: keyof typeof COACH_GLYPHS;
  readonly badgeTitle: string;
  readonly subCue: string;
  readonly stepTargetG: number;
  readonly waterLeftG: number;
  readonly flowRateGps: number;
  readonly stepRemainingS: number;
  readonly stepProgressPct: number;
  readonly showTelemetry: boolean;
}

const GOOSENECK_POUR_METHODS = new Set<string>([
  'v60',
  'chemex',
  'kalita',
  'switch',
  'clever',
  'origami',
  'orea_v4',
  'april',
  'fellow_stagg_x',
  'cafec_deep_27',
  'timemore_b75',
  'nextlevel_pulsar',
  'ceado_hoop',
]);

function hasExplicitStirCue(text: string): boolean {
  if (/\b(?:no|skip|avoid|don'?t|do\s+not|without)\s+stirs?\b/i.test(text)) return false;
  return /\b(stir|stirs|excavat|north-?south|figure-?8|spoon|paddle|break\s+crust)\b/i.test(text);
}

type PourStepWithTrajectory = PourStep & {
  pourTrajectory?: string;
  pourRadiusMax01?: number;
  pourHeightCm?: number;
  pourTrajectoryLabel?: string;
  pourTrajectoryWhy?: string;
};

interface ResolvedTrajectoryCue {
  readonly pillTag: string;
  readonly plaqueTitle: string;
  readonly plaqueSub: string;
}

function resolveGooseneckTrajectoryCue(
  step: PourStep,
  allSteps: readonly PourStep[],
  methodId: BrewMethodId,
): ResolvedTrajectoryCue {
  const ext = step as PourStepWithTrajectory;
  const id = String(methodId);
  const targetG = Math.round(step.cumulativeWaterG);
  const text = `${step.label} ${step.instruction} ${step.agitationCue ?? ''}`;
  const pourSteps = allSteps.filter((s) => s.pourWaterG > 0);
  const pourRank = Math.max(
    0,
    pourSteps.findIndex((s) => s.index === step.index && s.startTimeS === step.startTimeS),
  );
  const totalPours = Math.max(1, pourSteps.length);
  const isBloom = step.kind === 'bloom' || /\bbloom\b/i.test(step.label);

  const fmtCm = (cm: number): string =>
    Number.isInteger(cm) ? `${cm} CM` : `${cm.toFixed(1)} CM`;
  const pctFromRadius = (r: number | undefined, fallbackPct: number): number =>
    typeof r === 'number' && Number.isFinite(r) && r > 0
      ? Math.round(Math.max(15, Math.min(95, r * 100)))
      : fallbackPct;

  if (id === 'ceado_hoop') {
    return {
      pillTag: 'Outer Moat',
      plaqueTitle: 'OUTER MOAT POUR · NEVER ON GROUNDS',
      plaqueSub:
        ext.pourTrajectoryWhy ||
        `To ${targetG}g · Pour steadily in outer moat ring only`,
    };
  }

  if (id === 'april') {
    const hCm = fmtCm(ext.pourHeightCm ?? 5);
    return {
      pillTag: ext.pourTrajectoryLabel || '50/50 Circle → Center',
      plaqueTitle: `50/50 OUTER CIRCLE → CENTER · ${hCm}`,
      plaqueSub:
        ext.pourTrajectoryWhy ||
        `To ${targetG}g · Half outer circle, half center pour`,
    };
  }

  if (id === 'cafec_deep_27') {
    const isMicroSpiral =
      ext.pourTrajectory === 'center_column'
        ? false
        : isBloom ||
          pourRank === 0 ||
          ext.pourTrajectory === 'modified_spiral' ||
          ext.pourTrajectory === 'full_spiral';
    const hCm = fmtCm(ext.pourHeightCm ?? (isMicroSpiral ? 3.5 : 4.5));
    const pct = pctFromRadius(ext.pourRadiusMax01, 48);
    return isMicroSpiral
      ? {
          pillTag: ext.pourTrajectoryLabel || `Micro-Spiral ${pct}%`,
          plaqueTitle: `MICRO-SPIRAL (${pct}% BED) · ${hCm}`,
          plaqueSub:
            ext.pourTrajectoryWhy ||
            `To ${targetG}g · Tight micro-spiral wets deep 27° bed evenly`,
        }
      : {
          pillTag: ext.pourTrajectoryLabel || 'Center Column',
          plaqueTitle: `CENTER COLUMN POUR · ${hCm}`,
          plaqueSub:
            ext.pourTrajectoryWhy ||
            `To ${targetG}g · Calm center column protects bed stability`,
        };
  }

  const traj = (ext.pourTrajectory ?? '').toLowerCase();
  const isExplicitCenter =
    traj.includes('center') ||
    (!SPIRAL_POUR_METHODS.has(methodId) && !isBloom && pourRank >= 1) ||
    /\b(osmotic|center\s+pour|center\s+column)\b/i.test(text);
  const isFinishCenter =
    !isBloom &&
    (isExplicitCenter || (totalPours >= 3 && pourRank === totalPours - 1 && !traj.includes('full')));
  const isModifiedMid =
    !isBloom &&
    !isFinishCenter &&
    (traj.includes('modified') ||
      traj.includes('mid') ||
      (typeof ext.pourRadiusMax01 === 'number' && ext.pourRadiusMax01 > 0.3 && ext.pourRadiusMax01 <= 0.68) ||
      (totalPours >= 4 && pourRank === totalPours - 2) ||
      (totalPours === 3 && pourRank === 1 && id !== 'v60'));

  if (isBloom) {
    const hCm = fmtCm(ext.pourHeightCm ?? 4);
    const pct = pctFromRadius(ext.pourRadiusMax01, 88);
    return {
      pillTag: ext.pourTrajectoryLabel || `Bloom · Full Spiral ${pct}%`,
      plaqueTitle: `FULL OUTWARD SPIRAL (${pct}% BED) · ${hCm}`,
      plaqueSub:
        ext.pourTrajectoryWhy ||
        `To ${targetG}g · Saturate all grounds evenly to ${pct}% radius`,
    };
  }

  if (isFinishCenter) {
    const hCm = fmtCm(ext.pourHeightCm ?? 4.5);
    return {
      pillTag: ext.pourTrajectoryLabel || 'Finish · Center Pour',
      plaqueTitle: `CENTER COLUMN FINISH · ${hCm}`,
      plaqueSub:
        ext.pourTrajectoryWhy ||
        `To ${targetG}g · Center finish pulls wall grounds inward & prevents bypass`,
    };
  }

  if (isModifiedMid) {
    const hCm = fmtCm(ext.pourHeightCm ?? 6);
    const pct = pctFromRadius(ext.pourRadiusMax01, 58);
    return {
      pillTag: ext.pourTrajectoryLabel || `Mid · Modified Spiral ${pct}%`,
      plaqueTitle: `MODIFIED SPIRAL (${pct}% MID-BED) · ${hCm}`,
      plaqueSub:
        ext.pourTrajectoryWhy ||
        `To ${targetG}g · Inner ${pct}% spiral agitates core without wall fines`,
    };
  }

  const hCm = fmtCm(ext.pourHeightCm ?? 6);
  const pct = pctFromRadius(ext.pourRadiusMax01, 88);
  return {
    pillTag: ext.pourTrajectoryLabel || `Pour · Full Spiral ${pct}%`,
    plaqueTitle: `FULL OUTWARD SPIRAL (${pct}% BED) · ${hCm}`,
    plaqueSub:
      ext.pourTrajectoryWhy ||
      `To ${targetG}g · Outward ${pct}% spiral suspends grounds off filter walls`,
  };
}

function formatStepScrubberLabel(
  step: PourStep,
  idx: number,
  allSteps: readonly PourStep[],
  methodId: BrewMethodId,
): string {
  const num = idx + 1;
  const id = String(methodId);
  const text = `${step.label} ${step.instruction} ${step.agitationCue ?? ''}`;
  const isSwitch = IMMERSION_SWITCH_METHODS.has(id);
  const isGooseneck = GOOSENECK_POUR_METHODS.has(id);

  if (id === 'philips5500') {
    if (/\b(rinse|warm|prep)\b/i.test(text)) return `${num}. Warm Rinse`;
    if (/\b(grind|ceramic|sas)\b/i.test(text)) return `${num}. Ceramic Grind`;
    if (/\b(milk|lattego|froth)\b/i.test(text)) return `${num}. LatteGo Milk`;
    if (/\b(bypass|water)\b/i.test(text)) return `${num}. Hot Bypass`;
    return `${num}. Extract Shot`;
  }
  if (id === 'ceado_hoop') {
    if (step.pourWaterG === 0 && /\b(rinse|prep|wet|filter|lock)\b/i.test(text)) {
      return `${num}. Prep Filter`;
    }
    if (step.kind === 'drawdown' || step.kind === 'finish' || step.pourWaterG === 0) {
      return `${num}. Radial Drain`;
    }
    return `${num}. Outer Moat`;
  }
  if (id === 'flair_58' || id === 'espresso') {
    if (step.pourWaterG === 0 && /\b(prep|tamp|lock|fill|preheat)\b/i.test(text)) {
      return `${num}. Prep & Tamp`;
    }
    if (step.kind === 'bloom' || /\bpre-?infus/i.test(text)) return `${num}. Pre-Infuse`;
    return `${num}. 9-Bar Pull`;
  }
  if (id === 'fellow_aiden') {
    if (step.pourWaterG === 0 && /\b(load|basket|lid|prep|filter)\b/i.test(text)) {
      return `${num}. Load Basket`;
    }
    if (step.kind === 'bloom' || /\bbloom\b/i.test(text)) return `${num}. Aiden Bloom`;
    if (step.kind === 'drawdown' || step.kind === 'finish' || step.pourWaterG === 0) {
      return `${num}. Carafe Drain`;
    }
    return `${num}. PID Pulse`;
  }
  if (step.pourWaterG === 0 && /\b(rinse|wet\s+filter|prep|preheat)\b/i.test(text) && !/\b(stir|swirl|drain|drawdown|release)\b/i.test(text)) {
    return `${num}. Prep Filter`;
  }
  if (hasExplicitStirCue(text) && (step.pourWaterG === 0 || step.kind === 'agitate' || step.kind === 'steep')) {
    return `${num}. Stir Gently`;
  }
  if (isSwitch) {
    const isReleaseStep =
      step.kind === 'drawdown' ||
      step.kind === 'finish' ||
      (step.pourWaterG === 0 &&
        (/\b(release|open\s+valve|flip\s+(?:switch\s+)?down|click\s+(?:switch|lever)|drain|drawdown)\b/i.test(text) ||
          step.valveState === 'open'));
    if (isReleaseStep) {
      return id === 'clever' ? `${num}. Release & Drain` : `${num}. Click & Drain`;
    }
    if (step.valveState === 'closed' && step.pourWaterG === 0 && /\b(close|shut|prep)\b/i.test(text)) {
      return `${num}. Close Switch`;
    }
    if (step.valveState === 'closed' && (step.kind === 'steep' || step.pourWaterG === 0)) {
      return `${num}. Steep Closed`;
    }
    if (step.valveState === 'closed' && step.pourWaterG > 0) {
      return idx === 0 || /\bclose\b/i.test(text) ? `${num}. Close & Fill` : `${num}. Closed Pour`;
    }
  }
  if (step.kind === 'press' || /\b(plunge|press)\b/i.test(step.label)) {
    return `${num}. Press`;
  }
  if (step.kind === 'drawdown' || step.kind === 'finish') {
    return /\b(swirl|spin)\b/i.test(text) ? `${num}. Swirl & Drain` : `${num}. Let Drain`;
  }
  if (step.kind === 'steep') {
    return `${num}. Steep · Rest`;
  }
  if (step.kind === 'agitate') {
    return hasExplicitStirCue(text) ? `${num}. Stir Gently` : `${num}. Swirl 2×`;
  }
  if (step.pourWaterG > 0 && isGooseneck) {
    const cue = resolveGooseneckTrajectoryCue(step, allSteps, methodId);
    return `${num}. ${cue.pillTag}`;
  }
  if (step.kind === 'bloom' || /\bbloom\b/i.test(step.label)) {
    return `${num}. Bloom`;
  }
  if (/\bfill\s+chamber\b/i.test(text)) return `${num}. Fill Chamber`;
  if (/\b(fill\s+carafe|fill\s+press|pour\s+all)\b/i.test(text)) return `${num}. Fill Carafe`;
  if (/\b(foam|crest|rise)\b/i.test(text)) return `${num}. Foam Rise`;
  if (/\b(heat|boil|burner)\b/i.test(text)) return `${num}. Gentle Heat`;
  if (/\b(filter|decant|strain)\b/i.test(text)) return `${num}. Filter & Serve`;
  if (/\b(grind|dose)\b/i.test(text)) return `${num}. Grind & Dose`;
  return `${num}. ${compactWholeWords(step.label, 2)}`;
}

function buildDisambiguatedScrubberLabels(
  steps: readonly PourStep[],
  methodId: BrewMethodId,
): string[] {
  const rawEntries = steps.map((s, idx) => {
    const full = formatStepScrubberLabel(s, idx, steps, methodId);
    const prefix = `${idx + 1}. `;
    const base = full.startsWith(prefix) ? full.slice(prefix.length) : full;
    return { step: s, idx, prefix, base, full };
  });

  const counts = new Map<string, number>();
  for (const e of rawEntries) {
    const key = e.base.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const seenRank = new Map<string, number>();
  return rawEntries.map((e) => {
    const key = e.base.toLowerCase();
    if ((counts.get(key) ?? 0) < 2) return e.full;
    const rank = (seenRank.get(key) ?? 0) + 1;
    seenRank.set(key, rank);

    const compactBase = e.base
      .replace(/^Full Spiral \((\d+%)\)$/i, 'Spiral $1')
      .replace(/^Modified Spiral \((\d+%)\)$/i, 'Mid Spiral $1')
      .replace(/^Center Pour Finish$/i, 'Center')
      .replace(/^Center Pour$/i, 'Center')
      .replace(/^Finish · Center Pour$/i, 'Center');

    const cumG = Math.round(e.step.cumulativeWaterG);
    if (cumG > 0 && e.step.pourWaterG > 0) {
      return `${e.prefix}${compactBase} → ${cumG}g`;
    }
    const durS = Math.max(0, Math.round(e.step.endTimeS - e.step.startTimeS));
    if (durS > 0) {
      return `${e.prefix}${compactBase} #${rank}`;
    }
    return `${e.prefix}${compactBase} #${rank}`;
  });
}

function buildStageCoachSnapshot(
  vm: UiViewModel,
  methodShort: string,
  activeStep: PourStep | undefined,
  isComplete: boolean,
  stallRescueActive = false,
  isPreview = false,
): StageCoachSnapshot {
  const recipe = vm.activeRecipe;
  const totalTargetG = recipe
    ? recipe.iceG > 0 && (recipe.techniqueId === 'flash' || recipe.techniqueId === 'iceafter')
      ? recipe.hotWaterG
      : recipe.waterG
    : vm.targetWaterG;

  if (isComplete && !isPreview) {
    return {
      tone: 'done',
      glyph: 'done',
      badgeTitle: 'BREW COMPLETE · SWIRL & SERVE',
      subCue: 'Tap Done · Taste & Fix below to dial in',
      stepTargetG: Math.round(totalTargetG),
      waterLeftG: 0,
      flowRateGps: 0,
      stepRemainingS: 0,
      stepProgressPct: 100,
      showTelemetry: true,
    };
  }

  const isIdle = !isPreview && !vm.timer.running && vm.timer.elapsedS === 0;
  if (String(vm.activeMethodId) === 'xbloom') {
    const xPhase = vm.hardware?.xbloomMachinePhase ?? 'idle';
    if (isIdle && xPhase === 'idle') {
      return {
        tone: 'idle',
        glyph: 'ready',
        badgeTitle: 'XBLOOM STUDIO · READY',
        subCue: 'Spout & grinder armed · Start or run BLE',
        stepTargetG: Math.round(totalTargetG),
        waterLeftG: Math.round(totalTargetG),
        flowRateGps: 0,
        stepRemainingS: activeStep ? Math.max(0, Math.round(activeStep.endTimeS - activeStep.startTimeS)) : 0,
        stepProgressPct: 0,
        showTelemetry: false,
      };
    }
    const stepDurationS = activeStep ? Math.max(1, activeStep.endTimeS - activeStep.startTimeS) : 30;
    const stepElapsedS = activeStep ? Math.max(0, vm.timer.elapsedS - activeStep.startTimeS) : 0;
    const stepRemainingS = activeStep ? Math.max(0, Math.ceil(activeStep.endTimeS - vm.timer.elapsedS)) : 0;
    const stepProgressPct = Math.max(0, Math.min(100, Math.round((stepElapsedS / stepDurationS) * 100)));
    const stepTargetG = activeStep ? Math.round(activeStep.cumulativeWaterG) : Math.round(totalTargetG);
    const waterLeftG = Math.max(0, Math.round(stepTargetG - vm.timer.targetWaterNowG));
    const phaseTitle =
      xPhase === 'grinding'
        ? 'XBLOOM · GRINDING BEANS'
        : xPhase === 'heating'
          ? 'XBLOOM · HEATING NOZZLE'
          : 'XBLOOM · KINEMATIC POUR';
    return {
      tone: 'pour',
      glyph: 'spiral',
      badgeTitle: phaseTitle,
      subCue: activeStep?.agitationCue || 'Automated kinematic nozzle & cradle control active',
      stepTargetG,
      waterLeftG,
      flowRateGps: activeStep?.flowRateGps ?? 3.2,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: true,
    };
  }
  if (String(vm.activeMethodId) === 'philips5500') {
    if (isIdle || !activeStep) {
      return {
        tone: 'idle',
        glyph: 'espresso',
        badgeTitle: 'PHILIPS 5500 LATTEGO · READY',
        subCue: 'Auto camera · Tap steps below to preview 3D motion',
        stepTargetG: Math.round(totalTargetG),
        waterLeftG: 0,
        flowRateGps: 0,
        stepRemainingS: activeStep ? Math.max(0, Math.round(activeStep.endTimeS - activeStep.startTimeS)) : 0,
        stepProgressPct: 0,
        showTelemetry: false,
      };
    }
    const stepDurationS = Math.max(1, activeStep.endTimeS - activeStep.startTimeS);
    const stepElapsedS = Math.max(0, vm.timer.elapsedS - activeStep.startTimeS);
    const stepRemainingS = Math.max(0, Math.ceil(activeStep.endTimeS - vm.timer.elapsedS));
    const stepProgressPct = Math.max(0, Math.min(100, Math.round((stepElapsedS / stepDurationS) * 100)));
    const stepTargetG = Math.round(activeStep.cumulativeWaterG);
    const stepText = `${activeStep.label} ${activeStep.instruction}`;
    const isRinse = /rinse|warm|prep|cup/i.test(stepText);
    const isGrind = /grind|ceramic|sas|tamp/i.test(stepText);
    const isMilk = /milk|lattego|froth|foam/i.test(stepText);
    const isBypass = /bypass|water/i.test(stepText);
    return {
      tone: isRinse || isGrind ? 'hold' : 'pour',
      glyph: isMilk ? 'swirl' : 'espresso',
      badgeTitle: isRinse
        ? 'PHILIPS 5500 · PRE-WARM RINSE'
        : isGrind
          ? 'PHILIPS 5500 · CERAMIC GRIND & SAS'
          : isMilk
            ? 'LATTEGO · CYCLONIC MILK FROTH'
            : isBypass
              ? 'PHILIPS 5500 · HOT WATER BYPASS'
              : 'PHILIPS 5500 · EXTRACTING SHOT',
      subCue: activeStep.agitationCue || 'Super-automatic extraction cycle in progress',
      stepTargetG,
      waterLeftG: 0,
      flowRateGps: 0,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: !isRinse,
    };
  }
  if (isIdle || !activeStep) {
    const firstTarget = activeStep ? Math.round(activeStep.cumulativeWaterG) : Math.round(totalTargetG);
    const idleTitle =
      vm.activeMethodId === 'fellow_aiden'
        ? 'FELLOW AIDEN · READY'
        : vm.activeMethodId === 'flair_58'
          ? 'FLAIR 58 LEVER · READY'
          : vm.activeMethodId === 'espresso'
            ? 'ESPRESSO · READY'
            : vm.activeMethodId === 'drip'
              ? 'AUTO-DRIP · READY'
              : vm.activeMethodId === 'moka'
                ? 'MOKA POT · READY'
                : vm.activeMethodId === 'turkish'
                  ? 'TURKISH CEZVE · READY'
                  : vm.activeMethodId === 'siphon'
                    ? 'VACUUM SIPHON · READY'
                    : vm.activeMethodId === 'cold'
                      ? 'COLD BREW · READY'
                      : vm.activeMethodId === 'press'
                        ? 'FRENCH PRESS · READY'
                        : `${methodShort.toUpperCase()} · READY TO POUR`;
    return {
      tone: 'idle',
      glyph: vm.activeMethodId === 'flair_58' || vm.activeMethodId === 'espresso' ? 'espresso' : 'ready',
      badgeTitle: idleTitle,
      subCue: 'Auto camera · Tap steps below to preview 3D motion',
      stepTargetG: firstTarget,
      waterLeftG: firstTarget,
      flowRateGps: 0,
      stepRemainingS: activeStep ? Math.max(0, Math.round(activeStep.endTimeS - activeStep.startTimeS)) : 0,
      stepProgressPct: 0,
      showTelemetry: false,
    };
  }

  const stepDurationS = Math.max(1, activeStep.endTimeS - activeStep.startTimeS);
  const stepElapsedS = isPreview
    ? Math.round(stepDurationS * 0.45)
    : Math.max(0, vm.timer.elapsedS - activeStep.startTimeS);
  const stepRemainingS = isPreview
    ? Math.round(stepDurationS)
    : Math.max(0, Math.ceil(activeStep.endTimeS - vm.timer.elapsedS));
  const stepProgressPct = isPreview
    ? 45
    : Math.max(0, Math.min(100, Math.round((stepElapsedS / stepDurationS) * 100)));
  const stepTargetG = Math.round(activeStep.cumulativeWaterG);
  const waterLeftG = isPreview
    ? Math.max(0, Math.round(activeStep.pourWaterG))
    : Math.max(0, Math.round(activeStep.cumulativeWaterG - vm.timer.targetWaterNowG));
  const rawFlow =
    typeof activeStep.flowRateGps === 'number' && activeStep.flowRateGps > 0
      ? activeStep.flowRateGps
      : activeStep.pourWaterG > 0
        ? Math.min(10, Math.max(2, activeStep.pourWaterG / Math.min(stepDurationS, Math.max(8, activeStep.pourWaterG / 6))))
        : 0;
  const flowStr = rawFlow > 0 ? ` · ~${rawFlow.toFixed(1)} g/s` : '';
  const stepAllText = `${activeStep.label} ${activeStep.instruction} ${activeStep.agitationCue ?? ''}`;
  const hasStirCue = hasExplicitStirCue(stepAllText);
  const hasSwirlCue = !/\b(?:no|skip|avoid|don'?t|do\s+not)\s+swirls?\b/i.test(stepAllText) && /\b(swirl|spin|rao)\b/i.test(stepAllText);
  const isActivelyPouring =
    activeStep.pourWaterG > 0 &&
    (isPreview || vm.timer.targetWaterNowG < activeStep.cumulativeWaterG - 0.8) &&
    activeStep.kind !== 'drawdown' &&
    activeStep.kind !== 'steep' &&
    activeStep.kind !== 'press' &&
    activeStep.kind !== 'agitate' &&
    activeStep.kind !== 'finish';

  if (vm.activeMethodId === 'fellow_aiden') {
    const stepText = `${activeStep.label} ${activeStep.instruction}`;
    const isAidenPrep =
      activeStep.pourWaterG <= 0 &&
      /load|basket|lid|prep|start|grind|filter/i.test(stepText);
    const isAidenBloom = activeStep.kind === 'bloom' || /bloom/i.test(stepText);
    const isAidenDispensing =
      activeStep.pourWaterG > 0 &&
      vm.timer.targetWaterNowG < activeStep.cumulativeWaterG - 1.5;
    const isAidenDrawdown =
      !isAidenPrep &&
      !isAidenBloom &&
      !isAidenDispensing &&
      (activeStep.kind === 'drawdown' ||
        activeStep.kind === 'finish' ||
        activeStep.pourWaterG <= 0 ||
        /drawdown|drain|carafe/i.test(activeStep.label));
    return {
      tone: isAidenPrep || isAidenDrawdown ? 'hold' : 'pour',
      glyph: isAidenPrep ? 'ready' : isAidenDrawdown ? 'hold' : 'center',
      badgeTitle: isAidenPrep
        ? 'FELLOW AIDEN · LOAD BASKET'
        : isAidenBloom
          ? 'AIDEN SHOWERHEAD · BLOOM'
          : isAidenDrawdown
            ? 'THERMAL CARAFE · DRAWDOWN'
            : 'AIDEN PID PULSE · SHOWERHEAD',
      subCue: isAidenPrep
        ? 'Level grounds in basket, close sealed thermal lid'
        : 'Precision dual-showerhead pulse cycle',
      stepTargetG,
      waterLeftG: 0,
      flowRateGps: isAidenPrep || isAidenDrawdown ? 0 : rawFlow,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: !isAidenPrep,
    };
  }

  if (vm.activeMethodId === 'flair_58') {
    const stepText = `${activeStep.label} ${activeStep.instruction}`;
    const isFlairPrep =
      activeStep.pourWaterG <= 0 &&
      /lock|portafilter|cylinder|fill|prep|preheat|tamp/i.test(stepText);
    const isPreInfusion =
      !isFlairPrep &&
      (activeStep.kind === 'bloom' ||
        /pre-?infus|bloom|soak|2\s*[-–]?\s*bar/i.test(stepText));
    return {
      tone: isFlairPrep ? 'hold' : 'pour',
      glyph: 'espresso',
      badgeTitle: isFlairPrep
        ? 'FLAIR 58 · LOCK & FILL CYLINDER'
        : isPreInfusion
          ? '2-BAR LEVER PRE-INFUSION'
          : '6–9 BAR LEVER EXTRACTION',
      subCue: isFlairPrep
        ? 'Lock 58mm portafilter, fill heated cylinder, raise lever'
        : 'Pull walnut T-handle lever steadily, watch the pressure gauge',
      stepTargetG,
      waterLeftG: isFlairPrep ? 0 : waterLeftG,
      flowRateGps: isFlairPrep ? 0 : rawFlow,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: !isFlairPrep,
    };
  }

  if (vm.activeMethodId === 'espresso') {
    const stepText = `${activeStep.label} ${activeStep.instruction}`;
    if (activeStep.pourWaterG === 0 && /prep|tamp|lock|distribut/i.test(stepText)) {
      return {
        tone: 'hold',
        glyph: 'espresso',
        badgeTitle: 'PREP & TAMP PUCK',
        subCue: activeStep.agitationCue || 'Distribute evenly, tamp level, lock portafilter',
        stepTargetG,
        waterLeftG: 0,
        flowRateGps: 0,
        stepRemainingS,
        stepProgressPct,
        showTelemetry: false,
      };
    }
    const isEspPreInfusion = activeStep.kind === 'bloom' || /pre-?infus/i.test(stepText);
    return {
      tone: 'pour',
      glyph: 'espresso',
      badgeTitle: isEspPreInfusion ? 'ESPRESSO · PRE-INFUSION' : `9-BAR PULL${flowStr}`,
      subCue:
        activeStep.agitationCue ||
        (isEspPreInfusion
          ? 'Gentle low-pressure soak before 9-bar ramp'
          : 'Watch steady honey-thick stream'),
      stepTargetG,
      waterLeftG,
      flowRateGps: rawFlow,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: true,
    };
  }

  if (vm.activeMethodId === 'press') {
    if (String(vm.activeMethodId) === 'ceado_hoop') {
    if (isActivelyPouring) {
      return {
        tone: 'pour',
        glyph: 'center',
        badgeTitle: 'OUTER MOAT POUR · NEVER ON GROUNDS',
        subCue:
          activeStep.agitationCue ||
          'Pour steadily into the outer moat ring · never onto the center grounds',
        stepTargetG,
        waterLeftG,
        flowRateGps: rawFlow,
        stepRemainingS,
        stepProgressPct,
        showTelemetry: true,
      };
    }
    return {
      tone: 'hold',
      glyph: 'hold',
      badgeTitle: 'HANDS OFF · RADIAL INFUSION DRAIN',
      subCue: activeStep.agitationCue || 'Stop pouring · let radial holes infuse through the bed',
      stepTargetG,
      waterLeftG: 0,
      flowRateGps: 0,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: true,
    };
  }

  if (isActivelyPouring) {
      return {
        tone: 'pour',
        glyph: 'center',
        badgeTitle: 'FRENCH PRESS · FILL CARAFE',
        subCue: activeStep.agitationCue || 'Saturate coarse grounds evenly to target weight',
        stepTargetG,
        waterLeftG,
        flowRateGps: rawFlow,
        stepRemainingS,
        stepProgressPct,
        showTelemetry: true,
      };
    }
    if (activeStep.kind === 'press' || /plunge|press/i.test(activeStep.label)) {
      return {
        tone: 'pour',
        glyph: 'center',
        badgeTitle: 'GENTLE PLUNGE · FILTER',
        subCue: activeStep.agitationCue || 'Press mesh screen slowly and stop above the fines bed',
        stepTargetG,
        waterLeftG: 0,
        flowRateGps: 0,
        stepRemainingS,
        stepProgressPct,
        showTelemetry: true,
      };
    }
    return {
      tone: 'hold',
      glyph: 'hold',
      badgeTitle: 'HANDS OFF · IMMERSION STEEP',
      subCue: activeStep.agitationCue || 'Let grounds steep undisturbed until crust settles',
      stepTargetG,
      waterLeftG: 0,
      flowRateGps: 0,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: true,
    };
  }

  if (
    vm.activeMethodId === 'moka' ||
    vm.activeMethodId === 'turkish' ||
    vm.activeMethodId === 'siphon' ||
    vm.activeMethodId === 'drip' ||
    vm.activeMethodId === 'cold'
  ) {
    const nonKettleSpec: Record<
      'moka' | 'turkish' | 'siphon' | 'drip' | 'cold',
      { tone: 'pour' | 'hold'; glyph: keyof typeof COACH_GLYPHS; title: string; fallbackCue: string }
    > = {
      moka: {
        tone: 'pour',
        glyph: 'espresso',
        title: 'STOVETOP BREW',
        fallbackCue: 'Low steady heat until gentle honey flow begins',
      },
      turkish: {
        tone: 'pour',
        glyph: 'swirl',
        title: 'CEZVE FOAM RISE',
        fallbackCue: 'Pull off heat the moment foam crests the rim',
      },
      siphon: {
        tone: 'pour',
        glyph: 'ready',
        title: 'VACUUM BREW',
        fallbackCue: 'Hold gentle heat, stir cleanly, then remove burner to draw down',
      },
      drip: {
        tone: 'pour',
        glyph: 'center',
        title: 'BATCH SHOWERHEAD',
        fallbackCue: 'Let the showerhead saturate the bed evenly',
      },
      cold: {
        tone: 'hold',
        glyph: 'hold',
        title: 'COLD STEEP',
        fallbackCue: 'Cover and steep undisturbed until ready to filter',
      },
    };
    const spec = nonKettleSpec[vm.activeMethodId];
    return {
      tone: spec.tone,
      glyph: spec.glyph,
      badgeTitle: spec.title,
      subCue: activeStep.agitationCue || spec.fallbackCue,
      stepTargetG,
      waterLeftG,
      flowRateGps: 0,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: true,
    };
  }

  if (String(vm.activeMethodId) === 'ceado_hoop') {
    if (isActivelyPouring) {
      return {
        tone: 'pour',
        glyph: 'center',
        badgeTitle: 'OUTER MOAT POUR · NEVER ON GROUNDS',
        subCue:
          activeStep.agitationCue ||
          'Pour steadily into the outer moat ring · never onto the center grounds',
        stepTargetG,
        waterLeftG,
        flowRateGps: rawFlow,
        stepRemainingS,
        stepProgressPct,
        showTelemetry: true,
      };
    }
    return {
      tone: 'hold',
      glyph: 'hold',
      badgeTitle: 'HANDS OFF · RADIAL INFUSION DRAIN',
      subCue: activeStep.agitationCue || 'Stop pouring · let radial holes infuse through the bed',
      stepTargetG,
      waterLeftG: 0,
      flowRateGps: 0,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: true,
    };
  }

  if (isActivelyPouring) {
    if (stallRescueActive) {
      return {
        tone: 'pour',
        glyph: 'center',
        badgeTitle: 'CENTER RESCUE POUR · 3 CM LOW',
        subCue: 'Skip swirls · pour gently dead-center right above bed',
        stepTargetG,
        waterLeftG,
        flowRateGps: Math.min(rawFlow || 3.2, 3.2),
        stepRemainingS,
        stepProgressPct,
        showTelemetry: true,
      };
    }
    const trajCue = resolveGooseneckTrajectoryCue(
      activeStep,
      recipe?.steps ?? [activeStep],
      vm.activeMethodId,
    );
    const isSwitchClosedPour =
      IMMERSION_SWITCH_METHODS.has(String(vm.activeMethodId)) &&
      activeStep.valveState === 'closed';
    const isSpiralGlyph = /spiral|circle/i.test(trajCue.plaqueTitle);
    return {
      tone: 'pour',
      glyph: isSpiralGlyph ? 'spiral' : 'center',
      badgeTitle: isSwitchClosedPour
        ? `VALVE CLOSED · ${trajCue.plaqueTitle}`
        : trajCue.plaqueTitle,
      subCue: trajCue.plaqueSub,
      stepTargetG,
      waterLeftG,
      flowRateGps: rawFlow,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: true,
    };
  }

  if (activeStep.kind === 'press') {
    return {
      tone: 'pour',
      glyph: 'center',
      badgeTitle: 'PRESS SLOWLY & STEADILY DOWN',
      subCue: activeStep.agitationCue || 'Gentle even downward pressure · stop at the hiss',
      stepTargetG,
      waterLeftG,
      flowRateGps: 0,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: true,
    };
  }

  const switchStepText = `${activeStep.label} ${activeStep.instruction}`;
  if (IMMERSION_SWITCH_METHODS.has(String(vm.activeMethodId))) {
    const isReleaseDrain =
      activeStep.kind === 'drawdown' ||
      activeStep.kind === 'finish' ||
      (activeStep.pourWaterG === 0 &&
        (/\b(release|open\s+valve|flip\s+(?:switch\s+)?down|click\s+(?:switch|lever)|drain|drawdown)\b/i.test(switchStepText) ||
          activeStep.valveState === 'open'));
    if (isReleaseDrain) {
      return {
        tone: 'pour',
        glyph: 'center',
        badgeTitle: 'CLICK SWITCH LEVER DOWN & DRAIN',
        subCue: activeStep.agitationCue || 'Release lever to open valve · hands off while draining',
        stepTargetG,
        waterLeftG: 0,
        flowRateGps: 0,
        stepRemainingS,
        stepProgressPct,
        showTelemetry: true,
      };
    }
    if (
      activeStep.valveState === 'closed' &&
      activeStep.pourWaterG === 0 &&
      /\b(close|prep|shut|up)\b/i.test(switchStepText)
    ) {
      return {
        tone: 'hold',
        glyph: 'hold',
        badgeTitle: 'FLIP SWITCH UP TO CLOSE',
        subCue: activeStep.agitationCue || 'Keep valve closed before pouring coffee and water',
        stepTargetG,
        waterLeftG: 0,
        flowRateGps: 0,
        stepRemainingS,
        stepProgressPct,
        showTelemetry: true,
      };
    }
    if (
      !hasStirCue &&
      (activeStep.valveState === 'closed' ||
        activeStep.kind === 'steep' ||
        /\b(closed|steep)\b/i.test(switchStepText))
    ) {
      return {
        tone: 'hold',
        glyph: 'hold',
        badgeTitle: 'HANDS OFF · STEEPING CLOSED',
        subCue: activeStep.agitationCue || 'Stop pouring · leave switch closed so sweetness builds',
        stepTargetG,
        waterLeftG: 0,
        flowRateGps: 0,
        stepRemainingS,
        stepProgressPct,
        showTelemetry: true,
      };
    }
  }

  if (hasStirCue && (activeStep.kind === 'agitate' || isPreview || activeStep.pourWaterG === 0 || stepRemainingS <= 18)) {
    return {
      tone: 'hold',
      glyph: 'swirl',
      badgeTitle: 'STIR GENTLY INSIDE',
      subCue: activeStep.agitationCue || 'Gentle figure-8 or circle strokes to wet all pockets',
      stepTargetG,
      waterLeftG: 0,
      flowRateGps: 0,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: true,
    };
  }

  if (activeStep.kind === 'agitate' || (hasSwirlCue && (isPreview || stepRemainingS <= 12))) {
    return {
      tone: 'hold',
      glyph: 'swirl',
      badgeTitle: 'SWIRL DRIPPER 2× TO FLATTEN BED',
      subCue: activeStep.agitationCue || 'Two calm wrist swirls to wash grounds off walls, then rest',
      stepTargetG,
      waterLeftG: 0,
      flowRateGps: 0,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: true,
    };
  }

  const holdTitle =
    activeStep.kind === 'bloom'
      ? 'HANDS OFF · LET BLOOM DEGAS'
      : activeStep.kind === 'steep'
        ? 'HANDS OFF · STEEPING CLOSED'
        : 'HANDS OFF · STOP POURING & LET DRAIN';
  const holdSub =
    activeStep.kind === 'bloom'
      ? 'Stop pouring · zero action needed while CO2 bubbles settle'
      : activeStep.valveState === 'closed'
        ? 'Valve closed · zero action needed while extraction builds'
        : activeStep.agitationCue || 'Stop pouring · zero action needed while bed drains cleanly';

  return {
    tone: 'hold',
    glyph: 'hold',
    badgeTitle: holdTitle,
    subCue: holdSub,
    stepTargetG,
    waterLeftG,
    flowRateGps: 0,
    stepRemainingS,
    stepProgressPct,
    showTelemetry: true,
  };
}

export function createBrewStudioScreen(
  actions: UiActions,
  onEditCoffee?: (bag: CoffeeBag) => void,
): BrewStudioController {
  const root = document.createElement('section');
  root.className = 'bt-studio-layout';
  root.dataset.screen = 'brew';
  root.setAttribute('aria-label', 'Live 3D Brew Studio and Timer');

  let activeCam: CameraPreset = 'auto';
  let sentInitialAutoCam = false;
  let localPreviewStepIndex: number | null = null;
  let lastVmPreviewProp: number | null | undefined = undefined;
  let extrasOpen = false;
  let whyOpen = false;
  let physicsOpen = false;
  let triesOpen = false;
  let localStallRescue = false;
  let lastStepsKey = '';
  let lastScrubberStructureKey = '';
  let lastReasonsKey = '';
  let lastTriesKey = '';
  let lastCoachGlyph = '';
  let lastChartKey = '';
  let latestVm: UiViewModel | null = null;

  // ---- 1. Persistent Full-Bleed 3D Craft Stage + Floating Corner Auto-Director Camera Overlay (BT-164) ----
  const stageCol = document.createElement('div');
  stageCol.className = 'bt-stage-col';

  const stageFrame = document.createElement('div');
  stageFrame.className = 'bt-stage-frame';

  const stageCanvasHost = document.createElement('div');
  stageCanvasHost.className = 'bt-stage-canvas-host';
  stageCanvasHost.dataset.stageMount = 'brew';
  stageCanvasHost.setAttribute('aria-label', 'Interactive 3D pour-over craft stage');

  const stageHud = document.createElement('div');
  stageHud.className = 'bt-stage-hud';
  stageHud.innerHTML = `
    <div class="bt-stage-hud__top">
      <div class="bt-stage-coach-wrap" data-stage-coach-wrap="1">
        <div class="bt-coach-pill" data-coach-pill="1" data-coach-tone="idle">
          <div class="bt-coach-pill__row">
            <span class="bt-coach-pill__left">
              <span class="bt-coach-pill__icon" data-coach-icon="1">${COACH_GLYPHS.ready}</span>
              <span class="bt-coach-pill__title" data-coach-title="1">READY TO POUR</span>
            </span>
            <span class="bt-coach-pill__pace kp-hidden bt-tnum" data-stage-pace-pill="1">
              <svg class="bt-coach-pill__arc" viewBox="0 0 38 38" width="26" height="26" aria-hidden="true">
                <circle cx="19" cy="19" r="15.5" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="3.5"/>
                <circle cx="19" cy="19" r="15.5" fill="none" stroke="#f5be4f" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="97.4" stroke-dashoffset="97.4" transform="rotate(-90 19 19)" data-pace-arc="1"/>
                <text x="19" y="22.5" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="700" data-pace-sec="1">0s</text>
              </svg>
              <span data-pace-weights="1">0 g / 60 g</span>
            </span>
          </div>
          <span class="bt-coach-sub" data-coach-sub="1">Auto camera &middot; Tap steps below to preview 3D motion</span>
        </div>
      </div>
    </div>
  `;

  // Compact floating dark-roastery corner controls inside .bt-stage-frame (saves ~56px vertical height & clears Beanjamin/Scale LCD!)
  const orbitResetBtn = document.createElement('button');
  orbitResetBtn.type = 'button';
  orbitResetBtn.className = 'bt-icon-action bt-stage-orbit-reset';
  orbitResetBtn.dataset.hudResetCam = '1';
  orbitResetBtn.setAttribute('aria-label', 'Reset 3D view orbit and resume Auto camera');
  orbitResetBtn.title = 'Reset 3D view orbit';
  orbitResetBtn.innerHTML = renderUiIcon('cameraReset', { size: 17 });

  const camOverlay = document.createElement('div');
  camOverlay.className = 'bt-stage-cam-overlay';
  camOverlay.setAttribute('role', 'group');
  camOverlay.setAttribute('aria-label', '3D camera view');
  camOverlay.innerHTML = `
    <button type="button" class="bt-stage-cam-overlay__btn" data-cam-preset="auto" aria-pressed="true">Auto</button>
    <button type="button" class="bt-stage-cam-overlay__btn" data-cam-preset="pour" aria-pressed="false">Top</button>
    <button type="button" class="bt-stage-cam-overlay__btn" data-cam-preset="bar" aria-pressed="false">Front</button>
    <button type="button" class="bt-stage-cam-overlay__btn" data-cam-preset="scale" aria-pressed="false">Scale</button>
  `;

  // BT-176: Interactive Step Motion Preview Scrubber directly below .bt-stage-frame
  const stepScrubberEl = document.createElement('div');
  stepScrubberEl.id = 'bt-brew-step-scrubber';
  stepScrubberEl.className = 'bt-step-scrubber';
  stepScrubberEl.setAttribute('aria-label', 'Interactive 3D step motion preview');
  stepScrubberEl.innerHTML = `
    <div class="bt-step-scrubber__rail" role="group" aria-label="Preview brew steps in 3D" data-step-scrubber-rail="1"></div>
    <div class="bt-step-scrubber__note kp-hidden" data-step-scrubber-note="1" role="status" aria-live="polite"></div>
  `;

  stageFrame.append(stageCanvasHost, stageHud, orbitResetBtn, camOverlay);
  stageCol.append(stageFrame, stepScrubberEl);

  // ---- 2. Above-the-Fold Kitchen Workbench (Updated strictly in-place!) ----
  const workbench = document.createElement('div');
  workbench.className = 'bt-stage-workbench';

  const coffeePicker = createCoffeePickerDropdown({
    label: 'Switch coffee',
    compact: true,
    onSelectCoffee: (coffeeId) => actions.onSelectCoffee(coffeeId, 'brew'),
    onAddNewCoffee: () => actions.onNavigate('entry'),
    onEditCoffee,
    onToggleBagFinished: actions.onToggleBagFinished
      ? (coffeeId) => actions.onToggleBagFinished?.(coffeeId)
      : undefined,
    onDeleteCoffee: actions.onDeleteCoffee
      ? (coffeeId) => actions.onDeleteCoffee?.(coffeeId)
      : undefined,
  });

  const pickerHost = document.createElement('div');
  pickerHost.className = 'bt-studio-picker-host';
  pickerHost.appendChild(coffeePicker.element);

  const studioHead = document.createElement('div');
  studioHead.className = 'bt-row bt-row--between bt-studio-head';
  studioHead.innerHTML = `
    <h1 class="bt-studio-heading">
      <button type="button" class="bt-studio-coffee-btn" data-studio-switch-coffee="1" aria-label="Brew Studio: switch active coffee">
        <span class="bt-studio-coffee-btn__title-row">
          <span class="bt-studio-coffee-btn__name" data-studio-coffee-name="1">Brew Studio</span>
          <span class="bt-studio-coffee-btn__chevron" aria-hidden="true">${renderUiIcon('chevronDown', { size: 17 })}</span>
        </span>
        <span class="bt-studio-coffee-btn__sub" data-studio-sub="1">Ready to brew</span>
      </button>
    </h1>
    <div class="bt-studio-head__actions">
      <button type="button" id="bt-brew-ble-pill" class="bt-btn bt-btn--compact bt-btn--clay bt-brew-ble-pill bt-tnum" data-brew-ble-pill="1" aria-label="Bluetooth scale or machine connection">
        ${renderUiIcon('bluetoothWave', { size: 15 })}
        <span data-brew-ble-pill-label="1">BLE Scale</span>
      </button>
      <button type="button" class="bt-icon-action kp-hidden" data-studio-edit-coffee="1" aria-label="Edit active coffee" title="Edit active coffee">
        ${renderUiIcon('edit', { size: 18 })}
      </button>
      <button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-studio-gear="1">Setup</button>
    </div>
  `;

  // Heroic Compact Timer Panel (Fits 100% Above Fold on 390x844 at scrollY=0!)
  const timerPanel = document.createElement('div');
  timerPanel.className = 'bt-timer-panel';
  timerPanel.innerHTML = `
    <div class="bt-timer-hero">
      <div>
        <div class="kp-hint" style="font-size:0.8125rem;" data-timer-step-label="1">Step 1 · Ready</div>
        <div class="bt-timer-hero__clock" data-timer-clock="1">00:00</div>
      </div>
      <div class="bt-timer-hero__scale">
        <div class="bt-scale-target" data-timer-scale="1">0 g / 250 g</div>
        <span class="kp-hint kp-tnum" style="font-size:0.8125rem;" data-timer-total="1">Target 03:00</span>
      </div>
    </div>

    <div class="kp-meter" role="progressbar" aria-label="Brew progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" data-timer-bar-wrap="1">
      <div class="kp-meter__fill kp-meter__fill--cherry" style="width:0%;" data-timer-bar="1"></div>
    </div>

    <div class="bt-cockpit-kettle-prep bt-tnum kp-hidden" data-cockpit-kettle-prep="1"></div>

    <div class="bt-timer-cue">
      <p data-timer-instruction="1">Press Start Pour when your kettle is ready.</p>
    </div>

    <div class="bt-studio-controls" data-studio-controls="1">
      <button type="button" class="bt-btn bt-btn--clay" data-timer-reset="1" aria-label="Reset timer" title="Reset timer">
        ${renderUiIcon('reset', { size: 18 })}
        <span class="kp-hidden" data-timer-reset-label="1">Brew Again</span>
      </button>
      <button type="button" class="bt-btn bt-btn--terracotta bt-btn--primary-pour" data-timer-toggle="1">
        <span data-timer-toggle-icon="1">${renderUiIcon('play', { size: 20 })}</span>
        <span data-timer-toggle-label="1">Start Pour</span>
      </button>
      <button type="button" class="bt-btn bt-btn--clay" data-timer-next="1">
        <span>Next</span>
        ${renderUiIcon('nextStep', { size: 16 })}
      </button>
    </div>

    <div class="bt-brew-util-row bt-brew-util-row--calm">
      <div class="bt-brew-util-row__actions">
        <button type="button" id="bt-brew-stall-rescue" class="bt-btn bt-btn--compact bt-brew-rescue-btn" data-brew-stall-rescue="1" aria-pressed="false" title="Mid-brew slow drawdown rescue">
          ${renderUiIcon('rescueDroplet', { size: 15 })}
          <span data-brew-rescue-label="1">Stalling?</span>
        </button>
        <button type="button" id="bt-brew-quick-tare" class="bt-btn bt-btn--compact bt-btn--clay bt-brew-quick-tare kp-hidden" data-brew-scale-tare="1">
          <span>Tare Scale</span>
        </button>
        <button type="button" class="bt-btn bt-btn--compact bt-btn--mist bt-brew-done-btn" data-finish-to-cup="1">
          ${renderUiIcon('cuppingSpoon', { size: 16 })}
          <span>Done &middot; Taste</span>
        </button>
      </div>
    </div>

    <div class="bt-stall-rescue-banner kp-hidden" data-brew-stall-banner="1" role="status" aria-live="polite"></div>
    <section id="bt-brew-cooling-clock" class="bt-cooling-clock kp-hidden" data-brew-cooling-clock="1" aria-label="Post-pour cup cooling sweet-spot clock"></section>
  `;

  // Tailored Recipe Strip + Step Schedule (Editorial Botanical Forest Header Band)
  const recipePanel = document.createElement('div');
  recipePanel.className = 'bt-recipe-card';
  recipePanel.innerHTML = `
    <div class="bt-recipe-card__band">
      <h2 data-recipe-heading="1">Recipe &amp; Pour Schedule</h2>
      <span class="kp-ticket kp-tnum" data-recipe-ratio="1">1:16</span>
    </div>
    <div class="bt-recipe-card__body">
      <div id="bt-brew-recipe-proof" class="bt-recipe-proof-strip kp-hidden" data-brew-recipe-proof="1" aria-label="Why this recipe fits your coffee"></div>
      <div class="bt-stat-strip">
        <div class="bt-metric-cell">
          <span class="bt-metric-cell__label">Dose</span>
          <span class="bt-metric-cell__value" data-rec-dose="1">15.0 g</span>
        </div>
        <div class="bt-metric-cell">
          <span class="bt-metric-cell__label">Water</span>
          <span class="bt-metric-cell__value" data-rec-water="1">250 g</span>
        </div>
        <div class="bt-metric-cell">
          <span class="bt-metric-cell__label">Temp</span>
          <span class="bt-metric-cell__value" data-rec-temp="1">200&deg;F</span>
        </div>
        <div class="bt-metric-cell">
          <span class="bt-metric-cell__label">Grind</span>
          <span class="bt-metric-cell__value" data-rec-grind="1">Medium</span>
          <span class="bt-metric-cell__sub" data-rec-grind-analogy="1"></span>
        </div>
      </div>
      <div class="bt-kettle-fill-strip kp-hidden" data-rec-kettle-fill="1"></div>
      <div class="bt-warning-list kp-hidden" role="note" aria-label="Recipe advisory warnings" data-rec-warnings="1"></div>
      <div class="bt-row kp-hidden" data-rec-lab-row="1"></div>
      <div class="bt-step-list" data-rec-steps="1"></div>
    </div>
  `;

  // Sprint 14 (v2.1.0): Expandable Tries & Diffs ({N}) drawer on #/brew with 1-tap Load & Brew This Exact Try
  const triesWrap = document.createElement('div');
  triesWrap.className = 'bt-stack bt-stack--sm';
  triesWrap.innerHTML = `
    <button type="button" id="bt-brew-tries-toggle" class="bt-drawer-toggle" data-brew-tries-toggle="1" aria-expanded="false">
      <span class="bt-tnum" data-brew-tries-heading="1">Tries &amp; Diffs (0)</span>
      ${renderUiIcon('chevronDown', { size: 18 })}
    </button>
    <div class="kp-panel kp-panel--compact bt-stack bt-stack--sm kp-hidden" data-brew-tries-body="1"></div>
  `;

  // Expandable "Why these numbers?" drawer
  const whyWrap = document.createElement('div');
  whyWrap.className = 'bt-stack bt-stack--sm';
  whyWrap.innerHTML = `
    <button type="button" class="bt-drawer-toggle" data-why-toggle="1" aria-expanded="false">
      <span>Why these numbers?</span>
      ${renderUiIcon('chevronDown', { size: 18 })}
    </button>
    <div class="kp-panel kp-panel--compact bt-stack bt-stack--sm kp-hidden" data-why-body="1"></div>
  `;

  // Expandable 2D SVG SCA Control Chart ("Physics") drawer
  const physicsWrap = document.createElement('div');
  physicsWrap.className = 'bt-stack bt-stack--sm';
  const physicsBtn = document.createElement('button');
  physicsBtn.type = 'button';
  physicsBtn.className = 'bt-drawer-toggle';
  physicsBtn.dataset.physicsToggle = '1';
  physicsBtn.setAttribute('aria-expanded', 'false');
  physicsBtn.innerHTML = `
    <span>Physics &middot; SCA Control Chart</span>
    ${renderUiIcon('labLens', { size: 18 })}
  `;

  const physicsBody = document.createElement('div');
  physicsBody.className = 'bt-sca-chart-wrap kp-hidden';

  const scaChartHost = document.createElement('div');
  scaChartHost.dataset.scaChartHost = '1';

  const chartCaption = document.createElement('p');
  chartCaption.className = 'kp-hint kp-tnum';
  chartCaption.dataset.chartCaption = '1';

  const legacyChartMount = document.createElement('div');
  legacyChartMount.className = 'kp-hidden';
  legacyChartMount.dataset.stageMount = 'chart';

  physicsBody.append(scaChartHost, chartCaption, legacyChartMount);
  physicsWrap.append(physicsBtn, physicsBody);

  // Sprint 14 (BT-163.4): Calm 6:45 AM Brew — consolidate Audio, BLE Scale & Tries cleanly under 1 toggle
  const xbloomLiveStripEl = document.createElement('section');
  xbloomLiveStripEl.className = 'bt-brew-hw-strip bt-brew-hw-strip--xbloom kp-hidden';
  xbloomLiveStripEl.dataset.brewXbloomStrip = '1';
  xbloomLiveStripEl.setAttribute('aria-label', 'Live xBloom Machine Controls');

  const hwStripEl = document.createElement('section');
  hwStripEl.className = 'bt-brew-hw-strip';
  hwStripEl.dataset.brewHwStrip = '1';
  hwStripEl.setAttribute('aria-label', 'Live Brew Hardware Telemetry');

  const extrasWrap = document.createElement('div');
  extrasWrap.className = 'bt-stack bt-stack--sm';
  extrasWrap.innerHTML = `
    <button type="button" id="bt-brew-extras-toggle" class="bt-drawer-toggle" data-brew-extras-toggle="1" aria-expanded="false">
      <span class="bt-tnum" data-brew-extras-heading="1">Audio, Scale &amp; Tries</span>
      ${renderUiIcon('chevronDown', { size: 18 })}
    </button>
    <div class="bt-brew-extras-body kp-hidden" data-brew-extras-body="1">
      <div class="kp-field">
        <span class="kp-label">Timer Audio Cues</span>
        <div class="bt-sliding-track bt-sliding-track--full bt-brew-util-row__sound" role="group" aria-label="Timer audio cues">
          <button type="button" class="bt-sliding-track__opt" data-sound-mode="voice" aria-pressed="false">Voice</button>
          <button type="button" class="bt-sliding-track__opt" data-sound-mode="chime" aria-pressed="true">Chime</button>
          <button type="button" class="bt-sliding-track__opt" data-sound-mode="off" aria-pressed="false">Silent</button>
        </div>
      </div>
    </div>
  `;
  const extrasToggleBtn = extrasWrap.querySelector('[data-brew-extras-toggle]') as HTMLButtonElement;
  const extrasHeadingEl = extrasWrap.querySelector('[data-brew-extras-heading]') as HTMLElement;
  const extrasBodyEl = extrasWrap.querySelector('[data-brew-extras-body]') as HTMLElement;
  extrasBodyEl.append(hwStripEl, triesWrap, physicsWrap);

  // Sprint 12 (v1.6.0): Friendly "What's this?" Learning Micro-Cards strictly below Recipe/Why
  const brewLearningDrawer = createCoffeeLearningDrawer({ idPrefix: 'brew', compact: true });

  workbench.append(
    studioHead,
    pickerHost,
    timerPanel,
    xbloomLiveStripEl,
    extrasWrap,
    recipePanel,
    whyWrap,
    brewLearningDrawer.element,
  );
  root.append(stageCol, workbench);

  // Cached element handles for zero-jank in-place patching
  const coachPillEl = stageHud.querySelector('[data-coach-pill]') as HTMLElement;
  const coachIconEl = stageHud.querySelector('[data-coach-icon]') as HTMLElement;
  const coachTitleEl = stageHud.querySelector('[data-coach-title]') as HTMLElement;
  const coachSubEl = stageHud.querySelector('[data-coach-sub]') as HTMLElement;
  const pacePillEl = stageHud.querySelector('[data-stage-pace-pill]') as HTMLElement;
  const paceArcEl = stageHud.querySelector('[data-pace-arc]') as SVGCircleElement;
  const paceSecEl = stageHud.querySelector('[data-pace-sec]') as SVGTextElement;
  const paceWeightsEl = stageHud.querySelector('[data-pace-weights]') as HTMLElement;
  const scaleCamBtn = camOverlay.querySelector('[data-cam-preset="scale"]') as HTMLButtonElement;
  const scrubberRailEl = stepScrubberEl.querySelector('[data-step-scrubber-rail]') as HTMLElement;
  const scrubberNoteEl = stepScrubberEl.querySelector('[data-step-scrubber-note]') as HTMLElement;
  const cockpitKettlePrepEl = timerPanel.querySelector('[data-cockpit-kettle-prep]') as HTMLElement;

  const studioSwitchBtn = studioHead.querySelector('[data-studio-switch-coffee]') as HTMLButtonElement;
  const coffeeNameEl = studioHead.querySelector('[data-studio-coffee-name]') as HTMLElement;
  const studioSubEl = studioHead.querySelector('[data-studio-sub]') as HTMLElement;
  const studioEditBtn = studioHead.querySelector('[data-studio-edit-coffee]') as HTMLButtonElement;
  const blePillBtn = studioHead.querySelector('#bt-brew-ble-pill') as HTMLButtonElement;
  const blePillLabelEl = studioHead.querySelector('[data-brew-ble-pill-label]') as HTMLElement;

  const timerStepLabelEl = timerPanel.querySelector('[data-timer-step-label]') as HTMLElement;
  const timerClockEl = timerPanel.querySelector('[data-timer-clock]') as HTMLElement;
  const timerScaleEl = timerPanel.querySelector('[data-timer-scale]') as HTMLElement;
  const timerTotalEl = timerPanel.querySelector('[data-timer-total]') as HTMLElement;
  const timerBarWrapEl = timerPanel.querySelector('[data-timer-bar-wrap]') as HTMLElement;
  const timerBarEl = timerPanel.querySelector('[data-timer-bar]') as HTMLElement;
  const timerInstructionEl = timerPanel.querySelector('[data-timer-instruction]') as HTMLElement;
  const studioControlsEl = timerPanel.querySelector('[data-studio-controls]') as HTMLElement;
  const timerResetBtn = timerPanel.querySelector('[data-timer-reset]') as HTMLButtonElement;
  const timerResetLabelEl = timerPanel.querySelector('[data-timer-reset-label]') as HTMLElement;
  const timerToggleBtn = timerPanel.querySelector('[data-timer-toggle]') as HTMLButtonElement;
  const timerToggleIconEl = timerPanel.querySelector('[data-timer-toggle-icon]') as HTMLElement;
  const timerToggleLabelEl = timerPanel.querySelector('[data-timer-toggle-label]') as HTMLElement;
  const timerNextBtn = timerPanel.querySelector('[data-timer-next]') as HTMLButtonElement;
  const finishToCupBtn = timerPanel.querySelector('[data-finish-to-cup]') as HTMLButtonElement;
  const stallRescueBtn = timerPanel.querySelector('#bt-brew-stall-rescue') as HTMLButtonElement;
  const rescueLabelEl = timerPanel.querySelector('[data-brew-rescue-label]') as HTMLElement;
  const quickTareBtn = timerPanel.querySelector('#bt-brew-quick-tare') as HTMLButtonElement;
  const stallBannerEl = timerPanel.querySelector('[data-brew-stall-banner]') as HTMLElement;
  const coolingClockEl = timerPanel.querySelector('[data-brew-cooling-clock]') as HTMLElement;

  let coolingVessel: CoolingVesselType = 'ceramic_mug';
  let coolingCompletedAtMs: number | null = null;
  let coolingChimeFired = false;
  let coolingIntervalId: ReturnType<typeof setInterval> | null = null;
  const coolingSipLogged = new Set<PostPourSipObservation>();

  const renderCoolingClock = (vm: UiViewModel, isComplete: boolean): void => {
    if (!isComplete) {
      coolingCompletedAtMs = null;
      coolingChimeFired = false;
      coolingSipLogged.clear();
      if (coolingIntervalId !== null) {
        clearInterval(coolingIntervalId);
        coolingIntervalId = null;
      }
      coolingClockEl.classList.add('kp-hidden');
      coolingClockEl.innerHTML = '';
      return;
    }
    if (coolingCompletedAtMs === null) {
      coolingCompletedAtMs = Date.now();
    }
    if (coolingIntervalId === null) {
      coolingIntervalId = setInterval(() => {
        if (latestVm && (latestVm.timer.completed || latestVm.scene3d.phase === 'complete')) {
          renderCoolingClock(latestVm, true);
        }
      }, 1000);
    }
    const elapsedPostPourS = Math.max(0, Math.floor((Date.now() - coolingCompletedAtMs) / 1000));
    const brewTempF = vm.activeRecipe?.tempF ?? 202;
    const snap = computeCupCoolingSnapshot(brewTempF, coolingVessel, elapsedPostPourS);
    if (snap.zone === 'trpm5_sweet_spot' && !coolingChimeFired) {
      coolingChimeFired = true;
      actions.onCoolingSweetSpotChime?.();
    }
    const minsLeft = Math.floor(snap.secondsToSweetSpot / 60);
    const secsLeft = String(snap.secondsToSweetSpot % 60).padStart(2, '0');
    const peakCountdown =
      snap.secondsToSweetSpot > 0
        ? `Peak 145°F in ${minsLeft}:${secsLeft}`
        : snap.zone === 'trpm5_sweet_spot'
          ? 'IN PEAK SWEETNESS NOW'
          : 'COOL CLARITY PHASE';

    coolingClockEl.classList.remove('kp-hidden');
    coolingClockEl.innerHTML = `
      <div class="bt-cooling-clock__head">
        <div class="bt-cooling-clock__titles">
          <span class="bt-cooling-clock__kicker">COOLING SWEET-SPOT CLOCK</span>
          <strong class="bt-cooling-clock__headline">${escapeHtml(snap.zoneHeadline)}</strong>
        </div>
        <span class="bt-cooling-clock__badge bt-tnum ${snap.zone === 'trpm5_sweet_spot' ? 'is-peak' : ''}">${escapeHtml(peakCountdown)}</span>
      </div>
      <div class="bt-cooling-clock__vessels" role="group" aria-label="Drinking vessel thermal mass">
        <button type="button" class="bt-cooling-vessel-btn" data-cooling-vessel="ceramic_mug" aria-pressed="${coolingVessel === 'ceramic_mug' ? 'true' : 'false'}">Ceramic Mug</button>
        <button type="button" class="bt-cooling-vessel-btn" data-cooling-vessel="glass_server" aria-pressed="${coolingVessel === 'glass_server' ? 'true' : 'false'}">Glass Carafe</button>
        <button type="button" class="bt-cooling-vessel-btn" data-cooling-vessel="double_wall_tumbler" aria-pressed="${coolingVessel === 'double_wall_tumbler' ? 'true' : 'false'}">Insulated Tumbler</button>
      </div>
      <div class="bt-cooling-clock__arc">${renderCoolingSweetSpotArcSvg(snap, vm.tempUnit)}</div>
      <p class="bt-cooling-clock__note">${escapeHtml(snap.sensoryWhatToNotice)}</p>
      <div class="bt-cooling-clock__sips" role="group" aria-label="Log cooling sip impression">
        <button type="button" class="bt-cooling-sip-btn" data-cooling-sip="hot" aria-pressed="${coolingSipLogged.has('hot') ? 'true' : 'false'}">${coolingSipLogged.has('hot') ? '✓ ' : ''}Hot Sip</button>
        <button type="button" class="bt-cooling-sip-btn bt-cooling-sip-btn--peak" data-cooling-sip="warm" aria-pressed="${coolingSipLogged.has('warm') ? 'true' : 'false'}">${coolingSipLogged.has('warm') ? '✓ ' : ''}Warm Peak Sip</button>
        <button type="button" class="bt-cooling-sip-btn" data-cooling-sip="cool" aria-pressed="${coolingSipLogged.has('cool') ? 'true' : 'false'}">${coolingSipLogged.has('cool') ? '✓ ' : ''}Cool Sip</button>
      </div>
    `;
  };

  const recipeHeadingEl = recipePanel.querySelector('[data-recipe-heading]') as HTMLElement;
  const brewProofEl = recipePanel.querySelector('[data-brew-recipe-proof]') as HTMLElement;
  const recipeRatioEl = recipePanel.querySelector('[data-recipe-ratio]') as HTMLElement;
  const recDoseEl = recipePanel.querySelector('[data-rec-dose]') as HTMLElement;
  const recWaterEl = recipePanel.querySelector('[data-rec-water]') as HTMLElement;
  const recTempEl = recipePanel.querySelector('[data-rec-temp]') as HTMLElement;
  const recGrindEl = recipePanel.querySelector('[data-rec-grind]') as HTMLElement;
  const recGrindAnalogyEl = recipePanel.querySelector('[data-rec-grind-analogy]') as HTMLElement;
  const recKettleFillEl = recipePanel.querySelector('[data-rec-kettle-fill]') as HTMLElement;
  const recWarningsEl = recipePanel.querySelector('[data-rec-warnings]') as HTMLElement;
  const recLabRowEl = recipePanel.querySelector('[data-rec-lab-row]') as HTMLElement;
  const recStepsEl = recipePanel.querySelector('[data-rec-steps]') as HTMLElement;

  const triesBtn = triesWrap.querySelector('[data-brew-tries-toggle]') as HTMLButtonElement;
  const triesHeadingEl = triesWrap.querySelector('[data-brew-tries-heading]') as HTMLElement;
  const triesBodyEl = triesWrap.querySelector('[data-brew-tries-body]') as HTMLElement;

  const whyBtn = whyWrap.querySelector('[data-why-toggle]') as HTMLButtonElement;
  const whyBody = whyWrap.querySelector('[data-why-body]') as HTMLElement;

  let lastToggleKey = '';
  let lastSoundState: SoundMode | null = null;

  const onCanvasInteract = (): void => {
    if (latestVm && !latestVm.timer.running && latestVm.timer.elapsedS === 0) {
      coachSubEl.classList.add('is-dismissed');
    }
  };

  const syncStageCoachHud = (
    vm: UiViewModel,
    methodShort: string,
    activeStep: PourStep | undefined,
    isComplete: boolean,
    stallRescueActive = false,
    isPreview = false,
  ): void => {
    const coach = buildStageCoachSnapshot(
      vm,
      methodShort,
      activeStep,
      isComplete,
      stallRescueActive,
      isPreview,
    );

    if (lastCoachGlyph !== coach.glyph) {
      lastCoachGlyph = coach.glyph;
      coachIconEl.innerHTML = COACH_GLYPHS[coach.glyph];
    }
    coachPillEl.dataset.coachTone = coach.tone;
    if (coachTitleEl.textContent !== coach.badgeTitle) {
      coachTitleEl.textContent = coach.badgeTitle;
    }
    if (coachSubEl.textContent !== coach.subCue) {
      coachSubEl.textContent = coach.subCue;
    }
    if (coach.tone !== 'idle') {
      coachSubEl.classList.remove('is-dismissed');
    }

    const pouredRound = isPreview && activeStep
      ? Math.max(0, Math.round(activeStep.cumulativeWaterG - activeStep.pourWaterG))
      : Math.round(vm.timer.targetWaterNowG);
    const isNonScaleBatch =
      NON_SCALE_METHODS.has(vm.activeMethodId) && vm.activeMethodId !== 'espresso';
    pacePillEl.classList.toggle('kp-hidden', !coach.showTelemetry);
    paceWeightsEl.textContent = isNonScaleBatch
      ? coach.tone === 'done'
        ? 'Ready'
        : coach.stepTargetG > 0
          ? `${coach.stepTargetG} g batch`
          : vm.activeMethodId === 'cold'
            ? 'Steeping'
            : vm.activeMethodId === 'drip'
              ? 'Brewing'
              : 'On heat'
      : coach.tone === 'done'
        ? `${pouredRound} g`
        : isPreview && activeStep
          ? activeStep.pourWaterG > 0
            ? `+${Math.round(activeStep.pourWaterG)} g → ${coach.stepTargetG} g`
            : `Target ${coach.stepTargetG} g`
          : coach.waterLeftG > 0
            ? `${pouredRound} g / ${coach.stepTargetG} g${coach.flowRateGps > 0 ? ` · ~${coach.flowRateGps.toFixed(1)} g/s` : ''}`
            : `${pouredRound} g / ${coach.stepTargetG} g`;
    const arcCircumference = 97.4;
    paceArcEl.setAttribute(
      'stroke-dashoffset',
      (arcCircumference * (1 - coach.stepProgressPct / 100)).toFixed(1),
    );
    paceSecEl.textContent = coach.tone === 'done' ? 'OK' : `${coach.stepRemainingS}s`;
  };

  const update = (vm: UiViewModel): void => {
    latestVm = vm;
    if (!sentInitialAutoCam) {
      sentInitialAutoCam = true;
      actions.onSetCameraPreset?.('auto');
    }
    const coffee = vm.coffees.find((c) => c.id === vm.activeCoffeeId);
    const method = vm.brewMethods.find((m) => m.id === vm.activeMethodId);
    const recipe = vm.activeRecipe;

    const thirdCamLabel = CLOSEUP_CAMERA_METHODS.has(vm.activeMethodId) ? 'Close' : 'Scale';
    if (scaleCamBtn.textContent !== thirdCamLabel) {
      scaleCamBtn.textContent = thirdCamLabel;
    }

    if (lastSoundState !== vm.soundMode) {
      lastSoundState = vm.soundMode;
      root.querySelectorAll<HTMLElement>('[data-sound-mode]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.soundMode === vm.soundMode ? 'true' : 'false');
      });
    }

    const activeTitle = coffee ? coffee.name : 'Brew Studio';
    coffeeNameEl.textContent = activeTitle;
    studioSwitchBtn.setAttribute('aria-label', `${activeTitle}: switch active coffee`);
    studioSubEl.textContent = coffee
      ? `${coffee.roaster ? `${coffee.roaster} · ` : ''}${method?.shortName ?? vm.activeMethodId}`
      : `${method?.name ?? vm.activeMethodId}`;
    brewLearningDrawer.update(vm.learningCards);
    studioEditBtn.classList.toggle('kp-hidden', !coffee || !onEditCoffee);
    coffeePicker.update(vm.coffees, vm.tastings, vm.activeCoffeeId);

    const totalTimeS = recipe?.totalTimeS ?? 180;
    const totalWaterG = recipe?.waterG ?? vm.targetWaterG;
    const isIcedHotPour = Boolean(
      recipe &&
        (recipe.techniqueId === 'flash' || recipe.techniqueId === 'iceafter') &&
        recipe.iceG > 0,
    );
    const pct = Math.max(
      0,
      Math.min(100, Math.round((vm.timer.elapsedS / Math.max(1, totalTimeS)) * 100)),
    );

    timerClockEl.textContent = formatTimer(vm.timer.elapsedS);
    // BT-061 & BT-071: For BOTH Flash Iced and Iced After, display hot-water pour target + ice caption!
    if (isIcedHotPour && recipe) {
      const iceWhere = recipe.techniqueId === 'flash' ? 'in server' : 'after brew';
      timerScaleEl.textContent = `${Math.round(vm.timer.targetWaterNowG)} g / ${Math.round(recipe.hotWaterG)} g hot`;
      timerTotalEl.textContent = `Target ${formatBrewDuration(totalTimeS)} · +${Math.round(recipe.iceG)}g ice ${iceWhere}`;
    } else {
      timerScaleEl.textContent = `${Math.round(vm.timer.targetWaterNowG)} g / ${Math.round(totalWaterG)} g`;
      timerTotalEl.textContent = `Target ${formatBrewDuration(totalTimeS)}`;
    }
    timerBarEl.style.width = `${pct}%`;
    timerBarWrapEl.setAttribute('aria-valuenow', String(pct));

    const steps = recipe?.steps ?? [];
    if (vm.previewStepIndex !== lastVmPreviewProp) {
      lastVmPreviewProp = vm.previewStepIndex;
      if (vm.previewStepIndex !== undefined) {
        localPreviewStepIndex = vm.previewStepIndex;
      }
    }
    if (vm.timer.running && localPreviewStepIndex !== null) {
      localPreviewStepIndex = null;
    }
    const effectivePreviewIdx =
      !vm.timer.running &&
      typeof localPreviewStepIndex === 'number' &&
      localPreviewStepIndex >= 0 &&
      localPreviewStepIndex < steps.length
        ? localPreviewStepIndex
        : null;
    const isPreviewingStep = effectivePreviewIdx !== null && !vm.timer.running;
    const previewStep = isPreviewingStep ? steps[effectivePreviewIdx] : undefined;
    const activeStep = steps[vm.timer.currentStepIndex] ?? steps[0];
    const coachStep = previewStep ?? activeStep;
    const isComplete = vm.timer.completed || vm.scene3d.phase === 'complete';

    // BT-176: Interactive 3D Step Motion Preview Scrubber Strip (patches aria-pressed IN PLACE!)
    stepScrubberEl.classList.toggle('kp-hidden', steps.length === 0);
    if (steps.length > 0) {
      const scrubberLabels = buildDisambiguatedScrubberLabels(steps, vm.activeMethodId);
      const structureKey = `${vm.activeMethodId}|${recipe?.techniqueId ?? ''}|${scrubberLabels.join('~')}`;
      if (structureKey !== lastScrubberStructureKey) {
        lastScrubberStructureKey = structureKey;
        scrubberRailEl.innerHTML = scrubberLabels
          .map(
            (pillLabel, idx) => `
              <button type="button" class="bt-step-scrubber__btn" data-preview-step="${idx}" aria-pressed="false">
                <span class="bt-tnum">${escapeHtml(pillLabel)}</span>
              </button>
            `,
          )
          .join('');
      }
      scrubberRailEl.querySelectorAll<HTMLButtonElement>('[data-preview-step]').forEach((btn, idx) => {
        const pressed = isPreviewingStep
          ? idx === effectivePreviewIdx
          : vm.timer.running && idx === vm.timer.currentStepIndex;
        const liveRunning = vm.timer.running && idx === vm.timer.currentStepIndex;
        btn.setAttribute('aria-pressed', pressed ? 'true' : 'false');
        btn.classList.toggle('is-live-step', liveRunning);
      });
      if (isPreviewingStep && previewStep) {
        scrubberNoteEl.classList.remove('kp-hidden');
        scrubberNoteEl.innerHTML = `
          <span class="bt-step-scrubber__note-copy bt-tnum"><strong>Preview Step ${effectivePreviewIdx + 1} (${formatTimer(previewStep.startTimeS)}–${formatTimer(previewStep.endTimeS)}):</strong> ${escapeHtml(previewStep.instruction)}</span>
          <button type="button" class="bt-step-scrubber__exit" data-preview-step-exit="1" aria-label="Exit step motion preview">Done</button>
        `;
      } else {
        scrubberNoteEl.classList.add('kp-hidden');
        scrubberNoteEl.innerHTML = '';
      }
    }
    const isPaperPercolation = PAPER_PERCOLATION_METHODS.has(String(vm.activeMethodId));
    const isPressureMachine = PRESSURE_ESPRESSO_METHODS.has(String(vm.activeMethodId));
    const isMachineSeq = MACHINE_SEQUENCE_METHODS.has(String(vm.activeMethodId));
    const showRescueBtn = !isComplete && (isPaperPercolation || isPressureMachine);
    const rescueActive =
      showRescueBtn &&
      (typeof vm.stallRescueActive === 'boolean' ? vm.stallRescueActive : localStallRescue);
    const effectiveRescuePlan: MidBrewStallRescuePlan | null = rescueActive
      ? isPressureMachine
        ? {
            headline:
              String(vm.activeMethodId) === 'philips5500'
                ? 'Philips 5500 Fast / Sour Shot Fix'
                : 'Espresso Fast / Sour Shot Fix',
            immediateAction:
              String(vm.activeMethodId) === 'philips5500'
                ? 'Turn ceramic hopper 1 step finer ONLY while grinding (let SAS settle 3 to 5 shots) and bump Aroma Strength +1 bean.'
                : 'Grind finer by 1 to 2 clicks or increase dose +0.5g to slow the stream into a 26 to 32s syrupy pull.',
            cutoffTimeS: 32,
            hotBypassTopUpG: 0,
            nextBrewGrindDeltaUm: -30,
            queuedSymptom: 'sour',
          }
        : (vm.stallRescuePlan ?? {
            headline: 'Mid-Brew Stall Rescue Active',
            immediateAction:
              'Skip remaining swirls, pour gently dead-center, and lift the dripper at target +25s so bitter fines stay out of your mug.',
            cutoffTimeS: (recipe?.totalTimeS ?? 180) + 25,
            hotBypassTopUpG: 15,
            nextBrewGrindDeltaUm: 45,
            queuedSymptom: 'choked',
          })
      : null;

    rescueLabelEl.textContent = isPressureMachine ? 'Shot Sour / Fast?' : 'Stalling?';
    stallRescueBtn.setAttribute('aria-pressed', rescueActive ? 'true' : 'false');
    stallRescueBtn.classList.toggle('is-active', rescueActive);
    stallRescueBtn.classList.toggle('kp-hidden', !showRescueBtn);

    recipeHeadingEl.textContent = isMachineSeq
      ? 'Machine Extraction Sequence'
      : 'Recipe & Pour Schedule';
    recipeRatioEl.classList.toggle('kp-hidden', String(vm.activeMethodId) === 'philips5500');

    // BT-170: 1-Tap Wet-Hand BLE Pill in header + 1-Tap Tare on main card when scale is live
    const hwTop = vm.hardware;
    const isXbTop = String(vm.activeMethodId) === 'xbloom';
    const isPhTop = String(vm.activeMethodId) === 'philips5500';
    const scaleLive = Boolean(hwTop?.scaleConnected || hwTop?.scaleDryRunActive);
    blePillBtn.classList.toggle('kp-hidden', isPhTop);
    if (isXbTop) {
      const xbConn = hwTop?.xbloomConnectionState === 'connected';
      blePillLabelEl.textContent = xbConn ? 'xBloom Live' : 'Connect xBloom';
      blePillBtn.classList.toggle('is-live', xbConn);
      quickTareBtn.classList.add('kp-hidden');
    } else if (!isPhTop) {
      const liveW =
        typeof hwTop?.liveScaleWeightG === 'number' ? hwTop.liveScaleWeightG.toFixed(1) : '0.0';
      blePillLabelEl.textContent = scaleLive ? `Scale: ${liveW}g · Tare` : 'BLE Scale';
      blePillBtn.classList.toggle('is-live', scaleLive);
      quickTareBtn.classList.toggle('kp-hidden', !scaleLive || isComplete);
    }

    if (rescueActive && effectiveRescuePlan) {
      stallBannerEl.classList.remove('kp-hidden');
      const bypassBit =
        effectiveRescuePlan.hotBypassTopUpG > 0
          ? ` · Top with +${Math.round(effectiveRescuePlan.hotBypassTopUpG)}g hot bypass water if intense`
          : '';
      stallBannerEl.innerHTML = `
        <div class="bt-stall-rescue-banner__head">
          <strong>${escapeHtml(effectiveRescuePlan.headline)}</strong>
          <span class="bt-tnum">${isPressureMachine ? `Target ${formatTimer(effectiveRescuePlan.cutoffTimeS)}` : `Lift at ${formatTimer(effectiveRescuePlan.cutoffTimeS)}`}</span>
        </div>
        <p>${escapeHtml(effectiveRescuePlan.immediateAction)}${escapeHtml(bypassBit)}</p>
        <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-stall-finish-fix="1">
          <span>${isPressureMachine ? 'Taste & Queue Finer Fix' : 'Finish & Queue Coarser Fix'}</span>
        </button>
      `;
    } else {
      stallBannerEl.classList.add('kp-hidden');
      stallBannerEl.innerHTML = '';
    }

    syncStageCoachHud(
      vm,
      method?.shortName ?? vm.activeMethodId,
      coachStep,
      isComplete,
      rescueActive,
      isPreviewingStep,
    );
    if (isComplete) {
      timerStepLabelEl.textContent = 'Brew complete · Ready to taste';
      timerInstructionEl.textContent = 'Swirl gently, let it cool a moment, and tap Done · Taste & Fix to dial in.';
    } else if (rescueActive && effectiveRescuePlan) {
      const stepNumber = activeStep ? Math.max(0, steps.indexOf(activeStep)) + 1 : 1;
      timerStepLabelEl.textContent = `Step ${stepNumber}/${Math.max(1, steps.length)} · Stall Rescue`;
      timerInstructionEl.textContent = effectiveRescuePlan.immediateAction;
      coachSubEl.textContent = 'Stall rescue: Skip swirls, pour gently dead-center';
    } else if (activeStep) {
      const stepNumber = Math.max(0, steps.indexOf(activeStep)) + 1;
      timerStepLabelEl.textContent = `Step ${stepNumber}/${steps.length} · ${activeStep.label}`;
      timerInstructionEl.textContent = activeStep.instruction;
    } else {
      timerStepLabelEl.textContent = 'Ready to pour';
      timerInstructionEl.textContent = 'Press Start Pour when your kettle hits target temp.';
    }

    timerNextBtn.disabled = isComplete;
    timerNextBtn.setAttribute('aria-disabled', isComplete ? 'true' : 'false');
    timerNextBtn.classList.toggle('kp-hidden', isComplete);
    // BT-079: Hide redundant "Done · Cup" when Complete state already promotes "Cup This Brew"
    finishToCupBtn.classList.toggle('kp-hidden', isComplete);
    timerBarEl.classList.toggle('kp-meter__fill--matcha', isComplete);
    studioControlsEl.classList.toggle('bt-studio-controls--complete', isComplete);
    renderCoolingClock(vm, isComplete);

    // BT-051, BT-071 & BT-183: Track method|complete|running|elapsed>0 so primary CTA matches brewer verb!
    const toggleKey = `${vm.activeMethodId}|${isComplete ? 1 : 0}|${vm.timer.running ? 1 : 0}|${vm.timer.elapsedS > 0 ? 1 : 0}`;
    if (lastToggleKey !== toggleKey) {
      lastToggleKey = toggleKey;
      timerResetLabelEl.classList.toggle('kp-hidden', !isComplete);
      timerResetBtn.setAttribute('aria-label', isComplete ? 'Brew Again' : 'Reset timer');
      timerResetBtn.title = isComplete ? 'Brew Again' : 'Reset timer';
      timerToggleBtn.classList.toggle('bt-btn--sprout', isComplete);
      timerToggleBtn.classList.toggle('bt-btn--terracotta', !isComplete);
      if (isComplete) {
        timerToggleIconEl.innerHTML = renderUiIcon('cuppingSpoon', { size: 20 });
        timerToggleLabelEl.textContent = 'Done · Taste & Fix →';
      } else {
        timerToggleIconEl.innerHTML = renderUiIcon(vm.timer.running ? 'pause' : 'play', { size: 20 });
        timerToggleLabelEl.textContent = vm.timer.running
          ? 'Pause'
          : vm.timer.elapsedS > 0
            ? 'Resume'
            : getMethodStartLabel(vm.activeMethodId);
      }
    }

    if (recipe) {
      // BT-173: Causal Proof Strip ("Why This Recipe Fits [Bean Name]") — crisp whole-word chips
      const proofItems =
        vm.beanRecipeProof && vm.beanRecipeProof.length > 0
          ? vm.beanRecipeProof.slice(0, 4).map((p) => {
              const rawClean = p.factor
                .replace(/\s*[·•-]\s*unknown\b/gi, '')
                .replace(/\s*·[^)]*\)/g, ')')
                .split('·')[0]
                .trim();
              const cleanFactor =
                rawClean.includes('(') && !rawClean.includes(')') ? `${rawClean})` : rawClean;
              const doseWaterPair = p.effect.match(/(\d+(?:\.\d+)?g)\s*(?:coffee)?\s*(?:to|:)\s*(\d+g)/i);
              const shortVal =
                (doseWaterPair ? `${doseWaterPair[1]} : ${doseWaterPair[2]}` : null) ??
                p.effect.match(/\b(\d{3}°[FC]|Click\s+[\d.]+|\d+\s*µm|\d+s\s+bloom|1:[\d.]+)/i)?.[1] ??
                compactWholeWords(p.effect, 3);
              return { label: cleanFactor, value: shortVal };
            })
          : [
              {
                label: coffee?.roastLevel ? `${coffee.roastLevel.replace('_', ' ')}` : 'Roast',
                value: formatTemp(recipe.tempF, recipe.tempC, vm.tempUnit),
              },
              {
                label: coffee?.process && coffee.process !== 'unknown' ? coffee.process : 'Grind',
                value: recipe.grinderSettingLabel,
              },
              {
                label: 'Bloom',
                value: `${Math.round(recipe.steps[0]?.endTimeS ?? 40)}s`,
              },
              {
                label: method?.shortName ?? vm.activeMethodId,
                value: formatRatio(recipe.ratio),
              },
            ];
      brewProofEl.classList.remove('kp-hidden');
      brewProofEl.innerHTML = `
        <span class="bt-recipe-proof-strip__title">Why this fits ${escapeHtml(coffee?.name || 'your beans')}:</span>
        <div class="bt-recipe-proof-strip__chips bt-tnum">
          ${proofItems
            .map(
              (item) =>
                `<span class="bt-recipe-proof-chip"><strong>${escapeHtml(item.label)}</strong> &rarr; ${escapeHtml(item.value)}</span>`,
            )
            .join('')}
        </div>
      `;
      recipeRatioEl.textContent = formatRatio(recipe.ratio);
      recDoseEl.textContent = `${recipe.doseG.toFixed(1)} g`;
      recWaterEl.textContent =
        recipe.iceG > 0
          ? `${Math.round(recipe.hotWaterG)}g + ${Math.round(recipe.iceG)}g ice`
          : `${Math.round(recipe.waterG)} g`;
      recTempEl.textContent = `${formatTemp(recipe.tempF, recipe.tempC, vm.tempUnit)}${recipe.wasBoilCapped ? ' (Alt)' : ''}`;
      const hasUmInLabel = /µm|um\b/i.test(recipe.grinderSettingLabel);
      const effectiveUm = Math.round(
        typeof recipe.predictedOpticalD50Um === 'number' &&
          Number.isFinite(recipe.predictedOpticalD50Um)
          ? recipe.predictedOpticalD50Um
          : recipe.grindUm,
      );
      const umUnit =
        typeof recipe.predictedOpticalD50Um === 'number' &&
        Number.isFinite(recipe.predictedOpticalD50Um)
          ? 'µm D50'
          : 'µm';
      recGrindEl.textContent =
        vm.experienceLevel === 'expert' && !hasUmInLabel
          ? `${recipe.grinderSettingLabel} · ${effectiveUm} ${umUnit}`
          : recipe.grinderSettingLabel;
      recGrindAnalogyEl.textContent = formatGrindTextureAnalogy(
        effectiveUm,
        recipe.grindTextureAnalogy,
      );

      const isAutomated =
        String(vm.activeMethodId) === 'xbloom' || String(vm.activeMethodId) === 'philips5500';
      const kf = isAutomated ? null : (recipe as BrewRecipe & { kettleFill?: KettleFillInfo | null }).kettleFill;
      const showPrepKettle = Boolean(kf && kf.applicable && !vm.timer.running && vm.timer.elapsedS === 0);
      if (showPrepKettle && kf) {
        cockpitKettlePrepEl.classList.remove('kp-hidden');
        cockpitKettlePrepEl.innerHTML = `<span>Fill Kettle: ${Math.round(kf.recommendedFillG)} g</span><span class="bt-cockpit-kettle-prep__sub">incl. ~${Math.round(kf.evapLossG)}g evap + ${Math.round(kf.pourBufferG)}g buffer</span>`;
      } else {
        cockpitKettlePrepEl.classList.add('kp-hidden');
      }
      if (kf && kf.applicable) {
        recKettleFillEl.classList.remove('kp-hidden');
        recKettleFillEl.innerHTML = `
          <span class="bt-kettle-fill-strip__icon">${renderUiIcon('brewer', { size: 20 })}</span>
          <div class="bt-kettle-fill-strip__body">
            <span class="bt-kettle-fill-strip__title bt-tnum">Fill Kettle: ${Math.round(kf.recommendedFillG)} g</span>
            <span class="bt-kettle-fill-strip__detail bt-tnum">Includes ~${Math.round(kf.evapLossG)}g boil-off + ${Math.round(kf.pourBufferG)}g pour buffer${kf.filterRinseG > 0 ? ` · ${Math.round(kf.withRinseFillG)}g w/ rinse` : ''}</span>
          </div>
        `;
      } else {
        recKettleFillEl.classList.add('kp-hidden');
        recKettleFillEl.innerHTML = '';
      }

      if (vm.experienceLevel === 'expert' || recipe.adaptedFromHistory.applied) {
        const eyBasisText =
          recipe.eyBasisLabel || (recipe.eyBasis === 'liang' ? 'Liang Total-Water' : 'Cup Beverage');
        recLabRowEl.classList.remove('kp-hidden');
        recLabRowEl.innerHTML = `
          ${
            vm.experienceLevel === 'expert'
              ? `<span class="kp-ticket kp-tnum">EY ${recipe.predictedEyPct.toFixed(1)}% (${escapeHtml(eyBasisText)})</span>
                 <span class="kp-hint" aria-hidden="true">&middot;</span>
                 <span class="kp-ticket kp-tnum">TDS ${recipe.predictedTdsPct.toFixed(2)}%</span>
                 <span class="kp-hint" aria-hidden="true">&middot;</span>
                 <span class="kp-ticket kp-tnum">Yield ~${Math.round(recipe.expectedYieldG)} g</span>
                 ${
                   typeof recipe.predictedSlurryTempF === 'number' &&
                   typeof recipe.predictedSlurryTempC === 'number'
                     ? `<span class="kp-hint" aria-hidden="true">&middot;</span><span class="kp-ticket kp-tnum">Slurry ~${formatTemp(recipe.predictedSlurryTempF, recipe.predictedSlurryTempC, vm.tempUnit)}</span>`
                     : ''
                 }`
              : ''
          }
          ${
            recipe.adaptedFromHistory.applied
              ? `<span class="kp-ticket kp-ticket--matcha">${escapeHtml(recipe.adaptedFromHistory.summary)}</span>`
              : ''
          }
        `;
      } else {
        recLabRowEl.classList.add('kp-hidden');
      }

      // BT-051: Include recipe dose/temp/grind/totalTime + step contents so Apply & Brew Next Try refreshes live!
      const stepsSig = steps
        .map((s) => `${s.startTimeS}:${Math.round(s.cumulativeWaterG)}:${s.instruction}`)
        .join('~');
      const stepsKey = `${recipe.methodId}|${recipe.techniqueId}|${recipe.doseG}|${recipe.waterG}|${recipe.tempF}|${recipe.grindUm}|${recipe.totalTimeS}|${vm.timer.currentStepIndex}|${stepsSig}`;
      if (stepsKey !== lastStepsKey) {
        lastStepsKey = stepsKey;
        recStepsEl.innerHTML = steps
          .map((s, idx) => {
            const stateClass =
              idx === vm.timer.currentStepIndex
                ? 'bt-step-item--active'
                : idx < vm.timer.currentStepIndex
                  ? 'bt-step-item--done'
                  : '';
            return `
              <div class="bt-step-item ${stateClass}">
                <span class="kp-tnum">${formatTimer(s.startTimeS)}</span>
                <span><strong>${escapeHtml(s.label)}:</strong> ${escapeHtml(s.instruction)}</span>
                <span class="kp-tnum" style="font-weight:700;">${Math.round(s.cumulativeWaterG)}g</span>
              </div>
            `;
          })
          .join('');
      }

      // BT-069: Visibly render grinder/method warnings inside Recipe card & Why drawer
      if (recipe.warnings.length > 0) {
        recWarningsEl.classList.remove('kp-hidden');
        recWarningsEl.innerHTML = recipe.warnings
          .map((w) => `<div class="bt-warning-strip"><strong>Heads up:</strong> ${escapeHtml(w)}</div>`)
          .join('');
      } else {
        recWarningsEl.classList.add('kp-hidden');
        recWarningsEl.innerHTML = '';
      }

      const reasonsKey = `${recipe.methodId}|${recipe.grindUm}|${recipe.tempF}|${recipe.effectiveFilterMedium ?? ''}|${recipe.agitationLevel ?? ''}|${recipe.flavorGoalSummary ?? ''}|${recipe.reasons.length}|${recipe.warnings.join('|')}`;
      if (reasonsKey !== lastReasonsKey) {
        lastReasonsKey = reasonsKey;
        const whyWarningsHtml =
          recipe.warnings.length > 0
            ? `<div class="bt-warning-list" role="note">${recipe.warnings
                .map(
                  (w) =>
                    `<div class="bt-warning-strip"><strong>Heads up:</strong> ${escapeHtml(w)}</div>`,
                )
                .join('')}</div>`
            : '';
        const agitationText = recipe.agitationLevel
          ? recipe.agitationLevel[0].toUpperCase() + recipe.agitationLevel.slice(1)
          : '';
        const flavorSummaryHtml =
          recipe.flavorGoalSummary || agitationText
            ? `<div class="kp-band bt-stack bt-stack--sm">
                <div class="bt-row bt-row--between">
                  <strong>Extraction Goal &amp; Agitation</strong>
                  ${agitationText ? `<span class="kp-ticket">Agitation: ${escapeHtml(agitationText)}</span>` : ''}
                </div>
                ${recipe.flavorGoalSummary ? `<p class="kp-hint">${escapeHtml(recipe.flavorGoalSummary)}</p>` : ''}
              </div>`
            : '';
        whyBody.innerHTML =
          whyWarningsHtml +
          flavorSummaryHtml +
          (recipe.reasons.length === 0
            ? '<p class="kp-hint">Balanced baseline recipe tuned for your bean and brewer.</p>'
            : recipe.reasons
                .map((reason) => {
                  const badge = evidenceBadgeMeta(reason.evidenceTier);
                  return `
                    <div class="kp-band bt-stack bt-stack--sm">
                      <div class="bt-row bt-row--between">
                        <strong>${escapeHtml(reason.factor)}: ${escapeHtml(reason.summary)}</strong>
                        <span class="kp-ticket ${badge.ticketClass}">${badge.label}</span>
                      </div>
                      <p class="kp-hint">${escapeHtml(reason.detail)}</p>
                    </div>
                  `;
                })
                .join(''));
      }

      const chartKey = `${recipe.predictedEyPct.toFixed(2)}|${recipe.predictedTdsPct.toFixed(3)}|${recipe.extractionZone}|${recipe.strengthZone}`;
      if (chartKey !== lastChartKey) {
        lastChartKey = chartKey;
        scaChartHost.innerHTML = renderScaControlChartSvg(recipe);
        const zoneSummary =
          recipe.extractionZone === 'balanced' && recipe.strengthZone === 'balanced'
            ? 'Zone: Ideal Balance'
            : `Extraction: ${recipe.extractionZone} · Strength: ${recipe.strengthZone}`;
        chartCaption.textContent = `Predicted EY ${recipe.predictedEyPct.toFixed(1)}% · TDS ${recipe.predictedTdsPct.toFixed(2)}% · ${zoneSummary}`;
      }
    }

    // Sprint 14: Populate Tries & Diffs ({N}) drawer on #/brew with 1-tap Load & Brew This Exact Try
    const shelfBag = vm.shelfBags?.find(
      (s) => coffee && (s.bag.id === coffee.id || s.bag.coffeeId === coffee.coffeeId),
    );
    const tryEntries = shelfBag?.tryHistory ?? [];
    const fallbackTastings =
      tryEntries.length === 0 && coffee
        ? vm.tastings.filter(
            (t) =>
              t.coffeeId === coffee.id ||
              t.coffeeId === coffee.coffeeId ||
              (coffee.legacyCoffeeIds ?? []).includes(t.coffeeId),
          )
        : [];
    const totalTries = tryEntries.length > 0 ? tryEntries.length : fallbackTastings.length;
    const soundLabel =
      vm.soundMode === 'voice' ? 'Voice' : vm.soundMode === 'off' ? 'Silent' : 'Chime';
    const extrasTitle =
      totalTries > 0
        ? `Audio (${soundLabel}), Scale & Tries (${totalTries})`
        : `Audio (${soundLabel}), Scale & Tries`;
    if (extrasHeadingEl.textContent !== extrasTitle) {
      extrasHeadingEl.textContent = extrasTitle;
    }
    const triesKey = `${coffee?.id ?? ''}|${totalTries}|${tryEntries.map((e) => `${e.tastingId}:${e.ratingStars}`).join(',')}`;
    if (triesKey !== lastTriesKey) {
      lastTriesKey = triesKey;
      triesHeadingEl.textContent = `Tries & Diffs (${totalTries})`;
      if (totalTries === 0) {
        triesBodyEl.innerHTML =
          '<p class="kp-hint">No past tries logged for this coffee yet. Rate your cup after brewing to build Try #1 -> #3 diffs.</p>';
      } else if (tryEntries.length > 0) {
        triesBodyEl.innerHTML = [...tryEntries]
          .reverse()
          .slice(0, 8)
          .map((entry) => {
            const specs = [entry.methodName, entry.grindLabel, entry.tempLabel, entry.ratioLabel]
              .filter(Boolean)
              .join(' · ');
            return `
              <div class="bt-shelf-try-row">
                <div class="bt-shelf-try-row__top bt-tnum">
                  <strong>Try #${entry.tryNumber}</strong>
                  <span class="kp-hint">${escapeHtml(entry.dateLabel)}</span>
                  ${
                    entry.ratingStars > 0
                      ? `<span class="bt-shelf-try-stars">${renderUiIcon('starFilled', { size: 12 })} ${entry.ratingStars.toFixed(1)}</span>`
                      : ''
                  }
                </div>
                ${specs ? `<div class="bt-shelf-try-row__specs bt-tnum">${escapeHtml(specs)}</div>` : ''}
                ${entry.deltaFromPrevLabel ? `<div class="bt-shelf-try-delta bt-tnum">${escapeHtml(entry.deltaFromPrevLabel)}</div>` : ''}
                ${entry.summaryNotes ? `<p class="bt-shelf-try-notes">${escapeHtml(entry.summaryNotes)}</p>` : ''}
                <div class="bt-shelf-try-row__foot">
                  <button type="button" class="bt-shelf-load-try-btn" data-brew-load-try="${escapeHtml(entry.tastingId)}">
                    <span>Load &amp; Brew This Exact Try &rarr;</span>
                  </button>
                </div>
              </div>
            `;
          })
          .join('');
      } else {
        triesBodyEl.innerHTML = [...fallbackTastings]
          .reverse()
          .slice(0, 8)
          .map((t, revIdx) => {
            const tryNum = fallbackTastings.length - revIdx;
            const stars = typeof t.quick.ratingStars === 'number' ? t.quick.ratingStars : 0;
            const specs = [
              t.brew.methodRaw || t.brew.methodId,
              t.brew.grindSetting,
              typeof t.brew.tempF === 'number'
                ? formatTemp(t.brew.tempF, t.brew.tempC ?? ((t.brew.tempF - 32) * 5) / 9, vm.tempUnit)
                : '',
            ]
              .filter(Boolean)
              .join(' · ');
            return `
              <div class="bt-shelf-try-row">
                <div class="bt-shelf-try-row__top bt-tnum">
                  <strong>Try #${tryNum}</strong>
                  <span class="kp-hint">${escapeHtml(t.cuppingDate || t.savedAt.slice(0, 10))}</span>
                  ${stars > 0 ? `<span class="bt-shelf-try-stars">${renderUiIcon('starFilled', { size: 12 })} ${stars.toFixed(1)}</span>` : ''}
                </div>
                ${specs ? `<div class="bt-shelf-try-row__specs bt-tnum">${escapeHtml(specs)}</div>` : ''}
                <div class="bt-shelf-try-row__foot">
                  <button type="button" class="bt-shelf-load-try-btn" data-brew-load-try="${escapeHtml(t.id)}">
                    <span>Load &amp; Brew This Exact Try &rarr;</span>
                  </button>
                </div>
              </div>
            `;
          })
          .join('');
      }
    }

    // Render Sprint 11/14 Live Hardware Strip: xBloom stays directly visible; BLE Scale sits inside Audio, Scale & Tries
    const hw = vm.hardware;
    const isXbloom = String(vm.activeMethodId) === 'xbloom';
    const isPhilips = String(vm.activeMethodId) === 'philips5500';
    const isWeighed =
      !isPhilips && (!NON_SCALE_METHODS.has(String(vm.activeMethodId)) || vm.activeMethodId === 'espresso');
    xbloomLiveStripEl.classList.toggle('kp-hidden', !isXbloom);
    hwStripEl.classList.toggle('kp-hidden', isXbloom || !isWeighed);
    hwStripEl.classList.remove('bt-brew-hw-strip--xbloom');
    if (isXbloom) {
      const phase = (hw?.xbloomMachinePhase ?? 'idle').toUpperCase();
      const dry = Boolean(hw?.xbloomDryRunActive);
      const conn = hw?.xbloomConnectionState === 'connected';
      const running = phase === 'GRINDING' || phase === 'HEATING' || phase === 'POURING';
      const totalSteps = hw?.activeXBloomCard?.pours.length ?? vm.activeRecipe?.steps.length ?? 0;
      const stepNum = hw?.xbloomActivePourStep ?? 0;
      const tempTxt = typeof hw?.xbloomLiveTempC === 'number' ? `${Math.round(hw.xbloomLiveTempC)}°C` : '--°C';
      const wtTxt = typeof hw?.xbloomLiveWeightG === 'number' ? `${hw.xbloomLiveWeightG.toFixed(1)} g` : '-- g';
      const stepTxt = stepNum > 0 && totalSteps > 0 ? ` · Pour ${stepNum}/${totalSteps}` : '';
      const sig = `xb|${phase}|${dry}|${conn}|${tempTxt}|${wtTxt}|${stepTxt}`;
      if (xbloomLiveStripEl.dataset.hwSig !== sig) {
        xbloomLiveStripEl.dataset.hwSig = sig;
        xbloomLiveStripEl.innerHTML = `
          <div class="bt-brew-hw-strip__head">
            <span class="bt-brew-hw-strip__title">
              ${renderUiIcon('brewerXbloom', { size: 16 })}
              <span>xBloom Live · ${escapeHtml(phase)}</span>
            </span>
            ${dry ? '<span class="bt-xbloom-sim-stamp">SIMULATED BENCH</span>' : ''}
          </div>
          <div class="bt-brew-hw-strip__readout bt-tnum">${escapeHtml(tempTxt)} &middot; ${escapeHtml(wtTxt)}${escapeHtml(stepTxt)}</div>
          <div class="bt-brew-hw-strip__actions">
            <button type="button" id="bt-brew-xbloom-connect" class="bt-btn bt-btn--compact bt-btn--clay" data-brew-xb-connect="1">
              ${renderUiIcon('bluetoothWave', { size: 15 })}
              <span>${conn ? 'Disconnect' : 'Connect BLE'}</span>
            </button>
            <button type="button" id="bt-brew-xbloom-start" class="bt-btn bt-btn--compact bt-btn--terracotta" data-brew-xb-start="1">
              <span>${running ? 'Stop xBloom' : 'Start on xBloom'}</span>
            </button>
            <button type="button" id="bt-brew-xbloom-dryrun" class="bt-xbloom-ghost-btn" data-brew-xb-dryrun="1" aria-pressed="${dry ? 'true' : 'false'}">
              <span>Dry-Run Bench</span>
            </button>
          </div>
        `;
      }
    } else if (isWeighed) {
      const sConn = Boolean(hw?.scaleConnected);
      const sDry = Boolean(hw?.scaleDryRunActive);
      const wt = typeof hw?.liveScaleWeightG === 'number' ? `${hw.liveScaleWeightG.toFixed(1)} g` : '0.0 g';
      const fl = typeof hw?.liveScaleFlowGps === 'number' ? `${hw.liveScaleFlowGps.toFixed(1)} g/s` : '0.0 g/s';
      const name = hw?.scaleDeviceName || 'BLE Scale';
      const sig = `sc|${sConn}|${sDry}|${wt}|${fl}|${name}`;
      if (hwStripEl.dataset.hwSig !== sig) {
        hwStripEl.dataset.hwSig = sig;
        hwStripEl.innerHTML = `
          <div class="bt-brew-hw-strip__head">
            <span class="bt-brew-hw-strip__title">
              ${renderUiIcon('scale', { size: 16 })}
              <span>${escapeHtml(sConn || sDry ? name : 'BLE Scale')}</span>
            </span>
            ${sDry ? '<span class="bt-xbloom-sim-stamp">SIMULATED</span>' : ''}
            <span class="bt-brew-hw-strip__readout bt-tnum">${escapeHtml(wt)} &middot; ${escapeHtml(fl)}</span>
          </div>
          <div class="bt-brew-hw-strip__actions">
            <button type="button" id="bt-brew-connect-scale" class="bt-btn bt-btn--compact bt-btn--clay" data-brew-scale-connect="1">
              ${renderUiIcon('bluetoothWave', { size: 15 })}
              <span>${sConn ? 'Scale Connected' : 'Connect Scale'}</span>
            </button>
            <button type="button" id="bt-brew-dryrun-scale" class="bt-btn bt-btn--compact bt-btn--mist" data-brew-scale-dryrun="1" aria-pressed="${sDry ? 'true' : 'false'}">
              <span>Dry-Run Scale</span>
            </button>
            <button type="button" id="bt-brew-tare-scale" class="bt-btn bt-btn--compact bt-btn--mist" data-brew-scale-tare="1">
              <span>Tare</span>
            </button>
          </div>
        `;
      }
    }
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-brew-ble-pill]')) {
      const isXb = String(latestVm?.activeMethodId) === 'xbloom';
      if (isXb) {
        if (latestVm?.hardware?.xbloomConnectionState === 'connected') {
          void actions.onDisconnectXBloomBle?.();
        } else {
          void actions.onConnectXBloomBle?.();
        }
      } else if (latestVm?.hardware?.scaleConnected || latestVm?.hardware?.scaleDryRunActive) {
        void actions.onTareBleScale?.();
      } else {
        void actions.onConnectBleScale?.();
      }
      return;
    }

    if (target.closest('[data-studio-switch-coffee]')) {
      ev.stopPropagation();
      coffeePicker.open();
      return;
    }

    if (target.closest('[data-studio-edit-coffee]') && latestVm && onEditCoffee) {
      const coffee = latestVm.coffees.find((c) => c.id === latestVm?.activeCoffeeId);
      if (coffee) onEditCoffee(coffee);
      return;
    }

    if (target.closest('[data-studio-gear]')) {
      actions.onNavigate('gear');
      return;
    }

    const previewStepBtn = target.closest<HTMLElement>('[data-preview-step]');
    if (previewStepBtn && previewStepBtn.dataset.previewStep !== undefined) {
      if (latestVm?.timer.running) return;
      const idx = Number.parseInt(previewStepBtn.dataset.previewStep, 10);
      if (!Number.isFinite(idx)) return;
      const nextIdx = localPreviewStepIndex === idx ? null : idx;
      localPreviewStepIndex = nextIdx;
      if (latestVm) update(latestVm);
      actions.onSelectBrewPreviewStep?.(nextIdx);
      return;
    }

    if (target.closest('[data-preview-step-exit]')) {
      localPreviewStepIndex = null;
      if (latestVm) update(latestVm);
      actions.onSelectBrewPreviewStep?.(null);
      return;
    }

    const camBtn = target.closest<HTMLElement>('[data-cam-preset]');
    if (
      camBtn &&
      (camBtn.dataset.camPreset === 'auto' ||
        camBtn.dataset.camPreset === 'bar' ||
        camBtn.dataset.camPreset === 'pour' ||
        camBtn.dataset.camPreset === 'scale')
    ) {
      activeCam = camBtn.dataset.camPreset;
      camOverlay.querySelectorAll<HTMLElement>('[data-cam-preset]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.camPreset === activeCam ? 'true' : 'false');
      });
      actions.onSetCameraPreset?.(activeCam);
      if (latestVm) {
        const m = latestVm.brewMethods.find((item) => item.id === latestVm?.activeMethodId);
        const s = latestVm.activeRecipe?.steps[latestVm.timer.currentStepIndex] ?? latestVm.activeRecipe?.steps[0];
        const done = latestVm.timer.completed || latestVm.scene3d.phase === 'complete';
        const rescue =
          typeof latestVm.stallRescueActive === 'boolean'
            ? latestVm.stallRescueActive
            : localStallRescue;
        syncStageCoachHud(latestVm, m?.shortName ?? latestVm.activeMethodId, s, done, rescue);
      }
      return;
    }

    if (target.closest('[data-hud-reset-cam]')) {
      activeCam = 'auto';
      camOverlay.querySelectorAll<HTMLElement>('[data-cam-preset]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.camPreset === 'auto' ? 'true' : 'false');
      });
      actions.onResetCamera?.();
      actions.onSetCameraPreset?.('auto');
      if (latestVm) {
        const m = latestVm.brewMethods.find((item) => item.id === latestVm?.activeMethodId);
        const s = latestVm.activeRecipe?.steps[latestVm.timer.currentStepIndex] ?? latestVm.activeRecipe?.steps[0];
        const done = latestVm.timer.completed || latestVm.scene3d.phase === 'complete';
        const rescue =
          typeof latestVm.stallRescueActive === 'boolean'
            ? latestVm.stallRescueActive
            : localStallRescue;
        syncStageCoachHud(latestVm, m?.shortName ?? latestVm.activeMethodId, s, done, rescue);
      }
      return;
    }

    const soundBtn = target.closest<HTMLElement>('[data-sound-mode]');
    if (soundBtn && soundBtn.dataset.soundMode) {
      actions.onSetSoundMode(soundBtn.dataset.soundMode as SoundMode);
      return;
    }

    if (target.closest('[data-timer-toggle]')) {
      if (latestVm?.timer.completed || latestVm?.scene3d.phase === 'complete') {
        actions.onFinishBrewToCup();
      } else {
        if (!latestVm?.timer.running) {
          localPreviewStepIndex = null;
          actions.onSelectBrewPreviewStep?.(null);
        }
        actions.onTimerToggle();
      }
      return;
    }
    if (target.closest('[data-timer-next]')) {
      actions.onTimerNextStep();
      return;
    }
    if (target.closest('[data-timer-reset]')) {
      localPreviewStepIndex = null;
      actions.onSelectBrewPreviewStep?.(null);
      localStallRescue = false;
      actions.onToggleMidBrewStallRescue?.(false);
      actions.onTimerReset();
      return;
    }
    const vesselBtn = target.closest<HTMLElement>('[data-cooling-vessel]');
    if (vesselBtn?.dataset.coolingVessel) {
      coolingVessel = vesselBtn.dataset.coolingVessel as CoolingVesselType;
      actions.onPlayDialDetentTick?.();
      if (latestVm) renderCoolingClock(latestVm, true);
      return;
    }
    const sipBtn = target.closest<HTMLElement>('[data-cooling-sip]');
    if (sipBtn?.dataset.coolingSip && latestVm) {
      const obs = sipBtn.dataset.coolingSip as PostPourSipObservation;
      coolingSipLogged.add(obs);
      const elapsedS = coolingCompletedAtMs ? Math.max(0, Math.floor((Date.now() - coolingCompletedAtMs) / 1000)) : 0;
      const snap = computeCupCoolingSnapshot(latestVm.activeRecipe?.tempF ?? 202, coolingVessel, elapsedS);
      actions.onRecordPostPourSip?.(obs, snap.estimatedCupTempF);
      actions.onPlayPassportStampThud?.();
      renderCoolingClock(latestVm, true);
      return;
    }
    if (target.closest('[data-brew-stall-rescue]')) {
      const cur =
        typeof latestVm?.stallRescueActive === 'boolean'
          ? latestVm.stallRescueActive
          : localStallRescue;
      localStallRescue = !cur;
      actions.onToggleMidBrewStallRescue?.(localStallRescue);
      if (latestVm) update(latestVm);
      return;
    }
    if (target.closest('[data-stall-finish-fix]')) {
      const sym = latestVm?.stallRescuePlan?.queuedSymptom ?? 'choked';
      localStallRescue = false;
      actions.onToggleMidBrewStallRescue?.(false);
      actions.onSelectDialInSymptom(sym);
      actions.onFinishBrewToCup();
      return;
    }
    if (target.closest('[data-finish-to-cup]')) {
      actions.onFinishBrewToCup();
      return;
    }
    if (target.closest('[data-brew-extras-toggle]')) {
      extrasOpen = !extrasOpen;
      extrasToggleBtn.setAttribute('aria-expanded', extrasOpen ? 'true' : 'false');
      extrasBodyEl.classList.toggle('kp-hidden', !extrasOpen);
      return;
    }
    if (target.closest('[data-brew-tries-toggle]')) {
      triesOpen = !triesOpen;
      triesBtn.setAttribute('aria-expanded', triesOpen ? 'true' : 'false');
      triesBodyEl.classList.toggle('kp-hidden', !triesOpen);
      return;
    }
    const loadTryBtn = target.closest<HTMLElement>('[data-brew-load-try]');
    if (loadTryBtn?.dataset.brewLoadTry) {
      actions.onLoadHistoricalTryToBrew?.(loadTryBtn.dataset.brewLoadTry);
      return;
    }
    if (target.closest('[data-why-toggle]')) {
      whyOpen = !whyOpen;
      whyBtn.setAttribute('aria-expanded', whyOpen ? 'true' : 'false');
      whyBody.classList.toggle('kp-hidden', !whyOpen);
      return;
    }
    if (target.closest('[data-physics-toggle]')) {
      physicsOpen = !physicsOpen;
      physicsBtn.setAttribute('aria-expanded', physicsOpen ? 'true' : 'false');
      physicsBody.classList.toggle('kp-hidden', !physicsOpen);
      return;
    }

    if (target.closest('[data-brew-xb-connect]')) {
      if (latestVm?.hardware?.xbloomConnectionState === 'connected') {
        void actions.onDisconnectXBloomBle?.();
      } else {
        void actions.onConnectXBloomBle?.();
      }
      return;
    }
    if (target.closest('[data-brew-xb-start]')) {
      const ph = latestVm?.hardware?.xbloomMachinePhase ?? 'idle';
      if (ph === 'grinding' || ph === 'heating' || ph === 'pouring') {
        void actions.onStopXBloomMachineBrew?.();
      } else {
        void actions.onStartXBloomMachineBrew?.();
      }
      return;
    }
    if (target.closest('[data-brew-xb-dryrun]')) {
      actions.onToggleXBloomDryRun?.(!latestVm?.hardware?.xbloomDryRunActive);
      return;
    }
    if (target.closest('[data-brew-scale-connect]')) {
      void actions.onConnectBleScale?.();
      return;
    }
    if (target.closest('[data-brew-scale-dryrun]')) {
      actions.onToggleScaleDryRun?.(!latestVm?.hardware?.scaleDryRunActive);
      return;
    }
    if (target.closest('[data-brew-scale-tare]')) {
      void actions.onTareBleScale?.();
    }
  };

  stageCanvasHost.addEventListener('pointerdown', onCanvasInteract, { once: true });
  root.addEventListener('click', onClick);

  return {
    element: root,
    update,
    getBrewStageMount: () => stageCanvasHost,
    getExtractionChartMount: () => legacyChartMount,
    dispose(): void {
      if (coolingIntervalId !== null) {
        clearInterval(coolingIntervalId);
        coolingIntervalId = null;
      }
      coffeePicker.dispose();
      brewLearningDrawer.dispose();
      stageCanvasHost.removeEventListener('pointerdown', onCanvasInteract);
      root.removeEventListener('click', onClick);
    },
  };
}
