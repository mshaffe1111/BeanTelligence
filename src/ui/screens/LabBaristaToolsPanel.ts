/**
 * BeanTelligence — Coffee Lab Sub-Area 3: 3 Tactile Barista Tools (`LabBaristaToolsPanel.ts`)
 *
 * Powered 100% by `src/core/calculators/coffeeCalculators.ts`:
 *  1. Optical Micron Particle Ruler & DiFluid Omni (`D10 / D50 / D90 / Span`) Calibration Bench
 *     with 1-tap `Save Calibration to My Grinder` (`actions.onSaveOmniCalibration`)
 *  2. CO2 Roast-Resting & 0°F Cryo-Freezer Window Planner (Smrke degassing + 12.3x Arrhenius)
 *  3. Live Tap-Tempo `g/s` Gooseneck Flow-Rate & Gagné Laminar Stream Pacer
 *     with acoustic 45ms detent tick (`actions.onPlayTapPacerTick`)
 */

import type { ProcessMethod, RoastLevel } from '../../core/contracts.ts';
import {
  evaluateOmniParticleDistribution,
  evaluatePourTapPacer,
  getGrinderProfile,
  GRINDER_PROFILES,
  planRoastRestingWindow,
} from '../../core/index.ts';
import { createTactileSelectDropdown } from '../components/TactileSelectDropdown.ts';
import { renderUiIcon } from '../icons/customIcons.ts';
import type { UiActions, UiViewModel } from '../types.ts';
import { escapeHtml } from '../utils/formatters.ts';
import {
  renderFlowRateSpeedometerSvg,
  renderOmniPsdCurveSvg,
  renderRoastRestTimelineSvg,
} from '../utils/labCalculatorInstruments.ts';
import {
  COIN_REFERENCES,
  renderCoinCalibratedGrindSvg,
  type CoinReferenceId,
} from '../utils/sprint15Instruments.ts';
import type { LabSubPanelController } from './LabCalculatorsPanel.ts';

export type LabToolId = 'omni' | 'rest' | 'pacer' | 'comparator';

function clampNum(raw: string, min: number, max: number, fb: number): number {
  const n = Number(raw);
  if (!raw.trim() || !Number.isFinite(n)) return fb;
  return Math.max(min, Math.min(max, n));
}

function fmtNum(v: number, dec: number): string {
  return dec <= 0 ? String(Math.round(v)) : Number(v.toFixed(dec)).toString();
}

