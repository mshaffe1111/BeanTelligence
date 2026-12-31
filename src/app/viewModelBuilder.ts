import {
  ALL_BREW_METHOD_IDS,
  applyCustomPourPulses,
  applyRecipeDialInDeltas,
  boilingPointAtAltitudeC,
  BREW_METHOD_LIST,
  BREW_METHODS,
  buildBrewRecipeFromXBloomCard,
  buildDialInTrail,
  buildMidBrewStallRescuePlan,
  buildUsualCafeOrders,
  BUILTIN_XBLOOM_REFERENCE_CARDS,
  clampXBloomCardToAltitude,
  classifyBagFlavorPalette,
  computeCvaTotal,
  diagnoseBrew,
  encodeXBloomNfcPayload,
  findGrinderByNameOrId,
  getContextualLearningCards,
  getMethodWaterBounds,
  getWaterProfile,
  GRINDER_PROFILES,
  isShopDrinkFavorite,
  isTechniqueCompatible,
  parseQuickAddCoffeeLine,
  snapXBloomRpm,
  splitVolumeIntoFirmwareSubPackets,
  synthesizeBrewRecipe,
  synthesizeXBloomCardFromRecipe,
  techniquesForMethod,
  validateCoffeeBag,
  XBLOOM_CUP_DOSE_LIMITS_G,
} from "../core/index.ts";
import type {
  AiPromptOptions,
  BagFlavorPalette,
  BrewMethodId,
  BrewRecipe,
  BrewRecipeRequest,
  BrewTechniqueId,
  CoffeeBag,
  CoffeeLearningCard,
  CustomPourPulseInput,
  DialInAdvice,
  DialInSymptomId,
  DialInTrailEntry,
  ExperienceLevel,
  MidBrewStallRescuePlan,
  OmniParticleCalibration,
  ParsedXBloomImport,
  PriceBagRecord,
  Pulse46Options,
  Scene3DState,
  ShopDrinkRecord,
  SoundMode,
  TasteAnalyticsFilter,
  TastingRecord,
  TempUnit,
  UsualCafeOrderPreset,
  WaterProfileKey,
  WorkspaceTasteAnalytics,
  XBloomModelId,
  XBloomRecipeCard,
} from "../core/index.ts";
import type {
  BagPhotoScanResult,
  BarIntentFocus,
  CameraPreset,
  SaveTastingApplyMode,
  ShelfBagCardViewModel,
  ShelfStorageStatus,
  ShopHomePlace,
  UiActions,
  UiCuppingSubmission,
  UiHardwareSnapshot,
  UiToastMessage,
  UiViewModel,
} from "../ui/types.ts";
import type { AudioCueController } from "./audio.ts";
import { createPlanFromRecipe } from "./brewTimer.ts";
import type { BrewTimerController } from "./brewTimer.ts";
import { buildHomeGreetingLine } from "./greetings.ts";
import type { AppHardwarePort } from "./hardware/bleAdapter.ts";
import type {
  XBloomMachinePhase,
  XBloomOrchestrator,
} from "./hardware/xbloomOrchestrator.ts";
import type { PersistenceAdapter } from "./persistence.ts";
import { formatEntryHash } from "./router.ts";
import type { AppRoute, AppRouter } from "./router.ts";
import { buildShelfBagCards } from "./shelfSelectors.ts";
import type { Stage3DBridge } from "./stageBridge.ts";
import { clampMethodWaterG, setTasteAnalyticsFilter } from "./store.ts";
import type { AppState, AppStore, HardwareUiRuntimeState } from "./store.ts";
import { checkForAppUpdate, getCurrentBuildId } from "./updateCheck.ts";
import type { UpdateCheckResult } from "./updateCheck.ts";
import { scanCoffeeBagPhoto } from "./vision/bagPhotoScanner.ts";
import type {
  ActiveFilterMedium,
  PersistedDialInOverride,
  ShopDrinkInput,
  WorkspaceController,
} from "./workspaceController.ts";

export interface ExtendedUiViewModel extends UiViewModel {
  readonly route: AppRoute;
  readonly homeGreetingLine: string;
  readonly dialInTrail: readonly DialInTrailEntry[];
  readonly shopDrinks: readonly ShopDrinkRecord[];
  readonly priceBags: readonly PriceBagRecord[];
  readonly shopHomePlace: ShopHomePlace;
  readonly tasteAnalytics: WorkspaceTasteAnalytics;
  readonly tasteAnalyticsFilter: TasteAnalyticsFilter;
  readonly editingCoffeeId: string | null;
  readonly activeFilterMedium: ActiveFilterMedium | null;
  readonly altitudeFt: number;
  readonly waterProfileKey: WaterProfileKey;
  readonly manualRatio: number | null;
  readonly manualDoseG: number | null;
  readonly ratioLocked: boolean;
  readonly customPourPulses: readonly CustomPourPulseInput[] | null;
  readonly learningCards: readonly CoffeeLearningCard[];
  readonly activeBagPalette: BagFlavorPalette;
  readonly shelfBags: readonly ShelfBagCardViewModel[];
  readonly usualCafeOrders: readonly UsualCafeOrderPreset[];
  readonly stallRescueActive: boolean;
  readonly stallRescuePlan: MidBrewStallRescuePlan | null;
  readonly lastBagPhotoScan: BagPhotoScanResult | null;
  readonly omniCalibration: OmniParticleCalibration | null;
  readonly hardware: UiHardwareSnapshot;
  readonly buildId: string;
}

export interface ExtendedUiActions extends UiActions {
  onNavigate(route: AppRoute): void;
  onSelectCoffee(coffeeId: string, nextRoute?: AppRoute): void;
  onStartEditCoffee(coffeeId: string | null): void;
  onUpdateCoffee(bag: CoffeeBag): void;
  onToggleBagFinished(coffeeId: string): void;
  onQuickRepeatBrewFromHome(coffeeId?: string): void;
  onSetBagStorageStatus(coffeeId: string, status: ShelfStorageStatus): void;
  onSetBagRemainingGrams(coffeeId: string, remainingG: number | null): void;
  onQuickAddCoffee(rawLine: string, brewImmediately: boolean): CoffeeBag | null;
  onScanBagPhoto(file: File): Promise<BagPhotoScanResult>;
  onToggleMidBrewStallRescue(active?: boolean): void;
  onSaveTastingAndApplyDialIn(
    submission: UiCuppingSubmission,
    mode: SaveTastingApplyMode,
  ): void;
  onLogUsualCafeOrder(presetId: string): void;
  onSelectFilterMedium(filterMedium: ActiveFilterMedium | null): void;
  onSetAltitudeFt(altitudeFt: number): void;
  onSetWaterProfile(profileKey: WaterProfileKey): void;
  onSetRatioOverride(ratio: number | null): void;
  onSetDoseOverride(doseG: number | null): void;
  onSetRatioLocked(locked: boolean): void;
  onSetPulse46(options: Pulse46Options): void;
  onSetIceShare(icePct: number): void;
  onSetCustomPourPulses(pulses: readonly CustomPourPulseInput[] | null): void;
  onSaveOmniCalibration(calibration: OmniParticleCalibration | null): void;
  onPlayTapPacerTick(): void;
  onSetTasteAnalyticsFilter(filter: TasteAnalyticsFilter): void;
  onSetCameraPreset(preset: CameraPreset): void;
  onBarIntentFocus(intent: BarIntentFocus): void;
  onSaveShopDrink(input: ShopDrinkInput): void;
  onUpdateShopDrink(rowId: string, input: ShopDrinkInput): void;
  onToggleShopFavorite(drinkKey: string): void;
  onDeleteShopDrink(drinkKey: string): void;
  onCheckForUpdates(): Promise<UpdateCheckResult>;
  onScanXBloomNfc(): Promise<ParsedXBloomImport | null>;
  onImportXBloomPayload(rawInput: string, applyToWorkspace?: boolean): ParsedXBloomImport;
  onSelectBuiltinXBloomCard(presetId: string, applyToWorkspace?: boolean): ParsedXBloomImport | null;
  onUpdateActiveXBloomCard(card: XBloomRecipeCard): void;
  onResetXBloomCardToScienceRecipe(): void;
  onSetXBloomModel(model: XBloomModelId): void;
  onBindXBloomCardUid(uid: string, shareUrl?: string): void;
  onConnectXBloomBle(): Promise<boolean>;
  onDisconnectXBloomBle(): Promise<void>;
  onPushRecipeToXBloom(): Promise<boolean>;
  onStartXBloomMachineBrew(): Promise<boolean>;
  onStopXBloomMachineBrew(): Promise<boolean>;
  onToggleXBloomDryRun(enabled?: boolean): void;
  onConnectBleScale(): Promise<boolean>;
  onToggleScaleDryRun(enabled?: boolean): void;
  onTareBleScale(): Promise<void>;
  onReadBleRefractometer(dryRunSample?: boolean): Promise<number | null>;
}

const FALLBACK_COFFEE_BAG: CoffeeBag = {
  id: "bt-starter-baseline",
  coffeeId: "bt-starter-baseline",
  roaster: "BeanTelligence Studio",
  name: "House Calibration Single Origin",
  origin: "Colombia",
  species: "arabica",
  blend: false,
  roastLevel: "medium_light",
  process: "washed",
  decaf: false,
  elevationClass: "high",
  elevationM: 1850,
  bagNotes: ["Caramel", "Citrus", "Milk Chocolate"],
};

