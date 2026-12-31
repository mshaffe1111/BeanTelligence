import {
  BREW_METHODS,
  DEFAULT_PHILIPS_5500_STATE,
  getMethodWaterBounds,
  getWaterProfile,
  normalizePhilips5500MachineState,
} from "../core/index.ts";
import type {
  AiCoffeeParseResult,
  BrewMethodId,
  BrewRecipe,
  BrewTechniqueId,
  ConciergeMoodId,
  CoolingVesselId,
  CustomPourPulseInput,
  DialInAdvice,
  DialInSymptomId,
  ExperienceLevel,
  HardwareConnectionState,
  HardwareDeviceDescriptor,
  Philips5500MachineState,
  Pulse46Options,
  SavedWorkspaceSnapshot,
  SoundMode,
  TasteAnalyticsFilter,
  TempUnit,
  WaterProfileKey,
  XBloomModelId,
  XBloomRecipeCard,
} from "../core/index.ts";
import type { TimeOfDayMood } from "../scene3d/index.ts";
import type {
  BagPhotoScanResult,
  KalitaVariantId,
  PostPourSipObservation,
  QuickBrewViewModel,
  UiToastMessage,
} from "../ui/types.ts";
import type { BrewScene3DState, BrewTimerSnapshot } from "./brewTimer.ts";
import { resolveLocalHourOverride, resolveTimeOfDayMood } from "./greetings.ts";
import type {
  XBloomMachinePhase,
  XBloomOrchestratorConnectionState,
} from "./hardware/xbloomOrchestrator.ts";
import type { PersistenceHealth } from "./persistence.ts";
import type { AppRoute } from "./router.ts";
import { normalizeKalitaVariant } from "./workspaceController.ts";
import type {
  ActiveFilterMedium,
  KettleHeatingMode,
  PersistedSessionMeta,
} from "./workspaceController.ts";

export interface AppQuickBrewState extends QuickBrewViewModel {
  readonly roaster?: string;
  readonly name?: string;
  readonly origin?: string;
  readonly region?: string;
  readonly elevationM?: number;
  readonly roastDate?: string;
  readonly varietal?: string;
  readonly bagNotes?: readonly string[];
  readonly halfCaf?: boolean;
}

export interface CompletedBrewSetupSnapshot {
  readonly coffeeId: string | null;
  readonly methodId: BrewMethodId;
  readonly methodName: string;
  readonly grindSetting: string;
  readonly doseG: number;
  readonly waterG: number;
  readonly tempF: number;
  readonly tempC: number;
  readonly elapsedS: number;
  readonly measuredWeightG: number | null;
  readonly capturedAt: string;
}

export interface HardwareUiRuntimeState {
  readonly xbloomModel: XBloomModelId;
  readonly activeXBloomCard: XBloomRecipeCard | null;
  readonly xbloomCardUserEdited: boolean;
  readonly xbloomDryRunActive: boolean;
  readonly xbloomDryRunPhase: XBloomMachinePhase;
  readonly xbloomDryRunTempC: number | null;
  readonly xbloomDryRunWeightG: number | null;
  readonly xbloomDryRunPourStep: number;
  readonly xbloomConnectionState: XBloomOrchestratorConnectionState;
  readonly xbloomDeviceName: string;
  readonly xbloomMachinePhase: XBloomMachinePhase;
  readonly xbloomLiveTempC: number | null;
  readonly xbloomLiveWeightG: number | null;
  readonly xbloomActivePourStep: number;
  readonly lastScannedNfcUid: string | null;
  readonly pendingNfcUid: string | null;
  readonly lastMachineScannedPodId: string | null;
  readonly diagnosticLog: readonly string[];
  readonly lastHardwareNotice: string | null;
  readonly scaleConnected: boolean;
  readonly scaleDryRunActive: boolean;
  readonly scaleAutoStart: boolean;
  readonly scaleDeviceName: string;
  readonly liveScaleWeightG: number | null;
  readonly liveScaleFlowGps: number | null;
  readonly refractometerConnected: boolean;
  readonly lastMeasuredTdsPct: number | null;
  readonly lastRefractometerTempC: number | null;
  /** BT-194: Live human-readable 3D GPU & shader pipeline readout for Settings. */
  readonly gpu3dSummary: string;
}

