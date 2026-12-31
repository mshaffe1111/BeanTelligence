# BeanTelligence — 60-30-10 Botanical Forest & Matte Tactile Craft Design System

> **Owner:** Agent 1 — UI/UX Specialist & Design Director  
> **Craft Lineage:** Teenage Engineering OP-1 × Glitch Coffee Tokyo × DAK Coffee Roasters Amsterdam × Andy Works' *(Not Boring)* × Duolingo

---

## 1. Visual World ("60-30-10 Split-Complementary Botanical Luxury")
Replaces sterile white SaaS forms with true **60-30-10 matte print & physical tabletop craft** — zero cappuccino-brown mud, zero purple/indigo neon gradients, zero frosted blur, and zero flat rectangular work forms:

| Ratio / Role | Semantic Token | Hex | WCAG 2.1 Contrast | Usage |
| :--- | :--- | :--- | :---: | :--- |
| **60% Sunlit Cream Ground** | `--surface-canvas` | `#F6F3EC` | `13.8:1` w/ `#16281F` | Warm cotton-cream canvas synchronized `0px`-seam with 3D WebGL clear `0xf6f3ec` |
| **60% Porcelain Cards** | `--surface-card` | `#FFFFFF` | `15.3:1` w/ `#16281F` | Tactile porcelain tiles & instrument blocks lifted with botanical ambient shadow |
| **Butter-Cream Ticket Paper** | `--surface-ticket` | `#FFF8E7` | `14.5:1` w/ `#16281F` | Tear-off Café Order Slips, Passport Ledger cards, Brew Cockpit Beanjamin speech strip |
| **30% Deep Forest Chrome** | `--surface-forest-bar` / `--surface-forest-nav` | `#183628` / `#1B3B2B` | `12.6:1` w/ `#F6F3EC` | Topbar, Bottom Tab Bar, Desktop Left Rail, Brew Studio Instrument Cockpit, Sticky Recipe Dock |
| **30% Forest Editorial Bands** | `--surface-forest-band` | `#1F4734` | `10.1:1` w/ `#FFFFFF` | Recipe & Pour Schedule headers, Calibration Slip headers, Washed DAK Bag Posters |
| **30% Botanical Sage Wells** | `--surface-well` / `--surface-well-deep` | `#E6EFE9` / `#D5E5DB` | `12.3:1` w/ `#16281F` | Segmented tracks, metric cells, Flavor Compass track, water/drink chips (replaces flat grey!) |
| **30% Midnight Slate-Teal** | `--surface-iced-band` / `--semantic-iced` | `#1E3F54` | `11.1:1` w/ `#FFFFFF` | Stamped Café Passport Front Door, Iced Order Tickets, Anaerobic DAK Bag Posters |
| **10% Persimmon-Terracotta** | `--accent-hero` / `--lip-hero` | `#C84620` / `#8E2F12` | `4.82:1` w/ `#FFFFFF` | 3D-lipped Primary CTAs, active nav pill, Barista Brew Clipboard, active spiral/center pour coach |
| **10% Botanical Leaf Sage** | `--accent-support` | `#1F5C3F` | `7.9:1` w/ `#FFFFFF` | Brew Complete (`Cup This Brew`), Gold Locks, positive verdicts, Taste Pad sweet-spot ring |
| **10% Sunlit Marigold Gold** | `--accent-gold` / `--accent-gold-wash` | `#C88A1B` / `#FDF3DC` | `6.4:1` (`#845706` ink) | `1–5★` Star Ratings, Gold Cup Foil Stamps, Café Passport Stamps, Brew Cockpit target grams |
| **Deep Forest-Charcoal Ink** | `--ink-primary` / `--ink-secondary` / `--ink-muted` | `#16281F` / `#3D5247` / `#51665B` | `13.8:1` / `6.9:1` / `5.2:1` | Headlines, body copy, and secondary metadata across all surfaces |
| **Triggered Alert Only** | `--semantic-alert` | `#B5372E` | `5.8:1` w/ `#FFFFFF` | Validation errors, delete confirmations, and active grinder warnings only |

### Typography & Tactile Mechanics
- **2-Font Indie Roastery Pairing:** **`Fraunces`** (`SOFT: 100, WONK: 1` on headings, hero cards, and poster titles) + **`Plus Jakarta Sans`** (`tabular-nums` for clocks, grams, temperatures, ratios, and prices). `13px` hard UI floor; `16px` mobile input floor.
- **Physical 3D Bottom Lips (Zero Border Bloat):** Primary paddles, brewer tiles, passport cards, and the Brew Studio Cockpit use crisp solid-color `box-shadow: 0 4px..6px 0 <shade>` mechanical bottom lips that depress (`translateY(2–3px)`) on `:active`.