function makeToast(tone: UiToastMessage["tone"], text: string): UiToastMessage {
  return {
    id: `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    tone,
    text,
  };
}

function resolveGrinderId(requested: string): string {
  return findGrinderByNameOrId(requested)?.id ?? GRINDER_PROFILES[0]?.id ?? "timemore-s3";
}

function isXBloomMethodId(methodId: string): boolean {
  return methodId === "xbloom";
}

function resolveXBloomMethodId(): BrewMethodId {
  return ALL_BREW_METHOD_IDS.find((id) => (id as string) === "xbloom") ?? "kalita";
}

function formatXBloomNdefHex(card: XBloomRecipeCard | null): string {
  if (!card) return "";
  try {
    const bytes = encodeXBloomNfcPayload(card);
    const out: string[] = [];
    for (let i = 0; i < bytes.length; i += 1) {
      out.push((bytes[i]! & 0xff).toString(16).toUpperCase().padStart(2, "0"));
    }
    return out.join(" ");
  } catch {
    return "";
  }
}

function mapPhaseTo3dState(
  phase: XBloomMachinePhase,
): "IDLE" | "GRINDING" | "HEATING" | "POUR" | "PAUSED" | "DONE" {
  switch (phase) {
    case "grinding":
      return "GRINDING";
    case "heating":
      return "HEATING";
    case "pouring":
      return "POUR";
    case "paused":
      return "PAUSED";
    case "complete":
      return "DONE";
    default:
      return "IDLE";
  }
}

type ScopedOmniCalibration = OmniParticleCalibration & { grinderId?: string };

function resolveEffectiveOmniCalibration(
  workspace: AppState["workspace"],
  grinderId: string,
): ScopedOmniCalibration | undefined {
  const raw = workspace.prefs.gear.omniCalibration as ScopedOmniCalibration | undefined;
  if (!raw) return undefined;
  const bleOwner =
    typeof workspace.prefs.gear.ble?.["omniGrinderKey"] === "string" &&
    workspace.prefs.gear.ble["omniGrinderKey"].trim()
      ? workspace.prefs.gear.ble["omniGrinderKey"].trim()
      : undefined;
  const ownerRaw =
    (typeof raw.grinderId === "string" && raw.grinderId.trim() ? raw.grinderId.trim() : undefined) ??
    bleOwner;
  if (ownerRaw) {
    const ownerResolved = findGrinderByNameOrId(ownerRaw)?.id ?? ownerRaw;
    return ownerResolved === grinderId ? { ...raw, grinderId: ownerResolved } : undefined;
  }
  // Never let an unscoped legacy standalone calibration leak onto xBloom's built-in Omni grinder
  if (grinderId === "xbloom-omni") return undefined;
  return raw;
}

function sanitizeXBloomCardForHardware(
  card: XBloomRecipeCard,
  altitudeFt = 0,
): XBloomRecipeCard {
  const model: XBloomModelId = card.model === "original" ? "original" : "studio";
  const cupType =
    card.cupType === "xpod" || card.cupType === "other" || card.cupType === "omni_dripper_2"
      ? card.cupType
      : "omni_dripper_2";
  const limits = XBLOOM_CUP_DOSE_LIMITS_G[cupType];
  const doseG = Math.max(limits.minG, Math.min(limits.maxG, Math.round(card.doseG || limits.defaultG)));
  const maxStep = model === "original" ? 30 : 80;
  const grindSize = card.useBuiltInGrinder
    ? Math.max(1, Math.min(maxStep, Math.round(card.grindSize ?? (model === "original" ? 15 : 58))))
    : null;
  const rpm = model === "original" ? 90 : snapXBloomRpm(card.rpm || 90);
  const lockAgitationOff = cupType === "other";

  // BT-141: Delegate altitude boiling-point cap to Core's canonical `clampXBloomCardToAltitude`
  const safeAltFt = Number.isFinite(altitudeFt) ? Math.max(0, altitudeFt) : 0;
  const boilPointC = boilingPointAtAltitudeC(safeAltFt * 0.3048);

  const pours = (card.pours.length > 0 ? card.pours : []).map((p, idx) => {
    const volumeMl = Math.max(1, Math.min(500, Math.round(p.volumeMl || 50)));
    const agitation = lockAgitationOff ? ("none" as const) : p.agitation;
    const hardwareAgitationMask: 0 | 1 | 2 | 3 =
      agitation === "before" ? 1 : agitation === "after" ? 2 : agitation === "both" ? 3 : 0;
    const flowRateMlPerS =
      model === "original"
        ? 3.5
        : Math.round(Math.max(3.0, Math.min(3.5, p.flowRateMlPerS || 3.2)) * 10) / 10;
    const pauseS = Math.max(0, Math.min(300, Math.round(p.pauseS || 0)));

    return {
      ...p,
      pourNumber: idx + 1,
      volumeMl,
      flowRateMlPerS,
      pauseS,
      agitation,
      hardwareAgitationMask,
      firmwareSubPacketsMl: splitVolumeIntoFirmwareSubPackets(volumeMl),
    };
  });

  const totalWaterMl = pours.reduce((sum, p) => sum + p.volumeMl, 0);
  const carafeIceG = Math.max(0, Math.round(card.carafeIceG || 0));
  const ratio = Math.round(((totalWaterMl + carafeIceG) / Math.max(1, doseG)) * 10) / 10;

  return clampXBloomCardToAltitude(
    {
      ...card,
      model,
      cupType,
      doseG,
      totalWaterMl,
      carafeIceG,
      ratio,
      grindSize,
      rpm,
      pours,
    },
    boilPointC,
  );
}

function buildAltitudeAwareXBloomRecipe(
  card: XBloomRecipeCard,
  coffee: Partial<CoffeeBag>,
  tempUnit: TempUnit,
  methodOverride: BrewMethodId,
  altitudeFt: number,
): BrewRecipe {
  const safeAltFt = Number.isFinite(altitudeFt) ? Math.max(0, altitudeFt) : 0;
  const boilC = boilingPointAtAltitudeC(safeAltFt * 0.3048);
  const boilF = Math.round(((boilC * 9) / 5 + 32) * 10) / 10;
  const clampedCard = sanitizeXBloomCardForHardware(card, safeAltFt);
  const built = buildBrewRecipeFromXBloomCard(clampedCard, coffee, tempUnit, {
    methodOverride,
  });
  const capped =
    built.wasBoilCapped ||
    clampedCard.notes.some((n) => n.startsWith("Altitude boiling cap:"));
  return {
    ...built,
    altitudeBoilCapC: Math.round(boilC * 10) / 10,
    altitudeBoilCapF: boilF,
    wasBoilCapped: capped,
  };
}

function isUserCancelledError(err: unknown): boolean {
  if (!err) return false;
  const name = err instanceof Error ? err.name : String((err as { name?: unknown }).name ?? "");
  const message = err instanceof Error ? err.message : String(err);
  return (
    name === "NotFoundError" ||
    name === "AbortError" ||
    /user cancelled|cancelled|no device selected/i.test(message)
  );
}

function computeRecipeForState(
  state: Readonly<AppState>,
  overrides?: {
    coffeeId?: string | null;
    methodId?: BrewMethodId;
    techniqueId?: BrewTechniqueId;
    grinderId?: string;
    filterMedium?: ActiveFilterMedium | null;
    targetWaterG?: number;
    altitudeFt?: number;
    waterProfileKey?: WaterProfileKey;
    manualRatio?: number | null;
    manualDoseG?: number | null;
    pulse46?: Pulse46Options;
    iceSharePct?: number;
    ratioDelta?: number;
    dialInOverride?: PersistedDialInOverride | null;
  },
): { coffee: CoffeeBag; rawRecipe: BrewRecipe; recipe: BrewRecipe } {
  const coffeeId = overrides?.coffeeId !== undefined ? overrides.coffeeId : state.activeCoffeeId;
  const methodId = overrides?.methodId ?? state.activeMethodId;
  const requestedTech = overrides?.techniqueId ?? state.activeTechniqueId;
  const techniqueId: BrewTechniqueId = isTechniqueCompatible(methodId, requestedTech)
    ? requestedTech
    : "standard";
  const grinderId = resolveGrinderId(overrides?.grinderId ?? state.activeGrinderId);
  const filterMedium =
    overrides?.filterMedium !== undefined ? overrides.filterMedium : state.activeFilterMedium;
  const targetWaterG = overrides?.targetWaterG ?? state.targetWaterG;
  const altitudeFt = overrides?.altitudeFt ?? state.altitudeFt;
  const waterProfileKey = overrides?.waterProfileKey ?? state.waterProfileKey;
  const manualRatio =
    overrides?.manualRatio !== undefined ? overrides.manualRatio : state.manualRatio;
  const manualDoseG =
    overrides?.manualDoseG !== undefined ? overrides.manualDoseG : state.manualDoseG;
  const pulse46 = overrides?.pulse46 ?? state.pulse46;
  const iceSharePct = overrides?.iceSharePct ?? state.iceSharePct;

  const coffee =
    state.workspace.coffees.find((c) => c.id === coffeeId || c.coffeeId === coffeeId) ??
    state.workspace.coffees[0] ??
    FALLBACK_COFFEE_BAG;

  const baseSpec = BREW_METHODS[methodId];
  const dialOverride = overrides?.dialInOverride ?? null;
  const combinedRatioDelta = (overrides?.ratioDelta ?? 0) + (dialOverride?.ratioDelta ?? 0);

  const baseRequest: BrewRecipeRequest & { filterMedium?: ActiveFilterMedium } = {
    coffee,
    methodId,
    techniqueId,
    grinderId,
    grinderCalibration: state.workspace.prefs.calibrations[grinderId],
    omniCalibration: resolveEffectiveOmniCalibration(state.workspace, grinderId),
    ...(filterMedium ? { filterMedium } : {}),
    targetWaterG: targetWaterG > 0 ? targetWaterG : baseSpec.defaultWaterG,
    targetDoseG: manualDoseG ?? undefined,
    targetRatio: manualRatio ?? undefined,
    altitudeFt,
    waterProfile: getWaterProfile(waterProfileKey),
    brewerMaterial: state.workspace.prefs.gear.brewerMaterial,
    preheat: state.workspace.prefs.gear.preheat,
    immersionBasis: state.workspace.prefs.immersionBasis,
    pulse46,
    iceSharePct,
    history: state.workspace.tastings,
    experienceLevel: state.experienceLevel,
  };

  let rawRecipe = synthesizeBrewRecipe(baseRequest);
  if (combinedRatioDelta !== 0) {
    // Anchor dial-in ratio deltas to the roast/cultivar-adapted base ratio (NOT flat method defaultRatio!)
    // so Light Roast (+0.4 sour) lengthens 16.6 -> 17.0 instead of regressing to 16.0 + 0.4 = 16.4!
    const anchoredBaseRatio = manualRatio ?? rawRecipe.ratio;
    const adjustedRatio = Math.max(
      baseSpec.minRatio,
      Math.min(baseSpec.maxRatio, Number((anchoredBaseRatio + combinedRatioDelta).toFixed(2))),
    );
    rawRecipe = synthesizeBrewRecipe({
      ...baseRequest,
      targetRatio: adjustedRatio,
    });
  }

  if (!dialOverride) {
    return { coffee, rawRecipe, recipe: rawRecipe };
  }

  const adjusted = applyRecipeDialInDeltas(
    rawRecipe,
    dialOverride,
    state.workspace.prefs.calibrations[grinderId],
  );
  // BT-051: Sync green dial-in banner summary to the newly applied adjustment (never stuck on stale tasting)
  const dialAdvice = diagnoseBrew(dialOverride.symptom, rawRecipe, {
    methodId,
    techniqueId,
  });
  const recipe: BrewRecipe = {
    ...adjusted,
    adaptedFromHistory: {
      applied: true,
      source: "same_coffee_dial",
      basedOnCount: Math.max(1, rawRecipe.adaptedFromHistory.basedOnCount),
      tempDeltaF: dialOverride.tempDeltaF,
      grindDeltaUm: dialOverride.grindDeltaUm,
      ratioDelta: dialOverride.ratioDelta,
      summary: `Dialed in for "${dialAdvice.symptomLabel}": ${dialAdvice.plainSummary}`,
      confidence01: Math.max(0.85, rawRecipe.adaptedFromHistory.confidence01),
    },
  };

  return { coffee, rawRecipe, recipe };
}

function buildTastingFromSubmission(
  submission: UiCuppingSubmission,
  coffee: CoffeeBag,
  recipe: BrewRecipe | null,
  elapsedS: number,
  priorAttemptCount: number,
): TastingRecord {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const id = `taste_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const baseCva = submission.cva ?? {};
  const cvaPayload = {
    fragrance: baseCva.fragrance,
    aroma: baseCva.aroma,
    fragranceAroma: baseCva.fragranceAroma,
    flavor: baseCva.flavor,
    aftertaste: baseCva.aftertaste,
    acidity: baseCva.acidity,
    sweetness: baseCva.sweetness,
    body: baseCva.body,
    balance: baseCva.balance,
    overall: baseCva.overall,
    uniformity: baseCva.uniformity,
    cleanCup: baseCva.cleanCup,
    taintCups: baseCva.taintCups,
    faultCups: baseCva.faultCups,
    defectDeduction: baseCva.defectDeduction,
    defectType: baseCva.defectType,
    defectNotes: baseCva.defectNotes,
    cooling: submission.cooling ?? baseCva.cooling,
    flavorWords: baseCva.flavorWords ?? {
      fragranceAroma: [],
      flavor: [...submission.flavorsLiked],
      aftertaste: [],
      acidity: [],
      body: [],
    },
    sectionNotes: baseCva.sectionNotes ?? {},
    aromaVials: baseCva.aromaVials ?? [],
    aromaKit: baseCva.aromaKit ?? [],
  };

  const cvaCalc = submission.scoreKind === "cva_affective" ? computeCvaTotal(cvaPayload) : null;
  const totalScore = cvaCalc ? cvaCalc.totalScore : baseCva.totalScore;
  const methodId = recipe?.methodId ?? "v60";

  return {
    id,
    coffeeId: coffee.coffeeId,
    schemaVersion: "6",
    savedAt: now,
    cuppingDate: today,
    mode: submission.scoreKind === "cva_affective" ? "cva" : "quick",
    scoreKind: submission.scoreKind,
    coffee: {
      roaster: coffee.roaster,
      coffeeName: coffee.name,
      origin: coffee.origin,
      ...(coffee.region ? { region: coffee.region } : {}),
      process: coffee.process,
      processRaw: coffee.process,
      roastLevel: coffee.roastLevel,
      roastLevelRaw: coffee.roastLevel,
      elevationClass: coffee.elevationClass,
      elevationClassRaw: coffee.elevationClass,
      elevationM: coffee.elevationM,
      roastDate: coffee.roastDate,
      varietal: coffee.varietal,
      bagNotesRaw: coffee.bagNotesRaw ?? coffee.bagNotes.join(", "),
      decaf: coffee.decaf,
      decafProcess: coffee.decafProcess,
      blend: coffee.blend,
      species: coffee.species,
    },
    brew: {
      methodId,
      methodRaw: BREW_METHODS[methodId].name,
      techniqueId: recipe?.techniqueId ?? "standard",
      attempt: priorAttemptCount + 1,
      doseG: recipe?.doseG,
      waterG: recipe?.waterG,
      ratio: recipe?.ratio,
      ratioRecommended: recipe?.ratio,
      tempF: recipe?.tempF,
      tempC: recipe?.tempC,
      tempRecommendedF: recipe?.tempF,
      grindTargetUm: recipe?.grindUm,
      grindSetting: recipe?.grinderSettingLabel,
      grinderName: recipe?.grinderName,
      targetTimeS: recipe?.totalTimeS,
      actualTimeS: elapsedS > 0 ? Math.round(elapsedS) : recipe?.totalTimeS,
      outG: recipe?.expectedYieldG,
      tdsPct: submission.measuredTdsPct ?? recipe?.predictedTdsPct,
      eyPct: submission.measuredEyPct ?? recipe?.predictedEyPct,
      eyModelPct: recipe?.predictedEyPct,
      eyTotalPct: recipe?.predictedEyTotalWaterPct,
    },
    quick: {
      ratingStars: submission.ratingStars,
      makeAgain: submission.makeAgain,
      smell: submission.quickAreas.smell,
      taste: submission.quickAreas.taste,
      aftertaste: submission.quickAreas.aftertaste,
      acidity: submission.quickAreas.acidity,
      sweetness: submission.quickAreas.sweetness,
      body: submission.quickAreas.body,
      flavorsLiked: [...submission.flavorsLiked],
      flavorsNotLiked: [...submission.flavorsNotLiked],
      symptom: submission.symptom,
    },
    cva: {
      ...cvaPayload,
      totalScore,
    },
    dialIn: {
      symptom: submission.symptom,
      locked: submission.symptom === "great" && submission.ratingStars >= 4.5,
    },
    generalNotes: submission.generalNotes,
    rawExtra: {},
  };
}

export function buildUiViewModel(
  state: Readonly<AppState>,
  workspace: WorkspaceController,
): ExtendedUiViewModel {
  const resolvedGrinder = resolveGrinderId(state.activeGrinderId);
  const activeCoffee =
    state.workspace.coffees.find((c) => c.id === state.activeCoffeeId || c.coffeeId === state.activeCoffeeId) ??
    state.workspace.coffees[0] ??
    null;

  const dialInTrail = activeCoffee
    ? buildDialInTrail(state.workspace.tastings, activeCoffee)
    : [];
  const shopHomePlace = workspace.getShopHomePlace();
  const tasteAnalytics = workspace.getTasteAnalytics(
    state.tasteAnalyticsFilter,
    activeCoffee?.id ?? state.activeCoffeeId,
  );
  const hw = state.hardwareUi;
  const boundCards = Object.values(workspace.getXBloomCardVault());
  const effectiveDryRun = hw.xbloomDryRunActive && hw.xbloomConnectionState !== "connected";
  const hardwareSnapshot: UiHardwareSnapshot = {
    webBluetoothSupported: state.bleSupported,
    webNfcSupported: state.nfcSupported,
    xbloomConnectionState: hw.xbloomConnectionState,
    xbloomDeviceName:
      hw.xbloomConnectionState === "connected"
        ? hw.xbloomDeviceName || "xBloom Studio"
        : effectiveDryRun
          ? "xBloom Studio (Dry-Run Bench)"
          : hw.xbloomDeviceName,
    xbloomDryRunActive: effectiveDryRun,
    xbloomMachinePhase: effectiveDryRun ? hw.xbloomDryRunPhase : hw.xbloomMachinePhase,
    xbloomLiveTempC: effectiveDryRun ? hw.xbloomDryRunTempC : hw.xbloomLiveTempC,
    xbloomLiveWeightG: effectiveDryRun ? hw.xbloomDryRunWeightG : hw.xbloomLiveWeightG,
    xbloomActivePourStep: effectiveDryRun ? hw.xbloomDryRunPourStep : hw.xbloomActivePourStep,
    lastScannedNfcUid: hw.lastScannedNfcUid,
    boundCardCount: boundCards.length,
    boundCards,
    builtinReferenceCards: BUILTIN_XBLOOM_REFERENCE_CARDS,
    activeXBloomCard: hw.activeXBloomCard,
    activeCardNdefHex: formatXBloomNdefHex(hw.activeXBloomCard),
    diagnosticLog: hw.diagnosticLog,
    lastHardwareNotice: hw.lastHardwareNotice,
    scaleConnected: hw.scaleConnected,
    scaleDryRunActive: hw.scaleDryRunActive && !hw.scaleConnected,
    scaleDeviceName: hw.scaleConnected
      ? hw.scaleDeviceName || "BLE Scale"
      : hw.scaleDryRunActive
        ? "Bench Scale (Dry-Run)"
        : hw.scaleDeviceName,
    liveScaleWeightG: hw.liveScaleWeightG,
    liveScaleFlowGps: hw.liveScaleFlowGps,
    refractometerConnected: hw.refractometerConnected,
    lastMeasuredTdsPct: hw.lastMeasuredTdsPct,
    lastRefractometerTempC: hw.lastRefractometerTempC,
  };

  const activeBagPalette = classifyBagFlavorPalette(activeCoffee);
  const shelfBags = buildShelfBagCards({
    coffees: state.workspace.coffees,
    tastings: state.workspace.tastings,
    activeCoffeeId: state.activeCoffeeId,
    tempUnit: state.tempUnit,
    overrides: workspace.getBagShelfOverrides(),
  });
  const usualCafeOrders = buildUsualCafeOrders(state.workspace.shopDrinks, 4);
  const stallRescuePlan =
    state.stallRescueActive && state.activeRecipe
      ? buildMidBrewStallRescuePlan(state.activeRecipe, state.timer.elapsedS, state.tempUnit)
      : null;
  const enrichedScene3d: Scene3DState = {
    ...state.scene3d,
    activeBagAccentHex: activeBagPalette.spineAccentHex ?? null,
    stallRescueActive: state.stallRescueActive,
  };

  return {
    route: state.route,
    experienceLevel: state.experienceLevel,
    tempUnit: state.tempUnit,
    soundMode: state.soundMode,
    statusMessage: state.statusMessage,
    toast: state.toast,
    homeGreetingLine: buildHomeGreetingLine(state.workspace.coffees, state.activeCoffeeId),
    dialInTrail,
    shopDrinks: state.workspace.shopDrinks,
    priceBags: state.workspace.priceBags,
    shopHomePlace,
    tasteAnalytics,
    tasteAnalyticsFilter: state.tasteAnalyticsFilter,
    hardware: hardwareSnapshot,

    coffees: state.workspace.coffees,
    tastings: state.workspace.tastings,
    counts: state.workspace.counts,
    activeCoffeeId: state.activeCoffeeId,
    editingCoffeeId: state.editingCoffeeId,

    brewMethods: BREW_METHOD_LIST,
    techniques: techniquesForMethod(state.activeMethodId),
    grinders: GRINDER_PROFILES,
    ownedBrewers: state.workspace.prefs.gear.ownedBrewers,

    activeMethodId: state.activeMethodId,
    activeTechniqueId: state.activeTechniqueId,
    activeGrinderId: resolvedGrinder,
    activeFilterMedium: state.activeFilterMedium,
    targetWaterG: state.targetWaterG,
    targetDoseG: state.manualDoseG ?? state.activeRecipe?.doseG ?? state.targetDoseG,
    altitudeFt: state.altitudeFt,
    waterProfileKey: state.waterProfileKey,
    manualRatio: state.manualRatio,
    manualDoseG: state.manualDoseG,
    ratioLocked: state.ratioLocked,
    customPourPulses: state.customPourPulses,
    learningCards: getContextualLearningCards(activeCoffee, state.activeRecipe),
    activeBagPalette,
    shelfBags,
    usualCafeOrders,
    stallRescueActive: state.stallRescueActive,
    stallRescuePlan,
    lastBagPhotoScan: state.lastBagPhotoScan,
    omniCalibration: state.workspace.prefs.gear.omniCalibration ?? null,
    buildId: getCurrentBuildId(),
    pulse46: state.pulse46,
    iceSharePct: state.iceSharePct,

    activeRecipe: state.activeRecipe,
    scene3d: enrichedScene3d,
    timer: {
      running: state.timer.status === "running",
      elapsedS: state.timer.elapsedS,
      currentStepIndex: state.timer.activeStepIndex,
      targetWaterNowG: state.timer.liveTargetWaterG,
      completed: state.timer.status === "complete",
    },

    aiGeneratedPrompt: state.aiGeneratedPrompt,
    aiParseResult: state.aiParseResult,

    selectedSymptom: state.selectedSymptom,
    dialInAdvice: state.dialInAdvice,
    nextRecipePreview: state.nextRecipePreview,
  };
}

export interface UiActionsBundle {
  readonly actions: ExtendedUiActions;
  recomputeActiveRecipe(overrides?: {
    coffeeId?: string | null;
    methodId?: BrewMethodId;
    techniqueId?: BrewTechniqueId;
    grinderId?: string;
    filterMedium?: ActiveFilterMedium | null;
    targetWaterG?: number;
    altitudeFt?: number;
    waterProfileKey?: WaterProfileKey;
    manualRatio?: number | null;
    manualDoseG?: number | null;
    pulse46?: Pulse46Options;
    iceSharePct?: number;
    customPourPulses?: readonly CustomPourPulseInput[] | null;
    statusMessage?: string;
  }): void;
  clearToast(): void;
  dispose(): void;
}

export function createUiActions(params: {
  store: AppStore<AppState>;
  router: AppRouter;
  persistence: PersistenceAdapter;
  workspace: WorkspaceController;
  timer: BrewTimerController;
  stage3d: Stage3DBridge;
  audio: AudioCueController;
  hardware: AppHardwarePort;
  xbloom: XBloomOrchestrator;
}): UiActionsBundle {
  const { store, router, persistence, workspace, timer, stage3d, audio, hardware, xbloom } = params;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let xbloomDryRunTimer: ReturnType<typeof setInterval> | null = null;
  let scaleDryRunTimer: ReturnType<typeof setInterval> | null = null;
  let scaleDryRunTareOffsetG = 0;
  let scaleDryRunElapsedS = 0;
  let scaleDryRunPrevWeightG = 0;

  const patchHardwareUi = (partial: Partial<HardwareUiRuntimeState>): void => {
    store.setState((prev) => ({
      ...prev,
      hardwareUi: {
        ...prev.hardwareUi,
        ...partial,
      },
    }));
  };

  const syncXBloomStageReadout = (
    card: XBloomRecipeCard | null,
    phase: XBloomMachinePhase = "idle",
    tempC?: number | null,
    weightG?: number | null,
    pourStep?: number,
    explicitMachineOverride = false,
  ): void => {
    if (!card) {
      stage3d.setXBloomReadout(null);
      return;
    }
    const idx0 =
      pourStep && pourStep > 0 ? Math.min(card.pours.length - 1, pourStep - 1) : 0;
    const activePour = card.pours[idx0];
    // BT-143B: Omit explicit machineState when neither real BLE nor Dry-Run is active
    // so local #/brew timer phases drive the 3D xBloom OLED live instead of locking to "IDLE"!
    const machineState =
      explicitMachineOverride || phase !== "idle" ? mapPhaseTo3dState(phase) : undefined;
    stage3d.setXBloomReadout({
      machineState,
      grindSize: card.useBuiltInGrinder ? card.grindSize : null,
      rpm: card.rpm,
      totalWaterMl: card.totalWaterMl,
      doseG: card.doseG,
      pourTotal: card.pours.length,
      pourNumber: pourStep && pourStep > 0 ? Math.min(card.pours.length, pourStep) : 1,
      pattern: activePour?.pattern,
      agitation: activePour?.agitation,
      tempC: tempC !== undefined && tempC !== null ? tempC : activePour?.effectiveTempC,
      weightG: weightG !== undefined && weightG !== null ? weightG : undefined,
    });
  };

  const stopXBloomDryRun = (silent = false): void => {
    if (xbloomDryRunTimer !== null) {
      clearInterval(xbloomDryRunTimer);
      xbloomDryRunTimer = null;
    }
    const prev = store.getState();
    if (!prev.hardwareUi.xbloomDryRunActive && silent) return;
    patchHardwareUi({
      xbloomDryRunActive: false,
      xbloomDryRunPhase: "idle",
      xbloomDryRunTempC: null,
      xbloomDryRunWeightG: null,
      xbloomDryRunPourStep: 0,
      ...(silent ? {} : { lastHardwareNotice: "xBloom Studio dry-run bench stopped." }),
    });
    if (isXBloomMethodId(store.getState().activeMethodId) && store.getState().hardwareUi.activeXBloomCard) {
      syncXBloomStageReadout(store.getState().hardwareUi.activeXBloomCard, "idle");
    }
  };

  const stopScaleDryRun = (silent = false): void => {
    if (scaleDryRunTimer !== null) {
      clearInterval(scaleDryRunTimer);
      scaleDryRunTimer = null;
    }
    scaleDryRunTareOffsetG = 0;
    scaleDryRunElapsedS = 0;
    scaleDryRunPrevWeightG = 0;
    if (!store.getState().hardwareUi.scaleDryRunActive && silent) return;
    patchHardwareUi({
      scaleDryRunActive: false,
      liveScaleFlowGps: null,
      ...(silent ? {} : { lastHardwareNotice: "Bench Scale (Dry-Run) stopped." }),
    });
  };

  const upsertCoffeeFromXBloomImport = (
    bagHint: Partial<CoffeeBag>,
    fallbackTitle: string,
  ): { coffeeId: string; bag: CoffeeBag; nextWorkspace: AppState["workspace"] } => {
    const cleanName = (bagHint.name || fallbackTitle || "xBloom Imported Coffee").trim();
    const cleanRoaster = (bagHint.roaster || "xBloom Roaster").trim();
    const currentCoffees = workspace.getWorkspace().coffees;
    const existing = currentCoffees.find(
      (c) =>
        c.name.trim().toLowerCase() === cleanName.toLowerCase() &&
        c.roaster.trim().toLowerCase() === cleanRoaster.toLowerCase(),
    );
    if (existing) {
      return {
        coffeeId: existing.id,
        bag: existing,
        nextWorkspace: workspace.getWorkspace(),
      };
    }

    const newBag: Omit<CoffeeBag, "id" | "coffeeId"> = {
      roaster: cleanRoaster,
      name: cleanName,
      origin: (bagHint.origin || "Single Origin").trim(),
      ...(bagHint.region ? { region: bagHint.region } : {}),
      ...(bagHint.varietal ? { varietal: bagHint.varietal } : {}),
      species: bagHint.species ?? "arabica",
      blend: bagHint.blend ?? false,
      roastLevel: bagHint.roastLevel ?? "light",
      process: bagHint.process ?? "washed",
      decaf: bagHint.decaf ?? false,
      ...(bagHint.decafProcess ? { decafProcess: bagHint.decafProcess } : {}),
      elevationClass: bagHint.elevationClass ?? "high",
      ...(bagHint.elevationM ? { elevationM: bagHint.elevationM } : {}),
      ...(bagHint.roastDate ? { roastDate: bagHint.roastDate } : {}),
      ...(bagHint.bagWeightG ? { bagWeightG: bagHint.bagWeightG } : {}),
      ...(bagHint.price ? { price: bagHint.price } : {}),
      ...(bagHint.currency ? { currency: bagHint.currency } : {}),
      bagNotes: bagHint.bagNotes?.length ? [...bagHint.bagNotes] : ["Clean", "Sweet"],
    };
    const nextWorkspace = workspace.addCoffeeBag(newBag);
    const created =
      nextWorkspace.coffees.find(
        (c) =>
          c.name.trim().toLowerCase() === cleanName.toLowerCase() &&
          c.roaster.trim().toLowerCase() === cleanRoaster.toLowerCase(),
      ) ?? nextWorkspace.coffees[0]!;
    return { coffeeId: created.id, bag: created, nextWorkspace };
  };

  const armXBloomCardInWorkspace = (
    rawCard: XBloomRecipeCard,
    coffeeHint: Partial<CoffeeBag>,
    notice: string,
    switchToXBloom = true,
  ): void => {
    const prev = store.getState();
    const card = sanitizeXBloomCardForHardware(rawCard, prev.altitudeFt);
    let activeCoffeeId = prev.activeCoffeeId;
    let activeCoffee =
      prev.workspace.coffees.find((c) => c.id === activeCoffeeId || c.coffeeId === activeCoffeeId) ??
      prev.workspace.coffees[0] ??
      FALLBACK_COFFEE_BAG;
    let nextWorkspace = prev.workspace;

    if (switchToXBloom) {
      const preservedStandalone =
        prev.activeGrinderId !== "xbloom-omni"
          ? prev.activeGrinderId
          : prev.lastStandaloneGrinderId;
      const upserted = upsertCoffeeFromXBloomImport(coffeeHint, card.title);
      activeCoffeeId = upserted.coffeeId;
      activeCoffee = upserted.bag;
      nextWorkspace = upserted.nextWorkspace;

      const xbloomMethodId = resolveXBloomMethodId();
      const omniGrinder = GRINDER_PROFILES.find((g) => g.id === "xbloom-omni");
      if (omniGrinder) {
        nextWorkspace = workspace.updatePreferences({
          gear: {
            ...nextWorkspace.prefs.gear,
            grinderKey: omniGrinder.id,
            grinderName: omniGrinder.name,
            grinderType: omniGrinder.burrType,
          },
        });
      }
      workspace.updateSessionMeta({
        activeCoffeeId,
        activeMethodId: xbloomMethodId,
        activeGrinderId: "xbloom-omni",
        lastStandaloneGrinderId: preservedStandalone,
        targetWaterG: card.totalWaterMl,
        manualDoseG: card.doseG,
        manualRatio: card.ratio,
      });

      const recipe = buildAltitudeAwareXBloomRecipe(
        card,
        activeCoffee,
        prev.tempUnit,
        xbloomMethodId,
        prev.altitudeFt,
      );
      timer.setPlan(createPlanFromRecipe(recipe, activeCoffee.roastLevel), prev.scene3d.reducedMotion);
      const latestTimer = timer.getSnapshot();
      const bagAccentHex = classifyBagFlavorPalette(activeCoffee).spineAccentHex ?? null;
      const enrichedScene: Scene3DState = {
        ...latestTimer.scene3d,
        activeBagAccentHex: bagAccentHex,
        stallRescueActive: false,
      };
      xbloom.setActiveCard(card, false);
      syncXBloomStageReadout(card, "idle");

      store.setState((s) => ({
        ...s,
        workspace: nextWorkspace,
        activeCoffeeId,
        activeMethodId: xbloomMethodId,
        activeTechniqueId: "standard",
        activeGrinderId: "xbloom-omni",
        lastStandaloneGrinderId: preservedStandalone,
        targetWaterG: card.totalWaterMl,
        targetDoseG: card.doseG,
        manualDoseG: card.doseG,
        manualRatio: card.ratio,
        customPourPulses: null,
        stallRescueActive: false,
        activeRecipe: recipe,
        timer: latestTimer,
        scene3d: enrichedScene,
        hardwareUi: {
          ...s.hardwareUi,
          xbloomModel: card.model,
          activeXBloomCard: card,
          xbloomCardUserEdited: true,
          lastHardwareNotice: notice,
        },
        statusMessage: notice,
        toast: pushToast("matcha", notice),
      }));
      stage3d.updateState(enrichedScene);
      stage3d.setScaleReadout(latestTimer.liveTargetWaterG, latestTimer.elapsedS);
      return;
    }

    xbloom.setActiveCard(card, false);
    patchHardwareUi({
      xbloomModel: card.model,
      activeXBloomCard: card,
      lastHardwareNotice: notice,
    });
  };

  const clearToast = (): void => {
    if (toastTimer !== null) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    if (store.getState().toast !== null) {
      store.setState({ toast: null });
    }
  };

  const pushToast = (tone: UiToastMessage["tone"], text: string): UiToastMessage => {
    if (toastTimer !== null) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    const toast = makeToast(tone, text);
    toastTimer = setTimeout(() => {
      toastTimer = null;
      if (store.getState().toast?.id === toast.id) {
        store.setState({ toast: null });
      }
    }, 3500);
    return toast;
  };

  const recomputeActiveRecipe: UiActionsBundle["recomputeActiveRecipe"] = (overrides) => {
    const prev = store.getState();
    const resolvedCoffeeId =
      overrides?.coffeeId !== undefined
        ? overrides.coffeeId
        : prev.activeCoffeeId ?? prev.workspace.coffees[0]?.id ?? null;
    const nextMethodId = overrides?.methodId ?? prev.activeMethodId;
    const coffeeChanged = resolvedCoffeeId !== prev.activeCoffeeId;
    const methodChanged = nextMethodId !== prev.activeMethodId;
    const persistedDialOverride = workspace.getDialInOverride(resolvedCoffeeId);
    const computed = computeRecipeForState(prev, {
      ...overrides,
      coffeeId: resolvedCoffeeId,
      dialInOverride: persistedDialOverride,
    });
    const coffee = computed.coffee;
    let recipe = computed.recipe;
    const techniqueChanged = recipe.techniqueId !== prev.activeTechniqueId;
    const nextCustomPulses: readonly CustomPourPulseInput[] | null =
      overrides?.customPourPulses !== undefined
        ? overrides.customPourPulses && overrides.customPourPulses.length > 0
          ? overrides.customPourPulses.map((p) => ({ ...p }))
          : null
        : coffeeChanged || methodChanged || techniqueChanged || isXBloomMethodId(nextMethodId)
          ? null
          : prev.customPourPulses;
    let nextActiveCard = prev.hardwareUi.activeXBloomCard;
    let nextCardUserEdited = prev.hardwareUi.xbloomCardUserEdited;

    if (isXBloomMethodId(nextMethodId)) {
      const targetTech = computed.recipe.techniqueId;
      const effectiveAltFt = overrides?.altitudeFt ?? prev.altitudeFt;
      if (
        nextCardUserEdited &&
        nextActiveCard &&
        !coffeeChanged &&
        !methodChanged &&
        overrides?.techniqueId === undefined &&
        overrides?.targetWaterG === undefined &&
        overrides?.manualDoseG === undefined &&
        overrides?.manualRatio === undefined
      ) {
        nextActiveCard = sanitizeXBloomCardForHardware(nextActiveCard, effectiveAltFt);
        const built = buildAltitudeAwareXBloomRecipe(
          nextActiveCard,
          coffee,
          prev.tempUnit,
          nextMethodId,
          effectiveAltFt,
        );
        recipe = { ...built, techniqueId: targetTech };
      } else {
        nextCardUserEdited = false;
        nextActiveCard = sanitizeXBloomCardForHardware(
          synthesizeXBloomCardFromRecipe(recipe, coffee, {
            model: prev.hardwareUi.xbloomModel,
            altitudeFt: effectiveAltFt,
          }),
          effectiveAltFt,
        );
        const built = buildAltitudeAwareXBloomRecipe(
          nextActiveCard,
          coffee,
          prev.tempUnit,
          nextMethodId,
          effectiveAltFt,
        );
        recipe = { ...built, techniqueId: targetTech };
      }
      xbloom.setActiveCard(nextActiveCard, false);
      syncXBloomStageReadout(
        nextActiveCard,
        prev.hardwareUi.xbloomDryRunActive
          ? prev.hardwareUi.xbloomDryRunPhase
          : prev.hardwareUi.xbloomMachinePhase,
      );
    } else {
      if (methodChanged) {
        stopXBloomDryRun(true);
        nextCardUserEdited = false;
        stage3d.setXBloomReadout(null);
      }
      if (nextCustomPulses && nextCustomPulses.length > 0) {
        recipe = applyCustomPourPulses(recipe, nextCustomPulses, prev.tempUnit);
      }
    }

    timer.setPlan(createPlanFromRecipe(recipe, coffee.roastLevel), prev.scene3d.reducedMotion);
    const latestTimer = timer.getSnapshot();
    const nextStallRescueActive =
      coffeeChanged || methodChanged ? false : prev.stallRescueActive;
    const bagAccentHex = classifyBagFlavorPalette(coffee).spineAccentHex ?? null;
    const enrichedScene: Scene3DState = {
      ...latestTimer.scene3d,
      activeBagAccentHex: bagAccentHex,
      stallRescueActive: nextStallRescueActive,
    };

    const restoredSymptom = persistedDialOverride?.symptom ?? prev.selectedSymptom;
    const restoredAdvice = persistedDialOverride
      ? diagnoseBrew(persistedDialOverride.symptom, recipe, {
          methodId: recipe.methodId,
          techniqueId: recipe.techniqueId,
        })
      : prev.dialInAdvice;

    store.setState({
      activeCoffeeId: resolvedCoffeeId,
      activeMethodId: recipe.methodId,
      activeTechniqueId: recipe.techniqueId,
      activeGrinderId: recipe.grinderId,
      activeFilterMedium:
        overrides?.filterMedium !== undefined ? overrides.filterMedium : prev.activeFilterMedium,
      targetWaterG: recipe.waterG,
      targetDoseG:
        overrides?.manualDoseG !== undefined
          ? (overrides.manualDoseG ?? recipe.doseG)
          : (prev.manualDoseG ?? recipe.doseG),
      altitudeFt: overrides?.altitudeFt ?? prev.altitudeFt,
      waterProfileKey: overrides?.waterProfileKey ?? prev.waterProfileKey,
      manualRatio:
        overrides?.manualRatio !== undefined ? overrides.manualRatio : prev.manualRatio,
      manualDoseG:
        overrides?.manualDoseG !== undefined ? overrides.manualDoseG : prev.manualDoseG,
      pulse46: overrides?.pulse46 ?? prev.pulse46,
      iceSharePct: overrides?.iceSharePct ?? prev.iceSharePct,
      customPourPulses: nextCustomPulses,
      stallRescueActive: nextStallRescueActive,
      selectedSymptom: persistedDialOverride ? restoredSymptom : prev.selectedSymptom,
      dialInAdvice: persistedDialOverride ? restoredAdvice : prev.dialInAdvice,
      activeRecipe: recipe,
      timer: latestTimer,
      scene3d: enrichedScene,
      hardwareUi: {
        ...prev.hardwareUi,
        activeXBloomCard: nextActiveCard,
        xbloomCardUserEdited: nextCardUserEdited,
      },
      ...(overrides?.statusMessage !== undefined ? { statusMessage: overrides.statusMessage } : {}),
    });
    stage3d.updateState(enrichedScene);
    stage3d.setScaleReadout(latestTimer.liveTargetWaterG, latestTimer.elapsedS);
  };

  const previewNextRecipe = (advice: DialInAdvice): BrewRecipe | null => {
    const state = store.getState();
    const base = state.activeRecipe;
    if (!base) return null;
    const existingOverride = workspace.getDialInOverride(state.activeCoffeeId);
    const { recipe } = computeRecipeForState(state, {
      ratioDelta: advice.nextBrewDeltas.ratioDelta || undefined,
      dialInOverride: existingOverride,
    });
    return applyRecipeDialInDeltas(
      recipe,
      advice.nextBrewDeltas,
      state.workspace.prefs.calibrations[recipe.grinderId],
    );
  };

  const actions: ExtendedUiActions = {
    onNavigate(route: AppRoute): void {
      clearToast();
      if (route !== "entry" && store.getState().editingCoffeeId !== null) {
        store.setState({ editingCoffeeId: null });
      }
      router.navigate(route);
    },
    onStartEditCoffee(coffeeId: string | null): void {
      clearToast();
      const trimmed = coffeeId?.trim() || null;
      if (!trimmed) {
        store.setState({ editingCoffeeId: null });
        router.navigate("entry", { editCoffeeId: null });
        return;
      }
      const match = store.getState().workspace.coffees.find(
        (c) =>
          c.id === trimmed ||
          c.coffeeId === trimmed ||
          Boolean(c.legacyCoffeeIds?.includes(trimmed)),
      );
      if (!match) {
        store.setState({ editingCoffeeId: null });
        router.navigate("entry", { editCoffeeId: null });
        return;
      }
      store.setState({
        editingCoffeeId: match.id,
        statusMessage: `Editing "${match.name}" (${formatEntryHash(match.id)}).`,
      });
      router.navigate("entry", { editCoffeeId: match.id });
    },
    onSetExperienceLevel(level: ExperienceLevel): void {
      workspace.updatePreferences({ experienceLevel: level });
      store.setState({
        experienceLevel: level,
        statusMessage: `Switched to ${level} mode.`,
      });
    },
    onSetTempUnit(unit: TempUnit): void {
      workspace.updatePreferences({ tempUnit: unit });
      store.setState({
        tempUnit: unit,
        statusMessage: `Temperature unit set to °${unit}.`,
      });
    },
    onSetSoundMode(mode: SoundMode): void {
      audio.setMode(mode);
      workspace.updatePreferences({ sound: mode });
      if (mode === "chime") {
        audio.playCue("step");
      } else if (mode === "voice") {
        audio.playCue("bloom");
      }
      store.setState({
        soundMode: mode,
        statusMessage: `Audio mode set to ${mode}.`,
      });
    },
    async onImportSaveFile(file: File): Promise<void> {
      try {
        const text = await file.text();
        const nextSnapshot = await workspace.importRawSaveText(text, file.name);
        const health = await persistence.probeHealth();
        audio.playCue("step");
        audio.playVoiceClip("save_loaded", "Save file loaded cleanly.");
        const importedAltitude =
          typeof nextSnapshot.prefs.gear.altitudeFt === "number" &&
          Number.isFinite(nextSnapshot.prefs.gear.altitudeFt)
            ? Math.max(0, Math.round(nextSnapshot.prefs.gear.altitudeFt))
            : 0;
        const importedWaterKey = getWaterProfile(nextSnapshot.prefs.gear.waterProfileKey).key;
        const importedFirstCoffeeId = nextSnapshot.coffees[0]?.id ?? null;
        // BT-064: Restore saved grinder preference immediately on save file import!
        const importedGrinderId = resolveGrinderId(
          nextSnapshot.prefs.gear.grinderKey ||
            nextSnapshot.prefs.gear.grinderName ||
            store.getState().activeGrinderId,
        );
        const nextStandaloneGrinder =
          importedGrinderId !== "xbloom-omni"
            ? importedGrinderId
            : store.getState().lastStandaloneGrinderId;
        workspace.updateSessionMeta({
          activeCoffeeId: importedFirstCoffeeId,
          activeGrinderId: importedGrinderId,
          lastStandaloneGrinderId: nextStandaloneGrinder,
        });

        store.setState({
          workspace: nextSnapshot,
          activeCoffeeId: importedFirstCoffeeId,
          editingCoffeeId: null,
          activeGrinderId: importedGrinderId,
          lastStandaloneGrinderId: nextStandaloneGrinder,
          altitudeFt: importedAltitude,
          waterProfileKey: importedWaterKey,
          persistence: health,
          experienceLevel: nextSnapshot.prefs.experienceLevel ?? store.getState().experienceLevel,
          tempUnit: nextSnapshot.prefs.tempUnit ?? store.getState().tempUnit,
          soundMode: nextSnapshot.prefs.sound ?? store.getState().soundMode,
          statusMessage: `Loaded ${file.name}: ${nextSnapshot.counts.coffeeCount} coffees, ${nextSnapshot.counts.brewCount} brews, ${nextSnapshot.counts.cafeCount} café drinks.`,
          toast: pushToast(
            "matcha",
            `Loaded ${nextSnapshot.counts.coffeeCount} coffees · ${nextSnapshot.counts.brewCount} brews`,
          ),
        });
        recomputeActiveRecipe({
          coffeeId: importedFirstCoffeeId,
          grinderId: importedGrinderId,
          altitudeFt: importedAltitude,
          waterProfileKey: importedWaterKey,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        store.setState({
          statusMessage: `Save import failed: ${message}`,
          toast: pushToast("berry", `Could not read ${file.name}: ${message}`),
        });
      }
    },
    onExportSaveFile(format: "v6_json" | "history_csv"): void {
      const result =
        format === "history_csv"
          ? workspace.downloadHistoryCsvFile()
          : workspace.downloadV6JsonFile(true);
      if (!result.ok) {
        store.setState({
          statusMessage: `Export failed for ${result.filename}.`,
          toast: pushToast("berry", `Could not start download for ${result.filename}.`),
        });
        return;
      }
      store.setState({
        statusMessage: `Downloaded ${result.filename}.`,
        toast: pushToast("matcha", `Downloaded ${result.filename}`),
      });
    },
    onSelectCoffee(coffeeId: string, nextRoute?: AppRoute): void {
      workspace.updateSessionMeta({ activeCoffeeId: coffeeId });
      const override = workspace.getDialInOverride(coffeeId);
      if (!override) {
        store.setState({
          selectedSymptom: "",
          dialInAdvice: null,
          nextRecipePreview: null,
        });
      }
      recomputeActiveRecipe({ coffeeId });
      if (nextRoute) {
        clearToast();
        router.navigate(nextRoute);
      }
    },
    onSaveCoffee(bag: CoffeeBag, startBrewAfter = false): void {
      // BT-034: Validate before persisting or navigating
      const check = validateCoffeeBag(bag);
      if (!check.valid) {
        const msg = check.issues.map((i) => i.message).join(" ");
        store.setState({
          statusMessage: `Cannot save coffee: ${msg}`,
          toast: pushToast("berry", msg),
        });
        return;
      }
      const nextWorkspace = workspace.addCoffeeBag(bag);
      const savedId =
        nextWorkspace.coffees.find((c) => c.id === bag.id || c.coffeeId === bag.coffeeId)?.id ??
        nextWorkspace.coffees[0]?.id ??
        bag.id;
      workspace.updateSessionMeta({ activeCoffeeId: savedId });
      audio.playCue("step");
      // BT-035: 'Save & Pick Brewer' / 'Save & Make Coffee' (true) routes to 'gear' (NOT skipping straight to 'brew')!
      // 'Save to Shelf' / 'Save to My Coffees' (false) saves persistently & returns cleanly to 'home'.
      router.navigate(startBrewAfter ? "gear" : "home");
      store.setState({
        workspace: nextWorkspace,
        activeCoffeeId: savedId,
        editingCoffeeId: null,
        selectedSymptom: "",
        dialInAdvice: null,
        nextRecipePreview: null,
        statusMessage: `Saved "${bag.name}" to your coffee list.`,
        toast: pushToast("matcha", `Saved ${bag.name}`),
      });
      recomputeActiveRecipe({ coffeeId: savedId });
    },
    onUpdateCoffee(bag: CoffeeBag): void {
      // BT-034: Validate before persisting edits
      const check = validateCoffeeBag(bag);
      if (!check.valid) {
        const msg = check.issues.map((i) => i.message).join(" ");
        store.setState({
          statusMessage: `Cannot update coffee: ${msg}`,
          toast: pushToast("berry", msg),
        });
        return;
      }
      const nextWorkspace = workspace.updateCoffeeBag(bag);
      workspace.updateSessionMeta({ activeCoffeeId: bag.id });
      store.setState({
        workspace: nextWorkspace,
        activeCoffeeId: bag.id,
        statusMessage: `Updated "${bag.name}".`,
        toast: pushToast("matcha", `Updated ${bag.name}`),
      });
      recomputeActiveRecipe({ coffeeId: bag.id });
    },
    onToggleBagFinished(coffeeId: string): void {
      const nextWorkspace = workspace.toggleBagFinished(coffeeId);
      const updated = nextWorkspace.coffees.find((c) => c.id === coffeeId || c.coffeeId === coffeeId);
      const label = updated?.finished ? "Marked bag finished." : "Moved bag back to active counter.";
      store.setState({
        workspace: nextWorkspace,
        statusMessage: label,
        toast: pushToast("cobalt", updated ? `${updated.name}: ${updated.finished ? "Finished" : "Active"}` : label),
      });
    },
    onQuickRepeatBrewFromHome(coffeeId?: string): void {
      clearToast();
      const state = store.getState();
      const coffees = state.workspace.coffees;
      if (coffees.length === 0) {
        router.navigate("entry");
        store.setState({
          statusMessage: "Add a coffee bag to start your first brew.",
          toast: pushToast("cobalt", "Add your first coffee bag to start brewing"),
        });
        return;
      }

      const targetBag =
        (coffeeId
          ? coffees.find((c) => c.id === coffeeId || c.coffeeId === coffeeId)
          : undefined) ??
        (state.activeCoffeeId
          ? coffees.find((c) => c.id === state.activeCoffeeId || c.coffeeId === state.activeCoffeeId)
          : undefined) ??
        coffees.find((c) => !c.finished) ??
        coffees[0]!;

      if (targetBag.id !== state.activeCoffeeId) {
        workspace.updateSessionMeta({ activeCoffeeId: targetBag.id });
        const override = workspace.getDialInOverride(targetBag.id);
        if (!override) {
          store.setState({
            selectedSymptom: "",
            dialInAdvice: null,
            nextRecipePreview: null,
          });
        }
        recomputeActiveRecipe({ coffeeId: targetBag.id });
      }
      if (timer.getSnapshot().status === "complete") {
        timer.reset();
      }
      audio.playCue("step");
      router.navigate("brew");
    },
    onSetBagStorageStatus(coffeeId: string, status: ShelfStorageStatus): void {
      const nextWorkspace = workspace.setBagStorageStatus(coffeeId, status);
      const updated = nextWorkspace.coffees.find((c) => c.id === coffeeId || c.coffeeId === coffeeId);
      const name = updated?.name ?? "Coffee bag";
      const label =
        status === "freezer"
          ? `Moved ${name} to Freezer Vault`
          : status === "finished"
            ? `Marked ${name} Finished`
            : `Moved ${name} back to Active Shelf`;
      store.setState({
        workspace: nextWorkspace,
        statusMessage: label,
        toast: pushToast(status === "finished" ? "yuzu" : "cobalt", label),
      });
    },
    onSetBagRemainingGrams(coffeeId: string, remainingG: number | null): void {
      const nextWorkspace = workspace.setBagRemainingGrams(coffeeId, remainingG);
      const updated = nextWorkspace.coffees.find((c) => c.id === coffeeId || c.coffeeId === coffeeId);
      const name = updated?.name ?? "Coffee bag";
      const label =
        remainingG === null
          ? `Reset ${name} remaining grams to automatic estimate`
          : `Updated ${name}: ${Math.max(0, Math.round(remainingG))}g remaining`;
      store.setState({
        workspace: nextWorkspace,
        statusMessage: label,
        toast: pushToast("matcha", label),
      });
    },
    onQuickAddCoffee(rawLine: string, brewImmediately: boolean): CoffeeBag | null {
      const trimmed = rawLine.trim();
      if (!trimmed) {
        const msg = "Type a coffee or roaster name first.";
        store.setState({
          statusMessage: msg,
          toast: pushToast("yuzu", msg),
        });
        return null;
      }
      const parsedRaw = parseQuickAddCoffeeLine(trimmed);
      const parsedBag: CoffeeBag = {
        ...parsedRaw,
        id: parsedRaw.coffeeId,
      };
      const check = validateCoffeeBag(parsedBag);
      if (!check.valid) {
        const msg = check.issues.map((i) => i.message).join(" ");
        store.setState({
          statusMessage: `Cannot save coffee: ${msg}`,
          toast: pushToast("berry", msg),
        });
        return null;
      }
      const nextWorkspace = workspace.addCoffeeBag(parsedBag);
      const savedBag =
        nextWorkspace.coffees.find(
          (c) => c.id === parsedBag.id || c.coffeeId === parsedBag.coffeeId,
        ) ??
        nextWorkspace.coffees[0] ??
        parsedBag;
      workspace.updateSessionMeta({ activeCoffeeId: savedBag.id });
      if (brewImmediately && timer.getSnapshot().status === "complete") {
        timer.reset();
      }
      audio.playCue("step");
      store.setState({
        workspace: nextWorkspace,
        activeCoffeeId: savedBag.id,
        editingCoffeeId: null,
        selectedSymptom: "",
        dialInAdvice: null,
        nextRecipePreview: null,
        stallRescueActive: false,
        statusMessage: brewImmediately
          ? `Saved "${savedBag.name}" and loaded your brew studio.`
          : `Saved "${savedBag.name}" to your Coffee Shelf.`,
        toast: pushToast(
          "matcha",
          brewImmediately
            ? `Saved ${savedBag.name} · ready to brew!`
            : `Saved ${savedBag.name} to Shelf`,
        ),
      });
      recomputeActiveRecipe({ coffeeId: savedBag.id });
      router.navigate(brewImmediately ? "brew" : "shelf");
      return savedBag;
    },
    async onScanBagPhoto(file: File): Promise<BagPhotoScanResult> {
      const result = await scanCoffeeBagPhoto(file, {
        quickLineParser: (line) => parseQuickAddCoffeeLine(line),
      });
      store.setState({
        lastBagPhotoScan: result,
        statusMessage: result.guidance,
      });

      if (result.detectedXbloomUrl) {
        try {
          actions.onImportXBloomPayload(result.detectedXbloomUrl, true);
        } catch {
          store.setState({
            toast: pushToast("yuzu", "Detected xBloom QR code on bag photo."),
          });
        }
        return result;
      }

      if (result.parsedBag) {
        audio.playVoiceClip("ai_filled", "Coffee details read from photo.");
        store.setState({
          toast: pushToast("matcha", "Read coffee bag photo and filled details"),
        });
      } else {
        store.setState({
          toast: pushToast("cobalt", "Photo attached to your coffee bag card"),
        });
      }
      return result;
    },
    onDeleteCoffee(coffeeId: string): void {
      const nextWorkspace = workspace.deleteCoffeeBag(coffeeId);
      const nextActive =
        store.getState().activeCoffeeId === coffeeId
          ? nextWorkspace.coffees[0]?.id ?? null
          : store.getState().activeCoffeeId;
      const prevEditingId = store.getState().editingCoffeeId;
      const wasEditingDeleted =
        prevEditingId !== null &&
        !nextWorkspace.coffees.some(
          (c) => c.id === prevEditingId || c.coffeeId === prevEditingId,
        );
      workspace.updateSessionMeta({ activeCoffeeId: nextActive });
      store.setState({
        workspace: nextWorkspace,
        activeCoffeeId: nextActive,
        ...(wasEditingDeleted ? { editingCoffeeId: null } : {}),
        toast: pushToast("yuzu", "Removed coffee from saved list."),
      });
      if (wasEditingDeleted && store.getState().route === "entry") {
        router.navigate("entry", { editCoffeeId: null });
      }
      recomputeActiveRecipe({ coffeeId: nextActive });
    },
    onGenerateAiPrompt(opts: AiPromptOptions): string {
      const prompt = workspace.buildAiPrompt(opts);
      store.setState({
        aiGeneratedPrompt: prompt,
        statusMessage: "Universal web-search coffee prompt generated.",
      });
      return prompt;
    },
    onParseAiReply(rawText: string) {
      const parsed = workspace.parseAiCoffeePaste(rawText);
      if (parsed.parsedFields.length > 0) {
        audio.playVoiceClip("ai_filled", "Coffee details parsed.");
      }
      store.setState({
        aiParseResult: parsed,
        statusMessage: `Parsed ${parsed.parsedFields.length} fields (${parsed.confidence} confidence).`,
      });
      return parsed;
    },
    onSelectMethod(methodId: BrewMethodId): void {
      const bounds = getMethodWaterBounds(methodId);
      const state = store.getState();
      const currentTech = state.activeTechniqueId;
      const validTech: BrewTechniqueId = isTechniqueCompatible(methodId, currentTech)
        ? currentTech
        : "standard";
      const choosingXBloom = isXBloomMethodId(methodId);
      let nextGrinderId = state.activeGrinderId;
      let nextStandaloneGrinderId = state.lastStandaloneGrinderId;

      if (choosingXBloom) {
        if (state.activeGrinderId !== "xbloom-omni") {
          nextStandaloneGrinderId = state.activeGrinderId;
        }
        if (state.activeGrinderId !== "xbloom-omni") {
          const omni = GRINDER_PROFILES.find((g) => g.id === "xbloom-omni");
          if (omni) {
            nextGrinderId = omni.id;
            workspace.updatePreferences({
              gear: {
                ...workspace.getWorkspace().prefs.gear,
                grinderKey: omni.id,
                grinderName: omni.name,
                grinderType: omni.burrType,
              },
            });
          }
        }
      } else {
        stopXBloomDryRun(true);
        stage3d.setXBloomReadout(null);
        // BT-140: Switching from xBloom Studio to a manual brewer automatically restores the user's standalone grinder!
        if (state.activeGrinderId === "xbloom-omni") {
          const candidate = resolveGrinderId(
            state.lastStandaloneGrinderId && state.lastStandaloneGrinderId !== "xbloom-omni"
              ? state.lastStandaloneGrinderId
              : "comandante-c40",
          );
          const restoredId = candidate === "xbloom-omni" ? "comandante-c40" : candidate;
          const restoredGrinder = GRINDER_PROFILES.find((g) => g.id === restoredId);
          nextGrinderId = restoredId;
          nextStandaloneGrinderId = restoredId;
          if (restoredGrinder) {
            workspace.updatePreferences({
              gear: {
                ...workspace.getWorkspace().prefs.gear,
                grinderKey: restoredGrinder.id,
                grinderName: restoredGrinder.name,
                grinderType: restoredGrinder.burrType,
              },
            });
          }
        }
      }
      workspace.updateSessionMeta({
        activeMethodId: methodId,
        activeTechniqueId: validTech,
        activeGrinderId: nextGrinderId,
        lastStandaloneGrinderId: nextStandaloneGrinderId,
        activeFilterMedium: null,
        targetWaterG: bounds.defaultG,
        manualRatio: null,
        manualDoseG: null,
        ratioLocked: true,
      });
      store.setState((prev) => ({
        ...prev,
        workspace: workspace.getWorkspace(),
        lastStandaloneGrinderId: nextStandaloneGrinderId,
        ratioLocked: true,
        hardwareUi: {
          ...prev.hardwareUi,
          xbloomCardUserEdited: false,
        },
      }));
      recomputeActiveRecipe({
        methodId,
        techniqueId: validTech,
        grinderId: nextGrinderId,
        filterMedium: null,
        targetWaterG: bounds.defaultG,
        manualRatio: null,
        manualDoseG: null,
      });
    },
    onSelectFilterMedium(filterMedium: ActiveFilterMedium | null): void {
      workspace.updateSessionMeta({ activeFilterMedium: filterMedium });
      recomputeActiveRecipe({ filterMedium });
      store.setState({
        statusMessage: filterMedium
          ? `Filter medium set to ${filterMedium.replace(/_/g, " ")}.`
          : "Filter medium reset to brewer default.",
      });
    },
    onSelectTechnique(techniqueId: BrewTechniqueId): void {
      const state = store.getState();
      const methodId = state.activeMethodId;
      const prevTech = state.activeTechniqueId;
      const safeTech: BrewTechniqueId = isTechniqueCompatible(methodId, techniqueId)
        ? techniqueId
        : "standard";

      let nextTargetWaterG = state.targetWaterG;
      let nextManualDoseG = state.manualDoseG;
      let nextManualRatio = state.manualRatio;

      if (safeTech === "aeropress_prismo" && prevTech !== "aeropress_prismo") {
        // BT-144: Entering Fellow Prismo concentrate (1:3.1) from full-cup AeroPress rescales
        // water down to 58g (~18.7g dry dose) instead of 218g / 3.1 = 69.9g!
        if (nextTargetWaterG > 90) {
          nextTargetWaterG = 58;
        }
        if (nextManualDoseG !== null && nextManualDoseG > 25) {
          nextManualDoseG = null;
        }
        if (nextManualRatio !== null && nextManualRatio > 6) {
          nextManualRatio = null;
        }
      } else if (
        prevTech === "aeropress_prismo" &&
        safeTech !== "aeropress_prismo" &&
        methodId === "aeropress"
      ) {
        // BT-144: Leaving Fellow Prismo back to full-cup AeroPress restores default 218g water!
        if (nextTargetWaterG <= 90) {
          nextTargetWaterG = BREW_METHODS.aeropress.defaultWaterG;
        }
        if (nextManualRatio !== null && nextManualRatio <= 6) {
          nextManualRatio = null;
        }
      }

      workspace.updateSessionMeta({
        activeTechniqueId: safeTech,
        targetWaterG: nextTargetWaterG,
        manualDoseG: nextManualDoseG,
        manualRatio: nextManualRatio,
      });
      recomputeActiveRecipe({
        techniqueId: safeTech,
        targetWaterG: nextTargetWaterG,
        manualDoseG: nextManualDoseG,
        manualRatio: nextManualRatio,
      });
    },
    onSelectGrinder(grinderId: string): void {
      const resolved = resolveGrinderId(grinderId);
      const grinder = GRINDER_PROFILES.find((g) => g.id === resolved);
      if (grinder) {
        workspace.updatePreferences({
          gear: {
            ...workspace.getWorkspace().prefs.gear,
            grinderKey: grinder.id,
            grinderName: grinder.name,
            grinderType: grinder.burrType,
          },
        });
      }
      const nextStandalone =
        resolved !== "xbloom-omni" ? resolved : store.getState().lastStandaloneGrinderId;
      workspace.updateSessionMeta({
        activeGrinderId: resolved,
        lastStandaloneGrinderId: nextStandalone,
      });
      store.setState({
        workspace: workspace.getWorkspace(),
        lastStandaloneGrinderId: nextStandalone,
      });
      recomputeActiveRecipe({ grinderId: resolved });
    },
    onSetTargetWater(waterG: number): void {
      if (!Number.isFinite(waterG)) return;
      // BT-047, BT-096 & BT-144: Clamp against active (method, technique) bounds (`1g` precision) and respect `ratioLocked`.
      const state = store.getState();
      const methodId = state.activeMethodId;
      const clamped = clampMethodWaterG(methodId, waterG, state.activeTechniqueId);

      if (state.ratioLocked) {
        // Ratio Locked: clear `manualDoseG` so brewEngine derives exact reactive `doseG = r1(water / ratio)`
        // (eliminates the previous deadlock where an earlier `manualDoseG` overrode `targetWaterG`!)
        workspace.updateSessionMeta({ targetWaterG: clamped, manualDoseG: null });
        recomputeActiveRecipe({ targetWaterG: clamped, manualDoseG: null });
        return;
      }

      // Independent Coffee g & Water g: keep current coffee dose fixed & compute live `manualRatio`
      const baseRatio = state.activeRecipe?.ratio ?? state.manualRatio ?? BREW_METHODS[methodId].defaultRatio;
      const fixedDose =
        state.manualDoseG ??
        state.activeRecipe?.doseG ??
        Number(Math.max(4, Math.min(250, clamped / baseRatio)).toFixed(1));
      const nextRatio = Number(Math.max(1.2, Math.min(24, clamped / fixedDose)).toFixed(2));
      workspace.updateSessionMeta({
        targetWaterG: clamped,
        manualDoseG: fixedDose,
        manualRatio: nextRatio,
      });
      recomputeActiveRecipe({
        targetWaterG: clamped,
        manualDoseG: fixedDose,
        manualRatio: nextRatio,
      });
    },
    onSetAltitudeFt(altitudeFt: number): void {
      // BT-085: Guard NaN/partial input during live typing & collapse state writes so typing '5280' never steals focus
      if (!Number.isFinite(altitudeFt)) return;
      const clamped = Math.max(0, Math.min(15000, Math.round(altitudeFt)));
      const prev = store.getState();
      if (clamped === prev.altitudeFt) return;
      workspace.updatePreferences({
        gear: {
          ...workspace.getWorkspace().prefs.gear,
          altitudeFt: clamped,
        },
      });
      // BT-141: Re-clamp any active xBloom card stage temperatures to the new altitude's local boiling point!
      if (prev.hardwareUi.activeXBloomCard) {
        const clampedCard = sanitizeXBloomCardForHardware(prev.hardwareUi.activeXBloomCard, clamped);
        patchHardwareUi({ activeXBloomCard: clampedCard });
        xbloom.setActiveCard(clampedCard, false);
        if (isXBloomMethodId(prev.activeMethodId)) {
          syncXBloomStageReadout(
            clampedCard,
            prev.hardwareUi.xbloomDryRunActive
              ? prev.hardwareUi.xbloomDryRunPhase
              : prev.hardwareUi.xbloomMachinePhase,
          );
        }
      }
      recomputeActiveRecipe({
        altitudeFt: clamped,
        statusMessage: `Altitude set to ${clamped} ft.`,
      });
    },
    onSetWaterProfile(profileKey: WaterProfileKey): void {
      const profile = getWaterProfile(profileKey);
      workspace.updatePreferences({
        gear: {
          ...workspace.getWorkspace().prefs.gear,
          waterProfileKey: profile.key,
          waterType: profile.name,
        },
      });
      recomputeActiveRecipe({ waterProfileKey: profile.key });
      store.setState({
        statusMessage: `Water profile set to ${profile.name}.`,
      });
    },
    onSetRatioOverride(ratio: number | null): void {
      const nextRatio =
        ratio === null || !Number.isFinite(ratio)
          ? null
          : Number(Math.max(1.2, Math.min(24, ratio)).toFixed(2));
      workspace.updateSessionMeta({ manualRatio: nextRatio });
      recomputeActiveRecipe({ manualRatio: nextRatio });
    },
    onSetRatioLocked(locked: boolean): void {
      const nextLocked = Boolean(locked);
      if (nextLocked === store.getState().ratioLocked) return;
      workspace.updateSessionMeta({ ratioLocked: nextLocked });
      store.setState({
        ratioLocked: nextLocked,
        statusMessage: nextLocked
          ? "Ratio locked — coffee and water scale together."
          : "Ratio unlocked — edit coffee g and water g independently.",
      });
    },
    onSetDoseOverride(doseG: number | null): void {
      if (doseG === null) {
        workspace.updateSessionMeta({ manualDoseG: null });
        recomputeActiveRecipe({ manualDoseG: null });
        return;
      }
      // BT-096: Guard partial/NaN typing cleanly without stealing input focus
      if (!Number.isFinite(doseG) || doseG <= 0) return;
      const nextDose = Number(Math.max(4, Math.min(250, doseG)).toFixed(1));
      const state = store.getState();

      if (state.ratioLocked) {
        const currentEffectiveRatio =
          state.activeRecipe?.ratio ??
          state.manualRatio ??
          BREW_METHODS[state.activeMethodId].defaultRatio;
        const scaledWater = clampMethodWaterG(
          state.activeMethodId,
          Math.round(nextDose * currentEffectiveRatio),
          state.activeTechniqueId,
        );
        if (nextDose === state.manualDoseG && scaledWater === Math.round(state.targetWaterG)) {
          return;
        }
        workspace.updateSessionMeta({ manualDoseG: nextDose, targetWaterG: scaledWater });
        recomputeActiveRecipe({ manualDoseG: nextDose, targetWaterG: scaledWater });
        return;
      }

      // Independent Coffee g & Water g: keep current water fixed & compute live `manualRatio`
      const fixedWater = state.activeRecipe?.waterG ?? state.targetWaterG;
      const nextRatio = Number(Math.max(1.2, Math.min(24, fixedWater / nextDose)).toFixed(2));
      if (nextDose === state.manualDoseG && nextRatio === state.manualRatio) {
        return;
      }
      workspace.updateSessionMeta({
        manualDoseG: nextDose,
        manualRatio: nextRatio,
        targetWaterG: fixedWater,
      });
      recomputeActiveRecipe({
        manualDoseG: nextDose,
        manualRatio: nextRatio,
        targetWaterG: fixedWater,
      });
    },
    onSetPulse46(options: Pulse46Options): void {
      recomputeActiveRecipe({ pulse46: options });
    },
    onSetIceShare(icePct: number): void {
      const clamped = Math.max(15, Math.min(60, Math.round(icePct)));
      recomputeActiveRecipe({ iceSharePct: clamped });
    },
    onSetCustomPourPulses(pulses: readonly CustomPourPulseInput[] | null): void {
      if (!pulses || pulses.length === 0) {
        recomputeActiveRecipe({
          customPourPulses: null,
          statusMessage: "Reset to champion pour schedule.",
        });
        store.setState({
          toast: pushToast("cobalt", "Reset to champion pour schedule"),
        });
        return;
      }
      const cloned = pulses.map((p) => ({ ...p }));
      recomputeActiveRecipe({
        customPourPulses: cloned,
        statusMessage: `Applied custom ${cloned.length}-pour schedule.`,
      });
      audio.playCue("step");
      store.setState({
        toast: pushToast("matcha", `Custom ${cloned.length}-pour schedule applied`),
      });
    },
    async onScanXBloomNfc(): Promise<ParsedXBloomImport | null> {
      try {
        if (!xbloom.getState().webNfcSupported) {
          const msg =
            "Web NFC requires Chrome on Android. Paste an xBloom Share Link / JSON or select a built-in reference card below.";
          patchHardwareUi({ lastHardwareNotice: msg });
          store.setState({
            statusMessage: msg,
            toast: pushToast("yuzu", "Web NFC needs Chrome on Android. Paste a Share Link or pick a card."),
          });
          return null;
        }
        const scanRes = await xbloom.scanNfcCard();
        const card = scanRes.boundCard?.card ?? xbloom.getState().activeCard;
        if (!scanRes.ok || !card) {
          const hint =
            scanRes.fallbackHint ??
            scanRes.warnings[0] ??
            "Card scanned! Paste an xBloom Share Link or pick a reference card to save it.";
          patchHardwareUi({
            lastScannedNfcUid: scanRes.uid ?? store.getState().hardwareUi.lastScannedNfcUid,
            lastHardwareNotice: hint,
          });
          store.setState({
            statusMessage: hint,
            toast: pushToast("yuzu", scanRes.uid ? `Card UID ${scanRes.uid} scanned. Link a recipe to save it.` : hint),
          });
          return null;
        }

        const mergedBag: Partial<CoffeeBag> = {
          ...scanRes.coffeeBagHint,
          ...scanRes.boundCard?.bag,
        };
        const notice = `Scanned xBloom NFC card: ${card.title} (${card.doseG}g / ${card.totalWaterMl}mL)`;
        armXBloomCardInWorkspace(card, mergedBag, notice, true);
        audio.playCue("step");
        const stAfter = store.getState();
        const activeCoffee =
          stAfter.workspace.coffees.find(
            (c) => c.id === stAfter.activeCoffeeId || c.coffeeId === stAfter.activeCoffeeId,
          ) ??
          stAfter.workspace.coffees[0] ??
          FALLBACK_COFFEE_BAG;
        return {
          coffee: { ...activeCoffee, ...mergedBag },
          card: stAfter.hardwareUi.activeXBloomCard ?? card,
          recipe: stAfter.activeRecipe!,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const calm = `NFC scan unavailable: ${msg}`;
        patchHardwareUi({ lastHardwareNotice: calm });
        store.setState({
          statusMessage: calm,
          toast: pushToast("yuzu", "NFC scan did not finish. Paste a Share Link or pick a card."),
        });
        return null;
      }
    },
    onImportXBloomPayload(rawInput: string, applyToWorkspace = true): ParsedXBloomImport {
      const parsed = xbloom.importCardOrSharePayload(rawInput);
      const sanitizedCard = sanitizeXBloomCardForHardware(parsed.card, store.getState().altitudeFt);
      const notice = `Loaded xBloom card "${sanitizedCard.title}" (${sanitizedCard.doseG}g · ${sanitizedCard.totalWaterMl}mL · ${sanitizedCard.pours.length} pours).`;
      armXBloomCardInWorkspace(sanitizedCard, parsed.coffee, notice, applyToWorkspace);
      audio.playCue("step");
      return {
        ...parsed,
        card: sanitizedCard,
        recipe: store.getState().activeRecipe ?? parsed.recipe,
      };
    },
    onSelectBuiltinXBloomCard(presetId: string, applyToWorkspace = true): ParsedXBloomImport | null {
      const preset = BUILTIN_XBLOOM_REFERENCE_CARDS.find(
        (p) => p.id === presetId || p.card.id === presetId || p.card.xid === presetId,
      );
      if (!preset) return null;
      const sanitizedCard = sanitizeXBloomCardForHardware(preset.card, store.getState().altitudeFt);
      const notice = `Loaded xBloom reference card "${preset.label}" (${sanitizedCard.doseG}g · ${sanitizedCard.totalWaterMl}mL).`;
      armXBloomCardInWorkspace(sanitizedCard, preset.bag, notice, applyToWorkspace);
      audio.playCue("step");
      const stAfter = store.getState();
      const presetCoffee: CoffeeBag = {
        ...FALLBACK_COFFEE_BAG,
        id: `xbloom-preset-${preset.id}`,
        coffeeId: `xbloom-preset-${preset.id}`,
        ...preset.bag,
      };
      const resolvedCoffee = applyToWorkspace
        ? (stAfter.workspace.coffees.find(
            (c) => c.id === stAfter.activeCoffeeId || c.coffeeId === stAfter.activeCoffeeId,
          ) ?? presetCoffee)
        : presetCoffee;
      return {
        coffee: resolvedCoffee,
        card: sanitizedCard,
        recipe:
          stAfter.activeRecipe ??
          buildAltitudeAwareXBloomRecipe(
            sanitizedCard,
            preset.bag,
            stAfter.tempUnit,
            resolveXBloomMethodId(),
            stAfter.altitudeFt,
          ),
      };
    },
    onUpdateActiveXBloomCard(card: XBloomRecipeCard): void {
      const prev = store.getState();
      const sanitized = sanitizeXBloomCardForHardware(card, prev.altitudeFt);
      const coffee =
        prev.workspace.coffees.find(
          (c) => c.id === prev.activeCoffeeId || c.coffeeId === prev.activeCoffeeId,
        ) ??
        prev.workspace.coffees[0] ??
        FALLBACK_COFFEE_BAG;
      const methodId = isXBloomMethodId(prev.activeMethodId)
        ? prev.activeMethodId
        : resolveXBloomMethodId();
      const recipe = buildAltitudeAwareXBloomRecipe(
        sanitized,
        coffee,
        prev.tempUnit,
        methodId,
        prev.altitudeFt,
      );
      timer.setPlan(createPlanFromRecipe(recipe, coffee.roastLevel), prev.scene3d.reducedMotion);
      const latestTimer = timer.getSnapshot();
      xbloom.setActiveCard(sanitized, false);
      syncXBloomStageReadout(
        sanitized,
        prev.hardwareUi.xbloomDryRunActive
          ? prev.hardwareUi.xbloomDryRunPhase
          : prev.hardwareUi.xbloomMachinePhase,
      );
      store.setState((s) => ({
        ...s,
        targetWaterG: sanitized.totalWaterMl,
        targetDoseG: sanitized.doseG,
        manualDoseG: sanitized.doseG,
        manualRatio: sanitized.ratio,
        activeRecipe: recipe,
        timer: latestTimer,
        scene3d: latestTimer.scene3d,
        hardwareUi: {
          ...s.hardwareUi,
          xbloomModel: sanitized.model,
          activeXBloomCard: sanitized,
          xbloomCardUserEdited: true,
        },
      }));
      stage3d.updateState(latestTimer.scene3d);
      stage3d.setScaleReadout(latestTimer.liveTargetWaterG, latestTimer.elapsedS);
    },
    onResetXBloomCardToScienceRecipe(): void {
      patchHardwareUi({
        xbloomCardUserEdited: false,
        lastHardwareNotice: "Reset xBloom recipe card to BeanTelligence science recommendation.",
      });
      recomputeActiveRecipe({
        manualDoseG: null,
        manualRatio: null,
        statusMessage: "xBloom recipe reset to science recommendation.",
      });
      store.setState({
        toast: pushToast("cobalt", "xBloom card reset to science recipe"),
      });
    },
    onSetXBloomModel(model: XBloomModelId): void {
      const safeModel: XBloomModelId = model === "original" ? "original" : "studio";
      const prev = store.getState();
      patchHardwareUi({ xbloomModel: safeModel });
      if (prev.hardwareUi.activeXBloomCard && prev.hardwareUi.xbloomCardUserEdited) {
        actions.onUpdateActiveXBloomCard({
          ...prev.hardwareUi.activeXBloomCard,
          model: safeModel,
          rpm: safeModel === "original" ? 90 : prev.hardwareUi.activeXBloomCard.rpm,
        });
        return;
      }
      recomputeActiveRecipe({
        statusMessage: `xBloom hardware model set to ${safeModel === "original" ? "xBloom Original" : "xBloom Studio"}.`,
      });
    },
    onBindXBloomCardUid(uid: string, shareUrl?: string): void {
      const trimmed = uid.trim();
      if (!trimmed) {
        const msg = "Enter or scan an NFC card UID before binding.";
        patchHardwareUi({ lastHardwareNotice: msg });
        store.setState({ toast: pushToast("yuzu", msg) });
        return;
      }
      const state = store.getState();
      const coffee =
        state.workspace.coffees.find(
          (c) => c.id === state.activeCoffeeId || c.coffeeId === state.activeCoffeeId,
        ) ??
        state.workspace.coffees[0] ??
        FALLBACK_COFFEE_BAG;
      const card =
        state.hardwareUi.activeXBloomCard ??
        (state.activeRecipe
          ? sanitizeXBloomCardForHardware(
              synthesizeXBloomCardFromRecipe(state.activeRecipe, coffee, {
                model: state.hardwareUi.xbloomModel,
                altitudeFt: state.altitudeFt,
              }),
              state.altitudeFt,
            )
          : sanitizeXBloomCardForHardware(BUILTIN_XBLOOM_REFERENCE_CARDS[0]!.card, state.altitudeFt));
      const entry = xbloom.bindActiveCardToUid(trimmed, card, coffee, shareUrl);
      const notice = `Bound card UID ${entry.uid} -> ${card.title} (saved losslessly in vault).`;
      store.setState((prev) => ({
        ...prev,
        workspace: workspace.getWorkspace(),
        hardwareUi: {
          ...prev.hardwareUi,
          lastScannedNfcUid: entry.uid,
          activeXBloomCard: card,
          lastHardwareNotice: notice,
        },
        statusMessage: notice,
        toast: pushToast("matcha", `Bound UID ${entry.uid}`),
      }));
    },
    async onConnectXBloomBle(): Promise<boolean> {
      if (!xbloom.getState().webBluetoothSupported) {
        const msg =
          "Web Bluetooth requires Chrome or Edge on desktop or Android. Use Dry-Run Bench Simulator to preview the 3D xBloom OLED & pour stages offline.";
        patchHardwareUi({
          xbloomConnectionState: "disconnected",
          lastHardwareNotice: msg,
        });
        store.setState({
          statusMessage: msg,
          toast: pushToast("yuzu", "Web Bluetooth unavailable here. Try Dry-Run Bench to preview."),
        });
        return false;
      }
      try {
        stopXBloomDryRun(true);
        const st = await xbloom.connectBluetooth();
        const notice = `Connected to ${st.deviceName || "xBloom"} via Web Bluetooth.`;
        patchHardwareUi({ lastHardwareNotice: notice });
        store.setState({
          statusMessage: notice,
          toast: pushToast("matcha", notice),
        });
        return true;
      } catch (err) {
        const cancelled = isUserCancelledError(err);
        const detail = err instanceof Error ? err.message : String(err);
        const msg = cancelled
          ? "xBloom Bluetooth pairing cancelled. No machine was selected."
          : `Could not connect xBloom via Bluetooth: ${detail}`;
        patchHardwareUi({
          xbloomConnectionState: cancelled ? "disconnected" : "error",
          lastHardwareNotice: msg,
        });
        store.setState({
          statusMessage: msg,
          toast: pushToast(cancelled ? "yuzu" : "berry", msg),
        });
        return false;
      }
    },
    async onDisconnectXBloomBle(): Promise<void> {
      try {
        await xbloom.disconnectBluetooth();
        const msg = "Disconnected from xBloom Bluetooth.";
        patchHardwareUi({
          xbloomConnectionState: "disconnected",
          lastHardwareNotice: msg,
        });
        store.setState({ statusMessage: msg, toast: pushToast("yuzu", msg) });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        patchHardwareUi({ lastHardwareNotice: `Disconnect error: ${msg}` });
      }
    },
    async onPushRecipeToXBloom(): Promise<boolean> {
      const state = store.getState();
      const card = state.hardwareUi.activeXBloomCard;
      if (!card) {
        const msg = "Select xBloom Studio or load an xBloom card before sending a recipe.";
        patchHardwareUi({ lastHardwareNotice: msg });
        store.setState({ toast: pushToast("yuzu", msg) });
        return false;
      }
      if (state.hardwareUi.xbloomConnectionState !== "connected") {
        const msg =
          "Connect a real xBloom over Bluetooth first, or toggle Dry-Run Bench to simulate the pour locally.";
        patchHardwareUi({ lastHardwareNotice: msg });
        store.setState({ statusMessage: msg, toast: pushToast("yuzu", msg) });
        return false;
      }
      try {
        const res = await xbloom.pushRecipeToMachine(card);
        const msg = res.ok
          ? `Sent "${card.title}" to xBloom (${res.echoedCount} frames ACKed).`
          : "xBloom did not confirm the recipe yet. Wake the machine to Home screen and try again.";
        patchHardwareUi({ lastHardwareNotice: msg });
        store.setState({
          statusMessage: msg,
          toast: pushToast(res.ok ? "matcha" : "berry", msg),
        });
        return res.ok;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        patchHardwareUi({ lastHardwareNotice: `Recipe push failed: ${msg}` });
        store.setState({ toast: pushToast("berry", `Push failed: ${msg}`) });
        return false;
      }
    },
    async onStartXBloomMachineBrew(): Promise<boolean> {
      const state = store.getState();
      const card = state.hardwareUi.activeXBloomCard;
      if (!card) {
        const msg = "No active xBloom recipe card to start.";
        patchHardwareUi({ lastHardwareNotice: msg });
        return false;
      }
      if (state.hardwareUi.xbloomConnectionState !== "connected") {
        if (state.hardwareUi.xbloomDryRunActive) {
          actions.onToggleXBloomDryRun(true);
          return true;
        }
        const msg =
          "No xBloom connected via Bluetooth. Pair your machine or enable Dry-Run Bench Simulator.";
        patchHardwareUi({ lastHardwareNotice: msg });
        store.setState({ statusMessage: msg, toast: pushToast("yuzu", msg) });
        return false;
      }
      try {
        const { push, start } = await xbloom.startMachineBrew(card);
        const ok = push.ok && start.ok;
        const msg = ok
          ? `Started "${card.title}" on xBloom!`
          : `xBloom start refused (${start.reason || "check Standby screen"}).`;
        patchHardwareUi({ lastHardwareNotice: msg });
        store.setState({
          statusMessage: msg,
          toast: pushToast(ok ? "matcha" : "berry", msg),
        });
        return ok;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        patchHardwareUi({ lastHardwareNotice: `Start brew failed: ${msg}` });
        store.setState({ toast: pushToast("berry", `Start failed: ${msg}`) });
        return false;
      }
    },
    async onStopXBloomMachineBrew(): Promise<boolean> {
      if (store.getState().hardwareUi.xbloomDryRunActive) {
        stopXBloomDryRun(false);
        return true;
      }
      try {
        const ok = await xbloom.stopMachineBrew();
        const msg = ok ? "Sent Stop / Standby command to xBloom." : "xBloom stop command not acknowledged.";
        patchHardwareUi({ lastHardwareNotice: msg });
        store.setState({ statusMessage: msg, toast: pushToast("yuzu", msg) });
        return ok;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        patchHardwareUi({ lastHardwareNotice: `Stop command failed: ${msg}` });
        return false;
      }
    },
    onToggleXBloomDryRun(enabled?: boolean): void {
      const prev = store.getState();
      const targetOn = enabled !== undefined ? Boolean(enabled) : !prev.hardwareUi.xbloomDryRunActive;
      if (!targetOn) {
        stopXBloomDryRun(false);
        return;
      }

      stopXBloomDryRun(true);
      const coffee =
        prev.workspace.coffees.find(
          (c) => c.id === prev.activeCoffeeId || c.coffeeId === prev.activeCoffeeId,
        ) ??
        prev.workspace.coffees[0] ??
        FALLBACK_COFFEE_BAG;
      const card =
        prev.hardwareUi.activeXBloomCard ??
        (prev.activeRecipe
          ? sanitizeXBloomCardForHardware(
              synthesizeXBloomCardFromRecipe(prev.activeRecipe, coffee, {
                model: prev.hardwareUi.xbloomModel,
                altitudeFt: prev.altitudeFt,
              }),
              prev.altitudeFt,
            )
          : sanitizeXBloomCardForHardware(BUILTIN_XBLOOM_REFERENCE_CARDS[0]!.card, prev.altitudeFt));

      const grindMs = card.useBuiltInGrinder ? 3000 : 0;
      const heatMs = 2000;
      const perPourMs = 2500;
      const totalPourMs = Math.max(1, card.pours.length) * perPourMs;
      const startedAt = Date.now();
      const firstTempC = card.pours[0]?.effectiveTempC ?? 93;

      patchHardwareUi({
        activeXBloomCard: card,
        xbloomDryRunActive: true,
        xbloomDryRunPhase: card.useBuiltInGrinder ? "grinding" : "heating",
        xbloomDryRunTempC: card.useBuiltInGrinder ? 25 : Math.round(firstTempC * 0.6),
        xbloomDryRunWeightG: 0,
        xbloomDryRunPourStep: card.useBuiltInGrinder ? 0 : 1,
        lastHardwareNotice:
          "Dry-Run Bench active (simulated OLED & telemetry, not a live Bluetooth machine).",
      });
      syncXBloomStageReadout(
        card,
        card.useBuiltInGrinder ? "grinding" : "heating",
        card.useBuiltInGrinder ? 25 : Math.round(firstTempC * 0.6),
        0,
        card.useBuiltInGrinder ? 0 : 1,
      );

      xbloomDryRunTimer = setInterval(() => {
        const elapsed = Date.now() - startedAt;
        if (elapsed < grindMs) {
          patchHardwareUi({
            xbloomDryRunPhase: "grinding",
            xbloomDryRunTempC: 25,
            xbloomDryRunWeightG: 0,
            xbloomDryRunPourStep: 0,
          });
          syncXBloomStageReadout(card, "grinding", 25, 0, 0);
          return;
        }
        if (elapsed < grindMs + heatMs) {
          const frac = (elapsed - grindMs) / Math.max(1, heatMs);
          const rampTemp = Math.round((25 + (firstTempC - 25) * frac) * 10) / 10;
          patchHardwareUi({
            xbloomDryRunPhase: "heating",
            xbloomDryRunTempC: rampTemp,
            xbloomDryRunWeightG: 0,
            xbloomDryRunPourStep: 1,
          });
          syncXBloomStageReadout(card, "heating", rampTemp, 0, 1);
          return;
        }
        const pourElapsed = elapsed - (grindMs + heatMs);
        if (pourElapsed < totalPourMs) {
          const stageIdx = Math.min(card.pours.length - 1, Math.floor(pourElapsed / perPourMs));
          const stageFrac = (pourElapsed - stageIdx * perPourMs) / perPourMs;
          let cumulativeBefore = 0;
          for (let i = 0; i < stageIdx; i += 1) {
            cumulativeBefore += card.pours[i]!.volumeMl;
          }
          const stageVol = card.pours[stageIdx]!.volumeMl;
          const liveWeight = Math.round((cumulativeBefore + stageVol * stageFrac) * 10) / 10;
          const stageTemp = card.pours[stageIdx]!.effectiveTempC;
          const pourStep = stageIdx + 1;
          patchHardwareUi({
            xbloomDryRunPhase: "pouring",
            xbloomDryRunTempC: stageTemp,
            xbloomDryRunWeightG: liveWeight,
            xbloomDryRunPourStep: pourStep,
          });
          syncXBloomStageReadout(card, "pouring", stageTemp, liveWeight, pourStep);
          return;
        }

        // Complete!
        const finalTemp = card.pours[card.pours.length - 1]?.effectiveTempC ?? firstTempC;
        patchHardwareUi({
          xbloomDryRunPhase: "complete",
          xbloomDryRunTempC: finalTemp,
          xbloomDryRunWeightG: card.totalWaterMl,
          xbloomDryRunPourStep: card.pours.length,
          lastHardwareNotice: `Dry-Run Bench complete (${card.totalWaterMl}mL poured across ${card.pours.length} stages).`,
        });
        syncXBloomStageReadout(card, "complete", finalTemp, card.totalWaterMl, card.pours.length);
        if (xbloomDryRunTimer !== null) {
          clearInterval(xbloomDryRunTimer);
          xbloomDryRunTimer = null;
        }
      }, 250);
    },
    async onConnectBleScale(): Promise<boolean> {
      const res = await hardware.connectBleScale();
      patchHardwareUi({
        scaleConnected: res.ok,
        scaleDeviceName: res.ok ? res.deviceName : store.getState().hardwareUi.scaleDeviceName,
        ...(res.ok ? { scaleDryRunActive: false } : {}),
        lastHardwareNotice: res.message,
      });
      store.setState({
        statusMessage: res.message,
        toast: pushToast(res.ok ? "matcha" : "yuzu", res.message),
      });
      return res.ok;
    },
    onToggleScaleDryRun(enabled?: boolean): void {
      const prev = store.getState();
      const targetOn = enabled !== undefined ? Boolean(enabled) : !prev.hardwareUi.scaleDryRunActive;
      if (!targetOn) {
        stopScaleDryRun(false);
        return;
      }
      stopScaleDryRun(true);
      scaleDryRunTareOffsetG = 0;
      scaleDryRunElapsedS = 0;
      scaleDryRunPrevWeightG = 0;
      patchHardwareUi({
        scaleDryRunActive: true,
        scaleDeviceName: "Bench Scale (Dry-Run)",
        liveScaleWeightG: 0,
        liveScaleFlowGps: 0,
        lastHardwareNotice: "Bench Scale (Dry-Run) streaming simulated weight & g/s flow.",
      });
      stage3d.setScaleReadout(0, prev.timer.elapsedS);

      scaleDryRunTimer = setInterval(() => {
        const cur = store.getState();
        const targetG = Math.max(30, cur.activeRecipe?.waterG ?? cur.targetWaterG ?? 250);
        scaleDryRunElapsedS += 0.25;
        let rawWeightG: number;
        if (cur.timer.status === "running" && cur.timer.liveTargetWaterG > 0) {
          rawWeightG = cur.timer.liveTargetWaterG;
        } else {
          // Smooth bench ramp ~4.2 g/s up to targetG
          rawWeightG = Math.min(targetG, scaleDryRunElapsedS * 4.2);
        }
        const netWeightG = Math.max(0, Math.round((rawWeightG - scaleDryRunTareOffsetG) * 10) / 10);
        const rawFlow = Math.max(0, (netWeightG - scaleDryRunPrevWeightG) / 0.25);
        const prevFlow = cur.hardwareUi.liveScaleFlowGps ?? rawFlow;
        const smoothedFlow = Math.round((prevFlow * 0.65 + rawFlow * 0.35) * 10) / 10;
        scaleDryRunPrevWeightG = netWeightG;

        patchHardwareUi({
          liveScaleWeightG: netWeightG,
          liveScaleFlowGps: smoothedFlow,
        });
        stage3d.setScaleReadout(netWeightG, cur.timer.elapsedS);
      }, 250);
    },
    async onTareBleScale(): Promise<void> {
      const cur = store.getState();
      if (cur.hardwareUi.scaleDryRunActive) {
        const currentRaw = (cur.hardwareUi.liveScaleWeightG ?? 0) + scaleDryRunTareOffsetG;
        scaleDryRunTareOffsetG = currentRaw;
        scaleDryRunPrevWeightG = 0;
      }
      if (cur.hardwareUi.scaleConnected || cur.hardwareUi.xbloomConnectionState === "connected") {
        await hardware.tareScale().catch(() => undefined);
      }
      patchHardwareUi({
        liveScaleWeightG: 0,
        liveScaleFlowGps: 0,
        lastHardwareNotice: "Scale tared to 0.0 g.",
      });
      stage3d.setScaleReadout(0, cur.timer.elapsedS);
      audio.playTimerTick();
    },
    async onReadBleRefractometer(dryRunSample = false): Promise<number | null> {
      if (dryRunSample) {
        const predicted = store.getState().activeRecipe?.predictedTdsPct;
        const sampleTds =
          typeof predicted === "number" && Number.isFinite(predicted) && predicted >= 0.6 && predicted <= 18
            ? Number(predicted.toFixed(2))
            : 1.38;
        const sampleTempC = 24.1;
        const nextWorkspace = workspace.recordRefractometerReading({
          tdsPct: sampleTds,
          tempC: sampleTempC,
          deviceName: "DiFluid R2 (Dry-Run Sample)",
          dryRun: true,
        });
        const notice = `Sample R2 (Dry-Run): ${sampleTds.toFixed(2)}% TDS at ${sampleTempC.toFixed(1)}°C (saved to your log).`;
        store.setState((prev) => ({
          ...prev,
          workspace: nextWorkspace,
          hardwareUi: {
            ...prev.hardwareUi,
            lastMeasuredTdsPct: sampleTds,
            lastRefractometerTempC: sampleTempC,
            lastHardwareNotice: notice,
          },
          statusMessage: notice,
          toast: pushToast("matcha", `R2 Sample: ${sampleTds.toFixed(2)}% TDS`),
        }));
        audio.playCue("step");
        return sampleTds;
      }

      const res = await hardware.readBleRefractometer();
      if (!res.ok || res.tdsPct === null) {
        patchHardwareUi({
          refractometerConnected: false,
          lastHardwareNotice: res.message,
        });
        store.setState({
          statusMessage: res.message,
          toast: pushToast("yuzu", res.message),
        });
        return null;
      }

      const tempC = res.tempC ?? 24.0;
      const nextWorkspace = workspace.recordRefractometerReading({
        tdsPct: res.tdsPct,
        tempC,
        deviceName: res.deviceName || "DiFluid R2",
        dryRun: false,
      });
      store.setState((prev) => ({
        ...prev,
        workspace: nextWorkspace,
        hardwareUi: {
          ...prev.hardwareUi,
          refractometerConnected: true,
          lastMeasuredTdsPct: res.tdsPct,
          lastRefractometerTempC: tempC,
          lastHardwareNotice: res.message,
        },
        statusMessage: res.message,
        toast: pushToast("matcha", res.message),
      }));
      audio.playCue("step");
      return res.tdsPct;
    },
    onSaveOmniCalibration(calibration: OmniParticleCalibration | null): void {
      const nextWorkspace = workspace.setOmniCalibration(
        calibration as ScopedOmniCalibration | null,
        store.getState().activeGrinderId,
      );
      const saved = nextWorkspace.prefs.gear.omniCalibration ?? null;
      const msg = saved
        ? `Saved DiFluid Omni calibration${saved.dial ? ` (Dial ${saved.dial}` : " ("}${saved.d50Um ? ` · D50 ${saved.d50Um} µm` : ""}).`
        : "Cleared DiFluid Omni optical calibration.";
      store.setState({
        workspace: nextWorkspace,
        statusMessage: msg,
        toast: pushToast(saved ? "matcha" : "yuzu", saved ? `Omni D50 ${saved.d50Um ?? ""} µm saved` : "Omni calibration cleared"),
      });
      recomputeActiveRecipe();
    },
    onPlayTapPacerTick(): void {
      audio.playTimerTick();
    },
    onSetTasteAnalyticsFilter(filter: TasteAnalyticsFilter): void {
      setTasteAnalyticsFilter(store, filter);
    },
    onTimerToggle(): void {
      timer.toggle();
    },
    onTimerNextStep(): void {
      timer.nextStep();
    },
    onTimerReset(): void {
      timer.reset();
      if (store.getState().stallRescueActive) {
        const nextScene: Scene3DState = {
          ...store.getState().scene3d,
          stallRescueActive: false,
        };
        store.setState({
          stallRescueActive: false,
          scene3d: nextScene,
        });
        stage3d.updateState(nextScene);
      }
    },
    onToggleMidBrewStallRescue(active?: boolean): void {
      const prev = store.getState();
      const nextActive = active !== undefined ? Boolean(active) : !prev.stallRescueActive;
      const nextScene: Scene3DState = {
        ...prev.scene3d,
        stallRescueActive: nextActive,
      };
      store.setState({
        stallRescueActive: nextActive,
        scene3d: nextScene,
        statusMessage: nextActive
          ? "Mid-brew stall rescue active: skip remaining swirls and pour gently dead-center."
          : "Cleared mid-brew stall rescue.",
        toast: nextActive
          ? pushToast("cobalt", "Stall rescue on: pour gently center, skip swirls")
          : null,
      });
      stage3d.updateState(nextScene);
    },
    onFinishBrewToCup(): void {
      timer.pause();
      const state = store.getState();
      if (state.stallRescueActive) {
        const advice = diagnoseBrew("choked", state.activeRecipe ?? undefined, {
          methodId: state.activeMethodId,
          techniqueId: state.activeTechniqueId,
        });
        const nextScene: Scene3DState = {
          ...state.scene3d,
          stallRescueActive: false,
        };
        store.setState({
          stallRescueActive: false,
          scene3d: nextScene,
          selectedSymptom: "choked",
          dialInAdvice: advice,
          nextRecipePreview: previewNextRecipe(advice),
          statusMessage: "Pre-selected Slow / Choked Brew diagnosis from mid-brew stall rescue.",
        });
        stage3d.updateState(nextScene);
      }
      router.navigate("cupping");
    },
    onResetCamera(): void {
      stage3d.resetCamera();
    },
    onSetCameraPreset(preset: CameraPreset): void {
      stage3d.setCameraPreset(preset);
    },
    onBarIntentFocus(intent: BarIntentFocus): void {
      stage3d.setBarIntentFocus(intent);
    },
    onSaveShopDrink(input: ShopDrinkInput): void {
      const nextWorkspace = workspace.addShopDrink(input);
      audio.playCue("finish");
      store.setState({
        workspace: nextWorkspace,
        statusMessage: `Logged ${input.drink} at ${input.shop}.`,
        toast: pushToast("matcha", `Logged ${input.drink} at ${input.shop}`),
      });
    },
    onUpdateShopDrink(rowId: string, input: ShopDrinkInput): void {
      const nextWorkspace = workspace.updateShopDrink(rowId, input);
      audio.playCue("step");
      store.setState({
        workspace: nextWorkspace,
        statusMessage: `Updated ${input.drink} at ${input.shop}.`,
        toast: pushToast("matcha", `Updated ${input.drink} at ${input.shop}`),
      });
    },
    onToggleShopFavorite(drinkKey: string): void {
      const nextWorkspace = workspace.toggleShopDrinkFavorite(drinkKey);
      store.setState({
        workspace: nextWorkspace,
        statusMessage: "Updated café favorite.",
      });
    },
    onDeleteShopDrink(drinkKey: string): void {
      const nextWorkspace = workspace.deleteShopDrink(drinkKey);
      store.setState({
        workspace: nextWorkspace,
        statusMessage: "Removed café drink entry.",
        toast: pushToast("yuzu", "Café drink removed."),
      });
    },
    onLogUsualCafeOrder(presetId: string): void {
      const presets = buildUsualCafeOrders(store.getState().workspace.shopDrinks, 12);
      const preset = presets.find((p) => p.id === presetId);
      if (!preset) return;
      const tpl = preset.template;
      const fav =
        typeof tpl.favorite === "string"
          ? isShopDrinkFavorite({
              row: "",
              date: "",
              shop: "",
              city: "",
              region: "",
              country: "",
              drink: "",
              menuName: "",
              hotOrIced: "",
              size: "",
              amount: "",
              unit: "",
              currency: "",
              overall: "",
              beans: "",
              orderAgain: "",
              worthThePrice: "",
              favorite: tpl.favorite,
              notes: "",
              milk: "",
              extraShots: "",
              flavor: "",
              howOrdered: "",
              strength: "",
              sweetness: "",
              rawExtra: {},
            })
          : Boolean(preset.favorite);

      const nextWorkspace = workspace.addShopDrink({
        date: new Date().toISOString().slice(0, 10),
        shop: tpl.shop?.trim() || preset.shop,
        city: tpl.city,
        region: tpl.region,
        country: tpl.country,
        drink: tpl.drink?.trim() || preset.drink,
        menuName: tpl.menuName,
        hotOrIced: tpl.hotOrIced || preset.hotOrIced || "Hot",
        size: tpl.size,
        amount: tpl.amount,
        unit: tpl.unit,
        currency: tpl.currency || preset.currency || "$",
        price: tpl.price !== undefined ? tpl.price : preset.price,
        overall: tpl.overall,
        beans: tpl.beans,
        orderAgain: tpl.orderAgain,
        worthThePrice: tpl.worthThePrice,
        favorite: fav,
        notes: tpl.notes,
        milk: tpl.milk !== undefined ? tpl.milk : preset.milk,
        extraShots: tpl.extraShots,
        flavor: tpl.flavor,
        howOrdered: tpl.howOrdered,
        strength: tpl.strength,
        sweetness: tpl.sweetness,
        rawExtra: tpl.rawExtra ? { ...tpl.rawExtra } : undefined,
      });
      audio.playCue("finish");
      const shopPart = preset.shop ? ` at ${preset.shop}` : "";
      store.setState({
        workspace: nextWorkspace,
        statusMessage: `Logged usual order: ${preset.label}${shopPart}.`,
        toast: pushToast("matcha", `Logged ${preset.label}${shopPart}`),
      });
    },
    onSaveTastingAndApplyDialIn(
      submission: UiCuppingSubmission,
      mode: SaveTastingApplyMode,
    ): void {
      const state = store.getState();
      const coffee =
        state.workspace.coffees.find(
          (c) => c.id === submission.coffeeId || c.coffeeId === submission.coffeeId,
        ) ??
        state.workspace.coffees[0] ??
        FALLBACK_COFFEE_BAG;
      const priorCount = state.workspace.tastings.filter(
        (t) => t.coffeeId === coffee.coffeeId,
      ).length;
      const baseRecord = buildTastingFromSubmission(
        submission,
        coffee,
        state.activeRecipe,
        state.timer.elapsedS,
        priorCount,
      );
      const record: TastingRecord =
        mode === "save_and_lock_gold"
          ? { ...baseRecord, dialIn: { ...baseRecord.dialIn, symptom: "great", locked: true } }
          : baseRecord;

      let nextWorkspace = workspace.addTastingRecord(record);
      if (state.stallRescueActive) {
        const clearedScene: Scene3DState = { ...state.scene3d, stallRescueActive: false };
        store.setState({ stallRescueActive: false, scene3d: clearedScene });
        stage3d.updateState(clearedScene);
      }

      if (mode === "save_and_lock_gold") {
        workspace.setDialInOverride(coffee.coffeeId, null);
        nextWorkspace = workspace.lockGoldForCoffee(coffee.id, record);
        const advice = diagnoseBrew("great", state.activeRecipe ?? undefined, {
          methodId: state.activeMethodId,
          techniqueId: state.activeTechniqueId,
        });
        audio.playCue("finish");
        audio.playVoiceClip("dialed_in", "Gold recipe locked.");
        store.setState({
          workspace: nextWorkspace,
          activeCoffeeId: coffee.id,
          selectedSymptom: "great",
          dialInAdvice: advice,
          nextRecipePreview: null,
          statusMessage: `Saved tasting & locked Gold Cup recipe for "${coffee.name}".`,
          toast: pushToast("yuzu", `Gold Cup locked for ${coffee.name}!`),
        });
        return;
      }

      if (mode === "save_and_dial" && submission.symptom && submission.symptom !== "great") {
        store.setState({
          workspace: nextWorkspace,
          activeCoffeeId: coffee.id,
        });
        actions.onApplyDialIn(submission.symptom);
        const advice = diagnoseBrew(submission.symptom, store.getState().activeRecipe ?? undefined, {
          methodId: store.getState().activeMethodId,
          techniqueId: store.getState().activeTechniqueId,
        });
        store.setState({
          statusMessage: `Saved tasting (${submission.ratingStars}★) & tuned next brew for "${advice.symptomLabel}".`,
          toast: pushToast("matcha", `Saved taste & tuned next brew: ${advice.symptomLabel}`),
        });
        return;
      }

      // save_only (or save_and_dial when symptom is 'great' / unset)
      audio.playCue("finish");
      audio.playVoiceClip("cup_saved", "Tasting logged.");
      const symptom = submission.symptom;
      if (symptom === "great") {
        workspace.setDialInOverride(coffee.coffeeId, null);
      }
      const advice = symptom
        ? diagnoseBrew(symptom, state.activeRecipe ?? undefined, {
            methodId: state.activeMethodId,
            techniqueId: state.activeTechniqueId,
          })
        : null;
      if (submission.goToDialInAfter) {
        router.navigate("dial-in");
      }
      store.setState({
        workspace: nextWorkspace,
        selectedSymptom: symptom,
        dialInAdvice: advice,
        nextRecipePreview: advice ? previewNextRecipe(advice) : null,
        statusMessage: `Logged tasting (${submission.ratingStars}★) — ${nextWorkspace.counts.brewCount} total brews.`,
        toast: pushToast("matcha", `Tasting saved (${submission.ratingStars}★)`),
      });
    },
    onSaveTasting(submission: UiCuppingSubmission): void {
      const state = store.getState();
      const coffee =
        state.workspace.coffees.find((c) => c.id === submission.coffeeId || c.coffeeId === submission.coffeeId) ??
        state.workspace.coffees[0] ??
        FALLBACK_COFFEE_BAG;
      const priorCount = state.workspace.tastings.filter((t) => t.coffeeId === coffee.coffeeId).length;
      const record = buildTastingFromSubmission(
        submission,
        coffee,
        state.activeRecipe,
        state.timer.elapsedS,
        priorCount,
      );
      const nextWorkspace = workspace.addTastingRecord(record);
      audio.playCue("finish");
      audio.playVoiceClip("cup_saved", "Tasting logged.");

      const symptom = submission.symptom;
      if (symptom === "great") {
        workspace.setDialInOverride(coffee.coffeeId, null);
      }
      const advice = symptom
        ? diagnoseBrew(symptom, state.activeRecipe ?? undefined, {
            methodId: state.activeMethodId,
            techniqueId: state.activeTechniqueId,
          })
        : null;

      if (submission.goToDialInAfter) {
        router.navigate("dial-in");
      }
      store.setState({
        workspace: nextWorkspace,
        selectedSymptom: symptom,
        dialInAdvice: advice,
        nextRecipePreview: advice ? previewNextRecipe(advice) : null,
        statusMessage: `Logged tasting (${submission.ratingStars}★) — ${nextWorkspace.counts.brewCount} total brews.`,
        toast: pushToast("matcha", `Tasting saved (${submission.ratingStars}★)`),
      });
    },
    onSelectDialInSymptom(symptom: DialInSymptomId): void {
      const state = store.getState();
      const advice = diagnoseBrew(symptom, state.activeRecipe ?? undefined, {
        methodId: state.activeMethodId,
        techniqueId: state.activeTechniqueId,
      });
      store.setState({
        selectedSymptom: symptom,
        dialInAdvice: advice,
        nextRecipePreview: previewNextRecipe(advice),
        statusMessage: `Dial-in diagnosis: ${advice.symptomLabel}.`,
      });
    },
    onApplyDialIn(symptom: DialInSymptomId): void {
      const state = store.getState();
      const coffee =
        state.workspace.coffees.find(
          (c) => c.id === state.activeCoffeeId || c.coffeeId === state.activeCoffeeId,
        ) ??
        state.workspace.coffees[0] ??
        FALLBACK_COFFEE_BAG;
      const advice = diagnoseBrew(symptom, state.activeRecipe ?? undefined, {
        methodId: state.activeMethodId,
        techniqueId: state.activeTechniqueId,
      });

      if (symptom === "great") {
        workspace.setDialInOverride(coffee.coffeeId, null);
      } else {
        // BT-058: Compute actual clamped before/after recipes so tempDeltaF/grindDeltaUm/ratioDelta
        // NEVER wind up invisibly past physical bounds (e.g. 210°F cap -> Too Bitter drops to 206°F immediately!)
        const existing = workspace.getDialInOverride(coffee.coffeeId);
        const baseSpec = BREW_METHODS[state.activeMethodId];
        const { rawRecipe: unadjustedBase } = computeRecipeForState(state, {
          coffeeId: coffee.id,
          dialInOverride: null,
        });
        const baseRatio = state.manualRatio ?? unadjustedBase.ratio;
        const clampedNextRatio = Math.max(
          baseSpec.minRatio,
          Math.min(
            baseSpec.maxRatio,
            Number((baseRatio + (existing?.ratioDelta ?? 0) + advice.nextBrewDeltas.ratioDelta).toFixed(2)),
          ),
        );
        const effectiveRatioDelta = Number((clampedNextRatio - baseRatio).toFixed(2));

        const { rawRecipe: baseAtNewRatio, recipe: beforeRecipe } = computeRecipeForState(state, {
          coffeeId: coffee.id,
          ratioDelta: effectiveRatioDelta - (existing?.ratioDelta ?? 0),
          dialInOverride: existing,
        });
        const appliedStep = applyRecipeDialInDeltas(
          beforeRecipe,
          {
            grindDeltaUm: advice.nextBrewDeltas.grindDeltaUm,
            tempDeltaF: state.activeMethodId === "cold" ? 0 : advice.nextBrewDeltas.tempDeltaF,
            timeDeltaS: advice.nextBrewDeltas.timeDeltaS,
          },
          state.workspace.prefs.calibrations[beforeRecipe.grinderId],
        );

        const nextOverride: PersistedDialInOverride = {
          symptom,
          grindDeltaUm: Math.round(appliedStep.grindUm - baseAtNewRatio.grindUm),
          tempDeltaF:
            state.activeMethodId === "cold"
              ? 0
              : Number((appliedStep.tempF - baseAtNewRatio.tempF).toFixed(1)),
          ratioDelta: effectiveRatioDelta,
          timeDeltaS: Math.round(appliedStep.totalTimeS - baseAtNewRatio.totalTimeS),
          appliedAt: new Date().toISOString(),
        };
        workspace.setDialInOverride(coffee.coffeeId, nextOverride);
      }

      const latestWorkspace = workspace.getWorkspace();

      audio.playCue("step");
      audio.playVoiceClip("dialed_in", "Next cup adjusted.");

      // BT-051: Reset timer to idle 00:00 AND recompute activeRecipe synchronously BEFORE navigating
      // to `#/brew` so BrewStudio renders with the fresh recipe + synced banner + idle Start Pour button!
      timer.reset();
      store.setState({
        workspace: latestWorkspace,
        activeCoffeeId: coffee.id,
        selectedSymptom: symptom,
        dialInAdvice: advice,
      });
      recomputeActiveRecipe({ coffeeId: coffee.id });
      const adjustedRecipe = store.getState().activeRecipe;

      router.navigate("brew");
      store.setState({
        nextRecipePreview: adjustedRecipe,
        statusMessage: `Applied next-cup dial-in adjustments for '${advice.symptomLabel}'.`,
        toast: pushToast("cobalt", `Next cup tuned: ${advice.symptomLabel}`),
      });
    },
    async onCheckForUpdates(): Promise<UpdateCheckResult> {
      const result = await checkForAppUpdate();
      if (result.status === "up-to-date") {
        store.setState({
          statusMessage: `Up to date • Build ${result.currentBuildId}`,
          toast: pushToast("matcha", `Up to date · Build ${result.currentBuildId}`),
        });
      } else if (result.status === "update-available") {
        store.setState({
          statusMessage: `New build ${result.remoteBuildId ?? ""} ready — refreshing cleanly.`,
          toast: pushToast("cobalt", `Update ${result.remoteBuildId ?? ""} ready — reloading…`),
        });
        if (typeof globalThis.window?.location?.reload === "function") {
          globalThis.window.setTimeout(() => {
            globalThis.window.location.reload();
          }, 350);
        }
      } else {
        store.setState({
          statusMessage: `Offline or local dev build (${result.currentBuildId}).`,
          toast: pushToast("yuzu", `Current build: ${result.currentBuildId}`),
        });
      }
      return result;
    },
    onLockGoldRecipe(): void {
      const state = store.getState();
      const coffee =
        state.workspace.coffees.find((c) => c.id === state.activeCoffeeId) ??
        state.workspace.coffees[0] ??
        FALLBACK_COFFEE_BAG;
      const fallbackRecord = buildTastingFromSubmission(
        {
          scoreKind: "quick",
          coffeeId: coffee.id,
          ratingStars: 5,
          makeAgain: "yes",
          quickAreas: { taste: "good", sweetness: "good", acidity: "good", body: "good" },
          flavorsLiked: coffee.bagNotes.slice(0, 3),
          flavorsNotLiked: [],
          symptom: "great",
          generalNotes: "Locked as Gold Cup recipe.",
        },
        coffee,
        state.activeRecipe,
        state.timer.elapsedS,
        state.workspace.tastings.filter((t) => t.coffeeId === coffee.coffeeId).length,
      );
      workspace.setDialInOverride(coffee.coffeeId, null);
      const nextWorkspace = workspace.lockGoldForCoffee(coffee.id, fallbackRecord);
      audio.playCue("finish");
      audio.playVoiceClip("dialed_in", "Gold recipe locked.");
      store.setState({
        workspace: nextWorkspace,
        statusMessage: `Locked Gold Cup recipe for "${coffee.name}".`,
        toast: pushToast("yuzu", `Gold Cup locked for ${coffee.name}`),
      });
    },
  };

  return {
    actions,
    recomputeActiveRecipe,
    clearToast,
    dispose(): void {
      stopXBloomDryRun(true);
      stopScaleDryRun(true);
      if (toastTimer !== null) {
        clearTimeout(toastTimer);
        toastTimer = null;
      }
    },
  };
}

export function isValidUiRoute(route: string): route is AppRoute {
  return (
    route === "home" ||
    route === "shelf" ||
    route === "entry" ||
    route === "gear" ||
    route === "brew" ||
    route === "cupping" ||
    route === "dial-in" ||
    route === "shop" ||
    route === "lab"
  );
}
