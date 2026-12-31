/**
 * BeanTelligence — UI Layer Public View-Model & Action Contracts
 *
 * Strictly imports shared data models from src/core/contracts.ts.
 * Supports the calm 2-Door Front Door ('Make Coffee' vs 'At a Coffee Shop'),
 * 190-coffee searchable dropdown with Edit/Delete/Finished, Craft/Lab science controls,
 * Coffee Shop Ledger (#/shop), and 3D camera presets.
 */

import type {
  AiCoffeeParseResult,
  AiPromptOptions,
  BrewMethodId,
  BrewMethodSpec,
  BrewRecipe,
  BrewTechniqueId,
  BrewTechniqueSpec,
  CoffeeBag,
  CoolingShift,
  CvaAffectiveData,
  DialInAdvice,
  DialInSymptomId,
  ExperienceLevel,
  FilterMedium,
  GrinderProfile,
  MakeAgainChoice,
  OmniParticleCalibration,
  PriceBagRecord,
  ProcessMethod,
  Pulse46Options,
  QuickAreaRating,
  RoastLevel,
  Scene3DState,
  ShopDrinkRecord,
  SoundMode,
  TasteAnalyticsFilter,
  TastingRecord,
  TastingScoreKind,
  TempUnit,
  WaterProfileKey,
  WorkspaceCounts,
  WorkspaceTasteAnalytics,
} from '../core/contracts.ts';
import type {
  BagFlavorPalette,
  CoffeeLearningCard,
  CustomPourPulseInput,
  DialInTrailEntry,
  ParsedXBloomImport,
  XBloomBoundCardEntry,
  XBloomModelId,
  XBloomRecipeCard,
  XBloomReferenceCardPreset,
} from '../core/index.ts';

export interface UiHardwareSnapshot {
  readonly webBluetoothSupported: boolean;
  readonly webNfcSupported: boolean;
  readonly xbloomConnectionState: 'disconnected' | 'connecting' | 'connected' | 'error';
  readonly xbloomDeviceName: string;
  readonly xbloomDryRunActive: boolean;
  readonly xbloomMachinePhase: 'idle' | 'grinding' | 'heating' | 'pouring' | 'paused' | 'complete';
  readonly xbloomLiveTempC: number | null;
  readonly xbloomLiveWeightG: number | null;
  readonly xbloomActivePourStep: number;
  readonly lastScannedNfcUid: string | null;
  /** BT-185: Pending physical ISO-15693 xBloom NFC card UID waiting for bag linking. */
  readonly pendingNfcUid?: string | null;
  /** BT-185: Pod XID reported back over Bluetooth by the physical xBloom machine. */
  readonly lastMachineScannedPodId?: string | null;
  readonly boundCardCount: number;
  readonly boundCards: readonly XBloomBoundCardEntry[];
  readonly builtinReferenceCards: readonly XBloomReferenceCardPreset[];
  readonly activeXBloomCard: XBloomRecipeCard | null;
  readonly activeCardNdefHex: string;
  readonly diagnosticLog: readonly string[];
  readonly lastHardwareNotice: string | null;
  readonly scaleConnected: boolean;
  readonly scaleDryRunActive: boolean;
  readonly scaleDeviceName: string;
  readonly liveScaleWeightG: number | null;
  readonly liveScaleFlowGps: number | null;
  readonly refractometerConnected: boolean;
  readonly lastMeasuredTdsPct: number | null;
  readonly lastRefractometerTempC: number | null;
  /** BT-194: Human-readable active 3D renderer & shader summary for Settings & Vault. */
  readonly gpu3dSummary?: string | null;
  /** BT-197: True when running inside the Native Android Capacitor APK (TRANSPORT_LE + Native NFC). */
  readonly isNativeAndroidApk?: boolean;
  /** BT-197: True when running on an Android web browser / Chrome PWA where Realtek TRANSPORT_AUTO limits xBloom BLE. */
  readonly isAndroidBrowser?: boolean;
  /** BT-197: Direct GitHub Release URL for BeanTelligence-Android.apk. */
  readonly androidApkDownloadUrl?: string;
}

