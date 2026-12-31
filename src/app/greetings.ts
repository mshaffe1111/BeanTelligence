import { resolveBaristaTimeOfDay } from "../core/index.ts";
import type { CoffeeBag } from "../core/index.ts";
import type { TimeOfDayMood } from "../scene3d/index.ts";

export function resolveLocalHourOverride(
  search: string = globalThis.window?.location?.search ?? "",
): number | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search);
    const rawHour = params.get("hour");
    if (rawHour !== null && rawHour.trim() !== "") {
      const parsed = Number(rawHour);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 23) {
        return Math.floor(parsed);
      }
    }
    const tod = params.get("tod")?.trim().toLowerCase();
    if (tod === "morning_sunrise") return 8;
    if (tod === "midday_cafe") return 13;
    if (tod === "evening_edison") return 19;
  } catch {
    // Ignore malformed search strings
  }
  return null;
}

/**
 * Resolves the Living Time-of-Day lighting mood for `#/`'s 3D Coffee Bar (`Sprint 15`):
 * - `05:00–10:59`: `morning_sunrise` (`3400K` golden sunrise)
 * - `11:00–16:59`: `midday_cafe` (`5000K` crisp café daylight)
 * - `17:00–04:59`: `evening_edison` (`2400K` warm amber Edison pendant glow)
 * Supports optional `?tod=morning_sunrise|midday_cafe|evening_edison` URL override for preview/QA.
 */
export function resolveTimeOfDayMood(
  hour: number = new Date().getHours(),
  search: string = globalThis.window?.location?.search ?? "",
): TimeOfDayMood {
  if (search) {
    try {
      const params = new URLSearchParams(search);
      const override = params.get("tod")?.trim().toLowerCase();
      if (
        override === "morning_sunrise" ||
        override === "midday_cafe" ||
        override === "evening_edison"
      ) {
        return override;
      }
    } catch {
      // Ignore malformed search strings
    }
  }
  return resolveBaristaTimeOfDay(hour);
}

/**
 * Computes a calm, warm, strictly route-isolated greeting for Screen 1 (Front Door).
 * NEVER reads `PourStep.instruction` or `scene3d.beanjaminLine`, and carries zero creepy mascot text.
 */
export function buildHomeGreetingLine(
  coffees: readonly CoffeeBag[],
  activeCoffeeId: string | null,
  hour: number = new Date().getHours(),
): string {
  const salutation =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  if (coffees.length === 0) {
    return `${salutation}. Ready to brew at home or log a drink at your favorite café?`;
  }

  const featured =
    coffees.find((c) => c.id === activeCoffeeId || c.coffeeId === activeCoffeeId) ??
    coffees.find((c) => Boolean(c.goldLockedTastingId)) ??
    coffees[0];

  if (!featured) {
    return `${salutation}. Where are you having coffee today?`;
  }

  const shortName = featured.name.length > 36 ? `${featured.name.slice(0, 34).trimEnd()}…` : featured.name;
  const roasterBit = featured.roaster ? ` from ${featured.roaster}` : "";

  if (featured.goldLockedTastingId) {
    return `${salutation}. Your Gold recipe for ${shortName}${roasterBit} is ready whenever you are.`;
  }

  if (coffees.length === 1) {
    return `${salutation}. ${shortName}${roasterBit} is ready on your bar.`;
  }

  return `${salutation}. ${coffees.length} coffees saved — brew at home or log a café visit.`;
}
