import { BREW_METHODS } from "../core/index.ts";
import type {
  BeanjaminMood,
  BrewMethodId,
  BrewRecipe,
  BrewTechniqueId,
  PourStep,
  RoastLevel,
  Scene3DPhase,
  Scene3DState,
} from "../core/index.ts";
import type { AudioCueController, BeanjaminVoiceClip } from "./audio.ts";

export type BrewTimerStatus = "idle" | "running" | "paused" | "complete";

export interface BrewTimerPlan {
  readonly methodId: BrewMethodId;
  readonly techniqueId: BrewTechniqueId;
  readonly totalWaterG: number;
  readonly iceG: number;
  readonly totalTimeS: number;
  readonly tempC: number;
  readonly roastLevel: RoastLevel;
  readonly targetEyPct: number;
  readonly targetTdsPct: number;
  /** Optional pre-brew prep guidance (e.g. filter rinse) surfaced cleanly at idle 00:00. */
  readonly prepTip?: string;
  readonly steps: readonly PourStep[];
}

export interface BrewTimerSnapshot {
  readonly status: BrewTimerStatus;
  readonly elapsedS: number;
  readonly totalTimeS: number;
  readonly progress01: number;
  readonly activeStepIndex: number;
  readonly activeStep: PourStep | null;
  readonly liveTargetWaterG: number;
  readonly totalWaterG: number;
  readonly iceG: number;
  readonly prepTip?: string;
  readonly scene3d: Scene3DState;
}

export interface BrewTimerController {
  setPlan(plan: BrewTimerPlan, reducedMotion?: boolean): void;
  start(): void;
  pause(): void;
  resume(): void;
  toggle(): void;
  nextStep(): void;
  prevStep(): void;
  reset(): void;
  tick(nowMs?: number): BrewTimerSnapshot;
  getSnapshot(): BrewTimerSnapshot;
  subscribe(listener: (snapshot: BrewTimerSnapshot) => void): () => void;
  dispose(): void;
}

export function createPlanFromRecipe(
  recipe: BrewRecipe & { readonly prepTip?: string },
  roastLevel: RoastLevel = "medium",
): BrewTimerPlan {
  const avgEy = recipe.predictedEyPct || 20;
  const avgTds = recipe.predictedTdsPct || 1.38;
  // BT-061 & BT-071: For BOTH Flash Iced and Iced After, hot water poured into the brewer is
  // strictly `hotWaterG` (ice chills separately), so the live scale counts cleanly to `hotWaterG`!
  const isIcedSplit =
    (recipe.techniqueId === "flash" || recipe.techniqueId === "iceafter") &&
    recipe.iceG > 0;
  const totalWaterG = isIcedSplit ? recipe.hotWaterG : recipe.waterG;
  const cleanPrepTip = recipe.prepTip?.trim() || undefined;

  return {
    methodId: recipe.methodId,
    techniqueId: recipe.techniqueId,
    totalWaterG,
    iceG: recipe.iceG ?? 0,
    totalTimeS: Math.max(10, recipe.totalTimeS),
    tempC: recipe.tempC,
    roastLevel,
    targetEyPct: avgEy,
    targetTdsPct: avgTds,
    ...(cleanPrepTip ? { prepTip: cleanPrepTip } : {}),
    steps: recipe.steps,
  };
}

