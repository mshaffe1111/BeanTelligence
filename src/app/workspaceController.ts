import {
  ALL_BREW_TECHNIQUE_IDS,
  BREW_METHODS,
  buildCoffeeShelf,
  computeWorkspaceCounts,
  createDefaultPreferences,
  createShopDrinkRecord,
  deleteShopDrink as deleteShopDrinkRecord,
  exportHistoryCsv,
  exportMultiPartBackup,
  exportNb1BackupCode,
  exportSaveV6Json,
  extractHomePlace,
  findGrinderByNameOrId,
  generateUniversalCoffeePrompt,
  getShopDrinkId,
  HISTORY_CANONICAL_COLUMNS,
  importSaveData,
  isShopHomeRow,
  KALITA_VARIANTS,
  lookupXBloomCardByUidOrXid,
  normalizePhilips5500MachineState,
  parseCoffeeAiResponse,
  parseXBloomCardVaultJson,
  PHILIPS_5500_STORAGE_KEY,
  PRICES_CANONICAL_COLUMNS,
  removeXBloomBoundCard as removeXBloomBoundCardFromVault,
  serializeXBloomCardVaultJson,
  SHOPS_CANONICAL_COLUMNS,
  toggleShopDrinkFavorite as toggleShopDrinkFavoriteRecord,
  updateShopDrinkModifiers,
  upsertXBloomBoundCard,
  validateCoffeeBag,
  XBLOOM_CARD_VAULT_STORAGE_KEY,
} from "../core/index.ts";
import { buildWorkspaceTasteAnalytics } from "../core/analytics/index.ts";
import type {
  AiCoffeeParseResult,
  AiPromptOptions,
  BrewMethodId,
  BrewTechniqueId,
  CoffeeBag,
  DialInSymptomId,
  FilterMedium,
  OmniParticleCalibration,
  Philips5500MachineState,
  SavedWorkspaceSnapshot,
  ShopDrinkModifierFields,
  TasteAnalyticsFilter,
  TastingRecord,
  UpsertXBloomBoundCardInput,
  UserPreferences,
  WorkspaceTasteAnalytics,
  XBloomBoundCardEntry,
} from "../core/index.ts";
import type {
  KalitaVariantId,
  ShopDrinkInput as UiShopDrinkInput,
  ShopHomePlace,
} from "../ui/types.ts";
import type { PersistenceAdapter } from "./persistence.ts";
import type { ShelfBagMetaOverride, ShelfStorageStatus } from "./shelfSelectors.ts";

export type { ShopHomePlace };

type BagOverrideEntry = Partial<CoffeeBag> & ShelfBagMetaOverride;

/** Supported filter paper / mesh media including fast-flow cone papers (`paper_fast`). */
export type ActiveFilterMedium = FilterMedium | "paper_fast";

export type KettleHeatingMode = "pid" | "stovetop";

function normalizeKettleHeatingMode(raw: unknown): KettleHeatingMode {
  return raw === "stovetop" ? "stovetop" : "pid";
}

const VALID_KALITA_VARIANTS: ReadonlySet<KalitaVariantId> = new Set(
  KALITA_VARIANTS.map((spec) => spec.id),
);

export function normalizeKalitaVariant(raw: unknown): KalitaVariantId {
  if (typeof raw === "string" && VALID_KALITA_VARIANTS.has(raw as KalitaVariantId)) {
    return raw as KalitaVariantId;
  }
  return "wave_185_steel";
}

export interface PersistedDialInOverride {
  readonly symptom: DialInSymptomId;
  readonly grindDeltaUm: number;
  readonly tempDeltaF: number;
  readonly ratioDelta: number;
  readonly timeDeltaS: number;
  readonly appliedAt: string;
}

export interface PersistedSessionMeta {
  readonly activeCoffeeId?: string | null;
  readonly activeMethodId?: BrewMethodId;
  readonly activeTechniqueId?: BrewTechniqueId;
  readonly activeGrinderId?: string;
  readonly lastStandaloneGrinderId?: string;
  readonly activeFilterMedium?: ActiveFilterMedium | null;
  readonly targetWaterG?: number;
  readonly manualRatio?: number | null;
  readonly manualDoseG?: number | null;
  readonly ratioLocked?: boolean;
  readonly kettleHeatingMode?: KettleHeatingMode;
  readonly kalitaVariant?: KalitaVariantId;
  readonly dialInOverrides?: Record<string, PersistedDialInOverride>;
}

export interface SyncExportResult {
  readonly ok: boolean;
  readonly filename: string;
}

export type ShopDrinkInput = Omit<
  Partial<UiShopDrinkInput>,
  | "shop"
  | "drink"
  | "amount"
  | "beans"
  | "extraShots"
  | "caffeine"
  | "iceLevel"
  | "serveTemp"
  | "foam"
  | "sugarFree"
  | "sweetnessLevel"
  | "sweetener"
  | "rating"
> & {
  readonly shop: string;
  readonly drink: string;
  readonly amount?: string | number;
  readonly unit?: string;
  readonly beans?: string | number;
  readonly extraShots?: string | number;
  readonly customFlavor?: string;
  readonly howOrdered?: string;
  readonly strength?: string;
  readonly sweetness?: string;
  readonly caffeine?: string;
  readonly iceLevel?: string;
  readonly serveTemp?: string;
  readonly foam?: string;
  readonly sugarFree?: boolean | string;
  readonly sweetnessLevel?: string;
  readonly sweetener?: string;
  readonly rating?: number | string | null;
  readonly rawExtra?: Record<string, string>;
};

export interface WorkspaceController {
  hydrateFromLocalStorage(): SavedWorkspaceSnapshot | null;
  getWorkspace(): SavedWorkspaceSnapshot;
  getShopHomePlace(): ShopHomePlace;
  getSessionMeta(): PersistedSessionMeta;
  updateSessionMeta(partial: Partial<PersistedSessionMeta>): PersistedSessionMeta;
  getDialInOverride(coffeeId: string | null): PersistedDialInOverride | null;
  setDialInOverride(coffeeId: string, override: PersistedDialInOverride | null): PersistedSessionMeta;
  importRawSaveText(rawText: string, sourceLabel?: string): Promise<SavedWorkspaceSnapshot>;
  importSaveFileViaPicker(): Promise<{ imported: boolean; snapshot: SavedWorkspaceSnapshot; fileName?: string }>;
  downloadV6JsonFile(pretty?: boolean): SyncExportResult;
  downloadHistoryCsvFile(): SyncExportResult;
  exportV6JsonFile(pretty?: boolean): Promise<"fs-access" | "download-fallback" | "cancelled">;
  exportHistoryCsvFile(): Promise<"fs-access" | "download-fallback" | "cancelled">;
  exportMultiPartBackupFile(): Promise<"fs-access" | "download-fallback" | "cancelled">;
  getNb1BackupCode(): string;
  addCoffeeBag(input: Omit<CoffeeBag, "id" | "coffeeId"> & { id?: string; coffeeId?: string }): SavedWorkspaceSnapshot;
  updateCoffeeBag(bag: CoffeeBag): SavedWorkspaceSnapshot;
  toggleBagFinished(coffeeId: string): SavedWorkspaceSnapshot;
  setBagStorageStatus(coffeeId: string, status: ShelfStorageStatus): SavedWorkspaceSnapshot;
  setBagRemainingGrams(coffeeId: string, remainingG: number | null): SavedWorkspaceSnapshot;
  getBagShelfOverrides(): Readonly<Record<string, ShelfBagMetaOverride>>;
  getPersistedPhilips5500State(): Philips5500MachineState;
  setPersistedPhilips5500State(state: Philips5500MachineState | null): SavedWorkspaceSnapshot;
  deleteCoffeeBag(coffeeId: string): SavedWorkspaceSnapshot;
  addTastingRecord(record: TastingRecord): SavedWorkspaceSnapshot;
  updateTastingRecord(
    tastingId: string,
    updater: (existing: TastingRecord) => TastingRecord,
  ): SavedWorkspaceSnapshot;
  deleteTastingRecord(tastingId: string): SavedWorkspaceSnapshot;
  lockGoldForCoffee(coffeeId: string, fallbackRecord?: TastingRecord): SavedWorkspaceSnapshot;
  addShopDrink(input: ShopDrinkInput): SavedWorkspaceSnapshot;
  updateShopDrink(rowId: string, input: ShopDrinkInput): SavedWorkspaceSnapshot;
  toggleShopDrinkFavorite(rowId: string): SavedWorkspaceSnapshot;
  deleteShopDrink(rowId: string): SavedWorkspaceSnapshot;
  updatePreferences(partial: Partial<UserPreferences>): SavedWorkspaceSnapshot;
  setOmniCalibration(
    calibration: (OmniParticleCalibration & { grinderId?: string }) | null,
    fallbackGrinderId?: string,
  ): SavedWorkspaceSnapshot;
  recordRefractometerReading(input: {
    tdsPct: number;
    tempC: number;
    deviceName?: string;
    dryRun?: boolean;
    measuredAt?: string;
  }): SavedWorkspaceSnapshot;
  getLastRefractometerReading(): {
    tdsPct: number | null;
    tempC: number | null;
    deviceName: string | null;
    dryRun: boolean;
  };
  getXBloomCardVault(): Record<string, XBloomBoundCardEntry>;
  lookupXBloomBoundCard(query: { uid?: string; xid?: string }): XBloomBoundCardEntry | null;
  bindXBloomCardToUid(input: UpsertXBloomBoundCardInput): SavedWorkspaceSnapshot;
  removeXBloomBoundCard(uid: string): SavedWorkspaceSnapshot;
  getTasteAnalytics(filter?: TasteAnalyticsFilter, activeCoffeeId?: string | null): WorkspaceTasteAnalytics;
  buildAiPrompt(options?: AiPromptOptions): string;
  parseAiCoffeePaste(rawText: string): AiCoffeeParseResult;
  persistCurrent(): boolean;
  subscribe(listener: (snapshot: SavedWorkspaceSnapshot) => void): () => void;
  dispose(): void;
}

