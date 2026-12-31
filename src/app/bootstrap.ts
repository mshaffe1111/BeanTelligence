import {
  ALL_BREW_METHOD_IDS,
  ALL_BREW_TECHNIQUE_IDS,
  ALL_DIAL_IN_SYMPTOM_IDS,
  computeCupCoolingCurve,
} from "../core/index.ts";
import { mountBeanTelligenceUI } from "../ui/index.ts";
import type { UiShellController } from "../ui/types.ts";
import { BEANJAMIN_VOICE_CLIPS, createAudioCueController } from "./audio.ts";
import type { AudioCueController } from "./audio.ts";
import { createBrewTimer, createDefaultBrewPlan } from "./brewTimer.ts";
import type { BrewScene3DState, BrewTimerController } from "./brewTimer.ts";
import { createBleHardwareSeam } from "./hardware/bleAdapter.ts";
import type { AppHardwarePort } from "./hardware/bleAdapter.ts";
import { createXBloomOrchestrator } from "./hardware/xbloomOrchestrator.ts";
import type { XBloomOrchestrator } from "./hardware/xbloomOrchestrator.ts";
import { createLocalPersistence, isQaSandboxSearch } from "./persistence.ts";
import type { PersistenceAdapter } from "./persistence.ts";
import { APP_ROUTES, createAppRouter, parseHashRoute, runGracefulViewTransition } from "./router.ts";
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
  readonly xbloom: XBloomOrchestrator;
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

function isTextEntryElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === "TEXTAREA") return true;
  if (el.tagName === "INPUT") {
    const type = (el.getAttribute("type") ?? "text").toLowerCase();
    return (
      type !== "range" &&
      type !== "button" &&
      type !== "submit" &&
      type !== "reset" &&
      type !== "checkbox" &&
      type !== "radio" &&
      type !== "file" &&
      type !== "hidden"
    );
  }
  return false;
}

/**
 * BT-087: Single canonical owner for real-phone OS virtual keyboard handling.
 * Supports BOTH:
 *  - iOS Safari overlay mode (`resizes-visual`): `window.innerHeight` stays fixed while
 *    `visualViewport.height` shrinks → publishes `--kb-inset: <overlayPx>px` + `bt-kb-open`.
 *  - Android Chrome `interactive-widget=resizes-content`: BOTH `window.innerHeight` and
 *    `visualViewport.height` shrink together (`layoutShrink = baselineHeight - layoutH > 100`)
 *    → toggles `bt-kb-open` while keeping `--kb-inset: 0px` (zero redundant blank void!).
 * Also handles immediate mobile `focusin`, `80ms` debounced `focusout` (no bottom-nav flash
 * when hopping between inputs), orientation flips, and smooth `140ms` scroll-into-view.
 */
