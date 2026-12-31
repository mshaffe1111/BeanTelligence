import type { Scene3DState } from "../core/index.ts";
import { BrewStage3D, loadBeanjaminV2Asset, preloadKettleModel } from "../scene3d/index.ts";
import type {
  BarIntentFocus,
  BrewStage3DOptions,
  BrewStageDiagnostics,
  StageDisplayMode,
  XBloomReadoutTelemetry,
} from "../scene3d/index.ts";

type Stage3DOptionsWithWebGL = BrewStage3DOptions & {
  readonly preferWebGL?: boolean;
};

export type { BarIntentFocus, XBloomReadoutTelemetry };
export type StageCameraPreset = "auto" | "bar" | "pour" | "scale" | "beanjamin";
export type SharedStageMode = "bar-welcome" | "brew";
export type HomePropTapTarget = "kettle" | "cup_beanjamin" | "shelf_bag";

type StageWithHomePropTap = BrewStage3D & {
  setHomePropTapHandler?: (handler: ((prop: HomePropTapTarget) => void) | null) => void;
};

export interface Stage3DBridgeOptions {
  readonly initialDisplayMode?: SharedStageMode;
  readonly allowWheelZoom?: boolean;
  readonly onBackendReady?: (label: string) => void;
  /** BT-191: Callback receiving live BrewStageDiagnostics once the 3D stage initializes. */
  readonly onDiagnosticsReady?: (diag: BrewStageDiagnostics) => void;
  /** Optional stage factory seam for deterministic lifecycle testing. */
  readonly createStage?: (opts: Stage3DOptionsWithWebGL) => BrewStage3D;
}

type StageInputState = Omit<Scene3DState, "pourHeightCm"> & {
  readonly pourHeightCm?: number | null;
};

export interface Stage3DBridge {
  attach(
    host: HTMLElement,
    initialState: StageInputState,
    mode?: SharedStageMode,
  ): Promise<{ ok: boolean; error?: string }>;
  /** Pauses the single persistent WebGL2 context on non-3D SPA routes WITHOUT destroying it (BT-066). */
  detachToSleep(): void;
  updateState(partial: Partial<StageInputState>): void;
  setDisplayMode(mode: StageDisplayMode): void;
  setBarIntentFocus(intent: BarIntentFocus): void;
  setScaleReadout(grams: number, elapsedS: number): void;
  setXBloomReadout(readout: Partial<XBloomReadoutTelemetry> | null): void;
  setCameraPreset(preset: StageCameraPreset): void;
  setHomePropTapHandler(handler: ((prop: HomePropTapTarget) => void) | null): void;
  resizeToHost(): void;
  resetCamera(): void;
  getDiagnostics(): BrewStageDiagnostics | null;
  dispose(): void;
}

let preloadPromise: Promise<void> | null = null;

/**
 * Eagerly preloads both the sculptural gooseneck `kettle.glb` AND matte-ceramic
 * `beanjamin_v2.glb` (+ meshopt decoder) in parallel at app boot so Screen 1 &
 * Brew Studio appear with 0ms Beanjamin pop-in and zero stand-in flash.
 */
export function preloadStudioAssets(): Promise<void> {
  if (typeof import.meta !== "undefined" && import.meta.env?.MODE === "test") {
    return Promise.resolve();
  }
  if (preloadPromise) return preloadPromise;
  preloadPromise = Promise.allSettled([preloadKettleModel(), loadBeanjaminV2Asset()]).then(
    () => undefined,
  );
  return preloadPromise;
}

function hasUsableDimensions(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el.closest("[hidden]")) return false;
  const rect = el.getBoundingClientRect();
  const w = el.clientWidth || rect.width;
  const h = el.clientHeight || rect.height;
  return w >= 24 && h >= 24;
}

function isElementVisibleInDom(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  if (el.closest("[hidden]")) return false;
  return true;
}

function isUnitTestMode(): boolean {
  return typeof import.meta !== "undefined" && import.meta.env?.MODE === "test";
}

