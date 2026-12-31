# BeanTelligence — Canonical Architecture & Module Boundaries

## Stack & Verified Local Tools
- **Runtime:** TypeScript (strict), Vite, `pixi.js@8.24.0`, `@pixi/3d@0.2.1` (WebGPU with WebGL2 fallback + `useBackBuffer: true`), Vitest, oxlint.
- **3D Pipeline:** Sculpted procedural `Geometry3D` + PBR `Material3D` in `@pixi/3d`, plus glTF/GLB (`Model3D`) optimized via `@gltf-transform/cli` / `gltfpack` for Meshy 3D Beanjamin (credit-approved by User).
- **Persistence:** 100% local-first (`localStorage` + IndexedDB safety snapshots + File System Access API + file download/upload), 100% lossless compatibility with `beantelligence-save-v6` JSON, Build-145/v6 CSVs (111–129+ cols), Prices CSV (18 cols), Shops CSV (26 cols), `#PART` backups, and `NB1` codes.
- **Repository:** `mshaffe1111/BeanTelligence` (`.local-fixtures/` is strictly gitignored — NEVER commit personal save files).
- **Live QA Server:** `http://localhost:5173` (always clean HTTP 200, zero console errors, tested continuously by independent Agent 5).

## Strict Orthogonal Ownership Map (Zero File Collisions)
- `src/core/**` & `tests/core/**` — **Agent 3 (Coffee Science & Data)**: Pure TypeScript only. Zero DOM, zero UI, zero PixiJS imports.
  - `src/core/contracts.ts` — Single canonical shared contract consumed by UI, 3D, and App Platform.
  - `src/core/storage/` — Lossless `beantelligence-save-v6` JSON, 111/129-col CSV, Prices/Shops CSV, `#PART`, `NB1` parser & serializer.
  - `src/core/gear/` — Full universal catalog: 14 brew methods, 4 brew techniques, 24+ calibrated grinders.
  - `src/core/physics/` — Extraction yield (percolation vs. immersion), roast solubility, CO₂ degassing, decaf chemistry, altitude boiling caps, recipe & pour-step synthesis.
  - `src/core/cupping/` — Quick Taste + Full SCA/CVA Affective scoring, flavor wheel taxonomy, 16-symptom Dial-In & cross-coffee preference learning.
  - `src/core/aiPrompt.ts` — Universal web-searching AI coffee prompt generator + resilient paste-back & raw-text parser.
- `src/scene3d/**`, `public/models/**`, `scripts/assets/**` — **Agent 2 (PixiJS 3D Engineer)**: Consumes `Scene3DState` from `src/core/contracts.ts`.
  - `src/scene3d/BrewStage3D.ts` — Main Pixi v8 + `@pixi/3d` WebGPU/WebGL2 stage, lighting, `QualityGovernor`, responsive `viewOffset`.
  - `src/scene3d/vessels/` — Sculpted custom 3D vessels for all 14 brew methods (zero primitive cube/cylinder slop).
  - `src/scene3d/effects/` — `RibbonGeometry` gooseneck pour stream, blooming slurry deformation, GPU `ParticleSystem3D` steam.
  - `src/scene3d/beanjamin/` — Expressive animated 3D Beanjamin controller with `public/models/beanjamin.glb` Meshy drop-in slot + procedural custom fallback until User approves Meshy credits.
  - `src/scene3d/charts/` — Interactive 3D/WebGPU Extraction & Cupping Terrain/Compass visualization.
- `docs/DESIGN.md`, `src/styles/**`, `src/ui/**`, `public/icons/**` — **Agent 1 (UI/UX Specialist)**: Consumes typed view-models & callbacks from `src/core/contracts.ts`. Zero AI slop, 100% custom graphics, mobile-first (`390×844`) + PC.
  - Screens: `HomeShelf` (Saved Coffees + Save/Load), `CoffeeEntry` (Universal AI Prompt + Manual), `MethodGear` (14 Brewers + 4 Techniques + 24+ Grinders), `BrewStudio` (Recipe + Guided Live Timer HUD over 3D canvas), `CuppingReview` (Quick Taste + Full SCA/CVA), `PerfectDialIn` (Diagnostic + Next-Cup Adaptation).
- `src/app/**`, root configs, `scripts/verify/**`, `tests/app/**` — **Agent 4 (App Platform & Integration)**: Wires `core` + `ui` + `scene3d`, manages persistence, audio/voice cues, future `src/app/hardware/` BLE seam, CI verification gates, and `http://localhost:5173`.