export type UiRoute =
  | 'home'
  | 'shelf'
  | 'entry'
  | 'gear'
  | 'brew'
  | 'cupping'
  | 'dial-in'
  | 'shop'
  | 'lab';
export type CameraPreset = 'auto' | 'bar' | 'pour' | 'scale' | 'beanjamin';
export type BarIntentFocus = 'neutral' | 'make' | 'shop';

export type ShelfStorageStatus = 'active' | 'low' | 'freezer' | 'finished';

export interface QuickBrewViewModel {
  readonly active: boolean;
  readonly label: string;
  readonly roastLevel: RoastLevel;
  readonly process: ProcessMethod;
  readonly decaf: boolean;
  readonly elevationClass?: 'low' | 'mid' | 'high' | 'very_high' | 'unknown';
}

export interface CoffeeSpendViewModel {
  readonly currencySymbol: string;
  readonly thisMonthBeansSpend: number;
  readonly thisMonthCafeSpend: number;
  readonly thisMonthTotalSpend: number;
  readonly allTimeBeansSpend: number;
  readonly allTimeCafeSpend: number;
  readonly allTimeTotalSpend: number;
  readonly pricedBagCount: number;
  readonly cafeVisitCount: number;
  readonly avgHomeCostPerCup: number | null;
  readonly avgCafeDrinkCost: number | null;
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
  readonly symptom: DialInSymptomId | '';
  readonly summaryNotes: string;
  readonly deltaFromPrevLabel?: string;
}

export type KettleHeatingMode = 'pid' | 'stovetop';

export type CoolingVesselType = 'ceramic_mug' | 'glass_server' | 'double_wall_tumbler';
export type PostPourSipObservation = 'hot' | 'warm' | 'cool';
export type ConciergeMood = 'bright_juicy' | 'sweet_chocolate' | 'fast_espresso' | 'surprise';

export type KalitaVariantId =
  | 'wave_185_steel'
  | 'wave_155_steel'
  | 'tsubame_185_steel'
  | 'tsubame_185_copper'
  | 'tsubame_155_copper'
  | 'wave_185_ceramic'
  | 'wave_155_ceramic'
  | 'wave_185_glass'
  | 'kalita_102_trapezoid';

export interface BeanBrewerMatchItem {
  readonly methodId: BrewMethodId;
  readonly methodName: string;
  readonly score?: number;
  readonly reason: string;
}

export interface BeanBrewerMatchReport {
  readonly bestOverall: BeanBrewerMatchItem;
  readonly bestOwned?: BeanBrewerMatchItem | null;
  readonly runnerUp?: BeanBrewerMatchItem | null;
}

export interface BeanRecipeProofItem {
  readonly factor: string;
  readonly effect: string;
  readonly detail?: string;
}

export type Philips5500DrinkId =
  | 'espresso'
  | 'coffee'
  | 'americano'
  | 'cappuccino'
  | 'latte_macchiato'
  | 'flat_white'
  | 'cafe_au_lait'
  | 'caffe_latte'
  | 'cortado'
  | 'espresso_lungo'
  | 'ristretto'
  | 'italiano'
  | 'iced_coffee'
  | 'iced_americano'
  | 'iced_latte'
  | 'iced_cappuccino'
  | 'iced_cafe_au_lait'
  | 'iced_caffe_latte'
  | 'iced_flat_white'
  | 'travel_mug';

export type Philips5500TempLevel = 'low' | 'medium' | 'high';

export interface Philips5500MachineState {
  drink: Philips5500DrinkId;
  milkType: 'whole' | 'oat' | 'almond' | 'skim' | 'soy' | 'none';
  hopperStep: number;
  aromaStrength: 1 | 2 | 3 | 4 | 5;
  coffeeBar: 1 | 2 | 3;
  milkBar: 0 | 1 | 2 | 3;
  waterBar: 0 | 1 | 2 | 3;
  temp: Philips5500TempLevel;
  extraShot: boolean;
  twoX: boolean;
  scoopMode: boolean;
  iceG: number;
  travelSizeMl: 240 | 360 | 470;
  sasShotsRemaining: number;
  aquaCleanCupsUsed: number;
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
  readonly costPerCupLabel?: string;
  readonly brewCount: number;
  readonly bestStars: number | null;
  readonly hasGoldLock: boolean;
  readonly tryHistory: readonly ShelfBagTryDiffEntry[];
}

