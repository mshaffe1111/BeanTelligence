import {
  BREW_METHODS,
  buildDialInTrail,
  classifyBagFlavorPalette,
} from "../core/index.ts";
import type {
  BagFlavorPalette,
  BrewMethodId,
  CoffeeBag,
  DialInSymptomId,
  DialInTrailEntry,
  RoastLevel,
  TastingRecord,
  TempUnit,
} from "../core/index.ts";

export type ShelfStorageStatus = "active" | "freezer" | "finished";

export interface ShelfBagMetaOverride {
  readonly storageStatus?: ShelfStorageStatus;
  readonly remainingGramsOverride?: number | null;
}

export interface ShelfBagTryDiffEntry {
  readonly tryNumber: number;
  readonly tastingId: string;
  readonly dateLabel: string;
  readonly methodName: string;
  readonly grindLabel: string;
  readonly tempLabel: string;
  readonly ratioLabel: string;
  readonly ratingStars: number;
  readonly symptom: DialInSymptomId | "";
  readonly summaryNotes: string;
  readonly deltaFromPrevLabel?: string;
}

export interface ShelfBagCardViewModel {
  readonly bag: CoffeeBag;
  readonly isActive: boolean;
  readonly palette: BagFlavorPalette;
  readonly storageStatus: ShelfStorageStatus;
  readonly initialWeightG: number;
  readonly remainingWeightG: number;
  readonly remainingPct: number;
  readonly estimatedCupsLeft: number;
  readonly roastAgeDays: number | null;
  readonly freshnessBadge: string;
  readonly brewCount: number;
  readonly bestStars: number | null;
  readonly hasGoldLock: boolean;
  readonly tryHistory: readonly ShelfBagTryDiffEntry[];
}

export interface BuildShelfBagCardsParams {
  readonly coffees: readonly CoffeeBag[];
  readonly tastings: readonly TastingRecord[];
  readonly activeCoffeeId: string | null;
  readonly tempUnit: TempUnit;
  readonly overrides?: Readonly<Record<string, ShelfBagMetaOverride>>;
  readonly todayIso?: string;
}

const DEFAULT_BAG_WEIGHT_G = 340;
const TYPICAL_CUP_DOSE_G = 16;
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function parseIsoDayMs(isoDate?: string): number | null {
  if (!isoDate) return null;
  const match = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const ms = Date.UTC(y, m - 1, d);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return ms;
}

function formatShortDateLabel(rawDate?: string): string {
  if (!rawDate) return "Recent";
  const match = rawDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return rawDate.trim() || "Recent";
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = SHORT_MONTHS[monthIdx];
  return monthName ? `${monthName} ${day}` : rawDate.slice(0, 10);
}

function formatTempLabel(tempF: number | undefined, tempUnit: TempUnit): string {
  if (typeof tempF !== "number" || !Number.isFinite(tempF)) return "--";
  if (tempUnit === "C") {
    const tempC = Math.round(((tempF - 32) * 5) / 9);
    return `${tempC}°C`;
  }
  return `${Math.round(tempF)}°F`;
}

function formatRatioLabel(ratio: number | undefined): string {
  if (typeof ratio !== "number" || !Number.isFinite(ratio) || ratio <= 0) return "--";
  const rounded = Number(ratio.toFixed(1));
  return `1:${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}`;
}

function computeRoastAgeDays(
  bag: CoffeeBag,
  todayMs: number,
  storageStatus: ShelfStorageStatus,
): number | null {
  const roastMs = parseIsoDayMs(bag.roastDate);
  if (roastMs === null) return null;

  let effectiveRefMs = todayMs;
  if (storageStatus === "freezer" && bag.frozenDate) {
    const frozenMs = parseIsoDayMs(bag.frozenDate);
    if (frozenMs !== null && frozenMs >= roastMs && frozenMs <= todayMs) {
      effectiveRefMs = frozenMs;
    }
  }
  const rawDays = Math.floor((effectiveRefMs - roastMs) / 86_400_000);
  const freezeOffset =
    typeof bag.freezeDaysOffset === "number" && Number.isFinite(bag.freezeDaysOffset)
      ? Math.max(0, Math.round(bag.freezeDaysOffset))
      : 0;
  return Math.max(0, rawDays - freezeOffset);
}

