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
  KettleFillInfo,
  MidBrewStallRescuePlan,
  ScreenController,
  UiActions,
  UiViewModel,
} from '../types.ts';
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
  'ceado_hoop',
]);
const CLOSEUP_CAMERA_METHODS = new Set<BrewMethodId>([
  'fellow_aiden',
  'flair_58',
  'xbloom',
  'espresso',
  'drip',
  'moka',
  'turkish',
  'cold',
  'siphon',
]);
const NON_SCALE_METHODS = new Set<BrewMethodId>([
  'moka',
  'turkish',
  'espresso',
  'cold',
  'siphon',
  'drip',
  'fellow_aiden',
]);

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

function buildStageCoachSnapshot(
  vm: UiViewModel,
  methodShort: string,
  activeStep: PourStep | undefined,
  isComplete: boolean,
): StageCoachSnapshot {
  const recipe = vm.activeRecipe;
  const totalTargetG = recipe
    ? recipe.iceG > 0 && (recipe.techniqueId === 'flash' || recipe.techniqueId === 'iceafter')
      ? recipe.hotWaterG
      : recipe.waterG
    : vm.targetWaterG;

  if (isComplete) {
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

  const isIdle = !vm.timer.running && vm.timer.elapsedS === 0;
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
  if (isIdle || !activeStep) {
    const firstTarget = activeStep ? Math.round(activeStep.cumulativeWaterG) : Math.round(totalTargetG);
    const thirdCam = CLOSEUP_CAMERA_METHODS.has(vm.activeMethodId) ? 'Close-Up' : 'Scale';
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
      subCue: `Drag to orbit · Tap Pour or ${thirdCam}`,
      stepTargetG: firstTarget,
      waterLeftG: firstTarget,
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
  const waterLeftG = Math.max(0, Math.round(activeStep.cumulativeWaterG - vm.timer.targetWaterNowG));
  const rawFlow =
    typeof activeStep.flowRateGps === 'number' && activeStep.flowRateGps > 0
      ? activeStep.flowRateGps
      : activeStep.pourWaterG > 0
        ? Math.min(10, Math.max(2, activeStep.pourWaterG / Math.min(stepDurationS, Math.max(8, activeStep.pourWaterG / 6))))
        : 0;
  const flowStr = rawFlow > 0 ? ` · ~${rawFlow.toFixed(1)} g/s` : '';
  const hasSwirlCue = /swirl|stir|spin|agitat|crust|excavat/i.test(
    `${activeStep.agitationCue ?? ''} ${activeStep.label}`,
  );
  const isActivelyPouring =
    activeStep.pourWaterG > 0 &&
    vm.timer.targetWaterNowG < activeStep.cumulativeWaterG - 0.8 &&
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

  if (isActivelyPouring) {
    const isSpiral = SPIRAL_POUR_METHODS.has(vm.activeMethodId);
    return {
      tone: 'pour',
      glyph: isSpiral ? 'spiral' : 'center',
      badgeTitle: isSpiral ? 'SPIRAL POUR' : 'CENTER POUR',
      subCue:
        activeStep.agitationCue ||
        (isSpiral ? 'Center to outward, stay off ribs' : 'Steady concentric pour over coffee bed'),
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
      badgeTitle: 'STEADY PLUNGE · PRESS',
      subCue: activeStep.agitationCue || 'Gentle even downward pressure',
      stepTargetG,
      waterLeftG,
      flowRateGps: 0,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: true,
    };
  }

  if (activeStep.kind === 'agitate' || (hasSwirlCue && stepRemainingS <= 12)) {
    return {
      tone: 'hold',
      glyph: 'swirl',
      badgeTitle: 'GENTLE SWIRL · 2s',
      subCue: activeStep.agitationCue || 'Settle grounds cleanly off filter walls',
      stepTargetG,
      waterLeftG,
      flowRateGps: 0,
      stepRemainingS,
      stepProgressPct,
      showTelemetry: true,
    };
  }

  const holdTitle =
    activeStep.kind === 'bloom'
      ? 'HANDS OFF · LET DEGAS'
      : activeStep.kind === 'steep'
        ? 'HANDS OFF · STEEP'
        : 'HANDS OFF · LET DRAIN';
  const holdSub =
    activeStep.valveState === 'closed'
      ? 'Valve closed · let extraction build'
      : activeStep.agitationCue || 'Let water draw down evenly';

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

  let activeCam: CameraPreset = 'bar';
  let whyOpen = false;
  let physicsOpen = false;
  let localStallRescue = false;
  let lastStepsKey = '';
  let lastReasonsKey = '';
  let lastCoachGlyph = '';
  let lastChartKey = '';
  let latestVm: UiViewModel | null = null;

  // ---- 1. Persistent Seamless 3D Craft Stage + Flush Unobstructed Bottom Camera Dock (BT-068) ----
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
          <span class="bt-coach-pill__left">
            <span class="bt-coach-pill__icon" data-coach-icon="1">${COACH_GLYPHS.ready}</span>
            <span class="bt-coach-pill__title" data-coach-title="1">READY TO POUR</span>
          </span>
          <span class="bt-coach-pill__pace kp-hidden bt-tnum" data-stage-pace-pill="1">
            <svg class="bt-coach-pill__arc" viewBox="0 0 38 38" width="28" height="28" aria-hidden="true">
              <circle cx="19" cy="19" r="15.5" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="3.5"/>
              <circle cx="19" cy="19" r="15.5" fill="none" stroke="#f5be4f" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="97.4" stroke-dashoffset="97.4" transform="rotate(-90 19 19)" data-pace-arc="1"/>
              <text x="19" y="22.5" text-anchor="middle" fill="#ffffff" font-size="9.5" font-weight="700" data-pace-sec="1">0s</text>
            </svg>
            <span data-pace-weights="1">To 60 g</span>
          </span>
        </div>
        <span class="bt-coach-sub" data-coach-sub="1">Drag to orbit &middot; Tap Pour or Scale</span>
      </div>
    </div>
  `;

  stageFrame.append(stageCanvasHost, stageHud);

  // Flush camera bar + Orbit Reset cleanly BELOW the 3D canvas so Beanjamin & 3D scale LCD are 100% unobstructed!
  const camDock = document.createElement('div');
  camDock.className = 'bt-stage-cam-dock';
  camDock.innerHTML = `
    <div class="bt-cam-bar" role="group" aria-label="3D camera view">
      <button type="button" class="bt-cam-btn" data-cam-preset="bar" aria-pressed="true">Bar</button>
      <button type="button" class="bt-cam-btn" data-cam-preset="pour" aria-pressed="false">Pour</button>
      <button type="button" class="bt-cam-btn" data-cam-preset="scale" aria-pressed="false">Scale</button>
    </div>
    <button type="button" class="bt-icon-action bt-hud-btn" data-hud-reset-cam="1" aria-label="Reset 3D view orbit" title="Reset 3D view orbit">
      ${renderUiIcon('cameraReset', { size: 18 })}
    </button>
  `;

  stageCol.append(stageFrame, camDock);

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

    <div class="bt-brew-util-row">
      <div class="bt-sliding-track bt-brew-util-row__sound" role="group" aria-label="Timer audio cues">
        <button type="button" class="bt-sliding-track__opt" data-sound-mode="voice" aria-pressed="false">Voice</button>
        <button type="button" class="bt-sliding-track__opt" data-sound-mode="chime" aria-pressed="true">Chime</button>
        <button type="button" class="bt-sliding-track__opt" data-sound-mode="off" aria-pressed="false">Silent</button>
      </div>
      <div class="bt-brew-util-row__actions">
        <button type="button" id="bt-brew-stall-rescue" class="bt-btn bt-btn--compact bt-brew-rescue-btn" data-brew-stall-rescue="1" aria-pressed="false" title="Mid-brew slow drawdown rescue">
          ${renderUiIcon('rescueDroplet', { size: 15 })}
          <span>Stalling?</span>
        </button>
        <button type="button" class="bt-btn bt-btn--compact bt-btn--mist bt-brew-done-btn" data-finish-to-cup="1">
          ${renderUiIcon('cuppingSpoon', { size: 16 })}
          <span>Done &middot; Taste</span>
        </button>
      </div>
    </div>

    <div class="bt-stall-rescue-banner kp-hidden" data-brew-stall-banner="1" role="status" aria-live="polite"></div>
  `;

  // Tailored Recipe Strip + Step Schedule (Editorial Botanical Forest Header Band)
  const recipePanel = document.createElement('div');
  recipePanel.className = 'bt-recipe-card';
  recipePanel.innerHTML = `
    <div class="bt-recipe-card__band">
      <h2>Recipe &amp; Pour Schedule</h2>
      <span class="kp-ticket kp-tnum" data-recipe-ratio="1">1:16</span>
    </div>
    <div class="bt-recipe-card__body">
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

  // Sprint 11 (v1.5.0): Sleek Below-Deck Live Hardware Strip (STRICT BT-088: NEVER above Start Pour!)
  const hwStripEl = document.createElement('section');
  hwStripEl.className = 'bt-brew-hw-strip';
  hwStripEl.dataset.brewHwStrip = '1';
  hwStripEl.setAttribute('aria-label', 'Live Brew Hardware Telemetry');

  // Sprint 12 (v1.6.0): Friendly "What's this?" Learning Micro-Cards strictly below Recipe/Physics
  const brewLearningDrawer = createCoffeeLearningDrawer({ idPrefix: 'brew', compact: true });

  workbench.append(
    studioHead,
    pickerHost,
    timerPanel,
    hwStripEl,
    recipePanel,
    whyWrap,
    physicsWrap,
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
  const scaleCamBtn = camDock.querySelector('[data-cam-preset="scale"]') as HTMLButtonElement;
  const cockpitKettlePrepEl = timerPanel.querySelector('[data-cockpit-kettle-prep]') as HTMLElement;

  const studioSwitchBtn = studioHead.querySelector('[data-studio-switch-coffee]') as HTMLButtonElement;
  const coffeeNameEl = studioHead.querySelector('[data-studio-coffee-name]') as HTMLElement;
  const studioSubEl = studioHead.querySelector('[data-studio-sub]') as HTMLElement;
  const studioEditBtn = studioHead.querySelector('[data-studio-edit-coffee]') as HTMLButtonElement;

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
  const stallBannerEl = timerPanel.querySelector('[data-brew-stall-banner]') as HTMLElement;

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

  const whyBtn = whyWrap.querySelector('[data-why-toggle]') as HTMLButtonElement;
  const whyBody = whyWrap.querySelector('[data-why-body]') as HTMLElement;

  let lastToggleKey = '';
  let lastSoundState: SoundMode | null = null;

  const onCanvasInteract = (): void => {
    if (latestVm && !latestVm.timer.running && latestVm.timer.elapsedS === 0) {
      coachSubEl.classList.add('is-dismissed');
    }
  };

  const syncStageCoachHud = (vm: UiViewModel, methodShort: string, activeStep: PourStep | undefined, isComplete: boolean): void => {
    const coach = buildStageCoachSnapshot(vm, methodShort, activeStep, isComplete);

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

    const pouredRound = Math.round(vm.timer.targetWaterNowG);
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
        : coach.waterLeftG > 0
          ? `${pouredRound} g → ${coach.stepTargetG} g${coach.flowRateGps > 0 ? ` · ~${coach.flowRateGps.toFixed(1)} g/s` : ''}`
          : `At ${coach.stepTargetG} g`;
    const arcCircumference = 97.4;
    paceArcEl.setAttribute(
      'stroke-dashoffset',
      (arcCircumference * (1 - coach.stepProgressPct / 100)).toFixed(1),
    );
    paceSecEl.textContent = coach.tone === 'done' ? 'OK' : `${coach.stepRemainingS}s`;
  };

  const update = (vm: UiViewModel): void => {
    latestVm = vm;
    const coffee = vm.coffees.find((c) => c.id === vm.activeCoffeeId);
    const method = vm.brewMethods.find((m) => m.id === vm.activeMethodId);
    const recipe = vm.activeRecipe;

    const thirdCamLabel = CLOSEUP_CAMERA_METHODS.has(vm.activeMethodId) ? 'Close-Up' : 'Scale';
    if (scaleCamBtn.textContent !== thirdCamLabel) {
      scaleCamBtn.textContent = thirdCamLabel;
    }

    if (lastSoundState !== vm.soundMode) {
      lastSoundState = vm.soundMode;
      timerPanel.querySelectorAll<HTMLElement>('[data-sound-mode]').forEach((b) => {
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
    const activeStep = steps[vm.timer.currentStepIndex] ?? steps[0];
    const isComplete = vm.timer.completed || vm.scene3d.phase === 'complete';
    const rescueActive =
      typeof vm.stallRescueActive === 'boolean' ? vm.stallRescueActive : localStallRescue;
    const effectiveRescuePlan: MidBrewStallRescuePlan | null = rescueActive
      ? (vm.stallRescuePlan ?? {
          headline: 'Mid-Brew Stall Rescue Active',
          immediateAction:
            'Skip remaining swirls, pour gently dead-center, and lift the dripper at target +25s so bitter fines stay out of your mug.',
          cutoffTimeS: (recipe?.totalTimeS ?? 180) + 25,
          hotBypassTopUpG: 15,
          nextBrewGrindDeltaUm: 45,
          queuedSymptom: 'choked',
        })
      : null;

    stallRescueBtn.setAttribute('aria-pressed', rescueActive ? 'true' : 'false');
    stallRescueBtn.classList.toggle('is-active', rescueActive);
    stallRescueBtn.classList.toggle('kp-hidden', isComplete);
    if (rescueActive && effectiveRescuePlan) {
      stallBannerEl.classList.remove('kp-hidden');
      const bypassBit =
        effectiveRescuePlan.hotBypassTopUpG > 0
          ? ` · Top with +${Math.round(effectiveRescuePlan.hotBypassTopUpG)}g hot bypass water if intense`
          : '';
      stallBannerEl.innerHTML = `
        <div class="bt-stall-rescue-banner__head">
          <strong>${escapeHtml(effectiveRescuePlan.headline)}</strong>
          <span class="bt-tnum">Lift at ${formatTimer(effectiveRescuePlan.cutoffTimeS)}</span>
        </div>
        <p>${escapeHtml(effectiveRescuePlan.immediateAction)}${escapeHtml(bypassBit)}</p>
        <button type="button" class="bt-btn bt-btn--compact bt-btn--terracotta" data-stall-finish-fix="1">
          <span>Finish &amp; Queue Coarser Fix</span>
        </button>
      `;
    } else {
      stallBannerEl.classList.add('kp-hidden');
      stallBannerEl.innerHTML = '';
    }

    syncStageCoachHud(vm, method?.shortName ?? vm.activeMethodId, activeStep, isComplete);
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

    // BT-051 & BT-071: Track complete|running|elapsed>0 so Complete shows "Cup This Brew" + "Brew Again"!
    const toggleKey = `${isComplete ? 1 : 0}|${vm.timer.running ? 1 : 0}|${vm.timer.elapsedS > 0 ? 1 : 0}`;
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
            : 'Start Pour';
      }
    }

    if (recipe) {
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

      const isXbloom = String(vm.activeMethodId) === 'xbloom';
      const kf = isXbloom ? null : (recipe as BrewRecipe & { kettleFill?: KettleFillInfo | null }).kettleFill;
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

    // Render Sprint 11 Below-Deck Live Hardware Strip (in-place signature guarded so clicks stay crisp)
    const hw = vm.hardware;
    const isXbloom = String(vm.activeMethodId) === 'xbloom';
    const isWeighed = !NON_SCALE_METHODS.has(vm.activeMethodId) || vm.activeMethodId === 'espresso';
    hwStripEl.classList.toggle('kp-hidden', !isXbloom && !isWeighed);
    hwStripEl.classList.toggle('bt-brew-hw-strip--xbloom', isXbloom);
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
      if (hwStripEl.dataset.hwSig !== sig) {
        hwStripEl.dataset.hwSig = sig;
        hwStripEl.innerHTML = `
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

    const camBtn = target.closest<HTMLElement>('[data-cam-preset]');
    if (
      camBtn &&
      (camBtn.dataset.camPreset === 'bar' ||
        camBtn.dataset.camPreset === 'pour' ||
        camBtn.dataset.camPreset === 'scale')
    ) {
      activeCam = camBtn.dataset.camPreset;
      camDock.querySelectorAll<HTMLElement>('[data-cam-preset]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.camPreset === activeCam ? 'true' : 'false');
      });
      actions.onSetCameraPreset?.(activeCam);
      if (latestVm) {
        const m = latestVm.brewMethods.find((item) => item.id === latestVm?.activeMethodId);
        const s = latestVm.activeRecipe?.steps[latestVm.timer.currentStepIndex] ?? latestVm.activeRecipe?.steps[0];
        const done = latestVm.timer.completed || latestVm.scene3d.phase === 'complete';
        syncStageCoachHud(latestVm, m?.shortName ?? latestVm.activeMethodId, s, done);
      }
      return;
    }

    if (target.closest('[data-hud-reset-cam]')) {
      activeCam = 'bar';
      camDock.querySelectorAll<HTMLElement>('[data-cam-preset]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.camPreset === 'bar' ? 'true' : 'false');
      });
      actions.onResetCamera?.();
      if (latestVm) {
        const m = latestVm.brewMethods.find((item) => item.id === latestVm?.activeMethodId);
        const s = latestVm.activeRecipe?.steps[latestVm.timer.currentStepIndex] ?? latestVm.activeRecipe?.steps[0];
        const done = latestVm.timer.completed || latestVm.scene3d.phase === 'complete';
        syncStageCoachHud(latestVm, m?.shortName ?? latestVm.activeMethodId, s, done);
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
        actions.onTimerToggle();
      }
      return;
    }
    if (target.closest('[data-timer-next]')) {
      actions.onTimerNextStep();
      return;
    }
    if (target.closest('[data-timer-reset]')) {
      localStallRescue = false;
      actions.onToggleMidBrewStallRescue?.(false);
      actions.onTimerReset();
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
      coffeePicker.dispose();
      brewLearningDrawer.dispose();
      stageCanvasHost.removeEventListener('pointerdown', onCanvasInteract);
      root.removeEventListener('click', onClick);
    },
  };
}