---

## 2. Signature Tactile Screen Objects (`BT-088` – `BT-097`)
1. **Front Door (`#/`) — Two Physical Roastery Objects (Pure 60-30-10 Cream + Forest + Terracotta):**
   - **Barista Brew Clipboard (`Make Coffee`):** Saturated Persimmon-Terracotta (`#C84620`) 3D-lipped card displaying the live loaded bag + ready spec (`<Coffee> · <Method> · <Temp>`) with a single machined right chevron (zero nested button-in-button pill).
   - **Warm Letterpress Café Ticket (`At a Coffee Shop`):** Butter-Cream (`#FFF8E7`) cardstock with crisp `1.5px` Deep Forest perimeter framing (`0 4px 0 #c9bfa9` lip) and a tilted `-2deg` sharp `2px` Forest rubber ink stamp (`<N> STAMPS` / `STAMP #1`).
2. **Make Coffee (`#/gear`) — 2-Column Live Brewing Console & `#183628` Matte Forest Hardware Deck (`BT-096`, `BT-097`):**
   - **Desktop (`>=1024px`) 2-Column Console:** Left column flows framelessly on `#F6F3EC` (Coffee Bar, Compact Brewer Grid, 4-Key Joined Technique Rocker + 1-line summary, ONE Unified Dose & Water Console with `0.1g`/`1g` steppers + `Ratio Locked` toggle + `step="1"` slider, and a collapsed 1-line `Water, Filter & Altitude` summary bar). Right sticky column anchors ONE `#183628` Matte Forest Hardware Deck containing the `88×88px` SVG Rotary Grinder Dial (`Grinder ▾` sheet), hairline-divided `Dose / Water / Temp / Time` specs, Kettle Fill evaporation buffer (`recipe.kettleFill`), Flavor Compass, frameless Beanjamin coaching line, and built-in desktop `Start Brewing` paddle (hiding the redundant bottom dock on desktop).
3. **Brew Studio (`#/brew`) — Espresso-Bar Instrument Cockpit & Unobstructed 3D Stage (`BT-088`, `BT-093`, `BT-095`, `BT-097`):**
   - Deep Botanical Forest (`#183628`) physical cockpit with giant warm-cream clock, Marigold Gold scale target, inline hairline `Fill Kettle` prep strip at `00:00`, butter-cream instruction strip (`46–56px` Beanjamin, zero inner scrollbar on `360×780` & `390×844`), and 100% above-bottom-nav fit at `scrollY=0`.
   - Top-left anodized `5px` HUD plaque merges the live action glyph (`Spiral Pour`, `Center Pour`, `9-Bar Pull`, `Hands Off`, `Gentle Swirl`), `28×28` SVG countdown arc, and `To <g> (+<g>)` pace counter — keeping the bottom of the 3D stage 100% clear for Beanjamin! Includes **JUMBO `Scale` Mode** and `flex-shrink: 0` right-column scroll stability on `1280×800`.
4. **Coffee Entry (`#/entry`) — The DAK Collector Bag Poster IS the Form (`BT-090`, `BT-094`, `BT-097`):**
   - Roaster and Coffee Name edit directly inside the live matte color-blocked DAK Bag Poster face (zero duplicate Name/Roaster inputs below); tasting notes render as naked uppercase editorial lettering (`PEACH · JASMINE`); 9 Process options collapse to `Washed | Natural | Honey | Anaerobic | + More ▾`; scrolls cleanly below `.bt-topbar` after AI auto-fill (`scroll-margin-top: 64px`), with `"Flip Card for Lab Specs"` and an Edit-Mode AI merge drawer.
5. **At a Coffee Shop (`#/shop`) — Integrated Perforated Butter-Cream Café Order Slip & Ledger (`BT-089`, `BT-097`):**
   - Core 10-second log fields live directly inside the `#FFF8E7` perforated slip above scalloped SVG teeth (zero nested white card inside slip, zero glowing status dot, zero pillbox confetti); 35 real-world café drinks + quick filter, dynamic Hot/Iced/Black adaptation, ARIA `Sugar-Free` switch, optional `0.5`-step `1–5★` rating, top-level Visit Date, sharp `4px` machined drink/size keycaps, and naked editorial ledger rows with sharp `2px` rubber ink stamps.
