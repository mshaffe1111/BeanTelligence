/**
 * BeanTelligence — Sprint 14 (v2.1.0) `#183628` Matte Forest & Brushed Brass
 * Philips 5500 LatteGo Interactive 20-Drink Super-Automatic Front-Panel Cockpit
 *
 * Mounted on `#/gear` whenever `Philips 5500 LatteGo` (`methodId === 'philips5500'`) is selected:
 *  - 20 official Philips 5500 drinks grouped cleanly: Espresso & Black | LatteGo Hot Milk | Iced & Travel
 *  - Tactile Front-Panel controls: Aroma Strength (1-5 Beans), Coffee Length (1-3 Bars + mL),
 *    LatteGo Milk Foam (0-3 Bars + mL), Hot Water Bypass (0-3 Bars + mL), Water Temp (Low/Med/High),
 *    Milk Type, Extra Shot (+8.8g Ristretto), 2x Twin Cup, Pre-Ground Scoop Bypass
 *  - 12-Step Internal Ceramic Hopper Rotary SVG Dial (`Step 1` finest -> `Step 12` coarsest)
 *    with prominent hardware safety callout ("Turn hopper knob ONLY while grinding · 1 step at a time · SAS settles in 3-5 shots")
 *  - SAS Bean-Adapt settling counter & AquaClean filter cup-life tracker + 1-tap `Match Active Bean`
 *
 * Zero `<select>`, zero `999px` pillboxes, zero literal `1px solid` borders, zero em-dashes, `>=44px` tap targets.
 */

import { renderBrewMethodIcon, renderUiIcon } from '../icons/customIcons.ts';
import type {
  Philips5500DrinkId,
  Philips5500MachineState,
  Philips5500TempLevel,
  UiActions,
  UiViewModel,
} from '../types.ts';
import { escapeHtml } from '../utils/formatters.ts';

export interface Philips5500CockpitController {
  readonly element: HTMLElement;
  update(vm: UiViewModel): void;
  dispose(): void;
}

type PhilipsDrinkGroupId = 'black' | 'milk' | 'iced';

interface PhilipsDrinkMeta {
  readonly id: Philips5500DrinkId;
  readonly label: string;
  readonly group: PhilipsDrinkGroupId;
  readonly supportsMilk: boolean;
  readonly supportsWater: boolean;
  readonly supportsTwoX: boolean;
  readonly isIced: boolean;
  readonly coffeeMlByBar: readonly [number, number, number];
  readonly milkMlByBar: readonly [number, number, number, number];
  readonly waterMlByBar: readonly [number, number, number, number];
  readonly defaultMilkBar: 0 | 1 | 2 | 3;
  readonly defaultWaterBar: 0 | 1 | 2 | 3;
}

