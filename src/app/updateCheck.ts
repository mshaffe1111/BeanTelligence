import {
  ANDROID_APK_DOWNLOAD_URL,
  getNativeXBloomPlugin,
  isNativeAndroidApk,
} from "./hardware/xbloomBle.ts";

const REMOTE_GITHUB_VERSION_URL =
  "https://mshaffe1111.github.io/BeanTelligence/version.json";
const REMOTE_GITHUB_OTA_BUNDLE_URL =
  "https://mshaffe1111.github.io/BeanTelligence/beantelligence-ota-bundle.zip";

export interface VersionManifest {
  readonly version: string;
  readonly buildId: string;
  readonly builtAt: string;
}

export interface UpdateCheckResult {
  readonly status: "up-to-date" | "update-available" | "offline-or-unavailable";
  readonly currentBuildId: string;
  readonly remoteBuildId?: string;
  readonly remoteVersion?: string;
  readonly otaApplied?: boolean;
  readonly otaError?: string;
  readonly apkDownloadUrl?: string;
}

/** Returns the build-stamped ID injected at Vite build time (or `"dev"` locally). */
export function getCurrentBuildId(): string {
  if (typeof __APP_BUILD_ID__ === "string" && __APP_BUILD_ID__.length > 0) {
    return __APP_BUILD_ID__;
  }
  return "dev";
}

/**
 * Checks `./version.json` (or GitHub Pages `version.json` when running inside the
 * installed Native Android Capacitor APK) with `cache: "no-store"`:
 * - When up to date: returns `"up-to-date"` WITHOUT triggering a blind reload.
 * - Inside Native Android APK when newer build is live: downloads & applies the live
 *   `beantelligence-ota-bundle.zip` via Capacitor `bridge.setServerBasePath` (`otaApplied: true`),
 *   keeping 100% of `https://localhost` `localStorage`/`IndexedDB` intact with zero APK reinstall!
 * - On Web / PWA when newer build is live: flushes stale Service Workers and `CacheStorage`
 *   while preserving 100% of `window.localStorage` and `IndexedDB` user coffee data.
 */
export async function checkForAppUpdate(
  fetchImpl: typeof fetch | undefined = globalThis.fetch,
): Promise<UpdateCheckResult> {
  const currentBuildId = getCurrentBuildId();
  if (typeof fetchImpl !== "function") {
    return { status: "offline-or-unavailable", currentBuildId };
  }

  const nativeApk = isNativeAndroidApk();
  const baseUrl = nativeApk ? REMOTE_GITHUB_VERSION_URL : "./version.json";

  try {
    const res = await fetchImpl(`${baseUrl}?t=${Date.now()}`, {
      cache: "no-store",
    });
    if (!res.ok) {
      return { status: "offline-or-unavailable", currentBuildId };
    }
    const manifest = (await res.json()) as Partial<VersionManifest>;
    const remoteBuildId =
      typeof manifest.buildId === "string" ? manifest.buildId.trim() : "";
    const remoteVersion =
      typeof manifest.version === "string" ? manifest.version.trim() : undefined;
    if (!remoteBuildId || remoteBuildId === currentBuildId) {
      return {
        status: "up-to-date",
        currentBuildId,
        remoteBuildId: remoteBuildId || currentBuildId,
        ...(remoteVersion ? { remoteVersion } : {}),
      };
    }

    // Native Android Capacitor APK: apply 1-tap live OTA bundle without reinstalling the .APK!
    if (nativeApk) {
      const nativePlugin = getNativeXBloomPlugin();
      if (nativePlugin && typeof nativePlugin.applyOtaUpdate === "function") {
        try {
          const otaRes = await nativePlugin.applyOtaUpdate({
            bundleUrl: `${REMOTE_GITHUB_OTA_BUNDLE_URL}?t=${Date.now()}`,
            buildId: remoteBuildId,
          });
          if (otaRes?.ok) {
            return {
              status: "update-available",
              currentBuildId,
              remoteBuildId,
              ...(remoteVersion ? { remoteVersion } : {}),
              otaApplied: true,
            };
          }
          return {
            status: "update-available",
            currentBuildId,
            remoteBuildId,
            ...(remoteVersion ? { remoteVersion } : {}),
            otaApplied: false,
            ...(otaRes?.error ? { otaError: otaRes.error } : {}),
            apkDownloadUrl: ANDROID_APK_DOWNLOAD_URL,
          };
        } catch (otaErr) {
          return {
            status: "update-available",
            currentBuildId,
            remoteBuildId,
            ...(remoteVersion ? { remoteVersion } : {}),
            otaApplied: false,
            otaError: otaErr instanceof Error ? otaErr.message : String(otaErr),
            apkDownloadUrl: ANDROID_APK_DOWNLOAD_URL,
          };
        }
      }
      return {
        status: "update-available",
        currentBuildId,
        remoteBuildId,
        ...(remoteVersion ? { remoteVersion } : {}),
        apkDownloadUrl: ANDROID_APK_DOWNLOAD_URL,
      };
    }

    // Flush stale SW & CacheStorage only - NEVER touch localStorage or IndexedDB!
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
      ...(remoteVersion ? { remoteVersion } : {}),
    };
  } catch {
    return { status: "offline-or-unavailable", currentBuildId };
  }
}
