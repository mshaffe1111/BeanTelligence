import { BREW_METHODS } from "../core/index.ts";
import type {
  BeanjaminMood,
  BrewMethodId,
  BrewRecipe,
  BrewTechniqueId,
  PourStep,
  PourTrajectoryKind,
  RoastLevel,
  Scene3DPhase,
  Scene3DState,
} from "../core/index.ts";
import type { TimeOfDayMood } from "../scene3d/index.ts";
import type { KalitaVariantId } from "../ui/types.ts";
import type { AudioCueController, BeanjaminVoiceClip } from "./audio.ts";

export type BrewTimerStatus = "idle" | "running" | "paused" | "complete";

/** Deterministic 26-brewer step choreography action kinds (`BT-164`). */
export type StepActionKind =
  | "bloom"
  | "spiral_pour"
  | "center_pour"
  | "moat_pour"
  | "steep"
  | "valve_release"
  | "plunge"
  | "lever_pull"
  | "siphon_up"
  | "siphon_down"
  | "swirl"
  | "drawdown"
  | "machine_milk"
  | "machine_espresso";

/** Scene3D `ActiveBrewStepKind` choreography mirror (`BT-164`). */
export type ActiveBrewStepKind =
  | "pour_spiral"
  | "pour_center"
  | "bloom"
  | "steep_closed"
  | "valve_release"
  | "plunge_press"
  | "lever_pull"
  | "drawdown"
  | "swirl"
  | "machine_extract";

/** Physical brewer/tool motion cue for `#/brew` 3D Instrument Coach (`BT-176`). */
export type InstrumentMotionCue =
  | "close_valve"
  | "open_valve"
  | "stir_crust"
  | "swirl_gentle"
  | "shake_level"
  | "tamp_level"
  | "plunge_steady"
  | "lever_pull";

export type BrewScene3DState = Omit<Scene3DState, "pourHeightCm"> & {
  /** Normalized progress within the active PourStep (`0..1`) for plunges, levers & drains (`BT-164`). */
  readonly stepProgress01?: number;
  /** Steep-and-release valve state (`switch`, `clever`, `nextlevel_pulsar`): `false` while closed/steeping, `true` on release/drain (`BT-164`). */
  readonly valveOpen?: boolean;
  /** Lowercased active step kind/label/agitation summary for deterministic 3D motion selection (`BT-164`). */
  readonly activeStepAction?: string;
  /** Human-readable active step label forwarded to `BrewStage3D` (`BT-164`). */
  readonly stepActionLabel?: string;
  /** 14-kind deterministic choreography verb across all 26 brewers (`BT-164`). */
  readonly stepActionKind?: StepActionKind | string;
  /** `sceneTypes.ts` choreography mirror verb (`BT-164`). */
  readonly activeStepKind?: ActiveBrewStepKind;
  /** Active Kalita family vessel variant (`BT-165`). */
  readonly kalitaVariant?: KalitaVariantId;
  /** Live gooseneck spout height above bed in cm (`2.5..11`, `null` when retracted/non-kettle) (`BT-176`/`BT-186`). */
  readonly pourHeightCm?: number | null;
  /** Research-backed gooseneck pour trajectory across the coffee bed (`BT-186`). */
  readonly pourTrajectory?: PourTrajectoryKind;
  /** Normalized outer pour trajectory radius `[0..1.25]` relative to coffee bed radius R (`BT-186`). */
  readonly pourRadiusMax01?: number;
  /** Crisp human trajectory badge for the active step (`BT-186`). */
  readonly pourTrajectoryLabel?: string;
  /** Plain-English fluid-dynamics explanation for the active step (`BT-186`). */
  readonly pourTrajectoryWhy?: string;
  /** True when kettle is retracted upright ("STOP POURING & REST" window, idle, drawdown, or non-kettle) (`BT-176`). */
  readonly kettleRetracted?: boolean;
  /** Active physical tool/hand gesture cue (`BT-176`). */
  readonly instrumentMotionCue?: InstrumentMotionCue | null;
  /** Active pre-brew scrubbed step index when previewing steps before Start Pour (`BT-176`). */
  readonly previewStepIndex?: number | null;
  /** Sprint 15: Living `#/` Coffee Bar time-of-day atmospheric lighting mood. */
  readonly timeOfDayMood?: TimeOfDayMood;
  /** Sprint 15: Live post-pour `TRPM5` cup cooling temperature in °F for 3D steam relaxation. */
  readonly postPourCoolingTempF?: number | null;
};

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
  readonly scene3d: BrewScene3DState;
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