function renderWarmStudioSvgFallback(host: HTMLElement, mode: SharedStageMode): void {
  if (host.querySelector("canvas") || host.querySelector("[data-stage-svg-fallback]")) {
    return;
  }
  const wrap = host.ownerDocument.createElement("div");
  wrap.dataset.stageSvgFallback = "1";
  wrap.setAttribute("role", "img");
  wrap.setAttribute(
    "aria-label",
    mode === "brew"
      ? "Illustrated coffee pour-over carafe and gooseneck kettle studio"
      : "Illustrated daylight coffee bar with gooseneck kettle and terracotta cup",
  );
  wrap.style.position = "absolute";
  wrap.style.inset = "0";
  wrap.style.display = "flex";
  wrap.style.alignItems = "center";
  wrap.style.justifyContent = "center";
  wrap.style.background = "var(--surface-canvas, #F6F3EC)";
  wrap.innerHTML = `
    <svg viewBox="0 0 320 180" width="280" height="158" aria-hidden="true">
      <rect x="26" y="138" width="268" height="12" rx="6" fill="#E6EFE9" />
      <rect x="34" y="148" width="252" height="4" rx="2" fill="#C88A1B" opacity="0.55" />
      <path d="M126 138 L138 66 L194 66 L206 138 Z" fill="#183628" />
      <path d="M138 66 Q166 54 194 66" fill="#1F4734" />
      <circle cx="166" cy="57" r="7" fill="#7D4F30" />
      <path d="M134 114 C104 114 96 76 116 60" fill="none" stroke="#183628" stroke-width="6" stroke-linecap="round" />
      <path d="M196 78 C222 78 224 122 198 122" fill="none" stroke="#7D4F30" stroke-width="8" stroke-linecap="round" />
      <path d="M62 104 H104 L99 138 H67 Z" fill="#C84B28" />
      <path d="M102 110 C115 110 115 128 100 128" fill="none" stroke="#C84B28" stroke-width="4.5" stroke-linecap="round" />
      <ellipse cx="83" cy="104" rx="21" ry="4" fill="#4A2B18" />
      <path d="M234 138 L240 100 H262 L268 138 Z" fill="#1B3B2B" />
      <path d="M251 100 C248 80 236 74 234 62 M251 100 C256 82 268 74 270 60" fill="none" stroke="#2D6345" stroke-width="3.5" stroke-linecap="round" />
    </svg>
  `;
  host.appendChild(wrap);
}