export interface AppState {
  readonly route: AppRoute;
  readonly experienceLevel: ExperienceLevel;
  readonly tempUnit: TempUnit;
  readonly soundMode: SoundMode;
  readonly statusMessage: string;
  readonly toast: UiToastMessage | null;
  readonly persistence: PersistenceHealth;
  readonly bleSupported: boolean;
  readonly nfcSupported: boolean;
  readonly hardwareState: HardwareConnectionState;
  readonly connectedDevices: readonly HardwareDeviceDescriptor[];
  readonly hardwareUi: HardwareUiRuntimeState;
  readonly workspace: SavedWorkspaceSnapshot;
  readonly activeCoffeeId: string | null;
  readonly editingCoffeeId: string | null;
  readonly quickBrew: AppQuickBrewState;
  readonly activeMethodId: BrewMethodId;
  readonly activeTechniqueId: BrewTechniqueId;
  readonly activeGrinderId: string;
  readonly lastStandaloneGrinderId: string;
  readonly activeFilterMedium: ActiveFilterMedium | null;
  readonly targetWaterG: number;
  readonly targetDoseG?: number;
  readonly altitudeFt: number;
  readonly waterProfileKey: WaterProfileKey;
  readonly manualRatio: number | null;
  readonly manualDoseG: number | null;
  readonly ratioLocked: boolean;
  readonly kettleHeatingMode: KettleHeatingMode;
  readonly kalitaVariant: KalitaVariantId;
  readonly philipsMachine: Philips5500MachineState;
  readonly pulse46: Pulse46Options;
  readonly iceSharePct: number;
  readonly customPourPulses: readonly CustomPourPulseInput[] | null;
  readonly activeRecipe: BrewRecipe | null;
  readonly aiGeneratedPrompt: string;
  readonly aiParseResult: AiCoffeeParseResult | null;
  readonly selectedSymptom: DialInSymptomId | "";
  readonly dialInAdvice: DialInAdvice | null;
  readonly nextRecipePreview: BrewRecipe | null;
  readonly stallRescueActive: boolean;
  readonly previewStepIndex: number | null;
  readonly lastCompletedBrewSetup: CompletedBrewSetupSnapshot | null;
  readonly lastBagPhotoScan: BagPhotoScanResult | null;
  readonly tasteAnalyticsFilter: TasteAnalyticsFilter;
  readonly timer: BrewTimerSnapshot;
  readonly scene3d: BrewScene3DState;
  readonly stage3dBackend: string;
  /** Sprint 15: Living `#/` Time-of-Day lighting mood + optional local hour override. */
  readonly timeOfDayMood: TimeOfDayMood;
  readonly localHourOverride: number | null;
  /** Sprint 15: Live post-pour `TRPM5` cooling-cup clock & 1-tap sip notes. */
  readonly coolingVessel: CoolingVesselId;
  readonly coolingStartedAtMs: number | null;
  readonly coolingElapsedS: number;
  readonly coolingSweetSpotChimed: boolean;
  readonly postPourCoolingTempF: number | null;
  readonly postPourSipNotes: readonly PostPourSipObservation[];
  /** Sprint 15: Morning Barista Concierge mood & Blind Sip palate challenge state. */
  readonly conciergeMood: ConciergeMoodId;
  readonly blindTasteActive: boolean;
  readonly blindPickedNotes: readonly string[];
  readonly blindFoilPeeled: boolean;
}

export type StoreListener<T> = (state: Readonly<T>, prevState: Readonly<T>) => void;

export interface AppStore<T extends object> {
  getState(): Readonly<T>;
  setState(updater: Partial<T> | ((prev: Readonly<T>) => T)): void;
  subscribe(listener: StoreListener<T>): () => void;
  dispose(): void;
}

/**
 * Clamps water/yield grams against the canonical Core bounds for `(methodId, techniqueId)` (BT-047 & BT-144)
 * so Espresso (`36 g`, `[18..90]`) and Fellow Prismo concentrate (`58 g`, `[35..90]`) never clamp up to filter water.
 */
export function clampMethodWaterG(
  methodId: BrewMethodId,
  waterG: number,
  techniqueId?: BrewTechniqueId,
): number {
  if (methodId === "aeropress" && techniqueId === "aeropress_prismo") {
    if (!Number.isFinite(waterG)) return 58;
    return Math.max(35, Math.min(90, Math.round(waterG)));
  }
  const bounds = getMethodWaterBounds(methodId);
  if (!Number.isFinite(waterG)) return bounds.defaultG;
  return Math.max(bounds.minG, Math.min(bounds.maxG, Math.round(waterG)));
}

