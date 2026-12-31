import {
  BREW_METHODS,
  buildDialInTrail,
  classifyBagFlavorPalette,
  isShopHomeRow,
  parseLegacyPhilipsTechniqueDetail,
} from "../core/index.ts";
import type {
  BagFlavorPalette,
  BrewMethodId,
  CoffeeBag,
  DialInSymptomId,
  DialInTrailEntry,
  PriceBagRecord,
  RoastLevel,
  ShopDrinkRecord,
  TastingRecord,
  TempUnit,
} from "../core/index.ts";
import type { CoffeeSpendViewModel } from "../ui/types.ts";

export type ShelfStorageStatus = "active" | "low" | "freezer" | "finished";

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
  readonly cvaScore?: number;
  readonly tdsPct?: number;
  readonly eyPct?: number;
  readonly tdsMeasured?: boolean;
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
  readonly costPerCupLabel?: string;
  readonly tryHistory: readonly ShelfBagTryDiffEntry[];
}

export interface BuildShelfBagCardsParams {
  readonly coffees: readonly CoffeeBag[];
  readonly tastings: readonly TastingRecord[];
  readonly priceBags?: readonly PriceBagRecord[];
  readonly activeCoffeeId: string | null;
  readonly tempUnit: TempUnit;
  readonly overrides?: Readonly<Record<string, ShelfBagMetaOverride>>;
  readonly todayIso?: string;
}

