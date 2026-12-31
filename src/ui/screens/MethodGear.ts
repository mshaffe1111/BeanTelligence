/**
 * BeanTelligence — Screen 3: Make Coffee Setup (`gear`)
 *  - Reusable 190-coffee-proof Searchable Coffee Dropdown with clean `⋯` Overflow Action Sheet (BT-079)
 *  - 14 canonical brew methods with bespoke 56x56 studio miniature PNGs on borderless #FFFFFF cards
 *  - 4 Technique Pour-Flow Wave Sparkline Cards (`renderTechniquePourSparkline`)
 *  - Fellow-style Active Grinder Vernier Strip + collapsible searchable 26-grinder sheet
 *  - ZERO native <select> controls (BT-078): Custom tactile Water Profile cards + Filter Medium selector
 *  - Elevated Borderless Recipe Preview + 1-sentence coaching note (`buildRecipeCoaching`)
 */

import {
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
import { createCoffeePickerDropdown } from '../components/CoffeePickerDropdown.ts';
import { renderBrewMethodIcon, renderUiIcon } from '../icons/customIcons.ts';
import type { ScreenController, UiActions, UiViewModel } from '../types.ts';
import {
  escapeHtml,
  formatCategoryLabel,
  formatRatio,
  formatTemp,
} from '../utils/formatters.ts';
import {
  buildRecipeCoaching,
  formatBrewDuration,
  renderTechniquePourSparkline,
} from '../utils/uiCraftHelpers.ts';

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
  { id: 'paper_flat', label: 'Flat Wave Paper' },
  { id: 'paper_thick', label: 'Thick 3-Ply' },
  { id: 'cloth', label: 'Cloth' },
  { id: 'metal_mesh', label: 'Metal Mesh' },
];