const VALVED_STEEP_RELEASE_METHODS: ReadonlySet<BrewMethodId> = new Set([
  "switch",
  "clever",
  "nextlevel_pulsar",
]);

const KETTLE_POUR_METHODS: ReadonlySet<BrewMethodId> = new Set([
  "v60",
  "kalita",
  "chemex",
  "switch",
  "clever",
  "aeropress",
  "press",
  "phin",
  "orea_v4",
  "origami",
  "april",
  "fellow_stagg_x",
  "cafec_deep_27",
  "timemore_b75",
  "nextlevel_pulsar",
  "ceado_hoop",
]);

function computeActivePourDurationS(
  step: PourStep,
  prevCumulativeWaterG: number,
  stepDurationS: number,
): { readonly stepWaterDeltaG: number; readonly activePourDurationS: number } {
  const stepWaterDeltaG = Math.max(
    step.pourWaterG ?? 0,
    Math.max(0, step.cumulativeWaterG - prevCumulativeWaterG),
  );
  const canPourInStep =
    stepWaterDeltaG > 0 &&
    (step.kind === "bloom" ||
      step.kind === "pour" ||
      step.kind === "ice" ||
      (step.kind === "steep" && step.pourWaterG > 0));
  if (!canPourInStep) {
    return { stepWaterDeltaG: 0, activePourDurationS: 0 };
  }
  const flowGps =
    typeof step.flowRateGps === "number" &&
    Number.isFinite(step.flowRateGps) &&
    step.flowRateGps > 0.5
      ? step.flowRateGps
      : 4.5;
  const rawPourDurS = stepWaterDeltaG / flowGps;
  const activePourDurationS = Math.max(
    Math.min(4, stepDurationS),
    Math.min(stepDurationS, rawPourDurS),
  );
  return { stepWaterDeltaG, activePourDurationS };
}

function resolvePourHeightCm(
  plan: BrewTimerPlan,
  activeStep: PourStep | null,
  isActivelyPouring: boolean,
  stallRescueActive: boolean,
): number | null {
  if (!isActivelyPouring || !activeStep || !KETTLE_POUR_METHODS.has(plan.methodId)) {
    return null;
  }
  if (stallRescueActive) {
    return 3;
  }
  // BT-186: Honor Core's fluid-dynamics step pourHeightCm (`2.5..11` cm) when present
  if (
    typeof activeStep.pourHeightCm === "number" &&
    Number.isFinite(activeStep.pourHeightCm) &&
    activeStep.pourHeightCm > 0
  ) {
    return activeStep.pourHeightCm;
  }
  if (
    activeStep.kind === "bloom" ||
    plan.techniqueId === "osmotic_flow" ||
    plan.techniqueId === "gagne_zero_bypass" ||
    plan.methodId === "cafec_deep_27"
  ) {
    return 3;
  }
  return 11;
}

function resolveScenePourTrajectory(
  plan: BrewTimerPlan,
  status: BrewTimerStatus,
  activeStep: PourStep | null,
  isWithinPourWindow: boolean,
  stallRescueActive: boolean,
): {
  readonly pourTrajectory: PourTrajectoryKind;
  readonly pourRadiusMax01: number;
  readonly pourTrajectoryLabel?: string;
  readonly pourTrajectoryWhy?: string;
} {
  // BT-196.4: Return 'none' when idle/complete, outside a pour window (post-pour rest, steep,
  // or drawdown), or on non-kettle brewers — while keeping the real trajectory alive when
  // running OR paused/stepped inside a pour step's active pour window!
  if (
    status === "idle" ||
    status === "complete" ||
    !activeStep ||
    !isWithinPourWindow ||
    !KETTLE_POUR_METHODS.has(plan.methodId)
  ) {
    return { pourTrajectory: "none", pourRadiusMax01: 0 };
  }
  if (stallRescueActive) {
    return {
      pourTrajectory: "center_column",
      pourRadiusMax01: 0.12,
      pourTrajectoryLabel: "Center Rescue · 3 cm",
      pourTrajectoryWhy:
        "Stall rescue locks a calm 3 cm center column to keep bed fines off the paper wall.",
    };
  }
  if (activeStep.pourTrajectory) {
    return {
      pourTrajectory: activeStep.pourTrajectory,
      pourRadiusMax01:
        typeof activeStep.pourRadiusMax01 === "number" && Number.isFinite(activeStep.pourRadiusMax01)
          ? activeStep.pourRadiusMax01
          : activeStep.pourTrajectory === "none"
            ? 0
            : 0.6,
      ...(activeStep.pourTrajectoryLabel
        ? { pourTrajectoryLabel: activeStep.pourTrajectoryLabel }
        : {}),
      ...(activeStep.pourTrajectoryWhy
        ? { pourTrajectoryWhy: activeStep.pourTrajectoryWhy }
        : {}),
    };
  }
  if (plan.methodId === "ceado_hoop") {
    return { pourTrajectory: "outer_moat", pourRadiusMax01: 1.16 };
  }
  if (plan.methodId === "nextlevel_pulsar") {
    return { pourTrajectory: "dispersion_screen", pourRadiusMax01: 0.68 };
  }
  if (plan.methodId === "cafec_deep_27") {
    return { pourTrajectory: "center_column", pourRadiusMax01: 0.15 };
  }
  return { pourTrajectory: "full_spiral", pourRadiusMax01: 0.85 };
}

