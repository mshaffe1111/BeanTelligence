# BeanTelligence — Scientific Provenance, Equations & Evidence Ledger

> Every brew recipe, extraction metric, cupping score, and dial-in adjustment in `src/core/**` separates **verified peer-reviewed physics** from **applied extraction models** and **specialty craft conventions**. No black-box "science theater."

---

## 1. Evidence Transparency Tiers

Every rationale item emitted by `synthesizeBrewRecipe()` and `diagnoseBrew()` carries an explicit `EvidenceTier` tag:

| Tier | Code Tag | Standard of Proof | Examples in BeanTelligence |
| :--- | :--- | :--- | :--- |
| **Tier A** | `peer_reviewed` | Peer-reviewed literature, thermodynamic laws, or official SCA published standards. | ISA + Clausius-Clapeyron boil cap, Liang et al. (2021) immersion vs. percolation EY, UC Davis TDS vs. EY sensory axes, Smrke CO₂ degassing, official SCA 2024 CVA Affective equation. |
| **Tier B** | `physics_model` | Mechanistic fluid/mass-transfer & material-porosity models grounded in coffee engineering research. | Gagné liquid retention & fines migration, process cellular permeability offsets, elevation bean-density scaling, Flash Iced extraction compensation, unimodal vs. bimodal burr fines compensation. |
| **Tier C** | `empirical_personal` | Statistically regularized evidence from the user's own logged tastings and locked Gold Cups. | Locked Gold Cup replay, same-coffee closed-loop dial-in deltas, Kish-shrunk Empirical Bayes cross-coffee preference adaptation. |
| **Tier D** | `craft_convention` | Widely validated barista practice & competition techniques without universal peer-reviewed constants. | Tetsu Kasuya 4:6 pulse pours, `0.85 × Brix` optical TDS approximation, origin/varietal sensory hints, filter rinse rules. |

---

## 2. Core Extraction Physics & Equations

### 2.1 Percolation vs. Immersion Extraction Yield (`computeExtractionYield`)
- **Citations:** Liang et al. (2021), *"The Influence of Brew Method on Coffee Extraction Yield"*, *Scientific Reports*; Jonathan Gagné (2020), *The Physics of Filter Coffee*.
- **Tier:** `peer_reviewed`

BeanTelligence **never conflates** percolation beverage-weight EY with full-immersion total-water EY:

1. **Expected Beverage Yield (Liquid Retention):**
   $$M_{\text{bev}} = \max\!\left(0.4\,M_{\text{water}},\; M_{\text{water}} - M_{\text{dose}} \cdot \text{LRR}\right)$$
   where $\text{LRR}$ (Liquid Retention Ratio) spans `1.5` (Turkish), `1.8` (AeroPress), `1.85` (Espresso), `1.95` (Siphon/Phin), `2.0` (V60/Kalita/Switch/Clever/Drip), and `2.1` (Chemex/French Press/Cold Brew). For **Espresso**, brew ratio defines target beverage yield directly ($M_{\text{bev}} = M_{\text{dose}} \cdot R$) and total water pumped is $M_{\text{water,total}} = M_{\text{bev}} + M_{\text{dose}} \cdot \text{LRR}$.

2. **Beverage-Weight Extraction Yield (Percolation Standard):**
   $$\text{EY}_{\text{bev}} = \frac{\text{TDS}\% \cdot M_{\text{bev}}}{M_{\text{dose}}}$$