export function createInitialAppState(params: {
  route: AppRoute;
  editingCoffeeId?: string | null;
  persistence: PersistenceHealth;
  bleSupported: boolean;
  nfcSupported?: boolean;
  hardwareState: HardwareConnectionState;
  connectedDevices: readonly HardwareDeviceDescriptor[];
  workspace: SavedWorkspaceSnapshot;
  timer: BrewTimerSnapshot;
  sessionMeta?: PersistedSessionMeta;
  philipsMachine?: Philips5500MachineState;
  activeGrinderId?: string;
}): AppState {
  const session = params.sessionMeta ?? {};
  const persistedCoffee = session.activeCoffeeId
    ? params.workspace.coffees.find(
        (c) => c.id === session.activeCoffeeId || c.coffeeId === session.activeCoffeeId,
      )
    : undefined;
  const firstCoffee = persistedCoffee ?? params.workspace.coffees[0] ?? null;
  const rawAltitude = params.workspace.prefs.gear.altitudeFt;
  const altitudeFt =
    typeof rawAltitude === "number" && Number.isFinite(rawAltitude)
      ? Math.max(0, Math.round(rawAltitude))
      : 0;
  const waterProfileKey = getWaterProfile(params.workspace.prefs.gear.waterProfileKey).key;

  // BT-047: Resolve activeMethodId FIRST and accept persisted water >= 15g clamped to Core bounds
  const activeMethodId: BrewMethodId = session.activeMethodId ?? params.timer.scene3d.methodId;
  const activeMethodSpec = BREW_METHODS[activeMethodId];
  const candidateTechniqueId: BrewTechniqueId =
    session.activeTechniqueId ?? params.timer.scene3d.techniqueId;
  const activeTechniqueId: BrewTechniqueId = activeMethodSpec?.supportsTechniques.includes(
    candidateTechniqueId,
  )
    ? candidateTechniqueId
    : "standard";
  const methodDefaultWaterG =
    activeMethodId === "aeropress" && activeTechniqueId === "aeropress_prismo"
      ? 58
      : getMethodWaterBounds(activeMethodId).defaultG;
  const targetWaterG =
    typeof session.targetWaterG === "number" &&
    Number.isFinite(session.targetWaterG) &&
    session.targetWaterG >= 15
      ? activeMethodId === "aeropress" &&
        activeTechniqueId === "aeropress_prismo" &&
        session.targetWaterG > 90
        ? 58
        : clampMethodWaterG(activeMethodId, session.targetWaterG, activeTechniqueId)
      : methodDefaultWaterG;

  const rawBle = params.workspace.prefs.gear.ble;
  const savedTds =
    typeof rawBle?.["r2LastTdsPct"] === "number" && Number.isFinite(rawBle["r2LastTdsPct"])
      ? rawBle["r2LastTdsPct"]
      : null;
  const savedR2Temp =
    typeof rawBle?.["r2LastTempC"] === "number" && Number.isFinite(rawBle["r2LastTempC"])
      ? rawBle["r2LastTempC"]
      : null;

  const activeGrinderId =
    params.activeGrinderId ??
    session.activeGrinderId ??
    params.workspace.prefs.gear.grinderKey ??
    "timemore-s3";
  const candidateStandalone =
    session.lastStandaloneGrinderId &&
    session.lastStandaloneGrinderId !== "xbloom-omni" &&
    session.lastStandaloneGrinderId !== "philips-5500-ceramic"
      ? session.lastStandaloneGrinderId
      : activeGrinderId !== "xbloom-omni" && activeGrinderId !== "philips-5500-ceramic"
        ? activeGrinderId
        : params.workspace.prefs.gear.grinderKey &&
            params.workspace.prefs.gear.grinderKey !== "xbloom-omni" &&
            params.workspace.prefs.gear.grinderKey !== "philips-5500-ceramic"
          ? params.workspace.prefs.gear.grinderKey
          : "comandante-c40";

  const resolvedEditingCoffee =
    params.route === "entry" && params.editingCoffeeId
      ? params.workspace.coffees.find(
          (c) =>
            c.id === params.editingCoffeeId ||
            c.coffeeId === params.editingCoffeeId ||
            Boolean(c.legacyCoffeeIds?.includes(params.editingCoffeeId!)),
        )
      : undefined;

  return {
    route: params.route,
    experienceLevel: params.workspace.prefs.experienceLevel ?? "newbie",
    tempUnit: params.workspace.prefs.tempUnit ?? "F",
    soundMode: params.workspace.prefs.sound ?? "chime",
    statusMessage:
      params.workspace.counts.coffeeCount > 0
        ? `Restored ${params.workspace.counts.coffeeCount} coffees & ${params.workspace.counts.brewCount} brews from local vault.`
        : "Local-first coffee studio ready.",
    toast: null,
    persistence: params.persistence,
    bleSupported: params.bleSupported,
    nfcSupported: Boolean(params.nfcSupported),
    hardwareState: params.hardwareState,
    connectedDevices: params.connectedDevices,
    hardwareUi: {
      xbloomModel: "studio",
      activeXBloomCard: null,
      xbloomCardUserEdited: false,
      xbloomDryRunActive: false,
      xbloomDryRunPhase: "idle",
      xbloomDryRunTempC: null,
      xbloomDryRunWeightG: null,
      xbloomDryRunPourStep: 0,
      xbloomConnectionState: "disconnected",
      xbloomDeviceName: "",
      xbloomMachinePhase: "idle",
      xbloomLiveTempC: null,
      xbloomLiveWeightG: null,
      xbloomActivePourStep: 0,
      lastScannedNfcUid: null,
      pendingNfcUid: null,
      lastMachineScannedPodId: null,
      diagnosticLog: [],
      lastHardwareNotice: null,
      scaleConnected: false,
      scaleDryRunActive: false,
      scaleAutoStart: true,
      scaleDeviceName: "",
      liveScaleWeightG: null,
      liveScaleFlowGps: null,
      refractometerConnected: false,
      lastMeasuredTdsPct: savedTds,
      lastRefractometerTempC: savedR2Temp,
      gpu3dSummary: "",
    },
    workspace: params.workspace,
    activeCoffeeId: firstCoffee?.id ?? null,
    editingCoffeeId: resolvedEditingCoffee?.id ?? null,
    quickBrew: {
      active: false,
      label: "Quick Single-Dose Brew",
      roastLevel: "medium_light",
      process: "washed",
      decaf: false,
      elevationClass: "high",
    },
    activeMethodId,
    activeTechniqueId,
    activeGrinderId,
    lastStandaloneGrinderId: candidateStandalone,
    activeFilterMedium: session.activeFilterMedium ?? null,
    targetWaterG,
    targetDoseG: typeof session.manualDoseG === "number" ? session.manualDoseG : undefined,
    altitudeFt,
    waterProfileKey,
    manualRatio: typeof session.manualRatio === "number" ? session.manualRatio : null,
    manualDoseG: typeof session.manualDoseG === "number" ? session.manualDoseG : null,
    ratioLocked: session.ratioLocked ?? true,
    kettleHeatingMode: session.kettleHeatingMode ?? "pid",
    kalitaVariant: normalizeKalitaVariant(
      session.kalitaVariant ??
        params.workspace.prefs.gear.rawExtra?.["kalitaVariant"] ??
        (params.workspace.prefs.gear as { kalitaVariant?: unknown }).kalitaVariant,
    ),
    philipsMachine: params.philipsMachine
      ? normalizePhilips5500MachineState(params.philipsMachine)
      : { ...DEFAULT_PHILIPS_5500_STATE },
    pulse46: { balance: "balanced", strength: "medium" },
    iceSharePct: 40,
    customPourPulses: null,
    activeRecipe: null,
    aiGeneratedPrompt: "",
    aiParseResult: null,
    selectedSymptom: "",
    dialInAdvice: null,
    nextRecipePreview: null,
    stallRescueActive: false,
    previewStepIndex: null,
    lastCompletedBrewSetup: null,
    lastBagPhotoScan: null,
    tasteAnalyticsFilter: {},
    timer: params.timer,
    scene3d: params.timer.scene3d,
    stage3dBackend: "initializing",
    timeOfDayMood: resolveTimeOfDayMood(),
    localHourOverride: resolveLocalHourOverride(),
    coolingVessel: "ceramic_mug",
    coolingStartedAtMs: null,
    coolingElapsedS: 0,
    coolingSweetSpotChimed: false,
    postPourCoolingTempF: null,
    postPourSipNotes: [],
    conciergeMood: "bright_juicy",
    blindTasteActive: false,
    blindPickedNotes: [],
    blindFoilPeeled: false,
  };
}

export function setTasteAnalyticsFilter(
  store: AppStore<AppState>,
  filter: TasteAnalyticsFilter,
): void {
  store.setState({
    tasteAnalyticsFilter: { ...filter },
  });
}

export function createAppStore<T extends object>(initialState: T): AppStore<T> {
  let currentState: T = { ...initialState };
  const listeners = new Set<StoreListener<T>>();

  return {
    getState(): Readonly<T> {
      return currentState;
    },
    setState(updater: Partial<T> | ((prev: Readonly<T>) => T)): void {
      const prevState = currentState;
      const nextState =
        typeof updater === "function"
          ? updater(prevState)
          : {
              ...prevState,
              ...updater,
            };
      if (Object.is(nextState, prevState)) return;
      currentState = nextState;
      for (const listener of listeners) {
        listener(currentState, prevState);
      }
    },
    subscribe(listener: StoreListener<T>): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose(): void {
      listeners.clear();
    },
  };
}