function resolveInstrumentMotionCue(
  plan: BrewTimerPlan,
  status: BrewTimerStatus,
  activeStep: PourStep | null,
  elapsedInStepS: number,
  activePourDurationS: number,
  valveOpen: boolean | undefined,
  stepActionKind: StepActionKind | undefined,
): InstrumentMotionCue | null {
  if (status === "idle" || status === "complete" || !activeStep) {
    return null;
  }
  const text = `${activeStep.label} ${activeStep.instruction} ${activeStep.agitationCue ?? ""}`.toLowerCase();

  // 1. Espresso / Flair 58 prep tamp & lever pull
  if (plan.methodId === "flair_58") {
    if (activeStep.kind === "prep" || /\b(tamp|level\s+puck)\b/.test(text)) {
      return "tamp_level";
    }
    if (stepActionKind === "lever_pull") {
      return "lever_pull";
    }
  }
  if (plan.methodId === "espresso" && (activeStep.kind === "prep" || /\b(tamp|level\s+puck)\b/.test(text))) {
    return "tamp_level";
  }

  // 2. AeroPress & French Press plunge
  if (stepActionKind === "plunge") {
    return "plunge_steady";
  }

  // 3. Valved steep-and-release open / close cues
  if (VALVED_STEEP_RELEASE_METHODS.has(plan.methodId)) {
    if (valveOpen === true && stepActionKind === "valve_release") {
      return "open_valve";
    }
    if (valveOpen === false && (activeStep.kind === "prep" || elapsedInStepS <= 6)) {
      return "close_valve";
    }
  }

  // 4. Post-pour agitation window (first ~5.5s after kettle stops pouring) or explicit agitate / drawdown steps
  const inPostPourAgitationWindow =
    activePourDurationS > 0 &&
    elapsedInStepS >= activePourDurationS &&
    elapsedInStepS <= activePourDurationS + 5.5;
  const isAgitationStep =
    activeStep.kind === "agitate" ||
    activeStep.kind === "drawdown" ||
    activeStep.kind === "steep" ||
    (activeStep.kind === "bloom" && elapsedInStepS >= activePourDurationS) ||
    inPostPourAgitationWindow;

  if (isAgitationStep) {
    if (/\b(swirl|rao\s+spin|leveling\s+spin|wiggle)\b/.test(text)) {
      return "swirl_gentle";
    }
    if (/\b(stir|crust|paddle|spoon|fold|break\s+crust)\b/.test(text)) {
      return "stir_crust";
    }
    if (/\b(shake|dry\s+level|tap\s+level)\b/.test(text)) {
      return "shake_level";
    }
  }

  if (plan.methodId === "xbloom" && /\b(shake|agitat)\b/.test(text)) {
    return "shake_level";
  }

  return null;
}

function resolveValveOpenState(
  plan: BrewTimerPlan,
  status: BrewTimerStatus,
  activeStep: PourStep | null,
): boolean | undefined {
  if (!VALVED_STEEP_RELEASE_METHODS.has(plan.methodId)) {
    return undefined;
  }
  if (status === "idle") return false;
  if (status === "complete") return true;
  if (!activeStep) return false;
  if (activeStep.valveState === "closed") return false;
  if (activeStep.valveState === "open") return true;
  if (activeStep.kind === "drawdown" || activeStep.kind === "finish") {
    return true;
  }
  const summary = `${activeStep.label} ${activeStep.instruction}`.toLowerCase();
  if (
    /\b(open\s+switch|open\s+valve|release\s+valve|release\s+switch|drain|drawdown|set\s+on\s+carafe|flip\s+switch\s+down)\b/.test(
      summary,
    )
  ) {
    return true;
  }
  return false;
}

