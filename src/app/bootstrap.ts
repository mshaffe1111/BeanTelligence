import {
  ALL_BREW_METHOD_IDS,
  ALL_BREW_TECHNIQUE_IDS,
  ALL_DIAL_IN_SYMPTOM_IDS,
} from "../core/index.ts";
import { mountBeanTelligenceUI } from "../ui/index.ts";
import type { UiShellController } from "../ui/types.ts";
import { BEANJAMIN_VOICE_CLIPS, createAudioCueController } from "./audio.ts";
import type { AudioCueController } from "./audio.ts";
import { createBrewTimer, createDefaultBrewPlan } from "./brewTimer.ts";
import type { BrewTimerController } from "./brewTimer.ts";
import { createBleHardwareSeam } from "./hardware/bleAdapter.ts";
import type { AppHardwarePort } from "./hardware/bleAdapter.ts";
import { createLocalPersistence, isQaSandboxSearch } from "./persistence.ts";
import type { PersistenceAdapter } from "./persistence.ts";
import { APP_ROUTES, createAppRouter } from "./router.ts";
import type { AppRouter } from "./router.ts";
import { createStage3DBridge, preloadStudioAssets } from "./stageBridge.ts";
import type { Stage3DBridge } from "./stageBridge.ts";
import { createAppStore, createInitialAppState } from "./store.ts";
import type { AppState, AppStore } from "./store.ts";
import { getCurrentBuildId } from "./updateCheck.ts";
import {
  buildUiViewModel,
  createUiActions,
  isValidUiRoute,
} from "./viewModelBuilder.ts";
import type { ExtendedUiActions, ExtendedUiViewModel } from "./viewModelBuilder.ts";
import { createWorkspaceController } from "./workspaceController.ts";
import type { WorkspaceController } from "./workspaceController.ts";

export interface AppRuntime {
  readonly store: AppStore<AppState>;
  readonly router: AppRouter;
  readonly persistence: PersistenceAdapter;
  readonly workspace: WorkspaceController;
  readonly timer: BrewTimerController;
  readonly stage3d: Stage3DBridge;
  readonly audio: AudioCueController;
  readonly hardware: AppHardwarePort;
  readonly uiActions: ExtendedUiActions;
  getUiViewModel(): ExtendedUiViewModel;
  dispose(): void;
}

declare global {
  interface Window {
    __BEANTELLIGENCE_READY__?: {
      readonly version: string;
      readonly buildId: string;
      readonly mountedAt: string;
      readonly qaSandbox: boolean;
      readonly voiceClips: number;
      readonly contractSummary: {
        readonly brewMethods: number;
        readonly techniques: number;
        readonly dialInSymptoms: number;
        readonly routes: number;
      };
    };
  }
}

function scrollToTopSafe(): void {
  const win = globalThis.window;
  if (!win || typeof win.scrollTo !== "function") return;
  try {
    win.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  } catch {
    win.scrollTo(0, 0);
  }
}