export interface BagPhotoScanResult {
  readonly previewDataUrl: string;
  readonly extractedText: string;
  readonly parsedBag: Partial<CoffeeBag> | null;
  readonly detectedXbloomUrl?: string | null;
  readonly methodUsed: string;
  readonly guidance: string;
}

export interface MidBrewStallRescuePlan {
  readonly headline: string;
  readonly immediateAction: string;
  readonly cutoffTimeS: number;
  readonly hotBypassTopUpG: number;
  readonly nextBrewGrindDeltaUm: number;
  readonly queuedSymptom: DialInSymptomId;
}

export interface UsualCafeOrderPreset {
  readonly id: string;
  readonly label: string;
  readonly sublabel: string;
  readonly shop: string;
  readonly drink: string;
  readonly hotOrIced: string;
  readonly milk: string;
  readonly price?: number;
  readonly currency?: string;
  readonly count: number;
  readonly favorite: boolean;
  readonly template: Partial<ShopDrinkRecord>;
}

export type SaveTastingApplyMode = 'save_only' | 'save_and_dial' | 'save_and_lock_gold';

export interface ShopHomePlace {
  readonly city: string;
  readonly region: string;
  readonly country: string;
  readonly currency?: string;
}

export interface ShopDrinkInput {
  readonly date?: string;
  readonly shop: string;
  readonly city?: string;
  readonly region?: string;
  readonly country?: string;
  readonly drink: string;
  readonly menuName?: string;
  readonly hotOrIced?: string;
  readonly size?: string;
  readonly amount?: string;
  readonly unit?: string;
  readonly currency?: string;
  readonly price?: number;
  readonly overall?: string;
  readonly beans?: string;
  readonly orderAgain?: string;
  readonly worthThePrice?: string;
  readonly favorite?: boolean | string;
  readonly notes?: string;
  readonly milk?: string;
  readonly extraShots?: string;
  readonly flavor?: string;
  readonly howOrdered?: string;
  readonly strength?: string;
  readonly sweetness?: string;
  readonly caffeine?: string;
  readonly iceLevel?: string;
  readonly serveTemp?: string;
  readonly foam?: string;
  readonly sugarFree?: boolean;
  readonly sweetnessLevel?: string;
  readonly sweetener?: string;
  readonly rating?: number;
}

export interface UiTimerState {
  running: boolean;
  elapsedS: number;
  currentStepIndex: number;
  targetWaterNowG: number;
  completed: boolean;
}

export interface UiToastMessage {
  id: string;
  tone: 'matcha' | 'cobalt' | 'yuzu' | 'berry';
  text: string;
}

export interface UiCuppingSubmission {
  scoreKind: TastingScoreKind;
  coffeeId: string;
  ratingStars: number;
  makeAgain: MakeAgainChoice;
  quickAreas: {
    smell?: QuickAreaRating;
    taste?: QuickAreaRating;
    aftertaste?: QuickAreaRating;
    acidity?: QuickAreaRating;
    sweetness?: QuickAreaRating;
    body?: QuickAreaRating;
  };
  flavorsLiked: string[];
  flavorsNotLiked: string[];
  symptom: DialInSymptomId | '';
  padXY?: [number, number];
  cva?: Partial<CvaAffectiveData>;
  cooling?: {
    acidity?: CoolingShift;
    sweetness?: CoolingShift;
    bitterness?: CoolingShift;
  };
  measuredTdsPct?: number;
  measuredEyPct?: number;
  generalNotes: string;
  goToDialInAfter?: boolean;
  /** Sprint 16: When set, updates the existing TastingRecord in-place instead of appending a duplicate cup. */
  readonly editingTastingId?: string;
  /** BT-167: Optional inline brew setup overrides for brews made without the app timer. */
  setupOverride?: {
    brewMethod?: string;
    grindSetting?: string;
    doseG?: number;
    waterG?: number;
    tempF?: number;
    brewTimeS?: number;
  };
}