function formatFilterMediumLabel(medium: FilterMedium): string {
  switch (medium) {
    case 'paper_fast':
      return 'Fast Abaca Paper';
    case 'paper_cone':
      return 'Standard Cone Paper';
    case 'paper_flat':
      return 'Flat-Bottom Paper';
    case 'paper_thick':
      return 'Thick 3-Ply Bonded';
    case 'cloth':
      return 'Cloth Filter';
    case 'metal_mesh':
      return 'Metal Mesh';
    case 'pressurized_basket':
      return 'Pressurized Basket';
    case 'none':
      return 'Unfiltered';
  }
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
  root.setAttribute('aria-label', 'Make Coffee — Select Coffee, Brewer, and Grinder');

  let categoryFilter: CategoryFilter = 'all';
  let grinderSheetOpen = false;
  let grinderSearch = '';
  let latestVm: UiViewModel | null = null;

  const coffeePicker = createCoffeePickerDropdown({
    label: 'Which coffee are you making?',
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
    <div class="bt-screen-head">
      <div class="bt-screen-head__copy">
        <h1>Make Coffee</h1>
        <p class="kp-hint">Pick your beans, brewer, and water size — we dial in the recipe automatically.</p>
      </div>
      <div class="bt-row">
        <button type="button" class="bt-btn bt-btn--mist" data-gear-add-coffee="1">
          <span>+ Add a Coffee</span>
        </button>
        <button type="button" class="bt-btn bt-btn--terracotta" data-gear-go-brew="1">
          <span>Start Brewing</span>
          ${renderUiIcon('chevronRight', { size: 18 })}
        </button>
      </div>
    </div>

    <div data-gear-picker-slot="1"></div>

    <div class="kp-panel bt-stack">
      <div class="bt-row bt-row--between">
        <h2>1. Brew Method</h2>
        <div class="bt-underline-index" style="width:auto;" role="group" aria-label="Filter brew methods">
          <button type="button" class="bt-underline-index__tab" data-method-cat="all" aria-pressed="true">All 14</button>
          <button type="button" class="bt-underline-index__tab" data-method-cat="pourover" aria-pressed="false">Pour-over</button>
          <button type="button" class="bt-underline-index__tab" data-method-cat="hybrid_immersion" aria-pressed="false">Steep</button>
          <button type="button" class="bt-underline-index__tab" data-method-cat="pressure_cold" aria-pressed="false">Pressure &amp; cold</button>
        </div>
      </div>
      <div class="bt-method-grid" data-method-grid="1"></div>
      <div class="kp-hidden" data-legacy-philips="1"></div>
    </div>

    <div class="kp-panel bt-stack">
      <div class="bt-row bt-row--between">
        <h2>2. Pour Technique</h2>
        <span class="kp-hint">4 extraction styles</span>
      </div>
      <div class="bt-tech-wave-grid" data-technique-stations="1"></div>
      <div class="kp-hidden" data-pulse46-panel="1"></div>
      <div class="kp-hidden" data-ice-panel="1"></div>
    </div>

    <div class="kp-panel bt-stack">
      <h2>3. Grinder &amp; Brew Size</h2>

      <div class="bt-grinder-strip">
        <div class="bt-grinder-strip__info">
          <span class="kp-hint" data-active-grinder-name="1">Calibrated grinder</span>
          <span class="bt-grinder-strip__val" data-active-grinder-setting="1">Medium</span>
          <span class="kp-ticket bt-tnum kp-hidden" style="width:fit-content;margin-top:4px;" data-gear-omni-badge="1"></span>
        </div>
        <button type="button" class="bt-btn bt-btn--compact bt-btn--clay" data-toggle-grinder-sheet="1" aria-expanded="false">
          <span data-grinder-toggle-label="1">Change grinder</span>
          ${renderUiIcon('chevronDown', { size: 16 })}
        </button>
      </div>

      <div class="bt-grinder-sheet kp-hidden" data-grinder-sheet="1">
        <div class="bt-search-wrap">
          <span class="bt-search-wrap__icon">${renderUiIcon('search', { size: 18 })}</span>
          <label class="kp-sr-only" for="bt-grinder-search">Search calibrated grinders</label>
          <input id="bt-grinder-search" class="kp-input" type="search" placeholder="Search 26 grinders (Timemore S3, Comandante, Fellow Ode, Baratza, 1Zpresso...)" autocomplete="off" />
        </div>
        <div class="bt-grinder-list" data-grinder-list="1"></div>
      </div>

      <div class="kp-vernier" style="padding-top:6px;">
        <div class="kp-vernier__header">
          <label class="kp-label" for="bt-water-vernier" data-water-label="1">Brew Size (Total Water)</label>
          <span class="kp-vernier__value kp-tnum" data-water-readout="1">250 g</span>
        </div>
        <div class="kp-vernier__track-wrap">
          <input id="bt-water-vernier" class="kp-vernier__range" type="range" min="150" max="900" step="25" value="250" />
        </div>
        <div class="bt-row" data-water-presets="1">
          <button type="button" class="kp-ticket kp-ticket--btn kp-tnum" data-water-preset="200">200g Solo</button>
          <button type="button" class="kp-ticket kp-ticket--btn kp-tnum" data-water-preset="250">250g Cup</button>
          <button type="button" class="kp-ticket kp-ticket--btn kp-tnum" data-water-preset="350">350g Mug</button>
          <button type="button" class="kp-ticket kp-ticket--btn kp-tnum" data-water-preset="500">500g Carafe</button>
        </div>
      </div>
    </div>

    <div class="bt-science-panel kp-hidden" data-science-panel="1">
      <div class="bt-row bt-row--between">
        <div>
          <h2 style="font-size:1.125rem;" data-science-heading="1">4. Craft Brew Calibration</h2>
          <p class="kp-hint" data-science-sub="1">Fine-tune altitude boil cap, water chemistry, filter paper, and brew ratio.</p>
        </div>
        <button type="button" class="bt-btn bt-btn--text bt-btn--compact kp-hidden" data-reset-overrides="1">Reset to Auto</button>
      </div>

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

      <div class="bt-science-grid">
        <div class="kp-field">
          <label class="kp-label" for="bt-sci-altitude">Brewing Altitude (ft)</label>
          <input id="bt-sci-altitude" class="kp-input bt-tnum" type="number" min="0" max="15000" step="50" value="0" />
        </div>
        <div class="kp-field">
          <label class="kp-label" for="bt-sci-ratio">Ratio Override (1:X)</label>
          <input id="bt-sci-ratio" class="kp-input bt-tnum" type="number" min="1.5" max="24" step="0.5" placeholder="Auto" />
        </div>
      </div>

      <div class="bt-form-grid kp-hidden" data-lab-extra-row="1">
        <div class="kp-field">
          <label class="kp-label" for="bt-sci-dose">Lab Dose Override (g)</label>
          <input id="bt-sci-dose" class="kp-input bt-tnum" type="number" min="5" max="120" step="0.5" placeholder="Auto from ratio" />
        </div>
      </div>
    </div>

    <div class="bt-recipe-card" data-gear-preview="1"></div>
  `;

  const pickerSlot = root.querySelector('[data-gear-picker-slot]') as HTMLElement;
  pickerSlot.appendChild(coffeePicker.element);

  const methodGridEl = root.querySelector('[data-method-grid]') as HTMLElement;
  const legacyPhilipsEl = root.querySelector('[data-legacy-philips]') as HTMLElement;
  const techStationsEl = root.querySelector('[data-technique-stations]') as HTMLElement;
  const pulse46PanelEl = root.querySelector('[data-pulse46-panel]') as HTMLElement;
  const icePanelEl = root.querySelector('[data-ice-panel]') as HTMLElement;

  const grinderNameEl = root.querySelector('[data-active-grinder-name]') as HTMLElement;
  const grinderSettingEl = root.querySelector('[data-active-grinder-setting]') as HTMLElement;
  const gearOmniBadgeEl = root.querySelector('[data-gear-omni-badge]') as HTMLElement;
  const grinderToggleBtn = root.querySelector('[data-toggle-grinder-sheet]') as HTMLButtonElement;
  const grinderToggleLabel = root.querySelector('[data-grinder-toggle-label]') as HTMLElement;
  const grinderSheetEl = root.querySelector('[data-grinder-sheet]') as HTMLElement;
  const grinderSearchInput = root.querySelector('#bt-grinder-search') as HTMLInputElement;
  const grinderListEl = root.querySelector('[data-grinder-list]') as HTMLElement;

  const waterLabelEl = root.querySelector('[data-water-label]') as HTMLLabelElement;
  const waterRangeEl = root.querySelector('#bt-water-vernier') as HTMLInputElement;
  const waterReadoutEl = root.querySelector('[data-water-readout]') as HTMLElement;
  const waterPresetsEl = root.querySelector('[data-water-presets]') as HTMLElement;
  let lastWaterMethodId: BrewMethodId | null = null;

  const sciencePanelEl = root.querySelector('[data-science-panel]') as HTMLElement;
  const scienceHeadingEl = root.querySelector('[data-science-heading]') as HTMLElement;
  const scienceSubEl = root.querySelector('[data-science-sub]') as HTMLElement;
  const resetOverridesBtn = root.querySelector('[data-reset-overrides]') as HTMLButtonElement;
  const altitudeInput = root.querySelector('#bt-sci-altitude') as HTMLInputElement;
  const ratioOverrideInput = root.querySelector('#bt-sci-ratio') as HTMLInputElement;
  const labExtraRowEl = root.querySelector('[data-lab-extra-row]') as HTMLElement;
  const doseOverrideInput = root.querySelector('#bt-sci-dose') as HTMLInputElement;
  const labWaterDetailEl = root.querySelector('[data-lab-water-detail]') as HTMLElement;
  const filterMediumSectionEl = root.querySelector('[data-filter-medium-section]') as HTMLElement;
  const filterMediumActiveEl = root.querySelector('[data-filter-medium-active]') as HTMLElement;

  const previewEl = root.querySelector('[data-gear-preview]') as HTMLElement;

  const setGrinderSheetOpen = (open: boolean): void => {
    grinderSheetOpen = open;
    grinderToggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    grinderToggleLabel.textContent = open ? 'Hide grinders' : 'Change grinder';
    grinderSheetEl.classList.toggle('kp-hidden', !open);
    if (open) grinderSearchInput.focus();
  };

  const renderMethods = (vm: UiViewModel): void => {
    const methods = vm.brewMethods.filter((m) => matchesCategory(m.category, categoryFilter));
    methodGridEl.innerHTML = methods
      .map((m) => {
        const active = m.id === vm.activeMethodId;
        return `
          <button type="button" class="bt-method-tile" data-select-method="${m.id}" aria-pressed="${active ? 'true' : 'false'}">
            <div class="bt-method-tile__head">
              <img src="./art/brewers/${m.id}.png" class="bt-brewer-art" alt="" width="56" height="56" loading="lazy" decoding="async" />
              <span class="bt-method-tile__cat">${escapeHtml(formatCategoryLabel(m.category))}</span>
            </div>
            <span class="bt-method-tile__name">${escapeHtml(m.shortName)}</span>
            <span class="kp-hint kp-tnum">${formatRatio(m.defaultRatio)} · ${formatBrewDuration(m.defaultBrewTimeS)}</span>
          </button>
        `;
      })
      .join('');

    const hasPhilips = (vm.ownedBrewers ?? []).includes('philips5500');
    if (hasPhilips) {
      legacyPhilipsEl.classList.remove('kp-hidden');
      legacyPhilipsEl.innerHTML = `
        <div class="kp-band bt-row">
          ${renderBrewMethodIcon('philips5500', { size: 28 })}
          <span class="kp-hint"><strong>Philips 5500 LatteGo</strong> detected in your saved gear — historical brews stay preserved losslessly.</span>
        </div>
      `;
    } else {
      legacyPhilipsEl.classList.add('kp-hidden');
    }
  };

  const renderTechniques = (vm: UiViewModel): void => {
    techStationsEl.innerHTML = vm.techniques
      .map((t) => {
        const active = t.id === vm.activeTechniqueId;
        const supported = t.compatibleMethods.includes(vm.activeMethodId);
        return `
          <button type="button" class="bt-tech-wave-card" data-select-technique="${t.id}" aria-pressed="${active ? 'true' : 'false'}" ${supported ? '' : 'disabled'}>
            <div class="bt-tech-wave-card__svg">${renderTechniquePourSparkline(t.id)}</div>
            <strong style="font-size:0.95rem;">${escapeHtml(t.name)}</strong>
            <span class="kp-hint" style="font-size:0.8125rem;">${escapeHtml(supported ? t.description : 'Not used with this brewer')}</span>
          </button>
        `;
      })
      .join('');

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
    grinderNameEl.textContent = activeGrinder
      ? `${activeGrinder.name} (${activeGrinder.brand} · ${activeGrinder.umPerStep} µm/step)`
      : 'Select your grinder';
    grinderSettingEl.textContent = vm.activeRecipe
      ? vm.experienceLevel === 'expert'
        ? `${vm.activeRecipe.grinderSettingLabel} · ${Math.round(vm.activeRecipe.grindUm)} µm`
        : vm.activeRecipe.grinderSettingLabel
      : 'Calibrated';

    // BT-069: Active DiFluid Omni optical calibration badge
    const omni = vm.omniCalibration;
    const predD50 = vm.activeRecipe?.predictedOpticalD50Um;
    const anchorD50 = omni?.d50Um;
    if (omni?.dial || typeof anchorD50 === 'number' || typeof predD50 === 'number') {
      const dialText = omni?.dial ? `Dial ${omni.dial}` : 'Calibrated';
      const d50Val = typeof anchorD50 === 'number' ? anchorD50 : predD50;
      const d50Text =
        typeof d50Val === 'number' && Number.isFinite(d50Val)
          ? ` (${Math.round(d50Val)} µm D50)`
          : '';
      gearOmniBadgeEl.textContent = `DiFluid Omni · ${dialText}${d50Text}`;
      gearOmniBadgeEl.classList.remove('kp-hidden');
    } else {
      gearOmniBadgeEl.classList.add('kp-hidden');
    }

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
    sciencePanelEl.classList.toggle('kp-hidden', !showScience);
    if (!showScience) return;

    const isLab = vm.experienceLevel === 'expert';
    scienceHeadingEl.textContent = isLab ? '4. Lab Physics Calibration' : '4. Craft Brew Calibration';
    scienceSubEl.textContent = isLab
      ? 'Full altitude boiling cap, GH/KH water buffering, filter permeability, ratio, and dose overrides.'
      : 'Dial in your water profile, filter paper, brewing altitude, and preferred brew ratio.';

    if (document.activeElement !== altitudeInput) {
      altitudeInput.value = String(Math.round(vm.altitudeFt ?? 0));
    }

    const wpKey: WaterProfileKey =
      vm.waterProfileKey && vm.waterProfileKey in WATER_PROFILES
        ? vm.waterProfileKey
        : 'sca_ideal';
    sciencePanelEl.querySelectorAll<HTMLElement>('[data-select-water-profile]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.selectWaterProfile === wpKey ? 'true' : 'false');
    });

    const wp = WATER_PROFILES[wpKey];
    const boilCap = vm.activeRecipe
      ? ` · Boil cap ${Math.round(vm.activeRecipe.altitudeBoilCapF)}°F`
      : '';
    labWaterDetailEl.textContent = `${wp.ghPpm} GH · ${wp.khPpm} KH ppm${boilCap}`;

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
      const effectiveMedium = vm.activeRecipe?.effectiveFilterMedium;
      filterMediumActiveEl.textContent = effectiveMedium
        ? `${selectedFilter ? 'Custom' : 'Default'}: ${formatFilterMediumLabel(effectiveMedium)}`
        : 'Brewer default';
    }

    if (document.activeElement !== ratioOverrideInput) {
      ratioOverrideInput.value =
        typeof vm.manualRatio === 'number' && Number.isFinite(vm.manualRatio)
          ? String(vm.manualRatio)
          : '';
    }

    labExtraRowEl.classList.toggle('kp-hidden', !isLab);
    if (isLab && document.activeElement !== doseOverrideInput) {
      doseOverrideInput.value =
        typeof vm.manualDoseG === 'number' && Number.isFinite(vm.manualDoseG)
          ? String(vm.manualDoseG)
          : '';
    }

    const hasManual =
      vm.manualRatio != null || vm.manualDoseG != null || vm.activeFilterMedium != null;
    resetOverridesBtn.classList.toggle('kp-hidden', !hasManual);
  };

  const renderPreview = (vm: UiViewModel): void => {
    const r = vm.activeRecipe;
    if (!r) {
      previewEl.innerHTML =
        '<p class="kp-hint">Select a coffee and brewer above to calculate your tailored recipe.</p>';
      return;
    }

    const coaching = buildRecipeCoaching(r);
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
      <div class="bt-row bt-row--between">
        <h3>Tailored Recipe Ready</h3>
        <span class="kp-ticket ${r.adaptedFromHistory.applied ? 'kp-ticket--matcha' : ''} kp-tnum">${escapeHtml(r.grinderSettingLabel)}</span>
      </div>
      ${warningsHtml}
      <div class="bt-stat-strip">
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
      <div class="bt-coaching-note">
        <img src="./art/beanjamin/mug.png" class="bt-bean-companion" alt="Beanjamin" width="44" height="44" decoding="async" />
        <p>${escapeHtml(coaching)}</p>
      </div>
      <div class="bt-row bt-row--between">
        <span class="kp-hint kp-tnum">Ratio ${formatRatio(r.ratio)}${vm.experienceLevel === 'expert' ? ` · ${Math.round(r.grindUm)} µm · EY ${r.predictedEyPct.toFixed(1)}% (${escapeHtml(r.eyBasisLabel)}) · TDS ${r.predictedTdsPct.toFixed(2)}%` : ''}</span>
        <button type="button" class="bt-btn bt-btn--terracotta kp-btn--lg" data-gear-go-brew="1">
          ${renderUiIcon('play', { size: 18 })}
          <span>Start Brewing</span>
        </button>
      </div>
    `;
  };

  const update = (vm: UiViewModel): void => {
    latestVm = vm;

    // BT-047: Method-aware water/yield slider bounds, step, label, and quick presets
    const bounds = getMethodWaterBounds(vm.activeMethodId);
    if (lastWaterMethodId !== vm.activeMethodId) {
      lastWaterMethodId = vm.activeMethodId;
      waterLabelEl.textContent = bounds.label;
      waterRangeEl.min = String(bounds.minG);
      waterRangeEl.max = String(bounds.maxG);
      waterRangeEl.step = String(bounds.stepG);
      waterPresetsEl.innerHTML = bounds.presets
        .map(
          (preset) =>
            `<button type="button" class="kp-ticket kp-ticket--btn kp-tnum" data-water-preset="${preset.grams}">${escapeHtml(preset.label)}</button>`,
        )
        .join('');
    }

    const clampedWater = Math.max(bounds.minG, Math.min(bounds.maxG, Math.round(vm.targetWaterG)));
    if (document.activeElement !== waterRangeEl) {
      waterRangeEl.value = String(clampedWater);
    }
    waterRangeEl.setAttribute('aria-valuetext', `${clampedWater} grams`);
    waterReadoutEl.textContent = `${Math.round(vm.targetWaterG)} g`;
    waterPresetsEl.querySelectorAll<HTMLElement>('[data-water-preset]').forEach((btn) => {
      const active = Number(btn.dataset.waterPreset) === Math.round(vm.targetWaterG);
      btn.classList.toggle('kp-ticket--selected', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    coffeePicker.update(vm.coffees, vm.tastings, vm.activeCoffeeId);
    renderMethods(vm);
    renderTechniques(vm);
    renderGrinders(vm);
    renderScienceControls(vm);
    renderPreview(vm);
  };

  const onGrinderSearch = (): void => {
    grinderSearch = grinderSearchInput.value;
    if (latestVm) renderGrinders(latestVm);
  };

  const onWaterInput = (): void => {
    const val = Number(waterRangeEl.value);
    waterRangeEl.setAttribute('aria-valuetext', `${Math.round(val)} grams of water`);
    waterReadoutEl.textContent = `${Math.round(val)} g`;
    actions.onSetTargetWater(val);
  };

  const onAltitudeChange = (): void => {
    const val = Number(altitudeInput.value);
    if (Number.isFinite(val) && val >= 0) {
      actions.onSetAltitudeFt?.(Math.min(15000, Math.round(val)));
    }
  };

  const onRatioOverrideChange = (): void => {
    const raw = ratioOverrideInput.value.trim();
    if (!raw) {
      actions.onSetRatioOverride?.(null);
      return;
    }
    const val = Number(raw);
    if (Number.isFinite(val) && val >= 1.5 && val <= 24) {
      actions.onSetRatioOverride?.(val);
    }
  };

  const onDoseOverrideChange = (): void => {
    const raw = doseOverrideInput.value.trim();
    if (!raw) {
      actions.onSetDoseOverride?.(null);
      return;
    }
    const val = Number(raw);
    if (Number.isFinite(val) && val >= 5 && val <= 120) {
      actions.onSetDoseOverride?.(val);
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

    if (target.closest('[data-reset-overrides]')) {
      ratioOverrideInput.value = '';
      doseOverrideInput.value = '';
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

    const filterBtn = target.closest<HTMLElement>('[data-select-filter-medium]');
    if (filterBtn && filterBtn.dataset.selectFilterMedium !== undefined) {
      const val = filterBtn.dataset.selectFilterMedium;
      actions.onSelectFilterMedium?.(val ? (val as FilterMedium) : null);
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
      waterRangeEl.value = String(val);
      waterReadoutEl.textContent = `${val} g`;
      actions.onSetTargetWater(val);
    }
  };

  grinderSearchInput.addEventListener('input', onGrinderSearch);
  waterRangeEl.addEventListener('input', onWaterInput);
  altitudeInput.addEventListener('change', onAltitudeChange);
  ratioOverrideInput.addEventListener('change', onRatioOverrideChange);
  doseOverrideInput.addEventListener('change', onDoseOverrideChange);
  root.addEventListener('input', onInput);
  root.addEventListener('click', onClick);

  return {
    element: root,
    update,
    dispose(): void {
      grinderSearchInput.removeEventListener('input', onGrinderSearch);
      waterRangeEl.removeEventListener('input', onWaterInput);
      altitudeInput.removeEventListener('change', onAltitudeChange);
      ratioOverrideInput.removeEventListener('change', onRatioOverrideChange);
      doseOverrideInput.removeEventListener('change', onDoseOverrideChange);
      root.removeEventListener('input', onInput);
      root.removeEventListener('click', onClick);
      coffeePicker.dispose();
    },
  };
}