const PHILIPS_DRINK_CATALOG: readonly PhilipsDrinkMeta[] = [
  // Espresso & Black (7)
  {
    id: 'espresso',
    label: 'Espresso',
    group: 'black',
    supportsMilk: false,
    supportsWater: false,
    supportsTwoX: true,
    isIced: false,
    coffeeMlByBar: [30, 40, 50],
    milkMlByBar: [0, 0, 0, 0],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 0,
    defaultWaterBar: 0,
  },
  {
    id: 'ristretto',
    label: 'Ristretto',
    group: 'black',
    supportsMilk: false,
    supportsWater: false,
    supportsTwoX: true,
    isIced: false,
    coffeeMlByBar: [20, 25, 35],
    milkMlByBar: [0, 0, 0, 0],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 0,
    defaultWaterBar: 0,
  },
  {
    id: 'espresso_lungo',
    label: 'Espresso Lungo',
    group: 'black',
    supportsMilk: false,
    supportsWater: false,
    supportsTwoX: true,
    isIced: false,
    coffeeMlByBar: [60, 80, 110],
    milkMlByBar: [0, 0, 0, 0],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 0,
    defaultWaterBar: 0,
  },
  {
    id: 'coffee',
    label: 'Coffee',
    group: 'black',
    supportsMilk: false,
    supportsWater: false,
    supportsTwoX: true,
    isIced: false,
    coffeeMlByBar: [90, 120, 180],
    milkMlByBar: [0, 0, 0, 0],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 0,
    defaultWaterBar: 0,
  },
  {
    id: 'americano',
    label: 'Americano',
    group: 'black',
    supportsMilk: false,
    supportsWater: true,
    supportsTwoX: false,
    isIced: false,
    coffeeMlByBar: [30, 40, 50],
    milkMlByBar: [0, 0, 0, 0],
    waterMlByBar: [0, 80, 120, 160],
    defaultMilkBar: 0,
    defaultWaterBar: 2,
  },
  {
    id: 'italiano',
    label: 'Italiano',
    group: 'black',
    supportsMilk: false,
    supportsWater: true,
    supportsTwoX: false,
    isIced: false,
    coffeeMlByBar: [35, 45, 55],
    milkMlByBar: [0, 0, 0, 0],
    waterMlByBar: [0, 40, 65, 95],
    defaultMilkBar: 0,
    defaultWaterBar: 1,
  },
  {
    id: 'cortado',
    label: 'Cortado',
    group: 'black',
    supportsMilk: true,
    supportsWater: false,
    supportsTwoX: false,
    isIced: false,
    coffeeMlByBar: [30, 40, 45],
    milkMlByBar: [0, 40, 60, 80],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 1,
    defaultWaterBar: 0,
  },
  // LatteGo Hot Milk (6)
  {
    id: 'cappuccino',
    label: 'Cappuccino',
    group: 'milk',
    supportsMilk: true,
    supportsWater: false,
    supportsTwoX: false,
    isIced: false,
    coffeeMlByBar: [30, 40, 50],
    milkMlByBar: [0, 90, 120, 155],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 2,
    defaultWaterBar: 0,
  },
  {
    id: 'latte_macchiato',
    label: 'Latte Macchiato',
    group: 'milk',
    supportsMilk: true,
    supportsWater: false,
    supportsTwoX: false,
    isIced: false,
    coffeeMlByBar: [30, 40, 50],
    milkMlByBar: [0, 140, 180, 220],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 3,
    defaultWaterBar: 0,
  },
  {
    id: 'flat_white',
    label: 'Flat White',
    group: 'milk',
    supportsMilk: true,
    supportsWater: false,
    supportsTwoX: false,
    isIced: false,
    coffeeMlByBar: [40, 55, 70],
    milkMlByBar: [0, 80, 110, 140],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 2,
    defaultWaterBar: 0,
  },
  {
    id: 'caffe_latte',
    label: 'Caffè Latte',
    group: 'milk',
    supportsMilk: true,
    supportsWater: false,
    supportsTwoX: false,
    isIced: false,
    coffeeMlByBar: [30, 40, 55],
    milkMlByBar: [0, 140, 185, 230],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 2,
    defaultWaterBar: 0,
  },
  {
    id: 'cafe_au_lait',
    label: 'Café au Lait',
    group: 'milk',
    supportsMilk: true,
    supportsWater: false,
    supportsTwoX: false,
    isIced: false,
    coffeeMlByBar: [70, 95, 120],
    milkMlByBar: [0, 75, 105, 135],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 2,
    defaultWaterBar: 0,
  },
  {
    id: 'travel_mug',
    label: 'Travel Mug',
    group: 'iced',
    supportsMilk: true,
    supportsWater: true,
    supportsTwoX: false,
    isIced: false,
    coffeeMlByBar: [100, 140, 180],
    milkMlByBar: [0, 80, 120, 160],
    waterMlByBar: [0, 70, 110, 150],
    defaultMilkBar: 0,
    defaultWaterBar: 2,
  },
  // Iced Drinks (7 with Travel Mug)
  {
    id: 'iced_coffee',
    label: 'Iced Coffee',
    group: 'iced',
    supportsMilk: false,
    supportsWater: false,
    supportsTwoX: false,
    isIced: true,
    coffeeMlByBar: [65, 90, 120],
    milkMlByBar: [0, 0, 0, 0],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 0,
    defaultWaterBar: 0,
  },
  {
    id: 'iced_americano',
    label: 'Iced Americano',
    group: 'iced',
    supportsMilk: false,
    supportsWater: true,
    supportsTwoX: false,
    isIced: true,
    coffeeMlByBar: [30, 40, 50],
    milkMlByBar: [0, 0, 0, 0],
    waterMlByBar: [0, 60, 95, 130],
    defaultMilkBar: 0,
    defaultWaterBar: 2,
  },
  {
    id: 'iced_latte',
    label: 'Iced Latte',
    group: 'iced',
    supportsMilk: true,
    supportsWater: false,
    supportsTwoX: false,
    isIced: true,
    coffeeMlByBar: [30, 40, 50],
    milkMlByBar: [0, 100, 140, 180],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 2,
    defaultWaterBar: 0,
  },
  {
    id: 'iced_cappuccino',
    label: 'Iced Cappuccino',
    group: 'iced',
    supportsMilk: true,
    supportsWater: false,
    supportsTwoX: false,
    isIced: true,
    coffeeMlByBar: [30, 40, 50],
    milkMlByBar: [0, 80, 115, 150],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 2,
    defaultWaterBar: 0,
  },
  {
    id: 'iced_cafe_au_lait',
    label: 'Iced Café au Lait',
    group: 'iced',
    supportsMilk: true,
    supportsWater: false,
    supportsTwoX: false,
    isIced: true,
    coffeeMlByBar: [60, 85, 110],
    milkMlByBar: [0, 70, 100, 130],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 2,
    defaultWaterBar: 0,
  },
  {
    id: 'iced_caffe_latte',
    label: 'Iced Caffè Latte',
    group: 'iced',
    supportsMilk: true,
    supportsWater: false,
    supportsTwoX: false,
    isIced: true,
    coffeeMlByBar: [30, 40, 50],
    milkMlByBar: [0, 110, 150, 190],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 2,
    defaultWaterBar: 0,
  },
  {
    id: 'iced_flat_white',
    label: 'Iced Flat White',
    group: 'iced',
    supportsMilk: true,
    supportsWater: false,
    supportsTwoX: false,
    isIced: true,
    coffeeMlByBar: [40, 55, 65],
    milkMlByBar: [0, 75, 100, 130],
    waterMlByBar: [0, 0, 0, 0],
    defaultMilkBar: 2,
    defaultWaterBar: 0,
  },
];

const AROMA_PUCK_GRAMS: Record<1 | 2 | 3 | 4 | 5, number> = {
  1: 7.0,
  2: 8.2,
  3: 9.3,
  4: 10.4,
  5: 11.5,
};