export interface KettleFillInfo {
  readonly applicable: boolean;
  readonly pourWaterG: number;
  readonly evapLossG: number;
  readonly pourBufferG: number;
  readonly filterRinseG: number;
  readonly recommendedFillG: number;
  readonly withRinseFillG: number;
  readonly summary?: string;
}

export interface CompletedBrewSetupSnapshot {
  readonly coffeeId: string | null;
  readonly methodId: BrewMethodId;
  readonly methodName: string;
  readonly grindSetting: string;
  readonly doseG: number;
  readonly waterG: number;
  readonly tempF: number;
  readonly tempC: number;
  readonly elapsedS: number;
  readonly measuredWeightG: number | null;
  readonly capturedAt: string;
}

export interface UiViewModel {
  route: UiRoute;
  experienceLevel: ExperienceLevel;
  tempUnit: TempUnit;
  soundMode: SoundMode;
  statusMessage?: string;
  toast?: UiToastMessage | null;
  homeGreetingLine?: string;

  coffees: readonly CoffeeBag[];
  tastings: readonly TastingRecord[];
  dialInTrail?: readonly DialInTrailEntry[];
  shopDrinks?: readonly ShopDrinkRecord[];
  shopHomePlace?: ShopHomePlace;
  counts: WorkspaceCounts;
  activeCoffeeId: string | null;
  editingCoffeeId?: string | null;

  brewMethods: readonly BrewMethodSpec[];
  techniques: readonly BrewTechniqueSpec[];
  grinders: readonly GrinderProfile[];
  ownedBrewers?: readonly string[];

  activeMethodId: BrewMethodId;
  activeTechniqueId: BrewTechniqueId;
  activeGrinderId: string;
  activeFilterMedium?: FilterMedium | null;
  omniCalibration?: OmniParticleCalibration | null;
  targetWaterG: number;
  targetDoseG?: number;
  altitudeFt?: number;
  waterProfileKey?: WaterProfileKey;
  manualRatio?: number | null;
  manualDoseG?: number | null;
  ratioLocked?: boolean;
  pulse46: Pulse46Options;
  iceSharePct: number;

  activeRecipe: BrewRecipe | null;
  scene3d: Scene3DState;
  timer: UiTimerState;
  /** BT-176: Optional interactive 3D step motion preview index while timer is idle/paused. */
  previewStepIndex?: number | null;
  /** BT-181: Snapshot of the exact completed brew setup passed from #/brew -> Taste. */
  lastCompletedBrewSetup?: CompletedBrewSetupSnapshot | null;

  aiGeneratedPrompt?: string;
  aiParseResult?: AiCoffeeParseResult | null;

  selectedSymptom: DialInSymptomId | '';
  dialInAdvice: DialInAdvice | null;
  nextRecipePreview?: BrewRecipe | null;
  tasteAnalytics?: WorkspaceTasteAnalytics;
  tasteAnalyticsFilter?: TasteAnalyticsFilter;
  priceBags?: readonly PriceBagRecord[];
  hardware?: UiHardwareSnapshot;
  customPourPulses?: readonly CustomPourPulseInput[] | null;
  learningCards?: readonly CoffeeLearningCard[];
  activeBagPalette?: BagFlavorPalette;
  shelfBags?: readonly ShelfBagCardViewModel[];
  usualCafeOrders?: readonly UsualCafeOrderPreset[];
  stallRescueActive?: boolean;
  stallRescuePlan?: MidBrewStallRescuePlan | null;
  lastBagPhotoScan?: BagPhotoScanResult | null;
  philipsMachine?: Philips5500MachineState;
  kettleHeatingMode?: KettleHeatingMode;
  kalitaVariant?: KalitaVariantId;
  brewerMatchReport?: BeanBrewerMatchReport | null;
  beanRecipeProof?: readonly BeanRecipeProofItem[];
  /** BT-187: Ephemeral Quick 1-Cup (No Bag) brew session state. */
  quickBrew?: QuickBrewViewModel;
  /** BT-187: Unified Beans + Café Coffee Spend & True Cost-Per-Cup ledger. */
  coffeeSpend?: CoffeeSpendViewModel;
  buildId?: string;
  updateStatusText?: string;
  /** Sprint 15: Optional local-hour override (0–23) for Evening Decaf / Time-of-Day QA. */
  localHourOverride?: number | null;
  /** Sprint 15: Optional 1-tap Hot / Warm / Cool post-pour sip notes carried from #/brew -> Taste. */
  postPourSipNotes?: readonly PostPourSipObservation[];
}

