# BeanTelligence: Master Overnight Roadmap & Sprint Board (`v1.2.0` to `v1.5.0`)

- **Direction & Craft Lock:** [DESIGN.md](./DESIGN.md) · [SCIENCE.md](./SCIENCE.md) · [SCENE3D.md](./SCENE3D.md) · [ARCHITECTURE.md](./ARCHITECTURE.md)
- **Execution Mode:** **AUTONOMOUS TURBO OVERNIGHT MARATHON (All 5 Agents Notified, Zero Permission Blocks)**

## Active 4-Sprint Overnight Roadmap (In Exact Product Owner Order)

### 1. Sprint 8 (`v1.2.0`, SHIPPED `68322b3` — QA `PASS` `85/100` Zero-Curve, `0` P0/P1s): Tactile Instrument Balance & Matte Clay 3D Overhaul
- **UI Tactile Instrument Parity (`src/ui/**`, `src/styles/**`):** Elevating every underwhelming screen to match the `#/gear` SVG Rotary Grinder Dial:
  - `#/gear`: Deleting the bare redundant water slider and adding a live SVG **Graduated Borosilicate Carafe Fill & Brass Ratio Caliper Gauge**, plus custom Boiling-Point Thermometer & GH/KH Mineral gauges in the Lab drawer.
  - `#/entry`: True physical 3D CSS `rotateY(180deg)` **DAK Bag Card Flip** + 2-column **Roaster Field Dossier** with a live 8-slot stampable spec tag in AI Bag Scanner.
  - `#/cupping`: **Machined Espresso-Bar Sensory Target Scope** on Quick Taste (`+18px` mobile nav clearance on 2-line titles) + **Semicircular `60-100` Specialty Score Arc Gauge** on Full SCA/CVA.
  - `#/dial-in`: Visual **Before -> After Grind Shift Arc, Thermal Gauge & Ratio Caliper** + Try-by-Try progression sparkline.
  - `#/shop`: Dynamic **SVG Drink Cutaway Glass** (Espresso crema, Cortado, Latte milk/microfoam layers, Pour-Over carafe, Iced tumbler with floating ice cubes) + stamped Passport summary header.
  - `#/brew`: Unifying `00:00 IDLE` HUD onto the sleek `#183628` Matte Forest anodized hardware plaque.
- **3D Matte Clay Beanjamin & Satin Roastery Bar (`src/scene3d/**`):** Eliminating the glassy/shiny plastic sheen on 3D Beanjamin and Front-Door props (`roughness: 0.80-0.88, clearcoat: 0` velvety matte roasted-bean clay/vinyl body, `roughness: 0.92` woven cotton apron, matte Hasami stoneware cup, hand-rubbed satin oiled walnut `clearcoat: 0.02`, and soft cosine-feathered window daylight IBL) + balanced mobile `#/` vertical framing.
- **Core & Hardware Foundations (`src/core/**`, `src/app/hardware/**`):** Pure TypeScript Taste Analytics engine, Build-145-verified Calculators & Tools engine, xBloom recipe/Omni-grinder model, and hardware-verified xBloom BLE (`FFE1/FFE2/FFE3`) + NFC binary/NDEF/share-link decoders with deterministic unit tests.

### 2. Sprint 9 (`v1.3.0`, SHIPPED `61ddcff` — QA `PASS` `86/100` Zero-Curve, `0` P0/P1s, `60/60` CDP Views): Dedicated `Lab` Hub — Area 1: Taste Profile Charts & Graphs
- Dedicated top-level **`Lab`** workspace with 3 clean sub-areas (**`Charts & Graphs`**, **`Calculators`**, **`Barista Tools`**) built to Rotary-Dial custom SVG instrument quality:
  - **Sensory Taste Profile Radar & 9-Family Flavor Breakdown** (Personal Sweet-Spot vs. Selected Coffee / Origin / Process / Brewer).
  - **Historical 2D Taste Balance Scatter Map** & **Live Plotted SCA Extraction Control Chart** (`TDS%` vs. `EY%` across real logged cups).
  - **Roast-Age Peak Curve, Dial-In Convergence Sparklines & Café Passport Analytics**.

### 3. Sprint 10 (`v1.4.0`, SHIPPED `c3f1736` — QA `PASS` `88/100` Zero-Curve, `0` P0/P1s, `84/84` CDP Views): Dedicated `Lab` Hub — Area 2: Calculators & Area 3: Barista Tools
- **`Calculators`:** Water-Poured vs. Cup-Yield Ratio & Bypass/Dilution Solver, Refractometer `TDS% <-> EY%` Solver, Bedtime Caffeine Half-Life & After-Midnight Decay Curve, 2-Bag Cost-Per-Cup & Yearly Savings Comparator (wired to `Prices CSV`), Custom `GH/KH` Water Mineral Recipe Builder, and Dual-Dial Cross-Grinder Setting Translator.
- **`Barista Tools`:** Interactive Optical Micron Reference Ruler + DiFluid Omni Calibration Bench, CO2 Roast-Resting & Freezer Window Planner, and Live Tap-Tempo `g/s` Flow-Rate Pacer.

### 4. Sprint 11 (`v1.5.0`, `02:40` to `03:45`): 100% Real xBloom Integration (Phone NFC Card Scan + Web Bluetooth)
- **Phone NFC Card Auto-Populate (`src/app/hardware/xbloomNfc.ts` + `#/entry` & xBloom Cockpit):** Web NFC (`NDEFReader`) phone scan + binary xBloom `Recipe` block (`XID`, `cupType`, `dose`, `grindSize + 40`, `RPM`, 8-byte `pour` descriptors, Maxim CRC-8), `share-h5.xbloom.com` `xid`/share-URL resolution, and `serialNumber` UID card memory binding so tapping an xBloom card auto-populates bean & multi-pour xBloom settings.
- **100% Hardware-Verified Web Bluetooth (`src/app/hardware/xbloomBle.ts` + Sculpted 3D xBloom Machine):** `FFE1/FFE2/FFE3` GATT service discovery, `8100` handshake, `<=20B` `ATT-0x52` chunked writes, Android GATT mutex & timeout un-wedging, live machine telemetry, Push Recipe (`8001`/`8004`), and Start/Stop Brew (`8002`) paired with a sculpted 3D xBloom rig on the walnut bar.

---

## Shipped Releases
- **Phase 2 (`v1.1.0`, commit `401fcdd`):** 60-30-10 Specialty Roastery overhaul, Zero-Pillbox editorial craft, diegetic 3D Pour Coach, Clausius-Clapeyron KettleFill physics, DiFluid Omni `D50` unification, and 100% byte-identical 6-format legacy save round-trip (`171/171` Vitest, `42/42` CDP views).
- **Phase 1 (`v1.0.0`):** Ground-up rewrite establishing 14 brewers, 28 grinders, lossless v6 save architecture, custom icon suite, and Beanjamin 2.0.