export function createDefaultBrewPlan(
  methodId: BrewMethodId = "v60",
  techniqueId: BrewTechniqueId = "standard",
  roastLevel: RoastLevel = "medium",
  prepTip?: string,
): BrewTimerPlan {
  const spec = BREW_METHODS[methodId];
  const totalWaterG = spec.defaultWaterG;
  const totalTimeS = Math.max(20, spec.defaultBrewTimeS);
  const tempC = Math.round(((spec.defaultTempF - 32) * 5) / 9);
  const bloomG = Math.max(2, Math.round(totalWaterG * 0.18));
  const midG = Math.max(bloomG, Math.round(totalWaterG * 0.6));
  const t1 = Math.min(45, Math.round(totalTimeS * 0.25));
  const t2 = Math.round(totalTimeS * 0.55);
  const t3 = Math.round(totalTimeS * 0.78);
  const cleanPrepTip = prepTip?.trim() || undefined;

  return {
    methodId,
    techniqueId,
    totalWaterG,
    iceG: 0,
    totalTimeS,
    tempC,
    roastLevel,
    targetEyPct: 20,
    targetTdsPct: 1.38,
    ...(cleanPrepTip ? { prepTip: cleanPrepTip } : {}),
    steps: [
      {
        index: 0,
        kind: "bloom",
        label: "Bloom & Degas",
        instruction: `Pour ${bloomG}g gently in circles to saturate the bed and release CO2.`,
        startTimeS: 0,
        endTimeS: t1,
        pourWaterG: bloomG,
        cumulativeWaterG: bloomG,
        flowRateGps: 4.5,
        agitationCue: "Gentle circular swirl at 10s",
      },
      {
        index: 1,
        kind: "pour",
        label: "First Main Pour",
        instruction: `Steady spiral pour from center outward up to ${midG}g.`,
        startTimeS: t1,
        endTimeS: t2,
        pourWaterG: Math.max(0, midG - bloomG),
        cumulativeWaterG: midG,
        flowRateGps: 5.0,
      },
      {
        index: 2,
        kind: "pour",
        label: "Final Pour",
        instruction: `Slow center pour to reach ${totalWaterG}g total weight.`,
        startTimeS: t2,
        endTimeS: t3,
        pourWaterG: Math.max(0, totalWaterG - midG),
        cumulativeWaterG: totalWaterG,
        flowRateGps: 4.5,
      },
      {
        index: 3,
        kind: "drawdown",
        label: "Drawdown",
        instruction: "Give one gentle Rao spin and let the bed drain flat.",
        startTimeS: t3,
        endTimeS: totalTimeS,
        pourWaterG: 0,
        cumulativeWaterG: totalWaterG,
        flowRateGps: 0,
      },
    ],
  };
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function mapStepToScenePhase(status: BrewTimerStatus, step: PourStep | null): Scene3DPhase {
  if (status === "idle") return "idle";
  if (status === "complete") return "complete";
  if (!step) return "prep";
  switch (step.kind) {
    case "prep":
      return "prep";
    case "bloom":
      return "bloom";
    case "pour":
    case "ice":
      return "pour";
    case "steep":
    case "agitate":
    case "press":
      return "steep";
    case "drawdown":
      return "drawdown";
    case "finish":
      return "complete";
  }
}

function mapPhaseToBeanjamin(
  phase: Scene3DPhase,
  step: PourStep | null,
  prepTip?: string,
): { mood: BeanjaminMood; line: string } {
  switch (phase) {
    case "idle":
      return {
        mood: "greet",
        line: prepTip?.trim() || "Scale tared and kettle hot — hit Start whenever you are ready.",
      };
    case "prep":
      return { mood: "curious", line: step?.instruction ?? "Rinse filter and preheat brewer." };
    case "bloom":
      return { mood: "brew", line: step?.instruction ?? "Watch that CO2 dome rise during bloom." };
    case "pour":
      return { mood: "pour", line: step?.instruction ?? "Keep a steady spiral stream right into the center." };
    case "steep":
      return { mood: "think", line: step?.instruction ?? "Letting flavor compounds diffuse evenly." };
    case "drawdown":
      return { mood: "brew", line: step?.instruction ?? "Clean drawdown — wait for a flat coffee bed." };
    case "complete":
      return { mood: "celebrate", line: "Brew finished! Swirl the carafe and taste it warm and cool." };
    case "cupping":
      return { mood: "sip", line: "Slurp boldly and note what jumps out first." };
  }
}

function resolveActiveStepIndex(
  steps: readonly PourStep[],
  clampedElapsed: number,
  explicitStepIndex: number | null,
): number {
  if (steps.length === 0) return 0;

  // BT-027: At elapsedS === 0 (00:00), NEVER skip Step 1 (index 0) even if Step 0 is a
  // zero-duration prep/ice step sharing startTimeS === 0 with Step 1!
  if (clampedElapsed <= 0) {
    if (explicitStepIndex !== null) {
      return Math.max(0, Math.min(steps.length - 1, explicitStepIndex));
    }
    return 0;
  }

  let activeStepIndex = 0;
  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i]!;
    if (clampedElapsed >= step.startTimeS) {
      activeStepIndex = i;
    }
  }
  return activeStepIndex;
}