function buildActiveStepAction(
  status: BrewTimerStatus,
  phase: Scene3DPhase,
  activeStep: PourStep | null,
): string {
  if (status === "idle") return "idle";
  if (status === "complete") return "complete";
  if (!activeStep) return phase;
  return [
    activeStep.kind,
    activeStep.label,
    activeStep.agitationCue,
    activeStep.valveState ? `valve ${activeStep.valveState}` : "",
  ]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(" | ")
    .toLowerCase();
}

function resolveStepActionKind(
  plan: BrewTimerPlan,
  status: BrewTimerStatus,
  activeStep: PourStep | null,
  valveOpen: boolean | undefined,
): StepActionKind | undefined {
  if (status === "idle" || !activeStep) return undefined;
  if (status === "complete") return "drawdown";
  const text = `${activeStep.label} ${activeStep.instruction} ${activeStep.agitationCue ?? ""}`.toLowerCase();

  // 1. Automated & espresso machines
  if (plan.methodId === "philips5500") {
    return /\b(lattego|milk|foam|froth|steam)\b/.test(text) ? "machine_milk" : "machine_espresso";
  }
  if (plan.methodId === "espresso") {
    return "machine_espresso";
  }

  // 2. Flair 58 manual lever press
  if (plan.methodId === "flair_58") {
    if (activeStep.kind === "press" || /\b(lever|pull|pre-infus|bar|pressure|extract)\b/.test(text)) {
      return "lever_pull";
    }
    return activeStep.kind === "bloom" ? "bloom" : "lever_pull";
  }

  // 3. Vacuum Siphon thermal rise & vacuum drawdown
  if (plan.methodId === "siphon") {
    if (
      activeStep.kind === "drawdown" ||
      /\b(cool|remove\s+heat|drawdown|vacuum|pull\s+down|lower\s+bulb)\b/.test(text)
    ) {
      return "siphon_down";
    }
    if (
      activeStep.kind === "prep" ||
      activeStep.kind === "pour" ||
      /\b(heat|rise|ascend|upper|vapor|boil)\b/.test(text)
    ) {
      return "siphon_up";
    }
    if (activeStep.kind === "agitate" || /\b(stir|paddle|swirl)\b/.test(text)) {
      return "swirl";
    }
    return "steep";
  }

  // 4. Plunger brewers (AeroPress & French Press)
  if (
    (plan.methodId === "aeropress" || plan.methodId === "press") &&
    (activeStep.kind === "press" || /\b(plunge|press\s+down|slow\s+press|steady\s+press|push)\b/.test(text))
  ) {
    return "plunge";
  }

  // 5. Ceado Hoop radial outer moat pour
  if (
    plan.methodId === "ceado_hoop" &&
    (activeStep.kind === "pour" || activeStep.kind === "bloom" || /\b(moat|outer\s+ring|radial)\b/.test(text))
  ) {
    return "moat_pour";
  }

  // 6. Valved steep-and-release brewers (Hario Switch, Clever Dripper, NextLevel Pulsar)
  if (VALVED_STEEP_RELEASE_METHODS.has(plan.methodId)) {
    if (
      valveOpen === true &&
      (activeStep.kind === "drawdown" ||
        /\b(release|open\s+switch|open\s+valve|set\s+on\s+carafe|drain)\b/.test(text))
    ) {
      return "valve_release";
    }
    if (valveOpen === false && (activeStep.kind === "steep" || activeStep.pourWaterG === 0)) {
      return "steep";
    }
  }

  // 7. Standard pour-over & immersion step kinds across all remaining brewers
  switch (activeStep.kind) {
    case "bloom":
      return "bloom";
    case "agitate":
      return "swirl";
    case "steep":
      return "steep";
    case "press":
      return "plunge";
    case "drawdown":
    case "finish":
      return /\b(swirl|rao\s+spin)\b/.test(activeStep.label.toLowerCase()) ? "swirl" : "drawdown";
    case "pour":
    case "ice":
      if (
        plan.methodId === "cafec_deep_27" ||
        /\b(center|dead-center|vertical|nickel|dime|middle)\b/.test(text)
      ) {
        return "center_pour";
      }
      if (/\b(moat|outer\s+ring)\b/.test(text)) {
        return "moat_pour";
      }
      return "spiral_pour";
    case "prep":
      return "bloom";
  }
}

