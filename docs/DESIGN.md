# BeanTelligence — "Beanjamin's Terracotta & Linen Espresso Bar" Design System

> **Owner:** Agent 1 — UI/UX Specialist & Design Director  
> **Research Lineage:** `docs/design/ITERATION2_RESEARCH.md` (Direction 1 Locked — Sprint 5B)

---

## 1. Visual World ("Beanjamin's Terracotta & Linen Espresso Bar")
Born directly from the tactile ceramic materials of **Beanjamin 2.0** — zero sterile white work-forms, zero dark/black neon AI dashboards, zero vertical left-edge card stripes, and strict **60-30-10** harmony:

| 60-30-10 Role | Semantic Token | Hex | WCAG 2.1 AA/AAA Contrast | Usage |
| :--- | :--- | :--- | :---: | :--- |
| **Awning Chrome** | `--surface-canopy` | `#2A4A3A` | `10.1:1` w/ `#FAF3E8` | Botanical coffee-leaf topbar & bottom/side nav + `#E0A642` active brass markers (`4.54:1`) |
| **60% Canvas** | `--surface-canvas` | `#EDE4D5` | `14.1:1` w/ `#1F1510` | Sun-baked travertine linen tabletop (0px seam into sunlit 3D café stage) |
| **30% Cardstock** | `--surface-card` | `#F7F1E5` | `15.6:1` w/ `#1F1510` | Handmade unbleached cotton slips, brew console, brewer/sensory tiles |
| **30% Recessed** | `--surface-well` | `#E1D5C1` | `12.5:1` w/ `#1F1510` | Sliding tracks, recessed step cue strip, clay secondary controls |
| **Primary Ink** | `--ink-primary` | `#1F1510` | `14.1:1` on Canvas | Deep roasted espresso headings, timer digits, primary labels |
| **Secondary Ink** | `--ink-secondary` | `#544033` | `7.9:1` on Canvas | Subtitles, tasting notes, metadata |
| **Muted Ink** | `--ink-muted` | `#6C5749` | `5.5:1` on Canvas | Tertiary captions |
| **10% Hero CTA** | `--accent-terracotta` | `#C24E2D` | `4.75:1` w/ `#FFFFFF` | `Make Coffee`, `Start Pour`, primary saves (`#A43B1E` `5.3:1` for light-ground text!) |
| **Companion Leaf** | `--accent-sprout` | `#2F6642` | `6.7:1` w/ `#FFFFFF` | `At a Coffee Shop`, Gold locks, positive badges (`#245435` text) |
| **Antique Brass** | `--accent-brass` / `-ink` | `#E0A642` / `#7A4D09` | `8.27:1` / `5.9:1` | Active nav on canopy & `#7A4D09` burnished brass text on Linen/Cotton |
| **Delft Iced** | `--accent-delft` | `#2E607E` | `6.6:1` w/ `#FFFFFF` | Strictly semantic for `Iced` café order tickets & cold water |
| **Rust Error** | `--accent-rust` | `#B3362E` | `5.8:1` w/ `#FFFFFF` | Validation alerts & delete confirmations (zero hot pink!) |

### Monotonic SCA / Agtron Roast Swatches (Fill Only)
- Light **`#C68B59`** → Med-Light **`#A46434`** → Medium **`#7C4321`** → Med-Dark **`#4E2A16`** → Dark **`#2B170E`**

### Typography (Exact 2-Font Pairing)
- **`Fraunces`** (`SOFT: 50`, `WONK: 0`, normal + italic tasting notes) + **`Plus Jakarta Sans`** (`tabular-nums`). Sentence case; `13px` hard floor.

---

## 2. Beanjamin 2.0 Integration (Zero 3D Obstruction)
All 5 sliced transparent RGBA poses live in `public/art/beanjamin/` (`avatar.png`, `wave.png`, `mug.png`, `think.png`, `celebrate.png`):
- **Top Bar Brand (`32px`):** `./art/beanjamin/avatar.png` (relative `./` path for GitHub Pages!).
- **Front Door (`#/home`):** 3D Beanjamin 2.0 alongside the kettle & steaming mug on the sunlit travertine espresso bar + symmetrical Terracotta (`Make Coffee`) & Coffee-Sprout (`At a Coffee Shop`) vector icon doors.
- **Entry (`#/entry`):** `48px` `wave.png` (shifts to `celebrate.png` on AI parse) inside Magic AI Bag Scanner + Physical Roaster Bag Label Preview with horizontal top Agtron ribbon.
- **Make Coffee (`#/gear`):** `44px` `mug.png` inside Tailored Recipe coaching strip + 14 native studio brewer miniatures on `#F7F1E5` cotton tiles.
- **Brew Studio (`#/brew`):** Compact `38px` inline Beanjamin inside the Step Cue strip (`wave` → `mug` → `celebrate`, never overlapping 3D stage!) + Flash Iced hot-water scale counter (`BT-061`) + EY basis transparency (`Liang` vs `Cup`, `BT-065`).
- **Cup & Rate (`#/cupping`) & Dial-In (`#/dial-in`):** `56px` live-reacting Beanjamin (`celebrate.png` on Balanced/Gold, `think.png` on Sour/Bitter/tweak) in the 2-column Quick Taste layout and Calibration Slip.
