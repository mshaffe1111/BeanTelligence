# BeanTelligence

A specialty coffee brewing studio, guided 3D pour-over timer, sensory cupping table, closed-loop dial-in coach, and specialty café drink passport built from the ground up with verified extraction physics, 28 calibrated grinders, all 14 brew methods, and 100% lossless compatibility with legacy NeuroBrew and BeanTelligence save files.

## Highlights

- **Live Web App:** `https://mshaffe1111.github.io/BeanTelligence/`
- **Guided 3D Espresso Bar & Brew Studio (`@pixi/3d` + `pixi.js` v8):** Interactive 3D brewers on an Oiled American Walnut and brushed-brass tasting bar across all 14 methods (V60, Kalita Wave, Chemex, Hario Switch, Clever Dripper, Siphon, AeroPress, French Press, Moka Pot, Turkish Cezve, Vietnamese Phin, Espresso, Drip Machine, and Cold Brew), diegetic 3D Pour Coach (concentric spiral rings, center bullseye, glistening golden-crema CO₂ bloom micro-bubbles, and rotating swirl/drawdown arcs), rising dark-amber glass carafe fill, twin-stream Espresso tiger-stripe crema, unobstructed macro OLED barista scale readout, authentic stovetop/countertop/scale staging, and **Beanjamin** as your friendly studio guide.
- **Verified Coffee Extraction Physics (`src/core/**`):**
  - ISA Troposphere + Clausius-Clapeyron altitude boiling-point cap with automatic grind compensation, Gagné Ch. 4 modeled slurry temperature (`predictedSlurryTempF/C`), and vapor-pressure kettle boil-off + laminar pour buffer prediction (`KettleFillPrediction`, e.g. `Fill Kettle to 350 g`).
  - Direct `0.1 g` Coffee and `1 g` Brew Water editing with 1-tap `Ratio Locked` vs. `Independent g` reactivity (`0.0 g` step-sum drift across all 14 brewers and 4 techniques).
  - Exact Liang et al. (2021, Eq. 4) total-water immersion EY vs. percolation beverage-weight EY with method-specific Liquid Retention Ratios, Gagné filter permeability (`6` filter media including Cafec T-92 slow single-sided crêpe vs. T-90 fast two-sided crêpe), and Darcy bed-depth grind scaling.
  - Roast-dependent Smrke (2018) CO₂ degassing, two-axis `GH`/`KH` + `Mg²⁺`/`Ca²⁺` water chemistry (Colonna-Dashwood & Hendon 2014), Uman/Hendon (2016) cryo-frozen grinding, cultivar & species physics (`Gesha`, `SL28`, `Pacamara`, `Laurina`, `Pink Bourbon`, `Chiroso`, `Monsooned Malabar`, `Coffea eugenioides`, `Liberica`, `Excelsa`), extraction-order flavor tuning, and real **DiFluid Omni** optical `D50` / `Span` laser particle-size calibration support.
  - **28 calibrated grinders** with manufacturer-anchored click/dial maps (including `.0/.1/.2` physical detents on Fellow Ode Gen 2 & OXO and numbered external dial notation on Timemore Chestnut S3).
  - Official **SCA 2024 CVA Affective Scoring** (Form `104-2024`) + 15-second **Quick Taste** 2D Balance Pad + **45-label interactive Flavor Wheel** + brewer-specific closed-loop dial-in (with Cameron/Hendon Espresso channeling guard) and regularized Empirical Bayes preference learning.
- **100% Lossless Legacy Save Compatibility:** Imports and re-exports NeuroBrew and BeanTelligence v5–v8 JSON saves, 111/129-column History CSVs, 17/18-column Prices CSVs, 26-column Café Shops CSVs, `#PART` multi-part backups, and `NB1` backup codes with 100% byte-identical round-trip fidelity.
- **1-Tap Universal AI Bag Lookup:** Generates a web-searching prompt for any AI (ChatGPT, Claude, Gemini, Perplexity) from a bag photo or coffee name, then parses replies or roaster webpage tables straight into structured coffee fields (including Edit-Mode AI enrichment without duplicating beans).
- **At a Coffee Shop Passport:** 35-drink specialty café logger with custom cup silhouettes, live quick-filter search, complete sizes (`Single`–`Quad`, `4–24 oz`, `Custom oz`), dynamic Hot (`Serve Temp` / `Foam`) vs. Iced (`Ice Level`) adaptation, Caffeine/Pull & Sugar-Free modifiers, unified `1–5★` half-star rating, and searchable Café Ledger with lossless `shops_csv` persistence.
- **Local-First & Privacy-Respecting:** All coffee logs, cuppings, and gear preferences stay strictly in your browser (`localStorage` + `IndexedDB` safety snapshots + one-click JSON/CSV export).

## Development & Verification

```bash
npm install
npm run dev              # Local dev server at http://localhost:5173/
npm run verify           # Runs all 9 gates: Git hygiene, Oxlint, tsc, Vitest, anti-slop, flagship visual audit, dead-exports, vite build, dist asset check
npm run verify:geometry  # 41-view real-GPU CDP geometry, WCAG contrast, zero-pillbox & WebGL2 audit across 5 mobile/desktop viewports
```

## Architecture

- `src/core/**`: Pure TypeScript coffee physics, grinder calibration, cupping/dial-in math, diacritic- & synonym-tolerant coffee picker, café ledger, and lossless storage codecs (zero DOM/UI/3D dependencies).
- `src/scene3d/**`: `@pixi/3d` + `pixi.js` v8 WebGL2 3D sunlit café diorama, 14 custom brewer rigs, diegetic pour coach effects, OLED macro scale rig, and 3D Beanjamin v2 figurine.
- `src/ui/**` & `src/styles/**`: Tactile editorial UI (`60-30-10` Sunlit Cream, Botanical Forest, Persimmon-Terracotta & Marigold Gold) across mobile portrait, mobile landscape, and desktop viewports.
- `src/app/**`: Reactive store, hash router, brew timer, WebAudio step chimes, local-first persistence, `?qa=1` sandbox isolation, non-destructive `version.json` update checker, and future WebBLE hardware adapter seam (`src/app/hardware/`).

See [`docs/SCIENCE.md`](docs/SCIENCE.md) for full scientific provenance, equations, and evidence tiers.