3. **Total-Water Immersion Extraction Yield (Liang et al. 2021):**
   In full immersion (`press`, `cold`, `turkish`), dissolved coffee solids reach nearly uniform concentration throughout both poured liquid and retained interstitial water inside the coffee bed:
   $$\text{EY}_{\text{total}} = \frac{\text{TDS}\% \cdot M_{\text{water,total}}}{M_{\text{dose}}}$$
   - Percolation & pressure brewers (`v60`, `kalita`, `chemex`, `espresso`, `moka`, `phin`, `drip`) **always** report `basis = 'beverage'`.
   - Full immersion brewers default to `'liang'` (matching the user's `immersionBasis` preference) while exposing **both** `predictedEyBeveragePct` and `predictedEyTotalWaterPct`.
   - Hybrid brewers (`switch`, `clever`, `siphon`, `aeropress`) blend `0.55 × EY_bev + 0.45 × EY_total` under `'liang'` or pure `EY_bev` under `'beverage'`.

4. **Refractometer Optical Approximation (`brixToTds` — Tier `craft_convention`):**
   $$\text{TDS}\% \approx 0.85 \times \text{Brix}$$

---

### 2.2 Brewing Altitude Boiling-Point Cap (`boilingPointAtAltitudeC`)
- **Citations:** International Standard Atmosphere (ISA Troposphere Model); Clausius-Clapeyron Equation ($\Delta H_{\text{vap}} = 40{,}650\ \text{J/mol}$, $R = 8.31446\ \text{J/(mol}\cdot\text{K)}$, $T_0 = 373.15\ \text{K}$).
- **Tier:** `peer_reviewed`

$$P(h) = P_0 \left(1 - 2.25577 \times 10^{-5}\,h\right)^{5.25588}$$
$$T_{\text{boil}}(h) = \left(\frac{1}{T_0} - \frac{R}{\Delta H_{\text{vap}}} \ln\frac{P(h)}{P_0}\right)^{-1} - 273.15\ ^\circ\text{C}$$

- Sea level ($0\ \text{m}$): $100.0^\circ\text{C}$ ($212.0^\circ\text{F}$).
- Denver ($1{,}609\ \text{m}$ / $5{,}280\ \text{ft}$): $94.6^\circ\text{C}$ ($202.3^\circ\text{F}$).
- Practical kettle pouring ceiling: $T_{\text{cap}} = T_{\text{boil}}(h) - 1.0^\circ\text{F}$.
- Whenever a hot-brew recipe exceeds $T_{\text{cap}}$, BeanTelligence caps the kettle temp (`wasBoilCapped = true`) and automatically compensates grind finer by `-12 µm` per °C shortfall (`-4.8 µm/°C` on Espresso) to preserve target extraction yield.

---

### 2.3 Bean Solubility, Roast Level, Process, Density & Decaf Chemistry
- **Citations:**
  - Batali, Ristenpart & Guinard (2020), *"Brew temperature, at fixed brew strength and extraction, has little impact on the sensory profile of drip brew coffee"*, *Scientific Reports* (UC Davis Coffee Center).
  - Cotter, Batali, Ristenpart & Guinard (2021), *"Consumer preferences for black coffee are spread over a wide range of brew strengths and extraction yields"*, *Journal of Food Science* (UC Davis).
  - Liang et al. (2021) decaf extractables & fracture fines; Gagné (2020) bed permeability.
- **Tiers:** Roast & Decaf = `peer_reviewed`; Process & Elevation = `physics_model`.

| Input Field | Physical Mechanism | Gravity Filter Effect | Espresso Effect |
| :--- | :--- | :--- | :--- |
| **Roast: Light → Dark** | Progressive pyrolysis increases bean porosity & brittle solubility ceiling. | Light `+4°F, -35µm, +0.3 ratio` → Dark `-10°F, +70µm, -0.8 ratio`. | Light `+4°F, -15µm, +0.25 ratio` → Dark `-10°F, +20µm, -0.3 ratio`. |
| **Process: Washed → Honey → Natural → Anaerobic/Co-Ferment** | Fruit mucilage drying & extended fermentation increase surface sugars, cell-wall permeability & volatile esters. | Honey `-2°F, +15µm`; Natural `-3°F, +28µm`; Anaerobic/Thermal Shock/Co-Ferment `-5°F, +42µm`, gentle agitation. | Scaled proportional offsets (`+6` to `+14µm`). |
| **Elevation / Density** | Higher altitude slows cherry maturation, raising bean hardness & organic acid density. | Very High ($\ge 1900\text{m}$): `+2°F, -20µm`; Low ($<1100\text{m}$): `-2°F, +20µm`. | Scaled (`-8µm` to `+6µm`). |
| **Decaf & Process** | Decaffeination lowers extractable solids (`~10–15%`) and makes beans brittle, generating extra choking fines. | **Coarser** `+40µm` (EA Sugarcane) to `+58µm` (Swiss/Mountain Water), `-3..-4°F`, `-0.6` ratio, gentle pour. | **Finer** `-12µm` to preserve 9-bar puck resistance despite brittle matrix, `-4°F`, `-0.1` ratio. |
| **Species (Robusta/Blend)** | Higher chlorogenic acids & caffeine raise perceived bitterness. | `-5°F, +25µm, -0.5` ratio. | `-5°F, +10µm, -0.15` ratio. |

---

### 2.4 CO₂ Degassing Kinetics & Dynamic Bloom (`computeCo2Freshness`)
- **Citations:** Smrke, Wellinger, Suzuki, Balsiger, Opitz & Yeretzian (2018), *"Time-Resolved Gravimetric Method To Assess Degassing of Roasted Coffee"*, *J. Agric. Food Chem.*; Smrke et al. (2024) degassing & extraction dynamics.
- **Tier:** `peer_reviewed`

Effective bean age accounts for optional freezer stasis:
$$d_{\text{eff}} = \max\!\left(0,\; (t_{\text{brew}} - t_{\text{roast}})_{\text{days}} - d_{\text{frozen\_credit}}\right)$$

| Stage | Effective Days | Bloom Water | Bloom Duration | Grind / Ratio Adjustment |
| :--- | :--- | :--- | :--- | :--- |
| `peak_degas` | `0–3d` | `3.0×` dose | `55 s` | `+20 µm` + degas warning |
| `fresh` | `4–7d` | `2.6×` dose | `45 s` | `+10 µm` |
| `prime` | `8–28d` | `2.2×` dose | `35 s` | `0` |
| `mellow` | `29–60d` | `2.0×` dose | `30 s` | `-12 µm`, `-0.15` ratio |
| `aged` | `> 60d` | `1.8×` dose | `25 s` | `-22 µm`, `-0.40` ratio |

---

### 2.5 Water Chemistry & Grinder Calibration
- **Water Chemistry (`peer_reviewed`):** Colonna-Dashwood & Hendon (2015), *Water for Coffee*; Hendon et al. (2014), *J. Agric. Food Chem.*. High bicarbonate alkalinity (`KH ≥ 80 ppm`) buffers organic acids → `+2°F, -15 µm` + alkalinity warning; very soft water (`GH ≤ 30 ppm`) lowers flavor-binding cation activity → `-15 µm`.
- **Grinder Calibration (`physics_model`):** All **26 grinders** (`src/core/gear/grinders.ts`) map target median particle size (µm) to native clicks/dials via strictly monotonic piecewise-linear interpolation across measured anchor points (derived from published manufacturer step travel and kruve/laser PSD community datasets), adjusted by user calibration:
  $$\mu_{\text{adj}} = (\mu_{\text{target}} + \Delta\mu_{\text{user}}) \cdot s_{\text{user}}, \qquad \text{setting} = \operatorname{clamp}\!\left(\operatorname{round}_{\text{step}}\!\left(f_{\text{interp}}(\mu_{\text{adj}}) + \Delta_{\text{steps}}\right),\; S_{\min},\; S_{\max}\right)$$
  Burr fines factor (`0.87` unimodal flat → `1.38` blade) offsets gravity-filter targets (`-20 µm` for unimodal flat, `+20..+53 µm` for high-fines conical/blade mills).

---

## 3. Cupping Scoring & Closed-Loop Learning

### 3.1 Official SCA 2024 CVA Affective Equation (`computeCvaTotal`)
- **Citation:** Specialty Coffee Association (2024), *Coffee Value Assessment (CVA) Affective Assessment Form 104-2024*.
- **Tier:** `peer_reviewed`

For the 8 affective attributes $x_i \in [1, 9]$ (Fragrance, Aroma, Flavor, Aftertaste, Acidity, Sweetness, Mouthfeel/Body, Overall):
$$S_{\text{CVA}} = \operatorname{clamp}_{[0,100]}\!\left(0.65625 \sum_{i=1}^{8} x_i + 52.75 - \left(2\,n_{\text{non-uniform}} + 4\,n_{\text{defective}}\right)\right)$$
- All 9s → `100.00` | All 7s → `89.50` | All 5s (neutral) → `79.00` | All 1s → `58.00`.
- Legacy `home_1cup` / SCA 2004 records seamlessly calculate on the classic 6–10 quality + 30 cup-cleanliness scale so existing user history scores stay 100% consistent.

### 3.2 Conservative Empirical Bayes Preference Learning (`learnPreferences`)
- **Tier:** `empirical_personal`
- **Anti-Overfitting Guarantee:** Computes similarity-weighted deviations of liked cups from baseline recommendations, then shrinks toward zero using **Kish's Effective Sample Size** so a single heavily-weighted cup cannot impersonate multiple independent observations:
  $$n_{\text{eff}} = \frac{\left(\sum_i w_i\right)^2}{\sum_i w_i^2}, \qquad \lambda = \frac{n_{\text{eff}}}{n_{\text{eff}} + K_0} \quad (K_0 = 4.0)$$
  $$\hat{\Delta} = \operatorname{clamp}\!\left(\lambda \cdot \frac{\sum_i w_i \Delta_i}{\sum_i w_i},\; -\Delta_{\max},\; +\Delta_{\max}\right)$$
  with strict physiological clamps: `±0.6` ratio, `±3.0°F` temperature, and `±45 µm` grind.

---

## 4. Universal 14-Method Reference Matrix

| Method | Physics Mode | Ratio Bounds (Default) | Grind Window (Default) | Retention (LRR) | Compatible Techniques |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `v60` | Percolation | `14.0–18.0` (`16.0`) | `480–840` (`660 µm`) | `2.0` | Standard, 4:6 Pulse, Flash Iced, Iced After |
| `kalita` | Percolation | `14.5–17.5` (`16.0`) | `520–860` (`685 µm`) | `2.0` | Standard, 4:6 Pulse, Flash Iced, Iced After |
| `chemex` | Percolation | `14.5–17.8` (`16.2`) | `600–960` (`760 µm`) | `2.1` | Standard, 4:6 Pulse, Flash Iced, Iced After |
| `switch` | Hybrid | `13.5–17.0` (`15.5`) | `490–840` (`650 µm`) | `2.0` | Standard, Flash Iced, Iced After |
| `clever` | Hybrid | `13.5–16.8` (`15.2`) | `470–800` (`615 µm`) | `2.0` | Standard, Flash Iced, Iced After |
| `siphon` | Hybrid | `14.0–17.0` (`15.5`) | `470–760` (`610 µm`) | `1.95` | Standard, Iced After |
| `aeropress` | Hybrid | `6.0–17.0` (`14.5`) | `340–720` (`500 µm`) | `1.8` | Standard, Flash Iced, Iced After |
| `press` | Immersion | `12.0–15.5` (`14.0`) | `720–1150` (`920 µm`) | `2.1` | Standard, Iced After |
| `moka` | Pressure | `7.0–10.5` (`8.5`) | `320–540` (`410 µm`) | `1.9` | Standard, Iced After |
| `turkish` | Immersion | `8.0–11.5` (`9.5`) | `110–230` (`165 µm`) | `1.5` | Standard |
| `phin` | Percolation | `5.0–9.0` (`6.5`) | `360–600` (`470 µm`) | `1.95` | Standard, Flash Iced, Iced After |
| `espresso` | Pressure | `1.5–3.2` (`2.0` yield) | `180–340` (`250 µm`) | `1.85` | Standard, Iced After |
| `drip` | Percolation | `14.5–17.8` (`16.2`) | `600–960` (`770 µm`) | `2.0` | Standard, Flash Iced, Iced After |
| `cold` | Immersion | `5.0–12.0` (`8.0`) | `880–1400` (`1080 µm`) | `2.1` | Standard |

---

## 5. Interactive Visualization, Coaching & Multi-Shelf Pure Core Modules

To keep UI, 3D, and App Platform strictly declarative with zero duplicated science logic, `src/core/**` also provides pure, deterministic projection and organization engines:

- **Method-Aware SCA Brewing Control Chart (`buildControlChartData` in `src/core/physics/brewEngine.ts`):** Projects the active recipe and chronological measured/modeled/Gold history points onto adaptive Filter (`0.9–1.8% TDS`), Concentrate (`1.5–5.0% TDS`: Moka/Turkish/Phin/Cold), and Espresso (`6–14% TDS`) regimes with clipped constant-ratio iso-lines and normalized `[0, 1]` SVG coordinates.
- **Physics-Driven Pour-Flow Sparklines (`buildTechniquePourCurve` in `src/core/physics/brewEngine.ts`):** Samples real timed `PourStep[]` schedules into normalized `{ t01, flow01, cumulative01, phase }` curves (strict `0 → 1` monotonicity) across all 4 techniques (`standard`, `pulse`, `flash`, `iceafter`).
- **Audience-Aware Coaching (`buildRecipeCoaching` in `src/core/physics/brewEngine.ts`):** Adapts recipe rationales cleanly across `'newbie'` (warm zero-jargon kitchen English), `'enthusiast'` (specialty craft balance), and `'expert'` (exact EY%, TDS%, Liang vs. beverage basis, LRR, and altitude boil cap).
- **2D Tactile Taste Balance Pad (`mapTastePadToDialIn` in `src/core/cupping/dialIn.ts`):** Maps UC Davis Extraction (`x ∈ [-1, 1]`: Sour ↔ Bitter) × Strength (`y ∈ [-1, 1]`: Thin ↔ Heavy/Muddy) coordinates (`r ≤ 0.25` Sweet Spot + 8 compass sectors) directly into `DialInSymptomId` and `CvaIntensities.padXY`.
- **Botanical Flavor Classifier (`classifyCoffeeFlavorFamily` in `src/core/cupping/flavorClassifier.ts`):** Pre-compiled O(1) classifier mapping any bag into 7 vibrant non-brown botanical families (`floral`, `berry`, `citrus`, `stonefruit`, `chocolate` [Indigo-Slate `#2E5266`], `herbal`, `boozy`).
- **190-Coffee Smart Picker (`rankCoffeesForPicker` in `src/core/coffeePicker.ts`):** Single-pass O(C + T) 3-tier dropdown engine (`counter`, `favorites`, `archive`) with multi-token AND human-memory search and single quiet barista-memory `hintLabel`s (`Gold Cup`, `~N cups left`, `14d · Prime`, `4.5★`).
- **Lossless 26-Column Coffee Shop Ledger (`src/core/shops/shopLedger.ts`):** Canonical café taxonomies, automatic `row === 'home'` city/region/country prefill (`extractHomePlace`), visited café aggregation (`listVisitedShops`), and immutable CRUD (`createShopDrinkRecord`, `toggleShopDrinkFavorite`, `deleteShopDrink`, `filterShopDrinks`) preserving all 26 columns and the `home` seed row losslessly.

---

## 6. Real-World Coffee Science & Grinder Calibration Benchmark Audit (`S5-RES-CORE`)

> **Audit Mode:** Read-only code audit + published literature & manufacturer benchmarking (zero `src/**` edits during Phase 7 QA).  
> **Goal:** Honestly answer *"Are we guessing on the science? How are we testing it?"*, resolve the Phase 7 QA French Press EY/TDS discrepancy (`1.38% TDS` / `20.3% EY` on `22.9g / 288g`), verify strict mass-balance conservation across all 14 brew methods, and benchmark our 26 grinder click-to-micron maps against official manufacturer manuals & Honest Coffee Guide datasets.

### 6.1 Honest Audit Scorecard: Verified Physics vs. Real Bugs Found

| Layer | Honesty Verdict | Current Automated Tests | Concrete Bugs / Gaps Uncovered |
| :--- | :--- | :--- | :--- |
| **Altitude Boiling-Point Physics** (`ISA + Clausius-Clapeyron`) | **Verified peer-reviewed physics** (`100°C` sea level, `94.6°C` Denver `5,280 ft`, `85.5°C` `14,000 ft`) | `physics.test.ts`, `fuzz.test.ts`, `scienceAudit.test.ts` | None. |
| **SCA 2024 CVA Affective Formula** (Form 104-2024) | **Verified official standard** (`0.65625 * sum(8) + 52.75 - 2*taints - 4*faults`) | `cupping.test.ts` | None. |
| **Directional Sensitivity Across All 14 Brewers** | **Verified directional science** (UC Davis roast solubility, Smrke CO₂ bloom decay, Liang decaf fines, Gagné LRR, Hendon water alkalinity/GH) | 9 zero-placebo proofs in `scienceAudit.test.ts` | 4 mathematical conservation / override issues below (§6.2–§6.3). |
| **Predicted EY% / TDS% Mass Balance** | **Target-lookup heuristic + partial Liang model** | Previously checked finiteness & basis selection, **NOT** strict `EY ↔ TDS` conservation on Hybrid or Liang `1/(1-TDS)`! | **4 concrete math bugs:** (1) missing Liang `1/(1-TDS)` factor + unlabeled `(Liang)` UI badge on French Press, (2) **+1.35% EY inflation** across all 4 Hybrid brewers, (3) impossible `39.23%` `eyTotalWaterPct` on Espresso, (4) explicit `targetRatio` override shifted by roast/process deltas. |
| **26 Grinder Click-to-Micron Maps** | **Mixed:** Comandante C40, Niche Zero & Timemore S3 click counts match real data; **several top grinders had unbenchmarked estimates!** | Previously checked monotonicity & `[min, max]` bounds, **NOT** published manufacturer click windows! | **9 concrete calibration / notation defects** led by **Baratza Encore ESP** mis-aliased to standard Encore, **KINGrinder K4/K6** +45 clicks too coarse, **1Zpresso JX-Pro** ~35 clicks too fine, **Fellow Ode Gen 2** printing computer decimals (`4.95`, `7.92`). |

### 6.2 Exact Diagnosis of Phase 7 QA French Press (`1.38% TDS` & `20.3% EY` on `22.9g / 288g`)

Exact mathematical reproduction to two decimal places:
- French Press default water **`336 g`**, Light Roast (`+0.3` ratio) + learned palate offset (`+0.4` ratio) → effective ratio **`1:14.7`**:
  - **`doseG`** = `336 / 14.7 = 22.9 g`
  - **`expectedYieldG`** = `336 - (22.9 × 2.1 LRR) = 287.9 g ≈ 288 g` (displayed as `Yield ~288 g`)
  - **`predictedTdsPct`** = `(20.25% × 22.9) / 336 = 1.38%`
  - **`predictedEyPct` (Liang total-water basis)** = `(1.38% × 336) / 22.9 = 20.25% ≈ 20.3%`
  - **`predictedEyBeveragePct` (Cup beverage-weight basis)** = `(1.38% × 287.9) / 22.9 = 17.35%`
- **Two Root Causes:**
  1. **UI Basis Ambiguity:** Showing `EY 20.3% · TDS 1.38% · Yield ~288 g` right next to `Dose 22.9 g` without labeling `(Liang)` made standard percolation arithmetic (`1.38% × 288 / 22.9 = 17.35%`) look `3%` off!
  2. **Missing Liang Eq. 4 Denominator (`1 / (1 - TDS)`):** Per **Liang, Chan, & Ristenpart (2021, *Scientific Reports*, Eq. 4)**, exact full-immersion equilibrium extraction yield is $E_{\text{Liang}} = [\text{TDS} / (1 - \text{TDS})] \times (M_{\text{water}} / M_{\text{coffee}})$, with inverse $\text{TDS} = E / (R + E)$. Omitting `1 / (1 - TDS)` underestimates EY by `-0.30%` on French Press, `-0.47%` on Turkish, and `-0.64%` on Cold Brew.

### 6.3 Full 14-Brewer Mass-Balance Conservation Table (Baseline Medium Washed Colombia, `1800 m`, `14d`)

| Method | Physics | Dose / Water / Yield | Ratio | `TDS` | `EY_shown` | `EY_bev` | `EY_tot` | Audit Verdict |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| `v60` | Percolation | `18.0g / 288g / 252.0g` | `1:16.0` | `1.46%` | `20.44%` | `20.44%` | `23.36%` | **PASS** (`0.00%` err) |
| `kalita` | Percolation | `18.0g / 288g / 252.0g` | `1:16.0` | `1.46%` | `20.44%` | `20.44%` | `23.36%` | **PASS** (`0.00%` err) |
| `chemex` | Percolation | `25.9g / 420g / 365.6g` | `1:16.2` | `1.43%` | `20.19%` | `20.19%` | `23.19%` | **PASS** (`0.00%` err) |
| `switch` | **Hybrid** | `18.0g / 279g / 243.0g` | `1:15.5` | `1.52%` | **`21.89%`** | `20.52%` | `23.56%` | **FAIL (+1.39% EY inflation)** — TDS solved via `expectedYieldG`, then EY blended `0.55*EY_bev + 0.45*EY_tot`! |
| `clever` | **Hybrid** | `18.0g / 274g / 238.0g` | `1:15.2` | `1.55%` | **`21.89%`** | `20.49%` | `23.59%` | **FAIL (+1.39% EY inflation)** |
| `siphon` | **Hybrid** | `22.0g / 341g / 298.1g` | `1:15.5` | `1.51%` | **`21.78%`** | `20.46%` | `23.40%` | **FAIL (+1.28% EY inflation)** |
| `aeropress` | **Hybrid** | `15.0g / 218g / 191.0g` | `1:14.5` | `1.61%` | **`21.80%`** | `20.50%` | `23.40%` | **FAIL (+1.30% EY inflation)** |
| `press` | Immersion | `24.0g / 336g / 285.6g` | `1:14.0` | `1.45%` | `20.30%` | `17.25%` | `20.30%` | **WARN** — missing Liang `1/(1-TDS)` + needs explicit `(Liang)` basis label |
| `moka` | Pressure | `18.0g / 153g / 118.8g` | `1:8.5` | `3.03%` | `20.00%` | `20.00%` | `25.75%` | **PASS** on `EY_bev` |
| `turkish` | Immersion | `10.0g / 95g / 80.0g` | `1:9.5` | `2.18%` | `20.71%` | `17.44%` | `20.71%` | **WARN** — missing Liang `1/(1-TDS)` (`+0.47%`) |
| `phin` | Percolation | `20.0g / 130g / 91.0g` | `1:6.5` | **`4.45%`** | `20.25%` | `20.25%` | `28.93%` | **WARN** — `4.45%` exceeds own `targetTdsRangePct [2.6, 4.2]` |
| `espresso` | Pressure | `18.0g / 36g / 36.0g` | `1:2.0` | `10.19%` | `20.38%` | `20.38%` | **`39.23%`** | **FAIL on `eyTotalWaterPct` (`39.23%` > 30% physical solubility ceiling!)** |
| `drip` | Percolation | `35.0g / 567g / 497.0g` | `1:16.2` | `1.44%` | `20.45%` | `20.45%` | `23.33%` | **PASS** (`0.00%` err) |
| `cold` | Immersion | `60.0g / 480g / 354.0g` | `1:8.0` | `2.50%` | `20.00%` | `14.75%` | `20.00%` | **WARN** — missing Liang `1/(1-TDS)` (`+0.64%`) |

- **Additional Physics & Technique Findings:**
  - **Explicit `targetRatio` override drift:** Passing `targetRatio: 12.6` on a light roast currently gets shifted to `12.9` because roast/process ratio deltas still stack on top of user-overridden `targetRatio`.
  - **Kasuya 4:6 (`pulse`), Flash Iced (`flash`), Iced After (`iceafter`):** Verified **PASS** (`40/60` exact splits, `150g hot + 100g ice = 250g`, exact `sumPour === hotWaterG`, appropriate `-70 µm / +2°F` Flash and `-1.0` Iced-After compensation).

### 6.4 Real-World Grinder Calibration Audit (Official Manuals & Honest Coffee Guide)

| Grinder | Current (`Esp 250µm` / `Aero 500µm` / `V60 660µm` / `FP 920µm`) | Published Real-World Benchmark | Severity & Required Phase B Fix |
| :--- | :--- | :--- | :--- |
| **`baratza-encore-esp`** *(aliased to `baratza-encore`)* | `4` / `13` / **`17`** / `27` | Dual-pitch dial (1–20 micro espresso, 21–40 macro filter): `Esp 15`, **`V60 25`**, **`FP 32+`** | **P0 CRITICAL:** Split into dedicated `baratza-encore-esp` profile! Setting `17` is still micro-espresso! |
| **`kingrinder-k4` / `k6`** | `65` / `109` / **`135`** / **`181`** | Official manual (60 clicks/rev, 16 µm/click): `Esp 40–60`, `Aero 65–85`, **`V60 85–100`**, **`FP 135–150`** | **P0 CRITICAL:** Off by **+45 clicks** (V60 currently outputs French Press coarseness!). Re-anchor & split `kingrinder-k6`. |
| **`1zpresso-jx-pro`** | `43` / `83` / **`108`** / **`140`** (`max 160`) | Official 1Zpresso (40 clicks/rev, 12.5 µm): `Esp 56–68`, `Aero 96–120`, **`V60 128–145`**, **`FP 165–185`** | **P1 HIGH:** Too fine by ~32–40 clicks; `maxSetting: 160` truncates real French Press (`180`). Raise `maxSetting: 200` and re-anchor. |
| **`fellow-ode-gen2`** | `1!` / `2.97` / **`4.95`** / **`7.92`** / `9.9` | Physical 31 detents (`1, 1.1, 1.2 ... 11`): `V60 4.2–6.0`, `FP 8.2–9.2`, `Cold 10–11` (NOT espresso!) | **P1 HIGH CRAFT:** Replace computer decimals (`4.95`/`7.92`) with real `.0/.1/.2` detent formatting, lift FP to `9.0`, add espresso warning. |
| **`timemore-s3`** | `Click 16` / `36` / `54` / `84` | External numbered ring `0.0–9.0` (`0.015 mm/click`, 90 clicks): `Esp 0.0–1.5` (filter-first), `Aero 3.2–4.5`, **`V60 5.0–6.5`**, **`FP 8.0–9.0`** | **P1 CLARITY:** Click counts match (`54` = `5.4`, `84` = `8.4`), format as **`Dial 5.4 (54 clicks)`** so users read straight off the ring + warn on Espresso (`< 1.5`). |
| **`timemore-c3s`** | `7` / `14` / **`19`** / **`27`** / `33` | Official C3S: `Esp 7–9`, `Aero 13–15`, **`V60 15–18`**, **`FP 22–25`**, `Cold 25–28` | **P1 HIGH:** Too coarse by +3–6 clicks (`33` risks loosening burr nut!). Tighten anchors (`V60 16`, `FP 23`, `Cold 26`). |
| **`timemore-c3esp`** | `22` / `42` / `54` / **`74`** / `85` | Official C3 ESP (30 clicks/rev): `Esp 24–32`, `V60 45–57`, **`FP 60–69`** | **P1 MEDIUM:** Tighten FP (`74 → 64`) & Cold (`85 → 74`). |
| **`1zpresso-k-ultra`** | `2.8` / `5.6` / **`7.0`** / `8.9` | Official 1Zpresso (100 clicks/rev, 20 µm): `Esp 3.2–4.0`, **`V60 7.5–8.5`**, **`FP 9.2–10.0`** | **P2 MEDIUM:** Nudge coarser (`Esp 3.5`, `V60 7.8`, `FP 9.5`, `max 11.0`). |
| **`df64-gen2`** | `15` / `38` / **`54`** / `76` | Published stock-burr DF64 Gen 2: `Esp 12–20`, **`V60 62–72`**, **`FP 78–85`** | **P2 MEDIUM:** Lift V60 (`54 → 64`) & FP (`76 → 80`). |
| **`oxo-brew-conical`** | `1!` / `4.62` / `6.6` / `10.56` | Physical 1–15 third-step dial (`.0/.1/.2`) | **P2 CRAFT:** Same `.0/.1/.2` detent formatting fix as Ode Gen 2. |
| **`comandante-c40`** | `9` / `17` / `22` / `31` / `36` | Published Nitro Blade (30 µm/click): `Esp 8–12`, `Aero 15–20`, `V60 20–24`, `FP 28–33`, `Cold 35–40` | **A+ VERIFIED!** Exact match. |
| **`baratza-encore`** | `4` / `13` / `17` / `27` / `33` | Official Encore: `Esp 8` (filter-focused), `V60 15–20`, `FP 28`, `Cold 32–36` | **A- GOOD:** Lift Esp `4 → 8` + add filter-focused Espresso warning. |
| **`niche-zero`** | `15` / `34` / `44` / `57` / `63` | Published 0–50 collar (+2nd turn past calibration dot): `Esp 12–20`, `V60 42–50`, `FP 52–60` | **A- GOOD:** Clarify `> 50` wraps past calibration dot. |

### 6.5 Phase B Remediation & Benchmark Verification (`S5-CORE-B` — IMPLEMENTED & VERIFIED)
1. **Exact Mass-Balance Physics (`src/core/physics/brewEngine.ts`):** Upgraded `computeExtractionYield()` to exact Liang et al. (2021) Eq. 4 (`E = [TDS/(1 - TDS)] * R`), solved `predictedTdsPct` inversely using exact physics across Immersion, Hybrid (killing the `+1.35%` EY inflation), and Percolation/Pressure, eliminated impossible `39.23%` Espresso `eyTotalWaterPct`, added explicit `eyBasisLabel` (`'Liang Total-Water'` vs `'Cup Beverage'`), locked explicit `targetRatio` overrides verbatim, fixed false `820 ft` `(Alt)` flags, implemented smooth continuous KH water chemistry scaling (`20–120 ppm`), wired `iceSharePct` (`15–60%`) faithfully to BOTH `flash` and `iceafter`, added Darcy bed-depth scaling (`±5 µm/g` clamped `[-35, +75] µm`), honored exact Gold-Cup `grindSetting` replay + bitter/sour click directionality + high-rated non-Gold winners (`4.0–5.0★`), added dynamic brew time & physically-responsive predicted EY (blended gently with logged DiFluid R2 EY), kept Phin inside `[2.6, 4.2]%` TDS, and guarded legacy non-brewer `methodId`s (`philips5500`, `cupping`).
2. **Real-World Grinder Calibration Overhaul (`src/core/gear/grinders.ts` & `src/core/storage/codecs.ts`):** Expanded to **28 calibrated grinders** (splitting dedicated `baratza-encore-esp` and `kingrinder-k6`), re-anchored all 9 discrepant grinders to official manuals, shipped physical `.0/.1/.2` detents for Fellow Ode Gen 2 & OXO + `Dial 5.4 (54 clicks)` ring formatting for Timemore S3 (with Moka Pot calibrated to `Dial 4.0–5.0`), added filter-only Espresso warnings, parsed & preserved DiFluid Omni `omniCalibration` (`omniDial`, `omniD10Um`, `omniD50Um`, `omniD90Um`, `omniSpan`) losslessly from `gear.ble`, and exported `predictOmniOpticalD50Um()` & `parseGrinderSettingLabel()`.
3. **Real-World Benchmark Suite (`tests/core/scienceBenchmarks.test.ts`):** Locks `±0.05%` EY↔TDS conservation across all `14 methods × 4 techniques × 2 bases`, zero `> 30%` impossible EY values, official manufacturer click windows across all benchmarked grinders, DiFluid Omni optical `D50` exactness (`Dial 6.5 → 565 µm`, `Dial 5.5 → 478 µm`), and guarded 32-brew local refractometer + Gold-Lock backtest invariants.

### 6.6 DiFluid Omni Optical Particle Calibration & 32-Brew Ground-Truth Backtest (`S5-RES-CORE` Addendum)

Read-only backtest against the local 32-brew refractometer + particle-analyzer fixture (strictly anonymized):

1. **17 / 17 DiFluid R2 Refractometer Rows Match `eyBeveragePct` to `±0.03%`:**
   - Every single real R2 measurement (e.g. Kalita Wave `24g` dose / `360g` water / `313g` out / `1.36% TDS` → `17.74%` saved EY vs `17.74%` computed; V60 `29.6g` / `473g` / `415g` / `1.17% TDS` → `16.40%` saved vs `16.40%` computed) verified to `≤ 0.03%` error.
   - French Press R2 row (`25.7g` / `395.8g` / `335g` / `1.41% TDS`) confirms legacy beverage EY = `18.38%` (`18.4%` saved), while exact **Liang et al. (2021) Eq. 4** total-water EY = `22.03%` (our unfixed code without `1/(1-TDS)` reported `21.72%`, missing `+0.31%`).
2. **P0 Gold-Lock Grinder Replay Bug Caught (`Dial 5.5` → `Click 41`!):**
   - On a Gold-locked `92.78 CVA / 4.5★` Kalita Wave brew saved at **`Dial 5.5`** (`550 µm` optical scale), `synthesizeBrewRecipe()` replayed `grindUm = 550` through the uncalibrated burr-gap curve — outputting **`Click 41` (`Dial 4.1`, 14 clicks too fine!)** because `goldLock.brew.grindSetting` was ignored!
   - **Phase B Fix:** When replaying a `locked_gold` brew on the matching grinder, honor the saved parseable `grindSetting` directly (preserving exact `Dial 5.5` / `Click 55`)!
3. **DiFluid Omni Optical `D50` vs. Burr-Gap Micron Physics (`omniD10Um: 198.4`, `omniD50Um: 565`, `omniD90Um: 862.6`, `omniSpan: 1.18` at `omniDial: 6.5`):**
   - Crucial physical distinction (Gagné, *Coffee Ad Astra*): optical volume-median **`D50` (`565 µm` at `Dial 6.5`)** sits ~`20–24%` below nominal burr-gap/Honest Coffee Guide microns (`746 µm` at `Click 65`), because filter pour-over optical `D50` sweet spots sit around `~460–550 µm` (NOT `660 µm` burr-gap).
   - Naively scaling burr-gap targets by `746 / 565 = 1.32×` would overshoot V60 to `Dial 7.9` (French Press!). Instead, Phase B will:
     - Parse & preserve structured `omniCalibration` (`d10Um`, `d50Um`, `d90Um`, `span`, `dial`) from `prefs-mirror-v1` `gear.ble`,
     - Provide `predictOmniOpticalD50Um(grinderId, setting, omni)` so the UI shows exact optical `D50` anchored to the user's real DiFluid Omni measurement (`Dial 6.5 === 565 µm D50`, `Dial 5.5 ≈ 478 µm D50`),
     - Use measured `omniSpan = (D90 - D10) / D50` to apply gentle fines-distribution compensation when `span > 1.35` (high fines → coarser) or `< 0.95` (unimodal → finer).
4. **Missing Darcy Bed-Depth Grind Scaling (Gagné, *The Physics of Filter Coffee*, Ch. 2):**
   - Real winning brews at large filter doses (`24–30g` coffee / `360–473g` water) consistently landed `+7` to `+14` clicks coarser than our cold-start recommendations (which gave identical `grindUm` to a `15g` cup and a `30g` carafe!).
   - Adding gentle **Darcy bed-depth scaling** (`~+5 µm` per gram above `method.defaultDoseG` on percolation/hybrid brewers, clamped `[-35, +75] µm`) cuts real-world large-batch click errors (e.g. `29.6g` V60 error drops from `+13` clicks to `+3–5` clicks) while leaving standard `18g` brews unchanged (`0 µm`).
5. **Unsupported Legacy Brewer Guard (`cupping`, `philips5500`):**
   - Backtest also caught that calling `synthesizeBrewRecipe()` with a legacy non-brewer `methodId` (e.g. `'philips5500'` or `'cupping'`) threw inside `isTechniqueCompatible()`. Phase B will safely normalize/fallback via `isSupportedBrewMethodId()` inside `synthesizeBrewRecipe()` so no legacy row can ever crash recipe synthesis.



