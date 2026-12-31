export type AppRoute = "home" | "entry" | "gear" | "brew" | "cupping" | "dial-in" | "shop" | "lab";

export interface RouteMeta {
  readonly id: AppRoute;
  readonly label: string;
  readonly hash: string;
}

export const APP_ROUTES: readonly RouteMeta[] = [
  { id: "home", label: "Front Door", hash: "#/home" },
  { id: "gear", label: "Make Coffee", hash: "#/gear" },
  { id: "shop", label: "At a Coffee Shop", hash: "#/shop" },
  { id: "entry", label: "Add a Coffee", hash: "#/entry" },
  { id: "brew", label: "Brew Studio", hash: "#/brew" },
  { id: "cupping", label: "Cup & Rate", hash: "#/cupping" },
  { id: "dial-in", label: "Perfect", hash: "#/dial-in" },
  { id: "lab", label: "Coffee Lab", hash: "#/lab" },
] as const;

const VALID_ROUTE_SET = new Set<string>(APP_ROUTES.map((item) => item.id));

function normalizeHash(rawHash: string): AppRoute {
  const cleaned =
    rawHash
      .replace(/^#\/?/, "")
      .split(/[?#]/)[0]
      ?.replace(/\/+$/, "")
      .trim()
      .toLowerCase() ?? "";
  if (VALID_ROUTE_SET.has(cleaned)) {
    return cleaned as AppRoute;
  }
  return "home";
}

export interface AppRouter {
  current(): AppRoute;
  navigate(route: AppRoute): void;
  subscribe(listener: (route: AppRoute) => void): () => void;
  parseHash(hash: string): AppRoute;
  dispose(): void;
}

export interface ViewTransitionLike {
  readonly ready?: Promise<void>;
  readonly updateCallbackDone?: Promise<void>;
  readonly finished?: Promise<void>;
}

export interface DocumentWithViewTransition {
  readonly visibilityState?: string;
  startViewTransition?: (updateCallback: () => void | Promise<void>) => ViewTransitionLike;
}

export interface GracefulViewTransitionOptions {
  readonly doc?: DocumentWithViewTransition | null;
  readonly reducedMotion?: boolean;
  readonly allowInTestMode?: boolean;
  readonly onFinished?: () => void;
}

function isUnitTestEnv(): boolean {
  return typeof import.meta !== "undefined" && import.meta.env?.MODE === "test";
}

/**
 * Gracefully wraps an SPA route DOM commit inside `document.startViewTransition()`
 * when supported and motion is allowed. Never blocks synchronous unit-test assertions,
 * respects `prefers-reduced-motion`, silently absorbs rapid-click `AbortError`s, and
 * falls back synchronously on unsupported or hidden documents.
 */
export function runGracefulViewTransition(
  commitDom: () => void,
  options: GracefulViewTransitionOptions = {},
): boolean {
  const doc = options.doc !== undefined ? options.doc : (globalThis.document as DocumentWithViewTransition | undefined);
  const reducedMotion = Boolean(options.reducedMotion);
  const skipForTests = !options.allowInTestMode && isUnitTestEnv();

  if (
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
    transition?.ready?.catch(() => undefined);
    transition?.updateCallbackDone?.catch(() => undefined);
    if (transition?.finished && typeof transition.finished.then === "function") {
      void transition.finished
        .catch(() => undefined)
        .then(() => {
          options.onFinished?.();
        });
    } else {
      options.onFinished?.();
    }
    return true;
  } catch {
    runCommitOnce();
    options.onFinished?.();
    return false;
  }
}

export function createAppRouter(targetWindow: Window | undefined = globalThis.window): AppRouter {
  const listeners = new Set<(route: AppRoute) => void>();
  let activeRoute: AppRoute = targetWindow ? normalizeHash(targetWindow.location.hash) : "home";

  const emit = (next: AppRoute): void => {
    if (next === activeRoute) return;
    activeRoute = next;
    for (const listener of listeners) {
      listener(activeRoute);
    }
  };

  const handleHashChange = (): void => {
    if (!targetWindow) return;
    emit(normalizeHash(targetWindow.location.hash));
  };

  if (targetWindow) {
    targetWindow.addEventListener("hashchange", handleHashChange);
    targetWindow.addEventListener("popstate", handleHashChange);
  }

  return {
    current(): AppRoute {
      return activeRoute;
    },
    navigate(route: AppRoute): void {
      if (!VALID_ROUTE_SET.has(route)) return;
      const targetHash = `#/${route}`;
      if (targetWindow && targetWindow.location.hash !== targetHash) {
        targetWindow.location.hash = targetHash;
      }
      emit(route);
    },
    subscribe(listener: (route: AppRoute) => void): () => void {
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