const DEFAULT_BAG_WEIGHT_G = 340;
const TYPICAL_CUP_DOSE_G = 18;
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
    return "All Out";
  }
  if (storageStatus === "low") {
    return roastAgeDays !== null ? `Running Low · Day ${roastAgeDays}` : "Running Low";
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

function normalizeCurrencySymbol(raw?: string): string {
  const clean = (raw ?? "").trim();
  if (!clean) return "$";
  const upper = clean.toUpperCase();
  if (upper === "USD" || upper === "CAD" || upper === "AUD") return "$";
  if (upper === "EUR") return "€";
  if (upper === "GBP") return "£";
  if (upper === "JPY") return "¥";
  return clean;
}

function computeCostPerCupLabel(
  bag: CoffeeBag,
  initialWeightG: number,
  priceBag?: PriceBagRecord,
): string | null {
  const symbol = normalizeCurrencySymbol(bag.currency || priceBag?.currency);
  const doseG =
    typeof priceBag?.doseG === "number" && Number.isFinite(priceBag.doseG) && priceBag.doseG > 0
      ? priceBag.doseG
      : TYPICAL_CUP_DOSE_G;
  const price =
    typeof bag.price === "number" && Number.isFinite(bag.price) && bag.price > 0
      ? bag.price
      : typeof priceBag?.bagPrice === "number" && Number.isFinite(priceBag.bagPrice) && priceBag.bagPrice > 0
        ? priceBag.bagPrice
        : null;
  if (price !== null && initialWeightG > 0) {
    const cups = initialWeightG / doseG;
    if (cups > 0) {
      return `${symbol}${(price / cups).toFixed(2)}/cup`;
    }
  }
  if (
    typeof priceBag?.costPerCup === "number" &&
    Number.isFinite(priceBag.costPerCup) &&
    priceBag.costPerCup > 0
  ) {
    return `${symbol}${priceBag.costPerCup.toFixed(2)}/cup`;
  }
  return null;
}

function resolveMethodShortName(entry: DialInTrailEntry): string {
  const spec = BREW_METHODS[entry.methodId as BrewMethodId];
  return spec?.shortName ?? entry.methodRaw ?? entry.methodId;
}

/**
 * Pure, deterministic selector building rich `#/shelf` visual coffee bag cards with:
 *  - Dynamic DAK/Onyx `BagFlavorPalette`
 *  - Lossless storage bucket (`active` | `freezer` | `finished`)
 *  - Remaining grams, percentage bar, estimated cups left, and `$X.XX/cup` economics
 *  - Roast age & peak freshness coaching badge
 *  - Chronological `Try #1 -> #2 -> #3` dial-in & taste progression diffs (incl. BT-158 Philips 5500!)
 */
export function buildShelfBagCards(
  params: BuildShelfBagCardsParams,
): readonly ShelfBagCardViewModel[] {
  const { coffees, tastings, priceBags = [], activeCoffeeId, tempUnit, overrides = {} } = params;
  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);
  const todayMs = parseIsoDayMs(todayIso) ?? Date.now();

  const tastingById = new Map<string, TastingRecord>();
  const tastingIndexById = new Map<string, number>();
  for (let i = 0; i < tastings.length; i += 1) {
    const t = tastings[i]!;
    tastingById.set(t.id, t);
    tastingIndexById.set(t.id, i);
  }
  const priceBagByKey = new Map<string, PriceBagRecord>();
  for (const pb of priceBags) {
    const key = `${pb.roaster.trim().toLowerCase()}||${pb.coffee.trim().toLowerCase()}`;
    if (!priceBagByKey.has(key)) {
      priceBagByKey.set(key, pb);
    }
  }

  return coffees.map((bag) => {
    const override = overrides[bag.coffeeId] ?? overrides[bag.id];
    const storageStatus: ShelfStorageStatus =
      override?.storageStatus ??
      (bag.finished ? "finished" : bag.isFrozen ? "freezer" : "active");

    const rawTrail = buildDialInTrail(tastings, bag, undefined, "chronological");
    // BT-204: Strictly sort per-bag history chronologically ascending (oldest = Try #1, latest = Try #N)
    const trail = [...rawTrail].sort((a, b) => {
      const recA = tastingById.get(a.tastingId);
      const recB = tastingById.get(b.tastingId);
      const dateA = recA?.cuppingDate || a.date || recA?.savedAt?.slice(0, 10) || "";
      const dateB = recB?.cuppingDate || b.date || recB?.savedAt?.slice(0, 10) || "";
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      const savedA = recA?.savedAt || "";
      const savedB = recB?.savedAt || "";
      if (savedA !== savedB) return savedA.localeCompare(savedB);
      const attA = recA?.brew.attempt ?? a.rawAttempt ?? a.attempt ?? 0;
      const attB = recB?.brew.attempt ?? b.rawAttempt ?? b.attempt ?? 0;
      if (attA !== attB) return attA - attB;
      // workspace.tastings is newest-first -> higher source index is older
      return (tastingIndexById.get(b.tastingId) ?? 0) - (tastingIndexById.get(a.tastingId) ?? 0);
    });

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
        Math.min(initialWeightG, Number(override.remainingGramsOverride.toFixed(1))),
      );
    } else if (storageStatus === "finished") {
      remainingWeightG = 0;
    } else if (typeof bag.remainingG === "number" && Number.isFinite(bag.remainingG)) {
      remainingWeightG = Math.max(0, Math.min(initialWeightG, Number(bag.remainingG.toFixed(1))));
    } else if (storageStatus === "low") {
      remainingWeightG = Math.max(16, Math.round(initialWeightG * 0.2));
    } else {
      // BT-187: Spouse-proof inventory — NEVER auto-subtract logged brews from purchased bag weight
      // (a partner brewing without logging makes fake "262g left" telemetry a lie!).
      remainingWeightG = initialWeightG;
    }
    void consumedG;

    const matchingPriceBag = priceBagByKey.get(
      `${bag.roaster.trim().toLowerCase()}||${bag.name.trim().toLowerCase()}`,
    );
    const costPerCupLabel = computeCostPerCupLabel(bag, initialWeightG, matchingPriceBag);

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
      const isPhilips =
        entry.methodId === "philips5500" || record?.brew.methodId === "philips5500";
      const parsedPhilips = isPhilips
        ? parseLegacyPhilipsTechniqueDetail(
            record?.brew.techniqueDetail,
            record?.brew.outG,
            record?.brew.tdsPct,
            entry.grindSetting,
          )
        : null;

      let grindLabel =
        entry.grindSetting?.trim() ||
        (typeof entry.grindUm === "number" && Number.isFinite(entry.grindUm)
          ? `${Math.round(entry.grindUm)} µm`
          : "Default");
      let tempLabel = formatTempLabel(entry.tempF, tempUnit);
      let ratioLabel = formatRatioLabel(entry.ratio);
      let summaryNotes =
        record?.generalNotes?.trim() ||
        entry.changeNote?.trim() ||
        likedNotes ||
        "";

      if (parsedPhilips) {
        // BT-158: Hydrate legacy Philips 5500 rows (e.g. Tony's Coffee - Morning Tide) cleanly with zero "-- · --"
        if (!entry.grindSetting?.trim() || /^\d{1,2}$/.test(entry.grindSetting.trim())) {
          grindLabel = parsedPhilips.grindLabel;
        }
        const tempTier =
          parsedPhilips.tempLevel === "high"
            ? "High"
            : parsedPhilips.tempLevel === "low"
              ? "Low"
              : "Medium";
        if (tempLabel === "--" || !tempLabel.includes("(")) {
          tempLabel =
            tempUnit === "C"
              ? `${Math.round(parsedPhilips.tempC)}°C (${tempTier})`
              : parsedPhilips.tempLabel;
        }
        if (parsedPhilips.doseG > 0 && parsedPhilips.effectiveBeverageOutG > 0) {
          ratioLabel = `~${parsedPhilips.doseG}g → ${Math.round(parsedPhilips.effectiveBeverageOutG)}g`;
        }
        const philipsLine = parsedPhilips.compactTrySummary;
        summaryNotes = summaryNotes
          ? `${philipsLine} · ${summaryNotes}`
          : philipsLine;
      }

      const deltaFromPrevLabel =
        idx > 0 ? formatDeltaFromPrev(trail[idx - 1]!, entry, tempUnit) : undefined;

      const cvaScore =
        typeof record?.cva?.totalScore === "number" &&
        Number.isFinite(record.cva.totalScore) &&
        record.cva.totalScore > 0
          ? Number(record.cva.totalScore.toFixed(1))
          : undefined;
      const rawTdsFlag = record?.rawExtra?.["__bt_tds_measured"];
      const brewTdsMeasuredFlag = (
        record?.brew as { tdsMeasured?: boolean } | undefined
      )?.tdsMeasured;
      const rawTdsVal =
        typeof record?.brew?.tdsPct === "number" &&
        Number.isFinite(record.brew.tdsPct) &&
        record.brew.tdsPct > 0
          ? Number(record.brew.tdsPct.toFixed(2))
          : undefined;
      const tdsMeasured =
        rawTdsFlag === "0"
          ? false
          : rawTdsFlag === "1"
            ? true
            : brewTdsMeasuredFlag !== undefined
              ? Boolean(brewTdsMeasuredFlag)
              : rawTdsVal !== undefined;
      const tdsPct = tdsMeasured ? rawTdsVal : undefined;
      const eyPct =
        tdsMeasured &&
        typeof record?.brew?.eyPct === "number" &&
        Number.isFinite(record.brew.eyPct) &&
        record.brew.eyPct > 0
          ? Number(record.brew.eyPct.toFixed(2))
          : undefined;

      return {
        tryNumber: idx + 1,
        tastingId: entry.tastingId,
        dateLabel: formatShortDateLabel(entry.date),
        methodName: resolveMethodShortName(entry),
        grindLabel,
        tempLabel,
        ratioLabel,
        ratingStars: stars,
        ...(cvaScore !== undefined ? { cvaScore } : {}),
        ...(tdsPct !== undefined ? { tdsPct } : {}),
        ...(eyPct !== undefined ? { eyPct } : {}),
        tdsMeasured,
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
      ...(costPerCupLabel ? { costPerCupLabel } : {}),
      tryHistory,
    };
  });
}

