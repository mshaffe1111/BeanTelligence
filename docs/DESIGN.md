# BeanTelligence — Phase 2 Flagship OKLCH Luminous Warm-Light Design System

> **Owner:** Agent 1 — UI/UX Specialist & Design Director  
> **Research Lineage:** `docs/design/PHASE2_FLAGSHIP_SPEC.md` (Sprint 7 — Locked Commercial Craft Standard)

---

## 1. Visual World ("Luminous Alabaster Espresso Counter")
Grounded in Apple HIG, Linear Light, Stripe, Josh Comeau 3-layer ambient elevation, and FourSix / Filtru / Fellow coffee instrument restraint. Kills khaki cardboard (`#EDE4D5`), murky dark navigation slabs (`#2A4A3A`), 6-hue pastel badge soup, heavy 1px border soup, and raw browser form chrome:

| Surface / Accent Role | Semantic Token | Hex | OKLCH | WCAG 2.1 Contrast | Usage |
| :--- | :--- | :--- | :--- | :---: | :--- |
| **Airy Chrome** | `--surface-chrome` | `#FCFBF9` | `oklch(0.988 0.005 78)` | `16.2:1` w/ `#1D1612` | Frameless top bar & bottom/left tab bar (`#C24D2C` active marker) |
| **Luminous Canvas** | `--surface-canvas` | `#F9F7F3` | `oklch(0.978 0.007 78)` | `15.4:1` w/ `#1D1612` | Warm alabaster ground — 0px seam into sunlit 3D cyclorama |
| **Elevated Cards** | `--surface-card` | `#FFFFFF` | `oklch(1.000 0.000 0)` | `16.5:1` w/ `#1D1612` | Ambient-lifted brewer tiles, brew console, bag preview, café tickets |
| **Sunken Wells** | `--surface-well` | `#F1EFEA` | `oklch(0.952 0.008 78)` | `14.1:1` w/ `#1D1612` | Segmented tracks, monochrome telemetry chips, secondary controls |
| **Primary Ink** | `--ink-primary` | `#1D1612` | `oklch(0.200 0.016 55)` | `15.4:1` on Canvas | Headings, timer digits, live scale readout, primary labels |
| **Secondary Ink** | `--ink-secondary` | `#554A43` | `oklch(0.420 0.015 58)` | `7.7:1` on Canvas | Subtitles, tasting notes, monochrome metadata |
| **Muted Ink** | `--ink-muted` | `#766B64` | `oklch(0.550 0.012 62)` | `4.7:1` on Canvas | Tertiary captions & section headers |
| **1. Hero Accent** | `--accent-hero` | `#C24D2C` | `oklch(0.545 0.145 36)` | `4.76:1` w/ `#FFFFFF` | Single primary action per view (`Make Coffee`, `Start Pour`, saves) |
| **2. Support Accent** | `--accent-support` | `#2D6345` | `oklch(0.455 0.078 152)` | `7.0:1` w/ `#FFFFFF` | Brew complete (`Cup This Brew`), Gold Cup locks, positive checkmarks |
| **Triggered Alert** | `--semantic-alert` | `#B5372E` | `oklch(0.490 0.155 24)` | `5.8:1` w/ `#FFFFFF` | Validation errors, delete confirmations, active grinder warnings only |

### Monotonic SCA / Agtron Roast Swatches (Fill Only)
- Light **`#C68B59`** → Med-Light **`#A46434`** → Medium **`#7C4321`** → Med-Dark **`#4E2A16`** → Dark **`#2B170E`**

### Typography (Exact 2-Font Pairing)
- **`Fraunces`** (`SOFT: 50`, `WONK: 0`, normal + italic tasting notes) + **`Plus Jakarta Sans`** (`tabular-nums`). Sentence case; `13px` hard floor.

---

## 2. Flagship Ergonomics & Zero-Chrome Laws
1. **Zero Native `<select>` & Zero Naked `<input type="checkbox">` (`BT-078`):** Every dropdown and boolean toggle uses bespoke `>=44px` tactile chip groups, Water Chemistry cards (`GH · KH ppm`), Filter Paper/Medium chips, or ARIA `role="switch"` sliding toggles.
2. **Borderless Ambient Elevation:** Cards lift off `#F9F7F3` using a 3-layer warm ambient shadow (`--shadow-card`) rather than heavy `1px` border soup.
3. **Strict Max-2 Accents (`BT-077`):** 95% of metadata pills (`EY%`, `TDS%`, `Ratio`, `Hot`, `Order again`, tasting notes) stay calm monochrome (`#F1EFEA` + `#554A43`), reserving Terracotta for primary CTAs and Sage for completion/positive states.
4. **Clean `⋯` Overflow Action Sheet (`BT-079`):** `Edit bag / Mark finished / Delete` live inside a thumb-friendly Action Sheet triggered by a dedicated `48×44` `⋯` button beside the 2-line-clamped coffee bar, keeping `#/gear` uncluttered.
5. **Unobstructed Brew Studio (`#/brew`):** Generous `246px` mobile 3D hero + flush borderless camera dock below; clock + live scale grams + `Start Pour` fit cleanly above bottom nav at `scrollY=0`; `Done · Cup` hides automatically when Complete promotes `Cup This Brew`.
6. **Settings Inline Update Status:** `Check for Updates` displays inline status right beside `Build <id>` and shifts floating toasts away from the open drawer so controls are never overlapped.
