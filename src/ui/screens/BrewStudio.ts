/**
 * BeanTelligence — Screen 4: Live 3D Brew Studio & Kitchen Timer (`brew`)
 *  - Persistent `[data-stage-mount="brew"]` NEVER detached or wiped on timer ticks.
 *  - Zero overlapping mascot bubble over the 3D craft vessel!
 *  - `Bar | Pour | Scale` 3D camera presets (`actions.onSetCameraPreset`).
 *  - Strict 390x844 mobile above-the-fold layout (`scrollY === 0`):
 *    3D Stage + Clock + Live Scale Grams + 1-line pour cue + Reset / Start Pour / Next.
 *  - Expandable `Physics` drawer with crisp 2D SVG SCA Control Chart (`renderScaControlChartSvg`).
 */

import type { SoundMode } from '../../core/contracts.ts';
import { renderBrewMethodIcon, renderUiIcon } from '../icons/customIcons.ts';
import type { CameraPreset, ScreenController, UiActions, UiViewModel } from '../types.ts';
import {
  escapeHtml,
  evidenceBadgeMeta,
  formatRatio,
  formatTemp,
  formatTimer,
} from '../utils/formatters.ts';
import { formatBrewDuration, renderScaControlChartSvg } from '../utils/uiCraftHelpers.ts';

export interface BrewStudioController extends ScreenController {
  getBrewStageMount(): HTMLElement;
  getExtractionChartMount(): HTMLElement;
}