export function createStage3DBridge(options: Stage3DBridgeOptions = {}): Stage3DBridge {
  let stage: BrewStage3D | null = null;
  let attachInFlight: Promise<{ ok: boolean; error?: string }> | null = null;
  let deferredObserver: ResizeObserver | null = null;
  let activeHostObserver: ResizeObserver | null = null;
  let pendingHost: HTMLElement | null = null;
  let observedCanvas: HTMLCanvasElement | null = null;
  let latestState: StageInputState | null = null;
  let latestScale = { grams: 0, elapsedS: 0 };
  let latestXBloomReadout: Partial<XBloomReadoutTelemetry> | null = null;
  let latestIntent: BarIntentFocus = "neutral";
  let latestBrewCameraPreset: StageCameraPreset = "auto";
  let latestHomePropTapHandler: ((prop: HomePropTapTarget) => void) | null = null;
  let activeMode: SharedStageMode = options.initialDisplayMode ?? "bar-welcome";
  let retryAttempt = 0;
  let contextLost = false;
  let sleeping = false;
  let disposed = false;

  const makeStage = (stageOptions: Stage3DOptionsWithWebGL): BrewStage3D =>
    options.createStage ? options.createStage(stageOptions) : new BrewStage3D(stageOptions);

  // BT-056 / Marathon Resilience: single-flight, non-overlapping WebGL2-first retries
  const MAX_INIT_RETRIES = 2;
  const INIT_WATCHDOG_MS = 4000;
  const CONTEXT_RECOVERY_GRACE_MS = 1200;
  const RETRY_DELAYS_MS = [450, 1100] as const;
  const pendingTimers = new Set<ReturnType<typeof setTimeout>>();
  const pendingRafs = new Set<number>();
  let resizeDebounceHandle: ReturnType<typeof setTimeout> | null = null;
  let contextRecoveryHandle: ReturnType<typeof setTimeout> | null = null;
  let hostResizeRafPending = false;

  const clearScheduledChecks = (): void => {
    for (const handle of pendingTimers) {
      clearTimeout(handle);
    }
    pendingTimers.clear();
    if (resizeDebounceHandle !== null) {
      clearTimeout(resizeDebounceHandle);
      resizeDebounceHandle = null;
    }
    if (contextRecoveryHandle !== null) {
      clearTimeout(contextRecoveryHandle);
      contextRecoveryHandle = null;
    }
    if (typeof cancelAnimationFrame === "function") {
      for (const rafId of pendingRafs) {
        cancelAnimationFrame(rafId);
      }
    }
    pendingRafs.clear();
    hostResizeRafPending = false;
  };

  const stopDeferredObserver = (): void => {
    deferredObserver?.disconnect();
    deferredObserver = null;
  };

  const stopActiveHostObserver = (): void => {
    activeHostObserver?.disconnect();
    activeHostObserver = null;
  };

  const scheduleTimer = (fn: () => void, delayMs: number): void => {
    if (disposed) return;
    const handle = setTimeout(() => {
      pendingTimers.delete(handle);
      if (!disposed) fn();
    }, delayMs);
    pendingTimers.add(handle);
  };

  const scheduleRaf = (fn: () => void): void => {
    if (disposed || typeof requestAnimationFrame !== "function") return;
    const id = requestAnimationFrame(() => {
      pendingRafs.delete(id);
      if (!disposed) fn();
    });
    pendingRafs.add(id);
  };

  const isStageHealthy = (targetStage: BrewStage3D): boolean => {
    if (contextLost) return false;
    try {
      const diag = targetStage.getDiagnostics();
      return Boolean(diag && !diag.disposed && diag.initialized);
    } catch {
      return false;
    }
  };

  const syncAwakeResize = (resyncDisplayMode = false): void => {
    if (disposed || sleeping || !stage || !pendingHost) return;
    if (!isStageHealthy(stage)) return;
    if (!hasUsableDimensions(pendingHost)) return;
    // BT-153: Measure live bounding rect before resizing Pixi renderer + camera frustum
    void pendingHost.getBoundingClientRect();
    stage.resizeToHost();
    if (resyncDisplayMode) {
      const diag = stage.getDiagnostics();
      if (!diag || diag.displayMode !== activeMode) {
        stage.setDisplayMode(activeMode);
        stage.resizeToHost();
      }
    }
  };

  const scheduleImmediateRafResize = (): void => {
    if (disposed || sleeping || !stage || hostResizeRafPending) return;
    hostResizeRafPending = true;
    scheduleRaf(() => {
      hostResizeRafPending = false;
      syncAwakeResize(true);
    });
  };

  const scheduleDebouncedResize = (): void => {
    if (disposed || sleeping || !stage) return;
    if (resizeDebounceHandle !== null) {
      clearTimeout(resizeDebounceHandle);
    }
    resizeDebounceHandle = setTimeout(() => {
      resizeDebounceHandle = null;
      scheduleRaf(() => {
        syncAwakeResize(true);
      });
    }, 60);
  };

  /**
   * BT-153: Post-attach/post-reparent layout confirmation across cold open, marathon route hops,
   * and breakpoint switches (360x780 / 390x844 / 844x390 / 1280x800): guarantees Frame 1 & Frame 2
   * painted CSS bounds sync into WebGL2 renderer & camera distance WITHOUT needing window.resize.
   */
  const schedulePostAttachResize = (): void => {
    scheduleRaf(() => {
      syncAwakeResize(true);
      scheduleRaf(() => {
        syncAwakeResize(true);
      });
    });
    scheduleTimer(() => {
      syncAwakeResize(true);
    }, 120);
    scheduleTimer(() => {
      syncAwakeResize(true);
    }, 320);
  };

  const startActiveHostObserver = (host: HTMLElement): void => {
    stopActiveHostObserver();
    if (disposed || sleeping || typeof ResizeObserver === "undefined") return;
    activeHostObserver = new ResizeObserver(() => {
      scheduleImmediateRafResize();
    });
    activeHostObserver.observe(host);
  };

  const onCanvasContextLost = (event: Event): void => {
    // MDN/PixiJS WebGL spec: preventDefault() signals the browser to attempt automatic restoration
    if (typeof event.preventDefault === "function") {
      event.preventDefault();
    }
    contextLost = true;
    if (pendingHost?.isConnected) {
      pendingHost.dataset.stageStatus = "recovering";
    }
    if (contextRecoveryHandle !== null) {
      clearTimeout(contextRecoveryHandle);
    }
    contextRecoveryHandle = setTimeout(() => {
      contextRecoveryHandle = null;
      if (disposed || sleeping || !contextLost) return;
      // Context did not auto-restore within grace window — cleanly rebuild a fresh single stage
      unbindCanvasContextListeners();
      if (stage) {
        try {
          stage.dispose();
        } catch {
          // ignore broken context dispose errors
        }
        stage = null;
      }
      contextLost = false;
      retryAttempt = 0;
      if (pendingHost?.isConnected && hasUsableDimensions(pendingHost) && !attachInFlight) {
        void attachNow(pendingHost, activeMode);
      }
    }, CONTEXT_RECOVERY_GRACE_MS);
  };

  const onCanvasContextRestored = (): void => {
    contextLost = false;
    if (contextRecoveryHandle !== null) {
      clearTimeout(contextRecoveryHandle);
      contextRecoveryHandle = null;
    }
    if (disposed || sleeping || !stage) return;
    syncAwakeResize();
    if (pendingHost?.isConnected) {
      const diag = stage.getDiagnostics();
      pendingHost.dataset.stageStatus = "ready";
      pendingHost.dataset.stageBackend = diag.backend;
      delete pendingHost.dataset.stageError;
    }
  };

  const unbindCanvasContextListeners = (): void => {
    if (!observedCanvas) return;
    observedCanvas.removeEventListener("webglcontextlost", onCanvasContextLost);
    observedCanvas.removeEventListener("webglcontextrestored", onCanvasContextRestored);
    observedCanvas = null;
  };

  const bindCanvasContextListeners = (host: HTMLElement): void => {
    const canvas = host.querySelector("canvas");
    if (canvas === observedCanvas) return;
    unbindCanvasContextListeners();
    if (!canvas) return;
    observedCanvas = canvas;
    observedCanvas.addEventListener("webglcontextlost", onCanvasContextLost);
    observedCanvas.addEventListener("webglcontextrestored", onCanvasContextRestored);
  };

  const onWindowResize = (): void => {
    scheduleDebouncedResize();
  };

  if (typeof globalThis.window?.addEventListener === "function") {
    globalThis.window.addEventListener("resize", onWindowResize);
    globalThis.window.addEventListener("orientationchange", onWindowResize);
  }

  const watchAndRetryAttach = (host: HTMLElement): void => {
    stopDeferredObserver();
    clearScheduledChecks();

    const tryAttach = (allowForceFallback: boolean): void => {
      if (disposed || sleeping || !pendingHost || attachInFlight) return;
      const target = pendingHost;
      const usable = hasUsableDimensions(target);
      if (stage && isStageHealthy(stage)) {
        if (usable) {
          stopDeferredObserver();
          void attachNow(target, activeMode);
        }
        return;
      }
      if (usable || (allowForceFallback && !isUnitTestMode() && isElementVisibleInDom(target))) {
        stopDeferredObserver();
        void attachNow(target, activeMode);
      }
    };

    if (typeof ResizeObserver !== "undefined") {
      deferredObserver = new ResizeObserver(() => {
        tryAttach(false);
      });
      deferredObserver.observe(host);
      if (host.parentElement) {
        deferredObserver.observe(host.parentElement);
      }
    }

    // Resilient cold-load & route-switch schedule: next paint frame + 60ms + 150ms + 320ms
    scheduleRaf(() => tryAttach(false));
    scheduleTimer(() => tryAttach(false), 60);
    scheduleTimer(() => tryAttach(true), 150);
    scheduleTimer(() => tryAttach(true), 320);
  };

  const reparentExistingStage = async (
    targetStage: BrewStage3D,
    host: HTMLElement,
    mode: SharedStageMode,
    state: StageInputState | null,
  ): Promise<boolean> => {
    if (!isStageHealthy(targetStage)) {
      return false;
    }
    try {
      host.querySelector("[data-stage-svg-fallback]")?.remove();
      // BT-153: Ensure ancestor [data-screen] is unhidden & measured BEFORE reparenting
      const screenEl = host.closest<HTMLElement>("[data-screen]");
      if (screenEl?.hidden) {
        screenEl.hidden = false;
      }
      void host.getBoundingClientRect();
      // Wake the single persistent WebGL2 context & switch mode BEFORE reparent so
      // BrewStage3D's immediate resizeToHost() solves camera framing for the target mode!
      targetStage.setPaused(false);
      targetStage.setDisplayMode(mode);
      targetStage.reparent(host);
      if (state) {
        targetStage.updateState(state as Parameters<BrewStage3D["updateState"]>[0]);
      }
      targetStage.setScaleReadout(latestScale.grams, latestScale.elapsedS);
      if (latestXBloomReadout) {
        targetStage.setXBloomReadout?.(latestXBloomReadout);
      }
      targetStage.setBarIntentFocus(latestIntent);
      (targetStage as StageWithHomePropTap).setHomePropTapHandler?.(latestHomePropTapHandler);
      bindCanvasContextListeners(host);
      startActiveHostObserver(host);
      if (hasUsableDimensions(host)) {
        targetStage.resizeToHost();
      }
      targetStage.setDisplayMode(mode);
      if (mode === "brew") {
        targetStage.setCameraPreset(
          latestBrewCameraPreset as Parameters<BrewStage3D["setCameraPreset"]>[0],
        );
      }
      schedulePostAttachResize();

      const diag = targetStage.getDiagnostics();
      host.dataset.stageStatus = "ready";
      host.dataset.stageBackend = diag.backend;
      delete host.dataset.stageError;
      return true;
    } catch {
      return false;
    }
  };

  const disposeUnhealthyStage = (): void => {
    unbindCanvasContextListeners();
    stopActiveHostObserver();
    if (stage) {
      try {
        stage.dispose();
      } catch {
        // ignore errors disposing a dead stage
      }
      stage = null;
    }
    contextLost = false;
  };

  const attachNow = async (
    host: HTMLElement,
    mode: SharedStageMode,
  ): Promise<{ ok: boolean; error?: string }> => {
    if (disposed) return { ok: false, error: "Stage3DBridge already disposed" };

    if (stage) {
      const ok = await reparentExistingStage(stage, host, mode, latestState);
      if (ok) return { ok: true };
      // Self-heal marathon GPU reset / disposed stage instead of stranding on dead canvas or SVG fallback
      disposeUnhealthyStage();
      retryAttempt = 0;
    }

    if (attachInFlight) return attachInFlight;

    attachInFlight = (async () => {
      const stageOptions: Stage3DOptionsWithWebGL = {
        initialDisplayMode: mode,
        allowWheelZoom: Boolean(options.allowWheelZoom),
        preferWebGL: true,
      };
      const nextStage = makeStage(stageOptions);

      let watchdogHandle: ReturnType<typeof setTimeout> | null = null;
      try {
        host.querySelector("[data-stage-svg-fallback]")?.remove();
        host.dataset.stageStatus = "initializing";
        delete host.dataset.stageError;
        await Promise.race([
          nextStage.attachToHost(
            host,
            mode,
            (latestState ?? undefined) as Parameters<BrewStage3D["attachToHost"]>[2],
          ),
          new Promise<never>((_, reject) => {
            watchdogHandle = setTimeout(() => {
              reject(new Error(`3D stage initialization timed out after ${INIT_WATCHDOG_MS}ms`));
            }, INIT_WATCHDOG_MS);
          }),
        ]);
        if (watchdogHandle !== null) {
          clearTimeout(watchdogHandle);
          watchdogHandle = null;
        }
        if (disposed) {
          nextStage.dispose();
          return { ok: false, error: "Disposed during initialization" };
        }
        stage = nextStage;
        contextLost = false;
        retryAttempt = 0;
        stopDeferredObserver();
        clearScheduledChecks();

        if (sleeping) {
          // User navigated to a non-3D route while init was finishing — sleep without destroying GPU context!
          stage.setPaused?.(true);
        } else {
          if (pendingHost && pendingHost !== host) {
            if (hasUsableDimensions(pendingHost) || isElementVisibleInDom(pendingHost)) {
              await reparentExistingStage(stage, pendingHost, activeMode, latestState);
            } else {
              watchAndRetryAttach(pendingHost);
            }
          } else {
            stage.setScaleReadout(latestScale.grams, latestScale.elapsedS);
            if (latestXBloomReadout) {
              stage.setXBloomReadout?.(latestXBloomReadout);
            }
            stage.setBarIntentFocus(latestIntent);
            (stage as StageWithHomePropTap).setHomePropTapHandler?.(latestHomePropTapHandler);
            bindCanvasContextListeners(host);
            startActiveHostObserver(host);
            if (hasUsableDimensions(host)) {
              stage.resizeToHost();
            }
            if (activeMode === "brew") {
              stage.setCameraPreset(
                latestBrewCameraPreset as Parameters<BrewStage3D["setCameraPreset"]>[0],
              );
            }
            schedulePostAttachResize();
          }
        }

        const diag = stage.getDiagnostics();
        const activeHost = pendingHost ?? host;
        activeHost.querySelector("[data-stage-svg-fallback]")?.remove();
        activeHost.dataset.stageStatus = "ready";
        activeHost.dataset.stageBackend = diag.backend;
        delete activeHost.dataset.stageError;
        options.onBackendReady?.(`${diag.backend} (${diag.quality.tier})`);
        options.onDiagnosticsReady?.(diag);
        return { ok: true };
      } catch (error) {
        if (watchdogHandle !== null) {
          clearTimeout(watchdogHandle);
          watchdogHandle = null;
        }
        nextStage.dispose();
        const message = error instanceof Error ? error.message : String(error);
        const activeHost = pendingHost ?? host;
        activeHost.dataset.stageError = message;

        // BT-056: Single-flight non-overlapping retries; warm studio SVG fallback if GPU init fails
        if (
          !disposed &&
          !sleeping &&
          !isUnitTestMode() &&
          retryAttempt < MAX_INIT_RETRIES &&
          activeHost.isConnected
        ) {
          const delayMs = RETRY_DELAYS_MS[retryAttempt] ?? 1100;
          retryAttempt += 1;
          activeHost.dataset.stageStatus = `retrying-${retryAttempt}`;
          scheduleTimer(() => {
            if (!disposed && !sleeping && !stage && !attachInFlight && pendingHost?.isConnected) {
              void attachNow(pendingHost, activeMode);
            }
          }, delayMs);
        } else {
          activeHost.dataset.stageStatus = "fallback";
          if (!isUnitTestMode() && activeHost.isConnected) {
            renderWarmStudioSvgFallback(activeHost, activeMode);
          }
          options.onBackendReady?.("2d-fallback");
        }
        return { ok: false, error: message };
      } finally {
        if (watchdogHandle !== null) {
          clearTimeout(watchdogHandle);
          watchdogHandle = null;
        }
        attachInFlight = null;
      }
    })();

    return attachInFlight;
  };

  return {
    async attach(
      host: HTMLElement,
      initialState: StageInputState,
      mode?: SharedStageMode,
    ): Promise<{ ok: boolean; error?: string }> {
      if (disposed) return { ok: false, error: "Stage3DBridge already disposed" };
      sleeping = false;
      latestState = initialState;
      if (mode) activeMode = mode;
      pendingHost = host;

      // Fresh 3D route entry clears any stale fallback retry budget so transient marathon glitches self-heal
      if (!stage && !attachInFlight) {
        retryAttempt = 0;
        host.querySelector("[data-stage-svg-fallback]")?.remove();
      }

      if (stage) {
        if (!hasUsableDimensions(host)) {
          watchAndRetryAttach(host);
          return { ok: true };
        }
        const ok = await reparentExistingStage(stage, host, activeMode, initialState);
        if (ok) return { ok: true };
        disposeUnhealthyStage();
        retryAttempt = 0;
      }

      if (!hasUsableDimensions(host)) {
        watchAndRetryAttach(host);
        return { ok: true };
      }

      return attachNow(host, activeMode);
    },
    detachToSleep(): void {
      if (disposed) return;
      sleeping = true;
      stopDeferredObserver();
      stopActiveHostObserver();
      clearScheduledChecks();
      // BT-066: Pause rendering on non-3D routes WITHOUT destroying the single persistent WebGL2 context!
      stage?.setPaused?.(true);
    },
    updateState(partial: Partial<StageInputState>): void {
      if (latestState) {
        latestState = { ...latestState, ...partial };
      }
      stage?.updateState(partial as Parameters<BrewStage3D["updateState"]>[0]);
    },
    setDisplayMode(mode: StageDisplayMode): void {
      if (mode === "bar-welcome" || mode === "brew") {
        activeMode = mode;
      }
      stage?.setDisplayMode(mode);
    },
    setBarIntentFocus(intent: BarIntentFocus): void {
      latestIntent = intent;
      stage?.setBarIntentFocus(intent);
    },
    setScaleReadout(grams: number, elapsedS: number): void {
      latestScale = { grams, elapsedS };
      stage?.setScaleReadout(grams, elapsedS);
    },
    setXBloomReadout(readout: Partial<XBloomReadoutTelemetry> | null): void {
      if (readout === null) {
        latestXBloomReadout = null;
      } else {
        latestXBloomReadout = latestXBloomReadout
          ? { ...latestXBloomReadout, ...readout }
          : { ...readout };
      }
      stage?.setXBloomReadout?.(readout);
    },
    setCameraPreset(preset: StageCameraPreset): void {
      latestBrewCameraPreset = preset;
      if (!stage) return;
      stage.setCameraPreset(preset as Parameters<BrewStage3D["setCameraPreset"]>[0]);
    },
    setHomePropTapHandler(handler: ((prop: HomePropTapTarget) => void) | null): void {
      latestHomePropTapHandler = handler;
      if (stage) {
        (stage as StageWithHomePropTap).setHomePropTapHandler?.(handler);
      }
    },
    resizeToHost(): void {
      syncAwakeResize();
    },
    resetCamera(): void {
      stage?.resetCamera();
    },
    getDiagnostics(): BrewStageDiagnostics | null {
      return stage ? stage.getDiagnostics() : null;
    },
    dispose(): void {
      disposed = true;
      if (typeof globalThis.window?.removeEventListener === "function") {
        globalThis.window.removeEventListener("resize", onWindowResize);
        globalThis.window.removeEventListener("orientationchange", onWindowResize);
      }
      unbindCanvasContextListeners();
      stopDeferredObserver();
      stopActiveHostObserver();
      clearScheduledChecks();
      // BT-056: Delegate GPU/WebGL context disposal strictly to BrewStage3D.dispose();
      // never call getContext("webgl2") on a destroyed canvas during pagehide!
      if (stage) {
        (stage as StageWithHomePropTap).setHomePropTapHandler?.(null);
        stage.dispose();
        stage = null;
      }
      latestHomePropTapHandler = null;
      pendingHost = null;
    },
  };
}
