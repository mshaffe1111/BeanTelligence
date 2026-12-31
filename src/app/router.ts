export type AppRoute = "home" | "entry" | "gear" | "brew" | "cupping" | "dial-in" | "shop";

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
] as const;

const VALID_ROUTE_SET = new Set<string>(APP_ROUTES.map((item) => item.id));

function normalizeHash(rawHash: string): AppRoute {
  const cleaned = rawHash.replace(/^#\/?/, "").split("?")[0]?.trim().toLowerCase() ?? "";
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
      }
      listeners.clear();
    },
  };
}
