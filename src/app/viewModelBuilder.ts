import {
  applyRecipeDialInDeltas,
  BREW_METHOD_LIST,
  BREW_METHODS,
  BREW_TECHNIQUE_LIST,
  buildDialInTrail,
  computeCvaTotal,
  diagnoseBrew,
  findGrinderByNameOrId,
  getMethodWaterBounds,
  getWaterProfile,
  GRINDER_PROFILES,
  synthesizeBrewRecipe,
  validateCoffeeBag,
} from "../core/index.ts";
import type {
  AiPromptOptions,
  BrewMethodId,
  BrewRecipe,
  BrewRecipeRequest,
  BrewTechniqueId,
  CoffeeBag,
  DialInAdvice,
  DialInSymptomId,
  DialInTrailEntry,
  ExperienceLevel,
  OmniParticleCalibration,
  PriceBagRecord,
  Pulse46Options,
  ShopDrinkRecord,
  SoundMode,
  TasteAnalyticsFilter,
  TastingRecord,
  TempUnit,
  WaterProfileKey,
  WorkspaceTasteAnalytics,
} from "../core/index.ts";
import type {
  BarIntentFocus,
  CameraPreset,
  ShopHomePlace,
  UiActions,
  UiCuppingSubmission,
  UiToastMessage,
  UiViewModel,
} from "../ui/types.ts";
import type { AudioCueController } from "./audio.ts";
import { createPlanFromRecipe } from "./brewTimer.ts";
import type { BrewTimerController } from "./brewTimer.ts";
import { buildHomeGreetingLine } from "./greetings.ts";
import type { PersistenceAdapter } from "./persistence.ts";
import type { AppRoute, AppRouter } from "./router.ts";
import type { Stage3DBridge } from "./stageBridge.ts";
import { clampMethodWaterG, setTasteAnalyticsFilter } from "./store.ts";
import type { AppState, AppStore } from "./store.ts";
import { checkForAppUpdate, getCurrentBuildId } from "./updateCheck.ts";
import type { UpdateCheckResult } from "./updateCheck.ts";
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
  readonly activeFilterMedium: ActiveFilterMedium | null;
  readonly altitudeFt: number;
  readonly waterProfileKey: WaterProfileKey;
  readonly manualRatio: number | null;
  readonly manualDoseG: number | null;
  readonly ratioLocked: boolean;
  readonly omniCalibration: OmniParticleCalibration | null;
  readonly buildId: string;
}

export interface ExtendedUiActions extends UiActions {
  onNavigate(route: AppRoute): void;
  onSelectCoffee(coffeeId: string, nextRoute?: AppRoute): void;
  onUpdateCoffee(bag: CoffeeBag): void;
  onToggleBagFinished(coffeeId: string): void;
  onSelectFilterMedium(filterMedium: ActiveFilterMedium | null): void;
  onSetAltitudeFt(altitudeFt: number): void;
  onSetWaterProfile(profileKey: WaterProfileKey): void;
  onSetRatioOverride(ratio: number | null): void;
  onSetDoseOverride(doseG: number | null): void;
  onSetRatioLocked(locked: boolean): void;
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
  const techniqueId = overrides?.techniqueId ?? state.activeTechniqueId;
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
    omniCalibration: state.workspace.prefs.gear.omniCalibration,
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

    coffees: state.workspace.coffees,
    tastings: state.workspace.tastings,
    counts: state.workspace.counts,
    activeCoffeeId: state.activeCoffeeId,

    brewMethods: BREW_METHOD_LIST,
    techniques: BREW_TECHNIQUE_LIST,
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
    omniCalibration: state.workspace.prefs.gear.omniCalibration ?? null,
    buildId: getCurrentBuildId(),
    pulse46: state.pulse46,
    iceSharePct: state.iceSharePct,