6. **Cup & Rate (`#/cupping`) & Perfect Dial-In (`#/dial-in`):**
   - Single sleek 5-star half-star tactile bar (tap same star twice for `½`, zero `-0.5`/`+0.5` button clutter), richer `5px` 4-quadrant Taste Pad with frameless hairline-divided Beanjamin read, `>=44px` Flavor Wheel, flattened hairline-divided `This Cup → Next Cup` Calibration Slip, and compact coffee switchers + Edit across `#/brew` and `#/dial-in`.

---

## 3. Level-2 Structural Anti-Slop Laws (`BT-097` Locked)
1. **Zero Pillbox Architecture (`3px–10px` Machined Geometry):** Zero `999px` / `9999px` / `50px` stadium pills (`--radius-sm: 3px`, `--radius-md: 5px`, `--radius-card: 8px`, `--radius-lg: 10px`). Read-only metadata (`Origin`, `Process`, `1:16.3`, `Order again: Yes`) renders as naked editorial typography separated by `·` or `1px` hairlines — never inside tinted boxes.
2. **Zero Cards-Inside-Cards (Max 1 Container Layer):** Forms and controls sit directly on `#F6F3EC` with `1px` architectural hairlines (`box-shadow: inset 0 1px 0 ...`), reserving solid fills strictly for ONE Hardware Deck (`#/gear`), ONE Brew Cockpit (`#/brew`), or ONE Physical Artifact (`DAK Bag Poster` / `Perforated Café Slip`).
3. **Zero Colored Left-Border Stripes & Zero Glowing Status Dots:** `0` `inset 3-4px 0 0` / `border-left: 3-6px solid` callouts and `0` decorative status dots (`●`) across the entire stylesheet.
4. **Zero Redundant `<h1>` Explainer Subtitles & Zero LLM Em-Dash Crutches:** Crisp, human barista copy with zero `. — ` robot stitches and zero obvious 2-line explainers under page titles.

---

## 4. Sprint 8 Uniform Tactile Instrument Parity (`v1.2.0` — `BT-104` Locked)
Grounded in *Dieter Rams / Braun*, *Teenage Engineering OP-1*, *Fellow*, and *Glitch Coffee Tokyo* instrumentation, every screen shares the exact `#183628` Matte Forest + `#F5BE4F` Machined Brass + `#C84620` Terracotta instrument craft of `#/gear`'s Rotary Grinder Dial via `src/ui/utils/tactileInstruments.ts`:

1. **`#/gear` (`MethodGear.ts`):** Deleted the redundant bare range slider (`BT-104 #3`) and replaced it with a live **Graduated Borosilicate Carafe / Espresso Shot Gauge + Machined Brass Ratio Caliper** inside a `#183628` bezel alongside the `0.1g`/`1g` steppers and vessel preset chips; added live **Boiling-Point Stem Thermometer** and **GH/KH Mineral Window Calipers** inside the Lab Physics drawer.
2. **`#/entry` (`CoffeeEntry.ts` + `TactileSelectDropdown.ts` consuming canonical `src/core/coffeeCatalogs.ts`):** Upgraded `Flip Specs ↻` to a real physical **3D `rotateY(180deg)` DAK Collector Bag Flip** (`perspective: 1200px`, `preserve-3d`, `backface-visibility: hidden`, `inert` focus isolation, `prefers-reduced-motion` crossfade — `BT-104 #4`) revealing a Butter-Cream Back-of-Bag Roaster Spec Sheet with a live **Topographic Elevation Barometer**; upgraded `AI Bag Scanner` into a **2-Column Roaster Field Dossier** with a live 8-slot stampable spec tag; added reusable zero-native-`<select>` searchable diacritic-folding tactile dropdowns for **`Roaster`**, **`Origin / Country`** (38 origins), cascading **`Region`** (265+ regions with two-way diacritic-safe region-to-country inference persisted to `CoffeeBag.region`), multi-choice **`Varietal / Cultivar`**, and **`Tasting Notes`**, plus 1-tap `Bag Weight` & `Elevation` presets and a prominent top-header **`Start Fresh`** reset button (`[data-entry-clear-all="1"]`).
3. **`#/cupping` (`CuppingReview.ts`):** Upgraded Quick Taste's 2D pad into a **Machined Espresso-Bar Sensory Target Scope** (etched optical reticle + concentric rings + brass-rimmed terracotta puck) and tightened mobile spacing (`+30px` clearance above `.bt-nav` at `scrollY=0`, `BT-104 #5`); upgraded Full SCA / CVA with a live sweeping **Semicircular `60–100` Specialty Score Arc Meter** inside a `#183628` bezel.
4. **`#/dial-in` (`PerfectDialIn.ts`):** Embedded visual **Before → After Micro-Instruments** (Grind Shift Arc, Thermal Shift Bar, Ratio Shift Caliper, Contact Time Meter) inside `2. This Cup → Next Cup` plus a **Cup Rating Progression Sparkline** above Past Tastings.
5. **`#/shop` (`CoffeeShop.ts`):** Added a live **Dynamic SVG Café Drink Cutaway Glass** (adapting vessel, liquid layers, crema/microfoam, and floating ice cubes live to Drink / Milk / Foam / Shots / Hot-Iced) plus a **Stamped Café Passport Summary Ribbon** and bespoke **Passport Emblem** empty state.
6. **`#/brew` (`BrewStudio.ts`) & `#/` (`HomeShelf.ts`):** Unified `#/brew`'s `00:00 IDLE` top-left HUD plaque onto the `#183628` Matte Forest anodized bezel (`<METHOD> · READY TO POUR`, `BT-104 #2`), and added subtle letterpress foil/emboss inner registration framing on `#/`'s two Front-Door cards (`BT-104 #1`).

