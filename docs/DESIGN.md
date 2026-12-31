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