function buildFreshnessBadge(
  roastAgeDays: number | null,
  roastLevel: RoastLevel,
  storageStatus: ShelfStorageStatus,
): string {
  if (storageStatus === "finished") {
    return "Bag Finished";
  }
  if (storageStatus === "freezer") {
    return roastAgeDays !== null ? `Frozen in Vault · Day ${roastAgeDays}` : "Frozen in Vault";
  }
  if (roastAgeDays === null) {
    return "Roast Date Unset";
  }

  const isLight = roastLevel === "light" || roastLevel === "medium_light";
  const isDark = roastLevel === "medium_dark" || roastLevel === "dark";
  const peakStart = isLight ? 7 : isDark ? 3 : 5;
  const peakEnd = isLight ? 28 : isDark ? 16 : 22;
  const mellowEnd = isLight ? 45 : isDark ? 28 : 35;

  if (roastAgeDays <= 2) {
    return `Day ${roastAgeDays} · Fresh Degas`;
  }
  if (roastAgeDays < peakStart) {
    return `Day ${roastAgeDays} · Opening Up`;
  }
  if (roastAgeDays <= peakEnd) {
    return `Day ${roastAgeDays} · Peak Window`;
  }
  if (roastAgeDays <= mellowEnd) {
    return `Day ${roastAgeDays} · Mellow Sweet`;
  }
  return `Day ${roastAgeDays} · Rested`;
}

function parseGrindStepNumber(
  setting?: string,
): { readonly unit: string; readonly value: number } | null {
  if (!setting) return null;
  const trimmed = setting.trim();
  const match = trimmed.match(/^([a-zA-Z\s]*?)(\d+(?:\.\d+)?)\s*([a-zA-Z]*)$/);
  if (!match) return null;
  const value = Number(match[2]);
  if (!Number.isFinite(value)) return null;
  const unitRaw = `${match[1] ?? ""} ${match[3] ?? ""}`.trim().toLowerCase();
  const unit = unitRaw.includes("click")
    ? "clicks"
    : unitRaw.includes("dial")
      ? "dial"
      : unitRaw.includes("step")
        ? "steps"
        : unitRaw || "steps";
  return { unit, value };
}

function formatGrindDiff(prev: DialInTrailEntry, curr: DialInTrailEntry): string | null {
  const prevStep = parseGrindStepNumber(prev.grindSetting);
  const currStep = parseGrindStepNumber(curr.grindSetting);
  if (prevStep && currStep && prevStep.unit === currStep.unit) {
    const delta = Number((currStep.value - prevStep.value).toFixed(1));
    if (Math.abs(delta) >= 0.1) {
      const sign = delta > 0 ? "+" : "";
      const dir = delta < 0 ? "finer" : "coarser";
      const unitLabel =
        currStep.unit === "clicks"
          ? Math.abs(delta) === 1
            ? "click"
            : "clicks"
          : currStep.unit;
      return `${sign}${delta} ${unitLabel} ${dir}`;
    }
  }

  if (
    typeof prev.grindUm === "number" &&
    typeof curr.grindUm === "number" &&
    Number.isFinite(prev.grindUm) &&
    Number.isFinite(curr.grindUm)
  ) {
    const deltaUm = Math.round(curr.grindUm - prev.grindUm);
    if (Math.abs(deltaUm) >= 5) {
      const sign = deltaUm > 0 ? "+" : "";
      return `${sign}${deltaUm} µm ${deltaUm < 0 ? "finer" : "coarser"}`;
    }
  }
  return null;
}

