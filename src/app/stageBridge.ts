import type { Scene3DState } from "../core/index.ts";
import { BrewStage3D, preloadKettleModel } from "../scene3d/index.ts";
import type {
  BarIntentFocus,
  BrewStage3DOptions,
  BrewStageDiagnostics,
  StageDisplayMode,
} from "../scene3d/index.ts";

type Stage3DOptionsWithWebGL = BrewStage3DOptions & {
  readonly preferWebGL?: boolean;
};

export type { BarIntentFocus };
export type StageCameraPreset = "bar" | "pour" | "scale" | "beanjamin";
export type SharedStageMode = "bar-welcome" | "brew";

export interface Stage3DBridgeOptions {
  readonly initialDisplayMode?: SharedStageMode;
  readonly allowWheelZoom?: boolean;
  readonly onBackendReady?: (label: string) => void;
  /** Optional stage factory seam for deterministic lifecycle testing. */
  readonly createStage?: (opts: Stage3DOptionsWithWebGL) => BrewStage3D;
}

export interface Stage3DBridge {
  attach(
    host: HTMLElement,
    initialState: Scene3DState,
    mode?: SharedStageMode,
  ): Promise<{ ok: boolean; error?: string }>;
  /** Pauses the single persistent WebGL2 context on non-3D SPA routes WITHOUT destroying it (BT-066). */
  detachToSleep(): void;
  updateState(partial: Partial<Scene3DState>): void;
  setDisplayMode(mode: StageDisplayMode): void;
  setBarIntentFocus(intent: BarIntentFocus): void;
  setScaleReadout(grams: number, elapsedS: number): void;
  setCameraPreset(preset: StageCameraPreset): void;
  resizeToHost(): void;
  resetCamera(): void;
  getDiagnostics(): BrewStageDiagnostics | null;
  dispose(): void;
}

let preloadPromise: Promise<void> | null = null;

/**
 * Eagerly preloads the sculptural Meshy gooseneck `kettle.glb` (+ meshopt decoder)
 * at app startup so Screen 1 & Brew Studio appear smoothly with zero stand-in flash.
 */
export function preloadStudioAssets(): Promise<void> {
  if (typeof import.meta !== "undefined" && import.meta.env?.MODE === "test") {
    return Promise.resolve();
  }
  if (preloadPromise) return preloadPromise;
  preloadPromise = preloadKettleModel()
    .catch(() => undefined)
    .then(() => undefined);
  return preloadPromise;
}

function hasUsableDimensions(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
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
      : "Illustrated travertine espresso bar with gooseneck kettle and terracotta cup",
  );
  wrap.style.position = "absolute";
  wrap.style.inset = "0";
  wrap.style.display = "flex";
  wrap.style.alignItems = "center";
  wrap.style.justifyContent = "center";
  wrap.style.background = "#EDE4D5";
  wrap.innerHTML = `
    <svg viewBox="0 0 320 180" width="280" height="158" aria-hidden="true">
      <rect x="26" y="138" width="268" height="12" rx="6" fill="#D9CCB9" />
      <rect x="34" y="148" width="252" height="4" rx="2" fill="#C49A52" opacity="0.65" />
      <path d="M126 138 L138 66 L194 66 L206 138 Z" fill="#23211E" />
      <path d="M138 66 Q166 54 194 66" fill="#3B352F" />
      <circle cx="166" cy="57" r="7" fill="#7D4F30" />
      <path d="M134 114 C104 114 96 76 116 60" fill="none" stroke="#23211E" stroke-width="6" stroke-linecap="round" />
      <path d="M196 78 C222 78 224 122 198 122" fill="none" stroke="#7D4F30" stroke-width="8" stroke-linecap="round" />
      <path d="M62 104 H104 L99 138 H67 Z" fill="#C95932" />
      <path d="M102 110 C115 110 115 128 100 128" fill="none" stroke="#C95932" stroke-width="4.5" stroke-linecap="round" />
      <ellipse cx="83" cy="104" rx="21" ry="4" fill="#4A2B18" />
      <path d="M234 138 L240 100 H262 L268 138 Z" fill="#2A4A3A" />
      <path d="M251 100 C248 80 236 74 234 62 M251 100 C256 82 268 74 270 60" fill="none" stroke="#3F6E54" stroke-width="3.5" stroke-linecap="round" />
    </svg>
  `;
  host.appendChild(wrap);
}