export function bootstrapApp(rootEl: HTMLElement): AppRuntime {
  // Eagerly warm the sculptural Meshy gooseneck kettle.glb at startup
  void preloadStudioAssets();

  const router = createAppRouter();
  const persistence = createLocalPersistence({ sandbox: isQaSandboxSearch() });
  const workspace = createWorkspaceController(persistence);
  workspace.hydrateFromLocalStorage();

  const initialWorkspace = workspace.getWorkspace();
  const initialSessionMeta = workspace.getSessionMeta();
  const audio = createAudioCueController(initialWorkspace.prefs.sound ?? "chime");
  const hardware = createBleHardwareSeam();
  const reducedMotion = Boolean(globalThis.window?.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

  const restoredCoffee = initialSessionMeta.activeCoffeeId
    ? initialWorkspace.coffees.find(
        (c) =>
          c.id === initialSessionMeta.activeCoffeeId ||
          c.coffeeId === initialSessionMeta.activeCoffeeId,
      )
    : initialWorkspace.coffees[0];

  const timer = createBrewTimer({
    initialPlan: createDefaultBrewPlan(
      initialSessionMeta.activeMethodId ?? "v60",
      initialSessionMeta.activeTechniqueId ?? "standard",
      restoredCoffee?.roastLevel ?? "medium_light",
    ),
    audio,
    reducedMotion,
  });

  const initialHealth = {
    localStorageAvailable: false,
    indexedDbAvailable: false,
    fileSystemAccessAvailable: false,
    lastSavedAt: null,
    snapshotCount: 0,
    sandboxed: persistence.isSandboxed(),
  };

  const store = createAppStore<AppState>(
    createInitialAppState({
      route: router.current(),
      persistence: initialHealth,
      bleSupported: hardware.isSupported(),
      hardwareState: hardware.getConnectionState(),
      connectedDevices: hardware.getConnectedDevices(),
      workspace: initialWorkspace,
      timer: timer.getSnapshot(),
      sessionMeta: initialSessionMeta,
    }),
  );

  let disposed = false;
  let uiShell: UiShellController | null = null;

  const stage3d = createStage3DBridge({
    initialDisplayMode: router.current() === "brew" ? "brew" : "bar-welcome",
    onBackendReady: (label) => {
      if (!disposed) {
        store.setState({ stage3dBackend: label });
      }
    },
  });

  const syncSharedStageToRoute = (route = store.getState().route): void => {
    if (!uiShell || disposed) return;
    const state = store.getState();

    if (route === "home") {
      const homeMount = uiShell.getHomeStageMount();
      if (homeMount) {
        void stage3d.attach(homeMount, { ...state.scene3d, beanjaminMood: "greet" }, "bar-welcome");
      }
      return;
    }

    if (route === "brew") {
      const brewMount = uiShell.getBrewStageMount();
      if (brewMount) {
        void stage3d.attach(brewMount, state.scene3d, "brew");
        stage3d.setScaleReadout(state.timer.liveTargetWaterG, state.timer.elapsedS);
      }
      return;
    }

    // BT-066: On non-3D routes (gear, shop, cupping, dial-in, entry), pause the single
    // persistent WebGL2 context without destroying it so unlimited SPA switches never churn GPU slots!
    stage3d.detachToSleep();
  };

  const actionsBundle = createUiActions({
    store,
    router,
    persistence,
    workspace,
    timer,
    stage3d,
    audio,
  });

  // Compute initial tailored coffee science recipe immediately
  actionsBundle.recomputeActiveRecipe();

  const currentVm = (): ExtendedUiViewModel =>
    buildUiViewModel(store.getState(), workspace.getShopHomePlace());

  // Mount UI Shell
  uiShell = mountBeanTelligenceUI(
    rootEl,
    currentVm(),
    actionsBundle.actions,
  );

  // Attach shared 3D craft studio into the active route's mount
  syncSharedStageToRoute(store.getState().route);

  const unsubStore = store.subscribe((next, prev) => {
    if (disposed) return;
    uiShell?.update(buildUiViewModel(next, workspace.getShopHomePlace()));
    if (next.route !== prev.route) {
      syncSharedStageToRoute(next.route);
    }
  });

  const unsubRoute = router.subscribe((route) => {
    if (!isValidUiRoute(route)) return;
    scrollToTopSafe();
    // BT-029: Clear any lingering toast immediately on route navigation
    actionsBundle.clearToast();
    store.setState({ route });

    if (route === "cupping" && timer.getSnapshot().status === "idle") {
      const nextScene = {
        ...store.getState().scene3d,
        phase: "cupping" as const,
        beanjaminMood: "sip" as const,
        beanjaminLine: "Take a slow sip — note aroma, sweetness, acidity, and finish.",
      };
      store.setState({ scene3d: nextScene });
      stage3d.updateState(nextScene);
    } else if (route !== "cupping" && store.getState().scene3d.phase === "cupping") {
      const nextScene = timer.getSnapshot().scene3d;
      store.setState({ scene3d: nextScene });
      stage3d.updateState(nextScene);
    }
  });

  const unsubHardware = hardware.onConnectionChange((hardwareState) => {
    store.setState({
      hardwareState,
      connectedDevices: hardware.getConnectedDevices(),
    });
  });

  const unsubTimer = timer.subscribe((timerSnap) => {
    store.setState({
      timer: timerSnap,
      scene3d: timerSnap.scene3d,
    });
    stage3d.updateState(timerSnap.scene3d);
    stage3d.setScaleReadout(timerSnap.liveTargetWaterG, timerSnap.elapsedS);
  });

  const unsubWorkspace = workspace.subscribe((nextWorkspace) => {
    store.setState({ workspace: nextWorkspace });
  });

  void persistence.probeHealth().then((health) => {
    if (!disposed) {
      store.setState({ persistence: health });
    }
  });

  if (globalThis.window) {
    globalThis.window.__BEANTELLIGENCE_READY__ = {
      version: "2.0.0-alpha.3",
      buildId: getCurrentBuildId(),
      mountedAt: new Date().toISOString(),
      qaSandbox: persistence.isSandboxed(),
      voiceClips: BEANJAMIN_VOICE_CLIPS.length,
      contractSummary: {
        brewMethods: ALL_BREW_METHOD_IDS.length,
        techniques: ALL_BREW_TECHNIQUE_IDS.length,
        dialInSymptoms: ALL_DIAL_IN_SYMPTOM_IDS.length,
        routes: APP_ROUTES.length,
      },
    };
  }

  return {
    store,
    router,
    persistence,
    workspace,
    timer,
    stage3d,
    audio,
    hardware,
    uiActions: actionsBundle.actions,
    getUiViewModel: currentVm,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      unsubStore();
      unsubRoute();
      unsubHardware();
      unsubTimer();
      unsubWorkspace();
      actionsBundle.dispose();
      uiShell?.dispose();
      uiShell = null;
      timer.dispose();
      stage3d.dispose();
      workspace.dispose();
      router.dispose();
      audio.dispose();
      hardware.dispose();
      store.dispose();
    },
  };
}