export function createBrewStudioScreen(actions: UiActions): BrewStudioController {
  const root = document.createElement('section');
  root.className = 'bt-studio-layout';
  root.dataset.screen = 'brew';
  root.setAttribute('aria-label', 'Live 3D Brew Studio and Timer');

  let activeCam: CameraPreset = 'bar';
  let whyOpen = false;
  let physicsOpen = false;
  let lastStepsKey = '';
  let lastReasonsKey = '';
  let lastHudMethodKey = '';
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
      <div style="display:flex;flex-direction:column;align-items:flex-start;gap:3px;min-width:0;">
        <div class="bt-hud-tag" data-hud-phase-tag="1">
          <span data-hud-method-icon="1"></span>
          <span data-hud-phase-text="1">Ready</span>
        </div>
        <span class="bt-stage-hint" style="padding-left:2px;font-size:0.75rem;" data-stage-orbit-hint="1">Drag to orbit 3D brewer</span>
      </div>
      <button type="button" class="bt-icon-action bt-hud-interactive bt-hud-btn" data-hud-sound="1" aria-label="Toggle audio output mode (voice, chime, silent)" title="Toggle audio output">
        <span data-hud-sound-icon="1">${renderUiIcon('soundOn', { size: 18 })}</span>
      </button>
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

  const studioHead = document.createElement('div');
  studioHead.className = 'bt-row bt-row--between bt-studio-head';
  studioHead.innerHTML = `
    <div style="min-width:0;flex:1;">
      <h1 style="font-size:1.1875rem;line-height:1.2;" data-studio-coffee-name="1">Brew Studio</h1>
      <p class="kp-hint" style="font-size:0.8125rem;" data-studio-sub="1">Ready to brew</p>
    </div>
    <button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-studio-gear="1">Setup</button>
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

    <div class="bt-timer-cue">
      <img src="./art/beanjamin/wave.png" class="bt-cue-bean" data-cue-beanjamin="1" alt="Beanjamin" width="38" height="38" decoding="async" />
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

    <div class="bt-row bt-row--between" style="flex-wrap:nowrap;gap:6px;padding-top:2px;">
      <div class="bt-sliding-track" role="group" aria-label="Timer audio cues">
        <button type="button" class="bt-sliding-track__opt" style="min-height:44px;padding:6px 9px;font-size:0.8125rem;" data-sound-mode="voice" aria-pressed="false">Voice</button>
        <button type="button" class="bt-sliding-track__opt" style="min-height:44px;padding:6px 9px;font-size:0.8125rem;" data-sound-mode="chime" aria-pressed="true">Chime</button>
        <button type="button" class="bt-sliding-track__opt" style="min-height:44px;padding:6px 9px;font-size:0.8125rem;" data-sound-mode="off" aria-pressed="false">Silent</button>
      </div>
      <button type="button" class="bt-btn bt-btn--compact bt-btn--mist" style="min-height:44px;padding:8px 12px;white-space:nowrap;" data-finish-to-cup="1">
        ${renderUiIcon('cuppingSpoon', { size: 16 })}
        <span>Done &middot; Cup</span>
      </button>
    </div>
  `;

  // Tailored Recipe Strip + Step Schedule
  const recipePanel = document.createElement('div');
  recipePanel.className = 'bt-recipe-card';
  recipePanel.innerHTML = `
    <div class="bt-row bt-row--between">
      <h2>Recipe &amp; Pour Schedule</h2>
      <span class="kp-ticket kp-tnum" data-recipe-ratio="1">1:16</span>
    </div>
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
      </div>
    </div>
    <div class="bt-warning-list kp-hidden" role="note" aria-label="Recipe advisory warnings" data-rec-warnings="1"></div>
    <div class="bt-row kp-hidden" data-rec-lab-row="1"></div>
    <div class="bt-step-list" data-rec-steps="1"></div>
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

  workbench.append(studioHead, timerPanel, recipePanel, whyWrap, physicsWrap);
  root.append(stageCol, workbench);

  // Cached element handles for zero-jank in-place patching
  const hudMethodIconEl = stageHud.querySelector('[data-hud-method-icon]') as HTMLElement;
  const hudPhaseTextEl = stageHud.querySelector('[data-hud-phase-text]') as HTMLElement;
  const hudSoundIconEl = stageHud.querySelector('[data-hud-sound-icon]') as HTMLElement;
  const orbitHintEl = stageHud.querySelector('[data-stage-orbit-hint]') as HTMLElement;

  const coffeeNameEl = studioHead.querySelector('[data-studio-coffee-name]') as HTMLElement;
  const studioSubEl = studioHead.querySelector('[data-studio-sub]') as HTMLElement;

  const timerStepLabelEl = timerPanel.querySelector('[data-timer-step-label]') as HTMLElement;
  const timerClockEl = timerPanel.querySelector('[data-timer-clock]') as HTMLElement;
  const timerScaleEl = timerPanel.querySelector('[data-timer-scale]') as HTMLElement;
  const timerTotalEl = timerPanel.querySelector('[data-timer-total]') as HTMLElement;
  const timerBarWrapEl = timerPanel.querySelector('[data-timer-bar-wrap]') as HTMLElement;
  const timerBarEl = timerPanel.querySelector('[data-timer-bar]') as HTMLElement;
  const cueBeanjaminEl = timerPanel.querySelector('[data-cue-beanjamin]') as HTMLImageElement;
  const timerInstructionEl = timerPanel.querySelector('[data-timer-instruction]') as HTMLElement;
  const studioControlsEl = timerPanel.querySelector('[data-studio-controls]') as HTMLElement;
  const timerResetBtn = timerPanel.querySelector('[data-timer-reset]') as HTMLButtonElement;
  const timerResetLabelEl = timerPanel.querySelector('[data-timer-reset-label]') as HTMLElement;
  const timerToggleBtn = timerPanel.querySelector('[data-timer-toggle]') as HTMLButtonElement;
  const timerToggleIconEl = timerPanel.querySelector('[data-timer-toggle-icon]') as HTMLElement;
  const timerToggleLabelEl = timerPanel.querySelector('[data-timer-toggle-label]') as HTMLElement;
  const timerNextBtn = timerPanel.querySelector('[data-timer-next]') as HTMLButtonElement;
  const finishToCupBtn = timerPanel.querySelector('[data-finish-to-cup]') as HTMLButtonElement;

  const recipeRatioEl = recipePanel.querySelector('[data-recipe-ratio]') as HTMLElement;
  const recDoseEl = recipePanel.querySelector('[data-rec-dose]') as HTMLElement;
  const recWaterEl = recipePanel.querySelector('[data-rec-water]') as HTMLElement;
  const recTempEl = recipePanel.querySelector('[data-rec-temp]') as HTMLElement;
  const recGrindEl = recipePanel.querySelector('[data-rec-grind]') as HTMLElement;
  const recWarningsEl = recipePanel.querySelector('[data-rec-warnings]') as HTMLElement;
  const recLabRowEl = recipePanel.querySelector('[data-rec-lab-row]') as HTMLElement;
  const recStepsEl = recipePanel.querySelector('[data-rec-steps]') as HTMLElement;

  const whyBtn = whyWrap.querySelector('[data-why-toggle]') as HTMLButtonElement;
  const whyBody = whyWrap.querySelector('[data-why-body]') as HTMLElement;

  let lastToggleKey = '';
  let lastBeanPose = 'wave';
  let lastSoundState: SoundMode | null = null;

  const onCanvasInteract = (): void => {
    orbitHintEl.classList.add('is-dismissed');
  };

  const update = (vm: UiViewModel): void => {
    latestVm = vm;
    const coffee = vm.coffees.find((c) => c.id === vm.activeCoffeeId);
    const method = vm.brewMethods.find((m) => m.id === vm.activeMethodId);
    const recipe = vm.activeRecipe;

    if (lastHudMethodKey !== vm.activeMethodId) {
      lastHudMethodKey = vm.activeMethodId;
      hudMethodIconEl.innerHTML = renderBrewMethodIcon(vm.activeMethodId, { size: 20 });
    }
    const rawPhase = vm.scene3d.phase;
    const displayPhase =
      vm.activeMethodId === 'espresso' && (rawPhase === 'steep' || rawPhase === 'pour')
        ? 'pull'
        : rawPhase;
    const phaseLabel = `${method?.shortName ?? vm.activeMethodId} · ${displayPhase}`;
    if (hudPhaseTextEl.textContent !== phaseLabel) {
      hudPhaseTextEl.textContent = phaseLabel;
    }

    if (lastSoundState !== vm.soundMode) {
      lastSoundState = vm.soundMode;
      // BT-037: Always use unmistakable Speaker icon for audio output (never a recording Microphone!)
      hudSoundIconEl.innerHTML = renderUiIcon(
        vm.soundMode === 'off' ? 'soundOff' : 'soundOn',
        { size: 17 },
      );
      timerPanel.querySelectorAll<HTMLElement>('[data-sound-mode]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.soundMode === vm.soundMode ? 'true' : 'false');
      });
    }

    coffeeNameEl.textContent = coffee ? coffee.name : 'Brew Studio';
    studioSubEl.textContent = coffee
      ? `${coffee.roaster ? `${coffee.roaster} · ` : ''}${method?.shortName ?? vm.activeMethodId}`
      : `${method?.name ?? vm.activeMethodId}`;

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
    if (isComplete) {
      timerStepLabelEl.textContent = 'Brew complete · Ready to taste';
      timerInstructionEl.textContent = 'Swirl gently, let it cool a moment, and tap Cup This Brew to dial in.';
    } else if (activeStep) {
      timerStepLabelEl.textContent = `Step ${activeStep.index + 1}/${steps.length} · ${activeStep.label}`;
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

    // Live inline Beanjamin 2.0 pose in Step Cue bar (ZERO 3D brewer obstruction!)
    const nextPose = isComplete
      ? 'celebrate'
      : vm.timer.running || vm.timer.elapsedS > 0
        ? 'mug'
        : 'wave';
    if (lastBeanPose !== nextPose) {
      lastBeanPose = nextPose;
      cueBeanjaminEl.src = `./art/beanjamin/${nextPose}.png`;
    }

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
        timerToggleLabelEl.textContent = 'Cup This Brew';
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
      recGrindEl.textContent =
        vm.experienceLevel === 'expert'
          ? `${recipe.grinderSettingLabel} (${Math.round(recipe.grindUm)} µm)`
          : recipe.grinderSettingLabel;

      if (vm.experienceLevel === 'expert' || recipe.adaptedFromHistory.applied) {
        const eyBasisText =
          recipe.eyBasisLabel || (recipe.eyBasis === 'liang' ? 'Liang Total-Water' : 'Cup Beverage');
        recLabRowEl.classList.remove('kp-hidden');
        recLabRowEl.innerHTML = `
          ${
            vm.experienceLevel === 'expert'
              ? `<span class="kp-ticket kp-tnum">EY ${recipe.predictedEyPct.toFixed(1)}% (${escapeHtml(eyBasisText)})</span>
                 <span class="kp-ticket kp-tnum">TDS ${recipe.predictedTdsPct.toFixed(2)}%</span>
                 <span class="kp-ticket kp-tnum">Yield ~${Math.round(recipe.expectedYieldG)} g</span>
                 ${
                   typeof recipe.predictedSlurryTempF === 'number' &&
                   typeof recipe.predictedSlurryTempC === 'number'
                     ? `<span class="kp-ticket kp-tnum">Slurry ~${formatTemp(recipe.predictedSlurryTempF, recipe.predictedSlurryTempC, vm.tempUnit)}</span>`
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
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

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
      return;
    }

    if (target.closest('[data-hud-reset-cam]')) {
      activeCam = 'bar';
      camDock.querySelectorAll<HTMLElement>('[data-cam-preset]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.camPreset === 'bar' ? 'true' : 'false');
      });
      actions.onResetCamera?.();
      return;
    }

    if (target.closest('[data-hud-sound]')) {
      const order: SoundMode[] = ['voice', 'chime', 'off'];
      const cur = latestVm?.soundMode ?? 'chime';
      const next = order[(order.indexOf(cur) + 1) % order.length];
      actions.onSetSoundMode(next);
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
      actions.onTimerReset();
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
      stageCanvasHost.removeEventListener('pointerdown', onCanvasInteract);
      root.removeEventListener('click', onClick);
    },
  };
}