const WORKSPACE_STORAGE_KEY = "beantelligence:workspace:v6";
const UNBREWED_SHELF_EXTRA_KEY = "beantelligence-unbrewed-shelf-v2";
const BAG_OVERRIDES_EXTRA_KEY = "beantelligence-bag-overrides-v1";
const DELETED_BAGS_EXTRA_KEY = "beantelligence-deleted-bags-v1";
const SESSION_META_EXTRA_KEY = "beantelligence-session-v1";
const PHILIPS_5500_EXTRA_KEY = PHILIPS_5500_STORAGE_KEY;

function createEmptyWorkspace(): SavedWorkspaceSnapshot {
  return {
    schema: "beantelligence-save-v6",
    version: 6,
    exportedAt: new Date().toISOString(),
    sourceFormat: "v6_json",
    coffees: [],
    tastings: [],
    priceBags: [],
    shopDrinks: [],
    prefs: createDefaultPreferences(),
    historyHeaders: [...HISTORY_CANONICAL_COLUMNS],
    pricesHeaders: [...PRICES_CANONICAL_COLUMNS],
    shopsHeaders: [...SHOPS_CANONICAL_COLUMNS],
    preservedKeys: {},
    preservedExtraKeys: {},
    counts: {
      coffeeCount: 0,
      brewCount: 0,
      goldCount: 0,
      cafeCount: 0,
      priceBagCount: 0,
      historyColumnCount: HISTORY_CANONICAL_COLUMNS.length,
      pricesColumnCount: PRICES_CANONICAL_COLUMNS.length,
      shopsColumnCount: SHOPS_CANONICAL_COLUMNS.length,
    },
  };
}

