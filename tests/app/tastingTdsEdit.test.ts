// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  exportHistoryCsv,
  exportSaveV6Json,
  importSaveData,
} from "../../src/core/index.ts";
import type { CoffeeBag } from "../../src/core/index.ts";
import { createAudioCueController } from "../../src/app/audio.ts";
import { createBrewTimer } from "../../src/app/brewTimer.ts";
import { createBleHardwareSeam } from "../../src/app/hardware/bleAdapter.ts";
import { createXBloomOrchestrator } from "../../src/app/hardware/xbloomOrchestrator.ts";
import { createLocalPersistence } from "../../src/app/persistence.ts";
import { createAppRouter } from "../../src/app/router.ts";
import { createStage3DBridge } from "../../src/app/stageBridge.ts";
import { createAppStore, createInitialAppState } from "../../src/app/store.ts";
import { buildUiViewModel, createUiActions } from "../../src/app/viewModelBuilder.ts";
import { createWorkspaceController } from "../../src/app/workspaceController.ts";

describe("Sprint 16 Platform — Truthful TDS, In-Place Tasting Edit/Quick-TDS/Delete & BT-204 Chronological Try Order", () => {
  it("enforces truthful unmeasured TDS, persists measured TDS/EY across v6/CSV, edits in-place with 0 duplicates, preserves bags on delete, and orders Try #1..#N chronologically ascending", () => {
    localStorage.clear();
    const persistence = createLocalPersistence();
    const workspace = createWorkspaceController(persistence);
    const router = createAppRouter(window);
    const audio = createAudioCueController("off");
    const hardware = createBleHardwareSeam();
    const stage3d = createStage3DBridge();
    const xbloom = createXBloomOrchestrator({
      xbloom: hardware.xbloom,
      nfc: hardware.nfc,
      workspace,
      stage3d,
    });
    const timer = createBrewTimer({ audio });
    const initialState = createInitialAppState({
      route: "home",
      editingCoffeeId: null,
      bleSupported: false,
      nfcSupported: false,
      hardwareState: "disconnected",
      connectedDevices: [],
      workspace: workspace.getWorkspace(),
      timer: timer.getSnapshot(),
      sessionMeta: workspace.getSessionMeta(),
      philipsMachine: workspace.getPersistedPhilips5500State(),
      persistence: {
        localStorageAvailable: true,
        indexedDbAvailable: false,
        fileSystemAccessAvailable: false,
        lastSavedAt: null,
        snapshotCount: 0,
        sandboxed: false,
      },
    });
    const store = createAppStore(initialState);
    const bundle = createUiActions({
      store,
      router,
      persistence,
      workspace,
      timer,
      stage3d,
      audio,
      hardware,
      xbloom,
    });

    const getVm = () => buildUiViewModel(store.getState(), workspace);

    try {
      const peruBag: CoffeeBag = {
        id: "s16-unit-peru",
        coffeeId: "s16-unit-peru",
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
      bundle.actions.onSaveCoffee(peruBag, false);
      bundle.actions.onSelectMethod("v60");

      // 1. Save tasting WITHOUT measuredTdsPct -> NEVER pollute brew.tdsPct with fake predictedTdsPct!
      bundle.actions.onSaveTasting({
        scoreKind: "quick",
        coffeeId: peruBag.id,
        ratingStars: 4.0,
        makeAgain: "yes",
        quickAreas: { taste: "good", sweetness: "good" },
        flavorsLiked: ["Peach"],
        flavorsNotLiked: [],
        symptom: "",
        generalNotes: "Morning cup #1 without refractometer",
      });

      let vm = getVm();
      expect(vm.tastings).toHaveLength(1);
      const cup1 = vm.tastings[0]!;
      expect(cup1.brew.tdsPct).toBeUndefined();
      expect(cup1.brew.eyPct).toBeUndefined();
      expect(cup1.brew.eyModelPct).toBeGreaterThan(15);
      expect(cup1.rawExtra["__bt_tds_measured"]).toBeUndefined();
      expect((cup1.brew as { tdsMeasured?: boolean }).tdsMeasured).toBe(false);

      const shelfCard1 = vm.shelfBags.find((s) => s.bag.name === "Peru El Diamante");
      expect(shelfCard1?.tryHistory).toHaveLength(1);
      expect(shelfCard1?.tryHistory[0]?.tdsMeasured).toBe(false);
      expect(shelfCard1?.tryHistory[0]?.tdsPct).toBeUndefined();

      // 2. Quick-save measured TDS% (1.38%) in-place -> 0 duplicate cups, auto-solves EY%!
      bundle.actions.onQuickSaveTastingTds(cup1.id, 1.38);
      vm = getVm();
      expect(vm.tastings).toHaveLength(1);
      const cup1Tds = vm.tastings[0]!;
      expect(cup1Tds.id).toBe(cup1.id);
      expect(cup1Tds.brew.attempt).toBe(1);
      expect(cup1Tds.brew.tdsPct).toBe(1.38);
      expect(cup1Tds.brew.eyPct).toBeGreaterThan(15);
      expect((cup1Tds.brew as { tdsMeasured?: boolean }).tdsMeasured).toBe(true);
      expect(cup1Tds.rawExtra["__bt_tds_measured"]).toBeUndefined();
      expect(vm.toast?.text).toContain("Saved 1.38% TDS");
      expect(vm.toast?.text).toContain("Peru El Diamante");
      expect(vm.shelfBags.find((s) => s.bag.name === "Peru El Diamante")?.tryHistory[0]?.tdsPct).toBe(
        1.38,
      );
      expect(
        vm.shelfBags.find((s) => s.bag.name === "Peru El Diamante")?.tryHistory[0]?.tdsMeasured,
      ).toBe(true);

      // 3. Edit cup1 via onSaveTasting({ editingTastingId }) -> updates rating, CVA, notes & TDS (1.41%) IN-PLACE!
      bundle.actions.onSaveTasting({
        scoreKind: "cva_affective",
        coffeeId: peruBag.id,
        editingTastingId: cup1.id,
        ratingStars: 4.5,
        makeAgain: "yes",
        quickAreas: { taste: "good", sweetness: "good" },
        flavorsLiked: ["White Peach", "Honey"],
        flavorsNotLiked: [],
        symptom: "great",
        measuredTdsPct: 1.41,
        cva: {
          fragrance: 8.5,
          aroma: 8.5,
          flavor: 8.75,
          aftertaste: 8.5,
          acidity: 8.75,
          sweetness: 8.75,
          body: 8.25,
          balance: 8.5,
          overall: 8.75,
        },
        generalNotes: "Edited in-place with DiFluid R2 reading",
      });
      vm = getVm();
      expect(vm.tastings).toHaveLength(1);
      expect(vm.tastings[0]!.id).toBe(cup1.id);
      expect(vm.tastings[0]!.quick.ratingStars).toBe(4.5);
      expect(vm.tastings[0]!.brew.tdsPct).toBe(1.41);
      expect(vm.tastings[0]!.cva.totalScore).toBeGreaterThan(80);
      expect(vm.tastings[0]!.generalNotes).toBe("Edited in-place with DiFluid R2 reading");
      expect(
        vm.shelfBags.find((s) => s.bag.name === "Peru El Diamante")?.tryHistory[0]?.cvaScore,
      ).toBeGreaterThan(80);

      // 4. Lossless v6 JSON & History CSV round-trip preserves 1.41% TDS, EY%, tdsMeasured & strict 129-col CSV!
      const v6Text = exportSaveV6Json(workspace.getWorkspace());
      const v6Reimported = importSaveData(v6Text);
      expect(v6Reimported.tastings).toHaveLength(1);
      expect(v6Reimported.tastings[0]!.brew.tdsPct).toBe(1.41);
      expect(v6Reimported.tastings[0]!.brew.eyPct).toBeGreaterThan(15);
      expect((v6Reimported.tastings[0]!.brew as { tdsMeasured?: boolean }).tdsMeasured).toBe(true);
      expect(v6Reimported.counts.historyColumnCount).toBe(129);

      const csvText = exportHistoryCsv(workspace.getWorkspace());
      const csvReimported = importSaveData(csvText);
      expect(csvReimported.tastings).toHaveLength(1);
      expect(csvReimported.tastings[0]!.brew.tdsPct).toBe(1.41);
      expect((csvReimported.tastings[0]!.brew as { tdsMeasured?: boolean }).tdsMeasured).toBe(true);
      expect(csvReimported.counts.historyColumnCount).toBe(129);

      // 5. BT-204: Log a second cup -> workspace.tastings is newest-first, shelf tryHistory MUST be ascending Try #1 (oldest) -> Try #2 (newest)!
      bundle.actions.onSaveTasting({
        scoreKind: "quick",
        coffeeId: peruBag.id,
        ratingStars: 3.0,
        makeAgain: "maybe",
        quickAreas: { taste: "okay" },
        flavorsLiked: [],
        flavorsNotLiked: [],
        symptom: "sour",
        measuredTdsPct: 1.15,
        generalNotes: "Second cup (later, accidental duplicate)",
      });
      vm = getVm();
      expect(vm.tastings).toHaveLength(2);
      const cup2Id = vm.tastings[0]!.id;
      const orderedShelfTries =
        vm.shelfBags.find((s) => s.bag.name === "Peru El Diamante")?.tryHistory ?? [];
      expect(orderedShelfTries).toHaveLength(2);
      expect(orderedShelfTries[0]?.tryNumber).toBe(1);
      expect(orderedShelfTries[0]?.tastingId).toBe(cup1.id);
      expect(orderedShelfTries[1]?.tryNumber).toBe(2);
      expect(orderedShelfTries[1]?.tastingId).toBe(cup2Id);

      // 6. Delete duplicate cup2, then delete cup1 -> coffee bag stays safely on the shelf with 0 tastings!
      bundle.actions.onDeleteTasting(cup2Id);
      expect(getVm().tastings).toHaveLength(1);
      expect(getVm().tastings[0]!.id).toBe(cup1.id);

      bundle.actions.onDeleteTasting(cup1.id);
      vm = getVm();
      expect(vm.tastings).toHaveLength(0);
      expect(vm.coffees.some((c) => c.name === "Peru El Diamante")).toBe(true);

      // 7. BT-206.5: Browser/WebView Back while Settings drawer is open closes modal & stays on #/shelf!
      router.navigate("shelf");
      expect(router.current()).toBe("shelf");
      const fakeDrawer = document.createElement("div");
      fakeDrawer.className = "bt-settings-drawer";
      document.body.appendChild(fakeDrawer);
      let closeEventFired = 0;
      const onCloseModal = (): void => {
        closeEventFired += 1;
        fakeDrawer.classList.add("kp-hidden");
      };
      window.addEventListener("bt:close-top-modal", onCloseModal);
      try {
        window.location.hash = "#/home";
        window.dispatchEvent(new Event("hashchange"));
        expect(closeEventFired).toBeGreaterThanOrEqual(1);
        expect(router.current()).toBe("shelf");
        expect(window.location.hash).toBe("#/shelf");

        // Once modal is closed, normal navigation works and emits bt:close-top-modal defense-in-depth
        router.navigate("brew");
        expect(router.current()).toBe("brew");
      } finally {
        window.removeEventListener("bt:close-top-modal", onCloseModal);
        fakeDrawer.remove();
      }
    } finally {
      bundle.dispose();
      timer.dispose();
      xbloom.dispose();
      hardware.dispose();
      stage3d.dispose();
      audio.dispose();
      router.dispose();
      store.dispose();
      workspace.dispose();
    }
  });
});