function computeSnapshot(
  plan: BrewTimerPlan,
  status: BrewTimerStatus,
  elapsedS: number,
  reducedMotion: boolean,
  explicitStepIndex: number | null = null,
  stepTriggerNonce = 0,
): BrewTimerSnapshot {
  const safeTotalS = Math.max(1, plan.totalTimeS);
  const clampedElapsed = Math.max(0, Math.min(safeTotalS, elapsedS));
  const progress01 = clamp01(clampedElapsed / safeTotalS);

  const activeStepIndex = resolveActiveStepIndex(plan.steps, clampedElapsed, explicitStepIndex);
  const activeStep = plan.steps[activeStepIndex] ?? null;

  let liveTargetWaterG = 0;
  if (status === "complete") {
    liveTargetWaterG = plan.totalWaterG;
  } else if (activeStep) {
    const prevCumulative = activeStepIndex > 0 ? (plan.steps[activeStepIndex - 1]?.cumulativeWaterG ?? 0) : 0;
    const stepDuration = Math.max(0.5, activeStep.endTimeS - activeStep.startTimeS);
    const stepRatio = clamp01((clampedElapsed - activeStep.startTimeS) / stepDuration);
    // Pour typically happens over the first 65% of a bloom step, or full duration of a pour step
    const pourFraction = activeStep.kind === "bloom" ? clamp01(stepRatio / 0.35) : stepRatio;
    liveTargetWaterG = Math.round(prevCumulative + (activeStep.cumulativeWaterG - prevCumulative) * pourFraction);
  }

  const phase = mapStepToScenePhase(status, activeStep);
  // BT-005: True 0.00 empty carafe on idle before the first drop is poured
  const waterLevel01 =
    status === "idle"
      ? 0
      : plan.totalWaterG > 0
        ? clamp01(liveTargetWaterG / plan.totalWaterG)
        : progress01;

  let slurryBloom01 = 0;
  if (phase === "bloom" && activeStep) {
    const stepDuration = Math.max(1, activeStep.endTimeS - activeStep.startTimeS);
    const localP = clamp01((clampedElapsed - activeStep.startTimeS) / stepDuration);
    slurryBloom01 = Math.sin(localP * Math.PI);
  } else if (phase === "pour" || phase === "steep") {
    slurryBloom01 = 0.28;
  }

  const isPouringNow =
    status === "running" &&
    activeStep !== null &&
    activeStep.pourWaterG > 0 &&
    (activeStep.kind === "pour" ||
      (activeStep.kind === "bloom" &&
        clampedElapsed - activeStep.startTimeS <= (activeStep.endTimeS - activeStep.startTimeS) * 0.4));

  const pourFlowRate01 = isPouringNow ? clamp01((activeStep?.flowRateGps ?? 4.5) / 8) : 0;
  const beanjamin = mapPhaseToBeanjamin(phase, activeStep, plan.prepTip);

  // Smooth modeled extraction trajectory during live brew
  const eyCurve = 1 - Math.exp(-3.1 * progress01);
  const extractionEyPct = status === "idle" ? 0 : Math.round(plan.targetEyPct * eyCurve * 10) / 10;
  const tdsPct = status === "idle" ? 0 : Math.round(plan.targetTdsPct * (0.4 + 0.6 * eyCurve) * 100) / 100;

  const isPaused = clampedElapsed > 0 && status === "paused";

  return {
    status,
    elapsedS: Math.round(clampedElapsed * 10) / 10,
    totalTimeS: safeTotalS,
    progress01,
    activeStepIndex,
    activeStep,
    liveTargetWaterG,
    totalWaterG: plan.totalWaterG,
    iceG: plan.iceG,
    ...(plan.prepTip ? { prepTip: plan.prepTip } : {}),
    scene3d: {
      methodId: plan.methodId,
      techniqueId: plan.techniqueId,
      phase,
      progress01,
      waterLevel01,
      slurryBloom01,
      pourFlowRate01,
      tempC: plan.tempC,
      roastLevel: plan.roastLevel,
      extractionEyPct,
      tdsPct,
      targetEyPct: plan.targetEyPct,
      targetTdsPct: plan.targetTdsPct,
      beanjaminMood: beanjamin.mood,
      beanjaminLine: beanjamin.line,
      reducedMotion,
      isPaused,
      stepTriggerNonce,
    },
  };
}

