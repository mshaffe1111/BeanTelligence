/**
 * BeanTelligence — Screen 3: Make Coffee (`gear`) — 2-Column Live Brewing Console (BT-097)
 *  - Desktop (>=1024px): Left column = Coffee Bar + Compact Brewer Grid + Joined 4-Key Technique Rocker
 *    + Single Unified Dose & Water Console + Collapsed 1-Line Water/Filter/Altitude Bar;
 *    Right sticky column = ONE cohesive #183628 Matte Forest Hardware Deck housing the 88x88 SVG
 *    Rotary Grinder Dial, Live Recipe specs, Kettle Fill buffer, Flavor Compass, Beanjamin note,
 *    and primary 3D-lipped Start Brewing paddle (hiding the redundant floating dock on desktop!).
 *  - ZERO duplicate Brew Size controls, ZERO duplicate Lab Dose Override, ZERO 4-paragraph technique walls,
 *    ZERO pillbox confetti on read-only metadata, and step="1" exact slider sync.
 */

import type { BrewRecipe } from '../../core/contracts.ts';
import {
  boilingPointAtAltitudeC,
  boilingPointAtAltitudeF,
  getMethodWaterBounds,
  WATER_PROFILES,
  type BrewMethodCategory,
  type BrewMethodId,
  type BrewTechniqueId,
  type CoffeeBag,
  type FilterMedium,
  type Pulse46Options,
  type WaterProfileKey,
} from '../../core/index.ts';
import { createCoffeeLearningDrawer } from '../components/CoffeeLearningDrawer.ts';
import { createCoffeePickerDropdown } from '../components/CoffeePickerDropdown.ts';
import { createCustomPourPulseEditor } from '../components/CustomPourPulseEditor.ts';
import { createXBloomCockpit } from '../components/XBloomCockpit.ts';
import { renderBrewMethodIcon, renderUiIcon } from '../icons/customIcons.ts';
import type { KettleFillInfo, ScreenController, UiActions, UiViewModel } from '../types.ts';
import {
  escapeHtml,
  formatRatio,
  formatTemp,
} from '../utils/formatters.ts';
import {
  buildRecipeCoaching,
  formatBrewDuration,
  formatGrindTextureAnalogy,
  renderTechniquePourSparkline,
} from '../utils/uiCraftHelpers.ts';
import {
  renderBoilPointGaugeSvg,
  renderCarafeVolumeGaugeSvg,
  renderMineralWindowGaugeSvg,
} from '../utils/tactileInstruments.ts';

type CategoryFilter = 'all' | 'pourover' | 'hybrid_immersion' | 'pressure_cold';

const WATER_PROFILE_OPTIONS: ReadonlyArray<{
  key: WaterProfileKey;
  label: string;
  spec: string;
}> = [
  {
    key: 'sca_ideal',
    label: WATER_PROFILES.sca_ideal.name,
    spec: `${WATER_PROFILES.sca_ideal.ghPpm} GH · ${WATER_PROFILES.sca_ideal.khPpm} KH`,
  },
  {
    key: 'third_wave_light',
    label: WATER_PROFILES.third_wave_light.name,
    spec: `${WATER_PROFILES.third_wave_light.ghPpm} GH · ${WATER_PROFILES.third_wave_light.khPpm} KH`,
  },
  {
    key: 'soft',
    label: WATER_PROFILES.soft.name,
    spec: `${WATER_PROFILES.soft.ghPpm} GH · ${WATER_PROFILES.soft.khPpm} KH`,
  },
  {
    key: 'filtered',
    label: WATER_PROFILES.filtered.name,
    spec: `${WATER_PROFILES.filtered.ghPpm} GH · ${WATER_PROFILES.filtered.khPpm} KH`,
  },
  {
    key: 'tap_hard',
    label: WATER_PROFILES.tap_hard.name,
    spec: `${WATER_PROFILES.tap_hard.ghPpm} GH · ${WATER_PROFILES.tap_hard.khPpm} KH`,
  },
  {
    key: 'distilled_remin',
    label: WATER_PROFILES.distilled_remin.name,
    spec: `${WATER_PROFILES.distilled_remin.ghPpm} GH · ${WATER_PROFILES.distilled_remin.khPpm} KH`,
  },
];

const FILTER_MEDIUM_OPTIONS: ReadonlyArray<{ id: FilterMedium | ''; label: string }> = [
  { id: '', label: 'Brewer Default' },
  { id: 'paper_fast', label: 'Fast Abaca' },
  { id: 'paper_cone', label: 'Standard Paper' },
  { id: 'paper_flat', label: 'Flat Wave' },
  { id: 'paper_thick', label: 'Thick 3-Ply' },
  { id: 'cloth', label: 'Cloth' },
  { id: 'metal_mesh', label: 'Metal Mesh' },
];

const TECH_SHORT_NAMES: Record<BrewTechniqueId, string> = {
  standard: 'Balanced Classic',
  hoffmann: 'Hoffmann 5-Pulse',
  pulse: 'Kasuya 4:6',
  hedrick_121: 'Hedrick 1-2-1',
  rao_two_pour: 'Scott Rao 2-Pour',
  osmotic_flow: 'Osmotic Flow',
  april_50_50: 'Patrik Rolf 50/50',
  gagne_zero_bypass: 'Gagné Zero-Bypass',
  aeropress_inverted: 'Inverted Steep',
  aeropress_prismo: 'Fellow Prismo',
  espresso_turbo: '6-Bar Turbo Shot',
  espresso_blooming: '30s Blooming Lever',
  flash: 'Flash Iced',
  iceafter: 'Iced After',
};

const LOCK_SVG =
  '<svg viewBox="0 0 18 18" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="8" width="11" height="7.5" rx="2"/><path d="M6 8V5.5a3 3 0 0 1 6 0V8"/></svg>';

const UNLOCK_SVG =
  '<svg viewBox="0 0 18 18" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="8" width="11" height="7.5" rx="2"/><path d="M6 8V5.5a3 3 0 0 1 5.6-1.4"/></svg>';

function formatFilterMediumLabel(medium: FilterMedium): string {
  switch (medium) {
    case 'paper_fast':
      return 'Fast Abaca';
    case 'paper_cone':
      return 'Cone Paper';
    case 'paper_flat':
      return 'Flat Wave';
    case 'paper_thick':
      return '3-Ply Bonded';
    case 'cloth':
      return 'Cloth';
    case 'metal_mesh':
      return 'Metal Mesh';
    case 'pressurized_basket':
      return 'Pressurized';
    case 'none':
      return 'Unfiltered';
  }
}

function readKettleFill(recipe: BrewRecipe | null): KettleFillInfo | null {
  if (!recipe) return null;
  const kf = (recipe as BrewRecipe & { kettleFill?: KettleFillInfo | null }).kettleFill;
  return kf && kf.applicable ? kf : null;
}

function renderRotaryGrinderDialSvg(grindUm: number): string {
  const clamped = Math.max(200, Math.min(1100, Number.isFinite(grindUm) ? grindUm : 600));
  const norm = (clamped - 200) / 900;
  const angleDeg = Math.round(-135 + norm * 270);
  const ticks: string[] = [];
  for (let i = 0; i <= 18; i++) {
    const deg = -135 + i * 15;
    const isMajor = i % 3 === 0;
    const rad = ((deg - 90) * Math.PI) / 180;
    const rOuter = 40;
    const rInner = isMajor ? 33.5 : 36;
    const x1 = (44 + rInner * Math.cos(rad)).toFixed(1);
    const y1 = (44 + rInner * Math.sin(rad)).toFixed(1);
    const x2 = (44 + rOuter * Math.cos(rad)).toFixed(1);
    const y2 = (44 + rOuter * Math.sin(rad)).toFixed(1);
    ticks.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${isMajor ? '#f6f3ec' : 'rgba(246,243,236,0.42)'}" stroke-width="${isMajor ? '2' : '1.2'}" stroke-linecap="round"/>`,
    );
  }
  return `
    <svg viewBox="0 0 88 88" width="88" height="88" role="img" aria-label="Rotary grinder dial at ${Math.round(clamped)} microns">
      <circle cx="44" cy="44" r="42" fill="#0d2017"/>
      ${ticks.join('')}
      <circle cx="44" cy="44" r="28" fill="#1f4734"/>
      <circle cx="44" cy="44" r="24" fill="#183628"/>
      <g transform="rotate(${angleDeg} 44 44)">
        <line x1="44" y1="44" x2="44" y2="21.5" stroke="#f5be4f" stroke-width="3.2" stroke-linecap="round"/>
        <circle cx="44" cy="24" r="2.2" fill="#c84620"/>
      </g>
      <circle cx="44" cy="44" r="6" fill="#f6f3ec"/>
      <circle cx="44" cy="44" r="2.5" fill="#183628"/>
    </svg>
  `;
}

