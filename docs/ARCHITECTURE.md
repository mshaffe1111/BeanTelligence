# BeanTelligence: Canonical Architecture & Module Boundaries

## Stack & Verified Runtime
- **Runtime:** TypeScript (strict), Vite, `pixi.js@8.24.0`, `@pixi/3d@0.2.1` (WebGL2 `useBackBuffer: true`), Vitest, Oxlint.
- **3D Pipeline:** Sculpted procedural `Geometry3D` + PBR `Material3D` in `@pixi/3d`, paired with glTF/GLB (`Model3D`) assets (`public/models/beanjamin_v2.glb` and `public/models/kettle.glb`) optimized via `@gltf-transform/cli` / `gltfpack`.
- **Persistence:** 100% local-first (`localStorage` + IndexedDB safety snapshots + File System Access API + file download/upload), 100% byte-identical round-trip compatibility across `beantelligence-save-v6` JSON, Build-145/v6 History CSVs (111–129+ cols), Prices CSV (17–18 cols), Shops CSV (26 cols), `#PART` multi-part backups, and `NB1` backup codes.
- **Repository:** `mshaffe1111/BeanTelligence` (`.local-fixtures/` is strictly gitignored so personal save files are never committed).
- **Live Dev & QA Servers:** `http://localhost:5173/` (live HMR dev server) and `http://localhost:4173/?qa=1` (frozen production preview server for code-blind QA and 41-view real-GPU CDP verification).

## Strict Orthogonal Ownership Map (Zero File Collisions)
- `src/core/**` & `tests/core/**`: Pure TypeScript only. Zero DOM, zero UI, zero PixiJS imports.
  - `src/core/contracts.ts`: Single canonical shared contract consumed by UI, 3D, and App Platform.
  - `src/core/storage/`: Lossless `beantelligence-save-v6` JSON, 111/129-col History CSV, Prices/Shops CSV, `#PART`, and `NB1` parser & serializer, plus diacritic- and coffee-synonym-tolerant search normalization.
  - `src/core/gear/`: Full universal catalog of 14 brew methods, 4 brew techniques, and 28 calibrated grinders.
  - `src/core/physics/`: Extraction yield (Liang et al. 2021 immersion vs. percolation), Clausius-Clapeyron altitude boiling cap & kettle boil-off (`KettleFillPrediction`), Gagné filter permeability (6 media including Cafec T-92 vs. T-90), cultivar/species density & micro-fines curves, dual `targetDoseG + targetWaterG` independent ratio unlocking, and pour-step synthesis.
  - `src/core/cupping/`: Quick Taste 2D Balance Pad + Full SCA 2024 CVA Affective scoring (`104-2024`), 45-note flavor wheel taxonomy, 16-symptom brewer-specific Dial-In, and Empirical Bayes preference learning.
  - `src/core/aiPrompt.ts`: Universal web-searching AI coffee prompt generator + resilient paste-back and Markdown-table parser.
- `src/scene3d/**`, `public/models/**`: Consumes `Scene3DState` from `src/core/contracts.ts`.
  - `src/scene3d/BrewStage3D.ts`: Main Pixi v8 + `@pixi/3d` WebGL2 stage, sunlit studio lighting, `QualityGovernor`, responsive `Bar | Pour | Scale` 42-view camera bounds, and pointer orbit/zoom steering.
  - `src/scene3d/environment/sunlitStudio.ts`: Sunlit morning window-beam botanical studio, Oiled American Walnut tabletop, brushed brass trim, and zero-seam `#F6F3EC` floor blend.
  - `src/scene3d/vessels/`: Sculpted custom 3D vessels for all 14 brew methods plus enlarged `512x160` high-contrast 3D OLED barista scale.
  - `src/scene3d/effects/`: Gooseneck pour stream, diegetic 3D Pour Coach rings (spiral lead bead, center bullseye, golden-crema CO₂ bloom micro-bubbles, rotating swirl/drawdown arcs), and `BeanjaminV2Rig.ts` (`public/models/beanjamin_v2.glb`).
- `docs/DESIGN.md`, `src/styles/**`, `src/ui/**`, `public/icons/**`, `public/art/**`: Consumes typed view-models and callbacks from `src/core/contracts.ts`.
  - 7 Responsive Screens: `HomeShelf` (`#/` 2-Door Roastery Bar + My Coffees drawer), `CoffeeEntry` (`#/entry` AI Bag Scanner + Interactive DAK Collector Bag Label), `MethodGear` (`#/gear` 2-Column Brewing Console + Matte Forest Hardware Deck), `BrewStudio` (`#/brew` Live 3D Stage + Kitchen Timer + 2D SVG SCA Control Chart), `CuppingReview` (`#/cupping` 15s Quick Taste 2D Pad + Full SCA/CVA), `PerfectDialIn` (`#/dial-in` Diagnostic + 1-Tap Next-Cup Adaptation), and `CoffeeShop` (`#/shop` 35-Drink Café Order Slip + Passport Ledger).
- `src/app/**`, root configs, `scripts/verify/**`, `tests/app/**`: Wires `core` + `ui` + `scene3d`, manages persistence, WebAudio chimes, `src/app/hardware/` BLE seam, 9-gate deterministic CI verification, and 41-view real-GPU CDP geometry/WCAG-contrast auditing.