const MILK_OPTIONS: ReadonlyArray<{
  readonly id: Philips5500MachineState['milkType'];
  readonly label: string;
}> = [
  { id: 'whole', label: 'Whole' },
  { id: 'oat', label: 'Oat' },
  { id: 'almond', label: 'Almond' },
  { id: 'skim', label: 'Skim' },
  { id: 'soy', label: 'Soy' },
  { id: 'none', label: 'None' },
];

const DEFAULT_PHILIPS_STATE: Philips5500MachineState = {
  drink: 'americano',
  milkType: 'oat',
  hopperStep: 4,
  aromaStrength: 4,
  coffeeBar: 2,
  milkBar: 0,
  waterBar: 2,
  temp: 'high',
  extraShot: false,
  twoX: false,
  scoopMode: false,
  iceG: 150,
  travelSizeMl: 360,
  sasShotsRemaining: 0,
  aquaCleanCupsUsed: 120,
};

function findDrinkMeta(id: Philips5500DrinkId): PhilipsDrinkMeta {
  return PHILIPS_DRINK_CATALOG.find((d) => d.id === id) ?? PHILIPS_DRINK_CATALOG[0];
}

function hopperStepToUm(step: number): number {
  const clamped = Math.max(1, Math.min(12, Math.round(step)));
  return Math.round(250 + ((clamped - 1) / 11) * 330);
}

function renderCeramicHopperDialSvg(step: number): string {
  const clamped = Math.max(1, Math.min(12, Math.round(step)));
  const angleDeg = -135 + ((clamped - 1) / 11) * 270;
  const ticks: string[] = [];
  for (let s = 1; s <= 12; s++) {
    const a = (-135 + ((s - 1) / 11) * 270 - 90) * (Math.PI / 180);
    const rIn = s === clamped ? 28 : 30;
    const rOut = 37;
    const x1 = (42 + rIn * Math.cos(a)).toFixed(1);
    const y1 = (42 + rIn * Math.sin(a)).toFixed(1);
    const x2 = (42 + rOut * Math.cos(a)).toFixed(1);
    const y2 = (42 + rOut * Math.sin(a)).toFixed(1);
    ticks.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${s === clamped ? '#F5BE4F' : 'rgba(246,243,236,0.42)'}" stroke-width="${s === clamped ? '2.6' : '1.4'}" stroke-linecap="round"/>`,
    );
  }
  return `
    <svg viewBox="0 0 84 84" width="76" height="76" role="img" aria-label="Philips 5500 internal ceramic hopper dial at Step ${clamped} of 12">
      <circle cx="42" cy="42" r="40" fill="#0d2017"/>
      ${ticks.join('')}
      <circle cx="42" cy="42" r="24" fill="#1f4734"/>
      <circle cx="42" cy="42" r="20" fill="#183628"/>
      <g transform="rotate(${angleDeg.toFixed(1)} 42 42)">
        <line x1="42" y1="42" x2="42" y2="19" stroke="#f5be4f" stroke-width="3" stroke-linecap="round"/>
        <circle cx="42" cy="21" r="2.2" fill="#c84620"/>
      </g>
      <text x="42" y="46" text-anchor="middle" fill="#fffaf0" font-size="13" font-weight="800" font-family="Plus Jakarta Sans, sans-serif">${clamped}</text>
    </svg>
  `;
}

function renderBeanPipsSvg(count: number): string {
  const pips: string[] = [];
  for (let i = 0; i < count; i++) {
    const cx = 6 + i * 11;
    pips.push(
      `<ellipse cx="${cx}" cy="7" rx="4.2" ry="5.6" fill="currentColor" opacity="0.92"/><path d="M${cx - 0.6} 2.4c1.2 2.4 1.2 6.8 0 9.2" stroke="#183628" stroke-width="1.1" fill="none" stroke-linecap="round"/>`,
    );
  }
  return `<svg viewBox="0 0 ${Math.max(12, count * 11 + 2)} 14" width="${Math.max(12, count * 11 + 2)}" height="14" aria-hidden="true">${pips.join('')}</svg>`;
}

