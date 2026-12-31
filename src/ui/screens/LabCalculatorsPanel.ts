/**
 * BeanTelligence — Coffee Lab Sub-Area 2: 6 Custom SVG Scientific Calculators (`LabCalculatorsPanel.ts`)
 *
 * Powered 100% by `src/core/calculators/coffeeCalculators.ts`:
 *  1. Ratio, Beverage Yield, Bypass Dilution (invariant EY%) & Flash-Iced Solver
 *  2. Bidirectional Refractometer `TDS% / Brix <-> EY%` (Percolation vs Immersion + L_ret)
 *  3. Pharmacokinetic 24h Caffeine Half-Life & Bedtime Cutoff Curve (Arabica/Robusta/Blend/Decaf)
 *  4. 2-Bag Value, Cost-Per-Cup, Burn-Down & Yearly Savings (`12 * monthly`, synced to shelf/priceBags)
 *  5. Custom GH/KH IUPAC Water Mineral & Tap+RO Blend Builder (1,000x / 10,000x / Dry g)
 *  6. Dual-Rotary-Dial 29-Grinder Setting Translator (incl. xBloom Omni Steps + RPM)
 *
 * Hostile-Input Safety (`BT-103`): Every numeric field clamps safely on input (0 NaN/Infinity)
 * and resyncs `.value` on `blur` & `change`.
 */

import type { BrewMethodId, DecafProcess } from '../../core/contracts.ts';
import {
  bagEconomicsInputFromSavedRecord,
  calculateCustomWaterMinerals,
  compareTwoBagsValue,
  formatGrinderSetting,
  getGrinderProfile,
  GRINDER_PROFILES,
  solveBrewRatioAndYield,
  solveCaffeineBedtimeTimeline,
  solveConcentrateBypassDilution,
  solveFlashIcedSplit,
  solveRefractometerExtraction,
  solveTapRoWaterBlend,
  translateGrinderSettingAcrossCatalog,
  type BagEconomicsInput,
  type CaffeineDrinkEstimateInput,
  type CaffeineSpeciesOrCultivar,
} from '../../core/index.ts';
import {
  createTactileSelectDropdown,
  type TactileSelectGroup,
} from '../components/TactileSelectDropdown.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type { UiActions, UiViewModel } from '../types.ts';
import { escapeHtml } from '../utils/formatters.ts';
import {
  formatCurrencySymbol,
  renderCaffeineDecayCurveSvg,
  renderDualBagBurnDownSvg,
  renderDualGrinderDialsSvg,
  renderRefractometerPrismSvg,
  renderWaterMineralFlaskSvg,
  renderYieldBypassCarafeSvg,
} from '../utils/labCalculatorInstruments.ts';
import {
  buildChronologicalTryNumberMap,
  getTastingMeasuredTdsPct,
} from '../utils/sprint16PalateHelpers.ts';

export type LabCalculatorId = 'yield' | 'refractometer' | 'caffeine' | 'value' | 'water' | 'grinder';

export interface LabSubPanelController {
  readonly element: HTMLElement;
  update(vm: UiViewModel): void;
  dispose(): void;
}

