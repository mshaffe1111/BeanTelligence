# BeanTelligence: Scientific Provenance, Equations & Evidence Ledger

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
   $$\text{EY}_{\text{total}} = \frac{t}{1 - t} \cdot \frac{M_{\text{water,total}}}{M_{\text{dose}}} \times 100 \qquad \left(t = \frac{\text{TDS}\%}{100}\right)$$
   - Percolation & pressure brewers (`v60`, `kalita`, `chemex`, `espresso`, `moka`, `phin`, `drip`) **always** report `basis = 'beverage'`.
   - Full immersion brewers default to `'liang'` (matching the user's `immersionBasis` preference) while exposing **both** `predictedEyBeveragePct` and `predictedEyTotalWaterPct`.
   - Hybrid brewers (`switch`, `clever`, `siphon`, `aeropress`) blend `0.55 × EY_bev + 0.45 × EY_total` under `'liang'` or pure `EY_bev` under `'beverage'`.

4. **Refractometer Optical Approximation (`brixToTds`, Tier `craft_convention`):**
   $$\text{TDS}\% \approx 0.85 \times \text{Brix}$$

---

### 2.2 Brewing Altitude Boiling-Point Cap (`boilingPointAtAltitudeC`)
- **Citations:** International Standard Atmosphere (ISA Troposphere Model); Clausius-Clapeyron Equation ($\Delta H_{\text{vap}} = 40{,}650\ \text{J/mol}$, $R = 8.31446\ \text{J/(mol}\cdot\text{K)}$, $T_0 = 373.15\ \text{K}$).
- **Tier:** `peer_reviewed`

$$P(h) = P_0 \left(1 - 2.25577 \times 10^{-5}\,h\right)^{5.25588}$$
$$T_{\text{boil}}(h) = \left(\frac{1}{T_0} - \frac{R}{\Delta H_{\text{vap}}} \ln\frac{P(h)}{P_0}\right)^{-1} - 273.15\ ^\circ\text{C}$$

- Sea level ($0\ \text{m}$): $100.0^\circ\text{C}$ ($212.0^\circ\text{F}$); Dead Sea ($-420\ \text{m}$): $101.4^\circ\text{C}$ ($214.5^\circ\text{F}$); Denver ($1{,}609\ \text{m}$ / $5{,}280\ \text{ft}$): $94.6^\circ\text{C}$ ($202.3^\circ\text{F}$); El Alto ($4{,}150\ \text{m}$): $85.7^\circ\text{C}$ ($186.3^\circ\text{F}$).
- Practical kettle pouring ceiling: $T_{\text{cap}} = \min\!\left(210.0^\circ\text{F},\; T_{\text{boil}}(h) - 0.5^\circ\text{F}\right)$.
- Whenever a hot-brew recipe exceeds $T_{\text{cap}}$, BeanTelligence caps the kettle temp (`wasBoilCapped = true`) and automatically compensates grind finer by `-12 µm` per °C shortfall (`-4.8 µm/°C` on Espresso, minimum `8 µm` floor) to preserve target extraction yield.

---

### 2.3 Bean Solubility, Roast Level, Process, Density & Decaf Chemistry
- **Citations:**
  - Batali, Ristenpart & Guinard (2020), *"Brew temperature, at fixed brew strength and extraction, has little impact on the sensory profile of drip brew coffee"*, *Scientific Reports* (UC Davis Coffee Center).
  - Cotter, Batali, Ristenpart & Guinard (2021), *"Consumer preferences for black coffee are spread over a wide range of brew strengths and extraction yields"*, *Journal of Food Science* (UC Davis).
  - Liang et al. (2021) decaf extractables & fracture fines; Gagné (2020) bed permeability.
- **Tiers:** Roast & Decaf = `peer_reviewed`; Process & Elevation = `physics_model`.

| Input Field | Physical Mechanism | Gravity Filter Effect | Espresso Effect |
| :--- | :--- | :--- | :--- |
| **Roast: Light → Dark** | Progressive pyrolysis increases bean porosity & brittle solubility ceiling. | Light `+4°F, -35µm, +0.3 ratio` → Dark `-10°F, +70µm, -0.8 ratio`. | Light `+4°F, -8µm, +0.35 ratio` → Dark `-10°F, +20µm, -0.3 ratio`. |
| **Process: Washed → Honey → Natural → Anaerobic/Co-Ferment** | Fruit mucilage drying & extended fermentation increase surface sugars, cell-wall permeability & volatile esters. | Honey `-2°F, +15µm`; Natural `-3°F, +28µm`; Anaerobic/Thermal Shock/Co-Ferment `-5°F, +42µm`, gentle agitation. | Scaled proportional offsets (`+6` to `+14µm`). |
| **Elevation / Density** | Higher altitude slows cherry maturation, raising bean hardness & organic acid density. | Very High ($\ge 1900\text{m}$): `+2°F, -16µm`; High: `+1°F, -8µm`; Low ($<1100\text{m}$): `-2°F, +18µm`. | Scaled (`-6µm`, `-3µm`, `+6µm`). |
| **Decaf & Process** | Decaffeination lowers extractable solids (`~10–15%`) and makes beans brittle, generating extra choking fines. | **Coarser** `+40µm` (EA Sugarcane) to `+58µm` (Swiss/Mountain Water), `-3..-4°F`, `-0.6` ratio, gentle pour. | **Finer** `-12µm` to preserve 9-bar puck resistance despite brittle matrix, `-4°F`, `-0.1` ratio. |
| **Species (Robusta/Blend)** | Higher chlorogenic acids & caffeine raise perceived bitterness. | `-5°F, +25µm, -0.5` ratio. | `-5°F, +10µm, -0.15` ratio. |

---

### 2.4 CO₂ Degassing Kinetics & Dynamic Bloom (`computeCo2Freshness`)
- **Citations:** Smrke, Wellinger, Suzuki, Balsiger, Opitz & Yeretzian (2018), *"Time-Resolved Gravimetric Method To Assess Degassing of Roasted Coffee"*, *J. Agric. Food Chem.*; Smrke et al. (2024) degassing & extraction dynamics.
- **Tier:** `peer_reviewed`

Effective bean age accounts for optional freezer stasis:
$$d_{\text{eff}} = \max\!\left(0,\; (t_{\text{brew}} - t_{\text{roast}})_{\text{days}} - d_{\text{frozen\_credit}}\right)$$

| Stage | Effective Days (Light / Med / Dark) | Bloom Water | Bloom Duration | Grind / Ratio Adjustment |
| :--- | :--- | :--- | :--- | :--- |
| `peak_degas` | `0–5d` / `0–3d` / `0–2d` | `3.0×` dose | `55 s` | `+20 µm` + degas guidance |
| `fresh` | `6–11d` / `4–7d` / `3–4d` | `2.7×` dose | `45 s` | `+10 µm` |
| `prime` | `12–38d` / `8–28d` / `5–20d` | `2.5×` dose | `40 s` | `0` |
| `mellow` | `39–70d` / `29–60d` / `21–40d` | `2.3×` dose | `35 s` | `-12 µm`, `-0.15` ratio |
| `aged` | `> 70d` / `> 60d` / `> 40d` | `2.2×` dose | `35 s` | `-22 µm`, `-0.40` ratio |

---

### 2.5 Water Chemistry & Grinder Calibration
- **Water Chemistry (`peer_reviewed`):** Colonna-Dashwood & Hendon (2015), *Water for Coffee*; Hendon et al. (2014), *J. Agric. Food Chem.*. Two independent mineral axes evaluate total hardness (`GH`, stoichiometric `4.116 × Mg²⁺ + 2.497 × Ca²⁺`) and carbonate alkalinity (`KH`): high bicarbonate (`KH > 40 ppm`, warning at `KH ≥ 80 ppm`) buffers organic acids (`+0.2..+2.4°F`, `-1..-20 µm`), while very soft water (`GH ≤ 30 ppm`) lowers flavor-binding cation activity (`-20 µm` filter, `-6 µm` espresso, `-28 µm` cold).
- **Grinder Calibration (`physics_model`):** All **28 grinders** (`26` named models + Generic Burr + Generic Blade in `src/core/gear/grinders.ts`) map target median particle size (µm) to native clicks/dials via strictly monotonic piecewise-linear interpolation across measured anchor points (benchmarked against official manufacturer manuals and Honest Coffee Guide PSD datasets), adjusted by user calibration:
  $$\mu_{\text{adj}} = (\mu_{\text{target}} + \Delta\mu_{\text{user}}) \cdot s_{\text{user}}, \qquad \text{setting} = \operatorname{clamp}\!\left(\operatorname{round}_{\text{step}}\!\left(f_{\text{interp}}(\mu_{\text{adj}}) + \Delta_{\text{steps}}\right),\; S_{\min},\; S_{\max}\right)$$
  Burr fines factor (`0.87` unimodal flat → `1.38` blade) offsets gravity-filter targets (`-20 µm` for unimodal flat, `+21..+53 µm` for high-fines conical/blade mills), and `predictOmniOpticalD50Um()` projects true optical volume-median `D50` (`[5, 1600] µm` clamp, strictly monotonic down to Turkish powder clicks) whenever a DiFluid Omni scan is stored.

---

### 2.6 Kettle Boil-Off, Thermal Heel Buffer & Dual Dose+Water Reconciliation
- **Kettle Evaporation & Pour Buffer (`computeKettleFillPrediction`, Tiers `peer_reviewed` + `physics_model`):**
  For the 8 hand-poured hot kettle brewers (`v60`, `kalita`, `chemex`, `switch`, `clever`, `aeropress`, `press`, `phin`; `null` on `cold`, `espresso`, `drip`, `moka`, `turkish`, `siphon`), total recommended kettle fill accounts for saturation vapor-pressure proximity to local boil ($\Delta H_{\text{vap}} / R \approx 4890.3\ \text{K}$), heated water mass, active pour-hold duration, Gagné Ch. 4 laminar spout-head & thermal heel mass, and paper filter rinse water:
  $$\frac{P_{\text{sat}}(T_{\text{brew}})}{P_{\text{sat}}(T_{\text{boil}}, h)} = \operatorname{clamp}_{[0.15, 1]}\!\left(\exp\!\left[4890.3\left(\frac{1}{T_{\text{boil,K}}} - \frac{1}{T_{\text{brew,K}}}\right)\right]\right)$$
  $$M_{\text{evap}} = \operatorname{round}\!\left(\operatorname{clamp}_{[5, 32]}\!\left(\left[3.5 + 15.5\left(\frac{P_{\text{sat}}}{P_{\text{boil}}}\right)^{2.6}\right]\cdot s_{\text{mass}} + \Delta_{\text{hold}}\right)\right)$$
  $$M_{\text{kettle}} = M_{\text{hot\_pour}} + M_{\text{evap}} + M_{\text{buffer}} \quad (+ M_{\text{rinse}}\text{ when rinsing from the same kettle})$$
  where $M_{\text{buffer}} \in \{45\text{–}50\text{ g staged pour-overs},\; 35\text{ g single-dump immersion}\}$ prevents the `8–12°F` late-kettle thermal drop and spout stream breakup, and $M_{\text{rinse}} \in \{60\text{ g thick 3-ply/T-92},\; 45\text{ g standard paper},\; 0\text{ g cloth/metal}\}$.
- **Independent Dual `targetDoseG + targetWaterG` Reconciliation (`physics_model`):**
  When a brewer specifies both an exact leftover bean dose $M_{\text{dose}}$ and target water $M_{\text{water}}$ without locking `targetRatio`, BeanTelligence computes $R_{\text{pair}} = M_{\text{water}} / M_{\text{dose}}$: if $R_{\text{pair}} \in [R_{\min}, R_{\max}]$ for that brewer, both $M_{\text{dose}}$ and $M_{\text{water}}$ are honored with **`0.0 g` drift**; outside safe brewer bounds (or above Espresso's `7–32 g` basket / `18–90 g` yield ceiling), $R$ clamps cleanly to $[R_{\min}, R_{\max}]$ with an explicit safety warning.

---

## 3. Cupping Scoring, 2D Extraction Pad & Closed-Loop Learning

### 3.1 Three-Mode Cupping Scoring & 2D Extraction Pad (`src/core/cupping/`)
1. **Official SCA 2024 CVA 8-Attribute Affective Equation (`computeCvaTotal`, Tier `peer_reviewed`):**
   Per Specialty Coffee Association (2024) *Coffee Value Assessment (CVA) Affective Assessment Form 104-2024*, for the 8 affective impression-of-quality attributes $x_i \in [1, 9]$ (Fragrance, Aroma, Flavor, Aftertaste, Acidity, Sweetness, Mouthfeel/Body, Overall):
   $$S_{\text{CVA}} = \operatorname{clamp}_{[0,100]}\!\left(0.65625 \sum_{i=1}^{8} x_i + 52.75 - \left(2\,n_{\text{non-uniform}} + 4\,n_{\text{defective}}\right)\right)$$
   Anchors: all 9s → `100.00` | all 7s → `89.50` | all 5s (neutral) → `79.00` | all 1s → `58.00`.
2. **Legacy SCA 2004 100-Point 10-Attribute Protocol (`computeCvaTotal(cva, 'home_1cup')`, Tier `peer_reviewed`):**
   Sums 7 core `6.00–10.00` quality attributes (Fragrance/Aroma, Flavor, Aftertaste, Acidity, Body, Balance, Overall) plus 3 cup-cleanliness attributes (`0–10` each: Uniformity, Clean Cup, Sweetness; defaults `10 × 3 = +30`) minus defect deductions (`2 × taintCups + 4 × faultCups`), keeping historical 10-attribute user scores 100% consistent.
3. **Quick Taste Delight Index (`summarizeQuickTaste`, Tier `craft_convention`) & 2D UC Davis Taste Balance Pad (`mapTastePadToDialIn`, Tier `physics_model`):**
   - Quick Taste blends star rating (`60%`), 6 sensory check-ins (`30%`: `good=1.0`, `okay=0.55`, `notgood=0.10`), and `makeAgain` (`10%`) into a `[0, 100]` Delight Index without conflating personal enjoyment with an official SCA 100-pt score.
   - The 2D Taste Balance Pad maps normalized Extraction ($x \in [-1, 1]$: Sour/Under-Extracted ↔ Bitter/Astringent) × Strength ($y \in [-1, 1]$: Thin/Watery ↔ Heavy/Muddy) coordinates (`r ≤ 0.25` Sweet Spot + 8 compass sectors) into deterministic closed-loop `DialInSymptomId` adjustments while persisting raw `pad_xy` coordinates losslessly in `cva_intensity_json`.

### 3.2 Closed-Loop Precedence & Empirical Bayes Preference Learning (`learnPreferences`)
- **Tier:** `empirical_personal`
- **Recency-Ordered Closed-Loop Precedence (`synthesizeBrewRecipe` Factor 10):**
  1. **`locked_gold`:** Replays the user's locked Gold Cup temperature, ratio, and exact physical grinder click (`parseGrinderSettingLabel`) on that coffee + brewer (`confidence = 1.0`).
  2. **`same_coffee_dial`:** Applies brewer-aware closed-loop `diagnoseBrew()` deltas (`tempDeltaF`, `grindDeltaUm`, `ratioDelta`, `timeDeltaS`) anchored to the user's most recent unresolved brew on that coffee + brewer, enforcing strict click-step directionality (`bitter` → strictly coarser click; `sour` → strictly finer click).
  3. **`same_coffee_winner`:** Blends strongly (`w = 0.75–0.85`) toward a prior `≥ 4.0★` / `≥ 86 CVA` / `'great'` brew on the same coffee + brewer when the latest cup has no unresolved fault.
  4. **`cross_coffee_preference` (`learnPreferences`):** Computes recency- and similarity-weighted deviations (matching brewer, roast level, process, and decaf status) across liked cups, then shrinks toward zero using **Kish's Effective Sample Size** so a single heavily-weighted cup cannot impersonate multiple independent observations:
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
| `moka` | Pressure | `7.0–10.5` (`8.5`) | `490–650` (`565 µm`) | `1.9` | Standard, Iced After |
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
| `switch` | **Hybrid** | `18.0g / 279g / 243.0g` | `1:15.5` | `1.52%` | **`21.89%`** | `20.52%` | `23.56%` | **FAIL (+1.39% EY inflation):** TDS solved via `expectedYieldG`, then EY blended `0.55*EY_bev + 0.45*EY_tot`! |
| `clever` | **Hybrid** | `18.0g / 274g / 238.0g` | `1:15.2` | `1.55%` | **`21.89%`** | `20.49%` | `23.59%` | **FAIL (+1.39% EY inflation)** |
| `siphon` | **Hybrid** | `22.0g / 341g / 298.1g` | `1:15.5` | `1.51%` | **`21.78%`** | `20.46%` | `23.40%` | **FAIL (+1.28% EY inflation)** |
| `aeropress` | **Hybrid** | `15.0g / 218g / 191.0g` | `1:14.5` | `1.61%` | **`21.80%`** | `20.50%` | `23.40%` | **FAIL (+1.30% EY inflation)** |
| `press` | Immersion | `24.0g / 336g / 285.6g` | `1:14.0` | `1.45%` | `20.30%` | `17.25%` | `20.30%` | **WARN:** missing Liang `1/(1-TDS)` + needs explicit `(Liang)` basis label |
| `moka` | Pressure | `18.0g / 153g / 118.8g` | `1:8.5` | `3.03%` | `20.00%` | `20.00%` | `25.75%` | **PASS** on `EY_bev` |
| `turkish` | Immersion | `10.0g / 95g / 80.0g` | `1:9.5` | `2.18%` | `20.71%` | `17.44%` | `20.71%` | **WARN:** missing Liang `1/(1-TDS)` (`+0.47%`) |
| `phin` | Percolation | `20.0g / 130g / 91.0g` | `1:6.5` | **`4.45%`** | `20.25%` | `20.25%` | `28.93%` | **WARN:** `4.45%` exceeds own `targetTdsRangePct [2.6, 4.2]` |
| `espresso` | Pressure | `18.0g / 36g / 36.0g` | `1:2.0` | `10.19%` | `20.38%` | `20.38%` | **`39.23%`** | **FAIL on `eyTotalWaterPct` (`39.23%` > 30% physical solubility ceiling!)** |
| `drip` | Percolation | `35.0g / 567g / 497.0g` | `1:16.2` | `1.44%` | `20.45%` | `20.45%` | `23.33%` | **PASS** (`0.00%` err) |
| `cold` | Immersion | `60.0g / 480g / 354.0g` | `1:8.0` | `2.50%` | `20.00%` | `14.75%` | `20.00%` | **WARN:** missing Liang `1/(1-TDS)` (`+0.64%`) |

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

### 6.5 Phase B Remediation & Benchmark Verification (`S5-CORE-B`, IMPLEMENTED & VERIFIED)
1. **Exact Mass-Balance Physics (`src/core/physics/brewEngine.ts`):** Upgraded `computeExtractionYield()` to exact Liang et al. (2021) Eq. 4 (`E = [TDS/(1 - TDS)] * R`), solved `predictedTdsPct` inversely using exact physics across Immersion, Hybrid (killing the `+1.35%` EY inflation), and Percolation/Pressure, eliminated impossible `39.23%` Espresso `eyTotalWaterPct`, added explicit `eyBasisLabel` (`'Liang Total-Water'` vs `'Cup Beverage'`), locked explicit `targetRatio` overrides verbatim, fixed false `820 ft` `(Alt)` flags, implemented smooth continuous KH water chemistry scaling (`20–120 ppm`), wired `iceSharePct` (`15–60%`) faithfully to BOTH `flash` and `iceafter`, added Darcy bed-depth scaling (`±5 µm/g` clamped `[-35, +75] µm`), honored exact Gold-Cup `grindSetting` replay + bitter/sour click directionality + high-rated non-Gold winners (`4.0–5.0★`), added dynamic brew time & physically-responsive predicted EY (blended gently with logged DiFluid R2 EY), kept Phin inside `[2.6, 4.2]%` TDS, and guarded legacy non-brewer `methodId`s (`philips5500`, `cupping`).
2. **Real-World Grinder Calibration Overhaul (`src/core/gear/grinders.ts` & `src/core/storage/codecs.ts`):** Expanded to **28 calibrated grinders** (splitting dedicated `baratza-encore-esp` and `kingrinder-k6`), re-anchored all 9 discrepant grinders to official manuals, shipped physical `.0/.1/.2` detents for Fellow Ode Gen 2 & OXO + `Dial 5.4 (54 clicks)` ring formatting for Timemore S3 (with Moka Pot calibrated to `Dial 4.0–5.0`), added filter-only Espresso warnings, parsed & preserved DiFluid Omni `omniCalibration` (`omniDial`, `omniD10Um`, `omniD50Um`, `omniD90Um`, `omniSpan`) losslessly from `gear.ble`, and exported `predictOmniOpticalD50Um()` & `parseGrinderSettingLabel()`.
3. **Real-World Benchmark Suite (`tests/core/scienceBenchmarks.test.ts`):** Locks `±0.05%` EY↔TDS conservation across all `14 methods × 4 techniques × 2 bases`, zero `> 30%` impossible EY values, official manufacturer click windows across all benchmarked grinders, DiFluid Omni optical `D50` exactness (`Dial 6.5 → 565 µm`, `Dial 5.5 → 478 µm`), and guarded 32-brew local refractometer + Gold-Lock backtest invariants.

### 6.6 DiFluid Omni Optical Particle Calibration & 32-Brew Ground-Truth Backtest (`S5-RES-CORE` Addendum)

Read-only backtest against the local 32-brew refractometer + particle-analyzer fixture (strictly anonymized):

1. **17 / 17 DiFluid R2 Refractometer Rows Match `eyBeveragePct` to `±0.03%`:**
   - Every single real R2 measurement (e.g. Kalita Wave `24g` dose / `360g` water / `313g` out / `1.36% TDS` → `17.74%` saved EY vs `17.74%` computed; V60 `29.6g` / `473g` / `415g` / `1.17% TDS` → `16.40%` saved vs `16.40%` computed) verified to `≤ 0.03%` error.
   - French Press R2 row (`25.7g` / `395.8g` / `335g` / `1.41% TDS`) confirms legacy beverage EY = `18.38%` (`18.4%` saved), while exact **Liang et al. (2021) Eq. 4** total-water EY = `22.03%` (our unfixed code without `1/(1-TDS)` reported `21.72%`, missing `+0.31%`).
2. **P0 Gold-Lock Grinder Replay Bug Caught (`Dial 5.5` → `Click 41`!):**
   - On a Gold-locked `92.78 CVA / 4.5★` Kalita Wave brew saved at **`Dial 5.5`** (`550 µm` optical scale), `synthesizeBrewRecipe()` replayed `grindUm = 550` through the uncalibrated burr-gap curve, outputting **`Click 41` (`Dial 4.1`, 14 clicks too fine!)** because `goldLock.brew.grindSetting` was ignored!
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

---

## 7. Sprint 7 Peer-Reviewed Multi-Factor Physics Overhaul (`S7-STAGE2-SCI-UPGRADE`)

Grounded in direct literature cross-checks against **Jonathan Gagné** (*The Physics of Filter Coffee*, *Coffee Ad Astra*), **Michael I. Cameron, Jamie M. Foster & Christopher H. Hendon** (2020, *Matter*: *"Systematically Improving Espresso"*), **Maxwell Colonna-Dashwood & Christopher H. Hendon** (*Water for Coffee* / *J. Agric. Food Chem.* 2014), **Liang, Chan & Ristenpart** (2021, *Scientific Reports*), **Samo Smrke et al.** (2018/2024), and **Batali et al.** (UC Davis Coffee Center), Sprint 7 eliminates every cosmetic placebo and stacked-extreme failure mode in `synthesizeBrewRecipe()`:

1. **Extraction-Order Flavor Physics (`classifyFlavorExtractionGoal`, Zero Placebo):**
   - Coffee compounds dissolve sequentially: volatile florals/monoterpenes & organic acids first → Maillard sugars/caramels mid-stage → heavy bitter phenylindanes/chlorogenic lactones late at high heat/turbulence.
   - `bagNotes` now actively drive real recipe parameters and `BrewRecipe.flavorGoalSummary`:
     - **`floral_clarity`** (*jasmine, bergamot, white peach, tea, blossom*): `-2°F`, `+8 µm` gravity (`+4 µm` pressure/immersion), wider ratio (`+0.35 × ratioScale`, `+0.10` esp), `gentle` agitation.
     - **`boozy_ferment`** (*wine, rum, whiskey, ferment, cardamom, cinnamon, chai, spice*): `-2.5°F`, `+18 µm` (`+6 µm` esp), `gentle` agitation.
     - **`bright_fruit`** (*lemon, lime, citrus, blackcurrant, berry, hibiscus, passionfruit*): `+1.5°F`, `-12 µm` (`-4 µm` esp), `+0.20 × ratioScale` (`+0.10` esp), `active` agitation candidate.
     - **`chocolate_body`** (*chocolate, cocoa, hazelnut, almond, caramel, molasses, praline, toffee*): `-1.5°F`, `+6 µm` (`+3 µm` esp), `-0.40 × ratioScale` (`-0.10` esp).
     - **`balanced_neutral`** (cross-axis ties e.g. `["Caramel", "Citrus"]` or unmatched): `0` shift, explicitly labeled `"Neutral baseline"`.
2. **Cultivar & Seed-Fracture Physics (`classifyVarietalPhysics`, Zero Placebo):**
   - **`ethiopian_heirloom`** (*Heirloom, 74110/74112, Kurume, Wolisho, Dega, JARC*, or Ethiopian origin): Gagné brittle-fines guard (`+22 µm, +10s, gentle` on paper percolation; `+12 µm, +6s, gentle` on gravity-drain Switch/Clever; `0 µm` on immersion & pressurized brewers where fines cannot stall gravity paper!).
   - **`gesha_delicate`** (*Gesha/Geisha, Sidra, Pink Bourbon, Wush Wush, Chiroso, Stenophylla*): `-1.5°F`, `+0.30 × ratioScale` (`+0.10` esp), `gentle` agitation (+ Ethiopian fines guard when Ethiopian-grown or DNA-verified landrace).
   - **`sl_kenyan`** (*SL28, SL34, SL14, Ruiru 11, Batian*): `+1°F`, `-12 µm` (`-4 µm` esp), `+0.20 × ratioScale`, `active` agitation candidate.
   - **`giant_bean`** (*Pacamara, Maragogype, Maracaturra*): `+16 µm` paper percolation (`+8 µm` gravity hybrid), `+5s` bloom hydration, `gentle` agitation.
3. **Full Species Coverage (`Arabica`, `Robusta`, `Blend`, `Liberica`, `Excelsa`):**
   - Added **`liberica` & `excelsa`** (*Coffea liberica / var. dewevrei*): `+2°F`, `-24 µm` (`-8 µm` esp), `+15s` bloom & contact hydration, `active` agitation candidate for thick fibrous cell walls.
   - Added chlorogenic bitterness EY moderation on `robusta` (`-1.25%`) and damped redundant dark-roast process EY stacking.
4. **Gagné Filter Medium Permeability & LRR (`FilterMedium` + `parseFilterMedium`):**
   - Added `'paper_fast'` (Cafec Abaca / Sibarist Fast) and wired `request.filterMedium` → `recipe.effectiveFilterMedium` using relative deltas from each brewer's native filter:
     - `paper_fast` (`-35 µm, -15s, LRR -0.05`) < `paper_cone` / `paper_flat` (`0`) < `cloth` (`+20 µm, -10s, LRR -0.15`) < `paper_thick` (`+35 µm, +20s, LRR +0.08`) < `metal_mesh` (`+45 µm, -18s, LRR -0.25`).
   - Adjusts `expectedYieldG` via `effectiveRetentionRatio = clamp(method.retentionRatio + filterLrrDelta, 1.4, 2.35)` while preserving exact `0.00%` EY↔TDS conservation.
5. **Cameron & Hendon (2020, *Matter*) Light-Roast Espresso Guard & Shot Timer Fix:**
   - Restrained light-roast espresso grind shift (`-8 µm` vs `-15 µm`) and widened pull ratio (`+0.35` base → `1:2.35–2.55`) to avoid fine-puck clumping/channeling.
   - Fixed double-counted Espresso `buildPourSteps` timer (`0–5s` lock-in prep, `5–11s` 6s pre-infusion, `11–(5 + shotTime)` 9-bar pull → total `29–38s`, eliminating the old `48s` bug).
6. **First-Principles Beverage-Yield Ratio Scaling (`dR_bev / R_bev = const`):**
   - Non-espresso ratio deltas scale by `ratioScale = clamp((method.defaultRatio - method.retentionRatio) / 14.0, 0.28, 1.0)` so concentrated brewers (`Phin 1:6.5`, `Moka 1:8.5`, `Cold 1:8.0`) never collapse into extreme over-concentration (fixes `Robusta Phin @ Denver` crashing from `1:6.5` to `1:5.2 / 5.72% TDS` → authentic `1:5.95 / 4.42% TDS`).
7. **Smooth Thermal Saturation Damping & Per-Method Thermal Floors:**
   - Hyperbolic-tangent `softCompress(ΔT, knee=10°F, maxAbs=14°F)` stays 1:1 linear for normal single-factor shifts while smoothly compressing extreme multi-factor stacks, paired with physical thermal floors (`siphon ≥ 192°F`, `moka ≥ 190°F`, `espresso ≥ 188°F`, `turkish ≥ 186°F`, other hot `≥ 185°F`, always `≤ local boil cap`). Fixes `Dark Sumatran Wet-Hulled Moka` dropping to `184°F` → `190.0°F`.
8. **Independent Two-Axis Water Chemistry (`GH` Binding + `KH` Alkalinity Buffering):**
   - Removed the old `if (gh <= 30) ... else if (kh > 40)` short-circuit. Axis 1 (`GH`: `≤ 30` finer `-20 µm` / `-6 µm` esp / `-28 µm` cold; `≥ 130` gentle `+4 µm`) and Axis 2 (`KH`: `> 40` continuous `-1..-20 µm` & `+0.2..+2.0°F` + `+0.4°F` light-roast acidity interaction + alkalinity warning at `KH ≥ 80`; `< 40` cleaner `+1..+8 µm`) always evaluate independently, catching ion-exchange softened high-alkalinity water (`GH 20 / KH 95`).
9. **Regime-Scaled Fines Sensitivity & 3-Tier Hydraulic Agitation (`gentle` / `moderate` / `active`):**
   - Process and decaf fines-clogging grind offsets scale cleanly by filtration regime (`1.0×` paper percolation, `0.75×` metal/cloth percolation, `0.70×` hybrid, `0.65×` moka, `0.45×` immersion) while maintaining strict monotonicity across all 14 brewers.
   - `BrewRecipe.agitationLevel` (`'gentle' | 'moderate' | 'active'`) drives concrete pour-height, flow-rate, and swirl/Rao-spin instructions inside `buildPourSteps()`.

---

## 8. Master Dripper, Thermodynamics & Specialty Coffee Physics Encyclopedia (Wave 2 Deep Overhaul)

Grounded in additional primary literature research across **Jonathan Gagné** (*The Physics of Filter Coffee*, Ch. 2–4), **Erol Uman, Christopher H. Hendon, Matthew Perger & Maxwell Colonna-Dashwood** (2016, *Nature Scientific Reports*: *"The effect of bean origin and temperature on grinding roasted coffee"*), **Christopher H. Hendon et al.** (2014, *J. Agric. Food Chem.*: $\text{Mg}^{2+}$ vs. $\text{Ca}^{2+}$ DFT binding energies), **Luciano Navarini et al.** (2009, *Applied Thermal Engineering*) & **Concetto Gianino** (2007, *Am. J. Phys.*) (Moka pot thermodynamics), **Megan Fuller & Niny Z. Rao** (2017, *Nature Scientific Reports*) (Cold brew kinetics), **Tetsu Kasuya** (Switch Devil/God thermal-decline hybrid), **James Hoffmann** (Clever water-first & French Press 4+5 min gravity settling), **World Cezve/Ibrik Championship** (`140°F` warm-start *köpük* emulsion), and **SCA Golden Cup / Agtron Gourmet Spectrophotometry**:

### 8.1 Complete 14-Brewer Physics & Pour-Architecture Matrix

| # | Brewer | Geometry & Hydraulic Regime | Bypass & Filter Mechanics | Authentic Pour / Thermal Schedule Wired in `buildPourSteps()` |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **Hario V60** | 60° spiral-ribbed cone (percolation) | ~25–35% side-wall bypass; thin cone paper (`paper_cone`, LRR `2.0`) | **Batch-adaptive:** `≤220g` single-cup 1 continuous pour (preserves slurry heat); `221–399g` Bloom + 2 low-height (`~2–3 cm`) concentric spirals (`~5 g/s`) + Rao/Gagné horizontal spin; `≥400g` Bloom + 3 carafe pulses |
| 2 | **Kalita Wave** | Flat-bottom cylindrical plug, 3 small exit holes (percolation) | Minimal wall bypass; pleated wave paper insulates walls (`paper_flat`, LRR `2.0`); **notorious for wet-paper 3-hole vacuum stalling** | **Dedicated 4–5 shallow-head pulse pours:** Bloom + 3–4 nickel-sized center pulses (`~4–5 g/s`), maintaining shallow `~1–1.5 cm` water head so hydrostatic pressure ($P = \rho g h$) never packs fines over the 3 exit holes |
| 3 | **Chemex** | Smooth ribless 60° glass cone + single front air-channel spout | Low wall bypass; **3-ply bonded paper (`paper_thick`, LRR `2.1`)** traps 99%+ diterpenes & fines; heavy glass thermal sink | **Dedicated 3-ply air-channel schedule:** 3-ply fold aligned over spout air vent + heavy boiling preheat rinse; `8–10 g/s` bloom → `3.5–5 g/s` intermittent pours held `~1.5 cm` below glass rim |
| 4 | **Hario Switch** | Glass cone + steel-ball immersion valve (hybrid) | Combines open percolation clarity + zero-bypass closed immersion (`paper_cone`, LRR `2.0`) | **Roast/process-adaptive + Kasuya Devil thermal decline:** Dense light/washed → `40s` open + `90s` full-heat closed steep; Dark/natural/ferment/decaf → open hot bloom/perc (`35s`) + **closed `~20°F` cooler steep (`55s`)** to brake late bitter phenolics! |
| 5 | **Clever Dripper** | Trapezoidal flat-bottom weight-valve steep-and-release (hybrid) | Zero bypass during steep; trapezoidal paper (`paper_flat`, LRR `2.0`) | **Hoffmann Water-First anti-fines method** with roast-calibrated steep (`light 135s`, `medium 115s`, `dark/ferment/decaf 90s`) → crust break & 25s settle → valve release |
| 6 | **Vacuum Siphon** | Dual-chamber vapor-pressure immersion + vacuum cloth drawdown (hybrid) | Zero bypass; cloth filter (`cloth`, LRR `1.95`) passes silky aromatics without silt | Vapor ascent holds steady `~92–94°C` upper-chamber equilibrium → roast-timed bamboo paddle fold (`90–115s`) → heat cut & contracting-vapor vacuum drawdown |
| 7 | **AeroPress** | Sealed cylindrical immersion + ~0.5–0.7 bar pneumatic press (hybrid) | Zero bypass; micro-paper (`paper_flat`, LRR `1.8` under light press) | Vacuum-seal plunger insertion → calm immersion steep → 3-tier agitation swirl/settle → slow 30s press stopping right at the air hiss |
| 8 | **French Press** | Full-immersion carafe + stainless mesh (`immersion`) | Zero bypass; metal mesh (`metal_mesh`, LRR `2.1`) passes rich oils; Liang Eq. 4 equilibrium | **Hoffmann 4+5 min settling method** with roast-timed steep (`light 4.5m`, `medium 4m`, `dark 3.5m`) → crust break & foam skim → 5-min gravity settling + surface-rest gentle pour |
| 9 | **Moka Pot** | Autoclave stovetop boiler (~1.5 bar, `pressure`) | Expanding headspace air ($PV=nRT$) + Clausius-Clapeyron vapor pressure drives flow starting at **~70°C / 158°F** (Navarini 2009 / Gianino 2007) | Roast-calibrated preheated boiler start (`160°F` dark / `180°F` med / `195°F` light to avoid dry-grounds stove baking) → low flame → **cut heat & chill base right before superheated steam sputtering!** |
| 10 | **Turkish / Cezve** | Unfiltered tapered copper/brass decoction (`immersion`) | Sub-200 µm powder (`none`, LRR `1.5`); tri-phasic *köpük* foam emulsion ($\text{CO}_2$ + oils + melanoidins) | **World Cezve/Ibrik `140°F` warm-water start** (cuts over-extraction time to ~2 min) → slow low-flame narrow-neck foam rise → pull at exact `tempF` before boiling ruptures foam |
| 11 | **Vietnamese Phin** | Gravity-weighted metal filter chamber (`percolation`) | Perforated gravity plate (`metal_mesh`, LRR `1.95`) slows Darcy flow to ~1 drop/sec | Chamber bloom (45s) → top-up & lid cap to retain heat → slow 4–5 min gravity drip (`1:5.95–6.5` concentrate) |
| 12 | **Espresso (9-Bar)** | Pressurized compacted puck (`pressure`, ~9 bar) | Darcy puck resistance + Cameron & Hendon (2020, *Matter*) fine-puck channeling cliff | 5s puck lock-in → 6s low-pressure pre-infusion → 9-bar pull (`29–38s` total); light roasts use restrained grind (`-8 µm`) + wider clarity ratio (`1:2.35–2.55`) |
| 13 | **Auto Drip** | Multi-hole showerhead batch percolation (`percolation`) | SCA Golden Cup `195–205°F`, **1–2 in (`2.5–5.0 cm`) optimal bed depth** (`paper_flat`, LRR `2.0`) | Showerhead bloom + batch percolation + carafe swirl; automatic shallow (`<280g`) and over-deep (`>1150g`) bed-depth warnings |
| 14 | **Cold Brew** | Low-temperature diffusion full immersion (`immersion`) | Fuller & Rao (2017, *Sci. Rep.*): 3-CGA & caffeine equilibrate by ~6–7h; full coarse sensory maturity scales by porosity (`metal_mesh`/paper strain, LRR `2.1`) | **Roast/species-dynamic steep (`11h–18h`):** Dark/decaf/wet-hulled `12–13h`, Medium `15h`, Light/Liberica `16–18h` (cool counter `65–68°F`; `+2h` in `40°F` fridge) |

### 8.2 Deep Multi-Variable Physics Added in Wave 2
1. **Slurry Thermodynamics (`predictedSlurryTempF` / `predictedSlurryTempC`, Gagné Ch. 4 & Scott Rao):**
   - Kettle temperature $\neq$ slurry temperature! Modeled explicitly from `method.thermalLossF` + stream/grounds initial drop (`~3.5°F` on open filter brews) + brewer material/preheat sink (`plastic` `0°F` lowest $c_p/k$, `metal` `+1.5–2.0°F` conductive air-radiation, `glass` `+0.5–3.0°F`, `ceramic` `+1.0–4.0°F` highest heat sink) + batch-size $A/V$ thermal mass (`≤210g` small cup `+1.5°F` kettle boost; `≥460g` carafe `-1.5°F`).
2. **Cryo-Frozen Bean Grinding (`coffee.isFrozen`, Uman, Hendon, Perger & Colonna-Dashwood 2016, *Scientific Reports*):**
   - Chilled/frozen beans shatter into a **narrower PSD and smaller mean particle diameter**, requiring **`+18 µm` coarser filter (`+6 µm` espresso)** to match drawdown time while enabling higher uniform extraction clarity.
3. **Agtron Optical Spectrophotometry (`coffee.agtronWhole`, `coffee.agtronGround`, $\Delta = \text{Ground} - \text{Whole}$):**
   - Relative-to-roast-label `agtronGround` calibration detects Nordic ultra-light (`Agtron ≥ 85`) or mislabeled dark beans (`|offset| ≥ 6` shifts temp & grind proportionally).
   - Wide Roast Delta ($\Delta \ge 15$: dark scorched exterior + dense underdeveloped core) triggers `-1.5°F`, `gentle` agitation, and an explicit bimodal-extraction warning.
4. **Three-Tier Specialty Decaf Physics (`CO₂` vs. `EA Sugarcane` vs. `Swiss/Mountain Water`):**
   - Monotonically differentiates cellular damage: **Supercritical $\text{CO}_2$** (`-2°F, +20 µm` paper perc, `-0.3` ratioScale, preserves cell walls best) < **EA Sugarcane** (`-3°F, +40 µm`, `-0.5` ratioScale, `gentle`) < **Swiss/Mountain Water** (`-4°F, +58 µm`, `-0.6` ratioScale, `gentle`).
5. **Water Cation Speciation (`mgPpm` vs. `caPpm`, Hendon et al. 2014, *J. Agric. Food Chem.*):**
   - Stoichiometric $\text{Mg}^{2+}$ (`4.116 ppm GH per mg/L`) vs. $\text{Ca}^{2+}$ (`2.497 ppm GH per mg/L`) speciation on `WATER_PROFILES`: $\text{Mg}^{2+}$-dominant water (`≥72%` GH share) binds oxygenated fruit/floral aromatics more tightly (`+2 µm` cleaner clarity); $\text{Ca}^{2+}$-dominant water (`≥72%`) rounds creamy body (`-2 µm` sparkle compensation).
6. **Rare Specialty Cultivars & Terroirs:**
   - Added **`Laurina / Bourbon Pointu`** (naturally low-caffeine fragile aromatics: `-3°F, gentle`), **`Monsooned Malabar`** (monsoon-swollen ultra-porous low-acid beans: `-4°F, +32 µm × finesScale, -0.3 × ratioScale, gentle`), and **`Yemen / Mokha`** (dense dry-farmed mountain terrace naturals: `+1.5°F`).

### 8.3 Brewer-Specific Closed-Loop Dial-In Physics (`src/core/cupping/dialIn.ts`, Wave 3 Audit)
1. **Zero Nonsense Cold-Brew Temperature Advice:** Eliminated every `"0°F cooler"` / `"+0°F hotter"` / `"-45s"` bug across all 16 symptoms on `cold` brew; cold brew now prescribes real **Fuller & Rao (2017) hour-scale steep shifts (`±1.5h` to `±3h` = `±5,400–10,800s`)**, counter-vs-fridge guidance, and wet-paper double filtration.
2. **Dripper-Specific Hydraulic & Thermal Diagnostics:**
   - `choked`: **Kalita Wave** → 3-hole wet-paper sag/vacuum stall (shallower `1.5 cm` pulses, zero swirl); **Chemex** → verify 3-ply fold aligned over front pouring spout air vent; **Clever** → switch to Hoffmann Water-First filling; **Espresso** → 9-bar puck hydraulic lock + basket headspace/WDT check.
   - `bitter` / `burnt`: **Moka Pot** → Navarini et al. (2009) preheated boiler (~160°F) + cut flame & quench base BEFORE superheated steam sputtering; **Turkish** → pull before boiling ruptures the *köpük* foam crown.
   - `uneven` (Sour + Bitter Together): **Espresso** → Cameron & Hendon (2020) / Rao puck-channeling protocol (*DO NOT grind finer*: coarsen slightly, WDT clumps, 6–10s pre-infusion, 6-bar/longer ratio).
   - `muddy`: **French Press** → Hoffmann 5-min gravity settling + foam skim + surface-rest pour (`+180s`); **AeroPress** → stop pressing before the air hiss (or double paper); **Cold Brew** → double-filter through wet paper.
   - `papery`: Non-paper brewers (`press`, `moka`, `turkish`, `phin`, `espresso`) diagnose **lipid oxidation / bean staling** instead of telling users to rinse a non-existent paper filter; **Chemex** explicitly calls for a `150g` boiling 3-ply flush.
   - `gassy`: **Espresso** prescribes `7–14` day degas rest + `8–12s` pre-infusion (not pour-over bloom water!).
3. **Proportional Beverage-Yield Ratio Deltas:** `diagnoseBrew()` scales non-espresso `ratioDelta` by `clamp((defaultRatio - retentionRatio)/14, 0.35, 1.0)` so concentrated `Phin` and `Moka` dial-in steps stay physically proportional.
4. **Official SCA 2024 CVA Affective Verification (`src/core/cupping/scoring.ts`):** Verified exact compliance with **SCA Standard 104-2024** ($S = 0.65625 \times \sum_{i=1}^8 h_i + 52.75 - 2u - 4d$, anchored at all `1`s = `58`, all `5`s = `79`, all `9`s = `100`).

---

## 9. Frontier Coffee Science Reference (Wave 4 Deep Literature Integration)

1. **Roast-Dependent $\text{CO}_2$ Degassing Kinetics (Smrke, Yeretzian et al. 2018, *J. Agric. Food Chem.*):**
   - Porous dark roasts hold more initial $\text{CO}_2$ (~1% mass) yet degas **2–3× faster** (`peak_degas ≤ 2d`, `prime 5–20d`, `aged > 40d`) because fractured macro-pores offer low diffusion resistance.
   - Dense light roasts degas **2–3× slower** (`peak_degas ≤ 5d`, `fresh 6–11d`, `prime 12–38d`, `aged > 70d`), and light-roast espresso requires **`12–21+` days** rest before 9-bar flow stabilizes (now wired into `computeCo2Freshness()` + light-espresso rest warning!).
2. **Triboelectric Static & Ross Droplet Technique, RDT (Méndez Harper, Hendon et al. 2023, *Matter*):**
   - Grinding dry/dark/fine beans generates triboelectric & fractoelectric static charge comparable to volcanic plumes, causing electrostatic micro-fines clumping and channeling. Adding `~20 µL/g` water mist (1–2 spritzes) neutralizes surface charge, cuts clumping, and raises espresso/filter extraction uniformity (surfaced in Expert coaching!).
3. **Slow-Feeding & Low-RPM Grinding Physics (Lance Hedrick, Jonathan Gagné, Kaffeemacher / ZHAW):**
   - Feeding beans gradually prevents hopper re-grinding congestion → dramatically fewer micro-fines and a narrower, coarser PSD at the same dial click → allows dialing noticeably finer for cleaner sweetness and separation at lighter tactile body.
4. **No-Bypass Brewers vs. Conical & Flat-Bottom Drippers (Gagné *Pulsar* / *Tricolate* vs. *V60 / Origami / Orea / April*):**
   - Traditional cones (`V60` ~25–35% bypass) rely on wall bypass to dilute strength and cap clean EY around ~19–22%; flat-bottom drippers (`Kalita`, `Orea`, `April`) lower bypass for uniform plug extraction; true **no-bypass** brewers (`Pulsar`, `Tricolate`) force 100% of water through the bed via a dispersion screen, reaching **`23–25%+` clean EY** at **coarser** grinds.
5. **Roasting Chemistry (Chlorogenic Acid Lactones → Phenylindanes & Maillard/Strecker Pathways):**
   - Green chlorogenic acids (6–10% dry mass) dehydrate into pleasant structural **chlorogenic acid lactones** in light–medium roasts, then break down past Second Crack (`>220°C`) into harsh, throat-coating **phenylindanes**.
   - **Maillard browning** builds melanoidins & caramel body; **Strecker degradation** generates key volatile aldehydes (`valine → malty`, `leucine → chocolate/nutty`, `methionine → savory`) and drives First Crack $\text{CO}_2$. Stalled RoR produces flat/bready **"baked"** coffee; excessive drum conduction produces acrid **"scorched/tipped"** exteriors (caught by Agtron $\Delta \ge 15$).
6. **Organic Acids, *Koji* (*Aspergillus oryzae*) & Honey Mucilage Biochemistry:**
   - **Phosphoric** (Kenya SL28 sparkling lift), **Citric** (high-altitude washed citrus/bergamot), **Malic** (stone fruit/crisp apple), **Lactic** (*Lactobacillus* creamy roundness), **Acetic** (small amounts winey, excess vinegary).
   - **Koji pre-fermentation** (*Aspergillus oryzae* extracellular amylases & proteases, parsed in `normalizeProcessMethod()`) hydrolyzes starches into free sugars & amino acids for extreme solubility. **Honey spectrum** runs `White → Yellow → Red → Black` by mucilage retention & drying length.
7. **Modern Espresso Frontier (Rao & Gagné *The Physics of Espresso*):**
   - **6-Bar ceiling** limits puck compression & channel collapse; **Turbo Shots** (6 bar, coarser grind, 15–25s, 1:2.5–1:3) minimize fines & variance; **Blooming Espresso** adds a 20–30s saturated pump-off pause to degas Nordic light roasts; **Bottom Paper Filters** turn an espresso basket into a no-bypass uniform exit plane; **49mm baskets** build deeper Darcy pucks with lower wall-channel fraction than **58mm** baskets.
8. **Sensory Cooling (`TRPM5` + UC Davis Cotter) & Diterpenes (`Cafestol`/`Kahweol`):**
   - Heat-gated **TRPM5** lingual ion channels peak steeply toward `35–40°C`, explaining why perceived sweetness blossoms as coffee cools through the **UC Davis Cotter `58–66°C` drinking sweet spot** (and why SCA CVA mandates hot → warm → cool retasting!).
   - Paper filters trap **`>90–99%`** of LDL-raising lipid diterpenes (**cafestol & kahweol**), cloth traps intermediate amounts, and metal/unfiltered brews pass them freely into heavy mouthfeel.

---

## 10. Deep Dripper Hydrodynamics, Multiscale PDEs, Filter Crêpe Physics & Genomic Cultivar Reference

### 10.1 Multiscale Double-Porosity Extraction & Cellular Glass-Transition Fracture
1. **Glass Transition ($T_g$) & Ink-Bottle Porosity:** Green coffee cell walls (cellulose, arabinogalactans, galactomannans plasticized by `10–12%` moisture) cross their **glass transition temperature ($T_g$)** during roasting into a viscoelastic rubbery state, inflating under Maillard/pyrolytic $\text{CO}_2$ + steam pressure to **`25–60%` bulk porosity** before cooling back below $T_g$ into a rigid, brittle glass.
2. **Bimodal Particle Size Distribution (Moroney, Lee, O'Brien, Smith & Foster 2015–2019, *SIAM J. Appl. Math.* / *Chem. Eng. Sci.*):**
   - Micro-CT and laser-diffraction studies prove roasted coffee shatters along thin cell walls into two distinct populations:
     - **Micro-fines (`~20–50 µm` peak, $\le 100\,\mu\text{m}$):** Fractured single cell-wall shards with exposed open lumina; they extract nearly instantaneously (`t < 10–15s` surface wash) and govern Darcy permeability clogging via downward interstitial migration.
     - **Boulders (`250–1,100 µm`):** Intact multi-cellular matrices forming the structural bed skeleton; solutes escape their "ink-bottle" nanopores slowly via hindered Fickian diffusion ($D_{\text{eff}} \propto T / \mu(T)$ via Stokes-Einstein).
   - **Why Uniformity Beats Average EY:** Two brews with identical `20.0%` average EY and `1.35%` TDS taste radically different when radial channeling/bypass mixes a `26% EY` astringent core with a `14% EY` sour perimeter versus a uniform `20% EY` plug flow.

### 10.2 Modern Pour-Over Dripper Bypass & Rib-Geometry Physics
Every gravity dripper forms a parallel hydraulic network between the coffee bed ($R_{\text{bed}} + R_{\text{filter}}$) and the paper-to-wall bypass gap ($R_{\text{bypass}}$):

| Dripper Family | Wall / Rib & Floor Architecture | Bypass Regime | Governing Fluid & Thermal Mechanics |
| :--- | :--- | :--- | :--- |
| **Hario V60** | 60° cone, 12 curved spiral ribs to apex, large single exit | Moderate–High (`~25–35%`) | Spiral ribs vent air and hold cone paper off wall; fast flow controlled by grind + pour rate; rewards staying off ribs |
| **Origami (Cone vs Wave Paper)** | 60° porcelain/AS-resin cone, **20 deep vertical flutes** | High (Cone) / Low–Med (Wave) | **Dual-mode geometry:** V60 cone paper leaves 20 wide air/bypass channels (ultra-fast, high clarity); Kalita 185 wave paper bridges flutes into a suspended flat-bottom bed |
| **Kono Meimon** | 60° cone with **ribs only on lower half** (smooth upper wall) | Low–Medium (seals upper wall) | Upper wet paper adheres by capillary suction to smooth upper cone, blocking high-wall bypass and increasing steep-like sweetness near tip |
| **Hario Mugen** | 60° cone with shallow internal star grooves (no raised ribs) | Very Low (conical capillary seal) | Paper seals flush to wall → slow zero-bypass conical percolation optimized for single-pour recipes at coarser grinds |
| **Kalita Wave 155 / 185** | Corrugated wave paper + flat floor with **3 small exit holes** | Low–Moderate | 20 paper pleats insulate slurry from wall; 3 small exit holes create a hydraulic choke (pooled head), vulnerable to wet-paper sag clogging if flooded or swirled aggressively |
| **Orea V3 / V4 (Open / Fast / Apex)** | Smooth steep walls + wide perforated/open floor (+ optional Negotiator) | Very Low → Zero (Negotiated) | Open floor removes Kalita's 3-hole choke so drawdown tracks true bed permeability; pressing flat paper flush with a Negotiator eliminates perimeter bypass |
| **April Brewer** | Flat-bottom with **3 raised radial floor air-pillars** | Low | Floor pillars suspend wave filter above baseplate, venting air underneath to prevent vacuum stall during Patrik Rolf's coarse `2 × 100g` (`30/70` circle/center) pulses |
| **Fellow Stagg `[X]`** | Straight vertical cylinder, vacuum double-wall steel, 10-hole ring | Low | Zero wall-taper geometry + vacuum insulation preserves `~3–5°C` higher slurry temperature; requires clog-free bed management over center drain |
| **Hario Woodneck (Nel Drip)** | Swollen wet cotton flannel pouch | Depth-filtration | Multi-directional cotton fibers trap `<30 µm` silt in depth while passing emulsified lipids (`cafestol`/`kahweol`), yielding velvet viscosity with zero sediment |
| **NextLevel Pulsar / Tricolate** | Vertical cylinder + top shower dispersion screen (+ valve on Pulsar) | **True Zero (`0%`)** | 100% of water traverses uniform cylindrical bed with zero stream turbulence; shifts clean EY ceiling to **`23–26%+`** at coarse grinds (`750–950 µm`) and `1:17–1:19` ratios |

### 10.3 Gooseneck Stream Hydrodynamics & Rayleigh-Plateau Breakup (Gagné Ch. 5–6)
- **Rayleigh-Plateau Instability:** A falling laminar water jet pinches into discrete droplets beyond its critical **breakup height** ($L_{\text{breakup}} \approx 7\text{–}12\text{ cm}$, scaling with flow rate $Q$ and spout geometry).
  - **Below $L_{\text{breakup}}$ (`2–7 cm`):** Cohesive glassy stream plunges deep kinetic momentum into the slurry, churning dense grounds evenly without entraining air. Maximum controlled mixing occurs just *below* breakup.
  - **Above $L_{\text{breakup}}$ (`>12 cm`):** Broken droplets splatter on the surface, lose vertical penetrating momentum, cool **`5–8°C`** mid-air, entrain air bubbles that float fines, and pit shallow craters that trigger channeling.
- **Dispersion Screens (Melodrip / Pulsar Screen):** Decouple water mass addition from kinetic bed agitation, critical when using ultra-fast papers (Sibarist FAST, Martin Wölfl 2024 WBrC) or high-fines lots so micro-fines stay locked in upper bed strata rather than migrating into paper pores.
- **Kettle Vapor-Evaporation & Thermal Heel Buffer (`KettleFillPrediction`, `BT-096`):** Scales steam boil-off from Clausius-Clapeyron vapor-pressure proximity $P_{\text{sat}}(T_{\text{brew}}) / P_{\text{sat}}(T_{\text{boil,alt}})$ ($\Delta H_{\text{vap}} / R \approx 4890.3\text{ K}$), heated water mass, and staged pour-hold duration (`~16–24g` near local boil including high-altitude boil caps, `~11–16g` mid-temp, `~6–10g` cool dark/AeroPress), plus Gagné Ch. 4 laminar spout-head & thermal-mass heel (`45–50g` pour-overs, `35g` single-dump immersion) and filter-rinse allowance (`60g` 3-ply/T-92, `45g` standard paper, `0g` cloth/metal; `null` on non-kettle/cold methods).

### 10.4 Filter Paper Fiber & Crêpe Paradox (`Cafec T-90` vs `T-92` vs `Sibarist`)
- **Two-Sided Deep Crêping (`Cafec T-90 Medium-Dark` & `Abaca`, wired to `'paper_fast'` `-35 µm, -15s, LRR -0.05`):** High-amplitude crinkle on *both* paper faces maximizes effective filtration surface area and prevents flat matting against dripper ribs, making T-90 and Abaca dramatically **faster and more clog-resistant** on dense light roasts than papers marketed for light roasts.
- **Dense Single-Sided Fine Crêping (`Cafec T-92 Light Roast`, wired to `'paper_thick'` `+35 µm, +20s, LRR +0.08`):** Despite its "Light Roast" label, T-92 uses tightly packed fine cellulose fibers engineered to *restrict* flow (`~2×` slower drawdown) to boost contact time, requiring **coarser grinds (`+35 µm`) and gentle pours** to avoid 6–10 minute fines-migration stalls.
- **Ultra-Fast Non-Woven Abaca/Cellulose (`Sibarist FAST`, wired to `'paper_fast'`):** Minimal hydraulic resistance ($R_{\text{filter}} \to 0$) demands `-35 to -50 µm` finer grinds or low-agitation multi-pulse pours to avoid under-extracted fast pass-through.

### 10.5 Resolving the Temperature Paradox, Extract Chilling & Dual-Temp Staging
1. **Batali, Ristenpart & Guinard (2020, *Scientific Reports*) vs. Real-World Brewing:**
   - At *artificially fixed* `TDS` and `EY%`, drip coffees brewed at `87°C`, `90°C`, and `93°C` showed minimal descriptive sensory divergence, proving water temperature is primarily a **kinetic rate & volatility driver** rather than "burning" coffee at fixed extraction.
   - In real un-normalized brewing (fixed grind & ratio), `+6°C` raises diffusion $D(T)$ and exponential solubility of high-molecular-weight bitter phenolics/phenylindanes while accelerating steam stripping of low-boiling aroma volatiles!
2. **PTR-ToF-MS Headspace Volatility & Extract Chilling (Smrke & Yeretzian, ZHAW):**
   - Real-time `1-second` Proton-Transfer-Reaction Time-of-Flight Mass Spectrometry shows volatile monoterpenes and fruity esters (ethyl butyrate, isoamyl acetate) Peak in the **first `20–40%` of liquid extract** and evaporate rapidly from hot carafes.
   - Chilling early extract over frozen steel spheres (*Extract Chilling* / Paragon, zero dilution) or using a **`60–75°C` cool bloom (*Samo Bloom*)** retains up to **`30–40%` more volatile aromatics**, while WBrC champions (**Carlos Medina 2023** `91°C` 5-pulse Origami; **Martin Wölfl 2024** `93°C` Orea V4 Fast + Sibarist + Melodrip) pair moderated temperatures with low turbulence to protect ferment esters.

### 10.6 UC Davis Updated Brewing Control Chart & Acid Speciation (`TA` vs `pH`)
1. **Continuous 3D Sensory Surfaces (Frost, Ristenpart & Guinard 2020/2023, *J. Food Sci.*):**
   - Replaces Lockhart's rigid 1957 box (`18–22% EY`, `1.15–1.35% TDS`) with continuous sensory gradients: **perceived sweetness frequently varies *inversely* with high TDS** (`>1.45%` strength masks sweetness under bitter/astringent intensity), explaining why tea-like `1:16.5–1:17.5` filter ratios unlock higher perceived sweetness on floral/fruit lots.
2. **Titratable Acidity (`TA`) vs. `pH` (Yeager, Batali, Guinard & Ristenpart 2023, *Crit. Rev. Food Sci. Nutr.*, 129-paper / 8,634-point meta-analysis):**
   - Perceived sourness correlates strongly with **Titratable Acidity (`TA`)** (total neutralizable protons, which scale linearly with `TDS`) and only weakly with `pH`.
   - Roasted *C. canephora* (Robusta) contains **`2–5×` higher volatile formic & acetic acids** alongside ~2× 5-CQA/caffeine compared to Arabica.
   - **Henderson-Hasselbalch $\text{p}K_a$ Resonance:** Citric acid ($\text{p}K_{a2} = 4.76$) and malic acid ($\text{p}K_{a2} = 5.11$) sit dead-center inside brewed coffee's natural **`pH 4.85–5.15`** range, explaining mathematically why even `+25–40 ppm` bicarbonate alkalinity (`KH`) strongly buffers perceived fruit sparkle!

### 10.7 Genomic Cultivar Taxonomy & Wild *Coffea* Species (`classifyVarietalPhysics`)
1. **Colombian "Disguised" Ethiopian Landraces (DNA Analytica / RD2 Vision / Montagnon 2023):**
   - Nuclear & chloroplast DNA fingerprinting proved **Pink Bourbon** (Huila) is *not* a Red × Yellow Bourbon cross, and **Chiroso** (Urrao, Antioquia) is *not* a Caturra mutation; both (along with **Bourbon Ají**) cluster genetically with **Ethiopian landraces**, explaining both their jasmine/citrus aromatic ceilings and their brittle `30–40 µm` micro-fines fracture tail even when grown in Colombia (`isEthiopianFinesProne = true`: `+22 µm, +10s, gentle` on paper percolation; `+12 µm, +6s` on gravity-drain hybrids).
2. ***Coffea eugenioides* (`'eugenioides_sweet'`, Diploid Parent of Arabica, Matt Winton 2021 WBrC):**
   - Contains only **`0.3–0.6%` caffeine** (less than half of Arabica) and minimal bitter alkaloids, delivering intense Stevia/cereal-milk/marshmallow sweetness and low acidity. Unlike dense light Arabica (`1:16.5–17.5`, `94–96°C`), *Eugenioides* requires a **tighter ratio (`-0.6 × ratioScale` toward `~1:15–1:15.4`, `-0.15` on espresso), cooler water (`-5°F` toward `190–198°F`), coarser grind (`+16 µm` non-espresso, `+6 µm` espresso), and `gentle` agitation** so its delicate sugars are not washed out into hollow astringency.
3. ***Coffea stenophylla* (Aaron Davis et al. 2021, *Nature Plants*, wired to `'gesha_delicate'`):**
   - Rediscovered West African wild species thriving at **`+6.2 to +6.8°C` warmer mean annual temperatures** than Arabica while matching high-grade Rwandan Bourbon Arabica in blind expert cuppings (peach, blackcurrant, elderflower, jasmine).

---

## 11. Barista Calculators, Pharmacokinetic Caffeine, IUPAC Water Chemistry & xBloom Physics

1. **Exact Conservation-of-Mass Beverage Yield, Bypass Invariance & Dual Refractometer Accounting (`solveBrewRatioAndYield`, `solveConcentrateBypassDilution`, `solveRefractometerExtraction`):**
   - Accounts for dissolved coffee solids entering the cup: $M_{\text{bev}} = (M_{\text{water}} - r \cdot M_{\text{dose}}) / (1 - \text{TDS})$. At `1.35%` TDS and `20.0%` EY, percolation (`r = 2.1 g/g`) requires $R = r + e(1 - t)/t = 16.71 \rightarrow \mathbf{1:16.7}$, whereas Liang et al. (2021) total-water immersion requires $R = e(1 - t)/t = 14.61 \rightarrow \mathbf{1:14.6}$ (`AeroPress` and `Siphon` report both bounds across their hybrid steep-plus-press regime).
   - Post-brew pure-water bypass dilution ($M_{\text{bypass}} = M_{\text{conc}}(\text{TDS}_{\text{init}}/\text{TDS}_{\text{target}} - 1)$) lowers drinking $\text{TDS}\%$ while keeping extracted coffee solids $M_{\text{solids}}$ and extraction yield strictly invariant ($\text{EY}_{\text{initial}} \equiv \text{EY}_{\text{final}}$).
   - Refractometer $\text{TDS}\% \leftrightarrow \text{EY}\%$ solving accepts either weighed server yield $M_{\text{bev}}$ or pour water $M_{\text{water}}$ with editable liquid retention $L_{\text{ret}}$ (`2.0 g/g` percolation default: $\hat{M}_{\text{bev}} = M_{\text{water}} - L_{\text{ret}} M_{\text{dose}}$), exposing percolation beverage EY ($M_{\text{bev}}\cdot\text{TDS}/M_{\text{dose}}$), Liang Eq. 4 immersion EY ($M_{\text{water}}\cdot\text{TDS}/[(1-\text{TDS})M_{\text{dose}}]$), and standard craft total-water EY ($M_{\text{water}}\cdot\text{TDS}/M_{\text{dose}}$) side-by-side.
2. **One-Compartment Oral Bateman Caffeine Pharmacokinetics (`solveCaffeineBedtimeTimeline`):**
   - Models gastrointestinal absorption and hepatic CYP1A2 elimination via $A(\Delta t) = D \cdot \frac{k_a}{k_a - k_e}(e^{-k_e \Delta t} - e^{-k_a \Delta t})$ where $k_e = \ln 2 / t_{1/2}$ ($t_{1/2} = 5.0\text{ h}$ default, adjustable `2.5–14.0 h`) and $k_a$ is solved so peak plasma concentration lands at $t_{\max} = 45\text{ min}$ (IOM 2001). Drinks consumed after midnight ($t < t_{\text{wake}}$) map onto $t + 24\text{ h}$ so late-night intake counts accurately against the upcoming bedtime threshold (`35 mg` careful / `57 mg` relaxed, Gardiner et al. 2023/2024).
3. **IUPAC Water Remineralization Stoichiometry (`calculateCustomWaterMinerals`):**
   - Normalized per `1.0 ppm` as $\text{CaCO}_3$ ($M = 100.0869\text{ g/mol}$): Epsom salt ($\text{MgSO}_4\cdot 7\text{H}_2\text{O}$) = `2.4626 mg/L`, Calcium Chloride dihydrate ($\text{CaCl}_2\cdot 2\text{H}_2\text{O}$) = `1.4689 mg/L` (anhydrous `1.1089 mg/L`), Sodium Bicarbonate ($\text{NaHCO}_3$) = `1.6787 mg/L`, and Potassium Bicarbonate ($\text{KHCO}_3$) = `2.0006 mg/L`, guarding stainless espresso boilers against chloride pitting (`Cl- > 35 mg/L`) and calcite scaling.
4. **xBloom Studio & Original 15th Brewer, Variable-RPM Grinding, NFC CRC-8 & BLE J15 CRC-16 (`xbloom` / `xbloomModel.ts`):**
   - Registers `'xbloom'` (`xBloom Studio`) as the 15th first-class `BrewMethodId` (`1:16.0` default, `8-25g` dose, `120-380g` water, flat-bottom percolation physics, `usesGooseneckKettle: false` with rear inline-heater reservoir guidance, supporting `standard`, `pulse`, `flash`, and `iceafter`).
   - Calibrates `xbloom-omni` on **xBloom Studio** (`48mm` conical burrs, `1-80` electronic steps, `180-1080 µm`, `~18.75 µm/step`, variable `60-120 RPM` in `10-RPM` increments, `3.0-3.5 mL/s` kinematic spout trajectories across `Center` `0`, `Circular/River` `1`, and `Spiral` `2`, plus `'RT'` `~22°C` Samo room-temp bloom, `40-95°C` proportional inline heater steps, and `'BP'` boil mode) alongside **xBloom Original** (`1-30` grind steps `420-1050 µm`, fixed `80 RPM`, `3.5 mL/s` flow).
   - Enforces Clausius-Clapeyron altitude boiling-point caps on numeric pour temperatures (`tempC <= min(95, floor(T_boil,alt - 0.5°C))`, preventing impossible `95°C` pours at high altitude such as Denver `5,280 ft` or Bogotá `8,660 ft`), Largest-Remainder `100.0%` integer mL pour conservation (`<=127 mL` firmware sub-packet chunking), and mechanical cradle shaker lock-off (`agitation = 'none'`) whenever `cupType === 'other'` (third-party V60/Origami cones).
   - Implements byte-exact ISO-15693 / NDEF card binary encoding (`encodeXBloomNfcBinary`, `decodeXBloomNfcBinary`, `formatXBloomNdefHex`) verified with Dallas/Maxim 1-Wire reflected CRC-8 (`0x8C`, init `0x00`), persistent NFC UID card vaulting (`beantelligence-xbloom-cards-v1`), and J15 BLE GATT `FFE1` command framing verified byte-for-byte against physical HCI snoop captures with reflected CCITT CRC-16 (`0x8408`, init `0x0000`).
5. **DiFluid Omni Optical PSD Kozeny-Carman Permeability & Gooseneck Tap-Pacer (`evaluateOmniParticleDistribution`, `evaluatePourTapPacer`):**
   - Computes relative particle span $(D_{90} - D_{10}) / D_{50}$, log-normal plus bimodal `<100 µm` cell-wall shard share, and harmonic Sauter mean diameter $D_{32}$ permeability shift ($k \propto D_{32}^2$) to classify distributions into `tight_unimodal`, `balanced_specialty`, `broad_bimodal`, or `excess_fines_choke` while emitting a ready-to-save `OmniParticleCalibration` anchor.
   - Evaluates live gooseneck pour flow rates against Gagné Rayleigh-Plateau stream regimes (`droplet_breakup < 2.2 g/s`, `gentle_laminar 2.2-3.0 g/s`, `laminar_steady 3.0-5.5 g/s`, `active_mixing 5.5-7.5 g/s`, `turbulent_high_agitation > 7.5 g/s`) from manual weight-milestone taps or paired scale samples.

---

## 12. 25 Modern Specialty Brewers, 14 Non-Placebo World-Champion Architectures, Custom Per-Pulse Thermodynamics & Beginner Hospitality (`v1.6.0`)

1. **25 Calibrated Specialty Brewers (`25 × 29 = 725` Verified Brewer × Grinder Combos):**
   - Expands the canonical 15 brewers with 10 modern specialty benchmarks: **Orea V3 / V4** (`73°` low-bypass flat bed), **Origami Dripper** (`20` deep air-channel folds with distinct hydrodynamics for `paper_cone` conical bypass clarity vs. `paper_flat` Kalita Wave pleated low-bypass sweetness `+45 µm, +18s`), **April Brewer** (`12g:200g` `1:16.7` raised-fin Nordic flat bed), **Fellow Stagg [X]** (vacuum double-wall steel `1.6°F` low thermal loss + `10`-hole bump floor), **Cafec Deep 27** (`27°` ultra-narrow micro-dose cone tripling column height on `6-15g` micro-doses), **Timemore B75** (`75°` steep sidewall + `20`-rib suspended flat grid), **NextLevel Pulsar** (`80mm` valved zero-bypass dispersion cylinder, `1:17.0`, `780 µm`), **Ceado Hoop** (hands-off radial outer-moat side-hole zero-bypass infusion), **Fellow Aiden** (PID inline dual-showerhead single/batch pulse brewer, `usesGooseneckKettle: false`), and **Flair 58 Lever** (`58mm` `85/90/95°C` heated manual lever espresso, `usesGooseneckKettle: false`).
2. **14 Non-Placebo Brew Architectures (`121` Compatible Method × Technique Pairs):**
   - Every architecture physically modifies `>= 3` recipe dimensions (`grindUm`, `tempF`, `ratio`, `totalTimeS`, step count, gram splits, and `predictedEyPct`/`predictedTdsPct`): `standard`, `pulse` (Kasuya 4:6), `flash`, `iceafter`, **James Hoffmann 5-Pulse** (`hoffmann`, `-35 µm`, `+2°F`, `5 × 20%` pulses), **Lance Hedrick 1-2-1** (`hedrick_121`, `120s` full CO2 degassing bloom + `1` laminar pour), **Scott Rao 2-Pour + Spin** (`rao_two_pour`), **Cafec Osmotic Flow** (`osmotic_flow`, `+45 µm`, `-3°F`, center-dome micro-stream), **Patrik Rolf April 50/50** (`april_50_50`, `0:00` & `0:35` `30% circle + 70% center`), **Jonathan Gagné Steeped-Valve Zero-Bypass** (`gagne_zero_bypass`, `60s` closed-valve bloom + `1:17+` dispersion), **Inverted AeroPress Steep** (`aeropress_inverted`), **Fellow Prismo Shot** (`aeropress_prismo`, `1:3.2` fine concentrate), **Cameron & Hendon 6-Bar Turbo Shot** (`espresso_turbo`, *Matter* 2020: `+75 µm` coarser, `6 bar`, `~16s`, `1:2.75+`), and **Scott Rao 30s Blooming Lever Shot** (`espresso_blooming`, `2-bar` pre-wet + `30s` zero-flow soak + `8-to-4 bar` decline).
3. **20-Year Experimenter Stage-by-Stage Per-Pulse Override (`applyCustomPourPulses`):**
   - Recomputes cumulative step masses, Clausius-Clapeyron local boiling-point caps on every stage temperature, volume-weighted slurry heat drop, `kettleFill`, and pulse-fractionated percolation/immersion `predictedEyPct` and `predictedTdsPct`.
4. **6:45 AM Beginner Hospitality & DAK/Onyx Packaging Palettes (`describeGrindKitchenTexture`, `COFFEE_LEARNING_CARDS`, `classifyBagFlavorPalette`):**
   - Pairs every numeric dial setting with tactile kitchen analogies (*"Medium-fine, like table salt"*), 12 warm Beanjamin `"What's this?"` micro-cards (`warmExplanation` + peer-reviewed `masterNote`), and 6 WCAG-harmonious 60-30-10 specialty roaster bag palettes (`berry_rose`, `citrus_apricot`, `floral_sage`, `cacao_hazelnut`, `spiced_terracotta`, `tropical_coral`).

---

## 13. Commercial Gold Master (`v2.0.0`) — `<= 5s` Express Bag Inference, Darcy Mid-Brew Stall Rescue, `<= 4-Tap` Café Usuals & Barista Heart (`Sprint 13`)

1. **`<= 5-Second` 1-Field Express Coffee Parser (`parseQuickAddCoffeeLine`, `BT-135`):**
   - Parses any natural single-line phrase (`"Onyx Geometry Ethiopia Washed"`, `"Counter Culture Hologram"`, `"Sey Worka Sakaro Gedeb Light"`, `"DAK Milky Cake Colombia Thermal Shock Cardamom Pistachio"`, `"Morning Blend"`, or empty input) in `< 1 ms` with zero mandatory form fields.
   - Matches `40+` specialty & everyday roasters, `35+` producing countries & nationality adjectives, `200+` regions (auto-inferring parent country & `COFFEE_ORIGIN_CATALOG` typical `ElevationClass` midpoint without fabricating exact `elevationM`), `8` processing methods, standalone 1-line roast tokens (guarding `"Dark Chocolate"` against false `'dark'` roast triggers), `38+` cultivars, decaf chemistry, bag weight/price, and `60+` tasting descriptors while setting honest `unknownFlags` and warm beginner-safe defaults (`340 g` bag, balanced `'medium'` or Nordic-roaster `'medium_light'` baseline).
2. **Kettle-In-Hand Darcy Mid-Brew Stall Rescue (`buildMidBrewStallRescuePlan`, `BT-131`):**
   - Models mid-brew filter blinding ($k \to 0$ in Darcy's Law $Q = k A \Delta P / (\mu L)$ from migrating `<100 µm` micro-fines or hydrostatic wave-paper sag) across all `25` calibrated brewers:
     - Cancels remaining swirls/spins immediately on unfinished `rescuedSteps` and switches hand-poured percolation to low-height (`~2 cm`) dead-center streams (`~2.5–3 g/s`) off the paper walls.
     - Emits brewer-specific mechanical relief (`chemex` 3-ply front-spout air-lock vent check, `kalita`/`orea_v4`/`april`/`fellow_stagg_x`/`timemore_b75` shallow `~1.5 cm` head, `switch`/`clever`/`nextlevel_pulsar` immediate `100%` valve release, `aeropress` plunger force relief, `flair_58` walnut-lever drop to `4–5 bar`).
     - Enforces a hard contact-time cutoff (`target + 25–30s`) to prevent late-eluting bitter phenylindane and astringent polyphenol tail extraction, calculates clean hot-water carafe bypass top-up (`10–28 g`, ~`6.5%` of expected yield at target brew temperature) to restore target beverage `TDS%` via pure-water mass balance, and queues `queuedSymptom: 'choked'` + `+nextBrewGrindDeltaUm` for 1-tap `Taste + Fix Next Brew`.
3. **`<= 4-Tap` Café Walk-Out Menu Presets & Frame-1 Milk Visibility (`buildUsualCafeOrders`, `drinkSupportsMilkAndShots`, `BT-133`):**
   - Deduplicates and ranks top recurring/favorite café visits (excluding the `row === 'home'` location seed) into 1-tap `UsualCafeOrderPreset` chips preserving all `26` canonical shop columns and `rawExtra` modifiers, while `drinkSupportsMilkAndShots` guarantees Frame-1 milk/shot chip visibility across all milk-customizable espresso, cold brew, matcha, and chai drinks.
4. **Heartfelt Neighborhood Head-Barista Voice (`synthesizePalateInsights`, `learnPreferences`, `diagnoseBrew`, `BT-138`):**
   - Replaces cold database telemetry with encouraging, quantitative barista observations (`0` em-dashes, `100%` preservation of peer-reviewed physics diagnostics and 6-format lossless save compatibility).

---

## 14. Sprint 14 (`v2.1.0`) — Philips 5500 LatteGo Super-Automatic Physics (`BT-158`) & Stovetop Boil-Off Thermodynamics

1. **26th Brewer (`philips5500`) & 30th Calibrated Grinder (`philips-5500-ceramic`) (`src/core/philips/philips5500.ts`):**
   - **Evidence Tier:** `physics_model` (multi-puck + pure bypass mass balance; casein/plant-globulin acid feathering chemistry) + `craft_convention` (Philips EP5547/EP5544 12-step flat ceramic hopper, 5-bean Saeco Adapting System dosing, and AquaClean 625-cup filter cycle).
   - **SAS Dosing & ExtraShot Mass Balance:** Models the 5 aroma-strength puck masses (`1 -> 7.0g`, `2 -> 8.2g`, `3 -> 9.3g`, `4 -> 10.4g`, `5 -> 11.5g`), the `+8.8g` (`~30 mL`) secondary Ristretto `ExtraShot` cycle (which raises beverage TDS without pushing a single puck into bitter late-stage over-extraction), and the `~8.5g` pre-ground bypass chute across all 20 official hot and iced drinks.
   - **Hardware Interlock & SAS Settling:** Enforces the flat-ceramic burr adjustment rule (*turn internal hopper knob ONLY while actively grinding, 1 step at a time*) and tracks `sasShotsRemaining` (`3-5` self-calibration cycles after any hopper step change) plus `aquaCleanCupsUsed`.
   - **Milk-Bean Protein/Acid Pairing (`computePhilips5500MilkPairingNote`):** Flags isoelectric feathering risk when high-acid light-roast lots (citric/malic/phosphoric acids in Kenya, Ethiopia, or citrus/berry profiles) meet low-buffer `'skim'`, `'almond'`, or `'soy'` milk at `'high'` temperature (`201°F`), recommending buffered Oat/Whole milk at Medium temp (`196°F`) or balanced `Cortado` / `Flat White` proportions.

2. **`BT-158` Legacy `Philips 5500` Multi-Puck & Bypass History Parser (`parseLegacyPhilipsTechniqueDetail`):**
   - Recovers true total dry coffee mass (`strength 5` = `11.5g` + `ExtraShot` = `+8.8g` -> `20.3g`), thermoblock temperature (`temperature 3` -> `201°F High`), and single-cycle machine dispense mass (`35 mL` espresso + `30 mL` ExtraShot + `120 mL` bypass = `185g`) from legacy `brew_technique_detail` strings so refractometer-logged Americanos (`2.4%` TDS) project at their physically honest `~21.9%` EY in `tasteAnalytics.ts` rather than naive `1:16 -> 36.0%` artifacts.

3. **PID Hold vs. Stovetop Rolling-Boil Kettle Evaporation (`KettleHeatingMode` in `src/core/physics/brewEngine.ts`):**
   - **Evidence Tier:** `physics_model` (Clausius-Clapeyron vapor pressure + unmetered boiling enthalpy loss).
   - Distinguishes PID-regulated gooseneck kettles (`'electric_pid' | 'pid'`, soft landing below boiling with `[5, 32]g` hold steam loss) from open-burner `'stovetop'` kettles that overshoot into a vigorous rolling boil (`+14-18g` extra steam boil-off buffer).

4. **All 9 Physical Kalita Drippers — Drain-Floor Hydrodynamics, Thermal Mass & `#102` Trapezoid Wedge (`BT-165` in `src/core/gear/kalitaVariants.ts`):**
   - **Evidence Tier:** `physics_model` (Jonathan Gagné flat-bottom drain-hole paper blinding, wall specific-heat sink $c_p$, and Darcy bed-depth scaling).
   - Differentiates all 9 real Kalita vessels across grind $\mu\text{m}$, kettle temperature $^{\circ}\text{F}$, drawdown duration, filter medium, and pour-step cues with zero placebo:
     - **Stamped Steel (`wave_185_steel` `+35 µm`, `wave_155_steel` `+25 µm`):** Shallow flat floor allows hydrostatic slurry pressure to press wet wave paper over the 3 drain holes; coarsens grind and enforces calm inner-circle anti-sag pours (plus `#155` `>19.5g` overflow and `#185` `<15g` shallow-bed warnings).
     - **Niigata Tsubame Raised-Floor (`tsubame_185_steel` `-30 µm`, `tsubame_185_copper` `-30 µm, -1°F`, `tsubame_155_copper` `-35 µm`):** Embossed drain standoffs lift wet wave paper clear of the 3 exit holes, unlocking `-30` to `-35 µm` finer grinds and `~18-22s` faster unclogged drawdowns.
     - **Hasami Porcelain & Borosilicate Glass (`wave_185_ceramic` `-10 µm, +2°F`, `wave_155_ceramic` `-15 µm, +2°F`, `wave_185_glass` `-20 µm, +1°F`):** Molded internal ribs/rings prevent paper suction while compensating high porcelain/glass wall heat capacity with `+1` to `+2°F` kettle heat and boiling-rinse preheating.
     - **Classic Sloped V-Wedge (`kalita_102_trapezoid` `+20 µm, +1.5°F`):** Uses folded `#102 Trapezoid Wedge Paper` (`'paper_cone'`, never flat wave paper) in a deeper Melitta-style 3-hole wedge bed with oval center-to-ridge pour steps.
     - **Gold-Lock Relative Variant Adaptation & `#155` Single-Cup Capacity (`BT-182`):** Compact `#155` drippers default to `15g : 240g` (`#185` to `18g : 288g`), and switching Kalita variants on a Gold-locked bag applies the relative hydrodynamic delta against baseline `'wave_185_steel'` while enforcing `'paper_cone'` on `#102 Trapezoid`.

5. **Bean-to-Brewer Physics Matchmaker, Causal Recipe Proof & Turkish Optical `D50` Floor (`BT-173`, `BT-174`, `BT-179` in `src/core/advisor/beanBrewerMatchmaker.ts` & `src/core/gear/grinders.ts`):**
   - `predictOmniOpticalD50Um` enforces a strictly monotonic physical roasted-cell Turkish powder asymptote (`>= 75 µm` `D50` at `Dial 0.0`) with exact algebraic inversion in `invertOmniOpticalD50ToGrinderSetting`, while `buildBeanToRecipeProof` unifies displayed `effectiveGrindUm` (`D50 µm`) with the Grinder Dial tile and `Clever Dripper` defaults to `'paper_cone'` (`#4 Cone Paper`, `BT-183`).

6. **Research-Backed `Dripper × Bean × Pulse-Stage` Pour Trajectory Matrix & Spouse-Proof Spend Ledger (`BT-186` in `src/core/physics/pourTrajectory.ts` & `BT-187` in `src/core/shelf/shelfSelectors.ts`):**
   - **Evidence Tier:** `physics_model` (Jonathan Gagné Rayleigh-Plateau stream breakup height & sidewall fines migration) + `craft_convention` (Patrik Rolf April 30/70 circle-to-center, Shigeyoshi Nakatsuka CAFEC Deep 27 `0.48R -> 0.14R` vertical center column, Ceado Hoop `1.16R` annular outer moat, and NextLevel Pulsar `2.5 cm` dispersion screen).
   - **Multi-Stage & Bean-Reactive Trajectories (`resolveStepPourTrajectory`):** Progresses clean washed/honey pours from `full_spiral` (`0.88R`, `4 mm` shy of bare paper ribs) through `modified_spiral` (`0.58R` inner two-thirds) into `center_column` (`0.15R`) on the final `1-2` pours to pull high wall grounds inward without sidewall bypass; automatically tightens and lowers pours on high-fines Ethiopian/fermented lots (`0.85R -> 0.52R -> 0.15R`), porous dark roasts (`0.72R @ 3 cm -> 0.15R @ 3 cm`), and fragile decaf (`3.5 cm` gentle trajectory).
   - **Household-Proof Counter Status & True Spend (`computeBagCostPerCup`, `computeCoffeeSpendSummary`):** Supports `'low'` (`Running Low`) household override, computes home cost-per-cup strictly from purchased bag mass `price * (doseG / purchasedWeightG)` (never `price / loggedBrewCount`), and deduplicates `priceBags` against `coffees` with zero double-counting.
   - `recommendBestBrewersForBag` ranks all 26 brewers (overall and across `ownedBrewers`) by micro-dose remnant depth (`<= 14.5g` boosting `cafec_deep_27`, `kalita` `#155`, `aeropress`), porous decaf micro-fines protection (`switch`, `nextlevel_pulsar`, `clever`, `xbloom` `60 RPM`), high-altitude washed floral clarity (`v60`, `origami`, `orea_v4`, `xbloom` `70 RPM`, `april`), fermented/natural/rested immersion forgiveness, and medium-dark chocolate crema/body (`kalita` Hasami, `philips5500`, `fellow_stagg_x`, `press`).
   - `buildBeanToRecipeProof` emits 4 causal proof links (`thermal_density`, `process_fines` including cardless xBloom Omni Step + burr RPM, `age_bloom`, and `geometry_ratio`) tying the active bag's physical traits directly to the synthesized recipe numbers.

---

## 15. Sprint 15 (`v2.2.0`) — Post-Pour `TRPM5` Cooling Thermodynamics, Blind Palate & Salami Extraction Kinetics, Barista Concierge & Cross-Grinder `BTGOLD1:` Codec

1. **Post-Pour `TRPM5` (`130-145°F` / `54.4-62.8°C`) Cooling-Cup Sweet-Spot Clock (`src/core/physics/coolingCurve.ts`):**
   - **Evidence Tier:** `peer_reviewed` (Talavera, Yasumatsu, Voets et al., *Nature* 2005, `438:1022-1025` on thermal activation of `TRPM5` cation channels in sweet-taste transduction; Cotter, Batali, Ristenpart & Guinard, UC Davis Coffee Center 2021; SCA Cupping thermal stages) + `physics_model` (two-stage pour-in thermal sink $\Delta T_{\text{vessel}}$ plus Newtonian convective/radiative cooling $T(t) = T_{\text{amb}} + (T_0 - T_{\text{amb}})e^{-kt}$).
   - Models vessel-specific heat absorption and cooling rate constants across **Ceramic Mug** ($\Delta T = 16^{\circ}\text{F}$, $k = 0.0031\text{ s}^{-1}$, reaching $145^{\circ}\text{F}$ in $\sim 2\text{ min}$), **Glass Carafe** ($\Delta T = 11^{\circ}\text{F}$, $k = 0.00435\text{ s}^{-1}$, $\sim 1\text{m }40\text{s}$), and **Insulated Double-Wall Tumbler** ($\Delta T = 6^{\circ}\text{F}$, $k = 0.00152\text{ s}^{-1}$, $\sim 5\text{m}+$ lid-off), mapping live cup temperature into four physiological sensory regimes: `too_hot` ($>160^{\circ}\text{F}$, `TRPV1` heat masking), `aroma_open` ($146\text{–}160^{\circ}\text{F}$, retronasal volatile florals), `trpm5_sweet_spot` ($130\text{–}145^{\circ}\text{F}$, peak `TRPM5` sweetness & body), and `juicy_cool` ($<130^{\circ}\text{F}$, unmasked malic/citric acid clarity).

2. **Blind Sip Palate Match & 3-Cup Salami Split-Pour Extraction Kinetics (`src/core/cupping/blindPalate.ts`):**
   - **Evidence Tier:** `peer_reviewed` (World Coffee Research / SCA 9-Family Flavor Wheel taxonomy; differential dissolution kinetics of fast organic acids/potassium salts -> medium-solubility sucrose/Maillard furanones -> slow-diffusing chlorogenic acid lactones/phenylindanes).
   - `computeBlindPalateMatch` scores blind user descriptor picks against printed roaster bag notes using two-pass bipartite matching (`100%` exact/sub-descriptor hits + `80%` SCA 9-family sibling matches) with zero-shame curiosity celebration prose, while `buildSalamiSplitPourLesson` computes exact $1/3$ and $2/3$ mug-swap timestamps for any active `BrewRecipe`.

3. **Time-of-Day Morning Concierge, Spouse-Proof Joy-per-Dollar Hall of Fame, Passport Stamps & `1:1` Millimeter Grind Comparator (`src/core/concierge/baristaConcierge.ts`):**
   - **Morning & Evening Barista Concierge (`recommendMorningConciergePicks`):** Combines Gardiner et al. (2023) late-day adenosine/CYP1A2 sleep safety (`localHour >= 15` elevating decaf and low-caffeine *Laurina*/*Eugenioides* lots by `+32` pts or coaching a `50/50` half-caf / `12g` micro-cup), Smrke et al. (2018/2024) `Day 8-22` peak $\text{CO}_2$ degassing windows (`Day 4-18` on porous dark/decaf), `"Finish the Bag"` single-cup remnant alerts (`<= 28g` or `'low'`), locked Gold recipe history, and 1-tap mood pairing (`bright_juicy`, `sweet_chocolatey`, `fast_espresso`, `surprise_me`).
   - **Joy-per-Dollar Hall of Fame (`computeJoyPerDollarHallOfFame`):** Combines empirical tasting enjoyment (`0..100`) with spouse-proof true cost-per-cup ($\text{Price} \times M_{\text{dose}} / M_{\text{bag}}$) and strict `https://` storefront resolution (`lookupKnownRoasterWebsiteUrl`) while gating low-enjoyment (`<70`) coffees below genuinely loved bags so cheap disliked beans never top value rankings.
   - **Visual Passport Stamps & `1:1` Physical Grind References (`buildTastingPassportStamps`, `PHYSICAL_CALIBRATION_REFERENCES`, `PHYSICAL_GRIND_CLUSTER_BANDS`):** Generates deduplicated producing-country and independent-café postmarks (excluding `row === 'home'`) alongside statutory physical millimeter calibration targets (`24.26 mm` US Quarter `31 USC 5112`, `23.25 mm` 1 Euro Coin `EU No 729/2014`, `85.60 × 53.98 mm` `ISO/IEC 7810 ID-1`) and `200 / 450 / 650 / 950 µm` optical grind cluster bands.

4. **Universal Cross-Grinder `BTGOLD1:` Gold Recipe Share Codec (`src/core/share/goldRecipeShare.ts`):**
   - Encodes bean metadata, brewer, world-champion architecture, physical Kalita variant, mass/thermal targets, canonical optical particle target (`targetGrindUm` `D50 µm`), and compact per-pulse tuples into a pure-TypeScript IEEE 802.3 CRC-32 + Base64URL string (`BTGOLD1:<crc32>.<base64url>`).
   - `decodeGoldRecipeShareCode` verifies CRC-32 integrity without throwing on malformed input and translates `targetGrindUm` automatically across all `30` calibrated grinders (`invertOmniOpticalD50ToGrinderSetting` when a scoped DiFluid Omni anchor is active, otherwise piecewise-linear `micronsToGrinderSetting` including physical third-detents and tenth-dials).

---

## 16. Sprint 16 (`v2.3.0`) — Truthful Refractometer `tdsMeasured` Accounting, 5-Strata Elevation Mountain Analytics, Full Coffee/Tasting Drill-Down Correlation & Personal `% Palate Match`

1. **Truthful Measured vs. Physics-Modeled Refractometer TDS (`brew.tdsMeasured` in `src/core/storage/codecs.ts` & `src/core/analytics/tasteAnalytics.ts`):**
   - **Data-Integrity Law:** Separates physical optical refractometer measurements (DiFluid R2 / VST / Atago) from recipe physics estimates (`predictedTdsPct`) via `TastingBrewSnapshot.tdsMeasured` persisted losslessly in `rawExtra["__bt_tds_measured"]` (`"1"` = measured, `"0"` = physics-modeled; legacy rows without `__bt_tds_measured` default to `tdsPct > 0` with zero added columns on untouched legacy exports).
   - `isTastingMeasuredTds` gates `estimateControlPointForTasting`, `scoreMode: 'measured_tds'`, `meanMeasuredTdsPct`, and `personalTdsSweetSpot` (which partitions filter/immersion `< 3.2%` TDS from espresso/concentrate `>= 3.2%` TDS so single `9.5%` espresso shots never skew filter `~1.37%` TDS sweet-spot centroids).

2. **5-Strata Growing-Elevation Mountain, Shelf-Inclusive Drill-Down Correlation & Multi-Factor `% Palate Match` (`src/core/analytics/tasteAnalytics.ts`):**
   - **Elevation Mountain Strata (`ELEVATION_MOUNTAIN_BANDS`):** Maps `elevationM`, parsed `elevationRaw`, `elevationClass` (`low -> 1050 m`, `mid -> 1350 m`, `high -> 1650 m`, `very_high -> 1950 m`), or producing-country botanical range midpoints onto `low_under_1200`, `mid_1200_1500`, `high_1500_1800`, `shg_1800_2000`, and `cloud_2000_plus`.
   - **100% Drill-Down Correlation (`coffeeIds` & `tastingIds`):** Correlates every `originLeaderboard`, `regionLeaderboard`, `processLeaderboard`, `roastLevelLeaderboard`, `brewerLeaderboard`, `elevationBands`, `flavorFamilies`, and `roastAgeCurve` entry directly back to its exact `coffeeIds` (including unbrewed shelf bags so multi-bag origins like `Peru` surface all owned bags alongside logged brews) and `tastingIds`.
   - **Empirical-Bayes Personal `% Palate Match` (`computeBagPalateMatchPct`):** Combines 9-family sensory cosine similarity (`38%`) + exact liked/disliked descriptor overlap with Empirical-Bayes shrunk historical enjoyment (`priorWeight = 2.0`) across origin/region (`20%`), processing method (`16%`), elevation stratum (`14%`), and roast level (`12%`).