export function createBrewTimer(options: {
  initialPlan?: BrewTimerPlan;
  audio?: AudioCueController;
  reducedMotion?: boolean;
  now?: () => number;
  tickIntervalMs?: number;
} = {}): BrewTimerController {
  const nowFn = options.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  const tickIntervalMs = options.tickIntervalMs ?? 100;

  let plan: BrewTimerPlan = options.initialPlan ?? createDefaultBrewPlan();
  let reducedMotion = options.reducedMotion ?? false;
  let status: BrewTimerStatus = "idle";
  let accumulatedMs = 0;
  let startedAtMs = 0;
  let lastAnnouncedStep = -1;
  let explicitStepIndex: number | null = null;
  let stepTriggerNonce = 0;
  let lastTriggeredStepIndex = 0;
  let completionTriggered = false;
  let intervalHandle: ReturnType<typeof setInterval> | null = null;

  const listeners = new Set<(snapshot: BrewTimerSnapshot) => void>();

  const currentElapsedS = (nowMs: number): number => {
    const runningMs = status === "running" ? Math.max(0, nowMs - startedAtMs) : 0;
    return (accumulatedMs + runningMs) / 1000;
  };

  let snapshot = computeSnapshot(plan, status, 0, reducedMotion, explicitStepIndex, stepTriggerNonce);

  const emit = (): void => {
    for (const listener of listeners) {
      listener(snapshot);
    }
  };

  const stopLoop = (): void => {
    if (intervalHandle !== null) {
      clearInterval(intervalHandle);
      intervalHandle = null;
    }
  };

  const stepToVoiceClip = (step: PourStep): BeanjaminVoiceClip => {
    if (step.kind === "bloom") return "bloom";
    if (step.kind === "drawdown") return "drawdown";
    if (step.kind === "agitate") return "swirl";
    return "pour_next";
  };

  const announceStepIfChanged = (next: BrewTimerSnapshot): void => {
    if (!options.audio) return;
    if (next.status === "complete" && lastAnnouncedStep !== Number.MAX_SAFE_INTEGER) {
      lastAnnouncedStep = Number.MAX_SAFE_INTEGER;
      options.audio.playCue("finish");
      options.audio.playVoiceClip("brew_done", "Brew complete. Ready to swirl and taste.");
      return;
    }
    if (next.status === "running" && next.activeStep && next.activeStepIndex !== lastAnnouncedStep) {
      lastAnnouncedStep = next.activeStepIndex;
      const cueKind = next.activeStep.kind === "bloom" ? "bloom" : "step";
      options.audio.playCue(cueKind);
      options.audio.playVoiceClip(
        stepToVoiceClip(next.activeStep),
        `${next.activeStep.label}. ${next.activeStep.instruction}`,
      );
    }
  };

  const tick = (nowMs: number = nowFn()): BrewTimerSnapshot => {
    const elapsedS = currentElapsedS(nowMs);
    if (elapsedS > 0) {
      explicitStepIndex = null;
    }
    const clampedElapsed = Math.min(elapsedS, plan.totalTimeS);
    if (status === "running" && elapsedS >= plan.totalTimeS) {
      accumulatedMs = plan.totalTimeS * 1000;
      status = "complete";
      stopLoop();
      if (!completionTriggered) {
        completionTriggered = true;
        stepTriggerNonce += 1;
      }
    } else if (status === "running") {
      const nextStepIdx = resolveActiveStepIndex(plan.steps, clampedElapsed, explicitStepIndex);
      if (nextStepIdx > lastTriggeredStepIndex) {
        lastTriggeredStepIndex = nextStepIdx;
        stepTriggerNonce += 1;
      }
    }
    snapshot = computeSnapshot(
      plan,
      status,
      clampedElapsed,
      reducedMotion,
      explicitStepIndex,
      stepTriggerNonce,
    );
    announceStepIfChanged(snapshot);
    emit();
    return snapshot;
  };

  const startLoop = (): void => {
    stopLoop();
    intervalHandle = setInterval(() => {
      tick();
    }, tickIntervalMs);
  };

  return {
    setPlan(nextPlan: BrewTimerPlan, nextReducedMotion?: boolean): void {
      stopLoop();
      plan = nextPlan;
      if (nextReducedMotion !== undefined) {
        reducedMotion = nextReducedMotion;
      }
      status = "idle";
      accumulatedMs = 0;
      startedAtMs = 0;
      lastAnnouncedStep = -1;
      explicitStepIndex = null;
      lastTriggeredStepIndex = 0;
      completionTriggered = false;
      snapshot = computeSnapshot(plan, status, 0, reducedMotion, explicitStepIndex, stepTriggerNonce);
      emit();
    },
    start(): void {
      if (status === "running") return;
      if (status === "complete") {
        accumulatedMs = 0;
        lastAnnouncedStep = -1;
        explicitStepIndex = null;
        lastTriggeredStepIndex = 0;
        completionTriggered = false;
      }
      options.audio?.playCue("click");
      status = "running";
      startedAtMs = nowFn();
      stepTriggerNonce += 1;
      startLoop();
      tick(startedAtMs);
    },
    pause(): void {
      if (status !== "running") return;
      options.audio?.playCue("click");
      const now = nowFn();
      accumulatedMs += Math.max(0, now - startedAtMs);
      status = "paused";
      stopLoop();
      tick(now);
    },
    resume(): void {
      if (status !== "paused") return;
      options.audio?.playCue("click");
      status = "running";
      startedAtMs = nowFn();
      stepTriggerNonce += 1;
      startLoop();
      tick(startedAtMs);
    },
    toggle(): void {
      if (status === "running") {
        this.pause();
      } else if (status === "paused") {
        this.resume();
      } else {
        this.start();
      }
    },
    nextStep(): void {
      if (plan.steps.length === 0) return;
      const nextIdx = snapshot.activeStepIndex + 1;
      if (nextIdx >= plan.steps.length) {
        accumulatedMs = plan.totalTimeS * 1000;
        explicitStepIndex = null;
        status = "complete";
        completionTriggered = true;
        stepTriggerNonce += 1;
        stopLoop();
        tick(nowFn());
        return;
      }
      const targetStep = plan.steps[nextIdx]!;
      accumulatedMs = targetStep.startTimeS * 1000;
      explicitStepIndex = targetStep.startTimeS <= 0 ? nextIdx : null;
      lastTriggeredStepIndex = nextIdx;
      stepTriggerNonce += 1;
      startedAtMs = nowFn();
      if (status === "idle") {
        status = "paused";
      }
      tick(startedAtMs);
    },
    prevStep(): void {
      if (plan.steps.length === 0) return;
      const prevIdx = Math.max(0, snapshot.activeStepIndex - 1);
      const targetStep = plan.steps[prevIdx]!;
      accumulatedMs = targetStep.startTimeS * 1000;
      explicitStepIndex = targetStep.startTimeS <= 0 ? prevIdx : null;
      lastTriggeredStepIndex = prevIdx;
      completionTriggered = false;
      startedAtMs = nowFn();
      if (status === "complete") {
        status = "paused";
      }
      lastAnnouncedStep = prevIdx - 1;
      tick(startedAtMs);
    },
    reset(): void {
      stopLoop();
      status = "idle";
      accumulatedMs = 0;
      startedAtMs = 0;
      lastAnnouncedStep = -1;
      explicitStepIndex = null;
      lastTriggeredStepIndex = 0;
      completionTriggered = false;
      snapshot = computeSnapshot(plan, status, 0, reducedMotion, explicitStepIndex, stepTriggerNonce);
      emit();
    },
    tick,
    getSnapshot(): BrewTimerSnapshot {
      return snapshot;
    },
    subscribe(listener: (next: BrewTimerSnapshot) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose(): void {
      stopLoop();
      listeners.clear();
    },
  };
}