function formatDeltaFromPrev(
  prev: DialInTrailEntry,
  curr: DialInTrailEntry,
  tempUnit: TempUnit,
): string | undefined {
  const parts: string[] = [];

  const grindPart = formatGrindDiff(prev, curr);
  if (grindPart) parts.push(grindPart);

  if (
    typeof prev.tempF === "number" &&
    typeof curr.tempF === "number" &&
    Number.isFinite(prev.tempF) &&
    Number.isFinite(curr.tempF)
  ) {
    const prevVal = tempUnit === "C" ? Math.round(((prev.tempF - 32) * 5) / 9) : Math.round(prev.tempF);
    const currVal = tempUnit === "C" ? Math.round(((curr.tempF - 32) * 5) / 9) : Math.round(curr.tempF);
    const diff = currVal - prevVal;
    if (Math.abs(diff) >= 1) {
      parts.push(`${diff > 0 ? "+" : ""}${diff}°${tempUnit}`);
    }
  }

  if (
    typeof prev.ratio === "number" &&
    typeof curr.ratio === "number" &&
    Number.isFinite(prev.ratio) &&
    Number.isFinite(curr.ratio)
  ) {
    const diffRatio = Number((curr.ratio - prev.ratio).toFixed(1));
    if (Math.abs(diffRatio) >= 0.2) {
      parts.push(`${diffRatio > 0 ? "+" : ""}${diffRatio.toFixed(1)} ratio`);
    }
  }

  if (
    typeof prev.ratingStars === "number" &&
    typeof curr.ratingStars === "number" &&
    prev.ratingStars > 0 &&
    curr.ratingStars > 0
  ) {
    const diffStars = Number((curr.ratingStars - prev.ratingStars).toFixed(1));
    if (Math.abs(diffStars) >= 0.25) {
      parts.push(`${diffStars > 0 ? "+" : ""}${diffStars.toFixed(1)}★`);
    }
  }

  if (curr.locked && !prev.locked) {
    parts.push("Gold Locked");
  }

  return parts.length > 0 ? parts.join(" · ") : undefined;
}

function resolveMethodShortName(entry: DialInTrailEntry): string {
  const spec = BREW_METHODS[entry.methodId as BrewMethodId];
  return spec?.shortName ?? entry.methodRaw ?? entry.methodId;
}

/**
 * Pure, deterministic selector building rich `#/shelf` visual coffee bag cards with:
 *  - Dynamic DAK/Onyx `BagFlavorPalette`
 *  - Lossless storage bucket (`active` | `freezer` | `finished`)
 *  - Remaining grams, percentage bar, and estimated cups left
 *  - Roast age & peak freshness coaching badge
 *  - Chronological `Try #1 -> #2 -> #3` dial-in & taste progression diffs
 */
