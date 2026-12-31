# BeanTelligence — Phase 2 Flagship Design Spec (`S7-STAGE1-RESEARCH`)

> **Owner:** UI/UX Design Direction  
> **Status:** Stage 1 Research & Architecture Spec (**ZERO `src/` edits until PM approves**)  
> **Mission:** Transform BeanTelligence from a `45/100` khaki-cardboard vibe-coded form (`BT-077`, `BT-078`, `BT-079`) into a **true commercial flagship coffee app (`90+/100`)** grounded in OKLCH perceptual color science, multi-layer ambient elevation, progressive disclosure, zero native HTML form widgets, and warm **Beanjamin 2.0** personality.

---

## 1. Research Findings & Exact Root-Cause Autopsy (`BT-077`, `BT-078`, `BT-079`)

### Why v1.0.0 Failed at `45/100`
1. **Perceptual Color Science Failure (`BT-077`):**
   - `#EDE4D5` (`oklch(0.922 0.022 80.7)`) and `#E1D5C1` (`oklch(0.876 0.027 80)`) dropped lightness too low (`L < 0.93`) and tripled chroma (`C = 0.022–0.027`), mathematically creating **dingy khaki / wet cardboard**.
   - Stacking **6+ unrelated pastel badge colors** (`mint`, `sky-blue`, `pink`, `yellow`, `rust`, `dark-green`) across `#/entry`, `#/brew`, and `#/shop` created classic Tailwind vibe-coded badge soup.
2. **Raw HTML Form Slop (`BT-078`):**
   - Live codebase audit located **6 raw OS form controls** breaking commercial immersion: `CoffeeEntry.ts` lines `304`, `318`, `329` (`<select>` for Elevation Class, Species, Decaf) and lines `349`, `353` (naked `<input type="checkbox">` for Multi-Origin Blend, Stored Frozen), plus `MethodGear.ts:181` (`<select>` for Water Chemistry).
   - `#/entry` duplicated optional Bag Name/Roaster fields above the AI prompt and displayed 3 rainbow step badges (`1. Copy`, `2. Paste`, `3. Review`).
3. **Border Soup & Broken Hierarchy (`BT-079`):**
   - Every container, chip, metric cell, and button carried a muddy `1px solid rgba(43,26,17,0.22)` outline—forcing every element to shout at equal volume.
   - `#/gear` dumped `Edit bag / Mark finished / Delete` CRUD buttons right into the middle of the primary brew flow; Start Screen stacked two loud rectangular colored slabs beneath a heavy dark-green bar and empty beige gap.

### Flagship Benchmarks Cited (`search_web` Evidence)
- **OKLCH Warm-Light Surface Science (Stripe / Linear Light / Apple HIG):** Near-white luminous porcelain canvas (`L = 0.975–0.985`, ultra-low chroma `C = 0.006–0.008`, warm hue `H = 76°–80°`) paired with crisp `#FFFFFF` elevated cards—warm and inviting without ever looking sterile blue-white OR dingy khaki.
- **Layered Hue-Shifted Ambient Shadows (Josh Comeau / Apple / Vercel):** Replace harsh `1px` card borders with multi-layer warm-tinted contact + ambient shadows (`0 0 0 1px oklch(0.24 0.015 65 / 0.055), 0 2px 6px oklch(0.24 0.02 65 / 0.04), 0 10px 26px oklch(0.24 0.025 65 / 0.055)`), establishing effortless z-depth hierarchy.
- **Coffee Execution Restraint (FourSix / Filtru / Fellow):** Strict monochrome metadata during active brewing; massive tabular primary numerals; generous spacing; **ONE single functional accent color** reserved exclusively for the active state/CTA.
- **Progressive Disclosure & Custom Mobile Controls (Airbnb / Things 3 / Flighty):** Replace 100% of native `<select>` and `<input type="checkbox">` with tactile segmented chips and custom `role="switch"` toggle switches; move secondary CRUD (`Edit / Mark finished / Delete`) into a thumb-friendly `⋯` action sheet instead of cluttering primary workflows.

---

## 2. Exact Flagship OKLCH Token Architecture (`BT-077` Killed)

*(100% compliant with `anti-slop-audit.mjs` — zero banned beige hexes `#faf8f4/#f0ebe3/#f4e9d8/#f5efe6`, zero `999px` pills, zero `backdrop-filter: blur`, zero `transition: all`, zero purple/indigo!)*