function computeFlavorCompass(ratio: number, tempF: number): { pct: number; label: string } {
  const ratioNorm = Math.max(0, Math.min(1, (17.5 - ratio) / 5.5));
  const tempNorm = Math.max(0, Math.min(1, (tempF - 192) / 18));
  const pct = Math.round(Math.max(8, Math.min(92, (ratioNorm * 0.72 + tempNorm * 0.28) * 100)));
  const label =
    pct <= 36
      ? 'Bright & Floral'
      : pct >= 66
        ? 'Rich & Syrupy'
        : 'Balanced & Sweet';
  return { pct, label };
}

function matchesCategory(cat: BrewMethodCategory, filter: CategoryFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'pourover') return cat === 'percolation';
  if (filter === 'hybrid_immersion') return cat === 'hybrid' || cat === 'immersion';
  if (filter === 'pressure_cold') return cat === 'pressure' || cat === 'cold';
  return true;
}

export function createMethodGearScreen(
  actions: UiActions,
  onEditCoffee?: (bag: CoffeeBag) => void,
): ScreenController {
  const root = document.createElement('section');
  root.className = 'bt-container';
  root.dataset.screen = 'gear';
  root.setAttribute('aria-label', 'Make Coffee: Select Coffee, Brewer, and Grinder');

  let categoryFilter: CategoryFilter = 'all';
  let showAllMethods = false;
  let grinderSheetOpen = false;
  let grinderSearch = '';
  let scienceDrawerOpen = false;
  let localRatioLocked = true;
  let includeFilterRinse = false;
  let latestVm: UiViewModel | null = null;

  const coffeePicker = createCoffeePickerDropdown({
    label: '',
    onSelectCoffee: (coffeeId) => actions.onSelectCoffee(coffeeId, 'gear'),
    onAddNewCoffee: () => actions.onNavigate('entry'),
    onEditCoffee,
    onToggleBagFinished: actions.onToggleBagFinished
      ? (coffeeId) => actions.onToggleBagFinished?.(coffeeId)
      : undefined,
    onDeleteCoffee: actions.onDeleteCoffee
      ? (coffeeId) => actions.onDeleteCoffee?.(coffeeId)
      : undefined,
  });

  root.innerHTML = `
    <div class="bt-gear-workspace">
      <div class="bt-gear-controls">
        <div class="bt-row bt-row--between" style="flex-wrap:nowrap;gap:8px;">
          <h1 style="font-size:clamp(1.35rem,3vw,1.65rem);">Make Coffee</h1>
          <button type="button" class="kp-ticket kp-ticket--btn" data-gear-add-coffee="1">
            <span>+ Add Coffee</span>
          </button>
        </div>
        <div data-gear-picker-slot="1"></div>
        <div class="bt-bag-palette-strip kp-hidden" data-gear-bag-palette="1"></div>

        <div class="kp-panel bt-stack">
          <div class="bt-row bt-row--between">
            <h2>1. Brew Method</h2>
            <div class="bt-underline-index" style="width:auto;" role="group" aria-label="Filter brew methods">
              <button type="button" class="bt-underline-index__tab" data-method-cat="all" aria-pressed="true" data-method-cat-all-label="1">All 25</button>
              <button type="button" class="bt-underline-index__tab" data-method-cat="pourover" aria-pressed="false">Pour-over</button>
              <button type="button" class="bt-underline-index__tab" data-method-cat="hybrid_immersion" aria-pressed="false">Steep</button>
              <button type="button" class="bt-underline-index__tab" data-method-cat="pressure_cold" aria-pressed="false">Espresso</button>
            </div>
          </div>
          <div class="bt-method-grid" data-method-grid="1"></div>
          <div id="bt-shape-shifter-paper" class="bt-shape-paper-card kp-hidden" data-shape-paper-card="1" role="region" aria-label="Cone vs Flat Wave paper geometry">
            <div class="bt-shape-paper-card__head">
              <strong data-shape-paper-title="1">Filter Paper Geometry</strong>
              <span class="kp-hint">Shifts brightness vs. round sweetness</span>
            </div>
            <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="Choose Cone or Flat Wave paper">
              <button type="button" class="bt-sliding-track__opt" data-shape-paper="paper_cone" aria-pressed="false">Cone Paper (Bright &amp; Floral)</button>
              <button type="button" class="bt-sliding-track__opt" data-shape-paper="paper_flat" aria-pressed="false">Flat Wave (Round &amp; Sweet)</button>
            </div>
          </div>
          <button type="button" class="bt-btn bt-btn--mist bt-btn--compact kp-hidden" data-toggle-all-methods="1" aria-expanded="false">
            <span data-all-methods-label="1">Show all 25 brewers</span>
            ${renderUiIcon('chevronDown', { size: 15 })}
          </button>
          <div class="kp-hidden" data-legacy-philips="1"></div>
        </div>

        <div data-xbloom-cockpit-slot="1"></div>

        <div class="kp-panel bt-stack">
          <div class="bt-row bt-row--between">
            <h2>2. Recipe Style</h2>
            <span class="kp-hint bt-tnum" data-tech-count-label="1">Champion styles</span>
          </div>
          <div class="bt-tech-rocker" role="group" aria-label="World-champion recipe style" data-technique-stations="1"></div>
          <p class="bt-tech-summary-line" data-tech-summary="1"></p>
          <div class="kp-hidden" data-pulse46-panel="1"></div>
          <div class="kp-hidden" data-ice-panel="1"></div>
        </div>

        <div class="kp-panel bt-stack">
          <div class="bt-row bt-row--between">
            <h2>3. Dose &amp; Water</h2>
            <div class="bt-row" style="gap:6px;">
              <button type="button" class="bt-ratio-lock-btn bt-tnum" data-toggle-ratio-lock="1" aria-pressed="true">
                <span data-ratio-lock-icon="1">${LOCK_SVG}</span>
                <span data-ratio-lock-label="1">Ratio Locked · 1:16</span>
              </button>
              <button type="button" class="bt-quiet-link kp-hidden" data-reset-gram-auto="1">Auto</button>
            </div>
          </div>

          <div class="bt-dose-water-console">
            <div class="bt-gram-grid">
              <div class="kp-field">
                <label class="kp-label" for="bt-direct-dose">Coffee Dose</label>
                <div class="bt-gram-stepper">
                  <button type="button" class="bt-gram-step-btn" data-step-dose="-0.5" aria-label="Decrease coffee dose by 0.5 grams">&minus;</button>
                  <div class="bt-gram-input-wrap">
                    <input id="bt-direct-dose" class="kp-input bt-tnum" type="number" min="5" max="120" step="0.1" value="15.0" />
                    <span class="bt-gram-unit" aria-hidden="true">g</span>
                  </div>
                  <button type="button" class="bt-gram-step-btn" data-step-dose="0.5" aria-label="Increase coffee dose by 0.5 grams">+</button>
                </div>
              </div>

              <div class="kp-field">
                <label class="kp-label" id="bt-direct-water-label" for="bt-direct-water" data-direct-water-label="1">Brew Water</label>
                <div class="bt-gram-stepper">
                  <button type="button" class="bt-gram-step-btn" data-step-water="-10" aria-label="Decrease brew water by 10 grams">&minus;</button>
                  <div class="bt-gram-input-wrap">
                    <input id="bt-direct-water" class="kp-input bt-tnum" type="number" min="30" max="1500" step="1" value="250" />
                    <span class="bt-gram-unit" aria-hidden="true">g</span>
                  </div>
                  <button type="button" class="bt-gram-step-btn" data-step-water="10" aria-label="Increase brew water by 10 grams">+</button>
                </div>
              </div>
            </div>

            <div class="bt-vessel-gauge-slot" data-vessel-gauge="1"></div>

            <div class="bt-gear-remaining-row kp-hidden" data-gear-remaining-wrap="1">
              <button type="button" id="bt-gear-use-remaining" class="bt-btn bt-btn--compact bt-btn--clay bt-gear-remaining-btn" data-use-remaining-grams="0">
                ${renderUiIcon('shelf', { size: 16 })}
                <span data-gear-remaining-label="1">Use Remaining 18g in Bag</span>
              </button>
            </div>

            <div class="bt-row bt-row--between" style="gap:6px;">
              <div class="bt-row" data-water-presets="1">
                <button type="button" class="kp-ticket kp-ticket--btn kp-tnum" data-water-preset="200">200g Solo</button>
                <button type="button" class="kp-ticket kp-ticket--btn kp-tnum" data-water-preset="250">250g Cup</button>
                <button type="button" class="kp-ticket kp-ticket--btn kp-tnum" data-water-preset="350">350g Mug</button>
                <button type="button" class="kp-ticket kp-ticket--btn kp-tnum" data-water-preset="500">500g Carafe</button>
              </div>
              <span class="kp-hint bt-tnum kp-sr-only" data-water-readout="1">250 g</span>
            </div>
          </div>
        </div>

        <div data-custom-pulse-slot="1"></div>
        <div data-gear-learning-slot="1"></div>

        <div class="bt-stack bt-stack--sm kp-hidden" data-science-wrap="1">
          <button type="button" class="bt-science-summary-toggle" data-science-drawer-toggle="1" aria-expanded="false">
            <span class="bt-science-summary-toggle__copy">
              <span class="bt-science-summary-toggle__title" data-science-heading="1">Water, Filter &amp; Altitude</span>
              <span class="bt-science-summary-toggle__spec bt-tnum" data-science-summary-spec="1">68 GH · Brewer default · 0 ft</span>
            </span>
            ${renderUiIcon('chevronDown', { size: 18 })}
          </button>

          <div class="bt-science-panel kp-hidden" data-science-panel="1">
            <div class="bt-row bt-row--between">
              <p class="kp-hint" data-science-sub="1">Fine-tune water chemistry, filter paper, and altitude boil cap.</p>
              <button type="button" class="bt-btn bt-btn--text bt-btn--compact kp-hidden" data-reset-overrides="1">Reset to Auto</button>
            </div>

            <div class="bt-lab-gauges" data-lab-gauges="1"></div>

            <div class="kp-field">
              <div class="bt-row bt-row--between">
                <span class="kp-label">Water Chemistry</span>
                <span class="kp-hint bt-tnum" style="font-size:0.8125rem;" data-lab-water-detail="1">68 GH · 40 KH ppm</span>
              </div>
              <div class="bt-water-grid" role="group" aria-label="Water chemistry profile" data-water-profile-grid="1">
                ${WATER_PROFILE_OPTIONS.map(
                  (wp) => `
                    <button type="button" class="bt-water-card" data-select-water-profile="${wp.key}" aria-pressed="${wp.key === 'sca_ideal' ? 'true' : 'false'}">
                      <span class="bt-water-card__name">${escapeHtml(wp.label)}</span>
                      <span class="bt-water-card__spec bt-tnum">${escapeHtml(wp.spec)}</span>
                    </button>
                  `,
                ).join('')}
              </div>
            </div>

            <div class="kp-field" data-filter-medium-section="1">
              <div class="bt-row bt-row--between">
                <span class="kp-label">Filter Paper / Medium</span>
                <span class="kp-hint" style="font-size:0.8125rem;" data-filter-medium-active="1">Brewer default</span>
              </div>
              <div class="kp-rocker kp-rocker--wrap" role="group" aria-label="Filter paper or mesh medium">
                ${FILTER_MEDIUM_OPTIONS.map(
                  (opt) =>
                    `<button type="button" class="kp-rocker__key" data-select-filter-medium="${opt.id}" aria-pressed="${opt.id === '' ? 'true' : 'false'}">${escapeHtml(opt.label)}</button>`,
                ).join('')}
              </div>
            </div>

            <div class="kp-field">
              <label class="kp-label" for="bt-sci-altitude">Brewing Altitude (ft)</label>
              <input id="bt-sci-altitude" class="kp-input bt-tnum" type="number" min="0" max="15000" step="50" value="0" />
            </div>
          </div>
        </div>
      </div>

      <aside class="bt-gear-sticky-col" aria-label="Live tailored recipe and grinder deck">
        <div class="bt-hardware-deck">
          <div class="bt-hardware-deck__head">
            <div class="bt-hardware-deck__top">
              <span class="bt-hardware-deck__grinder-name" data-active-grinder-name="1">Calibrated grinder</span>
              <button type="button" class="bt-btn bt-btn--compact bt-btn--clay" data-toggle-grinder-sheet="1" aria-expanded="false">
                <span data-grinder-toggle-label="1">Grinder</span>
                ${renderUiIcon('chevronDown', { size: 15 })}
              </button>
            </div>
            <div class="bt-hardware-deck__dial-row">
              <div class="bt-rotary-dial" data-rotary-dial="1">${renderRotaryGrinderDialSvg(600)}</div>
              <div class="bt-hardware-deck__readout">
                <span class="bt-hardware-deck__grinder-val" data-active-grinder-setting="1">Medium</span>
                <span class="bt-hardware-deck__analogy" data-active-grinder-analogy="1">Medium-fine, like table salt</span>
                <span class="kp-hint bt-tnum kp-hidden" style="color:var(--ink-on-forest-muted);font-size:0.75rem;" data-gear-omni-badge="1"></span>
              </div>
            </div>
          </div>

          <div class="bt-grinder-sheet kp-hidden" data-grinder-sheet="1">
            <div class="bt-search-wrap">
              <span class="bt-search-wrap__icon">${renderUiIcon('search', { size: 18 })}</span>
              <label class="kp-sr-only" for="bt-grinder-search">Search calibrated grinders</label>
              <input id="bt-grinder-search" class="kp-input" type="search" placeholder="Search 28 grinders (Timemore S3, Comandante, Fellow Ode, Baratza...)" autocomplete="off" />
            </div>
            <div class="bt-grinder-list" data-grinder-list="1"></div>
          </div>

          <div class="bt-stack" data-gear-preview="1"></div>

          <button type="button" class="bt-btn bt-btn--terracotta kp-btn--lg bt-gear-desktop-start" data-gear-go-brew="1">
            <span>Start Brewing</span>
            ${renderUiIcon('chevronRight', { size: 18 })}
          </button>
        </div>
      </aside>
    </div>

    <div class="bt-gear-dock kp-hidden" data-gear-dock="1" role="region" aria-label="Live tailored brew recipe">
      <div class="bt-gear-dock__info">
        <span class="bt-gear-dock__meta bt-tnum" data-dock-meta="1">V60 · Medium</span>
        <span class="bt-gear-dock__numbers bt-tnum" data-dock-numbers="1">15.0g · 250g · 200&deg;F</span>
      </div>
      <button type="button" class="bt-btn bt-btn--terracotta bt-gear-dock__cta" data-gear-go-brew="1">
        <span>Start Brewing</span>
        ${renderUiIcon('chevronRight', { size: 17 })}
      </button>
    </div>
  `;

  const pickerSlot = root.querySelector('[data-gear-picker-slot]') as HTMLElement;
  pickerSlot.appendChild(coffeePicker.element);

  const xbloomCockpit = createXBloomCockpit(actions);
  const xbloomCockpitSlot = root.querySelector('[data-xbloom-cockpit-slot]') as HTMLElement;
  xbloomCockpitSlot.appendChild(xbloomCockpit.element);

  const customPulseEditor = createCustomPourPulseEditor(actions);
  const customPulseSlot = root.querySelector('[data-custom-pulse-slot]') as HTMLElement;
  customPulseSlot.appendChild(customPulseEditor.element);

  const learningDrawer = createCoffeeLearningDrawer({ idPrefix: 'gear' });
  const learningSlot = root.querySelector('[data-gear-learning-slot]') as HTMLElement;
  learningSlot.appendChild(learningDrawer.element);

  const bagPaletteEl = root.querySelector('[data-gear-bag-palette]') as HTMLElement;
  const methodGridEl = root.querySelector('[data-method-grid]') as HTMLElement;
  const shapePaperCardEl = root.querySelector('[data-shape-paper-card]') as HTMLElement;
  const shapePaperTitleEl = root.querySelector('[data-shape-paper-title]') as HTMLElement;
  const methodCatAllLabelEl = root.querySelector('[data-method-cat-all-label]') as HTMLElement;
  const toggleAllMethodsBtn = root.querySelector('[data-toggle-all-methods]') as HTMLButtonElement;
  const allMethodsLabelEl = root.querySelector('[data-all-methods-label]') as HTMLElement;
  const legacyPhilipsEl = root.querySelector('[data-legacy-philips]') as HTMLElement;
  const techCountLabelEl = root.querySelector('[data-tech-count-label]') as HTMLElement;
  const techStationsEl = root.querySelector('[data-technique-stations]') as HTMLElement;
  const techSummaryEl = root.querySelector('[data-tech-summary]') as HTMLElement;
  const pulse46PanelEl = root.querySelector('[data-pulse46-panel]') as HTMLElement;
  const icePanelEl = root.querySelector('[data-ice-panel]') as HTMLElement;

  const rotaryDialEl = root.querySelector('[data-rotary-dial]') as HTMLElement;
  const grinderNameEl = root.querySelector('[data-active-grinder-name]') as HTMLElement;
  const grinderSettingEl = root.querySelector('[data-active-grinder-setting]') as HTMLElement;
  const grinderAnalogyEl = root.querySelector('[data-active-grinder-analogy]') as HTMLElement;
  const gearOmniBadgeEl = root.querySelector('[data-gear-omni-badge]') as HTMLElement;
  const grinderToggleBtn = root.querySelector('[data-toggle-grinder-sheet]') as HTMLButtonElement;
  const grinderToggleLabel = root.querySelector('[data-grinder-toggle-label]') as HTMLElement;
  const grinderSheetEl = root.querySelector('[data-grinder-sheet]') as HTMLElement;
  const grinderSearchInput = root.querySelector('#bt-grinder-search') as HTMLInputElement;
  const grinderListEl = root.querySelector('[data-grinder-list]') as HTMLElement;

  const ratioLockBtn = root.querySelector('[data-toggle-ratio-lock]') as HTMLButtonElement;
  const ratioLockIconEl = root.querySelector('[data-ratio-lock-icon]') as HTMLElement;
  const ratioLockLabelEl = root.querySelector('[data-ratio-lock-label]') as HTMLElement;
  const resetGramAutoBtn = root.querySelector('[data-reset-gram-auto]') as HTMLButtonElement;
  const directDoseInput = root.querySelector('#bt-direct-dose') as HTMLInputElement;
  const directWaterInput = root.querySelector('#bt-direct-water') as HTMLInputElement;
  const directWaterLabelEl = root.querySelector('[data-direct-water-label]') as HTMLLabelElement;

  const vesselGaugeEl = root.querySelector('[data-vessel-gauge]') as HTMLElement;
  const waterReadoutEl = root.querySelector('[data-water-readout]') as HTMLElement;
  const waterPresetsEl = root.querySelector('[data-water-presets]') as HTMLElement;
  let lastWaterMethodId: BrewMethodId | null = null;

  const scienceWrapEl = root.querySelector('[data-science-wrap]') as HTMLElement;
  const scienceToggleBtn = root.querySelector('[data-science-drawer-toggle]') as HTMLButtonElement;
  const scienceSummarySpecEl = root.querySelector('[data-science-summary-spec]') as HTMLElement;
  const sciencePanelEl = root.querySelector('[data-science-panel]') as HTMLElement;
  const labGaugesEl = root.querySelector('[data-lab-gauges]') as HTMLElement;
  const scienceHeadingEl = root.querySelector('[data-science-heading]') as HTMLElement;
  const scienceSubEl = root.querySelector('[data-science-sub]') as HTMLElement;
  const resetOverridesBtn = root.querySelector('[data-reset-overrides]') as HTMLButtonElement;
  const altitudeInput = root.querySelector('#bt-sci-altitude') as HTMLInputElement;
  const labWaterDetailEl = root.querySelector('[data-lab-water-detail]') as HTMLElement;
  const filterMediumSectionEl = root.querySelector('[data-filter-medium-section]') as HTMLElement;
  const filterMediumActiveEl = root.querySelector('[data-filter-medium-active]') as HTMLElement;

  const previewEl = root.querySelector('[data-gear-preview]') as HTMLElement;
  const dockEl = root.querySelector('[data-gear-dock]') as HTMLElement;
  const dockMetaEl = root.querySelector('[data-dock-meta]') as HTMLElement;
  const dockNumbersEl = root.querySelector('[data-dock-numbers]') as HTMLElement;
  let lastDockSig = '';
  let dockPulseTimer: ReturnType<typeof setTimeout> | null = null;

  const setGrinderSheetOpen = (open: boolean): void => {
    grinderSheetOpen = open;
    grinderToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    grinderToggleLabel.textContent = open ? 'Done' : 'Grinder';
    grinderSheetEl.classList.toggle('kp-hidden', !open);
    if (open) grinderSearchInput.focus();
  };

  const setScienceDrawerOpen = (open: boolean): void => {
    scienceDrawerOpen = open;
    scienceToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    sciencePanelEl.classList.toggle('kp-hidden', !open);
  };

  const CORE_METHOD_IDS = new Set<string>([
    'v60',
    'origami',
    'orea_v4',
    'aeropress',
    'espresso',
    'xbloom',
  ]);

  const renderMethods = (vm: UiViewModel): void => {
    methodCatAllLabelEl.textContent = `All ${vm.brewMethods.length}`;
    const filtered = vm.brewMethods.filter((m) => matchesCategory(m.category, categoryFilter));
    const canCollapse = categoryFilter === 'all' && filtered.length > 6;
    const visible =
      canCollapse && !showAllMethods
        ? filtered.filter((m) => CORE_METHOD_IDS.has(String(m.id)) || m.id === vm.activeMethodId)
        : filtered;

    toggleAllMethodsBtn.classList.toggle('kp-hidden', !canCollapse);
    if (canCollapse) {
      toggleAllMethodsBtn.setAttribute('aria-expanded', showAllMethods ? 'true' : 'false');
      allMethodsLabelEl.textContent = showAllMethods
        ? 'Show popular brewers'
        : `Show all ${filtered.length} brewers`;
    }

    methodGridEl.innerHTML = visible
      .map((m) => {
        const active = m.id === vm.activeMethodId;
        return `
          <button type="button" class="bt-method-tile" data-select-method="${m.id}" aria-pressed="${active ? 'true' : 'false'}">
            <img src="./art/brewers/${m.id}.png" class="bt-brewer-art" alt="" width="40" height="40" loading="lazy" decoding="async" />
            <span class="bt-method-tile__copy">
              <span class="bt-method-tile__name">${escapeHtml(m.shortName)}</span>
              <span class="bt-method-tile__meta kp-tnum">${formatRatio(m.defaultRatio)} · ${formatBrewDuration(m.defaultBrewTimeS)}</span>
            </span>
          </button>
        `;
      })
      .join('');

    // 1-Tap Cone vs Flat Wave Paper switcher on shape-shifter drippers (Origami & Orea V4)
    const isShapeShifter = vm.activeMethodId === 'origami' || vm.activeMethodId === 'orea_v4';
    shapePaperCardEl.classList.toggle('kp-hidden', !isShapeShifter);
    if (isShapeShifter) {
      shapePaperTitleEl.textContent =
        vm.activeMethodId === 'origami'
          ? 'Origami Paper Shape'
          : 'Orea V4 Filter Geometry';
      const activePaper =
        vm.activeFilterMedium ?? vm.activeRecipe?.effectiveFilterMedium ?? 'paper_flat';
      shapePaperCardEl.querySelectorAll<HTMLElement>('[data-shape-paper]').forEach((btn) => {
        btn.setAttribute('aria-pressed', btn.dataset.shapePaper === activePaper ? 'true' : 'false');
      });
    }

    const hasPhilips = (vm.ownedBrewers ?? []).includes('philips5500');
    if (hasPhilips) {
      legacyPhilipsEl.classList.remove('kp-hidden');
      legacyPhilipsEl.innerHTML = `
        <div class="kp-band bt-row">
          ${renderBrewMethodIcon('philips5500', { size: 28 })}
          <span class="kp-hint"><strong>Philips 5500 LatteGo</strong> detected in your saved gear. Historical brews stay preserved losslessly.</span>
        </div>
      `;
    } else {
      legacyPhilipsEl.classList.add('kp-hidden');
    }
  };

  const renderTechniques = (vm: UiViewModel): void => {
    const activeMethod = vm.brewMethods.find((m) => m.id === vm.activeMethodId);
    const compatible = vm.techniques.filter((t) => {
      if (activeMethod?.supportsTechniques?.length) {
        return activeMethod.supportsTechniques.includes(t.id);
      }
      return t.compatibleMethods.includes(vm.activeMethodId);
    });
    const list = compatible.length > 0 ? compatible : vm.techniques;
    techCountLabelEl.textContent = `${list.length} ${list.length === 1 ? 'style' : 'champion styles'}`;

    techStationsEl.innerHTML = list
      .map((t) => {
        const active = t.id === vm.activeTechniqueId;
        return `
          <button type="button" class="bt-tech-rocker__key" data-select-technique="${t.id}" aria-pressed="${active ? 'true' : 'false'}">
            <span class="bt-tech-rocker__svg">${renderTechniquePourSparkline(t.id)}</span>
            <span class="bt-tech-rocker__title">${escapeHtml(TECH_SHORT_NAMES[t.id] ?? t.name)}</span>
          </button>
        `;
      })
      .join('');

    const activeTech = list.find((t) => t.id === vm.activeTechniqueId) ?? list[0];
    techSummaryEl.textContent = activeTech
      ? `${activeTech.name}: ${activeTech.description}`
      : '';

    if (vm.activeTechniqueId === 'pulse') {
      pulse46PanelEl.classList.remove('kp-hidden');
      pulse46PanelEl.innerHTML = `
        <div class="kp-band bt-form-grid">
          <div class="kp-field">
            <span class="kp-label">First 40% Balance (Kasuya 4:6)</span>
            <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="4:6 balance">
              ${(['bright', 'balanced', 'sweet'] as const)
                .map(
                  (b) =>
                    `<button type="button" class="bt-sliding-track__opt" data-pulse-balance="${b}" aria-pressed="${vm.pulse46.balance === b ? 'true' : 'false'}">${b[0].toUpperCase() + b.slice(1)}</button>`,
                )
                .join('')}
            </div>
          </div>
          <div class="kp-field">
            <span class="kp-label">Last 60% Strength</span>
            <div class="bt-sliding-track bt-sliding-track--full" role="group" aria-label="4:6 strength">
              ${(['light', 'medium', 'strong'] as const)
                .map(
                  (s) =>
                    `<button type="button" class="bt-sliding-track__opt" data-pulse-strength="${s}" aria-pressed="${vm.pulse46.strength === s ? 'true' : 'false'}">${s[0].toUpperCase() + s.slice(1)}</button>`,
                )
                .join('')}
            </div>
          </div>
        </div>
      `;
    } else {
      pulse46PanelEl.classList.add('kp-hidden');
    }

    if (vm.activeTechniqueId === 'flash' || vm.activeTechniqueId === 'iceafter') {
      icePanelEl.classList.remove('kp-hidden');
      icePanelEl.innerHTML = `
        <div class="kp-band kp-vernier">
          <div class="kp-vernier__header">
            <label class="kp-label" for="bt-ice-share-range">Ice Share of Total Liquid</label>
            <span class="kp-vernier__value kp-tnum">${Math.round(vm.iceSharePct)}% ice</span>
          </div>
          <input id="bt-ice-share-range" class="kp-vernier__range" type="range" min="20" max="50" step="5" value="${Math.round(vm.iceSharePct)}" data-ice-range="1" />
        </div>
      `;
    } else {
      icePanelEl.classList.add('kp-hidden');
    }
  };

  const renderGrinders = (vm: UiViewModel): void => {
    const activeGrinder = vm.grinders.find((g) => g.id === vm.activeGrinderId);
    const activeRecipe = vm.activeRecipe;
    const predD50 = activeRecipe?.predictedOpticalD50Um;
    const effectiveDisplayUm = activeRecipe
      ? Math.round(typeof predD50 === 'number' && Number.isFinite(predD50) ? predD50 : activeRecipe.grindUm)
      : 600;
    const umUnit = typeof predD50 === 'number' && Number.isFinite(predD50) ? 'µm D50' : 'µm';

    rotaryDialEl.innerHTML = renderRotaryGrinderDialSvg(effectiveDisplayUm);
    grinderNameEl.textContent = activeGrinder
      ? `${activeGrinder.name} (${activeGrinder.umPerStep} µm/step)`
      : 'Select your grinder';

    const hasUmInSetting = Boolean(
      activeRecipe && /µm|um\b/i.test(activeRecipe.grinderSettingLabel),
    );
    grinderSettingEl.textContent = activeRecipe
      ? vm.experienceLevel === 'expert' && !hasUmInSetting
        ? `${activeRecipe.grinderSettingLabel} · ${effectiveDisplayUm} ${umUnit}`
        : activeRecipe.grinderSettingLabel
      : 'Calibrated';
    grinderAnalogyEl.textContent = activeRecipe
      ? formatGrindTextureAnalogy(effectiveDisplayUm, activeRecipe.grindTextureAnalogy)
      : 'Medium-fine, like table salt';

    const omni = vm.omniCalibration;
    const anchorD50 = omni?.d50Um;
    if (typeof predD50 === 'number' && Number.isFinite(predD50)) {
      const refPart =
        omni?.dial && typeof anchorD50 === 'number' && Number.isFinite(anchorD50)
          ? ` (ref Dial ${omni.dial} = ${Math.round(anchorD50)} µm)`
          : '';
      gearOmniBadgeEl.textContent = `DiFluid Omni calibrated · ${Math.round(predD50)} µm D50${refPart}`;
      gearOmniBadgeEl.classList.remove('kp-hidden');
    } else if (omni?.dial || typeof anchorD50 === 'number') {
      const dialText = omni?.dial ? `Dial ${omni.dial}` : 'Calibrated';
      const d50Text =
        typeof anchorD50 === 'number' && Number.isFinite(anchorD50)
          ? ` (${Math.round(anchorD50)} µm D50)`
          : '';
      gearOmniBadgeEl.textContent = `DiFluid Omni anchor · ${dialText}${d50Text}`;
      gearOmniBadgeEl.classList.remove('kp-hidden');
    } else {
      gearOmniBadgeEl.classList.add('kp-hidden');
    }

    grinderSearchInput.placeholder = `Search ${vm.grinders.length} grinders (Timemore S3, Comandante, Fellow Ode, Baratza...)`;
    const q = grinderSearch.trim().toLowerCase();
    const list = vm.grinders.filter((g) => {
      if (!q) return true;
      return `${g.name} ${g.brand} ${g.aliases.join(' ')} ${g.burrType}`.toLowerCase().includes(q);
    });

    grinderListEl.innerHTML =
      list.length === 0
        ? '<p class="kp-hint">No grinder matches that search.</p>'
        : list
            .map((g) => {
              const active = g.id === vm.activeGrinderId;
              return `
                <button type="button" class="bt-grinder-row" data-select-grinder="${escapeHtml(g.id)}" aria-pressed="${active ? 'true' : 'false'}">
                  <span style="font-weight:700;">${escapeHtml(g.name)}</span>
                  <span class="bt-grinder-row__meta kp-tnum">${escapeHtml(g.brand)} · ${g.umPerStep}µm/step</span>
                </button>
              `;
            })
            .join('');
  };

  const renderScienceControls = (vm: UiViewModel): void => {
    const showScience = vm.experienceLevel === 'enthusiast' || vm.experienceLevel === 'expert';
    scienceWrapEl.classList.toggle('kp-hidden', !showScience);
    if (!showScience) return;

    const isLab = vm.experienceLevel === 'expert';
    scienceHeadingEl.textContent = isLab ? 'Water, Filter & Lab Physics' : 'Water, Filter & Altitude';
    scienceSubEl.textContent = isLab
      ? 'Altitude boiling cap, GH/KH water buffering, and filter permeability.'
      : 'Dial in your water profile, filter paper, and brewing altitude.';

    const altVal = Math.round(vm.altitudeFt ?? 0);
    if (document.activeElement !== altitudeInput) {
      altitudeInput.value = String(altVal);
    }

    const wpKey: WaterProfileKey =
      vm.waterProfileKey && vm.waterProfileKey in WATER_PROFILES
        ? vm.waterProfileKey
        : 'sca_ideal';
    sciencePanelEl.querySelectorAll<HTMLElement>('[data-select-water-profile]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.selectWaterProfile === wpKey ? 'true' : 'false');
    });

    const wp = WATER_PROFILES[wpKey];
    const altBoilC = boilingPointAtAltitudeC(altVal * 0.3048);
    const altBoilF = boilingPointAtAltitudeF(altVal);
    const boilCapC =
      vm.activeRecipe && Number.isFinite(vm.activeRecipe.altitudeBoilCapC)
        ? Math.min(altBoilC, vm.activeRecipe.altitudeBoilCapC)
        : altBoilC;
    const boilCapF =
      vm.activeRecipe && Number.isFinite(vm.activeRecipe.altitudeBoilCapF)
        ? Math.min(altBoilF, vm.activeRecipe.altitudeBoilCapF)
        : altBoilF;
    const brewTempF = vm.activeRecipe?.tempF ?? 200;
    const boilCap = ` · Boil cap ${formatTemp(boilCapF, boilCapC, vm.tempUnit)}`;
    labWaterDetailEl.textContent = `${wp.ghPpm} GH · ${wp.khPpm} KH ppm${boilCap}`;

    labGaugesEl.innerHTML = `
      <div class="bt-lab-gauge-card">
        ${renderBoilPointGaugeSvg({
          brewTempF,
          boilCapF,
          altitudeFt: altVal,
          unit: vm.tempUnit,
        })}
      </div>
      <div class="bt-lab-gauge-card">
        ${renderMineralWindowGaugeSvg(wp.ghPpm, wp.khPpm)}
      </div>
    `;

    const effectiveMedium = vm.activeRecipe?.effectiveFilterMedium;
    const filterShort = effectiveMedium ? formatFilterMediumLabel(effectiveMedium) : 'Default filter';
    scienceSummarySpecEl.textContent = `${wp.ghPpm} GH · ${filterShort} · ${altVal.toLocaleString()} ft`;

    const showFilterPicker = Boolean(actions.onSelectFilterMedium);
    filterMediumSectionEl.classList.toggle('kp-hidden', !showFilterPicker);
    if (showFilterPicker) {
      const selectedFilter = vm.activeFilterMedium ?? '';
      filterMediumSectionEl
        .querySelectorAll<HTMLElement>('[data-select-filter-medium]')
        .forEach((btn) => {
          btn.setAttribute(
            'aria-pressed',
            (btn.dataset.selectFilterMedium ?? '') === selectedFilter ? 'true' : 'false',
          );
        });
      filterMediumActiveEl.textContent = effectiveMedium
        ? `${selectedFilter ? 'Custom' : 'Default'}: ${formatFilterMediumLabel(effectiveMedium)}`
        : 'Brewer default';
    }

    const hasManual =
      vm.manualRatio != null || vm.manualDoseG != null || vm.activeFilterMedium != null;
    resetOverridesBtn.classList.toggle('kp-hidden', !hasManual);
  };

  const renderPreview = (vm: UiViewModel): void => {
    const r = vm.activeRecipe;
    if (!r) {
      dockEl.classList.add('kp-hidden');
      previewEl.innerHTML =
        '<p style="color:var(--ink-on-forest-muted);font-size:0.875rem;">Select a coffee and brewer to calculate your tailored recipe.</p>';
      return;
    }

    const activeMethod = vm.brewMethods.find((m) => m.id === r.methodId);
    const methodLabel = activeMethod?.shortName ?? r.methodId;
    const tempStr = formatTemp(r.tempF, r.tempC, vm.tempUnit);
    const waterSummary = r.iceG > 0 ? `${Math.round(r.hotWaterG)}+${Math.round(r.iceG)}g` : `${Math.round(r.waterG)}g`;
    const compactGrind = (() => {
      const clean = r.grinderSettingLabel.trim();
      const omniMatch = /^Omni\s+Step\s+(\d+)\s*·\s*(\d+)\s*RPM$/i.exec(clean);
      if (omniMatch) return `Step ${omniMatch[1]} · ${omniMatch[2]}R`;
      return clean
        .replace(/^Omni\s+Step\s+/i, 'Step ')
        .replace(/\bclicks?\b/i, 'clk')
        .replace(/\s*\([^)]*\)/g, '')
        .trim();
    })();
    const dockMeta = `${methodLabel} · ${compactGrind}`;
    const dockNumbers = `${r.doseG.toFixed(1)}g · ${waterSummary} · ${tempStr}`;
    const nextDockSig = `${dockMeta}|${dockNumbers}`;

    dockEl.classList.remove('kp-hidden');
    if (dockMetaEl.textContent !== dockMeta) dockMetaEl.textContent = dockMeta;
    if (dockNumbersEl.textContent !== dockNumbers) dockNumbersEl.textContent = dockNumbers;
    if (lastDockSig && lastDockSig !== nextDockSig) {
      dockNumbersEl.classList.remove('is-pulsing');
      void dockNumbersEl.offsetWidth;
      dockNumbersEl.classList.add('is-pulsing');
      if (dockPulseTimer !== null) clearTimeout(dockPulseTimer);
      dockPulseTimer = setTimeout(() => {
        dockPulseTimer = null;
        dockNumbersEl.classList.remove('is-pulsing');
      }, 210);
    }
    lastDockSig = nextDockSig;

    const coaching = buildRecipeCoaching(r);
    const compass = computeFlavorCompass(r.ratio, r.tempF);
    const kf = String(r.methodId) === 'xbloom' ? null : readKettleFill(r);
    const activeKettleFillG = kf
      ? includeFilterRinse && kf.filterRinseG > 0
        ? kf.withRinseFillG
        : kf.recommendedFillG
      : 0;
    const kettleFillHtml = kf
      ? `<div class="bt-kettle-fill-strip" data-gear-kettle-fill="1">
          <span class="bt-kettle-fill-strip__icon">${renderUiIcon('brewer', { size: 20 })}</span>
          <div class="bt-kettle-fill-strip__body">
            <span class="bt-kettle-fill-strip__title bt-tnum">Fill Kettle to ${Math.round(activeKettleFillG)} g${includeFilterRinse && kf.filterRinseG > 0 ? ' (w/ Rinse)' : ''}</span>
            <span class="bt-kettle-fill-strip__detail bt-tnum">${Math.round(kf.pourWaterG)}g pour + ~${Math.round(kf.evapLossG)}g steam evap + ${Math.round(kf.pourBufferG)}g buffer${includeFilterRinse && kf.filterRinseG > 0 ? ` + ${Math.round(kf.filterRinseG)}g rinse` : ''}</span>
            ${
              kf.filterRinseG > 0
                ? `<button type="button" id="bt-gear-rinse-toggle" class="bt-kettle-rinse-toggle bt-tnum" data-toggle-kettle-rinse="1" aria-pressed="${includeFilterRinse ? 'true' : 'false'}">${includeFilterRinse ? '✓ ' : '+ '}Include Filter Rinse (+${Math.round(kf.filterRinseG)}g)</button>`
                : ''
            }
          </div>
        </div>`
      : '';
    const warningsHtml =
      r.warnings.length > 0
        ? `<div class="bt-warning-list" role="note" aria-label="Recipe advisory warnings" data-gear-warnings="1">
            ${r.warnings
              .map(
                (w) =>
                  `<div class="bt-warning-strip"><strong>Heads up:</strong> ${escapeHtml(w)}</div>`,
              )
              .join('')}
          </div>`
        : '';

    previewEl.innerHTML = `
      ${warningsHtml}
      <div class="bt-stat-strip" style="grid-template-columns:repeat(2,minmax(0,1fr));">
        <div class="bt-metric-cell">
          <span class="bt-metric-cell__label">Coffee Dose</span>
          <span class="bt-metric-cell__value">${r.doseG.toFixed(1)} g</span>
        </div>
        <div class="bt-metric-cell">
          <span class="bt-metric-cell__label">Water${r.iceG > 0 ? ' + Ice' : ''}</span>
          <span class="bt-metric-cell__value">${Math.round(r.waterG)} g</span>
        </div>
        <div class="bt-metric-cell">
          <span class="bt-metric-cell__label">Water Temp</span>
          <span class="bt-metric-cell__value">${formatTemp(r.tempF, r.tempC, vm.tempUnit)}${r.wasBoilCapped ? ' (Alt)' : ''}</span>
        </div>
        <div class="bt-metric-cell">
          <span class="bt-metric-cell__label">Est. Time</span>
          <span class="bt-metric-cell__value">${formatBrewDuration(r.totalTimeS)}</span>
        </div>
      </div>
      ${kettleFillHtml}
      <div class="bt-flavor-compass">
        <div class="bt-flavor-compass__head">
          <span>Flavor Compass</span>
          <span class="kp-ticket">${escapeHtml(compass.label)}</span>
        </div>
        <div class="bt-flavor-compass__track" role="img" aria-label="Flavor compass: ${escapeHtml(compass.label)}">
          <span class="bt-flavor-compass__marker" style="left:${compass.pct}%;"></span>
        </div>
        <div class="bt-flavor-compass__poles">
          <span>Bright &amp; Floral</span>
          <span>Balanced</span>
          <span>Rich &amp; Syrupy</span>
        </div>
      </div>
      <div class="bt-coaching-note">
        <img src="./art/beanjamin/mug.png" class="bt-bean-companion bt-bean-companion--sm" alt="Beanjamin" width="52" height="52" decoding="async" />
        <p>${escapeHtml(coaching)}</p>
      </div>
      <span class="bt-hardware-deck__foot kp-tnum">Ratio ${formatRatio(r.ratio)}${vm.experienceLevel === 'expert' ? ` · ${Math.round(typeof r.predictedOpticalD50Um === 'number' && Number.isFinite(r.predictedOpticalD50Um) ? r.predictedOpticalD50Um : r.grindUm)} ${typeof r.predictedOpticalD50Um === 'number' && Number.isFinite(r.predictedOpticalD50Um) ? 'µm D50' : 'µm'} · EY ${r.predictedEyPct.toFixed(1)}% · TDS ${r.predictedTdsPct.toFixed(2)}%` : ''}</span>
    `;
  };

  const update = (vm: UiViewModel): void => {
    latestVm = vm;

    const bounds = getMethodWaterBounds(vm.activeMethodId);
    if (lastWaterMethodId !== vm.activeMethodId) {
      lastWaterMethodId = vm.activeMethodId;
      waterPresetsEl.innerHTML = bounds.presets
        .map(
          (preset) =>
            `<button type="button" class="kp-ticket kp-ticket--btn kp-tnum" data-water-preset="${preset.grams}">${escapeHtml(preset.label)}</button>`,
        )
        .join('');
    }

    const isLocked = vm.ratioLocked ?? localRatioLocked;
    ratioLockBtn.setAttribute('aria-pressed', isLocked ? 'true' : 'false');
    ratioLockIconEl.innerHTML = isLocked ? LOCK_SVG : UNLOCK_SVG;
    const ratioDisplay = vm.activeRecipe ? formatRatio(vm.activeRecipe.ratio) : '1:16';
    ratioLockLabelEl.textContent = isLocked ? `Ratio Locked · ${ratioDisplay}` : 'Independent g';
    resetGramAutoBtn.classList.toggle(
      'kp-hidden',
      vm.manualDoseG == null && vm.manualRatio == null,
    );

    const activeDoseG = vm.activeRecipe?.doseG ?? vm.manualDoseG ?? 15;
    if (document.activeElement !== directDoseInput) {
      directDoseInput.value = activeDoseG.toFixed(1);
    }

    const activeBag = vm.coffees.find(
      (c) => c.id === vm.activeCoffeeId || c.coffeeId === vm.activeCoffeeId,
    );
    const shelfMatch = vm.shelfBags?.find(
      (s) => activeBag && (s.bag.id === activeBag.id || s.bag.coffeeId === activeBag.coffeeId),
    );
    const remG =
      typeof shelfMatch?.remainingWeightG === 'number'
        ? shelfMatch.remainingWeightG
        : typeof activeBag?.remainingG === 'number'
          ? activeBag.remainingG
          : null;
    const remWrap = root.querySelector('[data-gear-remaining-wrap]') as HTMLElement | null;
    const remBtn = root.querySelector('#bt-gear-use-remaining') as HTMLButtonElement | null;
    const remLabel = root.querySelector('[data-gear-remaining-label]') as HTMLElement | null;
    if (remWrap && remBtn && remLabel) {
      if (remG !== null && Number.isFinite(remG) && remG > 4 && remG <= 32) {
        const cleanRem = Math.round(remG * 10) / 10;
        remWrap.classList.remove('kp-hidden');
        remBtn.dataset.useRemainingGrams = String(cleanRem);
        remLabel.textContent = `Use Remaining ${Number.isInteger(cleanRem) ? cleanRem : cleanRem.toFixed(1)}g in Bag`;
      } else {
        remWrap.classList.add('kp-hidden');
      }
    }
    const isEspressoMethod =
      vm.activeMethodId === 'espresso' || vm.activeMethodId === 'flair_58';
    directWaterLabelEl.textContent = isEspressoMethod ? 'Target Yield' : 'Brew Water';
    directWaterInput.min = String(bounds.minG);
    directWaterInput.max = String(bounds.maxG);
    if (document.activeElement !== directWaterInput) {
      directWaterInput.value = String(Math.round(vm.targetWaterG));
    }

    const clampedWater = Math.max(bounds.minG, Math.min(bounds.maxG, Math.round(vm.targetWaterG)));
    const activeRatio = vm.activeRecipe?.ratio ?? (clampedWater / Math.max(1, activeDoseG));
    vesselGaugeEl.innerHTML = renderCarafeVolumeGaugeSvg({
      waterG: clampedWater,
      minG: bounds.minG,
      maxG: bounds.maxG,
      doseG: activeDoseG,
      ratio: activeRatio,
      isEspresso: isEspressoMethod,
      iceG: vm.activeRecipe?.iceG ?? 0,
    });
    waterReadoutEl.textContent = `${Math.round(vm.targetWaterG)} g`;
    waterPresetsEl.querySelectorAll<HTMLElement>('[data-water-preset]').forEach((btn) => {
      const active = Number(btn.dataset.waterPreset) === Math.round(vm.targetWaterG);
      btn.classList.toggle('kp-ticket--selected', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    const pal = vm.activeBagPalette;
    if (pal && vm.activeCoffeeId) {
      bagPaletteEl.classList.remove('kp-hidden');
      bagPaletteEl.style.backgroundColor = pal.cardSurfaceHex;
      bagPaletteEl.style.color = pal.inkHex;
      bagPaletteEl.style.boxShadow = `inset 0 0 0 1px ${pal.spineAccentHex}`;
      bagPaletteEl.innerHTML = `
        <span class="bt-bag-palette-strip__swatch" style="background-color:${escapeHtml(pal.spineAccentHex)};" aria-hidden="true"></span>
        <strong class="bt-bag-palette-strip__label">${escapeHtml(pal.label)}</strong>
        <span class="bt-bag-palette-strip__mood">${escapeHtml(pal.tastingMoodLine)}</span>
      `;
    } else {
      bagPaletteEl.classList.add('kp-hidden');
    }

    coffeePicker.update(vm.coffees, vm.tastings, vm.activeCoffeeId);
    renderMethods(vm);
    xbloomCockpit.update(vm);
    customPulseEditor.update(vm);
    learningDrawer.update(vm.learningCards);
    renderTechniques(vm);
    renderGrinders(vm);
    renderScienceControls(vm);
    renderPreview(vm);
  };

  const onGrinderSearch = (): void => {
    grinderSearch = grinderSearchInput.value;
    if (latestVm) renderGrinders(latestVm);
  };

  const applyDirectDose = (nextDose: number): void => {
    const clamped = Math.round(Math.max(5, Math.min(120, nextDose)) * 10) / 10;
    const isLocked = latestVm?.ratioLocked ?? localRatioLocked;
    actions.onSetDoseOverride?.(clamped);
    if (isLocked && !actions.onSetRatioLocked && latestVm?.activeRecipe) {
      const bounds = getMethodWaterBounds(latestVm.activeMethodId);
      const scaledWater = Math.max(
        bounds.minG,
        Math.min(bounds.maxG, Math.round(clamped * latestVm.activeRecipe.ratio)),
      );
      actions.onSetTargetWater(scaledWater);
    }
  };

  const applyDirectWater = (nextWater: number): void => {
    const bounds = latestVm ? getMethodWaterBounds(latestVm.activeMethodId) : { minG: 30, maxG: 1500 };
    const clamped = Math.max(bounds.minG, Math.min(bounds.maxG, Math.round(nextWater)));
    actions.onSetTargetWater(clamped);
  };

  const onDirectDoseInput = (): void => {
    const val = Number(directDoseInput.value);
    if (Number.isFinite(val) && val >= 5 && val <= 120) {
      applyDirectDose(val);
    }
  };

  const onDirectDoseBlur = (): void => {
    const raw = directDoseInput.value.trim();
    const val = raw ? Number(raw) : NaN;
    if (!Number.isFinite(val) || val < 5 || val > 120) {
      const fallbackDose = latestVm?.activeRecipe?.doseG ?? latestVm?.manualDoseG ?? 15;
      directDoseInput.value = fallbackDose.toFixed(1);
    } else {
      const snapped = Math.round(val * 10) / 10;
      directDoseInput.value = snapped.toFixed(1);
      applyDirectDose(snapped);
    }
  };

  const onDirectWaterInput = (): void => {
    const bounds = latestVm ? getMethodWaterBounds(latestVm.activeMethodId) : { minG: 30, maxG: 1500 };
    const val = Number(directWaterInput.value);
    if (Number.isFinite(val) && val >= bounds.minG && val <= bounds.maxG) {
      applyDirectWater(val);
    }
  };

  const onDirectWaterBlur = (): void => {
    const bounds = latestVm ? getMethodWaterBounds(latestVm.activeMethodId) : { minG: 30, maxG: 1500 };
    const raw = directWaterInput.value.trim();
    const val = raw ? Number(raw) : NaN;
    if (!Number.isFinite(val) || val < bounds.minG || val > bounds.maxG) {
      const fallbackWater = latestVm?.activeRecipe?.waterG ?? latestVm?.targetWaterG ?? 250;
      const clamped = Math.max(bounds.minG, Math.min(bounds.maxG, Math.round(fallbackWater)));
      directWaterInput.value = String(clamped);
    } else {
      const snapped = Math.round(val);
      directWaterInput.value = String(snapped);
      applyDirectWater(snapped);
    }
  };

  const onAltitudeChange = (): void => {
    const val = Number(altitudeInput.value);
    if (Number.isFinite(val) && val >= 0) {
      actions.onSetAltitudeFt?.(Math.min(15000, Math.round(val)));
    }
  };

  const onInput = (ev: Event): void => {
    const target = ev.target as HTMLInputElement | null;
    if (!target) return;
    if (target.dataset.iceRange === '1') {
      actions.onSetIceShare(Number(target.value));
    }
  };

  const onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    if (target.closest('[data-gear-add-coffee]')) {
      actions.onNavigate('entry');
      return;
    }

    if (target.closest('[data-gear-go-brew]')) {
      actions.onNavigate('brew');
      return;
    }

    if (target.closest('[data-toggle-grinder-sheet]')) {
      setGrinderSheetOpen(!grinderSheetOpen);
      return;
    }

    if (target.closest('[data-science-drawer-toggle]')) {
      setScienceDrawerOpen(!scienceDrawerOpen);
      return;
    }

    if (target.closest('[data-toggle-ratio-lock]')) {
      const current = latestVm?.ratioLocked ?? localRatioLocked;
      const next = !current;
      localRatioLocked = next;
      if (actions.onSetRatioLocked) {
        actions.onSetRatioLocked(next);
      } else if (latestVm) {
        update(latestVm);
      }
      return;
    }

    if (target.closest('[data-reset-gram-auto]')) {
      actions.onSetRatioOverride?.(null);
      actions.onSetDoseOverride?.(null);
      return;
    }

    const useRemBtn = target.closest<HTMLElement>('[data-use-remaining-grams]');
    if (useRemBtn?.dataset.useRemainingGrams) {
      const rem = Number(useRemBtn.dataset.useRemainingGrams);
      if (Number.isFinite(rem) && rem >= 5 && rem <= 120) {
        directDoseInput.value = rem.toFixed(1);
        applyDirectDose(rem);
      }
      return;
    }

    if (target.closest('[data-toggle-kettle-rinse]')) {
      includeFilterRinse = !includeFilterRinse;
      if (latestVm) renderPreview(latestVm);
      return;
    }

    const doseStepBtn = target.closest<HTMLElement>('[data-step-dose]');
    if (doseStepBtn && doseStepBtn.dataset.stepDose) {
      const delta = Number(doseStepBtn.dataset.stepDose);
      const base = Number(directDoseInput.value) || latestVm?.activeRecipe?.doseG || 15;
      const next = Math.round(Math.max(5, Math.min(120, base + delta)) * 10) / 10;
      directDoseInput.value = next.toFixed(1);
      applyDirectDose(next);
      return;
    }

    const waterStepBtn = target.closest<HTMLElement>('[data-step-water]');
    if (waterStepBtn && waterStepBtn.dataset.stepWater) {
      const delta = Number(waterStepBtn.dataset.stepWater);
      const bounds = latestVm ? getMethodWaterBounds(latestVm.activeMethodId) : { minG: 30, maxG: 1500 };
      const stepDelta = bounds.maxG <= 100 ? Math.sign(delta) * 2 : delta;
      const base = Number(directWaterInput.value) || latestVm?.targetWaterG || 250;
      const next = Math.max(bounds.minG, Math.min(bounds.maxG, Math.round(base + stepDelta)));
      directWaterInput.value = String(next);
      applyDirectWater(next);
      return;
    }

    if (target.closest('[data-reset-overrides]')) {
      actions.onSetRatioOverride?.(null);
      actions.onSetDoseOverride?.(null);
      actions.onSelectFilterMedium?.(null);
      return;
    }

    const wpBtn = target.closest<HTMLElement>('[data-select-water-profile]');
    if (wpBtn && wpBtn.dataset.selectWaterProfile) {
      actions.onSetWaterProfile?.(wpBtn.dataset.selectWaterProfile as WaterProfileKey);
      return;
    }

    const shapePaperBtn = target.closest<HTMLElement>('[data-shape-paper]');
    if (shapePaperBtn?.dataset.shapePaper) {
      actions.onSelectFilterMedium?.(shapePaperBtn.dataset.shapePaper as FilterMedium);
      return;
    }

    const filterBtn = target.closest<HTMLElement>('[data-select-filter-medium]');
    if (filterBtn && filterBtn.dataset.selectFilterMedium !== undefined) {
      const val = filterBtn.dataset.selectFilterMedium;
      actions.onSelectFilterMedium?.(val ? (val as FilterMedium) : null);
      return;
    }

    if (target.closest('[data-toggle-all-methods]')) {
      showAllMethods = !showAllMethods;
      if (latestVm) renderMethods(latestVm);
      return;
    }

    const catBtn = target.closest<HTMLElement>('[data-method-cat]');
    if (catBtn && catBtn.dataset.methodCat) {
      categoryFilter = catBtn.dataset.methodCat as CategoryFilter;
      root.querySelectorAll<HTMLElement>('[data-method-cat]').forEach((b) => {
        b.setAttribute('aria-pressed', b.dataset.methodCat === categoryFilter ? 'true' : 'false');
      });
      if (latestVm) renderMethods(latestVm);
      return;
    }

    const methodBtn = target.closest<HTMLElement>('[data-select-method]');
    if (methodBtn && methodBtn.dataset.selectMethod) {
      actions.onSelectMethod(methodBtn.dataset.selectMethod as BrewMethodId);
      return;
    }

    const techBtn = target.closest<HTMLElement>('[data-select-technique]');
    if (techBtn && techBtn.dataset.selectTechnique) {
      actions.onSelectTechnique(techBtn.dataset.selectTechnique as BrewTechniqueId);
      return;
    }

    const pBal = target.closest<HTMLElement>('[data-pulse-balance]');
    if (pBal && pBal.dataset.pulseBalance && latestVm) {
      actions.onSetPulse46({
        ...latestVm.pulse46,
        balance: pBal.dataset.pulseBalance as Pulse46Options['balance'],
      });
      return;
    }

    const pStr = target.closest<HTMLElement>('[data-pulse-strength]');
    if (pStr && pStr.dataset.pulseStrength && latestVm) {
      actions.onSetPulse46({
        ...latestVm.pulse46,
        strength: pStr.dataset.pulseStrength as Pulse46Options['strength'],
      });
      return;
    }

    const grinderBtn = target.closest<HTMLElement>('[data-select-grinder]');
    if (grinderBtn && grinderBtn.dataset.selectGrinder) {
      actions.onSelectGrinder(grinderBtn.dataset.selectGrinder);
      setGrinderSheetOpen(false);
      return;
    }

    const presetBtn = target.closest<HTMLElement>('[data-water-preset]');
    if (presetBtn && presetBtn.dataset.waterPreset) {
      const val = Number(presetBtn.dataset.waterPreset);
      directWaterInput.value = String(val);
      waterReadoutEl.textContent = `${val} g`;
      actions.onSetTargetWater(val);
    }
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape' && grinderSheetOpen) {
      setGrinderSheetOpen(false);
      grinderToggleBtn.focus();
    }
  };

  grinderSearchInput.addEventListener('input', onGrinderSearch);
  directDoseInput.addEventListener('input', onDirectDoseInput);
  directDoseInput.addEventListener('blur', onDirectDoseBlur);
  directDoseInput.addEventListener('change', onDirectDoseBlur);
  directWaterInput.addEventListener('input', onDirectWaterInput);
  directWaterInput.addEventListener('blur', onDirectWaterBlur);
  directWaterInput.addEventListener('change', onDirectWaterBlur);
  altitudeInput.addEventListener('input', onAltitudeChange);
  altitudeInput.addEventListener('change', onAltitudeChange);
  root.addEventListener('input', onInput);
  root.addEventListener('click', onClick);
  root.addEventListener('keydown', onKeyDown);

  return {
    element: root,
    update,
    dispose(): void {
      if (dockPulseTimer !== null) clearTimeout(dockPulseTimer);
      coffeePicker.dispose();
      xbloomCockpit.dispose();
      customPulseEditor.dispose();
      learningDrawer.dispose();
      grinderSearchInput.removeEventListener('input', onGrinderSearch);
      directDoseInput.removeEventListener('input', onDirectDoseInput);
      directDoseInput.removeEventListener('blur', onDirectDoseBlur);
      directDoseInput.removeEventListener('change', onDirectDoseBlur);
      directWaterInput.removeEventListener('input', onDirectWaterInput);
      directWaterInput.removeEventListener('blur', onDirectWaterBlur);
      directWaterInput.removeEventListener('change', onDirectWaterBlur);
      altitudeInput.removeEventListener('input', onAltitudeChange);
      altitudeInput.removeEventListener('change', onAltitudeChange);
      root.removeEventListener('input', onInput);
      root.removeEventListener('click', onClick);
      root.removeEventListener('keydown', onKeyDown);
    },
  };
}