---

## 5. Sprint 9 Coffee Lab (`#/lab`) — Interactive Taste & Extraction Charts (`v1.3.0`)
Extends our Rotary-Grinder-Dial tactile craft to live personal palate and extraction analytics (`src/ui/screens/CoffeeLab.ts` + `src/ui/utils/labCharts.ts`) powered 100% by `vm.tasteAnalytics` (zero synthetic placeholder cups, zero SaaS chart bloat, zero `NaN`/`Infinity`, width-matched `320–340` SVG viewBoxes keeping every mobile tick/axis label `>= 12px` real CSS pixels on `360×780` & `390×844`):

1. **6-Tab Single-Row Nav & Topbar Lab Compass:** Added bespoke `labCompass` icon (`src/ui/icons/customIcons.ts`), expanded `.bt-nav` to `repeat(6, minmax(0, 1fr))` in mobile portrait (`360px` single-row `>= 54×48px`) and `repeat(6, minmax(0, 1fr))` rows in `844×390` landscape, and added a `44×44px` Topbar `[data-open-lab="1"]` button beside Settings for 1-tap `#/home` -> `#/lab` access.
2. **Tactile Filter & Scope Bar:** Four body-portaled `TactileSelectDropdown` filters (`Coffee`, `Origin`, `Process`, `Brewer`) + `★ Gold Only` toggle (`>= 44px`) + `↺ Reset Filters` + live naked tally (`X Tastings · Y Coffees · Z Gold`).
3. **Instrument 01 (`#183628` Matte Forest Bezel) — Sensory Radar & Palate Affinity Arc:** Toggles between the **7-Axis Sensory Cup Radar** (`Aroma · Flavor · Finish · Acidity · Sweet · Body · Overall`, overlaying personal palate in brass vs. active coffee in dashed terracotta) and the **9-Axis Palate vs. Bag Radar** (`currentBagOverlay`), paired with a semicircular **Palate Affinity % Arc Meter** and tappable axis readout strip.
4. **Instrument 02 — 9-Family Specialty Flavor Calipers:** Stacked horizontal calipers comparing **Tasted & Loved** (`#C84620`) vs. **On Bag Labels** (`#C88A1B`) vs. **Friction Notes** (`#B5372E`) across all 9 SCA flavor families, plus hairline editorial **Signature Loved Notes** and **Friction Notes** ledgers (live from shelf bag notes even at `0` tastings).
5. **Instrument 03 (`#183628` Dual-Mode Analytical Scope) — 2D Taste Balance Map & SCA/Liang Extraction Control Chart:** Toggles between `Sour ↔ Bitter × Light ↔ Heavy` (with enjoyment-weighted Personal Sweet-Spot Centroid Ring) and `EY% × TDS%` (with shaded **SCA Percolation** + dashed **Liang Immersion** target zones, automatic Espresso scale when filtered to Espresso, measured diamond vs. modeled circle markers) + dedicated inline **Tap-to-Inspect Readout Strip** (`Open in Dial-In →`) so zero tooltips ever clip off mobile edges.
6. **Instruments 04 & 05 — Roast-Age Peak Curve, Dial-In Sparklines, Bayesian Leaderboards & Café Passport:** Gaussian-smoothed **Roast-Age Peak Enjoyment Curve** (`0–3d` through `46d+`), per-coffee **Try `#1 → #N` Convergence Sparklines**, 3-way **Bayesian Win-Rate Leaderboards** (`Origins | Processes | Brewers`), and **Café Passport Visual Analytics** (`Hot vs. Iced` caliper, `Order Again %`, `Worth It %`, spend, and Top Cafés / Favorite Orders).
