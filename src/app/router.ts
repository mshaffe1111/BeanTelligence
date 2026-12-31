export type AppRoute =
  | "home"
  | "shelf"
  | "entry"
  | "gear"
  | "brew"
  | "cupping"
  | "dial-in"
  | "shop"
  | "lab";

export interface RouteMeta {
  readonly id: AppRoute;
  readonly label: string;
  readonly hash: string;
}

export const APP_ROUTES: readonly RouteMeta[] = [
  { id: "home", label: "Front Door", hash: "#/home" },
  { id: "shelf", label: "Coffee Shelf", hash: "#/shelf" },
  { id: "gear", label: "Make Coffee", hash: "#/gear" },
  { id: "shop", label: "At a Coffee Shop", hash: "#/shop" },
  { id: "entry", label: "Add a Coffee", hash: "#/entry" },
  { id: "brew", label: "Brew Studio", hash: "#/brew" },
  { id: "cupping", label: "Cup & Rate", hash: "#/cupping" },
  { id: "dial-in", label: "Perfect", hash: "#/dial-in" },
  { id: "lab", label: "Coffee Lab", hash: "#/lab" },
] as const;

const VALID_ROUTE_SET = new Set<string>(APP_ROUTES.map((item) => item.id));

export interface ParsedHashRoute {
  readonly route: AppRoute;
  readonly editCoffeeId: string | null;
}