export function createStage3DBridge(options: Stage3DBridgeOptions = {}): Stage3DBridge {
  let stage: BrewStage3D | null = null;
  let attachInFlight: Promise<{ ok: boolean; error?: string }> | null = null;
  let deferredObserver: ResizeObserver | null = null;
  let pendingHost: HTMLElement | null = null;
  let latestState: Scene3DState | null = null;
  let latestScale = { grams: 0, elapsedS: 0 };
  let latestIntent: BarIntentFocus = "neutral";
  let activeMode: SharedStageMode = options.initialDisplayMode ?? "bar-welcome";
  let retryAttempt = 0;
  let sleeping = false;
  let disposed = false;

  const makeStage = (stageOptions: Stage3DOptionsWithWebGL): BrewStage3D =>
    options.createStage ? options.createStage(stageOptions) : new BrewStage3D(stageOptions);

  // BT-056: Strictly single-flight, non-overlapping WebGL2-first retries (max 2)
  const MAX_INIT_RETRIES = 2;
  const INIT_WATCHDOG_MS = 2500;
  const RETRY_DELAYS_MS = [500, 1200] as const;
  const pendingTimers = new Set<ReturnType<typeof setTimeout>>();
  const pendingRafs = new Set<number>();

  const clearScheduledChecks = (): void => {
    for (const handle of pendingTimers) {
      clearTimeout(handle);
    }
    pendingTimers.clear();
    if (typeof cancelAnimationFrame === "function") {
      for (const rafId of pendingRafs) {
        cancelAnimationFrame(rafId);
      }
    }
    pendingRafs.clear();
  };

  const stopDeferredObserver = (): void => {
    deferredObserver?.disconnect();
    deferredObserver = null;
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

  /**
   * Post-attach/post-reparent layout confirmation: guarantees that once CSS flex/grid
   * finishes painting after a cold load or `hidden -> visible` route switch (e.g.
   * mobile 390x844 / 360x780 Front Door or direct `#/brew` reload), the renderer
   * resizes to exact painted bounds and draws a fresh frame.
   */
  const schedulePostAttachResize = (): void => {
    scheduleRaf(() => {
      stage?.resizeToHost();
    });
    scheduleTimer(() => {
      stage?.resizeToHost();
    }, 150);
  };

  const watchAndRetryAttach = (host: HTMLElement): void => {
    stopDeferredObserver();
    clearScheduledChecks();

    const tryAttach = (allowForceFallback: boolean): void => {
      if (disposed || !pendingHost || attachInFlight) return;
      const target = pendingHost;
      const usable = hasUsableDimensions(target);
      if (stage) {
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

    // Resilient cold-load & route-switch schedule: next paint frame + 60ms + 150ms (force fallback) + 320ms
    scheduleRaf(() => tryAttach(false));
    scheduleTimer(() => tryAttach(false), 60);
    scheduleTimer(() => tryAttach(true), 150);
    scheduleTimer(() => tryAttach(true), 320);
  };

  const reparentExistingStage = async (
    targetStage: BrewStage3D,
    host: HTMLElement,
    mode: SharedStageMode,
    state: Scene3DState | null,
  ): Promise<void> => {
    host.querySelector("[data-stage-svg-fallback]")?.remove();
    // Wake the single persistent WebGL2 context & reparent cleanly without recreating GPU resources (BT-066)
    targetStage.setPaused(false);
    targetStage.reparent(host);
    targetStage.setDisplayMode(mode);
    if (state) {
      targetStage.updateState(state);
    }
    targetStage.setScaleReadout(latestScale.grams, latestScale.elapsedS);
    targetStage.setBarIntentFocus(latestIntent);
    targetStage.resizeToHost();
    schedulePostAttachResize();

    const diag = targetStage.getDiagnostics();
    host.dataset.stageStatus = "ready";
    host.dataset.stageBackend = diag.backend;
    delete host.dataset.stageError;
  };

  const attachNow = async (
    host: HTMLElement,
    mode: SharedStageMode,
  ): Promise<{ ok: boolean; error?: string }> => {
    if (disposed) return { ok: false, error: "Stage3DBridge already disposed" };

    if (stage) {
      await reparentExistingStage(stage, host, mode, latestState);
      return { ok: true };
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
          nextStage.attachToHost(host, mode, latestState ?? undefined),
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
            stage.setBarIntentFocus(latestIntent);
            stage.resizeToHost();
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

        // BT-056: Single-flight non-overlapping retries (500ms / 1200ms); warm linen SVG fallback if all GPU init fails
        if (!disposed && !sleeping && !isUnitTestMode() && retryAttempt < MAX_INIT_RETRIES && activeHost.isConnected) {
          const delayMs = RETRY_DELAYS_MS[retryAttempt] ?? 1200;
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
      initialState: Scene3DState,
      mode?: SharedStageMode,
    ): Promise<{ ok: boolean; error?: string }> {
      if (disposed) return { ok: false, error: "Stage3DBridge already disposed" };
      sleeping = false;
      latestState = initialState;
      if (mode) activeMode = mode;
      pendingHost = host;

      if (stage) {
        await reparentExistingStage(stage, host, activeMode, initialState);
        return { ok: true };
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
      clearScheduledChecks();
      // BT-066: Pause rendering on non-3D routes WITHOUT destroying the single persistent WebGL2 context!
      stage?.setPaused?.(true);
    },
    updateState(partial: Partial<Scene3DState>): void {
      if (latestState) {
        latestState = { ...latestState, ...partial };
      }
      stage?.updateState(partial);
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
    setCameraPreset(preset: StageCameraPreset): void {
      if (!stage) return;
      stage.setCameraPreset(preset as Parameters<BrewStage3D["setCameraPreset"]>[0]);
    },
    resizeToHost(): void {
      stage?.resizeToHost();
    },
    resetCamera(): void {
      stage?.resetCamera();
    },
    getDiagnostics(): BrewStageDiagnostics | null {
      return stage ? stage.getDiagnostics() : null;
    },
    dispose(): void {
      disposed = true;
      stopDeferredObserver();
      clearScheduledChecks();
      // BT-056: Delegate GPU/WebGL context disposal strictly to BrewStage3D.dispose();
      // never call getContext("webgl2") on a destroyed canvas during pagehide!
      if (stage) {
        stage.dispose();
        stage = null;
      }
      pendingHost = null;
    },
  };
}