export function createLabBaristaToolsPanel(actions: UiActions): LabSubPanelController {
  const root = document.createElement('div');
  root.className = 'bt-lab-subpanel';
  root.dataset.labToolsRoot = '1';

  let activeTool: LabToolId = 'omni';
  let latestVm: UiViewModel | null = null;
  let initializedFromVm = false;

  // ---- Tool 1: DiFluid Omni PSD Calibration Bench ----
  let t1D10 = 195;
  let t1D50 = 565;
  let t1D90 = 860;
  let t1FinesCustom: number | undefined;
  let t1AutoSortedNotice = false;
  let t1GrinderId = 'fellow-ode-gen2';
  let t1DialLabel = '6.5';
  const t1GrinderMap = new Map<string, string>();

  // ---- Tool 2: CO2 Roast-Resting & 0°F Cryo-Freezer Planner ----
  const todayIso = new Date().toISOString().slice(0, 10);
  const defaultRoastIso = new Date(Date.now() - 4 * 86_400_000).toISOString().slice(0, 10);
  let t2RoastDate = defaultRoastIso;
  let t2RoastLevel: RoastLevel = 'medium_light';
  let t2Process: ProcessMethod = 'washed';
  let t2Decaf = false;
  let t2Frozen = false;
  let t2Style: 'filter' | 'espresso' = 'filter';
  let t2BagG = 340;
  let t2DoseG = 18;
  let t2CupsPerDay = 1.5;

  // ---- Tool 3: Live Tap-Tempo Gooseneck Flow-Rate Pacer ----
  let t3TargetG = 150;
  let t3DurationS = 35;
  let t3GramsPerTap = 10;
  let t3TapsMs: number[] = [];

  // ---- Tool 4: Coin-Calibrated 1:1 Physical Grind Cluster Comparator ----
  let t4Reference: CoinReferenceId = 'us_quarter';
  let t4PxPerMm = 3.78; // 96 CSS px / 25.4 mm default baseline

  root.innerHTML = `
    <div class="bt-lab-rack bt-lab-rack--4" role="tablist" aria-label="Barista calibration and pouring tools">
      <button type="button" class="bt-lab-rack__key" role="tab" data-tool-tab="omni" aria-selected="true">Omni PSD Bench</button>
      <button type="button" class="bt-lab-rack__key" role="tab" data-tool-tab="rest" aria-selected="false"><span>CO<sub>2</sub> &amp; Freezer</span></button>
      <button type="button" class="bt-lab-rack__key" role="tab" data-tool-tab="pacer" aria-selected="false">Pour Flow Pacer</button>
      <button type="button" class="bt-lab-rack__key" role="tab" data-tool-tab="comparator" aria-selected="false">1:1 Grind Ruler</button>
    </div>

    <!-- TOOL 1: DiFluid Omni Particle Size Distribution Calibration Bench -->
    <section class="bt-lab-tool-grid" data-tool-pane="omni" aria-label="Optical Micron Ruler and DiFluid Omni Calibration Bench">
      <div class="bt-lab-bezel">
        <div class="bt-lab-bezel__head">
          <div class="bt-lab-bezel__titles">
            <span class="bt-lab-kicker">GRIND SIZE CALIBRATOR</span>
            <h2 class="bt-lab-bezel__title">Calibrate Your Grinder (DiFluid Omni)</h2>
          </div>
          <span class="bt-lab-peak-readout bt-tnum" data-t1-grade="1">Balanced</span>
        </div>
        <div data-t1-svg="1"></div>
        <div class="bt-lab-calc-readout bt-tnum" data-t1-readout="1" aria-live="polite"></div>
      </div>

      <div class="bt-lab-card">
        <div class="bt-form-grid">
          <div class="kp-field">
            <label class="kp-label" for="bt-t1-d10">D10 Fines Edge (&mu;m)</label>
            <input id="bt-t1-d10" class="kp-input kp-tnum" type="number" step="5" min="20" max="1500" value="195" data-clamp-min="20" data-clamp-max="1500" data-clamp-fb="195" data-clamp-dec="0" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-t1-d50">D50 Median (&mu;m)</label>
            <input id="bt-t1-d50" class="kp-input kp-tnum" type="number" step="5" min="50" max="2000" value="565" data-clamp-min="50" data-clamp-max="2000" data-clamp-fb="565" data-clamp-dec="0" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-t1-d90">D90 Coarse Edge (&mu;m)</label>
            <input id="bt-t1-d90" class="kp-input kp-tnum" type="number" step="10" min="100" max="2400" value="860" data-clamp-min="100" data-clamp-max="2400" data-clamp-fb="860" data-clamp-dec="0" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-t1-fines">&lt;100 &mu;m Fines % (opt.)</label>
            <input id="bt-t1-fines" class="kp-input kp-tnum" type="number" step="0.5" min="0" max="85" placeholder="Auto-modeled" />
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">Grinder to Calibrate</span>
          <div data-t1-grinder-slot="1"></div>
        </div>
        <div class="kp-field">
          <label class="kp-label" for="bt-t1-dial">Tested Dial Setting</label>
          <input id="bt-t1-dial" class="kp-input kp-tnum" type="text" value="6.5" placeholder="e.g. 6.5" />
        </div>

        <div class="bt-row" style="gap:8px;">
          <button type="button" class="bt-btn bt-btn--terracotta" data-t1-save="1">
            ${renderUiIcon('check', { size: 17 })}
            <span>Save Calibration to My Grinder</span>
          </button>
          <button type="button" class="bt-btn bt-btn--mist bt-btn--compact kp-hidden" data-t1-clear="1">Clear Saved Anchor</button>
        </div>
        <p class="bt-lab-calc-notice kp-hidden" data-t1-sort-notice="1" role="status"></p>
        <p class="kp-hint bt-tnum" data-t1-status="1"></p>
      </div>
    </section>

    <!-- TOOL 2: CO2 Roast-Resting & 0°F Cryo-Freezer Window Planner -->
    <section class="bt-lab-tool-grid kp-hidden" data-tool-pane="rest" aria-label="CO2 Roast-Resting and Cryo-Freezer Planner">
      <div class="bt-lab-bezel">
        <div class="bt-lab-bezel__head">
          <div class="bt-lab-bezel__titles">
            <span class="bt-lab-kicker">FRESHNESS WINDOW &amp; FREEZER PLANNER</span>
            <h2 class="bt-lab-bezel__title">When Is This Bag at Peak Flavor?</h2>
          </div>
          <div class="bt-lab-mode-switch" role="group" aria-label="Brew style">
            <button type="button" class="bt-lab-mode-btn" data-t2-style="filter" aria-pressed="true">Filter</button>
            <button type="button" class="bt-lab-mode-btn" data-t2-style="espresso" aria-pressed="false">Espresso</button>
          </div>
        </div>
        <div data-t2-svg="1"></div>
        <div class="bt-lab-calc-readout bt-tnum" data-t2-readout="1" aria-live="polite"></div>
      </div>

      <div class="bt-lab-card">
        <div class="bt-form-grid">
          <div class="kp-field">
            <label class="kp-label" for="bt-t2-date">Roast Date</label>
            <input id="bt-t2-date" class="kp-input kp-tnum" type="date" value="${defaultRoastIso}" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-t2-bag">Bag Weight (g)</label>
            <input id="bt-t2-bag" class="kp-input kp-tnum" type="number" step="10" min="50" max="5000" value="340" data-clamp-min="50" data-clamp-max="5000" data-clamp-fb="340" data-clamp-dec="0" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-t2-dose">Dose per Cup (g)</label>
            <input id="bt-t2-dose" class="kp-input kp-tnum" type="number" step="0.5" min="5" max="80" value="18" data-clamp-min="5" data-clamp-max="80" data-clamp-fb="18" data-clamp-dec="1" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-t2-cpd">Cups per Day</label>
            <input id="bt-t2-cpd" class="kp-input kp-tnum" type="number" step="0.5" min="0.2" max="15" value="1.5" data-clamp-min="0.2" data-clamp-max="15" data-clamp-fb="1.5" data-clamp-dec="1" />
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">Roast Level</span>
          <div class="kp-rocker kp-rocker--wrap" role="group" aria-label="Roast level">
            ${(
              [
                ['light', 'Light'],
                ['medium_light', 'Med-Light'],
                ['medium', 'Medium'],
                ['medium_dark', 'Med-Dark'],
                ['dark', 'Dark'],
              ] as const
            )
              .map(
                ([id, lbl]) =>
                  `<button type="button" class="kp-rocker__key" data-t2-roast="${id}" aria-pressed="${id === t2RoastLevel ? 'true' : 'false'}">${lbl}</button>`,
              )
              .join('')}
          </div>
        </div>

        <div class="kp-field">
          <span class="kp-label">Process &amp; Porosity</span>
          <div class="kp-rocker kp-rocker--wrap" role="group" aria-label="Process method">
            ${(
              [
                ['washed', 'Washed'],
                ['natural', 'Natural'],
                ['honey', 'Honey'],
                ['anaerobic', 'Anaerobic'],
              ] as const
            )
              .map(
                ([id, lbl]) =>
                  `<button type="button" class="kp-rocker__key" data-t2-proc="${id}" aria-pressed="${id === t2Process ? 'true' : 'false'}">${lbl}</button>`,
              )
              .join('')}
            <button type="button" class="kp-rocker__key" data-t2-decaf="1" aria-pressed="false">Decaf</button>
            <button type="button" class="kp-rocker__key" data-t2-frozen="1" aria-pressed="false">Stored Frozen (0&deg;F)</button>
          </div>
        </div>
      </div>
    </section>

    <!-- TOOL 3: Live Tap-Tempo g/s Gooseneck Flow-Rate Pacer -->
    <section class="bt-lab-tool-grid kp-hidden" data-tool-pane="pacer" aria-label="Live Tap-Tempo Gooseneck Flow-Rate Pacer">
      <div class="bt-lab-bezel">
        <div class="bt-lab-bezel__head">
          <div class="bt-lab-bezel__titles">
            <span class="bt-lab-kicker">POUR SPEED TRAINER &middot; STEADY STREAM</span>
            <h2 class="bt-lab-bezel__title">Practice Your Steady Pour</h2>
          </div>
          <span class="bt-lab-peak-readout bt-tnum" data-t3-pace="1">Ready</span>
        </div>
        <div data-t3-svg="1"></div>
        <div class="bt-lab-calc-readout bt-tnum" data-t3-readout="1" aria-live="polite"></div>
      </div>

      <div class="bt-lab-card">
        <button type="button" class="bt-btn bt-btn--terracotta bt-lab-pacer-paddle" data-t3-tap="1">
          <span data-t3-tap-label="1">TAP EVERY 10g POURED</span>
        </button>

        <div class="bt-row bt-row--between" style="gap:8px;">
          <div class="kp-rocker" role="group" aria-label="Grams per tap">
            <button type="button" class="kp-rocker__key bt-tnum" data-t3-gpt="5" aria-pressed="false">5g / tap</button>
            <button type="button" class="kp-rocker__key bt-tnum" data-t3-gpt="10" aria-pressed="true">10g / tap</button>
            <button type="button" class="kp-rocker__key bt-tnum" data-t3-gpt="20" aria-pressed="false">20g / tap</button>
          </div>
          <button type="button" class="bt-btn bt-btn--compact bt-btn--mist" data-t3-reset="1">
            ${renderUiIcon('reset', { size: 15 })}
            <span>Reset</span>
          </button>
        </div>

        <div class="bt-form-grid">
          <div class="kp-field">
            <label class="kp-label" for="bt-t3-water">Stage Water Target (g)</label>
            <input id="bt-t3-water" class="kp-input kp-tnum" type="number" step="10" min="20" max="1500" value="150" data-clamp-min="20" data-clamp-max="1500" data-clamp-fb="150" data-clamp-dec="0" />
          </div>
          <div class="kp-field">
            <label class="kp-label" for="bt-t3-dur">Target Pour Time (s)</label>
            <input id="bt-t3-dur" class="kp-input kp-tnum" type="number" step="5" min="5" max="300" value="35" data-clamp-min="5" data-clamp-max="300" data-clamp-fb="35" data-clamp-dec="0" />
          </div>
        </div>
      </div>
    </section>

    <!-- TOOL 4: Coin-Calibrated 1:1 On-Screen Physical Grind Cluster Comparator -->
    <section id="bt-tool-grind-comparator" class="bt-lab-tool-grid kp-hidden" data-tool-pane="comparator" aria-label="Coin-calibrated 1 to 1 physical coffee grind comparator">
      <div class="bt-lab-bezel">
        <div class="bt-lab-bezel__head">
          <div class="bt-lab-bezel__titles">
            <span class="bt-lab-kicker">TRUE 1:1 MILLIMETER GRIND COMPARATOR</span>
            <h2 class="bt-lab-bezel__title">Match Your Real Coffee Grounds</h2>
          </div>
          <span class="bt-lab-peak-readout bt-tnum" data-t4-scale-badge="1">3.78 px/mm</span>
        </div>
        <div class="bt-coin-ref-row" role="group" aria-label="Physical reference object">
          ${COIN_REFERENCES.map(
            (ref) =>
              `<button type="button" class="bt-lab-mode-btn" data-t4-ref="${ref.id}" aria-pressed="${ref.id === 'us_quarter' ? 'true' : 'false'}">${escapeHtml(ref.label)}</button>`,
          ).join('')}
        </div>
        <div data-t4-cal-host="1"></div>
        <div class="bt-coin-slider-row">
          <button type="button" class="bt-gram-step-btn" data-t4-step="-0.08" aria-label="Shrink calibration ring">&minus;</button>
          <label class="kp-sr-only" for="bt-t4-pxmm">Screen calibration scale in pixels per millimeter</label>
          <input id="bt-t4-pxmm" class="kp-vernier__range" type="range" min="2.4" max="7.5" step="0.04" value="3.78" />
          <button type="button" class="bt-gram-step-btn" data-t4-step="0.08" aria-label="Grow calibration ring">+</button>
        </div>
        <p class="bt-lab-bezel-foot">Place a real US Quarter, 1 Euro coin, or Credit Card edge directly on screen and slide until it matches 1:1. Then set a pinch of your grounds on white paper next to the clusters below.</p>
      </div>

      <div class="bt-lab-card">
        <div class="bt-grind-cluster-grid" data-t4-clusters="1"></div>
      </div>
    </section>
  `;

  const t1GrinderDropdown = createTactileSelectDropdown({
    id: 'bt-t1-grinder-pick',
    label: 'Grinder to Calibrate',
    placeholder: 'Fellow Ode Gen 2',
    searchPlaceholder: 'Search 29 grinders...',
    allowCustom: false,
    groups: [
      {
        heading: `All ${GRINDER_PROFILES.length} Calibrated Grinders`,
        options: GRINDER_PROFILES.map((g) => {
          t1GrinderMap.set(g.name, g.id);
          return { value: g.name, hint: `${g.brand} · ${g.minSetting}–${g.maxSetting} ${g.scaleUnit}` };
        }),
      },
    ],
    onChange: (vals) => {
      const gid = t1GrinderMap.get(vals[0] ?? '');
      if (gid) {
        t1GrinderId = gid;
        renderTool1();
      }
    },
  });
  t1GrinderDropdown.setSelected([getGrinderProfile(t1GrinderId).name]);
  (root.querySelector('[data-t1-grinder-slot]') as HTMLElement).appendChild(t1GrinderDropdown.element);

  let latestOmniRes = evaluateOmniParticleDistribution({
    d10Um: t1D10,
    d50Um: t1D50,
    d90Um: t1D90,
    grinderId: t1GrinderId,
    settingValue: t1DialLabel,
  });

  const renderTool1 = (): void => {
    latestOmniRes = evaluateOmniParticleDistribution({
      d10Um: t1D10,
      d50Um: t1D50,
      d90Um: t1D90,
      finesUnder100UmPct: t1FinesCustom,
      grinderId: t1GrinderId,
      settingValue: t1DialLabel,
    });
    const r = latestOmniRes;
    const gradeLabel =
      r.uniformityGrade === 'tight_unimodal'
        ? 'Tight Unimodal'
        : r.uniformityGrade === 'balanced_specialty'
          ? 'Balanced Specialty'
          : r.uniformityGrade === 'broad_bimodal'
            ? 'Broad Bimodal'
            : 'Excess Fines Risk';

    (root.querySelector('[data-t1-grade]') as HTMLElement).textContent = gradeLabel;
    (root.querySelector('[data-t1-svg]') as HTMLElement).innerHTML = renderOmniPsdCurveSvg(r);
    const shiftSign = r.predictedDrawdownShiftPct >= 0 ? '+' : '';
    const cleanSummary = r.summary.replace(/\bum\b/g, 'µm');
    (root.querySelector('[data-t1-readout]') as HTMLElement).innerHTML = `
      <div class="bt-lab-calc-kpis">
        <div><span>Span (D90-D10)/D50</span><strong>${r.span.toFixed(2)}</strong></div>
        <div><span>Sauter D<sub>32</sub></span><strong>${Math.round(r.estimatedSauterD32Um)} &mu;m</strong></div>
        <div><span>Permeability</span><strong>${r.kozenyCarmanPermeabilityFactor.toFixed(2)}&times;</strong></div>
        <div><span>Drawdown Shift</span><strong>${shiftSign}${r.predictedDrawdownShiftPct.toFixed(0)}%</strong></div>
      </div>
      <p class="bt-lab-calc-summary">${escapeHtml(cleanSummary)}</p>
    `;

    const sortNoticeEl = root.querySelector('[data-t1-sort-notice]') as HTMLElement;
    if (t1AutoSortedNotice || r.wasReordered) {
      sortNoticeEl.classList.remove('kp-hidden');
      sortNoticeEl.textContent = `Auto-sorted quantiles so D10 < D50 < D90 (${Math.round(r.d10Um)} / ${Math.round(r.d50Um)} / ${Math.round(r.d90Um)} µm).`;
    } else {
      sortNoticeEl.classList.add('kp-hidden');
      sortNoticeEl.textContent = '';
    }

    const saved = latestVm?.omniCalibration;
    const clearBtn = root.querySelector('[data-t1-clear]') as HTMLButtonElement;
    const statusEl = root.querySelector('[data-t1-status]') as HTMLElement;
    clearBtn.classList.toggle('kp-hidden', !saved);
    statusEl.textContent = saved
      ? `Active grinder anchor: Dial ${saved.dial ?? '--'} · D50 ${saved.d50Um ?? '--'} µm (Span ${saved.span?.toFixed(2) ?? '--'})`
      : 'Enter your DiFluid Omni or sieve reading and save to calibrate your grinder D50 predictions.';
  };

  const renderTool2 = (): void => {
    root.querySelectorAll<HTMLElement>('[data-t2-style]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.t2Style === t2Style ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-t2-roast]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.t2Roast === t2RoastLevel ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-t2-proc]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.t2Proc === t2Process ? 'true' : 'false');
    });
    (root.querySelector('[data-t2-decaf]') as HTMLElement).setAttribute(
      'aria-pressed',
      t2Decaf ? 'true' : 'false',
    );
    (root.querySelector('[data-t2-frozen]') as HTMLElement).setAttribute(
      'aria-pressed',
      t2Frozen ? 'true' : 'false',
    );

    const res = planRoastRestingWindow({
      roastDate: t2RoastDate || defaultRoastIso,
      roastLevel: t2RoastLevel,
      process: t2Process,
      decaf: t2Decaf,
      brewStyle: t2Style,
      bagWeightG: t2BagG,
      doseG: t2DoseG,
      cupsPerDay: t2CupsPerDay,
      now: todayIso,
    });

    (root.querySelector('[data-t2-svg]') as HTMLElement).innerHTML = renderRoastRestTimelineSvg(res, t2Frozen);
    (root.querySelector('[data-t2-readout]') as HTMLElement).innerHTML = `
      <div class="bt-lab-calc-kpis">
        <div><span>Opens (Day ${res.milestones.readyDay})</span><strong class="bt-nowrap">${escapeHtml(res.milestones.readyDate)}</strong></div>
        <div><span>Peak End (Day ${res.milestones.peakEndDay})</span><strong class="bt-nowrap">${escapeHtml(res.milestones.peakEndDate)}</strong></div>
        <div><span>Counter Portion</span><strong>${res.freezerSplitAdvice.keepOnCounterG} g</strong></div>
        <div><span>Freeze Tubes (0&deg;F)</span><strong>${res.freezerSplitAdvice.freezeNowG} g</strong></div>
      </div>
      <p class="bt-lab-calc-summary">${escapeHtml(res.summary)} ${escapeHtml(res.freezerSplitAdvice.message)}</p>
    `;
  };

  const renderTool3 = (): void => {
    root.querySelectorAll<HTMLElement>('[data-t3-gpt]').forEach((b) => {
      b.setAttribute('aria-pressed', Number(b.dataset.t3Gpt) === t3GramsPerTap ? 'true' : 'false');
    });
    (root.querySelector('[data-t3-tap-label]') as HTMLElement).textContent =
      t3TapsMs.length === 0
        ? `TAP EVERY ${t3GramsPerTap}g POURED`
        : `TAP +${t3GramsPerTap}g (${t3TapsMs.length} ${t3TapsMs.length === 1 ? 'tap' : 'taps'})`;

    const baseMs = t3TapsMs[0] ?? 0;
    const relativeTapsMs = t3TapsMs.map((t) => Math.max(0, t - baseMs));
    const res = evaluatePourTapPacer({
      targetWaterG: t3TargetG,
      targetDurationS: t3DurationS,
      tapTimestampsMs: relativeTapsMs,
      gramsPerTap: t3GramsPerTap,
    });

    const paceText =
      res.paceStatus === 'awaiting_taps'
        ? 'Awaiting Taps'
        : res.paceStatus === 'on_pace'
          ? 'On Pace'
          : res.paceStatus === 'slow'
            ? 'Pour Faster'
            : 'Ease Pour';
    (root.querySelector('[data-t3-pace]') as HTMLElement).textContent = paceText;
    (root.querySelector('[data-t3-svg]') as HTMLElement).innerHTML = renderFlowRateSpeedometerSvg(res);
    const deltaS = `${res.projectedDeltaS >= 0 ? '+' : ''}${Math.round(res.projectedDeltaS)}s`;
    (root.querySelector('[data-t3-readout]') as HTMLElement).innerHTML = `
      <div class="bt-lab-calc-kpis">
        <div><span>Live Flow</span><strong>${res.liveFlowRateGps > 0 ? `${res.liveFlowRateGps.toFixed(1)} g/s` : '--.- g/s'}</strong></div>
        <div><span>Target Flow</span><strong>${res.targetFlowRateGps.toFixed(1)} g/s</strong></div>
        <div><span>Poured / Left</span><strong>${Math.round(res.pouredSoFarG)}g / ${Math.round(res.remainingWaterG)}g</strong></div>
        <div><span>Projected Finish</span><strong>${Math.round(res.projectedDurationS)}s (${deltaS})</strong></div>
      </div>
      <p class="bt-lab-calc-summary">${escapeHtml(res.coachingCue)}</p>
    `;
  };

  const setToolTab = (tab: LabToolId): void => {
    activeTool = tab;
    root.querySelectorAll<HTMLElement>('[data-tool-tab]').forEach((b) => {
      b.setAttribute('aria-selected', b.dataset.toolTab === tab ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('[data-tool-pane]').forEach((el) => {
      el.classList.toggle('kp-hidden', el.dataset.toolPane !== tab);
    });
  };

  const syncInput = (input: HTMLInputElement, resyncDom: boolean): void => {
    if (input.id === 'bt-t1-fines') {
      if (!input.value.trim()) {
        t1FinesCustom = undefined;
      } else {
        const v = clampNum(input.value, 0, 85, 12);
        t1FinesCustom = v;
        if (resyncDom) input.value = fmtNum(v, 1);
      }
      renderTool1();
      return;
    }
    if (input.id === 'bt-t1-dial') {
      t1DialLabel = input.value.trim() || '6.5';
      renderTool1();
      return;
    }
    if (input.id === 'bt-t2-date') {
      if (input.value) t2RoastDate = input.value;
      renderTool2();
      return;
    }

    const min = Number(input.dataset.clampMin);
    const max = Number(input.dataset.clampMax);
    const fb = Number(input.dataset.clampFb);
    const dec = Number(input.dataset.clampDec ?? '0');
    if (input.type === 'number' && Number.isFinite(min) && Number.isFinite(max) && Number.isFinite(fb)) {
      const val = clampNum(input.value, min, max, fb);
      if (resyncDom) input.value = fmtNum(val, dec);
      switch (input.id) {
        case 'bt-t1-d10':
        case 'bt-t1-d50':
        case 'bt-t1-d90': {
          if (input.id === 'bt-t1-d10') t1D10 = val;
          else if (input.id === 'bt-t1-d50') t1D50 = val;
          else t1D90 = val;
          if (!resyncDom) {
            t1AutoSortedNotice = false;
          }
          renderTool1();
          if (resyncDom && latestOmniRes.wasReordered) {
            t1D10 = Math.round(latestOmniRes.d10Um);
            t1D50 = Math.round(latestOmniRes.d50Um);
            t1D90 = Math.round(latestOmniRes.d90Um);
            (root.querySelector('#bt-t1-d10') as HTMLInputElement).value = String(t1D10);
            (root.querySelector('#bt-t1-d50') as HTMLInputElement).value = String(t1D50);
            (root.querySelector('#bt-t1-d90') as HTMLInputElement).value = String(t1D90);
            t1AutoSortedNotice = true;
            renderTool1();
          }
          return;
        }
        case 'bt-t2-bag': t2BagG = val; renderTool2(); return;
        case 'bt-t2-dose': t2DoseG = val; renderTool2(); return;
        case 'bt-t2-cpd': t2CupsPerDay = val; renderTool2(); return;
        case 'bt-t3-water': t3TargetG = val; renderTool3(); return;
        case 'bt-t3-dur': t3DurationS = val; renderTool3(); return;
        default: break;
      }
    }
  };

  const renderTool4 = (): void => {
    const targetUm = Math.round(
      latestVm?.activeRecipe?.predictedOpticalD50Um ?? latestVm?.activeRecipe?.grindUm ?? 650,
    );
    const { calibrationHtml, clustersHtml } = renderCoinCalibratedGrindSvg({
      pxPerMm: t4PxPerMm,
      referenceId: t4Reference,
      activeTargetUm: targetUm,
    });
    const badge = root.querySelector('[data-t4-scale-badge]') as HTMLElement | null;
    if (badge) badge.textContent = `${t4PxPerMm.toFixed(2)} px/mm`;
    const calHost = root.querySelector('[data-t4-cal-host]') as HTMLElement | null;
    if (calHost) calHost.innerHTML = calibrationHtml;
    const clustersHost = root.querySelector('[data-t4-clusters]') as HTMLElement | null;
    if (clustersHost) clustersHost.innerHTML = clustersHtml;
    root.querySelectorAll<HTMLElement>('[data-t4-ref]').forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset.t4Ref === t4Reference ? 'true' : 'false');
    });
    const range = root.querySelector<HTMLInputElement>('#bt-t4-pxmm');
    if (range && document.activeElement !== range) range.value = t4PxPerMm.toFixed(2);
  };

  const onInput = (ev: Event): void => {
    if (ev.target instanceof HTMLInputElement) {
      if (ev.target.id === 'bt-t4-pxmm') {
        t4PxPerMm = Math.max(2.4, Math.min(7.5, Number(ev.target.value) || 3.78));
        renderTool4();
        return;
      }
      syncInput(ev.target, false);
    }
  };
  const onCommit = (ev: Event): void => {
    if (ev.target instanceof HTMLInputElement) syncInput(ev.target, true);
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    const tabBtn = target.closest<HTMLElement>('[data-tool-tab]');
    if (tabBtn?.dataset.toolTab) {
      setToolTab(tabBtn.dataset.toolTab as LabToolId);
      return;
    }

    if (target.closest('[data-t1-save]')) {
      if (t1GrinderId && t1GrinderId !== latestVm?.activeGrinderId) {
        actions.onSelectGrinder(t1GrinderId);
      }
      actions.onSaveOmniCalibration?.(latestOmniRes.calibration);
      renderTool1();
      return;
    }
    if (target.closest('[data-t1-clear]')) {
      actions.onSaveOmniCalibration?.(null);
      renderTool1();
      return;
    }

    const styleBtn = target.closest<HTMLElement>('[data-t2-style]');
    if (styleBtn?.dataset.t2Style) {
      t2Style = styleBtn.dataset.t2Style as 'filter' | 'espresso';
      renderTool2();
      return;
    }
    const roastBtn = target.closest<HTMLElement>('[data-t2-roast]');
    if (roastBtn?.dataset.t2Roast) {
      t2RoastLevel = roastBtn.dataset.t2Roast as RoastLevel;
      renderTool2();
      return;
    }
    const procBtn = target.closest<HTMLElement>('[data-t2-proc]');
    if (procBtn?.dataset.t2Proc) {
      t2Process = procBtn.dataset.t2Proc as ProcessMethod;
      renderTool2();
      return;
    }
    if (target.closest('[data-t2-decaf]')) {
      t2Decaf = !t2Decaf;
      renderTool2();
      return;
    }
    if (target.closest('[data-t2-frozen]')) {
      t2Frozen = !t2Frozen;
      renderTool2();
      return;
    }

    if (target.closest('[data-t3-tap]')) {
      const nowMs =
        typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : Date.now();
      t3TapsMs.push(nowMs);
      actions.onPlayTapPacerTick?.();
      renderTool3();
      return;
    }
    if (target.closest('[data-t3-reset]')) {
      t3TapsMs = [];
      renderTool3();
      return;
    }
    const t4RefBtn = target.closest<HTMLElement>('[data-t4-ref]');
    if (t4RefBtn?.dataset.t4Ref) {
      t4Reference = t4RefBtn.dataset.t4Ref as CoinReferenceId;
      actions.onPlayDialDetentTick?.();
      renderTool4();
      return;
    }
    const t4StepBtn = target.closest<HTMLElement>('[data-t4-step]');
    if (t4StepBtn?.dataset.t4Step) {
      t4PxPerMm = Math.max(2.4, Math.min(7.5, +(t4PxPerMm + Number(t4StepBtn.dataset.t4Step)).toFixed(2)));
      actions.onPlayDialDetentTick?.();
      renderTool4();
      return;
    }

    const gptBtn = target.closest<HTMLElement>('[data-t3-gpt]');
    if (gptBtn?.dataset.t3Gpt) {
      t3GramsPerTap = Number(gptBtn.dataset.t3Gpt);
      t3TapsMs = [];
      renderTool3();
    }
  };

  root.addEventListener('input', onInput);
  root.addEventListener('change', onCommit);
  root.addEventListener('focusout', onCommit);
  root.addEventListener('click', onClick);

  renderTool1();
  renderTool2();
  renderTool3();
  renderTool4();

  return {
    element: root,
    update(vm: UiViewModel): void {
      latestVm = vm;
      if (!initializedFromVm) {
        initializedFromVm = true;
        if (vm.activeGrinderId) {
          t1GrinderId = vm.activeGrinderId;
          t1GrinderDropdown.setSelected([getGrinderProfile(t1GrinderId).name]);
        }
        if (vm.omniCalibration) {
          if (vm.omniCalibration.d10Um) t1D10 = vm.omniCalibration.d10Um;
          if (vm.omniCalibration.d50Um) t1D50 = vm.omniCalibration.d50Um;
          if (vm.omniCalibration.d90Um) t1D90 = vm.omniCalibration.d90Um;
          if (vm.omniCalibration.dial) t1DialLabel = vm.omniCalibration.dial;
          (root.querySelector('#bt-t1-d10') as HTMLInputElement).value = String(Math.round(t1D10));
          (root.querySelector('#bt-t1-d50') as HTMLInputElement).value = String(Math.round(t1D50));
          (root.querySelector('#bt-t1-d90') as HTMLInputElement).value = String(Math.round(t1D90));
          (root.querySelector('#bt-t1-dial') as HTMLInputElement).value = t1DialLabel;
        }
        const activeBag = vm.coffees.find((c) => c.id === vm.activeCoffeeId) ?? vm.coffees[0];
        if (activeBag) {
          if (activeBag.roastDate) {
            t2RoastDate = activeBag.roastDate.slice(0, 10);
            (root.querySelector('#bt-t2-date') as HTMLInputElement).value = t2RoastDate;
          }
          if (activeBag.roastLevel && activeBag.roastLevel !== 'unknown') {
            t2RoastLevel = activeBag.roastLevel;
          }
          if (activeBag.process && activeBag.process !== 'unknown') {
            t2Process = activeBag.process;
          }
          t2Decaf = Boolean(activeBag.decaf);
          t2Frozen = Boolean(activeBag.isFrozen);
          if (activeBag.bagWeightG) {
            t2BagG = activeBag.bagWeightG;
            (root.querySelector('#bt-t2-bag') as HTMLInputElement).value = String(Math.round(t2BagG));
          }
        }
        renderTool2();
      }
      if (activeTool === 'omni') renderTool1();
      if (activeTool === 'comparator') renderTool4();
    },
    dispose(): void {
      t1GrinderDropdown.dispose();
      root.removeEventListener('input', onInput);
      root.removeEventListener('change', onCommit);
      root.removeEventListener('focusout', onCommit);
      root.removeEventListener('click', onClick);
    },
  };
}
