# BeanTelligence

A specialty coffee brewing studio, guided 3D pour-over timer, sensory cupping table, closed-loop dial-in coach, and specialty café drink passport — built from the ground up with verified extraction physics, 28 calibrated grinders, all 14 brew methods, and 100% lossless compatibility with legacy NeuroBrew / BeanTelligence save files.

## Highlights

- **Guided 3D Espresso Bar & Brew Studio (`@pixi/3d` + `pixi.js` v8):** Interactive 3D brewers across all 14 methods (V60, Kalita Wave, Chemex, Hario Switch, Clever Dripper, Siphon, AeroPress, French Press, Moka Pot, Turkish Cezve, Vietnamese Phin, Espresso, Drip Machine, and Cold Brew), live OLED barista scale readout, authentic stovetop/countertop/scale staging, and **Beanjamin** as your friendly studio guide.
- **Verified Coffee Extraction Physics (`src/core/**`):**
  - ISA Troposphere + Clausius-Clapeyron altitude boiling-point cap with automatic grind compensation.
  - Exact Liang et al. (2021, Eq. 4) total-water immersion EY vs. percolation beverage-weight EY with method-specific Liquid Retention Ratios.
  - Smrke CO₂ degassing kinetics, Colonna-Dashwood & Hendon water buffering, Darcy bed-depth grind scaling, and real **DiFluid Omni** optical `D50` / `Span` laser particle-size calibration support.
  - **28 calibrated grinders** with manufacturer-anchored click/dial maps (including `.0/.1/.2` physical detents on Fellow Ode Gen 2 & OXO and numbered external dial notation on Timemore Chestnut S3).
  - Official **SCA 2024 CVA Affective Scoring** (Form `104-2024`) + 15-second **Quick Taste** 2D Balance Pad + **45-label interactive Flavor Wheel** + closed-loop dial-in and regularized Empirical Bayes preference learning.
- **100% Lossless Legacy Save Compatibility:** Imports and re-exports NeuroBrew / BeanTelligence v5–v8 JSON saves, 111/129-column History CSVs, 17/18-column Prices CSVs, 26-column Café Shops CSVs, `#PART` multi-part backups, and `NB1` backup codes without dropping columns or altering user records.
- **1-Tap Universal AI Bag Lookup:** Generates a web-searching prompt for any AI (ChatGPT, Claude, Gemini, Perplexity) from a bag photo or coffee name, then parses replies straight into structured coffee fields.
- **At a Coffee Shop Passport:** 10-second specialty café drink logger and searchable Café Ledger with lossless 26-column `shops_csv` persistence.
- **Local-First & Privacy-Respecting:** All coffee logs, cuppings, and gear preferences stay strictly in your browser (`localStorage` + `IndexedDB` safety snapshots + one-click JSON/CSV export).

## Development & Verification

```bash
npm install
npm run dev       # Local dev server at http://localhost:5173/
npm run verify    # Runs all 8 gates: Git hygiene, Oxlint, tsc, Vitest, anti-slop, dead-exports, vite build, dist asset check
```

## Architecture

- `src/core/**` — Pure TypeScript coffee physics, grinder calibration, cupping/dial-in math, 190+-coffee picker, café ledger, and lossless storage codecs (zero DOM/UI/3D dependencies).
- `src/scene3d/**` — `@pixi/3d` + `pixi.js` v8 WebGL2 3D café diorama, 14 custom brewer rigs, pour effects, and 3D Beanjamin figurine.
- `src/ui/**` & `src/styles/**` — Tactile responsive UI across mobile portrait, mobile landscape, and desktop viewports.
- `src/app/**` — Reactive store, hash router, brew timer, local-first persistence, `?qa=1` sandbox isolation, non-destructive `version.json` update checker, and future WebBLE hardware adapter seam (`src/app/hardware/`).

See [`docs/SCIENCE.md`](docs/SCIENCE.md) for full scientific provenance, equations, and evidence tiers.