function parseClamped(raw: string, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!raw.trim() || !Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function formatBoundValue(val: number, decimals: number): string {
  return decimals <= 0 ? String(Math.round(val)) : Number(val.toFixed(decimals)).toString();
}

function parseTimeToMinutes(hhmm: string, fallback: number): number {
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  const h = Math.max(0, Math.min(23, Number(m[1])));
  const min = Math.max(0, Math.min(59, Number(m[2])));
  return h * 60 + min;
}

function minutesToTimeInput(mins: number): string {
  const norm = ((Math.round(mins) % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

interface WaterPresetSpec {
  readonly id: string;
  readonly label: string;
  readonly gh: number;
  readonly kh: number;
  readonly mgPct: number;
  readonly buffer: 'nahco3' | 'khco3';
}

const WATER_PRESETS: readonly WaterPresetSpec[] = [
  { id: 'sca', label: 'SCA Target', gh: 68, kh: 40, mgPct: 70, buffer: 'nahco3' },
  { id: 'hendon', label: 'Hendon', gh: 80, kh: 25, mgPct: 75, buffer: 'nahco3' },
  { id: 'bh4', label: 'BH #4', gh: 80, kh: 40, mgPct: 100, buffer: 'nahco3' },
  { id: 'clarity', label: 'Light Clarity', gh: 48, kh: 20, mgPct: 80, buffer: 'khco3' },
  { id: 'boiler', label: 'Boiler-Safe', gh: 45, kh: 35, mgPct: 100, buffer: 'khco3' },
];

export function createLabCalculatorsPanel(actions?: UiActions): LabSubPanelController {
  const root = document.createElement('div');
  root.className = 'bt-lab-subpanel';
  root.dataset.labCalcRoot = '1';

  let activeCalc: LabCalculatorId = 'yield';
  let latestVm: UiViewModel | null = null;

  // ---- Calc 1 State (Yield / Bypass / Iced) ----
  let c1Mode: 'yield' | 'bypass' | 'iced' = 'yield';
  let c1YieldDir: 'water_to_cup' | 'cup_to_water' | 'target_strength_to_ratio' = 'water_to_cup';
  let c1MethodId: BrewMethodId = 'v60';
  let c1DoseG = 18;
  let c1WaterG = 300;
  let c1DesiredCupG = 250;
  let c1Ratio = 16.5;
  let c1Retention = 2.0;
  let c1TargetTds = 1.35;
  let c1TargetEy = 20.0;
  let c1BypassMode: 'target_tds' | 'add_water' = 'target_tds';
  let c1ConcG = 160;
  let c1ConcTds = 2.1;
  let c1BypassTargetTds = 1.35;
  let c1BypassWaterG = 85;
  let c1BypassDoseG = 18;
  let c1IcedDoseG = 20;
  let c1IcedRatio = 15.5;
  let c1IcedSharePct = 38;

  // ---- Calc 2 State (Refractometer) ----
  let c2Physics: 'percolation' | 'immersion' = 'percolation';
  let c2InputBasis: 'beverage' | 'pour_water' = 'beverage';
  let c2Dir: 'tds_to_ey' | 'ey_to_tds' = 'tds_to_ey';
  let c2Unit: 'tds' | 'brix' = 'tds';
  let c2DoseG = 18;
  let c2BeverageG = 264;
  let c2PourWaterG = 300;
  let c2Retention = 2.0;
  let c2Reading = 1.38;
  let c2TargetEy = 20.0;
  let c2LastSyncedHardwareTds: number | null = null;
  let c2TargetTastingId = '';
  let c2TastingOptionsKey = '';
  const c2TastingLabelToId = new Map<string, string>();
  let c2LastSavedTdsNotice = '';

  // ---- Calc 3 State (Caffeine 24h) ----
  let c3WakeMin = 420; // 7:00 AM
  let c3BedMin = 1380; // 11:00 PM
  let c3HalfLifeH = 5.0;
  let c3ThresholdMg = 35;
  let c3Drinks: Array<{
    id: number;
    timeMin: number;
    doseG: number;
    methodId: BrewMethodId;
    species: CaffeineSpeciesOrCultivar;
    decaf: boolean;
    decafProcess?: DecafProcess;
  }> = [
    { id: 1, timeMin: 480, doseG: 18, methodId: 'v60', species: 'arabica', decaf: false },
    { id: 2, timeMin: 810, doseG: 18, methodId: 'espresso', species: 'arabica', decaf: false },
  ];
  let c3NextId = 3;

  // ---- Calc 4 State (2-Bag Value Comparator) ----
  let c4SyncedFromVm = false;
  let c4DoseG = 18;
  let c4CupsPerDay = 1.5;
  let c4CafePrice = 6.0;
  let c4BagA: BagEconomicsInput = {
    name: 'House Single Origin',
    price: 22.0,
    bagWeightG: 340,
    remainingG: 340,
    currency: '$',
  };
  let c4BagB: BagEconomicsInput = {
    name: 'Roaster Bulk 1 kg',
    price: 48.0,
    bagWeightG: 1000,
    remainingG: 1000,
    currency: '$',
  };
  let c4BagOptionsKey = '';
  const c4SavedLookup = new Map<string, BagEconomicsInput>();

  // ---- Calc 5 State (Water Chemistry) ----
  let c5Mode: 'remin' | 'blend' = 'remin';
  let c5DoseView: 'stock1000x' | 'drops10000x' | 'dry' = 'stock1000x';
  let c5VolumeL = 1.0;
  let c5Gh = 68;
  let c5Kh = 40;
  let c5MgPct = 70;
  let c5Buffer: 'nahco3' | 'khco3' = 'nahco3';
  let c5TapGh = 180;
  let c5TapKh = 110;
  let c5BlendTargetKh = 40;

  // ---- Calc 6 State (Dual-Rotary 29-Grinder Translator) ----
  let c6InitFromVm = false;
  let c6SourceId = 'fellow-ode-gen2';
  let c6TargetId = 'xbloom-omni';
  let c6SourceSetting = 5.0;
  let c6PinnedMicrons: number | null = null;
  let c6LastSwapOrigin: { grinderId: string; setting: number; microns: number } | null = null;
  const c6GrinderNameToId = new Map<string, string>();

  root.innerHTML = `
    <div class="bt-lab-rack" role="tablist" aria-label="Scientific coffee calculators">
      <button type="button" class="bt-lab-rack__key" role="tab" data-calc-tab="yield" aria-selected="true">Ratio &amp; Bypass</button>
      <button type="button" class="bt-lab-rack__key" role="tab" data-calc-tab="refractometer" aria-selected="false">Refractometer</button>
      <button type="button" class="bt-lab-rack__key" role="tab" data-calc-tab="caffeine" aria-selected="false">Caffeine 24h</button>
      <button type="button" class="bt-lab-rack__key" role="tab" data-calc-tab="value" aria-selected="false">Bag Value</button>
      <button type="button" class="bt-lab-rack__key" role="tab" data-calc-tab="water" aria-selected="false">Water GH/KH</button>
      <button type="button" class="bt-lab-rack__key" role="tab" data-calc-tab="grinder" aria-selected="false">Grinder Dial</button>
    </div>

    <!-- CALC 1: Ratio, Yield, Bypass & Flash-Iced -->
    <section class="bt-lab-tool-grid" data-calc-pane="yield" aria-label="Ratio, Beverage Yield, Bypass Dilution and Flash-Iced Calculator">
      <div class="bt-lab-bezel">
        <div class="bt-lab-bezel__head">
          <div class="bt-lab-bezel__titles">
            <span class="bt-lab-kicker">RATIO &amp; BYPASS MIXER</span>
            <h2 class="bt-lab-bezel__title" data-c1-title="1">Brew Ratio &amp; Cup Yield</h2>
          </div>
          <div class="bt-lab-mode-switch bt-lab-mode-switch--3" role="group" aria-label="Yield calculator mode">
            <button type="button" class="bt-lab-mode-btn" data-c1-mode="yield" aria-pressed="true">Yield</button>
            <button type="button" class="bt-lab-mode-btn" data-c1-mode="bypass" aria-pressed="false">Bypass</button>
            <button type="button" class="bt-lab-mode-btn" data-c1-mode="iced" aria-pressed="false">Flash Iced</button>
          </div>
        </div>
        <div data-c1-svg="1"></div>
        <div class="bt-lab-calc-readout bt-tnum" data-c1-readout="1" aria-live="polite"></div>
      </div>

      <div class="bt-lab-card">
        <div data-c1-controls="yield">
          <div class="kp-field">
            <span class="kp-label">Solve Direction</span>
            <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Yield solve direction">
              <button type="button" class="bt-sliding-track__opt" data-c1-dir="water_to_cup" aria-pressed="true">Pour &rarr; Cup</button>
              <button type="button" class="bt-sliding-track__opt" data-c1-dir="cup_to_water" aria-pressed="false">Cup &rarr; Pour</button>
              <button type="button" class="bt-sliding-track__opt" data-c1-dir="target_strength_to_ratio" aria-pressed="false">TDS &rarr; Ratio</button>
            </div>
          </div>

          <div class="kp-field" style="margin-top:10px;">
            <span class="kp-label">Brew Method (Percolation vs. Immersion)</span>
            <div data-c1-method-slot="1"></div>
          </div>

          <div class="bt-form-grid" style="margin-top:10px;">
            <div class="kp-field">
              <label class="kp-label" for="bt-c1-dose">Coffee Dose (g)</label>
              <input id="bt-c1-dose" class="kp-input kp-tnum" type="number" step="0.5" min="5" max="200" value="18" data-clamp-min="5" data-clamp-max="200" data-clamp-fb="18" data-clamp-dec="1" />
            </div>
            <div class="kp-field" data-c1-wrap-water="1">
              <label class="kp-label" for="bt-c1-water">Total Pour Water (g)</label>
              <input id="bt-c1-water" class="kp-input kp-tnum" type="number" step="5" min="20" max="3000" value="300" data-clamp-min="20" data-clamp-max="3000" data-clamp-fb="300" data-clamp-dec="0" />
            </div>
            <div class="kp-field kp-hidden" data-c1-wrap-cup="1">
              <label class="kp-label" for="bt-c1-cup">Desired Cup Yield (g)</label>
              <input id="bt-c1-cup" class="kp-input kp-tnum" type="number" step="5" min="15" max="2500" value="250" data-clamp-min="15" data-clamp-max="2500" data-clamp-fb="250" data-clamp-dec="0" />
            </div>
            <div class="kp-field" data-c1-wrap-ratio="1">
              <label class="kp-label" for="bt-c1-ratio">Brew Ratio (1 : X)</label>
              <input id="bt-c1-ratio" class="kp-input kp-tnum" type="number" step="0.5" min="1.2" max="24" value="16.5" data-clamp-min="1.2" data-clamp-max="24" data-clamp-fb="16.5" data-clamp-dec="1" />
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-c1-lret">Liquid Retained L<sub>ret</sub> (g/g)</label>
              <input id="bt-c1-lret" class="kp-input kp-tnum" type="number" step="0.1" min="0" max="4" value="2.0" data-clamp-min="0" data-clamp-max="4" data-clamp-fb="2.0" data-clamp-dec="2" />
            </div>
            <div class="kp-field kp-hidden" data-c1-wrap-tds="1">
              <label class="kp-label" for="bt-c1-tds">Target Cup TDS (%)</label>
              <input id="bt-c1-tds" class="kp-input kp-tnum" type="number" step="0.05" min="0.5" max="15" value="1.35" data-clamp-min="0.5" data-clamp-max="15" data-clamp-fb="1.35" data-clamp-dec="2" />
            </div>
            <div class="kp-field kp-hidden" data-c1-wrap-ey="1">
              <label class="kp-label" for="bt-c1-ey">Target EY (%)</label>
              <input id="bt-c1-ey" class="kp-input kp-tnum" type="number" step="0.5" min="12" max="28" value="20" data-clamp-min="12" data-clamp-max="28" data-clamp-fb="20" data-clamp-dec="1" />
            </div>
          </div>
        </div>

        <div class="kp-hidden" data-c1-controls="bypass">
          <div class="kp-field">
            <span class="kp-label">Bypass Solve Mode (EY% Remains 100% Invariant)</span>
            <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Bypass solve mode">
              <button type="button" class="bt-sliding-track__opt" data-c1-bmode="target_tds" aria-pressed="true">Target Final TDS%</button>
              <button type="button" class="bt-sliding-track__opt" data-c1-bmode="add_water" aria-pressed="false">Add Water (g)</button>
            </div>
          </div>
          <div class="bt-form-grid" style="margin-top:10px;">
            <div class="kp-field">
              <label class="kp-label" for="bt-c1-concg">Concentrate Yield (g)</label>
              <input id="bt-c1-concg" class="kp-input kp-tnum" type="number" step="5" min="15" max="2000" value="160" data-clamp-min="15" data-clamp-max="2000" data-clamp-fb="160" data-clamp-dec="0" />
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-c1-conctds">Initial Concentrate TDS (%)</label>
              <input id="bt-c1-conctds" class="kp-input kp-tnum" type="number" step="0.05" min="0.5" max="18" value="2.10" data-clamp-min="0.5" data-clamp-max="18" data-clamp-fb="2.1" data-clamp-dec="2" />
            </div>
            <div class="kp-field" data-c1-wrap-btarget="1">
              <label class="kp-label" for="bt-c1-btarget">Target Drinking TDS (%)</label>
              <input id="bt-c1-btarget" class="kp-input kp-tnum" type="number" step="0.05" min="0.4" max="15" value="1.35" data-clamp-min="0.4" data-clamp-max="15" data-clamp-fb="1.35" data-clamp-dec="2" />
            </div>
            <div class="kp-field kp-hidden" data-c1-wrap-bwater="1">
              <label class="kp-label" for="bt-c1-bwater">Bypass Water Added (g)</label>
              <input id="bt-c1-bwater" class="kp-input kp-tnum" type="number" step="5" min="0" max="2000" value="85" data-clamp-min="0" data-clamp-max="2000" data-clamp-fb="85" data-clamp-dec="0" />
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-c1-bdose">Dry Dose (g, for EY% Check)</label>
              <input id="bt-c1-bdose" class="kp-input kp-tnum" type="number" step="0.5" min="5" max="150" value="18" data-clamp-min="5" data-clamp-max="150" data-clamp-fb="18" data-clamp-dec="1" />
            </div>
          </div>
        </div>

        <div class="kp-hidden" data-c1-controls="iced">
          <div class="bt-form-grid">
            <div class="kp-field">
              <label class="kp-label" for="bt-c1-idose">Coffee Dose (g)</label>
              <input id="bt-c1-idose" class="kp-input kp-tnum" type="number" step="0.5" min="5" max="150" value="20" data-clamp-min="5" data-clamp-max="150" data-clamp-fb="20" data-clamp-dec="1" />
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-c1-iratio">Total Ratio (1 : X)</label>
              <input id="bt-c1-iratio" class="kp-input kp-tnum" type="number" step="0.5" min="10" max="22" value="15.5" data-clamp-min="10" data-clamp-max="22" data-clamp-fb="15.5" data-clamp-dec="1" />
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-c1-ishare">Carafe Ice Share (%)</label>
              <input id="bt-c1-ishare" class="kp-input kp-tnum" type="number" step="1" min="15" max="55" value="38" data-clamp-min="15" data-clamp-max="55" data-clamp-fb="38" data-clamp-dec="0" />
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- CALC 2: Bidirectional Refractometer TDS / Brix <-> EY% -->
    <section class="bt-lab-tool-grid kp-hidden" data-calc-pane="refractometer" aria-label="Refractometer Extraction Yield Calculator">
      <div class="bt-lab-bezel">
        <div class="bt-lab-bezel__head">
          <div class="bt-lab-bezel__titles">
            <span class="bt-lab-kicker">STRENGTH &amp; EXTRACTION</span>
            <h2 class="bt-lab-bezel__title">TDS% / Brix &harr; Extraction Yield</h2>
          </div>
          <div class="bt-lab-mode-switch" role="group" aria-label="Refractometer direction">
            <button type="button" class="bt-lab-mode-btn" data-c2-dir="tds_to_ey" aria-pressed="true">TDS &rarr; EY%</button>
            <button type="button" class="bt-lab-mode-btn" data-c2-dir="ey_to_tds" aria-pressed="false">EY% &rarr; TDS</button>
          </div>
        </div>
        <div data-c2-svg="1"></div>
        <div class="bt-lab-calc-readout bt-tnum" data-c2-readout="1" aria-live="polite"></div>
      </div>

      <div class="bt-lab-card">
        <div class="kp-field">
          <span class="kp-label">Extraction Physics Model</span>
          <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Extraction physics">
            <button type="button" class="bt-sliding-track__opt" data-c2-phys="percolation" aria-pressed="true">Percolation</button>
            <button type="button" class="bt-sliding-track__opt" data-c2-phys="immersion" aria-pressed="false">Immersion (Liang)</button>
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">Liquid Weight Basis</span>
          <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Liquid weight basis">
            <button type="button" class="bt-sliding-track__opt" data-c2-basis="beverage" aria-pressed="true">Cup Yield (g)</button>
            <button type="button" class="bt-sliding-track__opt" data-c2-basis="pour_water" aria-pressed="false"><span>Pour Water + L<sub>ret</sub></span></button>
          </div>
        </div>

        <div class="bt-form-grid">
          <div class="kp-field">
            <label class="kp-label" for="bt-c2-dose">Dry Coffee Dose (g)</label>
            <input id="bt-c2-dose" class="kp-input kp-tnum" type="number" step="0.5" min="5" max="200" value="18" data-clamp-min="5" data-clamp-max="200" data-clamp-fb="18" data-clamp-dec="1" />
          </div>
          <div class="kp-field" data-c2-wrap-bev="1">
            <label class="kp-label" for="bt-c2-bev">Beverage Yield in Cup (g)</label>
            <input id="bt-c2-bev" class="kp-input kp-tnum" type="number" step="1" min="15" max="2500" value="264" data-clamp-min="15" data-clamp-max="2500" data-clamp-fb="264" data-clamp-dec="1" />
          </div>
          <div class="kp-field kp-hidden" data-c2-wrap-water="1">
            <label class="kp-label" for="bt-c2-water">Total Pour Water (g)</label>
            <input id="bt-c2-water" class="kp-input kp-tnum" type="number" step="5" min="25" max="3000" value="300" data-clamp-min="25" data-clamp-max="3000" data-clamp-fb="300" data-clamp-dec="0" />
          </div>
          <div class="kp-field kp-hidden" data-c2-wrap-lret="1">
            <label class="kp-label" for="bt-c2-lret">Liquid Retained L<sub>ret</sub> (g/g)</label>
            <input id="bt-c2-lret" class="kp-input kp-tnum" type="number" step="0.1" min="0" max="4" value="2.0" data-clamp-min="0" data-clamp-max="4" data-clamp-fb="2.0" data-clamp-dec="2" />
          </div>
        </div>

        <div data-c2-wrap-reading="1">
          <div class="bt-form-grid">
            <div class="kp-field">
              <span class="kp-label">Meter Scale</span>
              <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Refractometer unit">
                <button type="button" class="bt-sliding-track__opt" data-c2-unit="tds" aria-pressed="true">TDS %</button>
                <button type="button" class="bt-sliding-track__opt" data-c2-unit="brix" aria-pressed="false">&deg;Brix (0.85&times;)</button>
              </div>
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-c2-val" data-c2-val-label="1">Measured TDS (%)</label>
              <input id="bt-c2-val" class="kp-input kp-tnum" type="number" step="0.02" min="0.2" max="24" value="1.38" data-clamp-min="0.2" data-clamp-max="24" data-clamp-fb="1.38" data-clamp-dec="2" />
            </div>
          </div>
          <div class="bt-difluid-row" style="margin-top:8px;">
            <button type="button" id="bt-lab-read-difluid" class="bt-btn bt-btn--compact bt-btn--clay" data-c2-difluid="real">
              ${renderUiIcon('refractometerPrism', { size: 16 })}
              <span>Read DiFluid R2</span>
            </button>
            <button type="button" id="bt-lab-sample-difluid" class="bt-btn bt-btn--compact bt-btn--mist" data-c2-difluid="dry">
              <span>Sample R2 (Dry-Run)</span>
            </button>
          </div>
        </div>

        <div id="bt-c2-save-tds-strip" class="bt-c2-save-strip" data-c2-save-strip="1">
          <span class="kp-label">Save This TDS% &amp; EY% Directly to a Cup</span>
          <div class="bt-c2-save-strip__row">
            <div class="bt-c2-save-strip__picker" data-c2-tasting-slot="1"></div>
            <button type="button" id="bt-c2-save-tds-btn" class="bt-btn bt-btn--compact bt-btn--terracotta" data-c2-save-tds="1">
              <span>Save TDS to Cup</span>
            </button>
          </div>
          <p class="kp-hint bt-tnum kp-hidden" data-c2-save-status="1" role="status" aria-live="polite"></p>
        </div>

        <div class="kp-field kp-hidden" data-c2-wrap-targetey="1">
          <label class="kp-label" for="bt-c2-ey">Target Extraction Yield (%)</label>
          <input id="bt-c2-ey" class="kp-input kp-tnum" type="number" step="0.2" min="10" max="30" value="20.0" data-clamp-min="10" data-clamp-max="30" data-clamp-fb="20" data-clamp-dec="1" />
        </div>
      </div>
    </section>

    <!-- CALC 3: Pharmacokinetic 24h Caffeine Half-Life & Bedtime Cutoff -->
    <section class="bt-lab-tool-grid kp-hidden" data-calc-pane="caffeine" aria-label="24-Hour Caffeine Half-Life and Bedtime Calculator">
      <div class="bt-lab-bezel">
        <div class="bt-lab-bezel__head">
          <div class="bt-lab-bezel__titles">
            <span class="bt-lab-kicker">CAFFEINE &middot; 24-HOUR SLEEP FORECAST</span>
            <h2 class="bt-lab-bezel__title">Will This Keep Me Awake Tonight?</h2>
          </div>
          <div class="bt-lab-mode-switch" role="group" aria-label="Sleep sensitivity threshold">
            <button type="button" class="bt-lab-mode-btn" data-c3-thresh="35" aria-pressed="true">Careful 35mg</button>
            <button type="button" class="bt-lab-mode-btn" data-c3-thresh="57" aria-pressed="false">Relaxed 57mg</button>
          </div>
        </div>
        <div data-c3-svg="1"></div>
        <div class="bt-lab-calc-readout bt-tnum" data-c3-readout="1" aria-live="polite"></div>
      </div>

      <div class="bt-lab-card">
        <div class="bt-form-grid">
          <div class="kp-field">
            <label class="kp-label" for="bt-c3-wake">Wake Time</label>
            <input id="bt-c3-wake" class="kp-input kp-tnum" type="time" value="07:00" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-c3-bed">Bedtime</label>
            <input id="bt-c3-bed" class="kp-input kp-tnum" type="time" value="23:00" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-c3-hl">Half-Life T&frac12; (hours)</label>
            <input id="bt-c3-hl" class="kp-input kp-tnum" type="number" step="0.5" min="2.5" max="14" value="5.0" data-clamp-min="2.5" data-clamp-max="14" data-clamp-fb="5.0" data-clamp-dec="1" />
          </div>
        </div>

        <div class="bt-row bt-row--between" style="margin-top:4px;">
          <span class="kp-label">Daily Coffee Schedule (Times before Wake count after midnight)</span>
          <button type="button" class="bt-btn bt-btn--compact bt-btn--clay" data-c3-add="1">+ Add Cup</button>
        </div>
        <div class="bt-lab-caf-list" data-c3-drinks="1"></div>
      </div>
    </section>

    <!-- CALC 4: 2-Bag Value, Cost-Per-Cup & Yearly Savings -->
    <section class="bt-lab-tool-grid kp-hidden" data-calc-pane="value" aria-label="2-Bag Cost Per Cup and Burn-Down Comparator">
      <div class="bt-lab-bezel">
        <div class="bt-lab-bezel__head">
          <div class="bt-lab-bezel__titles">
            <span class="bt-lab-kicker">CUP VALUE &amp; FRESHNESS</span>
            <h2 class="bt-lab-bezel__title">Compare Two Coffee Bags</h2>
          </div>
        </div>
        <div data-c4-svg="1"></div>
        <div class="bt-lab-calc-readout bt-tnum" data-c4-readout="1" aria-live="polite"></div>
      </div>

      <div class="bt-lab-card">
        <div class="bt-form-grid">
          <div class="kp-field">
            <span class="kp-label">Bag A (From Shelf or Custom)</span>
            <div data-c4-biga-slot="1"></div>
          </div>
          <div class="kp-field">
            <span class="kp-label">Bag B (Compare Against)</span>
            <div data-c4-bigb-slot="1"></div>
          </div>
        </div>

        <div class="bt-form-grid">
          <div class="kp-field">
            <label class="kp-label" for="bt-c4-pa">Bag A Price ($)</label>
            <input id="bt-c4-pa" class="kp-input kp-tnum" type="number" step="0.5" min="1" max="500" value="22" data-clamp-min="1" data-clamp-max="500" data-clamp-fb="22" data-clamp-dec="2" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-c4-wa">Bag A Weight (g)</label>
            <input id="bt-c4-wa" class="kp-input kp-tnum" type="number" step="10" min="50" max="5000" value="340" data-clamp-min="50" data-clamp-max="5000" data-clamp-fb="340" data-clamp-dec="0" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-c4-pb">Bag B Price ($)</label>
            <input id="bt-c4-pb" class="kp-input kp-tnum" type="number" step="0.5" min="1" max="500" value="48" data-clamp-min="1" data-clamp-max="500" data-clamp-fb="48" data-clamp-dec="2" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-c4-wb">Bag B Weight (g)</label>
            <input id="bt-c4-wb" class="kp-input kp-tnum" type="number" step="10" min="50" max="5000" value="1000" data-clamp-min="50" data-clamp-max="5000" data-clamp-fb="1000" data-clamp-dec="0" />
          </div>
        </div>

        <div class="bt-form-grid">
          <div class="kp-field">
            <label class="kp-label" for="bt-c4-dose">Dose per Cup (g)</label>
            <input id="bt-c4-dose" class="kp-input kp-tnum" type="number" step="0.5" min="5" max="80" value="18" data-clamp-min="5" data-clamp-max="80" data-clamp-fb="18" data-clamp-dec="1" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-c4-cpd">Cups per Day</label>
            <input id="bt-c4-cpd" class="kp-input kp-tnum" type="number" step="0.5" min="0.2" max="15" value="1.5" data-clamp-min="0.2" data-clamp-max="15" data-clamp-fb="1.5" data-clamp-dec="1" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-c4-cafe">Caf&eacute; Cup Price ($)</label>
            <input id="bt-c4-cafe" class="kp-input kp-tnum" type="number" step="0.25" min="1" max="30" value="6.00" data-clamp-min="1" data-clamp-max="30" data-clamp-fb="6" data-clamp-dec="2" />
          </div>
        </div>
      </div>
    </section>

    <!-- CALC 5: Custom Water Chemistry GH/KH IUPAC & Tap+RO Blend -->
    <section class="bt-lab-tool-grid kp-hidden" data-calc-pane="water" aria-label="Custom Water Chemistry GH and KH Calculator">
      <div class="bt-lab-bezel">
        <div class="bt-lab-bezel__head">
          <div class="bt-lab-bezel__titles">
            <span class="bt-lab-kicker">WATER MINERALS &middot; IUPAC GH/KH</span>
            <h2 class="bt-lab-bezel__title">Recipe Water &amp; Tap/RO Mixer</h2>
          </div>
          <div class="bt-lab-mode-switch" role="group" aria-label="Water builder mode">
            <button type="button" class="bt-lab-mode-btn" data-c5-mode="remin" aria-pressed="true">RO Remineralize</button>
            <button type="button" class="bt-lab-mode-btn" data-c5-mode="blend" aria-pressed="false">Tap + RO Blend</button>
          </div>
        </div>
        <div data-c5-svg="1"></div>
        <div class="bt-lab-calc-readout bt-tnum" data-c5-readout="1" aria-live="polite"></div>
      </div>

      <div class="bt-lab-card">
        <div data-c5-controls="remin">
          <div class="kp-field">
            <span class="kp-label">Specialty Water Presets (ppm as CaCO<sub>3</sub>)</span>
            <div class="kp-rocker kp-rocker--wrap" role="group" aria-label="Water presets">
              ${WATER_PRESETS.map(
                (p) =>
                  `<button type="button" class="kp-rocker__key" data-c5-preset="${p.id}" aria-pressed="${p.id === 'sca' ? 'true' : 'false'}">${escapeHtml(p.label)}</button>`,
              ).join('')}
            </div>
          </div>

          <div class="bt-form-grid" style="margin-top:10px;">
            <div class="kp-field">
              <label class="kp-label" for="bt-c5-vol">Batch Volume (L)</label>
              <input id="bt-c5-vol" class="kp-input kp-tnum" type="number" step="0.5" min="0.2" max="50" value="1" data-clamp-min="0.2" data-clamp-max="50" data-clamp-fb="1" data-clamp-dec="1" />
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-c5-gh">Target GH (ppm CaCO<sub>3</sub>)</label>
              <input id="bt-c5-gh" class="kp-input kp-tnum" type="number" step="2" min="0" max="300" value="68" data-clamp-min="0" data-clamp-max="300" data-clamp-fb="68" data-clamp-dec="0" />
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-c5-kh">Target KH (ppm CaCO<sub>3</sub>)</label>
              <input id="bt-c5-kh" class="kp-input kp-tnum" type="number" step="2" min="0" max="200" value="40" data-clamp-min="0" data-clamp-max="200" data-clamp-fb="40" data-clamp-dec="0" />
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-c5-mg">Magnesium Share of GH (%)</label>
              <input id="bt-c5-mg" class="kp-input kp-tnum" type="number" step="5" min="0" max="100" value="70" data-clamp-min="0" data-clamp-max="100" data-clamp-fb="70" data-clamp-dec="0" />
            </div>
          </div>

          <div class="bt-form-grid" style="margin-top:10px;">
            <div class="kp-field">
              <span class="kp-label">Alkalinity Buffer Salt</span>
              <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Buffer salt">
                <button type="button" class="bt-sliding-track__opt" data-c5-buf="nahco3" aria-pressed="true"><span>NaHCO<sub>3</sub></span></button>
                <button type="button" class="bt-sliding-track__opt" data-c5-buf="khco3" aria-pressed="false"><span>KHCO<sub>3</sub></span></button>
              </div>
            </div>
            <div class="kp-field">
              <span class="kp-label">Dosing Method</span>
              <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Water dosing method">
                <button type="button" class="bt-sliding-track__opt" data-c5-dview="stock1000x" aria-pressed="true">1,000&times; mL</button>
                <button type="button" class="bt-sliding-track__opt" data-c5-dview="drops10000x" aria-pressed="false">Drops</button>
                <button type="button" class="bt-sliding-track__opt" data-c5-dview="dry" aria-pressed="false">Dry g</button>
              </div>
            </div>
          </div>
        </div>

        <div class="kp-hidden" data-c5-controls="blend">
          <div class="bt-form-grid">
            <div class="kp-field">
              <label class="kp-label" for="bt-c5-bvol">Batch Volume (L)</label>
              <input id="bt-c5-bvol" class="kp-input kp-tnum" type="number" step="0.5" min="0.2" max="50" value="1" data-clamp-min="0.2" data-clamp-max="50" data-clamp-fb="1" data-clamp-dec="1" />
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-c5-tgh">Tap Water GH (ppm)</label>
              <input id="bt-c5-tgh" class="kp-input kp-tnum" type="number" step="5" min="1" max="600" value="180" data-clamp-min="1" data-clamp-max="600" data-clamp-fb="180" data-clamp-dec="0" />
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-c5-tkh">Tap Water KH (ppm)</label>
              <input id="bt-c5-tkh" class="kp-input kp-tnum" type="number" step="5" min="1" max="400" value="110" data-clamp-min="1" data-clamp-max="400" data-clamp-fb="110" data-clamp-dec="0" />
            </div>
            <div class="kp-field">
              <label class="kp-label" for="bt-c5-btkh">Target Blended KH (ppm)</label>
              <input id="bt-c5-btkh" class="kp-input kp-tnum" type="number" step="2" min="5" max="150" value="40" data-clamp-min="5" data-clamp-max="150" data-clamp-fb="40" data-clamp-dec="0" />
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- CALC 6: Dual-Rotary-Dial 29-Grinder Setting Translator -->
    <section class="bt-lab-tool-grid kp-hidden" data-calc-pane="grinder" aria-label="29-Grinder Setting Translator">
      <div class="bt-lab-bezel">
        <div class="bt-lab-bezel__head">
          <div class="bt-lab-bezel__titles">
            <span class="bt-lab-kicker">GRINDER CONVERTER &middot; 29 GRINDERS</span>
            <h2 class="bt-lab-bezel__title">Match Any Grinder Setting</h2>
          </div>
          <button type="button" class="bt-lab-swap-btn" data-c6-swap="1" title="Swap Grinder A and Grinder B">Swap A &harr; B</button>
        </div>
        <div data-c6-svg="1"></div>
        <div class="bt-lab-calc-readout bt-tnum" data-c6-readout="1" aria-live="polite"></div>
      </div>

      <div class="bt-lab-card">
        <div class="kp-field">
          <span class="kp-label">Source Grinder A</span>
          <div data-c6-src-slot="1"></div>
        </div>
        <div class="kp-field">
          <span class="kp-label">Target Grinder B</span>
          <div data-c6-tgt-slot="1"></div>
        </div>

        <div class="kp-field">
          <label class="kp-label" for="bt-c6-setting" data-c6-set-label="1">Grinder A Setting</label>
          <input id="bt-c6-setting" class="kp-input kp-tnum" type="number" step="0.33" min="1" max="11" value="5" />
          <span class="kp-hint bt-tnum" data-c6-range-hint="1">Range 1–11</span>
        </div>

        <div class="kp-field">
          <span class="bt-lab-subhead">Quick Cross-Reference Across Top Grinders</span>
          <div class="bt-lab-mini-list" data-c6-matrix="1"></div>
        </div>
      </div>
    </section>
  `;

  // ---- Setup Body-Portaled Dropdowns ----
  const c1MethodMap = new Map<string, BrewMethodId>();
  const c1MethodDropdown = createTactileSelectDropdown({
    id: 'bt-c1-method-pick',
    label: 'Brew Method',
    placeholder: 'Hario V60',
    searchPlaceholder: 'Search 25 brew methods...',
    allowCustom: false,
    groups: [
      {
        heading: 'Modern Specialty & Pour-Over',
        options: [
          { value: 'Hario V60', hint: 'Percolation · L_ret 2.1 g/g' },
          { value: 'Orea V4', hint: 'Flat-Bottom · L_ret 2.0 g/g' },
          { value: 'Origami Dripper', hint: 'Cone / Wave · L_ret 2.1 g/g' },
          { value: 'April Brewer', hint: 'Flat-Bottom · L_ret 2.0 g/g' },
          { value: 'Fellow Stagg [X]', hint: 'Insulated Flat · L_ret 2.0 g/g' },
          { value: 'Cafec Deep 27', hint: '27° Micro-Dose · L_ret 2.0 g/g' },
          { value: 'Timemore B75', hint: 'Fast Flat-Bottom · L_ret 2.0 g/g' },
          { value: 'Ceado Hoop', hint: 'Zero-Bypass Radial · L_ret 2.0 g/g' },
          { value: 'Kalita Wave', hint: 'Percolation · L_ret 2.1 g/g' },
          { value: 'Chemex', hint: 'Percolation · L_ret 2.1 g/g' },
          { value: 'xBloom Studio', hint: 'Automated Precision · L_ret 2.0 g/g' },
          { value: 'Fellow Aiden', hint: 'Precision Batch · L_ret 1.9 g/g' },
          { value: 'Auto-Drip', hint: 'Percolation · L_ret 1.8 g/g' },
        ],
      },
      {
        heading: 'Espresso, Lever & Pressure',
        options: [
          { value: 'Espresso', hint: 'Beverage Ratio · 9-Bar' },
          { value: 'Flair 58 Lever', hint: 'Direct Manual Lever · 6–9 Bar' },
          { value: 'Moka Pot', hint: 'Boiler Delivery ~75%' },
          { value: 'Turkish Cezve', hint: 'Boil-off + Grounds' },
          { value: 'Vietnamese Phin', hint: 'Percolation Concentrate' },
        ],
      },
      {
        heading: 'Full Immersion & Zero-Bypass Hybrid (Liang Eq. 4)',
        options: [
          { value: 'NextLevel Pulsar', hint: 'Zero-Bypass Valve · L_ret 2.0 g/g' },
          { value: 'French Press', hint: 'Immersion · Liang Total-Water' },
          { value: 'Clever Dripper', hint: 'Immersion · Liang Total-Water' },
          { value: 'Hario Switch', hint: 'Immersion · Liang Total-Water' },
          { value: 'Cold Brew', hint: 'Immersion · Long Steep' },
          { value: 'AeroPress', hint: 'Hybrid Dual-Range' },
          { value: 'Vacuum Siphon', hint: 'Hybrid Dual-Range' },
        ],
      },
    ],
    onChange: (vals) => {
      const m = c1MethodMap.get(vals[0] ?? '') ?? 'v60';
      c1MethodId = m;
      renderCalc1();
    },
  });
  const methodEntries: Array<[string, BrewMethodId]> = [
    ['Hario V60', 'v60'],
    ['Orea V4', 'orea_v4'],
    ['Origami Dripper', 'origami'],
    ['April Brewer', 'april'],
    ['Fellow Stagg [X]', 'fellow_stagg_x'],
    ['Cafec Deep 27', 'cafec_deep_27'],
    ['Timemore B75', 'timemore_b75'],
    ['Ceado Hoop', 'ceado_hoop'],
    ['Kalita Wave', 'kalita'],
    ['Chemex', 'chemex'],
    ['xBloom Studio', 'xbloom'],
    ['Fellow Aiden', 'fellow_aiden'],
    ['Auto-Drip', 'drip'],
    ['Espresso', 'espresso'],
    ['Flair 58 Lever', 'flair_58'],
    ['Moka Pot', 'moka'],
    ['Turkish Cezve', 'turkish'],
    ['Vietnamese Phin', 'phin'],
    ['NextLevel Pulsar', 'nextlevel_pulsar'],
    ['French Press', 'press'],
    ['Clever Dripper', 'clever'],
    ['Hario Switch', 'switch'],
    ['Cold Brew', 'cold'],
    ['AeroPress', 'aeropress'],
    ['Vacuum Siphon', 'siphon'],
  ];
  for (const [lbl, id] of methodEntries) c1MethodMap.set(lbl, id);
  c1MethodDropdown.setSelected(['Hario V60']);
  (root.querySelector('[data-c1-method-slot]') as HTMLElement).appendChild(c1MethodDropdown.element);

  const c2TastingDropdown = createTactileSelectDropdown({
    id: 'bt-c2-tasting-pick',
    label: 'Target Tasting Cup',
    placeholder: 'Latest logged tasting...',
    searchPlaceholder: 'Search saved cups...',
    allowCustom: false,
    groups: [{ heading: 'Saved Tastings', options: [{ value: 'Log a cup on Taste first' }] }],
    onChange: (vals) => {
      const tid = c2TastingLabelToId.get(vals[0] ?? '') ?? '';
      if (tid) c2TargetTastingId = tid;
    },
  });
  (root.querySelector('[data-c2-tasting-slot]') as HTMLElement).appendChild(c2TastingDropdown.element);

  const c4BagADropdown = createTactileSelectDropdown({
    id: 'bt-c4-biga-pick',
    label: 'Pick Bag A',
    placeholder: 'Custom / Active Bag',
    searchPlaceholder: 'Search saved coffees...',
    allowCustom: false,
    groups: [{ heading: 'Saved Bags', options: [{ value: 'House Single Origin' }] }],
    onChange: (vals) => {
      const picked = c4SavedLookup.get(vals[0] ?? '');
      if (picked) {
        c4BagA = { ...picked, price: picked.price > 0 ? picked.price : 22 };
        (root.querySelector('#bt-c4-pa') as HTMLInputElement).value = formatBoundValue(c4BagA.price, 2);
        (root.querySelector('#bt-c4-wa') as HTMLInputElement).value = formatBoundValue(c4BagA.bagWeightG ?? 340, 0);
        renderCalc4();
      }
    },
  });
  const c4BagBDropdown = createTactileSelectDropdown({
    id: 'bt-c4-bigb-pick',
    label: 'Pick Bag B',
    placeholder: 'Roaster Bulk 1 kg',
    searchPlaceholder: 'Search saved coffees...',
    allowCustom: false,
    groups: [{ heading: 'Saved Bags', options: [{ value: 'Roaster Bulk 1 kg' }] }],
    onChange: (vals) => {
      const picked = c4SavedLookup.get(vals[0] ?? '');
      if (picked) {
        c4BagB = { ...picked, price: picked.price > 0 ? picked.price : 24 };
        (root.querySelector('#bt-c4-pb') as HTMLInputElement).value = formatBoundValue(c4BagB.price, 2);
        (root.querySelector('#bt-c4-wb') as HTMLInputElement).value = formatBoundValue(c4BagB.bagWeightG ?? 340, 0);
        renderCalc4();
      }
    },
  });
  (root.querySelector('[data-c4-biga-slot]') as HTMLElement).appendChild(c4BagADropdown.element);
  (root.querySelector('[data-c4-bigb-slot]') as HTMLElement).appendChild(c4BagBDropdown.element);

  const grinderGroups: TactileSelectGroup[] = [
    {
      heading: `All ${GRINDER_PROFILES.length} Calibrated Grinders`,
      options: GRINDER_PROFILES.map((g) => {
        c6GrinderNameToId.set(g.name, g.id);
        return { value: g.name, hint: `${g.brand} · ${g.minSetting}–${g.maxSetting} ${g.scaleUnit}` };
      }),
    },
  ];
  const c6SrcDropdown = createTactileSelectDropdown({
    id: 'bt-c6-src-pick',
    label: 'Source Grinder A',
    placeholder: 'Fellow Ode Gen 2',
    searchPlaceholder: 'Search 29 grinders...',
    allowCustom: false,
    groups: grinderGroups,
    onChange: (vals) => {
      const gid = c6GrinderNameToId.get(vals[0] ?? '');
      if (gid) {
        c6SourceId = gid;
        c6PinnedMicrons = null;
        c6LastSwapOrigin = null;
        const prof = getGrinderProfile(gid);
        c6SourceSetting = Number(((prof.minSetting + prof.maxSetting) * 0.45).toFixed(2));
        syncCalc6InputBounds();
        renderCalc6();
      }
    },
  });
  const c6TgtDropdown = createTactileSelectDropdown({
    id: 'bt-c6-tgt-pick',
    label: 'Target Grinder B',
    placeholder: 'xBloom Studio Omni Grinder',
    searchPlaceholder: 'Search 29 grinders...',
    allowCustom: false,
    groups: grinderGroups,
    onChange: (vals) => {
      const gid = c6GrinderNameToId.get(vals[0] ?? '');
      if (gid) {
        c6TargetId = gid;
        renderCalc6();
      }
    },
  });
  c6SrcDropdown.setSelected([getGrinderProfile(c6SourceId).name]);
  c6TgtDropdown.setSelected([getGrinderProfile(c6TargetId).name]);
  (root.querySelector('[data-c6-src-slot]') as HTMLElement).appendChild(c6SrcDropdown.element);
  (root.querySelector('[data-c6-tgt-slot]') as HTMLElement).appendChild(c6TgtDropdown.element);

  // ---- Renderers for all 6 Calculators ----
  const renderCalc1 = (): void => {
    const c1TitleEl = root.querySelector('[data-c1-title]') as HTMLElement | null;
    if (c1TitleEl) {
      c1TitleEl.textContent =
        c1Mode === 'bypass'
          ? 'Dilute Strong Concentrate (Bypass Mixer)'
          : c1Mode === 'iced'
            ? 'Japanese Flash-Iced Brewer'
            : 'Brew Ratio & Cup Yield';
    }
    root.querySelectorAll<HTMLElement>('[data-c1-mode]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.c1Mode === c1Mode ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-c1-controls]').forEach((el) => {
      el.classList.toggle('kp-hidden', el.dataset.c1Controls !== c1Mode);
    });
    root.querySelectorAll<HTMLElement>('[data-c1-dir]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.c1Dir === c1YieldDir ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-c1-bmode]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.c1Bmode === c1BypassMode ? 'true' : 'false');
    });

    (root.querySelector('[data-c1-wrap-water]') as HTMLElement).classList.toggle(
      'kp-hidden',
      c1YieldDir !== 'water_to_cup',
    );
    (root.querySelector('[data-c1-wrap-cup]') as HTMLElement).classList.toggle(
      'kp-hidden',
      c1YieldDir !== 'cup_to_water',
    );
    (root.querySelector('[data-c1-wrap-ratio]') as HTMLElement).classList.toggle(
      'kp-hidden',
      c1YieldDir !== 'cup_to_water',
    );
    (root.querySelector('[data-c1-wrap-tds]') as HTMLElement).classList.toggle(
      'kp-hidden',
      c1YieldDir !== 'target_strength_to_ratio',
    );
    (root.querySelector('[data-c1-wrap-ey]') as HTMLElement).classList.toggle(
      'kp-hidden',
      c1YieldDir !== 'target_strength_to_ratio',
    );
    (root.querySelector('[data-c1-wrap-btarget]') as HTMLElement).classList.toggle(
      'kp-hidden',
      c1BypassMode !== 'target_tds',
    );
    (root.querySelector('[data-c1-wrap-bwater]') as HTMLElement).classList.toggle(
      'kp-hidden',
      c1BypassMode !== 'add_water',
    );

    const svgEl = root.querySelector('[data-c1-svg]') as HTMLElement;
    const outEl = root.querySelector('[data-c1-readout]') as HTMLElement;

    if (c1Mode === 'bypass') {
      const res = solveConcentrateBypassDilution(
        c1BypassMode === 'target_tds'
          ? {
              concentrateBeverageG: c1ConcG,
              concentrateTdsPct: c1ConcTds,
              targetTdsPct: c1BypassTargetTds,
              doseG: c1BypassDoseG,
            }
          : {
              concentrateBeverageG: c1ConcG,
              concentrateTdsPct: c1ConcTds,
              bypassWaterG: c1BypassWaterG,
              doseG: c1BypassDoseG,
            },
      );
      const invariantEy = (res.concentrateBeverageG * res.initialTdsPct) / Math.max(1, c1BypassDoseG);
      svgEl.innerHTML = renderYieldBypassCarafeSvg({
        mode: 'bypass',
        bypassRes: res,
        bypassEyPct: invariantEy,
      });
      outEl.innerHTML = `
        <div class="bt-lab-calc-kpis">
          <div><span>Initial &rarr; Final TDS</span><strong>${res.initialTdsPct.toFixed(2)}% &rarr; ${res.finalTdsPct.toFixed(2)}%</strong></div>
          <div><span>EY% (Pure Bypass)</span><strong>${invariantEy.toFixed(1)}% &rarr; ${invariantEy.toFixed(1)}% (Invariant)</strong></div>
          <div><span>Bypass Water</span><strong>+${res.bypassWaterG.toFixed(0)} g</strong></div>
          <div><span>Final Cup</span><strong>${res.finalBeverageG.toFixed(0)} g</strong></div>
        </div>
        <p class="bt-lab-calc-summary">${escapeHtml(res.ok ? res.summary : res.reason || res.summary)}</p>
      `;
      return;
    }

    if (c1Mode === 'iced') {
      const res = solveFlashIcedSplit({
        doseG: c1IcedDoseG,
        totalRatio: c1IcedRatio,
        iceSharePct: c1IcedSharePct,
      });
      svgEl.innerHTML = renderYieldBypassCarafeSvg({ mode: 'iced', icedRes: res });
      outEl.innerHTML = `
        <div class="bt-lab-calc-kpis">
          <div><span>Hot Pour</span><strong>${res.hotWaterPouredG.toFixed(0)} g</strong></div>
          <div><span>Carafe Ice</span><strong>${res.carafeIceG.toFixed(0)} g</strong></div>
          <div><span>Chilled Yield</span><strong>${res.expectedChilledBeverageG.toFixed(0)} g</strong></div>
          <div><span>Equilibrium Temp</span><strong>~${res.estimatedEquilibriumTempC.toFixed(1)}&deg;C</strong></div>
        </div>
        <p class="bt-lab-calc-summary">${escapeHtml(res.summary)}</p>
      `;
      return;
    }

    const res = solveBrewRatioAndYield({
      methodId: c1MethodId,
      mode: c1YieldDir,
      doseG: c1DoseG,
      waterPouredG: c1WaterG,
      desiredBeverageG: c1DesiredCupG,
      ratio: c1Ratio,
      tdsPct: c1TargetTds,
      targetEyPct: c1TargetEy,
      customRetentionGPerG: c1Retention,
    });
    svgEl.innerHTML = renderYieldBypassCarafeSvg({ mode: 'yield', yieldRes: res });
    outEl.innerHTML = `
      <div class="bt-lab-calc-kpis">
        <div><span>Coffee Dose</span><strong>${res.doseG.toFixed(1)} g</strong></div>
        <div><span>Water Poured</span><strong>${res.waterPouredG.toFixed(0)} g</strong></div>
        <div><span>Cup Beverage</span><strong>${res.expectedBeverageG.toFixed(0)} g</strong></div>
        <div><span>Retained (L<sub>ret</sub>)</span><strong>${res.retainedOrLostG.toFixed(0)} g (${res.retentionGPerG.toFixed(1)} g/g)</strong></div>
      </div>
      <p class="bt-lab-calc-summary">${escapeHtml(res.ok ? res.summary : res.reason || res.summary)}</p>
    `;
  };

  const renderCalc2 = (): void => {
    root.querySelectorAll<HTMLElement>('[data-c2-dir]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.c2Dir === c2Dir ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-c2-phys]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.c2Phys === c2Physics ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-c2-basis]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.c2Basis === c2InputBasis ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-c2-unit]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.c2Unit === c2Unit ? 'true' : 'false');
    });

    (root.querySelector('[data-c2-wrap-bev]') as HTMLElement).classList.toggle(
      'kp-hidden',
      c2InputBasis !== 'beverage',
    );
    (root.querySelector('[data-c2-wrap-water]') as HTMLElement).classList.toggle(
      'kp-hidden',
      c2InputBasis !== 'pour_water',
    );
    (root.querySelector('[data-c2-wrap-lret]') as HTMLElement).classList.toggle(
      'kp-hidden',
      c2InputBasis !== 'pour_water',
    );
    (root.querySelector('[data-c2-wrap-reading]') as HTMLElement).classList.toggle(
      'kp-hidden',
      c2Dir !== 'tds_to_ey',
    );
    (root.querySelector('[data-c2-wrap-targetey]') as HTMLElement).classList.toggle(
      'kp-hidden',
      c2Dir !== 'ey_to_tds',
    );
    (root.querySelector('[data-c2-val-label]') as HTMLElement).textContent =
      c2Unit === 'brix' ? 'Measured °Brix' : 'Measured TDS (%)';

    const methodId: BrewMethodId = c2Physics === 'immersion' ? 'press' : 'v60';
    const impliedWaterG =
      c2InputBasis === 'pour_water'
        ? c2PourWaterG
        : Math.max(c2BeverageG, c2BeverageG + c2Retention * c2DoseG);

    const res = solveRefractometerExtraction({
      methodId,
      doseG: c2DoseG,
      waterPouredG: impliedWaterG,
      beverageWeightG: c2InputBasis === 'beverage' ? c2BeverageG : undefined,
      retentionGPerG: c2Retention,
      tdsPct: c2Dir === 'tds_to_ey' && c2Unit === 'tds' ? c2Reading : undefined,
      brix: c2Dir === 'tds_to_ey' && c2Unit === 'brix' ? c2Reading : undefined,
      targetEyPct: c2Dir === 'ey_to_tds' ? c2TargetEy : undefined,
    });

    (root.querySelector('[data-c2-svg]') as HTMLElement).innerHTML = renderRefractometerPrismSvg(res);
    (root.querySelector('[data-c2-readout]') as HTMLElement).innerHTML = `
      <div class="bt-lab-calc-kpis">
        <div><span>${escapeHtml(res.primaryBasisLabel)} EY</span><strong>${res.primaryEyPct.toFixed(1)}%</strong></div>
        <div><span>TDS / Brix</span><strong>${res.tdsPct.toFixed(2)}% &middot; ${res.equivalentBrix.toFixed(2)} Bx</strong></div>
        <div><span>Cup / Liang EY</span><strong>${res.eyBeveragePct.toFixed(1)}% / ${res.eyLiangTotalWaterPct.toFixed(1)}%</strong></div>
        <div><span>Cup Yield</span><strong>${res.beverageWeightG.toFixed(0)} g (${res.dissolvedSolidsInCupG.toFixed(2)} g solids)</strong></div>
      </div>
      <p class="bt-lab-calc-summary">${escapeHtml(res.summary)}</p>
    `;

    const c2SaveStatusEl = root.querySelector('[data-c2-save-status]') as HTMLElement | null;
    if (c2SaveStatusEl) {
      if (c2LastSavedTdsNotice) {
        c2SaveStatusEl.textContent = c2LastSavedTdsNotice;
        c2SaveStatusEl.classList.remove('kp-hidden');
      } else {
        c2SaveStatusEl.classList.add('kp-hidden');
      }
    }
    const c2SaveBtn = root.querySelector('#bt-c2-save-tds-btn') as HTMLButtonElement | null;
    if (c2SaveBtn) {
      c2SaveBtn.disabled = !c2TargetTastingId;
    }
  };

  const renderCalc3 = (rebuildDrinkRows = true): void => {
    root.querySelectorAll<HTMLElement>('[data-c3-thresh]').forEach((b) => {
      b.setAttribute('aria-pressed', Number(b.dataset.c3Thresh) === c3ThresholdMg ? 'true' : 'false');
    });

    const drinkInputs: CaffeineDrinkEstimateInput[] = c3Drinks.map((d) => ({
      kind: 'home',
      timeMinutes: d.timeMin,
      doseG: d.doseG,
      methodId: d.methodId,
      species: d.species,
      decaf: d.decaf,
      decafProcess: d.decaf ? d.decafProcess ?? 'swiss_water' : undefined,
    }));

    const res = solveCaffeineBedtimeTimeline({
      drinks: drinkInputs,
      wakeMinutes: c3WakeMin,
      bedMinutes: c3BedMin,
      halfLifeHours: c3HalfLifeH,
      bedtimeThresholdMg: c3ThresholdMg,
    });

    (root.querySelector('[data-c3-svg]') as HTMLElement).innerHTML = renderCaffeineDecayCurveSvg(res);
    const fdaTxt =
      res.fdaDailySafety === 'exceeds_400mg'
        ? 'Over 400 mg FDA'
        : res.fdaDailySafety === 'range_may_exceed_400mg'
          ? 'Near 400 mg FDA'
          : 'Under 400 mg FDA';
    (root.querySelector('[data-c3-readout]') as HTMLElement).innerHTML = `
      <div class="bt-lab-calc-kpis">
        <div><span>Daily Intake</span><strong>${Math.round(res.totalDailyIntakeMg.mid)} mg (${fdaTxt})</strong></div>
        <div><span>At Bedtime</span><strong>${Math.round(res.remainingAtBedtimeMg.mid)} mg</strong></div>
        <div><span>Sleep-Ready</span><strong>${escapeHtml(res.sleepReadyClockLabel)}</strong></div>
        <div><span>Safe Cutoff</span><strong>${escapeHtml(res.latestSafeCutoffClockLabel ?? 'Wake-up')}</strong></div>
      </div>
      <p class="bt-lab-calc-summary">${escapeHtml(res.summary)}</p>
    `;

    if (!rebuildDrinkRows) return;

    const listEl = root.querySelector('[data-c3-drinks]') as HTMLElement;
    listEl.innerHTML = c3Drinks
      .map((d) => {
        const spKey = d.decaf ? 'decaf' : d.species;
        return `
          <div class="bt-lab-caf-row" data-c3-row="${d.id}">
            <div class="bt-lab-caf-row__top">
              <div class="kp-field" style="flex:1 1 132px;min-width:126px;">
                <label class="kp-sr-only" for="bt-c3-t-${d.id}">Drink time</label>
                <input id="bt-c3-t-${d.id}" class="kp-input kp-tnum" type="time" value="${minutesToTimeInput(d.timeMin)}" data-c3-field="time" data-c3-id="${d.id}" />
              </div>
              <div class="kp-field" style="flex:1 1 78px;min-width:74px;">
                <label class="kp-sr-only" for="bt-c3-g-${d.id}">Dry dose grams</label>
                <input id="bt-c3-g-${d.id}" class="kp-input kp-tnum" type="number" step="1" min="4" max="80" value="${d.doseG}" data-c3-field="dose" data-c3-id="${d.id}" data-clamp-min="4" data-clamp-max="80" data-clamp-fb="18" data-clamp-dec="0" />
              </div>
              ${
                c3Drinks.length > 1
                  ? `<button type="button" class="bt-icon-action" data-c3-remove="${d.id}" aria-label="Remove coffee">${renderUiIcon('close', { size: 16 })}</button>`
                  : ''
              }
            </div>
            <div class="kp-rocker kp-rocker--wrap" role="group" aria-label="Bean species or decaf">
              ${(
                [
                  ['arabica', 'Arabica'],
                  ['robusta', 'Robusta'],
                  ['blend', 'Blend'],
                  ['decaf', 'Decaf'],
                ] as const
              )
                .map(
                  ([key, lbl]) =>
                    `<button type="button" class="kp-rocker__key" data-c3-sp="${key}" data-c3-id="${d.id}" aria-pressed="${spKey === key ? 'true' : 'false'}">${lbl}</button>`,
                )
                .join('')}
            </div>
          </div>
        `;
      })
      .join('');
  };

  const renderCalc4 = (): void => {
    const symA = formatCurrencySymbol(c4BagA.currency);
    const symB = formatCurrencySymbol(c4BagB.currency);
    const comp = compareTwoBagsValue(
      { ...c4BagA, currency: symA, doseG: c4DoseG, cupsPerDay: c4CupsPerDay, cafeCupPrice: c4CafePrice },
      { ...c4BagB, currency: symB, doseG: c4DoseG, cupsPerDay: c4CupsPerDay, cafeCupPrice: c4CafePrice },
      { doseG: c4DoseG, cupsPerDay: c4CupsPerDay },
    );

    (root.querySelector('[data-c4-svg]') as HTMLElement).innerHTML = renderDualBagBurnDownSvg(
      comp.bagA,
      comp.bagB,
      comp.cheaper,
    );
    const cafeMo = comp.bagA.monthlyCafeSavings ?? 0;
    const cafeYr = comp.bagA.yearlyCafeSavings ?? 0;
    const cleanHeadline = comp.headline.replace(/\bUSD\s*/g, '$');
    const cleanWarning = comp.bulkTrapWarning ? comp.bulkTrapWarning.replace(/\bUSD\s*/g, '$') : '';
    (root.querySelector('[data-c4-readout]') as HTMLElement).innerHTML = `
      <div class="bt-lab-calc-kpis">
        <div><span>Bag A / Bag B</span><strong>${escapeHtml(symA)}${comp.bagA.costPerCup.toFixed(2)} vs ${escapeHtml(symB)}${comp.bagB.costPerCup.toFixed(2)}</strong></div>
        <div><span>Monthly Diff</span><strong>${escapeHtml(symA)}${comp.monthlySavings.toFixed(2)} / mo</strong></div>
        <div><span>Yearly (12&times;)</span><strong>${escapeHtml(symA)}${comp.yearlySavings.toFixed(2)} / yr</strong></div>
        <div><span>vs ${escapeHtml(symA)}${c4CafePrice.toFixed(2)} Caf&eacute;</span><strong>Save ${escapeHtml(symA)}${cafeMo.toFixed(0)}/mo (${escapeHtml(symA)}${cafeYr.toFixed(0)}/yr)</strong></div>
      </div>
      <p class="bt-lab-calc-summary">${escapeHtml(cleanHeadline)}${cleanWarning ? ` ${escapeHtml(cleanWarning)}` : ''}</p>
    `;
  };

  const renderCalc5 = (): void => {
    root.querySelectorAll<HTMLElement>('[data-c5-mode]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.c5Mode === c5Mode ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-c5-controls]').forEach((el) => {
      el.classList.toggle('kp-hidden', el.dataset.c5Controls !== c5Mode);
    });
    root.querySelectorAll<HTMLElement>('[data-c5-buf]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.c5Buf === c5Buffer ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-c5-dview]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.c5Dview === c5DoseView ? 'true' : 'false');
    });

    const minRes = calculateCustomWaterMinerals({
      batchVolumeL: c5VolumeL,
      targetGhPpm: c5Gh,
      targetKhPpm: c5Kh,
      mgFractionOfGh01: c5MgPct / 100,
      bufferSalt: c5Buffer,
    });
    const blendRes = solveTapRoWaterBlend({
      tapGhPpm: c5TapGh,
      tapKhPpm: c5TapKh,
      targetKhPpm: c5BlendTargetKh,
      batchVolumeL: c5VolumeL,
    });

    (root.querySelector('[data-c5-svg]') as HTMLElement).innerHTML = renderWaterMineralFlaskSvg(
      minRes,
      blendRes,
      c5Mode,
    );

    const outEl = root.querySelector('[data-c5-readout]') as HTMLElement;
    if (c5Mode === 'blend') {
      outEl.innerHTML = `
        <div class="bt-lab-calc-kpis">
          <div><span>Filtered Tap</span><strong>${blendRes.tapWaterMl} mL</strong></div>
          <div><span>RO / Distilled</span><strong>${blendRes.roWaterMl} mL</strong></div>
          <div><span>Blended GH</span><strong>${blendRes.resultingGhPpm} ppm</strong></div>
          <div><span>Blended KH</span><strong>${blendRes.resultingKhPpm} ppm</strong></div>
        </div>
        <p class="bt-lab-calc-summary">${escapeHtml(blendRes.summary)}</p>
      `;
      return;
    }

    const doseRow =
      c5DoseView === 'dry'
        ? `
          <div><span>Epsom Salt</span><strong>${minRes.directDrySaltsG.epsomSaltG.toFixed(3)} g</strong></div>
          <div><span>CaCl<sub>2</sub>&middot;2H<sub>2</sub>O</span><strong>${minRes.directDrySaltsG.calciumSaltG.toFixed(3)} g</strong></div>
          <div><span>${c5Buffer === 'khco3' ? 'KHCO3' : 'NaHCO3'}</span><strong>${minRes.directDrySaltsG.bufferSaltG.toFixed(3)} g</strong></div>
          <div><span>Total Salts</span><strong>${minRes.elementalIonsMgL.estimatedTotalSaltsMgL} mg/L</strong></div>
        `
        : c5DoseView === 'drops10000x'
          ? `
            <div><span>Epsom (10,000&times;)</span><strong>${minRes.dropper10000xDrops.epsomDrops} drops</strong></div>
            <div><span>CaCl<sub>2</sub> (10,000&times;)</span><strong>${minRes.dropper10000xDrops.calciumDrops} drops</strong></div>
            <div><span>Buffer (10,000&times;)</span><strong>${minRes.dropper10000xDrops.bufferDrops} drops</strong></div>
            <div><span>Mg<sup>2+</sup> / Ca<sup>2+</sup></span><strong>${minRes.elementalIonsMgL.mg2Plus} / ${minRes.elementalIonsMgL.ca2Plus} mg/L</strong></div>
          `
          : `
            <div><span>Epsom 1,000&times;</span><strong>${minRes.stock1000x.doseIntoBatchMl.epsomStockMl} mL</strong></div>
            <div><span>CaCl<sub>2</sub> 1,000&times;</span><strong>${minRes.stock1000x.doseIntoBatchMl.calciumStockMl} mL</strong></div>
            <div><span>Buffer 1,000&times;</span><strong>${minRes.stock1000x.doseIntoBatchMl.bufferStockMl} mL</strong></div>
            <div><span>Stock Recipe/L</span><strong>${minRes.stock1000x.stockBottleSaltsPerLiterG.epsomStockGPerL.toFixed(2)}g Mg</strong></div>
          `;

    outEl.innerHTML = `
      <div class="bt-lab-calc-kpis">${doseRow}</div>
      <p class="bt-lab-calc-summary">${escapeHtml(minRes.chlorideCorrosionWarning ?? minRes.summary)}</p>
    `;
  };

  const syncCalc6InputBounds = (): void => {
    const src = getGrinderProfile(c6SourceId);
    const inp = root.querySelector('#bt-c6-setting') as HTMLInputElement;
    const dec = src.stepSize < 0.5 ? 2 : src.stepSize < 1 ? 1 : 0;
    inp.min = String(src.minSetting);
    inp.max = String(src.maxSetting);
    inp.step = String(src.stepSize);
    inp.dataset.clampMin = String(src.minSetting);
    inp.dataset.clampMax = String(src.maxSetting);
    inp.dataset.clampFb = String(Number(((src.minSetting + src.maxSetting) * 0.45).toFixed(dec)));
    inp.dataset.clampDec = String(dec);
    inp.value = formatBoundValue(Math.max(src.minSetting, Math.min(src.maxSetting, c6SourceSetting)), dec);
    (root.querySelector('[data-c6-set-label]') as HTMLElement).textContent = `${src.name} Setting`;
    (root.querySelector('[data-c6-range-hint]') as HTMLElement).textContent =
      `Range ${src.minSetting}–${src.maxSetting} (${src.scaleUnit})`;
  };

  const computeCalc6State = () => {
    const src = getGrinderProfile(c6SourceId);
    const tgt = getGrinderProfile(c6TargetId);
    const activeBag = latestVm?.coffees.find((c) => c.id === latestVm?.activeCoffeeId);
    const calibratedGrinderId = latestVm?.activeGrinderId ?? null;

    // BT-119: If pinned by symmetric Swap A<->B, keep exact micron target; otherwise translate from Source A.
    const rawRes = translateGrinderSettingAcrossCatalog(
      c6PinnedMicrons !== null
        ? {
            targetMicrons: c6PinnedMicrons,
            targetGrinderId: c6TargetId,
            omniCalibration: latestVm?.omniCalibration ?? null,
            calibratedGrinderId,
            coffeeForRpm: activeBag,
          }
        : {
            sourceGrinderId: c6SourceId,
            targetGrinderId: c6TargetId,
            sourceSettingNumber: c6SourceSetting,
            omniCalibration: latestVm?.omniCalibration ?? null,
            calibratedGrinderId,
            coffeeForRpm: activeBag,
          },
    );

    const omniActive =
      rawRes.predictedOmniOpticalD50Um !== undefined ||
      (c6PinnedMicrons !== null && Boolean(latestVm?.omniCalibration) && c6LastSwapOrigin !== null);
    const effectiveMicrons = Math.round(rawRes.resolvedMicrons);

    const rawTgtEntry =
      rawRes.translations.find((t) => t.grinderId === c6TargetId) ?? rawRes.translations[0]!;
    // If symmetric Swap A<->B returned to origin grinder on Target B, honor exact origin setting label
    const restoredOriginTarget =
      c6PinnedMicrons !== null &&
      c6LastSwapOrigin !== null &&
      c6TargetId === c6LastSwapOrigin.grinderId;
    const tgtSetting = restoredOriginTarget ? c6LastSwapOrigin!.setting : rawTgtEntry.setting;
    const tgtLabel = restoredOriginTarget
      ? tgt.id === 'xbloom-omni' && rawTgtEntry.recommendedXBloomRpm
        ? `${formatGrinderSetting(tgt, tgtSetting)} (${rawTgtEntry.recommendedXBloomRpm} RPM)`
        : formatGrinderSetting(tgt, tgtSetting)
      : rawTgtEntry.settingLabel;

    const coreBurrWarn = rawRes.targetBurrWarning ?? rawTgtEntry.burrLimitWarning;
    const hitBurrFloor =
      Boolean(coreBurrWarn) ||
      (Boolean(tgt.filterOnly) && (rawTgtEntry.clamped || effectiveMicrons < tgt.minUm - 12));
    const filterOnlyEspressoCaution =
      !hitBurrFloor && Boolean(tgt.filterOnly) && effectiveMicrons < 360;

    let burrWarningText: string | null = null;
    if (coreBurrWarn) {
      burrWarningText = coreBurrWarn.replace(/\bum\b/g, 'µm');
    } else if (hitBurrFloor) {
      burrWarningText = `Burr Limit: ${tgt.name} uses filter-only burrs (min ~${tgt.minUm} µm) and cannot grind fine enough for ${rawRes.band.label} (${effectiveMicrons} µm). Clamped at ${tgtLabel} (~${tgt.minUm} µm floor).`;
    } else if (filterOnlyEspressoCaution) {
      burrWarningText = `Filter-Only Burrs: ${tgt.name} is tuned for filter/immersion (steps are too wide for unpressurized 9-bar espresso).`;
    }

    return {
      src,
      tgt,
      res: rawRes,
      effectiveMicrons,
      omniActive,
      tgtEntry: rawTgtEntry,
      tgtSetting,
      tgtLabel,
      hitBurrFloor,
      burrWarningText,
    };
  };

  const renderCalc6 = (): void => {
    const state = computeCalc6State();
    const {
      src,
      tgt,
      res,
      effectiveMicrons,
      omniActive,
      tgtEntry,
      tgtSetting,
      tgtLabel,
      hitBurrFloor,
      burrWarningText,
    } = state;

    const srcSpan = Math.max(0.01, src.maxSetting - src.minSetting);
    const tgtSpan = Math.max(0.01, tgt.maxSetting - tgt.minSetting);
    const srcNorm = (c6SourceSetting - src.minSetting) / srcSpan;
    const tgtNorm = (tgtSetting - tgt.minSetting) / tgtSpan;

    (root.querySelector('[data-c6-svg]') as HTMLElement).innerHTML = renderDualGrinderDialsSvg({
      sourceLabel: formatGrinderSetting(src, c6SourceSetting),
      sourceNorm01: srcNorm,
      targetLabel: tgtLabel,
      targetNorm01: tgtNorm,
      microns: effectiveMicrons,
      bandLabel: `${res.band.label} · ${res.band.visualAnalogy}`,
      targetClamped: hitBurrFloor,
    });

    const opticalPart = omniActive ? `${effectiveMicrons} µm D50` : `${effectiveMicrons} µm est`;
    const rpmPart = tgtEntry.recommendedXBloomRpm ? ` · ${tgtEntry.recommendedXBloomRpm} RPM` : '';
    const floorUm = Math.round(tgtEntry.clampedTargetMicrons || tgt.minUm);
    const targetSettingTile = hitBurrFloor
      ? `Clamped at ${tgtLabel} (~${floorUm} µm floor)`
      : tgtLabel;
    const srcLabelFmt = formatGrinderSetting(src, c6SourceSetting);
    const summaryText = hitBurrFloor
      ? `${src.name} at ${srcLabelFmt} (~${effectiveMicrons} µm${omniActive ? ' Omni D50' : ''}) is finer than ${tgt.name}'s ~${floorUm} µm burr floor (clamped at ${tgtLabel}).`
      : `${src.name} at ${srcLabelFmt} (~${effectiveMicrons} µm${omniActive ? ' Omni D50' : ''}) translates to ${tgt.name} at ${tgtLabel}.`;

    (root.querySelector('[data-c6-readout]') as HTMLElement).innerHTML = `
      ${
        burrWarningText
          ? `<div class="bt-lab-calc-warn" role="alert" data-c6-burr-warn="1">${escapeHtml(burrWarningText)}</div>`
          : ''
      }
      <div class="bt-lab-calc-kpis">
        <div><span>Target Setting</span><strong>${escapeHtml(targetSettingTile)}</strong></div>
        <div><span>Particle Size</span><strong>${escapeHtml(opticalPart)}</strong></div>
        <div><span>Zone</span><strong>${escapeHtml(res.band.label)}</strong></div>
        <div><span>Methods</span><strong>${escapeHtml(res.band.typicalMethods.split(',')[0] ?? '')}${escapeHtml(rpmPart)}</strong></div>
      </div>
      <p class="bt-lab-calc-summary">${escapeHtml(summaryText)}</p>
    `;

    const featuredIds = new Set([
      'xbloom-omni',
      'fellow-ode-gen2',
      'comandante-c40',
      '1zpresso-zp6',
      'baratza-encore',
      'df64-gen2',
      'niche-zero',
      c6TargetId,
    ]);
    const rows = res.translations.filter((t) => featuredIds.has(t.grinderId)).slice(0, 7);
    (root.querySelector('[data-c6-matrix]') as HTMLElement).innerHTML = rows
      .map((t) => {
        const isOrig =
          c6PinnedMicrons !== null && c6LastSwapOrigin !== null && t.grinderId === c6LastSwapOrigin.grinderId;
        const lbl = isOrig ? formatGrinderSetting(getGrinderProfile(t.grinderId), c6LastSwapOrigin!.setting) : t.settingLabel;
        const clampSuffix = t.clamped && t.filterOnly ? ' (Floor)' : '';
        return `<div class="bt-lab-mini-row"><span>${escapeHtml(t.grinderName)}</span><strong class="bt-tnum">${escapeHtml(lbl)}${escapeHtml(clampSuffix)}</strong></div>`;
      })
      .join('');
  };

  const setCalcTab = (tab: LabCalculatorId): void => {
    activeCalc = tab;
    root.querySelectorAll<HTMLElement>('[data-calc-tab]').forEach((b) => {
      b.setAttribute('aria-selected', b.dataset.calcTab === tab ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-calc-pane]').forEach((el) => {
      el.classList.toggle('kp-hidden', el.dataset.calcPane !== tab);
    });
  };

  // ---- Input & Click Handlers (with BT-103 strict blur clamping!) ----
  const syncInputState = (input: HTMLInputElement, enforceDomResync: boolean): void => {
    const min = Number(input.dataset.clampMin);
    const max = Number(input.dataset.clampMax);
    const fb = Number(input.dataset.clampFb);
    const dec = Number(input.dataset.clampDec ?? '1');

    if (input.type === 'number' && Number.isFinite(min) && Number.isFinite(max) && Number.isFinite(fb)) {
      const val = parseClamped(input.value, min, max, fb);
      if (enforceDomResync) {
        input.value = formatBoundValue(val, dec);
      }

      switch (input.id) {
        case 'bt-c1-dose': c1DoseG = val; renderCalc1(); return;
        case 'bt-c1-water': c1WaterG = val; renderCalc1(); return;
        case 'bt-c1-cup': c1DesiredCupG = val; renderCalc1(); return;
        case 'bt-c1-ratio': c1Ratio = val; renderCalc1(); return;
        case 'bt-c1-lret': c1Retention = val; renderCalc1(); return;
        case 'bt-c1-tds': c1TargetTds = val; renderCalc1(); return;
        case 'bt-c1-ey': c1TargetEy = val; renderCalc1(); return;
        case 'bt-c1-concg': c1ConcG = val; renderCalc1(); return;
        case 'bt-c1-conctds': c1ConcTds = val; renderCalc1(); return;
        case 'bt-c1-btarget': c1BypassTargetTds = val; renderCalc1(); return;
        case 'bt-c1-bwater': c1BypassWaterG = val; renderCalc1(); return;
        case 'bt-c1-bdose': c1BypassDoseG = val; renderCalc1(); return;
        case 'bt-c1-idose': c1IcedDoseG = val; renderCalc1(); return;
        case 'bt-c1-iratio': c1IcedRatio = val; renderCalc1(); return;
        case 'bt-c1-ishare': c1IcedSharePct = val; renderCalc1(); return;
        case 'bt-c2-dose': c2DoseG = val; renderCalc2(); return;
        case 'bt-c2-bev': c2BeverageG = val; renderCalc2(); return;
        case 'bt-c2-water': c2PourWaterG = val; renderCalc2(); return;
        case 'bt-c2-lret': c2Retention = val; renderCalc2(); return;
        case 'bt-c2-val': c2Reading = val; renderCalc2(); return;
        case 'bt-c2-ey': c2TargetEy = val; renderCalc2(); return;
        case 'bt-c3-hl': c3HalfLifeH = val; renderCalc3(false); return;
        case 'bt-c4-pa': c4BagA = { ...c4BagA, price: val }; renderCalc4(); return;
        case 'bt-c4-wa': c4BagA = { ...c4BagA, bagWeightG: val, remainingG: val }; renderCalc4(); return;
        case 'bt-c4-pb': c4BagB = { ...c4BagB, price: val }; renderCalc4(); return;
        case 'bt-c4-wb': c4BagB = { ...c4BagB, bagWeightG: val, remainingG: val }; renderCalc4(); return;
        case 'bt-c4-dose': c4DoseG = val; renderCalc4(); return;
        case 'bt-c4-cpd': c4CupsPerDay = val; renderCalc4(); return;
        case 'bt-c4-cafe': c4CafePrice = val; renderCalc4(); return;
        case 'bt-c5-vol':
        case 'bt-c5-bvol':
          c5VolumeL = val;
          renderCalc5();
          return;
        case 'bt-c5-gh': c5Gh = val; renderCalc5(); return;
        case 'bt-c5-kh': c5Kh = val; renderCalc5(); return;
        case 'bt-c5-mg': c5MgPct = val; renderCalc5(); return;
        case 'bt-c5-tgh': c5TapGh = val; renderCalc5(); return;
        case 'bt-c5-tkh': c5TapKh = val; renderCalc5(); return;
        case 'bt-c5-btkh': c5BlendTargetKh = val; renderCalc5(); return;
        case 'bt-c6-setting':
          c6SourceSetting = val;
          c6PinnedMicrons = null;
          c6LastSwapOrigin = null;
          renderCalc6();
          return;
        default:
          break;
      }

      if (input.dataset.c3Field === 'dose') {
        const id = Number(input.dataset.c3Id);
        const item = c3Drinks.find((d) => d.id === id);
        if (item) {
          item.doseG = val;
          renderCalc3(false);
        }
      }
      return;
    }

    if (input.type === 'time') {
      if (input.id === 'bt-c3-wake') {
        c3WakeMin = parseTimeToMinutes(input.value, 420);
        renderCalc3(false);
      } else if (input.id === 'bt-c3-bed') {
        c3BedMin = parseTimeToMinutes(input.value, 1380);
        renderCalc3(false);
      } else if (input.dataset.c3Field === 'time') {
        const id = Number(input.dataset.c3Id);
        const item = c3Drinks.find((d) => d.id === id);
        if (item) {
          item.timeMin = parseTimeToMinutes(input.value, item.timeMin);
          renderCalc3(false);
        }
      }
    }
  };

  const onInput = (ev: Event): void => {
    const t = ev.target;
    if (t instanceof HTMLInputElement) syncInputState(t, false);
  };

  const onChangeOrBlur = (ev: Event): void => {
    const t = ev.target;
    if (t instanceof HTMLInputElement) syncInputState(t, true);
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    const tabBtn = target.closest<HTMLElement>('[data-calc-tab]');
    if (tabBtn?.dataset.calcTab) {
      setCalcTab(tabBtn.dataset.calcTab as LabCalculatorId);
      return;
    }

    const c1m = target.closest<HTMLElement>('[data-c1-mode]');
    if (c1m?.dataset.c1Mode) {
      c1Mode = c1m.dataset.c1Mode as 'yield' | 'bypass' | 'iced';
      renderCalc1();
      return;
    }
    const c1d = target.closest<HTMLElement>('[data-c1-dir]');
    if (c1d?.dataset.c1Dir) {
      c1YieldDir = c1d.dataset.c1Dir as typeof c1YieldDir;
      renderCalc1();
      return;
    }
    const c1bm = target.closest<HTMLElement>('[data-c1-bmode]');
    if (c1bm?.dataset.c1Bmode) {
      c1BypassMode = c1bm.dataset.c1Bmode as 'target_tds' | 'add_water';
      renderCalc1();
      return;
    }

    const c2d = target.closest<HTMLElement>('[data-c2-dir]');
    if (c2d?.dataset.c2Dir) {
      c2Dir = c2d.dataset.c2Dir as 'tds_to_ey' | 'ey_to_tds';
      renderCalc2();
      return;
    }
    const c2p = target.closest<HTMLElement>('[data-c2-phys]');
    if (c2p?.dataset.c2Phys) {
      c2Physics = c2p.dataset.c2Phys as 'percolation' | 'immersion';
      renderCalc2();
      return;
    }
    const c2b = target.closest<HTMLElement>('[data-c2-basis]');
    if (c2b?.dataset.c2Basis) {
      c2InputBasis = c2b.dataset.c2Basis as 'beverage' | 'pour_water';
      renderCalc2();
      return;
    }
    const c2u = target.closest<HTMLElement>('[data-c2-unit]');
    if (c2u?.dataset.c2Unit) {
      c2Unit = c2u.dataset.c2Unit as 'tds' | 'brix';
      renderCalc2();
      return;
    }

    if (target.closest('[data-c2-save-tds]') && latestVm && c2TargetTastingId) {
      const methodId: BrewMethodId = c2Physics === 'immersion' ? 'press' : 'v60';
      const impliedWaterG =
        c2InputBasis === 'pour_water'
          ? c2PourWaterG
          : Math.max(c2BeverageG, c2BeverageG + c2Retention * c2DoseG);
      const solved = solveRefractometerExtraction({
        methodId,
        doseG: c2DoseG,
        waterPouredG: impliedWaterG,
        beverageWeightG: c2InputBasis === 'beverage' ? c2BeverageG : undefined,
        retentionGPerG: c2Retention,
        tdsPct: c2Dir === 'tds_to_ey' && c2Unit === 'tds' ? c2Reading : undefined,
        brix: c2Dir === 'tds_to_ey' && c2Unit === 'brix' ? c2Reading : undefined,
        targetEyPct: c2Dir === 'ey_to_tds' ? c2TargetEy : undefined,
      });
      const effectiveTds = Number(solved.tdsPct.toFixed(2));
      const effectiveEy = Number(solved.primaryEyPct.toFixed(1));
      if (Number.isFinite(effectiveTds) && effectiveTds > 0) {
        actions?.onQuickSaveTastingTds?.(c2TargetTastingId, effectiveTds, effectiveEy);
        actions?.onPlayPassportStampThud?.();
        const tMatch = latestVm.tastings.find((t) => t.id === c2TargetTastingId);
        const bagName =
          latestVm.coffees.find((c) => c.id === tMatch?.coffeeId || c.coffeeId === tMatch?.coffeeId)?.name ??
          tMatch?.coffee.coffeeName ??
          'Saved Cup';
        c2LastSavedTdsNotice = `Saved ${effectiveTds.toFixed(2)}% TDS · ${effectiveEy.toFixed(1)}% EY to ${bagName}!`;
        renderCalc2();
      }
      return;
    }

    const c2df = target.closest<HTMLElement>('[data-c2-difluid]');
    if (c2df?.dataset.c2Difluid) {
      const isDry = c2df.dataset.c2Difluid === 'dry';
      const applyTds = (tdsVal: number | null | undefined): void => {
        if (typeof tdsVal === 'number' && Number.isFinite(tdsVal) && tdsVal > 0) {
          c2Unit = 'tds';
          c2Dir = 'tds_to_ey';
          c2Reading = Math.max(0.2, Math.min(24, Number(tdsVal.toFixed(2))));
          (root.querySelector('#bt-c2-val') as HTMLInputElement).value = formatBoundValue(c2Reading, 2);
          renderCalc2();
        }
      };
      if (actions?.onReadBleRefractometer) {
        void Promise.resolve(actions.onReadBleRefractometer(isDry)).then((val) => {
          if (typeof val === 'number') {
            applyTds(val);
          } else if (latestVm?.hardware?.lastMeasuredTdsPct) {
            applyTds(latestVm.hardware.lastMeasuredTdsPct);
          }
        });
      } else if (isDry) {
        applyTds(1.38);
      }
      return;
    }

    const c3th = target.closest<HTMLElement>('[data-c3-thresh]');
    if (c3th?.dataset.c3Thresh) {
      c3ThresholdMg = Number(c3th.dataset.c3Thresh);
      renderCalc3(false);
      return;
    }
    if (target.closest('[data-c3-add]')) {
      if (c3Drinks.length < 6) {
        c3Drinks.push({
          id: c3NextId++,
          timeMin: 900,
          doseG: 16,
          methodId: 'v60',
          species: 'arabica',
          decaf: false,
        });
        renderCalc3();
      }
      return;
    }
    const c3rem = target.closest<HTMLElement>('[data-c3-remove]');
    if (c3rem?.dataset.c3Remove) {
      const id = Number(c3rem.dataset.c3Remove);
      c3Drinks = c3Drinks.filter((d) => d.id !== id);
      renderCalc3();
      return;
    }
    const c3sp = target.closest<HTMLElement>('[data-c3-sp]');
    if (c3sp?.dataset.c3Sp && c3sp.dataset.c3Id) {
      const id = Number(c3sp.dataset.c3Id);
      const item = c3Drinks.find((d) => d.id === id);
      if (item) {
        const sp = c3sp.dataset.c3Sp;
        if (sp === 'decaf') {
          item.decaf = true;
          item.species = 'arabica';
          item.decafProcess = 'swiss_water';
        } else {
          item.decaf = false;
          item.species = sp as CaffeineSpeciesOrCultivar;
        }
        renderCalc3();
      }
      return;
    }

    const c5m = target.closest<HTMLElement>('[data-c5-mode]');
    if (c5m?.dataset.c5Mode) {
      c5Mode = c5m.dataset.c5Mode as 'remin' | 'blend';
      renderCalc5();
      return;
    }
    const c5pre = target.closest<HTMLElement>('[data-c5-preset]');
    if (c5pre?.dataset.c5Preset) {
      const found = WATER_PRESETS.find((p) => p.id === c5pre.dataset.c5Preset);
      if (found) {
        c5Gh = found.gh;
        c5Kh = found.kh;
        c5MgPct = found.mgPct;
        c5Buffer = found.buffer;
        (root.querySelector('#bt-c5-gh') as HTMLInputElement).value = String(found.gh);
        (root.querySelector('#bt-c5-kh') as HTMLInputElement).value = String(found.kh);
        (root.querySelector('#bt-c5-mg') as HTMLInputElement).value = String(found.mgPct);
        root.querySelectorAll<HTMLElement>('[data-c5-preset]').forEach((b) => {
          b.setAttribute('aria-pressed', b.dataset.c5Preset === found.id ? 'true' : 'false');
        });
        renderCalc5();
      }
      return;
    }
    const c5b = target.closest<HTMLElement>('[data-c5-buf]');
    if (c5b?.dataset.c5Buf) {
      c5Buffer = c5b.dataset.c5Buf as 'nahco3' | 'khco3';
      renderCalc5();
      return;
    }
    const c5dv = target.closest<HTMLElement>('[data-c5-dview]');
    if (c5dv?.dataset.c5Dview) {
      c5DoseView = c5dv.dataset.c5Dview as typeof c5DoseView;
      renderCalc5();
      return;
    }

    if (target.closest('[data-c6-swap]')) {
      const before = computeCalc6State();
      const prevSrcId = c6SourceId;
      const prevSrcSetting = c6SourceSetting;
      const returningToOrigin =
        c6LastSwapOrigin !== null &&
        c6TargetId === c6LastSwapOrigin.grinderId &&
        c6PinnedMicrons !== null;

      c6SourceId = c6TargetId;
      c6TargetId = prevSrcId;

      if (returningToOrigin && c6LastSwapOrigin) {
        c6SourceSetting = c6LastSwapOrigin.setting;
        c6PinnedMicrons = null;
        c6LastSwapOrigin = null;
      } else {
        c6SourceSetting = before.tgtSetting;
        if (!before.tgtEntry.clamped && !before.hitBurrFloor) {
          c6LastSwapOrigin = {
            grinderId: prevSrcId,
            setting: prevSrcSetting,
            microns: before.effectiveMicrons,
          };
          c6PinnedMicrons = before.effectiveMicrons;
        } else {
          c6LastSwapOrigin = null;
          c6PinnedMicrons = null;
        }
      }

      c6SrcDropdown.setSelected([getGrinderProfile(c6SourceId).name]);
      c6TgtDropdown.setSelected([getGrinderProfile(c6TargetId).name]);
      syncCalc6InputBounds();
      renderCalc6();
    }
  };

  root.addEventListener('input', onInput);
  root.addEventListener('change', onChangeOrBlur);
  root.addEventListener('focusout', onChangeOrBlur);
  root.addEventListener('click', onClick);

  syncCalc6InputBounds();
  renderCalc1();
  renderCalc2();
  renderCalc3();
  renderCalc4();
  renderCalc5();
  renderCalc6();

  return {
    element: root,
    update(vm: UiViewModel): void {
      latestVm = vm;

      // Sync active grinder once for Calc 6
      if (!c6InitFromVm && vm.activeGrinderId) {
        c6InitFromVm = true;
        const prof = getGrinderProfile(vm.activeGrinderId);
        c6SourceId = prof.id;
        c6TargetId = prof.id === 'xbloom-omni' ? 'fellow-ode-gen2' : 'xbloom-omni';
        c6SourceSetting = Number(((prof.minSetting + prof.maxSetting) * 0.45).toFixed(2));
        c6SrcDropdown.setSelected([prof.name]);
        c6TgtDropdown.setSelected([getGrinderProfile(c6TargetId).name]);
        syncCalc6InputBounds();
        renderCalc6();
      }

      // Sync saved coffees + priceBags into Calc 4 dropdowns
      const savedList: Array<{ label: string; hint?: string; econ: BagEconomicsInput }> = [];
      for (const bag of vm.coffees) {
        const econ = bagEconomicsInputFromSavedRecord(bag, { doseG: c4DoseG, cupsPerDay: c4CupsPerDay });
        const label = bag.roaster ? `${bag.name} (${bag.roaster})` : bag.name;
        const priceHint = bag.price ? `$${bag.price.toFixed(2)} · ${bag.bagWeightG ?? 340}g` : `${bag.bagWeightG ?? 340}g`;
        savedList.push({ label, hint: priceHint, econ });
      }
      for (const pb of vm.priceBags ?? []) {
        const econ = bagEconomicsInputFromSavedRecord(pb, { doseG: c4DoseG, cupsPerDay: c4CupsPerDay });
        const label = pb.roaster ? `${pb.coffee} (${pb.roaster})` : pb.coffee;
        if (!savedList.some((x) => x.label === label)) {
          savedList.push({ label, hint: pb.bagPrice ? `$${pb.bagPrice.toFixed(2)}` : undefined, econ });
        }
      }
      const bKey = savedList.map((s) => `${s.label}:${s.econ.price}:${s.econ.bagWeightG}`).join('|');
      if (bKey !== c4BagOptionsKey) {
        c4BagOptionsKey = bKey;
        c4SavedLookup.clear();
        for (const s of savedList) c4SavedLookup.set(s.label, s.econ);
        const opts = savedList.map((s) => ({ value: s.label, hint: s.hint }));
        if (opts.length > 0) {
          c4BagADropdown.setGroups([{ heading: 'Your Saved Bags', options: opts }]);
          c4BagBDropdown.setGroups([{ heading: 'Your Saved Bags', options: opts }]);
          if (!c4SyncedFromVm) {
            c4SyncedFromVm = true;
            const activeEntry =
              savedList.find((s) => s.econ.name === vm.coffees.find((c) => c.id === vm.activeCoffeeId)?.name) ??
              savedList[0];
            if (activeEntry) {
              c4BagA = {
                ...activeEntry.econ,
                price: activeEntry.econ.price > 0 ? activeEntry.econ.price : 22,
                bagWeightG: activeEntry.econ.bagWeightG ?? 340,
              };
              c4BagADropdown.setSelected([activeEntry.label]);
              (root.querySelector('#bt-c4-pa') as HTMLInputElement).value = formatBoundValue(c4BagA.price, 2);
              (root.querySelector('#bt-c4-wa') as HTMLInputElement).value = formatBoundValue(c4BagA.bagWeightG ?? 340, 0);
              renderCalc4();
            }
          }
        }
      }

      // Sprint 16: Sync recent tastings into Calc 2 "Save TDS to Cup" picker (chronological Try #1..#N!)
      const cupEntries: Array<{ id: string; label: string; hint?: string; isActive: boolean; sortKey: string }> = [];
      const tryNumById = buildChronologicalTryNumberMap(vm.tastings);
      for (const t of vm.tastings) {
        const bag = vm.coffees.find((c) => c.id === t.coffeeId || c.coffeeId === t.coffeeId);
        const isActive = Boolean(
          vm.activeCoffeeId && (t.coffeeId === vm.activeCoffeeId || bag?.id === vm.activeCoffeeId),
        );
        const name = bag?.name || t.coffee.coffeeName || 'Saved Coffee';
        const tryN = tryNumById.get(t.id) ?? 1;
        const dt = t.cuppingDate || t.savedAt.slice(0, 10);
        const existingTds = getTastingMeasuredTdsPct(t);
        const label = `${name} · Try #${tryN} (${dt})`;
        const hint = [
          t.brew.methodRaw || t.brew.methodId,
          existingTds !== null ? `${existingTds.toFixed(2)}% TDS` : 'No TDS yet',
        ].join(' · ');
        cupEntries.push({ id: t.id, label, hint, isActive, sortKey: `${dt}|${t.savedAt}` });
      }
      cupEntries.sort(
        (a, b) => Number(b.isActive) - Number(a.isActive) || b.sortKey.localeCompare(a.sortKey),
      );
      const topEntries = cupEntries.slice(0, 30);
      const c2Key = topEntries.map((e) => `${e.id}:${e.hint}`).join('|');
      if (c2Key !== c2TastingOptionsKey) {
        c2TastingOptionsKey = c2Key;
        c2TastingLabelToId.clear();
        for (const e of topEntries) c2TastingLabelToId.set(e.label, e.id);
        if (topEntries.length > 0) {
          c2TastingDropdown.setGroups([
            {
              heading: 'Recent Logged Cups',
              options: topEntries.map((e) => ({ value: e.label, hint: e.hint })),
            },
          ]);
          const stillValid = topEntries.find((e) => e.id === c2TargetTastingId);
          const pick = stillValid ?? topEntries[0];
          c2TargetTastingId = pick.id;
          c2TastingDropdown.setSelected([pick.label]);
        } else {
          c2TargetTastingId = '';
          c2TastingDropdown.setGroups([
            { heading: 'Saved Tastings', options: [{ value: 'Log a cup on Taste first' }] },
          ]);
          c2TastingDropdown.setSelected([]);
        }
        renderCalc2();
      }

      if (activeCalc === 'grinder') renderCalc6();
      if (
        typeof vm.hardware?.lastMeasuredTdsPct === 'number' &&
        Number.isFinite(vm.hardware.lastMeasuredTdsPct) &&
        vm.hardware.lastMeasuredTdsPct > 0 &&
        c2LastSyncedHardwareTds !== vm.hardware.lastMeasuredTdsPct
      ) {
        c2LastSyncedHardwareTds = vm.hardware.lastMeasuredTdsPct;
        c2Unit = 'tds';
        c2Reading = Math.max(0.2, Math.min(24, Number(vm.hardware.lastMeasuredTdsPct.toFixed(2))));
        (root.querySelector('#bt-c2-val') as HTMLInputElement).value = formatBoundValue(c2Reading, 2);
        renderCalc2();
      }
    },
    dispose(): void {
      c1MethodDropdown.dispose();
      c2TastingDropdown.dispose();
      c4BagADropdown.dispose();
      c4BagBDropdown.dispose();
      c6SrcDropdown.dispose();
      c6TgtDropdown.dispose();
      root.removeEventListener('input', onInput);
      root.removeEventListener('change', onChangeOrBlur);
      root.removeEventListener('focusout', onChangeOrBlur);
      root.removeEventListener('click', onClick);
    },
  };
}