function roundMoney(v: number): number {
  return Math.round((Number.isFinite(v) ? v : 0) * 100) / 100;
}

/**
 * Computes the Coffee Spend Ledger (`BT-187`) across purchased coffee bags (`coffees` +
 * deduplicated `priceBags`) and café drinks (`shopDrinks`, excluding home metadata rows).
 * Home $/cup is strictly `price * (doseG / purchasedBagWeightG)` — NEVER `price / brewCount`!
 */
export function computeCoffeeSpendViewModel(params: {
  readonly coffees: readonly CoffeeBag[];
  readonly priceBags: readonly PriceBagRecord[];
  readonly shopDrinks: readonly ShopDrinkRecord[];
  readonly todayIso?: string;
}): CoffeeSpendViewModel {
  const { coffees, priceBags, shopDrinks } = params;
  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);
  const currentMonthPrefix = todayIso.slice(0, 7);

  const priceBagByKey = new Map<string, PriceBagRecord>();
  for (const pb of priceBags) {
    const key = `${pb.roaster.trim().toLowerCase()}||${pb.coffee.trim().toLowerCase()}`;
    if (!priceBagByKey.has(key)) {
      priceBagByKey.set(key, pb);
    }
  }

  let currencySymbol = "$";
  let thisMonthBeansSpend = 0;
  let allTimeBeansSpend = 0;
  let pricedBagCount = 0;
  const cupCosts: number[] = [];
  const seenBagKeys = new Set<string>();

  const recordBagSpend = (
    price: number | undefined,
    weightG: number | undefined,
    doseG: number | undefined,
    dateRaw: string | undefined,
    currencyRaw: string | undefined,
  ): void => {
    if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) return;
    if (currencyRaw && currencySymbol === "$") {
      currencySymbol = normalizeCurrencySymbol(currencyRaw);
    }
    pricedBagCount += 1;
    allTimeBeansSpend += price;
    const iso = (dateRaw ?? "").trim().slice(0, 7);
    if (iso === currentMonthPrefix) {
      thisMonthBeansSpend += price;
    }
    const bagWt =
      typeof weightG === "number" && Number.isFinite(weightG) && weightG > 0
        ? weightG
        : DEFAULT_BAG_WEIGHT_G;
    const dose =
      typeof doseG === "number" && Number.isFinite(doseG) && doseG > 0
        ? doseG
        : TYPICAL_CUP_DOSE_G;
    cupCosts.push(price * (dose / bagWt));
  };

  for (const bag of coffees) {
    const key = `${bag.roaster.trim().toLowerCase()}||${bag.name.trim().toLowerCase()}`;
    seenBagKeys.add(key);
    const pb = priceBagByKey.get(key);
    const resolvedPrice =
      typeof bag.price === "number" && Number.isFinite(bag.price) && bag.price > 0
        ? bag.price
        : pb?.bagPrice;
    const resolvedWeight =
      typeof bag.bagWeightG === "number" && Number.isFinite(bag.bagWeightG) && bag.bagWeightG > 0
        ? bag.bagWeightG
        : pb?.bagWeightG;
    recordBagSpend(
      resolvedPrice,
      resolvedWeight,
      pb?.doseG,
      bag.purchaseDate ?? pb?.date ?? bag.roastDate ?? bag.createdAt,
      bag.currency ?? pb?.currency,
    );
  }

  for (const pb of priceBags) {
    const key = `${pb.roaster.trim().toLowerCase()}||${pb.coffee.trim().toLowerCase()}`;
    if (seenBagKeys.has(key)) continue;
    seenBagKeys.add(key);
    recordBagSpend(pb.bagPrice, pb.bagWeightG, pb.doseG, pb.date, pb.currency);
  }

  let thisMonthCafeSpend = 0;
  let allTimeCafeSpend = 0;
  let cafeVisitCount = 0;
  let pricedCafeCount = 0;

  for (const drink of shopDrinks) {
    if (isShopHomeRow(drink)) continue;
    cafeVisitCount += 1;
    if (typeof drink.price === "number" && Number.isFinite(drink.price) && drink.price > 0) {
      if (drink.currency && currencySymbol === "$") {
        currencySymbol = normalizeCurrencySymbol(drink.currency);
      }
      pricedCafeCount += 1;
      allTimeCafeSpend += drink.price;
      if ((drink.date ?? "").trim().slice(0, 7) === currentMonthPrefix) {
        thisMonthCafeSpend += drink.price;
      }
    }
  }

  const avgHomeCostPerCup =
    cupCosts.length > 0
      ? roundMoney(cupCosts.reduce((s, c) => s + c, 0) / cupCosts.length)
      : null;
  const avgCafeDrinkCost =
    pricedCafeCount > 0 ? roundMoney(allTimeCafeSpend / pricedCafeCount) : null;

  return {
    currencySymbol,
    thisMonthBeansSpend: roundMoney(thisMonthBeansSpend),
    thisMonthCafeSpend: roundMoney(thisMonthCafeSpend),
    thisMonthTotalSpend: roundMoney(thisMonthBeansSpend + thisMonthCafeSpend),
    allTimeBeansSpend: roundMoney(allTimeBeansSpend),
    allTimeCafeSpend: roundMoney(allTimeCafeSpend),
    allTimeTotalSpend: roundMoney(allTimeBeansSpend + allTimeCafeSpend),
    pricedBagCount,
    cafeVisitCount,
    avgHomeCostPerCup,
    avgCafeDrinkCost,
  };
}