function attachMobileKeyboardViewportGuard(
  appHostEl: HTMLElement,
  reducedMotion: boolean,
): () => void {
  const win = globalThis.window;
  const doc = globalThis.document;
  if (!win || !doc) return () => undefined;

  const rootEl = doc.documentElement;
  let scrollTimer: ReturnType<typeof setTimeout> | null = null;
  let focusOutTimer: ReturnType<typeof setTimeout> | null = null;
  let baselineWidth = win.innerWidth || 0;
  let baselineHeight = win.innerHeight || 0;
  let keyboardWasMeasuredOpen = false;
  let keyboardDismissedWhileFocused = false;

  const clearScrollTimer = (): void => {
    if (scrollTimer !== null) {
      clearTimeout(scrollTimer);
      scrollTimer = null;
    }
  };

  const clearFocusOutTimer = (): void => {
    if (focusOutTimer !== null) {
      clearTimeout(focusOutTimer);
      focusOutTimer = null;
    }
  };

  const scheduleScrollIntoViewIfObscured = (target: HTMLElement): void => {
    const vv = win.visualViewport;
    const viewportTop = vv?.offsetTop ?? 0;
    const viewportHeight = vv?.height ?? win.innerHeight;
    if (viewportHeight <= 0) return;

    const fieldEl =
      target.closest<HTMLElement>(".kp-field, .bt-lab-field, .bt-calc-field") ?? target;
    const rect = target.getBoundingClientRect();
    const fieldRect = fieldEl.getBoundingClientRect();
    const topEdge = Math.min(rect.top, fieldRect.top);
    const visibleBottom = viewportTop + viewportHeight - 16;
    if (rect.bottom > visibleBottom || topEdge < viewportTop + 56) {
      clearScrollTimer();
      scrollTimer = setTimeout(() => {
        scrollTimer = null;
        if (doc.activeElement !== target) return;
        const scrollTarget = typeof target.scrollIntoView === "function" ? target : fieldEl;
        if (typeof scrollTarget.scrollIntoView === "function") {
          scrollTarget.scrollIntoView({
            block: "center",
            behavior: reducedMotion ? "auto" : "smooth",
          });
        }
      }, 140);
    }
  };

  const syncKeyboardState = (): void => {
    const vv = win.visualViewport;
    const layoutW = win.innerWidth || baselineWidth;
    const layoutH = win.innerHeight || baselineHeight;

    // Reset baseline cleanly on orientation flip or desktop window width change
    if (Math.abs(layoutW - baselineWidth) > 80) {
      baselineWidth = layoutW;
      baselineHeight = layoutH;
      keyboardWasMeasuredOpen = false;
      keyboardDismissedWhileFocused = false;
    } else if (layoutH > baselineHeight) {
      baselineHeight = layoutH;
    }

    const vvOverlayInset = vv
      ? Math.max(0, Math.round(layoutH - vv.height - vv.offsetTop))
      : 0;
    const layoutShrink = Math.max(0, Math.round(baselineHeight - layoutH));
    const keyboardHeight = Math.max(vvOverlayInset, layoutShrink);
    const activeEl = doc.activeElement;
    const activeInThisApp = activeEl instanceof HTMLElement && appHostEl.contains(activeEl);
    const textFocused = activeInThisApp && isTextEntryElement(activeEl);
    const isMobileViewport = layoutW > 0 && layoutW <= 768;

    let kbOpen = false;
    if (textFocused) {
      if (keyboardHeight > 100) {
        keyboardWasMeasuredOpen = true;
        keyboardDismissedWhileFocused = false;
        kbOpen = true;
      } else if (keyboardWasMeasuredOpen || keyboardDismissedWhileFocused) {
        // Keyboard dismissed via Done / Android Back while input still holds focus
        keyboardWasMeasuredOpen = false;
        keyboardDismissedWhileFocused = true;
        kbOpen = false;
      } else if (isMobileViewport) {
        // Immediate hide before OS keyboard animation completes on narrow mobile
        kbOpen = true;
      }
    } else {
      keyboardWasMeasuredOpen = false;
      keyboardDismissedWhileFocused = false;
      kbOpen = false;
    }

    const cssInsetPx = kbOpen && vvOverlayInset > 100 ? vvOverlayInset : 0;
    rootEl.classList.toggle("bt-kb-open", kbOpen);
    appHostEl.querySelector<HTMLElement>(".bt-app")?.classList.toggle("bt-kb-open", kbOpen);
    rootEl.style.setProperty("--kb-inset", `${cssInsetPx}px`);

    if (kbOpen && activeInThisApp && activeEl instanceof HTMLElement) {
      scheduleScrollIntoViewIfObscured(activeEl);
    }
  };

  const onViewportEvent = (): void => {
    syncKeyboardState();
  };

  const onFocusIn = (): void => {
    clearFocusOutTimer();
    if (
      doc.activeElement instanceof HTMLElement &&
      appHostEl.contains(doc.activeElement) &&
      isTextEntryElement(doc.activeElement)
    ) {
      keyboardWasMeasuredOpen = false;
      keyboardDismissedWhileFocused = false;
      syncKeyboardState();
    }
  };

  const onFocusOut = (): void => {
    clearFocusOutTimer();
    // 80ms debounce prevents bottom-nav flash when hopping between adjacent form inputs
    focusOutTimer = setTimeout(() => {
      focusOutTimer = null;
      syncKeyboardState();
    }, 80);
  };

  const vv = win.visualViewport;
  vv?.addEventListener("resize", onViewportEvent);
  vv?.addEventListener("scroll", onViewportEvent);
  win.addEventListener("resize", onViewportEvent);
  doc.addEventListener("focusin", onFocusIn);
  doc.addEventListener("focusout", onFocusOut);
  syncKeyboardState();

  return () => {
    clearScrollTimer();
    clearFocusOutTimer();
    vv?.removeEventListener("resize", onViewportEvent);
    vv?.removeEventListener("scroll", onViewportEvent);
    win.removeEventListener("resize", onViewportEvent);
    doc.removeEventListener("focusin", onFocusIn);
    doc.removeEventListener("focusout", onFocusOut);
    rootEl.classList.remove("bt-kb-open");
    appHostEl.querySelector<HTMLElement>(".bt-app")?.classList.remove("bt-kb-open");
    rootEl.style.removeProperty("--kb-inset");
  };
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
  const hardware = createBleHardwareSeam({
    nfcVaultLookup: (query) => workspace.lookupXBloomBoundCard(query),
  });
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

  const initialHashParsed = globalThis.window
    ? parseHashRoute(globalThis.window.location.hash)
    : { route: router.current(), editCoffeeId: router.currentEditCoffeeId() };

  const store = createAppStore<AppState>(
    createInitialAppState({
      route: router.current(),
      editingCoffeeId: router.currentEditCoffeeId() ?? initialHashParsed.editCoffeeId,
      persistence: initialHealth,
      bleSupported: hardware.isSupported(),
      nfcSupported: hardware.nfc.isSupported(),
      hardwareState: hardware.getConnectionState(),
      connectedDevices: hardware.getConnectedDevices(),
      workspace: initialWorkspace,
      timer: timer.getSnapshot(),
      sessionMeta: initialSessionMeta,
      philipsMachine: workspace.getPersistedPhilips5500State(),
    }),
  );

  let disposed = false;
  let uiShell: UiShellController | null = null;

  let xbloomRef: XBloomOrchestrator | null = null;
  let lastGpuDiagLine = "";

  const stage3d = createStage3DBridge({
    initialDisplayMode: router.current() === "brew" ? "brew" : "bar-welcome",
    onBackendReady: (label) => {
      if (!disposed) {
        store.setState((prev) => ({
          ...prev,
          stage3dBackend: label,
          hardwareUi:
            label === "2d-fallback" && !prev.hardwareUi.gpu3dSummary
              ? { ...prev.hardwareUi, gpu3dSummary: "2D Studio Fallback" }
              : prev.hardwareUi,
        }));
      }
    },
    onDiagnosticsReady: (diag) => {
      if (disposed) return;
      const ext = diag as typeof diag & {
        readonly gpuRenderer?: string;
        readonly materialMode?: string;
        readonly depthBits?: number;
        readonly pixelProbePassed?: boolean | null;
      };
      const backendLabel =
        diag.backend === "webgpu"
          ? "WebGPU"
          : diag.backend === "webgl2"
            ? "WebGL2"
            : "2D Studio";
      const shaderLabel =
        ext.materialMode === "mobile-studio-lit"
          ? "Mobile Studio Shader (PowerVR-Safe)"
          : "Desktop PBR Studio";
      const gpu3dSummary = `${backendLabel} · ${shaderLabel}`;
      store.setState((prev) =>
        prev.hardwareUi.gpu3dSummary === gpu3dSummary
          ? prev
          : {
              ...prev,
              hardwareUi: {
                ...prev.hardwareUi,
                gpu3dSummary,
              },
            },
      );
      const line = [
        `backend=${diag.backend}`,
        `tier=${diag.quality.tier}`,
        `renderer=${ext.gpuRenderer ?? "webgl2"}`,
        `material=${ext.materialMode ?? "pbr"}`,
        `depth=${ext.depthBits ?? "auto"}bit`,
        `ibl=${diag.iblActive}`,
        `beanjaminGlb=${diag.beanjaminGlbLoaded}`,
        `kettleGlb=${diag.kettleGlbLoaded}`,
        ...(ext.pixelProbePassed !== undefined ? [`pixelProbe=${ext.pixelProbePassed}`] : []),
      ].join(" ");
      if (line !== lastGpuDiagLine) {
        lastGpuDiagLine = line;
        xbloomRef?.recordExternalDiagnostic("3D:gpu", line);
      }
    },
  });

  const xbloom = createXBloomOrchestrator({
    xbloom: hardware.xbloom,
    nfc: hardware.nfc,
    workspace,
    stage3d,
  });
  xbloomRef = xbloom;
  if (lastGpuDiagLine) {
    xbloom.recordExternalDiagnostic("3D:gpu", lastGpuDiagLine);
  }

  const enrichScene3d = (base: BrewScene3DState, st: Readonly<AppState>): BrewScene3DState => ({
    ...base,
    methodId: st.activeMethodId,
    activeBagAccentHex: st.scene3d.activeBagAccentHex ?? null,
    stallRescueActive: st.stallRescueActive,
    kalitaVariant: st.kalitaVariant,
    timeOfDayMood: st.timeOfDayMood,
    postPourCoolingTempF: st.postPourCoolingTempF,
    ...(st.stallRescueActive && base.pourHeightCm
      ? {
          pourHeightCm: 3,
          pourTrajectory: "center_column" as const,
          pourRadiusMax01: 0.12,
        }
      : {}),
  });

  let coolingInterval: ReturnType<typeof setInterval> | null = null;

  const stopCoolingTicker = (): void => {
    if (coolingInterval !== null) {
      clearInterval(coolingInterval);
      coolingInterval = null;
    }
  };

  const tickCoolingClock = (): void => {
    if (disposed) {
      stopCoolingTicker();
      return;
    }
    const st = store.getState();
    if (st.coolingStartedAtMs === null || st.timer.status !== "complete") {
      stopCoolingTicker();
      return;
    }
    const elapsedS = Math.max(0, Math.floor((Date.now() - st.coolingStartedAtMs) / 1000));
    const brewTempF = st.activeRecipe?.tempF ?? Math.round((st.timer.scene3d.tempC * 9) / 5 + 32);
    const curve = computeCupCoolingCurve(brewTempF, st.coolingVessel, elapsedS);
    const enteredSweetSpot =
      !st.coolingSweetSpotChimed &&
      (curve.inPeakSweetSpot || curve.estimatedCupTempF <= 145);
    if (enteredSweetSpot) {
      audio.playSweetSpotBellChime();
    }
    const nextScene = enrichScene3d(st.scene3d, {
      ...st,
      postPourCoolingTempF: curve.estimatedCupTempF,
    });
    store.setState({
      coolingElapsedS: elapsedS,
      postPourCoolingTempF: curve.estimatedCupTempF,
      coolingSweetSpotChimed: st.coolingSweetSpotChimed || enteredSweetSpot,
      scene3d: nextScene,
    });
    if (st.route === "brew") {
      stage3d.updateState(nextScene);
    }
  };

  const startCoolingTicker = (): void => {
    stopCoolingTicker();
    coolingInterval = setInterval(tickCoolingClock, 1000);
  };

  const syncSharedStageToRoute = (route = store.getState().route): void => {
    if (!uiShell || disposed) return;
    const state = store.getState();

    if (route === "home") {
      const homeMount = uiShell.getHomeStageMount();
      if (homeMount) {
        // BT-153: Ensure [data-screen] is unhidden and laid out BEFORE mounting/measuring 3D stage
        const homeScreen = homeMount.closest<HTMLElement>("[data-screen]");
        if (homeScreen?.hidden) {
          homeScreen.hidden = false;
        }
        void homeMount.getBoundingClientRect();
        void stage3d.attach(
          homeMount,
          enrichScene3d({ ...state.scene3d, beanjaminMood: "greet" }, state),
          "bar-welcome",
        );
      }
      return;
    }

    if (route === "brew") {
      const brewMount = uiShell.getBrewStageMount();
      if (brewMount) {
        const brewScreen = brewMount.closest<HTMLElement>("[data-screen]");
        if (brewScreen?.hidden) {
          brewScreen.hidden = false;
        }
        void brewMount.getBoundingClientRect();
        // BT-164: Entering #/brew fresh always resets 3D camera to 'auto' Auto-Director mode
        stage3d.setCameraPreset("auto");
        void stage3d.attach(brewMount, enrichScene3d(state.scene3d, state), "brew");
        stage3d.setScaleReadout(state.timer.liveTargetWaterG, state.timer.elapsedS);
      }
      return;
    }

    // BT-066: On non-3D routes (shelf, gear, shop, cupping, dial-in, entry, lab), pause the single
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
    hardware,
    xbloom,
  });

  // Sprint 14: Interactive #/ Home 3D Prop Taps (Kettle -> Brew Now, Coffee Bag -> Shelf, Beanjamin/Cup -> Barista Tip)
  stage3d.setHomePropTapHandler((prop) => {
    if (disposed) return;
    if (prop === "kettle") {
      if (store.getState().workspace.coffees.length === 0) {
        actionsBundle.actions.onNavigate("gear");
      } else {
        actionsBundle.actions.onQuickRepeatBrewFromHome();
      }
      return;
    }
    if (prop === "shelf_bag") {
      actionsBundle.actions.onNavigate("shelf");
      return;
    }
    if (prop === "cup_beanjamin") {
      actionsBundle.showBaristaTip();
    }
  });

  // Compute initial tailored coffee science recipe immediately
  actionsBundle.recomputeActiveRecipe();

  const currentVm = (): ExtendedUiViewModel => buildUiViewModel(store.getState(), workspace);

  // Mount UI Shell
  uiShell = mountBeanTelligenceUI(
    rootEl,
    currentVm(),
    actionsBundle.actions,
  );

  // Attach shared 3D craft studio into the active route's mount
  syncSharedStageToRoute(store.getState().route);

  // BT-153: Re-fit 3D stage once web fonts finish painting on cold open
  if (globalThis.document?.fonts?.ready && typeof globalThis.document.fonts.ready.then === "function") {
    void globalThis.document.fonts.ready.then(() => {
      if (disposed) return;
      const curRoute = store.getState().route;
      if (curRoute === "home" || curRoute === "brew") {
        stage3d.resizeToHost();
      }
    });
  }

  // BT-087: Track real-phone virtual keyboard via visualViewport so inputs are never hidden
  const detachKeyboardGuard = attachMobileKeyboardViewportGuard(rootEl, reducedMotion);

  // BT-198: Tactile Passport Ink-Stamp Thud foley on #/shop stamp cells & data-foley="stamp"
  const onStampFoleyClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (target?.closest?.('[data-foley="stamp"], [data-stamp-id], .bt-stamp-cell')) {
      audio.playPassportStampThud();
    }
  };
  rootEl.addEventListener("click", onStampFoleyClick);

  const unsubStore = store.subscribe((next, prev) => {
    if (disposed) return;
    if (next.route !== prev.route) {
      const targetRoute = next.route;
      runGracefulViewTransition(
        () => {
          if (disposed) return;
          scrollToTopSafe();
          const latest = store.getState();
          uiShell?.update(buildUiViewModel(latest, workspace));
          syncSharedStageToRoute(latest.route);
        },
        {
          // BT-125: Commit SPA route swaps synchronously in 1 frame so Chromium's root
          // cross-fade never ghosts `#/` behind `#/brew` or delays WebGL2 reparenting.
          instant: true,
          reducedMotion,
          onFinished: () => {
            if (disposed) return;
            const currentRoute = store.getState().route;
            if (currentRoute === targetRoute && (currentRoute === "home" || currentRoute === "brew")) {
              stage3d.resizeToHost();
            }
          },
        },
      );
      return;
    }
    uiShell?.update(buildUiViewModel(next, workspace));
  });

  const unsubRoute = router.subscribe((route, editCoffeeId) => {
    if (!isValidUiRoute(route)) return;
    // BT-029: Clear any lingering toast immediately on route navigation
    actionsBundle.clearToast();
    const coffees = store.getState().workspace.coffees;
    const matchedEditBag =
      route === "entry" && editCoffeeId
        ? coffees.find(
            (c) =>
              c.id === editCoffeeId ||
              c.coffeeId === editCoffeeId ||
              Boolean(c.legacyCoffeeIds?.includes(editCoffeeId)),
          )
        : undefined;
    store.setState({
      route,
      editingCoffeeId: matchedEditBag?.id ?? null,
    });

    if (route === "cupping" && timer.getSnapshot().status === "idle") {
      const curState = store.getState();
      const nextScene = enrichScene3d(
        {
          ...curState.scene3d,
          phase: "cupping" as const,
          beanjaminMood: "sip" as const,
          beanjaminLine: "Take a slow sip — note aroma, sweetness, acidity, and finish.",
        },
        curState,
      );
      store.setState({ scene3d: nextScene });
      stage3d.updateState(nextScene);
    } else if (route !== "cupping" && store.getState().scene3d.phase === "cupping") {
      const curState = store.getState();
      const nextScene = enrichScene3d(timer.getSnapshot().scene3d, curState);
      store.setState({ scene3d: nextScene });
      stage3d.updateState(nextScene);
    }
  });

  const unsubHardware = hardware.onConnectionChange((hardwareState) => {
    const connectedDevices = hardware.getConnectedDevices();
    const scaleDev = connectedDevices.find((d) => d.kind === "scale");
    store.setState((prev) => ({
      ...prev,
      hardwareState,
      connectedDevices,
      hardwareUi: {
        ...prev.hardwareUi,
        scaleConnected: Boolean(scaleDev),
        scaleDeviceName: scaleDev
          ? scaleDev.name
          : prev.hardwareUi.scaleDryRunActive
            ? prev.hardwareUi.scaleDeviceName
            : "",
        ...(scaleDev ? { scaleDryRunActive: false } : {}),
      },
    }));
  });

  const unsubScaleReading = hardware.onScaleReading((reading) => {
    if (disposed) return;
    const prevState = store.getState();
    store.setState((prev) => ({
      ...prev,
      hardwareUi: {
        ...prev.hardwareUi,
        liveScaleWeightG: reading.weightG,
        liveScaleFlowGps:
          reading.flowRateGps !== undefined
            ? reading.flowRateGps
            : prev.hardwareUi.liveScaleFlowGps,
      },
    }));
    stage3d.setScaleReadout(reading.weightG, prevState.timer.elapsedS);

    // BT-170: Wet-handed BLE Scale Auto-Start on first pour (>= 0.6g rise from idle 00:00)
    const curAfter = store.getState();
    if (
      curAfter.hardwareUi.scaleAutoStart &&
      (curAfter.hardwareUi.scaleConnected || curAfter.hardwareUi.scaleDryRunActive) &&
      curAfter.timer.status === "idle" &&
      curAfter.timer.elapsedS === 0 &&
      reading.weightG >= 0.6
    ) {
      actionsBundle.actions.onTimerToggle();
      store.setState({
        statusMessage: `Scale detected first pour (${reading.weightG.toFixed(1)}g) — brew timer auto-started.`,
      });
    }
  });

  const unsubXBloomOrch = xbloom.subscribe((xb) => {
    if (disposed) return;
    store.setState((prev) => ({
      ...prev,
      hardwareUi: {
        ...prev.hardwareUi,
        xbloomConnectionState: xb.connectionState,
        xbloomDeviceName:
          xb.connectionState === "connected" || !prev.hardwareUi.xbloomDryRunActive
            ? xb.deviceName
            : prev.hardwareUi.xbloomDeviceName,
        xbloomMachinePhase: xb.machinePhase,
        xbloomLiveTempC: xb.liveTempC,
        xbloomLiveWeightG: xb.liveWeightG,
        xbloomActivePourStep: xb.activePourStep,
        lastScannedNfcUid: xb.lastScannedUid ?? prev.hardwareUi.lastScannedNfcUid,
        lastMachineScannedPodId:
          xb.lastMachineScannedPodId ?? prev.hardwareUi.lastMachineScannedPodId,
        diagnosticLog: xb.diagnosticLog,
        ...(xb.connectionState === "connected" ? { xbloomDryRunActive: false } : {}),
      },
    }));
  });

  // BT-185: Bi-directional machine-top NFC card scan (FFE2 cmd 40501 `scannedPodId`)
  // hydrates #/entry + #/gear + #/brew AND auto-binds any pending physical UID!
  const unsubXBloomMachinePod = xbloom.onMachinePodScanned((podId) => {
    if (disposed) return;
    void actionsBundle.handleMachinePodScanned(podId);
  });

  const unsubTimer = timer.subscribe((timerSnap) => {
    const curState = store.getState();
    let coolingPatch: Partial<AppState> = {};
    if (timerSnap.status === "complete" && curState.coolingStartedAtMs === null) {
      const brewTempF =
        curState.activeRecipe?.tempF ?? Math.round((timerSnap.scene3d.tempC * 9) / 5 + 32);
      const initialCurve = computeCupCoolingCurve(brewTempF, curState.coolingVessel, 0);
      const immediateSweet = initialCurve.inPeakSweetSpot || initialCurve.estimatedCupTempF <= 145;
      if (immediateSweet) {
        audio.playSweetSpotBellChime();
      }
      coolingPatch = {
        coolingStartedAtMs: Date.now(),
        coolingElapsedS: 0,
        coolingSweetSpotChimed: immediateSweet,
        postPourCoolingTempF: initialCurve.estimatedCupTempF,
      };
      startCoolingTicker();
    } else if (timerSnap.status !== "complete" && curState.coolingStartedAtMs !== null) {
      stopCoolingTicker();
      coolingPatch = {
        coolingStartedAtMs: null,
        coolingElapsedS: 0,
        coolingSweetSpotChimed: false,
        postPourCoolingTempF: null,
      };
    }
    const mergedForScene: AppState = { ...curState, ...coolingPatch };
    const enrichedScene = enrichScene3d(timerSnap.scene3d, mergedForScene);
    store.setState({
      ...coolingPatch,
      timer: timerSnap,
      scene3d: enrichedScene,
    });
    stage3d.updateState(enrichedScene);
    stage3d.setScaleReadout(timerSnap.liveTargetWaterG, timerSnap.elapsedS);

    // BT-143B: When local #/brew timer runs on xBloom (without live BLE or Dry-Run overriding),
    // keep the 3D OLED pour step / pause state synced instead of leaving explicit machineState="IDLE"!
    const st = store.getState();
    if (
      timerSnap.scene3d.methodId === "xbloom" &&
      st.hardwareUi.xbloomConnectionState !== "connected" &&
      !st.hardwareUi.xbloomDryRunActive &&
      st.hardwareUi.activeXBloomCard
    ) {
      const card = st.hardwareUi.activeXBloomCard;
      const pourIdx = Math.max(0, Math.min(card.pours.length - 1, timerSnap.activeStepIndex));
      const activePour = card.pours[pourIdx];
      stage3d.setXBloomReadout({
        machineState: timerSnap.scene3d.isPaused ? "PAUSED" : undefined,
        grindSize: card.useBuiltInGrinder ? card.grindSize : null,
        rpm: card.rpm,
        totalWaterMl: card.totalWaterMl,
        doseG: card.doseG,
        pourTotal: card.pours.length,
        pourNumber: Math.min(card.pours.length, pourIdx + 1),
        stepIndex: pourIdx,
        totalSteps: card.pours.length,
        pattern: activePour?.pattern,
        agitation: activePour?.agitation,
        tempC: activePour?.effectiveTempC,
        weightG: timerSnap.liveTargetWaterG,
      });
    }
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
      version: "2.3.0",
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
    xbloom,
    uiActions: actionsBundle.actions,
    getUiViewModel: currentVm,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      stopCoolingTicker();
      unsubStore();
      unsubRoute();
      unsubHardware();
      unsubScaleReading();
      unsubXBloomOrch();
      unsubXBloomMachinePod();
      unsubTimer();
      unsubWorkspace();
      rootEl.removeEventListener("click", onStampFoleyClick);
      detachKeyboardGuard();
      actionsBundle.dispose();
      uiShell?.dispose();
      uiShell = null;
      timer.dispose();
      xbloom.dispose();
      stage3d.dispose();
      workspace.dispose();
      router.dispose();
      audio.dispose();
      hardware.dispose();
      store.dispose();
    },
  };
}