export function createPhilips5500Cockpit(actions: UiActions): Philips5500CockpitController {
  const root = document.createElement('section');
  root.className = 'bt-philips-cockpit kp-hidden';
  root.dataset.philipsCockpit = '1';
  root.setAttribute('aria-label', 'Philips 5500 LatteGo 20-Drink Front-Panel Cockpit');

  let activeGroup: PhilipsDrinkGroupId = 'black';
  let localState: Philips5500MachineState = { ...DEFAULT_PHILIPS_STATE };
  let latestVm: UiViewModel | null = null;

  root.innerHTML = `
    <div class="bt-xbloom-cockpit__head">
      <div class="bt-xbloom-cockpit__titles">
        <span class="bt-lab-kicker">PHILIPS 5500 LATTEGO &middot; 20-DRINK FRONT PANEL</span>
        <h2 class="bt-lab-bezel__title" style="display:inline-flex;align-items:center;gap:8px;">${renderBrewMethodIcon('philips5500', { size: 22 })}<span>Philips 5500 LatteGo Cockpit</span></h2>
      </div>
      <button type="button" id="bt-philips-match-bean" class="bt-btn bt-btn--compact bt-btn--terracotta" data-ph-match-bean="1">
        ${renderUiIcon('brewer', { size: 15 })}
        <span>Match Active Bean</span>
      </button>
    </div>

    <div class="bt-xbloom-reconcile bt-tnum" data-ph-summary="1">
      Americano &middot; Hopper Step 4 (~340 &micro;m) &middot; 4 Beans (~10.4g) &middot; 40mL + 120mL &middot; High (201&deg;F)
    </div>

    <div class="bt-philips-section">
      <div class="bt-xbloom-cradle-track bt-philips-group-tabs" role="tablist" aria-label="Philips 5500 drink categories">
        <button type="button" class="bt-lab-mode-btn" role="tab" data-ph-group="black" aria-selected="true" aria-pressed="true">Black (7)</button>
        <button type="button" class="bt-lab-mode-btn" role="tab" data-ph-group="milk" aria-selected="false" aria-pressed="false">LatteGo (5)</button>
        <button type="button" class="bt-lab-mode-btn" role="tab" data-ph-group="iced" aria-selected="false" aria-pressed="false">Iced (8)</button>
      </div>
      <div class="bt-philips-drink-grid" data-ph-drinks="1"></div>
    </div>

    <div class="bt-philips-bars-grid">
      <div class="bt-philips-control-block">
        <div class="bt-row bt-row--between" style="gap:6px;">
          <span class="bt-xbloom-sublabel">Aroma Strength (1&ndash;5 Beans)</span>
          <span class="bt-philips-val bt-tnum" data-ph-aroma-val="1">4 Beans &middot; ~10.4g</span>
        </div>
        <div class="bt-philips-5col" role="group" aria-label="Aroma strength beans" data-ph-aroma-row="1"></div>
      </div>

      <div class="bt-philips-control-block">
        <div class="bt-row bt-row--between" style="gap:6px;">
          <span class="bt-xbloom-sublabel">Coffee Length (1&ndash;3 Bars)</span>
          <span class="bt-philips-val bt-tnum" data-ph-coffee-val="1">Bar 2 &middot; 40 mL</span>
        </div>
        <div class="bt-philips-3col" role="group" aria-label="Coffee length bars" data-ph-coffee-row="1"></div>
      </div>

      <div class="bt-philips-control-block kp-hidden" data-ph-milk-block="1">
        <div class="bt-row bt-row--between" style="gap:6px;">
          <span class="bt-xbloom-sublabel">LatteGo Milk Foam (0&ndash;3 Bars) &amp; Milk Type</span>
          <span class="bt-philips-val bt-tnum" data-ph-milk-val="1">Bar 2 &middot; 120 mL</span>
        </div>
        <div class="bt-philips-4col" role="group" aria-label="LatteGo milk foam bars" data-ph-milk-row="1"></div>
        <div class="bt-philips-milk-types" role="group" aria-label="LatteGo milk type" data-ph-milk-types="1"></div>
        <p class="bt-philips-milk-note" data-ph-milk-note="1"></p>
      </div>

      <div class="bt-philips-control-block kp-hidden" data-ph-water-block="1">
        <div class="bt-row bt-row--between" style="gap:6px;">
          <span class="bt-xbloom-sublabel">Hot Water Bypass (0&ndash;3 Bars)</span>
          <span class="bt-philips-val bt-tnum" data-ph-water-val="1">Bar 2 &middot; 120 mL</span>
        </div>
        <div class="bt-philips-4col" role="group" aria-label="Americano hot water bars" data-ph-water-row="1"></div>
      </div>

      <div class="bt-philips-control-block kp-hidden" data-ph-travel-block="1">
        <span class="bt-xbloom-sublabel">Travel Mug Volume</span>
        <div class="bt-philips-3col" role="group" aria-label="Travel mug volume" data-ph-travel-row="1"></div>
      </div>

      <div class="bt-philips-control-block kp-hidden" data-ph-ice-block="1">
        <div class="bt-row bt-row--between" style="gap:6px;">
          <span class="bt-xbloom-sublabel">Ice Cubes in Glass</span>
          <span class="bt-philips-val bt-tnum" data-ph-ice-val="1">150 g</span>
        </div>
        <div class="bt-philips-3col" role="group" aria-label="Ice grams in glass" data-ph-ice-row="1"></div>
      </div>

      <div class="bt-philips-control-block">
        <span class="bt-xbloom-sublabel">Water Temperature</span>
        <div class="bt-philips-3col" role="group" aria-label="Philips water temperature" data-ph-temp-row="1"></div>
      </div>

      <div class="bt-philips-control-block">
        <span class="bt-xbloom-sublabel">Shot &amp; Chute Modifiers</span>
        <div class="bt-philips-3col" role="group" aria-label="Philips modifiers" data-ph-mod-row="1"></div>
      </div>
    </div>

    <div class="bt-philips-hopper-card">
      <div class="bt-philips-hopper-card__top">
        <div data-ph-hopper-dial="1">${renderCeramicHopperDialSvg(4)}</div>
        <div class="bt-philips-hopper-card__copy">
          <span class="bt-xbloom-sublabel">12-Step Internal Ceramic Hopper</span>
          <strong class="bt-philips-hopper-val bt-tnum" data-ph-hopper-val="1">Hopper Step 4 &middot; ~340 &micro;m &middot; Medium-Fine, Balanced</strong>
          <div class="bt-row" style="gap:6px;margin-top:4px;">
            <button type="button" id="bt-philips-hopper-finer" class="bt-xbloom-ghost-btn" data-ph-hopper-delta="-1">&minus;1 Finer</button>
            <button type="button" id="bt-philips-hopper-coarser" class="bt-xbloom-ghost-btn" data-ph-hopper-delta="1">+1 Coarser</button>
          </div>
        </div>
      </div>
      <div class="bt-xbloom-safety-note" role="note">
        Turn hopper knob ONLY while grinding &middot; 1 step at a time &middot; SAS settles in 3&ndash;5 shots
      </div>
    </div>

    <div class="bt-philips-trackers bt-tnum">
      <div class="bt-philips-tracker-cell">
        <span class="bt-xbloom-sublabel">SAS Bean-Adapt Settling</span>
        <strong data-ph-sas-text="1">Settled (0 shots left)</strong>
        <button type="button" class="bt-xbloom-ghost-btn" data-ph-sas-log="1" style="margin-top:4px;">Log 1 Settling Shot</button>
      </div>
      <div class="bt-philips-tracker-cell">
        <span class="bt-xbloom-sublabel">AquaClean Filter Life</span>
        <strong data-ph-aqua-text="1">120 / 625 cups</strong>
        <div class="bt-row" style="gap:6px;margin-top:4px;">
          <button type="button" class="bt-xbloom-ghost-btn" data-ph-aqua-add="1">+1 Cup</button>
          <button type="button" class="bt-xbloom-ghost-btn" data-ph-aqua-reset="1">New Filter</button>
        </div>
      </div>
    </div>
  `;

  const summaryEl = root.querySelector('[data-ph-summary]') as HTMLElement;
  const drinksEl = root.querySelector('[data-ph-drinks]') as HTMLElement;
  const aromaValEl = root.querySelector('[data-ph-aroma-val]') as HTMLElement;
  const aromaRowEl = root.querySelector('[data-ph-aroma-row]') as HTMLElement;
  const coffeeValEl = root.querySelector('[data-ph-coffee-val]') as HTMLElement;
  const coffeeRowEl = root.querySelector('[data-ph-coffee-row]') as HTMLElement;
  const milkBlockEl = root.querySelector('[data-ph-milk-block]') as HTMLElement;
  const milkValEl = root.querySelector('[data-ph-milk-val]') as HTMLElement;
  const milkRowEl = root.querySelector('[data-ph-milk-row]') as HTMLElement;
  const milkTypesEl = root.querySelector('[data-ph-milk-types]') as HTMLElement;
  const milkNoteEl = root.querySelector('[data-ph-milk-note]') as HTMLElement;
  const waterBlockEl = root.querySelector('[data-ph-water-block]') as HTMLElement;
  const waterValEl = root.querySelector('[data-ph-water-val]') as HTMLElement;
  const waterRowEl = root.querySelector('[data-ph-water-row]') as HTMLElement;
  const travelBlockEl = root.querySelector('[data-ph-travel-block]') as HTMLElement;
  const travelRowEl = root.querySelector('[data-ph-travel-row]') as HTMLElement;
  const iceBlockEl = root.querySelector('[data-ph-ice-block]') as HTMLElement;
  const iceValEl = root.querySelector('[data-ph-ice-val]') as HTMLElement;
  const iceRowEl = root.querySelector('[data-ph-ice-row]') as HTMLElement;
  const tempRowEl = root.querySelector('[data-ph-temp-row]') as HTMLElement;
  const modRowEl = root.querySelector('[data-ph-mod-row]') as HTMLElement;
  const hopperDialEl = root.querySelector('[data-ph-hopper-dial]') as HTMLElement;
  const hopperValEl = root.querySelector('[data-ph-hopper-val]') as HTMLElement;
  const sasTextEl = root.querySelector('[data-ph-sas-text]') as HTMLElement;
  const sasLogBtn = root.querySelector('[data-ph-sas-log]') as HTMLButtonElement;
  const aquaTextEl = root.querySelector('[data-ph-aqua-text]') as HTMLElement;

  const commitPatch = (patch: Partial<Philips5500MachineState>): void => {
    localState = { ...localState, ...patch };
    actions.onUpdatePhilipsMachine?.(patch);
    renderState();
  };

  const renderState = (): void => {
    const s = localState;
    const drink = findDrinkMeta(s.drink);
    const tempUnit = latestVm?.tempUnit ?? 'F';
    const tempLabel =
      s.temp === 'low'
        ? tempUnit === 'C'
          ? 'Low (88°C)'
          : 'Low (190°F)'
        : s.temp === 'medium'
          ? tempUnit === 'C'
            ? 'Med (91°C)'
            : 'Med (196°F)'
          : tempUnit === 'C'
            ? 'High (94°C)'
            : 'High (201°F)';

    const baseDose = s.scoopMode ? 8.5 : AROMA_PUCK_GRAMS[s.aromaStrength];
    const totalDose = baseDose * (s.twoX && drink.supportsTwoX ? 2 : 1) + (s.extraShot ? 8.8 : 0);
    const coffeeMl =
      drink.coffeeMlByBar[s.coffeeBar - 1] * (s.twoX && drink.supportsTwoX ? 2 : 1) +
      (s.extraShot ? 30 : 0);
    const milkMl = drink.supportsMilk ? drink.milkMlByBar[s.milkBar] : 0;
    const waterMl = drink.supportsWater ? drink.waterMlByBar[s.waterBar] : 0;
    const um = hopperStepToUm(s.hopperStep);

    const liquidParts = [`${coffeeMl}mL coffee`];
    if (waterMl > 0) liquidParts.push(`+${waterMl}mL water`);
    if (milkMl > 0) liquidParts.push(`+${milkMl}mL ${s.milkType === 'none' ? 'milk' : s.milkType}`);
    if (drink.isIced) liquidParts.push(`+${s.iceG}g ice`);
    summaryEl.textContent = `${drink.label} · Hopper Step ${s.hopperStep} (~${um} µm) · ${s.scoopMode ? 'Pre-Ground Scoop' : `${s.aromaStrength} Beans`}${s.extraShot ? ' + ExtraShot' : ''} (~${totalDose.toFixed(1)}g) · ${liquidParts.join(' ')} · ${tempLabel}`;

    root.querySelectorAll<HTMLElement>('[data-ph-group]').forEach((btn) => {
      const sel = btn.dataset.phGroup === activeGroup;
      btn.setAttribute('aria-selected', sel ? 'true' : 'false');
      btn.setAttribute('aria-pressed', sel ? 'true' : 'false');
    });

    const groupDrinks = PHILIPS_DRINK_CATALOG.filter((d) => d.group === activeGroup);
    drinksEl.innerHTML = groupDrinks
      .map(
        (d) => `
          <button type="button" class="bt-xbloom-ghost-btn bt-philips-drink-btn" data-ph-drink="${d.id}" aria-pressed="${d.id === s.drink ? 'true' : 'false'}">
            <span>${escapeHtml(d.label)}</span>
          </button>
        `,
      )
      .join('');

    aromaValEl.textContent = s.scoopMode
      ? 'Pre-Ground Scoop (~8.5g)'
      : `${s.aromaStrength} ${s.aromaStrength === 1 ? 'Bean' : 'Beans'} · ~${AROMA_PUCK_GRAMS[s.aromaStrength].toFixed(1)}g`;
    aromaRowEl.innerHTML = ([1, 2, 3, 4, 5] as const)
      .map(
        (n) => `
          <button type="button" id="bt-philips-aroma-${n}" class="bt-xbloom-rpm-key bt-philips-bean-btn" data-ph-aroma="${n}" aria-pressed="${!s.scoopMode && s.aromaStrength === n ? 'true' : 'false'}" ${s.scoopMode ? 'disabled' : ''}>
            ${renderBeanPipsSvg(n)}
            <span class="bt-tnum">${n}</span>
          </button>
        `,
      )
      .join('');

    coffeeValEl.textContent = `Bar ${s.coffeeBar} · ${drink.coffeeMlByBar[s.coffeeBar - 1]} mL`;
    coffeeRowEl.innerHTML = ([1, 2, 3] as const)
      .map(
        (b) => `
          <button type="button" class="bt-xbloom-ghost-btn bt-tnum" data-ph-coffee-bar="${b}" aria-pressed="${s.coffeeBar === b ? 'true' : 'false'}">
            Bar ${b} (${drink.coffeeMlByBar[b - 1]}mL)
          </button>
        `,
      )
      .join('');

    milkBlockEl.classList.toggle('kp-hidden', !drink.supportsMilk);
    if (drink.supportsMilk) {
      milkValEl.textContent =
        s.milkBar === 0 ? 'Off (0 mL)' : `Bar ${s.milkBar} · ${drink.milkMlByBar[s.milkBar]} mL`;
      milkRowEl.innerHTML = ([0, 1, 2, 3] as const)
        .map(
          (b) => `
            <button type="button" class="bt-xbloom-ghost-btn bt-tnum" data-ph-milk-bar="${b}" aria-pressed="${s.milkBar === b ? 'true' : 'false'}">
              ${b === 0 ? 'Off' : `Bar ${b} (${drink.milkMlByBar[b]}mL)`}
            </button>
          `,
        )
        .join('');
      milkTypesEl.innerHTML = MILK_OPTIONS.map(
        (m) => `
          <button type="button" class="bt-xbloom-chip-btn" data-ph-milk-type="${m.id}" aria-pressed="${s.milkType === m.id ? 'true' : 'false'}">
            ${escapeHtml(m.label)}
          </button>
        `,
      ).join('');
      const MILK_PAIRING_NOTES: Record<Philips5500MachineState['milkType'], string> = {
        whole: 'Whole milk builds dense, glossy microfoam in LatteGo and balances medium-dark roasts.',
        oat: 'Barista oat milk highlights berry and caramel notes; keep LatteGo chilled for creamy foam.',
        almond: 'Almond milk yields a lighter nutty finish; bump Aroma Strength +1 bean if drink tastes thin.',
        soy: 'Soy milk steams silky and neutral; works best at Medium water temp to prevent curdling.',
        skim: 'Skim milk whips airy, high-volume cappuccino foam with brighter espresso punch.',
        none: 'No milk selected: drink will brew black without engaging the LatteGo carafe.',
      };
      milkNoteEl.textContent = MILK_PAIRING_NOTES[s.milkType] ?? MILK_PAIRING_NOTES.whole;
    }

    waterBlockEl.classList.toggle('kp-hidden', !drink.supportsWater);
    if (drink.supportsWater) {
      waterValEl.textContent =
        s.waterBar === 0 ? 'Off (0 mL)' : `Bar ${s.waterBar} · ${drink.waterMlByBar[s.waterBar]} mL`;
      waterRowEl.innerHTML = ([0, 1, 2, 3] as const)
        .map(
          (b) => `
            <button type="button" class="bt-xbloom-ghost-btn bt-tnum" data-ph-water-bar="${b}" aria-pressed="${s.waterBar === b ? 'true' : 'false'}">
              ${b === 0 ? 'Off' : `Bar ${b} (${drink.waterMlByBar[b]}mL)`}
            </button>
          `,
        )
        .join('');
    }

    travelBlockEl.classList.toggle('kp-hidden', s.drink !== 'travel_mug');
    if (s.drink === 'travel_mug') {
      travelRowEl.innerHTML = ([240, 360, 470] as const)
        .map(
          (ml) => `
            <button type="button" class="bt-xbloom-ghost-btn bt-tnum" data-ph-travel-ml="${ml}" aria-pressed="${s.travelSizeMl === ml ? 'true' : 'false'}">${ml} mL</button>
          `,
        )
        .join('');
    }

    iceBlockEl.classList.toggle('kp-hidden', !drink.isIced);
    if (drink.isIced) {
      iceValEl.textContent = `${s.iceG} g ice`;
      iceRowEl.innerHTML = ([120, 150, 180] as const)
        .map(
          (g) => `
            <button type="button" class="bt-xbloom-ghost-btn bt-tnum" data-ph-ice-g="${g}" aria-pressed="${s.iceG === g ? 'true' : 'false'}">${g}g Ice</button>
          `,
        )
        .join('');
    }

    const temps: ReadonlyArray<{ id: Philips5500TempLevel; label: string }> = [
      { id: 'low', label: tempUnit === 'C' ? 'Low (88°C)' : 'Low (190°F)' },
      { id: 'medium', label: tempUnit === 'C' ? 'Med (91°C)' : 'Med (196°F)' },
      { id: 'high', label: tempUnit === 'C' ? 'High (94°C)' : 'High (201°F)' },
    ];
    tempRowEl.innerHTML = temps
      .map(
        (t) => `
          <button type="button" class="bt-xbloom-ghost-btn bt-tnum" data-ph-temp="${t.id}" aria-pressed="${s.temp === t.id ? 'true' : 'false'}">${t.label}</button>
        `,
      )
      .join('');

    modRowEl.innerHTML = `
      <button type="button" id="bt-philips-extrashot" class="bt-xbloom-ghost-btn" data-ph-toggle="extraShot" aria-pressed="${s.extraShot ? 'true' : 'false'}">Extra Shot (+Ristretto)</button>
      <button type="button" id="bt-philips-twox" class="bt-xbloom-ghost-btn" data-ph-toggle="twoX" aria-pressed="${s.twoX && drink.supportsTwoX ? 'true' : 'false'}" ${drink.supportsTwoX ? '' : 'disabled'}>2&times; Twin Cup</button>
      <button type="button" id="bt-philips-scoop" class="bt-xbloom-ghost-btn" data-ph-toggle="scoopMode" aria-pressed="${s.scoopMode ? 'true' : 'false'}">Pre-Ground Scoop</button>
    `;

    const finenessTag =
      s.hopperStep <= 3
        ? 'Fine, Light Roasts'
        : s.hopperStep <= 6
          ? 'Medium-Fine, Balanced'
          : s.hopperStep <= 9
            ? 'Medium, Dark / Oily'
            : 'Coarse, Long Coffee';
    hopperDialEl.innerHTML = renderCeramicHopperDialSvg(s.hopperStep);
    hopperValEl.textContent = `Hopper Step ${s.hopperStep} · ~${um} µm · ${finenessTag}`;

    const sasSettled = s.sasShotsRemaining <= 0;
    sasTextEl.textContent = sasSettled
      ? 'Settled (SAS dialed)'
      : `${s.sasShotsRemaining} ${s.sasShotsRemaining === 1 ? 'shot' : 'shots'} left to settle`;
    sasLogBtn.disabled = sasSettled;
    sasLogBtn.textContent = sasSettled ? 'SAS Settled' : 'Log 1 Settling Shot';
    const aquaPct = Math.max(0, Math.min(100, Math.round(((625 - s.aquaCleanCupsUsed) / 625) * 100)));
    aquaTextEl.textContent = `${s.aquaCleanCupsUsed} / 625 cups (${aquaPct}% left)`;
  };

  const update = (vm: UiViewModel): void => {
    latestVm = vm;
    const isPhilips = String(vm.activeMethodId) === 'philips5500';
    root.classList.toggle('kp-hidden', !isPhilips);
    if (!isPhilips) return;

    if (vm.philipsMachine) {
      localState = { ...DEFAULT_PHILIPS_STATE, ...vm.philipsMachine };
      const drinkMeta = findDrinkMeta(localState.drink);
      if (activeGroup !== drinkMeta.group) {
        activeGroup = drinkMeta.group;
      }
    }
    renderState();
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-ph-match-bean]')) {
      if (actions.onMatchPhilipsMachineToActiveBean) {
        actions.onMatchPhilipsMachineToActiveBean();
      } else {
        const bag = latestVm?.coffees.find((c) => c.id === latestVm?.activeCoffeeId);
        const isLight = bag?.roastLevel === 'light' || bag?.roastLevel === 'medium_light';
        const isDark = bag?.roastLevel === 'medium_dark' || bag?.roastLevel === 'dark';
        commitPatch({
          hopperStep: isLight ? 3 : isDark ? 6 : 4,
          aromaStrength: isLight ? 5 : isDark ? 3 : 4,
          temp: isLight ? 'high' : isDark ? 'low' : 'medium',
          sasShotsRemaining: 3,
        });
      }
      return;
    }

    const groupBtn = target.closest<HTMLElement>('[data-ph-group]');
    if (groupBtn?.dataset.phGroup) {
      activeGroup = groupBtn.dataset.phGroup as PhilipsDrinkGroupId;
      renderState();
      return;
    }

    const drinkBtn = target.closest<HTMLElement>('[data-ph-drink]');
    if (drinkBtn?.dataset.phDrink) {
      const nextDrinkId = drinkBtn.dataset.phDrink as Philips5500DrinkId;
      const meta = findDrinkMeta(nextDrinkId);
      commitPatch({
        drink: nextDrinkId,
        milkBar: meta.supportsMilk ? (localState.milkBar || meta.defaultMilkBar) : 0,
        waterBar: meta.supportsWater ? (localState.waterBar || meta.defaultWaterBar) : 0,
        twoX: meta.supportsTwoX ? localState.twoX : false,
      });
      return;
    }

    const aromaBtn = target.closest<HTMLElement>('[data-ph-aroma]');
    if (aromaBtn?.dataset.phAroma) {
      const n = Number(aromaBtn.dataset.phAroma) as 1 | 2 | 3 | 4 | 5;
      commitPatch({ aromaStrength: n, scoopMode: false });
      return;
    }

    const coffeeBarBtn = target.closest<HTMLElement>('[data-ph-coffee-bar]');
    if (coffeeBarBtn?.dataset.phCoffeeBar) {
      commitPatch({ coffeeBar: Number(coffeeBarBtn.dataset.phCoffeeBar) as 1 | 2 | 3 });
      return;
    }

    const milkBarBtn = target.closest<HTMLElement>('[data-ph-milk-bar]');
    if (milkBarBtn?.dataset.phMilkBar !== undefined) {
      commitPatch({ milkBar: Number(milkBarBtn.dataset.phMilkBar) as 0 | 1 | 2 | 3 });
      return;
    }

    const milkTypeBtn = target.closest<HTMLElement>('[data-ph-milk-type]');
    if (milkTypeBtn?.dataset.phMilkType) {
      commitPatch({ milkType: milkTypeBtn.dataset.phMilkType as Philips5500MachineState['milkType'] });
      return;
    }

    const waterBarBtn = target.closest<HTMLElement>('[data-ph-water-bar]');
    if (waterBarBtn?.dataset.phWaterBar !== undefined) {
      commitPatch({ waterBar: Number(waterBarBtn.dataset.phWaterBar) as 0 | 1 | 2 | 3 });
      return;
    }

    const travelBtn = target.closest<HTMLElement>('[data-ph-travel-ml]');
    if (travelBtn?.dataset.phTravelMl) {
      commitPatch({ travelSizeMl: Number(travelBtn.dataset.phTravelMl) as 240 | 360 | 470 });
      return;
    }

    const iceBtn = target.closest<HTMLElement>('[data-ph-ice-g]');
    if (iceBtn?.dataset.phIceG) {
      commitPatch({ iceG: Number(iceBtn.dataset.phIceG) });
      return;
    }

    const tempBtn = target.closest<HTMLElement>('[data-ph-temp]');
    if (tempBtn?.dataset.phTemp) {
      commitPatch({ temp: tempBtn.dataset.phTemp as Philips5500TempLevel });
      return;
    }

    const modBtn = target.closest<HTMLElement>('[data-ph-toggle]');
    if (modBtn?.dataset.phToggle) {
      const key = modBtn.dataset.phToggle as 'extraShot' | 'twoX' | 'scoopMode';
      commitPatch({ [key]: !localState[key] });
      return;
    }

    const hopperBtn = target.closest<HTMLElement>('[data-ph-hopper-delta]');
    if (hopperBtn?.dataset.phHopperDelta) {
      const delta = Number(hopperBtn.dataset.phHopperDelta);
      const nextStep = Math.max(1, Math.min(12, localState.hopperStep + delta));
      if (nextStep !== localState.hopperStep) {
        commitPatch({ hopperStep: nextStep, sasShotsRemaining: 3 });
      }
      return;
    }

    if (target.closest('[data-ph-sas-log]')) {
      if (localState.sasShotsRemaining <= 0) return;
      commitPatch({ sasShotsRemaining: Math.max(0, localState.sasShotsRemaining - 1) });
      return;
    }

    if (target.closest('[data-ph-aqua-add]')) {
      commitPatch({ aquaCleanCupsUsed: Math.min(625, localState.aquaCleanCupsUsed + 1) });
      return;
    }

    if (target.closest('[data-ph-aqua-reset]')) {
      commitPatch({ aquaCleanCupsUsed: 0 });
    }
  };

  root.addEventListener('click', onClick);
  renderState();

  return {
    element: root,
    update,
    dispose(): void {
      root.removeEventListener('click', onClick);
    },
  };
}
