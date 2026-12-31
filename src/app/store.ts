import { getMethodWaterBounds, getWaterProfile } from "../core/index.ts";
import type {
  AiCoffeeParseResult,
  BrewMethodId,
  BrewRecipe,
  BrewTechniqueId,
  DialInAdvice,
  DialInSymptomId,
  ExperienceLevel,
  HardwareConnectionState,
  HardwareDeviceDescriptor,
  Pulse46Options,
  SavedWorkspaceSnapshot,
  Scene3DState,
  SoundMode,
  TasteAnalyticsFilter,
  TempUnit,
  WaterProfileKey,
} from "../core/index.ts";
import type { UiToastMessage } from "../ui/types.ts";
import type { BrewTimerSnapshot } from "./brewTimer.ts";
import type { PersistenceHealth } from "./persistence.ts";
import type { AppRoute } from "./router.ts";
import type { ActiveFilterMedium, PersistedSessionMeta } from "./workspaceController.ts";

export interface AppState {
  readonly route: AppRoute;
  readonly experienceLevel: ExperienceLevel;
  readonly tempUnit: TempUnit;
  readonly soundMode: SoundMode;
  readonly statusMessage: string;
  readonly toast: UiToastMessage | null;
  readonly persistence: PersistenceHealth;
  readonly bleSupported: boolean;
  readonly hardwareState: HardwareConnectionState;
  readonly connectedDevices: readonly HardwareDeviceDescriptor[];
  readonly workspace: SavedWorkspaceSnapshot;
  readonly activeCoffeeId: string | null;
  readonly activeMethodId: BrewMethodId;
  readonly activeTechniqueId: BrewTechniqueId;
  readonly activeGrinderId: string;
  readonly activeFilterMedium: ActiveFilterMedium | null;
  readonly targetWaterG: number;
  readonly targetDoseG?: number;
  readonly altitudeFt: number;
  readonly waterProfileKey: WaterProfileKey;
  readonly manualRatio: number | null;
  readonly manualDoseG: number | null;
  readonly ratioLocked: boolean;
  readonly pulse46: Pulse46Options;
  readonly iceSharePct: number;
  readonly activeRecipe: BrewRecipe | null;
  readonly aiGeneratedPrompt: string;
  readonly aiParseResult: AiCoffeeParseResult | null;
  readonly selectedSymptom: DialInSymptomId | "";
  readonly dialInAdvice: DialInAdvice | null;
  readonly nextRecipePreview: BrewRecipe | null;
  readonly tasteAnalyticsFilter: TasteAnalyticsFilter;
  readonly timer: BrewTimerSnapshot;
  readonly scene3d: Scene3DState;
  readonly stage3dBackend: string;
}

export type StoreListener<T> = (state: Readonly<T>, prevState: Readonly<T>) => void;

export interface AppStore<T extends object> {
  getState(): Readonly<T>;
  setState(updater: Partial<T> | ((prev: Readonly<T>) => T)): void;
  subscribe(listener: StoreListener<T>): () => void;
  dispose(): void;
}

/**
 * Clamps water/yield grams against the canonical Core bounds for `methodId` (BT-047)
 * so Espresso (`36 g`, `[18..90]`) never gets clamped up to filter water (`250 g`).
 */
export function clampMethodWaterG(methodId: BrewMethodId, waterG: number): number {
  const bounds = getMethodWaterBounds(methodId);
  if (!Number.isFinite(waterG)) return bounds.defaultG;
  return Math.max(bounds.minG, Math.min(bounds.maxG, Math.round(waterG)));
}

export function createInitialAppState(params: {
  route: AppRoute;
  persistence: PersistenceHealth;
  bleSupported: boolean;
  hardwareState: HardwareConnectionState;
  connectedDevices: readonly HardwareDeviceDescriptor[];
  workspace: SavedWorkspaceSnapshot;
  timer: BrewTimerSnapshot;
  sessionMeta?: PersistedSessionMeta;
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
  const methodDefaultWaterG = getMethodWaterBounds(activeMethodId).defaultG;
  const targetWaterG =
    typeof session.targetWaterG === "number" &&
    Number.isFinite(session.targetWaterG) &&
    session.targetWaterG >= 15
      ? clampMethodWaterG(activeMethodId, session.targetWaterG)
      : methodDefaultWaterG;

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
    hardwareState: params.hardwareState,
    connectedDevices: params.connectedDevices,
    workspace: params.workspace,
    activeCoffeeId: firstCoffee?.id ?? null,
    activeMethodId,
    activeTechniqueId: session.activeTechniqueId ?? params.timer.scene3d.techniqueId,
    activeGrinderId:
      params.activeGrinderId ??
      session.activeGrinderId ??
      params.workspace.prefs.gear.grinderKey ??
      "timemore-s3",
    activeFilterMedium: session.activeFilterMedium ?? null,
    targetWaterG,
    targetDoseG: typeof session.manualDoseG === "number" ? session.manualDoseG : undefined,
    altitudeFt,
    waterProfileKey,
    manualRatio: typeof session.manualRatio === "number" ? session.manualRatio : null,
    manualDoseG: typeof session.manualDoseG === "number" ? session.manualDoseG : null,
    ratioLocked: session.ratioLocked ?? true,
    pulse46: { balance: "balanced", strength: "medium" },
    iceSharePct: 40,
    activeRecipe: null,
    aiGeneratedPrompt: "",
    aiParseResult: null,
    selectedSymptom: "",
    dialInAdvice: null,
    nextRecipePreview: null,
    tasteAnalyticsFilter: {},
    timer: params.timer,
    scene3d: params.timer.scene3d,
    stage3dBackend: "initializing",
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
