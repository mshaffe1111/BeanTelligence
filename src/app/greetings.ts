import type { CoffeeBag } from "../core/index.ts";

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
