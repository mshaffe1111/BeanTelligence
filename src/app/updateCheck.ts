export interface VersionManifest {
  readonly version: string;
  readonly buildId: string;
  readonly builtAt: string;
}

export interface UpdateCheckResult {
  readonly status: "up-to-date" | "update-available" | "offline-or-unavailable";
  readonly currentBuildId: string;
  readonly remoteBuildId?: string;
}

/** Returns the build-stamped ID injected at Vite build time (or `"dev"` locally). */
export function getCurrentBuildId(): string {
  if (typeof __APP_BUILD_ID__ === "string" && __APP_BUILD_ID__.length > 0) {
    return __APP_BUILD_ID__;
  }
  return "dev";
}

/**
 * Checks `./version.json` with `cache: "no-store"`:
 * - When up to date: returns `"up-to-date"` WITHOUT triggering a blind reload.
 * - When a newer build is live: flushes stale Service Workers and `CacheStorage`
 *   while preserving 100% of `window.localStorage` and `IndexedDB` user coffee data.
 */
export async function checkForAppUpdate(
  fetchImpl: typeof fetch | undefined = globalThis.fetch,
): Promise<UpdateCheckResult> {
  const currentBuildId = getCurrentBuildId();
  if (typeof fetchImpl !== "function") {
    return { status: "offline-or-unavailable", currentBuildId };
  }

  try {
    const res = await fetchImpl(`./version.json?t=${Date.now()}`, {
      cache: "no-store",
    });
    if (!res.ok) {
      return { status: "offline-or-unavailable", currentBuildId };
    }
    const manifest = (await res.json()) as Partial<VersionManifest>;
    const remoteBuildId =
      typeof manifest.buildId === "string" ? manifest.buildId.trim() : "";
    if (!remoteBuildId || remoteBuildId === currentBuildId) {
      return {
        status: "up-to-date",
        currentBuildId,
        remoteBuildId: remoteBuildId || currentBuildId,
      };
    }

    // Flush stale SW & CacheStorage only — NEVER touch localStorage or IndexedDB!
    const nav = globalThis.navigator;
    if (nav && "serviceWorker" in nav && typeof nav.serviceWorker.getRegistrations === "function") {
      try {
        const regs = await nav.serviceWorker.getRegistrations();
        await Promise.all(
          regs.map(async (reg) => {
            try {
              if (typeof reg.update === "function") {
                await reg.update().catch(() => undefined);
              }
              if (reg.waiting && typeof reg.waiting.postMessage === "function") {
                reg.waiting.postMessage({ type: "SKIP_WAITING" });
              }
            } catch {
              // Ignore SW update prompt errors in restricted contexts
            }
            return reg.unregister().catch(() => false);
          }),
        );
      } catch {
        // Ignore restricted SW contexts
      }
    }
    if (typeof globalThis.caches !== "undefined" && typeof globalThis.caches.keys === "function") {
      try {
        const names = await globalThis.caches.keys();
        await Promise.all(names.map((name) => globalThis.caches.delete(name).catch(() => false)));
      } catch {
        // Ignore restricted CacheStorage contexts
      }
    }

    return {
      status: "update-available",
      currentBuildId,
      remoteBuildId,
    };
  } catch {
    return { status: "offline-or-unavailable", currentBuildId };
  }
}