export interface UiActions {
  onNavigate(route: UiRoute): void;
  onSetExperienceLevel(level: ExperienceLevel): void;
  onSetTempUnit(unit: TempUnit): void;
  onSetSoundMode(mode: SoundMode): void;

  onImportSaveFile(file: File): void | Promise<void>;
  onExportSaveFile(format: 'v6_json' | 'history_csv'): void;
  onCheckForUpdates?(): void | Promise<unknown>;

  onSelectCoffee(coffeeId: string, nextRoute?: UiRoute): void;
  onStartEditCoffee?(coffeeId: string | null): void;
  onSaveCoffee(bag: CoffeeBag, startBrewAfter?: boolean): void;
  onUpdateCoffee?(bag: CoffeeBag): void;
  onToggleBagFinished?(coffeeId: string): void;
  onDeleteCoffee?(coffeeId: string): void;
  onGenerateAiPrompt(opts: AiPromptOptions): string;
  onParseAiReply(rawText: string): AiCoffeeParseResult;

  onSelectMethod(methodId: BrewMethodId): void;
  onSelectFilterMedium?(filterMedium: FilterMedium | null): void;
  onSelectKalitaVariant?(variantId: KalitaVariantId): void;
  onOptimizeCustomBagForXBloom?(bag: CoffeeBag): void;
  onSelectTechnique(techniqueId: BrewTechniqueId): void;
  onSelectGrinder(grinderId: string): void;
  onSetTargetWater(waterG: number): void;
  onSetAltitudeFt?(altitudeFt: number): void;
  onSetWaterProfile?(profileKey: WaterProfileKey): void;
  onSetRatioOverride?(ratio: number | null): void;
  onSetDoseOverride?(doseG: number | null): void;
  onSetRatioLocked?(locked: boolean): void;
  onSetPulse46(options: Pulse46Options): void;
  onSetIceShare(icePct: number): void;

  onTimerToggle(): void;
  onTimerNextStep(): void;
  onTimerReset(): void;
  onSelectBrewPreviewStep?(stepIndex: number | null): void;
  onFinishBrewToCup(): void;
  onResetCamera?(): void;
  onSetCameraPreset?(preset: CameraPreset): void;
  onBarIntentFocus?(intent: BarIntentFocus): void;
  onToggleExtractionChart?(visible: boolean): void;

  onSaveTasting(submission: UiCuppingSubmission): void;
  onSelectDialInSymptom(symptom: DialInSymptomId): void;
  onApplyDialIn(symptom: DialInSymptomId): void;
  onLockGoldRecipe(): void;

  onSaveShopDrink?(input: ShopDrinkInput): void;
  onUpdateShopDrink?(rowId: string, input: ShopDrinkInput): void;
  onToggleShopFavorite?(rowId: string): void;
  onDeleteShopDrink?(rowId: string): void;

  onSetTasteAnalyticsFilter?(filter: TasteAnalyticsFilter): void;
  onSaveOmniCalibration?(calibration: OmniParticleCalibration | null): void;
  onPlayTapPacerTick?(): void;