export function buildShelfBagCards(
  params: BuildShelfBagCardsParams,
): readonly ShelfBagCardViewModel[] {
  const { coffees, tastings, activeCoffeeId, tempUnit, overrides = {} } = params;
  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);
  const todayMs = parseIsoDayMs(todayIso) ?? Date.now();

  const tastingById = new Map<string, TastingRecord>();
  for (const t of tastings) {
    tastingById.set(t.id, t);
  }

  return coffees.map((bag) => {
    const override = overrides[bag.coffeeId] ?? overrides[bag.id];
    const storageStatus: ShelfStorageStatus =
      override?.storageStatus ??
      (bag.finished ? "finished" : bag.isFrozen ? "freezer" : "active");

    const trail = buildDialInTrail(tastings, bag, undefined, "chronological");

    const initialWeightG =
      typeof bag.bagWeightG === "number" && Number.isFinite(bag.bagWeightG) && bag.bagWeightG > 0
        ? Math.round(bag.bagWeightG)
        : DEFAULT_BAG_WEIGHT_G;

    let consumedG = 0;
    for (const entry of trail) {
      const dose =
        typeof entry.doseG === "number" && Number.isFinite(entry.doseG) && entry.doseG > 0
          ? entry.doseG
          : TYPICAL_CUP_DOSE_G;
      consumedG += dose;
    }

    let remainingWeightG: number;
    if (
      typeof override?.remainingGramsOverride === "number" &&
      Number.isFinite(override.remainingGramsOverride)
    ) {
      remainingWeightG = Math.max(
        0,
        Math.min(initialWeightG, Math.round(override.remainingGramsOverride)),
      );
    } else if (storageStatus === "finished") {
      remainingWeightG = 0;
    } else if (typeof bag.remainingG === "number" && Number.isFinite(bag.remainingG)) {
      remainingWeightG = Math.max(0, Math.min(initialWeightG, Math.round(bag.remainingG)));
    } else {
      remainingWeightG = Math.max(0, Math.round(initialWeightG - consumedG));
    }

    const remainingPct =
      initialWeightG > 0
        ? Math.max(0, Math.min(100, Math.round((remainingWeightG / initialWeightG) * 100)))
        : 0;
    const estimatedCupsLeft = Math.max(0, Math.floor(remainingWeightG / TYPICAL_CUP_DOSE_G));

    const roastAgeDays = computeRoastAgeDays(bag, todayMs, storageStatus);
    const freshnessBadge = buildFreshnessBadge(roastAgeDays, bag.roastLevel, storageStatus);

    let bestStars: number | null =
      typeof bag.bestRatingStars === "number" && Number.isFinite(bag.bestRatingStars)
        ? bag.bestRatingStars
        : null;
    let hasGoldLock = Boolean(bag.goldLockedTastingId);

    const tryHistory: ShelfBagTryDiffEntry[] = trail.map((entry, idx) => {
      const record = tastingById.get(entry.tastingId);
      const stars =
        typeof entry.ratingStars === "number" && Number.isFinite(entry.ratingStars)
          ? entry.ratingStars
          : 0;
      if (stars > 0 && (bestStars === null || stars > bestStars)) {
        bestStars = stars;
      }
      if (entry.locked) {
        hasGoldLock = true;
      }

      const likedNotes = record?.quick.flavorsLiked.slice(0, 3).join(", ") ?? "";
      const summaryNotes =
        record?.generalNotes?.trim() ||
        entry.changeNote?.trim() ||
        likedNotes ||
        "";

      const deltaFromPrevLabel =
        idx > 0 ? formatDeltaFromPrev(trail[idx - 1]!, entry, tempUnit) : undefined;

      return {
        tryNumber: idx + 1,
        tastingId: entry.tastingId,
        dateLabel: formatShortDateLabel(entry.date),
        methodName: resolveMethodShortName(entry),
        grindLabel:
          entry.grindSetting?.trim() ||
          (typeof entry.grindUm === "number" && Number.isFinite(entry.grindUm)
            ? `${Math.round(entry.grindUm)} µm`
            : "Default"),
        tempLabel: formatTempLabel(entry.tempF, tempUnit),
        ratioLabel: formatRatioLabel(entry.ratio),
        ratingStars: stars,
        symptom: entry.symptom || "",
        summaryNotes,
        ...(deltaFromPrevLabel ? { deltaFromPrevLabel } : {}),
      };
    });

    const isActive =
      activeCoffeeId !== null && (bag.id === activeCoffeeId || bag.coffeeId === activeCoffeeId);

    return {
      bag,
      isActive,
      palette: classifyBagFlavorPalette(bag),
      storageStatus,
      initialWeightG,
      remainingWeightG,
      remainingPct,
      estimatedCupsLeft,
      roastAgeDays,
      freshnessBadge,
      brewCount: Math.max(trail.length, bag.brewCount ?? 0),
      bestStars,
      hasGoldLock,
      tryHistory,
    };
  });
}