function mapStepActionKindToActiveBrewStepKind(
  kind: StepActionKind | undefined,
): ActiveBrewStepKind | undefined {
  if (!kind) return undefined;
  switch (kind) {
    case "bloom":
      return "bloom";
    case "spiral_pour":
    case "moat_pour":
      return "pour_spiral";
    case "center_pour":
      return "pour_center";
    case "steep":
    case "siphon_up":
      return "steep_closed";
    case "valve_release":
      return "valve_release";
    case "plunge":
      return "plunge_press";
    case "lever_pull":
      return "lever_pull";
    case "swirl":
      return "swirl";
    case "drawdown":
    case "siphon_down":
      return "drawdown";
    case "machine_milk":
    case "machine_espresso":
      return "machine_extract";
  }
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
  stallRescueActive = false,
): BrewTimerSnapshot {
  const safeTotalS = Math.max(1, plan.totalTimeS);
  const clampedElapsed = Math.max(0, Math.min(safeTotalS, elapsedS));
  const progress01 = clamp01(clampedElapsed / safeTotalS);

  const activeStepIndex = resolveActiveStepIndex(plan.steps, clampedElapsed, explicitStepIndex);
  const activeStep = plan.steps[activeStepIndex] ?? null;

  const prevCumulative =
    activeStepIndex > 0 ? (plan.steps[activeStepIndex - 1]?.cumulativeWaterG ?? 0) : 0;
  const stepDurationS = activeStep
    ? Math.max(0.5, activeStep.endTimeS - activeStep.startTimeS)
    : 1;
  const elapsedInStepS = activeStep ? Math.max(0, clampedElapsed - activeStep.startTimeS) : 0;
  const { stepWaterDeltaG, activePourDurationS } = activeStep
    ? computeActivePourDurationS(activeStep, prevCumulative, stepDurationS)
    : { stepWaterDeltaG: 0, activePourDurationS: 0 };

  let liveTargetWaterG = 0;
  if (status === "complete") {
    liveTargetWaterG = plan.totalWaterG;
  } else if (activeStep) {
    const pourFraction =
      activePourDurationS > 0
        ? clamp01(elapsedInStepS / activePourDurationS)
        : clamp01(elapsedInStepS / stepDurationS);
    liveTargetWaterG = Math.round(
      prevCumulative + (activeStep.cumulativeWaterG - prevCumulative) * pourFraction,
    );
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
    const localP = clamp01(elapsedInStepS / Math.max(1, stepDurationS));
    slurryBloom01 = Math.sin(localP * Math.PI);
  } else if (phase === "pour" || phase === "steep") {
    slurryBloom01 = 0.28;
  }

  // BT-176 & BT-196.4: Separate being inside a pour step's pour window (including paused/stepped
  // preview so Auto camera stays overhead & shows the target trajectory bullseye!) from actively
  // streaming kettle water while running (`isActivelyPouring`).
  const isWithinPourWindow =
    (status === "running" || status === "paused") &&
    activeStep !== null &&
    stepWaterDeltaG > 0 &&
    activePourDurationS > 0 &&
    elapsedInStepS < activePourDurationS;

  const isActivelyPouring = status === "running" && isWithinPourWindow;

  const kettleRetracted = !isActivelyPouring || !KETTLE_POUR_METHODS.has(plan.methodId);
  const pourHeightCm = resolvePourHeightCm(plan, activeStep, isActivelyPouring, stallRescueActive);
  const resolvedTrajectory = resolveScenePourTrajectory(
    plan,
    status,
    activeStep,
    isWithinPourWindow,
    stallRescueActive,
  );
  const pourFlowRate01 = isActivelyPouring ? clamp01((activeStep?.flowRateGps ?? 4.5) / 8) : 0;
  const beanjamin = mapPhaseToBeanjamin(phase, activeStep, plan.prepTip);

  // Smooth modeled extraction trajectory during live brew
  const eyCurve = 1 - Math.exp(-3.1 * progress01);
  const extractionEyPct = status === "idle" ? 0 : Math.round(plan.targetEyPct * eyCurve * 10) / 10;
  const tdsPct = status === "idle" ? 0 : Math.round(plan.targetTdsPct * (0.4 + 0.6 * eyCurve) * 100) / 100;

  const isPaused = status === "paused";
  const stepProgress01 =
    status === "idle"
      ? 0
      : status === "complete"
        ? 1
        : activeStep
          ? Math.round(clamp01(elapsedInStepS / stepDurationS) * 1000) / 1000
          : progress01;
  const valveOpen = resolveValveOpenState(plan, status, activeStep);
  const activeStepAction = buildActiveStepAction(status, phase, activeStep);
  const stepActionKind = resolveStepActionKind(plan, status, activeStep, valveOpen);
  const activeStepKind = mapStepActionKindToActiveBrewStepKind(stepActionKind);
  const instrumentMotionCue = resolveInstrumentMotionCue(
    plan,
    status,
    activeStep,
    elapsedInStepS,
    activePourDurationS,
    valveOpen,
    stepActionKind,
  );
  const stepActionLabel =
    status === "idle"
      ? "Ready to Brew"
      : status === "complete"
        ? "Brew Complete"
        : activeStep?.label || undefined;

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
      stepProgress01,
      ...(valveOpen !== undefined ? { valveOpen } : {}),
      activeStepAction,
      ...(stepActionLabel ? { stepActionLabel } : {}),
      ...(stepActionKind ? { stepActionKind } : {}),
      ...(activeStepKind ? { activeStepKind } : {}),
      pourHeightCm,
      pourTrajectory: resolvedTrajectory.pourTrajectory,
      pourRadiusMax01: resolvedTrajectory.pourRadiusMax01,
      ...(resolvedTrajectory.pourTrajectoryLabel
        ? { pourTrajectoryLabel: resolvedTrajectory.pourTrajectoryLabel }
        : {}),
      ...(resolvedTrajectory.pourTrajectoryWhy
        ? { pourTrajectoryWhy: resolvedTrajectory.pourTrajectoryWhy }
        : {}),
      kettleRetracted,
      instrumentMotionCue,
      previewStepIndex: null,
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

export function buildPreviewScene3DState(
  plan: BrewTimerPlan,
  stepIndex: number,
  reducedMotion = false,
  stallRescueActive = false,
): { readonly scene3d: BrewScene3DState; readonly targetWaterG: number; readonly sampleElapsedS: number } {
  const maxIdx = Math.max(0, plan.steps.length - 1);
  const safeIdx = Math.max(0, Math.min(maxIdx, Math.round(stepIndex)));
  const step = plan.steps[safeIdx] ?? null;
  const prevCumulative = safeIdx > 0 ? (plan.steps[safeIdx - 1]?.cumulativeWaterG ?? 0) : 0;
  const stepDurationS = step ? Math.max(0.5, step.endTimeS - step.startTimeS) : 1;
  const { activePourDurationS } = step
    ? computeActivePourDurationS(step, prevCumulative, stepDurationS)
    : { activePourDurationS: 0 };
  const sampleOffsetS =
    activePourDurationS > 0
      ? Math.min(activePourDurationS * 0.45, stepDurationS * 0.45)
      : stepDurationS * 0.45;
  const sampleElapsedS = step ? step.startTimeS + sampleOffsetS : 0;
  const snap = computeSnapshot(
    plan,
    "running",
    sampleElapsedS,
    reducedMotion,
    safeIdx,
    0,
    stallRescueActive,
  );
  return {
    scene3d: {
      ...snap.scene3d,
      stepProgress01: 0.45,
      previewStepIndex: safeIdx,
    },
    targetWaterG: snap.liveTargetWaterG,
    sampleElapsedS: Math.round(sampleElapsedS * 10) / 10,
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
  let lastCountdownKey = "";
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

  const announceCountdownIfDue = (next: BrewTimerSnapshot): void => {
    if (!options.audio?.playCountdownPip) return;
    if (next.status !== "running" || !next.activeStep) return;
    const step = next.activeStep;
    const stepDurationS = step.endTimeS - step.startTimeS;
    if (stepDurationS < 5) return;
    const remainingS = step.endTimeS - next.elapsedS;
    if (remainingS <= 0.05 || remainingS > 3.05) return;
    const hasUpcomingTransition =
      next.activeStepIndex + 1 < plan.steps.length || step.endTimeS >= plan.totalTimeS;
    if (!hasUpcomingTransition) return;
    const sec = Math.ceil(remainingS);
    if (sec !== 3 && sec !== 2 && sec !== 1) return;
    const key = `${next.activeStepIndex}:${sec}`;
    if (key === lastCountdownKey) return;
    lastCountdownKey = key;
    options.audio.playCountdownPip(sec);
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
    announceCountdownIfDue(snapshot);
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
      lastCountdownKey = "";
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
        lastCountdownKey = "";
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
      lastCountdownKey = "";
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
      lastCountdownKey = "";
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
      lastCountdownKey = "";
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