### Surface & Elevation Ramp (Luminous Warm Porcelain + Crisp White Cards)
| Token | OKLCH Value | sRGB Fallback | Usage |
| :--- | :--- | :---: | :--- |
| `--surface-canvas` | `oklch(0.978 0.007 78)` | **`#F9F7F3`** | Luminous warm alabaster app canvas (**matches Agent 2's studio cyclorama at `0px` seam!**) |
| `--surface-card` | `oklch(1.000 0.000 0)` | **`#FFFFFF`** | Crisp elevated cards lifted by ambient shadow (ZERO heavy `1px` borders!) |
| `--surface-well` | `oklch(0.952 0.008 78)` | **`#F1EFEA`** | Quiet sunken sliding tracks, monochrome metadata chips, secondary controls |
| `--surface-hover` | `oklch(0.964 0.007 78)` | **`#F5F3EE`** | Subtle interactive hover shift |
| `--surface-chrome` | `oklch(0.988 0.005 78)` | **`#FCFBF9`** | Quiet airy top bar & mobile bottom tab bar (replaces heavy murky dark-green slab!) |
| `--shadow-card` | `0 0 0 1px oklch(0.24 0.015 65 / 0.055), 0 2px 6px oklch(0.24 0.02 65 / 0.045), 0 10px 26px oklch(0.24 0.025 65 / 0.055)` | — | Josh Comeau warm-tinted ambient card lift (replaces muddy border soup!) |
| `--shadow-float` | `0 0 0 1px oklch(0.24 0.015 65 / 0.07), 0 12px 32px oklch(0.24 0.025 65 / 0.12)` | — | Dropdowns, bottom sheets, toasts |

### Typography Ink Ramp (Warm Obsidian — Zero Cold Gray)
| Token | OKLCH Value | sRGB Fallback | WCAG Contrast | Role |
| :--- | :--- | :---: | :---: | :--- |
| `--ink-primary` | `oklch(0.200 0.016 55)` | **`#1D1612`** | **`16.5:1`** on `#FFF` / **`15.4:1`** on Canvas | Headlines, timer digits, primary labels |
| `--ink-secondary` | `oklch(0.420 0.015 58)` | **`#554A43`** | **`8.3:1`** on `#FFF` / **`7.7:1`** on Canvas | Subtitles, tasting notes, monochrome chips |
| `--ink-muted` | `oklch(0.550 0.012 62)` | **`#766B64`** | **`5.1:1`** on `#FFF` / **`4.7:1`** on Canvas | Secondary metadata, inactive tab labels |

### Strict Max-2-Accent Discipline (ZERO 6-Hue Pastel Badge Soup!)
| Role | Token | OKLCH / sRGB | Contrast | Strict Usage Law |
| :--- | :--- | :--- | :---: | :--- |
| **1. Hero Accent** | `--accent-hero` / `-ink` | `oklch(0.545 0.145 36)` **`#C24D2C`** / text **`#A63C1E`** | `4.76:1` w/ white / `5.9:1` text | **ONLY** primary CTA (`Make Coffee`, `Start Pour`, Save), active tab icon/label, active slider thumb, selected ring. |
| **2. Quiet Support Accent** | `--accent-support` / `-wash` | `oklch(0.455 0.078 152)` **`#2D6345`** / `#ECF4EF` | `7.0:1` w/ white / `6.5:1` text | **ONLY** Brew Complete (`Cup This Brew`), Gold Cup confirmation, and quiet secondary accent on `At a Coffee Shop`. |
| **Monochrome Metadata (95% of badges)** | `--surface-well` + `--ink-secondary` | `#F1EFEA` + `#554A43` | **`7.1:1`** | Ratio, EY%, TDS%, Yield, Dial, Steps, `Order again`, AI provider label — **ZERO rainbow pastel tags!** |
| **Triggered Alert Only** | `--semantic-alert` / `-wash` | `oklch(0.500 0.155 25)` **`#B5372E`** / `#FBEEEC` | `5.8:1` w/ white | **ONLY** validation errors, delete confirm, and real `recipe.warnings` hardware advisories. |
| **Monotonic Agtron Swatches** | `--roast-1..5` | `#C68B59` → `#A46434` → `#7C4321` → `#4E2A16` → `#2B170E` | Fill only | Strictly physical coffee roast dots (never text!). |

**Per-Screen Accent Proof:** Every screen renders `<= 2` accents (Hero Terracotta + optional quiet Sage ONLY when a positive/completion state exists; 100% of telemetry/step/filter chips stay calm monochrome warm stone!).

---

## 3. Screen-by-Screen Flagship Redesign Plan (8pt Spacing Rhythm)

### 1. Front Door (`#/home`) — Heroic Open Stage, Zero Heavy Chrome, Zero Two-Slab Clash
- **Frameless Airy Top Bar:** Luminous canvas-matched (`#F9F7F3`, zero heavy dark top bar!), Beanjamin 2.0 `30px` brand avatar + `BeanTelligence` `Fraunces` wordmark left, single borderless `44×44` Settings icon right.
- **Heroic 3D Stage (`>= 52dvh` mobile portrait):** Seamless `#F9F7F3` cyclorama stage (paired with Agent 2's bamboo-free sunlit studio + Beanjamin 2.0 + Kettle + Mug).
- **Clear Primary/Secondary Hierarchy (Kills Dual Colored Slab Tie!):**
  - Editorial `Fraunces` headline (`Where are you having coffee?`).
  - **Primary CTA:** Single confident Kiln Terracotta **`Make Coffee`** button (`#C24D2C`, crisp white ink, subtle matte press — ZERO neon glow).
  - **Secondary Card-Action:** Crisp elevated `#FFFFFF` **`At a Coffee Shop`** card (`--shadow-card`, quiet Sage storefront glyph in soft `#ECF4EF` square, `#1D1612` ink) — unmistakable visual hierarchy instead of two equally loud colored blocks!
  - Quiet centered footer link (`Cup a recent brew · N coffees`), fitting `0px` scroll on `390×844`, `844×390`, and `1280×800`.

### 2. Add a Coffee (`#/entry`) — Zero Native `<select>`/`checkbox`, Progressive Disclosure, Zero Rainbow Pills
- **AI Bag Lookup (Default):**
  - Single airy `#FFFFFF` elevated card with friendly Beanjamin 2.0 (`wave.png` → `celebrate.png`), quiet monochrome helper subtitle (NO rainbow `1/2/3` pastel pills, NO yellow ChatGPT chip, NO duplicate Bag Name/Roaster fields!).
  - Clean 2-beat action flow: `Copy Universal AI Prompt` (secondary well button) → large clean `Paste AI Reply` surface → single bold Terracotta `Auto-Fill Coffee`.
- **Manual / Review Bag (Progressive Disclosure):**
  - Crisp `#FFFFFF` Bag Label Preview with a sleek `6px` horizontal Agtron top bar & monochrome tasting-note tags.
  - **Essential Core Upfront:** Coffee Name, Roaster, 5-step Agtron Roast Dots, Process Chip Grid (`Washed · Natural · Honey · Anaerobic · Thermal Shock · Co-ferment · Carbonic · Wet-Hulled`), and Tasting Notes.
  - **Expandable "More bag details" Sheet (`0` native `<select>`, `0` naked checkboxes!):**
    - `Elevation Class`, `Species`, and `Decaf Process` rebuilt as **custom tactile `44px` chip selectors** (`aria-pressed`).
    - `Multi-Origin Blend` and `Stored Frozen` rebuilt as **custom tactile iOS/Things 3 toggle switches** (`role="switch"`, `aria-checked`, smooth animated thumb).
    - `Elevation (m)`, `Varietal`, `Bag Weight (g)`, `Price ($)`, `Roast Date` cleanly spaced on an 8pt grid with strict `BT-034` validation and full mobile bottom clearance.

### 3. Make Coffee (`#/gear`) — Uncluttered Brew Flow, Admin CRUD Moved to `⋯` Action Sheet
- **Active Coffee Card (Kills Admin Button Clutter & 4-Line Wrapping!):**
  - Single `#FFFFFF` elevated card (`--shadow-card`) showing botanical flavor mark, Roaster, **2-line max clamped Coffee Name**, and `Switch (N)` right trigger — PLUS a quiet **`44×44` `⋯` Overflow Button** that opens a thumb-friendly bottom **Bag Actions Sheet** (`Edit bag`, `Mark finished / active`, `Delete bag` with 2-tap confirm, `+ Add a new coffee`). Zero CRUD buttons cluttering the primary brew flow!
- **14 Studio Brewer Tiles:** Clean `#FFFFFF` borderless ambient-elevated tiles (`--shadow-card`) where all 14 custom studio miniatures breathe naturally; active brewer gets a crisp `2px` Terracotta ring + whisper warm tint.
- **Grinder & Brew Size:** Clean `#FFFFFF` elevated Vernier strip with monochrome `DiFluid Omni` badge (`#F1EFEA`), smooth Terracotta thumb slider, and monochrome preset buttons (`44px`).
- **Craft/Lab Water Chemistry (`BT-078`):** Native `<select id="bt-sci-water">` replaced 100% by **custom tactile 2-column Water Profile selector cards** (`SCA Ideal`, `Third Wave Light`, `Soft`, `Filtered`, `Hard Tap`, `Remineralized`) showing GH/KH ppm inline!
- **Tailored Recipe Summary:** Clean `#FFFFFF` elevated card, inline Beanjamin `mug.png` coaching line, subtle rust advisory banner ONLY when `recipe.warnings.length > 0`, and ONE Terracotta `Start Brewing` CTA.

### 4. Brew Studio (`#/brew`) — Generous `>= 240px` Mobile 3D Hero, Monochrome Telemetry, ONE Hero CTA
- **Generous Unobstructed 3D Stage (`244px` on `390×844`!):** Seamless `#F9F7F3` cyclorama stage with ONLY quiet floating `V60 · idle` tag & borderless `44×44` Speaker button at top; flush borderless segmented `Bar | Pour | Scale` + `44×44` Orbit Reset cleanly BELOW the canvas (`0px` overlap with Beanjamin or scale LCD!).
- **FourSix / Filtru / Fellow Scale Console (`#FFFFFF` elevated card, `--shadow-card`):**
  - Bold `#1D1612` `00:00` clock + crisp `#554A43` tabular scale target (`0 g / 250 g` or `0 g / 173 g hot`) + quiet muted sub-caption (`Target 03:38 · +115g ice in server`).
  - Slim `4px` Terracotta progress track.
  - Soft `#F1EFEA` step instruction well with compact inline `36px` Beanjamin (`wave → mug → celebrate`).
  - **ONE single Kiln Terracotta `Start Pour` CTA** (flips to Sage `Cup This Brew` + `Brew Again` on complete!) flanked by quiet monochrome `#F1EFEA` `Reset` & `Next` controls.
  - **Strict Monochrome Recipe & Pour Schedule:** Ratio, EY% (`Liang`/`Cup`), TDS%, Yield, and completed steps render in calm neutral monochrome (`#F1EFEA` / `#554A43`) — **ZERO 6-hue badge soup!**

### 5. Cup & Rate (`#/cupping`) & Perfect Dial-In (`#/dial-in`)
- **Cup & Rate:** Crisp `#FFFFFF` elevated cards on `#F9F7F3` canvas; compact active coffee bar on mobile pulling Rating + **2D Taste Balance Pad** (clean soft-toned warm/cool axes, subtle Sage sweet ring, Terracotta puck) + **Beanjamin live reaction (`celebrate` / `think`)** cleanly above the mobile bottom nav (`scrollY=0`) while preserving the balanced 2-column desktop layout! Unselected flavor chips are crisp monochrome `#FFFFFF` cards lighting up cleanly in Terracotta when selected (zero rainbow chip circus!).
- **Perfect Dial-In:** All 16 custom studio sensory miniatures float on borderless `#FFFFFF` ambient-elevated cards (`--shadow-card`); selected card highlights cleanly with Terracotta ring (Sage for `Tasted Great`); `This Cup → Next Cup` Calibration Slip uses quiet monochrome cells with a subtle warm wash ONLY on changed parameters + Beanjamin companion!

### 6. At a Coffee Shop (`#/shop`) — Editorial Barista Stub & Clean Passport
- **Clean `#FFFFFF` Elevated Barista Order Stub** (no jarring full-width loud header banner — crisp typographic ticket header with subtle `HOT` Terracotta dot or `ICED` muted slate tag, tabular price, perforated `1px dashed` divider, and Beanjamin `mug.png`!).
- **Progressive Disclosure:** Shop Name + 1-line compact location ribbon (`Location · Change`), clean borderless Drink Type tiles, Hot/Iced segmented track, Size & Price upfront; `Milk, shots, flavors & balance` collapsed cleanly.
- **Café Passport Ledger:** Elevated `#FFFFFF` postcards with `44×44` Edit / Favorite / Delete actions, clean monochrome `Hot / Order again` metadata, and single subtle Sage `Good` / Brass `Favorite` stamp!

### 7. Navigation & Settings Drawer
- **Airy `#FCFBF9` Bottom Tab Bar / Left Rail:** Razor-quiet hairline (`oklch(0.24 0.015 65 / 0.07)`), subtle upward ambient shadow, `#766B64` inactive icons, **single Kiln Terracotta `#C24D2C` active tab icon + label** (matching Apple HIG / Things 3 / Airbnb!).
- **Settings & Vault Drawer:** Crisp `#FFFFFF` sheet on soft scrim, segmented `Starter | Craft | Lab`, `°F | °C`, `Voice | Chime | Silent`, clean monochrome `DiFluid Omni` anchor & Vault section, and clean footer `Build <id>` + `Check for Updates`.