    activeRecipe: state.activeRecipe,
    scene3d: state.scene3d,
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
}): UiActionsBundle {
  const { store, router, persistence, workspace, timer, stage3d, audio } = params;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;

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
    const persistedDialOverride = workspace.getDialInOverride(resolvedCoffeeId);
    const { coffee, recipe } = computeRecipeForState(prev, {
      ...overrides,
      coffeeId: resolvedCoffeeId,
      dialInOverride: persistedDialOverride,
    });
    timer.setPlan(createPlanFromRecipe(recipe, coffee.roastLevel), prev.scene3d.reducedMotion);
    const latestTimer = timer.getSnapshot();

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
      selectedSymptom: persistedDialOverride ? restoredSymptom : prev.selectedSymptom,
      dialInAdvice: persistedDialOverride ? restoredAdvice : prev.dialInAdvice,
      activeRecipe: recipe,
      timer: latestTimer,
      scene3d: latestTimer.scene3d,
      ...(overrides?.statusMessage !== undefined ? { statusMessage: overrides.statusMessage } : {}),
    });
    stage3d.updateState(latestTimer.scene3d);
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
      router.navigate(route);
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
        workspace.updateSessionMeta({
          activeCoffeeId: importedFirstCoffeeId,
          activeGrinderId: importedGrinderId,
        });

        store.setState({
          workspace: nextSnapshot,
          activeCoffeeId: importedFirstCoffeeId,
          activeGrinderId: importedGrinderId,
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
      store.setState({
        workspace: nextWorkspace,
        statusMessage: `Updated "${bag.name}".`,
        toast: pushToast("matcha", `Updated ${bag.name}`),
      });
      if (store.getState().activeCoffeeId === bag.id || store.getState().activeCoffeeId === bag.coffeeId) {
        recomputeActiveRecipe({ coffeeId: bag.id });
      }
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
    onDeleteCoffee(coffeeId: string): void {
      const nextWorkspace = workspace.deleteCoffeeBag(coffeeId);
      const nextActive =
        store.getState().activeCoffeeId === coffeeId
          ? nextWorkspace.coffees[0]?.id ?? null
          : store.getState().activeCoffeeId;
      workspace.updateSessionMeta({ activeCoffeeId: nextActive });
      store.setState({
        workspace: nextWorkspace,
        activeCoffeeId: nextActive,
        toast: pushToast("yuzu", "Removed coffee from saved list."),
      });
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
      const spec = BREW_METHODS[methodId];
      const bounds = getMethodWaterBounds(methodId);
      const currentTech = store.getState().activeTechniqueId;
      const validTech = spec.supportsTechniques.includes(currentTech) ? currentTech : "standard";
      workspace.updateSessionMeta({
        activeMethodId: methodId,
        activeTechniqueId: validTech,
        activeFilterMedium: null,
        targetWaterG: bounds.defaultG,
        manualRatio: null,
        manualDoseG: null,
        ratioLocked: true,
      });
      store.setState({ ratioLocked: true });
      recomputeActiveRecipe({
        methodId,
        techniqueId: validTech,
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
      const spec = BREW_METHODS[store.getState().activeMethodId];
      const safeTech: BrewTechniqueId = spec.supportsTechniques.includes(techniqueId)
        ? techniqueId
        : "standard";
      workspace.updateSessionMeta({ activeTechniqueId: safeTech });
      recomputeActiveRecipe({ techniqueId: safeTech });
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
      workspace.updateSessionMeta({ activeGrinderId: resolved });
      recomputeActiveRecipe({ grinderId: resolved });
    },
    onSetTargetWater(waterG: number): void {
      if (!Number.isFinite(waterG)) return;
      // BT-047 & BT-096: Clamp against active method bounds (`1g` precision) and respect `ratioLocked`.
      const state = store.getState();
      const methodId = state.activeMethodId;
      const clamped = clampMethodWaterG(methodId, waterG);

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
      if (clamped === store.getState().altitudeFt) return;
      workspace.updatePreferences({
        gear: {
          ...workspace.getWorkspace().prefs.gear,
          altitudeFt: clamped,
        },
      });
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
    onSaveOmniCalibration(calibration: OmniParticleCalibration | null): void {
      const nextWorkspace = workspace.setOmniCalibration(calibration);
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
    },
    onFinishBrewToCup(): void {
      timer.pause();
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
    route === "entry" ||
    route === "gear" ||
    route === "brew" ||
    route === "cupping" ||
    route === "dial-in" ||
    route === "shop" ||
    route === "lab"
  );
}