  // Sprint 11 (v1.5.0) — Real xBloom NFC / Web Bluetooth GATT, BLE Scale & DiFluid R2 Refractometer
  onScanXBloomNfc?(): Promise<ParsedXBloomImport | null> | void;
  onImportXBloomPayload?(
    rawInput: string,
    switchToXbloom?: boolean,
  ): ParsedXBloomImport | null | Promise<ParsedXBloomImport | null> | void;
  onImportXBloomSharePayload?(
    rawInput: string,
    switchToXbloom?: boolean,
  ): ParsedXBloomImport | null | Promise<ParsedXBloomImport | null> | void;
  onSelectBuiltinXBloomCard?(
    presetId: string,
    switchToXbloom?: boolean,
  ): ParsedXBloomImport | null | void;
  onUpdateActiveXBloomCard?(card: XBloomRecipeCard): void;
  onResetXBloomCardToScienceRecipe?(): void;
  onSetXBloomModel?(model: XBloomModelId): void;
  onBindXBloomCardUid?(uid: string, shareUrl?: string): void;
  onConnectXBloomBle?(): Promise<unknown> | void;
  onDisconnectXBloomBle?(): Promise<unknown> | void;
  onPushRecipeToXBloom?(): Promise<unknown> | void;
  onStartXBloomMachineBrew?(): Promise<unknown> | void;
  onStopXBloomMachineBrew?(): Promise<unknown> | void;
  onToggleXBloomDryRun?(enabled?: boolean): void;
  onConnectBleScale?(): Promise<unknown> | void;
  onToggleScaleDryRun?(enabled?: boolean): void;
  onTareBleScale?(): Promise<unknown> | void;
  onReadBleRefractometer?(dryRun?: boolean): Promise<number | null> | void;

  // Sprint 12 (v1.6.0) — 20-Year Experimenter Custom Per-Pulse Recipe Override
  onSetCustomPourPulses?(pulses: readonly CustomPourPulseInput[] | null): void;

  // Sprint 13 (v2.0.0) — Horribly Lazy Human Fast-Lanes, Visual Shelf, Photo Scan, 1-Card Taste+Fix & Stall Rescue
  onQuickRepeatBrewFromHome?(coffeeId?: string): void;
  onSetBagStorageStatus?(coffeeId: string, status: ShelfStorageStatus): void;
  onSetBagRemainingGrams?(coffeeId: string, remainingG: number | null): void;
  onQuickAddCoffee?(rawLine: string, brewImmediately: boolean): CoffeeBag | null;
  onScanBagPhoto?(file: File): Promise<BagPhotoScanResult>;
  onToggleMidBrewStallRescue?(active?: boolean): void;
  onSaveTastingAndApplyDialIn?(
    submission: UiCuppingSubmission,
    mode: SaveTastingApplyMode,
  ): void;
  onLogUsualCafeOrder?(presetId: string): void;

  // Sprint 14 (v2.1.0) — Philips 5500 LatteGo Cockpit, Historical Try Loader, Kettle Heating & BT-187/188 Quick Brew / Start Flow
  onUpdatePhilipsMachine?(patch: Partial<Philips5500MachineState>): void;
  onMatchPhilipsMachineToActiveBean?(): void;
  onLoadHistoricalTryToBrew?(tastingId: string): void;
  onSetKettleHeatingMode?(mode: KettleHeatingMode): void;
  onToggleQuickBrewMode?(active: boolean): void;
  onUpdateQuickBrew?(patch: Partial<Omit<QuickBrewViewModel, 'active'>>): void;
  onStartNewCoffeeFlow?(): void;
  onClearEntryDraft?(): void;

  // Sprint 15 (v2.2.0) — Tactile Foley Audio/Haptics, TRPM5 Cooling, Gold Recipe Share & Concierge
  onPlayDialDetentTick?(): void;
  onPlayCardstockFlipRustle?(): void;
  onPlayPassportStampThud?(): void;
  onCoolingSweetSpotChime?(): void;
  onRecordPostPourSip?(obs: PostPourSipObservation, tempF: number): void;
  onImportGoldRecipeCode?(
    code: string,
  ): { ok: boolean; message: string; grindLabel?: string } | void;

  // Sprint 16 (v2.3.0) — In-Place Tasting Edit, Direct TDS Quick-Save & Tasting Delete
  onUpdateTasting?(
    tastingId: string,
    submission: UiCuppingSubmission,
    applyMode?: SaveTastingApplyMode,
  ): void;
  onQuickSaveTastingTds?(tastingId: string, tdsPct: number, eyPct?: number): void;
  onDeleteTasting?(tastingId: string): void;
}

export interface UiShellController {
  update(vm: UiViewModel): void;
  getHomeStageMount(): HTMLElement | null;
  getBrewStageMount(): HTMLElement | null;
  getExtractionChartMount?(): HTMLElement | null;
  dispose(): void;
}

export interface ScreenController {
  readonly element: HTMLElement;
  update(vm: UiViewModel): void;
  dispose(): void;
}
