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
  Pulse46Options,
  QuickAreaRating,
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
}

export type UiRoute = 'home' | 'entry' | 'gear' | 'brew' | 'cupping' | 'dial-in' | 'shop' | 'lab';
export type CameraPreset = 'bar' | 'pour' | 'scale' | 'beanjamin';
export type BarIntentFocus = 'neutral' | 'make' | 'shop';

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
  buildId?: string;
  updateStatusText?: string;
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