function matchesBagId(bag: CoffeeBag, targetId: string): boolean {
  return (
    bag.id === targetId ||
    bag.coffeeId === targetId ||
    Boolean(bag.legacyCoffeeIds?.includes(targetId))
  );
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `bt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function dateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseUnbrewedBagsFromExtra(extraKeys: Record<string, string | null>): CoffeeBag[] {
  const raw = extraKeys[UNBREWED_SHELF_EXTRA_KEY];
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CoffeeBag =>
        Boolean(item && typeof item === "object" && typeof item.id === "string" && typeof item.name === "string"),
    );
  } catch {
    return [];
  }
}

function parseBagOverridesFromExtra(
  extraKeys: Record<string, string | null>,
): Record<string, BagOverrideEntry> {
  const raw = extraKeys[BAG_OVERRIDES_EXTRA_KEY];
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, BagOverrideEntry>;
  } catch {
    return {};
  }
}

function stripShelfMetaFromOverride(override: BagOverrideEntry): Partial<CoffeeBag> {
  const {
    storageStatus: _storageStatus,
    remainingGramsOverride: _remainingGramsOverride,
    ...bagFields
  } = override;
  return bagFields;
}

function parseDeletedBagIdsFromExtra(extraKeys: Record<string, string | null>): Set<string> {
  const raw = extraKeys[DELETED_BAGS_EXTRA_KEY];
  if (!raw) return new Set();
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === "string" && item.length > 0));
  } catch {
    return new Set();
  }
}

function parseSessionMetaFromExtra(extraKeys: Record<string, string | null>): PersistedSessionMeta {
  const raw = extraKeys[SESSION_META_EXTRA_KEY];
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const rec = parsed as Record<string, unknown>;
    const validTechniques = new Set<string>(ALL_BREW_TECHNIQUE_IDS);
    const out: {
      activeCoffeeId?: string | null;
      activeMethodId?: BrewMethodId;
      activeTechniqueId?: BrewTechniqueId;
      activeGrinderId?: string;
      lastStandaloneGrinderId?: string;
      activeFilterMedium?: ActiveFilterMedium | null;
      targetWaterG?: number;
      manualRatio?: number | null;
      manualDoseG?: number | null;
      ratioLocked?: boolean;
      kettleHeatingMode?: KettleHeatingMode;
      kalitaVariant?: KalitaVariantId;
      dialInOverrides?: Record<string, PersistedDialInOverride>;
    } = {};

    if (typeof rec.activeCoffeeId === "string" || rec.activeCoffeeId === null) {
      out.activeCoffeeId = rec.activeCoffeeId;
    }
    if (typeof rec.activeMethodId === "string" && rec.activeMethodId in BREW_METHODS) {
      out.activeMethodId = rec.activeMethodId as BrewMethodId;
    }
    if (typeof rec.activeTechniqueId === "string" && validTechniques.has(rec.activeTechniqueId)) {
      const candidateTech = rec.activeTechniqueId as BrewTechniqueId;
      const spec = out.activeMethodId ? BREW_METHODS[out.activeMethodId] : undefined;
      out.activeTechniqueId =
        spec && !spec.supportsTechniques.includes(candidateTech) ? "standard" : candidateTech;
    }
    if (typeof rec.activeGrinderId === "string" && rec.activeGrinderId.trim()) {
      out.activeGrinderId = rec.activeGrinderId;
    }
    if (typeof rec.lastStandaloneGrinderId === "string" && rec.lastStandaloneGrinderId.trim()) {
      out.lastStandaloneGrinderId = rec.lastStandaloneGrinderId;
    }
    if (typeof rec.activeFilterMedium === "string" || rec.activeFilterMedium === null) {
      out.activeFilterMedium = rec.activeFilterMedium as ActiveFilterMedium | null;
    }
    if (typeof rec.targetWaterG === "number" && Number.isFinite(rec.targetWaterG) && rec.targetWaterG > 0) {
      out.targetWaterG = rec.targetWaterG;
    }
    if (rec.manualRatio === null || (typeof rec.manualRatio === "number" && Number.isFinite(rec.manualRatio))) {
      out.manualRatio = rec.manualRatio;
    }
    if (rec.manualDoseG === null || (typeof rec.manualDoseG === "number" && Number.isFinite(rec.manualDoseG))) {
      out.manualDoseG = rec.manualDoseG;
    }
    if (typeof rec.ratioLocked === "boolean") {
      out.ratioLocked = rec.ratioLocked;
    }
    if (rec.kettleHeatingMode === "pid" || rec.kettleHeatingMode === "electric_pid" || rec.kettleHeatingMode === "stovetop") {
      out.kettleHeatingMode = normalizeKettleHeatingMode(rec.kettleHeatingMode);
    }
    if (typeof rec.kalitaVariant === "string" && VALID_KALITA_VARIANTS.has(rec.kalitaVariant as KalitaVariantId)) {
      out.kalitaVariant = normalizeKalitaVariant(rec.kalitaVariant);
    }
    if (rec.dialInOverrides && typeof rec.dialInOverrides === "object" && !Array.isArray(rec.dialInOverrides)) {
      out.dialInOverrides = rec.dialInOverrides as Record<string, PersistedDialInOverride>;
    }
    return out;
  } catch {
    return {};
  }
}

function syncJsonExtraKey(
  extraKeys: Record<string, string | null>,
  key: string,
  value: unknown,
  isEmpty: boolean,
): Record<string, string | null> {
  const next = { ...extraKeys };
  if (isEmpty) {
    delete next[key];
  } else {
    next[key] = JSON.stringify(value);
  }
  return next;
}

function applyBagOverridesAndDeletes(
  bags: readonly CoffeeBag[],
  overrides: Record<string, BagOverrideEntry>,
  deletedIds: ReadonlySet<string>,
): CoffeeBag[] {
  const result: CoffeeBag[] = [];
  for (const bag of bags) {
    const allIds = [bag.id, bag.coffeeId, ...(bag.legacyCoffeeIds ?? [])];
    if (allIds.some((id) => deletedIds.has(id))) {
      continue;
    }
    const override = overrides[bag.coffeeId] ?? overrides[bag.id];
    result.push(
      override
        ? { ...bag, ...stripShelfMetaFromOverride(override), id: bag.id, coffeeId: bag.coffeeId }
        : bag,
    );
  }
  return result;
}

function mergeShelfWithUnbrewed(
  candidateUnbrewed: readonly CoffeeBag[],
  tastings: readonly TastingRecord[],
  priceBags: SavedWorkspaceSnapshot["priceBags"],
  overrides: Record<string, BagOverrideEntry> = {},
  deletedIds: ReadonlySet<string> = new Set(),
): { coffees: CoffeeBag[]; unbrewed: CoffeeBag[] } {
  // BT-187: Exclude ephemeral Quick Brew (No Bag / 1-Cup Single Dose) tastings from
  // synthesizing a phantom shelf bag while keeping them losslessly in tasting history!
  const shelfTastings = tastings.filter((t) => t.coffeeId !== "__quick_brew__");
  const rebuiltRaw = applyBagOverridesAndDeletes(
    buildCoffeeShelf(shelfTastings, [...priceBags]),
    overrides,
    deletedIds,
  );
  const unbrewedCreatedAtById = new Map<string, string>();
  const unbrewedRegionById = new Map<string, string>();
  for (const cand of candidateUnbrewed) {
    if (cand.createdAt) {
      unbrewedCreatedAtById.set(cand.id, cand.createdAt);
      unbrewedCreatedAtById.set(cand.coffeeId, cand.createdAt);
    }
    if (cand.region) {
      unbrewedRegionById.set(cand.id, cand.region);
      unbrewedRegionById.set(cand.coffeeId, cand.region);
    }
  }
  const rebuilt = rebuiltRaw.map((bag) => {
    const inheritedCreatedAt =
      bag.createdAt ??
      unbrewedCreatedAtById.get(bag.id) ??
      unbrewedCreatedAtById.get(bag.coffeeId) ??
      (bag.legacyCoffeeIds ?? []).map((id) => unbrewedCreatedAtById.get(id)).find(Boolean);
    const inheritedRegion =
      bag.region ??
      unbrewedRegionById.get(bag.id) ??
      unbrewedRegionById.get(bag.coffeeId) ??
      (bag.legacyCoffeeIds ?? []).map((id) => unbrewedRegionById.get(id)).find(Boolean);
    if (inheritedCreatedAt === bag.createdAt && inheritedRegion === bag.region) {
      return bag;
    }
    return {
      ...bag,
      ...(inheritedCreatedAt ? { createdAt: inheritedCreatedAt } : {}),
      ...(inheritedRegion ? { region: inheritedRegion } : {}),
    };
  });
  const rebuiltIds = new Set<string>();
  for (const bag of rebuilt) {
    rebuiltIds.add(bag.id);
    rebuiltIds.add(bag.coffeeId);
    for (const legacyId of bag.legacyCoffeeIds ?? []) {
      rebuiltIds.add(legacyId);
    }
  }
  const seenUnbrewed = new Set<string>();
  const unbrewed: CoffeeBag[] = [];
  for (const bag of candidateUnbrewed) {
    if (deletedIds.has(bag.id) || deletedIds.has(bag.coffeeId)) continue;
    if (rebuiltIds.has(bag.id) || rebuiltIds.has(bag.coffeeId)) continue;
    if (seenUnbrewed.has(bag.id) || seenUnbrewed.has(bag.coffeeId)) continue;
    seenUnbrewed.add(bag.id);
    seenUnbrewed.add(bag.coffeeId);
    const override = overrides[bag.coffeeId] ?? overrides[bag.id];
    unbrewed.push(
      override
        ? { ...bag, ...stripShelfMetaFromOverride(override), id: bag.id, coffeeId: bag.coffeeId }
        : bag,
    );
  }
  return { coffees: [...unbrewed, ...rebuilt], unbrewed };
}

function syncUnbrewedExtraKey(
  extraKeys: Record<string, string | null>,
  unbrewed: readonly CoffeeBag[],
): Record<string, string | null> {
  return syncJsonExtraKey(extraKeys, UNBREWED_SHELF_EXTRA_KEY, unbrewed, unbrewed.length === 0);
}

function scopeLegacyOmniCalibration(imported: SavedWorkspaceSnapshot): SavedWorkspaceSnapshot {
  const gear = imported.prefs.gear;
  const rawCal = gear.omniCalibration as (OmniParticleCalibration & { grinderId?: string }) | undefined;
  if (!rawCal) return imported;
  const bleKeyRaw =
    typeof gear.ble?.["omniGrinderKey"] === "string" && gear.ble["omniGrinderKey"].trim()
      ? gear.ble["omniGrinderKey"].trim()
      : undefined;
  const existingScope =
    (typeof rawCal.grinderId === "string" && rawCal.grinderId.trim() ? rawCal.grinderId.trim() : undefined) ??
    bleKeyRaw;
  const legacyOwner =
    existingScope ??
    findGrinderByNameOrId(gear.grinderKey || gear.grinderName || "")?.id ??
    (gear.grinderKey?.trim() || undefined);
  if (!legacyOwner || rawCal.grinderId === legacyOwner) {
    return imported;
  }
  const scopedCal: OmniParticleCalibration & { grinderId?: string } = {
    ...rawCal,
    grinderId: legacyOwner,
  };
  return {
    ...imported,
    prefs: {
      ...imported.prefs,
      gear: {
        ...gear,
        omniCalibration: scopedCal,
      },
    },
  };
}

function hydrateImportedSnapshot(rawImported: SavedWorkspaceSnapshot): SavedWorkspaceSnapshot {
  const imported = scopeLegacyOmniCalibration(rawImported);
  const savedUnbrewed = parseUnbrewedBagsFromExtra(imported.preservedExtraKeys);
  const overrides = parseBagOverridesFromExtra(imported.preservedExtraKeys);
  const deletedIds = parseDeletedBagIdsFromExtra(imported.preservedExtraKeys);
  if (savedUnbrewed.length === 0 && Object.keys(overrides).length === 0 && deletedIds.size === 0) {
    return imported;
  }
  const { coffees, unbrewed } = mergeShelfWithUnbrewed(
    savedUnbrewed,
    imported.tastings,
    imported.priceBags,
    overrides,
    deletedIds,
  );
  return {
    ...imported,
    coffees,
    preservedExtraKeys: syncUnbrewedExtraKey(imported.preservedExtraKeys, unbrewed),
    counts: computeWorkspaceCounts({
      coffeesCount: coffees.length,
      tastings: imported.tastings,
      priceBags: imported.priceBags,
      shopDrinks: imported.shopDrinks,
      historyHeaders: imported.historyHeaders,
      pricesHeaders: imported.pricesHeaders,
      shopsHeaders: imported.shopsHeaders,
    }),
  };
}

export function createWorkspaceController(persistence: PersistenceAdapter): WorkspaceController {
  let workspace: SavedWorkspaceSnapshot = createEmptyWorkspace();
  const listeners = new Set<(snapshot: SavedWorkspaceSnapshot) => void>();
  let analyticsCache: {
    coffees: SavedWorkspaceSnapshot["coffees"];
    tastings: SavedWorkspaceSnapshot["tastings"];
    shopDrinks: SavedWorkspaceSnapshot["shopDrinks"];
    filterKey: string;
    activeCoffeeId: string | null;
    result: WorkspaceTasteAnalytics;
  } | null = null;

  const emit = (): void => {
    for (const listener of listeners) {
      listener(workspace);
    }
  };

  const persistCurrent = (): boolean => {
    try {
      const serialized = exportSaveV6Json(workspace, { pretty: false });
      return persistence.saveRawState(serialized, WORKSPACE_STORAGE_KEY);
    } catch {
      return false;
    }
  };

  const hydrateFromLocalStorage = (): SavedWorkspaceSnapshot | null => {
    const raw = persistence.loadRawState(WORKSPACE_STORAGE_KEY);
    if (!raw) return null;
    try {
      workspace = hydrateImportedSnapshot(importSaveData(raw));
      emit();
      return workspace;
    } catch {
      return null;
    }
  };

  const importRawSaveText = async (
    rawText: string,
    sourceLabel = "manual-import",
  ): Promise<SavedWorkspaceSnapshot> => {
    if (workspace.coffees.length > 0 || workspace.tastings.length > 0) {
      const backupPayload = exportSaveV6Json(workspace, { pretty: false });
      await persistence.writeSafetySnapshot(`pre-import:${sourceLabel}`, backupPayload);
    }

    const imported = hydrateImportedSnapshot(importSaveData(rawText));
    workspace = imported;
    persistCurrent();
    await persistence.writeSafetySnapshot(`imported:${sourceLabel}`, exportSaveV6Json(imported, { pretty: false }));
    emit();
    return workspace;
  };

  return {
    hydrateFromLocalStorage,
    getWorkspace(): SavedWorkspaceSnapshot {
      return workspace;
    },
    getShopHomePlace(): ShopHomePlace {
      const place = extractHomePlace(workspace.shopDrinks);
      return {
        city: place.city,
        region: place.region,
        country: place.country,
      };
    },
    getSessionMeta(): PersistedSessionMeta {
      return parseSessionMetaFromExtra(workspace.preservedExtraKeys);
    },
    updateSessionMeta(partial: Partial<PersistedSessionMeta>): PersistedSessionMeta {
      const prev = parseSessionMetaFromExtra(workspace.preservedExtraKeys);
      const next: PersistedSessionMeta = {
        ...prev,
        ...partial,
        dialInOverrides: partial.dialInOverrides ?? prev.dialInOverrides,
      };
      const isEmpty =
        !next.activeCoffeeId &&
        !next.activeMethodId &&
        !next.activeTechniqueId &&
        !next.activeGrinderId &&
        next.activeFilterMedium == null &&
        next.targetWaterG === undefined &&
        next.manualRatio == null &&
        next.manualDoseG == null &&
        !next.kettleHeatingMode &&
        (!next.dialInOverrides || Object.keys(next.dialInOverrides).length === 0);
      workspace = {
        ...workspace,
        preservedExtraKeys: syncJsonExtraKey(
          workspace.preservedExtraKeys,
          SESSION_META_EXTRA_KEY,
          next,
          isEmpty,
        ),
      };
      persistCurrent();
      return next;
    },
    getDialInOverride(coffeeId: string | null): PersistedDialInOverride | null {
      if (!coffeeId) return null;
      const meta = parseSessionMetaFromExtra(workspace.preservedExtraKeys);
      const overrides = meta.dialInOverrides;
      if (!overrides) return null;
      if (overrides[coffeeId]) return overrides[coffeeId]!;
      const bag = workspace.coffees.find((c) => matchesBagId(c, coffeeId));
      if (bag) {
        return overrides[bag.coffeeId] ?? overrides[bag.id] ?? null;
      }
      return null;
    },
    setDialInOverride(
      coffeeId: string,
      override: PersistedDialInOverride | null,
    ): PersistedSessionMeta {
      const prev = parseSessionMetaFromExtra(workspace.preservedExtraKeys);
      const nextOverrides: Record<string, PersistedDialInOverride> = {
        ...prev.dialInOverrides,
      };
      const bag = workspace.coffees.find((c) => matchesBagId(c, coffeeId));
      const canonicalKey = bag?.coffeeId ?? coffeeId;
      if (override === null) {
        delete nextOverrides[canonicalKey];
        delete nextOverrides[coffeeId];
      } else {
        nextOverrides[canonicalKey] = override;
      }
      const next: PersistedSessionMeta = {
        ...prev,
        activeCoffeeId: bag?.id ?? coffeeId,
        dialInOverrides: Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined,
      };
      workspace = {
        ...workspace,
        preservedExtraKeys: syncJsonExtraKey(
          workspace.preservedExtraKeys,
          SESSION_META_EXTRA_KEY,
          next,
          false,
        ),
      };
      persistCurrent();
      return next;
    },
    importRawSaveText,
    async importSaveFileViaPicker(): Promise<{
      imported: boolean;
      snapshot: SavedWorkspaceSnapshot;
      fileName?: string;
    }> {
      const picked = await persistence.openTextFile([".json", ".csv", ".txt"]);
      if (!picked) {
        return { imported: false, snapshot: workspace };
      }
      const next = await importRawSaveText(picked.content, picked.name);
      return { imported: true, snapshot: next, fileName: picked.name };
    },
    downloadV6JsonFile(pretty = true): SyncExportResult {
      const filename = `BeanTelligence_Save_${dateStamp()}.json`;
      const json = exportSaveV6Json(workspace, { exportedAt: new Date().toISOString(), pretty });
      const ok = persistence.downloadTextFile(filename, json, "application/json;charset=utf-8");
      return { ok, filename };
    },
    downloadHistoryCsvFile(): SyncExportResult {
      const filename = `BeanTelligence_History_${dateStamp()}.csv`;
      const csv = exportHistoryCsv(workspace);
      const ok = persistence.downloadTextFile(filename, csv, "text/csv;charset=utf-8");
      return { ok, filename };
    },
    async exportV6JsonFile(pretty = true): Promise<"fs-access" | "download-fallback" | "cancelled"> {
      const json = exportSaveV6Json(workspace, { exportedAt: new Date().toISOString(), pretty });
      return persistence.saveTextFile(
        `BeanTelligence_Save_${dateStamp()}.json`,
        json,
        "application/json;charset=utf-8",
      );
    },
    async exportHistoryCsvFile(): Promise<"fs-access" | "download-fallback" | "cancelled"> {
      const csv = exportHistoryCsv(workspace);
      return persistence.saveTextFile(
        `BeanTelligence_History_${dateStamp()}.csv`,
        csv,
        "text/csv;charset=utf-8",
      );
    },
    async exportMultiPartBackupFile(): Promise<"fs-access" | "download-fallback" | "cancelled"> {
      const text = exportMultiPartBackup(workspace);
      return persistence.saveTextFile(
        `BeanTelligence_Backup_${dateStamp()}.txt`,
        text,
        "text/plain;charset=utf-8",
      );
    },
    getNb1BackupCode(): string {
      return exportNb1BackupCode(workspace);
    },
    addCoffeeBag(
      input: Omit<CoffeeBag, "id" | "coffeeId"> & { id?: string; coffeeId?: string },
    ): SavedWorkspaceSnapshot {
      // BT-034: Defense-in-depth validation guard — never persist impossible bag values
      const validation = validateCoffeeBag(input);
      if (!validation.valid) {
        throw new Error(validation.issues.map((i) => i.message).join(" "));
      }
      const now = new Date().toISOString();
      const coffeeId = input.coffeeId || makeUuid();
      const inputId = input.id?.trim();
      const legacyIds =
        inputId && inputId !== coffeeId
          ? [...new Set([...(input.legacyCoffeeIds ?? []), inputId])]
          : input.legacyCoffeeIds;
      const bag: CoffeeBag = {
        ...input,
        id: coffeeId,
        coffeeId,
        ...(legacyIds && legacyIds.length > 0 ? { legacyCoffeeIds: legacyIds } : {}),
        createdAt: input.createdAt ?? now,
        updatedAt: now,
      };
      const overrides = parseBagOverridesFromExtra(workspace.preservedExtraKeys);
      const deletedIds = parseDeletedBagIdsFromExtra(workspace.preservedExtraKeys);
      deletedIds.delete(bag.id);
      deletedIds.delete(bag.coffeeId);

      const existingUnbrewed = parseUnbrewedBagsFromExtra(workspace.preservedExtraKeys).filter(
        (c) => c.id !== bag.id && c.coffeeId !== bag.coffeeId,
      );
      const { coffees, unbrewed } = mergeShelfWithUnbrewed(
        [bag, ...existingUnbrewed],
        workspace.tastings,
        workspace.priceBags,
        overrides,
        deletedIds,
      );
      const prevSession = parseSessionMetaFromExtra(workspace.preservedExtraKeys);
      const nextSession: PersistedSessionMeta = {
        ...prevSession,
        activeCoffeeId: bag.id,
      };
      let nextExtra = syncUnbrewedExtraKey(workspace.preservedExtraKeys, unbrewed);
      nextExtra = syncJsonExtraKey(nextExtra, DELETED_BAGS_EXTRA_KEY, [...deletedIds], deletedIds.size === 0);
      nextExtra = syncJsonExtraKey(nextExtra, SESSION_META_EXTRA_KEY, nextSession, false);

      workspace = {
        ...workspace,
        exportedAt: now,
        coffees,
        preservedExtraKeys: nextExtra,
        counts: computeWorkspaceCounts({
          coffeesCount: coffees.length,
          tastings: workspace.tastings,
          priceBags: workspace.priceBags,
          shopDrinks: workspace.shopDrinks,
          historyHeaders: workspace.historyHeaders,
          pricesHeaders: workspace.pricesHeaders,
          shopsHeaders: workspace.shopsHeaders,
        }),
      };
      persistCurrent();
      emit();
      return workspace;
    },
    updateCoffeeBag(updatedBag: CoffeeBag): SavedWorkspaceSnapshot {
      // BT-034: Defense-in-depth validation guard on coffee edits
      const validation = validateCoffeeBag(updatedBag);
      if (!validation.valid) {
        throw new Error(validation.issues.map((i) => i.message).join(" "));
      }
      const now = new Date().toISOString();
      const existing = workspace.coffees.find(
        (c) => matchesBagId(c, updatedBag.id) || matchesBagId(c, updatedBag.coffeeId),
      );
      const canonicalId = existing?.id ?? updatedBag.id;
      const canonicalCoffeeId = existing?.coffeeId ?? updatedBag.coffeeId;
      const canonicalCreatedAt = existing?.createdAt ?? updatedBag.createdAt;
      const mergedBag: CoffeeBag = {
        ...(existing ?? updatedBag),
        ...updatedBag,
        id: canonicalId,
        coffeeId: canonicalCoffeeId,
        ...(canonicalCreatedAt ? { createdAt: canonicalCreatedAt } : {}),
        updatedAt: now,
      };

      const overrides = parseBagOverridesFromExtra(workspace.preservedExtraKeys);
      const prevOverride = overrides[canonicalCoffeeId] ?? overrides[canonicalId];
      const nextStorageStatus: ShelfStorageStatus | undefined =
        mergedBag.finished !== existing?.finished || mergedBag.isFrozen !== existing?.isFrozen
          ? mergedBag.finished
            ? "finished"
            : mergedBag.isFrozen
              ? "freezer"
              : "active"
          : prevOverride?.storageStatus;
      const nextRemainingOverride =
        mergedBag.remainingG !== existing?.remainingG
          ? mergedBag.remainingG ?? null
          : prevOverride?.remainingGramsOverride;

      overrides[canonicalCoffeeId] = {
        roaster: mergedBag.roaster,
        name: mergedBag.name,
        origin: mergedBag.origin,
        region: mergedBag.region,
        varietal: mergedBag.varietal,
        species: mergedBag.species,
        blend: mergedBag.blend,
        roastLevel: mergedBag.roastLevel,
        process: mergedBag.process,
        decaf: mergedBag.decaf,
        decafProcess: mergedBag.decafProcess,
        elevationClass: mergedBag.elevationClass,
        elevationM: mergedBag.elevationM,
        roastDate: mergedBag.roastDate,
        bagNotes: [...mergedBag.bagNotes],
        bagNotesRaw: mergedBag.bagNotesRaw,
        bagWeightG: mergedBag.bagWeightG,
        remainingG: mergedBag.remainingG,
        price: mergedBag.price,
        currency: mergedBag.currency,
        finished: mergedBag.finished,
        isFrozen: mergedBag.isFrozen,
        ...(mergedBag.frozenDate ? { frozenDate: mergedBag.frozenDate } : {}),
        ...(nextStorageStatus ? { storageStatus: nextStorageStatus } : {}),
        ...(nextRemainingOverride !== undefined
          ? { remainingGramsOverride: nextRemainingOverride }
          : {}),
        ...(canonicalCreatedAt ? { createdAt: canonicalCreatedAt } : {}),
        updatedAt: now,
      };

      const deletedIds = parseDeletedBagIdsFromExtra(workspace.preservedExtraKeys);
      const existingUnbrewed = parseUnbrewedBagsFromExtra(workspace.preservedExtraKeys).map((c) =>
        c.id === canonicalId || c.coffeeId === canonicalCoffeeId ? mergedBag : c,
      );
      const priceBags = workspace.priceBags.map((pb) => {
        if (
          pb.coffee.trim().toLowerCase() === mergedBag.name.trim().toLowerCase() &&
          pb.roaster.trim().toLowerCase() === mergedBag.roaster.trim().toLowerCase() &&
          typeof mergedBag.finished === "boolean"
        ) {
          return {
            ...pb,
            finished: mergedBag.finished,
            finishedRaw: mergedBag.finished ? "yes" : "",
          };
        }
        return pb;
      });

      const { coffees, unbrewed } = mergeShelfWithUnbrewed(
        existingUnbrewed,
        workspace.tastings,
        priceBags,
        overrides,
        deletedIds,
      );
      let nextExtra = syncUnbrewedExtraKey(workspace.preservedExtraKeys, unbrewed);
      nextExtra = syncJsonExtraKey(
        nextExtra,
        BAG_OVERRIDES_EXTRA_KEY,
        overrides,
        Object.keys(overrides).length === 0,
      );

      workspace = {
        ...workspace,
        exportedAt: now,
        coffees,
        priceBags,
        preservedExtraKeys: nextExtra,
        counts: computeWorkspaceCounts({
          coffeesCount: coffees.length,
          tastings: workspace.tastings,
          priceBags,
          shopDrinks: workspace.shopDrinks,
          historyHeaders: workspace.historyHeaders,
          pricesHeaders: workspace.pricesHeaders,
          shopsHeaders: workspace.shopsHeaders,
        }),
      };
      persistCurrent();
      emit();
      return workspace;
    },
    toggleBagFinished(coffeeId: string): SavedWorkspaceSnapshot {
      const target = workspace.coffees.find((c) => matchesBagId(c, coffeeId));
      if (!target) return workspace;
      const nextStatus: ShelfStorageStatus = !target.finished
        ? "finished"
        : target.isFrozen
          ? "freezer"
          : "active";
      return this.setBagStorageStatus(target.id, nextStatus);
    },
    setBagStorageStatus(coffeeId: string, status: ShelfStorageStatus): SavedWorkspaceSnapshot {
      const target = workspace.coffees.find((c) => matchesBagId(c, coffeeId));
      if (!target) return workspace;
      const now = new Date().toISOString();
      const canonicalCoffeeId = target.coffeeId;
      const overrides = parseBagOverridesFromExtra(workspace.preservedExtraKeys);
      const prevOverride = overrides[canonicalCoffeeId] ?? overrides[target.id] ?? {};
      const nextFinished = status === "finished";
      const nextFrozen = status === "freezer";
      const nextFrozenDate = nextFrozen ? (target.frozenDate ?? dateStamp()) : undefined;

      overrides[canonicalCoffeeId] = {
        ...prevOverride,
        storageStatus: status,
        finished: nextFinished,
        isFrozen: nextFrozen,
        ...(nextFrozenDate ? { frozenDate: nextFrozenDate } : { frozenDate: undefined }),
        updatedAt: now,
      };

      const deletedIds = parseDeletedBagIdsFromExtra(workspace.preservedExtraKeys);
      const existingUnbrewed = parseUnbrewedBagsFromExtra(workspace.preservedExtraKeys).map((c) =>
        c.id === target.id || c.coffeeId === canonicalCoffeeId
          ? {
              ...c,
              finished: nextFinished,
              isFrozen: nextFrozen,
              frozenDate: nextFrozenDate,
              updatedAt: now,
            }
          : c,
      );
      const priceBags = workspace.priceBags.map((pb) => {
        if (
          pb.coffee.trim().toLowerCase() === target.name.trim().toLowerCase() &&
          pb.roaster.trim().toLowerCase() === target.roaster.trim().toLowerCase()
        ) {
          return {
            ...pb,
            finished: nextFinished,
            finishedRaw: nextFinished ? "yes" : "",
          };
        }
        return pb;
      });

      const { coffees, unbrewed } = mergeShelfWithUnbrewed(
        existingUnbrewed,
        workspace.tastings,
        priceBags,
        overrides,
        deletedIds,
      );
      let nextExtra = syncUnbrewedExtraKey(workspace.preservedExtraKeys, unbrewed);
      nextExtra = syncJsonExtraKey(
        nextExtra,
        BAG_OVERRIDES_EXTRA_KEY,
        overrides,
        Object.keys(overrides).length === 0,
      );

      workspace = {
        ...workspace,
        exportedAt: now,
        coffees,
        priceBags,
        preservedExtraKeys: nextExtra,
        counts: computeWorkspaceCounts({
          coffeesCount: coffees.length,
          tastings: workspace.tastings,
          priceBags,
          shopDrinks: workspace.shopDrinks,
          historyHeaders: workspace.historyHeaders,
          pricesHeaders: workspace.pricesHeaders,
          shopsHeaders: workspace.shopsHeaders,
        }),
      };
      persistCurrent();
      emit();
      return workspace;
    },
    setBagRemainingGrams(
      coffeeId: string,
      remainingG: number | null,
    ): SavedWorkspaceSnapshot {
      const target = workspace.coffees.find((c) => matchesBagId(c, coffeeId));
      if (!target) return workspace;
      const now = new Date().toISOString();
      const canonicalCoffeeId = target.coffeeId;
      const overrides = parseBagOverridesFromExtra(workspace.preservedExtraKeys);
      const prevOverride = overrides[canonicalCoffeeId] ?? overrides[target.id] ?? {};
      const maxG =
        typeof target.bagWeightG === "number" &&
        Number.isFinite(target.bagWeightG) &&
        target.bagWeightG > 0
          ? target.bagWeightG
          : 10000;

      const sanitized =
        remainingG === null || !Number.isFinite(remainingG)
          ? null
          : Math.max(0, Math.min(maxG, Math.round(remainingG)));

      const nextOverride: BagOverrideEntry = {
        ...prevOverride,
        remainingGramsOverride: sanitized,
        updatedAt: now,
      };
      if (sanitized === null) {
        delete nextOverride.remainingG;
      } else {
        nextOverride.remainingG = sanitized;
      }
      overrides[canonicalCoffeeId] = nextOverride;

      const deletedIds = parseDeletedBagIdsFromExtra(workspace.preservedExtraKeys);
      const existingUnbrewed = parseUnbrewedBagsFromExtra(workspace.preservedExtraKeys).map((c) => {
        if (c.id !== target.id && c.coffeeId !== canonicalCoffeeId) return c;
        const copy: CoffeeBag = { ...c, updatedAt: now };
        if (sanitized === null) {
          delete copy.remainingG;
        } else {
          copy.remainingG = sanitized;
        }
        return copy;
      });

      const { coffees, unbrewed } = mergeShelfWithUnbrewed(
        existingUnbrewed,
        workspace.tastings,
        workspace.priceBags,
        overrides,
        deletedIds,
      );
      let nextExtra = syncUnbrewedExtraKey(workspace.preservedExtraKeys, unbrewed);
      nextExtra = syncJsonExtraKey(
        nextExtra,
        BAG_OVERRIDES_EXTRA_KEY,
        overrides,
        Object.keys(overrides).length === 0,
      );

      workspace = {
        ...workspace,
        exportedAt: now,
        coffees,
        preservedExtraKeys: nextExtra,
      };
      persistCurrent();
      emit();
      return workspace;
    },
    getBagShelfOverrides(): Readonly<Record<string, ShelfBagMetaOverride>> {
      const raw = parseBagOverridesFromExtra(workspace.preservedExtraKeys);
      const out: Record<string, ShelfBagMetaOverride> = {};
      for (const [id, entry] of Object.entries(raw)) {
        if (
          entry.storageStatus !== undefined ||
          entry.remainingGramsOverride !== undefined
        ) {
          out[id] = {
            ...(entry.storageStatus !== undefined
              ? { storageStatus: entry.storageStatus }
              : {}),
            ...(entry.remainingGramsOverride !== undefined
              ? { remainingGramsOverride: entry.remainingGramsOverride }
              : {}),
          };
        }
      }
      return out;
    },
    getPersistedPhilips5500State(): Philips5500MachineState {
      const coerceLegacy = (obj: Record<string, unknown>): Philips5500MachineState => {
        const mapped: Record<string, unknown> = { ...obj };
        if (mapped["sasShotsRemaining"] === undefined) {
          const legacySas = mapped["sasShotsLeft"] ?? mapped["sasRemaining"];
          if (legacySas !== undefined) mapped["sasShotsRemaining"] = legacySas;
        }
        return normalizePhilips5500MachineState(mapped);
      };

      const rawExtra =
        workspace.preservedExtraKeys[PHILIPS_5500_EXTRA_KEY] ??
        workspace.preservedKeys[PHILIPS_5500_EXTRA_KEY];
      if (rawExtra) {
        try {
          const parsed = JSON.parse(rawExtra);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            return coerceLegacy(parsed as Record<string, unknown>);
          }
        } catch {
          // fall through to legacy save inspection
        }
      }
      // Legacy v5/v6 save hydration: inspect prefs.rawPrefs.philipsProfiles or latest philips5500 tasting setupJson.machine
      const rawPrefs = workspace.prefs.rawPrefs;
      const legacyProfiles = rawPrefs?.["philipsProfiles"] ?? rawPrefs?.["philips5500"];
      if (legacyProfiles && typeof legacyProfiles === "object" && !Array.isArray(legacyProfiles)) {
        const rec = legacyProfiles as Record<string, unknown>;
        if (
          typeof rec["drink"] === "string" ||
          typeof rec["hopperStep"] === "number" ||
          typeof rec["ceramicStep"] === "number"
        ) {
          return coerceLegacy(rec);
        }
        const firstNested = Object.values(rec).find(
          (v) => v && typeof v === "object" && !Array.isArray(v),
        );
        if (firstNested) {
          return coerceLegacy(firstNested as Record<string, unknown>);
        }
      }
      const latestPhilipsTasting = workspace.tastings.find(
        (t) => t.brew.methodId === "philips5500" && t.setupJson && typeof t.setupJson["machine"] === "object",
      );
      if (latestPhilipsTasting?.setupJson?.["machine"]) {
        return coerceLegacy(latestPhilipsTasting.setupJson["machine"] as Record<string, unknown>);
      }
      return normalizePhilips5500MachineState(null);
    },
    setPersistedPhilips5500State(state: Philips5500MachineState | null): SavedWorkspaceSnapshot {
      const now = new Date().toISOString();
      const normalized = state ? normalizePhilips5500MachineState(state) : null;
      workspace = {
        ...workspace,
        exportedAt: now,
        preservedExtraKeys: syncJsonExtraKey(
          workspace.preservedExtraKeys,
          PHILIPS_5500_EXTRA_KEY,
          normalized,
          normalized === null,
        ),
      };
      persistCurrent();
      emit();
      return workspace;
    },
    deleteCoffeeBag(coffeeId: string): SavedWorkspaceSnapshot {
      const now = new Date().toISOString();
      const target = workspace.coffees.find((c) => matchesBagId(c, coffeeId));
      const deletedIds = parseDeletedBagIdsFromExtra(workspace.preservedExtraKeys);
      deletedIds.add(coffeeId);
      if (target) {
        deletedIds.add(target.id);
        deletedIds.add(target.coffeeId);
        for (const legacyId of target.legacyCoffeeIds ?? []) {
          deletedIds.add(legacyId);
        }
      }

      const overrides = parseBagOverridesFromExtra(workspace.preservedExtraKeys);
      delete overrides[coffeeId];
      if (target) {
        delete overrides[target.id];
        delete overrides[target.coffeeId];
      }

      const remainingUnbrewed = parseUnbrewedBagsFromExtra(workspace.preservedExtraKeys).filter(
        (c) => !deletedIds.has(c.id) && !deletedIds.has(c.coffeeId),
      );
      const { coffees, unbrewed } = mergeShelfWithUnbrewed(
        remainingUnbrewed,
        workspace.tastings,
        workspace.priceBags,
        overrides,
        deletedIds,
      );

      let nextExtra = syncUnbrewedExtraKey(workspace.preservedExtraKeys, unbrewed);
      nextExtra = syncJsonExtraKey(
        nextExtra,
        BAG_OVERRIDES_EXTRA_KEY,
        overrides,
        Object.keys(overrides).length === 0,
      );
      nextExtra = syncJsonExtraKey(
        nextExtra,
        DELETED_BAGS_EXTRA_KEY,
        [...deletedIds],
        deletedIds.size === 0,
      );

      const prevSession = parseSessionMetaFromExtra(workspace.preservedExtraKeys);
      if (prevSession.activeCoffeeId && deletedIds.has(prevSession.activeCoffeeId)) {
        const nextSession: PersistedSessionMeta = {
          ...prevSession,
          activeCoffeeId: coffees[0]?.id ?? null,
        };
        nextExtra = syncJsonExtraKey(nextExtra, SESSION_META_EXTRA_KEY, nextSession, false);
      }

      workspace = {
        ...workspace,
        exportedAt: now,
        coffees,
        preservedExtraKeys: nextExtra,
        counts: computeWorkspaceCounts({
          coffeesCount: coffees.length,
          tastings: workspace.tastings,
          priceBags: workspace.priceBags,
          shopDrinks: workspace.shopDrinks,
          historyHeaders: workspace.historyHeaders,
          pricesHeaders: workspace.pricesHeaders,
          shopsHeaders: workspace.shopsHeaders,
        }),
      };
      persistCurrent();
      emit();
      return workspace;
    },
    addTastingRecord(record: TastingRecord): SavedWorkspaceSnapshot {
      const now = new Date().toISOString();
      const tastings = [record, ...workspace.tastings];
      const overrides = parseBagOverridesFromExtra(workspace.preservedExtraKeys);
      const deletedIds = parseDeletedBagIdsFromExtra(workspace.preservedExtraKeys);
      const existingUnbrewed = parseUnbrewedBagsFromExtra(workspace.preservedExtraKeys);

      // Preserve createdAt & region when an unbrewed bag graduates to tasted shelf so reload, Edit-Mode & #PART never drop them (BT-090 / S8)
      let overridesChanged = false;
      const graduating = existingUnbrewed.find(
        (c) => matchesBagId(c, record.coffeeId),
      );
      if (graduating) {
        const curOverride = overrides[graduating.coffeeId] ?? {};
        const nextOverride: BagOverrideEntry = { ...curOverride };
        if (graduating.createdAt && !curOverride.createdAt) {
          nextOverride.createdAt = graduating.createdAt;
          overridesChanged = true;
        }
        if (graduating.region && !curOverride.region) {
          nextOverride.region = graduating.region;
          overridesChanged = true;
        }
        if (graduating.legacyCoffeeIds && graduating.legacyCoffeeIds.length > 0) {
          nextOverride.legacyCoffeeIds = [
            ...new Set([...(curOverride.legacyCoffeeIds ?? []), ...graduating.legacyCoffeeIds]),
          ];
          overridesChanged = true;
        }
        if (overridesChanged) {
          overrides[graduating.coffeeId] = nextOverride;
        }
      }

      // BT-187: Spouse-proof inventory — NEVER auto-decrement remainingG or legacy priceBags.rem_g
      // on brew completion (keep legacy rem_g 100% lossless and let the user toggle Running Low / All Out!).
      const brewedBag = workspace.coffees.find((c) => matchesBagId(c, record.coffeeId));
      const nextPriceBags = workspace.priceBags;
      if (brewedBag) {
        const curOverride = overrides[brewedBag.coffeeId] ?? overrides[brewedBag.id];
        // Preserve previous price-only bag ID in legacyCoffeeIds when a bag graduates on first tasting
        if (brewedBag.id !== brewedBag.coffeeId) {
          const existingOverride = overrides[brewedBag.coffeeId] ?? curOverride;
          const mergedLegacy = Array.from(
            new Set([
              ...(existingOverride?.legacyCoffeeIds ?? brewedBag.legacyCoffeeIds ?? []),
              brewedBag.id,
              brewedBag.coffeeId,
            ]),
          );
          overrides[brewedBag.coffeeId] = {
            ...existingOverride,
            legacyCoffeeIds: mergedLegacy,
            updatedAt: now,
          };
          overridesChanged = true;
        }
      }

      const { coffees, unbrewed } = mergeShelfWithUnbrewed(
        existingUnbrewed,
        tastings,
        nextPriceBags,
        overrides,
        deletedIds,
      );
      let nextExtra = syncUnbrewedExtraKey(workspace.preservedExtraKeys, unbrewed);
      if (overridesChanged) {
        nextExtra = syncJsonExtraKey(
          nextExtra,
          BAG_OVERRIDES_EXTRA_KEY,
          overrides,
          Object.keys(overrides).length === 0,
        );
      }
      workspace = {
        ...workspace,
        exportedAt: now,
        coffees,
        tastings,
        priceBags: nextPriceBags,
        preservedExtraKeys: nextExtra,
        counts: computeWorkspaceCounts({
          coffeesCount: coffees.length,
          tastings,
          priceBags: nextPriceBags,
          shopDrinks: workspace.shopDrinks,
          historyHeaders: workspace.historyHeaders,
          pricesHeaders: workspace.pricesHeaders,
          shopsHeaders: workspace.shopsHeaders,
        }),
      };
      persistCurrent();
      emit();
      return workspace;
    },
    updateTastingRecord(
      tastingId: string,
      updater: (existing: TastingRecord) => TastingRecord,
    ): SavedWorkspaceSnapshot {
      const idx = workspace.tastings.findIndex((t) => t.id === tastingId);
      if (idx < 0) return workspace;
      const existing = workspace.tastings[idx]!;
      const updatedRaw = updater(existing);
      const updated: TastingRecord = {
        ...updatedRaw,
        id: existing.id,
        savedAt: existing.savedAt,
        brew: {
          ...updatedRaw.brew,
          attempt: updatedRaw.brew.attempt ?? existing.brew.attempt,
        },
      };
      const now = new Date().toISOString();
      const tastings = workspace.tastings.map((t, i) => (i === idx ? updated : t));
      const overrides = parseBagOverridesFromExtra(workspace.preservedExtraKeys);
      const deletedIds = parseDeletedBagIdsFromExtra(workspace.preservedExtraKeys);
      const existingUnbrewed = parseUnbrewedBagsFromExtra(workspace.preservedExtraKeys);
      const { coffees, unbrewed } = mergeShelfWithUnbrewed(
        existingUnbrewed,
        tastings,
        workspace.priceBags,
        overrides,
        deletedIds,
      );
      workspace = {
        ...workspace,
        exportedAt: now,
        coffees,
        tastings,
        preservedExtraKeys: syncUnbrewedExtraKey(workspace.preservedExtraKeys, unbrewed),
        counts: computeWorkspaceCounts({
          coffeesCount: coffees.length,
          tastings,
          priceBags: workspace.priceBags,
          shopDrinks: workspace.shopDrinks,
          historyHeaders: workspace.historyHeaders,
          pricesHeaders: workspace.pricesHeaders,
          shopsHeaders: workspace.shopsHeaders,
        }),
      };
      persistCurrent();
      emit();
      return workspace;
    },
    deleteTastingRecord(tastingId: string): SavedWorkspaceSnapshot {
      const target = workspace.tastings.find((t) => t.id === tastingId);
      if (!target) return workspace;
      const now = new Date().toISOString();
      const tastings = workspace.tastings.filter((t) => t.id !== tastingId);
      const overrides = parseBagOverridesFromExtra(workspace.preservedExtraKeys);
      const deletedIds = parseDeletedBagIdsFromExtra(workspace.preservedExtraKeys);
      const existingUnbrewed = parseUnbrewedBagsFromExtra(workspace.preservedExtraKeys);

      // Never lose the user's coffee bag from the shelf if deleting an accidental cup leaves 0 tastings!
      let candidateUnbrewed = existingUnbrewed;
      if (target.coffeeId !== "__quick_brew__") {
        const ownerBag = workspace.coffees.find((c) => matchesBagId(c, target.coffeeId));
        if (ownerBag) {
          const stillHasTastings = tastings.some((t) => matchesBagId(ownerBag, t.coffeeId));
          const alreadyUnbrewed = existingUnbrewed.some(
            (b) => b.id === ownerBag.id || b.coffeeId === ownerBag.coffeeId,
          );
          if (!stillHasTastings && !alreadyUnbrewed) {
            const preservedBag: CoffeeBag = {
              ...ownerBag,
              brewCount: 0,
              bestRatingStars: undefined,
              bestCvaScore: undefined,
              goldLockedTastingId: undefined,
              updatedAt: now,
            };
            candidateUnbrewed = [preservedBag, ...existingUnbrewed];
          }
        }
      }

      const { coffees, unbrewed } = mergeShelfWithUnbrewed(
        candidateUnbrewed,
        tastings,
        workspace.priceBags,
        overrides,
        deletedIds,
      );
      workspace = {
        ...workspace,
        exportedAt: now,
        coffees,
        tastings,
        preservedExtraKeys: syncUnbrewedExtraKey(workspace.preservedExtraKeys, unbrewed),
        counts: computeWorkspaceCounts({
          coffeesCount: coffees.length,
          tastings,
          priceBags: workspace.priceBags,
          shopDrinks: workspace.shopDrinks,
          historyHeaders: workspace.historyHeaders,
          pricesHeaders: workspace.pricesHeaders,
          shopsHeaders: workspace.shopsHeaders,
        }),
      };
      persistCurrent();
      emit();
      return workspace;
    },
    lockGoldForCoffee(coffeeId: string, fallbackRecord?: TastingRecord): SavedWorkspaceSnapshot {
      const now = new Date().toISOString();
      const matchingBag = workspace.coffees.find((c) => c.id === coffeeId || c.coffeeId === coffeeId);
      const idSet = new Set<string>([coffeeId]);
      if (matchingBag) {
        idSet.add(matchingBag.id);
        idSet.add(matchingBag.coffeeId);
        for (const leg of matchingBag.legacyCoffeeIds ?? []) idSet.add(leg);
      }

      let foundLatest = false;
      let tastings = workspace.tastings.map((t) => {
        if (!foundLatest && idSet.has(t.coffeeId)) {
          foundLatest = true;
          return {
            ...t,
            dialIn: { ...t.dialIn, locked: true },
          };
        }
        return t;
      });

      if (!foundLatest && fallbackRecord) {
        tastings = [{ ...fallbackRecord, dialIn: { ...fallbackRecord.dialIn, locked: true } }, ...tastings];
      }

      const overrides = parseBagOverridesFromExtra(workspace.preservedExtraKeys);
      const deletedIds = parseDeletedBagIdsFromExtra(workspace.preservedExtraKeys);
      const existingUnbrewed = parseUnbrewedBagsFromExtra(workspace.preservedExtraKeys);
      const { coffees, unbrewed } = mergeShelfWithUnbrewed(
        existingUnbrewed,
        tastings,
        workspace.priceBags,
        overrides,
        deletedIds,
      );
      workspace = {
        ...workspace,
        exportedAt: now,
        coffees,
        tastings,
        preservedExtraKeys: syncUnbrewedExtraKey(workspace.preservedExtraKeys, unbrewed),
        counts: computeWorkspaceCounts({
          coffeesCount: coffees.length,
          tastings,
          priceBags: workspace.priceBags,
          shopDrinks: workspace.shopDrinks,
          historyHeaders: workspace.historyHeaders,
          pricesHeaders: workspace.pricesHeaders,
          shopsHeaders: workspace.shopsHeaders,
        }),
      };
      persistCurrent();
      emit();
      return workspace;
    },
    addShopDrink(input: ShopDrinkInput): SavedWorkspaceSnapshot {
      const now = new Date().toISOString();
      const homePlace = extractHomePlace(workspace.shopDrinks);
      const normalizedSugarFree =
        input.sugarFree === undefined
          ? undefined
          : typeof input.sugarFree === "boolean"
            ? input.sugarFree
            : ["yes", "true", "1"].includes(input.sugarFree.trim().toLowerCase());
      const normalizedRating =
        input.rating === undefined ? undefined : input.rating === null ? "" : input.rating;

      const record = createShopDrinkRecord({
        date: input.date || dateStamp(),
        shop: input.shop,
        city: input.city?.trim() ? input.city : homePlace.city,
        region: input.region?.trim() ? input.region : homePlace.region,
        country: input.country?.trim() ? input.country : homePlace.country,
        drink: input.drink,
        menuName: input.menuName,
        hotOrIced: input.hotOrIced,
        size: input.size,
        amount: input.amount,
        unit: input.unit,
        currency: input.currency || "$",
        price: input.price,
        overall: input.overall,
        beans: input.beans,
        orderAgain: input.orderAgain,
        worthThePrice: input.worthThePrice,
        favorite: Boolean(input.favorite),
        notes: input.notes,
        milk: input.milk,
        extraShots: input.extraShots,
        flavor: input.flavor,
        customFlavor: input.customFlavor,
        howOrdered: input.howOrdered,
        strength: input.strength,
        sweetness: input.sweetness,
        caffeine: input.caffeine,
        iceLevel: input.iceLevel,
        serveTemp: input.serveTemp,
        foam: input.foam,
        sugarFree: normalizedSugarFree,
        sweetnessLevel: input.sweetnessLevel,
        sweetener: input.sweetener,
        rating: normalizedRating,
        rawExtra: input.rawExtra,
      });

      // Preserve any 'home' row at its position while keeping newest drink entries easy to scan
      const homeRows = workspace.shopDrinks.filter(isShopHomeRow);
      const drinkRows = workspace.shopDrinks.filter((r) => !isShopHomeRow(r));
      const shopDrinks = [...homeRows, record, ...drinkRows];

      workspace = {
        ...workspace,
        exportedAt: now,
        shopDrinks,
        counts: computeWorkspaceCounts({
          coffeesCount: workspace.coffees.length,
          tastings: workspace.tastings,
          priceBags: workspace.priceBags,
          shopDrinks,
          historyHeaders: workspace.historyHeaders,
          pricesHeaders: workspace.pricesHeaders,
          shopsHeaders: workspace.shopsHeaders,
        }),
      };
      persistCurrent();
      emit();
      return workspace;
    },
    updateShopDrink(rowId: string, input: ShopDrinkInput): SavedWorkspaceSnapshot {
      const target = rowId.trim();
      if (!target || target.toLowerCase() === "home") return workspace;
      const now = new Date().toISOString();
      const homePlace = extractHomePlace(workspace.shopDrinks);
      let matched = false;

      const shopDrinks = workspace.shopDrinks.map((existing, idx) => {
        if (isShopHomeRow(existing)) return existing;
        if (getShopDrinkId(existing, idx) !== target && existing.row.trim() !== target) {
          return existing;
        }
        matched = true;
        const normalizedFavorite =
          input.favorite === undefined
            ? existing.favorite.trim().toLowerCase() === "yes" ||
              existing.favorite.trim().toLowerCase() === "true" ||
              existing.favorite.trim() === "1"
            : typeof input.favorite === "boolean"
              ? input.favorite
              : ["yes", "true", "1", "favorite"].includes(input.favorite.trim().toLowerCase());

        const rebuilt = createShopDrinkRecord({
          id: existing.row || target,
          date: input.date?.trim() ? input.date : existing.date,
          shop: input.shop.trim() || existing.shop,
          city: input.city !== undefined ? input.city : existing.city || homePlace.city,
          region: input.region !== undefined ? input.region : existing.region || homePlace.region,
          country:
            input.country !== undefined ? input.country : existing.country || homePlace.country,
          drink: input.drink.trim() || existing.drink,
          menuName: input.menuName !== undefined ? input.menuName : existing.menuName,
          hotOrIced: input.hotOrIced !== undefined ? input.hotOrIced : existing.hotOrIced,
          size: input.size !== undefined ? input.size : existing.size,
          amount: input.amount !== undefined ? input.amount : existing.amount,
          unit: input.unit !== undefined ? input.unit : existing.unit,
          currency: input.currency !== undefined ? input.currency : existing.currency || "$",
          price: input.price !== undefined ? input.price : existing.price,
          overall: input.overall !== undefined ? input.overall : existing.overall,
          beans: input.beans !== undefined ? input.beans : existing.beans,
          orderAgain: input.orderAgain !== undefined ? input.orderAgain : existing.orderAgain,
          worthThePrice:
            input.worthThePrice !== undefined ? input.worthThePrice : existing.worthThePrice,
          favorite: normalizedFavorite,
          notes: input.notes !== undefined ? input.notes : existing.notes,
          milk: input.milk !== undefined ? input.milk : existing.milk,
          extraShots: input.extraShots !== undefined ? input.extraShots : existing.extraShots,
          flavor: input.flavor !== undefined ? input.flavor : existing.flavor,
          customFlavor: input.customFlavor,
          howOrdered: input.howOrdered !== undefined ? input.howOrdered : existing.howOrdered,
          strength: input.strength !== undefined ? input.strength : existing.strength,
          sweetness: input.sweetness !== undefined ? input.sweetness : existing.sweetness,
          rawExtra: input.rawExtra
            ? { ...existing.rawExtra, ...input.rawExtra }
            : { ...existing.rawExtra },
        });

        const modifierPatch: ShopDrinkModifierFields = {};
        if (input.caffeine !== undefined) modifierPatch.caffeine = input.caffeine;
        if (input.iceLevel !== undefined) modifierPatch.iceLevel = input.iceLevel;
        if (input.serveTemp !== undefined) modifierPatch.serveTemp = input.serveTemp;
        if (input.foam !== undefined) modifierPatch.foam = input.foam;
        if (input.sugarFree !== undefined) {
          modifierPatch.sugarFree =
            typeof input.sugarFree === "boolean"
              ? input.sugarFree
              : ["yes", "true", "1"].includes(input.sugarFree.trim().toLowerCase());
        }
        if (input.sweetnessLevel !== undefined) {
          modifierPatch.sweetnessLevel = input.sweetnessLevel;
        }
        if (input.sweetener !== undefined) modifierPatch.sweetener = input.sweetener;
        if (input.rating !== undefined) {
          modifierPatch.rating = input.rating === null ? "" : input.rating;
        }

        return updateShopDrinkModifiers(rebuilt, modifierPatch);
      });

      if (!matched) return workspace;

      workspace = {
        ...workspace,
        exportedAt: now,
        shopDrinks,
        counts: computeWorkspaceCounts({
          coffeesCount: workspace.coffees.length,
          tastings: workspace.tastings,
          priceBags: workspace.priceBags,
          shopDrinks,
          historyHeaders: workspace.historyHeaders,
          pricesHeaders: workspace.pricesHeaders,
          shopsHeaders: workspace.shopsHeaders,
        }),
      };
      persistCurrent();
      emit();
      return workspace;
    },
    toggleShopDrinkFavorite(drinkKey: string): SavedWorkspaceSnapshot {
      const now = new Date().toISOString();
      const shopDrinks = toggleShopDrinkFavoriteRecord(workspace.shopDrinks, drinkKey);
      workspace = {
        ...workspace,
        exportedAt: now,
        shopDrinks,
      };
      persistCurrent();
      emit();
      return workspace;
    },
    deleteShopDrink(drinkKey: string): SavedWorkspaceSnapshot {
      const now = new Date().toISOString();
      const shopDrinks = deleteShopDrinkRecord(workspace.shopDrinks, drinkKey);
      workspace = {
        ...workspace,
        exportedAt: now,
        shopDrinks,
        counts: computeWorkspaceCounts({
          coffeesCount: workspace.coffees.length,
          tastings: workspace.tastings,
          priceBags: workspace.priceBags,
          shopDrinks,
          historyHeaders: workspace.historyHeaders,
          pricesHeaders: workspace.pricesHeaders,
          shopsHeaders: workspace.shopsHeaders,
        }),
      };
      persistCurrent();
      emit();
      return workspace;
    },
    updatePreferences(partial: Partial<UserPreferences>): SavedWorkspaceSnapshot {
      const now = new Date().toISOString();
      workspace = {
        ...workspace,
        exportedAt: now,
        prefs: {
          ...workspace.prefs,
          ...partial,
          gear: partial.gear ? { ...workspace.prefs.gear, ...partial.gear } : workspace.prefs.gear,
        },
      };
      persistCurrent();
      emit();
      return workspace;
    },
    setOmniCalibration(
      calibration: (OmniParticleCalibration & { grinderId?: string }) | null,
      fallbackGrinderId?: string,
    ): SavedWorkspaceSnapshot {
      const now = new Date().toISOString();
      const prevGear = workspace.prefs.gear;
      const nextBle: Record<string, unknown> = { ...prevGear.ble };
      delete nextBle["omniDial"];
      delete nextBle["omniD10Um"];
      delete nextBle["omniD50Um"];
      delete nextBle["omniD90Um"];
      delete nextBle["omniSpan"];
      delete nextBle["omniGrinderKey"];

      let sanitized: (OmniParticleCalibration & { grinderId?: string }) | undefined;
      if (calibration) {
        const dial = typeof calibration.dial === "string" && calibration.dial.trim()
          ? calibration.dial.trim()
          : undefined;
        const parsedDialNum =
          typeof calibration.dialNumber === "number" && Number.isFinite(calibration.dialNumber)
            ? calibration.dialNumber
            : dial !== undefined && Number.isFinite(Number(dial))
              ? Number(dial)
              : undefined;
        const d10Um =
          typeof calibration.d10Um === "number" && Number.isFinite(calibration.d10Um) && calibration.d10Um > 0
            ? Math.round(calibration.d10Um)
            : undefined;
        const d50Um =
          typeof calibration.d50Um === "number" && Number.isFinite(calibration.d50Um) && calibration.d50Um > 0
            ? Math.round(calibration.d50Um)
            : undefined;
        const d90Um =
          typeof calibration.d90Um === "number" && Number.isFinite(calibration.d90Um) && calibration.d90Um > 0
            ? Math.round(calibration.d90Um)
            : undefined;
        const rawSpan =
          typeof calibration.span === "number" && Number.isFinite(calibration.span) && calibration.span > 0
            ? Number(calibration.span.toFixed(3))
            : d10Um !== undefined && d50Um !== undefined && d90Um !== undefined && d90Um > d10Um
              ? Number(((d90Um - d10Um) / d50Um).toFixed(3))
              : undefined;
        const rawOwner =
          (typeof calibration.grinderId === "string" && calibration.grinderId.trim()
            ? calibration.grinderId.trim()
            : undefined) ??
          (typeof fallbackGrinderId === "string" && fallbackGrinderId.trim()
            ? fallbackGrinderId.trim()
            : undefined) ??
          prevGear.grinderKey;
        const resolvedOwner = rawOwner ? (findGrinderByNameOrId(rawOwner)?.id ?? rawOwner) : undefined;

        if (
          dial !== undefined ||
          d10Um !== undefined ||
          d50Um !== undefined ||
          d90Um !== undefined ||
          rawSpan !== undefined
        ) {
          sanitized = {
            ...(resolvedOwner !== undefined ? { grinderId: resolvedOwner } : {}),
            ...(dial !== undefined ? { dial } : {}),
            ...(parsedDialNum !== undefined ? { dialNumber: parsedDialNum } : {}),
            ...(d10Um !== undefined ? { d10Um } : {}),
            ...(d50Um !== undefined ? { d50Um } : {}),
            ...(d90Um !== undefined ? { d90Um } : {}),
            ...(rawSpan !== undefined ? { span: rawSpan } : {}),
          };
          if (resolvedOwner !== undefined) nextBle["omniGrinderKey"] = resolvedOwner;
          if (dial !== undefined) nextBle["omniDial"] = dial;
          if (d10Um !== undefined) nextBle["omniD10Um"] = d10Um;
          if (d50Um !== undefined) nextBle["omniD50Um"] = d50Um;
          if (d90Um !== undefined) nextBle["omniD90Um"] = d90Um;
          if (rawSpan !== undefined) nextBle["omniSpan"] = rawSpan;
        }
      }

      const nextGear = { ...prevGear };
      if (sanitized) {
        nextGear.omniCalibration = sanitized;
      } else {
        delete nextGear.omniCalibration;
      }
      if (Object.keys(nextBle).length > 0) {
        nextGear.ble = nextBle;
      } else {
        delete nextGear.ble;
      }

      workspace = {
        ...workspace,
        exportedAt: now,
        prefs: {
          ...workspace.prefs,
          gear: nextGear,
        },
      };
      persistCurrent();
      emit();
      return workspace;
    },
    recordRefractometerReading(input: {
      tdsPct: number;
      tempC: number;
      deviceName?: string;
      dryRun?: boolean;
      measuredAt?: string;
    }): SavedWorkspaceSnapshot {
      const now = input.measuredAt ?? new Date().toISOString();
      const safeTds = Number(Math.max(0.1, Math.min(30, input.tdsPct)).toFixed(2));
      const safeTempC = Number(Math.max(0, Math.min(100, input.tempC)).toFixed(1));
      const device = input.deviceName?.trim() || "DiFluid R2";
      const prevGear = workspace.prefs.gear;
      const nextBle: Record<string, unknown> = { ...prevGear.ble };
      const existingHistory = Array.isArray(nextBle["r2History"])
        ? (nextBle["r2History"] as Array<Record<string, unknown>>).slice(-19)
        : [];
      existingHistory.push({
        tdsPct: safeTds,
        tempC: safeTempC,
        device,
        dryRun: Boolean(input.dryRun),
        measuredAt: now,
      });
      nextBle["r2LastTdsPct"] = safeTds;
      nextBle["r2LastTempC"] = safeTempC;
      nextBle["r2LastDevice"] = device;
      nextBle["r2LastDryRun"] = Boolean(input.dryRun);
      nextBle["r2LastMeasuredAt"] = now;
      nextBle["r2History"] = existingHistory;

      workspace = {
        ...workspace,
        exportedAt: now,
        prefs: {
          ...workspace.prefs,
          gear: {
            ...prevGear,
            ble: nextBle,
          },
        },
      };
      persistCurrent();
      emit();
      return workspace;
    },
    getLastRefractometerReading(): {
      tdsPct: number | null;
      tempC: number | null;
      deviceName: string | null;
      dryRun: boolean;
    } {
      const ble = workspace.prefs.gear.ble;
      const rawTds = ble?.["r2LastTdsPct"];
      const rawTemp = ble?.["r2LastTempC"];
      const rawDevice = ble?.["r2LastDevice"];
      const rawDry = ble?.["r2LastDryRun"];
      return {
        tdsPct: typeof rawTds === "number" && Number.isFinite(rawTds) ? rawTds : null,
        tempC: typeof rawTemp === "number" && Number.isFinite(rawTemp) ? rawTemp : null,
        deviceName: typeof rawDevice === "string" && rawDevice.trim() ? rawDevice : null,
        dryRun: Boolean(rawDry),
      };
    },
    getXBloomCardVault(): Record<string, XBloomBoundCardEntry> {
      return parseXBloomCardVaultJson(workspace.preservedKeys[XBLOOM_CARD_VAULT_STORAGE_KEY]);
    },
    lookupXBloomBoundCard(query: { uid?: string; xid?: string }): XBloomBoundCardEntry | null {
      const vault = parseXBloomCardVaultJson(workspace.preservedKeys[XBLOOM_CARD_VAULT_STORAGE_KEY]);
      return lookupXBloomCardByUidOrXid(vault, query);
    },
    bindXBloomCardToUid(input: UpsertXBloomBoundCardInput): SavedWorkspaceSnapshot {
      const now = new Date().toISOString();
      const currentVault = parseXBloomCardVaultJson(
        workspace.preservedKeys[XBLOOM_CARD_VAULT_STORAGE_KEY],
      );
      const nextVault = upsertXBloomBoundCard(currentVault, {
        ...input,
        nowIso: input.nowIso ?? now,
      });
      workspace = {
        ...workspace,
        exportedAt: now,
        preservedKeys: {
          ...workspace.preservedKeys,
          [XBLOOM_CARD_VAULT_STORAGE_KEY]: serializeXBloomCardVaultJson(nextVault),
        },
      };
      persistCurrent();
      emit();
      return workspace;
    },
    removeXBloomBoundCard(uid: string): SavedWorkspaceSnapshot {
      const now = new Date().toISOString();
      const currentVault = parseXBloomCardVaultJson(
        workspace.preservedKeys[XBLOOM_CARD_VAULT_STORAGE_KEY],
      );
      const nextVault = removeXBloomBoundCardFromVault(currentVault, uid);
      const nextPreservedKeys = { ...workspace.preservedKeys };
      if (Object.keys(nextVault).length === 0) {
        delete nextPreservedKeys[XBLOOM_CARD_VAULT_STORAGE_KEY];
      } else {
        nextPreservedKeys[XBLOOM_CARD_VAULT_STORAGE_KEY] = serializeXBloomCardVaultJson(nextVault);
      }
      workspace = {
        ...workspace,
        exportedAt: now,
        preservedKeys: nextPreservedKeys,
      };
      persistCurrent();
      emit();
      return workspace;
    },
    getTasteAnalytics(
      filter?: TasteAnalyticsFilter,
      activeCoffeeId?: string | null,
    ): WorkspaceTasteAnalytics {
      const normalizedFilter: TasteAnalyticsFilter = filter ? { ...filter } : {};
      const resolvedActiveId = normalizedFilter.coffeeId ? null : (activeCoffeeId ?? null);
      const filterKey = JSON.stringify(normalizedFilter);
      if (
        analyticsCache &&
        analyticsCache.coffees === workspace.coffees &&
        analyticsCache.tastings === workspace.tastings &&
        analyticsCache.shopDrinks === workspace.shopDrinks &&
        analyticsCache.filterKey === filterKey &&
        analyticsCache.activeCoffeeId === resolvedActiveId
      ) {
        return analyticsCache.result;
      }

      // When filter.coffeeId is unset, prioritize the active bag first in the input array so
      // `currentBagOverlay` reflects the active coffee (if it passes active filters) WITHOUT
      // filtering the rest of the workspace down to a single bag!
      let orderedCoffees = workspace.coffees;
      if (resolvedActiveId) {
        const activeIdx = workspace.coffees.findIndex(
          (c) => c.id === resolvedActiveId || c.coffeeId === resolvedActiveId,
        );
        if (activeIdx > 0) {
          orderedCoffees = [
            workspace.coffees[activeIdx]!,
            ...workspace.coffees.slice(0, activeIdx),
            ...workspace.coffees.slice(activeIdx + 1),
          ];
        }
      }

      const result = buildWorkspaceTasteAnalytics(
        {
          coffees: orderedCoffees,
          tastings: workspace.tastings,
          shopDrinks: workspace.shopDrinks,
        },
        normalizedFilter,
      );
      analyticsCache = {
        coffees: workspace.coffees,
        tastings: workspace.tastings,
        shopDrinks: workspace.shopDrinks,
        filterKey,
        activeCoffeeId: resolvedActiveId,
        result,
      };
      return result;
    },
    buildAiPrompt(options?: AiPromptOptions): string {
      return generateUniversalCoffeePrompt(options);
    },
    parseAiCoffeePaste(rawText: string): AiCoffeeParseResult {
      return parseCoffeeAiResponse(rawText);
    },
    persistCurrent,
    subscribe(listener: (snapshot: SavedWorkspaceSnapshot) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose(): void {
      listeners.clear();
    },
  };
}
