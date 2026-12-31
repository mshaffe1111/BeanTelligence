// @vitest-environment happy-dom
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BEANJAMIN_VOICE_CLIPS, createAudioCueController } from "../../src/app/audio.ts";
import { bootstrapApp } from "../../src/app/bootstrap.ts";
import {
  createBrewTimer,
  createDefaultBrewPlan,
  createPlanFromRecipe,
} from "../../src/app/brewTimer.ts";
import { buildHomeGreetingLine } from "../../src/app/greetings.ts";
import { createBleHardwareSeam } from "../../src/app/hardware/bleAdapter.ts";
import { createLocalPersistence, isQaSandboxSearch } from "../../src/app/persistence.ts";
import {
  APP_ROUTES,
  createAppRouter,
  formatEntryHash,
  parseHashRoute,
  runGracefulViewTransition,
} from "../../src/app/router.ts";
import { createStage3DBridge } from "../../src/app/stageBridge.ts";
import type { BrewStage3D } from "../../src/scene3d/index.ts";
import { createAppStore, createInitialAppState } from "../../src/app/store.ts";
import { createWorkspaceController } from "../../src/app/workspaceController.ts";
import { checkForAppUpdate, getCurrentBuildId } from "../../src/app/updateCheck.ts";
import {
  ALL_BREW_METHOD_IDS,
  ALL_BREW_TECHNIQUE_IDS,
  BREW_METHODS,
  BREW_TECHNIQUES,
  exportHistoryCsv,
  exportMultiPartBackup,
  exportSaveV6Json,
  getShopDrinkId,
  importSaveData,
  isShopDrinkFavorite,
  parseGrinderSettingLabel,
  predictOmniOpticalD50Um,
  synthesizeBrewRecipe,
  XBLOOM_CARD_VAULT_STORAGE_KEY,
} from "../../src/core/index.ts";
import type { CoffeeBag, XBloomRecipeCard } from "../../src/core/index.ts";

function hasLocalFixture(fixturePath: string): boolean {
  return process.env.CI_SKIP_LOCAL_FIXTURES !== "1" && existsSync(fixturePath);
}

describe("App Platform & Sprint 3 Integration", () => {
  afterEach(() => {
    window.location.hash = "";
    localStorage.clear();
    sessionStorage.clear();
    document.body.innerHTML = "";
  });

  it("routes across all 9 canonical BeanTelligence routes (including #/shelf, #/shop & #/lab) and falls back cleanly", () => {
    const router = createAppRouter(window);
    expect(APP_ROUTES.length).toBe(9);
    expect(router.current()).toBe("home");
    expect(router.parseHash("#/shelf")).toBe("shelf");
    expect(router.parseHash("#/brew")).toBe("brew");
    expect(router.parseHash("#/shop")).toBe("shop");
    expect(router.parseHash("#/lab")).toBe("lab");
    expect(router.parseHash("#/unknown-route")).toBe("home");

    const visited: string[] = [];
    const unsub = router.subscribe((next) => visited.push(next));

    for (const meta of APP_ROUTES) {
      router.navigate(meta.id);
      expect(router.current()).toBe(meta.id);
    }

    expect(visited).toEqual(["shelf", "gear", "shop", "entry", "brew", "cupping", "dial-in", "lab"]);
    unsub();
    router.dispose();
  });

  it("enforces zero-pollution ?qa=1 / ?sandbox=1 in-memory persistence isolation", async () => {
    expect(isQaSandboxSearch("?qa=1")).toBe(true);
    expect(isQaSandboxSearch("?foo=bar&sandbox=1")).toBe(true);
    expect(isQaSandboxSearch("?qa=0")).toBe(false);
    expect(isQaSandboxSearch("")).toBe(false);

    localStorage.clear();
    const qaPersistence = createLocalPersistence({ sandbox: true });
    expect(qaPersistence.isSandboxed()).toBe(true);

    const qaWorkspace = createWorkspaceController(qaPersistence);
    qaWorkspace.addCoffeeBag({
      roaster: "Hostile QA Test Roaster",
      name: "Hostile Physics Test Bean",
      origin: "Mars",
      species: "arabica",
      blend: false,
      roastLevel: "light",
      process: "washed",
      decaf: false,
      elevationClass: "very_high",
      elevationM: 2100,
      bagNotes: ["Dust"],
    });
    qaWorkspace.addShopDrink({
      shop: "QA Phantom Café",
      drink: "Cortado",
      overall: "good",
      favorite: true,
    });

    expect(qaWorkspace.getWorkspace().counts.coffeeCount).toBe(1);
    expect(qaWorkspace.getWorkspace().counts.cafeCount).toBe(1);
    // CRITICAL INVARIANT: Real window.localStorage MUST remain 100% untouched!
    expect(localStorage.length).toBe(0);
    // Reload inside same QA tab via isolated sessionStorage key MUST persist cleanly!
    expect(sessionStorage.getItem("beantelligence:qa-sandbox:v6")).not.toBeNull();
    const qaPersistenceReloaded = createLocalPersistence({ sandbox: true });
    const qaWorkspaceReloaded = createWorkspaceController(qaPersistenceReloaded);
    const hydratedQa = qaWorkspaceReloaded.hydrateFromLocalStorage();
    expect(hydratedQa?.counts.coffeeCount).toBe(1);
    expect(hydratedQa?.counts.cafeCount).toBe(1);
    expect(localStorage.length).toBe(0);

    const health = await qaPersistence.probeHealth();
    expect(health.sandboxed).toBe(true);
    qaWorkspaceReloaded.dispose();
    qaWorkspace.dispose();
  });

  it("wires Coffee Shop Ledger (#/shop) losslessly into brew-and-cup-shops-v1 preserving home row and all 26 columns", async () => {
    const persistence = createLocalPersistence({ storageKey: "bt:test:shops" });
    const controller = createWorkspaceController(persistence);

    const fixturePath = resolve(process.cwd(), ".local-fixtures/user-save-v6.json");
    let initialCafeCount = 0;
    let expectedCity = "";

    if (hasLocalFixture(fixturePath)) {
      const rawFixture = readFileSync(fixturePath, "utf8");
      const imported = await controller.importRawSaveText(rawFixture, "shop-fixture");
      initialCafeCount = imported.counts.cafeCount;
      expectedCity = controller.getShopHomePlace().city;
      expect(imported.counts.shopsColumnCount).toBeGreaterThanOrEqual(26);
    }

    // Add a new coffee shop drink — should auto-prefill home city/region/country when omitted
    const afterAdd = controller.addShopDrink({
      shop: "Dayglow Coffee",
      drink: "Cortado",
      menuName: "Seasonal Cortado",
      hotOrIced: "hot",
      size: "4.5 oz",
      price: 5.5,
      overall: "good",
      orderAgain: "yes",
      worthThePrice: "yes",
      favorite: false,
      notes: "Velvety microfoam, sweet dark berry finish.",
    });

    expect(afterAdd.counts.cafeCount).toBe(initialCafeCount + 1);
    const addedDrink = afterAdd.shopDrinks.find((d) => d.shop === "Dayglow Coffee");
    expect(addedDrink).toBeDefined();
    if (expectedCity) {
      expect(addedDrink?.city).toBe(expectedCity);
    }

    // Toggle favorite on -> true (matches both drinkKey and row ID)
    const drinkKey = getShopDrinkId(addedDrink!);
    const afterFav = controller.toggleShopDrinkFavorite(drinkKey);
    const favRow = afterFav.shopDrinks.find((d) => d.row === addedDrink!.row);
    expect(favRow && isShopDrinkFavorite(favRow)).toBe(true);

    // Lossless export & re-import round-trip must preserve home row, updated favorite, and all 26 columns
    const exportedJson = exportSaveV6Json(afterFav, { pretty: false });
    const reimported = importSaveData(exportedJson);
    expect(reimported.counts.cafeCount).toBe(initialCafeCount + 1);
    expect(reimported.counts.shopsColumnCount).toBeGreaterThanOrEqual(26);
    const reimportedDrink = reimported.shopDrinks.find((d) => d.shop === "Dayglow Coffee");
    expect(reimportedDrink && isShopDrinkFavorite(reimportedDrink)).toBe(true);
    expect(reimportedDrink?.price).toBe(5.5);

    // Delete drink row -> removes drink but NEVER deletes the 'home' metadata row
    const afterDelete = controller.deleteShopDrink(drinkKey);
    expect(afterDelete.counts.cafeCount).toBe(initialCafeCount);
    if (expectedCity) {
      expect(controller.getShopHomePlace().city).toBe(expectedCity);
    }

    controller.dispose();
  });

  it("drives deterministic wall-clock brew timer transitions, water interpolation, Scene3DState & audio cues", () => {
    let clockMs = 1000;
    const audio = createAudioCueController("chime");
    const cueSpy = vi.spyOn(audio, "playCue");

    const v60Plan = createDefaultBrewPlan("v60", "standard", "light");
    const timer = createBrewTimer({
      initialPlan: v60Plan,
      audio,
      now: () => clockMs,
      tickIntervalMs: 10_000,
    });

    expect(timer.getSnapshot().status).toBe("idle");
    timer.start();
    expect(timer.getSnapshot().status).toBe("running");
    expect(timer.getSnapshot().scene3d.phase).toBe("bloom");
    expect(cueSpy).toHaveBeenCalledTimes(2);
    expect(cueSpy).toHaveBeenNthCalledWith(1, "click");
    expect(cueSpy).toHaveBeenLastCalledWith("bloom");

    clockMs += 22_500;
    const midBloom = timer.tick(clockMs);
    expect(midBloom.activeStepIndex).toBe(0);
    expect(midBloom.scene3d.slurryBloom01).toBeGreaterThan(0.8);
    expect(midBloom.liveTargetWaterG).toBe(v60Plan.steps[0]!.cumulativeWaterG);
    expect(cueSpy).toHaveBeenCalledTimes(2);

    clockMs = 1000 + 67_500;
    const midPour = timer.tick(clockMs);
    expect(midPour.activeStepIndex).toBe(1);
    expect(midPour.scene3d.phase).toBe("pour");
    expect(midPour.scene3d.pourFlowRate01).toBeGreaterThan(0.4);
    expect(cueSpy).toHaveBeenCalledTimes(3);
    expect(cueSpy).toHaveBeenLastCalledWith("step");

    timer.pause();
    const pausedElapsed = timer.getSnapshot().elapsedS;
    clockMs += 30_000;
    expect(timer.tick(clockMs).elapsedS).toBe(pausedElapsed);

    timer.resume();
    clockMs += 200_000;
    const done = timer.tick(clockMs);
    expect(done.status).toBe("complete");
    expect(done.scene3d.phase).toBe("complete");
    expect(cueSpy).toHaveBeenLastCalledWith("finish");

    timer.dispose();
    audio.dispose();
  });

  it("persists newly added unbrewed coffees across F5 page reloads and round-trips NB1/v6 cleanly", async () => {
    const persistence = createLocalPersistence({ storageKey: "bt:test:ws" });
    const controller = createWorkspaceController(persistence);

    const prompt = controller.buildAiPrompt({ roaster: "SEY", coffeeName: "Bensa Segera" });
    expect(prompt).toContain("SEY");
    expect(prompt).toContain("Bensa Segera");

    const parsed = controller.parseAiCoffeePaste(
      [
        "Roaster: SEY Coffee",
        "Coffee Name: Bensa Segera",
        "Origin Country: Ethiopia",
        "Process: Washed",
        "Roast Level: Light",
        "Elevation: 2150m",
        "Tasting Notes: jasmine, white peach, bergamot",
      ].join("\n"),
    );
    expect(parsed.confidence).toBe("high");
    expect(parsed.bag.origin).toBe("Ethiopia");

    controller.addCoffeeBag({
      roaster: parsed.bag.roaster ?? "SEY Coffee",
      name: parsed.bag.name ?? "Bensa Segera",
      origin: parsed.bag.origin ?? "Ethiopia",
      species: "arabica",
      blend: false,
      roastLevel: parsed.bag.roastLevel ?? "light",
      process: parsed.bag.process ?? "washed",
      decaf: false,
      elevationClass: parsed.bag.elevationClass ?? "very_high",
      elevationM: parsed.bag.elevationM,
      bagNotes: parsed.bag.bagNotes ?? [],
    });

    expect(controller.getWorkspace().counts.coffeeCount).toBe(1);
    expect(controller.getNb1BackupCode().startsWith("NB1:")).toBe(true);

    const reloaded = createWorkspaceController(persistence);
    const hydrated = reloaded.hydrateFromLocalStorage();
    expect(hydrated).not.toBeNull();
    expect(hydrated?.counts.coffeeCount).toBe(1);
    expect(hydrated?.coffees[0]?.name).toBe("Bensa Segera");

    reloaded.dispose();
    controller.dispose();
  });

  it("executes full end-to-end cycle: Import -> Select -> Methods/Techniques -> BrewTimer -> Quick & SCA CVA Cupping -> Dial-In -> Shop -> Gold Lock -> Lossless Export", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);

    const runtime = bootstrapApp(root);
    expect(window.__BEANTELLIGENCE_READY__?.voiceClips).toBe(10);
    expect(BEANJAMIN_VOICE_CLIPS.length).toBe(10);

    const fixturePath = resolve(process.cwd(), ".local-fixtures/user-save-v6.json");
    let baselineCoffeeCount = 0;
    let baselineBrewCount = 0;
    let baselineHistoryCols = 0;
    let baselineGoldCount = 0;

    if (hasLocalFixture(fixturePath)) {
      const rawFixture = readFileSync(fixturePath, "utf8");
      const imported = await runtime.workspace.importRawSaveText(rawFixture, "e2e-v6");
      baselineCoffeeCount = imported.counts.coffeeCount;
      baselineBrewCount = imported.counts.brewCount;
      baselineHistoryCols = imported.counts.historyColumnCount;
      baselineGoldCount = imported.counts.goldCount;
      expect(baselineCoffeeCount).toBeGreaterThanOrEqual(25);
      expect(baselineBrewCount).toBeGreaterThanOrEqual(32);
    } else {
      runtime.uiActions.onSaveCoffee({
        id: "e2e-coffee-1",
        coffeeId: "e2e-coffee-1",
        roaster: "Onyx Coffee Lab",
        name: "Geometry",
        origin: "Ethiopia, Colombia",
        species: "arabica",
        blend: true,
        roastLevel: "light",
        process: "washed",
        decaf: false,
        elevationClass: "high",
        elevationM: 1900,
        bagNotes: ["Bergamot", "Honey", "Berries"],
      });
      baselineCoffeeCount = 1;
      baselineHistoryCols = runtime.getUiViewModel().counts.historyColumnCount;
    }

    // Verify Bar Intent Focus + calm non-Beanjamin Home greeting
    runtime.uiActions.onBarIntentFocus("make");
    runtime.uiActions.onBarIntentFocus("shop");
    runtime.uiActions.onBarIntentFocus("neutral");
    expect(buildHomeGreetingLine([], null, 9)).not.toMatch(/Beanjamin/i);

    const firstCoffee = runtime.getUiViewModel().coffees[0]!;
    runtime.uiActions.onSelectCoffee(firstCoffee.id, "brew");
    expect(runtime.router.current()).toBe("brew");

    runtime.uiActions.onSelectMethod("v60");
    runtime.uiActions.onSelectTechnique("pulse");
    runtime.uiActions.onSetPulse46({ balance: "sweet", strength: "strong" });
    expect(runtime.getUiViewModel().activeRecipe!.techniqueId).toBe("pulse");

    runtime.uiActions.onSelectMethod("aeropress");
    runtime.uiActions.onSelectGrinder("fellow-ode-gen2");
    runtime.uiActions.onSetTargetWater(220);
    const aeroVm = runtime.getUiViewModel();
    expect(Math.abs((aeroVm.activeRecipe?.waterG ?? 0) - 220)).toBeLessThanOrEqual(1);

    const scrollSpy = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    runtime.uiActions.onTimerToggle();
    expect(runtime.timer.getSnapshot().status).toBe("running");
    runtime.uiActions.onTimerNextStep();
    runtime.uiActions.onSetCameraPreset("pour");
    runtime.stage3d.setScaleReadout(150.2, 75);

    const activeVmDuringPour = runtime.getUiViewModel();
    expect(activeVmDuringPour.homeGreetingLine).not.toMatch(/\bPour\s+\d/i);

    runtime.uiActions.onFinishBrewToCup();
    expect(runtime.router.current()).toBe("cupping");
    expect(scrollSpy).toHaveBeenCalled();
    scrollSpy.mockRestore();

    runtime.uiActions.onSaveTasting({
      scoreKind: "quick",
      coffeeId: firstCoffee.id,
      ratingStars: 3.5,
      makeAgain: "yes",
      quickAreas: { smell: "good", taste: "okay", acidity: "notgood", sweetness: "okay" },
      flavorsLiked: ["Peach", "Jasmine"],
      flavorsNotLiked: [],
      symptom: "sour",
      generalNotes: "Bright citrus finish, slightly under-extracted.",
      goToDialInAfter: true,
    });

    expect(runtime.router.current()).toBe("dial-in");
    expect(runtime.getUiViewModel().counts.brewCount).toBe(baselineBrewCount + 1);
    const sourPreview = runtime.getUiViewModel().nextRecipePreview!;
    expect(sourPreview.grindUm).toBeLessThan(aeroVm.activeRecipe!.grindUm);
    expect(sourPreview.grinderSettingLabel).not.toBe(aeroVm.activeRecipe!.grinderSettingLabel);

    runtime.uiActions.onApplyDialIn("sour");
    expect(runtime.router.current()).toBe("brew");

    runtime.uiActions.onSaveTasting({
      scoreKind: "cva_affective",
      coffeeId: firstCoffee.id,
      ratingStars: 5,
      makeAgain: "yes",
      quickAreas: { smell: "good", taste: "good", aftertaste: "good", acidity: "good", sweetness: "good", body: "good" },
      flavorsLiked: ["Jasmine", "White Peach", "Honey"],
      flavorsNotLiked: [],
      symptom: "great",
      cva: {
        fragrance: 8,
        aroma: 8,
        flavor: 8.5,
        aftertaste: 8,
        acidity: 8.5,
        sweetness: 8.5,
        body: 8,
        overall: 8.5,
      },
      measuredTdsPct: 1.41,
      measuredEyPct: 20.6,
      generalNotes: "Dialed-in sweet spot!",
      goToDialInAfter: false,
    });

    expect(runtime.getUiViewModel().counts.brewCount).toBe(baselineBrewCount + 2);
    const latestCva = runtime.getUiViewModel().tastings[0]!;
    expect(latestCva.cva.totalScore).toBeGreaterThan(80);

    runtime.uiActions.onLockGoldRecipe();
    expect(runtime.getUiViewModel().counts.goldCount).toBeGreaterThanOrEqual(baselineGoldCount + 1);

    // Log a coffee shop drink via UiActions & verify lossless export
    runtime.uiActions.onSaveShopDrink({
      shop: "Metric Coffee",
      drink: "Pour-Over",
      hotOrIced: "hot",
      price: 6.0,
      overall: "good",
      favorite: true,
    });

    const currentSnapshot = runtime.workspace.getWorkspace();
    const exportedJson = exportSaveV6Json(currentSnapshot, { pretty: false });
    const exportedCsv = exportHistoryCsv(currentSnapshot);
    const exportedMultiPart = exportMultiPartBackup(currentSnapshot);

    expect(exportedCsv.length).toBeGreaterThan(100);
    expect(exportedMultiPart).toContain("#PART history");

    const reimported = importSaveData(exportedJson);
    expect(reimported.counts.coffeeCount).toBeGreaterThanOrEqual(baselineCoffeeCount);
    expect(reimported.counts.brewCount).toBe(baselineBrewCount + 2);
    expect(reimported.counts.historyColumnCount).toBe(baselineHistoryCols);
    expect(reimported.counts.goldCount).toBeGreaterThanOrEqual(baselineGoldCount + 1);
    expect(reimported.shopDrinks.some((d) => d.shop === "Metric Coffee")).toBe(true);

    const hardware = createBleHardwareSeam();
    expect(await hardware.scan("scale")).toEqual([]);
    hardware.dispose();

    const store = createAppStore(
      createInitialAppState({
        route: "home",
        persistence: {
          localStorageAvailable: true,
          indexedDbAvailable: false,
          fileSystemAccessAvailable: false,
          lastSavedAt: null,
          snapshotCount: 0,
        },
        bleSupported: false,
        hardwareState: "disconnected",
        connectedDevices: [],
        workspace: currentSnapshot,
        timer: runtime.timer.getSnapshot(),
      }),
    );
    const bridge = createStage3DBridge();
    const homeMount = document.createElement("div");
    const brewMount = document.createElement("div");
    expect((await bridge.attach(homeMount, store.getState().scene3d, "bar-welcome")).ok).toBe(true);
    bridge.setBarIntentFocus("make");
    expect((await bridge.attach(brewMount, store.getState().scene3d, "brew")).ok).toBe(true);
    bridge.resizeToHost();
    bridge.dispose();
    store.dispose();

    runtime.dispose();
  });

  it("BT-014: synchronously downloads v6 JSON & CSV via Blob anchor, defers URL revocation 1000ms, and fires confirmation toast", () => {
    vi.useFakeTimers();
    try {
      const root = document.createElement("div");
      document.body.appendChild(root);
      const runtime = bootstrapApp(root);

      const createUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:bt-export-test");
      const revokeUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

      runtime.uiActions.onExportSaveFile("v6_json");
      expect(createUrlSpy).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      const jsonAnchor = document.body.querySelector<HTMLAnchorElement>('a[download^="BeanTelligence_Save_"]');
      expect(jsonAnchor).not.toBeNull();
      expect(jsonAnchor?.download.endsWith(".json")).toBe(true);
      // MUST NOT revoke synchronously at t=0ms before Chromium initiates download
      expect(revokeUrlSpy).not.toHaveBeenCalled();
      expect(runtime.getUiViewModel().toast?.text).toMatch(/^Downloaded BeanTelligence_Save_.*\.json$/);

      vi.advanceTimersByTime(1000);
      expect(revokeUrlSpy).toHaveBeenCalledTimes(1);
      expect(document.body.querySelector('a[download^="BeanTelligence_Save_"]')).toBeNull();

      runtime.uiActions.onExportSaveFile("history_csv");
      expect(clickSpy).toHaveBeenCalledTimes(2);
      const csvAnchor = document.body.querySelector<HTMLAnchorElement>('a[download^="BeanTelligence_History_"]');
      expect(csvAnchor).not.toBeNull();
      expect(csvAnchor?.download.endsWith(".csv")).toBe(true);
      expect(runtime.getUiViewModel().toast?.text).toMatch(/^Downloaded BeanTelligence_History_.*\.csv$/);

      vi.advanceTimersByTime(1000);
      expect(revokeUrlSpy).toHaveBeenCalledTimes(2);

      clickSpy.mockRestore();
      revokeUrlSpy.mockRestore();
      createUrlSpy.mockRestore();
      runtime.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("BT-016 & BT-035: AI-saved coffee via Save to Shelf survives full bootstrapApp reload and Save & Pick Brewer routes to gear", () => {
    const root1 = document.createElement("div");
    document.body.appendChild(root1);
    const runtime1 = bootstrapApp(root1);

    const parsed = runtime1.uiActions.onParseAiReply(
      [
        "Roaster: La Cabra",
        "Coffee Name: Kenya Murang'a AA",
        "Origin Country: Kenya",
        "Process: Washed",
        "Roast Level: Light",
        "Elevation: 1850m",
        "Tasting Notes: blackcurrant, hibiscus, cane sugar",
      ].join("\n"),
    );

    // Save to Shelf (startBrewAfter = false) -> must flush synchronously & survive reload
    runtime1.uiActions.onSaveCoffee(
      {
        id: "bt-ai-shelf-1",
        coffeeId: "bt-ai-shelf-1",
        roaster: parsed.bag.roaster ?? "La Cabra",
        name: parsed.bag.name ?? "Kenya Murang'a AA",
        origin: parsed.bag.origin ?? "Kenya",
        species: "arabica",
        blend: false,
        roastLevel: parsed.bag.roastLevel ?? "light",
        process: parsed.bag.process ?? "washed",
        decaf: false,
        elevationClass: parsed.bag.elevationClass ?? "high",
        elevationM: parsed.bag.elevationM,
        bagNotes: parsed.bag.bagNotes ?? ["Blackcurrant"],
      },
      false,
    );
    expect(runtime1.router.current()).toBe("home");
    expect(runtime1.getUiViewModel().toast?.text).toContain("Kenya Murang'a AA");

    // Save & Pick Brewer (startBrewAfter = true) -> MUST route to 'gear' (NOT 'brew')!
    runtime1.uiActions.onSaveCoffee(
      {
        id: "bt-ai-gear-2",
        coffeeId: "bt-ai-gear-2",
        roaster: "Tim Wendelboe",
        name: "Finca Tamana",
        origin: "Colombia",
        species: "arabica",
        blend: false,
        roastLevel: "light",
        process: "washed",
        decaf: false,
        elevationClass: "high",
        elevationM: 1750,
        bagNotes: ["Red Currant", "Caramel"],
      },
      true,
    );
    expect(runtime1.router.current()).toBe("gear");
    runtime1.dispose();

    // Full page reload via a fresh bootstrapApp()
    const root2 = document.createElement("div");
    document.body.appendChild(root2);
    const runtime2 = bootstrapApp(root2);
    const reloadedCoffees = runtime2.getUiViewModel().coffees;
    expect(reloadedCoffees.some((c) => c.id === "bt-ai-shelf-1" && c.name === "Kenya Murang'a AA")).toBe(true);
    expect(reloadedCoffees.some((c) => c.id === "bt-ai-gear-2" && c.name === "Finca Tamana")).toBe(true);
    expect(runtime2.getUiViewModel().activeCoffeeId).toBe("bt-ai-gear-2");
    runtime2.dispose();
  });

  it("BT-022 & BT-023: persists activeCoffeeId, applied dial-in adjustments, bag edits, finished flag & deletes across reload", () => {
    const root1 = document.createElement("div");
    document.body.appendChild(root1);
    const runtime1 = bootstrapApp(root1);

    const bagA = {
      id: "bt-bag-a",
      coffeeId: "bt-bag-a",
      roaster: "Roaster A",
      name: "Alpha Colombia",
      origin: "Colombia",
      species: "arabica" as const,
      blend: false,
      roastLevel: "medium" as const,
      process: "washed" as const,
      decaf: false,
      elevationClass: "high" as const,
      bagNotes: ["Cocoa"],
    };
    const bagB = {
      id: "bt-bag-b",
      coffeeId: "bt-bag-b",
      roaster: "Roaster B",
      name: "Beta Ethiopia",
      origin: "Ethiopia",
      species: "arabica" as const,
      blend: false,
      roastLevel: "light" as const,
      process: "natural" as const,
      decaf: false,
      elevationClass: "very_high" as const,
      bagNotes: ["Blueberry"],
    };
    runtime1.uiActions.onSaveCoffee(bagA, false);
    runtime1.uiActions.onSaveCoffee(bagB, false);

    // Explicitly select bagA (NOT index 0!) and apply a 'sour' dial-in adjustment
    runtime1.uiActions.onSelectCoffee(bagA.id, "dial-in");
    const beforeGrindUm = runtime1.getUiViewModel().activeRecipe!.grindUm;
    runtime1.uiActions.onApplyDialIn("sour");
    const adjustedGrindUm = runtime1.getUiViewModel().activeRecipe!.grindUm;
    expect(adjustedGrindUm).toBeLessThan(beforeGrindUm);

    // BT-023: Edit bagA name/notes & mark bagB finished (updated bagNotes also recomputes extraction-order physics!)
    runtime1.uiActions.onUpdateCoffee({
      ...bagA,
      name: "Alpha Colombia Reserve",
      bagNotes: ["Dark Chocolate", "Cherry"],
    });
    const postEditDialedGrindUm = runtime1.getUiViewModel().activeRecipe!.grindUm;
    expect(postEditDialedGrindUm).toBeLessThan(beforeGrindUm);
    runtime1.uiActions.onToggleBagFinished(bagB.id);
    expect(runtime1.getUiViewModel().coffees.find((c) => c.id === bagB.id)?.finished).toBe(true);
    runtime1.dispose();

    // Reload -> must keep activeCoffeeId === bagA.id, applied sour grind adjustment, edited name, and finished flag
    const root2 = document.createElement("div");
    document.body.appendChild(root2);
    const runtime2 = bootstrapApp(root2);
    const vm2 = runtime2.getUiViewModel();
    expect(vm2.activeCoffeeId).toBe(bagA.id);
    expect(vm2.selectedSymptom).toBe("sour");
    expect(vm2.activeRecipe?.grindUm).toBe(postEditDialedGrindUm);
    expect(vm2.coffees.find((c) => c.id === bagA.id)?.name).toBe("Alpha Colombia Reserve");
    expect(vm2.coffees.find((c) => c.id === bagB.id)?.finished).toBe(true);

    // Delete bagB -> must stay deleted after another full reload
    runtime2.uiActions.onDeleteCoffee?.(bagB.id);
    runtime2.dispose();

    const root3 = document.createElement("div");
    document.body.appendChild(root3);
    const runtime3 = bootstrapApp(root3);
    expect(runtime3.getUiViewModel().coffees.some((c) => c.id === bagB.id)).toBe(false);
    expect(runtime3.getUiViewModel().coffees.some((c) => c.id === bagA.id)).toBe(true);
    runtime3.dispose();
  });

  it("BT-025: exposes and persists user altitudeFt, waterProfileKey, and manual ratio/dose into live brew physics", async () => {
    const root1 = document.createElement("div");
    document.body.appendChild(root1);
    const runtime1 = bootstrapApp(root1);

    const fixturePath = resolve(process.cwd(), ".local-fixtures/user-save-v6.json");
    if (hasLocalFixture(fixturePath)) {
      const rawFixture = readFileSync(fixturePath, "utf8");
      const mockFile = { name: "user-save-v6.json", text: async () => rawFixture } as File;
      await runtime1.uiActions.onImportSaveFile(mockFile);
      expect(runtime1.getUiViewModel().altitudeFt).toBe(820);
      expect(runtime1.getUiViewModel().waterProfileKey).toBe("tap_hard");
    }

    const seaLevelCapF = runtime1.getUiViewModel().activeRecipe!.altitudeBoilCapF;
    runtime1.uiActions.onSetAltitudeFt(5280);
    expect(runtime1.getUiViewModel().altitudeFt).toBe(5280);
    expect(runtime1.getUiViewModel().activeRecipe!.altitudeBoilCapF).toBeLessThan(seaLevelCapF);

    runtime1.uiActions.onSetWaterProfile("third_wave_light");
    expect(runtime1.getUiViewModel().waterProfileKey).toBe("third_wave_light");

    runtime1.uiActions.onSetTargetWater(300);
    runtime1.uiActions.onSetRatioOverride(15.0);
    expect(runtime1.getUiViewModel().manualRatio).toBe(15.0);
    expect(Math.abs((runtime1.getUiViewModel().activeRecipe?.doseG ?? 0) - 20)).toBeLessThanOrEqual(0.5);

    runtime1.uiActions.onSetDoseOverride(22);
    expect(runtime1.getUiViewModel().manualDoseG).toBe(22);
    expect(runtime1.getUiViewModel().targetDoseG).toBe(22);
    runtime1.dispose();

    // Reload -> altitude, water profile, manual ratio & dose must survive
    const root2 = document.createElement("div");
    document.body.appendChild(root2);
    const runtime2 = bootstrapApp(root2);
    const vm2 = runtime2.getUiViewModel();
    expect(vm2.altitudeFt).toBe(5280);
    expect(vm2.waterProfileKey).toBe("third_wave_light");
    expect(vm2.manualRatio).toBe(15.0);
    expect(vm2.manualDoseG).toBe(22);
    runtime2.dispose();
  });

  it("BT-027 & BT-029: never skips Step 1 (index 0) at 00:00 on prep/ice recipes and clears toasts on route navigation & after 3.5s", () => {
    vi.useFakeTimers();
    try {
      const sampleBag = {
        id: "bt-step0-bag",
        coffeeId: "bt-step0-bag",
        roaster: "Test Roaster",
        name: "Espresso Test",
        origin: "Brazil",
        species: "arabica" as const,
        blend: false,
        roastLevel: "medium" as const,
        process: "natural" as const,
        decaf: false,
        elevationClass: "mid" as const,
        bagNotes: ["Hazelnut"],
      };

      const flashIcedRecipe = synthesizeBrewRecipe({
        coffee: sampleBag,
        methodId: "v60",
        techniqueId: "flash",
        grinderId: "timemore-s3",
      });
      const icedTimer = createBrewTimer({
        initialPlan: createPlanFromRecipe(flashIcedRecipe, "medium"),
        now: () => 1000,
        tickIntervalMs: 10_000,
      });
      expect(icedTimer.getSnapshot().activeStepIndex).toBe(0);
      icedTimer.start();
      expect(icedTimer.getSnapshot().activeStepIndex).toBe(0);
      icedTimer.dispose();

      // Explicit 0s..0s Step 0 sharing startTimeS === 0 with Step 1: MUST NEVER skip Step 0 at 00:00!
      const zeroPrepPlan = {
        ...createPlanFromRecipe(flashIcedRecipe, "medium"),
        steps: [
          {
            index: 0,
            kind: "ice" as const,
            label: "Add Ice to Carafe",
            instruction: "Weigh 100g clear ice directly into carafe.",
            startTimeS: 0,
            endTimeS: 0,
            pourWaterG: 0,
            cumulativeWaterG: 0,
            isIceStep: true,
          },
          {
            index: 1,
            kind: "bloom" as const,
            label: "Hot Bloom",
            instruction: "Pour 45g hot water gently over grounds.",
            startTimeS: 0,
            endTimeS: 45,
            pourWaterG: 45,
            cumulativeWaterG: 45,
          },
        ],
      };

      let clockMs = 1000;
      const timer = createBrewTimer({
        initialPlan: zeroPrepPlan,
        now: () => clockMs,
        tickIntervalMs: 10_000,
      });

      // Idle at 00:00 -> MUST stay on Step 0 (index 0), never skip to Step 1!
      expect(timer.getSnapshot().activeStepIndex).toBe(0);
      // Immediately upon start at t=0 -> MUST still start on Step 0!
      timer.start();
      expect(timer.getSnapshot().activeStepIndex).toBe(0);
      // Next Step at 00:00 -> MUST advance cleanly to Step 1!
      timer.nextStep();
      expect(timer.getSnapshot().activeStepIndex).toBe(1);
      // Reset -> back to Step 0!
      timer.reset();
      expect(timer.getSnapshot().activeStepIndex).toBe(0);
      timer.dispose();

      // BT-029: Toast clears immediately on route navigation and auto-clears after 3.5s
      const root = document.createElement("div");
      document.body.appendChild(root);
      const runtime = bootstrapApp(root);

      const createUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:bt-toast-test");
      const revokeUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

      runtime.uiActions.onExportSaveFile("v6_json");
      expect(runtime.getUiViewModel().toast).not.toBeNull();
      // Route navigation MUST clear toast immediately
      runtime.uiActions.onNavigate("gear");
      expect(runtime.getUiViewModel().toast).toBeNull();

      // Auto-dismiss after 3.5s
      runtime.uiActions.onExportSaveFile("history_csv");
      expect(runtime.getUiViewModel().toast).not.toBeNull();
      vi.advanceTimersByTime(3400);
      expect(runtime.getUiViewModel().toast).not.toBeNull();
      vi.advanceTimersByTime(200);
      expect(runtime.getUiViewModel().toast).toBeNull();

      clickSpy.mockRestore();
      revokeUrlSpy.mockRestore();
      createUrlSpy.mockRestore();
      runtime.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("BT-042 & BT-043: cold-mount stageBridge observes host + parent & retries after 0x0 initial layout, and ?qa=1 supports hash-query & reload persistence for Manual coffee + Café drink", () => {
    expect(isQaSandboxSearch("", "#/shop?qa=1")).toBe(true);

    // BT-042: Cold-mount stageBridge attaches ResizeObserver to BOTH host and parent when initially 0x0
    const observedTargets: Element[] = [];
    const OriginalRO = globalThis.ResizeObserver;
    class TrackingResizeObserver {
      observe(target: Element): void {
        observedTargets.push(target);
      }
      unobserve(): void {
        // noop
      }
      disconnect(): void {
        // noop
      }
    }
    globalThis.ResizeObserver = TrackingResizeObserver as unknown as typeof ResizeObserver;
    try {
      const parent = document.createElement("div");
      const host = document.createElement("div");
      parent.appendChild(host);
      document.body.appendChild(parent);

      const bridge = createStage3DBridge({ initialDisplayMode: "bar-welcome" });
      const initScene = createBrewTimer().getSnapshot().scene3d;
      void bridge.attach(host, initScene, "bar-welcome");

      expect(observedTargets).toContain(host);
      expect(observedTargets).toContain(parent);
      bridge.dispose();
    } finally {
      globalThis.ResizeObserver = OriginalRO;
    }

    // BT-043: Manual coffee + Onyx Coffee Lab Cortado survive full reload in ?qa=1 sessionStorage with 0 localStorage writes
    localStorage.clear();
    sessionStorage.clear();
    const qa1 = createWorkspaceController(createLocalPersistence({ sandbox: true }));
    qa1.addCoffeeBag({
      roaster: "Onyx Coffee Lab",
      name: "Monarch Manual Test",
      origin: "Colombia, Ethiopia",
      species: "arabica",
      blend: true,
      roastLevel: "medium_dark",
      process: "washed",
      decaf: false,
      elevationClass: "high",
      bagNotes: ["Dark Chocolate", "Molasses"],
    });
    qa1.addShopDrink({
      shop: "Onyx Coffee Lab",
      drink: "Cortado",
      hotOrIced: "hot",
      size: "4.5 oz",
      overall: "good",
      favorite: true,
    });
    expect(localStorage.length).toBe(0);
    qa1.dispose();

    const qa2 = createWorkspaceController(createLocalPersistence({ sandbox: true }));
    const hydrated = qa2.hydrateFromLocalStorage();
    expect(hydrated?.counts.coffeeCount).toBe(1);
    expect(hydrated?.coffees[0]?.name).toBe("Monarch Manual Test");
    expect(hydrated?.counts.cafeCount).toBe(1);
    expect(hydrated?.shopDrinks.some((d) => d.shop === "Onyx Coffee Lab" && d.drink === "Cortado")).toBe(true);
    expect(localStorage.length).toBe(0);
    qa2.dispose();
  });

  it("BT-047, BT-005, BT-034 & BT-051: Espresso 36g reload/bounds, idle waterLevel01=0, invalid bag guard, and Apply Dial-In idle timer reset", () => {
    // BT-005: Idle brew timer MUST report waterLevel01 === 0 (true empty carafe before first drop)
    const idleTimer = createBrewTimer({
      initialPlan: createDefaultBrewPlan("espresso", "standard", "medium_dark"),
    });
    expect(idleTimer.getSnapshot().totalWaterG).toBe(36);
    expect(idleTimer.getSnapshot().scene3d.waterLevel01).toBe(0);
    idleTimer.dispose();

    const root1 = document.createElement("div");
    document.body.appendChild(root1);
    const runtime1 = bootstrapApp(root1);

    // BT-034: Invalid coffee bags MUST be blocked at BOTH action & controller layers with berry toast and ZERO persistence
    const countBeforeInvalid = runtime1.getUiViewModel().coffees.length;
    const impossibleBag = {
      id: "bt-bad-bag",
      coffeeId: "bt-bad-bag",
      roaster: "Bogus Roaster",
      name: "Mars Altitude Bean",
      origin: "Mars",
      species: "arabica" as const,
      blend: false,
      roastLevel: "light" as const,
      process: "washed" as const,
      decaf: false,
      elevationClass: "very_high" as const,
      elevationM: 99999,
      bagWeightG: -10,
      price: -10,
      roastDate: "2099-01-01",
      bagNotes: ["Dust"],
    };
    runtime1.uiActions.onSaveCoffee(impossibleBag, true);
    expect(runtime1.getUiViewModel().coffees.length).toBe(countBeforeInvalid);
    expect(runtime1.getUiViewModel().toast?.tone).toBe("berry");
    expect(runtime1.router.current()).not.toBe("gear");
    expect(() => runtime1.workspace.addCoffeeBag(impossibleBag)).toThrow();

    // Save a valid coffee & verify BT-034 also blocks invalid edits via onUpdateCoffee/updateCoffeeBag
    const validBag = {
      id: "bt-s4-esp",
      coffeeId: "bt-s4-esp",
      roaster: "Onyx Coffee Lab",
      name: "Southern Weather",
      origin: "Colombia, Ethiopia",
      species: "arabica" as const,
      blend: true,
      roastLevel: "medium" as const,
      process: "washed" as const,
      decaf: false,
      elevationClass: "high" as const,
      elevationM: 1850,
      bagWeightG: 340,
      price: 21,
      roastDate: "2026-01-15",
      bagNotes: ["Milk Chocolate", "Plum"],
    };
    runtime1.uiActions.onSaveCoffee(validBag, true);
    expect(runtime1.getUiViewModel().coffees.some((c) => c.id === validBag.id)).toBe(true);
    runtime1.uiActions.onUpdateCoffee({ ...validBag, elevationM: 99999 });
    expect(runtime1.getUiViewModel().toast?.tone).toBe("berry");
    expect(runtime1.getUiViewModel().coffees.find((c) => c.id === validBag.id)?.elevationM).toBe(1850);
    expect(() => runtime1.workspace.updateCoffeeBag({ ...validBag, price: -10 })).toThrow();

    // BT-047: Switch to Espresso -> 36g water / ~18g dose; bounds clamp cleanly inside [18..90g]
    runtime1.uiActions.onSelectMethod("espresso");
    const espVm = runtime1.getUiViewModel();
    expect(espVm.activeMethodId).toBe("espresso");
    expect(espVm.targetWaterG).toBe(36);
    expect(espVm.activeRecipe?.waterG).toBe(36);
    expect(espVm.activeRecipe?.doseG).toBeGreaterThanOrEqual(15);
    expect(espVm.activeRecipe?.doseG).toBeLessThanOrEqual(22);

    // Setting 250g while on Espresso MUST clamp <= 90g & realistic basket dose (<=32g, NEVER 117.4g!), and 36g MUST stay 36g (NEVER 40g!)
    runtime1.uiActions.onSetTargetWater(250);
    expect(runtime1.getUiViewModel().targetWaterG).toBeLessThanOrEqual(90);
    expect(runtime1.getUiViewModel().activeRecipe!.doseG).toBeLessThanOrEqual(32);
    runtime1.uiActions.onSetTargetWater(36);
    expect(runtime1.getUiViewModel().targetWaterG).toBe(36);

    // BT-051: Start brew timer, advance step, pause, then Apply Dial-In -> timer MUST reset cleanly to idle 00:00 + updated recipe
    runtime1.uiActions.onNavigate("brew");
    runtime1.uiActions.onTimerToggle();
    runtime1.uiActions.onTimerNextStep();
    expect(runtime1.timer.getSnapshot().activeStepIndex).toBeGreaterThan(0);
    const grindBeforeDial = runtime1.getUiViewModel().activeRecipe!.grindUm;

    runtime1.uiActions.onNavigate("dial-in");
    runtime1.uiActions.onApplyDialIn("sour");
    const postDialVm = runtime1.getUiViewModel();
    expect(runtime1.router.current()).toBe("brew");
    expect(postDialVm.timer.running).toBe(false);
    expect(postDialVm.timer.elapsedS).toBe(0);
    expect(postDialVm.timer.currentStepIndex).toBe(0);
    expect(postDialVm.scene3d.waterLevel01).toBe(0);
    expect(postDialVm.activeRecipe?.grindUm).toBeLessThan(grindBeforeDial);
    runtime1.dispose();

    // BT-047 Reload Check: Fresh bootstrapApp() reload on Espresso MUST keep 36g water & ~18g dose (NEVER 250g / 117.4g!)
    const root2 = document.createElement("div");
    document.body.appendChild(root2);
    const runtime2 = bootstrapApp(root2);
    const reloadedVm = runtime2.getUiViewModel();
    expect(reloadedVm.activeMethodId).toBe("espresso");
    expect(reloadedVm.targetWaterG).toBe(36);
    expect(reloadedVm.activeRecipe?.waterG).toBe(36);
    expect(reloadedVm.activeRecipe?.doseG).toBeLessThanOrEqual(22);
    expect(reloadedVm.scene3d.waterLevel01).toBe(0);

    // BT-053: Switching to Cold Brew while a 'sour' (+tempDeltaF) dial-in override is active
    // MUST preserve Cold Brew's cold/room temp (<= 75°F / 68°F) — NEVER clamp up to 175°F!
    runtime2.uiActions.onSelectMethod("cold");
    const coldWithPriorHotDial = runtime2.getUiViewModel();
    expect(coldWithPriorHotDial.activeMethodId).toBe("cold");
    expect(coldWithPriorHotDial.activeRecipe?.tempF).toBeLessThanOrEqual(75);
    expect(coldWithPriorHotDial.activeRecipe?.tempF).toBeGreaterThanOrEqual(38);

    // Applying another dial-in ('bitter') directly on Cold Brew MUST STILL stay <= 75°F
    runtime2.uiActions.onApplyDialIn("bitter");
    const coldAfterColdDial = runtime2.getUiViewModel();
    expect(coldAfterColdDial.activeRecipe?.tempF).toBeLessThanOrEqual(75);
    expect(coldAfterColdDial.activeRecipe?.tempF).toBeGreaterThanOrEqual(38);
    runtime2.dispose();
  });

  it("BT-064, BT-058, BT-051, BT-061 & updateCheck: import restores grinderKey, zero dial-in temp windup, synced banner, Flash Iced hotWaterG timer & localStorage-safe update check", async () => {
    const root1 = document.createElement("div");
    document.body.appendChild(root1);
    const runtime1 = bootstrapApp(root1);

    // Switch away to Comandante C40 first, then import a save specifying Timemore S3 (BT-064)
    runtime1.uiActions.onSelectGrinder("comandante-c40");
    expect(runtime1.getUiViewModel().activeGrinderId).toBe("comandante-c40");

    const fixturePath = resolve(process.cwd(), ".local-fixtures/user-save-v6.json");
    if (hasLocalFixture(fixturePath)) {
      const rawFixture = readFileSync(fixturePath, "utf8");
      const mockFile = { name: "user-save-v6.json", text: async () => rawFixture } as File;
      await runtime1.uiActions.onImportSaveFile(mockFile);
      expect(runtime1.getUiViewModel().activeGrinderId).toBe("timemore-s3");
      expect(runtime1.getUiViewModel().activeRecipe?.grinderId).toBe("timemore-s3");
    } else {
      const syntheticSave = JSON.stringify({
        schema: "beantelligence-save-v6",
        version: 6,
        exportedAt: new Date().toISOString(),
        keys: {
          "brew-and-cup-prefs-mirror-v1": JSON.stringify({
            gear: { grinderKey: "timemore-s3", grinderName: "Timemore Chestnut S3" },
          }),
        },
        extraKeys: {},
      });
      const mockFile = { name: "synthetic-v6.json", text: async () => syntheticSave } as File;
      await runtime1.uiActions.onImportSaveFile(mockFile);
      expect(runtime1.getUiViewModel().activeGrinderId).toBe("timemore-s3");
    }

    // BT-051: Log a 'bitter' tasting first, then apply 'sour' dial-in -> banner MUST switch away from 'bitter' to 'Too Sour / Sharp'!
    const activeBag = runtime1.getUiViewModel().coffees[0] ?? {
      id: "bt-s5-coffee",
      coffeeId: "bt-s5-coffee",
      roaster: "SEY",
      name: "Bensa Segera",
      origin: "Ethiopia",
      species: "arabica" as const,
      blend: false,
      roastLevel: "light" as const,
      process: "washed" as const,
      decaf: false,
      elevationClass: "very_high" as const,
      bagNotes: ["Jasmine", "Peach"],
    };
    if (runtime1.getUiViewModel().coffees.length === 0) {
      runtime1.uiActions.onSaveCoffee(activeBag, true);
    }
    const targetId = runtime1.getUiViewModel().coffees[0]!.id;
    runtime1.uiActions.onSelectCoffee(targetId, "gear");
    runtime1.uiActions.onSelectMethod("v60");
    runtime1.uiActions.onSetAltitudeFt(0);

    runtime1.uiActions.onSaveTasting({
      scoreKind: "quick",
      coffeeId: targetId,
      ratingStars: 2.5,
      makeAgain: "no",
      quickAreas: { taste: "notgood" },
      flavorsLiked: [],
      flavorsNotLiked: ["Bitter"],
      symptom: "bitter",
      generalNotes: "Previous cup tasted harsh and bitter.",
    });

    // BT-058: Apply 'Too Sour' 3x in a row until hitting temp ceiling (~210°F), then apply 'Too Bitter' once
    runtime1.uiActions.onApplyDialIn("sour");
    expect(runtime1.getUiViewModel().activeRecipe?.adaptedFromHistory.summary).toContain("Too Sour");
    expect(runtime1.getUiViewModel().activeRecipe?.adaptedFromHistory.summary).not.toMatch(/bitter/i);

    runtime1.uiActions.onApplyDialIn("sour");
    runtime1.uiActions.onApplyDialIn("sour");
    const cappedTempF = runtime1.getUiViewModel().activeRecipe!.tempF;
    expect(cappedTempF).toBeLessThanOrEqual(210);

    // Preview for 'bitter' vs actual applied 'bitter' MUST drop temp immediately (ZERO windup!)
    runtime1.uiActions.onSelectDialInSymptom("bitter");
    const bitterPreviewTempF = runtime1.getUiViewModel().nextRecipePreview!.tempF;
    expect(bitterPreviewTempF).toBeLessThan(cappedTempF);

    runtime1.uiActions.onApplyDialIn("bitter");
    const afterBitterTempF = runtime1.getUiViewModel().activeRecipe!.tempF;
    expect(afterBitterTempF).toBe(bitterPreviewTempF);
    expect(afterBitterTempF).toBeLessThan(cappedTempF);

    // Apply 'sour' once more and verify banner survives full bootstrapApp() reload!
    runtime1.uiActions.onApplyDialIn("sour");
    expect(runtime1.getUiViewModel().activeRecipe?.adaptedFromHistory.summary).toContain("Too Sour");
    runtime1.dispose();

    const root2 = document.createElement("div");
    document.body.appendChild(root2);
    const runtime2 = bootstrapApp(root2);
    expect(runtime2.getUiViewModel().activeGrinderId).toBe("timemore-s3");
    expect(runtime2.getUiViewModel().activeRecipe?.adaptedFromHistory.summary).toContain("Too Sour");
    expect(runtime2.getUiViewModel().activeRecipe?.adaptedFromHistory.summary).not.toMatch(/bitter/i);

    // BT-061: Flash Iced timer targetWater MUST equal hotWaterG (NOT total waterG including ice!)
    runtime2.uiActions.onSelectMethod("v60");
    runtime2.uiActions.onSelectTechnique("flash");
    runtime2.uiActions.onSetIceShare(40);
    const flashVm = runtime2.getUiViewModel();
    expect(flashVm.iceSharePct).toBe(40);
    expect(flashVm.activeRecipe!.iceG).toBeGreaterThan(0);
    expect(flashVm.activeRecipe!.hotWaterG).toBeLessThan(flashVm.activeRecipe!.waterG);
    expect(runtime2.timer.getSnapshot().totalWaterG).toBe(flashVm.activeRecipe!.hotWaterG);
    expect(runtime2.timer.getSnapshot().iceG).toBe(flashVm.activeRecipe!.iceG);

    // BT-061 Iced After: 40% slider MUST yield ~40% ice share!
    runtime2.uiActions.onSelectTechnique("iceafter");
    runtime2.uiActions.onSetIceShare(40);
    const iceAfterVm = runtime2.getUiViewModel();
    expect(
      Math.round((iceAfterVm.activeRecipe!.iceG / iceAfterVm.activeRecipe!.waterG) * 100),
    ).toBe(40);

    // Update-check helper preserves 100% of localStorage in both up-to-date and update-available states
    localStorage.setItem("bt:user:sentinel", "keep-me");
    const upToDate = await checkForAppUpdate(async () =>
      new Response(JSON.stringify({ version: "2.0.0", buildId: getCurrentBuildId(), builtAt: "" }), {
        status: 200,
      }),
    );
    expect(upToDate.status).toBe("up-to-date");
    expect(localStorage.getItem("bt:user:sentinel")).toBe("keep-me");

    const updateReady = await checkForAppUpdate(async () =>
      new Response(JSON.stringify({ version: "2.0.1", buildId: "20990101-000000-new", builtAt: "" }), {
        status: 200,
      }),
    );
    expect(updateReady.status).toBe("update-available");
    expect(localStorage.getItem("bt:user:sentinel")).toBe("keep-me");
    runtime2.dispose();
  });

  it("BT-066, BT-071, BT-072 & BT-069: persistent single WebGL2 stage across 30 SPA switches, Iced After hotWaterG timer, lossless updateShopDrink & omniCalibration in UiViewModel", async () => {
    // BT-066: 30 SPA route switches (home <-> sleep <-> brew) MUST keep 1 single persistent stage & 0 disposes until shutdown
    let createdStages = 0;
    let reparentCalls = 0;
    let disposeCalls = 0;
    const pausedLog: boolean[] = [];

    const makeSizedHost = (): HTMLDivElement => {
      const el = document.createElement("div");
      el.getBoundingClientRect = () =>
        ({
          width: 390,
          height: 300,
          top: 0,
          left: 0,
          bottom: 300,
          right: 390,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect;
      document.body.appendChild(el);
      return el;
    };

    const homeHost = makeSizedHost();
    const brewHost = makeSizedHost();
    const sceneState = createBrewTimer().getSnapshot().scene3d;

    const bridge = createStage3DBridge({
      initialDisplayMode: "bar-welcome",
      createStage: () => {
        createdStages += 1;
        return {
          attachToHost: vi.fn(async () => undefined),
          reparent: vi.fn(() => {
            reparentCalls += 1;
          }),
          setPaused: vi.fn((paused: boolean) => {
            pausedLog.push(paused);
          }),
          setDisplayMode: vi.fn(),
          updateState: vi.fn(),
          setScaleReadout: vi.fn(),
          setBarIntentFocus: vi.fn(),
          setCameraPreset: vi.fn(),
          resizeToHost: vi.fn(),
          resetCamera: vi.fn(),
          getDiagnostics: () => ({
            initialized: true,
            disposed: false,
            backend: "webgl2",
            viewportMode: "mobile-portrait",
            displayMode: "bar-welcome",
            cameraPreset: "bar",
            barIntentFocus: "none",
            canvasWidth: 390,
            canvasHeight: 300,
            quality: {
              tier: "high",
              fpsEma: 60,
              frameMsEma: 16.6,
              viewResolution: 2,
              shadowQuality: "medium",
              shadowFilter: "pcf",
              shadowsEnabled: true,
              particleBudget01: 1,
              reducedMotion: false,
              supportsFloatColorBuffer: true,
            },
            activeMethodId: "v60",
            activePhase: "idle",
            cameraFocal: { x: 0.5, y: 0.5 },
            beanjaminGlbLoaded: false,
            beanjaminClip: "removed",
            kettleGlbLoaded: true,
            iblActive: true,
            cachedVesselCount: 1,
          }),
          dispose: vi.fn(() => {
            disposeCalls += 1;
          }),
        } as unknown as BrewStage3D;
      },
    });

    // BT-066: 80 multi-route switches cycling ALL 8 routes (home -> entry -> gear -> brew -> cupping -> dial-in -> shop -> lab -> home x10)
    // MUST create BrewStage3D at most ONCE (createdStages === 1) and never dispose until shutdown!
    await bridge.attach(homeHost, sceneState, "bar-welcome");
    const routeCycle = ["entry", "gear", "brew", "cupping", "dial-in", "shop", "lab", "home"] as const;
    for (let round = 0; round < 10; round += 1) {
      for (const route of routeCycle) {
        if (route === "home") {
          await bridge.attach(homeHost, sceneState, "bar-welcome");
        } else if (route === "brew") {
          await bridge.attach(brewHost, sceneState, "brew");
        } else {
          bridge.detachToSleep();
        }
      }
    }

    expect(createdStages).toBe(1);
    expect(disposeCalls).toBe(0);
    expect(reparentCalls).toBe(20);
    expect(pausedLog.filter((p) => p === true).length).toBe(60);
    expect(pausedLog.filter((p) => p === false).length).toBe(20);

    bridge.dispose();
    expect(disposeCalls).toBe(1);

    // BT-071, BT-072, BT-069 & BT-076 inside live runtime + full bootstrapApp reload
    const root1 = document.createElement("div");
    document.body.appendChild(root1);
    const runtime1 = bootstrapApp(root1);
    expect(runtime1.getUiViewModel().buildId).toBe(getCurrentBuildId());
    expect(typeof runtime1.uiActions.onCheckForUpdates).toBe("function");

    // BT-071: Iced After timer targetWaterG MUST equal hotWaterG (matching Flash Iced!)
    runtime1.uiActions.onSelectMethod("v60");
    runtime1.uiActions.onSelectTechnique("iceafter");
    runtime1.uiActions.onSetIceShare(40);
    const iceAfterVm = runtime1.getUiViewModel();
    expect(iceAfterVm.activeRecipe!.iceG).toBeGreaterThan(0);
    expect(iceAfterVm.activeRecipe!.hotWaterG).toBeLessThan(iceAfterVm.activeRecipe!.waterG);
    expect(runtime1.timer.getSnapshot().totalWaterG).toBe(iceAfterVm.activeRecipe!.hotWaterG);
    expect(runtime1.timer.getSnapshot().iceG).toBe(iceAfterVm.activeRecipe!.iceG);

    // BT-069: omniCalibration exposed cleanly on UiViewModel
    expect(runtime1.getUiViewModel().omniCalibration).toBeNull();
    const omniSample = {
      dial: "6.5",
      dialNumber: 6.5,
      d10Um: 280,
      d50Um: 565,
      d90Um: 920,
      span: 1.13,
    };
    runtime1.workspace.updatePreferences({
      gear: {
        ...runtime1.workspace.getWorkspace().prefs.gear,
        omniCalibration: omniSample,
      },
    });
    expect(runtime1.getUiViewModel().omniCalibration?.d50Um).toBe(565);
    expect(runtime1.getUiViewModel().omniCalibration?.dial).toBe("6.5");

    // BT-072: Log a café drink, edit via onUpdateShopDrink, and confirm persistence across reload + lossless export
    runtime1.uiActions.onSaveShopDrink({
      shop: "Onyx Coffee Lab",
      drink: "Cortado",
      menuName: "House Cortado",
      hotOrIced: "hot",
      size: "4.5 oz",
      price: 5.25,
      overall: "okay",
      favorite: false,
      notes: "Initial visit note",
    });
    const createdDrink = runtime1
      .getUiViewModel()
      .shopDrinks.find((d) => d.shop === "Onyx Coffee Lab")!;
    const drinkKey = getShopDrinkId(createdDrink);

    runtime1.uiActions.onUpdateShopDrink(drinkKey, {
      shop: "Onyx Coffee Lab",
      drink: "Gibraltar",
      menuName: "Single Origin Gibraltar",
      hotOrIced: "hot",
      size: "4.5 oz",
      price: 5.75,
      overall: "good",
      favorite: true,
      notes: "Sweet dark cherry & velvet microfoam!",
    });
    const editedLive = runtime1
      .getUiViewModel()
      .shopDrinks.find((d) => d.row === createdDrink.row)!;
    expect(editedLive.drink).toBe("Gibraltar");
    expect(editedLive.price).toBe(5.75);
    expect(isShopDrinkFavorite(editedLive)).toBe(true);
    expect(editedLive.notes).toContain("velvet microfoam");
    runtime1.dispose();

    // Reload via fresh bootstrapApp() -> edited café drink + omniCalibration MUST persist losslessly!
    const root2 = document.createElement("div");
    document.body.appendChild(root2);
    const runtime2 = bootstrapApp(root2);
    const reloadedDrink = runtime2
      .getUiViewModel()
      .shopDrinks.find((d) => d.shop === "Onyx Coffee Lab")!;
    expect(reloadedDrink.drink).toBe("Gibraltar");
    expect(reloadedDrink.menuName).toBe("Single Origin Gibraltar");
    expect(reloadedDrink.price).toBe(5.75);
    expect(isShopDrinkFavorite(reloadedDrink)).toBe(true);
    expect(runtime2.getUiViewModel().omniCalibration?.d50Um).toBe(565);
    expect(runtime2.getUiViewModel().omniCalibration?.dial).toBe("6.5");

    const exportedV6 = exportSaveV6Json(runtime2.workspace.getWorkspace(), { pretty: false });
    const reimported = importSaveData(exportedV6);
    expect(reimported.counts.shopsColumnCount).toBeGreaterThanOrEqual(26);
    expect(reimported.shopDrinks.some((d) => d.drink === "Gibraltar" && d.price === 5.75)).toBe(true);
    runtime2.dispose();
  });

  it("Sprint 7 Marathon Stage3D Resilience & activeFilterMedium Persistence: 50 hops + resize gating + webglcontextlost recovery + self-healing disposed stage + lossless filterMedium", async () => {
    vi.useFakeTimers();
    try {
      let createdStages = 0;
      let disposeCalls = 0;
      let resizeCalls = 0;
      let stageMarkedDisposed = false;

      const makeSizedHost = (): HTMLDivElement => {
        const el = document.createElement("div");
        el.getBoundingClientRect = () =>
          ({
            width: 390,
            height: 300,
            top: 0,
            left: 0,
            bottom: 300,
            right: 390,
            x: 0,
            y: 0,
            toJSON: () => ({}),
          }) as DOMRect;
        document.body.appendChild(el);
        return el;
      };

      const homeHost = makeSizedHost();
      const brewHost = makeSizedHost();
      const canvas = document.createElement("canvas");
      const sceneState = createBrewTimer().getSnapshot().scene3d;

      const bridge = createStage3DBridge({
        initialDisplayMode: "bar-welcome",
        createStage: () => {
          createdStages += 1;
          stageMarkedDisposed = false;
          return {
            attachToHost: vi.fn(async (host: HTMLElement) => {
              host.appendChild(canvas);
            }),
            reparent: vi.fn((host: HTMLElement) => {
              host.appendChild(canvas);
            }),
            setPaused: vi.fn(),
            setDisplayMode: vi.fn(),
            updateState: vi.fn(),
            setScaleReadout: vi.fn(),
            setBarIntentFocus: vi.fn(),
            setCameraPreset: vi.fn(),
            resizeToHost: vi.fn(() => {
              resizeCalls += 1;
            }),
            resetCamera: vi.fn(),
            getDiagnostics: () => ({
              initialized: !stageMarkedDisposed,
              disposed: stageMarkedDisposed,
              backend: "webgl2",
              viewportMode: "mobile-portrait",
              displayMode: "bar-welcome",
              cameraPreset: "bar",
              barIntentFocus: "none",
              canvasWidth: 390,
              canvasHeight: 300,
              quality: {
                tier: "high",
                fpsEma: 60,
                frameMsEma: 16.6,
                viewResolution: 2,
                shadowQuality: "medium",
                shadowFilter: "pcf",
                shadowsEnabled: true,
                particleBudget01: 1,
                reducedMotion: false,
                supportsFloatColorBuffer: true,
              },
              activeMethodId: "v60",
              activePhase: "idle",
              cameraFocal: { x: 0.5, y: 0.5 },
              beanjaminGlbLoaded: false,
              beanjaminClip: "removed",
              kettleGlbLoaded: true,
              iblActive: true,
              cachedVesselCount: 1,
            }),
            dispose: vi.fn(() => {
              disposeCalls += 1;
              stageMarkedDisposed = true;
            }),
          } as unknown as BrewStage3D;
        },
      });

      // 1. 50 route hops with interleaved desktop <-> mobile resizes
      await bridge.attach(homeHost, sceneState, "bar-welcome");
      for (let i = 0; i < 25; i += 1) {
        bridge.detachToSleep();
        window.dispatchEvent(new Event("resize"));
        await bridge.attach(i % 2 === 0 ? brewHost : homeHost, sceneState, i % 2 === 0 ? "brew" : "bar-welcome");
        window.dispatchEvent(new Event("resize"));
      }
      await vi.advanceTimersByTimeAsync(400);
      expect(createdStages).toBe(1);
      expect(disposeCalls).toBe(0);
      expect(resizeCalls).toBeGreaterThan(25);

      // Sleeping window resizes MUST NOT thrash resizeToHost
      bridge.detachToSleep();
      const resizesWhileAsleepBefore = resizeCalls;
      window.dispatchEvent(new Event("resize"));
      window.dispatchEvent(new Event("orientationchange"));
      await vi.advanceTimersByTimeAsync(400);
      expect(resizeCalls).toBe(resizesWhileAsleepBefore);

      // 2. WebGL context lost + restored on active canvas preserves single stage & calls preventDefault()
      await bridge.attach(brewHost, sceneState, "brew");
      const lostEvent = new Event("webglcontextlost", { cancelable: true });
      canvas.dispatchEvent(lostEvent);
      expect(lostEvent.defaultPrevented).toBe(true);
      expect(brewHost.dataset.stageStatus).toBe("recovering");

      canvas.dispatchEvent(new Event("webglcontextrestored"));
      expect(brewHost.dataset.stageStatus).toBe("ready");
      expect(createdStages).toBe(1);

      // 3. Self-healing: if marathon GPU pressure marks stage disposed, next attach cleanly rebuilds 1 fresh stage
      stageMarkedDisposed = true;
      await bridge.attach(homeHost, sceneState, "bar-welcome");
      expect(createdStages).toBe(2);
      expect(homeHost.dataset.stageStatus).toBe("ready");
      expect(homeHost.querySelector("[data-stage-svg-fallback]")).toBeNull();

      bridge.dispose();
    } finally {
      vi.useRealTimers();
    }

    // 4. activeFilterMedium ('paper_fast' | FilterMedium | null) persists across reload & resets on method change
    const root1 = document.createElement("div");
    document.body.appendChild(root1);
    const runtime1 = bootstrapApp(root1);
    runtime1.uiActions.onSelectMethod("v60");
    expect(runtime1.getUiViewModel().activeFilterMedium).toBeNull();

    runtime1.uiActions.onSelectFilterMedium("paper_fast");
    expect(runtime1.getUiViewModel().activeFilterMedium).toBe("paper_fast");
    runtime1.dispose();

    const root2 = document.createElement("div");
    document.body.appendChild(root2);
    const runtime2 = bootstrapApp(root2);
    expect(runtime2.getUiViewModel().activeMethodId).toBe("v60");
    expect(runtime2.getUiViewModel().activeFilterMedium).toBe("paper_fast");

    // Export/re-import remains 100% lossless with activeFilterMedium saved in session meta
    const savedV6 = exportSaveV6Json(runtime2.workspace.getWorkspace(), { pretty: false });
    const roundTripped = importSaveData(savedV6);
    expect(roundTripped.preservedExtraKeys["beantelligence-session-v1"]).toContain("paper_fast");

    // Switching brew method resets filter medium back to method default (null)
    runtime2.uiActions.onSelectMethod("espresso");
    expect(runtime2.getUiViewModel().activeFilterMedium).toBeNull();
    runtime2.dispose();
  });

  it("S7-WAVE3-FEEL-AUDIO: warm acoustic marimba/ceramic-bell chimes (zero square/sawtooth), 45ms timer click, strict mute in off mode, and graceful View Transitions", async () => {
    interface RecordedOsc {
      type: OscillatorType;
      freq: number;
      startAt: number;
      stopAt: number;
    }
    interface RecordedGain {
      peak: number;
      linearRamps: number;
      expRamps: number;
    }

    const oscs: RecordedOsc[] = [];
    const gains: RecordedGain[] = [];
    const lowpassFreqs: number[] = [];
    let ctxCreated = 0;

    class MockAudioContext {
      currentTime = 1.0;
      state: AudioContextState = "running";
      destination = {} as AudioDestinationNode;

      constructor() {
        ctxCreated += 1;
      }

      resume(): Promise<void> {
        return Promise.resolve();
      }

      close(): Promise<void> {
        return Promise.resolve();
      }

      createBiquadFilter() {
        const filter = {
          type: "lowpass" as BiquadFilterType,
          frequency: {
            setValueAtTime: (val: number) => {
              lowpassFreqs.push(val);
            },
          },
          Q: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
        };
        return filter as unknown as BiquadFilterNode;
      }

      createGain() {
        const record: RecordedGain = { peak: 0, linearRamps: 0, expRamps: 0 };
        gains.push(record);
        return {
          gain: {
            setValueAtTime: (val: number) => {
              record.peak = Math.max(record.peak, val);
            },
            linearRampToValueAtTime: (val: number) => {
              record.linearRamps += 1;
              record.peak = Math.max(record.peak, val);
            },
            exponentialRampToValueAtTime: (val: number) => {
              record.expRamps += 1;
              record.peak = Math.max(record.peak, val);
            },
          },
          connect: vi.fn(),
        } as unknown as GainNode;
      }

      createOscillator() {
        const rec: RecordedOsc = { type: "sine", freq: 0, startAt: 0, stopAt: 0 };
        oscs.push(rec);
        const osc = {
          get type() {
            return rec.type;
          },
          set type(next: OscillatorType) {
            rec.type = next;
          },
          frequency: {
            setValueAtTime: (val: number) => {
              rec.freq = val;
            },
          },
          connect: vi.fn(),
          start: (t: number) => {
            rec.startAt = t;
          },
          stop: (t: number) => {
            rec.stopAt = t;
          },
        };
        return osc as unknown as OscillatorNode;
      }
    }

    const originalAudioContext = window.AudioContext;
    Object.defineProperty(window, "AudioContext", {
      value: MockAudioContext,
      configurable: true,
      writable: true,
    });

    try {
      // 1. Strictly muted in 'off' mode — zero AudioContext or oscillators
      const mutedAudio = createAudioCueController("off");
      mutedAudio.playCue("click");
      mutedAudio.playCue("step");
      mutedAudio.playCue("finish");
      expect(ctxCreated).toBe(0);
      expect(oscs.length).toBe(0);
      mutedAudio.dispose();

      // 2. Warm tactile 45ms wood click + marimba step + ceramic major-ninth finish fanfare
      const audio = createAudioCueController("chime");
      audio.playCue("click");
      expect(oscs.length).toBeGreaterThanOrEqual(2);
      const clickOscs = [...oscs];
      const maxClickDurS = Math.max(...clickOscs.map((o) => o.stopAt - o.startAt));
      expect(maxClickDurS).toBeLessThanOrEqual(0.065);
      expect(gains[0]?.peak).toBeLessThanOrEqual(0.05);
      expect(clickOscs.every((o) => o.type === "sine")).toBe(true);

      const beforeFinishCount = oscs.length;
      audio.playCue("finish");
      const finishOscs = oscs.slice(beforeFinishCount);
      // C5 -> G5 -> D6 staggered 3-note ceramic bell fanfare with harmonic partials
      expect(finishOscs.length).toBeGreaterThanOrEqual(8);
      expect(finishOscs.every((o) => o.type === "sine")).toBe(true);
      expect(new Set(finishOscs.map((o) => Math.round(o.startAt * 1000))).size).toBe(3);
      expect(lowpassFreqs.length).toBeGreaterThanOrEqual(4);
      expect(gains.some((g) => g.linearRamps > 0 && g.expRamps > 0)).toBe(true);

      // 3. BrewTimer plays tactile 'click' on start/pause/resume
      const cueLog: string[] = [];
      const spyAudio = {
        ...audio,
        playCue: (kind: "step" | "bloom" | "finish" | "alert" | "click") => {
          cueLog.push(kind);
          audio.playCue(kind);
        },
        playVoiceClip: vi.fn(),
      };
      let fakeNow = 1000;
      const timer = createBrewTimer({ audio: spyAudio, now: () => fakeNow });
      timer.start();
      fakeNow += 2000;
      timer.pause();
      fakeNow += 1000;
      timer.resume();
      expect(cueLog.filter((c) => c === "click").length).toBe(3);
      expect(cueLog.includes("bloom")).toBe(true);
      timer.dispose();
      audio.dispose();
    } finally {
      Object.defineProperty(window, "AudioContext", {
        value: originalAudioContext,
        configurable: true,
        writable: true,
      });
    }

    // 4. Graceful document.startViewTransition helper: respects reduced-motion, swallows AbortError, falls back cleanly
    let commits = 0;
    let finishedCount = 0;

    // 4a. Reduced motion MUST bypass startViewTransition and commit synchronously
    const startVtSpy = vi.fn((cb: () => void) => {
      cb();
      return { finished: Promise.resolve() };
    });
    const usedOnReduced = runGracefulViewTransition(
      () => {
        commits += 1;
      },
      {
        doc: { visibilityState: "visible", startViewTransition: startVtSpy },
        reducedMotion: true,
        allowInTestMode: true,
        onFinished: () => {
          finishedCount += 1;
        },
      },
    );
    expect(usedOnReduced).toBe(false);
    expect(startVtSpy).not.toHaveBeenCalled();
    expect(commits).toBe(1);
    expect(finishedCount).toBe(1);

    // 4b. Normal motion calls startViewTransition and swallows AbortError rejections cleanly
    const abortErr = Object.assign(new Error("Transition skipped"), { name: "AbortError" });
    const abortingDoc = {
      visibilityState: "visible",
      startViewTransition: vi.fn((cb: () => void) => {
        cb();
        return {
          ready: Promise.reject(abortErr),
          updateCallbackDone: Promise.resolve(),
          finished: Promise.reject(abortErr),
        };
      }),
    };
    const usedOnSupported = runGracefulViewTransition(
      () => {
        commits += 1;
      },
      {
        doc: abortingDoc,
        reducedMotion: false,
        allowInTestMode: true,
        onFinished: () => {
          finishedCount += 1;
        },
      },
    );
    expect(usedOnSupported).toBe(true);
    expect(abortingDoc.startViewTransition).toHaveBeenCalledTimes(1);
    expect(commits).toBe(2);
    await Promise.resolve();
    await Promise.resolve();
    expect(finishedCount).toBe(2);

    // 4c. Throwing startViewTransition falls back synchronously without losing the DOM commit
    const throwingDoc = {
      visibilityState: "visible",
      startViewTransition: () => {
        throw new Error("InvalidStateError");
      },
    };
    const usedOnThrow = runGracefulViewTransition(
      () => {
        commits += 1;
      },
      {
        doc: throwingDoc,
        reducedMotion: false,
        allowInTestMode: true,
        onFinished: () => {
          finishedCount += 1;
        },
      },
    );
    expect(usedOnThrow).toBe(false);
    expect(commits).toBe(3);
    expect(finishedCount).toBe(3);

    // 5. BT-085: Live altitude keystroke input (5 -> 52 -> 528 -> 5280) preserves input focus, ignores NaN, and updates boil cap live
    const rootAlt = document.createElement("div");
    document.body.appendChild(rootAlt);
    const runtimeAlt = bootstrapApp(rootAlt);
    runtimeAlt.uiActions.onSetExperienceLevel("enthusiast");
    runtimeAlt.uiActions.onNavigate("gear");

    const altInput = rootAlt.querySelector<HTMLInputElement>("#bt-sci-altitude");
    expect(altInput).not.toBeNull();
    altInput!.focus();
    expect(document.activeElement).toBe(altInput);

    // Partial NaN input during typing MUST NOT corrupt altitudeFt
    runtimeAlt.uiActions.onSetAltitudeFt(Number.NaN);
    expect(Number.isFinite(runtimeAlt.getUiViewModel().altitudeFt)).toBe(true);

    for (const typed of ["5", "52", "528", "5280"]) {
      altInput!.value = typed;
      runtimeAlt.uiActions.onSetAltitudeFt(Number(typed));
      expect(document.activeElement).toBe(altInput);
      expect(altInput!.value).toBe(typed);
    }
    expect(runtimeAlt.getUiViewModel().altitudeFt).toBe(5280);
    expect(runtimeAlt.getUiViewModel().activeRecipe!.altitudeBoilCapF).toBeLessThanOrEqual(203);
    runtimeAlt.dispose();

    // 6. BT-087: Single-owner real-phone virtual keyboard guard (iOS overlay + Android resizes-content + debounced focusout)
    const indexHtml = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
    expect(indexHtml).toContain("interactive-widget=resizes-content");
    expect(indexHtml).toContain('content="#183628"');
    expect(indexHtml).toContain("background-color:#F6F3EC");

    const vvListeners = new Map<string, Set<() => void>>();
    const mockVv = {
      height: 844,
      offsetTop: 0,
      addEventListener: (ev: string, fn: () => void) => {
        if (!vvListeners.has(ev)) vvListeners.set(ev, new Set());
        vvListeners.get(ev)!.add(fn);
      },
      removeEventListener: (ev: string, fn: () => void) => {
        vvListeners.get(ev)?.delete(fn);
      },
    };
    const origInnerWidth = window.innerWidth;
    const origInnerHeight = window.innerHeight;
    const origVv = window.visualViewport;
    Object.defineProperty(window, "innerWidth", { value: 390, configurable: true, writable: true });
    Object.defineProperty(window, "innerHeight", { value: 844, configurable: true, writable: true });
    Object.defineProperty(window, "visualViewport", { value: mockVv, configurable: true });

    vi.useFakeTimers();
    try {
      const rootKb = document.createElement("div");
      document.body.appendChild(rootKb);
      const runtimeKb = bootstrapApp(rootKb);
      runtimeKb.uiActions.onSetExperienceLevel("enthusiast");
      runtimeKb.uiActions.onNavigate("gear");

      const kbInput = rootKb.querySelector<HTMLInputElement>("#bt-sci-altitude")!;
      const scrollSpy = vi.fn();
      kbInput.scrollIntoView = scrollSpy;
      kbInput.getBoundingClientRect = () =>
        ({ top: 640, bottom: 688, left: 16, right: 340, width: 324, height: 48, x: 16, y: 640, toJSON: () => ({}) }) as DOMRect;
      kbInput.focus();

      // 6a. iOS Safari overlay mode: innerHeight stays 844, visualViewport shrinks 844 -> 524
      mockVv.height = 524;
      for (const fn of vvListeners.get("resize") ?? []) fn();
      await vi.advanceTimersByTimeAsync(160);

      expect(document.documentElement.classList.contains("bt-kb-open")).toBe(true);
      expect(document.documentElement.style.getPropertyValue("--kb-inset")).toBe("320px");
      expect(scrollSpy).toHaveBeenCalledTimes(1);

      // iOS Safari keyboard closes (844 restored) -> bt-kb-open clears cleanly
      mockVv.height = 844;
      for (const fn of vvListeners.get("resize") ?? []) fn();
      expect(document.documentElement.classList.contains("bt-kb-open")).toBe(false);
      expect(document.documentElement.style.getPropertyValue("--kb-inset")).toBe("0px");

      // 6b. Android Chrome `interactive-widget=resizes-content`: BOTH innerHeight AND vv.height shrink 844 -> 524
      Object.defineProperty(window, "innerHeight", { value: 524, configurable: true, writable: true });
      mockVv.height = 524;
      window.dispatchEvent(new Event("resize"));
      for (const fn of vvListeners.get("resize") ?? []) fn();
      await vi.advanceTimersByTimeAsync(160);

      expect(document.documentElement.classList.contains("bt-kb-open")).toBe(true);
      expect(document.documentElement.style.getPropertyValue("--kb-inset")).toBe("0px");
      expect(scrollSpy).toHaveBeenCalledTimes(2);

      // Android keyboard closes (both restore to 844) -> bt-kb-open clears cleanly
      Object.defineProperty(window, "innerHeight", { value: 844, configurable: true, writable: true });
      mockVv.height = 844;
      window.dispatchEvent(new Event("resize"));
      for (const fn of vvListeners.get("resize") ?? []) fn();
      expect(document.documentElement.classList.contains("bt-kb-open")).toBe(false);
      expect(document.documentElement.style.getPropertyValue("--kb-inset")).toBe("0px");

      runtimeKb.dispose();
    } finally {
      vi.useRealTimers();
      Object.defineProperty(window, "innerWidth", { value: origInnerWidth, configurable: true });
      Object.defineProperty(window, "innerHeight", { value: origInnerHeight, configurable: true });
      Object.defineProperty(window, "visualViewport", { value: origVv, configurable: true });
    }
  });

  it("BT-089: forwards all 8 café modifiers + rawExtra losslessly on add/update/clear and highlights Shop (not Brew) on direct #/shop cold-load & hashchange/popstate", () => {
    localStorage.clear();
    sessionStorage.clear();

    // 1. Direct cold-boot on #/shop highlights Shop and NOT Brew
    const prevHash = window.location.hash;
    window.location.hash = "#/shop";
    const rootShop = document.createElement("div");
    document.body.appendChild(rootShop);
    const runtime = bootstrapApp(rootShop);

    try {
      expect(runtime.router.parseHash("#/shop")).toBe("shop");
      expect(runtime.router.parseHash("#/shop?qa=1")).toBe("shop");
      expect(runtime.router.parseHash("#shop")).toBe("shop");
      expect(runtime.router.parseHash("#/shop/")).toBe("shop");
      expect(runtime.router.current()).toBe("shop");
      expect(runtime.getUiViewModel().route).toBe("shop");

      const shopNavBtn = rootShop.querySelector<HTMLButtonElement>('[data-nav-route="shop"]');
      const gearNavBtn = rootShop.querySelector<HTMLButtonElement>('[data-nav-route="gear"]');
      expect(shopNavBtn).not.toBeNull();
      expect(gearNavBtn).not.toBeNull();
      expect(shopNavBtn!.getAttribute("aria-current")).toBe("page");
      expect(shopNavBtn!.classList.contains("is-active")).toBe(true);
      expect(gearNavBtn!.getAttribute("aria-current")).toBe("false");
      expect(gearNavBtn!.classList.contains("is-active")).toBe(false);

      // Navigate to #/gear, then directly mutate hash -> #/shop and fire hashchange
      runtime.uiActions.onNavigate("gear");
      expect(gearNavBtn!.getAttribute("aria-current")).toBe("page");
      expect(shopNavBtn!.getAttribute("aria-current")).toBe("false");

      window.location.hash = "#/shop";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
      expect(runtime.router.current()).toBe("shop");
      expect(shopNavBtn!.getAttribute("aria-current")).toBe("page");
      expect(shopNavBtn!.classList.contains("is-active")).toBe(true);
      expect(gearNavBtn!.getAttribute("aria-current")).toBe("false");
      expect(gearNavBtn!.classList.contains("is-active")).toBe(false);

      // Also verify popstate navigation highlights Shop cleanly
      runtime.uiActions.onNavigate("gear");
      window.history.replaceState(null, "", "#/shop");
      window.dispatchEvent(new PopStateEvent("popstate"));
      expect(runtime.router.current()).toBe("shop");
      expect(shopNavBtn!.getAttribute("aria-current")).toBe("page");
      expect(shopNavBtn!.classList.contains("is-active")).toBe(true);
      expect(gearNavBtn!.getAttribute("aria-current")).toBe("false");
      expect(gearNavBtn!.classList.contains("is-active")).toBe(false);

      // 2. Lossless addShopDrink with all 8 optional café modifiers + unknown rawExtra
      runtime.uiActions.onSaveShopDrink({
        shop: "Sey Coffee",
        city: "Brooklyn",
        region: "NY",
        country: "USA",
        drink: "Latte",
        menuName: "Honey Oat Cortado",
        hotOrIced: "Iced",
        size: "12 oz",
        price: 6.75,
        milk: "Oat",
        extraShots: "1",
        flavor: "Honey",
        caffeine: "Half-Caf",
        iceLevel: "Light Ice",
        serveTemp: "Warm",
        foam: "Light Foam",
        sugarFree: true,
        sweetnessLevel: "Half Sweet",
        sweetener: "Monk Fruit",
        rating: 4.5,
        rawExtra: { bar_seat: "window-3" },
      });

      const created = runtime.getUiViewModel().shopDrinks.find((d) => d.shop === "Sey Coffee");
      expect(created).toBeDefined();
      expect(created!.rawExtra.caffeine).toBe("Half-Caf");
      expect(created!.rawExtra.ice_level).toBe("Light Ice");
      expect(created!.rawExtra.serve_temp).toBe("Warm");
      expect(created!.rawExtra.foam).toBe("Light Foam");
      expect(created!.rawExtra.sugar_free).toBe("yes");
      expect(created!.rawExtra.sweetness_level).toBe("Half Sweet");
      expect(created!.rawExtra.sweetener).toBe("Monk Fruit");
      expect(created!.rawExtra.rating).toBe("4.5");
      expect(created!.rawExtra.bar_seat).toBe("window-3");

      // 3. Export -> re-import v6 JSON round-trip preserves every modifier + 26 canonical columns
      const exportedJson = exportSaveV6Json(runtime.workspace.getWorkspace(), { pretty: false });
      const reimported = importSaveData(exportedJson);
      const reimportedDrink = reimported.shopDrinks.find((d) => d.shop === "Sey Coffee");
      expect(reimportedDrink).toBeDefined();
      expect(reimportedDrink!.rawExtra.caffeine).toBe("Half-Caf");
      expect(reimportedDrink!.rawExtra.ice_level).toBe("Light Ice");
      expect(reimportedDrink!.rawExtra.serve_temp).toBe("Warm");
      expect(reimportedDrink!.rawExtra.foam).toBe("Light Foam");
      expect(reimportedDrink!.rawExtra.sugar_free).toBe("yes");
      expect(reimportedDrink!.rawExtra.sweetness_level).toBe("Half Sweet");
      expect(reimportedDrink!.rawExtra.sweetener).toBe("Monk Fruit");
      expect(reimportedDrink!.rawExtra.rating).toBe("4.5");
      expect(reimportedDrink!.rawExtra.bar_seat).toBe("window-3");

      // 4. updateShopDrink: updates changed modifiers, clears explicitly emptied ones, preserves untouched & unknown rawExtra
      runtime.uiActions.onUpdateShopDrink(created!.row, {
        shop: "Sey Coffee",
        drink: "Latte",
        caffeine: "",
        iceLevel: "No Ice",
        sugarFree: false,
        sweetener: "",
        rating: 5,
      });

      const updated = runtime.getUiViewModel().shopDrinks.find((d) => d.row === created!.row);
      expect(updated).toBeDefined();
      expect(updated!.rawExtra.caffeine).toBeUndefined();
      expect(updated!.rawExtra.ice_level).toBe("No Ice");
      expect(updated!.rawExtra.serve_temp).toBe("Warm");
      expect(updated!.rawExtra.foam).toBe("Light Foam");
      expect(updated!.rawExtra.sugar_free).toBeUndefined();
      expect(updated!.rawExtra.sweetness_level).toBe("Half Sweet");
      expect(updated!.rawExtra.sweetener).toBeUndefined();
      expect(updated!.rawExtra.rating).toBe("5");
      expect(updated!.rawExtra.bar_seat).toBe("window-3");
    } finally {
      runtime.dispose();
      window.location.hash = prevHash;
    }
  });

  it("BT-096: bidirectional Coffee g <-> Water g reactivity works seamlessly in both Ratio-Locked and Independent modes", () => {
    localStorage.clear();
    sessionStorage.clear();

    const root = document.createElement("div");
    document.body.appendChild(root);
    const runtime = bootstrapApp(root);

    try {
      runtime.uiActions.onSelectMethod("v60");
      const baseVm = runtime.getUiViewModel();
      expect(baseVm.ratioLocked).toBe(true);
      const baseRatio = baseVm.activeRecipe!.ratio;

      // 1. Ratio-Locked: editing Coffee g scales Water g, pour steps, bed-depth grind & kettleFill synchronously
      runtime.uiActions.onSetDoseOverride(Number.NaN); // partial typing guard
      runtime.uiActions.onSetDoseOverride(17.3);
      const afterDoseLocked = runtime.getUiViewModel();
      expect(afterDoseLocked.activeRecipe!.doseG).toBe(17.3);
      const expectedWaterAt173 = Number((17.3 * baseRatio).toFixed(1));
      expect(Math.abs(afterDoseLocked.activeRecipe!.waterG - expectedWaterAt173)).toBeLessThanOrEqual(0.5);
      expect(afterDoseLocked.activeRecipe!.steps.at(-1)!.cumulativeWaterG).toBeCloseTo(
        afterDoseLocked.activeRecipe!.waterG,
        0,
      );
      const kettleAt173 = afterDoseLocked.activeRecipe!.kettleFill!.recommendedFillG;

      // 2. Ratio-Locked: editing Water g AFTER setting Coffee g MUST NOT deadlock (clears manualDoseG & scales dose)
      runtime.uiActions.onSetTargetWater(500);
      const afterWaterLocked = runtime.getUiViewModel();
      expect(afterWaterLocked.manualDoseG).toBeNull();
      expect(afterWaterLocked.activeRecipe!.waterG).toBe(500);
      expect(afterWaterLocked.activeRecipe!.doseG).toBeCloseTo(500 / baseRatio, 1);
      expect(afterWaterLocked.activeRecipe!.steps.at(-1)!.cumulativeWaterG).toBe(500);
      expect(afterWaterLocked.activeRecipe!.kettleFill!.recommendedFillG).toBeGreaterThan(kettleAt173);
      // Deeper coffee bed at 500g water shifts grind coarser than at ~277g water
      expect(afterWaterLocked.activeRecipe!.grindUm).toBeGreaterThan(afterDoseLocked.activeRecipe!.grindUm);

      // 3. Independent mode (`ratioLocked = false`): Coffee g keeps Water g fixed & updates ratio live
      runtime.uiActions.onSetTargetWater(290);
      runtime.uiActions.onSetRatioLocked(false);
      expect(runtime.getUiViewModel().ratioLocked).toBe(false);

      runtime.uiActions.onSetDoseOverride(18.5);
      const afterIndepDose = runtime.getUiViewModel();
      expect(afterIndepDose.activeRecipe!.doseG).toBe(18.5);
      expect(Math.abs(afterIndepDose.activeRecipe!.waterG - 290)).toBeLessThanOrEqual(0.2);
      expect(afterIndepDose.activeRecipe!.ratio).toBeCloseTo(290 / 18.5, 1);
      expect(afterIndepDose.manualRatio).toBeCloseTo(290 / 18.5, 1);

      // 4. Independent mode: Water g keeps Coffee g fixed & updates ratio, pour steps & kettleFill live
      const kettleAt290 = afterIndepDose.activeRecipe!.kettleFill!.recommendedFillG;
      runtime.uiActions.onSetTargetWater(310);
      const afterIndepWater = runtime.getUiViewModel();
      expect(afterIndepWater.activeRecipe!.doseG).toBe(18.5);
      expect(Math.abs(afterIndepWater.activeRecipe!.waterG - 310)).toBeLessThanOrEqual(0.2);
      expect(afterIndepWater.activeRecipe!.ratio).toBeCloseTo(310 / 18.5, 1);
      expect(afterIndepWater.activeRecipe!.steps.at(-1)!.cumulativeWaterG).toBeCloseTo(310, 0);
      expect(afterIndepWater.activeRecipe!.kettleFill!.recommendedFillG).toBeGreaterThan(kettleAt290);

      // 5. Re-locking ratio works cleanly
      runtime.uiActions.onSetRatioLocked(true);
      expect(runtime.getUiViewModel().ratioLocked).toBe(true);
      runtime.uiActions.onSetTargetWater(250);
      expect(runtime.getUiViewModel().manualDoseG).toBeNull();
      expect(runtime.getUiViewModel().activeRecipe!.waterG).toBe(250);
    } finally {
      runtime.dispose();
    }
  });

  it("Milestone 4 E2E Torture (BT-090, BT-091, BT-096): live bean switching on #/brew & #/dial-in, edit-mode AI enrichment preserving id/coffeeId/createdAt/tastings, and full KettleFillPrediction method matrix", () => {
    localStorage.clear();
    sessionStorage.clear();

    const root = document.createElement("div");
    document.body.appendChild(root);
    const runtime = bootstrapApp(root);

    try {
      const lightGeisha = {
        id: "bt-m4-geisha",
        coffeeId: "bt-m4-geisha",
        roaster: "La Cabra",
        name: "Finca Hartmann Geisha",
        origin: "Panama",
        species: "arabica" as const,
        blend: false,
        roastLevel: "light" as const,
        process: "washed" as const,
        decaf: false,
        elevationClass: "very_high" as const,
        elevationM: 2050,
        bagNotes: ["Jasmine", "Bergamot", "White Peach"],
        createdAt: "2026-01-10T09:00:00.000Z",
      };
      const darkBrazil = {
        id: "bt-m4-brazil",
        coffeeId: "bt-m4-brazil",
        roaster: "Stumptown",
        name: "Hair Bender Reserve",
        origin: "Brazil",
        species: "arabica" as const,
        blend: true,
        roastLevel: "dark" as const,
        process: "natural" as const,
        decaf: false,
        elevationClass: "low" as const,
        elevationM: 1100,
        bagNotes: ["Dark Chocolate", "Toffee", "Roasted Hazelnut"],
        createdAt: "2026-01-12T10:30:00.000Z",
      };

      runtime.uiActions.onSaveCoffee(lightGeisha, false);
      runtime.uiActions.onSaveCoffee(darkBrazil, false);
      runtime.uiActions.onSelectCoffee(lightGeisha.id);
      runtime.uiActions.onSelectMethod("v60");

      // 1. BT-091: Live bean switching directly on #/brew updates activeRecipe, kettleFill & timer plan without leaving #/brew
      runtime.uiActions.onNavigate("brew");
      expect(runtime.getUiViewModel().route).toBe("brew");
      const geishaBrewVm = runtime.getUiViewModel();
      const geishaTempF = geishaBrewVm.activeRecipe!.tempF;
      expect(geishaBrewVm.activeRecipe!.kettleFill).not.toBeNull();
      expect(geishaBrewVm.scene3d.roastLevel).toBe("light");

      runtime.uiActions.onSelectCoffee(darkBrazil.id);
      const brazilBrewVm = runtime.getUiViewModel();
      expect(brazilBrewVm.route).toBe("brew");
      expect(brazilBrewVm.activeCoffeeId).toBe(darkBrazil.id);
      expect(brazilBrewVm.activeRecipe!.tempF).toBeLessThan(geishaTempF);
      expect(brazilBrewVm.activeRecipe!.kettleFill).not.toBeNull();
      expect(brazilBrewVm.scene3d.roastLevel).toBe("dark");
      expect(runtime.timer.getSnapshot().totalWaterG).toBeCloseTo(brazilBrewVm.activeRecipe!.waterG, 0);

      // 2. BT-091: Live bean switching directly on #/dial-in recomputes recipe & clears unattached symptom cleanly
      runtime.uiActions.onNavigate("dial-in");
      runtime.uiActions.onSelectDialInSymptom("sour");
      expect(runtime.getUiViewModel().dialInAdvice).not.toBeNull();

      runtime.uiActions.onSelectCoffee(lightGeisha.id);
      const switchedDialVm = runtime.getUiViewModel();
      expect(switchedDialVm.route).toBe("dial-in");
      expect(switchedDialVm.activeCoffeeId).toBe(lightGeisha.id);
      expect(switchedDialVm.activeRecipe!.tempF).toBe(geishaTempF);
      expect(switchedDialVm.selectedSymptom).toBe("");
      expect(switchedDialVm.dialInAdvice).toBeNull();

      // 3. BT-090: Edit-Mode AI enrichment preserves id, coffeeId, createdAt & linked tasting history with ZERO duplicate bags
      runtime.uiActions.onSaveTasting({
        scoreKind: "quick",
        coffeeId: lightGeisha.id,
        ratingStars: 4.5,
        makeAgain: "yes",
        quickAreas: { taste: "good", acidity: "good", sweetness: "good" },
        flavorsLiked: ["Jasmine", "Bergamot"],
        flavorsNotLiked: [],
        symptom: "great",
        generalNotes: "Crisp floral clarity.",
      });
      const countBeforeEdit = runtime.getUiViewModel().coffees.length;
      const tastingsBeforeEdit = runtime.getUiViewModel().tastings.filter(
        (t) => t.coffeeId === lightGeisha.coffeeId,
      ).length;
      expect(tastingsBeforeEdit).toBe(1);

      const aiEnrichReply = [
        "Roaster: La Cabra",
        "Coffee Name: Finca Hartmann Geisha",
        "Origin: Panama (Boquete)",
        "Varietal: Gesha",
        "Process: Washed",
        "Roast Level: Light",
        "Elevation: 2120 m",
        "Tasting Notes: Jasmine, Bergamot, Honey, White Peach",
      ].join("\n");
      const parsed = runtime.uiActions.onParseAiReply(aiEnrichReply);
      expect(parsed.parsedFields.length).toBeGreaterThanOrEqual(4);

      const existingBeforeEdit = runtime.getUiViewModel().coffees.find((c) => c.id === lightGeisha.id)!;
      runtime.uiActions.onUpdateCoffee({
        ...existingBeforeEdit,
        origin: parsed.bag.origin || "Panama (Boquete)",
        varietal: parsed.bag.varietal || "Gesha",
        elevationM: parsed.bag.elevationM ?? 2120,
        bagNotes: parsed.bag.bagNotes?.length ? parsed.bag.bagNotes : ["Jasmine", "Bergamot", "Honey"],
        createdAt: "2099-01-01T00:00:00.000Z", // attempt to clobber createdAt MUST be ignored!
      });

      const afterEditVm = runtime.getUiViewModel();
      expect(afterEditVm.coffees.length).toBe(countBeforeEdit);
      const enriched = afterEditVm.coffees.find((c) => c.id === lightGeisha.id);
      expect(enriched).toBeDefined();
      expect(enriched!.id).toBe(lightGeisha.id);
      expect(enriched!.coffeeId).toBe(lightGeisha.coffeeId);
      expect(enriched!.createdAt).toBe("2026-01-10T09:00:00.000Z");
      expect(enriched!.origin).toContain("Panama");
      expect(enriched!.elevationM).toBe(2120);
      expect(afterEditVm.tastings.filter((t) => t.coffeeId === lightGeisha.coffeeId).length).toBe(1);
      expect(afterEditVm.dialInTrail.length).toBe(1);

      // 4. BT-096: KettleFillPrediction applicability matrix (Kettle-poured vs strict null non-kettle/cold methods)
      for (const kettleMethod of ["v60", "chemex", "aeropress"] as const) {
        runtime.uiActions.onSelectMethod(kettleMethod);
        const rec = runtime.getUiViewModel().activeRecipe!;
        expect(rec.kettleFill).not.toBeNull();
        expect(rec.kettleFill!.applicable).toBe(true);
        expect(rec.kettleFill!.recommendedFillG).toBeGreaterThan(rec.hotWaterG);
      }

      for (const nonKettleMethod of ["cold", "espresso", "drip", "moka", "turkish", "siphon"] as const) {
        runtime.uiActions.onSelectMethod(nonKettleMethod);
        expect(runtime.getUiViewModel().activeRecipe!.kettleFill).toBeNull();
      }

      // Live KettleFillPrediction reaction to 17.3g Ratio-Locked and Independent gram edits
      runtime.uiActions.onSelectMethod("v60");
      runtime.uiActions.onSetRatioLocked(true);
      runtime.uiActions.onSetDoseOverride(17.3);
      const kfLocked = runtime.getUiViewModel().activeRecipe!.kettleFill!;
      expect(kfLocked).not.toBeNull();
      expect(kfLocked.pourWaterG).toBeCloseTo(runtime.getUiViewModel().activeRecipe!.hotWaterG, 1);

      runtime.uiActions.onSetRatioLocked(false);
      runtime.uiActions.onSetDoseOverride(18.5);
      const kfIndepDose = runtime.getUiViewModel().activeRecipe!.kettleFill!;
      expect(kfIndepDose.recommendedFillG).toBeGreaterThan(runtime.getUiViewModel().activeRecipe!.hotWaterG);

      runtime.uiActions.onSetTargetWater(310);
      const kfIndepWater = runtime.getUiViewModel().activeRecipe!.kettleFill!;
      expect(kfIndepWater.pourWaterG).toBeCloseTo(310, 0);
      expect(kfIndepWater.recommendedFillG).toBeGreaterThan(kfIndepDose.recommendedFillG);
    } finally {
      runtime.dispose();
    }
  });

  it("S7-M4-PLATFORM-POLISH: Escape closes Settings & CoffeePickerDropdown, aria-current tracks all sub-routes, prefers-reduced-motion skips View Transitions synchronously, and prepTip surfaces at idle 00:00", () => {
    localStorage.clear();
    sessionStorage.clear();

    // 1. prepTip idle cue support in createDefaultBrewPlan & createPlanFromRecipe without breaking snapshot shape
    const prepText = "Rinse paper filter with hot water before dosing.";
    const defaultWithPrep = createDefaultBrewPlan("v60", "standard", "light", prepText);
    const prepTimer = createBrewTimer({ initialPlan: defaultWithPrep, tickIntervalMs: 10_000 });
    expect(prepTimer.getSnapshot().status).toBe("idle");
    expect(prepTimer.getSnapshot().elapsedS).toBe(0);
    expect(prepTimer.getSnapshot().prepTip).toBe(prepText);
    expect(prepTimer.getSnapshot().scene3d.beanjaminLine).toBe(prepText);

    // Once pouring starts, active step instruction takes over cleanly
    prepTimer.start();
    expect(prepTimer.getSnapshot().status).toBe("running");
    expect(prepTimer.getSnapshot().scene3d.beanjaminLine).not.toBe(prepText);
    prepTimer.dispose();

    // Recipe-level prepTip flows through createPlanFromRecipe cleanly
    const sampleRecipe = synthesizeBrewRecipe({
      coffee: {
        id: "bt-prep-bag",
        coffeeId: "bt-prep-bag",
        roaster: "Onyx",
        name: "Geometry",
        origin: "Ethiopia",
        species: "arabica",
        blend: true,
        roastLevel: "light",
        process: "washed",
        decaf: false,
        elevationClass: "high",
        bagNotes: ["Bergamot", "Peach"],
      },
      methodId: "v60",
      techniqueId: "standard",
      grinderId: "timemore-s3",
    });
    const planFromRecipeWithPrep = createPlanFromRecipe(
      { ...sampleRecipe, prepTip: prepText },
      "light",
    );
    const recipePrepTimer = createBrewTimer({ initialPlan: planFromRecipeWithPrep, tickIntervalMs: 10_000 });
    expect(recipePrepTimer.getSnapshot().scene3d.beanjaminLine).toBe(prepText);
    expect(recipePrepTimer.getSnapshot().prepTip).toBe(prepText);
    recipePrepTimer.dispose();

    // 2. prefers-reduced-motion: reduce skips View Transitions synchronously + Escape closes Settings & CoffeePickerDropdown + aria-current tracks all routes
    const origMatchMedia = window.matchMedia;
    const origStartVt = (document as unknown as { startViewTransition?: unknown }).startViewTransition;
    const startVtSpy = vi.fn((cb: () => void) => {
      cb();
      return { ready: Promise.resolve(), updateCallbackDone: Promise.resolve(), finished: Promise.resolve() };
    });

    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: query.includes("prefers-reduced-motion"),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      writable: true,
      value: startVtSpy,
    });

    const prevHash = window.location.hash;
    window.location.hash = "#/home";
    const root = document.createElement("div");
    document.body.appendChild(root);
    const runtime = bootstrapApp(root);

    try {
      // 2a. Escape closes Settings drawer and restores focus to trigger
      const settingsBtn = root.querySelector<HTMLButtonElement>("[data-open-settings]")!;
      const settingsDrawer = root.querySelector<HTMLElement>(".bt-settings-drawer")!;
      expect(settingsBtn).not.toBeNull();
      expect(settingsDrawer.classList.contains("kp-hidden")).toBe(true);

      settingsBtn.click();
      expect(settingsBtn.getAttribute("aria-expanded")).toBe("true");
      expect(settingsDrawer.classList.contains("kp-hidden")).toBe(false);

      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(settingsBtn.getAttribute("aria-expanded")).toBe("false");
      expect(settingsDrawer.classList.contains("kp-hidden")).toBe(true);
      expect(document.activeElement).toBe(settingsBtn);

      // 2b. aria-current="page" tracks EVERY sub-route across 5-tab .bt-nav + single Topbar Lab while reduced-motion skips View Transitions
      const expectedHighlights: ReadonlyArray<{
        route: "shelf" | "gear" | "shop" | "cupping" | "dial-in" | "lab" | "brew" | "entry" | "home";
        nav: string | null;
      }> = [
        { route: "shelf", nav: "shelf" },
        { route: "entry", nav: "shelf" },
        { route: "gear", nav: "gear" },
        { route: "brew", nav: "gear" },
        { route: "shop", nav: "shop" },
        { route: "cupping", nav: "cupping" },
        { route: "dial-in", nav: "cupping" },
        { route: "lab", nav: null },
        { route: "home", nav: "home" },
      ];
      const topbarLabBtn = root.querySelector<HTMLButtonElement>("[data-open-lab]")!;
      expect(topbarLabBtn).not.toBeNull();
      for (const { route, nav } of expectedHighlights) {
        runtime.uiActions.onNavigate(route);
        const navButtons = [...root.querySelectorAll<HTMLButtonElement>("[data-nav-route]")];
        expect(navButtons.length).toBe(5);
        for (const btn of navButtons) {
          const shouldBeActive = nav !== null && btn.dataset.navRoute === nav;
          expect(btn.getAttribute("aria-current")).toBe(shouldBeActive ? "page" : "false");
          expect(btn.classList.contains("is-active")).toBe(shouldBeActive);
        }
        expect(topbarLabBtn.getAttribute("aria-current")).toBe(route === "lab" ? "page" : "false");
        expect(topbarLabBtn.classList.contains("is-active")).toBe(route === "lab");
      }
      // Reduced motion MUST have bypassed document.startViewTransition synchronously on every route hop!
      expect(startVtSpy).not.toHaveBeenCalled();

      // 2c. Escape closes open CoffeePickerDropdown on #/gear and restores focus to trigger
      runtime.uiActions.onSaveCoffee(
        {
          id: "bt-a11y-bag",
          coffeeId: "bt-a11y-bag",
          roaster: "Onyx",
          name: "Geometry",
          origin: "Ethiopia",
          species: "arabica",
          blend: true,
          roastLevel: "light",
          process: "washed",
          decaf: false,
          elevationClass: "high",
          bagNotes: ["Bergamot", "Peach"],
        },
        false,
      );
      runtime.uiActions.onNavigate("gear");
      const pickerToggle = root.querySelector<HTMLButtonElement>('[data-screen="gear"] [data-cp-toggle]')!;
      expect(pickerToggle).not.toBeNull();
      expect(pickerToggle.getAttribute("aria-expanded")).toBe("false");

      pickerToggle.click();
      expect(pickerToggle.getAttribute("aria-expanded")).toBe("true");

      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(pickerToggle.getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(pickerToggle);
    } finally {
      runtime.dispose();
      window.location.hash = prevHash;
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        writable: true,
        value: origMatchMedia,
      });
      if (origStartVt === undefined) {
        delete (document as unknown as { startViewTransition?: unknown }).startViewTransition;
      } else {
        Object.defineProperty(document, "startViewTransition", {
          configurable: true,
          writable: true,
          value: origStartVt,
        });
      }
    }
  });

  it("S7-M4-CONTRAST-AND-STATE-AUDIT: self-heals corrupt sessionMeta/prefs/storage JSON with 0 exceptions while preserving 100% of user CSV coffee records, and cleanly handles dirty-save mid-brew reloads", () => {
    localStorage.clear();
    sessionStorage.clear();

    // 1. Seed a real workspace with saved coffee + tasting CSV, then corrupt sessionMeta & prefs JSON inside localStorage
    const seedRoot = document.createElement("div");
    document.body.appendChild(seedRoot);
    const seedRuntime = bootstrapApp(seedRoot);
    seedRuntime.uiActions.onSaveCoffee(
      {
        id: "bt-resilient-bean",
        coffeeId: "bt-resilient-bean",
        roaster: "Heart Roasters",
        name: "Stereo Blend",
        origin: "Ethiopia, Colombia",
        species: "arabica",
        blend: true,
        roastLevel: "medium",
        process: "washed",
        decaf: false,
        elevationClass: "high",
        bagNotes: ["Milk Chocolate", "Honeycrisp"],
      },
      false,
    );
    seedRuntime.uiActions.onSaveTasting({
      scoreKind: "quick",
      coffeeId: "bt-resilient-bean",
      ratingStars: 5,
      makeAgain: "yes",
      quickAreas: { taste: "good", sweetness: "good", acidity: "good" },
      flavorsLiked: ["Milk Chocolate"],
      flavorsNotLiked: [],
      symptom: "great",
      generalNotes: "Balanced and syrupy.",
    });
    seedRuntime.dispose();

    const rawStored = localStorage.getItem("beantelligence:workspace:v6");
    expect(rawStored).toBeTruthy();

    // 1a. Corrupt JSON strings inside sessionMeta AND prefs-mirror while leaving history CSV intact
    const parsedCorrupt = JSON.parse(rawStored!) as {
      data?: Record<string, string | null>;
      extra?: Record<string, string | null>;
    };
    const corruptA = structuredClone(parsedCorrupt);
    if (corruptA.data) corruptA.data["brew-and-cup-prefs-mirror-v1"] = "{BROKEN_PREFS_JSON!!!";
    corruptA.extra = {
      ...corruptA.extra,
      "beantelligence-session-v1": "{BROKEN_SESSION_META_JSON!!!",
    };
    localStorage.setItem("beantelligence:workspace:v6", JSON.stringify(corruptA));

    const rootA = document.createElement("div");
    document.body.appendChild(rootA);
    let runtimeA: ReturnType<typeof bootstrapApp> | null = null;
    expect(() => {
      runtimeA = bootstrapApp(rootA);
    }).not.toThrow();
    expect(runtimeA!.getUiViewModel().coffees.some((c) => c.name === "Stereo Blend")).toBe(true);
    expect(runtimeA!.getUiViewModel().tastings.length).toBe(1);
    expect(runtimeA!.getUiViewModel().activeRecipe).not.toBeNull();
    runtimeA!.dispose();

    // 1b. Structurally valid JSON but hostile/corrupt enum & numeric types in sessionMeta
    const corruptB = structuredClone(parsedCorrupt);
    corruptB.extra = {
      ...corruptB.extra,
      "beantelligence-session-v1": JSON.stringify({
        activeMethodId: "alien_warp_brewer",
        activeTechniqueId: "zero_g_pour",
        targetWaterG: "not-a-number",
        manualRatio: "invalid",
        ratioLocked: "yes",
      }),
    };
    localStorage.setItem("beantelligence:workspace:v6", JSON.stringify(corruptB));

    const rootB = document.createElement("div");
    document.body.appendChild(rootB);
    let runtimeB: ReturnType<typeof bootstrapApp> | null = null;
    expect(() => {
      runtimeB = bootstrapApp(rootB);
    }).not.toThrow();
    expect(runtimeB!.getUiViewModel().activeMethodId).toBe("v60");
    expect(runtimeB!.getUiViewModel().ratioLocked).toBe(true);
    expect(runtimeB!.getUiViewModel().coffees.some((c) => c.name === "Stereo Blend")).toBe(true);
    expect(runtimeB!.getUiViewModel().tastings.length).toBe(1);

    // 2. Dirty-save mid-brew reload: active running timer on #/brew reloads cleanly into idle 00:00 (waterLevel01 === 0)
    runtimeB!.uiActions.onSelectMethod("chemex");
    runtimeB!.uiActions.onNavigate("brew");
    runtimeB!.uiActions.onTimerToggle();
    expect(runtimeB!.getUiViewModel().timer.running).toBe(true);
    runtimeB!.dispose();

    const prevHash = window.location.hash;
    window.location.hash = "#/home";
    const rootReload = document.createElement("div");
    document.body.appendChild(rootReload);
    const runtimeReload = bootstrapApp(rootReload);
    try {
      expect(runtimeReload.getUiViewModel().route).toBe("home");
      expect(runtimeReload.getUiViewModel().activeMethodId).toBe("chemex");
      expect(runtimeReload.getUiViewModel().timer.running).toBe(false);
      expect(runtimeReload.getUiViewModel().timer.elapsedS).toBe(0);
      expect(runtimeReload.getUiViewModel().scene3d.waterLevel01).toBe(0);
      expect(runtimeReload.getUiViewModel().coffees.some((c) => c.name === "Stereo Blend")).toBe(true);
    } finally {
      runtimeReload.dispose();
      window.location.hash = prevHash;
    }

    // 3. Completely truncated garbage in top-level workspace key boots gracefully with 0 uncaught exceptions
    localStorage.setItem("beantelligence:workspace:v6", "<<<CORRUPT_TRUNCATED_BYTES");
    const rootGarbage = document.createElement("div");
    document.body.appendChild(rootGarbage);
    let runtimeGarbage: ReturnType<typeof bootstrapApp> | null = null;
    expect(() => {
      runtimeGarbage = bootstrapApp(rootGarbage);
    }).not.toThrow();
    expect(runtimeGarbage!.getUiViewModel().activeRecipe).not.toBeNull();
    runtimeGarbage!.dispose();
  });

  it("S7-M4-DRAWER-SCROLLLOCK-AUDIT: every overlay/drawer opens and closes cleanly with 0 stuck backdrops, 0 orphaned shell classes, and 0 listener leaks on dispose", () => {
    localStorage.clear();
    sessionStorage.clear();

    const docAdds = new Map<string, Set<EventListenerOrEventListenerObject>>();
    const winAdds = new Map<string, Set<EventListenerOrEventListenerObject>>();
    const origDocAdd = document.addEventListener.bind(document);
    const origDocRemove = document.removeEventListener.bind(document);
    const origWinAdd = window.addEventListener.bind(window);
    const origWinRemove = window.removeEventListener.bind(window);

    const docAddSpy = vi.spyOn(document, "addEventListener").mockImplementation((type, listener, opts) => {
      if (listener) {
        if (!docAdds.has(type)) docAdds.set(type, new Set());
        docAdds.get(type)!.add(listener);
      }
      origDocAdd(type, listener, opts);
    });
    const docRemoveSpy = vi.spyOn(document, "removeEventListener").mockImplementation((type, listener, opts) => {
      if (listener) docAdds.get(type)?.delete(listener);
      origDocRemove(type, listener, opts);
    });
    const winAddSpy = vi.spyOn(window, "addEventListener").mockImplementation((type, listener, opts) => {
      if (listener) {
        if (!winAdds.has(type)) winAdds.set(type, new Set());
        winAdds.get(type)!.add(listener);
      }
      origWinAdd(type, listener, opts);
    });
    const winRemoveSpy = vi.spyOn(window, "removeEventListener").mockImplementation((type, listener, opts) => {
      if (listener) winAdds.get(type)?.delete(listener);
      origWinRemove(type, listener, opts);
    });

    const root = document.createElement("div");
    document.body.appendChild(root);
    const runtime = bootstrapApp(root);

    try {
      // Seed 1 coffee so CoffeePickerDropdown switch & action sheets activate cleanly
      runtime.uiActions.onSaveCoffee(
        {
          id: "bt-drawer-bean",
          coffeeId: "bt-drawer-bean",
          roaster: "La Cabra",
          name: "Potosi Sidra",
          origin: "Colombia",
          species: "arabica",
          blend: false,
          roastLevel: "light",
          process: "washed",
          decaf: false,
          elevationClass: "high",
          bagNotes: ["Jasmine", "Red Currant"],
        },
        false,
      );

      const shellEl = root.querySelector<HTMLElement>(".bt-app")!;
      const settingsBtn = root.querySelector<HTMLButtonElement>("[data-open-settings]")!;
      const settingsCloseBtn = root.querySelector<HTMLButtonElement>("[data-close-settings]")!;
      const settingsBackdrop = root.querySelector<HTMLElement>(".bt-drawer-backdrop")!;
      const settingsDrawer = root.querySelector<HTMLElement>(".bt-settings-drawer")!;

      // 1. Settings drawer: click close, backdrop close, AND Escape close
      settingsBtn.click();
      expect(shellEl.classList.contains("bt-app--drawer-open")).toBe(true);
      expect(settingsDrawer.classList.contains("kp-hidden")).toBe(false);
      expect(settingsBackdrop.classList.contains("kp-hidden")).toBe(false);
      settingsCloseBtn.click();
      expect(shellEl.classList.contains("bt-app--drawer-open")).toBe(false);
      expect(settingsDrawer.classList.contains("kp-hidden")).toBe(true);
      expect(settingsBackdrop.classList.contains("kp-hidden")).toBe(true);

      settingsBtn.click();
      settingsBackdrop.click();
      expect(shellEl.classList.contains("bt-app--drawer-open")).toBe(false);
      expect(settingsBackdrop.classList.contains("kp-hidden")).toBe(true);

      settingsBtn.click();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(shellEl.classList.contains("bt-app--drawer-open")).toBe(false);
      expect(settingsDrawer.classList.contains("kp-hidden")).toBe(true);
      expect(settingsBackdrop.classList.contains("kp-hidden")).toBe(true);

      // 2. CoffeePickerDropdown switch sheet & overflow action sheet on #/gear
      runtime.uiActions.onNavigate("gear");
      const gearEl = root.querySelector<HTMLElement>('[data-screen="gear"]')!;
      const cpToggle = gearEl.querySelector<HTMLButtonElement>("[data-cp-toggle]")!;
      const cpMore = gearEl.querySelector<HTMLButtonElement>("[data-cp-more]")!;
      const cpBackdrop = gearEl.querySelector<HTMLElement>("[data-cp-backdrop]")!;

      cpToggle.click();
      expect(cpToggle.getAttribute("aria-expanded")).toBe("true");
      expect(cpBackdrop.classList.contains("kp-hidden")).toBe(false);
      cpBackdrop.click();
      expect(cpToggle.getAttribute("aria-expanded")).toBe("false");
      expect(cpBackdrop.classList.contains("kp-hidden")).toBe(true);

      cpMore.click();
      expect(cpMore.getAttribute("aria-expanded")).toBe("true");
      expect(cpBackdrop.classList.contains("kp-hidden")).toBe(false);
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(cpMore.getAttribute("aria-expanded")).toBe("false");
      expect(cpBackdrop.classList.contains("kp-hidden")).toBe(true);

      // 3. #/entry AI Prompt Preview & Lab Specs drawers
      runtime.uiActions.onNavigate("entry");
      const entryEl = root.querySelector<HTMLElement>('[data-screen="entry"]')!;
      const aiPreviewBtn = entryEl.querySelector<HTMLButtonElement>("[data-ai-preview-toggle]")!;
      const labDrawerBtn = entryEl.querySelector<HTMLButtonElement>("[data-lab-drawer-btn]")!;
      const labDrawerEl = entryEl.querySelector<HTMLElement>("[data-lab-drawer]")!;

      aiPreviewBtn.click();
      expect(aiPreviewBtn.getAttribute("aria-expanded")).toBe("true");
      aiPreviewBtn.click();
      expect(aiPreviewBtn.getAttribute("aria-expanded")).toBe("false");

      const bagPreviewEl = entryEl.querySelector<HTMLElement>("[data-bag-preview]");
      labDrawerBtn.click();
      expect(labDrawerBtn.getAttribute("aria-expanded")).toBe("true");
      expect(bagPreviewEl?.classList.contains("is-flipped") || !labDrawerEl.classList.contains("kp-hidden")).toBe(true);
      labDrawerBtn.click();
      expect(labDrawerBtn.getAttribute("aria-expanded")).toBe("false");
      if (bagPreviewEl) {
        expect(bagPreviewEl.classList.contains("is-flipped")).toBe(false);
      }

      // 4. #/shop Extras & Location drawers
      runtime.uiActions.onNavigate("shop");
      const shopEl = root.querySelector<HTMLElement>('[data-screen="shop"]')!;
      const shopExtrasBtn = shopEl.querySelector<HTMLButtonElement>("[data-shop-extras-toggle]")!;
      const shopExtrasBody = shopEl.querySelector<HTMLElement>("[data-shop-extras-body]")!;
      const shopLocBtn = shopEl.querySelector<HTMLButtonElement>("[data-shop-loc-toggle]")!;
      const shopLocFields = shopEl.querySelector<HTMLElement>("[data-shop-loc-fields]")!;

      shopExtrasBtn.click();
      expect(shopExtrasBtn.getAttribute("aria-expanded")).toBe("true");
      expect(shopExtrasBody.classList.contains("kp-hidden")).toBe(false);

      shopLocBtn.click();
      expect(shopLocBtn.getAttribute("aria-expanded")).toBe("true");
      expect(shopLocFields.classList.contains("kp-hidden")).toBe(false);

      shopLocBtn.click();
      shopExtrasBtn.click();
      expect(shopLocFields.classList.contains("kp-hidden")).toBe(true);
      expect(shopExtrasBody.classList.contains("kp-hidden")).toBe(true);

      // 5. #/brew Why These Numbers & Physics SCA Chart drawers
      runtime.uiActions.onNavigate("brew");
      const brewEl = root.querySelector<HTMLElement>('[data-screen="brew"]')!;
      const whyBtn = brewEl.querySelector<HTMLButtonElement>("[data-why-toggle]")!;
      const whyBody = brewEl.querySelector<HTMLElement>("[data-why-body]")!;
      const scaChartWrap = brewEl.querySelector<HTMLElement>(".bt-sca-chart-wrap")!;
      const physicsBtn = scaChartWrap.previousElementSibling as HTMLButtonElement | null;

      whyBtn.click();
      expect(whyBtn.getAttribute("aria-expanded")).toBe("true");
      expect(whyBody.classList.contains("kp-hidden")).toBe(false);
      whyBtn.click();
      expect(whyBtn.getAttribute("aria-expanded")).toBe("false");
      expect(whyBody.classList.contains("kp-hidden")).toBe(true);

      expect(physicsBtn).not.toBeNull();
      physicsBtn!.click();
      expect(physicsBtn!.getAttribute("aria-expanded")).toBe("true");
      expect(scaChartWrap.classList.contains("kp-hidden")).toBe(false);
      physicsBtn!.click();
      expect(physicsBtn!.getAttribute("aria-expanded")).toBe("false");
      expect(scaChartWrap.classList.contains("kp-hidden")).toBe(true);
    } finally {
      runtime.dispose();
      docAddSpy.mockRestore();
      docRemoveSpy.mockRestore();
      winAddSpy.mockRestore();
      winRemoveSpy.mockRestore();
    }

    // 6. Zero orphaned root classes and zero leaked document/window listeners after dispose()!
    expect(document.documentElement.classList.contains("bt-kb-open")).toBe(false);
    expect(root.querySelector(".bt-app--drawer-open")).toBeNull();
    const leakedDoc = [...docAdds.entries()].filter(([, set]) => set.size > 0).map(([k, s]) => `${k}(${s.size})`);
    const leakedWin = [...winAdds.entries()].filter(([, set]) => set.size > 0).map(([k, s]) => `${k}(${s.size})`);
    expect(leakedDoc).toEqual([]);
    expect(leakedWin).toEqual([]);
  });

  it("S7-M4-AUDIO-AND-PWA-CACHE-AUDIT: checkForAppUpdate uses no-store, avoids blind reload when up-to-date, flushes SW/CacheStorage while preserving 100% of localStorage, and 50-step audio stress disconnects 100% of nodes cleanly", async () => {
    localStorage.clear();
    sessionStorage.clear();

    // 1. Seed user coffee & shop save keys into localStorage before update checks
    const sentinelWorkspace = '{"schema":"beantelligence-save-v6","coffees":[{"id":"c1","name":"Saved Bean"}]}';
    const sentinelShops = 'row,shop,drink\r\nhome,,,\r\nd1,Verve,Cortado';
    localStorage.setItem("beantelligence:workspace:v6", sentinelWorkspace);
    localStorage.setItem("brew-and-cup-shops-v1", sentinelShops);

    const deletedCaches: string[] = [];
    let swUnregistered = 0;
    const origCaches = globalThis.caches;
    const origSwDesc = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");
    const mockCaches = {
      keys: vi.fn(async () => ["beantelligence-static-v1", "beantelligence-runtime-v1"]),
      delete: vi.fn(async (name: string) => {
        deletedCaches.push(name);
        return true;
      }),
    };
    Object.defineProperty(globalThis, "caches", { configurable: true, writable: true, value: mockCaches });
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistrations: vi.fn(async () => [
          {
            unregister: vi.fn(async () => {
              swUnregistered += 1;
              return true;
            }),
          },
        ]),
      },
    });

    try {
      const currentBuildId = getCurrentBuildId();
      const fetchCalls: Array<{ input: RequestInfo | URL; init?: RequestInit }> = [];

      // 1a. Up-to-date check: MUST pass cache: "no-store", MUST NOT flush caches/SW, MUST preserve localStorage
      const upToDateRes = await checkForAppUpdate((async (input: RequestInfo | URL, init?: RequestInit) => {
        fetchCalls.push({ input, init });
        return {
          ok: true,
          json: async () => ({ version: "2.0.0-alpha.1", buildId: currentBuildId, builtAt: "2026-12-31T00:00:00Z" }),
        } as Response;
      }) as typeof fetch);

      expect(upToDateRes.status).toBe("up-to-date");
      expect(fetchCalls[0]?.init?.cache).toBe("no-store");
      expect(String(fetchCalls[0]?.input)).toContain("./version.json");
      expect(deletedCaches).toEqual([]);
      expect(swUnregistered).toBe(0);
      expect(localStorage.getItem("beantelligence:workspace:v6")).toBe(sentinelWorkspace);
      expect(localStorage.getItem("brew-and-cup-shops-v1")).toBe(sentinelShops);

      // 1b. Update-available check: flushes CacheStorage & SW registrations while preserving 100% of localStorage!
      const updateRes = await checkForAppUpdate((async (input: RequestInfo | URL, init?: RequestInit) => {
        fetchCalls.push({ input, init });
        return {
          ok: true,
          json: async () => ({ version: "2.0.0-alpha.2", buildId: `${currentBuildId}-next`, builtAt: "2026-12-31T01:00:00Z" }),
        } as Response;
      }) as typeof fetch);

      expect(updateRes.status).toBe("update-available");
      expect(fetchCalls[1]?.init?.cache).toBe("no-store");
      expect(deletedCaches).toEqual(["beantelligence-static-v1", "beantelligence-runtime-v1"]);
      expect(swUnregistered).toBe(1);
      expect(localStorage.getItem("beantelligence:workspace:v6")).toBe(sentinelWorkspace);
      expect(localStorage.getItem("brew-and-cup-shops-v1")).toBe(sentinelShops);
    } finally {
      Object.defineProperty(globalThis, "caches", { configurable: true, writable: true, value: origCaches });
      if (origSwDesc) {
        Object.defineProperty(navigator, "serviceWorker", origSwDesc);
      } else {
        delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
      }
    }

    // 2. 50-Step Rapid Audio & Timer Stress Test: suspended AudioContext, onended node cleanup, unavailable fallback, strict off silence
    const origAudioCtx = window.AudioContext;
    const createdOscs: Array<{ onended: (() => void) | null; disconnected: boolean }> = [];
    const createdGains: Array<{ disconnected: boolean }> = [];
    const createdFilters: Array<{ disconnected: boolean }> = [];

    class StressMockAudioContext {
      state: AudioContextState = "suspended";
      currentTime = 0;
      destination = {} as AudioDestinationNode;
      resume = vi.fn(() => Promise.reject(new Error("Autoplay blocked")));
      close = vi.fn(() => {
        this.state = "closed";
        return Promise.resolve();
      });
      createGain() {
        const g = {
          disconnected: false,
          gain: {
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
          disconnect: vi.fn(() => {
            g.disconnected = true;
          }),
        };
        createdGains.push(g);
        return g as unknown as GainNode;
      }
      createBiquadFilter() {
        const f = {
          disconnected: false,
          type: "lowpass" as BiquadFilterType,
          frequency: { setValueAtTime: vi.fn() },
          Q: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          disconnect: vi.fn(() => {
            f.disconnected = true;
          }),
        };
        createdFilters.push(f);
        return f as unknown as BiquadFilterNode;
      }
      createOscillator() {
        const o = {
          type: "sine" as OscillatorType,
          frequency: { setValueAtTime: vi.fn() },
          onended: null as (() => void) | null,
          disconnected: false,
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
          disconnect: vi.fn(() => {
            o.disconnected = true;
          }),
        };
        createdOscs.push(o);
        return o as unknown as OscillatorNode;
      }
    }

    Object.defineProperty(window, "AudioContext", {
      configurable: true,
      writable: true,
      value: StressMockAudioContext,
    });

    try {
      const audio = createAudioCueController("chime");
      const cues = ["click", "step", "bloom", "finish", "alert"] as const;
      const modes = ["chime", "voice", "off"] as const;
      let oscCountBeforeOff = 0;

      for (let i = 0; i < 50; i += 1) {
        const mode = modes[i % modes.length]!;
        audio.setMode(mode);
        if (mode === "off") {
          oscCountBeforeOff = createdOscs.length;
        }
        audio.playCue(cues[i % cues.length]!);
        if (mode === "off") {
          expect(createdOscs.length).toBe(oscCountBeforeOff);
        }
      }

      expect(createdOscs.length).toBeGreaterThan(50);
      // Fire every oscillator's onended callback -> 100% of oscillators, gains & filters MUST disconnect!
      for (const osc of createdOscs) {
        expect(typeof osc.onended).toBe("function");
        osc.onended?.();
      }
      expect(createdOscs.every((o) => o.disconnected)).toBe(true);
      expect(createdGains.every((g) => g.disconnected)).toBe(true);
      expect(createdFilters.every((f) => f.disconnected)).toBe(true);

      // Disposing closes AudioContext cleanly; subsequent cues when AudioContext is unavailable throw 0 exceptions
      audio.dispose();

      Object.defineProperty(window, "AudioContext", {
        configurable: true,
        writable: true,
        value: undefined,
      });
      const headlessAudio = createAudioCueController("chime");
      expect(() => {
        for (let i = 0; i < 10; i += 1) {
          headlessAudio.playCue(cues[i % cues.length]!);
        }
      }).not.toThrow();
      headlessAudio.dispose();
    } finally {
      Object.defineProperty(window, "AudioContext", {
        configurable: true,
        writable: true,
        value: origAudioCtx,
      });
    }
  });

  it("S7-M4-PLATFORM-CLOSED-LOOP-E2E-HARDENING: full specialty coffee session (AI Paste -> #/gear -> Ratio/Independent g & KettleFill -> Timer -> Sour Quick Taste -> Dial-In & Reload -> Iced Shop #PART round-trip) with 0 console warnings/errors", () => {
    localStorage.clear();
    sessionStorage.clear();

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const root1 = document.createElement("div");
    document.body.appendChild(root1);
    let runtime1: ReturnType<typeof bootstrapApp> | null = bootstrapApp(root1);
    let runtime2: ReturnType<typeof bootstrapApp> | null = null;

    try {
      // 1. AI Bag Lookup -> Parse -> Save & Pick Brewer -> routes to #/gear with bag selected
      const prompt = runtime1.uiActions.onGenerateAiPrompt({
        coffeeName: "Milky Cake",
        roaster: "Dak Coffee Roasters",
      });
      expect(prompt).toContain("Milky Cake");

      const aiPaste = [
        "Roaster: Dak Coffee Roasters",
        "Coffee Name: Milky Cake",
        "Origin: Colombia",
        "Varietal: Pink Bourbon",
        "Process: Thermal Shock",
        "Roast Level: Light",
        "Elevation: 1950 m",
        "Tasting Notes: Cardamom, Pistachio, Vanilla Cake",
      ].join("\n");
      const parsed = runtime1.uiActions.onParseAiReply(aiPaste);
      expect(parsed.parsedFields.length).toBeGreaterThanOrEqual(5);

      const newBag = {
        id: "bt-e2e-milky-cake",
        coffeeId: "bt-e2e-milky-cake",
        roaster: parsed.bag.roaster || "Dak Coffee Roasters",
        name: parsed.bag.name || "Milky Cake",
        origin: parsed.bag.origin || "Colombia",
        varietal: parsed.bag.varietal || "Pink Bourbon",
        species: parsed.bag.species ?? ("arabica" as const),
        blend: parsed.bag.blend ?? false,
        roastLevel: parsed.bag.roastLevel ?? ("light" as const),
        process: parsed.bag.process ?? ("washed" as const),
        decaf: parsed.bag.decaf ?? false,
        elevationClass: parsed.bag.elevationClass ?? ("high" as const),
        elevationM: parsed.bag.elevationM ?? 1950,
        bagNotes: parsed.bag.bagNotes?.length ? parsed.bag.bagNotes : ["Cardamom", "Pistachio"],
      };
      runtime1.uiActions.onSaveCoffee(newBag, true);
      expect(runtime1.getUiViewModel().route).toBe("gear");
      expect(runtime1.getUiViewModel().activeCoffeeId).toBe("bt-e2e-milky-cake");
      expect(runtime1.getUiViewModel().coffees.some((c) => c.name === "Milky Cake")).toBe(true);

      // 2. Ratio-Locked vs Independent gram tweaks + live KettleFillPrediction matrix
      runtime1.uiActions.onSelectMethod("v60");
      expect(runtime1.getUiViewModel().ratioLocked).toBe(true);
      const v60BaseRatio = runtime1.getUiViewModel().activeRecipe!.ratio;

      runtime1.uiActions.onSetDoseOverride(18.0);
      const lockedVm = runtime1.getUiViewModel();
      expect(lockedVm.activeRecipe!.doseG).toBe(18.0);
      expect(Math.abs(lockedVm.activeRecipe!.waterG - 18.0 * v60BaseRatio)).toBeLessThanOrEqual(0.5);
      expect(lockedVm.activeRecipe!.kettleFill).not.toBeNull();
      expect(lockedVm.activeRecipe!.kettleFill!.recommendedFillG).toBeGreaterThan(
        lockedVm.activeRecipe!.hotWaterG,
      );

      // Unlock ratio (Independent g) -> editing Water g preserves targetDoseG (0.0g drift) & updates ratio + kettleFill live
      runtime1.uiActions.onSetRatioLocked(false);
      runtime1.uiActions.onSetTargetWater(300);
      const indepVm = runtime1.getUiViewModel();
      expect(indepVm.activeRecipe!.doseG).toBe(18.0);
      expect(indepVm.targetDoseG).toBe(18.0);
      expect(Math.abs(indepVm.activeRecipe!.waterG - 300)).toBeLessThanOrEqual(0.2);
      expect(indepVm.activeRecipe!.ratio).toBeCloseTo(300 / 18.0, 1);
      expect(indepVm.activeRecipe!.kettleFill!.pourWaterG).toBeCloseTo(300, 0);
      expect(indepVm.activeRecipe!.kettleFill!.recommendedFillG).toBeGreaterThan(300);

      // Switching to non-kettle/cold methods strictly nulls KettleFillPrediction
      runtime1.uiActions.onSelectMethod("cold");
      expect(runtime1.getUiViewModel().activeRecipe!.kettleFill).toBeNull();
      runtime1.uiActions.onSelectMethod("espresso");
      expect(runtime1.getUiViewModel().activeRecipe!.kettleFill).toBeNull();

      // Return to V60 for the closed-loop brew -> sour taste -> dial-in cycle
      runtime1.uiActions.onSelectMethod("v60");
      runtime1.uiActions.onSetRatioLocked(true);
      const preDialRecipe = runtime1.getUiViewModel().activeRecipe!;
      expect(preDialRecipe.kettleFill).not.toBeNull();

      // 3. Complete brew timer (Start -> Pause -> Resume -> Complete) -> Quick Taste "sour" -> Apply Dial-In
      runtime1.uiActions.onNavigate("brew");
      expect(runtime1.getUiViewModel().route).toBe("brew");
      runtime1.uiActions.onTimerToggle(); // start
      expect(runtime1.getUiViewModel().timer.running).toBe(true);
      runtime1.uiActions.onTimerToggle(); // pause
      expect(runtime1.getUiViewModel().timer.running).toBe(false);
      runtime1.uiActions.onTimerToggle(); // resume
      expect(runtime1.getUiViewModel().timer.running).toBe(true);

      for (let guard = 0; guard < 12 && !runtime1.getUiViewModel().timer.completed; guard += 1) {
        runtime1.uiActions.onTimerNextStep();
      }
      expect(runtime1.getUiViewModel().timer.completed).toBe(true);

      runtime1.uiActions.onFinishBrewToCup();
      expect(runtime1.getUiViewModel().route).toBe("cupping");

      runtime1.uiActions.onSaveTasting({
        scoreKind: "quick",
        coffeeId: "bt-e2e-milky-cake",
        ratingStars: 2.5,
        makeAgain: "maybe",
        quickAreas: { taste: "notgood", acidity: "notgood", sweetness: "okay" },
        flavorsLiked: ["Cardamom"],
        flavorsNotLiked: ["Sharp Lemon"],
        symptom: "sour",
        generalNotes: "Bright but under-extracted sour finish.",
        goToDialInAfter: true,
      });

      const dialVm = runtime1.getUiViewModel();
      expect(dialVm.route).toBe("dial-in");
      expect(dialVm.dialInAdvice).not.toBeNull();
      expect(dialVm.dialInAdvice!.nextBrewDeltas.grindDeltaUm).toBeLessThan(0);

      // Apply 1-Tap Dial-In Fix ("Apply & Brew Again") -> routes to #/brew with adapted recipe & idle 00:00 timer
      runtime1.uiActions.onApplyDialIn("sour");
      const adaptedVm = runtime1.getUiViewModel();
      expect(adaptedVm.route).toBe("brew");
      expect(adaptedVm.timer.running).toBe(false);
      expect(adaptedVm.timer.elapsedS).toBe(0);
      const adaptedRecipe = adaptedVm.activeRecipe!;
      expect(adaptedRecipe.adaptedFromHistory.applied).toBe(true);
      expect(adaptedRecipe.grindUm).toBeLessThan(preDialRecipe.grindUm);
      expect(adaptedRecipe.tempF).toBeGreaterThanOrEqual(preDialRecipe.tempF);
      expect(adaptedRecipe.ratio).toBeGreaterThanOrEqual(preDialRecipe.ratio);

      // Dispose & Cold Reload -> adapted recipe MUST reconstruct identically from localStorage!
      runtime1.dispose();
      runtime1 = null;

      const root2 = document.createElement("div");
      document.body.appendChild(root2);
      runtime2 = bootstrapApp(root2);
      const reloadedVm = runtime2.getUiViewModel();
      expect(reloadedVm.activeCoffeeId).toBe("bt-e2e-milky-cake");
      expect(reloadedVm.activeMethodId).toBe("v60");
      expect(reloadedVm.activeRecipe!.grindUm).toBe(adaptedRecipe.grindUm);
      expect(reloadedVm.activeRecipe!.tempF).toBe(adaptedRecipe.tempF);
      expect(reloadedVm.activeRecipe!.ratio).toBe(adaptedRecipe.ratio);
      expect(reloadedVm.activeRecipe!.adaptedFromHistory.applied).toBe(true);

      // 4. Log an Iced café drink on #/shop -> export #PART multi-part backup -> re-import with 0 lost fields
      runtime2.uiActions.onNavigate("shop");
      runtime2.uiActions.onSaveShopDrink({
        shop: "Dayglow Coffee",
        city: "Los Angeles",
        region: "CA",
        country: "USA",
        drink: "Cold Brew",
        menuName: "Kyoto Slow Drip",
        hotOrIced: "Iced",
        size: "16 oz",
        price: 7.25,
        overall: "Good",
        orderAgain: "Yes",
        worthThePrice: "Yes",
        favorite: true,
        iceLevel: "Light Ice",
        caffeine: "Regular",
        sugarFree: true,
        rating: 4.5,
        notes: "Silky florals over light ice.",
      });

      const loggedDrink = runtime2.getUiViewModel().shopDrinks.find((d) => d.shop === "Dayglow Coffee");
      expect(loggedDrink).toBeDefined();
      expect(loggedDrink!.hotOrIced).toBe("Iced");
      expect(loggedDrink!.overall).toBe("Good");
      expect(loggedDrink!.rawExtra.ice_level).toBe("Light Ice");
      expect(loggedDrink!.rawExtra.rating).toBe("4.5");
      expect(loggedDrink!.rawExtra.sugar_free).toBe("yes");

      const multiPartText = exportMultiPartBackup(runtime2.workspace.getWorkspace());
      expect(multiPartText).toContain("#PART");
      const reimported = importSaveData(multiPartText);
      expect(reimported.coffees.some((c) => c.name === "Milky Cake")).toBe(true);
      expect(reimported.tastings.length).toBe(1);
      const restoredDrink = reimported.shopDrinks.find((d) => d.shop === "Dayglow Coffee");
      expect(restoredDrink).toBeDefined();
      expect(restoredDrink!.drink).toBe("Cold Brew");
      expect(restoredDrink!.hotOrIced).toBe("Iced");
      expect(restoredDrink!.overall).toBe("Good");
      expect(restoredDrink!.rawExtra.ice_level).toBe("Light Ice");
      expect(restoredDrink!.rawExtra.rating).toBe("4.5");
      expect(restoredDrink!.rawExtra.sugar_free).toBe("yes");

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      runtime1?.dispose();
      runtime2?.dispose();
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it("S7-M4-PLATFORM-GLB-PRELOAD-AND-14-BREWER-SWITCH-TORTURE: preloads both GLBs in index.html, prevents V60 Independent-g 300g leak into Espresso, and validates all 14 brewers x 4 techniques x 28 grinders in AppStore", () => {
    localStorage.clear();
    sessionStorage.clear();

    // 1. Both sculpted GLBs are preloaded via relative ./models/ links (GitHub Pages subpath safe)
    const indexHtml = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
    expect(indexHtml).toContain('<link rel="preload" href="./models/kettle.glb" as="fetch" crossorigin />');
    expect(indexHtml).toContain('<link rel="preload" href="./models/beanjamin_v2.glb" as="fetch" crossorigin />');

    const root = document.createElement("div");
    document.body.appendChild(root);
    const runtime = bootstrapApp(root);

    try {
      // 2. CRITICAL CHECK: V60 Independent g (18g dose, 300g water) + Flash Iced -> switching to Espresso
      // MUST NOT leak 300g water, Independent overrides, or unsupported Flash Iced into Espresso!
      runtime.uiActions.onSelectMethod("v60");
      runtime.uiActions.onSelectTechnique("flash");
      runtime.uiActions.onSetRatioLocked(false);
      runtime.uiActions.onSetDoseOverride(18.0);
      runtime.uiActions.onSetTargetWater(300);
      expect(runtime.getUiViewModel().activeTechniqueId).toBe("flash");
      expect(runtime.getUiViewModel().activeRecipe!.waterG).toBeCloseTo(300, 0);

      runtime.uiActions.onSelectMethod("espresso");
      const espVm = runtime.getUiViewModel();
      expect(espVm.activeMethodId).toBe("espresso");
      expect(espVm.activeTechniqueId).toBe("standard");
      expect(espVm.ratioLocked).toBe(true);
      expect(espVm.manualDoseG).toBeNull();
      expect(espVm.manualRatio).toBeNull();
      expect(espVm.targetWaterG).toBe(36);
      expect(espVm.activeRecipe!.waterG).toBe(36);
      expect(espVm.activeRecipe!.doseG).toBeGreaterThanOrEqual(7);
      expect(espVm.activeRecipe!.doseG).toBeLessThanOrEqual(32);

      // Directly requesting an unsupported technique on Espresso auto-heals to "standard"
      runtime.uiActions.onSelectTechnique("flash");
      expect(runtime.getUiViewModel().activeTechniqueId).toBe("standard");

      // 3. Exhaustive 26 brewers (incl. Philips 5500 LatteGo + xBloom Studio + 10 modern specialty brewers) x 14 techniques AppStore transition torture
      const vmInit = runtime.getUiViewModel();
      expect(vmInit.brewMethods.length).toBe(26);
      expect(vmInit.brewMethods.some((m) => m.id === "xbloom")).toBe(true);
      expect(vmInit.brewMethods.some((m) => m.id === "philips5500")).toBe(true);
      expect(vmInit.brewMethods.some((m) => m.id === "orea_v4")).toBe(true);
      expect(vmInit.brewMethods.some((m) => m.id === "flair_58")).toBe(true);
      expect(ALL_BREW_TECHNIQUE_IDS.length).toBe(14);
      expect(vmInit.grinders.length).toBe(30);
      expect(vmInit.grinders.some((g) => g.id === "xbloom-omni")).toBe(true);
      expect(vmInit.grinders.some((g) => g.id === "philips-5500-ceramic")).toBe(true);

      for (const method of vmInit.brewMethods) {
        runtime.uiActions.onSelectMethod(method.id);
        const afterMethod = runtime.getUiViewModel();
        expect(afterMethod.techniques.map((t) => t.id)).toEqual(method.supportsTechniques);
        for (const techId of ALL_BREW_TECHNIQUE_IDS) {
          runtime.uiActions.onSelectTechnique(techId);
          const cur = runtime.getUiViewModel();
          const rec = cur.activeRecipe;
          expect(rec).not.toBeNull();
          expect(cur.activeMethodId).toBe(method.id);
          expect(rec!.methodId).toBe(method.id);
          if (method.supportsTechniques.includes(techId)) {
            expect(cur.activeTechniqueId).toBe(techId);
          } else {
            expect(cur.activeTechniqueId).toBe("standard");
          }
          expect(Number.isFinite(rec!.doseG) && rec!.doseG > 0).toBe(true);
          expect(Number.isFinite(rec!.waterG) && rec!.waterG > 0).toBe(true);
          expect(Number.isFinite(rec!.grindUm) && rec!.grindUm > 0).toBe(true);
          expect(Number.isFinite(rec!.tempF) && rec!.tempF > 30).toBe(true);
          expect(rec!.steps.length).toBeGreaterThan(0);
        }
      }

      // 4. Exhaustive 28-grinder switch torture (including .0/.1/.2 detents on Fellow Ode Gen 2 & Timemore Chestnut S3)
      runtime.uiActions.onSelectMethod("v60");
      let sawOdeGen2 = false;
      let sawTimemoreS3 = false;
      for (const grinder of vmInit.grinders) {
        runtime.uiActions.onSelectGrinder(grinder.id);
        const gVm = runtime.getUiViewModel();
        const rec = gVm.activeRecipe!;
        expect(gVm.activeGrinderId).toBe(grinder.id);
        expect(rec.grinderId).toBe(grinder.id);
        expect(rec.grinderSettingLabel.trim().length).toBeGreaterThan(0);
        expect(Number.isFinite(rec.grinderSetting)).toBe(true);
        if (/ode.*2/i.test(grinder.name) || grinder.id === "fellow-ode-gen2") {
          sawOdeGen2 = true;
          expect(rec.grinderSettingLabel).toMatch(/\d(?:\.[012])?/);
        }
        if (/timemore.*s3/i.test(grinder.name) || grinder.id === "timemore-s3") {
          sawTimemoreS3 = true;
          expect(rec.grinderSettingLabel).toMatch(/\d/);
        }
      }
      expect(sawOdeGen2).toBe(true);
      expect(sawTimemoreS3).toBe(true);
    } finally {
      runtime.dispose();
    }
  });

  it("BT-101 Omni optical D50 calibration is exact at Dial 6.5 (565 um) and strictly monotonic across finer/coarser dial settings and live AppStore recipes", () => {
    localStorage.clear();
    sessionStorage.clear();

    const omniCal = { dial: "6.5", dialNumber: 6.5, d50Um: 565 };
    // 1. Direct monotonic optical D50 check across Timemore S3 dial labels with exact anchor at 6.5 -> 565
    const dialLabels = ["4.0", "5.5", "6.5", "7.5", "8.5"] as const;
    const d50Values = dialLabels.map((label) => {
      const setting = parseGrinderSettingLabel("timemore-s3", label);
      expect(setting).not.toBeNull();
      return predictOmniOpticalD50Um("timemore-s3", setting!, omniCal);
    });
    expect(d50Values[2]).toBe(565);
    for (let i = 1; i < d50Values.length; i += 1) {
      expect(d50Values[i]).toBeDefined();
      expect(d50Values[i - 1]).toBeDefined();
      expect(d50Values[i]!).toBeGreaterThan(d50Values[i - 1]!);
    }

    // 2. Live AppStore / UiViewModel consistency across fine -> coarse brewers with Omni anchor configured
    const root = document.createElement("div");
    document.body.appendChild(root);
    const runtime = bootstrapApp(root);
    try {
      const currentGear = runtime.workspace.getWorkspace().prefs.gear;
      runtime.workspace.updatePreferences({
        gear: {
          ...currentGear,
          grinderKey: "timemore-s3",
          grinderName: "Timemore Chestnut S3",
          omniCalibration: omniCal,
        },
      });
      runtime.uiActions.onSelectGrinder("timemore-s3");
      expect(runtime.getUiViewModel().omniCalibration?.d50Um).toBe(565);

      const samples: Array<{ method: string; setting: number; d50: number }> = [];
      for (const methodId of ["espresso", "aeropress", "v60", "press", "cold"] as const) {
        runtime.uiActions.onSelectMethod(methodId);
        const rec = runtime.getUiViewModel().activeRecipe!;
        expect(rec.predictedOpticalD50Um).toBeDefined();
        expect(Number.isFinite(rec.predictedOpticalD50Um)).toBe(true);
        samples.push({
          method: methodId,
          setting: rec.grinderSetting,
          d50: rec.predictedOpticalD50Um!,
        });
      }
      // Sort by dial setting: strictly coarser setting MUST yield strictly larger optical D50!
      const bySetting = [...samples].sort((a, b) => a.setting - b.setting);
      for (let i = 1; i < bySetting.length; i += 1) {
        if (bySetting[i]!.setting > bySetting[i - 1]!.setting) {
          expect(bySetting[i]!.d50).toBeGreaterThan(bySetting[i - 1]!.d50);
        }
      }
    } finally {
      runtime.dispose();
    }
  });

  it("S8-REGION-LOSSLESS: preserves CoffeeBag.region across add -> edit -> tasting graduation -> cold reload -> v6 JSON & #PART round-trip", async () => {
    window.localStorage.clear();
    const root1 = document.createElement("div");
    document.body.appendChild(root1);
    const runtime1 = bootstrapApp(root1);
    let bagId = "";
    let v6Export = "";
    let multiPartExport = "";

    try {
      runtime1.uiActions.onSaveCoffee(
        {
          id: "bag-region-s8",
          coffeeId: "bag-region-s8",
          roaster: "Sey Coffee",
          name: "Worka Sakaro",
          origin: "Ethiopia",
          region: "Yirgacheffe",
          varietal: "Heirloom",
          species: "arabica",
          blend: false,
          roastLevel: "light",
          process: "washed",
          decaf: false,
          elevationClass: "high",
          elevationM: 2100,
          bagNotes: ["Jasmine", "White Peach"],
        },
        false,
      );
      const afterAdd = runtime1.workspace.getWorkspace().coffees.find((c) => c.id === "bag-region-s8");
      expect(afterAdd?.region).toBe("Yirgacheffe");
      bagId = afterAdd!.id;

      // Edit region from Yirgacheffe -> Huila
      runtime1.uiActions.onUpdateCoffee({
        ...afterAdd!,
        origin: "Colombia",
        region: "Huila",
      });
      const afterEdit = runtime1.workspace.getWorkspace().coffees.find((c) => c.id === bagId);
      expect(afterEdit?.region).toBe("Huila");

      // Graduate bag via tasting submission (must NOT lose region when rebuilt from tastings!)
      runtime1.uiActions.onSaveTasting({
        coffeeId: bagId,
        scoreKind: "quick",
        ratingStars: 5,
        makeAgain: "yes",
        quickAreas: {},
        flavorsLiked: ["Peach"],
        flavorsNotLiked: [],
        generalNotes: "",
        symptom: "great",
        goToDialInAfter: false,
      });
      const afterTaste = runtime1.workspace.getWorkspace().coffees.find((c) => c.id === bagId);
      expect(afterTaste?.region).toBe("Huila");
      expect(afterTaste?.brewCount).toBe(1);

      // Verify Sprint 9 WorkspaceController.getTasteAnalytics() live bridge
      const analytics = runtime1.workspace.getTasteAnalytics();
      expect(analytics.filteredBagCount).toBeGreaterThanOrEqual(1);
      expect(analytics.filteredTastingCount).toBeGreaterThanOrEqual(1);

      v6Export = exportSaveV6Json(runtime1.workspace.getWorkspace(), { pretty: false });
      multiPartExport = exportMultiPartBackup(runtime1.workspace.getWorkspace());
    } finally {
      runtime1.dispose();
    }

    // Cold reload from localStorage
    const root2 = document.createElement("div");
    document.body.appendChild(root2);
    const runtime2 = bootstrapApp(root2);
    try {
      const reloaded = runtime2.workspace.getWorkspace().coffees.find((c) => c.id === bagId);
      expect(reloaded?.region).toBe("Huila");
    } finally {
      runtime2.dispose();
    }

    // Round-trip through v6_json into a fresh isolated controller
    const v6Ctrl = createWorkspaceController(createLocalPersistence({ storageKey: "bt:test:s8-region-v6" }));
    const v6Snap = await v6Ctrl.importRawSaveText(v6Export, "v6-region.json");
    expect(v6Snap.coffees.find((c) => c.coffeeId === bagId)?.region).toBe("Huila");

    // Round-trip through #PART backup into a fresh isolated controller
    const mpCtrl = createWorkspaceController(createLocalPersistence({ storageKey: "bt:test:s8-region-mp" }));
    const mpSnap = await mpCtrl.importRawSaveText(multiPartExport, "multipart-region.txt");
    expect(mpSnap.coffees.find((c) => c.coffeeId === bagId)?.region).toBe("Huila");
  });

  it("S9-LAB-LIVE-ANALYTICS-E2E: routes #/home -> #/lab with 0-brew NaN-free safety, live 0ms reactive updates on bag/Quick/CVA/shop mutations, and deterministic filter & reset", () => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.hash = "#/home";

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const assertFiniteTree = (value: unknown, pathLabel = "tasteAnalytics"): void => {
      if (typeof value === "number") {
        expect(Number.isFinite(value), `Non-finite number at ${pathLabel}: ${String(value)}`).toBe(true);
        return;
      }
      if (Array.isArray(value)) {
        value.forEach((item, idx) => assertFiniteTree(item, `${pathLabel}[${idx}]`));
        return;
      }
      if (value && typeof value === "object") {
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
          assertFiniteTree(v, `${pathLabel}.${k}`);
        }
      }
    };

    const root = document.createElement("div");
    document.body.appendChild(root);
    const runtime = bootstrapApp(root);

    try {
      // 1. Cold boot #/home -> navigate #/lab on 0-brew empty workspace
      expect(window.__BEANTELLIGENCE_READY__?.contractSummary.routes).toBe(9);
      runtime.uiActions.onNavigate("lab");
      const emptyVm = runtime.getUiViewModel();
      expect(emptyVm.route).toBe("lab");
      expect(runtime.router.current()).toBe("lab");
      expect(emptyVm.tasteAnalyticsFilter).toEqual({});
      expect(Array.isArray(emptyVm.priceBags)).toBe(true);
      expect(emptyVm.tasteAnalytics.filteredBagCount).toBe(0);
      expect(emptyVm.tasteAnalytics.filteredTastingCount).toBe(0);
      expect(emptyVm.tasteAnalytics.progression.cafePassport.totalDrinks).toBe(0);
      assertFiniteTree(emptyVm.tasteAnalytics);

      // 2. Save 2 distinct-origin coffee bags -> verify active bag reflects in currentBagOverlay without reload
      runtime.uiActions.onSaveCoffee(
        {
          id: "s9-bag-eth",
          coffeeId: "s9-bag-eth",
          roaster: "Sey Coffee",
          name: "Worka Sakaro",
          origin: "Ethiopia",
          region: "Yirgacheffe",
          varietal: "Heirloom",
          species: "arabica",
          blend: false,
          roastLevel: "light",
          process: "washed",
          decaf: false,
          elevationClass: "very_high",
          elevationM: 2100,
          bagNotes: ["Jasmine", "White Peach", "Bergamot"],
        },
        false,
      );
      runtime.uiActions.onSaveCoffee(
        {
          id: "s9-bag-col",
          coffeeId: "s9-bag-col",
          roaster: "Dak Coffee Roasters",
          name: "El Paraiso",
          origin: "Colombia",
          region: "Cauca",
          varietal: "Pink Bourbon",
          species: "arabica",
          blend: false,
          roastLevel: "medium",
          process: "natural",
          decaf: false,
          elevationClass: "high",
          elevationM: 1920,
          bagNotes: ["Dark Chocolate", "Cherry", "Caramel"],
        },
        false,
      );
      runtime.uiActions.onNavigate("lab");

      // 3. Log 1 Quick Taste cupping (5-star Gold on Ethiopia) -> immediate 0ms reactive update
      runtime.uiActions.onSelectCoffee("s9-bag-eth");
      runtime.uiActions.onSaveTasting({
        scoreKind: "quick",
        coffeeId: "s9-bag-eth",
        ratingStars: 5,
        makeAgain: "yes",
        quickAreas: {
          smell: "good",
          taste: "good",
          aftertaste: "good",
          acidity: "good",
          sweetness: "good",
          body: "okay",
        },
        flavorsLiked: ["Jasmine", "White Peach"],
        flavorsNotLiked: [],
        symptom: "great",
        generalNotes: "Silky florals and sweet peach finish.",
        goToDialInAfter: false,
      });

      const afterQuickVm = runtime.getUiViewModel();
      expect(afterQuickVm.tasteAnalytics.filteredTastingCount).toBe(1);
      expect(afterQuickVm.tasteAnalytics.sensory.cvaAxes.length).toBeGreaterThanOrEqual(7);
      expect(afterQuickVm.tasteAnalytics.sensory.cvaAxes.some((a) => a.sampleCount >= 1 && a.score0to100 > 0)).toBe(true);
      expect(afterQuickVm.tasteAnalytics.balanceAndControl.balancePoints.length).toBe(1);
      expect(afterQuickVm.tasteAnalytics.sensory.currentBagOverlay?.coffeeName).toBe("Worka Sakaro");

      // 4. Switch to Colombia & log 1 SCA CVA cupping with measured TDS/EY + 1 #/shop café drink -> live 0ms update
      runtime.uiActions.onSelectCoffee("s9-bag-col");
      runtime.uiActions.onSaveTasting({
        scoreKind: "cva_affective",
        coffeeId: "s9-bag-col",
        ratingStars: 4,
        makeAgain: "yes",
        quickAreas: { smell: "good", taste: "good", sweetness: "good" },
        flavorsLiked: ["Cherry", "Dark Chocolate"],
        flavorsNotLiked: [],
        symptom: "great",
        cva: {
          fragrance: 8,
          aroma: 8,
          flavor: 8,
          aftertaste: 7.5,
          acidity: 7.5,
          sweetness: 8,
          body: 8,
          overall: 8,
        },
        measuredTdsPct: 1.38,
        measuredEyPct: 20.4,
        generalNotes: "Balanced stone fruit and cocoa.",
        goToDialInAfter: false,
      });
      runtime.uiActions.onSaveShopDrink({
        shop: "Sey Coffee",
        city: "Brooklyn",
        region: "NY",
        country: "USA",
        drink: "Cortado",
        hotOrIced: "Hot",
        price: 6.25,
        orderAgain: "Yes",
        worthThePrice: "Yes",
        favorite: true,
      });

      const liveVm = runtime.getUiViewModel();
      expect(liveVm.tasteAnalytics.filteredTastingCount).toBe(2);
      expect(liveVm.tasteAnalytics.balanceAndControl.balancePoints.length).toBe(2);
      expect(liveVm.tasteAnalytics.balanceAndControl.idealZoneSummary.measuredCount).toBeGreaterThanOrEqual(1);
      expect(liveVm.tasteAnalytics.progression.cafePassport.totalDrinks).toBe(1);
      expect(liveVm.tasteAnalytics.progression.cafePassport.uniqueShops).toBe(1);
      expect(liveVm.tasteAnalytics.progression.cafePassport.totalSpend).toBe(6.25);
      // Active bag overlay tracks activeCoffeeId (Colombia) while keeping all 2 tastings unfiltered!
      expect(liveVm.tasteAnalytics.sensory.currentBagOverlay?.coffeeName).toBe("El Paraiso");
      assertFiniteTree(liveVm.tasteAnalytics);

      // 5. Apply filter { origin: 'Ethiopia', onlyGold: true } -> deterministic live filtering
      runtime.uiActions.onSetTasteAnalyticsFilter({ origin: "Ethiopia", onlyGold: true });
      const filteredVm = runtime.getUiViewModel();
      expect(filteredVm.tasteAnalyticsFilter).toEqual({ origin: "Ethiopia", onlyGold: true });
      expect(filteredVm.tasteAnalytics.filteredTastingCount).toBe(1);
      expect(filteredVm.tasteAnalytics.progression.originLeaderboard.length).toBe(1);
      expect(filteredVm.tasteAnalytics.progression.originLeaderboard[0]?.label).toBe("Ethiopia");
      expect(filteredVm.tasteAnalytics.sensory.currentBagOverlay?.coffeeName).toBe("Worka Sakaro");
      assertFiniteTree(filteredVm.tasteAnalytics);

      // 6. Reset filter {} -> full workspace metrics & both origins immediately restored
      runtime.uiActions.onSetTasteAnalyticsFilter({});
      const resetVm = runtime.getUiViewModel();
      expect(resetVm.tasteAnalyticsFilter).toEqual({});
      expect(resetVm.tasteAnalytics.filteredTastingCount).toBe(2);
      expect(resetVm.tasteAnalytics.progression.originLeaderboard.length).toBe(2);
      expect(resetVm.tasteAnalytics.progression.cafePassport.totalDrinks).toBe(1);
      assertFiniteTree(resetVm.tasteAnalytics);

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      runtime.dispose();
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it("S9-WP2-OMNI-CALIBRATION-AND-XBLOOM-VAULT-E2E: persists DiFluid Omni calibration cleanly across reload/v6/clear (zero zombie keys) and binds/resolves/removes physical xBloom NFC UID cards losslessly", () => {
    localStorage.clear();
    sessionStorage.clear();

    const sampleCard: XBloomRecipeCard = {
      id: "xb-card-worka",
      xid: "BTWORKA",
      title: "Sey Coffee | Worka Sakaro",
      model: "studio",
      cupType: "omni_dripper_2",
      doseG: 15,
      totalWaterMl: 240,
      carafeIceG: 0,
      ratio: 16,
      useBuiltInGrinder: true,
      grindSize: 58,
      predictedMicrons: 605,
      rpm: 90,
      rpmReason: "Balanced clarity for light washed Ethiopia.",
      pours: [
        {
          pourNumber: 1,
          label: "Bloom",
          volumeMl: 45,
          tempC: 94,
          effectiveTempC: 94,
          flowRateMlPerS: 3.2,
          pattern: "spiral",
          hardwarePatternCode: 2,
          pauseS: 30,
          agitation: "after",
          hardwareAgitationMask: 2,
          firmwareSubPacketsMl: [45],
        },
        {
          pourNumber: 2,
          label: "Main Pour",
          volumeMl: 195,
          tempC: 92,
          effectiveTempC: 92,
          flowRateMlPerS: 3.0,
          pattern: "center",
          hardwarePatternCode: 0,
          pauseS: 0,
          agitation: "none",
          hardwareAgitationMask: 0,
          firmwareSubPacketsMl: [127, 68],
        },
      ],
      estimatedTotalTimeS: 175,
      bypassWaterMl: 0,
      notes: ["High-altitude floral washed pour profile."],
      warnings: [],
      evidenceTier: "physics_model",
    };

    // 1. Save DiFluid Omni calibration via UiActions & verify live optical D50 + reload + v6 round-trip
    const root1 = document.createElement("div");
    document.body.appendChild(root1);
    const runtime1 = bootstrapApp(root1);
    try {
      runtime1.uiActions.onSelectGrinder("timemore-s3");
      runtime1.workspace.updatePreferences({
        gear: {
          ...runtime1.workspace.getWorkspace().prefs.gear,
          ble: { scaleBrand: "Acaia" },
        },
      });
      expect(runtime1.getUiViewModel().omniCalibration).toBeNull();

      runtime1.uiActions.onSaveOmniCalibration({
        dial: "6.5",
        d10Um: 280,
        d50Um: 565,
        d90Um: 920,
      });

      const savedVm = runtime1.getUiViewModel();
      expect(savedVm.omniCalibration?.dial).toBe("6.5");
      expect(savedVm.omniCalibration?.dialNumber).toBe(6.5);
      expect(savedVm.omniCalibration?.d50Um).toBe(565);
      expect(savedVm.omniCalibration?.span).toBeCloseTo(1.133, 2);
      expect(savedVm.activeRecipe?.predictedOpticalD50Um).toBeGreaterThan(200);
      expect(runtime1.workspace.getWorkspace().prefs.gear.ble?.["scaleBrand"]).toBe("Acaia");

      // Bind a physical xBloom ISO-15693 UID card into workspace vault
      runtime1.workspace.bindXBloomCardToUid({
        uid: "e0-04-01-00-55-aa-12-34",
        card: sampleCard,
        bag: {
          roaster: "Sey Coffee",
          name: "Worka Sakaro",
          origin: "Ethiopia",
          region: "Yirgacheffe",
        },
        shareUrl: "https://share-h5.xbloom.com/?id=WORKA2026",
      });

      const vault1 = runtime1.workspace.getXBloomCardVault();
      expect(vault1["E0:04:01:00:55:AA:12:34"]?.xid).toBe("BTWORKA");
      expect(runtime1.workspace.getWorkspace().preservedKeys[XBLOOM_CARD_VAULT_STORAGE_KEY]).toContain(
        "E0:04:01:00:55:AA:12:34",
      );

      // Hardware NFC controller resolves the bound card instantaneously offline by XID
      const resolvedByXid = runtime1.hardware.nfc.parseSharePayload("xid:BTWORKA");
      expect(resolvedByXid.ok).toBe(true);
      expect(resolvedByXid.format).toBe("xbloom-vault-uid");
      expect(resolvedByXid.uid).toBe("E0:04:01:00:55:AA:12:34");
      expect(resolvedByXid.coffeeBagHint.name).toBe("Worka Sakaro");
      expect(resolvedByXid.xbloomProfile?.grindStep).toBe(58);
      expect(resolvedByXid.xbloomProfile?.pours).toHaveLength(2);

      // Lossless v6 JSON round-trip preserves BOTH omniCalibration AND xBloom card vault!
      const v6Text = exportSaveV6Json(runtime1.workspace.getWorkspace(), { pretty: false });
      const reimported = importSaveData(v6Text);
      expect(reimported.prefs.gear.omniCalibration?.d50Um).toBe(565);
      expect(reimported.prefs.gear.omniCalibration?.dial).toBe("6.5");
      expect(reimported.preservedKeys[XBLOOM_CARD_VAULT_STORAGE_KEY]).toContain("BTWORKA");
    } finally {
      runtime1.dispose();
    }

    // 2. Cold reload verifies Omni calibration + xBloom vault survive, then clearing/removing leaves zero zombie keys
    const root2 = document.createElement("div");
    document.body.appendChild(root2);
    const runtime2 = bootstrapApp(root2);
    try {
      expect(runtime2.getUiViewModel().omniCalibration?.d50Um).toBe(565);
      expect(runtime2.getUiViewModel().omniCalibration?.dial).toBe("6.5");
      expect(runtime2.workspace.getXBloomCardVault()["E0:04:01:00:55:AA:12:34"]?.card.title).toBe(
        "Sey Coffee | Worka Sakaro",
      );

      runtime2.uiActions.onSaveOmniCalibration(null);
      expect(runtime2.getUiViewModel().omniCalibration).toBeNull();
      expect(runtime2.workspace.getWorkspace().prefs.gear.ble?.["scaleBrand"]).toBe("Acaia");
      expect(runtime2.workspace.getWorkspace().prefs.gear.ble?.["omniD50Um"]).toBeUndefined();

      runtime2.workspace.removeXBloomBoundCard("e0:04:01:00:55:aa:12:34");
      expect(Object.keys(runtime2.workspace.getXBloomCardVault())).toHaveLength(0);
      expect(runtime2.workspace.getWorkspace().preservedKeys[XBLOOM_CARD_VAULT_STORAGE_KEY]).toBeUndefined();
    } finally {
      runtime2.dispose();
    }

    // 3. Second cold reload confirms cleared Omni calibration & removed card stay cleanly gone (zero zombie keys!)
    const root3 = document.createElement("div");
    document.body.appendChild(root3);
    const runtime3 = bootstrapApp(root3);
    try {
      expect(runtime3.getUiViewModel().omniCalibration).toBeNull();
      expect(runtime3.workspace.getWorkspace().prefs.gear.ble?.["scaleBrand"]).toBe("Acaia");
      expect(Object.keys(runtime3.workspace.getXBloomCardVault())).toHaveLength(0);
    } finally {
      runtime3.dispose();
    }
  });

  it("S10-TAP-PACER-AUDIO-ACTION: routes onPlayTapPacerTick -> audio.playTimerTick() using pure-sine wooden detent and stays strictly muted when soundMode is off", () => {
    localStorage.clear();
    sessionStorage.clear();

    const oscTypes: OscillatorType[] = [];
    const origAudioCtx = window.AudioContext;
    class MockTapAudioCtx {
      state: AudioContextState = "running";
      currentTime = 0;
      destination = {} as AudioDestinationNode;
      resume = vi.fn(() => Promise.resolve());
      close = vi.fn(() => Promise.resolve());
      createBiquadFilter() {
        return {
          type: "lowpass" as BiquadFilterType,
          frequency: { setValueAtTime: vi.fn() },
          Q: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          disconnect: vi.fn(),
        } as unknown as BiquadFilterNode;
      }
      createGain() {
        return {
          gain: {
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
          },
          connect: vi.fn(),
          disconnect: vi.fn(),
        } as unknown as GainNode;
      }
      createOscillator() {
        const osc = {
          _type: "sine" as OscillatorType,
          get type() {
            return this._type;
          },
          set type(next: OscillatorType) {
            this._type = next;
            oscTypes.push(next);
          },
          frequency: { setValueAtTime: vi.fn() },
          onended: null as (() => void) | null,
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
          disconnect: vi.fn(),
        };
        return osc as unknown as OscillatorNode;
      }
    }

    Object.defineProperty(window, "AudioContext", {
      configurable: true,
      writable: true,
      value: MockTapAudioCtx,
    });

    const root = document.createElement("div");
    document.body.appendChild(root);
    const runtime = bootstrapApp(root);
    try {
      runtime.uiActions.onSetSoundMode("chime");
      const beforeChime = oscTypes.length;
      runtime.uiActions.onPlayTapPacerTick();
      expect(oscTypes.length).toBeGreaterThan(beforeChime);
      expect(oscTypes.slice(beforeChime).every((t) => t === "sine")).toBe(true);

      runtime.uiActions.onSetSoundMode("off");
      const beforeOff = oscTypes.length;
      runtime.uiActions.onPlayTapPacerTick();
      runtime.audio.playTimerTick();
      expect(oscTypes.length).toBe(beforeOff);
    } finally {
      runtime.dispose();
      Object.defineProperty(window, "AudioContext", {
        configurable: true,
        writable: true,
        value: origAudioCtx,
      });
    }
  });

  it("S10-LAB-CALCULATORS-AND-TOOLS-E2E: switches 3-area #/lab, verifies active-bag Cost-Per-Cup, Bypass EY% invariance, 29-Grinder translation, Omni persistence across reload/v6, and hostile BT-103 blur-resync torture", () => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.hash = "#/home";

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const assertLabDomClean = (labEl: HTMLElement, contextLabel: string): void => {
      const fullText = labEl.textContent ?? "";
      expect(fullText, `Raw NaN/Infinity text in ${contextLabel}`).not.toMatch(/\b(?:NaN|Infinity)\b/);
      for (const node of labEl.querySelectorAll("svg, svg *")) {
        for (const attr of ["d", "points", "cx", "cy", "x", "y", "x1", "y1", "x2", "y2", "width", "height", "viewBox"]) {
          const val = node.getAttribute(attr);
          if (val) {
            expect(val, `Non-finite SVG attr ${attr} in ${contextLabel}: ${val}`).not.toMatch(/\b(?:NaN|Infinity)\b/i);
          }
        }
      }
    };

    const root1 = document.createElement("div");
    document.body.appendChild(root1);
    let runtime1: ReturnType<typeof bootstrapApp> | null = bootstrapApp(root1);
    let runtime2: ReturnType<typeof bootstrapApp> | null = null;

    try {
      // 1. Seed a priced active coffee bag & navigate #/lab
      runtime1.uiActions.onSaveCoffee(
        {
          id: "s10-bag-sey",
          coffeeId: "s10-bag-sey",
          roaster: "Sey Coffee",
          name: "Worka Sakaro",
          origin: "Ethiopia",
          region: "Yirgacheffe",
          varietal: "Heirloom",
          species: "arabica",
          blend: false,
          roastLevel: "light",
          process: "washed",
          decaf: false,
          elevationClass: "very_high",
          elevationM: 2100,
          bagWeightG: 250,
          price: 26,
          currency: "USD",
          bagNotes: ["Jasmine", "White Peach"],
        },
        false,
      );
      runtime1.uiActions.onSelectGrinder("timemore-s3");
      runtime1.uiActions.onNavigate("lab");

      const labScreen = root1.querySelector<HTMLElement>('[data-screen="lab"]');
      expect(labScreen).not.toBeNull();

      // 2. Switch across all 3 top-level #/lab sub-areas: Charts -> Calculators -> Barista Tools
      const chartsBtn = labScreen!.querySelector<HTMLButtonElement>('[data-lab-subarea="charts"]');
      const calcBtn = labScreen!.querySelector<HTMLButtonElement>('[data-lab-subarea="calculators"]');
      const toolsBtn = labScreen!.querySelector<HTMLButtonElement>('[data-lab-subarea="tools"]');
      expect(chartsBtn).not.toBeNull();
      expect(calcBtn).not.toBeNull();
      expect(toolsBtn).not.toBeNull();

      chartsBtn!.click();
      assertLabDomClean(labScreen!, "charts");

      calcBtn!.click();
      expect(calcBtn!.getAttribute("aria-selected") === "true" || calcBtn!.classList.contains("is-active")).toBe(true);
      assertLabDomClean(labScreen!, "calculators:yield");

      // 3. Bypass Dilution EY% invariance check
      const bypassModeBtn = labScreen!.querySelector<HTMLButtonElement>('[data-c1-mode="bypass"]');
      expect(bypassModeBtn).not.toBeNull();
      bypassModeBtn!.click();
      const bypassSvgSlot = labScreen!.querySelector<HTMLElement>('[data-c1-svg]');
      const bypassWaterInput = labScreen!.querySelector<HTMLInputElement>("#bt-c1-bwater");
      expect(bypassWaterInput).not.toBeNull();
      const beforeBypassText = bypassSvgSlot?.textContent ?? "";
      expect(beforeBypassText).toMatch(/EY.*(?:UNCHANGED|INVARIANT|STEADY)/i);
      bypassWaterInput!.value = "120";
      bypassWaterInput!.dispatchEvent(new Event("input", { bubbles: true }));
      bypassWaterInput!.dispatchEvent(new Event("change", { bubbles: true }));
      const afterBypassText = bypassSvgSlot?.textContent ?? "";
      const extractEyPct = (txt: string): string | null => txt.match(/EY\s+(\d+(?:\.\d+)?)%/i)?.[1] ?? null;
      const eyBefore = extractEyPct(beforeBypassText);
      const eyAfter = extractEyPct(afterBypassText);
      if (eyBefore && eyAfter) {
        expect(eyAfter).toBe(eyBefore);
      }
      assertLabDomClean(labScreen!, "calculators:bypass");

      // 4. Cost-Per-Cup Comparator pre-populates active priced bag ("Worka Sakaro", USD 26 / 250g -> BT-121 "$" normalized)
      const valueTab = labScreen!.querySelector<HTMLButtonElement>('[data-calc-tab="value"]');
      expect(valueTab).not.toBeNull();
      valueTab!.click();
      const valueReadout = labScreen!.querySelector<HTMLElement>('[data-c4-readout]');
      const valueSvg = labScreen!.querySelector<HTMLElement>('[data-c4-svg]');
      const valueCombinedText = `${valueReadout?.textContent ?? ""} ${valueSvg?.textContent ?? ""}`;
      expect(valueCombinedText).toMatch(/\$\d+\.\d{2}/);
      expect(valueCombinedText).not.toMatch(/\bUSD\b|USD\d/);
      assertLabDomClean(labScreen!, "calculators:value");

      // 5. Dual-Dial 29-Grinder Translator: BT-119 Swap A <-> B x2 round-trip (without Omni) & BT-120 burr-floor guard
      const selectCalcDropdownOption = (triggerId: string, matchText: string): void => {
        const trigger = labScreen!.querySelector<HTMLButtonElement>(`#${triggerId}[aria-haspopup="listbox"]`);
        expect(trigger, `Missing dropdown trigger #${triggerId}`).not.toBeNull();
        trigger!.click();
        const listId = trigger!.getAttribute("aria-controls");
        const listbox = listId ? document.getElementById(listId) : document.querySelector('[data-tsel-panel="1"]:not(.kp-hidden) [role="listbox"]');
        expect(listbox, `Listbox did not open for #${triggerId}`).not.toBeNull();
        const opt = [...listbox!.querySelectorAll<HTMLElement>('[role="option"]')].find((el) =>
          (el.textContent ?? "").toLowerCase().includes(matchText.toLowerCase()),
        );
        expect(opt, `Option "${matchText}" not found in #${triggerId}`).toBeTruthy();
        opt!.click();
      };

      const grinderTab = labScreen!.querySelector<HTMLButtonElement>('[data-calc-tab="grinder"]');
      expect(grinderTab).not.toBeNull();
      grinderTab!.click();
      const grinderMatrix = labScreen!.querySelector<HTMLElement>('[data-c6-matrix]');
      expect(grinderMatrix?.textContent?.length ?? 0).toBeGreaterThan(20);
      const settingInput = labScreen!.querySelector<HTMLInputElement>("#bt-c6-setting");
      const swapBtn = labScreen!.querySelector<HTMLButtonElement>('[data-c6-swap]');
      expect(settingInput && swapBtn).toBeTruthy();

      selectCalcDropdownOption("bt-c6-src-pick", "Timemore Chestnut S3");
      selectCalcDropdownOption("bt-c6-tgt-pick", "Fellow Ode Gen 2");
      settingInput!.value = "65";
      settingInput!.dispatchEvent(new Event("input", { bubbles: true }));
      settingInput!.dispatchEvent(new Event("change", { bubbles: true }));
      settingInput!.dispatchEvent(new Event("blur", { bubbles: true }));

      // BT-119: Swap #1 (Timemore S3 65 -> Fellow Ode Gen 2) then Swap #2 (back to Timemore S3 ~65)
      swapBtn!.click();
      const odeSettingAfterSwap1 = Number(settingInput!.value);
      expect(Number.isFinite(odeSettingAfterSwap1) && odeSettingAfterSwap1 >= 1 && odeSettingAfterSwap1 <= 11).toBe(true);
      swapBtn!.click();
      const s3SettingAfterSwap2 = Number(settingInput!.value);
      expect(
        Math.abs(s3SettingAfterSwap2 - 65),
        `BT-119 Swap x2 round-trip (no Omni) drifted from Timemore S3 65 -> ${s3SettingAfterSwap2}`,
      ).toBeLessThanOrEqual(2);

      // BT-120: Fellow Ode Gen 2 filter-only burr floor warning when targeting Espresso/Turkish (Timemore S3 = 15)
      settingInput!.value = "15";
      settingInput!.dispatchEvent(new Event("input", { bubbles: true }));
      settingInput!.dispatchEvent(new Event("change", { bubbles: true }));
      settingInput!.dispatchEvent(new Event("blur", { bubbles: true }));
      const calc6ReadoutText = [
        labScreen!.querySelector<HTMLElement>('[data-c6-readout]')?.textContent ?? "",
        labScreen!.querySelector<HTMLElement>('[data-c6-svg]')?.textContent ?? "",
        grinderMatrix?.textContent ?? "",
      ].join(" ");
      expect(
        calc6ReadoutText,
        `BT-120 expected explicit Fellow Ode Gen 2 burr-floor warning at Timemore S3 = 15, got: ${calc6ReadoutText}`,
      ).toMatch(/floor|filter[- ]only|cannot\s*reach|clamped|finer\s*than|minimum|espresso/i);
      assertLabDomClean(labScreen!, "calculators:grinder");

      // 6. Switch to Barista Tools -> BT-122 inverted [900, 500, 200] blur sort resync -> save DiFluid Omni (D10/D50/D90)
      toolsBtn!.click();
      expect(toolsBtn!.getAttribute("aria-selected") === "true" || toolsBtn!.classList.contains("is-active")).toBe(true);
      const d10El = labScreen!.querySelector<HTMLInputElement>("#bt-t1-d10");
      const d50El = labScreen!.querySelector<HTMLInputElement>("#bt-t1-d50");
      const d90El = labScreen!.querySelector<HTMLInputElement>("#bt-t1-d90");
      const dialEl = labScreen!.querySelector<HTMLInputElement>("#bt-t1-dial");
      const saveOmniBtn = labScreen!.querySelector<HTMLButtonElement>('[data-t1-save]');
      expect(d10El && d50El && d90El && dialEl && saveOmniBtn).toBeTruthy();

      // BT-122: Inverted D10=900, D50=500, D90=200 must auto-sort DOM .value to [200, 500, 900] on blur/change!
      d10El!.value = "900";
      d10El!.dispatchEvent(new Event("input", { bubbles: true }));
      d50El!.value = "500";
      d50El!.dispatchEvent(new Event("input", { bubbles: true }));
      d90El!.value = "200";
      d90El!.dispatchEvent(new Event("input", { bubbles: true }));
      d90El!.dispatchEvent(new Event("change", { bubbles: true }));
      d90El!.dispatchEvent(new Event("blur", { bubbles: true }));
      expect([Number(d10El!.value), Number(d50El!.value), Number(d90El!.value)]).toEqual([200, 500, 900]);

      d10El!.value = "260";
      d10El!.dispatchEvent(new Event("input", { bubbles: true }));
      d50El!.value = "550";
      d50El!.dispatchEvent(new Event("input", { bubbles: true }));
      d90El!.value = "890";
      d90El!.dispatchEvent(new Event("input", { bubbles: true }));
      dialEl!.value = "6.2";
      dialEl!.dispatchEvent(new Event("input", { bubbles: true }));
      saveOmniBtn!.click();

      const afterOmniVm = runtime1.getUiViewModel();
      expect(afterOmniVm.omniCalibration?.d50Um).toBe(550);
      expect(afterOmniVm.omniCalibration?.dial).toBe("6.2");
      expect(afterOmniVm.activeRecipe?.predictedOpticalD50Um).toBeGreaterThan(200);

      // BT-119 & BT-120 WITH ACTIVE OMNI ANCHOR: unified D50 µm across SVG + KPI readout AND Swap x2 round-trip back to 65!
      calcBtn!.click();
      grinderTab!.click();
      settingInput!.value = "65";
      settingInput!.dispatchEvent(new Event("input", { bubbles: true }));
      settingInput!.dispatchEvent(new Event("change", { bubbles: true }));
      settingInput!.dispatchEvent(new Event("blur", { bubbles: true }));

      const svgUmMatch = (labScreen!.querySelector<HTMLElement>('[data-c6-svg]')?.textContent ?? "").match(/(\d{3,4})\s*(?:µm|um)/i);
      const readoutUmMatch = (labScreen!.querySelector<HTMLElement>('[data-c6-readout]')?.textContent ?? "").match(/(\d{3,4})\s*(?:µm|um)/i);
      expect(svgUmMatch && readoutUmMatch, "BT-120 expected unified µm readout in both SVG and KPI strip").toBeTruthy();
      expect(
        Math.abs(Number(svgUmMatch![1]) - Number(readoutUmMatch![1])),
        `BT-120 split-brain µm readout: SVG=${svgUmMatch![1]} µm vs KPI=${readoutUmMatch![1]} µm`,
      ).toBeLessThanOrEqual(2);

      swapBtn!.click();
      swapBtn!.click();
      const s3SettingWithOmni = Number(settingInput!.value);
      expect(
        Math.abs(s3SettingWithOmni - 65),
        `BT-119 Swap x2 round-trip WITH Omni anchor drifted from Timemore S3 65 -> ${s3SettingWithOmni}`,
      ).toBeLessThanOrEqual(2);

      // Verify Tap Pacer tab clicks cleanly without NaN or errors
      toolsBtn!.click();
      const pacerTab = labScreen!.querySelector<HTMLButtonElement>('[data-tool-tab="pacer"]');
      pacerTab?.click();
      const tapBtn = labScreen!.querySelector<HTMLButtonElement>('[data-t3-tap]');
      tapBtn?.click();
      tapBtn?.click();
      assertLabDomClean(labScreen!, "tools:pacer");

      // BT-122: Settings Escape close must clear focus out of the hidden settings sheet
      const openSettingsBtn = root1.querySelector<HTMLButtonElement>('[data-action="open-settings"]');
      if (openSettingsBtn) {
        openSettingsBtn.click();
        const settingsSheet = root1.querySelector<HTMLElement>(".bt-settings-sheet, [data-settings-sheet]");
        const focusInside = settingsSheet?.querySelector<HTMLElement>("button, input, [tabindex]");
        focusInside?.focus();
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        if (settingsSheet) {
          expect(settingsSheet.contains(document.activeElement)).toBe(false);
        }
      }

      // 7. BT-103 Hostile Input Torture ("", "-5", "0", "99999") + blur/change across Calculators & Barista Tools
      const hostileValues = ["", "-5", "0", "99999"] as const;
      const runHostilePass = (subBtn: HTMLButtonElement, tabSelector: string, labelPrefix: string): void => {
        subBtn.click();
        const tabButtons = [...labScreen!.querySelectorAll<HTMLButtonElement>(tabSelector)];
        for (const tbtn of tabButtons) {
          tbtn.click();
          const clampedInputs = [...labScreen!.querySelectorAll<HTMLInputElement>("input[data-clamp-min]")].filter(
            (inp) => !inp.closest(".kp-hidden, [hidden]"),
          );
          for (const inp of clampedInputs.slice(0, 3)) {
            const minV = Number(inp.dataset.clampMin);
            const maxV = Number(inp.dataset.clampMax);
            for (const bad of hostileValues) {
              inp.value = bad;
              inp.dispatchEvent(new Event("input", { bubbles: true }));
              inp.dispatchEvent(new Event("change", { bubbles: true }));
              inp.dispatchEvent(new Event("blur", { bubbles: true }));
              const numAfter = Number(inp.value);
              expect(
                Number.isFinite(numAfter) && numAfter >= minV && numAfter <= maxV,
                `Hostile input "${bad}" on #${inp.id} (${labelPrefix}) failed BT-103 clamp resync: got "${inp.value}" (expected [${minV}..${maxV}])`,
              ).toBe(true);
            }
          }
          assertLabDomClean(labScreen!, `${labelPrefix}:${tbtn.textContent?.trim() ?? "tab"}`);
        }
      };

      runHostilePass(calcBtn!, "[data-calc-tab]", "calc-hostile");
      runHostilePass(toolsBtn!, "[data-tool-tab]", "tools-hostile");

      // Export v6 JSON and verify Omni calibration round-trips losslessly
      const v6Export = exportSaveV6Json(runtime1.workspace.getWorkspace(), { pretty: false });
      const reimported = importSaveData(v6Export);
      expect(reimported.prefs.gear.omniCalibration?.d50Um).toBe(550);
      expect(reimported.prefs.gear.omniCalibration?.dial).toBe("6.2");

      // Dispose and cold-reload via fresh bootstrapApp() -> Omni calibration MUST survive reload!
      runtime1.dispose();
      runtime1 = null;

      const root2 = document.createElement("div");
      document.body.appendChild(root2);
      runtime2 = bootstrapApp(root2);
      expect(runtime2.getUiViewModel().omniCalibration?.d50Um).toBe(550);
      expect(runtime2.getUiViewModel().omniCalibration?.dial).toBe("6.2");

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      runtime1?.dispose();
      runtime2?.dispose();
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it("S11-XBLOOM-NFC-BLE-DRYRUN-AND-SAVE-ROUNDTRIP-E2E: covers 15th brewer xBloom Studio, NFC/Share import, NotFoundError/missing-NDEFReader zero-crash guards, xBloom & Scale Dry-Run + Tare, and DiFluid R2 lossless v6/CSV/UID-vault round-trip", async () => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.hash = "#/home";

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const origBluetooth = (navigator as Navigator & { bluetooth?: unknown }).bluetooth;
    const origNdefReader = (window as Window & { NDEFReader?: unknown }).NDEFReader;

    const root1 = document.createElement("div");
    document.body.appendChild(root1);
    let runtime1: ReturnType<typeof bootstrapApp> | null = bootstrapApp(root1);
    let runtime2: ReturnType<typeof bootstrapApp> | null = null;

    try {
      // 1. Missing NDEFReader (Desktop/iOS) + missing Web Bluetooth: ZERO ReferenceError / unhandled rejections!
      delete (window as Window & { NDEFReader?: unknown }).NDEFReader;
      const nfcMissingRes = await runtime1.uiActions.onScanXBloomNfc();
      expect(nfcMissingRes).toBeNull();
      expect(runtime1.getUiViewModel().hardware.webNfcSupported).toBe(false);
      expect(runtime1.getUiViewModel().hardware.lastHardwareNotice).toMatch(/Android|Share Link/i);

      // 2. Web Bluetooth NotFoundError chooser cancel on xBloom, BLE Scale & DiFluid R2 -> ZERO crash, stays disconnected!
      Object.defineProperty(navigator, "bluetooth", {
        configurable: true,
        writable: true,
        value: {
          requestDevice: vi.fn(async () => {
            const err = new Error("User cancelled the requestDevice() chooser.");
            err.name = "NotFoundError";
            throw err;
          }),
        },
      });
      expect(await runtime1.uiActions.onConnectXBloomBle()).toBe(false);
      expect(runtime1.getUiViewModel().hardware.xbloomConnectionState).toBe("disconnected");
      expect(await runtime1.uiActions.onConnectBleScale()).toBe(false);
      expect(runtime1.getUiViewModel().hardware.scaleConnected).toBe(false);
      expect(await runtime1.uiActions.onReadBleRefractometer(false)).toBeNull();
      expect(runtime1.getUiViewModel().hardware.refractometerConnected).toBe(false);

      // 3. Selecting 15th brew method 'xbloom' auto-selects 'xbloom-omni', arms card & uppercase NDEF hex
      runtime1.uiActions.onSelectMethod("xbloom");
      const xbVm = runtime1.getUiViewModel();
      expect(xbVm.activeMethodId).toBe("xbloom");
      expect(xbVm.activeGrinderId).toBe("xbloom-omni");
      expect(xbVm.hardware.activeXBloomCard).not.toBeNull();
      expect(xbVm.hardware.activeCardNdefHex).toMatch(/^[0-9A-F]{2}( [0-9A-F]{2})+$/);
      expect(xbVm.hardware.builtinReferenceCards.length).toBeGreaterThanOrEqual(4);

      // 4. Share-URL / recipeVo JSON import auto-populates CoffeeBag + xbloom + xbloom-omni + exact 100.0% integer pour sum
      const sharePayload = JSON.stringify({
        recipeVo: {
          theName: "Sey Coffee | Worka Sakaro",
          dose: 15,
          grandWater: 16,
          grinderSize: 58,
          isSetGrinderSize: 1,
          rpm: 80,
          cupType: 2,
          podsVo: {
            id: "S11WRK",
            origin: "Ethiopia",
            region: "Yirgacheffe",
            process: "Washed",
            roast: "Light",
          },
          pourList: [
            { volume: 45, temperature: 94, flowRate: 3.1, pattern: 2, pausing: 30, isEnableVibrationAfter: 1 },
            { volume: 95, temperature: 93, flowRate: 3.2, pattern: 3, pausing: 15 },
            { volume: 100, temperature: 91, flowRate: 3.0, pattern: 1, pausing: 0 },
          ],
        },
      });
      const imported = runtime1.uiActions.onImportXBloomPayload(sharePayload, true);
      const afterImportVm = runtime1.getUiViewModel();
      expect(afterImportVm.activeMethodId).toBe("xbloom");
      expect(afterImportVm.activeGrinderId).toBe("xbloom-omni");
      expect(afterImportVm.coffees.some((c) => c.name.includes("Worka Sakaro"))).toBe(true);
      const sumMl = imported.card.pours.reduce((acc, p) => acc + p.volumeMl, 0);
      expect(sumMl).toBe(imported.card.totalWaterMl);
      expect(sumMl).toBe(240);

      // Enforce 'other' third-party cradle shaker safety lock (agitation === 'none')
      runtime1.uiActions.onUpdateActiveXBloomCard({
        ...imported.card,
        cupType: "other",
        pours: imported.card.pours.map((p) => ({ ...p, agitation: "both" as const })),
      });
      expect(
        runtime1.getUiViewModel().hardware.activeXBloomCard!.pours.every((p) => p.agitation === "none"),
      ).toBe(true);

      // Built-in reference card selection works cleanly offline
      const presetRes = runtime1.uiActions.onSelectBuiltinXBloomCard("light-washed-omni2", true);
      expect(presetRes).not.toBeNull();
      expect(runtime1.getUiViewModel().hardware.activeXBloomCard!.pours.length).toBeGreaterThanOrEqual(3);

      // 5. xBloom Dry-Run Bench Simulator NEVER fakes real BLE connection, streams phase/telemetry, and cleans up!
      runtime1.uiActions.onToggleXBloomDryRun(true);
      const dryVm = runtime1.getUiViewModel();
      expect(dryVm.hardware.xbloomDryRunActive).toBe(true);
      expect(dryVm.hardware.xbloomConnectionState).toBe("disconnected");
      expect(dryVm.hardware.xbloomDeviceName).toContain("Dry-Run");
      expect(["grinding", "heating", "pouring"]).toContain(dryVm.hardware.xbloomMachinePhase);
      runtime1.uiActions.onToggleXBloomDryRun(false);
      expect(runtime1.getUiViewModel().hardware.xbloomDryRunActive).toBe(false);

      // 6. Scale Dry-Run + Tare resets cleanly to 0.0 g
      runtime1.uiActions.onToggleScaleDryRun(true);
      expect(runtime1.getUiViewModel().hardware.scaleDryRunActive).toBe(true);
      expect(runtime1.getUiViewModel().hardware.scaleConnected).toBe(false);
      await runtime1.uiActions.onTareBleScale();
      expect(runtime1.getUiViewModel().hardware.liveScaleWeightG).toBe(0);
      expect(runtime1.getUiViewModel().hardware.liveScaleFlowGps).toBe(0);
      runtime1.uiActions.onToggleScaleDryRun(false);
      expect(runtime1.getUiViewModel().hardware.scaleDryRunActive).toBe(false);

      // 7. Save Omni calibration + DiFluid R2 Dry-Run Sample + Bind NFC UID -> verify 100% lossless v6 JSON + 129-col CSV + reload!
      runtime1.uiActions.onSaveOmniCalibration({ dial: "6.5", d10Um: 280, d50Um: 565, d90Um: 920, span: 1.133 });
      const sampleTds = await runtime1.uiActions.onReadBleRefractometer(true);
      expect(typeof sampleTds === "number" && sampleTds > 0.5 && sampleTds < 20).toBe(true);
      expect(runtime1.getUiViewModel().hardware.lastMeasuredTdsPct).toBe(sampleTds);
      expect(runtime1.getUiViewModel().hardware.lastRefractometerTempC).toBeCloseTo(24.1, 1);

      runtime1.uiActions.onBindXBloomCardUid("e0:04:01:00:55:aa:11:99", "https://share-h5.xbloom.com/?id=S11VAULT");
      expect(runtime1.getUiViewModel().hardware.boundCardCount).toBe(1);
      expect(runtime1.getUiViewModel().hardware.lastScannedNfcUid).toBe("E0:04:01:00:55:AA:11:99");

      // Export v6 JSON + CSV and assert ZERO dropped prefs.gear.ble keys, 129 canonical CSV columns, and UID vault preserved!
      const v6Text = exportSaveV6Json(runtime1.workspace.getWorkspace(), { pretty: false });
      const reimported = importSaveData(v6Text);
      expect(reimported.prefs.gear.omniCalibration?.d50Um).toBe(565);
      expect(reimported.prefs.gear.ble?.["omniD50Um"]).toBe(565);
      expect(reimported.prefs.gear.ble?.["r2LastTdsPct"]).toBe(sampleTds);
      expect(reimported.prefs.gear.ble?.["r2LastTempC"]).toBeCloseTo(24.1, 1);
      expect(reimported.preservedKeys[XBLOOM_CARD_VAULT_STORAGE_KEY]).toContain("E0:04:01:00:55:AA:11:99");
      expect(reimported.historyHeaders.length).toBe(129);

      // Cold reload restores DiFluid R2 reading + Omni calibration + xBloom UID vault cleanly!
      runtime1.dispose();
      runtime1 = null;

      const root2 = document.createElement("div");
      document.body.appendChild(root2);
      runtime2 = bootstrapApp(root2);
      expect(runtime2.getUiViewModel().hardware.lastMeasuredTdsPct).toBe(sampleTds);
      expect(runtime2.getUiViewModel().hardware.boundCardCount).toBe(1);
      // BT-179: While xBloom Studio (xbloom-omni) is active, standalone Omni calibration is persisted
      // in workspace but strictly suppressed from xBloom's ViewModel until returning to a standalone grinder!
      expect(runtime2.workspace.getWorkspace().prefs.gear.omniCalibration?.d50Um).toBe(565);
      expect(runtime2.getUiViewModel().omniCalibration).toBeNull();
      runtime2.uiActions.onSelectMethod("v60");
      expect(runtime2.getUiViewModel().omniCalibration?.d50Um).toBe(565);

      expect(errSpy).not.toHaveBeenCalled();
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      runtime1?.dispose();
      runtime2?.dispose();
      Object.defineProperty(navigator, "bluetooth", {
        configurable: true,
        writable: true,
        value: origBluetooth,
      });
      if (origNdefReader !== undefined) {
        Object.defineProperty(window, "NDEFReader", {
          configurable: true,
          writable: true,
          value: origNdefReader,
        });
      }
      errSpy.mockRestore();
      warnSpy.mockRestore();
    }
  });

  it("BT-140 & BT-141: restores standalone grinder on xBloom -> V60, scopes legacy Timemore S3 Omni D50 away from xbloom-omni, and enforces altitude boil-cap across presets, imports, stage edits & altitude changes", async () => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.hash = "#/gear";

    const root = document.createElement("div");
    document.body.appendChild(root);
    const runtime = bootstrapApp(root);

    try {
      // 1. BT-140: Import a legacy v6 save with Timemore S3 + unscoped ble: { omniDial: "6.5", omniD50Um: 565 }
      const legacyV6 = JSON.stringify({
        schemaVersion: 6,
        exportedAt: "2026-12-30T12:00:00.000Z",
        keys: {
          "brew-and-cup-prefs-mirror-v1": JSON.stringify({
            experienceLevel: "enthusiast",
            tempUnit: "F",
            sound: "off",
            gear: {
              grinderKey: "timemore-s3",
              grinderName: "Timemore Chestnut S3",
              altitudeFt: 0,
              ble: {
                omniDial: "6.5",
                omniD50Um: 565,
                scaleBrand: "Acaia",
              },
            },
          }),
        },
        extraKeys: {},
      });
      const fakeFile = {
        name: "legacy-timemore-omni.json",
        text: async () => legacyV6,
      } as File;
      await runtime.uiActions.onImportSaveFile(fakeFile);

      // On V60 with Timemore S3, active grinder is timemore-s3 and Omni D50 applies cleanly
      runtime.uiActions.onSelectMethod("v60");
      const v60Before = runtime.getUiViewModel();
      expect(v60Before.activeGrinderId).toBe("timemore-s3");
      expect(v60Before.omniCalibration?.d50Um).toBe(565);
      expect(v60Before.activeRecipe!.predictedOpticalD50Um).toBeGreaterThan(400);
      expect(v60Before.activeRecipe!.predictedOpticalD50Um).toBeLessThan(900);

      // Switch V60 -> xBloom: auto-pairs xbloom-omni AND legacy Timemore S3 calibration MUST NOT inflate xBloom grindUm to ~1600!
      runtime.uiActions.onSelectMethod("xbloom");
      const xbVm = runtime.getUiViewModel();
      expect(xbVm.activeMethodId).toBe("xbloom");
      expect(xbVm.activeGrinderId).toBe("xbloom-omni");
      expect(xbVm.activeRecipe!.grindUm).toBeGreaterThanOrEqual(480);
      expect(xbVm.activeRecipe!.grindUm).toBeLessThanOrEqual(900);

      // Switch xBloom -> V60: MUST automatically restore Timemore S3 with Dial 6.5 / ~565 µm intact!
      runtime.uiActions.onSelectMethod("v60");
      const v60After = runtime.getUiViewModel();
      expect(v60After.activeMethodId).toBe("v60");
      expect(v60After.activeGrinderId).toBe("timemore-s3");
      expect(v60After.omniCalibration?.d50Um).toBe(565);
      expect(v60After.activeRecipe!.predictedOpticalD50Um).toBeGreaterThan(400);
      expect(v60After.activeRecipe!.predictedOpticalD50Um).toBeLessThan(900);

      // Saving a new Omni calibration writes omniGrinderKey into prefs.gear.ble while keeping scaleBrand
      runtime.uiActions.onSaveOmniCalibration({ dial: "6.5", d10Um: 280, d50Um: 565, d90Um: 920 });
      expect(runtime.workspace.getWorkspace().prefs.gear.ble?.["omniGrinderKey"]).toBe("timemore-s3");
      expect(runtime.workspace.getWorkspace().prefs.gear.ble?.["scaleBrand"]).toBe("Acaia");

      // 2. BT-141: Altitude boiling-point cap on Denver (5,280 ft -> <= 94°C) and 8,000 ft (-> <= 91°C)
      runtime.uiActions.onSetAltitudeFt(5280);
      runtime.uiActions.onSelectBuiltinXBloomCard("light-washed-omni2", true);
      const denverVm = runtime.getUiViewModel();
      const denverCard = denverVm.hardware.activeXBloomCard!;
      expect(denverVm.activeRecipe!.altitudeBoilCapC).toBeLessThan(95);
      for (const stage of denverCard.pours) {
        if (typeof stage.tempC === "number") {
          expect(stage.tempC).toBeLessThanOrEqual(94);
        }
      }

      runtime.uiActions.onSetAltitudeFt(8000);
      const alt8kVm = runtime.getUiViewModel();
      const alt8kAfterMove = alt8kVm.hardware.activeXBloomCard!;
      expect(alt8kVm.activeRecipe!.altitudeBoilCapC).toBeLessThan(92.5);
      expect(alt8kVm.activeRecipe!.wasBoilCapped).toBe(true);
      for (const stage of alt8kAfterMove.pours) {
        if (typeof stage.tempC === "number") {
          expect(stage.tempC).toBeLessThanOrEqual(91);
        }
      }

      // Loading preset or editing a stage to 95°C at 8,000 ft MUST clamp every numeric stage <= 91°C!
      runtime.uiActions.onSelectBuiltinXBloomCard("light-washed-omni2", true);
      const preset8k = runtime.getUiViewModel().hardware.activeXBloomCard!;
      for (const stage of preset8k.pours) {
        if (typeof stage.tempC === "number") {
          expect(stage.tempC).toBeLessThanOrEqual(91);
        }
      }

      runtime.uiActions.onUpdateActiveXBloomCard({
        ...preset8k,
        pours: preset8k.pours.map((p) => ({ ...p, tempC: 95, effectiveTempC: 95 })),
      });
      const edited8k = runtime.getUiViewModel().hardware.activeXBloomCard!;
      for (const stage of edited8k.pours) {
        if (typeof stage.tempC === "number") {
          expect(stage.tempC).toBeLessThanOrEqual(91);
        }
      }
    } finally {
      runtime.dispose();
    }
  });

  it("BT-125 & Expressive Beanjamin: commits SPA routes synchronously with zero view-transition ghosting and drives monotonic stepTriggerNonce + isPaused", () => {
    localStorage.clear();
    sessionStorage.clear();

    const origMatchMedia = window.matchMedia;
    const origStartVt = (document as unknown as { startViewTransition?: unknown }).startViewTransition;
    const startVtSpy = vi.fn((cb: () => void) => {
      cb();
      return { ready: Promise.resolve(), updateCallbackDone: Promise.resolve(), finished: Promise.resolve() };
    });

    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: () => ({
        matches: false,
        media: "",
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }),
    });
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      writable: true,
      value: startVtSpy,
    });

    const prevHash = window.location.hash;
    window.location.hash = "#/home";
    const root = document.createElement("div");
    document.body.appendChild(root);
    const runtime = bootstrapApp(root);

    try {
      // 1. BT-125: Even with prefers-reduced-motion=false, SPA route switches commit crisply in 1 frame
      // without Chromium root cross-fade ghosting (#/home bleeding behind #/brew), leaving strictly 1 visible screen!
      const hops = ["brew", "gear", "brew", "shop", "home"] as const;
      for (const dest of hops) {
        runtime.uiActions.onNavigate(dest);
        const visibleScreens = [...root.querySelectorAll<HTMLElement>("[data-screen]")]
          .filter((el) => !el.hidden)
          .map((el) => el.dataset.screen);
        expect(visibleScreens).toEqual([dest]);
      }
      expect(startVtSpy).not.toHaveBeenCalled();

      // 2. Expressive Beanjamin isPaused + monotonic stepTriggerNonce lifecycle across start -> pause -> resume -> nextStep -> reset -> second brew
      let nowMs = 10_000;
      const timer = createBrewTimer({
        now: () => nowMs,
        tickIntervalMs: 60_000,
      });
      try {
        const s0 = timer.getSnapshot();
        expect(s0.scene3d.isPaused).toBe(false);
        expect(s0.scene3d.stepTriggerNonce).toBe(0);

        timer.toggle(); // Start Pour -> nonce increments 0 -> 1
        const sStart = timer.getSnapshot();
        expect(sStart.status).toBe("running");
        expect(sStart.scene3d.isPaused).toBe(false);
        expect(sStart.scene3d.stepTriggerNonce).toBe(1);

        nowMs += 15_000;
        timer.tick(nowMs);
        timer.toggle(); // Pause at 15s -> isPaused=true, nonce unchanged (1)
        const sPause = timer.getSnapshot();
        expect(sPause.status).toBe("paused");
        expect(sPause.elapsedS).toBe(15);
        expect(sPause.scene3d.isPaused).toBe(true);
        expect(sPause.scene3d.stepTriggerNonce).toBe(1);

        timer.toggle(); // Resume -> isPaused=false, nonce increments 1 -> 2
        const sResume = timer.getSnapshot();
        expect(sResume.status).toBe("running");
        expect(sResume.scene3d.isPaused).toBe(false);
        expect(sResume.scene3d.stepTriggerNonce).toBe(2);

        timer.nextStep(); // Advance step -> nonce increments 2 -> 3
        const sNext = timer.getSnapshot();
        expect(sNext.scene3d.stepTriggerNonce).toBe(3);

        timer.reset(); // Reset keeps nonce monotonic (3), isPaused=false
        const sReset = timer.getSnapshot();
        expect(sReset.scene3d.isPaused).toBe(false);
        expect(sReset.scene3d.stepTriggerNonce).toBe(3);

        timer.toggle(); // Second brew start -> nonce increments 3 -> 4 (never collides with previous brew's 1!)
        expect(timer.getSnapshot().scene3d.stepTriggerNonce).toBe(4);
      } finally {
        timer.dispose();
      }
    } finally {
      runtime.dispose();
      window.location.hash = prevHash;
      Object.defineProperty(window, "matchMedia", {
        configurable: true,
        writable: true,
        value: origMatchMedia,
      });
      if (origStartVt === undefined) {
        delete (document as unknown as { startViewTransition?: unknown }).startViewTransition;
      } else {
        Object.defineProperty(document, "startViewTransition", {
          configurable: true,
          writable: true,
          value: origStartVt,
        });
      }
    }
  });

  it("S12-25-BREWERS-14-TECHNIQUES-ZERO-PLACEBO-AND-CUSTOM-PULSES-E2E: proves 25 brewers, zero-placebo 14-technique physics diffs, compatible auto-heal, Origami cone vs flat shift, custom pulses driving #/brew timer, learningCards, bagPalette & expressive Beanjamin", () => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.hash = "#/gear";

    const root = document.createElement("div");
    document.body.appendChild(root);
    const runtime = bootstrapApp(root);

    try {
      // 1. All 26 canonical brewers exposed cleanly (including Philips 5500 LatteGo + all 10 Sprint 12 modern specialty brewers)
      const vm0 = runtime.getUiViewModel();
      expect(vm0.brewMethods.length).toBe(26);
      expect(ALL_BREW_METHOD_IDS.length).toBe(26);
      for (const id of [
        "philips5500",
        "orea_v4",
        "origami",
        "april",
        "fellow_stagg_x",
        "cafec_deep_27",
        "timemore_b75",
        "nextlevel_pulsar",
        "ceado_hoop",
        "fellow_aiden",
        "flair_58",
      ] as const) {
        expect(vm0.brewMethods.some((m) => m.id === id)).toBe(true);
      }

      // 2. ZERO-PLACEBO PROOF: Every single one of the 13 non-standard techniques shifts >= 2 physical
      // recipe parameters relative to 'standard' on its canonical target brewer!
      for (const techId of ALL_BREW_TECHNIQUE_IDS) {
        if (techId === "standard") continue;
        const spec = BREW_TECHNIQUES[techId];
        expect(spec.compatibleMethods.length, `Technique ${techId} has 0 compatible brewers`).toBeGreaterThan(0);
        const targetMethodId = spec.compatibleMethods[0]!;

        runtime.uiActions.onSelectMethod(targetMethodId);
        runtime.uiActions.onSelectTechnique("standard");
        const baseRec = runtime.getUiViewModel().activeRecipe!;

        runtime.uiActions.onSelectTechnique(techId);
        const techVm = runtime.getUiViewModel();
        const techRec = techVm.activeRecipe!;
        expect(techVm.activeTechniqueId).toBe(techId);
        expect(techRec.techniqueId).toBe(techId);

        let shiftedParams = 0;
        if (Math.abs(techRec.grindUm - baseRec.grindUm) >= 5) shiftedParams += 1;
        if (Math.abs(techRec.tempF - baseRec.tempF) >= 0.5) shiftedParams += 1;
        if (Math.abs(techRec.ratio - baseRec.ratio) >= 0.05) shiftedParams += 1;
        if (Math.abs(techRec.hotWaterG - baseRec.hotWaterG) >= 2) shiftedParams += 1;
        if (Math.abs(techRec.iceG - baseRec.iceG) >= 5) shiftedParams += 1;
        if (Math.abs(techRec.totalTimeS - baseRec.totalTimeS) >= 5) shiftedParams += 1;
        if (techRec.steps.length !== baseRec.steps.length) shiftedParams += 1;

        expect(
          shiftedParams,
          `Placebo alert: technique "${techId}" on "${targetMethodId}" only shifted ${shiftedParams} physical parameter(s) vs standard`,
        ).toBeGreaterThanOrEqual(2);
      }

      // 3. Compatible-technique dynamic filtering + auto-heal (espresso_turbo on espresso -> v60 auto-heals to 'standard')
      runtime.uiActions.onSelectMethod("espresso");
      const espVm = runtime.getUiViewModel();
      expect(espVm.techniques.map((t) => t.id)).toEqual(BREW_METHODS.espresso.supportsTechniques);
      expect(espVm.techniques.some((t) => t.id === "espresso_turbo")).toBe(true);
      expect(espVm.techniques.some((t) => t.id === "hoffmann")).toBe(false);

      runtime.uiActions.onSelectTechnique("espresso_turbo");
      expect(runtime.getUiViewModel().activeTechniqueId).toBe("espresso_turbo");

      runtime.uiActions.onSelectMethod("v60");
      const v60AfterHeal = runtime.getUiViewModel();
      expect(v60AfterHeal.activeTechniqueId).toBe("standard");
      expect(v60AfterHeal.techniques.map((t) => t.id)).toEqual(BREW_METHODS.v60.supportsTechniques);
      expect(v60AfterHeal.techniques.some((t) => t.id === "hoffmann")).toBe(true);
      expect(v60AfterHeal.techniques.some((t) => t.id === "espresso_turbo")).toBe(false);

      // 4. Origami shape-shifter: paper_cone vs paper_flat physically shifts the tailored recipe!
      runtime.uiActions.onSelectMethod("origami");
      runtime.uiActions.onSelectFilterMedium("paper_cone");
      const origamiCone = runtime.getUiViewModel().activeRecipe!;
      expect(origamiCone.effectiveFilterMedium).toBe("paper_cone");

      runtime.uiActions.onSelectFilterMedium("paper_flat");
      const origamiFlat = runtime.getUiViewModel().activeRecipe!;
      expect(origamiFlat.effectiveFilterMedium).toBe("paper_flat");
      const origamiDiffers =
        origamiCone.grindUm !== origamiFlat.grindUm ||
        origamiCone.totalTimeS !== origamiFlat.totalTimeS ||
        origamiCone.expectedYieldG !== origamiFlat.expectedYieldG ||
        origamiCone.predictedEyPct !== origamiFlat.predictedEyPct;
      expect(origamiDiffers).toBe(true);

      // 5. Beginner hospitality (grindTextureAnalogy + learningCards) & dynamic DAK/Onyx bag flavor palette
      runtime.uiActions.onSaveCoffee(
        {
          id: "s12-berry-bag",
          coffeeId: "s12-berry-bag",
          roaster: "DAK Coffee Roasters",
          name: "Berry Blues",
          origin: "Ethiopia",
          species: "arabica",
          blend: false,
          roastLevel: "light",
          process: "natural",
          decaf: false,
          elevationClass: "very_high",
          bagNotes: ["Blueberry Jam", "Strawberry", "Hibiscus"],
        },
        false,
      );
      const berryVm = runtime.getUiViewModel();
      expect(berryVm.activeRecipe!.grindTextureAnalogy?.trim().length).toBeGreaterThan(5);
      expect(berryVm.learningCards.length).toBeGreaterThanOrEqual(4);
      expect(berryVm.learningCards.some((c) => c.id === "process_natural")).toBe(true);
      expect(berryVm.activeBagPalette.familyId).toBe("berry_rose");

      // 6. Custom Per-Pulse Recipe Tinkering drives BOTH #/gear activeRecipe AND #/brew BrewTimer,
      //    and auto-clears cleanly when switching technique/method/coffee or resetting!
      runtime.uiActions.onSelectMethod("v60");
      runtime.uiActions.onSelectTechnique("hoffmann");
      const customPulses = [
        { label: "Custom Bloom", waterDeltaG: 50, startS: 0, durationS: 45, agitation: "active" as const },
        { label: "Spiral Pour 1", waterDeltaG: 110, startS: 45, durationS: 45, agitation: "moderate" as const },
        { label: "Center Finish", waterDeltaG: 100, startS: 90, durationS: 40, agitation: "gentle" as const },
      ];
      runtime.uiActions.onSetCustomPourPulses(customPulses);
      const customVm = runtime.getUiViewModel();
      expect(customVm.customPourPulses?.length).toBe(3);
      expect(customVm.activeRecipe!.hasCustomPulses).toBe(true);
      expect(customVm.activeRecipe!.waterG).toBe(260);
      expect(runtime.timer.getSnapshot().totalWaterG).toBe(260);
      expect(runtime.timer.getSnapshot().activeStep?.label).toBe("Custom Bloom");

      // Switching technique auto-clears customPourPulses back to null
      runtime.uiActions.onSelectTechnique("rao_two_pour");
      expect(runtime.getUiViewModel().customPourPulses).toBeNull();
      expect(runtime.getUiViewModel().activeRecipe!.hasCustomPulses).toBeFalsy();

      // Re-apply and test explicit Reset to Champion Recipe (onSetCustomPourPulses(null))
      runtime.uiActions.onSetCustomPourPulses(customPulses);
      expect(runtime.getUiViewModel().activeRecipe!.hasCustomPulses).toBe(true);
      runtime.uiActions.onSetCustomPourPulses(null);
      expect(runtime.getUiViewModel().customPourPulses).toBeNull();
      expect(runtime.getUiViewModel().activeRecipe!.hasCustomPulses).toBeFalsy();

      // 7. Live runtime onTimerToggle / onTimerNextStep drive Scene3DState.stepTriggerNonce & isPaused
      const beforeNonce = runtime.getUiViewModel().scene3d.stepTriggerNonce ?? 0;
      runtime.uiActions.onTimerToggle(); // start
      expect(runtime.getUiViewModel().scene3d.stepTriggerNonce).toBe(beforeNonce + 1);
      expect(runtime.getUiViewModel().scene3d.isPaused).toBe(false);
      runtime.uiActions.onTimerNextStep(); // jump step
      expect(runtime.getUiViewModel().scene3d.stepTriggerNonce).toBe(beforeNonce + 2);
      runtime.uiActions.onTimerToggle(); // pause with elapsedS > 0
      expect(runtime.getUiViewModel().scene3d.isPaused).toBe(true);
      runtime.uiActions.onTimerReset();
      expect(runtime.getUiViewModel().scene3d.isPaused).toBe(false);
    } finally {
      runtime.dispose();
    }
  });

  it(
    "BT-144: rescales AeroPress water & dose cleanly into/out of Fellow Prismo (58g / ~18-19g dose, NEVER 69.9g!) and enforces physical maxDoseG across all 121 compatible (method x technique) pairs",
    () => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.hash = "#/gear";

    const root = document.createElement("div");
    document.body.appendChild(root);
    const runtime = bootstrapApp(root);

    try {
      // 1. Exact QA repro: AeroPress (218g, ~14-15g) -> Fellow Prismo (58g, ~18-19g <= 24g) -> Inverted AeroPress (~218g, ~14-15g)
      runtime.uiActions.onSelectMethod("aeropress");
      const apStd = runtime.getUiViewModel();
      expect(apStd.activeMethodId).toBe("aeropress");
      expect(apStd.activeTechniqueId).toBe("standard");
      expect(apStd.targetWaterG).toBeGreaterThanOrEqual(210);
      expect(apStd.activeRecipe!.doseG).toBeGreaterThanOrEqual(12);
      expect(apStd.activeRecipe!.doseG).toBeLessThanOrEqual(18);

      runtime.uiActions.onSelectTechnique("aeropress_prismo");
      const prismoVm = runtime.getUiViewModel();
      expect(prismoVm.activeTechniqueId).toBe("aeropress_prismo");
      expect(prismoVm.targetWaterG).toBeGreaterThanOrEqual(50);
      expect(prismoVm.targetWaterG).toBeLessThanOrEqual(65);
      expect(prismoVm.activeRecipe!.waterG).toBeLessThanOrEqual(65);
      expect(prismoVm.activeRecipe!.doseG).toBeGreaterThanOrEqual(15);
      expect(prismoVm.activeRecipe!.doseG).toBeLessThanOrEqual(24);

      // Nudging water while on Prismo stays in concentrate bounds (never snaps up to 150g!)
      runtime.uiActions.onSetTargetWater(64);
      expect(runtime.getUiViewModel().targetWaterG).toBe(64);
      expect(runtime.getUiViewModel().activeRecipe!.doseG).toBeLessThanOrEqual(24);

      // Switching back from Prismo -> Inverted AeroPress restores full-cup ~218g water & ~14-15g dose
      runtime.uiActions.onSelectTechnique("aeropress_inverted");
      const invVm = runtime.getUiViewModel();
      expect(invVm.activeTechniqueId).toBe("aeropress_inverted");
      expect(invVm.targetWaterG).toBeGreaterThanOrEqual(210);
      expect(invVm.activeRecipe!.doseG).toBeGreaterThanOrEqual(12);
      expect(invVm.activeRecipe!.doseG).toBeLessThanOrEqual(18);

      // 2. Sweep ALL 121 compatible (method x technique) pairs across all 25 brewers asserting physical dose safety
      let compatiblePairCount = 0;
      for (const methodId of ALL_BREW_METHOD_IDS) {
        const spec = BREW_METHODS[methodId];
        runtime.uiActions.onSelectMethod(methodId);
        for (const techId of spec.supportsTechniques) {
          compatiblePairCount += 1;
          runtime.uiActions.onSelectTechnique(techId);
          const cur = runtime.getUiViewModel();
          const rec = cur.activeRecipe!;
          expect(cur.activeMethodId).toBe(methodId);
          expect(cur.activeTechniqueId).toBe(techId);
          const hardDoseCap = spec.maxDoseG ?? (methodId === "aeropress" ? 26 : 120);
          expect(
            rec.doseG,
            `Impossible dose on ${methodId} x ${techId}: doseG=${rec.doseG}g (waterG=${rec.waterG}g, ratio=1:${rec.ratio}, cap=${hardDoseCap}g)`,
          ).toBeLessThanOrEqual(hardDoseCap);
          expect(rec.doseG).toBeGreaterThanOrEqual(4);
        }
      }
      expect(compatiblePairCount).toBe(123);
    } finally {
      runtime.dispose();
    }
  },
    25_000,
  );

  it("BT-148, BT-149 & BT-150: Saved Coffee Full Autofill, Edit-in-Place Zero Duplicates, Card-Flip Reset & #/entry?edit=<id> Reload Persistence", async () => {
    localStorage.clear();
    sessionStorage.clear();
    const prevHash = window.location.hash;
    window.location.hash = "#/entry";

    // Router hash helper unit checks
    expect(formatEntryHash("bag-geisha-01")).toBe("#/entry?edit=bag-geisha-01");
    expect(formatEntryHash(null)).toBe("#/entry");
    expect(parseHashRoute("#/entry?edit=bag%20geisha%3A01")).toEqual({
      route: "entry",
      editCoffeeId: "bag geisha:01",
    });
    expect(parseHashRoute("#/gear?foo=1")).toEqual({
      route: "gear",
      editCoffeeId: null,
    });

    const root1 = document.createElement("div");
    document.body.appendChild(root1);
    const runtime1 = bootstrapApp(root1);
    let geishaId = "";
    let jorgeId = "";

    try {
      // 1. Import a realistic multi-coffee v6 save (rich White Honey Geisha + sparse "Jorge Tajas" $27 / 340.2g)
      const seedSave = JSON.stringify({
        schema: "beantelligence-save-v6",
        version: 6,
        exportedAt: "2026-12-31T12:00:00.000Z",
        keys: {},
        extraKeys: {
          "beantelligence-unbrewed-shelf-v2": JSON.stringify([
            {
              id: "bag-geisha-s12",
              coffeeId: "bag-geisha-s12",
              roaster: "Onyx Coffee Lab",
              name: "Colombia Sebastian Ramirez White Honey Geisha",
              origin: "Colombia",
              region: "Quindio",
              varietal: "Geisha",
              species: "arabica",
              blend: false,
              roastLevel: "light",
              process: "honey",
              decaf: false,
              elevationClass: "very_high",
              elevationM: 1950,
              bagNotes: ["Jasmine", "White Peach", "Orange Blossom"],
              bagNotesRaw: "Jasmine, White Peach, Orange Blossom",
              bagWeightG: 250,
              price: 34,
              currency: "USD",
            },
            {
              id: "bag-jorge-tajas",
              coffeeId: "bag-jorge-tajas",
              roaster: "House Roaster",
              name: "Jorge Tajas",
              origin: "Colombia",
              species: "arabica",
              blend: false,
              roastLevel: "medium_light",
              process: "washed",
              decaf: false,
              elevationClass: "high",
              bagNotes: ["Caramel"],
              bagWeightG: 340.2,
              price: 27,
              currency: "USD",
            },
          ]),
        },
      });
      await runtime1.uiActions.onImportSaveFile({
        name: "real-user-bt148.json",
        text: async () => seedSave,
      } as File);

      const initialCoffees = runtime1.getUiViewModel().coffees;
      expect(initialCoffees.length).toBe(2);
      geishaId = initialCoffees.find((c) => c.name.includes("Sebastian Ramirez"))!.id;
      jorgeId = initialCoffees.find((c) => c.name === "Jorge Tajas")!.id;

      // 2a. Pick the rich Geisha via #bt-entry-saved-picker on #/entry -> ALL Front + Back fields autofill 100%
      runtime1.uiActions.onNavigate("entry");
      const entryRoot = root1.querySelector<HTMLElement>('[data-screen="entry"]')!;
      const savedTrigger = entryRoot.querySelector<HTMLButtonElement>("#bt-entry-saved-picker")!;
      expect(savedTrigger).not.toBeNull();
      savedTrigger.click();
      const geishaOpt = [...document.querySelectorAll<HTMLElement>('[data-tsel-panel="1"]:not(.kp-hidden) [role="option"]')]
        .find((el) => el.textContent?.includes("Sebastian Ramirez"));
      expect(geishaOpt).toBeDefined();
      geishaOpt!.click();

      expect(runtime1.getUiViewModel().editingCoffeeId).toBe(geishaId);
      expect(window.location.hash).toContain(`?edit=${encodeURIComponent(geishaId)}`);

      const nameInput = entryRoot.querySelector<HTMLInputElement>("#bt-bag-name")!;
      const roasterInput = entryRoot.querySelector<HTMLInputElement>("#bt-bag-roaster")!;
      const originTrigger = entryRoot.querySelector<HTMLElement>("#bt-bag-origin")!;
      const regionTrigger = entryRoot.querySelector<HTMLElement>("#bt-bag-region")!;
      const notesInput = entryRoot.querySelector<HTMLInputElement>("#bt-bag-notes")!;
      const varietalInput = entryRoot.querySelector<HTMLInputElement>("#bt-bag-varietal")!;
      const elevInput = entryRoot.querySelector<HTMLInputElement>("#bt-bag-elev-m")!;
      const weightInput = entryRoot.querySelector<HTMLInputElement>("#bt-bag-weight")!;
      const priceInput = entryRoot.querySelector<HTMLInputElement>("#bt-bag-price")!;
      const bagPreview = entryRoot.querySelector<HTMLElement>('[data-bag-preview="1"]')!;

      expect(nameInput.value).toBe("Colombia Sebastian Ramirez White Honey Geisha");
      expect(roasterInput.value).toBe("Onyx Coffee Lab");
      expect(originTrigger.textContent).toContain("Colombia");
      expect(regionTrigger.textContent).toMatch(/Quind[ií]o/i);
      expect(notesInput.value).toContain("Jasmine");
      expect(notesInput.value).toContain("White Peach");
      expect(varietalInput.value).toBe("Geisha");
      expect(elevInput.value).toBe("1950");
      expect(weightInput.value).toBe("250");
      expect(priceInput.value).toBe("34");
      expect(entryRoot.querySelector('[data-entry-roast="light"]')?.getAttribute("aria-pressed")).toBe("true");
      expect(entryRoot.querySelector('[data-entry-process="honey"]')?.getAttribute("aria-pressed")).toBe("true");
      // BT-148: Edit mode detaches browser <datalist> so spelling fixes never hijack to another bag
      expect(nameInput.hasAttribute("list")).toBe(false);
      // BT-149: Edit opens strictly on Front of Bag
      expect(bagPreview.dataset.bagFlipped).toBe("false");

      // 2b. Save Changes updates IN PLACE (0 duplicate bags created!)
      notesInput.value = "Jasmine, White Peach, Bergamot";
      notesInput.dispatchEvent(new Event("input", { bubbles: true }));
      entryRoot.querySelector<HTMLButtonElement>('[data-entry-primary-btn="1"]')!.click();
      expect(runtime1.getUiViewModel().coffees.length).toBe(2);
      const updatedGeisha = runtime1.getUiViewModel().coffees.find((c) => c.id === geishaId)!;
      expect(updatedGeisha.bagNotes).toContain("Bergamot");

      // 2c. Picking an existing bag by typing its name into #bt-bag-name in Add mode ALSO enters full autofill Edit mode
      runtime1.uiActions.onNavigate("entry");
      entryRoot.querySelector<HTMLButtonElement>('[data-entry-tab="manual"]')!.click();
      expect(nameInput.getAttribute("list")).toBe("bt-known-coffees");
      nameInput.value = "Jorge Tajas";
      nameInput.dispatchEvent(new Event("change", { bubbles: true }));

      expect(runtime1.getUiViewModel().editingCoffeeId).toBe(jorgeId);
      expect(window.location.hash).toContain(`?edit=${encodeURIComponent(jorgeId)}`);
      expect(nameInput.hasAttribute("list")).toBe(false);
      expect(weightInput.value).toBe("340.2");
      expect(priceInput.value).toBe("27");

      // 3. Rename "Jorge Tajas" -> "Jorge Rojas" preserves $27 / 340.2g & ID without corrupting Geisha!
      nameInput.value = "Jorge Rojas";
      nameInput.dispatchEvent(new Event("input", { bubbles: true }));
      entryRoot.querySelector<HTMLButtonElement>('[data-entry-primary-btn="1"]')!.click();
      expect(runtime1.getUiViewModel().coffees.length).toBe(2);
      const renamedJorge = runtime1.getUiViewModel().coffees.find((c) => c.id === jorgeId)!;
      expect(renamedJorge.name).toBe("Jorge Rojas");
      expect(renamedJorge.price).toBe(27);
      expect(renamedJorge.bagWeightG).toBe(340.2);
      expect(runtime1.getUiViewModel().coffees.find((c) => c.id === geishaId)?.name).toBe(
        "Colombia Sebastian Ramirez White Honey Geisha",
      );

      // 3b. Clicking "Save as Fresh Re-Bought Bag" intentionally creates +1 new bag!
      runtime1.uiActions.onStartEditCoffee(jorgeId);
      entryRoot.querySelector<HTMLButtonElement>("#bt-entry-save-rebought")!.click();
      expect(runtime1.getUiViewModel().coffees.length).toBe(3);

      // 4. BT-149: Flip bag to Back -> navigate to #/gear -> call onStartEditCoffee(geishaId) -> MUST open on Front of Bag!
      runtime1.uiActions.onStartEditCoffee(geishaId);
      entryRoot.querySelector<HTMLButtonElement>('[data-bag-face-front="1"] [data-lab-drawer-btn="1"]')!.click();
      expect(bagPreview.dataset.bagFlipped).toBe("true");
      runtime1.uiActions.onNavigate("gear");
      runtime1.uiActions.onStartEditCoffee(geishaId);
      expect(bagPreview.dataset.bagFlipped).toBe("false");
    } finally {
      runtime1.dispose();
    }

    // 5. BT-150: Cold-boot bootstrapApp at #/entry?edit=<geishaId> hydrates Edit Saved Coffee with 100% fields intact!
    window.location.hash = `#/entry?edit=${encodeURIComponent(geishaId)}`;
    const root2 = document.createElement("div");
    document.body.appendChild(root2);
    const runtime2 = bootstrapApp(root2);
    try {
      const vm2 = runtime2.getUiViewModel();
      expect(vm2.route).toBe("entry");
      expect(vm2.editingCoffeeId).toBe(geishaId);
      const entry2 = root2.querySelector<HTMLElement>('[data-screen="entry"]')!;
      expect(entry2.querySelector('[data-entry-heading="1"]')?.textContent).toBe("Edit Saved Coffee");
      expect(entry2.querySelector<HTMLInputElement>("#bt-bag-name")?.value).toBe(
        "Colombia Sebastian Ramirez White Honey Geisha",
      );
      expect(entry2.querySelector<HTMLInputElement>("#bt-bag-roaster")?.value).toBe("Onyx Coffee Lab");
      expect(entry2.querySelector<HTMLInputElement>("#bt-bag-varietal")?.value).toBe("Geisha");
      expect(entry2.querySelector<HTMLInputElement>("#bt-bag-price")?.value).toBe("34");
      expect(entry2.querySelector<HTMLInputElement>("#bt-bag-weight")?.value).toBe("250");
      expect(entry2.querySelector<HTMLElement>('[data-bag-preview="1"]')?.dataset.bagFlipped).toBe("false");
    } finally {
      runtime2.dispose();
      window.location.hash = prevHash;
    }
  });

  it(
    "S13-V2-GOLD-MASTER-LAZY-HUMAN-E2E: 1-tap Brew Now, 1-field Quick Add, 4-tier Bag Photo Scanner, lossless #/shelf Freezer & Try diffs, Kettle-in-Hand Stall Rescue, 1-Card Taste+Fix, 1-tap Usual Café Orders, BT-153 stage sync, and lossless 129-col CSV/v6 round-trip",
    async () => {
      localStorage.clear();
      sessionStorage.clear();
      const prevHash = window.location.hash;
      window.location.hash = "#/home";

      // Helper: build a valid PNG byte array with an embedded tEXt metadata chunk (zero-CDN Tier 4 OCR test!)
      const buildPngWithTextChunk = (keyword: string, text: string): Uint8Array => {
        const enc = new TextEncoder();
        const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        const makeChunk = (type: string, data: Uint8Array): Uint8Array => {
          const out = new Uint8Array(12 + data.length);
          const dv = new DataView(out.buffer);
          dv.setUint32(0, data.length, false);
          for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
          out.set(data, 8);
          return out;
        };
        const ihdr = new Uint8Array(13);
        const ihdrDv = new DataView(ihdr.buffer);
        ihdrDv.setUint32(0, 1, false);
        ihdrDv.setUint32(4, 1, false);
        ihdr[8] = 8;
        ihdr[9] = 2;
        const kwBytes = enc.encode(keyword);
        const txtBytes = enc.encode(text);
        const textData = new Uint8Array(kwBytes.length + 1 + txtBytes.length);
        textData.set(kwBytes, 0);
        textData[kwBytes.length] = 0;
        textData.set(txtBytes, kwBytes.length + 1);

        const c1 = makeChunk("IHDR", ihdr);
        const c2 = makeChunk("tEXt", textData);
        const c3 = makeChunk("IEND", new Uint8Array(0));
        const total = new Uint8Array(sig.length + c1.length + c2.length + c3.length);
        total.set(sig, 0);
        total.set(c1, sig.length);
        total.set(c2, sig.length + c1.length);
        total.set(c3, sig.length + c1.length + c2.length);
        return total;
      };

      const root1 = document.createElement("div");
      document.body.appendChild(root1);
      const runtime1 = bootstrapApp(root1);
      let onyxId = "";

      try {
        expect(window.__BEANTELLIGENCE_READY__?.version).toBe("2.3.0");
        expect(window.__BEANTELLIGENCE_READY__?.contractSummary.routes).toBe(9);

        // 1. Empty workspace 1-tap Brew Now routes cleanly to #/entry (never dead-ends)
        runtime1.uiActions.onQuickRepeatBrewFromHome();
        expect(runtime1.getUiViewModel().route).toBe("entry");

        // 2. 1-Field Express Quick-Add -> Brew Now jumps straight to #/brew in 1 tap (BT-135)
        const quickBag = runtime1.uiActions.onQuickAddCoffee(
          "Onyx Geometry Ethiopia Washed",
          true,
        );
        expect(quickBag).not.toBeNull();
        onyxId = quickBag!.id;
        expect(runtime1.getUiViewModel().route).toBe("brew");
        expect(runtime1.getUiViewModel().activeCoffeeId).toBe(onyxId);
        expect(runtime1.getUiViewModel().scene3d.activeBagAccentHex).toBe(
          runtime1.getUiViewModel().activeBagPalette.spineAccentHex,
        );

        // 2b. 1-Field Quick-Add -> Save to Shelf routes directly to #/shelf
        const shelfBag2 = runtime1.uiActions.onQuickAddCoffee(
          "Counter Culture Hologram Natural",
          false,
        );
        expect(shelfBag2).not.toBeNull();
        expect(runtime1.getUiViewModel().route).toBe("shelf");

        // 3. 1-Tap Brew Now from Home (#/ -> #/brew in 1 tap, 0 #/gear detour, BT-132)
        runtime1.uiActions.onNavigate("home");
        runtime1.uiActions.onQuickRepeatBrewFromHome(onyxId);
        expect(runtime1.getUiViewModel().route).toBe("brew");
        expect(runtime1.getUiViewModel().activeCoffeeId).toBe(onyxId);

        // 4. Kettle-In-Hand Mid-Brew Stall Rescue (BT-131): toggles plan + 3D state + pre-selects 'choked' on finish
        runtime1.uiActions.onToggleMidBrewStallRescue(true);
        const stalledVm = runtime1.getUiViewModel();
        expect(stalledVm.stallRescueActive).toBe(true);
        expect(stalledVm.stallRescuePlan).not.toBeNull();
        expect(stalledVm.stallRescuePlan!.queuedSymptom).toBe("choked");
        expect(stalledVm.stallRescuePlan!.immediateAction.length).toBeGreaterThan(10);
        expect(stalledVm.scene3d.stallRescueActive).toBe(true);

        // Finishing stalled brew clears stallRescueActive and pre-selects 'choked' on #/cupping
        runtime1.uiActions.onFinishBrewToCup();
        const afterStallCupVm = runtime1.getUiViewModel();
        expect(afterStallCupVm.route).toBe("cupping");
        expect(afterStallCupVm.stallRescueActive).toBe(false);
        expect(afterStallCupVm.selectedSymptom).toBe("choked");
        expect(afterStallCupVm.dialInAdvice?.symptom).toBe("choked");

        // 5. Unified 1-Card Taste + Fix Next Brew (BT-134):
        // Try #1: Save Tasting & Apply Dial-In for 'sour' -> atomically saves + tunes recipe + routes to #/brew
        const grindBefore = runtime1.getUiViewModel().activeRecipe!.grindUm;
        runtime1.uiActions.onSaveTastingAndApplyDialIn(
          {
            scoreKind: "quick",
            coffeeId: onyxId,
            ratingStars: 3.5,
            makeAgain: "maybe",
            quickAreas: { taste: "okay", acidity: "notgood" },
            flavorsLiked: ["Lemon"],
            flavorsNotLiked: [],
            symptom: "sour",
            generalNotes: "Bright but a touch sharp.",
          },
          "save_and_dial",
        );
        const afterDialVm = runtime1.getUiViewModel();
        expect(afterDialVm.route).toBe("brew");
        expect(afterDialVm.activeRecipe!.grindUm).toBeLessThan(grindBefore);

        // Try #2: Save & Lock Gold -> atomically saves + locks Gold Cup!
        runtime1.uiActions.onSaveTastingAndApplyDialIn(
          {
            scoreKind: "quick",
            coffeeId: onyxId,
            ratingStars: 5,
            makeAgain: "yes",
            quickAreas: { taste: "good", sweetness: "good", acidity: "good", body: "good" },
            flavorsLiked: ["Peach", "Jasmine"],
            flavorsNotLiked: [],
            symptom: "great",
            generalNotes: "Sweet, juicy peach tea finish.",
          },
          "save_and_lock_gold",
        );
        const afterGoldVm = runtime1.getUiViewModel();
        expect(afterGoldVm.counts.goldCount).toBeGreaterThanOrEqual(1);

        // 6. Dedicated #/shelf Visual Inventory, Freezer Vault, Remaining Grams & Try #1 -> #2 Diffs
        runtime1.uiActions.onSetBagStorageStatus(onyxId, "freezer");
        runtime1.uiActions.onSetBagRemainingGrams(onyxId, 192);
        const shelfVm = runtime1.getUiViewModel();
        const onyxCard = shelfVm.shelfBags.find((b) => b.bag.id === onyxId)!;
        expect(onyxCard).toBeDefined();
        expect(onyxCard.storageStatus).toBe("freezer");
        expect(onyxCard.bag.isFrozen).toBe(true);
        expect(onyxCard.bag.finished).toBe(false);
        expect(onyxCard.freshnessBadge).toContain("Frozen in Vault");
        expect(onyxCard.remainingWeightG).toBe(192);
        expect(onyxCard.estimatedCupsLeft).toBe(10);
        expect(onyxCard.hasGoldLock).toBe(true);
        expect(onyxCard.tryHistory.length).toBe(2);
        expect(onyxCard.tryHistory[0]!.tryNumber).toBe(1);
        expect(onyxCard.tryHistory[1]!.tryNumber).toBe(2);
        expect(onyxCard.tryHistory[1]!.deltaFromPrevLabel).toMatch(/finer|★|Gold/i);

        // 7. 4-Tier Zero-CDN Bag Photo Scanner (PNG tEXt metadata + BarcodeDetector xBloom QR + Graceful Empty Fallback)
        const pngBytes = buildPngWithTextChunk(
          "Description",
          "Roaster: Sey Coffee\nCoffee Name: Worka Sakaro\nOrigin: Ethiopia\nProcess: Washed\nRoast Level: Light\nTasting Notes: Jasmine, White Peach, Bergamot",
        );
        const pngFile = {
          name: "IMG_9021.png",
          type: "image/png",
          arrayBuffer: async () => pngBytes.buffer.slice(0),
        } as unknown as File;
        const pngScan = await runtime1.uiActions.onScanBagPhoto(pngFile);
        expect(pngScan.previewDataUrl.startsWith("data:image/png;base64,")).toBe(true);
        expect(pngScan.methodUsed).toContain("image-metadata");
        expect(pngScan.parsedBag?.roaster).toMatch(/Sey/i);
        expect(pngScan.parsedBag?.origin).toMatch(/Ethiopia/i);
        expect(runtime1.getUiViewModel().lastBagPhotoScan?.extractedText).toContain("Worka Sakaro");

        // Graceful fallback on empty / unsupported photo (never throws on Safari/Firefox/Happy-DOM)
        const emptyFile = {
          name: "IMG_4412.jpg",
          type: "image/jpeg",
          arrayBuffer: async () => new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer,
        } as unknown as File;
        const emptyScan = await runtime1.uiActions.onScanBagPhoto(emptyFile);
        expect(emptyScan.parsedBag).toBeNull();
        expect(emptyScan.guidance.length).toBeGreaterThan(20);

        // BarcodeDetector QR auto-route into xBloom recipe import!
        const origBarcodeDetector = (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector;
        try {
          (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector = class MockBarcodeDetector {
            async detect(): Promise<Array<{ rawValue: string }>> {
              return [{ rawValue: "https://share-h5.xbloom.com/?xid=S13QR1" }];
            }
          };
          const qrScan = await runtime1.uiActions.onScanBagPhoto(emptyFile);
          expect(qrScan.detectedXbloomUrl).toBe("https://share-h5.xbloom.com/?xid=S13QR1");
          expect(qrScan.methodUsed).toContain("barcode-detector");
        } finally {
          if (origBarcodeDetector === undefined) {
            delete (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector;
          } else {
            (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector = origBarcodeDetector;
          }
        }

        // 8. <= 4-Tap Café Usual Orders (BT-133) preserving all 26 columns + rawExtra
        runtime1.uiActions.onSaveShopDrink({
          shop: "Sightglass Coffee",
          drink: "Latte",
          hotOrIced: "Iced",
          milk: "Oat",
          size: "Medium (12 oz)",
          price: 6.25,
          currency: "$",
          favorite: true,
          iceLevel: "Light ice",
          rating: 5,
        });
        const shopVm = runtime1.getUiViewModel();
        expect(shopVm.usualCafeOrders.length).toBeGreaterThanOrEqual(1);
        const usualPreset = shopVm.usualCafeOrders[0]!;
        expect(usualPreset.shop).toBe("Sightglass Coffee");
        expect(usualPreset.milk).toBe("Oat");
        const countBefore = shopVm.counts.cafeCount;
        runtime1.uiActions.onLogUsualCafeOrder(usualPreset.id);
        const afterUsualVm = runtime1.getUiViewModel();
        expect(afterUsualVm.counts.cafeCount).toBe(countBefore + 1);
        const clonedDrink = afterUsualVm.shopDrinks.find((d) => d.shop === "Sightglass Coffee")!;
        expect(clonedDrink.milk).toBe("Oat");
        expect(clonedDrink.hotOrIced).toBe("Iced");
        expect(clonedDrink.rawExtra["ice_level"]).toBe("Light ice");

        // 9. Lossless v6 JSON & 129-column CSV export round-trip check
        const v6Json = exportSaveV6Json(runtime1.workspace.getWorkspace(), { pretty: false });
        const reimported = importSaveData(v6Json);
        expect(reimported.historyHeaders.length).toBe(129);
        expect(reimported.tastings.length).toBe(runtime1.workspace.getWorkspace().tastings.length);
        const csvOut = exportHistoryCsv(runtime1.workspace.getWorkspace());
        const headerCols = csvOut.split(/\r?\n/)[0]!.split(",");
        expect(headerCols.length).toBe(129);

        // 10. BT-153 Stage3DBridge syncs displayMode BEFORE reparenting (zero stale zoomed slab)
        const callOrder: string[] = [];
        const makeBoxHost = (): HTMLElement => {
          const el = document.createElement("div");
          document.body.appendChild(el);
          Object.defineProperty(el, "clientWidth", { value: 390, configurable: true });
          Object.defineProperty(el, "clientHeight", { value: 280, configurable: true });
          el.getBoundingClientRect = () =>
            ({ left: 0, top: 0, right: 390, bottom: 280, width: 390, height: 280, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
          return el;
        };
        const h1 = makeBoxHost();
        const h2 = makeBoxHost();
        const bridge = createStage3DBridge({
          initialDisplayMode: "brew",
          createStage: () =>
            ({
              attachToHost: vi.fn(async () => undefined),
              reparent: vi.fn(() => callOrder.push("reparent")),
              setPaused: vi.fn(),
              setDisplayMode: vi.fn((m: string) => callOrder.push(`mode:${m}`)),
              updateState: vi.fn(),
              setScaleReadout: vi.fn(),
              setBarIntentFocus: vi.fn(),
              setCameraPreset: vi.fn(),
              resizeToHost: vi.fn(() => callOrder.push("resize")),
              resetCamera: vi.fn(),
              getDiagnostics: () => ({
                initialized: true,
                disposed: false,
                backend: "webgl2",
                viewportMode: "mobile-portrait",
                displayMode: "bar-welcome",
                cameraPreset: "bar",
                barIntentFocus: "none",
                canvasWidth: 390,
                canvasHeight: 280,
                quality: {
                  tier: "high",
                  fpsEma: 60,
                  frameMsEma: 16.6,
                  viewResolution: 2,
                  shadowQuality: "medium",
                  shadowFilter: "pcf",
                  shadowsEnabled: true,
                  particleBudget01: 1,
                  reducedMotion: false,
                  supportsFloatColorBuffer: true,
                },
                activeMethodId: "v60",
                activePhase: "idle",
                cameraFocal: { x: 0.5, y: 0.5 },
                beanjaminGlbLoaded: true,
                beanjaminClip: "idle_v2",
                kettleGlbLoaded: true,
                iblActive: true,
                cachedVesselCount: 1,
              }),
              dispose: vi.fn(),
            }) as unknown as BrewStage3D,
        });
        await bridge.attach(h1, runtime1.getUiViewModel().scene3d, "brew");
        callOrder.length = 0;
        await bridge.attach(h2, runtime1.getUiViewModel().scene3d, "bar-welcome");
        expect(callOrder.indexOf("mode:bar-welcome")).toBeGreaterThanOrEqual(0);
        expect(callOrder.indexOf("mode:bar-welcome")).toBeLessThan(callOrder.indexOf("reparent"));
        expect(callOrder).toContain("resize");
        bridge.dispose();
      } finally {
        runtime1.dispose();
      }

      // 11. Cold reload persistence of Freezer Vault & Remaining Grams override (0 data loss!)
      window.location.hash = "#/shelf";
      const root2 = document.createElement("div");
      document.body.appendChild(root2);
      const runtime2 = bootstrapApp(root2);
      try {
        const vm2 = runtime2.getUiViewModel();
        expect(vm2.route).toBe("shelf");
        const reloadedOnyx = vm2.shelfBags.find((b) => b.bag.id === onyxId)!;
        expect(reloadedOnyx).toBeDefined();
        expect(reloadedOnyx.storageStatus).toBe("freezer");
        expect(reloadedOnyx.remainingWeightG).toBe(192);
        expect(reloadedOnyx.hasGoldLock).toBe(true);

        // Clearing remainingGramsOverride falls back to automatic dose-deducted grams
        runtime2.uiActions.onSetBagRemainingGrams(onyxId, null);
        const autoOnyx = runtime2.getUiViewModel().shelfBags.find((b) => b.bag.id === onyxId)!;
        expect(autoOnyx.remainingWeightG).not.toBe(192);
        expect(autoOnyx.remainingWeightG).toBeGreaterThan(200);
      } finally {
        runtime2.dispose();
        window.location.hash = prevHash;
      }
    },
    25_000,
  );

  it(
    "S14-V21-PHILIPS-5500-BT158-AUTO-DECREMENT-BLE-AND-3D-TAPS-E2E: 26th brewer philips5500 + ceramic auto-restore, SAS/AquaClean persistence, BT-158 Morning Tide shelf history, auto-decrement bag weight + $/cup + Load Try, kettleHeatingMode, #/ 3D prop taps, BT-159 BLE hub, BT-161 2-step Delete, BT-162 zero stall toast",
    async () => {
      localStorage.clear();
      sessionStorage.clear();
      const prevHash = window.location.hash;
      window.location.hash = "#/home";

      const legacySave = JSON.stringify({
        schema: "beantelligence-save-v6",
        version: 6,
        exportedAt: "2026-12-31T12:00:00.000Z",
        keys: {
          "brew-and-cup-history-v1": [
            "schema_version,id,coffee_id,saved_at,cupping_date,mode,roaster,coffee_name,origin,process,roast_level,elevation_class,brew_method,brew_attempt,brew_grind_setting,brew_out_g,brew_tds_pct,brew_technique_detail,my_rating_stars,general_notes",
            `6,taste-morning-tide,e0a5c349-6b2a-44a8-9b3b-a51311bb5f97,2026-12-20T08:00:00Z,2026-12-20,quick,Tony's Coffee,Morning Tide,Colombia,washed,medium,high,Philips 5500 LatteGo,1,6,270,2.4,"Americano, strength 5, temperature 3, coffee 30 to 40 mL, ExtraShot, water 100 to 140 mL",4.5,Smooth rich morning americano`,
          ].join("\n"),
          "brew-and-cup-prices-v1": [
            "coffee,roaster,currency,bag price,bag size,size unit,dose (g),cost per cup,cups per day,cost per month,date,kind,roast date,finished,city,state,roast level,rem_g",
            "Jorge Tajas,Zoka Coffee,$,27,340.2,g,16,1.27,1,38.1,2026-12-18,bag,2026-12-10,,Seattle,WA,medium_light,280.2",
          ].join("\n"),
        },
        extraKeys: {},
      });

      const root1 = document.createElement("div");
      document.body.appendChild(root1);
      const runtime1 = bootstrapApp(root1);
      let jorgeId = "";
      let morningTideId = "";

      try {
        await runtime1.uiActions.onImportSaveFile({
          name: "s14-legacy-philips-zoka.json",
          text: async () => legacySave,
        } as File);

        const vmImported = runtime1.getUiViewModel();
        const morningCard = vmImported.shelfBags.find((b) => b.bag.name === "Morning Tide")!;
        const jorgeCard = vmImported.shelfBags.find((b) => b.bag.name === "Jorge Tajas")!;
        expect(morningCard).toBeDefined();
        expect(jorgeCard).toBeDefined();
        morningTideId = morningCard.bag.id;
        jorgeId = jorgeCard.bag.id;

        // 1. BT-158: Morning Tide legacy Philips 5500 try renders complete real data with ZERO "--"
        expect(morningCard.tryHistory.length).toBe(1);
        const mtTry = morningCard.tryHistory[0]!;
        expect(mtTry.grindLabel).toBe("Hopper Step 6");
        expect(mtTry.tempLabel).toContain("201°F");
        expect(mtTry.ratioLabel).toContain("20.3g");
        expect(mtTry.ratioLabel).toContain("270g");
        expect(mtTry.summaryNotes).toContain("Americano");
        expect(mtTry.summaryNotes).toContain("Extra Shot");
        expect(mtTry.summaryNotes).toContain("2.40% TDS");

        // 2. BT-187: $/cup badge computed from price * (dose/bagWeight) + Spouse-proof inventory
        // NEVER auto-decrements legacy priceBags.rem_g (280.2g stays 280.2g cleanly!)
        expect(jorgeCard.costPerCupLabel).toBe("$1.27/cup");
        expect(jorgeCard.remainingWeightG).toBe(280.2);
        runtime1.uiActions.onSelectCoffee(jorgeId);
        runtime1.uiActions.onSelectMethod("v60");
        runtime1.uiActions.onSetDoseOverride(18);
        runtime1.uiActions.onSaveTastingAndApplyDialIn(
          {
            scoreKind: "quick",
            coffeeId: jorgeId,
            ratingStars: 4.5,
            makeAgain: "yes",
            quickAreas: { taste: "good", sweetness: "good" },
            flavorsLiked: ["Caramel"],
            flavorsNotLiked: [],
            symptom: "great",
            generalNotes: "Crisp caramel finish.",
          },
          "save_only",
        );
        const jorgeAfterBrew = runtime1
          .getUiViewModel()
          .shelfBags.find(
            (b) =>
              b.bag.id === jorgeId ||
              b.bag.coffeeId === jorgeCard.bag.coffeeId ||
              Boolean(b.bag.legacyCoffeeIds?.includes(jorgeId)),
          )!;
        expect(jorgeAfterBrew).toBeDefined();
        expect(jorgeAfterBrew.remainingWeightG).toBe(280.2);
        expect(runtime1.getUiViewModel().activeCoffeeId).toBe(jorgeAfterBrew.bag.id);
        jorgeId = jorgeAfterBrew.bag.id;

        // 3. 26th Brewer philips5500 + 'philips-5500-ceramic' auto-pairing & standalone grinder restore (BT-140 parity)
        runtime1.uiActions.onNavigate("gear");
        runtime1.uiActions.onSelectGrinder("timemore-s3");
        runtime1.uiActions.onSelectMethod("philips5500");
        expect(runtime1.getUiViewModel().activeMethodId).toBe("philips5500");
        expect(runtime1.getUiViewModel().activeGrinderId).toBe("philips-5500-ceramic");
        expect(runtime1.getUiViewModel().activeRecipe!.methodId).toBe("philips5500");

        // Philips 5500 20-drink cockpit mounts visibly on #/gear across all 3 tabs (7 Black + 5 LatteGo + 8 Iced = 20)
        const philipsCockpit = root1.querySelector<HTMLElement>('[data-screen="gear"] .bt-philips-cockpit')!;
        expect(philipsCockpit).not.toBeNull();
        expect(philipsCockpit.classList.contains("kp-hidden")).toBe(false);
        let totalPhilipsDrinks = 0;
        for (const grp of ["black", "milk", "iced"]) {
          philipsCockpit.querySelector<HTMLButtonElement>(`[data-ph-group="${grp}"]`)!.click();
          totalPhilipsDrinks += philipsCockpit.querySelectorAll("[data-ph-drink]").length;
        }
        philipsCockpit.querySelector<HTMLButtonElement>('[data-ph-group="black"]')!.click();
        expect(totalPhilipsDrinks).toBe(20);
        expect(philipsCockpit.querySelector("#bt-philips-match-bean")).not.toBeNull();
        expect(philipsCockpit.querySelector("#bt-philips-hopper-finer")).not.toBeNull();
        expect(philipsCockpit.querySelector("#bt-philips-hopper-coarser")).not.toBeNull();

        // Changing hopperStep arms SAS 3-shot settling counter; saving tasting decrements SAS & increments AquaClean!
        runtime1.uiActions.onUpdatePhilipsMachine({
          drink: "americano",
          hopperStep: 4,
          aromaStrength: 5,
          extraShot: true,
          temp: "high",
        });
        expect(runtime1.getUiViewModel().philipsMachine.hopperStep).toBe(4);
        expect(runtime1.getUiViewModel().philipsMachine.sasShotsRemaining).toBe(3);
        const aquaBefore = runtime1.getUiViewModel().philipsMachine.aquaCleanCupsUsed;

        runtime1.uiActions.onSaveTastingAndApplyDialIn(
          {
            scoreKind: "quick",
            coffeeId: morningTideId,
            ratingStars: 5,
            makeAgain: "yes",
            quickAreas: { taste: "good" },
            flavorsLiked: ["Cocoa"],
            flavorsNotLiked: [],
            symptom: "great",
            generalNotes: "Dialed Philips 5500 Americano.",
          },
          "save_only",
        );
        expect(runtime1.getUiViewModel().philipsMachine.sasShotsRemaining).toBe(2);
        expect(runtime1.getUiViewModel().philipsMachine.aquaCleanCupsUsed).toBe(aquaBefore + 1);
        const latestSavedPhilips = runtime1.getUiViewModel().tastings[0]!;
        expect(latestSavedPhilips.brew.techniqueDetail).toContain("Americano");
        expect(latestSavedPhilips.brew.techniqueDetail).toContain("ExtraShot");

        // Match Active Bean adapts Philips settings cleanly
        runtime1.uiActions.onMatchPhilipsMachineToActiveBean();
        expect(runtime1.getUiViewModel().philipsMachine.hopperStep).toBeGreaterThanOrEqual(2);

        // Switching away from philips5500 back to V60 restores Timemore S3!
        runtime1.uiActions.onSelectMethod("v60");
        expect(runtime1.getUiViewModel().activeGrinderId).toBe("timemore-s3");

        // 4. Load & Brew This Exact Try -> loads Morning Tide's historical Philips 5500 try straight into #/brew!
        runtime1.uiActions.onLoadHistoricalTryToBrew("taste-morning-tide");
        const loadedTryVm = runtime1.getUiViewModel();
        expect(loadedTryVm.route).toBe("brew");
        expect(loadedTryVm.activeCoffeeId).toBe(morningTideId);
        expect(loadedTryVm.activeMethodId).toBe("philips5500");
        expect(loadedTryVm.activeGrinderId).toBe("philips-5500-ceramic");
        expect(loadedTryVm.philipsMachine.hopperStep).toBe(6);
        expect(loadedTryVm.philipsMachine.extraShot).toBe(true);

        // 5. BT-162: Toggling Stall Rescue on #/brew MUST NOT emit a top .bt-toast covering the 3D top plaque!
        runtime1.uiActions.onSelectMethod("v60");
        runtime1.uiActions.onToggleMidBrewStallRescue(true);
        expect(runtime1.getUiViewModel().stallRescueActive).toBe(true);
        expect(runtime1.getUiViewModel().toast).toBeNull();
        runtime1.uiActions.onToggleMidBrewStallRescue(false);

        // 6. Kettle Heating Mode ('pid' vs 'stovetop') adjusts evaporation buffer & persists!
        const pidEvap = runtime1.getUiViewModel().activeRecipe!.kettleFill?.evapLossG ?? 0;
        runtime1.uiActions.onSetKettleHeatingMode("stovetop");
        expect(runtime1.getUiViewModel().kettleHeatingMode).toBe("stovetop");
        const stoveEvap = runtime1.getUiViewModel().activeRecipe!.kettleFill?.evapLossG ?? 0;
        expect(stoveEvap).toBeGreaterThanOrEqual(pidEvap);

        // 7. BT-159: Settings Drawer Bluetooth & Smart Gear Hub renders xBloom BLE, BLE Scale & DiFluid R2 buttons
        const settingsBtn = root1.querySelector<HTMLButtonElement>("[data-open-settings]")!;
        settingsBtn.click();
        expect(root1.querySelector("#bt-settings-ble-hub")).not.toBeNull();
        expect(root1.querySelector("#bt-settings-ble-xbloom")).not.toBeNull();
        expect(root1.querySelector("#bt-settings-ble-scale")).not.toBeNull();
        expect(root1.querySelector("#bt-settings-ble-difluid")).not.toBeNull();
        root1.querySelector<HTMLButtonElement>("[data-close-settings]")!.click();

        // 8. BT-161: 2-step Delete -> Confirm inside CoffeePickerDropdown, #/shelf, AND #/entry?edit=
        runtime1.uiActions.onNavigate("gear");
        const pickerToggle = root1.querySelector<HTMLButtonElement>('[data-screen="gear"] [data-cp-toggle]')!;
        pickerToggle.click();
        expect(pickerToggle.getAttribute("aria-expanded")).toBe("true");
        const delBtn1 = root1.querySelector<HTMLButtonElement>(
          `[data-screen="gear"] [data-cp-delete="${jorgeId}"]`,
        )!;
        expect(delBtn1).not.toBeNull();
        expect(delBtn1.textContent).toContain("Delete");
        // Tap #1 arms Confirm delete? AND keeps the dropdown open without deleting!
        delBtn1.click();
        expect(pickerToggle.getAttribute("aria-expanded")).toBe("true");
        expect(runtime1.getUiViewModel().coffees.some((c) => c.id === jorgeId)).toBe(true);
        const delBtn2 = root1.querySelector<HTMLButtonElement>(
          `[data-screen="gear"] [data-cp-delete="${jorgeId}"]`,
        )!;
        expect(delBtn2.textContent).toMatch(/Confirm delete/i);
        // Tap #2 deletes cleanly!
        delBtn2.click();
        expect(runtime1.getUiViewModel().coffees.some((c) => c.id === jorgeId)).toBe(false);

        // 8b. #/shelf Gold Winners filter + BT-161 2-step Delete on #/shelf + BT-161 2-step Delete on #/entry?edit=
        const shelfExtraBag = runtime1.uiActions.onQuickAddCoffee("Heart Stereo Blend, Colombia Washed", false);
        const entryExtraBag = runtime1.uiActions.onQuickAddCoffee("Sey Los Nogales, Colombia Washed", false);
        runtime1.uiActions.onNavigate("shelf");
        const goldFilterBtn = root1.querySelector<HTMLButtonElement>("#bt-shelf-gold-filter")!;
        expect(goldFilterBtn).not.toBeNull();
        goldFilterBtn.click();
        expect(goldFilterBtn.getAttribute("aria-pressed")).toBe("true");
        goldFilterBtn.click();
        expect(goldFilterBtn.getAttribute("aria-pressed")).toBe("false");

        const shelfManageBtn = root1.querySelector<HTMLButtonElement>(
          `[data-screen="shelf"] [data-shelf-manage="${shelfExtraBag!.id}"]`,
        )!;
        expect(shelfManageBtn).not.toBeNull();
        shelfManageBtn.click();
        const shelfDel1 = root1.querySelector<HTMLButtonElement>(
          `[data-screen="shelf"] [data-shelf-delete="${shelfExtraBag!.id}"]`,
        )!;
        expect(shelfDel1).not.toBeNull();
        shelfDel1.click();
        expect(runtime1.getUiViewModel().coffees.some((c) => c.id === shelfExtraBag!.id)).toBe(true);
        const shelfDel2 = root1.querySelector<HTMLButtonElement>(
          `[data-screen="shelf"] [data-shelf-delete="${shelfExtraBag!.id}"]`,
        )!;
        expect(shelfDel2.textContent).toMatch(/Confirm Delete/i);
        shelfDel2.click();
        expect(runtime1.getUiViewModel().coffees.some((c) => c.id === shelfExtraBag!.id)).toBe(false);

        runtime1.uiActions.onStartEditCoffee(entryExtraBag!.id);
        const entryDelBtn = root1.querySelector<HTMLButtonElement>("#bt-entry-delete-bag")!;
        expect(entryDelBtn).not.toBeNull();
        expect(entryDelBtn.classList.contains("kp-hidden")).toBe(false);
        entryDelBtn.click();
        expect(runtime1.getUiViewModel().coffees.some((c) => c.id === entryExtraBag!.id)).toBe(true);
        expect(entryDelBtn.textContent).toMatch(/Confirm Delete/i);
        entryDelBtn.click();
        expect(runtime1.getUiViewModel().coffees.some((c) => c.id === entryExtraBag!.id)).toBe(false);

        // 9. Stage3DBridge forwards setHomePropTapHandler cleanly to BrewStage3D
        let capturedTapHandler: ((prop: "kettle" | "cup_beanjamin" | "shelf_bag") => void) | null = null;
        const propBridge = createStage3DBridge({
          initialDisplayMode: "bar-welcome",
          createStage: () =>
            ({
              attachToHost: vi.fn(async () => undefined),
              reparent: vi.fn(),
              setPaused: vi.fn(),
              setDisplayMode: vi.fn(),
              updateState: vi.fn(),
              setScaleReadout: vi.fn(),
              setBarIntentFocus: vi.fn(),
              setCameraPreset: vi.fn(),
              setHomePropTapHandler: vi.fn((cb) => {
                capturedTapHandler = cb;
              }),
              resizeToHost: vi.fn(),
              resetCamera: vi.fn(),
              getDiagnostics: () => ({
                initialized: true,
                disposed: false,
                backend: "webgl2",
                viewportMode: "desktop",
                displayMode: "bar-welcome",
                cameraPreset: "bar",
                barIntentFocus: "none",
                canvasWidth: 640,
                canvasHeight: 480,
                quality: {
                  tier: "high",
                  fpsEma: 60,
                  frameMsEma: 16.6,
                  viewResolution: 1,
                  shadowQuality: "medium",
                  shadowFilter: "pcf",
                  shadowsEnabled: true,
                  particleBudget01: 1,
                  reducedMotion: false,
                  supportsFloatColorBuffer: true,
                },
                activeMethodId: "v60",
                activePhase: "idle",
                cameraFocal: { x: 0.5, y: 0.5 },
                beanjaminGlbLoaded: true,
                beanjaminClip: "idle_v2",
                kettleGlbLoaded: true,
                iblActive: true,
                cachedVesselCount: 1,
              }),
              dispose: vi.fn(),
            }) as unknown as BrewStage3D,
        });
        const tapEvents: string[] = [];
        propBridge.setHomePropTapHandler((prop) => tapEvents.push(prop));
        const tapHost = document.createElement("div");
        document.body.appendChild(tapHost);
        Object.defineProperty(tapHost, "clientWidth", { value: 640, configurable: true });
        Object.defineProperty(tapHost, "clientHeight", { value: 480, configurable: true });
        tapHost.getBoundingClientRect = () =>
          ({ left: 0, top: 0, right: 640, bottom: 480, width: 640, height: 480, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
        await propBridge.attach(tapHost, runtime1.getUiViewModel().scene3d, "bar-welcome");
        expect(capturedTapHandler).not.toBeNull();
        capturedTapHandler!("shelf_bag");
        capturedTapHandler!("kettle");
        capturedTapHandler!("cup_beanjamin");
        expect(tapEvents).toEqual(["shelf_bag", "kettle", "cup_beanjamin"]);
        propBridge.dispose();
      } finally {
        runtime1.dispose();
      }

      // 10. Cold reload persistence of Philips 5500 state & kettleHeatingMode
      window.location.hash = "#/gear";
      const root2 = document.createElement("div");
      document.body.appendChild(root2);
      const runtime2 = bootstrapApp(root2);
      try {
        expect(runtime2.getUiViewModel().kettleHeatingMode).toBe("stovetop");
        expect(runtime2.getUiViewModel().philipsMachine.hopperStep).toBe(6);
        expect(runtime2.getUiViewModel().philipsMachine.extraShot).toBe(true);
      } finally {
        runtime2.dispose();
        window.location.hash = prevHash;
      }
    },
    25_000,
  );

  it("BT-164, BT-165, BT-167 & BT-170: 'auto' camera preset, 26-brewer stepActionKind & Hario Switch/Clever valveOpen false->true, Kalita variant persistence, Quick Taste setupOverride, and BLE scale auto-start + carry-forward", async () => {
    const bag: CoffeeBag = {
      id: "bt-164-switch-bag",
      coffeeId: "bt-164-switch-bag",
      roaster: "Onyx Coffee Lab",
      name: "Monarch",
      origin: "Colombia",
      species: "arabica",
      blend: false,
      roastLevel: "medium",
      process: "washed",
      decaf: false,
      elevationClass: "high",
      bagNotes: ["Dark Chocolate", "Molasses"],
    };

    // 1. BT-164: Clever Dripper full steep-and-release: idle=false -> fill=false -> steep=false -> drain=true (valve_release) -> complete=true
    const cleverRecipe = synthesizeBrewRecipe({
      coffee: bag,
      methodId: "clever",
      techniqueId: "standard",
      grinderId: "timemore-s3",
    });
    let cleverClockMs = 0;
    const cleverTimer = createBrewTimer({
      initialPlan: createPlanFromRecipe(cleverRecipe, bag.roastLevel),
      now: () => cleverClockMs,
      tickIntervalMs: 10_000,
    });
    try {
      expect(cleverTimer.getSnapshot().scene3d.valveOpen).toBe(false);
      expect(cleverTimer.getSnapshot().scene3d.stepProgress01).toBe(0);
      expect(cleverTimer.getSnapshot().scene3d.activeStepAction).toBe("idle");

      cleverTimer.start();
      const fillStep = cleverRecipe.steps.find((s) => s.valveState === "closed" && s.pourWaterG > 0)!;
      const steepStep = cleverRecipe.steps.find((s) => s.kind === "steep")!;
      const drainStep = cleverRecipe.steps.find((s) => s.kind === "drawdown")!;
      expect(fillStep).toBeDefined();
      expect(steepStep).toBeDefined();
      expect(drainStep).toBeDefined();

      cleverClockMs = ((fillStep.startTimeS + fillStep.endTimeS) / 2) * 1000;
      const fillSnap = cleverTimer.tick(cleverClockMs);
      expect(fillSnap.scene3d.valveOpen).toBe(false);
      expect(fillSnap.scene3d.stepProgress01).toBeGreaterThan(0.2);
      expect(fillSnap.scene3d.stepProgress01).toBeLessThan(0.8);

      cleverClockMs = ((steepStep.startTimeS + steepStep.endTimeS) / 2) * 1000;
      const steepSnap = cleverTimer.tick(cleverClockMs);
      expect(steepSnap.scene3d.valveOpen).toBe(false);
      expect(steepSnap.scene3d.stepActionKind).toBe("steep");

      cleverClockMs = ((drainStep.startTimeS + drainStep.endTimeS) / 2) * 1000;
      const drainSnap = cleverTimer.tick(cleverClockMs);
      expect(drainSnap.scene3d.valveOpen).toBe(true);
      expect(drainSnap.scene3d.stepActionKind).toBe("valve_release");
      expect(drainSnap.scene3d.activeStepKind).toBe("valve_release");
      expect(drainSnap.scene3d.activeStepAction).toContain("drawdown");

      cleverClockMs = (cleverRecipe.totalTimeS + 5) * 1000;
      const doneSnap = cleverTimer.tick(cleverClockMs);
      expect(doneSnap.status).toBe("complete");
      expect(doneSnap.scene3d.valveOpen).toBe(true);
      expect(doneSnap.scene3d.stepProgress01).toBe(1);
    } finally {
      cleverTimer.dispose();
    }

    // 2. BT-164: Hario Switch hybrid: idle=false -> Closed-Valve Steep valveOpen=false (steep) -> Release Valve & Drain valveOpen=true (valve_release)
    const switchRecipe = synthesizeBrewRecipe({
      coffee: bag,
      methodId: "switch",
      techniqueId: "standard",
      grinderId: "timemore-s3",
    });
    let switchClockMs = 0;
    const switchTimer = createBrewTimer({
      initialPlan: createPlanFromRecipe(switchRecipe, bag.roastLevel),
      now: () => switchClockMs,
      tickIntervalMs: 10_000,
    });
    try {
      expect(switchTimer.getSnapshot().scene3d.valveOpen).toBe(false);
      switchTimer.start();
      const closedSteep = switchRecipe.steps.find((s) => s.valveState === "closed")!;
      const openDrain = switchRecipe.steps.find((s) => s.kind === "drawdown")!;
      expect(closedSteep).toBeDefined();
      expect(openDrain).toBeDefined();

      switchClockMs = ((closedSteep.startTimeS + closedSteep.endTimeS) / 2) * 1000;
      const swSteepSnap = switchTimer.tick(switchClockMs);
      expect(swSteepSnap.scene3d.valveOpen).toBe(false);
      expect(swSteepSnap.scene3d.stepActionKind).toBe("steep");

      switchClockMs = ((openDrain.startTimeS + openDrain.endTimeS) / 2) * 1000;
      const swDrainSnap = switchTimer.tick(switchClockMs);
      expect(swDrainSnap.scene3d.valveOpen).toBe(true);
      expect(swDrainSnap.scene3d.stepActionKind).toBe("valve_release");
      expect(swDrainSnap.scene3d.activeStepKind).toBe("valve_release");
    } finally {
      switchTimer.dispose();
    }

    // 3. BT-164: Method-specific stepActionKind across AeroPress (plunge), Flair 58 (lever_pull), Ceado Hoop (moat_pour), Siphon (siphon_up -> siphon_down)
    for (const check of [
      { methodId: "aeropress" as const, stepMatch: (s: { kind: string }) => s.kind === "press", expected: "plunge" },
      { methodId: "flair_58" as const, stepMatch: (s: { kind: string }) => s.kind === "press" || s.kind === "pour", expected: "lever_pull" },
      { methodId: "ceado_hoop" as const, stepMatch: (s: { kind: string }) => s.kind === "pour", expected: "moat_pour" },
      { methodId: "siphon" as const, stepMatch: (s: { kind: string }) => s.kind === "drawdown", expected: "siphon_down" },
    ]) {
      const rec = synthesizeBrewRecipe({ coffee: bag, methodId: check.methodId, techniqueId: "standard", grinderId: "timemore-s3" });
      let clk = 0;
      const t = createBrewTimer({ initialPlan: createPlanFromRecipe(rec, bag.roastLevel), now: () => clk, tickIntervalMs: 10_000 });
      t.start();
      const target = rec.steps.find(check.stepMatch) ?? rec.steps[rec.steps.length - 1]!;
      clk = ((target.startTimeS + target.endTimeS) / 2) * 1000;
      const snap = t.tick(clk);
      expect(snap.scene3d.stepActionKind).toBe(check.expected);
      t.dispose();
    }

    // 4. BT-164: Stage3DBridge forwards 'auto' default camera preset on #/brew attach & explicit setCameraPreset('auto')
    const presetCalls: string[] = [];
    const camBridge = createStage3DBridge({
      initialDisplayMode: "brew",
      createStage: () =>
        ({
          attachToHost: vi.fn(async () => undefined),
          reparent: vi.fn(),
          setPaused: vi.fn(),
          setDisplayMode: vi.fn(),
          updateState: vi.fn(),
          setScaleReadout: vi.fn(),
          setBarIntentFocus: vi.fn(),
          setCameraPreset: vi.fn((p: string) => presetCalls.push(p)),
          resizeToHost: vi.fn(),
          resetCamera: vi.fn(),
          getDiagnostics: () => ({
            initialized: true,
            disposed: false,
            backend: "webgl2",
            viewportMode: "desktop",
            displayMode: "brew",
            cameraPreset: "auto",
            barIntentFocus: "none",
            canvasWidth: 640,
            canvasHeight: 480,
            quality: {
              tier: "high",
              fpsEma: 60,
              frameMsEma: 16.6,
              viewResolution: 1,
              shadowQuality: "medium",
              shadowFilter: "pcf",
              shadowsEnabled: true,
              particleBudget01: 1,
              reducedMotion: false,
              supportsFloatColorBuffer: true,
            },
            activeMethodId: "switch",
            activePhase: "idle",
            cameraFocal: { x: 0.5, y: 0.5 },
            beanjaminGlbLoaded: true,
            beanjaminClip: "idle_v2",
            kettleGlbLoaded: true,
            iblActive: true,
            cachedVesselCount: 1,
          }),
          dispose: vi.fn(),
        }) as unknown as BrewStage3D,
    });
    const host = document.createElement("div");
    document.body.appendChild(host);
    Object.defineProperty(host, "clientWidth", { value: 640, configurable: true });
    Object.defineProperty(host, "clientHeight", { value: 480, configurable: true });
    host.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 640, bottom: 480, width: 640, height: 480, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    await camBridge.attach(host, switchTimer.getSnapshot().scene3d, "brew");
    expect(presetCalls).toContain("auto");
    camBridge.setCameraPreset("pour");
    camBridge.setCameraPreset("auto");
    expect(presetCalls.slice(-2)).toEqual(["pour", "auto"]);
    camBridge.dispose();

    // 5. BT-165 (kalitaVariant persistence & scene3d forwarding), BT-167 (Quick Taste setupOverride), BT-170 (BLE scale auto-start & measured carry-forward)
    localStorage.clear();
    sessionStorage.clear();
    const prevHash = window.location.hash;
    window.location.hash = "#/gear";
    const appRoot = document.createElement("div");
    document.body.appendChild(appRoot);
    const rt = bootstrapApp(appRoot);
    try {
      rt.uiActions.onSaveCoffee(bag, false);
      rt.uiActions.onSelectMethod("kalita");
      expect(rt.getUiViewModel().kalitaVariant).toBe("wave_185_steel");
      expect((rt.getUiViewModel().scene3d as { kalitaVariant?: string }).kalitaVariant).toBe("wave_185_steel");

      rt.uiActions.onSelectKalitaVariant!("tsubame_155_copper");
      expect(rt.getUiViewModel().kalitaVariant).toBe("tsubame_155_copper");
      expect((rt.getUiViewModel().scene3d as { kalitaVariant?: string }).kalitaVariant).toBe("tsubame_155_copper");
      expect(rt.getUiViewModel().activeRecipe).not.toBeNull();

      rt.uiActions.onSelectKalitaVariant!("kalita_102_trapezoid");
      expect(rt.getUiViewModel().kalitaVariant).toBe("kalita_102_trapezoid");
      expect((rt.getUiViewModel().scene3d as { kalitaVariant?: string }).kalitaVariant).toBe("kalita_102_trapezoid");

      // BT-167: Quick Taste optional setupOverride persists exact off-timer brewer/grind/dose/water/temp/time (supports both brewMethod label & methodId!)
      const overriddenSub = {
        scoreKind: "quick" as const,
        coffeeId: bag.id,
        ratingStars: 4.5,
        makeAgain: "yes" as const,
        quickAreas: { taste: "good" as const, sweetness: "good" as const },
        flavorsLiked: ["Cocoa"],
        flavorsNotLiked: [],
        symptom: "great" as const,
        generalNotes: "Manual off-timer AeroPress cup.",
        setupOverride: {
          brewMethod: "AeroPress",
          grindSetting: "Click 18",
          doseG: 15,
          waterG: 225,
          tempF: 198,
          brewTimeS: 105,
        },
      };
      rt.uiActions.onSaveTasting(overriddenSub);
      const savedOverride = rt.getUiViewModel().tastings[0]!;
      expect(savedOverride.brew.methodId).toBe("aeropress");
      expect(savedOverride.brew.grindSetting).toBe("Click 18");
      expect(savedOverride.brew.doseG).toBe(15);
      expect(savedOverride.brew.waterG).toBe(225);
      expect(savedOverride.brew.ratio).toBe(15);
      expect(savedOverride.brew.tempF).toBe(198);
      expect(savedOverride.brew.actualTimeS).toBe(105);

      // BT-173: Cardless custom-bag xBloom optimization & auto-reoptimization when switching custom bags on xBloom!
      const ethiopianLightBag: CoffeeBag = {
        id: "bt-173-ethiopia-washed",
        coffeeId: "bt-173-ethiopia-washed",
        roaster: "Sey Coffee",
        name: "Benti Nenka",
        origin: "Ethiopia",
        species: "arabica",
        blend: false,
        roastLevel: "light",
        process: "washed",
        decaf: false,
        elevationClass: "very_high",
        elevationM: 2150,
        bagNotes: ["Jasmine", "Bergamot", "White Peach"],
      };
      rt.uiActions.onOptimizeCustomBagForXBloom(ethiopianLightBag);
      const xbEthVm = rt.getUiViewModel();
      expect(xbEthVm.route).toBe("gear");
      expect(xbEthVm.activeMethodId).toBe("xbloom");
      expect(xbEthVm.activeGrinderId).toBe("xbloom-omni");
      expect(xbEthVm.activeCoffeeId).toBe("bt-173-ethiopia-washed");
      const ethCard = xbEthVm.hardware!.activeXBloomCard!;
      expect(ethCard).not.toBeNull();

      // Switching activeCoffeeId while on xBloom auto-synthesizes a fresh bespoke xBloom card for the new custom bag!
      rt.uiActions.onSelectCoffee(bag.id);
      const xbDarkVm = rt.getUiViewModel();
      expect(xbDarkVm.activeMethodId).toBe("xbloom");
      expect(xbDarkVm.hardware!.activeXBloomCard).not.toBeNull();
      expect(xbDarkVm.hardware!.activeXBloomCard!.title).toContain("Monarch");
      expect(xbDarkVm.hardware!.activeXBloomCard!.title).not.toBe(ethCard.title);

      // 26/26 Exhaustive Individual Brewer + 9/9 Kalita Variant Torture Loop (0 exceptions, valid recipes, matchmaker & beanRecipeProof!)
      const allKalitaVariants = [
        "wave_185_steel",
        "wave_155_steel",
        "tsubame_185_steel",
        "tsubame_185_copper",
        "tsubame_155_copper",
        "wave_185_ceramic",
        "wave_155_ceramic",
        "wave_185_glass",
        "kalita_102_trapezoid",
      ] as const;
      expect(ALL_BREW_METHOD_IDS.length).toBe(26);
      for (const methodId of ALL_BREW_METHOD_IDS) {
        rt.uiActions.onSelectMethod(methodId);
        const curVm = rt.getUiViewModel();
        expect(curVm.activeMethodId).toBe(methodId);
        expect(curVm.activeRecipe).not.toBeNull();
        expect(curVm.activeRecipe!.steps.length).toBeGreaterThanOrEqual(1);
        expect(Number.isFinite(curVm.activeRecipe!.doseG)).toBe(true);
        expect(Number.isFinite(curVm.activeRecipe!.waterG)).toBe(true);
        expect(Number.isFinite(curVm.activeRecipe!.tempF)).toBe(true);
        expect(curVm.brewerMatchReport).not.toBeNull();
        expect(curVm.brewerMatchReport!.bestOverall.reason.length).toBeGreaterThan(8);
        expect(curVm.beanRecipeProof.length).toBeGreaterThanOrEqual(2);
        expect(curVm.beanRecipeProof[0]!.factor.length).toBeGreaterThan(2);
        expect(curVm.beanRecipeProof[0]!.effect.length).toBeGreaterThan(4);
      }
      rt.uiActions.onSelectMethod("kalita");
      const kalitaSignatures = new Set<string>();
      for (const kv of allKalitaVariants) {
        rt.uiActions.onSelectKalitaVariant!(kv);
        const kvVm = rt.getUiViewModel();
        expect(kvVm.kalitaVariant).toBe(kv);
        expect((kvVm.scene3d as { kalitaVariant?: string }).kalitaVariant).toBe(kv);
        expect(kvVm.activeRecipe!.steps.length).toBeGreaterThanOrEqual(2);
        expect(kvVm.beanRecipeProof.length).toBeGreaterThanOrEqual(2);
        kalitaSignatures.add(
          `${kvVm.activeRecipe!.grindUm}|${kvVm.activeRecipe!.tempF}|${kvVm.activeRecipe!.totalTimeS}`,
        );
      }
      // BT-165: Kalita 185 Steel vs 155 Tsubame Copper vs 102 Trapezoid genuinely shift recipe physics!
      expect(kalitaSignatures.size).toBeGreaterThanOrEqual(3);

      // BT-176: Sub-step POUR vs STOP & REST window + pourHeightCm (3cm bloom vs 11cm main spiral) + kettleRetracted + instrumentMotionCue + Pre-Brew Step Scrubber!
      const v60Recipe = synthesizeBrewRecipe({
        coffee: bag,
        methodId: "v60",
        techniqueId: "standard",
        grinderId: "timemore-s3",
      });
      let v60Clk = 0;
      const v60Timer = createBrewTimer({
        initialPlan: createPlanFromRecipe(v60Recipe, bag.roastLevel),
        now: () => v60Clk,
        tickIntervalMs: 10_000,
      });
      try {
        // Idle: kettle retracted
        expect(v60Timer.getSnapshot().scene3d.kettleRetracted).toBe(true);
        expect(v60Timer.getSnapshot().scene3d.pourHeightCm).toBeNull();

        v60Timer.start();
        const bloomStep = v60Recipe.steps.find((s) => s.kind === "bloom")!;
        const mainPourStep = v60Recipe.steps.find((s) => s.kind === "pour" && s.pourWaterG > 0)!;
        const drawdownStep = v60Recipe.steps.find((s) => s.kind === "drawdown")!;
        expect(bloomStep).toBeDefined();
        expect(mainPourStep).toBeDefined();

        // Active bloom pouring (2s into bloom): low gentle bloom height (2.5-4.5cm), kettle pouring (NOT retracted)
        v60Clk = (bloomStep.startTimeS + 2) * 1000;
        const bloomPourSnap = v60Timer.tick(v60Clk);
        expect(bloomPourSnap.scene3d.kettleRetracted).toBe(false);
        expect(bloomPourSnap.scene3d.pourHeightCm).toBeGreaterThanOrEqual(2.5);
        expect(bloomPourSnap.scene3d.pourHeightCm).toBeLessThanOrEqual(4.5);
        expect(bloomPourSnap.scene3d.pourFlowRate01).toBeGreaterThan(0);

        // Post-pour bloom degas rest window (near end of bloom): kettle DECISIVELY retracts upright!
        v60Clk = (bloomStep.endTimeS - 2) * 1000;
        const bloomRestSnap = v60Timer.tick(v60Clk);
        expect(bloomRestSnap.scene3d.kettleRetracted).toBe(true);
        expect(bloomRestSnap.scene3d.pourFlowRate01).toBe(0);
        expect(bloomRestSnap.scene3d.pourHeightCm).toBeNull();

        // Main spiral extraction pour (2s into main pour): higher laminar agitation height (6-11cm), kettle pouring!
        v60Clk = (mainPourStep.startTimeS + 2) * 1000;
        const mainPourSnap = v60Timer.tick(v60Clk);
        expect(mainPourSnap.scene3d.kettleRetracted).toBe(false);
        expect(mainPourSnap.scene3d.pourHeightCm).toBeGreaterThanOrEqual(6);
        expect(mainPourSnap.scene3d.pourHeightCm).toBeLessThanOrEqual(11);
        expect(mainPourSnap.scene3d.pourHeightCm!).toBeGreaterThan(bloomPourSnap.scene3d.pourHeightCm!);

        // Drawdown: kettle retracted
        if (drawdownStep) {
          v60Clk = (drawdownStep.startTimeS + 2) * 1000;
          const ddSnap = v60Timer.tick(v60Clk);
          expect(ddSnap.scene3d.kettleRetracted).toBe(true);
          expect(ddSnap.scene3d.pourHeightCm).toBeNull();
        }
      } finally {
        v60Timer.dispose();
      }

      // BT-176: Interactive Pre-Brew Step Scrubber (onSelectBrewPreviewStep) previews 3cm bloom -> 11cm spiral -> auto-clears on Start Pour & brewer switch
      rt.uiActions.onSelectMethod("v60");
      rt.uiActions.onNavigate("brew");
      rt.uiActions.onTimerReset();
      expect(rt.getUiViewModel().previewStepIndex).toBeNull();
      rt.uiActions.onSelectBrewPreviewStep(0);
      expect(rt.getUiViewModel().previewStepIndex).toBe(0);
      const preview0Height = rt.getUiViewModel().scene3d.pourHeightCm;
      expect(preview0Height).toBeGreaterThanOrEqual(2.5);
      expect(preview0Height).toBeLessThanOrEqual(4.5);
      expect(rt.getUiViewModel().scene3d.stepProgress01).toBe(0.45);
      rt.uiActions.onSelectBrewPreviewStep(1);
      expect(rt.getUiViewModel().previewStepIndex).toBe(1);
      const preview1Height = rt.getUiViewModel().scene3d.pourHeightCm;
      expect(preview1Height).toBeGreaterThanOrEqual(6);
      expect(preview1Height).toBeLessThanOrEqual(11);
      expect(preview1Height!).toBeGreaterThan(preview0Height!);
      // Starting live timer automatically clears previewStepIndex!
      rt.uiActions.onTimerToggle();
      expect(rt.getUiViewModel().previewStepIndex).toBeNull();
      rt.uiActions.onTimerReset();
      // Switching brewer clears previewStepIndex!
      rt.uiActions.onSelectBrewPreviewStep(0);
      expect(rt.getUiViewModel().previewStepIndex).toBe(0);
      rt.uiActions.onSelectMethod("switch");
      expect(rt.getUiViewModel().previewStepIndex).toBeNull();
      rt.uiActions.onSelectMethod("kalita");
      rt.uiActions.onSelectKalitaVariant!("kalita_102_trapezoid");

      // BT-170: Dry-run scale on #/brew auto-starts idle 00:00 timer on >= 0.6g rise & carries measured scale weight into saved tasting
      rt.uiActions.onNavigate("brew");
      rt.uiActions.onTimerReset();
      expect(rt.getUiViewModel().timer.running).toBe(false);
      rt.uiActions.onToggleScaleDryRun!(true);
      await new Promise((resolve) => setTimeout(resolve, 650));
      expect(rt.getUiViewModel().timer.running).toBe(true);
      rt.store.setState((s) => ({
        ...s,
        hardwareUi: { ...s.hardwareUi, liveScaleWeightG: 242.5 },
      }));
      rt.uiActions.onToggleScaleDryRun!(false);
      // Disconnect / turning off dry-run MUST keep the internal timer running without throw!
      expect(rt.getUiViewModel().timer.running).toBe(true);
      rt.uiActions.onSaveTasting({
        scoreKind: "quick",
        coffeeId: bag.id,
        ratingStars: 4.5,
        makeAgain: "yes",
        quickAreas: { taste: "good" },
        flavorsLiked: ["Chocolate"],
        flavorsNotLiked: [],
        symptom: "great",
        generalNotes: "BLE scale measured cup.",
      });
      expect(rt.getUiViewModel().tastings[0]!.brew.outG).toBe(242.5);
    } finally {
      rt.dispose();
    }

      // Cold reload persistence check for BT-165 kalitaVariant
    const reloadRoot = document.createElement("div");
    document.body.appendChild(reloadRoot);
    const rt2 = bootstrapApp(reloadRoot);
    try {
      expect(rt2.getUiViewModel().kalitaVariant).toBe("kalita_102_trapezoid");
      expect((rt2.getUiViewModel().scene3d as { kalitaVariant?: string }).kalitaVariant).toBe("kalita_102_trapezoid");
    } finally {
      rt2.dispose();
      window.location.hash = prevHash;
    }
  });

  it("BT-179, BT-181 & BT-182: 0-um Omni proof parity & zero xBloom/Philips Omni leak, exact xBloom tempF parity, Done->Taste preserves stopwatch elapsedS & 208F tempF, and #155 Kalita auto-downscales 288g->240g->288g", async () => {
    localStorage.clear();
    sessionStorage.clear();
    const prevHash = window.location.hash;
    window.location.hash = "#/gear";
    const root = document.createElement("div");
    document.body.appendChild(root);
    const rt = bootstrapApp(root);

    try {
      const lightV60Bag: CoffeeBag = {
        id: "bt-179-light-ethiopia",
        coffeeId: "bt-179-light-ethiopia",
        roaster: "Sey Coffee",
        name: "Benti Nenka",
        origin: "Ethiopia",
        species: "arabica",
        blend: false,
        roastLevel: "light",
        process: "washed",
        decaf: false,
        elevationClass: "very_high",
        elevationM: 2150,
        bagNotes: ["Jasmine", "Bergamot", "White Peach"],
      };
      rt.uiActions.onSaveCoffee(lightV60Bag, false);
      rt.uiActions.onSelectGrinder("timemore-s3");
      rt.uiActions.onSaveOmniCalibration({
        grinderKey: "timemore-s3",
        grinderName: "Timemore S3",
        dial: "6.5",
        d50Um: 565,
        d10Um: 310,
        d90Um: 820,
        calibratedAt: "2026-12-31T12:00:00.000Z",
      } as Parameters<typeof rt.uiActions.onSaveOmniCalibration>[0]);

      // 1. BT-179A: On Timemore S3, omniCalibration is active and proof micron text matches effectiveGrindUm (0 um drift!)
      rt.uiActions.onSelectMethod("v60");
      const v60Vm = rt.getUiViewModel();
      expect(v60Vm.omniCalibration).not.toBeNull();
      const effectiveUm = Math.round(
        v60Vm.activeRecipe!.predictedOpticalD50Um ?? v60Vm.activeRecipe!.grindUm,
      );
      const allProofText = v60Vm.beanRecipeProof.map((p) => `${p.factor} ${p.effect}`).join(" ");
      const umMatches = [...allProofText.matchAll(/(\d{3,4})\s*µm/g)].map((m) => Number(m[1]));
      for (const umVal of umMatches) {
        expect(Math.abs(umVal - effectiveUm)).toBeLessThanOrEqual(1);
      }

      // 2. BT-179B & C: On xBloom & Philips 5500, vm.omniCalibration MUST be null (zero Timemore S3 leak!)
      // AND xBloom activeRecipe.tempF MUST exactly match activeXBloomCard Pour 1 °F (0°F drift!)
      rt.uiActions.onSelectMethod("xbloom");
      const xbVm = rt.getUiViewModel();
      expect(xbVm.activeGrinderId).toBe("xbloom-omni");
      expect(xbVm.omniCalibration).toBeNull();
      const xbCard = xbVm.hardware!.activeXBloomCard!;
      expect(xbCard).not.toBeNull();
      if (typeof xbCard.pours[0]?.tempC === "number") {
        const expectedF = Math.round((Math.round(xbCard.pours[0].tempC) * 9) / 5 + 32);
        expect(Math.round(xbVm.activeRecipe!.tempF)).toBe(expectedF);
      }

      rt.uiActions.onSelectMethod("philips5500");
      expect(rt.getUiViewModel().activeGrinderId).toBe("philips-5500-ceramic");
      expect(rt.getUiViewModel().omniCalibration).toBeNull();

      // 3. BT-182: Kalita #155 compact auto-downscales 288g -> 240g (~15g), and restores 288g on #185!
      rt.uiActions.onSelectMethod("kalita");
      rt.uiActions.onSelectKalitaVariant("wave_185_steel");
      expect(rt.getUiViewModel().targetWaterG).toBe(288);
      rt.uiActions.onSelectKalitaVariant("tsubame_155_copper");
      expect(rt.getUiViewModel().kalitaVariant).toBe("tsubame_155_copper");
      expect(rt.getUiViewModel().targetWaterG).toBe(240);
      expect(rt.getUiViewModel().activeRecipe!.doseG).toBeLessThanOrEqual(16.5);
      rt.uiActions.onSelectKalitaVariant("wave_185_ceramic");
      expect(rt.getUiViewModel().kalitaVariant).toBe("wave_185_ceramic");
      expect(rt.getUiViewModel().targetWaterG).toBe(288);

      // 4. BT-181: Running V60 at high temp (e.g. 208°F light washed) and clicking Done -> Taste
      // snapshots exact stopwatch elapsedS + exact activeRecipe.tempF into lastCompletedBrewSetup & saved tasting!
      rt.uiActions.onSelectMethod("v60");
      rt.uiActions.onNavigate("brew");
      const v60TargetTempF = rt.getUiViewModel().activeRecipe!.tempF;
      expect(v60TargetTempF).toBeGreaterThanOrEqual(204);
      rt.uiActions.onTimerReset();
      rt.uiActions.onTimerToggle();
      // Simulate real stopwatch advancing to 42s via timer.nextStep() / elapsed check
      rt.uiActions.onTimerNextStep();
      const elapsedBeforeDone = rt.getUiViewModel().timer.elapsedS;
      expect(elapsedBeforeDone).toBeGreaterThan(0);

      rt.uiActions.onFinishBrewToCup();
      const cupVm = rt.getUiViewModel();
      expect(cupVm.route).toBe("cupping");
      expect(cupVm.lastCompletedBrewSetup).not.toBeNull();
      expect(cupVm.lastCompletedBrewSetup!.elapsedS).toBe(Math.round(elapsedBeforeDone));
      expect(cupVm.lastCompletedBrewSetup!.tempF).toBe(v60TargetTempF);
      expect(cupVm.timer.elapsedS).toBe(elapsedBeforeDone);

      rt.uiActions.onSaveTasting({
        scoreKind: "quick",
        coffeeId: lightV60Bag.id,
        ratingStars: 4.5,
        makeAgain: "yes",
        quickAreas: { taste: "good", sweetness: "good" },
        flavorsLiked: ["Jasmine"],
        flavorsNotLiked: [],
        symptom: "great",
        generalNotes: "Exact stopwatch and 208F preserved.",
      });
      const savedV60 = rt.getUiViewModel().tastings[0]!;
      expect(savedV60.brew.actualTimeS).toBe(Math.round(elapsedBeforeDone));
      expect(savedV60.brew.tempF).toBe(v60TargetTempF);
    } finally {
      rt.dispose();
      window.location.hash = prevHash;
    }
  });

  it("BT-185..BT-190.7b: Quick Brew 1-Cup (zero shelf bag) + rich sample traits, Spouse-proof Running Low/All Out + Coffee Spend Ledger, Fresh #/entry blank draft, BT-186 PourTrajectory + Stall Rescue center_column, Scale Dry-Run auto-stop on brewer switch, and pendingNfcUid auto-bind", async () => {
    localStorage.clear();
    sessionStorage.clear();
    const prevHash = window.location.hash;
    window.location.hash = "#/home";
    const root = document.createElement("div");
    document.body.appendChild(root);
    const rt = bootstrapApp(root);

    try {
      // 1. BT-187 & BT-189: Quick Brew 1-Cup (No Bag) works at 100% science fidelity with ZERO bags on shelf!
      expect(rt.getUiViewModel().coffees.length).toBe(0);
      rt.uiActions.onUpdateQuickBrew({
        label: "Sample Gesha Single Dose",
        roaster: "Guest Roaster",
        origin: "Panama",
        roastLevel: "light",
        process: "washed",
        decaf: false,
        elevationClass: "very_high",
        elevationM: 2050,
        bagNotes: ["Jasmine", "Bergamot"],
      });
      rt.uiActions.onToggleQuickBrewMode(true);
      const qbVm = rt.getUiViewModel();
      expect(qbVm.quickBrew.active).toBe(true);
      expect(qbVm.coffees.length).toBe(0);
      expect(qbVm.activeRecipe).not.toBeNull();
      expect(qbVm.activeRecipe!.tempF).toBeGreaterThanOrEqual(204);
      expect(qbVm.brewerMatchReport).not.toBeNull();
      expect(qbVm.beanRecipeProof.length).toBeGreaterThanOrEqual(3);

      // Logging a Quick Brew tasting saves to tastings WITHOUT creating a phantom shelf bag!
      rt.uiActions.onSaveTasting({
        scoreKind: "quick",
        coffeeId: "__quick_brew__",
        ratingStars: 4.5,
        makeAgain: "yes",
        quickAreas: { taste: "good", sweetness: "good" },
        flavorsLiked: ["Jasmine"],
        flavorsNotLiked: [],
        symptom: "great",
        generalNotes: "One-off sample cup.",
      });
      expect(rt.getUiViewModel().tastings.length).toBe(1);
      expect(rt.getUiViewModel().tastings[0]!.coffee.coffeeName).toBe("Sample Gesha Single Dose");
      expect(rt.getUiViewModel().coffees.length).toBe(0);

      // 2. BT-186: PourTrajectory flows from Core PourStep into Scene3DState & Stall Rescue forces center_column / 0.12
      rt.uiActions.onSelectMethod("v60");
      rt.uiActions.onNavigate("brew");
      rt.uiActions.onSelectBrewPreviewStep(1);
      const previewScene = rt.getUiViewModel().scene3d;
      expect(previewScene.pourTrajectory).toBeDefined();
      expect(previewScene.pourTrajectory).not.toBe("none");
      rt.uiActions.onToggleMidBrewStallRescue(true);
      expect(rt.getUiViewModel().scene3d.pourTrajectory).toBe("center_column");
      expect(rt.getUiViewModel().scene3d.pourRadiusMax01).toBe(0.12);
      expect(rt.getUiViewModel().scene3d.pourHeightCm).toBe(3);
      rt.uiActions.onToggleMidBrewStallRescue(false);

      // 3. BT-190.7b: Simulated BLE Scale Dry-Run auto-stops cleanly when switching brewers
      rt.uiActions.onToggleScaleDryRun(true);
      expect(rt.getUiViewModel().hardware.scaleDryRunActive).toBe(true);
      rt.uiActions.onSelectMethod("kalita");
      expect(rt.getUiViewModel().hardware.scaleDryRunActive).toBe(false);

      // 4. BT-187 Spouse-proof 'low' & 'finished' + Coffee Spend Ledger + BT-188 Fresh #/entry blank draft
      const todayIso = new Date().toISOString().slice(0, 10);
      const realBag: CoffeeBag = {
        id: "bt-187-bag-1",
        coffeeId: "bt-187-bag-1",
        roaster: "Verve Coffee Roasters",
        name: "Sermon",
        origin: "Colombia",
        species: "arabica",
        blend: true,
        roastLevel: "medium",
        process: "washed",
        decaf: false,
        elevationClass: "high",
        bagWeightG: 340,
        price: 21.5,
        currency: "$",
        purchaseDate: todayIso,
        bagNotes: ["Blueberry", "Cocoa"],
      };
      rt.uiActions.onSaveCoffee(realBag, false);
      expect(rt.getUiViewModel().quickBrew.active).toBe(false);

      // Add a café drink & verify Coffee Spend Ledger totals & avgHomeCostPerCup
      rt.uiActions.onSaveShopDrink({
        date: todayIso,
        shop: "Local Roaster Cafe",
        drink: "Cortado",
        hotOrIced: "Hot",
        price: 5.5,
        currency: "$",
      });
      const spend = rt.getUiViewModel().coffeeSpend;
      expect(spend.pricedBagCount).toBe(1);
      expect(spend.cafeVisitCount).toBe(1);
      expect(spend.thisMonthBeansSpend).toBe(21.5);
      expect(spend.thisMonthCafeSpend).toBe(5.5);
      expect(spend.thisMonthTotalSpend).toBe(27);
      expect(spend.avgHomeCostPerCup).toBeCloseTo(1.14, 2);
      expect(spend.avgCafeDrinkCost).toBe(5.5);

      // Spouse-proof Running Low ('low') -> All Out ('finished')
      rt.uiActions.onSetBagStorageStatus(realBag.id, "low");
      expect(rt.getUiViewModel().shelfBags[0]!.storageStatus).toBe("low");
      expect(rt.getUiViewModel().shelfBags[0]!.freshnessBadge).toContain("Running Low");
      rt.uiActions.onSetBagStorageStatus(realBag.id, "finished");
      expect(rt.getUiViewModel().shelfBags[0]!.storageStatus).toBe("finished");
      expect(rt.getUiViewModel().shelfBags[0]!.remainingWeightG).toBe(0);

      // BT-188: Clicking Edit opens editingCoffeeId; navigating to #/entry normally or calling
      // onStartNewCoffeeFlow / onClearEntryDraft starts a fresh blank draft (NEVER deleting saved bags!)
      rt.uiActions.onStartEditCoffee(realBag.id);
      expect(rt.getUiViewModel().editingCoffeeId).toBe(realBag.id);
      rt.uiActions.onNavigate("entry");
      expect(rt.getUiViewModel().editingCoffeeId).toBeNull();
      rt.uiActions.onStartEditCoffee(realBag.id);
      expect(rt.getUiViewModel().editingCoffeeId).toBe(realBag.id);
      rt.uiActions.onClearEntryDraft();
      expect(rt.getUiViewModel().editingCoffeeId).toBeNull();
      expect(rt.getUiViewModel().coffees.length).toBe(1);
      rt.uiActions.onStartNewCoffeeFlow();
      expect(rt.getUiViewModel().route).toBe("entry");
      expect(rt.getUiViewModel().editingCoffeeId).toBeNull();

      // 5. BT-185: pendingNfcUid auto-binds on subsequent save coffee!
      rt.store.setState((prev) => ({
        ...prev,
        hardwareUi: {
          ...prev.hardwareUi,
          lastScannedNfcUid: "E6:2C:AA:DC:02:3C:77:E0",
          pendingNfcUid: "E6:2C:AA:DC:02:3C:77:E0",
        },
      }));
      rt.uiActions.onSaveCoffee(
        {
          id: "bt-185-linked-card-bag",
          coffeeId: "bt-185-linked-card-bag",
          roaster: "Verve Coffee Roasters",
          name: "Streetlevel Pod",
          origin: "Colombia",
          species: "arabica",
          blend: true,
          roastLevel: "medium",
          process: "washed",
          decaf: false,
          elevationClass: "high",
          bagNotes: ["Clementine", "Honeycomb"],
        },
        false,
      );
      expect(rt.getUiViewModel().hardware.pendingNfcUid).toBeNull();
      const boundEntry = rt.workspace.lookupXBloomBoundCard({ uid: "E6:2C:AA:DC:02:3C:77:E0" });
      expect(boundEntry).not.toBeNull();
      expect(boundEntry!.bag.name).toBe("Streetlevel Pod");
    } finally {
      rt.dispose();
      window.location.hash = prevHash;
    }
  });

  it("BT-196.4: preserves active pourTrajectory (center_column) & phase='pour' while paused/stepped via Next or scrubber on V60 Step 3/4, and returns 'none' on Drawdown & post-pour rest windows", () => {
    localStorage.clear();
    sessionStorage.clear();
    const prevHash = window.location.hash;
    window.location.hash = "#/brew";
    const root = document.createElement("div");
    document.body.appendChild(root);
    const rt = bootstrapApp(root);

    try {
      const v60Bag: CoffeeBag = {
        id: "bt-196-v60-bag",
        coffeeId: "bt-196-v60-bag",
        roaster: "Sey Coffee",
        name: "Colombia Pink Bourbon",
        origin: "Colombia",
        species: "arabica",
        blend: false,
        roastLevel: "light",
        process: "washed",
        decaf: false,
        elevationClass: "high",
        bagNotes: ["Peach", "Jasmine"],
        finished: false,
      };
      rt.uiActions.onSaveCoffee(v60Bag, false);
      rt.uiActions.onSelectMethod("v60");
      rt.uiActions.onNavigate("brew");
      rt.uiActions.onTimerReset();

      const recipe = rt.getUiViewModel().activeRecipe!;
      expect(recipe.steps.length).toBeGreaterThanOrEqual(4);
      const secondMainIdx = recipe.steps.findIndex(
        (s) => s.kind === "pour" && s.pourTrajectory === "center_column",
      );
      expect(secondMainIdx).toBeGreaterThanOrEqual(2);

      // 1. Stepping via Next from idle transitions to paused on Step 2, then Step 3 (Second Main Pour)
      for (let i = 0; i < secondMainIdx; i += 1) {
        rt.uiActions.onTimerNextStep();
      }
      const steppedSnap = rt.timer.getSnapshot();
      const steppedVm = rt.getUiViewModel();
      expect(steppedSnap.status).toBe("paused");
      expect(steppedSnap.activeStepIndex).toBe(secondMainIdx);
      expect(steppedVm.scene3d.isPaused).toBe(true);
      expect(steppedVm.scene3d.phase).toBe("pour");
      expect(steppedVm.scene3d.pourTrajectory).toBe("center_column");
      expect(steppedVm.scene3d.pourFlowRate01).toBe(0);

      // 2. Stepping forward to Final Drawdown emits pourTrajectory: "none" and phase: "drawdown"
      const drawdownIdx = recipe.steps.findIndex((s) => s.kind === "drawdown");
      expect(drawdownIdx).toBeGreaterThan(secondMainIdx);
      for (let i = secondMainIdx; i < drawdownIdx; i += 1) {
        rt.uiActions.onTimerNextStep();
      }
      expect(rt.getUiViewModel().scene3d.phase).toBe("drawdown");
      expect(rt.getUiViewModel().scene3d.pourTrajectory).toBe("none");

      // 3. Step Scrubber pill directly on Step 3/4 emits pourTrajectory: "center_column" & phase: "pour"
      rt.uiActions.onTimerReset();
      rt.uiActions.onSelectBrewPreviewStep(secondMainIdx);
      expect(rt.getUiViewModel().scene3d.phase).toBe("pour");
      expect(rt.getUiViewModel().scene3d.pourTrajectory).toBe("center_column");

      // 4. Deterministic timer check: post-pour rest window (elapsedInStepS >= activePourDurationS)
      // returns pourTrajectory: "none", and pausing at t = 0.0s emits isPaused: true!
      let nowMs = 0;
      const detTimer = createBrewTimer({
        initialPlan: createPlanFromRecipe(recipe, v60Bag.roastLevel),
        now: () => nowMs,
        tickIntervalMs: 60_000,
      });
      try {
        detTimer.start();
        detTimer.pause(); // paused right at 0.0s on Step 0 (Bloom pour window!)
        const p0 = detTimer.getSnapshot();
        expect(p0.status).toBe("paused");
        expect(p0.elapsedS).toBe(0);
        expect(p0.scene3d.isPaused).toBe(true);
        expect(p0.scene3d.pourTrajectory).not.toBe("none");

        // Advance well into Bloom post-pour rest window (35s into 45s bloom) -> pourTrajectory MUST be "none"
        detTimer.resume();
        nowMs = 35_000;
        const bloomRest = detTimer.tick(nowMs);
        expect(bloomRest.activeStepIndex).toBe(0);
        expect(bloomRest.scene3d.kettleRetracted).toBe(true);
        expect(bloomRest.scene3d.pourTrajectory).toBe("none");

        // Pause during rest window -> still "none"
        detTimer.pause();
        expect(detTimer.getSnapshot().scene3d.pourTrajectory).toBe("none");
      } finally {
        detTimer.dispose();
      }
    } finally {
      rt.dispose();
      window.location.hash = prevHash;
    }
  });

  it("S16-TRUTHFUL-TDS-IN-PLACE-EDIT-QUICK-TDS-AND-DELETE-E2E: never fakes unmeasured TDS, persists real TDS/EY across v6/CSV, updates in-place with 0 duplicate cups, and preserves coffee bag on tasting delete", async () => {
    const prevHash = window.location.hash;
    window.location.hash = "#/home";
    const root = document.createElement("div");
    document.body.appendChild(root);
    const rt = bootstrapApp(root);

    try {
      const peruBag: CoffeeBag = {
        id: "s16-peru-el-diamante",
        coffeeId: "s16-peru-el-diamante",
        roaster: "Onyx Coffee Lab",
        name: "Peru El Diamante",
        origin: "Peru",
        species: "arabica",
        blend: false,
        roastLevel: "light",
        process: "washed",
        decaf: false,
        elevationClass: "high",
        bagNotes: ["White Peach", "Honey"],
        finished: false,
      };
      rt.uiActions.onSaveCoffee(peruBag, false);
      rt.uiActions.onSelectMethod("v60");

      // 1. Save tasting WITHOUT measuredTdsPct -> tdsPct & eyPct MUST be undefined (NEVER fake predictedTdsPct!)
      rt.uiActions.onSaveTasting({
        scoreKind: "quick",
        coffeeId: peruBag.id,
        ratingStars: 4.0,
        makeAgain: "yes",
        quickAreas: { taste: "good", sweetness: "good" },
        flavorsLiked: ["Peach"],
        flavorsNotLiked: [],
        symptom: "",
        generalNotes: "Unmeasured morning cup",
      });

      let vm = rt.getUiViewModel();
      expect(vm.tastings).toHaveLength(1);
      const cup1 = vm.tastings[0]!;
      expect(cup1.brew.tdsPct).toBeUndefined();
      expect(cup1.brew.eyPct).toBeUndefined();
      expect(cup1.brew.eyModelPct).toBeGreaterThan(15);
      expect((cup1.brew as { tdsMeasured?: boolean }).tdsMeasured).toBe(false);
      expect(cup1.rawExtra["__bt_tds_measured"]).toBeUndefined();
      const shelfCard1 = vm.shelfBags.find((s) => s.bag.name === "Peru El Diamante");
      expect(shelfCard1?.tryHistory[0]?.tdsMeasured).toBe(false);
      expect(shelfCard1?.tryHistory[0]?.tdsPct).toBeUndefined();

      // 2. Quick-save measured TDS% (1.38%) onto cup1 in-place -> ZERO duplicate cup, auto-solves EY%!
      rt.uiActions.onQuickSaveTastingTds(cup1.id, 1.38);
      vm = rt.getUiViewModel();
      expect(vm.tastings).toHaveLength(1);
      const cup1Updated = vm.tastings[0]!;
      expect(cup1Updated.id).toBe(cup1.id);
      expect(cup1Updated.brew.attempt).toBe(cup1.brew.attempt);
      expect(cup1Updated.brew.tdsPct).toBe(1.38);
      expect(cup1Updated.brew.eyPct).toBeGreaterThan(15);
      expect((cup1Updated.brew as { tdsMeasured?: boolean }).tdsMeasured).toBe(true);
      expect(cup1Updated.rawExtra["__bt_tds_measured"]).toBeUndefined();
      expect(vm.toast?.text).toContain("Saved 1.38% TDS");
      expect(vm.toast?.text).toContain("Peru El Diamante");
      const shelfCardAfterQuickTds = vm.shelfBags.find((s) => s.bag.name === "Peru El Diamante");
      expect(shelfCardAfterQuickTds?.tryHistory[0]?.tdsMeasured).toBe(true);
      expect(shelfCardAfterQuickTds?.tryHistory[0]?.tdsPct).toBe(1.38);

      // 3. Edit cup1 via onSaveTasting({ editingTastingId }) -> updates rating, notes & TDS (1.41%) IN-PLACE (0 duplicates!)
      rt.uiActions.onSaveTasting({
        scoreKind: "quick",
        coffeeId: peruBag.id,
        editingTastingId: cup1.id,
        ratingStars: 4.5,
        makeAgain: "yes",
        quickAreas: { taste: "good", sweetness: "good" },
        flavorsLiked: ["White Peach", "Honey"],
        flavorsNotLiked: [],
        symptom: "great",
        measuredTdsPct: 1.41,
        generalNotes: "Edited in-place with DiFluid R2 reading",
      });
      vm = rt.getUiViewModel();
      expect(vm.tastings).toHaveLength(1);
      expect(vm.tastings[0]!.id).toBe(cup1.id);
      expect(vm.tastings[0]!.quick.ratingStars).toBe(4.5);
      expect(vm.tastings[0]!.brew.tdsPct).toBe(1.41);
      expect(vm.tastings[0]!.generalNotes).toBe("Edited in-place with DiFluid R2 reading");

      // 4. Lossless v6 JSON & History CSV round-trip preserves 1.41% TDS, EY%, tdsMeasured & strict 129-col CSV!
      const v6Text = exportSaveV6Json(rt.workspace.getWorkspace());
      const v6Reimported = importSaveData(v6Text);
      expect(v6Reimported.tastings).toHaveLength(1);
      expect(v6Reimported.tastings[0]!.brew.tdsPct).toBe(1.41);
      expect(v6Reimported.tastings[0]!.brew.eyPct).toBeGreaterThan(15);
      expect((v6Reimported.tastings[0]!.brew as { tdsMeasured?: boolean }).tdsMeasured).toBe(true);
      expect(v6Reimported.counts.historyColumnCount).toBe(129);

      const csvText = exportHistoryCsv(rt.workspace.getWorkspace());
      const csvReimported = importSaveData(csvText);
      expect(csvReimported.tastings).toHaveLength(1);
      expect(csvReimported.tastings[0]!.brew.tdsPct).toBe(1.41);
      expect((csvReimported.tastings[0]!.brew as { tdsMeasured?: boolean }).tdsMeasured).toBe(true);
      expect(csvReimported.counts.historyColumnCount).toBe(129);

      // 5. Log a second accidental cup, then delete BOTH tastings -> bag stays safely on shelf with 0 tastings!
      rt.uiActions.onSaveTasting({
        scoreKind: "quick",
        coffeeId: peruBag.id,
        ratingStars: 3.0,
        makeAgain: "maybe",
        quickAreas: { taste: "okay" },
        flavorsLiked: [],
        flavorsNotLiked: [],
        symptom: "sour",
        measuredTdsPct: 1.15,
        generalNotes: "Accidental duplicate entry",
      });
      expect(rt.getUiViewModel().tastings).toHaveLength(2);
      const dupId = rt.getUiViewModel().tastings[0]!.id;
      rt.uiActions.onDeleteTasting(dupId);
      expect(rt.getUiViewModel().tastings).toHaveLength(1);
      expect(rt.getUiViewModel().tastings[0]!.id).toBe(cup1.id);

      // Deleting the final tasting for Peru El Diamante MUST keep Peru El Diamante on the shelf!
      rt.uiActions.onDeleteTasting(cup1.id);
      vm = rt.getUiViewModel();
      expect(vm.tastings).toHaveLength(0);
      expect(vm.coffees.some((c) => c.name === "Peru El Diamante")).toBe(true);
    } finally {
      rt.dispose();
      root.remove();
      window.location.hash = prevHash;
    }
  });
});