export function parseHashRoute(rawHash: string): ParsedHashRoute {
  const stripped = rawHash.replace(/^#\/?/, "");
  const qIndex = stripped.indexOf("?");
  const pathPart =
    (qIndex >= 0 ? stripped.slice(0, qIndex) : stripped)
      .split("#")[0]
      ?.replace(/\/+$/, "")
      .trim()
      .toLowerCase() ?? "";
  const route: AppRoute = VALID_ROUTE_SET.has(pathPart) ? (pathPart as AppRoute) : "home";
  let editCoffeeId: string | null = null;
  if (route === "entry" && qIndex >= 0) {
    const queryPart = stripped.slice(qIndex + 1).split("#")[0] ?? "";
    const params = new URLSearchParams(queryPart);
    const rawEdit = params.get("edit");
    if (rawEdit && rawEdit.trim().length > 0) {
      editCoffeeId = rawEdit.trim();
    }
  }
  return { route, editCoffeeId };
}

export function formatEntryHash(editCoffeeId?: string | null): string {
  const clean = editCoffeeId?.trim();
  return clean ? `#/entry?edit=${encodeURIComponent(clean)}` : "#/entry";
}

function normalizeHash(rawHash: string): AppRoute {
  return parseHashRoute(rawHash).route;
}

export interface AppRouter {
  current(): AppRoute;
  currentEditCoffeeId(): string | null;
  navigate(route: AppRoute, options?: { readonly editCoffeeId?: string | null }): void;
  subscribe(listener: (route: AppRoute, editCoffeeId: string | null) => void): () => void;
  parseHash(hash: string): AppRoute;
  dispose(): void;
}

export interface ViewTransitionLike {
  readonly ready?: Promise<void>;
  readonly updateCallbackDone?: Promise<void>;
  readonly finished?: Promise<void>;
  skipTransition?: () => void;
}

export interface DocumentWithViewTransition {
  readonly visibilityState?: string;
  startViewTransition?: (updateCallback: () => void | Promise<void>) => ViewTransitionLike;
}

export interface GracefulViewTransitionOptions {
  readonly doc?: DocumentWithViewTransition | null;
  readonly reducedMotion?: boolean;
  readonly allowInTestMode?: boolean;
  /** BT-125: Commit DOM swaps synchronously without Chromium root cross-fade ghosting. */
  readonly instant?: boolean;
  readonly onFinished?: () => void;
}

let activeViewTransition: ViewTransitionLike | null = null;

function isUnitTestEnv(): boolean {
  return typeof import.meta !== "undefined" && import.meta.env?.MODE === "test";
}

/**
 * Gracefully wraps an SPA route DOM commit inside `document.startViewTransition()`
 * when supported and motion is allowed. Never blocks synchronous unit-test assertions,
 * respects `prefers-reduced-motion`, supports `instant` zero-ghost swaps (`BT-125`),
 * cancels stale overlapping transitions, silently absorbs rapid-click `AbortError`s,
 * and falls back synchronously on unsupported or hidden documents.
 */
export function runGracefulViewTransition(
  commitDom: () => void,
  options: GracefulViewTransitionOptions = {},
): boolean {
  const doc = options.doc !== undefined ? options.doc : (globalThis.document as DocumentWithViewTransition | undefined);
  const reducedMotion = Boolean(options.reducedMotion);
  const instant = Boolean(options.instant);
  const skipForTests = !options.allowInTestMode && isUnitTestEnv();

  if (activeViewTransition) {
    try {
      activeViewTransition.skipTransition?.();
    } catch {
      // ignore already-finished transitions
    }
    activeViewTransition = null;
  }

  if (
    instant ||
    skipForTests ||
    reducedMotion ||
    !doc ||
    typeof doc.startViewTransition !== "function" ||
    doc.visibilityState === "hidden"
  ) {
    commitDom();
    options.onFinished?.();
    return false;
  }

  let committed = false;
  const runCommitOnce = (): void => {
    if (committed) return;
    committed = true;
    commitDom();
  };

  try {
    const transition = doc.startViewTransition(runCommitOnce);
    activeViewTransition = transition ?? null;
    transition?.ready?.catch(() => undefined);
    transition?.updateCallbackDone?.catch(() => undefined);
    if (transition?.finished && typeof transition.finished.then === "function") {
      void transition.finished
        .catch(() => undefined)
        .then(() => {
          if (activeViewTransition === transition) {
            activeViewTransition = null;
          }
          options.onFinished?.();
        });
    } else {
      if (activeViewTransition === transition) {
        activeViewTransition = null;
      }
      options.onFinished?.();
    }
    return true;
  } catch {
    activeViewTransition = null;
    runCommitOnce();
    options.onFinished?.();
    return false;
  }
}

const OPEN_MODAL_SELECTOR =
  '.bt-settings-drawer:not(.kp-hidden), .bt-shelf-manage-host:not(.kp-hidden), .bt-picker-modal:not(.kp-hidden), .bt-tactile-select-portal--open, .bt-coffee-picker__dropdown:not(.kp-hidden), .bt-tactile-select__popover:not(.kp-hidden), [data-modal-open="1"]';

function hasOpenModalOrPopover(win: Window): boolean {
  const doc = win.document;
  if (!doc) return false;
  return (
    Boolean(doc.documentElement?.classList.contains("bt-modal-open")) ||
    Boolean(doc.querySelector(OPEN_MODAL_SELECTOR))
  );
}

function dispatchCloseTopModal(win: Window | undefined): void {
  if (!win) return;
  try {
    win.dispatchEvent(new CustomEvent("bt:close-top-modal"));
    win.document?.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        code: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
  } catch {
    // Ignore in minimal headless environments
  }
}

export function createAppRouter(targetWindow: Window | undefined = globalThis.window): AppRouter {
  const listeners = new Set<(route: AppRoute, editCoffeeId: string | null) => void>();
  const initialParsed: ParsedHashRoute = targetWindow
    ? parseHashRoute(targetWindow.location.hash)
    : { route: "home", editCoffeeId: null };
  let activeRoute: AppRoute = initialParsed.route;
  let activeEditCoffeeId: string | null = initialParsed.editCoffeeId;
  let suppressingModalRestore = false;

  const emit = (next: ParsedHashRoute): void => {
    if (next.route === activeRoute && next.editCoffeeId === activeEditCoffeeId) return;
    // BT-206.5: Zero modals/drawers/backdrops may ever survive a route transition
    dispatchCloseTopModal(targetWindow);
    activeRoute = next.route;
    activeEditCoffeeId = next.editCoffeeId;
    for (const listener of listeners) {
      listener(activeRoute, activeEditCoffeeId);
    }
  };

  const handleHashChange = (): void => {
    if (!targetWindow) return;
    if (suppressingModalRestore) {
      suppressingModalRestore = false;
      return;
    }
    const parsed = parseHashRoute(targetWindow.location.hash);
    if (
      (parsed.route !== activeRoute || parsed.editCoffeeId !== activeEditCoffeeId) &&
      hasOpenModalOrPopover(targetWindow)
    ) {
      // BT-206.5: Browser/Android Back while a modal/drawer is open closes the modal first
      // and stays on the current route instead of stranding the backdrop over another screen!
      dispatchCloseTopModal(targetWindow);
      const stayHash =
        activeRoute === "entry" ? formatEntryHash(activeEditCoffeeId) : `#/${activeRoute}`;
      if (targetWindow.location.hash !== stayHash) {
        suppressingModalRestore = true;
        targetWindow.location.hash = stayHash;
        queueMicrotask(() => {
          suppressingModalRestore = false;
        });
      }
      return;
    }
    emit(parsed);
  };

  if (targetWindow) {
    targetWindow.addEventListener("hashchange", handleHashChange);
    targetWindow.addEventListener("popstate", handleHashChange);
  }

  return {
    current(): AppRoute {
      return activeRoute;
    },
    currentEditCoffeeId(): string | null {
      return activeEditCoffeeId;
    },
    navigate(route: AppRoute, options?: { readonly editCoffeeId?: string | null }): void {
      if (!VALID_ROUTE_SET.has(route)) return;
      const nextEditCoffeeId =
        route === "entry" ? (options?.editCoffeeId?.trim() || null) : null;
      const targetHash =
        route === "entry" ? formatEntryHash(nextEditCoffeeId) : `#/${route}`;
      if (targetWindow && targetWindow.location.hash !== targetHash) {
        targetWindow.location.hash = targetHash;
      }
      emit({ route, editCoffeeId: nextEditCoffeeId });
    },
    subscribe(listener: (route: AppRoute, editCoffeeId: string | null) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    parseHash(hash: string): AppRoute {
      return normalizeHash(hash);
    },
    dispose(): void {
      if (targetWindow) {
        targetWindow.removeEventListener("hashchange", handleHashChange);
        targetWindow.removeEventListener("popstate", handleHashChange);
      }
      listeners.clear();
    },
  };
}
