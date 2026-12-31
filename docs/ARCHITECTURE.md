# BeanTelligence: Canonical Architecture & Module Boundaries

## Stack & Verified Runtime
- **Runtime:** TypeScript (strict), Vite, `pixi.js@8.24.0`, `@pixi/3d@0.2.1` (WebGL2 `useBackBuffer: true`), Vitest, Oxlint.
- **3D Pipeline:** Sculpted procedural `Geometry3D` + PBR `Material3D` in `@pixi/3d`, paired with glTF/GLB (`Model3D`) assets (`public/models/beanjamin_v2.glb` and `public/models/kettle.glb`) optimized via `@gltf-transform/cli` / `gltfpack`.
- **Persistence:** 100% local-first (`localStorage` + IndexedDB safety snapshots + File System Access API + file download/upload), 100% byte-identical round-trip compatibility across `beantelligence-save-v6` JSON, Build-145/v6 History CSVs (111 to 129+ cols), Prices CSV (17 to 18 cols), Shops CSV (26 cols), `#PART` multi-part backups, `NB1` backup codes, `beantelligence-xbloom-cards-v1`, and `beantelligence-bag-overrides-v1`.
- **Repository:** `mshaffe1111/BeanTelligence` (`.local-fixtures/` is strictly gitignored so personal save files are never committed).
- **Live Dev & QA Servers:** `http://localhost:5173/` (live HMR dev server) and `http://localhost:4173/?qa=1` (frozen production preview server for code-blind QA and 122-view real-GPU CDP verification).

## Strict Orthogonal Ownership Map (Zero File Collisions)
- `src/core/**` & `tests/core/**`: Pure TypeScript only. Zero DOM, zero UI, zero PixiJS imports.
  - `src/core/contracts.ts`: Single canonical shared contract consumed by UI, 3D, and App Platform.
  - `src/core/storage/`: Lossless `beantelligence-save-v6` JSON, 111/129-col History CSV, Prices/Shops CSV, `#PART`, and `NB1` parser & serializer, plus diacritic- and coffee-synonym-tolerant search normalization.
  - `src/core/gear/`: Universal catalog of 25+ calibrated specialty brewers, 14 world-champion & peer-reviewed brew techniques, and 29+ calibrated grinders (including `xbloom-omni`).
  - `src/core/physics/`: Extraction yield (Liang et al. 2021 immersion vs. percolation), Clausius-Clapeyron altitude boiling cap & kettle boil-off (`KettleFillPrediction`), Gagné filter permeability, cultivar/species density & micro-fines curves, custom per-pulse recipe override (`applyCustomPourPulses`), mid-brew stall rescue (`buildMidBrewStallRescuePlan`), and pour-step synthesis.
  - `src/core/cupping/`: Quick Taste 2D Balance Pad + Full SCA 2024 CVA Affective scoring (`104-2024`), 45-note flavor wheel taxonomy, DAK/Onyx flavor-family classifier (`classifyBagFlavorPalette`), 16-symptom brewer-specific Dial-In, and Empirical Bayes preference learning.
  - `src/core/analytics/` & `src/core/calculators/`: Pure TS Taste Analytics, 6 Scientific Calculators, and 3 Barista Tools engines.
  - `src/core/xbloom/` & `src/core/learning/`: Binary Maxim CRC-8 NDEF/recipe codecs, reference cards, and plain-English coffee learning glossary.
- `src/scene3d/**`, `public/models/**`: Consumes `Scene3DState` from `src/core/contracts.ts`.
  - `src/scene3d/BrewStage3D.ts`: Main Pixi v8 + `@pixi/3d` WebGL2 stage, sunlit studio lighting, `QualityGovernor`, responsive `Bar | Pour | Scale` camera bounds (`BT-153` cold-open framing), and pointer orbit/zoom steering.
  - `src/scene3d/environment/sunlitStudio.ts`: Sunlit morning window-beam roastery bar, Oiled American Walnut tabletop, dynamic bag-accent Hasami cup glaze, and `560x172` arm's-length 3D OLED barista scale.
  - `src/scene3d/vessels/`: Sculpted custom 3D vessels for all 25+ brew methods (`modernSpecialtyVessels.ts`, `xbloomVessel.ts`) with bounded LRU disposal.
  - `src/scene3d/effects/`: Gooseneck pour stream, diegetic 3D Pour Coach rings (`CENTER` dime target vs. `SPIRAL` concentric waves, CO2 bloom bubbles, swirl/drawdown arcs), and 6-channel expressive `BeanjaminV2Rig.ts`.
- `docs/DESIGN.md`, `src/styles/**`, `src/ui/**`, `public/icons/**`, `public/art/**`: Consumes typed view-models and callbacks from `src/core/contracts.ts`.
  - 9 Responsive Routes + 5-Tab Thumb Bar (`Home | Shelf | Brew | Shop | Taste` + Topbar `Lab` & `Settings`): `HomeShelf` (`#/`), `CoffeeShelf` (`#/shelf`), `CoffeeEntry` (`#/entry`), `MethodGear` (`#/gear`), `BrewStudio` (`#/brew`), `CuppingReview` (`#/cupping`), `PerfectDialIn` (`#/dial-in`), `CoffeeShop` (`#/shop`), and `LabHub` (`#/lab`).
- `src/app/**`, root configs, `scripts/verify/**`, `tests/app/**`: Wires `core` + `ui` + `scene3d`, manages persistence, `src/app/shelfSelectors.ts`, `src/app/vision/bagPhotoScanner.ts`, `src/app/hardware/` (`xbloomBle.ts`, `xbloomNfc.ts`, BLE Scale, DiFluid R2), WebAudio chimes, 9-gate CI verification, and 122-view real-GPU CDP auditing.
