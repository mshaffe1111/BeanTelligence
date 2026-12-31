import {
  ALL_BREW_METHOD_IDS,
  applyCustomPourPulses,
  applyPhilips5500BrewCompletion,
  applyRecipeDialInDeltas,
  boilingPointAtAltitudeC,
  BREW_METHOD_LIST,
  BREW_METHODS,
  buildBrewRecipeFromPhilips5500,
  buildBrewRecipeFromXBloomCard,
  buildBeanToRecipeProof,
  buildDialInTrail,
  buildGoldRecipeSharePayloadFromRecipe,
  buildMidBrewStallRescuePlan,
  buildSalamiSplitPourLesson,
  buildTastingPassportStamps,
  buildUsualCafeOrders,
  BUILTIN_XBLOOM_REFERENCE_CARDS,
  clampXBloomCardToAltitude,
  classifyBagFlavorPalette,
  computeBlindPalateMatch,
  computeCupCoolingCurve,
  computeCvaTotal,
  computeJoyPerDollarHallOfFame,
  decodeGoldRecipeShareCode,
  diagnoseBrew,
  encodeGoldRecipeShareCode,
  encodeXBloomNfcPayload,
  findGrinderByNameOrId,
  formatPhilips5500TechniqueDetail,
  getContextualLearningCards,
  getMethodWaterBounds,
  getWaterProfile,
  GRINDER_PROFILES,
  isShopDrinkFavorite,
  isTechniqueCompatible,
  KALITA_VARIANTS,
  micronsToGrinderSetting,
  normalizeNfcUid,
  normalizePhilips5500MachineState,
  parseLegacyPhilipsTechniqueDetail,
  parseQuickAddCoffeeLine,
  parseXBloomCardToCoffeeAndRecipe,
  recommendBestBrewersForBag,
  recommendMorningConciergePicks,
  recommendPhilips5500SettingsForBag,
  sampleCupCoolingTimeline,
  setPhilips5500HopperStep,
  snapXBloomRpm,
  splitVolumeIntoFirmwareSubPackets,
  synthesizeBrewRecipe,
  synthesizeXBloomCardFromRecipe,
  techniquesForMethod,
  validateCoffeeBag,
  XBLOOM_CUP_DOSE_LIMITS_G,
} from "../core/index.ts";
import { solveRefractometerExtraction } from "../core/calculators/index.ts";
import type {
  AiPromptOptions,
  BagFlavorPalette,
  BlindPalateMatchResult,
  BrewMethodId,
  BrewRecipe,
  BrewRecipeRequest,
  BrewTechniqueId,
  CoffeeBag,
  CoffeeLearningCard,
  CoolingVesselId,
  CupCoolingCurveResult,
  CupCoolingTimelinePoint,
  CustomPourPulseInput,
  CvaAffectiveData,
  DialInAdvice,
  DialInSymptomId,
  DialInTrailEntry,
  ExperienceLevel,
  JoyPerDollarEntry,
  MidBrewStallRescuePlan,
  MorningConciergeReport,
  OmniParticleCalibration,
  ParsedXBloomImport,
  Philips5500MachineState,
  PriceBagRecord,
  Pulse46Options,
  SalamiSplitPourLesson,
  Scene3DState,
  ShopDrinkRecord,
  SoundMode,
  TasteAnalyticsFilter,
  TastingPassportStamp,
  TastingRecord,
  TempUnit,
  UsualCafeOrderPreset,
  WaterProfileKey,
  WorkspaceTasteAnalytics,
  XBloomModelId,
  XBloomRecipeCard,
} from "../core/index.ts";
import type { TimeOfDayMood } from "../scene3d/index.ts";
import type {
  BagPhotoScanResult,
  BarIntentFocus,
  BeanBrewerMatchItem,
  BeanBrewerMatchReport as UiBeanBrewerMatchReport,
  BeanRecipeProofItem as UiBeanRecipeProofItem,
  CameraPreset,
  CoffeeSpendViewModel,
  KalitaVariantId,
  PostPourSipObservation,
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
import { buildPreviewScene3DState, createPlanFromRecipe } from "./brewTimer.ts";
import type { BrewScene3DState, BrewTimerController } from "./brewTimer.ts";
import { buildHomeGreetingLine } from "./greetings.ts";
import type { AppHardwarePort } from "./hardware/bleAdapter.ts";
import {
  ANDROID_APK_DOWNLOAD_URL,
  isAndroidWebBrowser,
  isNativeAndroidApk,
} from "./hardware/xbloomBle.ts";
import { resolveXBloomRoasterFromXid } from "./hardware/xbloomNfc.ts";
import type {
  XBloomMachinePhase,
  XBloomOrchestrator,
} from "./hardware/xbloomOrchestrator.ts";
import type { PersistenceAdapter } from "./persistence.ts";
import { formatEntryHash } from "./router.ts";
import type { AppRoute, AppRouter } from "./router.ts";
import { buildShelfBagCards, computeCoffeeSpendViewModel } from "./shelfSelectors.ts";
import type { Stage3DBridge } from "./stageBridge.ts";
import { clampMethodWaterG, setTasteAnalyticsFilter } from "./store.ts";
import type {
  AppQuickBrewState,
  AppState,
  AppStore,
  CompletedBrewSetupSnapshot,
  HardwareUiRuntimeState,
} from "./store.ts";
import { checkForAppUpdate, getCurrentBuildId } from "./updateCheck.ts";
import type { UpdateCheckResult } from "./updateCheck.ts";
import { scanCoffeeBagPhoto } from "./vision/bagPhotoScanner.ts";
import { normalizeKalitaVariant } from "./workspaceController.ts";
import type {
  ActiveFilterMedium,
  KettleHeatingMode,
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
  readonly kettleHeatingMode: KettleHeatingMode;
  readonly kalitaVariant: KalitaVariantId;
  readonly brewerMatchReport: UiBeanBrewerMatchReport | null;
  readonly beanRecipeProof: readonly UiBeanRecipeProofItem[];
  readonly philipsMachine: Philips5500MachineState;
  readonly customPourPulses: readonly CustomPourPulseInput[] | null;
  readonly learningCards: readonly CoffeeLearningCard[];
  readonly activeBagPalette: BagFlavorPalette;
  readonly shelfBags: readonly ShelfBagCardViewModel[];
  readonly usualCafeOrders: readonly UsualCafeOrderPreset[];
  readonly stallRescueActive: boolean;
  readonly stallRescuePlan: MidBrewStallRescuePlan | null;
  readonly previewStepIndex: number | null;
  readonly lastCompletedBrewSetup: CompletedBrewSetupSnapshot | null;
  readonly lastBagPhotoScan: BagPhotoScanResult | null;
  readonly quickBrew: AppQuickBrewState;
  readonly coffeeSpend: CoffeeSpendViewModel;
  readonly omniCalibration: OmniParticleCalibration | null;
  readonly hardware: UiHardwareSnapshot;
  readonly scene3d: BrewScene3DState;
  readonly buildId: string;
  readonly localHourOverride: number | null;
  readonly timeOfDayMood: TimeOfDayMood;
  readonly postPourSipNotes: readonly PostPourSipObservation[];
  readonly coolingVessel: CoolingVesselId;
  readonly coolingCurve: CupCoolingCurveResult | null;
  readonly coolingTimeline: readonly CupCoolingTimelinePoint[];
  readonly salamiSplitPourLesson: SalamiSplitPourLesson;
  readonly blindPalateMatch: BlindPalateMatchResult | null;
  readonly morningConciergeReport: MorningConciergeReport;
  readonly joyPerDollarHallOfFame: readonly JoyPerDollarEntry[];
  readonly tastingPassportStamps: readonly TastingPassportStamp[];
  readonly activeGoldShareCode: string | null;
}

export type ExtendedCuppingSubmission = UiCuppingSubmission & {
  readonly editingTastingId?: string | null;
  readonly clearMeasuredTds?: boolean;
};

type TastingBrewWithMeasured = TastingRecord["brew"] & {
  tdsMeasured?: boolean;
};

function computeMeasuredEyPct(params: {
  methodId: BrewMethodId;
  doseG?: number;
  waterG?: number;
  outG?: number;
  tdsPct: number;
}): number | undefined {
  const doseG =
    typeof params.doseG === "number" && Number.isFinite(params.doseG) && params.doseG > 0
      ? params.doseG
      : 18;
  const waterPouredG =
    typeof params.waterG === "number" && Number.isFinite(params.waterG) && params.waterG > 0
      ? params.waterG
      : 288;
  const isPressure =
    params.methodId === "espresso" ||
    params.methodId === "moka" ||
    params.methodId === "philips5500";
  const hasDistinctOutG =
    typeof params.outG === "number" &&
    Number.isFinite(params.outG) &&
    params.outG > 0 &&
    (isPressure || params.outG < waterPouredG * 0.96);
  const solved = solveRefractometerExtraction({
    methodId: params.methodId,
    doseG,
    waterPouredG,
    ...(hasDistinctOutG ? { beverageWeightG: params.outG } : {}),
    tdsPct: params.tdsPct,
  });
  return solved.ok && Number.isFinite(solved.primaryEyPct) && solved.primaryEyPct > 0
    ? Number(solved.primaryEyPct.toFixed(2))
    : undefined;
}

export interface ExtendedUiActions extends UiActions {
  onNavigate(route: AppRoute): void;
  onSelectCoffee(coffeeId: string, nextRoute?: AppRoute): void;
  onStartEditCoffee(coffeeId: string | null): void;
  onStartNewCoffeeFlow(): void;
  onClearEntryDraft(): void;
  onToggleQuickBrewMode(active: boolean): void;
  onUpdateQuickBrew(patch: Partial<Omit<AppQuickBrewState, "active">>): void;
  onUpdateCoffee(bag: CoffeeBag): void;
  onToggleBagFinished(coffeeId: string): void;
  onQuickRepeatBrewFromHome(coffeeId?: string): void;
  onSetBagStorageStatus(coffeeId: string, status: ShelfStorageStatus): void;
  onSetBagRemainingGrams(coffeeId: string, remainingG: number | null): void;
  onQuickAddCoffee(rawLine: string, brewImmediately: boolean): CoffeeBag | null;
  onScanBagPhoto(file: File): Promise<BagPhotoScanResult>;
  onToggleMidBrewStallRescue(active?: boolean): void;
  onSelectBrewPreviewStep(stepIndex: number | null): void;
  onSaveTastingAndApplyDialIn(
    submission: ExtendedCuppingSubmission,
    mode: SaveTastingApplyMode,
  ): void;
  onUpdateTasting(
    tastingId: string,
    submission: ExtendedCuppingSubmission,
    applyMode?: SaveTastingApplyMode,
  ): void;
  onQuickSaveTastingTds(tastingId: string, tdsPct: number, eyPct?: number): void;
  onDeleteTasting(tastingId: string): void;
  onLogUsualCafeOrder(presetId: string): void;
  onSetKettleHeatingMode(mode: KettleHeatingMode): void;
  onSelectKalitaVariant(variantId: KalitaVariantId): void;
  onOptimizeCustomBagForXBloom(bag: CoffeeBag): void;
  onUpdatePhilipsMachine(patch: Partial<Philips5500MachineState>): void;
  onMatchPhilipsMachineToActiveBean(): void;
  onLoadHistoricalTryToBrew(tastingId: string): void;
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
  onLookupXBloomXid(xidOrUrl: string): Promise<ParsedXBloomImport | null>;
  onImportXBloomPayload(rawInput: string, applyToWorkspace?: boolean): ParsedXBloomImport;
  onImportXBloomSharePayload(rawInput: string, applyToWorkspace?: boolean): ParsedXBloomImport;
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
  onPlayDialDetentTick(): void;
  onPlayCardstockFlipRustle(): void;
  onPlayPassportStampThud(): void;
  onCoolingSweetSpotChime(): void;
  onRecordPostPourSip(obs: PostPourSipObservation, tempF: number): void;
  onImportGoldRecipeCode(
    code: string,
  ): { ok: boolean; message: string; grindLabel?: string };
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

const QUICK_BREW_COFFEE_ID = "__quick_brew__";

function buildEphemeralQuickBrewBag(qb: AppQuickBrewState): CoffeeBag {
  const cleanLabel = (qb.name?.trim() || qb.label?.trim() || "Quick Single-Dose Brew");
  const isDecaf = Boolean(qb.decaf || qb.halfCaf);
  const bagNotes =
    qb.bagNotes && qb.bagNotes.length > 0
      ? [...qb.bagNotes]
      : qb.halfCaf
        ? ["Half-Caf", "Balanced", "Sweet"]
        : ["Single Dose", "Clean", "Sweet"];
  return {
    id: QUICK_BREW_COFFEE_ID,
    coffeeId: QUICK_BREW_COFFEE_ID,
    roaster: qb.roaster?.trim() || "Single-Dose Quick Brew",
    name: cleanLabel,
    origin: qb.origin?.trim() || "Single Origin",
    ...(qb.region?.trim() ? { region: qb.region.trim() } : {}),
    ...(qb.varietal?.trim() ? { varietal: qb.varietal.trim() } : {}),
    species: "arabica",
    blend: false,
    roastLevel: qb.roastLevel ?? "medium_light",
    process: qb.process ?? "washed",
    decaf: isDecaf,
    ...(qb.halfCaf ? { decafProcess: "swiss_water" as const } : {}),
    elevationClass: qb.elevationClass ?? "high",
    ...(typeof qb.elevationM === "number" && Number.isFinite(qb.elevationM) && qb.elevationM > 0
      ? { elevationM: Math.round(qb.elevationM) }
      : {}),
    ...(qb.roastDate?.trim() ? { roastDate: qb.roastDate.trim() } : {}),
    bagNotes,
    bagNotesRaw: bagNotes.join(", "),
  };
}

function resolveActiveCoffeeForState(
  state: Readonly<AppState>,
  coffeeIdOverride?: string | null,
): CoffeeBag | null {
  if (state.quickBrew.active && coffeeIdOverride === undefined) {
    return buildEphemeralQuickBrewBag(state.quickBrew);
  }
  const targetId = coffeeIdOverride !== undefined ? coffeeIdOverride : state.activeCoffeeId;
  if (targetId === QUICK_BREW_COFFEE_ID) {
    return buildEphemeralQuickBrewBag(state.quickBrew);
  }
  return (
    state.workspace.coffees.find((c) => c.id === targetId || c.coffeeId === targetId) ??
    state.workspace.coffees[0] ??
    null
  );
}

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

function isPhilipsMethodId(methodId: string): boolean {
  return methodId === "philips5500";
}

function isBuiltInMachineGrinderId(grinderId: string): boolean {
  return grinderId === "xbloom-omni" || grinderId === "philips-5500-ceramic";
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
  // BT-179: Built-in machine grinders (xBloom Omni / Philips 5500 ceramic) NEVER inherit
  // standalone DiFluid Omni optical calibration from a manual hand/flat grinder.
  if (isBuiltInMachineGrinderId(grinderId)) return undefined;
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
  // BT-179: Sync header recipe tempC/tempF directly to Pour 1's rounded tempC so
  // #/gear Live Strip and XBloomCockpit never drift by 1-3°F on multi-temp pour cards.
  const firstPourTempC =
    typeof clampedCard.pours[0]?.tempC === "number" &&
    Number.isFinite(clampedCard.pours[0].tempC)
      ? clampedCard.pours[0].tempC
      : clampedCard.pours[0]?.effectiveTempC;
  const syncedTempC =
    typeof firstPourTempC === "number" && Number.isFinite(firstPourTempC)
      ? Math.round(firstPourTempC)
      : built.tempC;
  const syncedTempF =
    typeof firstPourTempC === "number" && Number.isFinite(firstPourTempC)
      ? Math.round((syncedTempC * 9) / 5 + 32)
      : built.tempF;
  return {
    ...built,
    tempC: syncedTempC,
    tempF: syncedTempF,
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
    kettleHeatingMode?: KettleHeatingMode;
    kalitaVariant?: KalitaVariantId;
    philipsMachine?: Philips5500MachineState;
    pulse46?: Pulse46Options;
    iceSharePct?: number;
    ratioDelta?: number;
    dialInOverride?: PersistedDialInOverride | null;
  },
): { coffee: CoffeeBag; rawRecipe: BrewRecipe; recipe: BrewRecipe } {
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
  const kettleHeatingMode = overrides?.kettleHeatingMode ?? state.kettleHeatingMode;
  const kalitaVariant = overrides?.kalitaVariant ?? state.kalitaVariant;
  const pulse46 = overrides?.pulse46 ?? state.pulse46;
  const iceSharePct = overrides?.iceSharePct ?? state.iceSharePct;

  const coffee =
    resolveActiveCoffeeForState(state, overrides?.coffeeId) ?? FALLBACK_COFFEE_BAG;

  const baseSpec = BREW_METHODS[methodId];
  const dialOverride = overrides?.dialInOverride ?? null;
  const combinedRatioDelta = (overrides?.ratioDelta ?? 0) + (dialOverride?.ratioDelta ?? 0);

  const baseRequest: BrewRecipeRequest & {
    filterMedium?: ActiveFilterMedium;
    kalitaVariant?: KalitaVariantId;
  } = {
    coffee,
    methodId,
    techniqueId,
    grinderId,
    grinderCalibration: state.workspace.prefs.calibrations[grinderId],
    omniCalibration: resolveEffectiveOmniCalibration(state.workspace, grinderId),
    ...(filterMedium ? { filterMedium } : {}),
    ...(methodId === "kalita" ? { kalitaVariant } : {}),
    kettleHeatingMode: kettleHeatingMode === "stovetop" ? "stovetop" : "electric_pid",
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

interface CuppingSetupOverride {
  readonly methodId?: BrewMethodId;
  readonly brewMethod?: string;
  readonly grindSetting?: string;
  readonly doseG?: number;
  readonly waterG?: number;
  readonly tempF?: number;
  readonly brewTimeS?: number;
}

function resolveOverrideMethodId(raw?: string): BrewMethodId | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (trimmed in BREW_METHODS) return trimmed as BrewMethodId;
  const low = trimmed.toLowerCase();
  for (const spec of BREW_METHOD_LIST) {
    if (
      spec.id.toLowerCase() === low ||
      spec.name.toLowerCase() === low ||
      spec.shortName.toLowerCase() === low ||
      spec.legacyDisplayNames.some((alias) => alias.toLowerCase() === low)
    ) {
      return spec.id;
    }
  }
  return null;
}

function buildTastingFromSubmission(
  submission: UiCuppingSubmission,
  coffee: CoffeeBag,
  recipe: BrewRecipe | null,
  elapsedS: number,
  priorAttemptCount: number,
  philipsMachine?: Philips5500MachineState,
  liveScaleWeightG?: number | null,
  completedSetup?: CompletedBrewSetupSnapshot | null,
): TastingRecord {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const id = `taste_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const setupOverride = (
    submission as UiCuppingSubmission & { readonly setupOverride?: CuppingSetupOverride }
  ).setupOverride;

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
  const baseMethodId = recipe?.methodId ?? "v60";
  const resolvedOverrideMethod =
    resolveOverrideMethodId(setupOverride?.methodId) ??
    resolveOverrideMethodId(setupOverride?.brewMethod);
  const methodId: BrewMethodId = resolvedOverrideMethod ?? baseMethodId;
  const philipsTechniqueDetail =
    methodId === "philips5500" && philipsMachine
      ? formatPhilips5500TechniqueDetail(philipsMachine)
      : undefined;

  const matchingCompleted =
    completedSetup &&
    (completedSetup.coffeeId === coffee.id || completedSetup.coffeeId === coffee.coffeeId)
      ? completedSetup
      : null;

  // BT-167, BT-170 & BT-181: Honor Quick Taste setupOverride edits & carry forward
  // completed brew snapshot (exact stopwatch elapsedS + exact tempF) & measured BLE scale weight
  const resolvedDoseG =
    typeof setupOverride?.doseG === "number" &&
    Number.isFinite(setupOverride.doseG) &&
    setupOverride.doseG > 0
      ? Number(setupOverride.doseG.toFixed(1))
      : matchingCompleted?.doseG ?? recipe?.doseG;
  const resolvedWaterG =
    typeof setupOverride?.waterG === "number" &&
    Number.isFinite(setupOverride.waterG) &&
    setupOverride.waterG > 0
      ? Math.round(setupOverride.waterG)
      : matchingCompleted?.waterG ?? recipe?.waterG;
  const resolvedRatio =
    resolvedDoseG && resolvedWaterG && (setupOverride?.doseG || setupOverride?.waterG)
      ? Number((resolvedWaterG / resolvedDoseG).toFixed(2))
      : recipe?.ratio;
  const resolvedTempF =
    typeof setupOverride?.tempF === "number" &&
    Number.isFinite(setupOverride.tempF) &&
    setupOverride.tempF >= 32 &&
    setupOverride.tempF <= 215
      ? Number(setupOverride.tempF.toFixed(1))
      : matchingCompleted?.tempF ?? recipe?.tempF;
  const resolvedTempC =
    typeof setupOverride?.tempF === "number" && Number.isFinite(setupOverride.tempF)
      ? Number((((resolvedTempF! - 32) * 5) / 9).toFixed(1))
      : matchingCompleted?.tempC ??
        (resolvedTempF !== undefined
          ? Number((((resolvedTempF - 32) * 5) / 9).toFixed(1))
          : recipe?.tempC);
  const resolvedGrindSetting =
    typeof setupOverride?.grindSetting === "string" && setupOverride.grindSetting.trim()
      ? setupOverride.grindSetting.trim()
      : matchingCompleted?.grindSetting || recipe?.grinderSettingLabel;
  const resolvedActualTimeS =
    typeof setupOverride?.brewTimeS === "number" &&
    Number.isFinite(setupOverride.brewTimeS) &&
    setupOverride.brewTimeS > 0
      ? Math.round(setupOverride.brewTimeS)
      : matchingCompleted && matchingCompleted.elapsedS > 0
        ? Math.round(matchingCompleted.elapsedS)
        : elapsedS > 5
          ? Math.round(elapsedS)
          : recipe?.totalTimeS;
  const candidateScaleG =
    typeof liveScaleWeightG === "number" &&
    Number.isFinite(liveScaleWeightG) &&
    liveScaleWeightG > 10
      ? liveScaleWeightG
      : matchingCompleted?.measuredWeightG;
  const measuredScaleOutG =
    typeof candidateScaleG === "number" &&
    Number.isFinite(candidateScaleG) &&
    candidateScaleG > 10
      ? Number(candidateScaleG.toFixed(1))
      : undefined;
  const resolvedOutG =
    setupOverride?.waterG !== undefined
      ? resolvedWaterG
      : measuredScaleOutG ?? recipe?.expectedYieldG;

  const hasMeasuredTds =
    typeof submission.measuredTdsPct === "number" &&
    Number.isFinite(submission.measuredTdsPct) &&
    submission.measuredTdsPct > 0;
  const resolvedMeasuredTdsPct = hasMeasuredTds
    ? Number(submission.measuredTdsPct!.toFixed(2))
    : undefined;
  const resolvedMeasuredEyPct = hasMeasuredTds
    ? typeof submission.measuredEyPct === "number" &&
      Number.isFinite(submission.measuredEyPct) &&
      submission.measuredEyPct > 0
      ? Number(submission.measuredEyPct.toFixed(2))
      : computeMeasuredEyPct({
          methodId,
          doseG: resolvedDoseG,
          waterG: resolvedWaterG,
          outG: resolvedOutG,
          tdsPct: resolvedMeasuredTdsPct!,
        })
    : undefined;

  const brewSnapshot: TastingBrewWithMeasured = {
    methodId,
    methodRaw:
      setupOverride?.brewMethod && !resolvedOverrideMethod
        ? setupOverride.brewMethod.trim()
        : BREW_METHODS[methodId].name,
    techniqueId: recipe?.techniqueId ?? "standard",
    ...(philipsTechniqueDetail ? { techniqueDetail: philipsTechniqueDetail } : {}),
    attempt: priorAttemptCount + 1,
    doseG: resolvedDoseG,
    waterG: resolvedWaterG,
    ratio: resolvedRatio,
    ratioRecommended: recipe?.ratio,
    tempF: resolvedTempF,
    tempC: resolvedTempC,
    tempRecommendedF: recipe?.tempF,
    grindTargetUm: recipe?.grindUm,
    grindSetting: resolvedGrindSetting,
    grinderName: recipe?.grinderName,
    targetTimeS: recipe?.totalTimeS,
    actualTimeS: resolvedActualTimeS,
    outG: resolvedOutG,
    tdsPct: resolvedMeasuredTdsPct,
    tdsMeasured: hasMeasuredTds,
    eyPct: resolvedMeasuredEyPct,
    eyModelPct: recipe?.predictedEyPct,
    eyTotalPct: recipe?.predictedEyTotalWaterPct,
  };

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
    brew: brewSnapshot,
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
    ...(methodId === "philips5500" && philipsMachine
      ? { setupJson: { machine: { ...philipsMachine } } }
      : {}),
    rawExtra: {},
  };
}

export function buildUiViewModel(
  state: Readonly<AppState>,
  workspace: WorkspaceController,
): ExtendedUiViewModel {
  const resolvedGrinder = resolveGrinderId(state.activeGrinderId);
  const activeCoffee = resolveActiveCoffeeForState(state);

  const dialInTrail =
    activeCoffee && activeCoffee.id !== QUICK_BREW_COFFEE_ID
      ? buildDialInTrail(state.workspace.tastings, activeCoffee)
      : [];
  const shopHomePlace = workspace.getShopHomePlace();
  const tasteAnalytics = workspace.getTasteAnalytics(
    state.tasteAnalyticsFilter,
    activeCoffee && activeCoffee.id !== QUICK_BREW_COFFEE_ID
      ? activeCoffee.id
      : state.activeCoffeeId,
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
    pendingNfcUid: hw.pendingNfcUid,
    lastMachineScannedPodId: hw.lastMachineScannedPodId,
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
    gpu3dSummary:
      hw.gpu3dSummary ||
      (state.stage3dBackend && state.stage3dBackend !== "initializing"
        ? state.stage3dBackend
        : "WebGL2 · Studio Shader"),
    isNativeAndroidApk: isNativeAndroidApk(),
    isAndroidBrowser: isAndroidWebBrowser(),
    androidApkDownloadUrl: ANDROID_APK_DOWNLOAD_URL,
  };

  const activeBagPalette = classifyBagFlavorPalette(activeCoffee);
  const shelfBags = buildShelfBagCards({
    coffees: state.workspace.coffees,
    tastings: state.workspace.tastings,
    priceBags: state.workspace.priceBags,
    activeCoffeeId: state.quickBrew.active ? null : state.activeCoffeeId,
    tempUnit: state.tempUnit,
    overrides: workspace.getBagShelfOverrides(),
  });
  const coffeeSpend = computeCoffeeSpendViewModel({
    coffees: state.workspace.coffees,
    priceBags: state.workspace.priceBags,
    shopDrinks: state.workspace.shopDrinks,
  });
  const usualCafeOrders = buildUsualCafeOrders(state.workspace.shopDrinks, 4);
  const stallRescuePlan =
    state.stallRescueActive && state.activeRecipe
      ? buildMidBrewStallRescuePlan(state.activeRecipe, state.timer.elapsedS, state.tempUnit)
      : null;
  const activeShelfCard = activeCoffee
    ? shelfBags.find(
        (s) => s.bag.id === activeCoffee.id || s.bag.coffeeId === activeCoffee.coffeeId,
      )
    : undefined;
  const rawMatchReport = activeCoffee
    ? recommendBestBrewersForBag(activeCoffee, {
        ownedBrewers: state.workspace.prefs.gear.ownedBrewers,
        remainingGrams: activeShelfCard?.remainingWeightG ?? activeCoffee.remainingG ?? null,
        activeMethodId: state.activeMethodId,
      })
    : null;
  const toUiMatchItem = (
    c: NonNullable<typeof rawMatchReport>["bestOverall"],
  ): BeanBrewerMatchItem => ({
    methodId: c.methodId,
    methodName: c.methodName,
    score: c.score,
    reason: c.headlineReason,
  });
  const runnerUpCandidate =
    rawMatchReport?.runnerUpOwned ??
    rawMatchReport?.topCandidates.find(
      (c) =>
        c.methodId !== rawMatchReport.bestOverall.methodId &&
        c.methodId !== rawMatchReport.bestOwned?.methodId,
    ) ??
    null;
  const brewerMatchReport: UiBeanBrewerMatchReport | null = rawMatchReport
    ? {
        bestOverall: toUiMatchItem(rawMatchReport.bestOverall),
        bestOwned: rawMatchReport.bestOwned ? toUiMatchItem(rawMatchReport.bestOwned) : null,
        runnerUp: runnerUpCandidate ? toUiMatchItem(runnerUpCandidate) : null,
      }
    : null;

  const effectiveOmniCal =
    resolveEffectiveOmniCalibration(state.workspace, resolvedGrinder) ?? null;

  const beanRecipeProof: readonly UiBeanRecipeProofItem[] = state.activeRecipe
    ? (() => {
        // BT-179: Feed the exact optical-calibrated D50 µm shown in the Grinder Dial Tile
        // into buildBeanToRecipeProof so there is 0 µm discrepancy between header and proof!
        const effectiveGrindUm = Math.round(
          typeof state.activeRecipe.predictedOpticalD50Um === "number" &&
            Number.isFinite(state.activeRecipe.predictedOpticalD50Um)
            ? state.activeRecipe.predictedOpticalD50Um
            : state.activeRecipe.grindUm,
        );
        const proofRecipe: BrewRecipe = {
          ...state.activeRecipe,
          grindUm: effectiveGrindUm,
        };
        return buildBeanToRecipeProof(activeCoffee, proofRecipe, {
          methodId: state.activeMethodId,
          tempUnit: state.tempUnit,
          effectiveGrindUm,
          isCardlessXbloom: state.activeMethodId === "xbloom",
          xbloomRpm: hw.activeXBloomCard?.rpm,
          xbloomGrindStep:
            typeof hw.activeXBloomCard?.grindSize === "number"
              ? hw.activeXBloomCard.grindSize
              : undefined,
          kalitaVariant: state.kalitaVariant,
        }).map((item) => ({
          factor: item.factorLabel,
          effect: item.recipeEffect,
        }));
      })()
    : [];

  const activeBrewTempF =
    state.activeRecipe?.tempF ?? Math.round((state.timer.scene3d.tempC * 9) / 5 + 32);
  const coolingCurve: CupCoolingCurveResult | null =
    state.timer.status === "complete"
      ? computeCupCoolingCurve(activeBrewTempF, state.coolingVessel, state.coolingElapsedS)
      : null;
  const coolingTimeline: readonly CupCoolingTimelinePoint[] =
    state.timer.status === "complete"
      ? sampleCupCoolingTimeline(activeBrewTempF, state.coolingVessel)
      : [];

  const salamiSplitPourLesson = buildSalamiSplitPourLesson(state.activeRecipe);
  const blindPalateMatch =
    state.blindFoilPeeled && state.blindPickedNotes.length > 0
      ? computeBlindPalateMatch(state.blindPickedNotes, activeCoffee?.bagNotes ?? [])
      : null;
  const effectiveHour = state.localHourOverride ?? new Date().getHours();
  const morningConciergeReport = recommendMorningConciergePicks(
    state.workspace.coffees,
    state.workspace.tastings,
    effectiveHour,
    state.conciergeMood,
  );
  const joyPerDollarHallOfFame = computeJoyPerDollarHallOfFame(
    state.workspace.coffees,
    state.workspace.priceBags,
    state.workspace.tastings,
  );
  const tastingPassportStamps = buildTastingPassportStamps(
    state.workspace.coffees,
    state.workspace.tastings,
    state.workspace.shopDrinks,
  );
  const activeGrinderProfile = GRINDER_PROFILES.find((g) => g.id === resolvedGrinder);
  const activeGoldShareCode = state.activeRecipe
    ? encodeGoldRecipeShareCode(
        buildGoldRecipeSharePayloadFromRecipe(activeCoffee, state.activeRecipe, {
          sourceGrinderName: activeGrinderProfile?.name,
          targetGrindUm: Math.round(
            typeof state.activeRecipe.predictedOpticalD50Um === "number" &&
              Number.isFinite(state.activeRecipe.predictedOpticalD50Um)
              ? state.activeRecipe.predictedOpticalD50Um
              : state.activeRecipe.grindUm,
          ),
          kalitaVariant: state.activeMethodId === "kalita" ? state.kalitaVariant : undefined,
        }),
      )
    : null;

  const enrichedScene3d: BrewScene3DState = {
    ...state.scene3d,
    methodId: state.activeMethodId,
    activeBagAccentHex: activeBagPalette.spineAccentHex ?? null,
    stallRescueActive: state.stallRescueActive,
    kalitaVariant: state.kalitaVariant,
    timeOfDayMood: state.timeOfDayMood,
    postPourCoolingTempF: coolingCurve?.estimatedCupTempF ?? state.postPourCoolingTempF,
    ...(state.stallRescueActive && state.scene3d.pourHeightCm
      ? {
          pourHeightCm: 3,
          pourTrajectory: "center_column" as const,
          pourRadiusMax01: 0.12,
        }
      : {}),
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
    kettleHeatingMode: state.kettleHeatingMode,
    kalitaVariant: state.kalitaVariant,
    brewerMatchReport,
    beanRecipeProof,
    philipsMachine: state.philipsMachine,
    customPourPulses: state.customPourPulses,
    learningCards: getContextualLearningCards(activeCoffee, state.activeRecipe),
    activeBagPalette,
    shelfBags,
    usualCafeOrders,
    stallRescueActive: state.stallRescueActive,
    stallRescuePlan,
    previewStepIndex: state.previewStepIndex,
    lastCompletedBrewSetup: state.lastCompletedBrewSetup,
    lastBagPhotoScan: state.lastBagPhotoScan,
    quickBrew: state.quickBrew,
    coffeeSpend,
    omniCalibration: effectiveOmniCal,
    buildId: getCurrentBuildId(),
    localHourOverride: state.localHourOverride,
    timeOfDayMood: state.timeOfDayMood,
    postPourSipNotes: state.postPourSipNotes,
    coolingVessel: state.coolingVessel,
    coolingCurve,
    coolingTimeline,
    salamiSplitPourLesson,
    blindPalateMatch,
    morningConciergeReport,
    joyPerDollarHallOfFame,
    tastingPassportStamps,
    activeGoldShareCode,
    pulse46: state.pulse46,
    iceSharePct: state.iceSharePct,

    activeRecipe: state.activeRecipe,
    scene3d: enrichedScene3d,
    timer: {
      running: state.timer.status === "running",
      elapsedS:
        state.route === "cupping" &&
        state.timer.elapsedS <= 0 &&
        state.lastCompletedBrewSetup &&
        state.lastCompletedBrewSetup.elapsedS > 0 &&
        state.lastCompletedBrewSetup.coffeeId === state.activeCoffeeId
          ? state.lastCompletedBrewSetup.elapsedS
          : state.timer.elapsedS,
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
    kettleHeatingMode?: KettleHeatingMode;
    kalitaVariant?: KalitaVariantId;
    philipsMachine?: Philips5500MachineState;
    pulse46?: Pulse46Options;
    iceSharePct?: number;
    customPourPulses?: readonly CustomPourPulseInput[] | null;
    statusMessage?: string;
  }): void;
  handleMachinePodScanned(podId: string): Promise<void>;
  showBaristaTip(): void;
  clearToast(): void;
  dispose(): void;
}

const HOME_BARISTA_TIPS: readonly string[] = [
  "Morning tip: Light roasts hit peak sweetness around Days 10 to 21 post-roast.",
  "Morning tip: Rinse paper filters with hot water to pre-warm your carafe and keep flavors clean.",
  "Morning tip: If a cup tastes sharply lemony, nudge your grind one notch finer next brew.",
  "Morning tip: Pour low and steady near the bed so micro-fines stay out of the filter wall.",
  "Morning tip: Freezing extra beans in airtight portions pauses aging right at peak flavor.",
  "Morning tip: One gentle swirl after your bloom wets dry pockets evenly for sweeter cups.",
];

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
  let baristaTipIndex = 0;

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
        : coffeeChanged ||
            methodChanged ||
            techniqueChanged ||
            isXBloomMethodId(nextMethodId) ||
            isPhilipsMethodId(nextMethodId)
          ? null
          : prev.customPourPulses;
    const nextPhilipsMachine = overrides?.philipsMachine
      ? normalizePhilips5500MachineState(overrides.philipsMachine)
      : prev.philipsMachine;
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
    } else if (isPhilipsMethodId(nextMethodId)) {
      if (methodChanged) {
        stopXBloomDryRun(true);
        nextCardUserEdited = false;
        stage3d.setXBloomReadout(null);
      }
      const targetTech = computed.recipe.techniqueId;
      const built = buildBrewRecipeFromPhilips5500(nextPhilipsMachine, coffee, {
        altitudeFt: overrides?.altitudeFt ?? prev.altitudeFt,
        tempUnit: prev.tempUnit,
        history: prev.workspace.tastings,
      });
      recipe = { ...built, techniqueId: targetTech };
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
    const nextPreviewStepIndex =
      coffeeChanged || methodChanged ? null : prev.previewStepIndex;
    const nextKalitaVariant = overrides?.kalitaVariant ?? prev.kalitaVariant;
    const bagAccentHex = classifyBagFlavorPalette(coffee).spineAccentHex ?? null;
    const enrichedScene: BrewScene3DState = {
      ...latestTimer.scene3d,
      activeBagAccentHex: bagAccentHex,
      stallRescueActive: nextStallRescueActive,
      kalitaVariant: nextKalitaVariant,
      previewStepIndex: nextPreviewStepIndex,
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
      kettleHeatingMode: overrides?.kettleHeatingMode ?? prev.kettleHeatingMode,
      kalitaVariant: nextKalitaVariant,
      philipsMachine: nextPhilipsMachine,
      pulse46: overrides?.pulse46 ?? prev.pulse46,
      iceSharePct: overrides?.iceSharePct ?? prev.iceSharePct,
      customPourPulses: nextCustomPulses,
      stallRescueActive: nextStallRescueActive,
      previewStepIndex: nextPreviewStepIndex,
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
      // BT-188: Navigating to #/entry normally (e.g. "+ Start a New Coffee") ALWAYS starts fresh & blank
      // (`editingCoffeeId = null`) — only explicit `onStartEditCoffee(id)` opens Edit Mode!
      if (store.getState().editingCoffeeId !== null) {
        store.setState({ editingCoffeeId: null });
      }
      router.navigate(route, route === "entry" ? { editCoffeeId: null } : undefined);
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
    onStartNewCoffeeFlow(): void {
      clearToast();
      store.setState((prev) => ({
        ...prev,
        editingCoffeeId: null,
        quickBrew: { ...prev.quickBrew, active: false },
        aiParseResult: null,
        lastBagPhotoScan: null,
        statusMessage: "Ready to add a new coffee.",
      }));
      router.navigate("entry", { editCoffeeId: null });
    },
    onClearEntryDraft(): void {
      clearToast();
      store.setState({
        editingCoffeeId: null,
        aiParseResult: null,
        lastBagPhotoScan: null,
        statusMessage: "Started a clean new coffee draft.",
      });
      if (store.getState().route === "entry") {
        router.navigate("entry", { editCoffeeId: null });
      }
    },
    onToggleQuickBrewMode(active: boolean): void {
      const nextActive = Boolean(active);
      store.setState((prev) => ({
        ...prev,
        quickBrew: {
          ...prev.quickBrew,
          active: nextActive,
        },
        ...(nextActive ? { lastCompletedBrewSetup: null } : {}),
        statusMessage: nextActive
          ? `Quick 1-Cup Brew active (${prev.quickBrew.label}) — no bag required.`
          : "Returned to your saved coffee shelf.",
      }));
      recomputeActiveRecipe();
    },
    onUpdateQuickBrew(patch: Partial<Omit<AppQuickBrewState, "active">>): void {
      const prev = store.getState();
      const nextQb: AppQuickBrewState = {
        ...prev.quickBrew,
        ...patch,
        label:
          (patch.label !== undefined ? patch.label : patch.name !== undefined ? patch.name : prev.quickBrew.label) ||
          "Quick Single-Dose Brew",
      };
      store.setState({ quickBrew: nextQb });
      if (nextQb.active) {
        recomputeActiveRecipe();
      }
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
          !isBuiltInMachineGrinderId(importedGrinderId)
            ? importedGrinderId
            : store.getState().lastStandaloneGrinderId;
        const importedPhilipsMachine = workspace.getPersistedPhilips5500State();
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
          philipsMachine: importedPhilipsMachine,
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
      const prevState = store.getState();
      const coffeeChanged = prevState.activeCoffeeId !== coffeeId;
      if (!override || coffeeChanged || prevState.quickBrew.active) {
        store.setState((prev) => ({
          ...prev,
          ...(prev.quickBrew.active ? { quickBrew: { ...prev.quickBrew, active: false } } : {}),
          ...(coffeeChanged ? { lastCompletedBrewSetup: null } : {}),
          ...(!override
            ? {
                selectedSymptom: "",
                dialInAdvice: null,
                nextRecipePreview: null,
              }
            : {}),
        }));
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
      const savedBag =
        nextWorkspace.coffees.find((c) => c.id === bag.id || c.coffeeId === bag.coffeeId) ??
        nextWorkspace.coffees[0] ??
        bag;
      const savedId = savedBag.id;
      workspace.updateSessionMeta({ activeCoffeeId: savedId });
      audio.playCue("step");

      // BT-185: If a physical NFC card UID (e.g. E6:2C:AA:DC:02:3C:77:E0) is pending link,
      // permanently bind it to this newly saved coffee + active xBloom card in the vault!
      const pendingUid = store.getState().hardwareUi.pendingNfcUid;
      let linkedNotice: string | null = null;
      if (pendingUid) {
        const stNow = store.getState();
        const cardForBind =
          stNow.hardwareUi.activeXBloomCard ??
          (stNow.activeRecipe
            ? sanitizeXBloomCardForHardware(
                synthesizeXBloomCardFromRecipe(stNow.activeRecipe, savedBag, {
                  model: stNow.hardwareUi.xbloomModel,
                  altitudeFt: stNow.altitudeFt,
                }),
                stNow.altitudeFt,
              )
            : sanitizeXBloomCardForHardware(BUILTIN_XBLOOM_REFERENCE_CARDS[0]!.card, stNow.altitudeFt));
        xbloom.bindActiveCardToUid(pendingUid, cardForBind, savedBag);
        patchHardwareUi({ pendingNfcUid: null, activeXBloomCard: cardForBind });
        linkedNotice = `Saved "${savedBag.name}" & linked NFC Card ${pendingUid}!`;
      }

      // BT-035: 'Save & Pick Brewer' / 'Save & Make Coffee' (true) routes to 'gear' (NOT skipping straight to 'brew')!
      // 'Save to Shelf' / 'Save to My Coffees' (false) saves persistently & returns cleanly to 'home'.
      router.navigate(startBrewAfter ? "gear" : "home");
      store.setState((prev) => ({
        ...prev,
        workspace: workspace.getWorkspace(),
        activeCoffeeId: savedId,
        editingCoffeeId: null,
        quickBrew: { ...prev.quickBrew, active: false },
        selectedSymptom: "",
        dialInAdvice: null,
        nextRecipePreview: null,
        statusMessage: linkedNotice ?? `Saved "${bag.name}" to your coffee list.`,
        toast: pushToast("matcha", linkedNotice ?? `Saved ${bag.name}`),
      }));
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
            ? `Marked ${name} All Out`
            : status === "low"
              ? `Marked ${name} Running Low`
              : `Moved ${name} back to Counter`;
      store.setState({
        workspace: nextWorkspace,
        statusMessage: label,
        toast: pushToast(status === "finished" || status === "low" ? "yuzu" : "cobalt", label),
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
        // BT-185: If a physical NFC card UID is pending link, auto-bind this scanned card label photo!
        const pendingUid = store.getState().hardwareUi.pendingNfcUid;
        if (pendingUid) {
          const stNow = store.getState();
          const baseCard =
            stNow.hardwareUi.activeXBloomCard ??
            sanitizeXBloomCardForHardware(BUILTIN_XBLOOM_REFERENCE_CARDS[0]!.card, stNow.altitudeFt);
          const labeledCard: XBloomRecipeCard = {
            ...baseCard,
            title:
              result.parsedBag.name?.trim() ||
              (result.parsedBag.roaster ? `${result.parsedBag.roaster} Card` : baseCard.title),
          };
          xbloom.bindActiveCardToUid(pendingUid, labeledCard, result.parsedBag);
          patchHardwareUi({ pendingNfcUid: null, activeXBloomCard: labeledCard });
          store.setState({
            workspace: workspace.getWorkspace(),
            statusMessage: `Read card label photo & linked NFC Card ${pendingUid}!`,
            toast: pushToast("matcha", `Linked Card ${pendingUid} from label photo`),
          });
          return result;
        }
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
      // BT-190.7b: Auto-stop simulated BLE Scale Dry-Run when switching brewers so simulated
      // grams never keep streaming over #/brew step-preview clicks on the new brewer!
      if (state.hardwareUi.scaleDryRunActive && methodId !== state.activeMethodId) {
        stopScaleDryRun(true);
      }
      const currentTech = state.activeTechniqueId;
      const validTech: BrewTechniqueId = isTechniqueCompatible(methodId, currentTech)
        ? currentTech
        : "standard";
      const choosingXBloom = isXBloomMethodId(methodId);
      const choosingPhilips = isPhilipsMethodId(methodId);
      let nextGrinderId = state.activeGrinderId;
      let nextStandaloneGrinderId = state.lastStandaloneGrinderId;

      if (choosingXBloom) {
        if (!isBuiltInMachineGrinderId(state.activeGrinderId)) {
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
      } else if (choosingPhilips) {
        stopXBloomDryRun(true);
        stage3d.setXBloomReadout(null);
        if (!isBuiltInMachineGrinderId(state.activeGrinderId)) {
          nextStandaloneGrinderId = state.activeGrinderId;
        }
        if (state.activeGrinderId !== "philips-5500-ceramic") {
          const ceramic = GRINDER_PROFILES.find((g) => g.id === "philips-5500-ceramic");
          if (ceramic) {
            nextGrinderId = ceramic.id;
            workspace.updatePreferences({
              gear: {
                ...workspace.getWorkspace().prefs.gear,
                grinderKey: ceramic.id,
                grinderName: ceramic.name,
                grinderType: ceramic.burrType,
              },
            });
          }
        }
      } else {
        stopXBloomDryRun(true);
        stage3d.setXBloomReadout(null);
        // BT-140 & Sprint 14: Switching from xBloom Studio or Philips 5500 LatteGo to a manual brewer
        // automatically restores the user's standalone hand/electric grinder!
        if (isBuiltInMachineGrinderId(state.activeGrinderId)) {
          const candidate = resolveGrinderId(
            state.lastStandaloneGrinderId && !isBuiltInMachineGrinderId(state.lastStandaloneGrinderId)
              ? state.lastStandaloneGrinderId
              : "comandante-c40",
          );
          const restoredId = isBuiltInMachineGrinderId(candidate) ? "comandante-c40" : candidate;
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
      const initialKalita155 =
        methodId === "kalita" &&
        KALITA_VARIANTS.find((v) => v.id === state.kalitaVariant)?.sizeClass === "155";
      const initialTargetWaterG = initialKalita155 ? 240 : bounds.defaultG;

      workspace.updateSessionMeta({
        activeMethodId: methodId,
        activeTechniqueId: validTech,
        activeGrinderId: nextGrinderId,
        lastStandaloneGrinderId: nextStandaloneGrinderId,
        activeFilterMedium: null,
        targetWaterG: initialTargetWaterG,
        manualRatio: null,
        manualDoseG: null,
        ratioLocked: true,
      });
      store.setState((prev) => ({
        ...prev,
        workspace: workspace.getWorkspace(),
        lastStandaloneGrinderId: nextStandaloneGrinderId,
        lastCompletedBrewSetup: null,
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
        targetWaterG: initialTargetWaterG,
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
    onSelectKalitaVariant(variantId: KalitaVariantId): void {
      const safeVariant = normalizeKalitaVariant(variantId);
      const prevState = store.getState();
      const prevSpec = KALITA_VARIANTS.find((v) => v.id === prevState.kalitaVariant);
      const kalitaSpec = KALITA_VARIANTS.find((v) => v.id === safeVariant);
      const prevGear = workspace.getWorkspace().prefs.gear;
      workspace.updatePreferences({
        gear: {
          ...prevGear,
          rawExtra: {
            ...prevGear.rawExtra,
            kalitaVariant: safeVariant,
          },
        },
      });
      // BT-182: Compact #155 Kalita auto-downscales default 288g -> 240g (~15g solo bed)
      // and restores 288g when switching back to a larger #185/#102 dripper.
      let nextTargetWaterG = prevState.targetWaterG;
      if (prevState.activeMethodId === "kalita" && prevState.manualDoseG === null) {
        if (kalitaSpec?.sizeClass === "155" && prevState.targetWaterG >= 260) {
          nextTargetWaterG = 240;
        } else if (
          prevSpec?.sizeClass === "155" &&
          kalitaSpec?.sizeClass !== "155" &&
          prevState.targetWaterG <= 250
        ) {
          nextTargetWaterG = BREW_METHODS.kalita.defaultWaterG;
        }
      }
      workspace.updateSessionMeta({
        kalitaVariant: safeVariant,
        ...(nextTargetWaterG !== prevState.targetWaterG ? { targetWaterG: nextTargetWaterG } : {}),
      });
      store.setState({
        workspace: workspace.getWorkspace(),
        kalitaVariant: safeVariant,
      });
      recomputeActiveRecipe({
        kalitaVariant: safeVariant,
        ...(nextTargetWaterG !== prevState.targetWaterG ? { targetWaterG: nextTargetWaterG } : {}),
        statusMessage: `Kalita brewer set to ${kalitaSpec?.name ?? safeVariant.replace(/_/g, " ")}.`,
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
        !isBuiltInMachineGrinderId(resolved) ? resolved : store.getState().lastStandaloneGrinderId;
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
    onSetKettleHeatingMode(mode: KettleHeatingMode): void {
      const safeMode: KettleHeatingMode = mode === "stovetop" ? "stovetop" : "pid";
      if (safeMode === store.getState().kettleHeatingMode) return;
      workspace.updateSessionMeta({ kettleHeatingMode: safeMode });
      recomputeActiveRecipe({
        kettleHeatingMode: safeMode,
        statusMessage:
          safeMode === "stovetop"
            ? "Kettle fill set to Stovetop Boil evaporation buffer."
            : "Kettle fill set to Electric PID precision buffer.",
      });
    },
    onUpdatePhilipsMachine(patch: Partial<Philips5500MachineState>): void {
      const prev = store.getState();
      const prevMachine = prev.philipsMachine;
      const hopperChanged =
        typeof patch.hopperStep === "number" &&
        Number.isFinite(patch.hopperStep) &&
        Math.round(patch.hopperStep) !== prevMachine.hopperStep;
      const merged =
        hopperChanged && patch.sasShotsRemaining === undefined && typeof patch.hopperStep === "number"
          ? setPhilips5500HopperStep(
              { ...prevMachine, ...patch, hopperStep: prevMachine.hopperStep },
              patch.hopperStep,
            )
          : normalizePhilips5500MachineState({
              ...prevMachine,
              ...patch,
            });
      const nextWorkspace = workspace.setPersistedPhilips5500State(merged);
      store.setState({
        workspace: nextWorkspace,
        philipsMachine: merged,
        statusMessage: hopperChanged
          ? `Philips 5500 Hopper Step ${merged.hopperStep} set (SAS settling: ${merged.sasShotsRemaining} shots).`
          : `Updated Philips 5500 LatteGo (${merged.drink.replace(/_/g, " ")}, Step ${merged.hopperStep}).`,
      });
      if (isPhilipsMethodId(prev.activeMethodId)) {
        recomputeActiveRecipe({ philipsMachine: merged });
      }
    },
    onMatchPhilipsMachineToActiveBean(): void {
      const prev = store.getState();
      const activeCoffee =
        prev.workspace.coffees.find(
          (c) => c.id === prev.activeCoffeeId || c.coffeeId === prev.activeCoffeeId,
        ) ??
        prev.workspace.coffees[0] ??
        FALLBACK_COFFEE_BAG;
      const dialOffset = workspace.getDialInOverride(activeCoffee.coffeeId);
      const recommended = recommendPhilips5500SettingsForBag(
        activeCoffee,
        prev.philipsMachine,
        dialOffset,
      );
      const nextWorkspace = workspace.setPersistedPhilips5500State(recommended);
      audio.playCue("step");
      store.setState({
        workspace: nextWorkspace,
        philipsMachine: recommended,
        statusMessage: `Matched Philips 5500 to ${activeCoffee.name}: Hopper Step ${recommended.hopperStep}, ${recommended.aromaStrength} Beans, ${recommended.temp} temp.`,
        toast: pushToast(
          "matcha",
          `Philips 5500 matched: Step ${recommended.hopperStep} · ${recommended.aromaStrength} Beans`,
        ),
      });
      if (isPhilipsMethodId(prev.activeMethodId)) {
        recomputeActiveRecipe({ philipsMachine: recommended });
      }
    },
    onLoadHistoricalTryToBrew(tastingId: string): void {
      const state = store.getState();
      const target = state.workspace.tastings.find((t) => t.id === tastingId);
      if (!target) return;
      const matchingBag =
        state.workspace.coffees.find(
          (c) =>
            c.id === target.coffeeId ||
            c.coffeeId === target.coffeeId ||
            Boolean(c.legacyCoffeeIds?.includes(target.coffeeId)) ||
            (c.name.trim().toLowerCase() === target.coffee.coffeeName.trim().toLowerCase() &&
              c.roaster.trim().toLowerCase() === target.coffee.roaster.trim().toLowerCase()),
        ) ??
        state.workspace.coffees.find(
          (c) => c.id === state.activeCoffeeId || c.coffeeId === state.activeCoffeeId,
        );

      const candidateMethod = target.brew.methodId;
      const methodId: BrewMethodId =
        candidateMethod in BREW_METHODS
          ? (candidateMethod as BrewMethodId)
          : state.activeMethodId;
      const techniqueId: BrewTechniqueId = isTechniqueCompatible(methodId, target.brew.techniqueId)
        ? target.brew.techniqueId
        : "standard";
      const rawWater =
        typeof target.brew.waterG === "number" && Number.isFinite(target.brew.waterG) && target.brew.waterG >= 15
          ? target.brew.waterG
          : typeof target.brew.outG === "number" && Number.isFinite(target.brew.outG) && target.brew.outG >= 15
            ? target.brew.outG
            : getMethodWaterBounds(methodId).defaultG;
      const clampedWater = clampMethodWaterG(methodId, rawWater, techniqueId);
      const nextDose =
        typeof target.brew.doseG === "number" && Number.isFinite(target.brew.doseG) && target.brew.doseG >= 4
          ? Number(target.brew.doseG.toFixed(1))
          : null;
      const nextRatio =
        typeof target.brew.ratio === "number" && Number.isFinite(target.brew.ratio) && target.brew.ratio >= 1.2
          ? Number(target.brew.ratio.toFixed(2))
          : null;
      const resolvedCoffeeId = matchingBag?.id ?? state.activeCoffeeId;

      let nextPhilipsMachine = state.philipsMachine;
      let nextGrinderId = state.activeGrinderId;
      let nextStandaloneGrinderId = state.lastStandaloneGrinderId;
      if (isPhilipsMethodId(methodId)) {
        if (!isBuiltInMachineGrinderId(state.activeGrinderId)) {
          nextStandaloneGrinderId = state.activeGrinderId;
        }
        nextGrinderId = "philips-5500-ceramic";
        const parsedPh = parseLegacyPhilipsTechniqueDetail(
          target.brew.techniqueDetail,
          target.brew.outG,
          target.brew.tdsPct,
          target.brew.grindSetting,
        );
        nextPhilipsMachine = normalizePhilips5500MachineState({
          ...state.philipsMachine,
          drink: parsedPh.drinkId,
          hopperStep: parsedPh.hopperStep,
          aromaStrength: parsedPh.aromaStrength,
          temp: parsedPh.tempLevel,
          extraShot: parsedPh.extraShot,
          twoX: parsedPh.twoX,
          scoopMode: parsedPh.scoopMode,
        });
        workspace.setPersistedPhilips5500State(nextPhilipsMachine);
      }

      workspace.updateSessionMeta({
        activeCoffeeId: resolvedCoffeeId,
        activeMethodId: methodId,
        activeTechniqueId: techniqueId,
        activeGrinderId: nextGrinderId,
        lastStandaloneGrinderId: nextStandaloneGrinderId,
        targetWaterG: clampedWater,
        manualDoseG: nextDose,
        manualRatio: nextRatio,
      });
      timer.reset();
      store.setState({
        lastStandaloneGrinderId: nextStandaloneGrinderId,
        philipsMachine: nextPhilipsMachine,
      });
      recomputeActiveRecipe({
        coffeeId: resolvedCoffeeId,
        methodId,
        techniqueId,
        grinderId: nextGrinderId,
        targetWaterG: clampedWater,
        manualDoseG: nextDose,
        manualRatio: nextRatio,
        philipsMachine: nextPhilipsMachine,
        statusMessage: `Loaded Try #${target.brew.attempt || 1} (${BREW_METHODS[methodId].shortName}) into Brew Studio.`,
      });
      audio.playCue("step");
      router.navigate("brew");
      store.setState({
        toast: pushToast(
          "matcha",
          `Loaded Try #${target.brew.attempt || 1} for ${matchingBag?.name ?? target.coffee.coffeeName}`,
        ),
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
        const normUid = scanRes.uid ? normalizeNfcUid(scanRes.uid) : null;
        let card = scanRes.boundCard?.card ?? (scanRes.ok ? xbloom.getState().activeCard : null);
        let mergedBag: Partial<CoffeeBag> = {
          ...scanRes.coffeeBagHint,
          ...scanRes.boundCard?.bag,
        };

        // BT-185: When a binary NFC card decodes an XID (e.g. VER001 / SAU012), run a best-effort
        // 1800ms cloud enrichment so printed Coffee Name & Subtitle auto-populate on the spot!
        if (!scanRes.boundCard && scanRes.xid) {
          try {
            const cloud = await xbloom.lookupCloudRecipe(scanRes.xid, 1800);
            if (cloud.ok) {
              mergedBag = {
                ...mergedBag,
                ...cloud.coffeeBagHint,
              };
              if (!card && cloud.xbloomProfile) {
                const parsedCloud = parseXBloomCardToCoffeeAndRecipe({
                  title: cloud.xbloomProfile.name ?? cloud.coffeeBagHint.name ?? `xBloom ${scanRes.xid}`,
                  xid: cloud.xid ?? scanRes.xid,
                  model: cloud.xbloomProfile.model ?? "studio",
                  cupType:
                    cloud.xbloomProfile.vessel === "xpod"
                      ? "xpod"
                      : cloud.xbloomProfile.vessel === "third_party"
                        ? "other"
                        : "omni_dripper_2",
                  doseG: cloud.xbloomProfile.doseG,
                  ratio: cloud.xbloomProfile.ratio,
                  grindSize: cloud.xbloomProfile.preGround ? 0 : cloud.xbloomProfile.grindStep,
                  grinderOn: cloud.xbloomProfile.grinderOn,
                  rpm: cloud.xbloomProfile.grindRpm,
                  pours: cloud.xbloomProfile.pours.map((p) => ({
                    volumeMl: p.volumeMl,
                    tempC: p.tempC,
                    pattern: p.pattern,
                    agitation: p.agitation,
                    pauseS: p.pauseS,
                    flowRateMlPerS: p.flowRateMls,
                  })),
                });
                card = parsedCloud.card;
              } else if (card && cloud.coffeeBagHint.name) {
                card = {
                  ...card,
                  title: cloud.coffeeBagHint.roaster
                    ? `${cloud.coffeeBagHint.roaster} | ${cloud.coffeeBagHint.name}`
                    : cloud.coffeeBagHint.name,
                };
              }
            }
          } catch {
            // Offline or CORS blocked — binary/prefix decode still succeeds cleanly
          }
        }

        if (!card) {
          // BT-185: NEVER leave a first-time physical ISO-15693 card scan (e.g. UID E6:2C:AA:DC:02:3C:77:E0)
          // dead or empty! Switch active brewer to xBloom, store pendingNfcUid, and guide the 1-tap link!
          const xbloomMethodId = resolveXBloomMethodId();
          if (store.getState().activeMethodId !== xbloomMethodId) {
            actions.onSelectMethod(xbloomMethodId);
          }
          const hint = normUid
            ? `Physical card ${normUid} detected! Tap it on top of your connected xBloom, snap a card label photo, or paste its XID/Share link to permanently link it.`
            : scanRes.fallbackHint ??
              scanRes.warnings[0] ??
              "Card scanned! Paste an xBloom Share Link or pick a reference card to save it.";
          patchHardwareUi({
            lastScannedNfcUid: normUid ?? store.getState().hardwareUi.lastScannedNfcUid,
            pendingNfcUid: normUid ?? store.getState().hardwareUi.pendingNfcUid,
            lastHardwareNotice: hint,
          });
          store.setState({
            statusMessage: hint,
            toast: pushToast(
              "cobalt",
              normUid
                ? `Card ${normUid} ready to link — tap on xBloom or snap photo`
                : hint,
            ),
          });
          return null;
        }

        const notice = `Scanned xBloom NFC card: ${card.title} (${card.doseG}g / ${card.totalWaterMl}mL)`;
        armXBloomCardInWorkspace(card, mergedBag, notice, true);
        if (normUid) {
          xbloom.bindActiveCardToUid(normUid, store.getState().hardwareUi.activeXBloomCard ?? card, mergedBag);
          patchHardwareUi({ lastScannedNfcUid: normUid, pendingNfcUid: null });
          store.setState({ workspace: workspace.getWorkspace() });
        } else {
          patchHardwareUi({ pendingNfcUid: null });
        }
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
    async onLookupXBloomXid(xidOrUrl: string): Promise<ParsedXBloomImport | null> {
      const trimmed = xidOrUrl.trim();
      if (!trimmed) return null;
      try {
        const vaultHit = workspace.lookupXBloomBoundCard({ uid: trimmed, xid: trimmed });
        if (vaultHit) {
          return actions.onImportXBloomPayload(trimmed, true);
        }
        const cloud = await xbloom.lookupCloudRecipe(trimmed, 3000);
        if (cloud.ok && cloud.xbloomProfile) {
          const parsedCloud = parseXBloomCardToCoffeeAndRecipe({
            title: cloud.xbloomProfile.name ?? cloud.coffeeBagHint.name ?? `xBloom ${trimmed}`,
            xid: cloud.xid ?? trimmed,
            model: cloud.xbloomProfile.model ?? "studio",
            cupType:
              cloud.xbloomProfile.vessel === "xpod"
                ? "xpod"
                : cloud.xbloomProfile.vessel === "third_party"
                  ? "other"
                  : "omni_dripper_2",
            doseG: cloud.xbloomProfile.doseG,
            ratio: cloud.xbloomProfile.ratio,
            grindSize: cloud.xbloomProfile.preGround ? 0 : cloud.xbloomProfile.grindStep,
            grinderOn: cloud.xbloomProfile.grinderOn,
            rpm: cloud.xbloomProfile.grindRpm,
            pours: cloud.xbloomProfile.pours.map((p) => ({
              volumeMl: p.volumeMl,
              tempC: p.tempC,
              pattern: p.pattern,
              agitation: p.agitation,
              pauseS: p.pauseS,
              flowRateMlPerS: p.flowRateMls,
            })),
          });
          const mergedCoffee = { ...parsedCloud.coffee, ...cloud.coffeeBagHint };
          const notice = `Loaded xBloom Pod "${parsedCloud.card.title}" (${parsedCloud.card.doseG}g · ${parsedCloud.card.totalWaterMl}mL).`;
          armXBloomCardInWorkspace(parsedCloud.card, mergedCoffee, notice, true);
          const pendingUid = store.getState().hardwareUi.pendingNfcUid;
          if (pendingUid) {
            xbloom.bindActiveCardToUid(
              pendingUid,
              store.getState().hardwareUi.activeXBloomCard ?? parsedCloud.card,
              mergedCoffee,
              cloud.shareUrl ?? undefined,
            );
            patchHardwareUi({ pendingNfcUid: null });
            store.setState({ workspace: workspace.getWorkspace() });
          }
          audio.playCue("step");
          return {
            ...parsedCloud,
            coffee: mergedCoffee,
            card: store.getState().hardwareUi.activeXBloomCard ?? parsedCloud.card,
            recipe: store.getState().activeRecipe ?? parsedCloud.recipe,
          };
        }
        return actions.onImportXBloomPayload(trimmed, true);
      } catch {
        return actions.onImportXBloomPayload(trimmed, true);
      }
    },
    onImportXBloomPayload(rawInput: string, applyToWorkspace = true): ParsedXBloomImport {
      const parsed = xbloom.importCardOrSharePayload(rawInput);
      const sanitizedCard = sanitizeXBloomCardForHardware(parsed.card, store.getState().altitudeFt);
      const inferredRoaster = resolveXBloomRoasterFromXid(sanitizedCard.xid);
      const enrichedCoffee: CoffeeBag = {
        ...parsed.coffee,
        ...(inferredRoaster && !parsed.coffee.roaster ? { roaster: inferredRoaster } : {}),
      };
      const pendingUid = store.getState().hardwareUi.pendingNfcUid;
      const notice = pendingUid
        ? `Loaded "${sanitizedCard.title}" & linked physical NFC Card ${pendingUid}!`
        : `Loaded xBloom card "${sanitizedCard.title}" (${sanitizedCard.doseG}g · ${sanitizedCard.totalWaterMl}mL · ${sanitizedCard.pours.length} pours).`;
      armXBloomCardInWorkspace(sanitizedCard, enrichedCoffee, notice, applyToWorkspace);
      if (pendingUid && applyToWorkspace) {
        xbloom.bindActiveCardToUid(
          pendingUid,
          sanitizedCard,
          enrichedCoffee,
          /^https?:\/\//i.test(rawInput.trim()) ? rawInput.trim() : undefined,
        );
        patchHardwareUi({ pendingNfcUid: null });
        store.setState({ workspace: workspace.getWorkspace() });
      }
      audio.playCue("step");
      return {
        ...parsed,
        coffee: enrichedCoffee,
        card: sanitizedCard,
        recipe: store.getState().activeRecipe ?? parsed.recipe,
      };
    },
    onImportXBloomSharePayload(rawInput: string, applyToWorkspace = true): ParsedXBloomImport {
      return actions.onImportXBloomPayload(rawInput, applyToWorkspace);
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
      const coffee = resolveActiveCoffeeForState(prev) ?? FALLBACK_COFFEE_BAG;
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
    onOptimizeCustomBagForXBloom(bag: CoffeeBag): void {
      const prevState = store.getState();
      const isEphemeralQuickBrew =
        prevState.quickBrew.active ||
        bag.id === QUICK_BREW_COFFEE_ID ||
        bag.coffeeId === QUICK_BREW_COFFEE_ID;

      const preservedStandalone = !isBuiltInMachineGrinderId(prevState.activeGrinderId)
        ? prevState.activeGrinderId
        : prevState.lastStandaloneGrinderId;
      const omni = GRINDER_PROFILES.find((g) => g.id === "xbloom-omni");
      const xbloomMethodId = resolveXBloomMethodId();
      const bounds = getMethodWaterBounds(xbloomMethodId);

      // BT-193: In "Just Brew 1 Cup (Don't Save)" mode, activate QuickBrew + xBloom with ZERO bag saved to workspace.coffees!
      if (isEphemeralQuickBrew) {
        const nextQuickBrew: AppQuickBrewState = {
          ...prevState.quickBrew,
          active: true,
          label: bag.name?.trim() || prevState.quickBrew.label || "Quick 1-Cup xBloom",
          roaster: bag.roaster?.trim() || prevState.quickBrew.roaster,
          name: bag.name?.trim() || prevState.quickBrew.name || "Quick 1-Cup xBloom",
          roastLevel: bag.roastLevel ?? prevState.quickBrew.roastLevel,
          process: bag.process ?? prevState.quickBrew.process,
          decaf: Boolean(bag.decaf),
          elevationClass: bag.elevationClass ?? prevState.quickBrew.elevationClass,
          origin: bag.origin?.trim() || prevState.quickBrew.origin,
          region: bag.region?.trim() || prevState.quickBrew.region,
          elevationM: bag.elevationM ?? prevState.quickBrew.elevationM,
          roastDate: bag.roastDate ?? prevState.quickBrew.roastDate,
          varietal: bag.varietal ?? prevState.quickBrew.varietal,
          bagNotes: bag.bagNotes?.length ? [...bag.bagNotes] : prevState.quickBrew.bagNotes,
          halfCaf: prevState.quickBrew.halfCaf,
        };
        if (omni) {
          workspace.updatePreferences({
            gear: {
              ...workspace.getWorkspace().prefs.gear,
              grinderKey: omni.id,
              grinderName: omni.name,
              grinderType: omni.burrType,
            },
          });
        }
        workspace.updateSessionMeta({
          activeMethodId: xbloomMethodId,
          activeTechniqueId: "standard",
          activeGrinderId: "xbloom-omni",
          lastStandaloneGrinderId: preservedStandalone,
          activeFilterMedium: null,
          targetWaterG: bounds.defaultG,
          manualDoseG: null,
          manualRatio: null,
          ratioLocked: true,
        });
        patchHardwareUi({
          xbloomCardUserEdited: false,
          lastHardwareNotice: `Synthesized ephemeral 1-cup xBloom recipe for "${nextQuickBrew.label}" (not saved to shelf).`,
        });
        store.setState((s) => ({
          ...s,
          quickBrew: nextQuickBrew,
          editingCoffeeId: null,
          lastStandaloneGrinderId: preservedStandalone,
          ratioLocked: true,
        }));
        recomputeActiveRecipe({
          methodId: xbloomMethodId,
          techniqueId: "standard",
          grinderId: "xbloom-omni",
          filterMedium: null,
          targetWaterG: bounds.defaultG,
          manualDoseG: null,
          manualRatio: null,
          statusMessage: `Optimized 1-cup xBloom recipe for "${nextQuickBrew.label}" (not saved to shelf).`,
        });
        router.navigate("gear");
        audio.playCue("step");
        store.setState({
          toast: pushToast("matcha", `1-cup xBloom recipe tuned for ${nextQuickBrew.label}`),
        });
        return;
      }

      const check = validateCoffeeBag(bag);
      if (!check.valid) {
        const msg = check.issues.map((i) => i.message).join(" ");
        store.setState({
          statusMessage: `Cannot optimize coffee for xBloom: ${msg}`,
          toast: pushToast("berry", msg),
        });
        return;
      }
      const exists = prevState.workspace.coffees.some(
        (c) => c.id === bag.id || c.coffeeId === bag.coffeeId,
      );
      const nextWorkspace = exists ? workspace.updateCoffeeBag(bag) : workspace.addCoffeeBag(bag);
      const savedId =
        nextWorkspace.coffees.find((c) => c.id === bag.id || c.coffeeId === bag.coffeeId)?.id ??
        nextWorkspace.coffees[0]?.id ??
        bag.id;
      if (omni) {
        workspace.updatePreferences({
          gear: {
            ...workspace.getWorkspace().prefs.gear,
            grinderKey: omni.id,
            grinderName: omni.name,
            grinderType: omni.burrType,
          },
        });
      }
      workspace.updateSessionMeta({
        activeCoffeeId: savedId,
        activeMethodId: xbloomMethodId,
        activeTechniqueId: "standard",
        activeGrinderId: "xbloom-omni",
        lastStandaloneGrinderId: preservedStandalone,
        activeFilterMedium: null,
        targetWaterG: bounds.defaultG,
        manualDoseG: null,
        manualRatio: null,
        ratioLocked: true,
      });
      patchHardwareUi({
        xbloomCardUserEdited: false,
        lastHardwareNotice: `Synthesized cardless xBloom recipe tailored to "${bag.name}".`,
      });
      store.setState((s) => ({
        ...s,
        workspace: workspace.getWorkspace(),
        activeCoffeeId: savedId,
        editingCoffeeId: null,
        lastStandaloneGrinderId: preservedStandalone,
        ratioLocked: true,
      }));
      recomputeActiveRecipe({
        coffeeId: savedId,
        methodId: xbloomMethodId,
        techniqueId: "standard",
        grinderId: "xbloom-omni",
        filterMedium: null,
        targetWaterG: bounds.defaultG,
        manualDoseG: null,
        manualRatio: null,
        statusMessage: `Optimized cardless xBloom recipe for "${bag.name}".`,
      });
      router.navigate("gear");
      audio.playCue("step");
      store.setState({
        toast: pushToast("matcha", `xBloom cardless recipe tuned for ${bag.name}`),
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

        // BT-170: Dry-run bench scale auto-starts #/brew timer on first pour (>= 0.6g rise)
        if (
          cur.route === "brew" &&
          cur.hardwareUi.scaleAutoStart &&
          cur.timer.status === "idle" &&
          cur.timer.elapsedS === 0 &&
          netWeightG >= 0.6
        ) {
          timer.start();
          store.setState({
            statusMessage: `Scale detected first pour (${netWeightG.toFixed(1)}g) — brew timer auto-started.`,
          });
        }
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
      const curState = store.getState();
      const ownerGrinderId = !isBuiltInMachineGrinderId(curState.activeGrinderId)
        ? curState.activeGrinderId
        : curState.lastStandaloneGrinderId;
      const nextWorkspace = workspace.setOmniCalibration(
        calibration as ScopedOmniCalibration | null,
        ownerGrinderId,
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
    onPlayDialDetentTick(): void {
      audio.playDialDetentTick();
    },
    onPlayCardstockFlipRustle(): void {
      audio.playCardstockFlipRustle();
    },
    onPlayPassportStampThud(): void {
      audio.playPassportStampThud();
    },
    onCoolingSweetSpotChime(): void {
      audio.playSweetSpotBellChime();
      store.setState({ coolingSweetSpotChimed: true });
    },
    onRecordPostPourSip(obs: PostPourSipObservation, tempF: number): void {
      const prev = store.getState();
      const nextNotes = prev.postPourSipNotes.includes(obs)
        ? prev.postPourSipNotes
        : [...prev.postPourSipNotes, obs];
      audio.playDialDetentTick();
      const tempLabel =
        prev.tempUnit === "C"
          ? `${Math.round(((tempF - 32) * 5) / 9)}°C`
          : `${Math.round(tempF)}°F`;
      const obsLabel =
        obs === "hot" ? "Hot" : obs === "warm" ? "Peak-sweetness" : "Cool";
      store.setState({
        postPourSipNotes: nextNotes,
        statusMessage: `Noted ${obsLabel} sip at ${tempLabel}. Ready for Taste + Fix.`,
        toast: pushToast("matcha", `${obsLabel} sip noted at ${tempLabel}`),
      });
    },
    onImportGoldRecipeCode(
      code: string,
    ): { ok: boolean; message: string; grindLabel?: string } {
      const trimmed = String(code ?? "").trim();
      const prev = store.getState();
      const activeGrinderFallback = resolveGrinderId(prev.activeGrinderId);
      const activeOmniCal = resolveEffectiveOmniCalibration(
        prev.workspace,
        activeGrinderFallback,
      );

      // 1. Try canonical Core CRC32-verified `BTGOLD1:<crc32>.<base64url>` codec first
      const coreDecoded = decodeGoldRecipeShareCode(
        trimmed,
        activeGrinderFallback,
        prev.workspace.prefs.calibrations[activeGrinderFallback],
        activeOmniCal,
      );

      let coffeeName: string;
      let methodId: BrewMethodId;
      let techniqueId: BrewTechniqueId;
      let doseG: number;
      let waterG: number;
      let targetGrindUm: number;
      let rawTempF: number;
      let importedPulses: CustomPourPulseInput[] | null = null;
      let nextKalita: KalitaVariantId = prev.kalitaVariant;

      if (coreDecoded.valid && coreDecoded.payload) {
        const p = coreDecoded.payload;
        coffeeName = p.coffeeName || "Shared Gold Cup";
        methodId = ALL_BREW_METHOD_IDS.includes(p.methodId) ? p.methodId : "v60";
        const rawTech = (p.techniqueId ?? "standard") as BrewTechniqueId;
        techniqueId = isTechniqueCompatible(methodId, rawTech) ? rawTech : "standard";
        doseG = Math.max(5, Math.min(180, p.doseG || 18));
        waterG = clampMethodWaterG(methodId, Math.max(15, Math.min(2500, p.waterG || 288)), techniqueId);
        targetGrindUm = Math.max(75, Math.min(1800, Math.round(p.targetGrindUm || 640)));
        rawTempF = p.tempF;
        if (p.kalitaVariant) {
          nextKalita = normalizeKalitaVariant(p.kalitaVariant);
        }
        if (p.pulses && p.pulses.length > 0) {
          importedPulses = p.pulses.map((step, idx) => ({
            label: step.label || (idx === 0 ? "Bloom" : `Pour ${idx + 1}`),
            waterDeltaG: step.pourWaterG,
            startS: step.startTimeS,
            durationS: step.durationS,
            ...(step.tempC !== undefined ? { tempC: step.tempC } : {}),
          }));
        }
      } else {
        // 2. If Core CRC verification explicitly detected a tampered/checksum-mismatched code, reject cleanly!
        if (
          /BTGOLD1:[0-9a-fA-F]+\./.test(trimmed) ||
          (coreDecoded.error && /checksum|tamper/i.test(coreDecoded.error))
        ) {
          const msg = coreDecoded.error ?? "BTGOLD1 checksum mismatch — check that the full code was copied.";
          store.setState({ statusMessage: msg, toast: pushToast("berry", msg) });
          return { ok: false, message: msg };
        }
        // 3. Support compact Trading-Card `BTGOLD1:<base64url>` format seamlessly
        const match = trimmed.match(/BTGOLD1:([A-Za-z0-9_-]+)/);
        if (!match?.[1]) {
          const msg = "Paste a valid BTGOLD1:... Gold Recipe share code.";
          store.setState({ statusMessage: msg, toast: pushToast("berry", msg) });
          return { ok: false, message: msg };
        }
        try {
          let b64 = match[1].replace(/-/g, "+").replace(/_/g, "/");
          while (b64.length % 4 !== 0) b64 += "=";
          const bin = atob(b64);
          const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
          const raw = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;

          coffeeName = String(raw.coffeeName ?? raw.n ?? "Shared Gold Cup").trim() || "Shared Gold Cup";
          const rawMethod = String(raw.methodId ?? raw.m ?? "v60").trim() as BrewMethodId;
          methodId = ALL_BREW_METHOD_IDS.includes(rawMethod) ? rawMethod : "v60";
          const rawTech = String(raw.techniqueId ?? raw.t ?? "standard").trim() as BrewTechniqueId;
          techniqueId = isTechniqueCompatible(methodId, rawTech) ? rawTech : "standard";
          doseG = Math.max(5, Math.min(180, Number(raw.doseG ?? raw.d) || 18));
          const rawWaterG = Math.max(15, Math.min(2500, Number(raw.waterG ?? raw.w) || 288));
          waterG = clampMethodWaterG(methodId, rawWaterG, techniqueId);
          targetGrindUm = Math.max(
            75,
            Math.min(1800, Math.round(Number(raw.targetGrindUm ?? raw.um) || 640)),
          );
          rawTempF = Number(raw.tempF ?? raw.tf);
          if (typeof raw.kalitaVariant === "string") {
            nextKalita = normalizeKalitaVariant(raw.kalitaVariant);
          }
          if (Array.isArray(raw.pulses)) {
            importedPulses = raw.pulses
              .map((p, idx) => {
                const obj = p as Record<string, unknown>;
                const waterDeltaG = Number(obj.pourWaterG ?? obj.waterDeltaG);
                if (!Number.isFinite(waterDeltaG) || waterDeltaG < 0) return null;
                const startS = Number.isFinite(Number(obj.startTimeS ?? obj.startS))
                  ? Math.max(0, Math.round(Number(obj.startTimeS ?? obj.startS)))
                  : idx * 35;
                const durationS = Number.isFinite(Number(obj.durationS))
                  ? Math.max(5, Math.round(Number(obj.durationS)))
                  : 30;
                const pulse: CustomPourPulseInput = {
                  label:
                    typeof obj.label === "string" && obj.label.trim()
                      ? obj.label.trim()
                      : idx === 0
                        ? "Bloom"
                        : `Pour ${idx + 1}`,
                  waterDeltaG,
                  startS,
                  durationS,
                  ...(Number.isFinite(Number(obj.tempC))
                    ? { tempC: Math.round(Number(obj.tempC)) }
                    : {}),
                };
                return pulse;
              })
              .filter((p): p is CustomPourPulseInput => p !== null);
          }
        } catch {
          const msg = "Could not decode BTGOLD1 share code — check that the full code was copied.";
          store.setState({ statusMessage: msg, toast: pushToast("berry", msg) });
          return { ok: false, message: msg };
        }
      }

      const ratio = Number((waterG / doseG).toFixed(2));
      const effectiveGrinderId = isXBloomMethodId(methodId)
        ? "xbloom-omni"
        : isPhilipsMethodId(methodId)
          ? "philips-5500-ceramic"
          : activeGrinderFallback;
      const effectiveOmni = resolveEffectiveOmniCalibration(prev.workspace, effectiveGrinderId);
      const translatedCore =
        coreDecoded.valid && coreDecoded.targetGrinderId === effectiveGrinderId
          ? coreDecoded
          : coreDecoded.valid
            ? decodeGoldRecipeShareCode(
                trimmed,
                effectiveGrinderId,
                prev.workspace.prefs.calibrations[effectiveGrinderId],
                effectiveOmni,
              )
            : null;
      const conv = micronsToGrinderSetting(
        effectiveGrinderId,
        targetGrindUm,
        prev.workspace.prefs.calibrations[effectiveGrinderId],
      );
      const grinderName = translatedCore?.targetGrinderName ?? conv.grinder.name;
      const settingLabel = translatedCore?.translatedSettingLabel ?? conv.label;
      const methodName = BREW_METHODS[methodId]?.shortName ?? methodId;

      workspace.updateSessionMeta({
        activeMethodId: methodId,
        activeTechniqueId: techniqueId,
        activeGrinderId: effectiveGrinderId,
        targetWaterG: waterG,
        manualDoseG: doseG,
        manualRatio: ratio,
        ratioLocked: true,
        kalitaVariant: nextKalita,
      });

      store.setState((s) => ({
        ...s,
        kalitaVariant: nextKalita,
        customPourPulses: importedPulses && importedPulses.length > 0 ? importedPulses : null,
      }));

      recomputeActiveRecipe({
        methodId,
        techniqueId,
        grinderId: effectiveGrinderId,
        targetWaterG: waterG,
        manualDoseG: doseG,
        manualRatio: ratio,
        customPourPulses: importedPulses && importedPulses.length > 0 ? importedPulses : null,
      });

      // Align active recipe grind/temp to shared Gold target D50 µm & °F cleanly
      const afterBase = store.getState().activeRecipe;
      if (afterBase) {
        const grindDeltaUm = Math.round(targetGrindUm - afterBase.grindUm);
        const tempDeltaF =
          methodId !== "cold" && Number.isFinite(rawTempF) && rawTempF >= 165 && rawTempF <= 212
            ? Number((rawTempF - afterBase.tempF).toFixed(1))
            : 0;
        if (grindDeltaUm !== 0 || tempDeltaF !== 0) {
          const tuned = applyRecipeDialInDeltas(
            afterBase,
            { grindDeltaUm, tempDeltaF, timeDeltaS: 0 },
            store.getState().workspace.prefs.calibrations[effectiveGrinderId],
          );
          const activeCoffeeNow = resolveActiveCoffeeForState(store.getState()) ?? FALLBACK_COFFEE_BAG;
          timer.setPlan(
            createPlanFromRecipe(tuned, activeCoffeeNow.roastLevel),
            store.getState().scene3d.reducedMotion,
          );
          const latestSnap = timer.getSnapshot();
          store.setState({
            activeRecipe: tuned,
            timer: latestSnap,
            scene3d: latestSnap.scene3d,
          });
          stage3d.updateState(latestSnap.scene3d);
        }
      }

      audio.playPassportStampThud();
      const message = `Loaded "${coffeeName}" (${methodName}) · ${targetGrindUm} µm -> ${grinderName} ${settingLabel}`;
      store.setState({
        statusMessage: message,
        toast: pushToast("matcha", `${coffeeName}: ${grinderName} ${settingLabel}`),
      });
      return { ok: true, message, grindLabel: settingLabel };
    },
    onSetTasteAnalyticsFilter(filter: TasteAnalyticsFilter): void {
      setTasteAnalyticsFilter(store, filter);
    },
    onTimerToggle(): void {
      if (store.getState().previewStepIndex !== null) {
        store.setState({ previewStepIndex: null });
      }
      timer.toggle();
    },
    onTimerNextStep(): void {
      if (store.getState().previewStepIndex !== null) {
        store.setState({ previewStepIndex: null });
      }
      timer.nextStep();
    },
    onTimerReset(): void {
      timer.reset();
      const prev = store.getState();
      if (
        prev.stallRescueActive ||
        prev.previewStepIndex !== null ||
        prev.coolingStartedAtMs !== null ||
        prev.postPourSipNotes.length > 0
      ) {
        const nextScene: BrewScene3DState = {
          ...timer.getSnapshot().scene3d,
          activeBagAccentHex: prev.scene3d.activeBagAccentHex ?? null,
          kalitaVariant: prev.kalitaVariant,
          timeOfDayMood: prev.timeOfDayMood,
          postPourCoolingTempF: null,
          stallRescueActive: false,
          previewStepIndex: null,
        };
        store.setState({
          stallRescueActive: false,
          previewStepIndex: null,
          lastCompletedBrewSetup: null,
          coolingStartedAtMs: null,
          coolingElapsedS: 0,
          coolingSweetSpotChimed: false,
          postPourCoolingTempF: null,
          postPourSipNotes: [],
          scene3d: nextScene,
        });
        stage3d.updateState(nextScene);
      } else if (prev.lastCompletedBrewSetup !== null) {
        store.setState({ lastCompletedBrewSetup: null });
      }
    },
    onSelectBrewPreviewStep(stepIndex: number | null): void {
      const prev = store.getState();
      // Ignore step scrubber preview while live timer is actively running
      if (stepIndex !== null && prev.timer.status === "running") {
        return;
      }
      if (stepIndex === null) {
        const baseSnap = timer.getSnapshot();
        const restoredScene: BrewScene3DState = {
          ...baseSnap.scene3d,
          methodId: prev.activeMethodId,
          activeBagAccentHex: prev.scene3d.activeBagAccentHex ?? null,
          stallRescueActive: prev.stallRescueActive,
          kalitaVariant: prev.kalitaVariant,
          timeOfDayMood: prev.timeOfDayMood,
          postPourCoolingTempF: prev.postPourCoolingTempF,
          previewStepIndex: null,
        };
        store.setState({
          previewStepIndex: null,
          scene3d: restoredScene,
        });
        stage3d.updateState(restoredScene);
        stage3d.setScaleReadout(baseSnap.liveTargetWaterG, baseSnap.elapsedS);
        return;
      }
      const recipe = prev.activeRecipe;
      if (!recipe || recipe.steps.length === 0) return;
      const coffee = resolveActiveCoffeeForState(prev) ?? FALLBACK_COFFEE_BAG;
      const plan = createPlanFromRecipe(recipe, coffee.roastLevel);
      const preview = buildPreviewScene3DState(
        plan,
        stepIndex,
        prev.scene3d.reducedMotion,
        prev.stallRescueActive,
      );
      const enrichedPreview: BrewScene3DState = {
        ...preview.scene3d,
        methodId: prev.activeMethodId,
        activeBagAccentHex: prev.scene3d.activeBagAccentHex ?? null,
        stallRescueActive: prev.stallRescueActive,
        kalitaVariant: prev.kalitaVariant,
        timeOfDayMood: prev.timeOfDayMood,
        postPourCoolingTempF: prev.postPourCoolingTempF,
      };
      const safeIdx = enrichedPreview.previewStepIndex ?? 0;
      const previewLabel = recipe.steps[safeIdx]?.label ?? `Step ${safeIdx + 1}`;
      store.setState({
        previewStepIndex: safeIdx,
        scene3d: enrichedPreview,
        statusMessage: `Previewing Step ${safeIdx + 1}: ${previewLabel}.`,
      });
      stage3d.updateState(enrichedPreview);
      stage3d.setScaleReadout(preview.targetWaterG, preview.sampleElapsedS);
    },
    onToggleMidBrewStallRescue(active?: boolean): void {
      const prev = store.getState();
      const nextActive = active !== undefined ? Boolean(active) : !prev.stallRescueActive;
      const hasActiveTrajectory = Boolean(
        prev.scene3d.pourHeightCm ||
          (prev.scene3d.pourTrajectory && prev.scene3d.pourTrajectory !== "none"),
      );
      const nextScene: BrewScene3DState = {
        ...prev.scene3d,
        stallRescueActive: nextActive,
        ...(nextActive && hasActiveTrajectory
          ? {
              ...(prev.scene3d.pourHeightCm ? { pourHeightCm: 3 } : {}),
              pourTrajectory: "center_column" as const,
              pourRadiusMax01: 0.12,
            }
          : {}),
      };
      // BT-162: Do NOT emit a top .bt-toast banner on Stall Rescue toggle — #/brew's inline
      // rescue banner opens immediately inside the brew card without covering the 3D top plaque!
      clearToast();
      store.setState({
        stallRescueActive: nextActive,
        scene3d: nextScene,
        toast: null,
        statusMessage: nextActive
          ? "Mid-brew stall rescue active: skip remaining swirls and pour gently dead-center."
          : "Cleared mid-brew stall rescue.",
      });
      stage3d.updateState(nextScene);
    },
    onFinishBrewToCup(): void {
      // BT-181: Snapshot exact live stopwatch elapsedS & active recipe tempF BEFORE pausing
      // so Taste + Tune Next Cup preserves the exact completed brew setup with zero drift.
      const prePauseTimer = timer.getSnapshot();
      const state = store.getState();
      const rec = state.activeRecipe;
      const completedSetup: CompletedBrewSetupSnapshot | null = rec
        ? {
            coffeeId: state.activeCoffeeId,
            methodId: rec.methodId,
            methodName: BREW_METHODS[rec.methodId]?.shortName ?? rec.methodId,
            grindSetting: rec.grinderSettingLabel,
            doseG: rec.doseG,
            waterG: Math.round(rec.waterG),
            tempF: rec.tempF,
            tempC: rec.tempC,
            elapsedS: Math.max(0, Math.round(prePauseTimer.elapsedS)),
            measuredWeightG:
              typeof state.hardwareUi.liveScaleWeightG === "number" &&
              Number.isFinite(state.hardwareUi.liveScaleWeightG) &&
              state.hardwareUi.liveScaleWeightG > 10
                ? Number(state.hardwareUi.liveScaleWeightG.toFixed(1))
                : null,
            capturedAt: new Date().toISOString(),
          }
        : null;
      timer.pause();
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
          lastCompletedBrewSetup: completedSetup,
          scene3d: nextScene,
          selectedSymptom: "choked",
          dialInAdvice: advice,
          nextRecipePreview: previewNextRecipe(advice),
          statusMessage: "Pre-selected Slow / Choked Brew diagnosis from mid-brew stall rescue.",
        });
        stage3d.updateState(nextScene);
      } else {
        store.setState({ lastCompletedBrewSetup: completedSetup });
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
      audio.playPassportStampThud();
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
      audio.playPassportStampThud();
      audio.playCue("finish");
      const shopPart = preset.shop ? ` at ${preset.shop}` : "";
      store.setState({
        workspace: nextWorkspace,
        statusMessage: `Logged usual order: ${preset.label}${shopPart}.`,
        toast: pushToast("matcha", `Logged ${preset.label}${shopPart}`),
      });
    },
    onUpdateTasting(
      tastingId: string,
      submission: ExtendedCuppingSubmission,
      applyMode: SaveTastingApplyMode = "save_only",
    ): void {
      const state = store.getState();
      const existing = state.workspace.tastings.find((t) => t.id === tastingId);
      if (!existing) {
        store.setState({
          statusMessage: "Could not find that tasting entry to update.",
          toast: pushToast("yuzu", "Tasting entry not found"),
        });
        return;
      }

      const setupOverride = submission.setupOverride as
        | (NonNullable<UiCuppingSubmission["setupOverride"]> & { methodId?: BrewMethodId })
        | undefined;
      const overrideMethod =
        resolveOverrideMethodId(setupOverride?.methodId) ??
        resolveOverrideMethodId(setupOverride?.brewMethod);
      const nextMethodId = overrideMethod ?? existing.brew.methodId;
      const solverMethodId: BrewMethodId =
        nextMethodId in BREW_METHODS ? (nextMethodId as BrewMethodId) : "v60";

      const nextDoseG =
        typeof setupOverride?.doseG === "number" &&
        Number.isFinite(setupOverride.doseG) &&
        setupOverride.doseG > 0
          ? Number(setupOverride.doseG.toFixed(1))
          : existing.brew.doseG;
      const nextWaterG =
        typeof setupOverride?.waterG === "number" &&
        Number.isFinite(setupOverride.waterG) &&
        setupOverride.waterG > 0
          ? Math.round(setupOverride.waterG)
          : existing.brew.waterG;
      const nextRatio =
        nextDoseG && nextWaterG && (setupOverride?.doseG || setupOverride?.waterG)
          ? Number((nextWaterG / nextDoseG).toFixed(2))
          : existing.brew.ratio;
      const nextTempF =
        typeof setupOverride?.tempF === "number" &&
        Number.isFinite(setupOverride.tempF) &&
        setupOverride.tempF >= 32 &&
        setupOverride.tempF <= 215
          ? Number(setupOverride.tempF.toFixed(1))
          : existing.brew.tempF;
      const nextTempC =
        typeof setupOverride?.tempF === "number" && Number.isFinite(setupOverride.tempF)
          ? Number((((nextTempF! - 32) * 5) / 9).toFixed(1))
          : existing.brew.tempC;
      const nextGrindSetting =
        typeof setupOverride?.grindSetting === "string" && setupOverride.grindSetting.trim()
          ? setupOverride.grindSetting.trim()
          : existing.brew.grindSetting;
      const nextActualTimeS =
        typeof setupOverride?.brewTimeS === "number" &&
        Number.isFinite(setupOverride.brewTimeS) &&
        setupOverride.brewTimeS > 0
          ? Math.round(setupOverride.brewTimeS)
          : existing.brew.actualTimeS;

      const rawTdsVal = submission.measuredTdsPct as number | null | undefined;
      const wantsClearTds =
        submission.clearMeasuredTds === true || rawTdsVal === null || rawTdsVal === 0;
      const hasNewTds =
        typeof rawTdsVal === "number" && Number.isFinite(rawTdsVal) && rawTdsVal > 0;

      const existingBrewWithMeasured = existing.brew as TastingBrewWithMeasured;
      let nextTdsPct: number | undefined = existing.brew.tdsPct;
      let nextEyPct: number | undefined = existing.brew.eyPct;
      let nextTdsMeasured: boolean =
        existingBrewWithMeasured.tdsMeasured ??
        (existing.rawExtra?.["__bt_tds_measured"] === "1" ||
          (typeof existing.brew.tdsPct === "number" && existing.brew.tdsPct > 0));

      if (wantsClearTds) {
        nextTdsPct = undefined;
        nextEyPct = undefined;
        nextTdsMeasured = false;
      } else if (hasNewTds) {
        nextTdsPct = Number(rawTdsVal.toFixed(2));
        nextTdsMeasured = true;
        nextEyPct =
          typeof submission.measuredEyPct === "number" &&
          Number.isFinite(submission.measuredEyPct) &&
          submission.measuredEyPct > 0
            ? Number(submission.measuredEyPct.toFixed(2))
            : computeMeasuredEyPct({
                methodId: solverMethodId,
                doseG: nextDoseG,
                waterG: nextWaterG,
                outG: existing.brew.outG,
                tdsPct: nextTdsPct,
              });
      } else if (
        nextTdsMeasured &&
        typeof nextTdsPct === "number" &&
        nextTdsPct > 0 &&
        (setupOverride?.doseG || setupOverride?.waterG || overrideMethod)
      ) {
        nextEyPct = computeMeasuredEyPct({
          methodId: solverMethodId,
          doseG: nextDoseG,
          waterG: nextWaterG,
          outG: existing.brew.outG,
          tdsPct: nextTdsPct,
        });
      }

      const nextCvaBase: CvaAffectiveData = {
        ...existing.cva,
        ...submission.cva,
        cooling: submission.cooling ?? submission.cva?.cooling ?? existing.cva.cooling,
        flavorWords: submission.cva?.flavorWords ?? {
          ...existing.cva.flavorWords,
          flavor: [...submission.flavorsLiked],
        },
        sectionNotes: submission.cva?.sectionNotes ?? existing.cva.sectionNotes,
        aromaVials: submission.cva?.aromaVials ?? existing.cva.aromaVials,
        aromaKit: submission.cva?.aromaKit ?? existing.cva.aromaKit,
      };
      const cvaCalc =
        submission.scoreKind === "cva_affective" ? computeCvaTotal(nextCvaBase) : null;
      const nextTotalScore = cvaCalc ? cvaCalc.totalScore : nextCvaBase.totalScore;
      const nextLocked =
        applyMode === "save_and_lock_gold"
          ? true
          : existing.dialIn.locked ||
            (submission.symptom === "great" && submission.ratingStars >= 4.5);

      const updatedBrew: TastingBrewWithMeasured = {
        ...existing.brew,
        methodId: nextMethodId,
        methodRaw:
          setupOverride?.brewMethod && !overrideMethod
            ? setupOverride.brewMethod.trim()
            : overrideMethod
              ? BREW_METHODS[overrideMethod].name
              : existing.brew.methodRaw,
        doseG: nextDoseG,
        waterG: nextWaterG,
        ratio: nextRatio,
        tempF: nextTempF,
        tempC: nextTempC,
        grindSetting: nextGrindSetting,
        actualTimeS: nextActualTimeS,
        tdsPct: nextTdsPct,
        tdsMeasured: nextTdsMeasured,
        eyPct: nextEyPct,
      };

      const nextWorkspace = workspace.updateTastingRecord(tastingId, (prevRec) => {
        const nextRawExtra: Record<string, string> = { ...prevRec.rawExtra };
        const hasPositiveTds = typeof nextTdsPct === "number" && nextTdsPct > 0;
        if (Boolean(nextTdsMeasured) === hasPositiveTds) {
          delete nextRawExtra["__bt_tds_measured"];
        } else {
          nextRawExtra["__bt_tds_measured"] = nextTdsMeasured ? "1" : "0";
        }
        return {
          ...prevRec,
          mode: submission.scoreKind === "cva_affective" ? "cva" : "quick",
          scoreKind: submission.scoreKind,
          brew: updatedBrew,
          quick: {
            ...prevRec.quick,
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
            ...nextCvaBase,
            totalScore: nextTotalScore,
          },
          dialIn: {
            ...prevRec.dialIn,
            symptom: submission.symptom,
            locked: nextLocked,
          },
          generalNotes: submission.generalNotes,
          rawExtra: nextRawExtra,
        };
      });

      if (applyMode === "save_and_lock_gold") {
        workspace.setDialInOverride(existing.coffeeId, null);
        audio.playPassportStampThud();
        audio.playCue("finish");
        store.setState({
          workspace: nextWorkspace,
          selectedSymptom: "great",
          statusMessage: `Updated Try #${existing.brew.attempt} & locked Gold Cup for "${existing.coffee.coffeeName}".`,
          toast: pushToast("yuzu", `Updated & locked Gold Cup for ${existing.coffee.coffeeName}!`),
        });
        return;
      }

      if (applyMode === "save_and_dial" && submission.symptom && submission.symptom !== "great") {
        store.setState({ workspace: nextWorkspace });
        actions.onApplyDialIn(submission.symptom);
        const advice = diagnoseBrew(submission.symptom, store.getState().activeRecipe ?? undefined, {
          methodId: store.getState().activeMethodId,
          techniqueId: store.getState().activeTechniqueId,
        });
        store.setState({
          statusMessage: `Updated Try #${existing.brew.attempt} (${submission.ratingStars}★) & tuned next brew for "${advice.symptomLabel}".`,
          toast: pushToast("matcha", `Updated cup & tuned next brew: ${advice.symptomLabel}`),
        });
        return;
      }

      const tdsPart =
        nextTdsMeasured && typeof nextTdsPct === "number"
          ? ` · ${nextTdsPct.toFixed(2)}% TDS${nextEyPct ? ` (${nextEyPct.toFixed(1)}% EY)` : ""}`
          : "";
      audio.playCue("step");
      store.setState({
        workspace: nextWorkspace,
        ...(nextTdsMeasured && typeof nextTdsPct === "number"
          ? {
              hardwareUi: {
                ...state.hardwareUi,
                lastMeasuredTdsPct: nextTdsPct,
              },
            }
          : {}),
        statusMessage: `Updated ${existing.coffee.coffeeName} · Try #${existing.brew.attempt} (${submission.ratingStars}★${tdsPart}).`,
        toast: pushToast("matcha", `Updated Try #${existing.brew.attempt}${tdsPart}`),
      });
    },
    onQuickSaveTastingTds(tastingId: string, tdsPct: number, eyPct?: number): void {
      if (!Number.isFinite(tdsPct) || tdsPct <= 0 || tdsPct > 35) {
        store.setState({
          statusMessage: "Enter a valid TDS% between 0.01 and 35.00.",
          toast: pushToast("yuzu", "Enter a valid TDS% (e.g. 1.38%)"),
        });
        return;
      }
      const state = store.getState();
      const targetId = String(tastingId ?? "").trim();
      let target: TastingRecord | undefined;
      if (!targetId || targetId === "latest") {
        const activeBag = state.workspace.coffees.find(
          (c) => c.id === state.activeCoffeeId || c.coffeeId === state.activeCoffeeId,
        );
        if (activeBag) {
          const bagIds = new Set([
            activeBag.id,
            activeBag.coffeeId,
            ...(activeBag.legacyCoffeeIds ?? []),
          ]);
          target = state.workspace.tastings.find((t) => bagIds.has(t.coffeeId));
        }
        target = target ?? state.workspace.tastings[0];
      } else {
        target = state.workspace.tastings.find((t) => t.id === targetId);
      }

      if (!target) {
        store.setState({
          statusMessage: "Log a tasting cup first, then attach your TDS% reading.",
          toast: pushToast("yuzu", "Log a tasting first to attach TDS%"),
        });
        return;
      }

      const roundedTds = Number(tdsPct.toFixed(2));
      const solverMethodId: BrewMethodId =
        target.brew.methodId in BREW_METHODS ? (target.brew.methodId as BrewMethodId) : "v60";
      const resolvedEy =
        typeof eyPct === "number" && Number.isFinite(eyPct) && eyPct > 0
          ? Number(eyPct.toFixed(2))
          : computeMeasuredEyPct({
              methodId: solverMethodId,
              doseG: target.brew.doseG,
              waterG: target.brew.waterG,
              outG: target.brew.outG,
              tdsPct: roundedTds,
            });

      const nextWorkspace = workspace.updateTastingRecord(target.id, (existing) => {
        const updatedBrew: TastingBrewWithMeasured = {
          ...existing.brew,
          tdsPct: roundedTds,
          tdsMeasured: true,
          eyPct: resolvedEy,
        };
        const nextRawExtra: Record<string, string> = { ...existing.rawExtra };
        delete nextRawExtra["__bt_tds_measured"];
        return {
          ...existing,
          brew: updatedBrew,
          rawExtra: nextRawExtra,
        };
      });

      audio.playCue("step");
      const eyText = resolvedEy !== undefined ? ` (${resolvedEy.toFixed(1)}% EY)` : "";
      const summary = `Saved ${roundedTds.toFixed(2)}% TDS${eyText} to ${target.coffee.coffeeName} · Try #${target.brew.attempt}`;
      store.setState((prev) => ({
        ...prev,
        workspace: nextWorkspace,
        hardwareUi: {
          ...prev.hardwareUi,
          lastMeasuredTdsPct: roundedTds,
        },
        statusMessage: summary,
        toast: pushToast("matcha", summary),
      }));
    },
    onDeleteTasting(tastingId: string): void {
      const state = store.getState();
      const target = state.workspace.tastings.find((t) => t.id === tastingId);
      if (!target) return;
      const nextWorkspace = workspace.deleteTastingRecord(tastingId);
      audio.playDialDetentTick();
      store.setState({
        workspace: nextWorkspace,
        statusMessage: `Removed tasting entry for ${target.coffee.coffeeName} (coffee bag kept on shelf).`,
        toast: pushToast("yuzu", "Removed tasting entry (coffee bag kept on shelf)"),
      });
    },
    onSaveTastingAndApplyDialIn(
      submission: ExtendedCuppingSubmission,
      mode: SaveTastingApplyMode,
    ): void {
      const editId = submission.editingTastingId?.trim();
      if (editId) {
        actions.onUpdateTasting(editId, submission, mode);
        return;
      }
      const state = store.getState();
      const isQuickBrew =
        state.quickBrew.active &&
        (!submission.coffeeId || submission.coffeeId === QUICK_BREW_COFFEE_ID);
      const coffee = isQuickBrew
        ? buildEphemeralQuickBrewBag(state.quickBrew)
        : state.workspace.coffees.find(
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
        state.philipsMachine,
        state.hardwareUi.liveScaleWeightG,
        state.lastCompletedBrewSetup,
      );
      const record: TastingRecord =
        mode === "save_and_lock_gold"
          ? { ...baseRecord, dialIn: { ...baseRecord.dialIn, symptom: "great", locked: true } }
          : baseRecord;

      let nextWorkspace = workspace.addTastingRecord(record);
      const graduatedBag = nextWorkspace.coffees.find(
        (c) =>
          c.id === coffee.id ||
          c.coffeeId === coffee.coffeeId ||
          Boolean(c.legacyCoffeeIds?.includes(coffee.id)),
      );
      const resolvedAfterSaveId = graduatedBag?.id ?? coffee.id;
      if (state.activeCoffeeId === coffee.id && resolvedAfterSaveId !== state.activeCoffeeId) {
        workspace.updateSessionMeta({ activeCoffeeId: resolvedAfterSaveId });
      }
      let nextPhilipsAfterBrew = state.philipsMachine;
      if (isPhilipsMethodId(state.activeMethodId)) {
        nextPhilipsAfterBrew = applyPhilips5500BrewCompletion(state.philipsMachine);
        nextWorkspace = workspace.setPersistedPhilips5500State(nextPhilipsAfterBrew);
        store.setState({ philipsMachine: nextPhilipsAfterBrew });
      }
      if (state.stallRescueActive) {
        const clearedScene: Scene3DState = { ...state.scene3d, stallRescueActive: false };
        store.setState({ stallRescueActive: false, scene3d: clearedScene });
        stage3d.updateState(clearedScene);
      }

      if (mode === "save_and_lock_gold") {
        workspace.setDialInOverride(coffee.coffeeId, null);
        nextWorkspace = workspace.lockGoldForCoffee(resolvedAfterSaveId, record);
        const advice = diagnoseBrew("great", state.activeRecipe ?? undefined, {
          methodId: state.activeMethodId,
          techniqueId: state.activeTechniqueId,
        });
        audio.playPassportStampThud();
        audio.playCue("finish");
        audio.playVoiceClip("dialed_in", "Gold recipe locked.");
        store.setState({
          workspace: nextWorkspace,
          activeCoffeeId: resolvedAfterSaveId,
          lastCompletedBrewSetup: null,
          postPourSipNotes: [],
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
          activeCoffeeId: resolvedAfterSaveId,
          lastCompletedBrewSetup: null,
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
        ...(state.activeCoffeeId === coffee.id ? { activeCoffeeId: resolvedAfterSaveId } : {}),
        lastCompletedBrewSetup: null,
        postPourSipNotes: [],
        philipsMachine: nextPhilipsAfterBrew,
        selectedSymptom: symptom,
        dialInAdvice: advice,
        nextRecipePreview: advice ? previewNextRecipe(advice) : null,
        statusMessage: `Logged tasting (${submission.ratingStars}★) — ${nextWorkspace.counts.brewCount} total brews.`,
        toast: pushToast("matcha", `Tasting saved (${submission.ratingStars}★)`),
      });
    },
    onSaveTasting(submission: ExtendedCuppingSubmission): void {
      const editId = submission.editingTastingId?.trim();
      if (editId) {
        actions.onUpdateTasting(editId, submission, "save_only");
        return;
      }
      const state = store.getState();
      const isQuickBrew =
        state.quickBrew.active &&
        (!submission.coffeeId || submission.coffeeId === QUICK_BREW_COFFEE_ID);
      const coffee = isQuickBrew
        ? buildEphemeralQuickBrewBag(state.quickBrew)
        : state.workspace.coffees.find((c) => c.id === submission.coffeeId || c.coffeeId === submission.coffeeId) ??
          state.workspace.coffees[0] ??
          FALLBACK_COFFEE_BAG;
      const priorCount = state.workspace.tastings.filter((t) => t.coffeeId === coffee.coffeeId).length;
      const record = buildTastingFromSubmission(
        submission,
        coffee,
        state.activeRecipe,
        state.timer.elapsedS,
        priorCount,
        state.philipsMachine,
        state.hardwareUi.liveScaleWeightG,
        state.lastCompletedBrewSetup,
      );
      let nextWorkspace = workspace.addTastingRecord(record);
      const graduatedBag = nextWorkspace.coffees.find(
        (c) =>
          c.id === coffee.id ||
          c.coffeeId === coffee.coffeeId ||
          Boolean(c.legacyCoffeeIds?.includes(coffee.id)),
      );
      const resolvedAfterSaveId = graduatedBag?.id ?? coffee.id;
      if (state.activeCoffeeId === coffee.id && resolvedAfterSaveId !== state.activeCoffeeId) {
        workspace.updateSessionMeta({ activeCoffeeId: resolvedAfterSaveId });
      }
      let nextPhilipsAfterBrew = state.philipsMachine;
      if (isPhilipsMethodId(state.activeMethodId)) {
        nextPhilipsAfterBrew = applyPhilips5500BrewCompletion(state.philipsMachine);
        nextWorkspace = workspace.setPersistedPhilips5500State(nextPhilipsAfterBrew);
      }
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
        ...(state.activeCoffeeId === coffee.id ? { activeCoffeeId: resolvedAfterSaveId } : {}),
        lastCompletedBrewSetup: null,
        philipsMachine: nextPhilipsAfterBrew,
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
      let tunedPhilips = state.philipsMachine;
      if (isPhilipsMethodId(state.activeMethodId) && symptom !== "great") {
        tunedPhilips = recommendPhilips5500SettingsForBag(
          coffee,
          state.philipsMachine,
          advice.nextBrewDeltas,
        );
        workspace.setPersistedPhilips5500State(tunedPhilips);
      }

      audio.playCue("step");
      audio.playVoiceClip("dialed_in", "Next cup adjusted.");

      // BT-051: Reset timer to idle 00:00 AND recompute activeRecipe synchronously BEFORE navigating
      // to `#/brew` so BrewStudio renders with the fresh recipe + synced banner + idle Start Pour button!
      timer.reset();
      store.setState({
        workspace: workspace.getWorkspace(),
        activeCoffeeId: coffee.id,
        philipsMachine: tunedPhilips,
        selectedSymptom: symptom,
        dialInAdvice: advice,
      });
      recomputeActiveRecipe({ coffeeId: coffee.id, philipsMachine: tunedPhilips });
      const adjustedRecipe = store.getState().activeRecipe;
      void latestWorkspace;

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
        if (result.otaApplied) {
          const targetLabel = result.remoteBuildId ?? result.remoteVersion ?? "latest";
          store.setState({
            statusMessage: `Updated to Build ${targetLabel}! Reloading...`,
            toast: pushToast("matcha", `Updated to Build ${targetLabel}! Reloading...`),
          });
          if (typeof globalThis.window?.location?.reload === "function") {
            globalThis.window.setTimeout(() => {
              globalThis.window.location.reload();
            }, 350);
          }
        } else if (result.apkDownloadUrl) {
          const verLabel = result.remoteVersion ? `v${result.remoteVersion}` : result.remoteBuildId ?? "";
          store.setState({
            statusMessage: `Update ${verLabel} available: tap Download Android App (.APK) to install in-place.`,
            toast: pushToast("cobalt", `Update ${verLabel} ready: install updated Android .APK`),
          });
        } else {
          store.setState({
            statusMessage: `New build ${result.remoteBuildId ?? ""} ready: refreshing cleanly.`,
            toast: pushToast("cobalt", `Update ${result.remoteBuildId ?? ""} ready: reloading...`),
          });
          if (typeof globalThis.window?.location?.reload === "function") {
            globalThis.window.setTimeout(() => {
              globalThis.window.location.reload();
            }, 350);
          }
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
      audio.playPassportStampThud();
      audio.playCue("finish");
      audio.playVoiceClip("dialed_in", "Gold recipe locked.");
      store.setState({
        workspace: nextWorkspace,
        statusMessage: `Locked Gold Cup recipe for "${coffee.name}".`,
        toast: pushToast("yuzu", `Gold Cup locked for ${coffee.name}`),
      });
    },
  };

  const handleMachinePodScanned = async (rawPodId: string): Promise<void> => {
    const podId = rawPodId.trim().toUpperCase();
    if (!podId) return;
    const prev = store.getState();
    const orchSt = xbloom.getState();
    const pendingUid =
      prev.hardwareUi.pendingNfcUid ??
      (prev.hardwareUi.lastScannedNfcUid &&
      !workspace.lookupXBloomBoundCard({ uid: prev.hardwareUi.lastScannedNfcUid })
        ? prev.hardwareUi.lastScannedNfcUid
        : null);

    let resolvedCard: XBloomRecipeCard | null = null;
    let resolvedBag: Partial<CoffeeBag> = {};
    let shareUrl: string | undefined;

    // 1. Bound vault lookup by XID
    const vaultHit = workspace.lookupXBloomBoundCard({ xid: podId });
    if (vaultHit) {
      resolvedCard = vaultHit.card;
      resolvedBag = { ...vaultHit.bag };
      shareUrl = vaultHit.shareUrl;
    }

    // 2. Built-in reference cards
    if (!resolvedCard) {
      const preset = BUILTIN_XBLOOM_REFERENCE_CARDS.find(
        (p) => p.card.xid.trim().toUpperCase() === podId,
      );
      if (preset) {
        resolvedCard = preset.card;
        resolvedBag = { ...preset.bag };
      }
    }

    // 3. Live xBloom Cloud Pod metadata lookup (tRecipeDetailOfPods.thtml, adaptedModel 2 -> 1)
    if (!resolvedCard) {
      try {
        const cloud = await xbloom.lookupCloudRecipe(podId, 2500);
        if (cloud.ok && cloud.xbloomProfile) {
          const parsedCloud = parseXBloomCardToCoffeeAndRecipe({
            title: cloud.xbloomProfile.name ?? cloud.coffeeBagHint.name ?? `xBloom Pod ${podId}`,
            xid: cloud.xid ?? podId,
            model: cloud.xbloomProfile.model ?? "studio",
            cupType:
              cloud.xbloomProfile.vessel === "xpod"
                ? "xpod"
                : cloud.xbloomProfile.vessel === "third_party"
                  ? "other"
                  : "omni_dripper_2",
            doseG: cloud.xbloomProfile.doseG,
            ratio: cloud.xbloomProfile.ratio,
            grindSize: cloud.xbloomProfile.preGround ? 0 : cloud.xbloomProfile.grindStep,
            grinderOn: cloud.xbloomProfile.grinderOn,
            rpm: cloud.xbloomProfile.grindRpm,
            pours: cloud.xbloomProfile.pours.map((p) => ({
              volumeMl: p.volumeMl,
              tempC: p.tempC,
              pattern: p.pattern,
              agitation: p.agitation,
              pauseS: p.pauseS,
              flowRateMlPerS: p.flowRateMls,
            })),
          });
          resolvedCard = parsedCloud.card;
          resolvedBag = { ...parsedCloud.coffee, ...cloud.coffeeBagHint };
          shareUrl = cloud.shareUrl ?? undefined;
        }
      } catch {
        // Offline / CORS fallback below
      }
    }

    // 4. Offline Partner Roaster XID Prefix + live 8105..8109 machine telemetry fallback!
    if (!resolvedCard) {
      const inferredRoaster = resolveXBloomRoasterFromXid(podId) ?? "xBloom Roaster";
      const doseG = 15;
      const ratio = orchSt.liveRatio ?? 16;
      const totalWaterMl = Math.round(doseG * ratio);
      const grindSize = orchSt.liveGrindSize ?? 55;
      const rpm = orchSt.liveGrindRpm ?? 90;
      const tempC = orchSt.liveTempC ?? 93;
      const bloomMl = Math.max(30, Math.round(totalWaterMl * 0.25));
      const mainMl = Math.max(40, totalWaterMl - bloomMl);
      const synthesized = parseXBloomCardToCoffeeAndRecipe({
        title: `${inferredRoaster} | Pod ${podId}`,
        xid: podId,
        model: prev.hardwareUi.xbloomModel,
        cupType: "omni_dripper_2",
        doseG,
        ratio,
        grindSize,
        grinderOn: true,
        rpm,
        pours: [
          { volumeMl: bloomMl, tempC, pattern: "spiral", agitation: "after", pauseS: 30, flowRateMlPerS: 3.1 },
          { volumeMl: mainMl, tempC, pattern: "spiral", agitation: "none", pauseS: 0, flowRateMlPerS: 3.0 },
        ],
      });
      resolvedCard = synthesized.card;
      resolvedBag = {
        roaster: inferredRoaster,
        name: `Pod ${podId}`,
        origin: "Single Origin",
        bagNotes: [`xBloom XID: ${podId}`],
        bagNotesRaw: `xBloom XID: ${podId}`,
      };
    }

    const shortUid = pendingUid ? pendingUid.slice(-8) : "";
    const notice = pendingUid
      ? `xBloom machine read Pod ${podId} & linked Card ${shortUid}!`
      : `xBloom machine read Pod ${podId}: ${resolvedCard.title}`;

    armXBloomCardInWorkspace(resolvedCard, resolvedBag, notice, true);
    const armedCard = store.getState().hardwareUi.activeXBloomCard ?? resolvedCard;

    if (pendingUid) {
      xbloom.bindActiveCardToUid(pendingUid, armedCard, resolvedBag, shareUrl);
      patchHardwareUi({
        lastMachineScannedPodId: podId,
        pendingNfcUid: null,
        lastHardwareNotice: notice,
      });
      store.setState({ workspace: workspace.getWorkspace() });
    } else {
      patchHardwareUi({
        lastMachineScannedPodId: podId,
        lastHardwareNotice: notice,
      });
    }
    audio.playCue("step");
  };

  const showBaristaTip = (): void => {
    const tip = HOME_BARISTA_TIPS[baristaTipIndex % HOME_BARISTA_TIPS.length]!;
    baristaTipIndex += 1;
    audio.playCue("step");
    store.setState({
      statusMessage: tip,
      toast: pushToast("cobalt", tip),
    });
  };

  return {
    actions,
    recomputeActiveRecipe,
    handleMachinePodScanned,
    showBaristaTip,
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
