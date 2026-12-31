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
import { APP_ROUTES, createAppRouter } from "../../src/app/router.ts";
import { createStage3DBridge } from "../../src/app/stageBridge.ts";
import type { BrewStage3D } from "../../src/scene3d/index.ts";
import { createAppStore, createInitialAppState } from "../../src/app/store.ts";
import { createWorkspaceController } from "../../src/app/workspaceController.ts";
import { checkForAppUpdate, getCurrentBuildId } from "../../src/app/updateCheck.ts";
import {
  exportHistoryCsv,
  exportMultiPartBackup,
  exportSaveV6Json,
  getShopDrinkId,
  importSaveData,
  isShopDrinkFavorite,
  synthesizeBrewRecipe,
} from "../../src/core/index.ts";

describe("App Platform & Sprint 3 Integration", () => {
  afterEach(() => {
    window.location.hash = "";
    localStorage.clear();
    sessionStorage.clear();
    document.body.innerHTML = "";
  });

  it("routes across all 7 canonical BeanTelligence routes (including #/shop) and falls back cleanly", () => {
    const router = createAppRouter(window);
    expect(router.current()).toBe("home");
    expect(router.parseHash("#/brew")).toBe("brew");
    expect(router.parseHash("#/shop")).toBe("shop");
    expect(router.parseHash("#/unknown-route")).toBe("home");

    const visited: string[] = [];
    const unsub = router.subscribe((next) => visited.push(next));

    for (const meta of APP_ROUTES) {
      router.navigate(meta.id);
      expect(router.current()).toBe(meta.id);
    }

    expect(visited).toEqual(["gear", "shop", "entry", "brew", "cupping", "dial-in"]);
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

    if (existsSync(fixturePath)) {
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
    expect(cueSpy).toHaveBeenCalledTimes(1);
    expect(cueSpy).toHaveBeenLastCalledWith("bloom");

    clockMs += 22_500;
    const midBloom = timer.tick(clockMs);
    expect(midBloom.activeStepIndex).toBe(0);
    expect(midBloom.scene3d.slurryBloom01).toBeGreaterThan(0.8);
    expect(midBloom.liveTargetWaterG).toBe(v60Plan.steps[0]!.cumulativeWaterG);
    expect(cueSpy).toHaveBeenCalledTimes(1);

    clockMs = 1000 + 67_500;
    const midPour = timer.tick(clockMs);
    expect(midPour.activeStepIndex).toBe(1);
    expect(midPour.scene3d.phase).toBe("pour");
    expect(midPour.scene3d.pourFlowRate01).toBeGreaterThan(0.4);
    expect(cueSpy).toHaveBeenCalledTimes(2);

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

    if (existsSync(fixturePath)) {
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
    if (existsSync(fixturePath)) {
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
    if (existsSync(fixturePath)) {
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

    // BT-066: 70 multi-route switches cycling ALL 7 routes (home -> entry -> gear -> brew -> cupping -> dial-in -> shop -> home x10)
    // MUST create BrewStage3D at most ONCE (createdStages === 1) and never dispose until shutdown!
    await bridge.attach(homeHost, sceneState, "bar-welcome");
    const routeCycle = ["entry", "gear", "brew", "cupping", "dial-in", "shop", "home"] as const;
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
    expect(pausedLog.filter((p) => p === true).length).toBe(50);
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
});
